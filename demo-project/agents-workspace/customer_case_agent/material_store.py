# -*- coding: utf-8 -*-
"""客户案例上传文件的真实解析（文字 + 内嵌图片）与后端暂存。"""
from __future__ import annotations

import base64
import hashlib
import io
import json
import re
import shutil
import threading
import uuid
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from xml.etree import ElementTree as ET

from .trace_log import LOG_DIR

UPLOAD_DIR = LOG_DIR / "uploads"
IMAGE_DIR = UPLOAD_DIR / "images"
_LOCK = threading.Lock()
_STORE: dict[str, dict[str, Any]] = {}
MAX_CHARS_PER_FILE = 60_000
MAX_TOTAL_ATTACHED_CHARS = 80_000
MAX_IMAGES_PER_FILE = 60
MAX_IMAGES_PER_PAGE = 2
MAX_IMAGE_EDGE = 1280
MIN_IMAGE_WIDTH = 140
MIN_IMAGE_HEIGHT = 100


def _now() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="milliseconds")


def _safe_id(value: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_.-]", "_", str(value or ""))
    return cleaned[:96]


def _ext_of(name: str) -> str:
    m = re.search(r"\.([a-zA-Z0-9]+)$", str(name or "").strip())
    return m.group(1).lower() if m else ""


def _clean_text(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]+\n", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _decode_plain_bytes(data: bytes) -> str:
    for enc in ("utf-8-sig", "utf-8", "gb18030", "gbk", "utf-16"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", errors="ignore")


def _normalize_image_bytes(raw_bytes: bytes) -> tuple[bytes, int, int] | None:
    """校验、过滤过小装饰图标、统一缩放压缩为 JPEG。"""
    if not raw_bytes or len(raw_bytes) < 1200:
        return None
    try:
        from PIL import Image

        with Image.open(io.BytesIO(raw_bytes)) as img:
            w, h = img.size
            if w < MIN_IMAGE_WIDTH or h < MIN_IMAGE_HEIGHT:
                return None
            ratio = max(w / max(h, 1), h / max(w, 1))
            if ratio > 6.5:
                return None
            if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
                bg = Image.new("RGB", img.size, (255, 255, 255))
                rgba = img.convert("RGBA")
                bg.paste(rgba, mask=rgba.split()[-1])
                rgb = bg
            elif img.mode != "RGB":
                rgb = img.convert("RGB")
            else:
                rgb = img.copy()

            if max(rgb.size) > MAX_IMAGE_EDGE:
                rgb.thumbnail((MAX_IMAGE_EDGE, MAX_IMAGE_EDGE), Image.Resampling.LANCZOS)

            out = io.BytesIO()
            rgb.save(out, format="JPEG", quality=82, optimize=True)
            return out.getvalue(), rgb.size[0], rgb.size[1]
    except Exception:
        return None


def _save_extracted_image(
    raw_bytes: bytes,
    *,
    file_id: str,
    file_name: str,
    img_index: int,
    page: int,
    page_snippet: str,
    seen_hashes: set[str],
) -> dict[str, Any] | None:
    digest = hashlib.sha256(raw_bytes).hexdigest()
    if digest in seen_hashes:
        return None
    normalized = _normalize_image_bytes(raw_bytes)
    if normalized is None:
        return None
    seen_hashes.add(digest)
    jpeg_bytes, width, height = normalized

    target_dir = IMAGE_DIR / _safe_id(file_id)
    target_dir.mkdir(parents=True, exist_ok=True)
    img_file = f"img_{img_index:02d}.jpg"
    (target_dir / img_file).write_bytes(jpeg_bytes)

    snippet = re.sub(r"\s+", " ", str(page_snippet or "")).strip()[:64]
    caption = (
        f"{Path(file_name).stem} 第{page}页图"
        if page > 0
        else f"{Path(file_name).stem} 配图{img_index}"
    )
    return {
        "imageId": f"{file_id}__img_{img_index:02d}",
        "fileId": file_id,
        "fileName": file_name,
        "imgFile": img_file,
        "page": page,
        "width": width,
        "height": height,
        "size": len(jpeg_bytes),
        "urlPath": f"/uploads/{file_id}/{img_file}",
        "pageSnippet": snippet,
        "caption": caption,
    }


def _parse_pdf(data: bytes, file_id: str, file_name: str) -> tuple[str, int, str, list[dict[str, Any]]]:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    pages = len(reader.pages)
    parts: list[str] = []
    images: list[dict[str, Any]] = []
    seen_hashes: set[str] = set()

    for page_idx, page in enumerate(reader.pages, start=1):
        try:
            txt = (page.extract_text() or "").strip()
        except Exception:
            txt = ""
        if txt:
            parts.append(f"【第 {page_idx} 页】\n{txt}")

        if len(images) < MAX_IMAGES_PER_FILE:
            try:
                page_imgs = list(page.images)
            except Exception:
                page_imgs = []
            saved_on_page = 0
            for img_obj in page_imgs:
                if len(images) >= MAX_IMAGES_PER_FILE or saved_on_page >= MAX_IMAGES_PER_PAGE:
                    break
                raw_img = getattr(img_obj, "data", None)
                if not raw_img:
                    continue
                saved = _save_extracted_image(
                    raw_img,
                    file_id=file_id,
                    file_name=file_name,
                    img_index=len(images) + 1,
                    page=page_idx,
                    page_snippet=txt,
                    seen_hashes=seen_hashes,
                )
                if saved:
                    images.append(saved)
                    saved_on_page += 1

    text = _clean_text("\n\n".join(parts))
    warning = ""
    if pages > 0 and len(text) < 5:
        if images:
            warning = f"该 PDF 无文字层，已提取 {len(images)} 张图片，点击 AI 提取将自动启用多模态识图"
        else:
            warning = "该 PDF 未检测到文字或可提取图片（可能是特殊编码扫描件），建议转为文字版 PDF 或 Word"
    return text, pages, warning, images


def _extract_zip_media(
    zf: zipfile.ZipFile,
    prefix: str,
    *,
    file_id: str,
    file_name: str,
    page_map: dict[str, tuple[int, str]] | None = None,
) -> list[dict[str, Any]]:
    images: list[dict[str, Any]] = []
    seen_hashes: set[str] = set()
    media_names = sorted(
        [
            n
            for n in zf.namelist()
            if n.startswith(prefix) and _ext_of(n) in ("jpg", "jpeg", "png", "webp", "bmp", "gif")
        ]
    )
    for name in media_names:
        if len(images) >= MAX_IMAGES_PER_FILE:
            break
        try:
            raw_img = zf.read(name)
        except Exception:
            continue
        page, snippet = (page_map or {}).get(name, (0, ""))
        saved = _save_extracted_image(
            raw_img,
            file_id=file_id,
            file_name=file_name,
            img_index=len(images) + 1,
            page=page,
            page_snippet=snippet,
            seen_hashes=seen_hashes,
        )
        if saved:
            images.append(saved)
    return images


def _parse_docx(data: bytes, file_id: str, file_name: str) -> tuple[str, int, str, list[dict[str, Any]]]:
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        if "word/document.xml" not in zf.namelist():
            return "", 0, "DOCX 文件缺少正文 XML 结构", []
        root = ET.fromstring(zf.read("word/document.xml"))
        w_ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
        lines: list[str] = []
        body = root.find(f"{w_ns}body")
        if body is not None:
            for child in body:
                if child.tag == f"{w_ns}p":
                    texts = [t.text for t in child.iter(f"{w_ns}t") if t.text]
                    line = "".join(texts).strip()
                    if line:
                        lines.append(line)
                elif child.tag == f"{w_ns}tbl":
                    for tr in child.findall(f".//{w_ns}tr"):
                        cells = []
                        for tc in tr.findall(f"./{w_ns}tc"):
                            cell_txt = "".join(t.text for t in tc.iter(f"{w_ns}t") if t.text).strip()
                            cell_txt = re.sub(r"\s+", " ", cell_txt)
                            cells.append(cell_txt)
                        if any(cells):
                            lines.append(" | ".join(cells))
        images = _extract_zip_media(zf, "word/media/", file_id=file_id, file_name=file_name)
    return _clean_text("\n".join(lines)), 0, "", images


def _parse_xlsx(data: bytes, file_id: str, file_name: str) -> tuple[str, int, str, list[dict[str, Any]]]:
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        names = set(zf.namelist())
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in names:
            ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in ss_root.iter():
                if si.tag.endswith("}si") or si.tag == "si":
                    txt = "".join(t.text for t in si.iter() if (t.tag.endswith("}t") or t.tag == "t") and t.text)
                    shared_strings.append(txt)

        sheet_titles: list[str] = []
        if "xl/workbook.xml" in names:
            wb_root = ET.fromstring(zf.read("xl/workbook.xml"))
            for elem in wb_root.iter():
                if elem.tag.endswith("}sheet") or elem.tag == "sheet":
                    sheet_titles.append(elem.attrib.get("name", ""))

        sheet_files = sorted(
            [n for n in names if re.match(r"^xl/worksheets/sheet\d+\.xml$", n)],
            key=lambda p: int(re.search(r"sheet(\d+)\.xml$", p).group(1)),
        )

        blocks: list[str] = []
        for idx, sfile in enumerate(sheet_files):
            s_root = ET.fromstring(zf.read(sfile))
            title = sheet_titles[idx] if idx < len(sheet_titles) and sheet_titles[idx] else f"Sheet{idx + 1}"
            row_lines: list[str] = []
            for row in s_root.iter():
                if not (row.tag.endswith("}row") or row.tag == "row"):
                    continue
                vals: list[str] = []
                for cell in row:
                    if not (cell.tag.endswith("}c") or cell.tag == "c"):
                        continue
                    ctype = cell.attrib.get("t", "")
                    val = ""
                    if ctype == "s":
                        v_el = next((c for c in cell if c.tag.endswith("}v") or c.tag == "v"), None)
                        if v_el is not None and v_el.text and v_el.text.isdigit():
                            si_idx = int(v_el.text)
                            if 0 <= si_idx < len(shared_strings):
                                val = shared_strings[si_idx]
                    elif ctype == "inlineStr":
                        val = "".join(t.text for t in cell.iter() if (t.tag.endswith("}t") or t.tag == "t") and t.text)
                    else:
                        v_el = next((c for c in cell if c.tag.endswith("}v") or c.tag == "v"), None)
                        if v_el is not None and v_el.text:
                            val = v_el.text
                    val = re.sub(r"\s+", " ", val).strip()
                    if val:
                        vals.append(val)
                if vals:
                    row_lines.append(" | ".join(vals))
            if row_lines:
                blocks.append(f"【工作表：{title}】\n" + "\n".join(row_lines))

        images = _extract_zip_media(zf, "xl/media/", file_id=file_id, file_name=file_name)

    return _clean_text("\n\n".join(blocks)), len(sheet_files), "", images


def _parse_pptx(data: bytes, file_id: str, file_name: str) -> tuple[str, int, str, list[dict[str, Any]]]:
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        all_names = set(zf.namelist())
        slide_files = sorted(
            [n for n in all_names if re.match(r"^ppt/slides/slide\d+\.xml$", n)],
            key=lambda p: int(re.search(r"slide(\d+)\.xml$", p).group(1)),
        )
        blocks: list[str] = []
        media_page_map: dict[str, tuple[int, str]] = {}
        for idx, sfile in enumerate(slide_files, start=1):
            root = ET.fromstring(zf.read(sfile))
            texts: list[str] = []
            for p in root.iter():
                if p.tag.endswith("}p") or p.tag == "p":
                    line = "".join(
                        t.text for t in p.iter() if (t.tag.endswith("}t") or t.tag == "t") and t.text
                    ).strip()
                    if line:
                        texts.append(line)
            slide_text = "\n".join(texts)
            if slide_text:
                blocks.append(f"【第 {idx} 页】\n{slide_text}")
            rels_path = f"ppt/slides/_rels/slide{idx}.xml.rels"
            if rels_path in all_names:
                try:
                    rels_root = ET.fromstring(zf.read(rels_path))
                    for rel in rels_root.iter():
                        target = rel.attrib.get("Target", "")
                        if "../media/" in target:
                            media_key = "ppt/media/" + target.split("../media/", 1)[1]
                            if media_key not in media_page_map:
                                media_page_map[media_key] = (idx, slide_text)
                except Exception:
                    pass
        images = _extract_zip_media(
            zf,
            "ppt/media/",
            file_id=file_id,
            file_name=file_name,
            page_map=media_page_map,
        )
    return _clean_text("\n\n".join(blocks)), len(slide_files), "", images


def _parse_legacy_office(data: bytes, ext: str) -> tuple[str, int, str, list[dict[str, Any]]]:
    head = data[:512]
    if b"\x00" not in head[:128]:
        decoded = _clean_text(_decode_plain_bytes(data))
        if len(decoded) >= 12 and not decoded.startswith("PK"):
            if "<html" in decoded[:300].lower() or "<table" in decoded[:300].lower():
                decoded = _clean_text(re.sub(r"<[^>]+>", " ", decoded))
            return decoded, 0, "", []
    return (
        "",
        0,
        f"旧版二进制 .{ext} 格式暂不支持直接提取，建议另存为 .{ext}x 或 .pdf 后重新上传",
        [],
    )


def parse_and_store_file(filename: str, data: bytes) -> dict[str, Any]:
    """解析上传文件的文字与内嵌图片并存入后端缓存与磁盘，返回轻量元数据给前端展示胶囊。"""
    name = Path(str(filename or "untitled")).name
    ext = _ext_of(name)
    size = len(data or b"")
    file_id = f"file_{datetime.now().strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:8]}"
    text = ""
    page_count = 0
    warning = ""
    images: list[dict[str, Any]] = []

    try:
        if ext in ("txt", "md", "csv", "json", "log"):
            text = _clean_text(_decode_plain_bytes(data))
        elif ext == "pdf":
            text, page_count, warning, images = _parse_pdf(data, file_id, name)
        elif ext == "docx":
            text, page_count, warning, images = _parse_docx(data, file_id, name)
        elif ext == "xlsx":
            text, page_count, warning, images = _parse_xlsx(data, file_id, name)
        elif ext == "pptx":
            text, page_count, warning, images = _parse_pptx(data, file_id, name)
        elif ext in ("doc", "xls", "ppt"):
            text, page_count, warning, images = _parse_legacy_office(data, ext)
        else:
            warning = f"暂不支持解析 .{ext or '未知'} 格式文件"
    except Exception as exc:  # noqa: BLE001
        warning = f"文件解析异常：{type(exc).__name__}: {exc}"

    truncated = False
    if len(text) > MAX_CHARS_PER_FILE:
        text = text[:MAX_CHARS_PER_FILE]
        truncated = True

    preview = re.sub(r"\s+", " ", text)[:120]
    short_warning = ""
    if warning:
        if images and len(text) < 5:
            short_warning = f"已提 {len(images)} 图"
        elif len(text) < 5:
            short_warning = "未提取到文字"
        else:
            short_warning = "解析提示"

    record = {
        "fileId": file_id,
        "name": name,
        "ext": ext,
        "size": size,
        "charCount": len(text),
        "pageCount": page_count,
        "imageCount": len(images),
        "images": images,
        "truncated": truncated,
        "warning": warning,
        "shortWarning": short_warning,
        "preview": preview,
        "text": text,
        "createdAt": _now(),
    }

    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    disk_path = UPLOAD_DIR / f"{_safe_id(file_id)}.json"
    with _LOCK:
        _STORE[file_id] = record
        disk_path.write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")

    print(
        f"[customer-case] 解析上传文件 {file_id} name={name} size={size} chars={len(text)} images={len(images)}"
        + (f" warning={warning}" if warning else ""),
        flush=True,
    )

    return {
        "fileId": file_id,
        "name": name,
        "ext": ext,
        "size": size,
        "charCount": len(text),
        "pageCount": page_count,
        "imageCount": len(images),
        "images": images,
        "truncated": truncated,
        "warning": warning,
        "shortWarning": short_warning,
        "preview": preview,
    }


def get_stored_file(file_id: str) -> dict[str, Any] | None:
    fid = _safe_id(file_id)
    if not fid:
        return None
    with _LOCK:
        cached = _STORE.get(fid)
        if cached is not None:
            return cached
    disk_path = UPLOAD_DIR / f"{fid}.json"
    if not disk_path.is_file():
        return None
    try:
        loaded = json.loads(disk_path.read_text(encoding="utf-8"))
    except Exception:
        return None
    if isinstance(loaded, dict):
        with _LOCK:
            _STORE[fid] = loaded
        return loaded
    return None


def get_stored_image_path(file_id: str, img_file: str) -> Path | None:
    fid = _safe_id(file_id)
    fname = _safe_id(img_file)
    if not fid or not fname:
        return None
    path = IMAGE_DIR / fid / fname
    if path.is_file():
        return path
    return None


def read_stored_image_base64(file_id: str, img_file: str) -> tuple[str, str] | None:
    path = get_stored_image_path(file_id, img_file)
    if path is None:
        return None
    try:
        raw = path.read_bytes()
    except OSError:
        return None
    ext = _ext_of(path.name)
    media = "image/png" if ext == "png" else "image/webp" if ext == "webp" else "image/jpeg"
    return media, base64.b64encode(raw).decode("ascii")


def delete_stored_file(file_id: str) -> bool:
    fid = _safe_id(file_id)
    if not fid:
        return False
    removed = False
    with _LOCK:
        if fid in _STORE:
            _STORE.pop(fid, None)
            removed = True
    disk_path = UPLOAD_DIR / f"{fid}.json"
    if disk_path.is_file():
        try:
            disk_path.unlink()
            removed = True
        except OSError:
            pass
    img_dir = IMAGE_DIR / fid
    if img_dir.is_dir():
        try:
            shutil.rmtree(img_dir, ignore_errors=True)
            removed = True
        except OSError:
            pass
    return removed


def resolve_files_bundle(file_ids: list[str] | None) -> tuple[str, list[dict[str, Any]], list[dict[str, Any]]]:
    """按 fileIds 取出后端存储的真实解析文本、文件摘要以及提取出的内嵌图片清单。"""
    if not file_ids:
        return "", [], []
    parts: list[str] = []
    meta: list[dict[str, Any]] = []
    doc_images: list[dict[str, Any]] = []
    used_chars = 0
    seen: set[str] = set()
    for raw_id in file_ids:
        fid = _safe_id(str(raw_id or ""))
        if not fid or fid in seen:
            continue
        seen.add(fid)
        rec = get_stored_file(fid)
        if not rec:
            meta.append({"fileId": fid, "missing": True})
            continue
        txt = str(rec.get("text") or "").strip()
        rec_imgs = rec.get("images") if isinstance(rec.get("images"), list) else []
        meta.append(
            {
                "fileId": fid,
                "name": rec.get("name") or "",
                "charCount": len(txt),
                "imageCount": len(rec_imgs),
            }
        )
        for img in rec_imgs:
            if not isinstance(img, dict):
                continue
            doc_id = f"DOC_IMG_{len(doc_images) + 1}"
            doc_images.append(
                {
                    **img,
                    "docImageId": doc_id,
                }
            )
        if not txt:
            continue
        remain = MAX_TOTAL_ATTACHED_CHARS - used_chars
        if remain <= 0:
            break
        chunk = txt[:remain]
        used_chars += len(chunk)
        parts.append(f"【上传文档：{rec.get('name') or fid}】\n{chunk}")
    return "\n\n".join(parts), meta, doc_images


def resolve_files_text(file_ids: list[str] | None) -> tuple[str, list[dict[str, Any]]]:
    text, meta, _ = resolve_files_bundle(file_ids)
    return text, meta

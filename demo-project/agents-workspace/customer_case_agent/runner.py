# -*- coding: utf-8 -*-
"""把表单请求交给客户案例 Agent，并收回可直接预览的案例稿。"""
from __future__ import annotations

import asyncio
import re
import uuid
from typing import Any

from agentscope.message import Base64Source, DataBlock, TextBlock, URLSource, UserMsg

from .agent import build_agent
from .catalog import archive_text, product_lines
from .material_store import (
    read_stored_image_base64,
    resolve_files_bundle,
    resolve_files_text,
)
from .tools import knowledge_profile_l2_text
from .config import VISION_MODEL, active_model, model_note
from .guardrail import find_companies, normalize_ast
from .prompts import SYSTEM_PROMPT
from .tools import force_compile, recall
from .trace_log import LOG_DIR, CaseTrace, CaseTraceMiddleware
from .turn import TurnContext, reset_turn, set_turn

IMG_TAG = re.compile(r"<img\b[^>]*>", re.I)
SRC_ATTR = re.compile(r"""src\s*=\s*['"]([^'"]+)['"]""", re.I)
ALT_ATTR = re.compile(r"""alt\s*=\s*['"]([^'"]*)['"]""", re.I)
TAG = re.compile(r"<[^>]+>")


def _plain(html: str) -> str:
    text = TAG.sub(" ", html or "")
    return re.sub(r"\s+", " ", text).strip()


def _images_from_html(html: str) -> list[dict[str, str]]:
    found = []
    for index, tag in enumerate(IMG_TAG.findall(html or ""), start=1):
        src = SRC_ATTR.search(tag)
        alt = ALT_ATTR.search(tag)
        found.append(
            {
                "id": f"ORIG_IMG_{index}",
                "url": src.group(1) if src else "",
                "caption": alt.group(1) if alt else "",
            }
        )
    return found


def _upload_images(raw: Any) -> list[dict[str, str]]:
    images = []
    if not isinstance(raw, list):
        return images
    for index, item in enumerate(raw, start=1):
        if not isinstance(item, dict):
            continue
        images.append(
            {
                "id": str(item.get("id") or f"UPLOAD_IMG_{index}"),
                "url": str(item.get("url") or ""),
                "caption": str(item.get("caption") or ""),
            }
        )
    return images


def _diagnose(title: str, summary: str, body: str, image_count: int) -> list[str]:
    plain = _plain(body)
    notes = []
    if len(plain) < 60:
        notes.append("正文不足 60 字，按现有事实重构，不要编造数字。")
    if image_count:
        notes.append(f"原图 {image_count} 张，必须全部保留。")
    else:
        notes.append("原文没有实拍图，不要发明图片。")
    if not summary:
        notes.append("原文摘要为空，需要补一句可独立阅读的摘要。")
    if not title:
        notes.append("原文标题为空。")
    return notes


def build_turn(payload: dict[str, Any]) -> TurnContext:
    mode = str(payload.get("mode") or "create")
    form = payload.get("form") if isinstance(payload.get("form"), dict) else {}
    source = payload.get("source") if isinstance(payload.get("source"), dict) else {}
    extra = str(payload.get("extra") or "")
    file_ids = [
        str(x)
        for x in (
            payload.get("fileIds")
            if isinstance(payload.get("fileIds"), list)
            else (form.get("fileIds") if isinstance(form.get("fileIds"), list) else [])
        )
        if str(x).strip()
    ]
    attached_text, _attached_meta = resolve_files_text(file_ids)
    enabled = payload.get("enabledL2") if isinstance(payload.get("enabledL2"), list) else None
    english = str(form.get("language") or "zh").lower().startswith("en")
    anonymous = str(form.get("anonymityMode") or "anonymous") != "public"
    display = str(form.get("customerDisplayName") or "").strip()
    product_ids = [str(x) for x in (form.get("productIds") or []) if x][:3]
    archive = archive_text(enabled, english=english) if english else knowledge_profile_l2_text(enabled)
    products = product_lines(product_ids or None)

    images: dict[str, dict[str, str]] = {}
    l1_parts = []
    form_has_facts = any(
        str(form.get(key) or "").strip()
        for key in ("challenge", "rawMaterial", "outcomes", "industry")
    )
    use_source = mode == "optimize" or (
        mode == "refine" and bool(source.get("body")) and not form_has_facts
    )
    if use_source:
        original_images = _images_from_html(str(source.get("body") or ""))
        for image in original_images:
            images[image["id"]] = image
        l1_parts.append(f"原标题：{source.get('name') or ''}")
        l1_parts.append(f"原摘要：{source.get('summary') or ''}")
        l1_parts.append("原正文：" + _plain(str(source.get("body") or "")))
        merged_extra = "\n\n".join(p for p in [extra.strip(), attached_text] if p)
        if merged_extra:
            l1_parts.append("本次补充：" + merged_extra)
        if not display and anonymous:
            display = "该行业客户"
    else:
        for image in _upload_images(form.get("images")):
            images[image["id"]] = image
        industry_val = str(form.get("industry") or "").strip()
        challenge_val = str(form.get("challenge") or "").strip()
        raw_val = "\n\n".join(
            p for p in [str(form.get("rawMaterial") or "").strip(), attached_text] if p
        )
        outcomes_val = str(form.get("outcomes") or "").strip()
        if industry_val:
            l1_parts.append(f"客户行业：{industry_val}")
        l1_parts.append(f"展示称谓：{display or '按行业自动脱敏'}")
        if challenge_val:
            l1_parts.append(f"需求与交付：{challenge_val}")
        if raw_val:
            l1_parts.append(f"原始资料：{raw_val}")
        if outcomes_val:
            l1_parts.append(f"成果与原话：{outcomes_val}")
    trace_id = str(payload.get("traceId") or "").strip() or f"case_{uuid.uuid4().hex[:12]}"
    if mode == "refine":
        current = payload.get("currentDraft") if isinstance(payload.get("currentDraft"), dict) else {}
        draft_images = _images_from_html(str(current.get("body") or ""))
        previous = recall(trace_id)
        previous_ids: list[str] = []
        if previous and isinstance(previous.get("ast"), dict):
            previous_ids = [
                str(item.get("imageId"))
                for item in previous["ast"].get("imagePlacements") or []
                if isinstance(item, dict) and item.get("imageId")
            ]
        if draft_images:
            images = {}
            for index, image in enumerate(draft_images):
                image_id = previous_ids[index] if index < len(previous_ids) else image["id"]
                image["id"] = image_id
                images[image_id] = image
    l1 = "\n".join(part for part in l1_parts if part.strip())
    companies = [name for name in find_companies(l1) if name != display]
    corpus = "\n".join([l1, archive, products])
    layout_style = str(payload.get("layoutStyle") or form.get("layoutStyle") or "case_review").strip()
    theme_color = str(payload.get("themeColor") or form.get("themeColor") or "#2563eb").strip()
    keep_images_raw = payload.get("keepImagesInPlain")
    if keep_images_raw is None:
        keep_images_raw = form.get("keepImagesInPlain", True)
    industry_label = (
        str(form.get("industry") or "").strip()
        or (str((source.get("categories") or [""])[0] or "").strip() if use_source else "")
        or (str((form.get("categories") or [""])[0] or "").strip())
    )
    return TurnContext(
        trace_id=trace_id,
        mode=mode,
        l1_text=l1,
        corpus=corpus,
        english=english,
        anonymous=anonymous,
        display_name=display or ("某行业客户" if anonymous else ""),
        company_names=companies,
        images=images,
        product_ids=product_ids,
        archive_text=archive,
        product_text=products,
        allow_web_search=bool(form.get("enableWebSearch")),
        layout_style=layout_style,
        theme_color=theme_color,
        keep_images_in_plain=bool(keep_images_raw),
        industry_label=industry_label,
    )


def _prompt(payload: dict[str, Any], turn: TurnContext) -> str:
    form = payload.get("form") if isinstance(payload.get("form"), dict) else {}
    source = payload.get("source") if isinstance(payload.get("source"), dict) else {}
    titles = payload.get("existingTitles") if isinstance(payload.get("existingTitles"), list) else []
    lines = [
        f"mode={turn.mode}",
        f"traceId={turn.trace_id}",
        f"targetLanguage={'en' if turn.english else 'zh'}",
        f"anonymityMode={'anonymous' if turn.anonymous else 'public'}",
        f"customerDisplayName={turn.display_name}",
        f"allowWebSearch={'true' if turn.allow_web_search else 'false'}",
        f"isProjectCompleted={'true' if form.get('isProjectCompleted', True) else 'false'}",
        f"industryRule={form.get('industryRule') or 'auto'}",
        f"productForm={form.get('productForm') or 'auto'}",
        "",
        "【L1 一手事实】",
        turn.l1_text or "（空）",
        "",
        "【L2 已确认网站档案】",
        turn.archive_text,
        "",
        "【L3 产品目录】只允许使用这些 id"
        + ("（用户未手动勾选产品，请从以下目录自动匹配 1–3 个确实相关的产品；对不上则返回 []）" if not turn.product_ids else ""),
        turn.product_text,
        "",
        "【已有案例名称】",
        "\n".join(f"- {title}" for title in titles[:50] if str(title).strip()) or "（无）",
        "",
        "【图片清单】这些原图会由编译器插入案例介绍，并在图下显示图片说明。你看不到像素，不要因为看不到图就省略它们。",
    ]
    if turn.images:
        for image_id, image in turn.images.items():
            caption = str(image.get("caption") or "").strip()
            lines.append(f"- {image_id}｜用户图片说明：{caption or '（未写）'}")
        lines.append(
            "imagePlacements 必须包含上面每一个 id。alt 写画面里的业务对象，caption 写页面上展示的图片说明。"
            "用户图片说明是可读句子时照录；如果只是文件名或一串字母数字，不要照抄，按本案工况写一句图片说明。"
        )
    else:
        lines.append("（无图片，imagePlacements 必须是空数组）")
    if turn.mode == "optimize":
        lines.extend(
            [
                "",
                "【预诊断】",
                "\n".join(
                    "- " + item
                    for item in _diagnose(
                        str(source.get("name") or ""),
                        str(source.get("summary") or ""),
                        str(source.get("body") or ""),
                        len(turn.images),
                    )
                ),
            ]
        )
    if turn.mode == "refine":
        current = payload.get("currentDraft") if isinstance(payload.get("currentDraft"), dict) else {}
        previous = recall(turn.trace_id)
        lines.extend(
            [
                "",
                "【微调指令】",
                str(payload.get("instruction") or ""),
                "",
                "【当前预览文案】",
                f"案例名称：{current.get('title') or ''}",
                f"摘要：{current.get('summary') or ''}",
                "正文：" + _plain(str(current.get("body") or ""))[:4000],
            ]
        )
        if previous and previous.get("ast"):
            import json

            lines.extend(["", "【当前案例 AST】", json.dumps(previous["ast"], ensure_ascii=False)])
    lines.append("")
    custom_title = str(form.get("customTitle") or "").strip()
    if custom_title:
        lines.append(f"customTitle={custom_title}")
        lines.append("customTitle 非空时，title 必须原样使用它。")
    lines.append(
        "请按系统提示先读取对应 Skill，再调用 compile_and_validate_case。"
        "必须输出案例名称 title、摘要 summary、段落正文，并顺带返回 2 到 4 条短微调建议 suggestedRefines。"
        "不要写 SEO，不要输出指标卡。"
    )
    return "\n".join(lines)


def _vision_block(url: str):
    """把用户上传或文档提取的实拍图变成模型能看的图片块。本地代理图直接读磁盘转 Base64。"""
    url = url or ""
    try:
        local_match = re.search(r"/api/customer-case/uploads/([^/?#]+)/([^/?#]+)", url)
        if not local_match:
            local_match = re.match(r"^/uploads/([^/?#]+)/([^/?#]+)$", url)
        if local_match:
            loaded = read_stored_image_base64(local_match.group(1), local_match.group(2))
            if loaded:
                media, b64 = loaded
                return DataBlock(source=Base64Source(data=b64, media_type=media))
            return None
        if url.startswith(("http://", "https://")):
            if re.search(r"^https?://(127\.0\.0\.1|localhost)(:\d+)?/", url, re.I):
                return None
            return DataBlock(source=URLSource(url=url, media_type="image/jpeg"))
        header_ok = (
            url.startswith("data:")
            and "," in url
            and len(url) < 1_500_000
            and "base64" in url[:80].lower()
            and "svg" not in url[:80].lower()
        )
        if not header_ok:
            return None
        header, data = url.split(",", 1)
        media = header[5:].split(";")[0] or "image/jpeg"
        if not media.startswith("image/"):
            return None
        return DataBlock(source=Base64Source(data=data, media_type=media))
    except Exception:
        return None


def _blocks(prompt: str, turn: TurnContext) -> tuple[list, bool]:
    blocks: list = [TextBlock(text=prompt)]
    attached = False
    for image_id, image in list(turn.images.items())[:4]:
        block = _vision_block(image.get("url") or "")
        if block is None:
            continue
        blocks.append(
            TextBlock(
                text=(
                    f"【图片 {image_id}】下一张就是这张原图。"
                    f"imagePlacements 里的 imageId 必须写成 {image_id}。"
                    "先看画面，再写 alt 和图片说明 caption。"
                )
            )
        )
        blocks.append(block)
        attached = True
    return blocks, attached


def _text_of(message) -> str:
    if message is None:
        return ""
    getter = getattr(message, "get_text_content", None)
    if callable(getter):
        return getter() or ""
    content = getattr(message, "content", None)
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for block in content:
            text = getattr(block, "text", None)
            if text:
                parts.append(text)
        return "\n".join(parts)
    return ""


def _harvest(text: str, turn: TurnContext) -> None:
    if turn.last_ast or not text:
        return
    match = re.search(r"\{[\s\S]*\}", text)
    if not match:
        return
    raw_text = match.group(0)
    try:
        import json

        from json_repair import repair_json

        try:
            raw = json.loads(raw_text)
        except json.JSONDecodeError:
            raw = json.loads(repair_json(raw_text))
        if isinstance(raw, dict) and ("title" in raw or "sections" in raw):
            turn.last_ast = normalize_ast(raw)
    except (json.JSONDecodeError, TypeError, ValueError):
        return


def _public_result(turn: TurnContext, result: dict[str, Any], trace: CaseTrace, used_model: str) -> dict[str, Any]:
    public = dict(result)
    public["model"] = used_model
    note = model_note()
    if used_model != active_model():
        note = f"{note}；这篇带了实拍图，改用 {used_model} 看图写图片说明"
    public["modelNote"] = note
    public["agent"] = "客户案例 Agent"
    public["logFile"] = str(trace.path.relative_to(LOG_DIR.parent.parent)).replace("\\", "/")
    public.pop("ast", None)
    return public


async def run_case(payload: dict[str, Any]) -> dict[str, Any]:
    turn = build_turn(payload)
    token = set_turn(turn)
    trace = CaseTrace(turn.trace_id, turn.mode, active_model())
    outcome: dict[str, Any] | None = None
    try:
        prompt = _prompt(payload, turn)
        blocks, saw_images = _blocks(prompt, turn)
        used_model = VISION_MODEL if saw_images else active_model()
        trace.model = used_model
        agent = build_agent(model_name=used_model, middlewares=[CaseTraceMiddleware(trace)])
        trace.event(
            "input",
            model=used_model,
            systemPrompt=SYSTEM_PROMPT,
            prompt=prompt,
            request=payload,
            imageIds=list(turn.images),
            imageBlocks=sum(1 for block in blocks if isinstance(block, DataBlock)),
        )

        async def ask(target, content):
            message = UserMsg(name="user", content=content)
            return await asyncio.wait_for(target.reply(message), timeout=150)

        try:
            reply = await ask(agent, blocks)
        except Exception as exc:  # noqa: BLE001
            # 看图失败时不能在原会话上重试，那条消息里已经留下了被拒绝的图片块。
            if saw_images and "400" in str(exc):
                trace.event("retry", reason="看图模型拒绝了图片，换回文本模型并不再附图片", error=str(exc))
                used_model = active_model()
                trace.model = used_model
                agent = build_agent(model_name=used_model, middlewares=[CaseTraceMiddleware(trace)])
                fallback = (
                    prompt
                    + "\n\n本轮没能把原图送给模型。imagePlacements 仍要包含清单里的全部 id。"
                    "caption 用用户图注；图注像文件名时写成「项目现场实拍」，不要编画面里的物体。"
                )
                reply = await ask(agent, [TextBlock(text=fallback)])
            else:
                raise exc
        if turn.result:
            result = dict(turn.result)
        else:
            assistant = _text_of(reply)
            _harvest(assistant, turn)
            forced = force_compile(turn)
            trace.event(
                "force_compile",
                passed=bool(forced),
                errors=turn.errors,
                assistantText=assistant,
            )
            if not forced:
                detail = "；".join(
                    str(item.get("detail") or "") for item in (turn.errors or [])[:3] if item.get("detail")
                )
                outcome = {
                    "ok": False,
                    "error": "客户案例 Agent 没有交出可通过校验的案例" + (f"：{detail}" if detail else ""),
                    "traceId": turn.trace_id,
                    "assistantText": assistant[:600],
                }
                return outcome
            result = dict(turn.result or forced)
        outcome = _public_result(turn, result, trace, used_model)
        return outcome
    except TimeoutError:
        outcome = {"ok": False, "error": "客户案例 Agent 超过 150 秒还没有返回", "traceId": turn.trace_id}
        return outcome
    except Exception as exc:  # noqa: BLE001
        outcome = {"ok": False, "error": f"{type(exc).__name__}: {exc}", "traceId": turn.trace_id}
        return outcome
    finally:
        if outcome is not None:
            trace.event(
                "output" if outcome.get("ok") else "error",
                ok=bool(outcome.get("ok")),
                elapsedSeconds=trace.elapsed(),
                usage=trace.usage,
                result=outcome,
            )
        reset_turn(token)


_ANALYZE_PROMPT = """你是 B2B 客户案例资料预处理器（支持图文多模态识别）。只输出合法 JSON 对象，不输出解释或 Markdown 代码块。

任务规则：
1. 先判断【原始资料】（及附带的文档图片）里包含几个相互独立的客户案例/项目：
   - 同一项目的不同阶段算 1 个；不同客户或不同落地项目算多个。
   - 特别注意：**如果资料是「成功案例名录 / 业绩清单 / 企业画册」**（里面列出多个合作客户或工程项目名称，即使每条只有项目名、客户全称、地点、面积或场馆类型，缺少详细痛点与数据），**同样视为多个独立项目，必须返回 isMultiCase=true**，并挑选信息最完整、最具代表性（如含面积/规模/知名地标或配图）的最多 10 条输出到 cases。
   - 若同时附带了【文档提取图片】及图片画面，请结合画面中的文字、场景与页码信息补全对应项目事实，并在该条案例的 imageIds 中填上匹配的图片 ID（如 ["DOC_IMG_1"]，最多 3 个；优先绑定与该项目处于同一页码【第 P 页】的配图）。
2. 当 detectMulti=true 且识别出 2 个及以上独立项目时：
   - 返回 isMultiCase=true，并在 cases 数组列出最多 10 条（按事实完整度与图文完整度从高到低排，**同时含实测数字/规模面积且有同页配图的案例排最前**），每条尽量做结构化提取，绝不编造未提及的数字或原话：
     {
       "id": "case_1",
       "title": "10~24字规范案例名称",
       "brief": "25~60字核心摘要（谁+做了什么/项目类型+关键规模或结果）",
       "hasMetrics": true/false,
       "industry": "客户所属行业，按项目主体客观归类，如 货运通道治超 / 校园体育场馆 / 公共文体场馆 / 专业羽毛球馆",
       "anonymityMode": "public 或 anonymous（原文给出了明确真实客户或项目全称写 public，匿名或未提及写 anonymous）",
       "customerDisplayName": "实名公开时原样输出原文客户/项目全称；匿名时优先用原文脱敏称谓，原文未提及则按行业和地域拟定一个自然的脱敏称谓",
       "challenge": "该项目的需求痛点、建设场景、场馆规模或我方交付内容汇总（仅用原文或图片可见事实，不含量化成效与原话）",
       "outcomes": "该项目中逐字出现的交付成果、量化指标与客户原话，没有留空字符串",
       "productIds": ["仅从给定产品目录 id 中挑 1~3 个确实相关的，对不上返 []"],
       "categories": ["仅从给定分类列表中挑 1 个最匹配的，对不上返 []"],
       "imageIds": ["仅从给定【文档提取图片】的 DOC_IMG_k 中挑 0~3 个与该项目同页或画面匹配的，没有返 []"],
       "rawSlice": "从原始资料中忠实切出的仅属于该项目的完整片段，绝不混入其他项目，绝不编造新数字"
     }
   - 此时 fields 返回 null。
3. 当只有 1 个项目（或 detectMulti=false）时：
   - 返回 isMultiCase=false，cases 为 []。
   - 若 extractFields=true，则从原始资料与图片中抽取 fields（即使是简短项目介绍，也要尽量抽出可确认的行业、客户称谓与建设/交付事实；没写到的量化指标或产品匹配留空，禁止编造）：
     {
       "industry": "客户所属行业，如 货运通道治超 / 体育场馆工程",
       "anonymityMode": "anonymous 或 public 或 空字符串",
       "customerDisplayName": "资料中出现的客户称谓或全称，未提及留空",
       "challenge": "客户痛点、建设场景或我方交付动作的客观汇总（不含量化指标和原话）",
       "outcomes": "资料里逐字出现的量化指标与客户原话，没有留空",
       "productIds": ["仅从给定产品目录 id 中挑 1~3 个确实相关的，对不上返 []"],
       "categories": ["仅从给定分类列表中挑 1 个最匹配的，对不上返 []"],
       "imageIds": ["与该案例匹配的 DOC_IMG_k，最多 4 个，没有返 []"],
       "language": "zh 或 en"
     }
"""


def _select_vision_images(doc_images: list[dict[str, Any]], limit: int = 8) -> list[dict[str, Any]]:
    """当文档图片较多时，均匀抽样覆盖更多页面，控制单次多模态请求体积与耗时。"""
    if len(doc_images) <= limit:
        return list(doc_images)
    step = len(doc_images) / float(limit)
    picked: list[dict[str, Any]] = []
    used: set[int] = set()
    for i in range(limit):
        idx = min(len(doc_images) - 1, int(round(i * step)))
        if idx not in used:
            used.add(idx)
            picked.append(doc_images[idx])
    return picked


async def analyze_material(payload: dict[str, Any]) -> dict[str, Any]:
    """轻量单次模型调用：完成多案例识别拆条（含名录清单体）、多模态图文识别与结构化字段提取，并落盘 JSONL 日志。"""
    import json
    from datetime import datetime
    from openai import OpenAI
    from json_repair import repair_json

    from .config import api_key, base_url, bypass_proxy

    raw_input = str(payload.get("rawText") or "").strip()
    file_ids = [
        str(x)
        for x in (payload.get("fileIds") if isinstance(payload.get("fileIds"), list) else [])
        if str(x).strip()
    ]
    attached_text, attached_meta, doc_images = resolve_files_bundle(file_ids)
    raw_text = "\n\n".join(p for p in [raw_input, attached_text] if p).strip()
    if len(raw_text) < 8 and not doc_images:
        return {"ok": True, "isMultiCase": False, "cases": [], "fields": None, "extractedImages": []}

    detect_multi = bool(payload.get("detectMulti", True))
    extract_fields = bool(payload.get("extractFields", False))
    categories = payload.get("categories") if isinstance(payload.get("categories"), list) else []
    products_text = product_lines(None)

    vision_candidates = _select_vision_images(doc_images, limit=8) if doc_images else []
    vision_blocks: list[dict[str, Any]] = []
    for img in vision_candidates:
        loaded = read_stored_image_base64(img.get("fileId", ""), img.get("imgFile", ""))
        if not loaded:
            continue
        media, b64 = loaded
        page_note = f"第 {img.get('page')} 页" if img.get("page") else "文档内嵌图"
        snippet_note = f"｜同页文字：{img.get('pageSnippet')}" if img.get("pageSnippet") else ""
        vision_blocks.append(
            {
                "type": "text",
                "text": f"【图片 {img['docImageId']}】来自「{img.get('fileName')}」{page_note}{snippet_note}",
            }
        )
        vision_blocks.append(
            {
                "type": "image_url",
                "image_url": {"url": f"data:{media};base64,{b64}"},
            }
        )

    use_vision = bool(vision_blocks)
    used_model = VISION_MODEL if use_vision else active_model()
    raw_trace_id = str(payload.get("traceId") or "").strip()
    trace_id = raw_trace_id or f"analyze_{datetime.now().strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:6]}"
    trace = CaseTrace(trace_id, "analyze", used_model)
    log_rel = str(trace.path.relative_to(LOG_DIR.parent.parent)).replace("\\", "/")

    doc_img_lines = []
    for img in doc_images:
        p_note = f"第{img.get('page')}页" if img.get("page") else "文档内嵌"
        s_note = f"｜同页摘录：{img.get('pageSnippet')}" if img.get("pageSnippet") else ""
        doc_img_lines.append(f"- {img['docImageId']}｜{img.get('fileName')}｜{p_note}{s_note}")

    user_parts = [
        f"detectMulti={'true' if detect_multi else 'false'}",
        f"extractFields={'true' if extract_fields else 'false'}",
        f"可选分类：{', '.join(str(c) for c in categories) or '智慧交运, 智慧路网, 智慧通网, Omni-T全域交通'}",
        "【可选产品目录】",
        products_text,
    ]
    if doc_img_lines:
        user_parts.extend(["", "【文档提取图片】", "\n".join(doc_img_lines)])
    user_parts.extend(["", "【原始资料】", raw_text[:12000] or "（文档无文字层，请直接结合附带的文档图片进行识别）"])
    user_content = "\n".join(user_parts)

    trace.event(
        "input",
        model=used_model,
        systemPrompt=_ANALYZE_PROMPT,
        prompt=user_content,
        request={
            "detectMulti": detect_multi,
            "extractFields": extract_fields,
            "categories": categories,
            "fileIds": file_ids,
            "attachedFiles": attached_meta,
            "rawInputLength": len(raw_input),
            "rawTextLength": len(raw_text),
            "docImageCount": len(doc_images),
            "visionImageCount": len(vision_blocks) // 2,
            "truncated": len(raw_text) > 12000,
        },
    )

    doc_img_by_id = {img["docImageId"]: img for img in doc_images}

    def _to_public_img(img: dict[str, Any]) -> dict[str, Any]:
        return {
            "id": img["imageId"],
            "docImageId": img["docImageId"],
            "name": img.get("caption") or img.get("imgFile") or "文档配图",
            "urlPath": img.get("urlPath") or "",
            "caption": img.get("caption") or "",
            "page": img.get("page") or 0,
            "fileName": img.get("fileName") or "",
        }

    def _call() -> dict[str, Any]:
        nonlocal used_model
        url = base_url()
        bypass_proxy(url)
        client = OpenAI(api_key=api_key(), base_url=url, timeout=60 if use_vision else 40)

        def _invoke(model_id: str, multimodal: bool):
            user_msg: Any = (
                [{"type": "text", "text": user_content}, *vision_blocks]
                if multimodal
                else user_content
            )
            return client.chat.completions.create(
                model=model_id,
                messages=[
                    {"role": "system", "content": _ANALYZE_PROMPT},
                    {"role": "user", "content": user_msg},
                ],
                temperature=0.1,
                max_tokens=3200,
                extra_body={"enable_thinking": False},
            )

        try:
            resp = _invoke(used_model, use_vision)
        except Exception as exc:  # noqa: BLE001
            if use_vision and raw_text:
                trace.event("retry", reason="多模态预处理调用失败，自动回退文本模型重试", error=str(exc))
                used_model = active_model()
                trace.model = used_model
                resp = _invoke(used_model, False)
            else:
                raise

        choice = resp.choices[0]
        raw_content = (choice.message.content or "").strip()
        usage_info = trace.add_usage(getattr(resp, "usage", None))
        trace.event(
            "model_output",
            model=used_model,
            text=raw_content,
            toolNames=[],
            finishedReason=str(getattr(choice, "finish_reason", "") or ""),
            usage=usage_info,
        )
        content = raw_content
        if content.startswith("```"):
            content = content.strip("`")
            if content.lower().startswith("json"):
                content = content[4:]
        try:
            parsed = json.loads(content)
        except json.JSONDecodeError:
            parsed = json.loads(repair_json(content))
        if not isinstance(parsed, dict):
            raise ValueError("预处理模型返回非 JSON 对象")
        raw_cases = parsed.get("cases") if isinstance(parsed.get("cases"), list) else []
        cleaned_cases = []
        for idx, item in enumerate(raw_cases[:10], start=1):
            if not isinstance(item, dict):
                continue
            raw_slice = str(item.get("rawSlice") or "").strip()
            title = str(item.get("title") or "").strip()
            brief = str(item.get("brief") or "").strip()
            if not raw_slice and not brief and not title:
                continue
            matched_imgs = []
            raw_img_ids = item.get("imageIds") if isinstance(item.get("imageIds"), list) else []
            for img_ref in raw_img_ids[:3]:
                found_img = doc_img_by_id.get(str(img_ref or "").strip())
                if found_img:
                    matched_imgs.append(_to_public_img(found_img))
            # 页码文字兜底匹配：若模型漏填 imageIds，但客户名/标题关键词正好命中某页摘录，自动挂载该页配图
            if not matched_imgs and doc_images:
                probe_keys = [
                    k
                    for k in [
                        str(item.get("customerDisplayName") or "").strip(),
                        title[:10],
                    ]
                    if len(k) >= 4
                ]
                for img in doc_images:
                    snip = str(img.get("pageSnippet") or "")
                    if snip and any(k in snip for k in probe_keys):
                        matched_imgs.append(_to_public_img(img))
                        if len(matched_imgs) >= 2:
                            break
            cleaned_cases.append(
                {
                    "id": str(item.get("id") or f"case_{idx}"),
                    "title": title or f"案例 {idx}",
                    "brief": brief or raw_slice[:60] or title,
                    "hasMetrics": bool(item.get("hasMetrics")),
                    "industry": str(item.get("industry") or "").strip(),
                    "anonymityMode": str(item.get("anonymityMode") or "").strip(),
                    "customerDisplayName": str(item.get("customerDisplayName") or "").strip(),
                    "challenge": str(item.get("challenge") or "").strip(),
                    "outcomes": str(item.get("outcomes") or "").strip(),
                    "productIds": item.get("productIds") if isinstance(item.get("productIds"), list) else [],
                    "categories": item.get("categories") if isinstance(item.get("categories"), list) else [],
                    "images": matched_imgs,
                    "rawSlice": raw_slice or brief or title,
                }
            )
        is_multi = detect_multi and len(cleaned_cases) >= 2
        fields = parsed.get("fields") if (not is_multi and isinstance(parsed.get("fields"), dict)) else None
        if isinstance(fields, dict) and isinstance(fields.get("imageIds"), list):
            fields["images"] = [
                _to_public_img(doc_img_by_id[str(k).strip()])
                for k in fields["imageIds"][:4]
                if str(k).strip() in doc_img_by_id
            ]
        return {
            "ok": True,
            "traceId": trace_id,
            "logFile": log_rel,
            "model": used_model,
            "usedVision": used_model == VISION_MODEL and use_vision,
            "isMultiCase": is_multi,
            "cases": cleaned_cases if is_multi else [],
            "fields": fields,
            "extractedImages": [_to_public_img(img) for img in doc_images],
        }

    outcome: dict[str, Any] | None = None
    try:
        outcome = await asyncio.to_thread(_call)
        return outcome
    except Exception as exc:  # noqa: BLE001
        outcome = {
            "ok": False,
            "traceId": trace_id,
            "logFile": log_rel,
            "error": f"{type(exc).__name__}: {exc}",
        }
        return outcome
    finally:
        if outcome is not None:
            trace.event(
                "output" if outcome.get("ok") else "error",
                ok=bool(outcome.get("ok")),
                elapsedSeconds=trace.elapsed(),
                usage=trace.usage,
                caseCount=len(outcome.get("cases") or []),
                isMultiCase=bool(outcome.get("isMultiCase")),
                hasFields=bool(outcome.get("fields")),
                extractedImageCount=len(doc_images),
                result=outcome,
            )

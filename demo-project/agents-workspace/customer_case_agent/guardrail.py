# -*- coding: utf-8 -*-
"""事实溯源、品牌合规和 HTML 编译。模型只交语义 JSON，样式由这里生成。"""
from __future__ import annotations

import re
from typing import Any

from .catalog import ARCHIVE, OWN_NAMES, product_by_id

BANNED = [
    "国家级",
    "世界级",
    "最高级",
    "最佳",
    "第一",
    "唯一",
    "首个",
    "独家",
    "顶级",
    "极品",
    "绝无仅有",
    "史无前例",
    "万能",
    "100%",
    "100％",
    "全网最低",
    "最先进",
    "销量第一",
    "零缺陷",
    "零故障",
    "永不",
    "终身",
    "保证",
    "大幅提升",
    "显著提升",
    "显著改善",
    "有效提高",
    "有效降低",
    "明显降低",
    "彻底解决",
    "大大降低",
    "行业领先",
    "品质卓越",
    "一站式赋能",
    "深得客户好评",
    "广泛应用于各行各业",
]
EXEMPT = re.compile(
    r"第一(?:季度|步|时间|批|期|阶段)|质量保证书|保修保证|100%\s*(?:全检|出厂检验|纯棉)|100％\s*(?:全检|出厂检验)"
)
PLACEHOLDER = re.compile(r"待补充|待完善|以合同为准|此处不写|TBD|TODO|暂无数据")
UNIT_NUMBER = re.compile(r"(\d+(?:\.\d+)?)\s*(?:%|％|倍|处|家|天|小时|秒|公里|座|台|套|吨|万元|年|个月)")
COMPANY = re.compile(r"[\u4e00-\u9fffA-Za-z0-9（）()]{2,40}(?:有限公司|股份有限公司|集团)")
REPLACEMENTS = [
    ("广泛应用于各行各业", "用于本次项目对应的工况"),
    ("一站式赋能", "按项目范围交付"),
    ("深得客户好评", "客户按验收范围完成了核对"),
    ("行业领先", "按项目要求交付"),
    ("品质卓越", "按约定规格交付"),
    ("大幅提升", "完成交付"),
    ("显著提升", "完成优化"),
    ("显著改善", "完成调整"),
    ("有效提高", "完成配置"),
    ("有效降低", "减少了相关人工操作"),
    ("明显降低", "减少了现场重复操作"),
    ("彻底解决", "应对了"),
    ("大大降低", "降低了"),
    ("零缺陷", "按检验记录交付"),
    ("零故障", "按联调记录运行"),
    ("最先进", "按本期方案"),
    ("销量第一", "已完成本期交付"),
    ("国家级", "按项目要求"),
    ("世界级", "按项目要求"),
    ("最高级", "按项目要求"),
    ("最佳", "按约定"),
    ("唯一", "本次"),
    ("首个", "本期"),
    ("独家", "本次"),
    ("顶级", "按约定"),
    ("极品", "按约定"),
    ("绝无仅有", "本次"),
    ("史无前例", "本期"),
    ("万能", "按范围"),
    ("全网最低", "按合同"),
    ("永不", "在约定服务期内"),
    ("终身", "在约定服务期内"),
    ("100%", "按检验记录"),
    ("100％", "按检验记录"),
    ("第一", "本次"),
    ("保证", "按验收范围"),
]


def _esc(value: Any) -> str:
    text = "" if value is None else str(value)
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def _walk_strings(node: Any):
    if isinstance(node, str):
        yield node
    elif isinstance(node, dict):
        for value in node.values():
            yield from _walk_strings(value)
    elif isinstance(node, list):
        for value in node:
            yield from _walk_strings(value)


def _mask_exempt(text: str) -> tuple[str, list[str]]:
    kept: list[str] = []

    def repl(match: re.Match) -> str:
        kept.append(match.group(0))
        return f"__EX{len(kept) - 1}__"

    return EXEMPT.sub(repl, text), kept


def _restore_exempt(text: str, kept: list[str]) -> str:
    for idx, value in enumerate(kept):
        text = text.replace(f"__EX{idx}__", value)
    return text


def find_banned(text: str) -> list[str]:
    masked, _kept = _mask_exempt(text)
    hits = []
    for word in BANNED:
        if word in masked and word not in hits:
            hits.append(word)
    return hits


def soften(text: str) -> str:
    masked, kept = _mask_exempt(text)
    for src, dst in REPLACEMENTS:
        masked = masked.replace(src, dst)
    return _restore_exempt(masked, kept)


def find_companies(text: str) -> list[str]:
    found = []
    for name in COMPANY.findall(text or ""):
        if any(own in name for own in OWN_NAMES):
            continue
        if name not in found:
            found.append(name)
    return found


def _numbers_in(text: str) -> list[str]:
    return [match.group(1) for match in UNIT_NUMBER.finditer(text or "")]


def _as_list(value: Any) -> list:
    return value if isinstance(value, list) else []


def _as_dict(value: Any) -> dict:
    return value if isinstance(value, dict) else {}


def _fold_cards_into_prose(ast: dict[str, Any]) -> None:
    """一期不排指标卡和速览表。模型若仍提交这些字段，折成普通句子写进正文。"""
    blob = "\n".join(
        piece
        for section in ast["sections"]
        for piece in [section["heading"], *section["paragraphs"], *section["bullets"]]
    )
    extra: list[str] = []

    def take(sentence: str, marker: str) -> None:
        nonlocal blob
        if not marker or marker in blob:
            return
        extra.append(sentence)
        blob += marker

    for row in ast["overviewCard"]:
        value = row["value"]
        sentence = f"{row['label']}：{value}" if row["label"] else value
        take(sentence, value)
    for metric in ast["metrics"]:
        value = metric["value"]
        sentence = f"{metric['label']}{value}" if metric["label"] else value
        if metric["context"]:
            sentence += f"。{metric['context']}"
        if sentence and sentence[-1] not in "。！？":
            sentence += "。"
        take(sentence, value)
    if extra:
        target = next((section for section in ast["sections"] if section["id"] == "value_reference"), None)
        if target is None and ast["sections"]:
            target = ast["sections"][-1]
        if target is None:
            ast["sections"].append(
                {
                    "id": "value_reference",
                    "heading": "已确认的交付事实",
                    "layout": "prose",
                    "paragraphs": extra,
                    "bullets": [],
                    "table": None,
                }
            )
        else:
            target["paragraphs"].extend(extra)
    ast["overviewCard"] = []
    ast["metrics"] = []
    ast["seo"] = {"seoTitle": "", "keywords": "", "seoDesc": ""}
    ast["tags"] = []


def normalize_ast(raw: dict[str, Any]) -> dict[str, Any]:
    sections = []
    for item in _as_list(raw.get("sections"))[:4]:
        if not isinstance(item, dict):
            continue
        section_id = str(item.get("id") or "background_pain")
        if section_id not in {
            "background_pain",
            "solution_selection",
            "delivery_process",
            "value_reference",
        }:
            section_id = "background_pain"
        layout = str(item.get("layout") or "prose")
        if layout not in {"prose", "bullets", "table"}:
            layout = "prose"
        table = item.get("table") if isinstance(item.get("table"), dict) else None
        default_heading = {
            "background_pain": "项目背景与痛点",
            "solution_selection": "方案如何对应痛点",
            "delivery_process": "交付与验收",
            "value_reference": "已确认的交付事实",
        }.get(section_id, "项目说明")
        heading = str(item.get("heading") or item.get("title") or "").strip() or default_heading
        paragraphs = [str(x).strip() for x in _as_list(item.get("paragraphs")) if str(x).strip()]
        if not paragraphs:
            content = item.get("content")
            if content is None:
                content = item.get("text") or item.get("body")
            if isinstance(content, str) and content.strip():
                paragraphs = [part.strip() for part in re.split(r"\n+", content) if part.strip()]
            else:
                paragraphs = [str(x).strip() for x in _as_list(content) if str(x).strip()]
        bullets = [str(x).strip() for x in _as_list(item.get("bullets")) if str(x).strip()]
        if not bullets:
            bullets = [
                str(x).strip()
                for x in _as_list(item.get("items") or item.get("points"))
                if str(x).strip()
            ]
        sections.append(
            {
                "id": section_id,
                "heading": heading,
                "layout": layout,
                "paragraphs": paragraphs,
                "bullets": bullets,
                "table": table,
            }
        )
    metrics = []
    for item in _as_list(raw.get("metrics"))[:4]:
        if not isinstance(item, dict):
            continue
        metrics.append(
            {
                "label": str(item.get("label") or "").strip(),
                "value": str(item.get("value") or "").strip(),
                "context": str(item.get("context") or "").strip(),
                "evidenceQuote": str(item.get("evidenceQuote") or "").strip(),
            }
        )
    quote = raw.get("customerQuote")
    if not isinstance(quote, dict) or not str(quote.get("text") or "").strip():
        quote = None
    else:
        quote = {
            "text": str(quote.get("text") or "").strip(),
            "attribution": str(quote.get("attribution") or "").strip(),
            "evidenceQuote": str(quote.get("evidenceQuote") or "").strip(),
        }
    placements = []
    for item in _as_list(raw.get("imagePlacements")):
        if not isinstance(item, dict):
            continue
        image_id = str(item.get("imageId") or "").strip()
        if not image_id:
            continue
        placements.append(
            {
                "imageId": image_id,
                "sectionId": str(item.get("sectionId") or "delivery_process"),
                "alt": str(item.get("alt") or "").strip(),
                "caption": str(item.get("caption") or "").strip(),
            }
        )
    seo = _as_dict(raw.get("seo"))
    tier = str(raw.get("tier") or "")
    if tier not in {"A_FULL_SIX_ELEMENTS", "B_LITE_GEO"}:
        tier = "A_FULL_SIX_ELEMENTS" if metrics or quote else "B_LITE_GEO"
    _JARGON = re.compile(r"(?:L1|L2|L3|AST|JSON|customerQuote|delivery_process|background_pain|solution_selection|value_reference|missingHints|imagePlacements)", re.I)
    suggested_refines = []
    for item in _as_list(raw.get("suggestedRefines")):
        text = str(item or "").strip().strip("。；;，,")
        if not text or len(text) < 2 or _JARGON.search(text):
            continue
        if len(text) > 14:
            text = text[:14].rstrip("，、 ")
        if text not in suggested_refines:
            suggested_refines.append(text)
        if len(suggested_refines) >= 4:
            break

    ast = {
        "tier": tier,
        "title": str(raw.get("title") or "").strip(),
        "summary": str(raw.get("summary") or "").strip(),
        "overviewCard": [
            {"label": str(x.get("label") or "").strip(), "value": str(x.get("value") or "").strip()}
            for x in _as_list(raw.get("overviewCard"))
            if isinstance(x, dict) and str(x.get("value") or "").strip()
        ][:6],
        "sections": sections,
        "metrics": metrics,
        "customerQuote": quote,
        "faq": [
            {
                "q": str(x.get("q") or x.get("question") or "").strip(),
                "a": str(x.get("a") or x.get("answer") or "").strip(),
            }
            for x in _as_list(raw.get("faq"))
            if isinstance(x, dict) and str(x.get("q") or x.get("question") or "").strip()
        ][:4],
        "imagePlacements": placements,
        "recommendedProductIds": [str(x) for x in _as_list(raw.get("recommendedProductIds"))][:3],
        "seo": {
            "seoTitle": str(seo.get("seoTitle") or "").strip(),
            "keywords": str(seo.get("keywords") or "").strip(),
            "seoDesc": str(seo.get("seoDesc") or "").strip(),
        },
        "tags": [str(x).strip() for x in _as_list(raw.get("tags")) if str(x).strip()][:6],
        "changeSummary": [str(x).strip() for x in _as_list(raw.get("changeSummary")) if str(x).strip()][:6],
        "missingHints": [
            {
                "dimension": str(x.get("dimension") or "素材").strip(),
                "tip": str(x.get("tip") or "").strip(),
                "upgradeImpact": str(x.get("upgradeImpact") or "medium"),
            }
            for x in _as_list(raw.get("missingHints"))
            if isinstance(x, dict) and str(x.get("tip") or "").strip()
        ][:3],
        "suggestedRefines": suggested_refines,
    }
    _fold_cards_into_prose(ast)
    return ast


def _contains_quote(corpus: str, quote: str) -> bool:
    if not quote:
        return False
    left = re.sub(r"\s+", "", corpus)
    right = re.sub(r"\s+", "", quote)
    return right in left


def _section_has_body(section: dict[str, Any]) -> bool:
    table = section.get("table") if isinstance(section.get("table"), dict) else {}
    return bool(section.get("paragraphs") or section.get("bullets") or table.get("rows"))


def validate(ast: dict[str, Any], *, corpus: str, anonymous: bool, company_names: list[str], image_ids: list[str]) -> list[dict[str, str]]:
    errors: list[dict[str, str]] = []
    public_text = "\n".join(
        _walk_strings({k: v for k, v in ast.items() if k not in {"missingHints", "suggestedRefines"}})
    )
    quote_text = ""
    if ast.get("customerQuote"):
        quote_text = ast["customerQuote"].get("text") or ""
    narrative = public_text.replace(quote_text, "")

    hits = find_banned(narrative)
    if hits:
        errors.append(
            {
                "code": "COMPLIANCE",
                "detail": "叙事正文含禁用表述：" + "、".join(hits[:6]),
                "fix": "删掉这些词，改成 L1 里的具体动作或工况，不要换一个绝对化近义词。",
            }
        )
    if PLACEHOLDER.search(public_text):
        errors.append(
            {
                "code": "PLACEHOLDER",
                "detail": "正文出现待补充、TBD 或暂无数据一类占位词。",
                "fix": "删掉占位句，把缺口只写进 missingHints。",
            }
        )
    for metric in ast["metrics"]:
        if not _contains_quote(corpus, metric["evidenceQuote"]) or not _contains_quote(
            metric["evidenceQuote"], re.sub(r"[^\d.]", "", metric["value"])[:8]
        ):
            # value may be like "12 处"; require digits of value to appear in evidence and evidence in corpus
            digits = re.findall(r"\d+(?:\.\d+)?", metric["value"])
            evidence_ok = _contains_quote(corpus, metric["evidenceQuote"]) and all(
                d in metric["evidenceQuote"] for d in digits
            )
            if not evidence_ok:
                errors.append(
                    {
                        "code": "UNGROUNDED_METRIC",
                        "detail": f"指标「{metric['label']} {metric['value']}」找不到 L1 原句。",
                        "fix": "evidenceQuote 必须逐字来自 L1，且包含这个数字；没有原句就删除该指标。",
                    }
                )
    quote = ast.get("customerQuote")
    if quote and not _contains_quote(corpus, quote.get("evidenceQuote") or quote.get("text") or ""):
        errors.append(
            {
                "code": "UNGROUNDED_QUOTE",
                "detail": "客户原话不在 L1 中。",
                "fix": "没有授权原话时 customerQuote 设为 null。",
            }
        )
    corpus_compact = re.sub(r"\s+", "", corpus)
    for number in _numbers_in(narrative):
        if number not in corpus_compact and number not in corpus:
            errors.append(
                {
                    "code": "UNGROUNDED_NUMBER",
                    "detail": f"正文出现 L1/L2/L3 中没有的数量「{number}」。",
                    "fix": "删掉这个数量，或改成材料里的原话。不要估算。",
                }
            )
            break
    if anonymous:
        leaked = [name for name in company_names if name and name in public_text]
        leaked += [name for name in find_companies(public_text) if name not in leaked]
        if leaked:
            errors.append(
                {
                    "code": "ANONYMITY",
                    "detail": "匿名模式下出现了疑似真实客户名称：" + "、".join(leaked[:3]),
                    "fix": "改成行业加地区或规模的脱敏称谓。",
                }
            )
    missing_images = [image_id for image_id in image_ids if image_id not in {x["imageId"] for x in ast["imagePlacements"]}]
    if missing_images:
        errors.append(
            {
                "code": "IMAGE",
                "detail": "还有图片没有编排：" + "、".join(missing_images),
                "fix": "把这些 imageId 全部写入 imagePlacements。",
            }
        )
    empty_sections = [section["id"] for section in ast["sections"] if not _section_has_body(section)]
    if empty_sections:
        errors.append(
            {
                "code": "EMPTY_SECTION",
                "detail": "这些章节没有正文：" + "、".join(empty_sections),
                "fix": "用 L1 里已经出现的事实写成 1 到 3 句或 2 到 4 条要点，不要留空。",
            }
        )
    if not ast["title"] or not ast["summary"] or len([section for section in ast["sections"] if _section_has_body(section)]) < 2:
        errors.append(
            {
                "code": "STRUCTURE",
                "detail": "案例名称、摘要或正文章节为空。",
                "fix": "输出 title、summary，以及至少 2 个有正文的 section。title 是案例名称，不要写 SEO。",
            }
        )
    return errors[:8]


def scrub(ast: dict[str, Any], *, corpus: str, anonymous: bool, company_names: list[str], display_name: str) -> dict[str, Any]:
    label = display_name.strip() or "该行业客户"

    def clean(text: str) -> str:
        text = soften(text)
        text = PLACEHOLDER.sub("", text)
        if anonymous:
            for name in company_names:
                text = text.replace(name, label)
            for name in find_companies(text):
                text = text.replace(name, label)
        kept = []
        for sentence in re.split(r"(?<=[。！？.!?])", text):
            numbers = _numbers_in(sentence)
            if numbers and any(number not in corpus for number in numbers):
                continue
            if find_banned(sentence):
                continue
            kept.append(sentence)
        return "".join(kept).strip()

    ast["summary"] = clean(ast["summary"])
    ast["title"] = clean(ast["title"]) or ast["summary"][:35]
    for card in ast["overviewCard"]:
        card["label"] = clean(card["label"])
        card["value"] = clean(card["value"])
    ast["overviewCard"] = [card for card in ast["overviewCard"] if card["value"]]
    for section in ast["sections"]:
        section["heading"] = clean(section["heading"]) or "项目说明"
        section["paragraphs"] = [clean(x) for x in section["paragraphs"] if clean(x)]
        section["bullets"] = [clean(x) for x in section["bullets"] if clean(x)]
        table = section.get("table")
        if isinstance(table, dict):
            table["headers"] = [clean(x) for x in _as_list(table.get("headers"))]
            table["rows"] = [[clean(cell) for cell in _as_list(row)] for row in _as_list(table.get("rows"))]
    kept_metrics = []
    for metric in ast["metrics"]:
        digits = re.findall(r"\d+(?:\.\d+)?", metric["value"])
        if _contains_quote(corpus, metric["evidenceQuote"]) and all(d in metric["evidenceQuote"] for d in digits):
            kept_metrics.append(metric)
    ast["metrics"] = kept_metrics
    quote = ast.get("customerQuote")
    if quote and not _contains_quote(corpus, quote.get("evidenceQuote") or quote.get("text") or ""):
        ast["customerQuote"] = None
    if not ast["metrics"] and not ast["customerQuote"]:
        ast["tier"] = "B_LITE_GEO"
    for faq in ast["faq"]:
        faq["q"] = clean(faq["q"])
        faq["a"] = clean(faq["a"])
    ast["faq"] = [faq for faq in ast["faq"] if faq["q"] and faq["a"]]
    ast["seo"] = {"seoTitle": "", "keywords": "", "seoDesc": ""}
    ast["tags"] = []
    return ast


def _figure(image: dict[str, str], alt: str, caption: str) -> str:
    src = image.get("url") or ""
    alt_text = alt or image.get("caption") or "项目现场"
    cap = caption or image.get("caption") or ""
    fig = (
        '<figure style="margin:14px 0 6px;">'
        f'<img src="{_esc(src)}" alt="{_esc(alt_text)}" '
        'style="max-width:100%;height:auto;border-radius:6px;display:block;" />'
    )
    if cap:
        fig += (
            '<figcaption style="margin-top:6px;font-size:12px;line-height:1.6;color:#64748b;">'
            f"{_esc(cap)}</figcaption>"
        )
    return fig + "</figure>"


def _paragraph(text: str) -> str:
    return f'<p style="margin:0 0 12px;font-size:15px;line-height:1.85;color:#334155;">{_esc(text)}</p>'


def _section_html(section: dict[str, Any], figures: list[str]) -> str:
    body = [_paragraph(para) for para in section["paragraphs"]]
    if section["layout"] == "table" and isinstance(section.get("table"), dict):
        headers = [str(cell) for cell in section["table"].get("headers") or []]
        for row in section["table"].get("rows") or []:
            pieces = []
            for index, cell in enumerate(row):
                cell_text = str(cell or "").strip()
                if not cell_text:
                    continue
                label = headers[index] if index < len(headers) else ""
                pieces.append(f"{label}：{cell_text}" if label else cell_text)
            if pieces:
                body.append(_paragraph("。".join(pieces) + "。"))
    for bullet in section["bullets"]:
        body.append(_paragraph(bullet))
    body.extend(figures)
    if not body:
        return ""
    return (
        f'<h2 style="margin:20px 0 8px;font-size:16px;font-weight:600;line-height:1.5;color:#0f172a;">{_esc(section["heading"])}</h2>'
        f"{''.join(body)}"
    )


def compile_html(
    ast: dict[str, Any],
    *,
    images: dict[str, dict[str, str]],
    product_ids: list[str],
    enabled_contact: bool,
) -> str:
    parts: list[str] = []
    figures_by_section: dict[str, list[str]] = {}
    used = set()
    for placement in ast["imagePlacements"]:
        image = images.get(placement["imageId"])
        if not image:
            continue
        used.add(placement["imageId"])
        figures_by_section.setdefault(placement["sectionId"], []).append(
            _figure(image, placement["alt"], placement["caption"])
        )
    leftover = [
        _figure(images[image_id], images[image_id].get("caption") or "项目实拍", images[image_id].get("caption") or "")
        for image_id in images
        if image_id not in used
    ]
    for index, section in enumerate(ast["sections"]):
        figures = figures_by_section.pop(section["id"], [])
        if index == len(ast["sections"]) - 1:
            figures.extend(leftover)
            leftover = []
        parts.append(_section_html(section, figures))
    if leftover:
        parts.append(
            '<h2 style="margin:20px 0 8px;font-size:16px;font-weight:600;line-height:1.5;color:#0f172a;">项目实拍</h2>'
            + "".join(leftover)
        )
    quote = ast.get("customerQuote")
    if quote:
        who = f'（{quote["attribution"]}）' if quote["attribution"] else ""
        parts.append(_paragraph(f'客户原话：“{quote["text"]}”{who}'))
    if ast["faq"]:
        parts.append(
            '<h2 style="margin:20px 0 8px;font-size:16px;font-weight:600;line-height:1.5;color:#0f172a;">采购方常问</h2>'
        )
        for item in ast["faq"]:
            parts.append(_paragraph(f"问：{item['q']} 答：{item['a']}"))
    chosen = []
    for pid in list(dict.fromkeys([*ast["recommendedProductIds"], *product_ids])):
        item = product_by_id(pid)
        if item and item not in chosen:
            chosen.append(item)
        if len(chosen) >= 3:
            break
    if chosen:
        parts.append(
            '<h2 style="margin:20px 0 8px;font-size:16px;font-weight:600;line-height:1.5;color:#0f172a;">相关产品</h2>'
        )
        for item in chosen:
            parts.append(
                '<p style="margin:0 0 8px;font-size:15px;line-height:1.85;color:#334155;">'
                f'<a href="{_esc(item["href"])}" style="color:#1d4ed8;text-decoration:none;">{_esc(item["name"])}</a>'
                f'：{_esc(item["spec"])}</p>'
            )
    if enabled_contact:
        parts.append(
            _paragraph(f'{ARCHIVE["brand"]}方案咨询：电话 {ARCHIVE["phone"]}。可按本次案例的工况继续核对配置范围。')
        )
    return (
        '<div style="font-family:Segoe UI,Microsoft YaHei,sans-serif;color:#1e293b;line-height:1.8;">'
        + "".join(parts)
        + "</div>"
    )

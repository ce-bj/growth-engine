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
        if extra.strip():
            l1_parts.append("本次补充：" + extra.strip())
        if not display and anonymous:
            display = "该行业客户"
    else:
        for image in _upload_images(form.get("images")):
            images[image["id"]] = image
        l1_parts.extend(
            [
                f"客户行业：{form.get('industry') or ''}",
                f"展示称谓：{display or '按行业自动脱敏'}",
                f"需求与交付：{form.get('challenge') or ''}",
                f"原始资料：{form.get('rawMaterial') or ''}",
                f"成果与原话：{form.get('outcomes') or ''}",
            ]
        )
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
        "【L3 产品目录】只允许使用这些 id",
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
    lines.append("请按系统提示先读取对应 Skill，再调用 compile_and_validate_case。必须输出案例名称 title、摘要 summary 和段落正文。不要写 SEO，不要输出指标卡。")
    return "\n".join(lines)


def _vision_block(url: str):
    """把用户上传的实拍图变成模型能看的图片块。矢量图和超大图不送。"""
    url = url or ""
    try:
        if url.startswith(("http://", "https://")):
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

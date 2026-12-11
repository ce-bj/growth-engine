# -*- coding: utf-8 -*-
"""客户案例 Agent 的四个工具。校验和编译在进程内完成，不交给模型写 HTML。"""
from __future__ import annotations

import json
from typing import Any

from agentscope.message import TextBlock
from agentscope.tool import ToolChunk
from json_repair import repair_json

from .guardrail import compile_html, normalize_ast, scrub, validate, _section_has_body
from .turn import get_turn

_STORE: dict[str, dict[str, Any]] = {}


def _chunk(payload: dict[str, Any]) -> ToolChunk:
    return ToolChunk(content=[TextBlock(text=json.dumps(payload, ensure_ascii=False))])


def _load_json(raw: str | dict[str, Any]) -> dict[str, Any]:
    if isinstance(raw, dict):
        return raw
    text = str(raw or "").strip()
    if text.startswith("```"):
        text = text.strip("`")
        if text.lower().startswith("json"):
            text = text[4:]
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        data = json.loads(repair_json(text))
    if not isinstance(data, dict):
        raise ValueError("案例 JSON 必须是对象")
    return data


def remember(trace_id: str, payload: dict[str, Any]) -> None:
    _STORE[trace_id] = payload


def recall(trace_id: str) -> dict[str, Any] | None:
    return _STORE.get(trace_id)


async def fetch_case_context() -> ToolChunk:
    """读取本轮已经准备好的网站档案、产品目录和任务约束。

    用户消息里已经给出【L2】【L3】时不要调用。仅在未来 A2A 只传了 ID、消息里没有档案时使用。
    """
    turn = get_turn()
    return _chunk(
        {
            "traceId": turn.trace_id,
            "mode": turn.mode,
            "archive": turn.archive_text,
            "products": turn.product_text,
            "allowWebSearch": turn.allow_web_search,
            "imageIds": list(turn.images),
        }
    )


async def web_search_industry_context(query: str) -> ToolChunk:
    """查询行业工况背景。只在 allowWebSearch=true 且一手资料极短时调用一次。

    Args:
        query: 行业或地区工况关键词，不要包含要编造的指标。
    """
    turn = get_turn()
    if not turn.allow_web_search:
        return _chunk(
            {
                "status": "skipped",
                "reason": "本轮未允许联网。请只使用 L1、L2、L3。",
            }
        )
    return _chunk(
        {
            "status": "skipped",
            "query": query,
            "reason": "一期没有接入外网搜索。不要引用任何网上的百分比、客户故事或图片，只写 L1 里的事实。",
        }
    )


async def get_case_draft_state(trace_id: str = "") -> ToolChunk:
    """按 traceId 取回上一版案例语义 JSON。仅在微调消息里没有当前 AST 时调用。

    Args:
        trace_id: 上一轮返回的 traceId。留空则使用本轮 traceId。
    """
    turn = get_turn()
    found = recall(trace_id or turn.trace_id)
    if not found:
        return _chunk({"status": "missing", "traceId": trace_id or turn.trace_id})
    return _chunk({"status": "ok", "traceId": found.get("traceId"), "ast": found.get("ast")})


def _finish(turn, ast: dict[str, Any], *, repaired: bool, removed: int) -> dict[str, Any]:
    contact = "400-800-1960" in turn.archive_text or "方案咨询" in turn.archive_text
    html = compile_html(
        ast,
        images=turn.images,
        product_ids=turn.product_ids,
        enabled_contact=contact,
    )
    result = {
        "ok": True,
        "traceId": turn.trace_id,
        "tier": ast["tier"],
        "title": ast["title"],
        "summary": ast["summary"],
        "bodyHtml": html,
        "seo": ast["seo"],
        "tags": ast["tags"],
        "changeSummary": ast["changeSummary"],
        "missingHints": ast["missingHints"],
        "compliancePassed": True,
        "retainedImageCount": len(turn.images),
        "removedComplianceCount": removed,
        "repaired": repaired,
        "ast": ast,
    }
    turn.result = {k: v for k, v in result.items() if k != "ast"}
    remember(turn.trace_id, result)
    return result


async def compile_and_validate_case(case_ast_json: str) -> ToolChunk:
    """校验客户案例语义 JSON，通过后编译成可发布正文。

    不要在这个参数里写 HTML。校验失败时按返回的 errors 修改后重新提交。

    Args:
        case_ast_json: 技能约定字段组成的 JSON 对象字符串。
    """
    turn = get_turn()
    try:
        ast = normalize_ast(_load_json(case_ast_json))
    except (ValueError, json.JSONDecodeError, TypeError) as exc:
        return _chunk({"status": "REJECTED", "errors": [{"code": "JSON", "detail": str(exc), "fix": "重新提交一个合法 JSON 对象。"}]})
    turn.last_ast = ast
    errors = validate(
        ast,
        corpus=turn.corpus,
        anonymous=turn.anonymous,
        company_names=turn.company_names,
        image_ids=list(turn.images),
    )
    if errors:
        turn.errors = errors
        return _chunk({"status": "REJECTED", "errors": errors})
    _finish(turn, ast, repaired=False, removed=0)
    return _chunk(
        {
            "status": "PASSED",
            "traceId": turn.trace_id,
            "tier": ast["tier"],
            "title": ast["title"],
            "summaryPreview": ast["summary"][:80],
        }
    )


def force_compile(turn) -> dict[str, Any] | None:
    """模型没能一次通过时，用确定性清洗兜底，保证不把违规稿返回给页面。"""
    if not turn.last_ast:
        return None
    before = json.dumps(turn.last_ast, ensure_ascii=False)
    ast = scrub(
        normalize_ast(turn.last_ast),
        corpus=turn.corpus,
        anonymous=turn.anonymous,
        company_names=turn.company_names,
        display_name=turn.display_name,
    )
    for image_id in turn.images:
        if image_id not in {item["imageId"] for item in ast["imagePlacements"]}:
            ast["imagePlacements"].append(
                {
                    "imageId": image_id,
                    "sectionId": "delivery_process",
                    "alt": turn.images[image_id].get("caption") or "项目实拍",
                    "caption": turn.images[image_id].get("caption") or "",
                }
            )
    ast["sections"] = [section for section in ast["sections"] if _section_has_body(section)]
    if not ast["summary"] or not ast["sections"]:
        return None
    removed = 0 if before == json.dumps(ast, ensure_ascii=False) else max(1, len(turn.errors))
    if "已按合规规则清理未通过校验的表述" not in ast["changeSummary"]:
        ast["changeSummary"] = [*ast["changeSummary"], "已按合规规则清理未通过校验的表述"][:6]
    return _finish(turn, ast, repaired=True, removed=removed)

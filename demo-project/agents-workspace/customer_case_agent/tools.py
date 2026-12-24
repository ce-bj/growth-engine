# -*- coding: utf-8 -*-
"""客户案例 Agent 的工具。校验和编译在进程内完成，不交给模型写 HTML。"""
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


# 本地验证用的知识画像。结构与知识库「知识画像 AI 总结」的输出一致。
# 测试和生产改为携带同样的入参请求知识画像查询接口，出参仍是这份结构。
_LOCAL_KNOWLEDGE_PROFILE: list[dict[str, Any]] = [
    {
        "fieldId": "company_name",
        "status": "ready",
        "value": "中交智运科技有限公司",
        "sources": [{"title": "公司信息", "quote": "中交智运科技有限公司，2009 年成立于重庆"}],
        "missingParts": ["资料未写统一社会信用代码"],
    },
    {
        "fieldId": "brand_name",
        "status": "ready",
        "value": "中文品牌：中交智运\n英文品牌：ZJZY ITS",
        "sources": [{"title": "品牌", "quote": "对外品牌统一为「中交智运」"}],
        "missingParts": ["资料未写注册商标号"],
    },
    {
        "fieldId": "company_profile",
        "status": "ready",
        "value": (
            "中交智运科技有限公司于 2009 年成立于重庆，对外品牌为「中交智运」。"
            "公司面向省市县交通运输局、公路事业发展中心和高速公路运营单位，交付智慧交运与智慧路网系统。\n"
            "买方主要是交通运输主管部门和公路管养单位。业务从货运治超、营运车辆监管，延伸到公路管养、农村公路、航道、公交出租，以及桥隧结构监测。\n"
            "交付方式是省市县多级部署，外场称重等站点接入，并做驻场联调。方案咨询电话 400-800-1960。"
        ),
        "sources": [
            {
                "title": "公司信息",
                "quote": "2009 年成立于重庆，面向交通运输主管部门与公路管养单位交付智慧交运与智慧路网系统",
            }
        ],
        "missingParts": ["资料未写办公地址", "资料未写人员规模"],
    },
    {
        "fieldId": "certificates",
        "status": "ready",
        "value": "已确认资质：CMMI 3 级；信息系统建设和服务能力 CS3；ISO 9001。",
        "sources": [{"title": "资质证书", "quote": "CMMI 3 级、信息系统建设和服务能力 CS3、ISO 9001"}],
        "missingParts": ["资料未写证书编号和有效期"],
    },
    {
        "fieldId": "brand_tone",
        "status": "ready",
        "value": (
            "对外只使用「中交智运」。语气面向政企和工程采购，专业、克制。\n"
            "介绍公司和案例时写清买方、工况、产品名称和已经发生的交付，不把公司介绍写成口号，也不用无法核对的增幅代替事实。"
        ),
        "sources": [{"title": "品牌", "quote": "表述专业克制，面向政企与工程采购"}],
        "missingParts": ["资料未写品牌口号"],
    },
    {
        "fieldId": "main_business",
        "status": "ready",
        "value": (
            "非现场治超：面向交通运输综合执法，交付不停车称重超限检测、北斗动态终端核验、大件运输许可比对和源头企业电子围栏。\n"
            "营运车辆监管：面向重点营运车辆，交付实时定位、历史轨迹回查，以及疲劳、超速的分级预警闭环。\n"
            "公路管养：面向公路管养和高速公路运营单位，交付路网运行监测、养护巡检工单和极端天气保通联动。\n"
            "农村公路：交付路产台账、乡村养护巡查和安防设施一张图。\n"
            "客运与城市交通：交付巡游出租的出车率、电召调度和服务质量考核，以及公交发车计划、到站预测和客流分析。\n"
            "航道与结构物：交付航道尺度监测、航标遥测和船闸调度；交付桥梁挠度、索力、伸缩缝监测，以及隧道衬砌、渗漏和机电状态监测。\n"
            "建设与养护：交付公路建设进度、质量安全和养护计划的同一套台账。"
        ),
        "sources": [
            {
                "title": "主营业务",
                "quote": "交付非现场治超、营运车辆联网联控、智慧公路管养与四好农村路信息化",
            },
            {
                "title": "非现场治超综合执法系统",
                "quote": "不停车称重超限检测、北斗动态终端核验、大件运输许可自动比对、源头企业电子围栏",
            },
        ],
        "missingParts": ["资料未写各业务线的合同额或收入占比"],
    },
    {
        "fieldId": "service_advantages",
        "status": "ready",
        "value": (
            "按省市县多级部署同一套业务系统，主管部门、公路管理单位和运营单位可以分层使用。\n"
            "外场侧重称重站点接入，把不停车称重、抓拍和许可核验接到执法或监管平台。\n"
            "上线阶段提供驻场联调，按项目范围完成站点接入、数据互通和验收配合。资料未写响应时效和质保年限。"
        ),
        "sources": [{"title": "产品与服务优势", "quote": "省市县多级部署、称重站点接入及驻场联调"}],
        "missingParts": ["资料未写响应时效", "资料未写质保年限"],
    },
    {
        "fieldId": "contact_phone",
        "status": "ready",
        "value": "方案咨询电话：400-800-1960",
        "sources": [{"title": "公司信息", "quote": "方案咨询 400-800-1960"}],
        "missingParts": ["资料未写咨询邮箱和办公地址"],
    },
]


_L2_FIELD_GROUPS = {
    "companyInfo": ("company_name", "company_profile", "contact_phone"),
    "certificates": ("certificates",),
    "brand": ("brand_name", "brand_tone"),
    "mainBusiness": ("main_business",),
    "advantages": ("service_advantages",),
}


def knowledge_profile_l2_text(enabled_keys: list[str] | None = None) -> str:
    """把知识画像里已确认的字段收成模型能直接当 L2 用的文本。"""
    allowed = None
    if enabled_keys is not None:
        allowed = set()
        for key in enabled_keys:
            allowed.update(_L2_FIELD_GROUPS.get(key, ()))
    lines = ["以下字段 status=ready，可以写入我方企业事实。未列出的字段不要补写。"]
    gaps: list[str] = []
    for item in _LOCAL_KNOWLEDGE_PROFILE:
        if allowed is not None and item["fieldId"] not in allowed:
            continue
        if item["status"] != "ready":
            continue
        lines.append(f"- {item['fieldId']}：{item['value']}")
        gaps.extend(item.get("missingParts") or [])
    if gaps:
        lines.append("这些信息没有依据，不要写进案例：" + "、".join(dict.fromkeys(gaps)) + "。")
    return "\n".join(lines)


def _profile_field_ids(raw: str) -> list[str]:
    found: list[str] = []
    for piece in str(raw or "").replace("，", ",").split(","):
        field_id = piece.strip()
        if field_id and field_id not in found:
            found.append(field_id)
    return found


def _local_knowledge_profile(task_id: str, field_ids: list[str]) -> dict[str, Any]:
    chosen = _LOCAL_KNOWLEDGE_PROFILE
    if field_ids:
        by_id = {item["fieldId"]: item for item in _LOCAL_KNOWLEDGE_PROFILE}
        chosen = []
        for field_id in field_ids:
            found = by_id.get(field_id)
            if found:
                chosen.append(found)
            else:
                chosen.append(
                    {
                        "fieldId": field_id,
                        "status": "missing",
                        "value": "",
                        "sources": [],
                        "note": "本地知识画像没有这个字段",
                    }
                )
    return {"taskId": task_id, "results": chosen, "warnings": []}


async def query_knowledge_profile(
    task_id: str = "",
    language: str = "zh-CN",
    company_name: str = "",
    field_ids: str = "",
) -> ToolChunk:
    """查询企业知识画像。出参就是知识画像结果。

    测试和生产在这里携带入参请求知识库的知识画像查询接口。
    本地验证不发起请求，直接返回写死的中交智运知识画像。
    只把 status 为 ready 的 value 当作已确认企业事实，用法与 L2 相同。

    Args:
        task_id: 调用方任务标识，原样写回。
        language: 输出语言。本地画像只有中文。
        company_name: 企业名称。本地不按名称切换，仍返回演示站点画像。
        field_ids: 逗号分隔的字段 ID。留空则返回全部已确认字段。
    """
    del language, company_name
    return _chunk(_local_knowledge_profile(str(task_id or "").strip(), _profile_field_ids(field_ids)))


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
    compile_ctx = {
        "images": dict(turn.images),
        "productIds": list(turn.product_ids),
        "enabledContact": contact,
        "displayName": turn.display_name,
        "industryLabel": turn.industry_label,
    }
    html = compile_html(
        ast,
        images=turn.images,
        product_ids=turn.product_ids,
        enabled_contact=contact,
        layout_style=turn.layout_style,
        theme_color=turn.theme_color,
        keep_images_in_plain=turn.keep_images_in_plain,
        display_name=turn.display_name,
        industry_label=turn.industry_label,
    )
    result = {
        "ok": True,
        "traceId": turn.trace_id,
        "tier": ast["tier"],
        "title": ast["title"],
        "summary": ast["summary"],
        "bodyHtml": html,
        "layoutStyle": turn.layout_style,
        "themeColor": turn.theme_color,
        "keepImagesInPlain": turn.keep_images_in_plain,
        "seo": ast["seo"],
        "tags": ast["tags"],
        "changeSummary": ast["changeSummary"],
        "missingHints": ast["missingHints"],
        "suggestedRefines": ast.get("suggestedRefines") or [],
        "compliancePassed": True,
        "retainedImageCount": len(turn.images),
        "removedComplianceCount": removed,
        "repaired": repaired,
        "ast": ast,
        "compileContext": compile_ctx,
    }
    turn.result = {k: v for k, v in result.items() if k not in {"ast", "compileContext"}}
    remember(turn.trace_id, result)
    return result


def rerender_cached_case(
    trace_id: str,
    *,
    layout_style: str = "case_review",
    theme_color: str = "#2563eb",
    keep_images_in_plain: bool = True,
) -> dict[str, Any]:
    """进程内 0 模型调用、0 Token 重编译已缓存的案例 AST，实现预览与任务箱实时秒切版式。"""
    cached = recall(str(trace_id or "").strip())
    if not cached or not isinstance(cached.get("ast"), dict):
        return {"ok": False, "error": "未找到该案例的语义缓存，请重新生成后再切换样式"}
    ctx = cached.get("compileContext") or {}
    html = compile_html(
        cached["ast"],
        images=ctx.get("images") or {},
        product_ids=ctx.get("productIds") or [],
        enabled_contact=bool(ctx.get("enabledContact", True)),
        layout_style=layout_style,
        theme_color=theme_color,
        keep_images_in_plain=keep_images_in_plain,
        display_name=str(ctx.get("displayName") or ""),
        industry_label=str(ctx.get("industryLabel") or ""),
    )
    cached["bodyHtml"] = html
    cached["layoutStyle"] = layout_style
    cached["themeColor"] = theme_color
    cached["keepImagesInPlain"] = bool(keep_images_in_plain)
    return {
        "ok": True,
        "traceId": trace_id,
        "bodyHtml": html,
        "layoutStyle": layout_style,
        "themeColor": theme_color,
        "keepImagesInPlain": bool(keep_images_in_plain),
    }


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

# -*- coding: utf-8 -*-
"""一次客户案例请求一份 JSONL，方便按 traceId 回看输入、模型往返和工具结果。"""
from __future__ import annotations

import inspect
import json
import re
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from agentscope.middleware import MiddlewareBase

LOG_DIR = Path(__file__).resolve().parents[2] / "logs" / "customer-case"
_LOCK = threading.Lock()
_SECRET = re.compile(r"(sk-[A-Za-z0-9_\-]{8,}|Bearer\s+[A-Za-z0-9._\-]{8,})")
_DATA_URL = re.compile(r"data:(?:image|application|text)/[A-Za-z0-9.+-]+(?:;[^\"'\s]{0,80})?,[^\"'\s]{20,}")


def _now() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="milliseconds")


def redact(value: Any, limit: int = 200_000) -> Any:
    """去掉密钥和 data URL，避免日志里出现 API key 或整张图。"""
    if isinstance(value, dict):
        return {str(k): redact(v, limit) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [redact(v, limit) for v in value]
    if not isinstance(value, str):
        return value
    text = _SECRET.sub("[redacted]", value)
    text = _DATA_URL.sub(lambda match: f"[data-url {len(match.group(0))} chars]", text)
    if len(text) > limit:
        return text[:limit] + f"...[truncated {len(text) - limit} chars]"
    return text


def _safe_name(trace_id: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_.-]", "_", trace_id or "unknown")
    return cleaned[:80] or "unknown"


def _trace_path(trace_id: str) -> Path:
    return LOG_DIR / f"{_safe_name(trace_id)}.jsonl"


def _clip(text: Any, limit: int = 36) -> str:
    cleaned = re.sub(r"\s+", " ", str(text or "")).strip()
    if len(cleaned) <= limit:
        return cleaned
    return cleaned[:limit].rstrip() + "…"


def _loads(value: Any) -> dict[str, Any]:
    if isinstance(value, dict):
        return value
    if not isinstance(value, str) or not value.strip():
        return {}
    try:
        parsed = json.loads(value)
    except json.JSONDecodeError:
        return {}
    if isinstance(parsed, str):
        try:
            parsed = json.loads(parsed)
        except json.JSONDecodeError:
            return {}
    return parsed if isinstance(parsed, dict) else {}


def _compile_status(record: dict[str, Any]) -> str:
    payload = _loads(record.get("output"))
    status = str(payload.get("status") or "")
    if status:
        return status
    preview = f"{record.get('preview') or ''} {record.get('output') or ''}"
    if "PASSED" in preview:
        return "PASSED"
    if "REJECTED" in preview:
        return "REJECTED"
    return ""


def _describe_fixed(record: dict[str, Any]) -> str | None:
    """生成和优化只用四句固定进度，不带这篇案例的内容。"""
    kind = record.get("kind")
    name = record.get("name")
    if kind == "input":
        return "已收到材料"
    if kind == "tool_call" and name == "Skill":
        return "正在组织正文"
    if kind == "model_output":
        names = record.get("toolNames") or []
        if "Skill" in names:
            return "正在组织正文"
        if "compile_and_validate_case" in names:
            return "正在核对事实"
        return None
    if kind == "tool_call" and name == "compile_and_validate_case":
        return "正在核对事实"
    if kind == "tool_result" and name == "compile_and_validate_case":
        if _compile_status(record) == "PASSED":
            return "正在整理成预览"
        return "正在核对事实"
    if kind == "force_compile" and record.get("passed"):
        return "正在整理成预览"
    if kind == "model_error":
        return "模型这次没有正常返回"
    return None


def _refine_focus(instruction: str) -> str | None:
    text = instruction or ""
    parts = [part.strip() for part in re.split(r"[；;]", text) if part.strip()]
    if len(parts) > 1:
        return "按这几条逐项改，其他不动"
    if re.search(r"痛点写具体|原来的做法|现场约束", text):
        return "只改痛点，写成原来的做法和卡点"
    if re.search(r"结果写成一句|完整句|已有成果|已有的数字", text):
        return "只把已有成果写成完整句子"
    if re.search(r"突出选型理由|为什么选", text):
        return "只强化方案选型理由，其他不动"
    if re.search(r"精简篇幅|精简字数|缩短|压缩", text):
        return "精简重复表述，保住关键事实和数字"
    if re.search(r"改短标题|标题更精炼|优化标题", text):
        return "只改短案例名称，正文不动"
    if re.search(r"去掉空话|不能被引用的空话|显著提升", text):
        return "删掉不能被引用的空话"
    if re.search(r"补采购两问|采购方选型|采购方会问", text):
        return "只补采购方会问的问题"
    return "只改要求里点到的部分"


def _describe_refine(record: dict[str, Any]) -> str | None:
    """微调进度从这次日志的短字段里抽一句，不送出正文和提示词。"""
    kind = record.get("kind")
    name = record.get("name")
    if kind == "input":
        request = record.get("request") if isinstance(record.get("request"), dict) else {}
        instruction = _clip(request.get("instruction") or "", 36)
        return f"按你的要求改：{instruction}" if instruction else "已收到微调要求"
    if kind == "tool_call" and name == "Skill":
        request = record.get("request") if isinstance(record.get("request"), dict) else {}
        return _refine_focus(str(request.get("instruction") or ""))
    if kind == "tool_call" and name == "web_search_industry_context":
        query = _clip(_loads(record.get("input")).get("query") or "", 24)
        if query:
            return f"查了「{query}」，这一期不会真的上网"
        return "这一期不会真的上网"
    if kind == "tool_call" and name == "compile_and_validate_case":
        return "正在按这个要求改"
    if kind == "tool_result" and name == "compile_and_validate_case":
        status = _compile_status(record)
        if status == "REJECTED":
            errors = _loads(record.get("output")).get("errors") or []
            detail = ""
            if errors and isinstance(errors[0], dict):
                detail = errors[0].get("detail") or errors[0].get("code") or ""
            detail = _clip(detail, 42)
            return f"这版没过：{detail}" if detail else "这版没过，正在按提示改"
        if status == "PASSED":
            return "改完了，可以看预览"
        return None
    if kind == "model_output":
        text = _clip(record.get("text") or "", 80)
        return text or None
    if kind == "retry":
        return "这张图没能送进模型，改为按文字写图片说明"
    if kind == "force_compile" and record.get("passed"):
        return "已按规则整理成可预览的正文"
    if kind == "model_error":
        return "模型这次没有正常返回"
    return None


def _describe_activity(record: dict[str, Any]) -> str | None:
    """把排查日志收成给页面看的一句话。不返回提示词、正文或报错原文。"""
    mode = record.get("mode")
    if mode == "refine":
        return _describe_refine(record)
    if mode in {"create", "optimize"}:
        return _describe_fixed(record)
    return None


def latest_seq(trace_id: str) -> int:
    """返回日志行数。同一次 trace 里每次请求都会把序号从 1 重新计，不能拿记录里的 seq 当游标。"""
    path = _trace_path(trace_id)
    if not path.is_file():
        return 0
    return sum(1 for raw in path.read_text(encoding="utf-8").splitlines() if raw.strip())


def read_activity(trace_id: str, after_seq: int = 0) -> dict[str, Any]:
    path = _trace_path(trace_id)
    if not path.is_file():
        return {"seq": 0, "lines": []}
    lines: list[dict[str, Any]] = []
    instruction = ""
    index = 0
    for raw in path.read_text(encoding="utf-8").splitlines():
        if not raw.strip():
            continue
        index += 1
        try:
            record = json.loads(raw)
        except json.JSONDecodeError:
            continue
        if record.get("kind") == "input":
            request = record.get("request") if isinstance(record.get("request"), dict) else {}
            instruction = str(request.get("instruction") or "")
        if index <= after_seq:
            continue
        text = _describe_activity(record)
        if (
            record.get("mode") == "refine"
            and record.get("kind") == "tool_call"
            and record.get("name") == "Skill"
        ):
            text = _refine_focus(instruction)
        if text and (not lines or lines[-1]["text"] != text):
            lines.append({"seq": index, "text": text})
    return {"seq": index, "lines": lines}


class CaseTrace:
    def __init__(self, trace_id: str, mode: str, model: str = ""):
        self.trace_id = trace_id or "unknown"
        self.mode = mode
        self.model = model
        self.path = LOG_DIR / f"{_safe_name(self.trace_id)}.jsonl"
        self.started = time.perf_counter()
        self.seq = 0
        self.usage = {"inputTokens": 0, "outputTokens": 0, "modelCalls": 0, "toolCalls": 0}

    def event(self, kind: str, **payload: Any) -> None:
        self.seq += 1
        record = {
            "ts": _now(),
            "seq": self.seq,
            "traceId": self.trace_id,
            "mode": self.mode,
            "kind": kind,
            **redact(payload),
        }
        line = json.dumps(record, ensure_ascii=False, default=str)
        LOG_DIR.mkdir(parents=True, exist_ok=True)
        with _LOCK:
            with self.path.open("a", encoding="utf-8") as handle:
                handle.write(line + "\n")
        self._console(kind, record)

    def add_usage(self, usage: Any) -> dict[str, int] | None:
        if usage is None:
            return None
        inp = int(getattr(usage, "input_tokens", None) or getattr(usage, "prompt_tokens", 0) or 0)
        out = int(getattr(usage, "output_tokens", None) or getattr(usage, "completion_tokens", 0) or 0)
        self.usage["inputTokens"] += inp
        self.usage["outputTokens"] += out
        self.usage["modelCalls"] += 1
        return {
            "inputTokens": inp,
            "outputTokens": out,
            "cacheInputTokens": int(getattr(usage, "cache_input_tokens", 0) or 0),
            "timeSeconds": round(float(getattr(usage, "time", 0) or 0), 3),
        }

    def elapsed(self) -> float:
        return round(time.perf_counter() - self.started, 2)

    def _console(self, kind: str, record: dict) -> None:
        if kind == "model_output":
            usage = record.get("usage") or {}
            print(
                f"[customer-case] {self.trace_id} 模型返回 "
                f"in={usage.get('inputTokens', 0)} out={usage.get('outputTokens', 0)} "
                f"tools={record.get('toolNames') or []}",
                flush=True,
            )
        elif kind == "tool_result":
            print(
                f"[customer-case] {self.trace_id} 工具 {record.get('name')} "
                f"{record.get('state')} {record.get('preview', '')}",
                flush=True,
            )
        elif kind in {"output", "error"}:
            print(
                f"[customer-case] {self.trace_id} {kind} ok={record.get('ok')} "
                f"{self.elapsed()}s {self.path.name}",
                flush=True,
            )


def _text_of(content: Any) -> str:
    if content is None:
        return ""
    if isinstance(content, str):
        return content
    parts: list[str] = []
    for block in content:
        text = getattr(block, "text", None)
        if text:
            parts.append(text)
    return "\n".join(parts)


def _view_message(msg: Any) -> dict[str, Any]:
    blocks: list[Any] = []
    content = getattr(msg, "content", None)
    if isinstance(content, str):
        blocks.append(redact(content))
    elif isinstance(content, list):
        for block in content:
            kind = getattr(block, "type", "")
            if kind == "tool_call":
                blocks.append({
                    "type": "tool_call",
                    "name": getattr(block, "name", ""),
                    "input": redact(getattr(block, "input", "")),
                })
            elif getattr(block, "text", None):
                blocks.append({"type": kind or "text", "text": redact(block.text)})
            else:
                blocks.append({"type": kind or type(block).__name__})
    return {
        "name": getattr(msg, "name", ""),
        "role": getattr(msg, "role", ""),
        "content": blocks,
    }


def _view_model(response: Any) -> dict[str, Any]:
    content = getattr(response, "content", None) or []
    texts: list[str] = []
    tools: list[dict[str, str]] = []
    for block in content:
        kind = getattr(block, "type", "")
        if kind == "tool_call":
            tools.append({
                "name": getattr(block, "name", ""),
                "input": redact(getattr(block, "input", "")),
            })
        elif getattr(block, "text", None):
            texts.append(redact(block.text))
    return {
        "text": "\n".join(texts),
        "toolCalls": tools,
        "toolNames": [item["name"] for item in tools],
        "finishedReason": str(getattr(response, "finished_reason", "") or ""),
    }


class CaseTraceMiddleware(MiddlewareBase):
    def __init__(self, trace: CaseTrace):
        self.trace = trace

    async def on_model_call(self, agent, input_kwargs, next_handler):
        model = input_kwargs.get("current_model")
        model_name = getattr(model, "model", "") or self.trace.model
        messages = input_kwargs.get("messages") or []
        self.trace.event(
            "model_input",
            model=model_name,
            messageCount=len(messages),
            messages=[_view_message(item) for item in messages],
        )
        try:
            result = await next_handler()
        except Exception as exc:
            self.trace.event("model_error", model=model_name, error=f"{type(exc).__name__}: {exc}")
            raise
        if inspect.isasyncgen(result):
            async def watch():
                last = None
                try:
                    async for chunk in result:
                        last = chunk
                        yield chunk
                except Exception as exc:
                    self.trace.event("model_error", model=model_name, error=f"{type(exc).__name__}: {exc}")
                    raise
                self._finish_model(last, model_name)
            return watch()
        self._finish_model(result, model_name)
        return result

    def _finish_model(self, response: Any, model_name: str) -> None:
        if response is None:
            self.trace.event("model_output", model=model_name, text="", toolNames=[])
            return
        viewed = _view_model(response)
        viewed["model"] = model_name
        viewed["usage"] = self.trace.add_usage(getattr(response, "usage", None))
        self.trace.event("model_output", **viewed)

    async def on_acting(self, agent, input_kwargs, next_handler):
        call = input_kwargs.get("tool_call")
        name = getattr(call, "name", "") or "tool"
        self.trace.usage["toolCalls"] += 1
        self.trace.event("tool_call", name=name, input=getattr(call, "input", ""))
        last = None
        try:
            async for item in next_handler():
                last = item
                yield item
        except Exception as exc:
            self.trace.event(
                "tool_result",
                name=name,
                state="error",
                output=f"{type(exc).__name__}: {exc}",
                preview=str(exc)[:160],
            )
            raise
        text = _text_of(getattr(last, "content", None))
        preview = text.replace("\n", " ")[:160]
        self.trace.event(
            "tool_result",
            name=name,
            state=str(getattr(last, "state", "") or ""),
            output=text,
            preview=preview,
        )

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


def _describe_activity(record: dict[str, Any]) -> str | None:
    """把排查日志收成给页面看的一句话。不返回提示词、正文或报错原文。"""
    kind = record.get("kind")
    mode = record.get("mode")
    if kind == "input":
        return {
            "create": "已收到材料，开始写这篇案例",
            "optimize": "已读到当前案例，开始整理",
            "refine": "已收到微调要求，只改你点到的部分",
        }.get(mode, "已开始处理")
    if kind == "tool_call":
        name = record.get("name")
        if name == "Skill":
            return "正在读取这次要用的写法"
        if name == "compile_and_validate_case":
            return "正在核对事实、图片和禁用词"
        return None
    if kind == "tool_result":
        name = record.get("name")
        preview = str(record.get("preview") or "")
        if name == "Skill":
            return "写法要求已经读完"
        if name == "compile_and_validate_case" and "PASSED" in preview:
            return "这一版通过了校验，正在放进预览"
        if name == "compile_and_validate_case" and "REJECTED" in preview:
            return "有一处没通过，正在按提示改"
        return None
    if kind == "retry":
        return "这张图没能送进模型，改为按文字写图片说明"
    if kind == "force_compile" and record.get("passed"):
        return "已按规则整理成可预览的正文"
    if kind == "model_error":
        return "模型这次没有正常返回"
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
    checks = 0
    index = 0
    for raw in path.read_text(encoding="utf-8").splitlines():
        if not raw.strip():
            continue
        index += 1
        if index <= after_seq:
            continue
        try:
            record = json.loads(raw)
        except json.JSONDecodeError:
            continue
        text = _describe_activity(record)
        if (
            record.get("kind") == "tool_call"
            and record.get("name") == "compile_and_validate_case"
        ):
            checks += 1
            text = "正在核对事实、图片和禁用词" if checks == 1 else f"第 {checks} 次核对事实和图片"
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
        inp = int(getattr(usage, "input_tokens", 0) or 0)
        out = int(getattr(usage, "output_tokens", 0) or 0)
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

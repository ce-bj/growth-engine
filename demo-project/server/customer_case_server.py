# -*- coding: utf-8 -*-
"""客户案例 Agent 的独立服务。不走 AI 运营助手。"""
from __future__ import annotations

import asyncio
import sys
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

DEMO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(DEMO_ROOT / "agents-workspace"))

from customer_case_agent.config import (  # noqa: E402
    ensure_model_resolved,
    load_env_file,
    model_note,
    resolve_model,
)

load_env_file(DEMO_ROOT / ".env.server")

import agentscope  # noqa: E402
from customer_case_agent.agent import AGENT_NAME  # noqa: E402
from customer_case_agent.config import active_model  # noqa: E402
from customer_case_agent.runner import analyze_material, run_case  # noqa: E402
from customer_case_agent.tools import rerender_cached_case  # noqa: E402
from customer_case_agent.trace_log import LOG_DIR, latest_seq, read_activity  # noqa: E402

app = FastAPI(title="客户案例 Agent")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class CaseRunRequest(BaseModel):
    mode: str = "create"
    traceId: str = ""
    form: dict = Field(default_factory=dict)
    source: dict | None = None
    extra: str = ""
    enabledL2: list[str] = Field(default_factory=list)
    existingTitles: list[str] = Field(default_factory=list)
    instruction: str = ""
    currentDraft: dict | None = None
    layoutStyle: str = "case_review"
    themeColor: str = "#2563eb"
    keepImagesInPlain: bool = True


class CaseRerenderRequest(BaseModel):
    traceId: str = ""
    layoutStyle: str = "case_review"
    themeColor: str = "#2563eb"
    keepImagesInPlain: bool = True


@app.on_event("startup")
def _startup() -> None:
    print(f"[customer-case] AgentScope {agentscope.__version__} · {AGENT_NAME}", flush=True)
    try:
        model, note = resolve_model()
        print(f"[customer-case] model={model} · {note}", flush=True)
    except Exception as exc:  # noqa: BLE001
        print(f"[customer-case] 启动模型探测失败，将在首次请求时重试：{exc}", flush=True)
    print(f"[customer-case] log={LOG_DIR}", flush=True)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "agent": AGENT_NAME,
        "agentscope": agentscope.__version__,
        "preferredModel": "qwen3.7-plus",
        "model": active_model(),
        "note": model_note(),
        "logDir": str(LOG_DIR),
    }


@app.get("/api/customer-case/trace/{trace_id}")
def trace_activity(trace_id: str, after: int = 0, peek: int = 0):
    """给等待中的页面看真实步骤。peek 只返回当前序号，避免把上一轮步骤再播一遍。"""
    if peek:
        return {"seq": latest_seq(trace_id), "lines": []}
    return read_activity(trace_id, after)


class MaterialAnalyzeRequest(BaseModel):
    rawText: str = ""
    detectMulti: bool = True
    extractFields: bool = False
    categories: list[str] = Field(default_factory=list)


@app.post("/api/customer-case/analyze-material")
async def analyze(req: MaterialAnalyzeRequest):
    try:
        await asyncio.to_thread(ensure_model_resolved)
    except Exception as exc:  # noqa: BLE001
        return JSONResponse({"ok": False, "error": str(exc)}, status_code=502)
    result = await analyze_material(req.model_dump())
    return JSONResponse(result, status_code=200 if result.get("ok") else 502)


@app.post("/api/customer-case/run")
async def run(req: CaseRunRequest):
    try:
        await asyncio.to_thread(ensure_model_resolved)
    except Exception as exc:  # noqa: BLE001
        return JSONResponse({"ok": False, "error": str(exc)}, status_code=502)
    result = await run_case(req.model_dump())
    return JSONResponse(result, status_code=200 if result.get("ok") else 502)


@app.post("/api/customer-case/rerender")
async def rerender(req: CaseRerenderRequest):
    """基于已缓存语义 AST 做 0 模型调用实时换版式 / 换主色。"""
    result = rerender_cached_case(
        req.traceId,
        layout_style=req.layoutStyle,
        theme_color=req.themeColor,
        keep_images_in_plain=req.keepImagesInPlain,
    )
    return JSONResponse(result, status_code=200 if result.get("ok") else 404)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8791, log_level="info")

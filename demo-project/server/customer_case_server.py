# -*- coding: utf-8 -*-
"""客户案例 Agent 的独立服务。不走 AI 运营助手。"""
from __future__ import annotations

import sys
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

DEMO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(DEMO_ROOT / "agents-workspace"))

from customer_case_agent.config import load_env_file, model_note, resolve_model  # noqa: E402

load_env_file(DEMO_ROOT / ".env.server")

import agentscope  # noqa: E402
from customer_case_agent.agent import AGENT_NAME  # noqa: E402
from customer_case_agent.config import active_model  # noqa: E402
from customer_case_agent.runner import analyze_material, run_case  # noqa: E402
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


@app.on_event("startup")
def _startup() -> None:
    model, note = resolve_model()
    print(f"[customer-case] AgentScope {agentscope.__version__} · {AGENT_NAME}", flush=True)
    print(f"[customer-case] model={model} · {note}", flush=True)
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
    result = await analyze_material(req.model_dump())
    return JSONResponse(result, status_code=200 if result.get("ok") else 502)


@app.post("/api/customer-case/run")
async def run(req: CaseRunRequest):
    result = await run_case(req.model_dump())
    return JSONResponse(result, status_code=200 if result.get("ok") else 502)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8791, log_level="info")

# -*- coding: utf-8 -*-
"""客户案例 Agent 的独立服务。不走 AI 运营助手。"""
from __future__ import annotations

import asyncio
import sys
from pathlib import Path

from fastapi import FastAPI, File, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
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
from customer_case_agent.material_store import (  # noqa: E402
    delete_stored_file,
    get_stored_image_path,
    parse_and_store_file,
)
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
    fileIds: list[str] = Field(default_factory=list)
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
    traceId: str = ""
    rawText: str = ""
    fileIds: list[str] = Field(default_factory=list)
    detectMulti: bool = True
    extractFields: bool = False
    categories: list[str] = Field(default_factory=list)


@app.post("/api/customer-case/parse-files")
async def parse_files(files: list[UploadFile] = File(...), includeText: bool = False):
    """真实解析上传文档并暂存在后端，默认只返回轻量元数据（不把全文回填到前端输入框）。"""
    from customer_case_agent.material_store import get_stored_file

    parsed = []
    for item in files[:10]:
        raw = await item.read()
        meta = await asyncio.to_thread(parse_and_store_file, item.filename or "untitled", raw)
        if includeText:
            rec = get_stored_file(meta["fileId"])
            meta = {**meta, "text": (rec or {}).get("text", "")}
        parsed.append(meta)
    return JSONResponse({"ok": True, "files": parsed}, status_code=200)


@app.delete("/api/customer-case/files/{file_id}")
def delete_file(file_id: str):
    removed = delete_stored_file(file_id)
    return JSONResponse({"ok": True, "removed": removed, "fileId": file_id}, status_code=200)


@app.get("/api/customer-case/uploads/{file_id}/{img_name}")
def get_uploaded_image(file_id: str, img_name: str):
    path = get_stored_image_path(file_id, img_name)
    if path is None:
        return JSONResponse({"ok": False, "error": "图片不存在"}, status_code=404)
    return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=3600"})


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

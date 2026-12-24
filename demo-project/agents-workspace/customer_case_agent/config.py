# -*- coding: utf-8 -*-
"""模型与密钥。优先 Qwen3.7-plus；当前网关没开通时改用已开通的 Qwen3.7-max。"""
from __future__ import annotations

import os
from urllib.parse import urlparse

PREFERRED_MODEL = "qwen3.7-plus"
FALLBACK_MODEL = "qwen3.7-max"
# qwen3.7-max 在当前网关只收文本。有实拍图时改用这只，它能看图并调用工具。
VISION_MODEL = "qwen3.6-plus"

_active_model = ""
_model_note = ""


def load_env_file(path) -> None:
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        trimmed = line.strip()
        if not trimmed or trimmed.startswith("#") or "=" not in trimmed:
            continue
        key, value = trimmed.split("=", 1)
        key, value = key.strip(), value.strip().strip('"').strip("'")
        if key and not os.environ.get(key):
            os.environ[key] = value


def bypass_proxy(base_url: str) -> None:
    host = urlparse(base_url).hostname
    if not host:
        return
    for key in ("NO_PROXY", "no_proxy"):
        current = [part.strip() for part in os.environ.get(key, "").split(",") if part.strip()]
        if host not in current:
            os.environ[key] = ",".join([host, *current])


def api_key() -> str:
    key = os.environ.get("OPENAI_API_KEY") or os.environ.get("VVEAI_API_KEY") or ""
    if not key:
        raise RuntimeError("未配置 OPENAI_API_KEY")
    return key


def base_url() -> str:
    return os.environ.get("OPENAI_BASE_URL", "https://api.vveai.com/v1")


def active_model() -> str:
    return _active_model or os.environ.get("CASE_AGENT_MODEL", PREFERRED_MODEL)


def model_note() -> str:
    return _model_note


def resolve_model() -> tuple[str, str]:
    """探测密钥实际能调用的模型。返回 (模型名, 给界面看的说明)。"""
    global _active_model, _model_note
    preferred = os.environ.get("CASE_AGENT_MODEL", PREFERRED_MODEL).strip() or PREFERRED_MODEL
    fallback = os.environ.get("CASE_AGENT_FALLBACK_MODEL", FALLBACK_MODEL).strip() or FALLBACK_MODEL
    from openai import OpenAI

    url = base_url()
    bypass_proxy(url)
    client = OpenAI(api_key=api_key(), base_url=url, timeout=40)
    last_error = ""
    for name in [preferred, fallback]:
        try:
            client.chat.completions.create(
                model=name,
                messages=[{"role": "user", "content": "ping"}],
                max_tokens=8,
                extra_body={"enable_thinking": False},
            )
            _active_model = name
            if name == PREFERRED_MODEL:
                _model_note = "真实 Agent · Qwen3.7-plus"
            elif preferred == PREFERRED_MODEL and name != PREFERRED_MODEL:
                _model_note = f"密钥未开通 {PREFERRED_MODEL}，本次真实调用使用 {name}"
            else:
                _model_note = f"真实 Agent · {name}"
            return _active_model, _model_note
        except Exception as exc:  # noqa: BLE001
            last_error = str(exc)
            continue
    raise RuntimeError(f"Qwen3.7 模型不可用：{last_error[:240]}")


def ensure_model_resolved() -> tuple[str, str]:
    """确保已完成一次模型探测；启动阶段失败时可在请求前重试。"""
    if _active_model:
        return _active_model, _model_note
    return resolve_model()

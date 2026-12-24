# -*- coding: utf-8 -*-
"""单次案例任务的上下文。工具从这里取 L1，不让模型再传一遍事实底稿。"""
from __future__ import annotations

from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import Any


@dataclass
class TurnContext:
    trace_id: str
    mode: str
    l1_text: str
    corpus: str
    english: bool
    anonymous: bool
    display_name: str
    company_names: list[str] = field(default_factory=list)
    images: dict[str, dict[str, str]] = field(default_factory=dict)
    product_ids: list[str] = field(default_factory=list)
    archive_text: str = ""
    product_text: str = ""
    allow_web_search: bool = False
    layout_style: str = "case_review"
    theme_color: str = "#2563eb"
    keep_images_in_plain: bool = True
    industry_label: str = ""
    last_ast: dict[str, Any] | None = None
    errors: list[dict[str, str]] = field(default_factory=list)
    result: dict[str, Any] | None = None


_TURN: ContextVar[TurnContext | None] = ContextVar("customer_case_turn", default=None)


def set_turn(turn: TurnContext):
    return _TURN.set(turn)


def reset_turn(token) -> None:
    _TURN.reset(token)


def get_turn() -> TurnContext:
    turn = _TURN.get()
    if turn is None:
        raise RuntimeError("当前没有客户案例任务上下文")
    return turn

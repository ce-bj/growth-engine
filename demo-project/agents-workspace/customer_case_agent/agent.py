# -*- coding: utf-8 -*-
"""组装 AgentScope 2.0 客户案例 Agent。"""
from __future__ import annotations

from pathlib import Path

from agentscope.agent import Agent, ContextConfig, ReActConfig
from agentscope.credential import OpenAICredential
from agentscope.model import OpenAIChatModel
from agentscope.permission import PermissionContext, PermissionMode
from agentscope.state import AgentState
from agentscope.skill import LocalSkillLoader
from agentscope.tool import FunctionTool, Toolkit

from .config import active_model, api_key, base_url, bypass_proxy
from .prompts import SYSTEM_PROMPT
from .tools import (
    compile_and_validate_case,
    fetch_case_context,
    get_case_draft_state,
    query_knowledge_profile,
    web_search_industry_context,
)

AGENT_NAME = "客户案例 Agent"
SKILLS_DIR = Path(__file__).resolve().parent / "skills"


def build_model(model_name: str | None = None) -> OpenAIChatModel:
    url = base_url()
    bypass_proxy(url)
    return OpenAIChatModel(
        credential=OpenAICredential(api_key=api_key(), base_url=url),
        model=(model_name or active_model()).strip(),
        stream=True,
        parameters=OpenAIChatModel.Parameters(
            thinking_enable=False,
            temperature=0.3,
            top_p=0.85,
            max_tokens=4096,
            parallel_tool_calls=False,
        ),
        client_kwargs={"timeout": 180.0},
    )


def build_agent(model_name: str | None = None, middlewares: list | None = None) -> Agent:
    toolkit = Toolkit(
        tools=[
            FunctionTool(fetch_case_context),
            FunctionTool(query_knowledge_profile),
            FunctionTool(web_search_industry_context),
            FunctionTool(compile_and_validate_case),
            FunctionTool(get_case_draft_state),
        ],
        skills_or_loaders=[LocalSkillLoader(directory=str(SKILLS_DIR), scan_subdir=True)],
    )
    try:
        context_config = ContextConfig(tool_result_limit=8000)
    except TypeError:
        context_config = ContextConfig()
    return Agent(
        name=AGENT_NAME,
        system_prompt=SYSTEM_PROMPT,
        model=build_model(model_name),
        toolkit=toolkit,
        state=AgentState(permission_context=PermissionContext(mode=PermissionMode.BYPASS)),
        context_config=context_config,
        react_config=ReActConfig(max_iters=12),
        middlewares=middlewares,
    )

# -*- coding: utf-8 -*-
from agentscope import __version__ as AGENTSCOPE_VERSION

from .agent import AGENT_NAME, build_agent
from .runner import run_case

__all__ = ["AGENT_NAME", "AGENTSCOPE_VERSION", "build_agent", "run_case"]

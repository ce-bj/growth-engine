# 本地 Agent 开发工作区

基于 **AgentScope 2.x 源码** 在本地编写和调试各业务 Agent。当前位于 `Growth/demo-project/agents-workspace/`。

## 目录结构

```text
demo-project/
├── agents-workspace/
│   ├── customer_case_agent/     # ★ 客户案例生成 Agent（独立 8791 服务，不走主 Agent）
│   ├── ai_ops_assistant/        # ★ 主 Agent（Supervisor）
│   ├── b2b_portal_agent/        # ★ 产品详情页 Agent（Specialist）
│   ├── growth_attribution_agent/# ★ 业务指标归因 Agent（读 snapshot，不算数）
│   ├── growth_metrics_service/  # ★ 指标数据服务（59 指标 / 13 假设，无 LLM）
│   └── verify_env.py            # 环境校验脚本
├── server/
│   ├── chat-server.js           # Node 桥接与反向代理（8787）
│   └── customer_case_server.py  # 客户案例 Agent FastAPI 启动入口（8791）
└── logs/
    ├── customer-case/           # ★ 客户案例全链路 JSONL 日志（analyze_*.jsonl / case_*.jsonl）
    └── chat-sessions/           # AI 运营助手会话日志
```

---

## `customer_case_agent`（客户案例生成 Agent）说明

专职为 B2B 企业独立站完成客户案例的**资料预处理/多案例拆条提取**、**新建（create）**、**一键优化（optimize）**、**预览微调（refine）**与**0 Token 版式重绘（rerender）**。

### 1. 运行架构与接口

调用链路（不经过 `ai_ops_assistant`）：

`前端（src/caseAgentClient.js）` → `Node 代理（server/chat-server.js :8787）` → `FastAPI 服务（server/customer_case_server.py :8791）` → `customer_case_agent/`

| 接口 | 方法 | 对应函数 | 作用 |
|------|------|----------|------|
| `/health`（代理为 `/api/customer-case/health`） | GET | `health()` | 健康检查、当前模型与日志目录 |
| `/api/customer-case/parse-files` | POST | `material_store.parse_and_store_file()` | 真实解析上传文件（PDF/DOCX/XLSX/PPTX/TXT/MD/CSV）并暂存至后端 `logs/customer-case/uploads/`，返回轻量元数据（不回填前端输入框） |
| `/api/customer-case/files/{file_id}` | DELETE | `material_store.delete_stored_file()` | 清理单个已上传文件的后端解析缓存 |
| `/api/customer-case/analyze-material` | POST | `runner.analyze_material()` | 资料预处理：合并 `rawText` 与 `fileIds` 对应的后端文档全文，完成多案例识别拆条与详细模式结构化字段提取 |
| `/api/customer-case/run` | POST | `runner.run_case()` | 正式生成 / 一键优化 / 预览微调（自动合并 `fileIds` 后端文档全文进 L1 + AgentScope ReAct + 护栏编译） |
| `/api/customer-case/rerender` | POST | `tools.rerender_cached_case()` | 基于进程内缓存的案例语义 AST 做 **0 模型调用、0 Token** 实时换版式 / 换主色 |
| `/api/customer-case/trace/{trace_id}` | GET | `trace_log.read_activity()` | 供前端轮询读取当前任务的脱敏进度提示 |

### 2. 核心文件职责

| 文件 | 职责 |
|------|------|
| `agent.py` | 组装 AgentScope `Agent`、注册工具与 `LocalSkillLoader(skills/)`、绑定 `SYSTEM_PROMPT` |
| `runner.py` | **核心编排层**：`analyze_material()`（预处理提取）、`build_turn()` + `_prompt()`（拼装上下文与多模态图片块）、`run_case()`（执行 Agent 与兜底编译） |
| `prompts.py` | 静态系统提示词 `SYSTEM_PROMPT`（路由规则、引用四要素、事实边界、禁词/空话红线、AST 契约） |
| `skills/case-create/SKILL.md` | 新建模式（`mode=create`）写作规范：A/B 双档位、六要素、行业与产品形态差异字段 |
| `skills/case-optimize/SKILL.md` | 一键优化模式（`mode=optimize`）重构规范：100% 保全硬事实与原图、清套话、空壳案例处理 |
| `skills/case-refine/SKILL.md` | 预览微调模式（`mode=refine`）局部手术规范：快捷指令与自然语言指令改法 |
| `tools.py` | Agent 工具集 + 本地知识画像 `_LOCAL_KNOWLEDGE_PROFILE` + `compile_and_validate_case` + `force_compile` + `rerender_cached_case` |
| `catalog.py` | 演示站点产品目录 `PRODUCTS`（L3）与英文/兜底网站档案 `ARCHIVE` |
| `guardrail.py` | 硬代码校验与编译：违禁词/空话检测、数字与客户原话 L1 溯源、匿名防泄密、多版式 HTML 编译 |
| `turn.py` | 单次请求级 `ContextVar`（`TurnContext`），承载 `l1_text / archive_text / product_text / corpus / images` |
| `config.py` | 模型路由与环境变量加载（默认文本模型 `qwen3.7-plus` / 备选 `qwen3.7-max`，带非矢量实拍图自动切视觉模型 `qwen3.6-plus`） |
| `material_store.py` | 多格式上传文档真实解析（PDF/DOCX/XLSX/PPTX/TXT/MD/CSV）与后端暂存（`logs/customer-case/uploads/<fileId>.json`），供 `analyze-material` 与 `run` 按 `fileIds` 读取 |
| `trace_log.py` | JSONL 全链路日志器 `CaseTrace` + `CaseTraceMiddleware`（自动脱敏 API Key 与图片 Base64） |

### 3. 上下文管理：L1–L5 在哪儿拼接、在哪儿维护

> **关键设计说明**：`skills/*/SKILL.md` 中**不存在模板变量替换**（没有任何 `{{L1}}` 占位符）。
> **L1 / L2 / L3** 是由 `runner.py` 的 Python 代码在发给大模型之前**直接硬拼接进 `UserMsg`** 的；**L4** 拆为「静态 `SYSTEM_PROMPT` + ReAct 动态读取的纯 Markdown `SKILL.md` + `guardrail.py` 硬代码校验」三处承载；`SKILL.md` 中出现的 `【L1 一手事实】`、`【L2】`、`【L3 产品目录】` 只是自然语言指代，用于指引模型去用户消息的对应段落取材。

| 上下文层级 | 含义 | 拼接/生效阶段 | 注入方式 | 维护位置 |
|---|---|---|---|---|
| **预处理提取上下文** | 多案例拆条与详细模式 5 字段抽取规则 + 可选分类 + 全量产品目录 + 原始资料（截断前 8000 字） | 阶段 0：资料预处理（`POST /analyze-material`） | `runner.py` `analyze_material()` 直接拼装 `system=_ANALYZE_PROMPT` + `user_content` | 规则：`customer_case_agent/runner.py`（`_ANALYZE_PROMPT`）<br>产品目录：`catalog.py`（`PRODUCTS`） |
| **L1 一手事实** | 单篇案例的唯一事实源（新建态为行业/称谓/需求与交付/原始资料/成果原话；优化态为原标题/原摘要/原正文/补充说明；微调态附带当前文案与 AST） | 阶段 1：正式生成/优化/微调（`POST /run`） | `runner.py` `build_turn()` 聚合为 `turn.l1_text`，`_prompt()` 贴上 `【L1 一手事实】` 拼进 `UserMsg`；同步进入 `turn.corpus` 供护栏溯源 | 前端表单入参：`src/components/CaseAiDialog.jsx`<br>后端拼装：`customer_case_agent/runner.py`（`build_turn` / `_prompt`） |
| **L2 企业知识画像 / 网站档案** | 我方企业名称、品牌调性、公司简介、资质证书、主营业务、服务优势、咨询电话与 `missingParts` 防编造清单 | 阶段 1：`build_turn()` + `_prompt()` **预先拼接**（Pre-inject，免一次工具调用） | 中文调 `tools.py` `knowledge_profile_l2_text(enabledL2)`（只取 `status=="ready"` 字段 + `missingParts`）；英文调 `catalog.py` `archive_text()`；贴上 `【L2 已确认网站档案】` 拼进 `UserMsg`。<br>注：`query_knowledge_profile` / `fetch_case_context` 工具仅保留作未来 A2A 未带 L2 时的兜底 | 中文演示画像：`customer_case_agent/tools.py`（`_LOCAL_KNOWLEDGE_PROFILE` & `_L2_FIELD_GROUPS`）<br>英文/站点兜底：`customer_case_agent/catalog.py`（`ARCHIVE`）<br>前端开关同步：`src/caseStudyEngine.js`（`CASE_SITE_ARCHIVE`）<br>**生产替换点**：在 `tools.py` 的 `knowledge_profile_l2_text()` 与 `query_knowledge_profile()` 中改为请求「知识库 → 知识画像查询接口」 |
| **L3 站内产品目录** | 站内产品的 `id｜名称｜核心规格机理`（用户勾选则只拼所选 ≤3 个；未勾选则拼全量供模型语义匹配） | 阶段 0（全量拼进 `【可选产品目录】`）& 阶段 1（按勾选或全量拼进 `【L3 产品目录】`） | 代码硬拼进 `UserMsg`；同步进入 `turn.corpus` | 后端：`customer_case_agent/catalog.py`（`PRODUCTS`、`product_lines()`）<br>前端演示同步：`src/caseStudyEngine.js`（`CASE_PRODUCTS`）<br>**生产替换点**：改为读取站点实时产品管理库 |
| **L4 结构、行业/形态规范与合规护栏** | 引用四要素、A/B 双档位、六要素、产品形态差异、行业硬性要求、微调策略、禁词/空话/防编造/匿名脱敏/原图保全与 HTML 模板 | ① Agent 初始化（`SYSTEM_PROMPT`）<br>② ReAct 第 1 步（模型调内置 `Skill` 工具读对应 `SKILL.md`）<br>③ 提交审核时（调 `compile_and_validate_case` 触发硬代码校验与编译） | **非模板变量**：System Prompt + 按 `mode` 懒加载的 Markdown Skill + Python 硬护栏 | 总则：`customer_case_agent/prompts.py`<br>分模式规范：`customer_case_agent/skills/case-{create,optimize,refine}/SKILL.md`<br>硬护栏与版式 HTML：`customer_case_agent/guardrail.py` |
| **L5 受控联网参考** | 一手资料极短（<40 字）且开启 `allowWebSearch=true` 时的行业工况名词补充 | 阶段 1：ReAct 过程中由模型按条件调用 | 工具按需调用 `web_search_industry_context`（一期为占位桩，固定返回 `skipped`） | `customer_case_agent/tools.py`（`web_search_industry_context()`） |

> **多模态图片与去重上下文（同在 `_prompt()` 拼接）**：
> - **已有案例名称**：前端传入 `existingTitles`（最多取 50 条），拼在 `【已有案例名称】` 用于防撞题；
> - **实拍图清单与视觉块**：`_prompt()` 写入 `【图片清单】`，`_blocks()` 将非矢量、`<1.5MB` 的实拍图（最多 4 张）转为 `DataBlock` 附在 `UserMsg` 后并自动切换 `VISION_MODEL` 看图写 `alt / caption`。

### 4. 日志位置与排查方式

客户案例 Agent 的所有真实模型调用日志统一落盘至：

`Growth/demo-project/logs/customer-case/`

按阶段采用两类文件名前缀，均使用 JSONL（每行一条事件，自动脱敏 `sk-*` / `Bearer` 密钥与图片 `data:` Base64）：

1. **资料预处理 / AI 提取日志：`analyze_<YYYYMMDD_HHMMSS>_<6位hex>.jsonl`**（由 `POST /api/customer-case/analyze-material` 写入，`mode="analyze"`）
   - `kind="input"`：本次使用的 `model`、完整 `systemPrompt`（`_ANALYZE_PROMPT`）、拼装后的 `prompt`（含可选分类、产品目录、截断后的原始资料）及 `request` 参数；
   - `kind="model_output"`：模型原始文本输出 `text`、`finishedReason` 与 `usage`（`inputTokens / outputTokens`）；
   - `kind="output"` / `"error"`：总耗时 `elapsedSeconds`、`caseCount`、`isMultiCase`、`hasFields` 及完整结构化返回结果（HTTP 响应同时返回 `traceId` 和 `logFile` 便于对照）。
2. **正式生成 / 优化 / 微调日志：`case_<traceId>.jsonl`**（由 `POST /api/customer-case/run` 写入，`mode="create" | "optimize" | "refine"`）
   - `kind="input"`：完整 `systemPrompt`、拼装好的 `prompt`（可直接查看送入模型的【L1】【L2】【L3】【已有案例名称】【图片清单】全文）、原始 `request`、`imageIds`；
   - `kind="model_input"` / `"model_output"`：每一轮 ReAct 完整消息列表、模型输出、工具调用及 Token 用量；
   - `kind="tool_call"` / `"tool_result"`：`Skill` 读取结果、`compile_and_validate_case` 校验通过或打回详情（`PASSED` / `REJECTED` 及 `errors`）；
   - `kind="force_compile"` / `"retry"` / `"output"` / `"error"`：兜底清洗、视觉失败回退文本重试、总耗时与最终返回结果。

### 5. 启动与热更新说明

```powershell
# 单独启动客户案例 Agent 服务（端口 8791）
cd C:\Users\范勇健\.qoderwork\workspace\mqaotdz1p13gu04b\outputs\Growth\demo-project
python server\customer_case_server.py
```

- **注意**：修改 `customer_case_agent/*.py`（如 `runner.py`、`prompts.py`、`tools.py`、`guardrail.py`）后，需要**重启 `8791` 进程**才会生效；仅修改 `skills/*/SKILL.md` 在下一次请求构建 Agent 时即会重新读取。

---

## 一键激活环境（PowerShell）

```powershell
cd C:\Users\范勇健\.qoderwork\workspace\mqaotdz1p13gu04b\outputs\agentscope
.\.venv\Scripts\Activate.ps1

$root = "C:\Users\范勇健\.qoderwork\workspace\mqaotdz1p13gu04b\outputs"
$env:PYTHONPATH = "$root;$root\agents-workspace"

# 可选：从 demo-project 加载 API Key
$envFile = "$root\demo-project\.env.server"
if (Test-Path $envFile) {
  Get-Content $envFile | ForEach-Object {
    if ($_ -match '^([^#=]+)=(.*)$') { Set-Item -Path "env:$($matches[1].Trim())" -Value $matches[2].Trim() }
  }
}
```

## 验证安装

```powershell
python agents-workspace\verify_env.py
```

## 运行其他 Agent

```powershell
# 主 Agent
python -m ai_ops_assistant.agent   # 若无 __main__，用 build_agent 脚本 / demo bridge

# 产品详情页 Agent（可直连调试）
python -m b2b_portal_agent.agent
```

## 多 Agent 说明（方案 B）

| 组件 | 路径 |
|------|------|
| 主 Agent | `ai_ops_assistant/` → `delegate_product_detail_agent` 等 |
| 产品详情页 Agent | `b2b_portal_agent/` → generate / edit Skills |
| 设计说明 | `demo-project/docs/multi-agent-scheme-b-design.md` |

## `b2b_portal_agent` 说明

> **完整架构文档（产品 + 研发）**：[`../agent-handoff/B2B_PORTAL_AGENT_GUIDE.md`](../agent-handoff/B2B_PORTAL_AGENT_GUIDE.md)

| 组件 | 路径 |
|------|------|
| Agent 入口 | `b2b_portal_agent/agent.py` → `build_agent()` |
| Tools | `tools/` — 识图 / 查规范 / 搜行业 / 生成 / patch / restore |
| Skill | `skills/product-generate`、`skills/product-edit`（`product-publish` 为兼容入口） |
| 知识库 v2 | `knowledge/industry_specs/` + `knowledge/lookup.py` |

对外接口（与 demo bridge 兼容）：

```python
from ai_ops_assistant import AGENT_NAME, build_agent  # 默认 Bridge 入口

agent = build_agent()
async for evt in agent.reply_stream(user_msg):
    ...
```

## 注入行业规范

将 JSON 放入 `b2b_portal_agent/knowledge/industry_specs/`：

- `_default.json` — 通用兜底（已内置）
- `工业设备.json` — 按行业
- `工业设备_离心泵.json` — 按行业+品类（文件名经 slug 处理）

`query_industry_page_spec` 会按优先级加载，后续可替换为真实 RAG。

## 与 demo-project 联调

`.env.server`：

```env
PYTHON_AGENT_MODULE=ai_ops_assistant
PRODUCT_DETAIL_AGENT_MODULE=b2b_portal_agent
```

然后 `npm run dev:full`。

## 参考

- AgentScope 示例：`agentscope/examples/long_term_memory/mem0/oss_demo.py`
- 官方文档：https://doc.agentscope.io/

import { useEffect, useMemo, useState } from "react";
import {
  duplicateCase,
  getCases,
  moveCases,
  publishCases,
  resetCasesDemo,
  saveCase,
  subscribeCases,
} from "../customerCaseStore";
import { formatNow } from "../caseStudyEngine";
import CaseAiDialog from "./CaseAiDialog";
import CaseBatchWorkbenchModal from "./CaseBatchWorkbenchModal";
import {
  getCaseBatchBoxSummary,
  getCaseBatchState,
  startCaseBatchRun,
  subscribeCaseBatchState,
} from "../caseBatchStore";
import { AiSpark } from "./Icons";
import "./customer-case.css";

function Caret({ open }) {
  return (
    <svg className={`ccase-caret${open ? " is-open" : ""}`} viewBox="0 0 12 12" aria-hidden>
      <path d="M2.2 4.2 6 8l3.8-3.8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function SortCarets() {
  return (
    <span className="ccase-carets" aria-hidden>
      <i />
      <i />
    </span>
  );
}

const COLUMNS = [
  ["status", "发布状态"],
  ["publishedAt", "发布时间"],
  ["category", "案例分类"],
  ["name", "案例名称"],
  ["createdAt", "创建时间"],
  ["updatedAt", "更新时间"],
];

export default function CustomerCaseList({
  onOpen,
  onCreate,
  phaseTab: controlledPhaseTab,
  onPhaseTabChange,
}) {
  const [innerPhaseTab, setInnerPhaseTab] = useState("v2");
  const phaseTab = controlledPhaseTab || innerPhaseTab;
  const setPhaseTab = (next) => {
    setInnerPhaseTab(next);
    onPhaseTabChange?.(next);
  };
  const isV2 = phaseTab === "v2";
  const [cases, setCases] = useState(() => getCases());
  const [keyword, setKeyword] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [binMode, setBinMode] = useState(false);
  const [sortKey, setSortKey] = useState("");
  const [sortDir, setSortDir] = useState("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [jump, setJump] = useState("1");
  const [selected, setSelected] = useState([]);
  const [menu, setMenu] = useState(null);
  const [preview, setPreview] = useState(null);
  const [toast, setToast] = useState("");
  const [aiOpen, setAiOpen] = useState(false);
  const [aiSource, setAiSource] = useState("list");
  const [aiEngine, setAiEngine] = useState("local");
  const [batchState, setBatchState] = useState(() => getCaseBatchState());
  const [batchModal, setBatchModal] = useState({
    open: false,
    mode: "review",
    rows: [],
    focusItemId: "",
    focusBatchId: "",
  });

  useEffect(() => subscribeCases(() => setCases(getCases())), []);
  useEffect(() => subscribeCaseBatchState(setBatchState), []);

  const batchSummary = useMemo(() => getCaseBatchBoxSummary(batchState), [batchState]);
  const pendingOptimizeMap = batchSummary.pendingOptimizeMap;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("openAiCase") === "1") {
      setAiEngine("local");
      setAiSource("ai_ready");
      setAiOpen(true);
    }
  }, []);

  useEffect(() => {
    if (!menu) return undefined;
    const close = () => setMenu(null);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [menu]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(""), 2200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const rows = useMemo(() => {
    const text = keyword.trim();
    const list = cases.filter((item) => {
      if (Boolean(item.bin) !== binMode) return false;
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!text) return true;
      return item.name.includes(text) || (item.categories || []).some((category) => category.includes(text));
    });
    if (!sortKey) return list;
    return [...list].sort((left, right) => {
      const a = sortKey === "category" ? (left.categories[0] || "") : (left[sortKey] || "");
      const b = sortKey === "category" ? (right.categories[0] || "") : (right[sortKey] || "");
      return sortDir === "asc" ? String(a).localeCompare(String(b), "zh") : String(b).localeCompare(String(a), "zh");
    });
  }, [cases, keyword, statusFilter, binMode, sortKey, sortDir]);

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const pageNow = Math.min(page, pageCount);
  const pageRows = rows.slice((pageNow - 1) * pageSize, pageNow * pageSize);
  const pageIds = pageRows.map((item) => item.id);
  const pageAll = pageIds.length > 0 && pageIds.every((id) => selected.includes(id));

  function toggleSort(key) {
    if (sortKey === key) {
      setSortDir((dir) => (dir === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(key);
    setSortDir("desc");
  }

  function togglePage() {
    setSelected((current) => (
      pageAll ? current.filter((id) => !pageIds.includes(id)) : [...new Set([...current, ...pageIds])]
    ));
  }

  function toggleRow(id) {
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  function requireSelection() {
    if (selected.length) return true;
    setToast("请先选择案例");
    return false;
  }

  function openBatchOptimize() {
    setMenu(null);
    if (!selected.length) {
      setToast("请先在下方列表勾选需要优化的客户案例");
      return;
    }
    const chosen = cases.filter((item) => Boolean(item.bin) === binMode && selected.includes(item.id));
    if (!chosen.length) {
      setToast("请先在下方列表勾选需要优化的客户案例");
      return;
    }
    setBatchModal({ open: true, mode: "optimize_setup", rows: chosen });
  }

  function goPage(next) {
    const value = Math.min(pageCount, Math.max(1, next));
    setPage(value);
    setJump(String(value));
  }

  return (
    <div className="sms-panel ccase-list">
      <div className="sms-head">
        <div className="ccase-head-left">
          <h1 className="sms-title">客户案例{binMode ? " / 回收站" : ""}</h1>
          <div className="ccase-phase-tabs" role="tablist" aria-label="版本切换">
            <button
              type="button"
              role="tab"
              aria-selected={!isV2}
              className={`ccase-phase-tab${!isV2 ? " is-on" : ""}`}
              onClick={() => setPhaseTab("v1")}
            >
              一期
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isV2}
              className={`ccase-phase-tab${isV2 ? " is-on" : ""}`}
              onClick={() => setPhaseTab("v2")}
            >
              二期
            </button>
          </div>
        </div>
        <div className="sms-head-tools">
          <label className="sms-search">
            <input
              value={keyword}
              placeholder="请输入关键词"
              onChange={(event) => {
                setKeyword(event.target.value);
                setPage(1);
              }}
            />
            <button type="button" aria-label="搜索">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="6" />
                <path d="M16 16l5 5" />
              </svg>
            </button>
          </label>
          <div className="ccase-menu-anchor" onMouseDown={(event) => event.stopPropagation()}>
            <button
              type="button"
              className="sms-filter"
              aria-label="筛选"
              onClick={() => setMenu(menu === "filter" ? null : "filter")}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M3 5h18l-7 8v6l-4-2v-4z" />
              </svg>
            </button>
            {menu === "filter" && (
              <div className="ccase-pop is-right">
                {[
                  ["all", "全部"],
                  ["published", "已发布"],
                  ["draft", "草稿"],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={statusFilter === value ? "is-on" : ""}
                    onClick={() => {
                      setStatusFilter(value);
                      setPage(1);
                      setMenu(null);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="ccase-tools">
        <div className="ccase-split" onMouseDown={(event) => event.stopPropagation()}>
          <button type="button" className="ccase-add" onClick={onCreate}>添加</button>
          <button
            type="button"
            className="ccase-caret-btn"
            aria-label="更多添加方式"
            onClick={() => setMenu(menu === "add" ? null : "add")}
          >
            <Caret open={menu === "add"} />
          </button>
          {menu === "add" && (
            <div className="ccase-pop">
              <button type="button" onClick={() => { setMenu(null); onCreate(); }}>添加案例</button>
              <button type="button" onClick={() => { setMenu(null); setToast("批量导入下一步再接"); }}>批量导入</button>
            </div>
          )}
        </div>
        <button
          type="button"
          className="ccase-ai-entry"
          onClick={() => {
            setAiEngine("local");
            setAiSource("list");
            setAiOpen(true);
          }}
        >
          <AiSpark />
          AI 生成客户案例
        </button>
        <button
          type="button"
          className="ccase-ai-entry"
          onClick={() => {
            setAiEngine("real");
            setAiSource("list");
            setAiOpen(true);
          }}
        >
          <AiSpark />
          AI 生成客户案例（真实Agent）
        </button>
        {isV2 && !binMode && (
          <button
            type="button"
            className={`ccase-ai-entry${selected.length === 0 ? " is-idle" : ""}`}
            title={selected.length === 0 ? "请先在列表中勾选要优化的客户案例" : `批量优化已勾选的 ${selected.length} 篇案例`}
            onClick={openBatchOptimize}
          >
            <AiSpark />
            {selected.length > 0 ? `AI 批量优化 (${selected.length})` : "AI 批量优化"}
          </button>
        )}
        <button
          type="button"
          className={`ccase-plain${binMode ? " is-on" : ""}`}
          onClick={() => {
            setBinMode((value) => !value);
            setPage(1);
            setSelected([]);
          }}
        >
          回收站
        </button>
        <button
          type="button"
          className="ccase-plain"
          onClick={() => {
            setSortKey("updatedAt");
            setSortDir((dir) => (sortKey === "updatedAt" && dir === "desc" ? "asc" : "desc"));
          }}
        >
          排序
        </button>
        <div className="ccase-menu-anchor" onMouseDown={(event) => event.stopPropagation()}>
          <button type="button" className="ccase-plain" onClick={() => setMenu(menu === "more" ? null : "more")}>
            更多操作
            <Caret open={menu === "more"} />
          </button>
          {menu === "more" && (
            <div className="ccase-pop">
              <button type="button" onClick={() => { setMenu(null); if (requireSelection()) { publishCases(selected, "published"); setToast("已发布所选案例"); } }}>批量发布</button>
              <button type="button" onClick={() => { setMenu(null); if (requireSelection()) { moveCases(selected, true); setSelected([]); setToast("已移入回收站"); } }}>批量删除</button>
              <button type="button" onClick={() => { setMenu(null); setToast("导出下一步再接"); }}>导出</button>
              <button type="button" onClick={() => { setMenu(null); resetCasesDemo(); setToast("已恢复初始演示案例数据"); }}>恢复演示数据</button>
            </div>
          )}
        </div>
        {isV2 && !binMode && (
          <button
            type="button"
            className={`ccase-taskbox-btn${batchSummary.pendingCount > 0 || batchSummary.running ? "" : " is-empty"}`}
            style={{ marginLeft: "auto" }}
            onClick={() => setBatchModal({ open: true, mode: "review", rows: [], focusItemId: "", focusBatchId: "" })}
          >
            {batchSummary.running ? (
              <>
                <i className="pl-spin" aria-hidden />
                处理中 ({batchSummary.runningCount})
              </>
            ) : batchSummary.pendingCount > 0 ? (
              `AI 案例任务箱 (${batchSummary.pendingCount})`
            ) : (
              "AI 案例任务箱"
            )}
          </button>
        )}
      </div>

      <div className="sms-table-wrap">
        <table className="ccase-table">
          <thead>
            <tr>
              <th>
                <input className="ccase-check" type="checkbox" checked={pageAll} onChange={togglePage} aria-label="全选当页" />
              </th>
              {COLUMNS.map(([key, label]) => (
                <th key={key}>
                  <button
                    type="button"
                    className={`ccase-th${sortKey === key ? ` is-${sortDir}` : ""}`}
                    onClick={() => toggleSort(key)}
                  >
                    {label}
                    <SortCarets />
                  </button>
                </th>
              ))}
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 ? (
              <tr>
                <td className="ccase-empty" colSpan={8}>{binMode ? "回收站是空的" : "没有匹配的客户案例"}</td>
              </tr>
            ) : pageRows.map((item, index) => (
              <tr key={item.id}>
                <td>
                  <input
                    className="ccase-check"
                    type="checkbox"
                    checked={selected.includes(item.id)}
                    onChange={() => toggleRow(item.id)}
                    aria-label={`选择${item.name}`}
                  />
                </td>
                <td>
                  <span className={`ccase-status${item.status === "published" ? " is-on" : " is-draft"}`}>
                    {item.status === "published" ? "已发布" : "草稿"}
                  </span>
                </td>
                <td><span className="ccase-ellipsis" title={item.publishedAt}>{item.publishedAt}</span></td>
                <td>{item.categories[0] || ""}</td>
                <td className="ccase-name">
                  <div className="ccase-name-cell">
                    <span className="ccase-ellipsis" title={item.name}>{item.name}</span>
                    {isV2 && !binMode && pendingOptimizeMap.has(item.id) && (
                      <button
                        type="button"
                        className="pl-v2-badge is-pending-review"
                        onClick={() =>
                          setBatchModal({
                            open: true,
                            mode: "review",
                            rows: [],
                            focusItemId: pendingOptimizeMap.get(item.id).id,
                            focusBatchId: "",
                          })
                        }
                      >
                        优化稿待审
                      </button>
                    )}
                  </div>
                </td>
                <td><span className="ccase-ellipsis" title={item.createdAt}>{item.createdAt}</span></td>
                <td><span className="ccase-ellipsis" title={item.updatedAt}>{item.updatedAt}</span></td>
                <td>
                  <div className="ccase-ops" onMouseDown={(event) => event.stopPropagation()}>
                    <button type="button" onClick={() => onOpen(item.id)}>编辑</button>
                    <button
                      type="button"
                      onClick={() => setMenu(menu === item.id ? null : item.id)}
                    >
                      更多
                    </button>
                    {menu === item.id && (
                      <div className={`ccase-pop${index >= pageRows.length - 3 ? " is-up" : ""}`}>
                        <button type="button" onClick={() => { setMenu(null); setPreview(item); }}>预览</button>
                        <button type="button" onClick={() => { setMenu(null); duplicateCase(item.id); setToast("已复制为草稿"); }}>复制</button>
                        {binMode ? (
                          <button type="button" onClick={() => { setMenu(null); moveCases([item.id], false); setToast("已恢复"); }}>恢复</button>
                        ) : (
                          <button type="button" onClick={() => { setMenu(null); moveCases([item.id], true); setToast("已移入回收站"); }}>删除</button>
                        )}
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="sms-foot ccase-foot">
        <div className="ccase-batch">
          <label>
            <input className="ccase-check" type="checkbox" checked={pageAll} onChange={togglePage} />
            当页全选
          </label>
          <BatchMenu
            label="发布"
            open={menu === "batch-publish"}
            onToggle={() => setMenu(menu === "batch-publish" ? null : "batch-publish")}
            items={[
              ["发布", () => { if (requireSelection()) { publishCases(selected, "published"); setToast("已发布所选案例"); } }],
              ["转为草稿", () => { if (requireSelection()) { publishCases(selected, "draft"); setToast("已转为草稿"); } }],
            ]}
          />
          <BatchMenu
            label="定时任务"
            open={menu === "batch-time"}
            onToggle={() => setMenu(menu === "batch-time" ? null : "batch-time")}
            items={[["定时发布", () => setToast("定时发布下一步再接")]]}
          />
          <BatchMenu
            label="置顶"
            open={menu === "batch-pin"}
            onToggle={() => setMenu(menu === "batch-pin" ? null : "batch-pin")}
            items={[["置顶", () => setToast("置顶下一步再接")], ["取消置顶", () => setToast("已取消置顶")]]}
          />
          <BatchMenu
            label="状态"
            open={menu === "batch-status"}
            onToggle={() => setMenu(menu === "batch-status" ? null : "batch-status")}
            items={[
              ["设为发布", () => { if (requireSelection()) { publishCases(selected, "published"); setToast("已发布所选案例"); } }],
              ["设为草稿", () => { if (requireSelection()) { publishCases(selected, "draft"); setToast("已转为草稿"); } }],
            ]}
          />
          <button type="button" className="ccase-ghost" onClick={() => setToast("转移下一步再接")}>转移</button>
          <button
            type="button"
            className="ccase-ghost"
            onClick={() => {
              if (!requireSelection()) return;
              moveCases(selected, !binMode);
              setSelected([]);
              setToast(binMode ? "已恢复" : "已移入回收站");
            }}
          >
            {binMode ? "恢复" : "删除"}
          </button>
        </div>
        <div className="sms-pager">
          <span>共 {rows.length} 条</span>
          <select
            aria-label="每页条数"
            value={pageSize}
            onChange={(event) => {
              setPageSize(Number(event.target.value));
              setPage(1);
              setJump("1");
            }}
          >
            <option value={10}>10条/页</option>
            <option value={20}>20条/页</option>
            <option value={50}>50条/页</option>
          </select>
          <button type="button" className="sms-page-btn" aria-label="上一页" disabled={pageNow <= 1} onClick={() => goPage(pageNow - 1)}>‹</button>
          <span className="sms-page-current">{pageNow}/{pageCount}</span>
          <button type="button" className="sms-page-btn" aria-label="下一页" disabled={pageNow >= pageCount} onClick={() => goPage(pageNow + 1)}>›</button>
          <span>前往</span>
          <input
            aria-label="页码"
            value={jump}
            onChange={(event) => setJump(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") goPage(Number(jump) || 1);
            }}
          />
          <span>页</span>
        </div>
      </div>

      {preview && (
        <div className="ccase-mask" onClick={() => setPreview(null)}>
          <div className="ccase-dialog" onClick={(event) => event.stopPropagation()}>
            <h3>{preview.name}</h3>
            <div dangerouslySetInnerHTML={{ __html: preview.body || "<p>暂无正文</p>" }} />
            <div className="ccase-dialog-foot">
              <button type="button" className="ccase-cancel" onClick={() => setPreview(null)}>关闭</button>
            </div>
          </div>
        </div>
      )}
      <CaseAiDialog
        open={aiOpen}
        mode="create"
        phaseMode={phaseTab}
        engine={aiEngine}
        entrySource={aiSource}
        onClose={() => setAiOpen(false)}
        onOpenCase={(id) => onOpen(id)}
        onHandOffToBatch={
          isV2
            ? (bundle) => {
                const { batchId } = startCaseBatchRun(bundle);
                setBatchModal({ open: true, mode: "review", rows: [], focusItemId: "", focusBatchId: batchId });
              }
            : undefined
        }
        onStashed={isV2 ? () => setToast("已暂存至 AI 案例任务箱") : undefined}
        onCommit={(draft, status) => {
          if (status === "applied") return null;
          const saved = saveCase({
            name: draft.title,
            summary: draft.summary,
            body: draft.body,
            categories: draft.categories || [],
            seoTitle: draft.seoTitle,
            keywords: draft.keywords,
            seoDesc: draft.seoDesc,
            tags: draft.tags || [],
            cover: draft.cover || false,
            status,
            visible: status === "published",
            publishedAt: status === "published" ? formatNow() : "",
          });
          setToast(
            status === "published"
              ? "案例已发布上线，AI Ready 真实客户案例可统计"
              : "案例已保存为草稿（草稿暂不计入 AI Ready 达标）",
          );
          return saved;
        }}
      />
      {isV2 && (
        <CaseBatchWorkbenchModal
          open={batchModal.open}
          initialMode={batchModal.mode}
          targetRows={batchModal.rows}
          focusItemId={batchModal.focusItemId}
          focusBatchId={batchModal.focusBatchId}
          onClose={() => setBatchModal((prev) => ({ ...prev, open: false, focusItemId: "", focusBatchId: "" }))}
          onOpenCase={(id) => onOpen(id)}
          onBatchCommitted={(res) => {
            if (!res?.records?.length) return;
            setSelected([]);
            const parts = [];
            if (res.createdPublishedCount) parts.push(`新发布 ${res.createdPublishedCount} 篇`);
            if (res.createdDraftCount) parts.push(`转草稿 ${res.createdDraftCount} 篇`);
            if (res.updatedCount) parts.push(`覆盖更新 ${res.updatedCount} 篇`);
            setToast(parts.length ? `已完成：${parts.join("，")}` : `已提交 ${res.records.length} 篇案例`);
          }}
        />
      )}
      {toast ? <div className="ccase-toast" role="status">{toast}</div> : null}
    </div>
  );
}

function BatchMenu({ label, open, onToggle, items }) {
  return (
    <div className="ccase-menu-anchor" onMouseDown={(event) => event.stopPropagation()}>
      <button type="button" className="ccase-ghost" onClick={onToggle}>
        {label}
        <Caret open={open} />
      </button>
      {open && (
        <div className="ccase-pop is-up">
          {items.map(([text, action]) => (
            <button key={text} type="button" onClick={() => { onToggle(); action(); }}>{text}</button>
          ))}
        </div>
      )}
    </div>
  );
}

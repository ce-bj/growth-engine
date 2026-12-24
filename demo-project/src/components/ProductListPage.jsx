import { useEffect, useMemo, useState } from "react";
import ProductCreateDialog from "./ProductCreateDialog";
import ProductBatchWorkbenchModal from "./ProductBatchWorkbenchModal";
import { AiSpark } from "./Icons";
import {
  getBatchBoxSummary,
  getBatchState,
  subscribeBatchState,
} from "../batchTaskStore";
import {
  detailRichTextLength,
  getProducts,
  subscribeProducts,
  toEditorProduct,
  updateProductList,
} from "../productStore";

const CATEGORIES = ["紧固件", "产品中心", "工程案例", "电子图册"];

function ProductMarks({ row, isV2 = false }) {
  if (row.optimizing) {
    return (
      <span className="pl-run-badge">
        <i className="pl-spin" aria-hidden />
        AI优化中
      </span>
    );
  }
  if (!isV2 && row.contentThin) return <span className="pl-thin-badge">内容过少</span>;
  if (row.aiTag) return <span className="pl-ai-badge">{row.aiTag}</span>;
  return null;
}

function Thumb({ kind, imageUrl = "", alt = "" }) {
  if (imageUrl) {
    return (
      <span className="pl-thumb pl-thumb-real" aria-hidden={!alt}>
        <img src={imageUrl} alt={alt} />
      </span>
    );
  }
  if (kind === "bolt" || kind === "nut") {
    return (
      <span
        className="pl-thumb"
        style={{
          background: kind === "bolt" ? "#eff6ff" : "#f1f5f9",
          color: kind === "bolt" ? "#2563eb" : "#475569",
          border: "1px solid #dbeafe",
        }}
        aria-hidden
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
          {kind === "bolt" ? (
            <>
              <polygon points="7,4 17,4 20,9 17,14 7,14 4,9" />
              <path d="M10 14v6h4v-6" />
            </>
          ) : (
            <>
              <polygon points="12,3 20,7.5 20,16.5 12,21 4,16.5 4,7.5" />
              <circle cx="12" cy="12" r="3" />
            </>
          )}
        </svg>
      </span>
    );
  }
  if (kind === "phone") {
    return (
      <span className="pl-thumb pl-thumb-phone" aria-hidden>
        <svg width="16" height="22" viewBox="0 0 16 22" fill="none">
          <rect x="1" y="1" width="14" height="20" rx="2" stroke="#fff" strokeWidth="1.4" />
          <path d="M6 18h4" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </span>
    );
  }
  if (kind === "dark") return <span className="pl-thumb pl-thumb-dark" aria-hidden />;
  if (kind === "photo") return <span className="pl-thumb pl-thumb-photo" aria-hidden />;
  return (
    <span className="pl-thumb" aria-hidden>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3 15l5-4 4 3 3-2 6 5" />
        <circle cx="9" cy="10" r="1.2" fill="currentColor" stroke="none" />
      </svg>
    </span>
  );
}

function EyeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" />
      <circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

function ListIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <rect x="1" y="2" width="14" height="2.2" rx="0.4" />
      <rect x="1" y="6.9" width="14" height="2.2" rx="0.4" />
      <rect x="1" y="11.8" width="14" height="2.2" rx="0.4" />
    </svg>
  );
}

function GridIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <rect x="1" y="1" width="6" height="6" rx="0.6" />
      <rect x="9" y="1" width="6" height="6" rx="0.6" />
      <rect x="1" y="9" width="6" height="6" rx="0.6" />
      <rect x="9" y="9" width="6" height="6" rx="0.6" />
    </svg>
  );
}

function Caret() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
      <path d="M2.2 4.2 6 8l3.8-3.8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export default function ProductListPage({ onEditProduct }) {
  const [phaseTab, setPhaseTab] = useState("v2"); // 'v1'（一期现版） | 'v2'（二期批量迭代）
  const [detailFilter, setDetailFilter] = useState("all"); // 'all' | 'empty' | 'has_detail'（收进右上角筛选漏斗，不在列表贴标签）
  const [batchState, setBatchState] = useState(() => getBatchState());
  const [batchModal, setBatchModal] = useState({
    open: false,
    mode: "optimize",
    rows: [],
    focusItemId: "",
    handoffBundle: null,
  });

  const [rows, setRows] = useState(() => getProducts());
  const [category, setCategory] = useState("");
  const [keyword, setKeyword] = useState("");
  const [visibility, setVisibility] = useState("all");
  const [bin, setBin] = useState("list");
  const [view, setView] = useState("list");
  const [sortDir, setSortDir] = useState(null);
  const [selected, setSelected] = useState([]);
  const [menu, setMenu] = useState(null);
  const [toast, setToast] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => subscribeProducts(setRows), []);
  useEffect(() => subscribeBatchState(setBatchState), []);

  useEffect(() => {
    const close = () => setMenu(null);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(""), 1800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const isV2 = phaseTab === "v2";

  const batchSummary = useMemo(() => getBatchBoxSummary(batchState), [batchState]);
  const pendingTaskMap = batchSummary.pendingOptimizeMap;

  const filtered = useMemo(() => {
    const text = keyword.trim();
    const list = rows.filter((row) => {
      if (row.bin !== bin) return false;
      if (category && !row.category.startsWith(category)) return false;
      if (visibility === "on" && !row.visible) return false;
      if (visibility === "off" && row.visible) return false;
      if (text && !row.name.includes(text) && !row.code.includes(text)) return false;
      if (isV2 && detailFilter !== "all") {
        const len = detailRichTextLength(row.contentHtml || "");
        if (detailFilter === "empty" && len > 0) return false;
        if (detailFilter === "has_detail" && len === 0) return false;
      }
      return true;
    });
    if (!sortDir) return list;
    return [...list].sort((a, b) => (
      sortDir === "asc"
        ? a.publishedAt.localeCompare(b.publishedAt)
        : b.publishedAt.localeCompare(a.publishedAt)
    ));
  }, [rows, category, keyword, visibility, bin, sortDir, isV2, detailFilter]);

  const allChecked = filtered.length > 0 && filtered.every((row) => selected.includes(row.id));

  function toggleAll() {
    setSelected(allChecked ? [] : filtered.map((row) => row.id));
  }

  function toggleOne(id) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  function openEditor(row) {
    onEditProduct?.(toEditorProduct(row));
  }

  function createProduct() {
    setMenu(null);
    onEditProduct?.(toEditorProduct(null));
  }

  function openAiCreate() {
    setMenu(null);
    setCreating(true);
  }

  function openBatchOptimize() {
    setMenu(null);
    if (!selected.length) {
      setToast("请先在列表中勾选需要优化的产品");
      return;
    }
    const chosen = rows.filter((row) => row.bin === bin && selected.includes(row.id));
    if (!chosen.length) {
      setToast("请先在列表中勾选需要优化的产品");
      return;
    }
    setBatchModal({ open: true, mode: "optimize", rows: chosen, focusItemId: "", handoffBundle: null });
  }

  function openBatchCreate() {
    setMenu(null);
    setBatchModal({ open: true, mode: "create", rows: [], focusItemId: "", handoffBundle: null });
  }

  function openBatchFromSingleHandoff(bundle) {
    setBatchModal({ open: true, mode: "create", rows: [], focusItemId: "", handoffBundle: bundle });
  }

  function openBatchTaskBox(focusItemId = "") {
    setBatchModal({ open: true, mode: "review", rows: [], focusItemId, handoffBundle: null });
  }

  function moveSelected(nextBin) {
    if (!selected.length) {
      setToast("请先选择产品");
      setMenu(null);
      return;
    }
    updateProductList((prev) => prev.map((row) => (selected.includes(row.id) ? { ...row, bin: nextBin } : row)));
    setSelected([]);
    setMenu(null);
    setToast(nextBin === "recycle" ? "已移入回收站" : "已恢复到产品列表");
  }

  function moveOne(id, nextBin) {
    updateProductList((prev) => prev.map((row) => (row.id === id ? { ...row, bin: nextBin } : row)));
    setMenu(null);
    setToast(nextBin === "recycle" ? "已移入回收站" : "已恢复到产品列表");
  }

  function copyOne(row) {
    const copy = {
      ...row,
      id: `${row.id}-copy-${Date.now()}`,
      name: `${row.name} 副本`,
      aiOptimized: false,
    };
    updateProductList((prev) => {
      const index = prev.findIndex((item) => item.id === row.id);
      const next = [...prev];
      next.splice(index + 1, 0, copy);
      return next;
    });
    setMenu(null);
    setToast("已复制产品");
  }

  function toggleVisible(id) {
    updateProductList((prev) => prev.map((row) => (row.id === id ? { ...row, visible: !row.visible } : row)));
  }

  function toggleSort() {
    setSortDir((dir) => (dir === "desc" ? "asc" : "desc"));
  }

  const binLabel = bin === "recycle" ? "回收站暂无产品" : "暂无符合条件的产品";

  return (
    <div className="sms-panel pl-panel">
      <div className="pl-head">
        <div className="pl-head-left">
          <h1 className="sms-title">产品列表</h1>
          <div className="pl-phase-tabs" role="tablist" aria-label="版本切换">
            <button
              type="button"
              role="tab"
              aria-selected={phaseTab === "v1"}
              className={`pl-phase-tab${phaseTab === "v1" ? " is-on" : ""}`}
              onClick={() => {
                setPhaseTab("v1");
                setDetailFilter("all");
              }}
            >
              一期
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={phaseTab === "v2"}
              className={`pl-phase-tab${phaseTab === "v2" ? " is-on" : ""}`}
              onClick={() => setPhaseTab("v2")}
            >
              二期
            </button>
          </div>
        </div>
        <div className="pl-head-tools">
          <select
            className={`pl-select${category ? " has-value" : ""}`}
            aria-label="所属分类"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="">所属分类</option>
            {CATEGORIES.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
          <label className="sms-search pl-search">
            <input
              value={keyword}
              placeholder="请输入名称或编码"
              onChange={(event) => setKeyword(event.target.value)}
            />
            <button type="button" aria-label="搜索">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="6" />
                <path d="M16 16l5 5" />
              </svg>
            </button>
          </label>
          <div className="sms-split" onMouseDown={(event) => event.stopPropagation()}>
            <button
              type="button"
              className={`sms-filter${visibility !== "all" || (isV2 && detailFilter !== "all") ? " is-on" : ""}`}
              aria-label="筛选"
              onClick={() => setMenu(menu === "filter" ? null : "filter")}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M3 5h18l-7 8v6l-4-2v-4z" />
              </svg>
            </button>
            {menu === "filter" && (
              <div className="pl-menu pl-filter-menu" style={{ left: 0, right: "auto" }}>
                <div className="pl-filter-group-title">显示状态</div>
                {[
                  ["all", "全部状态"],
                  ["on", "显示中"],
                  ["off", "已隐藏"],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={visibility === value ? "is-on" : ""}
                    onClick={() => {
                      setVisibility(value);
                      if (!isV2) setMenu(null);
                    }}
                  >
                    {label}
                  </button>
                ))}
                {isV2 && (
                  <>
                    <div className="pl-filter-group-title">详情状态</div>
                    {[
                      ["all", "全部详情"],
                      ["empty", "暂无详情"],
                      ["has_detail", "已有详情"],
                    ].map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        className={detailFilter === value ? "is-on" : ""}
                        onClick={() => {
                          setDetailFilter(value);
                          setMenu(null);
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>
          <div className="pl-views" role="group" aria-label="视图切换">
            <button type="button" className={view === "list" ? "is-on" : ""} aria-label="列表" onClick={() => setView("list")}>
              <ListIcon />
            </button>
            <button type="button" className={view === "grid" ? "is-on" : ""} aria-label="宫格" onClick={() => setView("grid")}>
              <GridIcon />
            </button>
          </div>
        </div>
      </div>

      <div className="pl-actions">
        <div className="sms-split" onMouseDown={(event) => event.stopPropagation()}>
          <button type="button" className="sms-btn-add" onClick={createProduct}>新增产品</button>
          <button
            type="button"
            className="sms-btn-caret"
            aria-label="更多新增方式"
            onClick={() => setMenu(menu === "add" ? null : "add")}
          >
            <Caret />
          </button>
          {menu === "add" && (
            <div className="pl-menu">
              <button type="button" onClick={createProduct}>新增产品</button>
              <button type="button" onClick={() => { setMenu(null); setToast("批量导入（原型演示）"); }}>批量导入</button>
            </div>
          )}
        </div>
        <button type="button" className="pl-ai-entry" onClick={openAiCreate}>
          <AiSpark />
          AI生成产品详情
        </button>
        {isV2 && (
          <>
            <button type="button" className="pl-ai-entry" onClick={openBatchCreate}>
              <AiSpark />
              AI批量新建
            </button>
            <button
              type="button"
              className={`pl-ai-entry${selected.length === 0 ? " is-idle" : ""}`}
              title={selected.length === 0 ? "请先在下方列表勾选要优化的产品" : `优化已勾选的 ${selected.length} 个产品`}
              onClick={openBatchOptimize}
            >
              <AiSpark />
              {selected.length > 0 ? `AI批量优化 (${selected.length})` : "AI批量优化"}
            </button>
          </>
        )}
        <button type="button" className={`sms-btn${bin === "recycle" ? " is-on" : ""}`} onClick={() => setBin(bin === "recycle" ? "list" : "recycle")}>回收站</button>
        <button type="button" className="sms-btn" onClick={toggleSort}>排序</button>
        <div className="sms-split" onMouseDown={(event) => event.stopPropagation()}>
          <button type="button" className="sms-btn" onClick={() => setMenu(menu === "ops" ? null : "ops")}>
            更多操作
            <Caret />
          </button>
          {menu === "ops" && (
            <div className="pl-menu">
              <button type="button" onClick={() => moveSelected("recycle")}>移入回收站</button>
              <button type="button" onClick={() => moveSelected("list")}>恢复到列表</button>
              <button type="button" onClick={() => { setMenu(null); setToast(selected.length ? `已导出 ${selected.length} 个产品` : "请先选择产品"); }}>导出</button>
            </div>
          )}
        </div>
        {(isV2 || batchSummary.hasItems) && bin === "list" && (
          <button
            type="button"
            className={`pl-taskbox-btn${batchSummary.pendingCount > 0 || batchSummary.running ? "" : " is-empty"}`}
            style={{ marginLeft: "auto" }}
            onClick={() => openBatchTaskBox("")}
          >
            {batchSummary.running ? (
              <>
                <i className="pl-spin" aria-hidden />
                生成中 ({batchSummary.runningCount})
              </>
            ) : batchSummary.pendingCount > 0 ? (
              `AI 草稿箱 (${batchSummary.pendingCount})`
            ) : (
              "AI 草稿箱"
            )}
          </button>
        )}
      </div>

      {isV2 && detailFilter !== "all" && (
        <div className="pl-active-filter-bar">
          <span>当前筛选：详情状态 · {detailFilter === "empty" ? "暂无详情" : "已有详情"}（{filtered.length} 个产品）</span>
          <button type="button" className="pl-link" onClick={() => setDetailFilter("all")}>清除筛选</button>
        </div>
      )}

      {rows.some((row) => row.optimizing) && (
        <div className="pl-run-note" role="status">
          <i className="pl-spin" aria-hidden />
          <span>
            {rows.filter((row) => row.optimizing).length === 1
              ? `「${rows.find((row) => row.optimizing).name}」已交给 AI 运营助手优化，完成后自动发布。你可以先离开，去处理别的产品。`
              : `${rows.filter((row) => row.optimizing).length} 个产品已交给 AI 运营助手优化，完成后自动发布。你可以先离开，去处理别的产品。`}
          </span>
        </div>
      )}

      {view === "grid" ? (
        <div className="pl-grid">
          {filtered.length === 0 && <div className="pl-empty">{binLabel}</div>}
          {filtered.map((row) => (
            <article key={row.id} className="pl-card">
              <Thumb kind={row.thumb} imageUrl={row.mainImages?.[0]?.url} alt={row.name} />
              <div className="pl-card-name" title={row.name}>{row.name}</div>
              <ProductMarks row={row} isV2={isV2} />
              <div className="pl-card-meta">{row.category || "未分类"} · {row.views}</div>
              <button type="button" className="pl-link" onClick={() => openEditor(row)}>编辑</button>
            </article>
          ))}
        </div>
      ) : (
        <div className="sms-table-wrap">
          <table className="sms-table pl-table">
            <thead>
              <tr>
                <th style={{ width: 36 }}>
                  <input type="checkbox" aria-label="全选" checked={allChecked} onChange={toggleAll} />
                </th>
                <th style={{ width: 56 }}>缩略图</th>
                <th>产品名称</th>
                <th style={{ width: 126 }}>分类</th>
                <th style={{ width: 104 }}>
                  <button type="button" className="pl-sort" onClick={toggleSort}>
                    发布时间
                    <svg width="10" height="14" viewBox="0 0 10 14" aria-hidden>
                      <path d="M5 1 8.2 5H1.8z" fill={sortDir === "asc" ? "#3989ff" : "currentColor"} />
                      <path d="M5 13 1.8 9h6.4z" fill={sortDir === "desc" ? "#3989ff" : "currentColor"} />
                    </svg>
                  </button>
                </th>
                <th style={{ width: 62 }}>浏览量</th>
                <th style={{ width: 48 }}>状态</th>
                <th style={{ width: 104 }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td className="pl-empty" colSpan={8}>{binLabel}</td>
                </tr>
              )}
              {filtered.map((row) => (
                <tr key={row.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`选择${row.name}`}
                      checked={selected.includes(row.id)}
                      onChange={() => toggleOne(row.id)}
                    />
                  </td>
                  <td><Thumb kind={row.thumb} imageUrl={row.mainImages?.[0]?.url} alt={row.name} /></td>
                  <td>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                      <span className="pl-name" title={row.name}>{row.name}</span>
                      <ProductMarks row={row} isV2={isV2} />
                      {pendingTaskMap.has(row.id) && (
                        <button
                          type="button"
                          className="pl-v2-badge is-pending-review"
                          style={{ border: "1px solid #bfdbfe" }}
                          onClick={() => openBatchTaskBox(pendingTaskMap.get(row.id).id)}
                        >
                          优化稿待审
                        </button>
                      )}
                    </div>
                  </td>
                  <td><span className="pl-name" title={row.category}>{row.category}</span></td>
                  <td>{row.publishedAt}</td>
                  <td>{row.views}</td>
                  <td>
                    <button
                      type="button"
                      className={`pl-eye${row.visible ? "" : " is-off"}`}
                      aria-label={row.visible ? "显示中" : "已隐藏"}
                      onClick={() => toggleVisible(row.id)}
                    >
                      <EyeIcon />
                    </button>
                  </td>
                  <td>
                    <div className="pl-op" onMouseDown={(event) => event.stopPropagation()}>
                      <button type="button" className="pl-link" onClick={() => openEditor(row)}>编辑</button>
                      <button
                        type="button"
                        className="pl-link"
                        onClick={() => setMenu(menu === row.id ? null : row.id)}
                      >
                        更多
                        <Caret />
                      </button>
                      {menu === row.id && (
                        <div className="pl-menu">
                          <button type="button" onClick={() => { setMenu(null); setToast("预览（原型演示）"); }}>浏览</button>
                          <button type="button" onClick={() => copyOne(row)}>复制</button>
                          {row.bin !== "recycle" && <button type="button" onClick={() => moveOne(row.id, "recycle")}>移入回收站</button>}
                          {row.bin !== "list" && <button type="button" onClick={() => moveOne(row.id, "list")}>恢复到列表</button>}
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {toast ? <div className="pl-toast" role="status">{toast}</div> : null}
      <ProductCreateDialog
        open={creating}
        phaseMode={phaseTab}
        onClose={() => setCreating(false)}
        onOpenEditor={(product) => onEditProduct?.(product)}
        onPublished={(saved) => setToast(`已发布产品「${saved.name}」`)}
        onStashed={() => setToast("已暂存至 AI 草稿箱")}
        onHandOffToBatch={openBatchFromSingleHandoff}
      />
      <ProductBatchWorkbenchModal
        open={batchModal.open}
        initialMode={batchModal.mode}
        targetRows={batchModal.rows}
        focusItemId={batchModal.focusItemId}
        handoffBundle={batchModal.handoffBundle}
        onClose={() => setBatchModal((prev) => ({ ...prev, open: false, handoffBundle: null }))}
        onOpenEditor={(product) => onEditProduct?.(product)}
        onBatchPublished={(res) => {
          setSelected([]);
          const parts = [];
          if (res?.createdCount) parts.push(`新增发布 ${res.createdCount} 个`);
          if (res?.updatedCount) parts.push(`覆盖更新 ${res.updatedCount} 个`);
          setToast(parts.length ? `已完成：${parts.join("，")}` : `已提交 ${res?.records?.length || 0} 个产品`);
        }}
      />
    </div>
  );
}

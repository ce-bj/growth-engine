import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AiSpark } from "./Icons";
import CaseLayoutStylePicker from "./CaseLayoutStylePicker";
import { CASE_CATEGORIES, CASE_SITE_ARCHIVE, buildSuggestedRefines, refineCaseDraft } from "../caseStudyEngine";
import { runCustomerCaseAgent } from "../caseAgentClient";
import {
  appendCaseBatchItemRevision,
  buildOptimizeBatchItems,
  clearCommittedCaseItems,
  commitCaseBatchItems,
  getCaseBatchBoxSummary,
  getCaseBatchState,
  isCaseSourceStale,
  removeCaseBatchItem,
  retryCaseBatchItem,
  startCaseBatchRun,
  stopCaseBatchRun,
  subscribeCaseBatchState,
  switchAllCaseBatchStyle,
  switchCaseBatchItemStyle,
  switchCaseBatchItemVersion,
  updateCaseBatchItem,
} from "../caseBatchStore";
import { getCases } from "../customerCaseStore";
import "./product-ai-workbench.css";
import "./product-batch-workbench.css";

function isCaseCommitted(status) {
  return status === "published" || status === "updated" || status === "saved_draft";
}

function itemStatusLabel(item) {
  if (item.status === "running") return "处理中";
  if (item.status === "queued") return "排队中";
  if (item.status === "failed") return "失败";
  if (item.status === "published") return "已发布";
  if (item.status === "updated") return "已更新";
  if (item.status === "saved_draft") return "已转草稿";
  return item.taskType === "optimize" ? "待覆盖" : "待处理";
}

function itemDotClass(status) {
  if (status === "published" || status === "updated") return "is-pub";
  if (status === "saved_draft") return "is-review";
  if (status === "ready") return "is-high";
  return "";
}

export default function CaseBatchWorkbenchModal({
  open,
  initialMode = "review", // 'optimize_setup' | 'review'
  targetRows = [],
  focusItemId = "",
  focusBatchId = "",
  onClose,
  onOpenCase,
  onBatchCommitted,
}) {
  const [batchState, setBatchState] = useState(() => getCaseBatchState());
  const [phase, setPhase] = useState("review"); // 'setup' | 'running' | 'review'
  const [runningBatchId, setRunningBatchId] = useState("");

  // 批量优化准备态
  const [optItems, setOptItems] = useState([]);
  const [optEngine, setOptEngine] = useState("local");
  const [keepTitle, setKeepTitle] = useState(true);
  const [sharedExtra, setSharedExtra] = useState("");
  const [layoutStyle, setLayoutStyle] = useState("case_review");
  const [themeColor, setThemeColor] = useState("#2563eb");
  const [keepImagesInPlain, setKeepImagesInPlain] = useState(true);
  const [moreOpen, setMoreOpen] = useState(false);
  const [enableWebSearch, setEnableWebSearch] = useState(true);
  const [enabledL2, setEnabledL2] = useState(() => CASE_SITE_ARCHIVE.fields.map((f) => f.key));

  // 任务箱速审态（意图 + 批次 + 状态）
  const [intentFilter, setIntentFilter] = useState("all"); // 'all' | 'create' | 'optimize'
  const [batchFilter, setBatchFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("pending"); // 'pending' | 'failed' | 'committed'
  const [reviewViewMode, setReviewViewMode] = useState("result"); // 'result' | 'compare'
  const [phonePreview, setPhonePreview] = useState(false);
  const [activeReviewId, setActiveReviewId] = useState("");
  const [checkedIds, setCheckedIds] = useState([]);
  const [refineInput, setRefineInput] = useState("");
  const [refineBusy, setRefineBusy] = useState(false);
  const [styleBusy, setStyleBusy] = useState(false);
  const [commitConfirm, setCommitConfirm] = useState(null); // { ids, action, createCount, updateCount, publicCount }
  const [notice, setNotice] = useState("");

  const editorRef = useRef(null);
  const autoSwitchedRef = useRef(false);
  const lastActiveIdRef = useRef("");

  useEffect(() => subscribeCaseBatchState(setBatchState), []);

  // 打开弹窗时定位阶段
  useEffect(() => {
    if (!open) return;
    setNotice("");
    setRefineInput("");
    setRefineBusy(false);
    setStyleBusy(false);
    setCommitConfirm(null);
    setPhonePreview(false);

    if (initialMode === "optimize_setup") {
      setOptItems(buildOptimizeBatchItems(targetRows));
      setOptEngine("local");
      setKeepTitle(true);
      setSharedExtra("");
      setLayoutStyle("case_review");
      setThemeColor("#2563eb");
      setKeepImagesInPlain(true);
      setMoreOpen(false);
      setEnableWebSearch(true);
      setEnabledL2(CASE_SITE_ARCHIVE.fields.map((f) => f.key));
      setPhase("setup");
      return;
    }

    const latest = getCaseBatchState();
    setBatchState(latest);
    setIntentFilter("all");
    setBatchFilter("all");

    const runningBatch =
      (focusBatchId && latest.batches.find((b) => b.id === focusBatchId && b.running)) ||
      latest.batches.find((b) => b.running);

    if (runningBatch && !focusItemId) {
      autoSwitchedRef.current = false;
      setRunningBatchId(runningBatch.id);
      setPhase("running");
      return;
    }

    autoSwitchedRef.current = true;
    const focusItem = focusItemId ? latest.items.find((it) => it.id === focusItemId) : null;
    const pendingList = latest.items.filter(
      (it) => it.status === "ready" || it.status === "running" || it.status === "queued",
    );
    const nextStatus = focusItem
      ? isCaseCommitted(focusItem.status)
        ? "committed"
        : focusItem.status === "failed"
          ? "failed"
          : "pending"
      : pendingList.length > 0
        ? "pending"
        : latest.items.some((it) => it.status === "failed")
          ? "failed"
          : latest.items.length > 0
            ? "committed"
            : "pending";
    setStatusFilter(nextStatus);
    setCheckedIds(latest.items.filter((it) => it.status === "ready").map((it) => it.id));
    const pick = focusItem || pendingList[0] || latest.items[0] || null;
    setActiveReviewId(pick?.id || "");
    setReviewViewMode(pick?.taskType === "optimize" ? "compare" : "result");
    lastActiveIdRef.current = pick?.id || "";
    setPhase("review");
  }, [open, initialMode, targetRows, focusItemId, focusBatchId]);

  const allItems = batchState.items || [];
  const allBatches = batchState.batches || [];
  const summary = useMemo(() => getCaseBatchBoxSummary(batchState), [batchState]);

  const runningBatch = useMemo(
    () => allBatches.find((b) => b.id === runningBatchId) || allBatches.find((b) => b.running) || null,
    [allBatches, runningBatchId],
  );
  const runningBatchItems = useMemo(
    () => (runningBatch ? allItems.filter((it) => it.batchId === runningBatch.id) : []),
    [allItems, runningBatch],
  );

  // 当前队列跑完后自动进入速审台
  useEffect(() => {
    if (!open || phase !== "running" || !runningBatch) return;
    if (!runningBatch.running && !autoSwitchedRef.current) {
      autoSwitchedRef.current = true;
      setIntentFilter("all");
      setBatchFilter("all");
      setStatusFilter("pending");
      const readyInBatch = allItems.filter((it) => it.batchId === runningBatch.id && it.status === "ready");
      setCheckedIds(readyInBatch.map((it) => it.id));
      const first = readyInBatch[0] || allItems.find((it) => it.status === "ready") || allItems[0] || null;
      setActiveReviewId(first?.id || "");
      setReviewViewMode(first?.taskType === "optimize" ? "compare" : "result");
      lastActiveIdRef.current = first?.id || "";
      setPhase("review");
    }
  }, [open, phase, runningBatch, allItems]);

  const optImageTotal = useMemo(
    () => optItems.reduce((sum, it) => sum + (it.origImageCount || 0), 0),
    [optItems],
  );

  const scopeItems = useMemo(() => {
    return allItems.filter((it) => {
      if (intentFilter !== "all" && it.taskType !== intentFilter) return false;
      if (batchFilter !== "all" && it.batchId !== batchFilter) return false;
      return true;
    });
  }, [allItems, intentFilter, batchFilter]);

  const scopePendingCount = useMemo(
    () => scopeItems.filter((it) => it.status === "ready" || it.status === "running" || it.status === "queued").length,
    [scopeItems],
  );
  const scopeFailedCount = useMemo(
    () => scopeItems.filter((it) => it.status === "failed").length,
    [scopeItems],
  );
  const scopeCommittedCount = useMemo(
    () => scopeItems.filter((it) => isCaseCommitted(it.status)).length,
    [scopeItems],
  );

  const filteredItems = useMemo(() => {
    if (statusFilter === "pending") {
      return scopeItems.filter((it) => it.status === "ready" || it.status === "running" || it.status === "queued");
    }
    if (statusFilter === "failed") {
      return scopeItems.filter((it) => it.status === "failed");
    }
    return scopeItems.filter((it) => isCaseCommitted(it.status));
  }, [scopeItems, statusFilter]);

  const currentItem = useMemo(
    () => allItems.find((it) => it.id === activeReviewId) || filteredItems[0] || null,
    [allItems, activeReviewId, filteredItems],
  );

  // 切换条目时：优化态默认「原文对照」，新建态默认「单栏成稿」
  useEffect(() => {
    if (phase !== "review" || !currentItem) return;
    if (lastActiveIdRef.current !== currentItem.id) {
      lastActiveIdRef.current = currentItem.id;
      setReviewViewMode(currentItem.taskType === "optimize" ? "compare" : "result");
      setPhonePreview(false);
    }
  }, [phase, currentItem?.id, currentItem?.taskType]);

  const isCurrentOptimize = currentItem?.taskType === "optimize";
  const isCurrentCommitted = currentItem ? isCaseCommitted(currentItem.status) : false;
  const isViewingV0 = currentItem?.activeVersionId === "v0";
  const currentStale = useMemo(() => (currentItem ? isCaseSourceStale(currentItem) : false), [currentItem]);

  const refineChips = useMemo(() => {
    if (!currentItem) return [];
    const fromModel = Array.isArray(currentItem.suggestedRefines)
      ? currentItem.suggestedRefines.map((x) => String(x || "").trim()).filter(Boolean)
      : [];
    if (fromModel.length) return fromModel.slice(0, 4);
    return buildSuggestedRefines({
      optimize: currentItem.taskType === "optimize",
      tier: currentItem.tier,
      title: currentItem.draftTitle,
      bodyHtml: currentItem.draftBody,
    });
  }, [currentItem]);

  // 同步正文富文本
  useEffect(() => {
    if (
      !open ||
      phase !== "review" ||
      reviewViewMode === "compare" ||
      isViewingV0 ||
      !editorRef.current ||
      !currentItem
    ) {
      return;
    }
    const html = currentItem.draftBody || "";
    if (editorRef.current.innerHTML !== html) {
      editorRef.current.innerHTML = html;
    }
  }, [
    open,
    phase,
    reviewViewMode,
    isViewingV0,
    currentItem?.id,
    currentItem?.activeVersionId,
    currentItem?.draftBody,
    currentItem?.layoutStyle,
    currentItem?.themeColor,
    currentItem?.keepImagesInPlain,
  ]);

  // 键盘 ↑ / ↓ 连续切篇
  useEffect(() => {
    if (!open || phase !== "review") return undefined;
    const onKeyDown = (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const tag = document.activeElement?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        document.activeElement?.isContentEditable
      ) {
        return;
      }
      if (!filteredItems.length) return;
      e.preventDefault();
      const idx = filteredItems.findIndex((it) => it.id === currentItem?.id);
      const delta = e.key === "ArrowDown" ? 1 : -1;
      const nextIdx = Math.max(0, Math.min(filteredItems.length - 1, (idx < 0 ? 0 : idx) + delta));
      setActiveReviewId(filteredItems[nextIdx].id);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, phase, filteredItems, currentItem?.id]);

  // 已勾选待处理集合（拆分新建 / 优化）
  const checkedReadyItems = useMemo(
    () => allItems.filter((it) => checkedIds.includes(it.id) && it.status === "ready"),
    [allItems, checkedIds],
  );
  const checkedCreateItems = useMemo(
    () => checkedReadyItems.filter((it) => it.taskType === "create"),
    [checkedReadyItems],
  );
  const checkedOptimizeItems = useMemo(
    () => checkedReadyItems.filter((it) => it.taskType === "optimize"),
    [checkedReadyItems],
  );
  const selectableScopeIds = useMemo(
    () => filteredItems.filter((it) => it.status === "ready").map((it) => it.id),
    [filteredItems],
  );

  if (!open) return null;

  const runningDoneCount = runningBatchItems.filter(
    (it) => it.status === "ready" || isCaseCommitted(it.status) || it.status === "failed",
  ).length;
  const runningReadyCount = runningBatchItems.filter((it) => it.status === "ready").length;
  const runningPct = runningBatchItems.length ? Math.round((runningDoneCount / runningBatchItems.length) * 100) : 0;

  const createTotalCount = allItems.filter((it) => it.taskType === "create").length;
  const optimizeTotalCount = allItems.filter((it) => it.taskType === "optimize").length;

  function handleLaunchBatchOptimize() {
    if (!optItems.length) return;
    autoSwitchedRef.current = false;
    const { batchId } = startCaseBatchRun({
      mode: "optimize",
      items: optItems,
      engine: optEngine,
      enabledL2,
      enableWebSearch,
      layoutStyle,
      themeColor,
      keepImagesInPlain,
      keepTitle,
      sharedExtra,
    });
    setRunningBatchId(batchId);
    setPhase("running");
  }

  async function handleSwitchItemStyle(patch) {
    if (!currentItem || styleBusy || refineBusy || isCurrentCommitted || isViewingV0) return;
    setStyleBusy(true);
    setReviewViewMode("result");
    try {
      await switchCaseBatchItemStyle(currentItem.id, {
        layoutStyle: patch.layoutStyle || currentItem.layoutStyle || "case_review",
        themeColor: patch.themeColor || currentItem.themeColor || "#2563eb",
        keepImagesInPlain:
          typeof patch.keepImagesInPlain === "boolean"
            ? patch.keepImagesInPlain
            : currentItem.keepImagesInPlain !== false,
      });
    } finally {
      setStyleBusy(false);
    }
  }

  async function handleApplyStyleToAll() {
    if (!currentItem || styleBusy) return;
    setStyleBusy(true);
    try {
      const count = await switchAllCaseBatchStyle({
        layoutStyle: currentItem.layoutStyle || "case_review",
        themeColor: currentItem.themeColor || "#2563eb",
        keepImagesInPlain: currentItem.keepImagesInPlain !== false,
      });
      setNotice(`已同步版式至 ${count} 篇待处理案例`);
    } finally {
      setStyleBusy(false);
    }
  }

  async function handleSingleRefine(instructionText) {
    const cmd = String(instructionText || "").trim();
    if (!cmd || !currentItem || refineBusy || isCurrentCommitted || isViewingV0) return;
    setRefineBusy(true);
    setReviewViewMode("result");
    setNotice("");
    const latestBody = editorRef.current?.innerHTML ?? currentItem.draftBody;
    const itemBatch = allBatches.find((b) => b.id === currentItem.batchId);
    try {
      if (currentItem.engine === "real") {
        const existingTitles = getCases()
          .filter((c) => !c.bin && c.id !== currentItem.sourceId)
          .map((c) => c.name);
        const data = await runCustomerCaseAgent({
          mode: "refine",
          traceId: currentItem.traceId || undefined,
          form: currentItem.inputForm || itemBatch?.config?.baseForm || {},
          source: currentItem.taskType === "optimize" ? currentItem.sourceCase || null : null,
          extra: itemBatch?.config?.sharedExtra || "",
          enabledL2: currentItem.enabledL2 || itemBatch?.config?.enabledL2 || [],
          existingTitles,
          instruction: cmd,
          layoutStyle: currentItem.layoutStyle || "case_review",
          themeColor: currentItem.themeColor || "#2563eb",
          keepImagesInPlain: currentItem.keepImagesInPlain !== false,
          currentDraft: {
            title: currentItem.draftTitle,
            summary: currentItem.draftSummary,
            body: latestBody,
          },
        });
        const nextBody = data.bodyHtml || latestBody;
        appendCaseBatchItemRevision(currentItem.id, {
          draftTitle: (data.title || "").trim() || currentItem.draftTitle,
          draftSummary: data.summary || currentItem.draftSummary,
          draftBody: nextBody,
          canonicalBody: nextBody,
          suggestedRefines: Array.isArray(data.suggestedRefines) ? data.suggestedRefines : currentItem.suggestedRefines,
          instruction: cmd,
        });
        if (editorRef.current) editorRef.current.innerHTML = nextBody;
        setNotice((data.changeSummary || []).filter(Boolean).join(" · ") || "已完成微调");
      } else {
        await new Promise((resolve) => window.setTimeout(resolve, 300));
        const refined = refineCaseDraft(
          {
            title: currentItem.draftTitle,
            summary: currentItem.draftSummary,
            body: currentItem.canonicalBody || latestBody,
            tier: currentItem.tier,
            layoutStyle: currentItem.layoutStyle,
            themeColor: currentItem.themeColor,
            keepImagesInPlain: currentItem.keepImagesInPlain,
          },
          cmd,
          {
            optimize: currentItem.taskType === "optimize",
            language: currentItem.inputForm?.language || "zh",
            layoutStyle: currentItem.layoutStyle || "case_review",
            themeColor: currentItem.themeColor || "#2563eb",
            keepImagesInPlain: currentItem.keepImagesInPlain !== false,
            lastInput: currentItem.inputForm,
            lastOptions: { enabledL2Keys: currentItem.enabledL2 },
          },
        );
        appendCaseBatchItemRevision(currentItem.id, {
          draftTitle: refined.title || currentItem.draftTitle,
          draftSummary: refined.summary || currentItem.draftSummary,
          draftBody: refined.body || latestBody,
          canonicalBody: refined.canonicalBody || refined.body || latestBody,
          suggestedRefines: refined.suggestedRefines || [],
          instruction: cmd,
        });
        if (editorRef.current) editorRef.current.innerHTML = refined.body || latestBody;
        setNotice(`已微调：${cmd}`);
      }
      setRefineInput("");
    } catch (err) {
      setNotice(err?.message || "微调失败");
    } finally {
      setRefineBusy(false);
    }
  }

  function requestCommit(ids, action) {
    const valid = allItems.filter((it) => ids.includes(it.id) && it.status === "ready");
    if (!valid.length) return;
    const createCount = valid.filter((it) => it.taskType === "create").length;
    const updateCount = valid.filter((it) => it.taskType === "optimize").length;
    const publicCount = valid.filter((it) => it.taskType === "create" && it.anonymityMode === "public").length;

    // 批量混合提交、含覆盖更新或含公开客户全称发布时，弹精简确认卡
    if ((valid.length > 1 && (updateCount > 0 || action !== "draft")) || (action === "published" && publicCount > 0)) {
      setCommitConfirm({
        ids: valid.map((it) => it.id),
        action,
        createCount,
        updateCount,
        publicCount,
      });
      return;
    }
    executeCommit(valid.map((it) => it.id), action);
  }

  function executeCommit(ids, action) {
    setCommitConfirm(null);
    if (currentItem && reviewViewMode !== "compare" && !isViewingV0 && editorRef.current) {
      updateCaseBatchItem(currentItem.id, { draftBody: editorRef.current.innerHTML });
    }
    const res = commitCaseBatchItems(ids, action);
    setCheckedIds((prev) => prev.filter((id) => !ids.includes(id)));
    onBatchCommitted?.(res, action);
    const parts = [];
    if (res.createdPublishedCount) parts.push(`新发布 ${res.createdPublishedCount} 篇`);
    if (res.createdDraftCount) parts.push(`转草稿 ${res.createdDraftCount} 篇`);
    if (res.updatedCount) parts.push(`覆盖更新 ${res.updatedCount} 篇`);
    if (parts.length) setNotice(`已完成：${parts.join("，")}`);
  }

  function handleOpenCurrentInEditor() {
    if (!currentItem) return;
    if (isCurrentCommitted && currentItem.savedCaseId) {
      onClose?.();
      onOpenCase?.(currentItem.savedCaseId);
      return;
    }
    if (reviewViewMode !== "compare" && !isViewingV0 && editorRef.current) {
      updateCaseBatchItem(currentItem.id, { draftBody: editorRef.current.innerHTML });
    }
    const action = currentItem.taskType === "optimize" ? "overwrite" : "draft";
    const res = commitCaseBatchItems([currentItem.id], action);
    const id = res.records?.[0]?.id || currentItem.sourceId;
    if (id) {
      onClose?.();
      onOpenCase?.(id);
    }
  }

  function handleDeleteItem(e, itemId) {
    e.stopPropagation();
    removeCaseBatchItem(itemId);
    setCheckedIds((prev) => prev.filter((id) => id !== itemId));
    if (activeReviewId === itemId) setActiveReviewId("");
  }

  const modalSize =
    phase === "setup" ? "is-form" : phase === "running" ? "is-case-running" : "is-batch-wide";

  const headTitle =
    phase === "setup"
      ? "AI 批量优化"
      : phase === "running"
        ? runningBatch?.taskType === "optimize"
          ? "批量优化中"
          : "批量生成中"
        : "AI 案例任务箱";

  const allCheckedOptimizeAreDraft =
    checkedOptimizeItems.length > 0 && checkedOptimizeItems.every((it) => it.origStatus === "draft");

  const modalNode = (
    <div
      className="pdp-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={headTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className={`pdp-modal ${modalSize}`} onClick={(e) => e.stopPropagation()}>
        <header className="pdp-modal-head">
          <div className="pdp-head-left">
            <AiSpark />
            <h2 className="pdp-head-title">{headTitle}</h2>

            {phase === "review" && allItems.length > 0 && (
              <div className="pdp-seg" role="tablist" aria-label="类型筛选">
                {[
                  ["all", `全部 ${allItems.length}`],
                  ["create", `新建 ${createTotalCount}`],
                  ["optimize", `优化 ${optimizeTotalCount}`],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={intentFilter === key}
                    className={intentFilter === key ? "is-on" : ""}
                    onClick={() => setIntentFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {phase === "review" && allBatches.length > 1 && (
              <select
                className="pdpb-batch-select"
                aria-label="按批次筛选"
                value={batchFilter}
                onChange={(e) => setBatchFilter(e.target.value)}
              >
                <option value="all">全部批次</option>
                {allBatches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="pdp-head-right">
            {phase === "review" && summary.committedCount > 0 && (
              <button
                type="button"
                className="pdp-ghost-btn"
                onClick={() => {
                  clearCommittedCaseItems();
                  setNotice("已清理已处理记录");
                }}
              >
                清理已处理
              </button>
            )}
            <button type="button" className="pdp-icon-close" aria-label="关闭弹窗" onClick={onClose}>
              ×
            </button>
          </div>
        </header>

        <div className="pdp-modal-body">
          {/* STAGE 0：批量优化准备态 */}
          {phase === "setup" && (
            <div className="pdp-form-body">
              <div className="pdp-form-stack">
                <div className="pdp-stat-strip">
                  <div className="pdp-stat-cell">
                    <span>已选案例</span>
                    <strong>{optItems.length} 篇</strong>
                  </div>
                  <div className="pdp-stat-cell">
                    <span>原实拍图</span>
                    <strong>{optImageTotal} 张</strong>
                  </div>
                </div>

                <div className="pdp-field">
                  <div className="pdp-label-row">
                    <span className="pdp-label">优化对象</span>
                    <span className="pdp-opt">{optItems.length} 篇</span>
                  </div>
                  <div className="pdpb-chip-wrap">
                    {optItems.map((it) => (
                      <span key={it.id} className="pdpb-prod-chip" title={it.title}>
                        <span className="pdpb-prod-chip-name">{it.title}</span>
                        <span className="pdpb-prod-chip-len">{it.origWordCount}字</span>
                        {optItems.length > 1 && (
                          <button
                            type="button"
                            className="pdpb-chip-x"
                            aria-label={`移除 ${it.title}`}
                            onClick={() => setOptItems((prev) => prev.filter((x) => x.id !== it.id))}
                          >
                            ×
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="pdp-field">
                  <div className="pdp-label-row">
                    <span className="pdp-label">执行引擎</span>
                    <div className="pdp-mode-switch" role="radiogroup" aria-label="批量优化执行引擎">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={optEngine === "local"}
                        className={optEngine === "local" ? "is-on" : ""}
                        onClick={() => setOptEngine("local")}
                      >
                        本地演示
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={optEngine === "real"}
                        className={optEngine === "real" ? "is-on" : ""}
                        onClick={() => setOptEngine("real")}
                      >
                        真实 Agent
                      </button>
                    </div>
                  </div>
                </div>

                <div className="pdp-field">
                  <div className="pdp-label-row">
                    <span className="pdp-label">保持原案例名称不变</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={keepTitle}
                      className={`pdp-switch${keepTitle ? " is-on" : ""}`}
                      onClick={() => setKeepTitle((v) => !v)}
                    />
                  </div>
                </div>

                <CaseLayoutStylePicker
                  variant="cards"
                  value={layoutStyle}
                  onChange={setLayoutStyle}
                  themeColor={themeColor}
                  onThemeColorChange={setThemeColor}
                  keepImagesInPlain={keepImagesInPlain}
                  onKeepImagesChange={setKeepImagesInPlain}
                  imageCount={optImageTotal}
                />

                <div className="pdp-field">
                  <div className="pdp-label-row">
                    <span className="pdp-label">共用补充说明</span>
                    <span className="pdp-opt">选填</span>
                  </div>
                  <textarea
                    className="pdp-textarea"
                    rows={2}
                    value={sharedExtra}
                    placeholder="补充统一交付口径、资质或清理要求"
                    onChange={(e) => setSharedExtra(e.target.value)}
                  />
                </div>

                <div className="pdp-more">
                  <button
                    type="button"
                    className="pdp-more-toggle"
                    aria-expanded={moreOpen}
                    onClick={() => setMoreOpen((v) => !v)}
                  >
                    <span>更多设置</span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <span className="pdp-opt">
                        知识画像 {enabledL2.length}/{CASE_SITE_ARCHIVE.fields.length} · {enableWebSearch ? "联网开" : "仅内源"}
                      </span>
                      <span className={`pdp-more-caret${moreOpen ? " is-open" : ""}`} aria-hidden="true" />
                    </span>
                  </button>
                  {moreOpen && (
                    <div className="pdp-more-panel">
                      <div className="pdp-field">
                        <span className="pdp-label">引用知识画像</span>
                        <div className="pdp-profile-grid">
                          {CASE_SITE_ARCHIVE.fields.map((item) => {
                            const on = enabledL2.includes(item.key);
                            return (
                              <label
                                key={item.key}
                                className={`pdp-profile-toggle${on ? " is-on" : ""}`}
                                title={item.value}
                              >
                                <input
                                  type="checkbox"
                                  checked={on}
                                  onChange={(e) =>
                                    setEnabledL2((prev) =>
                                      e.target.checked
                                        ? [...new Set([...prev, item.key])]
                                        : prev.filter((k) => k !== item.key),
                                    )
                                  }
                                />
                                <span>{item.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                      <div className="pdp-label-row is-tip">
                        <span className="pdp-label-with-tip">
                          <span className="pdp-label">联网搜索</span>
                          <span className="pdp-tip-mark" aria-hidden="true">?</span>
                        </span>
                        <span className="pdp-tip-bubble" role="tooltip">
                          按行业与业务场景联网查找相似优质客户案例，提炼行业术语与采购关注点辅助成稿；具体事实与数据严格以原案例及补充资料为准。
                        </span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={enableWebSearch}
                          className={`pdp-switch${enableWebSearch ? " is-on" : ""}`}
                          onClick={() => setEnableWebSearch((v) => !v)}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STAGE 1：当前新批次异步队列进度 */}
          {phase === "running" && (
            <div className="pdpb-run-wrap">
              <div className="pdpb-progress-head">
                <strong>{runningBatch?.label || "批量处理中"}</strong>
                <span>
                  {runningDoneCount} / {runningBatchItems.length} ({runningPct}%)
                </span>
              </div>
              <div className="pdpb-progress-track">
                <div className="pdpb-progress-fill" style={{ width: `${runningPct}%` }} />
              </div>
              <div className="pdpb-run-list">
                {runningBatchItems.map((it) => (
                  <div key={it.id} className={`pdpb-run-row${it.status === "running" ? " is-running" : ""}`}>
                    <div className="pdpb-run-left">
                      {it.status === "running" ? (
                        <span className="pdp-spinner" style={{ width: 13, height: 13, borderWidth: 1.5 }} />
                      ) : (
                        <i className={`pdpb-dot ${itemDotClass(it.status)}`} />
                      )}
                      <span className="pdpb-run-name" title={it.draftTitle || it.title}>
                        {it.draftTitle || it.title}
                      </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                      <span className="pdpb-run-angle">
                        {it.status === "failed" ? it.errorMessage || "失败" : itemStatusLabel(it)}
                      </span>
                      {it.status === "failed" && (
                        <button
                          type="button"
                          className="pdp-link-btn"
                          style={{ fontSize: 11 }}
                          onClick={() => retryCaseBatchItem(it.id)}
                        >
                          重试
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* STAGE 2：全量案例任务箱（新建与优化同框异构） */}
          {phase === "review" && (
            <div className="pdpb-review-shell">
              <aside className="pdpb-queue-pane">
                <div className="pdpb-queue-filters">
                  {[
                    ["pending", `待处理 ${scopePendingCount}`],
                    scopeFailedCount > 0 ? ["failed", `失败 ${scopeFailedCount}`] : null,
                    ["committed", `已处理 ${scopeCommittedCount}`],
                  ]
                    .filter(Boolean)
                    .map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        className={`pdpb-q-tab${statusFilter === key ? " is-on" : ""}`}
                        onClick={() => setStatusFilter(key)}
                      >
                        {label}
                      </button>
                    ))}
                </div>

                <div className="pdpb-queue-list">
                  {filteredItems.map((item) => {
                    const isActive = currentItem?.id === item.id;
                    const isChecked = checkedIds.includes(item.id);
                    const isReady = item.status === "ready";
                    const isOpt = item.taskType === "optimize";
                    return (
                      <div
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        className={`pdpb-q-item${isActive ? " is-active" : ""}`}
                        onClick={() => setActiveReviewId(item.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") setActiveReviewId(item.id);
                        }}
                      >
                        <input
                          type="checkbox"
                          disabled={!isReady}
                          checked={isReady && isChecked}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() =>
                            setCheckedIds((prev) =>
                              prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id],
                            )
                          }
                        />
                        <div className="pdpb-q-main">
                          <div className="pdpb-q-title-row">
                            <span className={`pdpb-kind-tag ${isOpt ? "is-opt" : "is-new"}`}>
                              {isOpt ? "优" : "新"}
                            </span>
                            {item.status === "running" && (
                              <span className="pdp-spinner" style={{ width: 10, height: 10, borderWidth: 1.5 }} />
                            )}
                            <span className="pdpb-q-title" title={item.draftTitle || item.title}>
                              {item.draftTitle || item.title}
                            </span>
                            <button
                              type="button"
                              className="pdpb-q-del"
                              aria-label="移出"
                              title="移出"
                              onClick={(e) => handleDeleteItem(e, item.id)}
                            >
                              ×
                            </button>
                          </div>
                          <div className={`pdpb-q-sub${item.status === "failed" ? " is-warn" : ""}`}>
                            {item.status === "failed" ? (
                              <>
                                <span>{item.errorMessage || "处理失败"}</span>
                                <button
                                  type="button"
                                  className="pdp-link-btn"
                                  style={{ fontSize: 11, marginLeft: 6 }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    retryCaseBatchItem(item.id);
                                  }}
                                >
                                  重试
                                </button>
                              </>
                            ) : isCaseCommitted(item.status) ? (
                              `${itemStatusLabel(item)} · ${item.committedAt || item.updatedAt || ""}`
                            ) : isOpt ? (
                              `${item.origStatus === "published" ? "线上" : "草稿"} · ${item.origWordCount || 0}→${
                                item.newWordCount || 0
                              }字`
                            ) : (
                              <>
                                <span className={item.anonymityMode === "public" ? "pdpb-warn-txt" : ""}>
                                  {item.anonymityMode === "public" ? "公开全称" : "脱敏"}
                                </span>
                                {item.images?.length ? ` · ${item.images.length}图` : ""}
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {filteredItems.length === 0 && (
                    <div className="pdpb-empty-queue">
                      <span>暂无案例</span>
                    </div>
                  )}
                </div>
              </aside>

              <main className="pdpb-preview-pane">
                {notice && (
                  <div className="pdp-banner is-blue">
                    <span>{notice}</span>
                    <button type="button" className="pdp-link-btn" onClick={() => setNotice("")}>
                      ×
                    </button>
                  </div>
                )}

                {currentItem ? (
                  currentItem.status === "failed" ? (
                    <div className="pdpb-center-state">
                      <strong>{currentItem.errorMessage || "处理失败"}</strong>
                      <button
                        type="button"
                        className="pdp-btn is-primary"
                        onClick={() => retryCaseBatchItem(currentItem.id)}
                      >
                        重新处理
                      </button>
                    </div>
                  ) : currentItem.status === "running" || currentItem.status === "queued" ? (
                    <div className="pdp-loading-state">
                      <div className="pdp-gen-head">
                        <span className="pdp-spinner" aria-hidden="true" />
                        <div className="pdp-gen-title">
                          {currentItem.status === "running" ? "处理中…" : "排队中…"}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* 顶部上下文条：新建 vs 优化 同框异构 */}
                      <div className="pdp-status-strip">
                        <div className="pdp-status-tags">
                          <span className={`pdpb-kind-tag ${isCurrentOptimize ? "is-opt" : "is-new"}`}>
                            {isCurrentOptimize ? "优化" : "新建"}
                          </span>

                          {isCurrentCommitted ? (
                            <span className="pdpb-badge is-pub">{itemStatusLabel(currentItem)}</span>
                          ) : isCurrentOptimize ? (
                            <>
                              <span className="pdp-mini-pill">
                                {currentItem.origStatus === "published" ? "线上已发布" : "原草稿"}
                              </span>
                              <span className="pdp-mini-pill">
                                {currentItem.origWordCount || 0} → {currentItem.newWordCount || 0} 字
                              </span>
                              {currentItem.retainedImageCount > 0 && (
                                <span className="pdp-mini-pill is-blue">原图 {currentItem.retainedImageCount}</span>
                              )}
                              {currentItem.removedComplianceCount > 0 && (
                                <span className="pdpb-badge is-high">清词 {currentItem.removedComplianceCount}</span>
                              )}
                              {currentStale && (
                                <span className="pdpb-badge is-conflict" title="线上原案例在生成后已被修改">
                                  原文已更新
                                </span>
                              )}
                            </>
                          ) : (
                            <div className="ccase-inline-anon">
                              <div className="pdp-seg" role="radiogroup" aria-label="客户展示方式">
                                <button
                                  type="button"
                                  role="radio"
                                  aria-checked={currentItem.anonymityMode !== "public"}
                                  className={currentItem.anonymityMode !== "public" ? "is-on" : ""}
                                  onClick={() => updateCaseBatchItem(currentItem.id, { anonymityMode: "anonymous" })}
                                >
                                  脱敏
                                </button>
                                <button
                                  type="button"
                                  role="radio"
                                  aria-checked={currentItem.anonymityMode === "public"}
                                  className={currentItem.anonymityMode === "public" ? "is-on is-pub-warn" : ""}
                                  onClick={() => updateCaseBatchItem(currentItem.id, { anonymityMode: "public" })}
                                >
                                  公开全称
                                </button>
                              </div>
                              <input
                                className={`pdpb-anon-input${
                                  currentItem.anonymityMode === "public" ? " is-pub" : ""
                                }`}
                                value={currentItem.customerDisplayName || ""}
                                placeholder={
                                  currentItem.anonymityMode === "public" ? "已授权客户全称" : "脱敏称谓"
                                }
                                onChange={(e) =>
                                  updateCaseBatchItem(currentItem.id, { customerDisplayName: e.target.value })
                                }
                              />
                            </div>
                          )}
                        </div>

                        <div className="pdpb-canvas-tools">
                          {isCurrentOptimize && (currentItem.versions || []).length > 1 && (
                            <div className="pdp-version-list" role="tablist" aria-label="版本">
                              {currentItem.versions.map((ver) => (
                                <button
                                  key={ver.id}
                                  type="button"
                                  role="tab"
                                  aria-selected={currentItem.activeVersionId === ver.id}
                                  className={`pdp-version-chip${
                                    currentItem.activeVersionId === ver.id ? " is-on" : ""
                                  }`}
                                  title={ver.instruction}
                                  onClick={() => {
                                    switchCaseBatchItemVersion(currentItem.id, ver.id);
                                    if (ver.kind === "original") setReviewViewMode("result");
                                  }}
                                >
                                  {ver.label}
                                </button>
                              ))}
                            </div>
                          )}

                          {isCurrentOptimize && (
                            <div className="pdp-seg" role="group" aria-label="原文对照">
                              <button
                                type="button"
                                className={reviewViewMode === "compare" ? "is-on" : ""}
                                onClick={() => setReviewViewMode("compare")}
                              >
                                原文对照
                              </button>
                              <button
                                type="button"
                                className={reviewViewMode === "result" ? "is-on" : ""}
                                onClick={() => setReviewViewMode("result")}
                              >
                                优化后
                              </button>
                            </div>
                          )}

                          {reviewViewMode !== "compare" && (
                            <div className="pdp-seg" role="group" aria-label="视口">
                              <button
                                type="button"
                                className={!phonePreview ? "is-on" : ""}
                                onClick={() => setPhonePreview(false)}
                              >
                                PC
                              </button>
                              <button
                                type="button"
                                className={phonePreview ? "is-on" : ""}
                                onClick={() => setPhonePreview(true)}
                              >
                                手机
                              </button>
                            </div>
                          )}

                          {isCurrentCommitted && currentItem.savedCaseId && (
                            <button type="button" className="pdp-btn is-sm" onClick={handleOpenCurrentInEditor}>
                              打开编辑页
                            </button>
                          )}
                        </div>
                      </div>

                      {/* 展示版式与主色工具条 */}
                      {!isCurrentCommitted && !isViewingV0 && (
                        <div className="ccase-inbox-style-bar">
                          <CaseLayoutStylePicker
                            variant="toolbar"
                            value={currentItem.layoutStyle || "case_review"}
                            onChange={(nextStyle) => handleSwitchItemStyle({ layoutStyle: nextStyle })}
                            themeColor={currentItem.themeColor || "#2563eb"}
                            onThemeColorChange={(nextColor) => handleSwitchItemStyle({ themeColor: nextColor })}
                            keepImagesInPlain={currentItem.keepImagesInPlain !== false}
                            onKeepImagesChange={(checked) =>
                              handleSwitchItemStyle({ keepImagesInPlain: checked })
                            }
                            imageCount={currentItem.retainedImageCount || currentItem.images?.length || 0}
                            disabled={styleBusy || refineBusy}
                            extraAction={
                              summary.pendingCount > 1 ? (
                                <button
                                  type="button"
                                  className="pdp-link-btn"
                                  style={{ fontSize: 11, whiteSpace: "nowrap" }}
                                  disabled={styleBusy}
                                  onClick={handleApplyStyleToAll}
                                >
                                  应用全部
                                </button>
                              ) : null
                            }
                          />
                        </div>
                      )}

                      <div className={`pdp-canvas-scroll${phonePreview && reviewViewMode !== "compare" ? " is-phone" : ""}`}>
                        {isCurrentOptimize && reviewViewMode === "compare" ? (
                          <div className="pdp-compare-grid">
                            <div className="pdp-compare-col">
                              <div className="pdp-compare-head">原文</div>
                              <div className="pdp-compare-label">案例名称</div>
                              <div className="pdp-compare-value">
                                {currentItem.sourceCase?.name || currentItem.title || "—"}
                              </div>
                              <div className="pdp-compare-label">案例摘要</div>
                              <div className="pdp-compare-value">
                                {currentItem.sourceCase?.summary || "—"}
                              </div>
                              <div className="pdp-compare-label">案例正文</div>
                              <div
                                className="pdp-compare-html ccase-semantic-canvas"
                                dangerouslySetInnerHTML={{
                                  __html: currentItem.sourceCase?.body || "<p>—</p>",
                                }}
                              />
                            </div>
                            <div className="pdp-compare-col is-ai">
                              <div className="pdp-compare-head is-ai">优化后</div>
                              <div className="pdp-compare-label">案例名称</div>
                              <div className="pdp-compare-value">{currentItem.draftTitle || "—"}</div>
                              <div className="pdp-compare-label">案例摘要</div>
                              <div className="pdp-compare-value">{currentItem.draftSummary || "—"}</div>
                              <div className="pdp-compare-label">案例正文</div>
                              <div
                                className="pdp-compare-html ccase-semantic-canvas"
                                dangerouslySetInnerHTML={{ __html: currentItem.draftBody || "<p>—</p>" }}
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="pdp-canvas-inner">
                            <section className="pdp-summary-card">
                              <div className="pdp-summary-head">
                                <strong>案例名称 · 分类</strong>
                                <span className="pdp-char-count">
                                  {isCurrentOptimize && currentItem.keepTitle
                                    ? "原值锁定"
                                    : `${(isViewingV0 ? currentItem.sourceCase?.name || "" : currentItem.draftTitle || "").length} 字`}
                                </span>
                              </div>
                              {isCurrentCommitted || isViewingV0 || (isCurrentOptimize && currentItem.keepTitle) ? (
                                <div className="pdp-readonly-value">
                                  {isViewingV0 ? currentItem.sourceCase?.name || "" : currentItem.draftTitle || currentItem.title}
                                </div>
                              ) : (
                                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 140px", gap: 8 }}>
                                  <input
                                    className="pdp-input"
                                    value={currentItem.draftTitle || ""}
                                    onChange={(e) =>
                                      updateCaseBatchItem(currentItem.id, {
                                        draftTitle: e.target.value,
                                        manualEdited: true,
                                      })
                                    }
                                  />
                                  <select
                                    className="pdp-select"
                                    value={currentItem.categories?.[0] || CASE_CATEGORIES[0]}
                                    onChange={(e) =>
                                      updateCaseBatchItem(currentItem.id, {
                                        categories: [e.target.value],
                                        manualEdited: true,
                                      })
                                    }
                                  >
                                    {CASE_CATEGORIES.map((cat) => (
                                      <option key={cat} value={cat}>
                                        {cat}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}
                            </section>

                            <section className="pdp-summary-card">
                              <div className="pdp-summary-head">
                                <strong>案例摘要</strong>
                                <span className="pdp-char-count">
                                  {(isViewingV0
                                    ? currentItem.sourceCase?.summary || ""
                                    : currentItem.draftSummary || ""
                                  ).length}{" "}
                                  字
                                </span>
                              </div>
                              <textarea
                                style={{ minHeight: 74 }}
                                value={
                                  isViewingV0
                                    ? currentItem.sourceCase?.summary || ""
                                    : currentItem.draftSummary || ""
                                }
                                readOnly={isCurrentCommitted || isViewingV0}
                                onChange={(e) =>
                                  updateCaseBatchItem(currentItem.id, {
                                    draftSummary: e.target.value,
                                    manualEdited: true,
                                  })
                                }
                              />
                            </section>

                            <section className="pdp-rich-card">
                              <div className="pdp-rich-toolbar">
                                <strong>案例正文</strong>
                              </div>
                              {isViewingV0 ? (
                                <div
                                  className="pdp-compare-html ccase-semantic-canvas"
                                  dangerouslySetInnerHTML={{
                                    __html: currentItem.sourceCase?.body || "<p>—</p>",
                                  }}
                                />
                              ) : (
                                <div
                                  ref={editorRef}
                                  className="pdp-editable-body ccase-semantic-canvas"
                                  contentEditable={!isCurrentCommitted}
                                  suppressContentEditableWarning
                                  onInput={() => {
                                    if (!editorRef.current) return;
                                    updateCaseBatchItem(currentItem.id, {
                                      draftBody: editorRef.current.innerHTML,
                                      manualEdited: true,
                                    });
                                  }}
                                />
                              )}
                            </section>
                          </div>
                        )}
                      </div>

                      {!isCurrentCommitted && (
                        <div className="pdp-refine-bar">
                          <div className="pdp-quick-row">
                            <span className="pdp-quick-label">微调</span>
                            {refineChips.map((chip) => (
                              <button
                                key={chip}
                                type="button"
                                className={`pdp-quick-chip${refineInput === chip ? " is-on" : ""}`}
                                disabled={refineBusy || isViewingV0}
                                onClick={() => setRefineInput(chip)}
                              >
                                {chip}
                              </button>
                            ))}
                          </div>
                          <div className="pdp-refine-input-row">
                            <input
                              value={refineInput}
                              disabled={refineBusy || isViewingV0}
                              placeholder={isViewingV0 ? "切回优化版本后微调" : "输入本篇微调要求"}
                              onChange={(e) => setRefineInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") handleSingleRefine(refineInput);
                              }}
                            />
                            <button
                              type="button"
                              className="pdp-btn"
                              disabled={refineBusy || isViewingV0 || !refineInput.trim()}
                              onClick={() => handleSingleRefine(refineInput)}
                            >
                              {refineBusy ? "微调中…" : "微调"}
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )
                ) : (
                  <div className="pdpb-center-state">
                    <span>暂无待审客户案例</span>
                  </div>
                )}
              </main>
            </div>
          )}
        </div>

        <footer className="pdp-modal-foot">
          <div className="pdp-foot-note">
            {phase === "review" ? (
              <button
                type="button"
                className="pdp-link-btn"
                disabled={selectableScopeIds.length === 0}
                onClick={() => setCheckedIds(selectableScopeIds)}
              >
                全选当前页 ({selectableScopeIds.length})
              </button>
            ) : (
              <div className="pdp-suite-bar">
                <span className="pdp-fixed-dots" aria-hidden="true">
                  <i />
                  <i />
                </span>
                <span className="pdp-suite-label">AI 内容生成 · 客户案例</span>
              </div>
            )}
          </div>

          <div className="pdp-foot-actions">
            {phase === "setup" ? (
              <>
                <button type="button" className="pdp-btn" onClick={onClose}>
                  取消
                </button>
                <button
                  type="button"
                  className="pdp-btn is-primary"
                  disabled={optItems.length === 0}
                  onClick={handleLaunchBatchOptimize}
                >
                  开始优化 ({optItems.length})
                </button>
              </>
            ) : phase === "running" ? (
              <>
                <button
                  type="button"
                  className="pdp-btn is-danger-outline"
                  onClick={() => stopCaseBatchRun(runningBatch?.id)}
                >
                  停止
                </button>
                {runningReadyCount > 0 && (
                  <button
                    type="button"
                    className="pdp-btn"
                    onClick={() => {
                      autoSwitchedRef.current = true;
                      setStatusFilter("pending");
                      const first = runningBatchItems.find((it) => it.status === "ready");
                      if (first) setActiveReviewId(first.id);
                      setPhase("review");
                    }}
                  >
                    先看已完成 ({runningReadyCount})
                  </button>
                )}
                <button type="button" className="pdp-btn is-primary" onClick={onClose}>
                  后台运行
                </button>
              </>
            ) : checkedReadyItems.length > 1 ? (
              <>
                {checkedOptimizeItems.length === 0 ? (
                  <>
                    <button
                      type="button"
                      className="pdp-btn"
                      onClick={() =>
                        requestCommit(
                          checkedCreateItems.map((it) => it.id),
                          "draft",
                        )
                      }
                    >
                      批量转草稿 ({checkedCreateItems.length})
                    </button>
                    <button
                      type="button"
                      className="pdp-btn is-primary"
                      onClick={() =>
                        requestCommit(
                          checkedCreateItems.map((it) => it.id),
                          "published",
                        )
                      }
                    >
                      批量发布 ({checkedCreateItems.length})
                    </button>
                  </>
                ) : checkedCreateItems.length === 0 ? (
                  <>
                    {allCheckedOptimizeAreDraft && (
                      <button
                        type="button"
                        className="pdp-btn"
                        onClick={() =>
                          requestCommit(
                            checkedOptimizeItems.map((it) => it.id),
                            "published",
                          )
                        }
                      >
                        更新并发布 ({checkedOptimizeItems.length})
                      </button>
                    )}
                    <button
                      type="button"
                      className="pdp-btn is-primary"
                      onClick={() =>
                        requestCommit(
                          checkedOptimizeItems.map((it) => it.id),
                          "overwrite",
                        )
                      }
                    >
                      批量覆盖更新 ({checkedOptimizeItems.length})
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="pdp-btn is-primary"
                    onClick={() =>
                      requestCommit(
                        checkedReadyItems.map((it) => it.id),
                        "auto",
                      )
                    }
                  >
                    批量提交 ({checkedReadyItems.length})
                  </button>
                )}
              </>
            ) : currentItem && currentItem.status === "ready" ? (
              currentItem.taskType === "optimize" ? (
                <>
                  <button type="button" className="pdp-btn" onClick={handleOpenCurrentInEditor}>
                    打开编辑页
                  </button>
                  {currentItem.origStatus === "draft" && (
                    <button
                      type="button"
                      className="pdp-btn"
                      onClick={() => requestCommit([currentItem.id], "published")}
                    >
                      更新并发布
                    </button>
                  )}
                  <button
                    type="button"
                    className="pdp-btn is-primary"
                    onClick={() => requestCommit([currentItem.id], "overwrite")}
                  >
                    {currentItem.origStatus === "published" ? "覆盖更新线上" : "更新草稿"}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="pdp-btn"
                    onClick={() => requestCommit([currentItem.id], "draft")}
                  >
                    转入案例草稿
                  </button>
                  <button
                    type="button"
                    className="pdp-btn is-primary"
                    onClick={() => requestCommit([currentItem.id], "published")}
                  >
                    直接发布
                  </button>
                </>
              )
            ) : null}
          </div>
        </footer>
      </div>

      {/* 极简提交确认层 */}
      {commitConfirm && (
        <div className="pdp-submask" onClick={() => setCommitConfirm(null)}>
          <div className="pdp-subdialog" onClick={(e) => e.stopPropagation()}>
            <h3>确认提交 {commitConfirm.ids.length} 篇案例</h3>
            <div className="pdpb-confirm-rows">
              {commitConfirm.createCount > 0 && (
                <div className="pdpb-confirm-row">
                  <span className="pdpb-kind-tag is-new">新建</span>
                  <strong>
                    {commitConfirm.createCount} 篇
                    {commitConfirm.action === "draft" ? "转入案例草稿" : "发布上线"}
                  </strong>
                </div>
              )}
              {commitConfirm.updateCount > 0 && (
                <div className="pdpb-confirm-row">
                  <span className="pdpb-kind-tag is-opt">优化</span>
                  <strong>
                    {commitConfirm.updateCount} 篇
                    {commitConfirm.action === "published" ? "更新并发布" : "原地覆盖更新"}
                  </strong>
                </div>
              )}
              {commitConfirm.publicCount > 0 && (
                <div className="pdpb-confirm-row is-warn">
                  <span className="pdpb-badge is-conflict">公开全称</span>
                  <strong>含 {commitConfirm.publicCount} 篇公开客户全称</strong>
                </div>
              )}
            </div>
            <div className="pdp-subdialog-actions">
              <button type="button" className="pdp-btn" onClick={() => setCommitConfirm(null)}>
                取消
              </button>
              <button
                type="button"
                className="pdp-btn is-primary"
                onClick={() => executeCommit(commitConfirm.ids, commitConfirm.action)}
              >
                确认提交
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalNode, document.body) : modalNode;
}

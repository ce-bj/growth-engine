import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AiSpark } from "./Icons";
import ProductLayoutStyleBar from "./ProductLayoutStyleBar";
import ProductSplitConfirmView from "./ProductSplitConfirmView";
import {
  BATCH_MULTI_SOURCE_PRESETS,
  BATCH_SHARED_DEMO_TEXT,
  appendBatchItemRevision,
  clearCommittedBatchItems,
  countOriginalImagesInItems,
  getBatchBoxSummary,
  getBatchState,
  getPresetSplitBundle,
  isProductSourceStale,
  parseMixedBatchSources,
  planBatchDifferentiation,
  publishBatchTaskItems,
  removeBatchTaskItem,
  retryBatchTaskItem,
  runSingleBatchItemGeneration,
  startBatchAsyncRun,
  stopBatchRunner,
  subscribeBatchState,
  switchAllPendingBatchLayoutStyle,
  switchBatchItemLayoutStyle,
  switchBatchItemVersion,
  updateBatchTaskItem,
} from "../batchTaskStore";
import { PRODUCT_CATEGORIES, refineWholeDraft, rerenderDetailLayout, stripPreviewMarkup } from "../pdpGenerator";
import {
  SITE_PROFILE_ARCHIVE,
  detailRichTextLength,
  getProducts,
  toEditorProduct,
} from "../productStore";
import "./product-ai-workbench.css";
import "./product-batch-workbench.css";

const SAMPLE_GLOBAL_CHIPS = [
  "篇幅压短 30%，保留参数表",
  "补充工况选型对比列",
  "语气更偏工程师口吻",
];

function pickRepresentativeIndexes(items) {
  if (items.length <= 2) return items.map((_, i) => i);
  return [0, Math.min(items.length - 1, 1)];
}

function fileKindLabel(kind) {
  if (kind === "excel") return "表格";
  if (kind === "image") return "图片";
  return "文档";
}

function classifyPickedFile(file) {
  const name = String(file?.name || "").toLowerCase();
  if (file?.type?.startsWith("image/") || /\.(png|jpe?g|webp|gif|svg|bmp)$/.test(name)) return "image";
  if (/\.(xlsx|xls|csv|tsv)$/.test(name)) return "excel";
  return "doc";
}

function isCommitted(status) {
  return status === "published" || status === "updated";
}

function statusBadgeText(item) {
  if (item.status === "published") return "已发布";
  if (item.status === "updated") return "已更新";
  if (item.status === "failed") return "失败";
  if (item.status === "running") return "生成中";
  if (item.status === "queued") return "排队中";
  return item.taskType === "optimize" ? "待覆盖" : "待发布";
}

export default function ProductBatchWorkbenchModal({
  open,
  initialMode = "optimize", // 'optimize' | 'create' | 'review'
  targetRows = [],
  focusItemId = "",
  handoffBundle = null,
  onClose,
  onOpenEditor,
  onBatchPublished,
}) {
  const [batchState, setBatchState] = useState(() => getBatchState());
  const [mode, setMode] = useState(initialMode === "create" ? "create" : "optimize");
  const [phase, setPhase] = useState("setup"); // 'setup' | 'parsed' | 'sampling' | 'sample' | 'running' | 'review'
  const [runningBatchId, setRunningBatchId] = useState("");

  // 批量优化准备态
  const [optItems, setOptItems] = useState([]);
  const [sharedOpen, setSharedOpen] = useState(false);
  const [sharedMaterial, setSharedMaterial] = useState("");
  const [sharedFileName, setSharedFileName] = useState("");

  // 批量新建：多源混传态
  const [mixedFiles, setMixedFiles] = useState([]);
  const [mixedFileTexts, setMixedFileTexts] = useState({});
  const [createRawText, setCreateRawText] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [sourceSummary, setSourceSummary] = useState("");
  const [parsing, setParsing] = useState(false);
  const [parsedItems, setParsedItems] = useState([]);
  const [parsedSelectedIds, setParsedSelectedIds] = useState([]);
  const [unassignedImages, setUnassignedImages] = useState([]);
  const [parsedSharedText, setParsedSharedText] = useState("");

  // 策略与排版设置
  const [strategy, setStrategy] = useState("strict_fact");
  const [layoutStyle, setLayoutStyle] = useState("structured");
  const [themeColor, setThemeColor] = useState("#2563eb");
  const [keepImagesInPlain, setKeepImagesInPlain] = useState(true);
  const [enableWebSearch, setEnableWebSearch] = useState(false);
  const [enableDiffPlan, setEnableDiffPlan] = useState(true);
  const [moreOpen, setMoreOpen] = useState(false);
  const [profileFields, setProfileFields] = useState(() =>
    SITE_PROFILE_ARCHIVE.fields.map((f) => ({ ...f, enabled: true })),
  );

  // 样板试跑态
  const [plannedAll, setPlannedAll] = useState([]);
  const [sampleIndexes, setSampleIndexes] = useState([]);
  const [sampleResults, setSampleResults] = useState({});
  const [activeSampleIdx, setActiveSampleIdx] = useState(0);
  const [sampleViewMode, setSampleViewMode] = useState("compare");
  const [globalInstruction, setGlobalInstruction] = useState("");
  const [sampleBusy, setSampleBusy] = useState(false);

  // 草稿箱速审态（意图分段 + 批次筛选 + 状态过滤）
  const [intentFilter, setIntentFilter] = useState("all"); // 'all' | 'create' | 'optimize'
  const [batchFilter, setBatchFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("pending"); // 'pending' | 'committed' | 'failed'
  const [activeReviewId, setActiveReviewId] = useState("");
  const [checkedReviewIds, setCheckedReviewIds] = useState([]);
  const [reviewViewMode, setReviewViewMode] = useState("result"); // 'result' | 'compare'
  const [phonePreview, setPhonePreview] = useState(false);
  const [singleRefineInput, setSingleRefineInput] = useState("");
  const [singleRefineBusy, setSingleRefineBusy] = useState(false);
  const [commitConfirm, setCommitConfirm] = useState(null); // { ids, createCount, updateCount }
  const [notice, setNotice] = useState("");

  const sharedFileRef = useRef(null);
  const mixedFileRef = useRef(null);
  const reviewEditorRef = useRef(null);
  const autoSwitchedRef = useRef(false);
  const lastActiveIdRef = useRef("");

  useEffect(() => subscribeBatchState(setBatchState), []);

  function runSampleWithConfig(sourceList, cfg, nextMode) {
    if (!sourceList.length) return;
    const planned = cfg.enableDiffPlan ? planBatchDifferentiation(sourceList) : sourceList;
    const idxs = pickRepresentativeIndexes(planned);
    setPlannedAll(planned);
    setSampleIndexes(idxs);
    setSampleBusy(true);
    setSampleViewMode(nextMode === "optimize" ? "compare" : "result");
    setPhase("sampling");

    window.setTimeout(() => {
      const nextMap = {};
      idxs.forEach((idx) => {
        nextMap[idx] = runSingleBatchItemGeneration(planned[idx], { ...cfg, mode: nextMode });
      });
      setSampleResults(nextMap);
      setActiveSampleIdx(idxs[0]);
      setSampleBusy(false);
      setPhase("sample");
    }, 340);
  }

  // 打开弹窗初始化
  useEffect(() => {
    if (!open) return;
    setNotice("");
    setMoreOpen(false);
    setGlobalInstruction("");
    setSingleRefineInput("");
    setCommitConfirm(null);
    setPhonePreview(false);
    setDragActive(false);
    autoSwitchedRef.current = false;

    const latest = getBatchState();
    setBatchState(latest);

    // 情况 1：单品拆多品移交
    if (handoffBundle && Array.isArray(handoffBundle.items) && handoffBundle.items.length >= 2) {
      const nextStrategy = handoffBundle.strategy || "strict_fact";
      const nextStyle = handoffBundle.layoutStyle || "structured";
      const nextColor = handoffBundle.themeColor || "#2563eb";
      const nextKeepImgs = handoffBundle.keepImagesInPlain !== false;
      const nextWeb = Boolean(handoffBundle.enableWebSearch);
      const nextProfile = handoffBundle.profileFields || SITE_PROFILE_ARCHIVE.fields.map((f) => ({ ...f, enabled: true }));
      const nextShared = handoffBundle.sharedText || "";

      setMode("create");
      setStrategy(nextStrategy);
      setLayoutStyle(nextStyle);
      setThemeColor(nextColor);
      setKeepImagesInPlain(nextKeepImgs);
      setEnableWebSearch(nextWeb);
      setEnableDiffPlan(true);
      setProfileFields(nextProfile);
      setParsedItems(handoffBundle.items);
      setParsedSelectedIds(handoffBundle.items.map((it) => it.id));
      setParsedSharedText(nextShared);
      setUnassignedImages([]);
      setSourceSummary("多品拆分");

      runSampleWithConfig(
        handoffBundle.items,
        {
          mode: "create",
          strategy: nextStrategy,
          layoutStyle: nextStyle,
          themeColor: nextColor,
          keepImagesInPlain: nextKeepImgs,
          enableWebSearch: nextWeb,
          enableDiffPlan: true,
          sharedMaterial: nextShared,
          globalInstruction: "",
          siteProfileFields: nextProfile,
        },
        "create",
      );
      return;
    }

    // 情况 2：打开全量产品草稿箱
    if (initialMode === "review") {
      setIntentFilter("all");
      setBatchFilter("all");
      const activeRunningBatch = latest.batches.find((b) => b.running);
      if (activeRunningBatch && !focusItemId) {
        setRunningBatchId(activeRunningBatch.id);
        setPhase("running");
        return;
      }
      const focusItem = focusItemId ? latest.items.find((it) => it.id === focusItemId) : null;
      const pendingItems = latest.items.filter(
        (it) => it.status === "ready" || it.status === "running" || it.status === "queued",
      );
      const nextStatusFilter = focusItem
        ? isCommitted(focusItem.status)
          ? "committed"
          : focusItem.status === "failed"
            ? "failed"
            : "pending"
        : pendingItems.length > 0
          ? "pending"
          : latest.items.some((it) => it.status === "failed")
            ? "failed"
            : latest.items.length > 0
              ? "committed"
              : "pending";
      setStatusFilter(nextStatusFilter);
      setCheckedReviewIds(latest.items.filter((it) => it.status === "ready").map((it) => it.id));
      const pick = focusItem || pendingItems[0] || latest.items[0] || null;
      setActiveReviewId(pick?.id || "");
      setReviewViewMode(pick?.taskType === "optimize" ? "compare" : "result");
      lastActiveIdRef.current = pick?.id || "";
      setPhase("review");
      return;
    }

    // 情况 3：AI 批量新建
    if (initialMode === "create") {
      setMode("create");
      setPhase("setup");
      setMixedFiles([]);
      setMixedFileTexts({});
      setCreateRawText("");
      setSourceSummary("");
      setParsedItems([]);
      setParsedSelectedIds([]);
      setUnassignedImages([]);
      setParsedSharedText("");
      setStrategy("strict_fact");
      setLayoutStyle("structured");
      setThemeColor("#2563eb");
      setKeepImagesInPlain(true);
      setEnableDiffPlan(true);
      return;
    }

    // 情况 4：AI 批量优化
    setMode("optimize");
    setPhase("setup");
    setSharedOpen(false);
    setSharedMaterial("");
    setSharedFileName("");
    setStrategy("strict_fact");
    setLayoutStyle("structured");
    setThemeColor("#2563eb");
    setKeepImagesInPlain(true);
    setEnableDiffPlan(true);
    const prepared = (targetRows || []).map((row) => {
      const editorProduct = toEditorProduct(row);
      return {
        id: row.id,
        bizId: row.id,
        title: row.name,
        categoryName: row.category || "产品中心",
        industry: row.industry || "",
        origTextLen: detailRichTextLength(row.contentHtml || ""),
        editorProduct,
      };
    });
    setOptItems(prepared);
  }, [open, initialMode, targetRows, focusItemId, handoffBundle]);

  const allItems = batchState.items || [];
  const allBatches = batchState.batches || [];
  const summary = useMemo(() => getBatchBoxSummary(batchState), [batchState]);

  const runningBatch = useMemo(
    () => allBatches.find((b) => b.id === runningBatchId) || allBatches.find((b) => b.running) || null,
    [allBatches, runningBatchId],
  );
  const runningBatchItems = useMemo(
    () => (runningBatch ? allItems.filter((it) => it.batchId === runningBatch.id) : []),
    [allItems, runningBatch],
  );

  // 当前运行批次跑完后自动进入全量草稿箱
  useEffect(() => {
    if (!open || phase !== "running" || !runningBatch) return;
    if (!runningBatch.running && !autoSwitchedRef.current) {
      autoSwitchedRef.current = true;
      setIntentFilter("all");
      setBatchFilter("all");
      setStatusFilter("pending");
      const readyInBatch = allItems.filter((it) => it.batchId === runningBatch.id && it.status === "ready");
      setCheckedReviewIds(readyInBatch.map((it) => it.id));
      const first = readyInBatch[0] || allItems.find((it) => it.status === "ready") || allItems[0] || null;
      setActiveReviewId(first?.id || "");
      setReviewViewMode(first?.taskType === "optimize" ? "compare" : "result");
      lastActiveIdRef.current = first?.id || "";
      setPhase("review");
    }
  }, [open, phase, runningBatch, allItems]);

  // 意图与批次过滤后的基集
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
    () => scopeItems.filter((it) => isCommitted(it.status)).length,
    [scopeItems],
  );

  const filteredReviewItems = useMemo(() => {
    if (statusFilter === "pending") {
      return scopeItems.filter((it) => it.status === "ready" || it.status === "running" || it.status === "queued");
    }
    if (statusFilter === "failed") {
      return scopeItems.filter((it) => it.status === "failed");
    }
    return scopeItems.filter((it) => isCommitted(it.status));
  }, [scopeItems, statusFilter]);

  const currentReviewItem = useMemo(
    () => allItems.find((it) => it.id === activeReviewId) || filteredReviewItems[0] || null,
    [allItems, activeReviewId, filteredReviewItems],
  );

  // 切换选中条目时，优化态默认展示「原文对照」，新建态默认「单栏成稿」
  useEffect(() => {
    if (phase !== "review" || !currentReviewItem) return;
    if (lastActiveIdRef.current !== currentReviewItem.id) {
      lastActiveIdRef.current = currentReviewItem.id;
      setReviewViewMode(currentReviewItem.taskType === "optimize" ? "compare" : "result");
      setPhonePreview(false);
    }
  }, [phase, currentReviewItem?.id, currentReviewItem?.taskType]);

  const isViewingV0 = currentReviewItem?.activeVersionId === "v0";
  const isCurrentCommitted = currentReviewItem ? isCommitted(currentReviewItem.status) : false;
  const isCurrentOptimize = currentReviewItem?.taskType === "optimize";
  const currentStale = useMemo(
    () => (currentReviewItem ? isProductSourceStale(currentReviewItem) : false),
    [currentReviewItem],
  );

  // 同步富文本编辑器内容
  useEffect(() => {
    if (
      phase !== "review" ||
      reviewViewMode === "compare" ||
      isViewingV0 ||
      !reviewEditorRef.current ||
      !currentReviewItem
    ) {
      return;
    }
    const html = currentReviewItem.draftHtml || "";
    if (reviewEditorRef.current.innerHTML !== html) {
      reviewEditorRef.current.innerHTML = html;
    }
  }, [
    phase,
    reviewViewMode,
    isViewingV0,
    currentReviewItem?.id,
    currentReviewItem?.activeVersionId,
    currentReviewItem?.layoutStyle,
    currentReviewItem?.themeColor,
    currentReviewItem?.keepImagesInPlain,
  ]);

  // 键盘 ↑ / ↓ 连续切篇
  useEffect(() => {
    if (!open || phase !== "review") return undefined;
    const onKeyDown = (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || document.activeElement?.isContentEditable) return;
      if (!filteredReviewItems.length) return;
      e.preventDefault();
      const curIdx = filteredReviewItems.findIndex((it) => it.id === currentReviewItem?.id);
      const delta = e.key === "ArrowDown" ? 1 : -1;
      const nextIdx = Math.max(0, Math.min(filteredReviewItems.length - 1, (curIdx < 0 ? 0 : curIdx) + delta));
      setActiveReviewId(filteredReviewItems[nextIdx].id);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, phase, filteredReviewItems, currentReviewItem?.id]);

  const optImageTotal = useMemo(() => countOriginalImagesInItems(optItems), [optItems]);

  // 当前已勾选的待处理条目（按新建 / 优化拆分）
  const checkedReadyItems = useMemo(
    () =>
      allItems.filter(
        (it) => checkedReviewIds.includes(it.id) && it.status === "ready",
      ),
    [allItems, checkedReviewIds],
  );
  const checkedCreateCount = checkedReadyItems.filter((it) => it.taskType === "create").length;
  const checkedOptimizeCount = checkedReadyItems.filter((it) => it.taskType === "optimize").length;

  const selectableScopeIds = useMemo(
    () => filteredReviewItems.filter((it) => it.status === "ready").map((it) => it.id),
    [filteredReviewItems],
  );

  if (!open) return null;

  function currentConfig(extraInstruction = globalInstruction, overrides = {}) {
    return {
      mode,
      strategy,
      layoutStyle: overrides.layoutStyle || layoutStyle,
      themeColor: overrides.themeColor || themeColor,
      keepImagesInPlain:
        typeof overrides.keepImagesInPlain === "boolean" ? overrides.keepImagesInPlain : keepImagesInPlain,
      enableWebSearch,
      enableDiffPlan,
      sharedMaterial: mode === "create" ? parsedSharedText : sharedMaterial,
      globalInstruction: extraInstruction,
      siteProfileFields: profileFields,
    };
  }

  function handleSharedFileUpload(file) {
    if (!file) return;
    setSharedFileName(file.name);
    if (/\.(txt|md|csv)$/i.test(file.name)) {
      const reader = new FileReader();
      reader.onload = () => setSharedMaterial(String(reader.result || "").slice(0, 1500));
      reader.readAsText(file);
    } else {
      setSharedMaterial(
        `共用资料《${file.name.replace(/\.[^.]+$/, "")}》：全系执行出厂批次检验与材质溯源，常规现货 3 个工作日内直发，支持防潮托盘包装与来图定制。`,
      );
    }
  }

  function appendMixedFiles(fileList) {
    const picked = [...(fileList || [])];
    if (!picked.length) return;
    const nextEntries = picked.map((file, idx) => ({
      id: `mf-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      name: file.name,
      kind: classifyPickedFile(file),
      file,
    }));
    setMixedFiles((prev) => [...prev, ...nextEntries]);
    picked.forEach((file) => {
      if (/\.(txt|md|csv|tsv)$/i.test(file.name) || file.type.startsWith("text/")) {
        const reader = new FileReader();
        reader.onload = () => {
          const content = String(reader.result || "").slice(0, 12000);
          setMixedFileTexts((prev) => ({ ...prev, [file.name]: content }));
        };
        reader.readAsText(file);
      }
    });
  }

  function removeMixedFile(id) {
    setMixedFiles((prev) => prev.filter((f) => f.id !== id));
  }

  function applyMultiSourcePreset(presetKey) {
    const bundle = getPresetSplitBundle(presetKey);
    if (!bundle) return;
    setSourceSummary(bundle.label);
    setParsedItems(bundle.items);
    setParsedSelectedIds(bundle.items.map((it) => it.id));
    setUnassignedImages(bundle.unassignedImages);
    setParsedSharedText(bundle.sharedText);
    setPhase("parsed");
  }

  function handleParseMixedSources() {
    if (parsing) return;
    setParsing(true);
    setNotice("");
    window.setTimeout(() => {
      const result = parseMixedBatchSources({
        files: mixedFiles.map((m) => m.file),
        textContents: mixedFileTexts,
        rawText: createRawText,
      });
      const finalItems = result.items.length
        ? result.items
        : getPresetSplitBundle("mixed_cold_start").items;
      setParsedItems(finalItems);
      setParsedSelectedIds(finalItems.map((it) => it.id));
      setUnassignedImages(result.unassignedImages || []);
      setParsedSharedText(result.sharedText || "");
      setSourceSummary(mixedFiles.length > 0 ? `${mixedFiles.length} 个文件` : "粘贴素材");
      setParsing(false);
      setPhase("parsed");
    }, 340);
  }

  function launchSampleRun(sourceList, overrideInstruction = "") {
    if (!sourceList.length) return;
    const cfg = currentConfig(overrideInstruction);
    runSampleWithConfig(sourceList, cfg, mode);
  }

  function handleSwitchSampleStyle(
    nextStyle,
    nextKeepImgs = keepImagesInPlain,
    nextColor = themeColor,
  ) {
    if (sampleBusy) return;
    setLayoutStyle(nextStyle);
    setThemeColor(nextColor);
    setKeepImagesInPlain(nextKeepImgs);
    setSampleResults((prev) => {
      const next = {};
      Object.entries(prev).forEach(([idx, item]) => {
        next[idx] = {
          ...item,
          layoutStyle: nextStyle,
          themeColor: nextColor,
          keepImagesInPlain: nextKeepImgs,
          draftHtml: rerenderDetailLayout({
            ast: item.draftAst || null,
            currentHtml: item.draftHtml,
            styleId: nextStyle,
            themeColor: nextColor,
            keepImagesInPlain: nextKeepImgs,
          }),
        };
      });
      return next;
    });
  }

  function handleStartRemainingBatch() {
    const cfg = currentConfig(globalInstruction);
    const mergedItems = plannedAll.map((item, idx) => sampleResults[idx] || item);
    autoSwitchedRef.current = false;
    const { batchId, itemIds, state: nextState } = startBatchAsyncRun({
      mode,
      config: cfg,
      items: mergedItems,
      batchLabel: sourceSummary ? `${sourceSummary} (${mergedItems.length})` : "",
    });
    setBatchState(nextState);
    setRunningBatchId(batchId);
    const startedBatch = nextState.batches.find((b) => b.id === batchId);
    if (startedBatch?.running) {
      setPhase("running");
    } else {
      setIntentFilter("all");
      setBatchFilter("all");
      setStatusFilter("pending");
      setCheckedReviewIds(itemIds);
      const first = nextState.items.find((it) => it.id === itemIds[0]) || null;
      setActiveReviewId(first?.id || "");
      setReviewViewMode(first?.taskType === "optimize" ? "compare" : "result");
      lastActiveIdRef.current = first?.id || "";
      setPhase("review");
    }
  }

  function handleSingleRefine(instructionText) {
    const cmd = String(instructionText || "").trim();
    if (!cmd || !currentReviewItem || singleRefineBusy || isCurrentCommitted || isViewingV0) return;
    setSingleRefineBusy(true);
    setReviewViewMode("result");
    const latestHtml = reviewEditorRef.current?.innerHTML ?? currentReviewItem.draftHtml;
    const itemStyle = currentReviewItem.layoutStyle || layoutStyle;
    const itemColor = currentReviewItem.themeColor || themeColor;
    const itemKeepImgs = currentReviewItem.keepImagesInPlain !== false;
    window.setTimeout(() => {
      const refined = refineWholeDraft({
        currentHtml: latestHtml,
        currentSummary: currentReviewItem.draftSummary,
        currentAst: currentReviewItem.draftAst || null,
        layoutStyle: itemStyle,
        themeColor: itemColor,
        keepImagesInPlain: itemKeepImgs,
        instruction: cmd,
        productName: currentReviewItem.draftTitle || currentReviewItem.title,
        usedInstructions: [],
      });
      appendBatchItemRevision(currentReviewItem.id, {
        draftSummary: refined.summary,
        draftHtml: refined.html,
        draftAst: refined.ast || currentReviewItem.draftAst || null,
        suggestedRefines: refined.suggestedRefines || [],
        instruction: cmd,
      });
      if (reviewEditorRef.current) {
        reviewEditorRef.current.innerHTML = refined.html;
      }
      setSingleRefineInput("");
      setSingleRefineBusy(false);
      setNotice(refined.note);
    }, 300);
  }

  function requestCommit(ids) {
    const valid = allItems.filter((it) => ids.includes(it.id) && it.status === "ready");
    if (!valid.length) return;
    const createCount = valid.filter((it) => it.taskType === "create").length;
    const updateCount = valid.filter((it) => it.taskType === "optimize").length;
    // 若同时含新建与优化，或含线上覆盖更新，弹出精简确认卡
    if (updateCount > 0 && valid.length > 1) {
      setCommitConfirm({ ids: valid.map((it) => it.id), createCount, updateCount });
      return;
    }
    executeCommit(valid.map((it) => it.id));
  }

  function executeCommit(ids) {
    setCommitConfirm(null);
    if (currentReviewItem && reviewViewMode !== "compare" && !isViewingV0 && reviewEditorRef.current) {
      updateBatchTaskItem(currentReviewItem.id, { draftHtml: reviewEditorRef.current.innerHTML });
    }
    const result = publishBatchTaskItems(ids);
    setCheckedReviewIds((prev) => prev.filter((id) => !ids.includes(id)));
    onBatchPublished?.(result);
    const parts = [];
    if (result.createdCount > 0) parts.push(`新增发布 ${result.createdCount} 个`);
    if (result.updatedCount > 0) parts.push(`覆盖更新 ${result.updatedCount} 个`);
    if (parts.length) setNotice(`已完成：${parts.join("，")}`);
  }

  const enabledProfileCount = profileFields.filter((f) => f.enabled).length;

  function renderMoreSettingsBlock() {
    return (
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
              知识画像 {enabledProfileCount}/{profileFields.length} · {enableWebSearch ? "联网开" : "仅内源"}
            </span>
            <span className={`pdp-more-caret${moreOpen ? " is-open" : ""}`} aria-hidden="true" />
          </span>
        </button>
        {moreOpen && (
          <div className="pdp-more-panel">
            <div className="pdp-label-row">
              <span className="pdp-label">批次防同质化</span>
              <button
                type="button"
                role="switch"
                aria-checked={enableDiffPlan}
                className={`pdp-switch${enableDiffPlan ? " is-on" : ""}`}
                onClick={() => setEnableDiffPlan((v) => !v)}
              />
            </div>
            <div className="pdp-label-row is-tip">
              <span className="pdp-label-with-tip">
                <span className="pdp-label">联网搜索</span>
                <span className="pdp-tip-mark" aria-hidden="true">?</span>
              </span>
              <span className="pdp-tip-bubble" role="tooltip">
                按产品名与型号联网参考同类产品的参数维度、选型思路与采购 FAQ，不抄袭竞品具体参数与资质。
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={enableWebSearch}
                className={`pdp-switch${enableWebSearch ? " is-on" : ""}`}
                onClick={() => setEnableWebSearch((v) => !v)}
              />
            </div>
            <div className="pdp-field">
              <span className="pdp-label">引用知识画像</span>
              <div className="pdp-profile-grid">
                {profileFields.map((item) => (
                  <label
                    key={item.key}
                    className={`pdp-profile-toggle${item.enabled ? " is-on" : ""}`}
                    title={item.value}
                  >
                    <input
                      type="checkbox"
                      checked={item.enabled}
                      onChange={(e) =>
                        setProfileFields((prev) =>
                          prev.map((f) => (f.key === item.key ? { ...f, enabled: e.target.checked } : f)),
                        )
                      }
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  function handleOpenCurrentInEditor() {
    if (!currentReviewItem) return;
    if (isCurrentCommitted && currentReviewItem.publishedBizId) {
      const live = getProducts().find((p) => p.id === currentReviewItem.publishedBizId);
      if (live) {
        onClose?.();
        onOpenEditor?.(toEditorProduct(live));
      }
      return;
    }

    const latestHtml =
      reviewViewMode !== "compare" && !isViewingV0 && reviewEditorRef.current
        ? reviewEditorRef.current.innerHTML
        : currentReviewItem.draftHtml;
    const cleaned = stripPreviewMarkup(latestHtml, currentReviewItem.draftSummary);
    const validImages = (currentReviewItem.images || []).filter((img) => img?.url);
    const firstMainImage = validImages.length > 0 ? [validImages[0]] : [];

    const base =
      currentReviewItem.taskType === "optimize" && currentReviewItem.editorProduct
        ? {
            ...currentReviewItem.editorProduct,
            summary: cleaned.summary,
            contentHtml: cleaned.html,
          }
        : {
            bizId: "",
            title: currentReviewItem.draftTitle || currentReviewItem.title,
            categoryName: currentReviewItem.categoryName || "产品中心",
            industry: currentReviewItem.industryName || currentReviewItem.industry || "通用工业品",
            sku: "",
            model: "",
            weight: "",
            volume: "",
            delivery: "",
            mainImages: firstMainImage,
            attachments: [],
            customParams: [],
            moq: "",
            priceTiers: [],
            summary: cleaned.summary,
            contentHtml: cleaned.html,
            publishTime: "",
            aiOptimized: true,
            aiTag: "AI生成",
            thumb: /螺母/.test(currentReviewItem.draftTitle || currentReviewItem.title)
              ? "nut"
              : /螺栓|螺钉|锚栓/.test(currentReviewItem.draftTitle || currentReviewItem.title)
                ? "bolt"
                : "photo",
          };
    onClose?.();
    onOpenEditor?.(base);
  }

  function handleDeleteItem(e, itemId) {
    e.stopPropagation();
    removeBatchTaskItem(itemId);
    setCheckedReviewIds((prev) => prev.filter((id) => id !== itemId));
    if (activeReviewId === itemId) setActiveReviewId("");
  }

  const selectedParsedList = parsedItems.filter((it) => parsedSelectedIds.includes(it.id));
  const runningDoneCount = runningBatchItems.filter(
    (it) => it.status === "ready" || isCommitted(it.status) || it.status === "failed",
  ).length;
  const runningReadyCount = runningBatchItems.filter((it) => it.status === "ready").length;
  const runningPct = runningBatchItems.length ? Math.round((runningDoneCount / runningBatchItems.length) * 100) : 0;

  const activeSampleItem = sampleResults[activeSampleIdx] || null;
  const remainingCount = Math.max(0, plannedAll.length - sampleIndexes.length);
  const mixedImageCount = mixedFiles.filter((f) => f.kind === "image").length;
  const excelCount = mixedFiles.filter((f) => f.kind === "excel").length;
  const docCount = mixedFiles.filter((f) => f.kind === "doc").length;

  const createTotalCount = allItems.filter((it) => it.taskType === "create").length;
  const optimizeTotalCount = allItems.filter((it) => it.taskType === "optimize").length;

  const modalSize =
    phase === "review"
      ? "is-batch-wide"
      : phase === "sample"
        ? "is-wide"
        : phase === "parsed"
          ? "is-batch-list"
          : phase === "sampling" || phase === "running"
            ? "is-narrow"
            : "is-form";

  const headTitle =
    phase === "review"
      ? "AI 产品草稿箱"
      : phase === "running"
        ? "批量生成中"
        : phase === "sample" || phase === "sampling"
          ? "样板定调"
          : phase === "parsed"
            ? "确认拆品清单"
            : mode === "create"
              ? "AI 批量新建"
              : "AI 批量优化";

  const batchCommitLabel =
    checkedCreateCount > 0 && checkedOptimizeCount > 0
      ? `批量提交 (${checkedReadyItems.length})`
      : checkedOptimizeCount > 0
        ? `批量覆盖更新 (${checkedOptimizeCount})`
        : `批量发布新产品 (${checkedCreateCount})`;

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
            {(phase === "parsed" || phase === "sample") && (
              <button
                type="button"
                className="pdp-back-btn"
                onClick={() => setPhase(phase === "sample" && mode === "create" ? "parsed" : "setup")}
              >
                返回
              </button>
            )}
            {phase !== "parsed" && phase !== "sample" && <AiSpark />}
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
            {phase === "sample" && mode === "optimize" && (
              <div className="pdp-seg" role="group" aria-label="样板对照">
                <button
                  type="button"
                  className={sampleViewMode === "compare" ? "is-on" : ""}
                  onClick={() => setSampleViewMode("compare")}
                >
                  原文对照
                </button>
                <button
                  type="button"
                  className={sampleViewMode === "result" ? "is-on" : ""}
                  onClick={() => setSampleViewMode("result")}
                >
                  优化后
                </button>
              </div>
            )}

            {phase === "review" && summary.committedCount > 0 && (
              <button
                type="button"
                className="pdp-ghost-btn"
                onClick={() => {
                  clearCommittedBatchItems();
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
          {/* STAGE 1A：批量优化准备态 */}
          {phase === "setup" && mode === "optimize" && (
            <div className="pdp-form-body">
              <div className="pdp-form-stack">
                <div className="pdp-stat-strip">
                  <div className="pdp-stat-cell">
                    <span>已选产品</span>
                    <strong>{optItems.length} 个</strong>
                  </div>
                  <div className="pdp-stat-cell">
                    <span>原正文图</span>
                    <strong>{optImageTotal} 张</strong>
                  </div>
                  <div className="pdp-stat-cell">
                    <span>更新字段</span>
                    <strong>概述 · 详情</strong>
                  </div>
                </div>

                <div className="pdp-field">
                  <div className="pdp-label-row">
                    <span className="pdp-label">优化对象</span>
                    <span className="pdp-opt">{optItems.length} 个</span>
                  </div>
                  <div className="pdpb-chip-wrap">
                    {optItems.map((it) => (
                      <span key={it.id} className="pdpb-prod-chip" title={it.title}>
                        <span className="pdpb-prod-chip-name">{it.title}</span>
                        <span className="pdpb-prod-chip-len">{it.origTextLen}字</span>
                        {optItems.length > 1 && (
                          <button
                            type="button"
                            className="pdpb-chip-x"
                            aria-label={`移除${it.title}`}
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
                    <span className="pdp-label">共用资料</span>
                    <span className="pdp-label-side">
                      <button
                        type="button"
                        className="pdp-link-btn"
                        onClick={() => {
                          setSharedOpen(true);
                          setSharedMaterial(BATCH_SHARED_DEMO_TEXT);
                        }}
                      >
                        示例
                      </button>
                      {sharedOpen ? (
                        <button type="button" className="pdp-link-btn" onClick={() => setSharedOpen(false)}>
                          收起
                        </button>
                      ) : (
                        <span className="pdp-opt">选填</span>
                      )}
                    </span>
                  </div>
                  {sharedOpen ? (
                    <div className="pdp-source-box">
                      <textarea
                        className="pdp-textarea"
                        rows={3}
                        placeholder="工艺、认证、包装或质保说明"
                        value={sharedMaterial}
                        onChange={(e) => setSharedMaterial(e.target.value)}
                      />
                      <div className="pdp-source-actions">
                        {sharedFileName ? (
                          <span className="pdp-file-name">
                            {sharedFileName}
                            <button
                              type="button"
                              onClick={() => {
                                setSharedFileName("");
                                setSharedMaterial("");
                              }}
                            >
                              ×
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="pdp-link-btn"
                            onClick={() => sharedFileRef.current?.click()}
                          >
                            上传规格书
                          </button>
                        )}
                        <input
                          ref={sharedFileRef}
                          type="file"
                          accept=".pdf,.doc,.docx,.txt,.csv"
                          hidden
                          onChange={(e) => {
                            handleSharedFileUpload(e.target.files?.[0]);
                            e.target.value = "";
                          }}
                        />
                      </div>
                    </div>
                  ) : (
                    <button type="button" className="pdp-source-slot" onClick={() => setSharedOpen(true)}>
                      {sharedMaterial ? (
                        <span className="pdp-source-preview">{sharedMaterial}</span>
                      ) : (
                        <span className="pdp-source-empty">+ 粘贴或上传规格书</span>
                      )}
                    </button>
                  )}
                </div>

                <ProductLayoutStyleBar
                  variant="field"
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
                    <span className="pdp-label">缺资料时</span>
                    <div className="pdp-mode-switch" role="radiogroup">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={strategy === "strict_fact"}
                        className={strategy === "strict_fact" ? "is-on" : ""}
                        onClick={() => setStrategy("strict_fact")}
                      >
                        严谨事实
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={strategy === "general_draft"}
                        className={strategy === "general_draft" ? "is-on" : ""}
                        onClick={() => setStrategy("general_draft")}
                      >
                        先写通用
                      </button>
                    </div>
                  </div>
                </div>

                {renderMoreSettingsBlock()}
              </div>
            </div>
          )}

          {/* STAGE 1B：批量新建 · 多源混合投喂 */}
          {phase === "setup" && mode === "create" && (
            <div className="pdp-form-body">
              <div className="pdp-form-stack">
                <div className="pdpb-preset-bar">
                  <span className="pdpb-preset-label">示例</span>
                  <div className="pdpb-preset-btns">
                    {Object.values(BATCH_MULTI_SOURCE_PRESETS).map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className="pdp-ghost-btn is-compact"
                        onClick={() => applyMultiSourcePreset(preset.id)}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  className={`pdpb-dropzone${dragActive ? " is-drag" : ""}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => mixedFileRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") mixedFileRef.current?.click();
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    appendMixedFiles(e.dataTransfer?.files);
                  }}
                >
                  <div className="pdpb-drop-title">+ 拖入或选择产品资料（支持混传）</div>
                  <div className="pdpb-drop-meta">Excel / CSV · PDF / Word / PPT · 实拍图</div>
                  <input
                    ref={mixedFileRef}
                    type="file"
                    multiple
                    accept=".xlsx,.xls,.csv,.tsv,.pdf,.doc,.docx,.ppt,.pptx,.txt,.md,image/*"
                    hidden
                    onChange={(e) => {
                      appendMixedFiles(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </div>

                {mixedFiles.length > 0 && (
                  <div className="pdp-field">
                    <div className="pdp-label-row">
                      <span className="pdp-label">已选文件 ({mixedFiles.length})</span>
                      <span className="pdp-opt">
                        {[
                          excelCount ? `表格 ${excelCount}` : "",
                          docCount ? `文档 ${docCount}` : "",
                          mixedImageCount ? `图片 ${mixedImageCount}` : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </div>
                    <div className="pdpb-chip-wrap">
                      {mixedFiles.map((f) => (
                        <span key={f.id} className="pdpb-prod-chip" title={f.name}>
                          <span className={`pdpb-file-kind is-${f.kind}`}>{fileKindLabel(f.kind)}</span>
                          <span className="pdpb-prod-chip-name">{f.name}</span>
                          <button
                            type="button"
                            className="pdpb-chip-x"
                            aria-label={`移除${f.name}`}
                            onClick={() => removeMixedFile(f.id)}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pdp-field">
                  <div className="pdp-label-row">
                    <span className="pdp-label">补充文本</span>
                    <span className="pdp-opt">选填</span>
                  </div>
                  <textarea
                    className="pdp-textarea"
                    rows={3}
                    value={createRawText}
                    placeholder="粘贴多产品规格行、介绍或共用工艺/质保"
                    onChange={(e) => setCreateRawText(e.target.value)}
                  />
                </div>

                <ProductLayoutStyleBar
                  variant="field"
                  value={layoutStyle}
                  onChange={setLayoutStyle}
                  themeColor={themeColor}
                  onThemeColorChange={setThemeColor}
                  keepImagesInPlain={keepImagesInPlain}
                  onKeepImagesChange={setKeepImagesInPlain}
                  imageCount={mixedImageCount}
                />

                <div className="pdp-field">
                  <div className="pdp-label-row">
                    <span className="pdp-label">缺资料时</span>
                    <div className="pdp-mode-switch" role="radiogroup">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={strategy === "strict_fact"}
                        className={strategy === "strict_fact" ? "is-on" : ""}
                        onClick={() => setStrategy("strict_fact")}
                      >
                        严谨事实
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={strategy === "general_draft"}
                        className={strategy === "general_draft" ? "is-on" : ""}
                        onClick={() => setStrategy("general_draft")}
                      >
                        先写通用
                      </button>
                    </div>
                  </div>
                </div>

                {renderMoreSettingsBlock()}
              </div>
            </div>
          )}

          {/* STAGE 1B-2：拆品确认清单 */}
          {phase === "parsed" && (
            <ProductSplitConfirmView
              items={parsedItems}
              selectedIds={parsedSelectedIds}
              onChangeItems={setParsedItems}
              onChangeSelectedIds={setParsedSelectedIds}
              unassignedImages={unassignedImages}
              onChangeUnassignedImages={setUnassignedImages}
              sharedText={parsedSharedText}
              onChangeSharedText={setParsedSharedText}
              sourceSummary={sourceSummary}
            />
          )}

          {/* STAGE 2-LOADING：样板生成中 */}
          {phase === "sampling" && (
            <main className="pdp-work-pane">
              <div className="pdp-loading-state">
                <div className="pdp-gen-head">
                  <span className="pdp-spinner" aria-hidden="true" />
                  <div className="pdp-gen-title">正在生成样板</div>
                </div>
              </div>
            </main>
          )}

          {/* STAGE 2：样板定调 */}
          {phase === "sample" && activeSampleItem && (
            <main className="pdp-work-pane">
              <div className="pdpb-sample-tabs">
                {sampleIndexes.map((idx, i) => {
                  const item = sampleResults[idx];
                  if (!item) return null;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`pdpb-sample-tab${activeSampleIdx === idx ? " is-on" : ""}`}
                      onClick={() => setActiveSampleIdx(idx)}
                    >
                      样板 {i + 1} · {item.draftTitle || item.title}
                    </button>
                  );
                })}
                <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 }}>
                  <ProductLayoutStyleBar
                    variant="toolbar"
                    value={layoutStyle}
                    onChange={(nextStyle) => handleSwitchSampleStyle(nextStyle, keepImagesInPlain, themeColor)}
                    themeColor={themeColor}
                    onThemeColorChange={(nextColor) => handleSwitchSampleStyle(layoutStyle, keepImagesInPlain, nextColor)}
                    keepImagesInPlain={keepImagesInPlain}
                    onKeepImagesChange={(checked) => handleSwitchSampleStyle(layoutStyle, checked, themeColor)}
                    imageCount={activeSampleItem.draftAst?.images?.length || 0}
                    disabled={sampleBusy}
                  />
                </div>
              </div>

              <div className="pdp-canvas-scroll">
                {sampleViewMode === "compare" && mode === "optimize" ? (
                  <div className="pdp-compare-grid">
                    <div className="pdp-compare-col">
                      <div className="pdp-compare-head">原文</div>
                      <div className="pdp-compare-label">产品概述</div>
                      <div className="pdp-compare-value">{activeSampleItem.editorProduct?.summary || "—"}</div>
                      <div className="pdp-compare-label">产品详情</div>
                      <div
                        className="pdp-compare-html"
                        dangerouslySetInnerHTML={{ __html: activeSampleItem.editorProduct?.contentHtml || "<p>—</p>" }}
                      />
                    </div>
                    <div className="pdp-compare-col is-ai">
                      <div className="pdp-compare-head is-ai">优化样板</div>
                      <div className="pdp-compare-label">产品概述</div>
                      <div className="pdp-compare-value">{activeSampleItem.draftSummary || "—"}</div>
                      <div className="pdp-compare-label">产品详情</div>
                      <div
                        className="pdp-compare-html"
                        dangerouslySetInnerHTML={{ __html: activeSampleItem.draftHtml || "<p>—</p>" }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="pdp-canvas-inner">
                    <section className="pdp-summary-card">
                      <div className="pdp-summary-head">
                        <strong>产品名称</strong>
                        <span className="pdp-char-count">
                          {mode === "optimize" ? "原值锁定" : `${(activeSampleItem.draftTitle || "").length} 字`}
                        </span>
                      </div>
                      <div className="pdp-readonly-value">{activeSampleItem.draftTitle || activeSampleItem.title}</div>
                    </section>
                    <section className="pdp-summary-card">
                      <div className="pdp-summary-head">
                        <strong>产品概述</strong>
                        <span className="pdp-char-count">{(activeSampleItem.draftSummary || "").length} 字</span>
                      </div>
                      <textarea value={activeSampleItem.draftSummary || ""} readOnly />
                    </section>
                    <section className="pdp-rich-card">
                      <div className="pdp-rich-toolbar">
                        <strong>产品详情</strong>
                        {enableDiffPlan && activeSampleItem.diffAngle && (
                          <span className="pdp-mini-pill is-blue">{activeSampleItem.diffAngle}</span>
                        )}
                      </div>
                      <div
                        className="pdp-compare-html"
                        dangerouslySetInnerHTML={{ __html: activeSampleItem.draftHtml || "<p>—</p>" }}
                      />
                    </section>
                  </div>
                )}
              </div>

              <div className="pdp-refine-bar">
                <div className="pdp-quick-row">
                  <span className="pdp-quick-label">全批口径</span>
                  {SAMPLE_GLOBAL_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      className={`pdp-quick-chip${globalInstruction === chip ? " is-on" : ""}`}
                      disabled={sampleBusy}
                      onClick={() => setGlobalInstruction(chip)}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
                <div className="pdp-refine-input-row">
                  <input
                    value={globalInstruction}
                    disabled={sampleBusy}
                    placeholder="输入整批统一调整要求"
                    onChange={(e) => setGlobalInstruction(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && globalInstruction.trim()) {
                        launchSampleRun(plannedAll, globalInstruction);
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="pdp-btn"
                    disabled={sampleBusy || !globalInstruction.trim()}
                    onClick={() => launchSampleRun(plannedAll, globalInstruction)}
                  >
                    {sampleBusy ? "重跑中…" : "重跑样板"}
                  </button>
                </div>
              </div>
            </main>
          )}

          {/* STAGE 3：当前新批次异步队列进度 */}
          {phase === "running" && (
            <div className="pdpb-run-wrap">
              <div className="pdpb-progress-head">
                <strong>{runningBatch?.label || "批量生成中"}</strong>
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
                        <i
                          className={`pdpb-dot${
                            isCommitted(it.status) ? " is-pub" : it.status === "ready" ? " is-high" : ""
                          }`}
                        />
                      )}
                      <span className="pdpb-run-name">{it.draftTitle || it.title}</span>
                    </div>
                    <span className="pdpb-run-angle">{statusBadgeText(it)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* STAGE 4：全量产品草稿箱（新建与优化同框异构） */}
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
                  {filteredReviewItems.map((item) => {
                    const isActive = currentReviewItem?.id === item.id;
                    const isChecked = checkedReviewIds.includes(item.id);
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
                            setCheckedReviewIds((prev) =>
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
                              title="移出草稿"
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
                                    retryBatchTaskItem(item.id);
                                  }}
                                >
                                  重试
                                </button>
                              </>
                            ) : isCommitted(item.status) ? (
                              `${statusBadgeText(item)} · ${item.committedAt || item.updatedAt || ""}`
                            ) : isOpt ? (
                              `${item.origWordCount || 0}→${item.newWordCount || 0}字${
                                item.keptImageCount ? ` · ${item.keptImageCount}图` : ""
                              }`
                            ) : (
                              `${(item.categoryName || "产品中心").split(">").pop().trim()}${
                                item.images?.length ? ` · ${item.images.length}图` : ""
                              }`
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {filteredReviewItems.length === 0 && (
                    <div className="pdpb-empty-queue">
                      <span>暂无草稿</span>
                      {allItems.length === 0 && (
                        <button
                          type="button"
                          className="pdp-link-btn"
                          onClick={() => {
                            setMode("create");
                            setPhase("setup");
                          }}
                        >
                          去批量新建
                        </button>
                      )}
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

                {currentReviewItem ? (
                  currentReviewItem.status === "failed" ? (
                    <div className="pdpb-center-state">
                      <strong>{currentReviewItem.errorMessage || "生成失败"}</strong>
                      <button
                        type="button"
                        className="pdp-btn is-primary"
                        onClick={() => retryBatchTaskItem(currentReviewItem.id)}
                      >
                        重新生成
                      </button>
                    </div>
                  ) : currentReviewItem.status === "running" || currentReviewItem.status === "queued" ? (
                    <div className="pdp-loading-state">
                      <div className="pdp-gen-head">
                        <span className="pdp-spinner" aria-hidden="true" />
                        <div className="pdp-gen-title">
                          {currentReviewItem.status === "running" ? "生成中…" : "排队中…"}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* 顶部画布上下文控制条：新建态 vs 优化态 同框异构 */}
                      <div className="pdp-status-strip">
                        <div className="pdp-status-tags">
                          <span className={`pdpb-kind-tag ${isCurrentOptimize ? "is-opt" : "is-new"}`}>
                            {isCurrentOptimize ? "优化" : "新建"}
                          </span>

                          {isCurrentCommitted ? (
                            <span className="pdpb-badge is-pub">{statusBadgeText(currentReviewItem)}</span>
                          ) : isCurrentOptimize ? (
                            <>
                              <span className="pdp-mini-pill">
                                {currentReviewItem.origWordCount || 0} → {currentReviewItem.newWordCount || 0} 字
                              </span>
                              {currentReviewItem.keptImageCount > 0 && (
                                <span className="pdp-mini-pill is-blue">原图 {currentReviewItem.keptImageCount}</span>
                              )}
                              {currentReviewItem.qualifiedCount > 0 && (
                                <span className="pdp-mini-pill is-blue">
                                  合格模块 {currentReviewItem.qualifiedCount}
                                </span>
                              )}
                              {currentStale && (
                                <span className="pdpb-badge is-conflict" title="线上原产品在生成后已被修改">
                                  原文已更新
                                </span>
                              )}
                            </>
                          ) : (
                            <>
                              {currentReviewItem.images?.[0]?.url && (
                                <span className="pdpb-mini-main-thumb" title="首图写入主图">
                                  <img src={currentReviewItem.images[0].url} alt="" />
                                  <i>主</i>
                                </span>
                              )}
                              {currentReviewItem.sources?.[0] && (
                                <span className="pdp-mini-pill">{currentReviewItem.sources[0]}</span>
                              )}
                              {currentReviewItem.diffAngle && (
                                <span className="pdp-mini-pill is-blue">{currentReviewItem.diffAngle}</span>
                              )}
                            </>
                          )}
                        </div>

                        <div className="pdpb-canvas-tools">
                          {/* 优化态：版本切换 + 原文对照切换 */}
                          {isCurrentOptimize && (currentReviewItem.versions || []).length > 1 && (
                            <div className="pdp-version-list" role="tablist" aria-label="版本">
                              {currentReviewItem.versions.map((ver) => (
                                <button
                                  key={ver.id}
                                  type="button"
                                  role="tab"
                                  aria-selected={currentReviewItem.activeVersionId === ver.id}
                                  className={`pdp-version-chip${
                                    currentReviewItem.activeVersionId === ver.id ? " is-on" : ""
                                  }`}
                                  title={ver.instruction}
                                  onClick={() => {
                                    switchBatchItemVersion(currentReviewItem.id, ver.id);
                                    if (ver.kind === "original") setReviewViewMode("result");
                                  }}
                                >
                                  {ver.label}
                                </button>
                              ))}
                            </div>
                          )}

                          {isCurrentOptimize && (
                            <div className="pdp-seg" role="group" aria-label="对照视图">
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

                          {/* 非归档、非对照、非 V0 时允许实时秒切版式与主色及 PC/手机视口 */}
                          {!isCurrentCommitted && reviewViewMode !== "compare" && !isViewingV0 && (
                            <ProductLayoutStyleBar
                              variant="toolbar"
                              value={currentReviewItem.layoutStyle || layoutStyle}
                              onChange={(nextStyle) => {
                                switchBatchItemLayoutStyle(
                                  currentReviewItem.id,
                                  nextStyle,
                                  currentReviewItem.keepImagesInPlain !== false,
                                  currentReviewItem.themeColor || themeColor,
                                );
                              }}
                              themeColor={currentReviewItem.themeColor || themeColor}
                              onThemeColorChange={(nextColor) => {
                                switchBatchItemLayoutStyle(
                                  currentReviewItem.id,
                                  currentReviewItem.layoutStyle || layoutStyle,
                                  currentReviewItem.keepImagesInPlain !== false,
                                  nextColor,
                                );
                              }}
                              keepImagesInPlain={currentReviewItem.keepImagesInPlain !== false}
                              onKeepImagesChange={(checked) => {
                                switchBatchItemLayoutStyle(
                                  currentReviewItem.id,
                                  currentReviewItem.layoutStyle || layoutStyle,
                                  checked,
                                  currentReviewItem.themeColor || themeColor,
                                );
                              }}
                              imageCount={
                                currentReviewItem.draftAst?.images?.length ||
                                currentReviewItem.images?.length ||
                                currentReviewItem.keptImageCount ||
                                0
                              }
                              disabled={singleRefineBusy}
                              extraAction={
                                summary.pendingCount > 1 ? (
                                  <button
                                    type="button"
                                    className="pdp-link-btn"
                                    style={{ fontSize: 11, whiteSpace: "nowrap" }}
                                    onClick={() => {
                                      const st = currentReviewItem.layoutStyle || layoutStyle;
                                      const color = currentReviewItem.themeColor || themeColor;
                                      const keep = currentReviewItem.keepImagesInPlain !== false;
                                      const n = switchAllPendingBatchLayoutStyle(st, keep, color);
                                      setLayoutStyle(st);
                                      setThemeColor(color);
                                      setKeepImagesInPlain(keep);
                                      setNotice(`已同步版式与主题色至 ${n} 个待处理产品`);
                                    }}
                                  >
                                    应用全部
                                  </button>
                                ) : null
                              }
                            />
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

                          {isCurrentCommitted && currentReviewItem.publishedBizId && (
                            <button type="button" className="pdp-btn is-sm" onClick={handleOpenCurrentInEditor}>
                              打开编辑页
                            </button>
                          )}
                        </div>
                      </div>

                      <div className={`pdp-canvas-scroll${phonePreview && reviewViewMode !== "compare" ? " is-phone" : ""}`}>
                        {isCurrentOptimize && reviewViewMode === "compare" ? (
                          <div className="pdp-compare-grid">
                            <div className="pdp-compare-col">
                              <div className="pdp-compare-head">原文</div>
                              <div className="pdp-compare-label">产品概述</div>
                              <div className="pdp-compare-value">{currentReviewItem.editorProduct?.summary || "—"}</div>
                              <div className="pdp-compare-label">产品详情</div>
                              <div
                                className="pdp-compare-html"
                                dangerouslySetInnerHTML={{
                                  __html: currentReviewItem.editorProduct?.contentHtml || "<p>—</p>",
                                }}
                              />
                            </div>
                            <div className="pdp-compare-col is-ai">
                              <div className="pdp-compare-head is-ai">优化后</div>
                              <div className="pdp-compare-label">产品概述</div>
                              <div className="pdp-compare-value">{currentReviewItem.draftSummary || "—"}</div>
                              <div className="pdp-compare-label">产品详情</div>
                              <div
                                className="pdp-compare-html"
                                dangerouslySetInnerHTML={{ __html: currentReviewItem.draftHtml || "<p>—</p>" }}
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="pdp-canvas-inner">
                            <section className="pdp-summary-card">
                              <div className="pdp-summary-head">
                                <strong>{isCurrentOptimize ? "产品名称" : "产品名称 · 分类"}</strong>
                                <span className="pdp-char-count">
                                  {isCurrentOptimize
                                    ? "原值锁定"
                                    : `${(currentReviewItem.draftTitle || "").length} 字`}
                                </span>
                              </div>
                              {isCurrentOptimize || isCurrentCommitted || isViewingV0 ? (
                                <div className="pdp-readonly-value">
                                  {currentReviewItem.draftTitle || currentReviewItem.title}
                                </div>
                              ) : (
                                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 156px", gap: 8 }}>
                                  <input
                                    className="pdp-input"
                                    value={currentReviewItem.draftTitle || ""}
                                    onChange={(e) =>
                                      updateBatchTaskItem(currentReviewItem.id, {
                                        draftTitle: e.target.value,
                                        manualEdited: true,
                                      })
                                    }
                                  />
                                  <select
                                    className="pdp-select"
                                    value={currentReviewItem.categoryName || PRODUCT_CATEGORIES[0]}
                                    onChange={(e) =>
                                      updateBatchTaskItem(currentReviewItem.id, {
                                        categoryName: e.target.value,
                                        manualEdited: true,
                                      })
                                    }
                                  >
                                    {PRODUCT_CATEGORIES.map((cat) => (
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
                                <strong>产品概述</strong>
                                <span className="pdp-char-count">
                                  {(isViewingV0
                                    ? currentReviewItem.editorProduct?.summary || ""
                                    : currentReviewItem.draftSummary || ""
                                  ).length}{" "}
                                  字
                                </span>
                              </div>
                              <textarea
                                value={
                                  isViewingV0
                                    ? currentReviewItem.editorProduct?.summary || ""
                                    : currentReviewItem.draftSummary || ""
                                }
                                readOnly={isCurrentCommitted || isViewingV0}
                                onChange={(e) =>
                                  updateBatchTaskItem(currentReviewItem.id, {
                                    draftSummary: e.target.value,
                                    manualEdited: true,
                                  })
                                }
                              />
                            </section>

                            <section className="pdp-rich-card">
                              <div className="pdp-rich-toolbar">
                                <strong>产品详情</strong>
                              </div>
                              {isViewingV0 ? (
                                <div
                                  className="pdp-compare-html"
                                  dangerouslySetInnerHTML={{
                                    __html: currentReviewItem.editorProduct?.contentHtml || "<p>—</p>",
                                  }}
                                />
                              ) : (
                                <div
                                  ref={reviewEditorRef}
                                  className="pdp-editable-body"
                                  contentEditable={!isCurrentCommitted}
                                  suppressContentEditableWarning
                                  onInput={() => {
                                    if (!reviewEditorRef.current) return;
                                    updateBatchTaskItem(currentReviewItem.id, {
                                      draftHtml: reviewEditorRef.current.innerHTML,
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
                            {(currentReviewItem.suggestedRefines || []).map((chip) => (
                              <button
                                key={chip}
                                type="button"
                                className={`pdp-quick-chip${singleRefineInput === chip ? " is-on" : ""}`}
                                disabled={singleRefineBusy || isViewingV0}
                                onClick={() => setSingleRefineInput(chip)}
                              >
                                {chip}
                              </button>
                            ))}
                          </div>
                          <div className="pdp-refine-input-row">
                            <input
                              value={singleRefineInput}
                              disabled={singleRefineBusy || isViewingV0}
                              placeholder={isViewingV0 ? "切回优化版本后微调" : "输入整稿微调要求"}
                              onChange={(e) => setSingleRefineInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") handleSingleRefine(singleRefineInput);
                              }}
                            />
                            <button
                              type="button"
                              className="pdp-btn"
                              disabled={singleRefineBusy || isViewingV0 || !singleRefineInput.trim()}
                              onClick={() => handleSingleRefine(singleRefineInput)}
                            >
                              {singleRefineBusy ? "微调中…" : "微调"}
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )
                ) : (
                  <div className="pdpb-center-state">
                    <span>暂无待审产品草稿</span>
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
                onClick={() => setCheckedReviewIds(selectableScopeIds)}
              >
                全选当前页 ({selectableScopeIds.length})
              </button>
            ) : (
              <div className="pdp-suite-bar">
                <span className="pdp-fixed-dots" aria-hidden="true">
                  <i />
                  <i />
                </span>
                <span className="pdp-suite-label">AI 内容生成 · 产品详情</span>
              </div>
            )}
          </div>

          <div className="pdp-foot-actions">
            {phase === "setup" && mode === "optimize" && (
              <>
                <button type="button" className="pdp-btn" onClick={onClose}>
                  取消
                </button>
                <button
                  type="button"
                  className="pdp-btn is-primary"
                  disabled={optItems.length === 0}
                  onClick={() => launchSampleRun(optItems)}
                >
                  {optItems.length <= 2 ? `生成预览 (${optItems.length})` : `试跑 2 篇样板 (${optItems.length})`}
                </button>
              </>
            )}

            {phase === "setup" && mode === "create" && (
              <>
                <button type="button" className="pdp-btn" onClick={onClose}>
                  取消
                </button>
                <button
                  type="button"
                  className="pdp-btn is-primary"
                  disabled={parsing || (!mixedFiles.length && !createRawText.trim())}
                  onClick={handleParseMixedSources}
                >
                  {parsing ? "解析中…" : "解析并拆品"}
                </button>
              </>
            )}

            {phase === "parsed" && (
              <>
                <button type="button" className="pdp-btn" onClick={() => setPhase("setup")}>
                  重新导入
                </button>
                <button
                  type="button"
                  className="pdp-btn is-primary"
                  disabled={selectedParsedList.length === 0}
                  onClick={() => launchSampleRun(selectedParsedList)}
                >
                  {selectedParsedList.length <= 2
                    ? `生成预览 (${selectedParsedList.length})`
                    : `试跑 2 篇样板 (${selectedParsedList.length})`}
                </button>
              </>
            )}

            {phase === "sample" && (
              <>
                <button
                  type="button"
                  className="pdp-btn"
                  onClick={() => setPhase(mode === "create" ? "parsed" : "setup")}
                >
                  返回
                </button>
                <button type="button" className="pdp-btn is-primary" disabled={sampleBusy} onClick={handleStartRemainingBatch}>
                  {remainingCount > 0 ? `生成剩余 ${remainingCount} 篇` : "存入草稿箱"}
                </button>
              </>
            )}

            {phase === "running" && (
              <>
                <button
                  type="button"
                  className="pdp-btn is-danger-outline"
                  onClick={() => stopBatchRunner(runningBatch?.id)}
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
            )}

            {phase === "review" && (
              <>
                {currentReviewItem && currentReviewItem.status === "ready" && (
                  <button type="button" className="pdp-btn" onClick={handleOpenCurrentInEditor}>
                    填入编辑页
                  </button>
                )}
                {currentReviewItem && currentReviewItem.status === "ready" && checkedReadyItems.length <= 1 && (
                  <button
                    type="button"
                    className="pdp-btn is-primary"
                    onClick={() => requestCommit([currentReviewItem.id])}
                  >
                    {currentReviewItem.taskType === "optimize" ? "覆盖更新" : "发布新产品"}
                  </button>
                )}
                {checkedReadyItems.length > 1 && (
                  <button
                    type="button"
                    className="pdp-btn is-primary"
                    onClick={() => requestCommit(checkedReadyItems.map((it) => it.id))}
                  >
                    {batchCommitLabel}
                  </button>
                )}
              </>
            )}
          </div>
        </footer>
      </div>

      {/* 混合提交/覆盖确认弹层（极简 2 行数据确认） */}
      {commitConfirm && (
        <div className="pdp-submask" onClick={() => setCommitConfirm(null)}>
          <div className="pdp-subdialog" onClick={(e) => e.stopPropagation()}>
            <h3>确认提交 {commitConfirm.ids.length} 个产品</h3>
            <div className="pdpb-confirm-rows">
              {commitConfirm.createCount > 0 && (
                <div className="pdpb-confirm-row">
                  <span className="pdpb-kind-tag is-new">新建</span>
                  <strong>{commitConfirm.createCount} 个新增发布</strong>
                </div>
              )}
              {commitConfirm.updateCount > 0 && (
                <div className="pdpb-confirm-row">
                  <span className="pdpb-kind-tag is-opt">优化</span>
                  <strong>{commitConfirm.updateCount} 个覆盖更新概述与详情</strong>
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
                onClick={() => executeCommit(commitConfirm.ids)}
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

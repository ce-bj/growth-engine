import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AiSpark } from "./Icons";
import {
  BATCH_CREATE_PRESETS,
  BATCH_SHARED_DEMO_TEXT,
  classifyProductHealth,
  clearBatchTaskBox,
  getBatchState,
  parseBatchSourceMaterial,
  planBatchDifferentiation,
  publishBatchTaskItems,
  runSingleBatchItemGeneration,
  startBatchAsyncRun,
  stopBatchRunner,
  subscribeBatchState,
  updateBatchTaskItem,
} from "../batchTaskStore";
import { PRODUCT_CATEGORIES, refineWholeDraft, stripPreviewMarkup } from "../pdpGenerator";
import {
  SITE_PROFILE_ARCHIVE,
  detailRichTextLength,
  toEditorProduct,
} from "../productStore";
import "./product-ai-workbench.css";
import "./product-batch-workbench.css";

const SAMPLE_GLOBAL_CHIPS = [
  "篇幅压短 30%，保留参数表与选型边界",
  "补充工况选型对比列",
  "语气更偏工程师专业口吻",
];

function pickRepresentativeIndexes(items, mode) {
  if (items.length <= 2) return items.map((_, i) => i);
  const richIdx = items.findIndex((it) =>
    mode === "optimize" ? it.health?.richData : it.matchConfidence === "high",
  );
  const weakIdx = items.findIndex((it, idx) =>
    idx !== richIdx && (mode === "optimize" ? !it.health?.richData : it.matchConfidence === "review"),
  );
  const first = richIdx >= 0 ? richIdx : 0;
  let second = weakIdx >= 0 ? weakIdx : first === 0 ? 1 : 0;
  if (second === first) second = (first + 1) % items.length;
  return [first, second];
}

export default function ProductBatchWorkbenchModal({
  open,
  initialMode = "optimize", // 'optimize' | 'create' | 'review'
  targetRows = [],
  focusItemId = "",
  onClose,
  onOpenEditor,
  onBatchPublished,
}) {
  const [batchState, setBatchState] = useState(() => getBatchState());
  const [mode, setMode] = useState(initialMode === "create" ? "create" : "optimize");
  const [phase, setPhase] = useState("setup"); // 'setup' | 'parsed' | 'sampling' | 'sample' | 'running' | 'review'

  // 批量优化准备态
  const [optItems, setOptItems] = useState([]);
  const [sharedOpen, setSharedOpen] = useState(false);
  const [sharedMaterial, setSharedMaterial] = useState("");
  const [sharedFileName, setSharedFileName] = useState("");

  // 批量新建非结构化投喂态
  const [sourceTab, setSourceTab] = useState("catalog"); // 'catalog' | 'excel' | 'images' | 'link'
  const [createRawText, setCreateRawText] = useState("");
  const [createUrl, setCreateUrl] = useState("");
  const [createFiles, setCreateFiles] = useState([]);
  const [createPresetLabel, setCreatePresetLabel] = useState("");
  const [parsing, setParsing] = useState(false);
  const [parsedItems, setParsedItems] = useState([]);
  const [parsedSelectedIds, setParsedSelectedIds] = useState([]);

  // 通用策略与更多设置
  const [strategy, setStrategy] = useState("strict_fact");
  const [enableWebSearch, setEnableWebSearch] = useState(false);
  const [enableDiffPlan, setEnableDiffPlan] = useState(true);
  const [moreOpen, setMoreOpen] = useState(false);
  const [profileFields, setProfileFields] = useState(() =>
    SITE_PROFILE_ARCHIVE.fields.map((f) => ({ ...f, enabled: true })),
  );

  // 样板试跑态
  const [plannedAll, setPlannedAll] = useState([]);
  const [sampleIndexes, setSampleIndexes] = useState([]);
  const [sampleResults, setSampleResults] = useState({}); // idx -> generatedItem
  const [activeSampleIdx, setActiveSampleIdx] = useState(0);
  const [sampleViewMode, setSampleViewMode] = useState("result");
  const [globalInstruction, setGlobalInstruction] = useState("");
  const [sampleBusy, setSampleBusy] = useState(false);

  // 独立任务箱速审态
  const [reviewFilter, setReviewFilter] = useState("all"); // 'all' | 'high' | 'review' | 'published'
  const [activeReviewId, setActiveReviewId] = useState("");
  const [checkedReviewIds, setCheckedReviewIds] = useState([]);
  const [reviewViewMode, setReviewViewMode] = useState("result");
  const [singleRefineInput, setSingleRefineInput] = useState("");
  const [singleRefineBusy, setSingleRefineBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const sharedFileRef = useRef(null);
  const createFileRef = useRef(null);
  const reviewEditorRef = useRef(null);
  const autoSwitchedToReviewRef = useRef(false);

  useEffect(() => subscribeBatchState(setBatchState), []);

  // 打开弹窗初始化
  useEffect(() => {
    if (!open) return;
    setNotice("");
    setMoreOpen(false);
    setGlobalInstruction("");
    setSingleRefineInput("");
    setReviewFilter("all");
    setReviewViewMode("result");
    setSampleViewMode("result");
    autoSwitchedToReviewRef.current = false;

    const latest = getBatchState();
    setBatchState(latest);

    if (initialMode === "review" && latest.activeBatch) {
      setMode(latest.activeBatch.mode || "optimize");
      if (latest.activeBatch.running) {
        setPhase("running");
      } else {
        setPhase("review");
        const readyItems = latest.activeBatch.items.filter((it) => it.status === "ready");
        setCheckedReviewIds(readyItems.filter((it) => it.confidence === "high").map((it) => it.id));
        const pickId =
          (focusItemId && latest.activeBatch.items.some((it) => it.id === focusItemId) && focusItemId) ||
          readyItems[0]?.id ||
          latest.activeBatch.items[0]?.id ||
          "";
        setActiveReviewId(pickId);
      }
      return;
    }

    if (initialMode === "create") {
      setMode("create");
      setPhase("setup");
      setSourceTab("catalog");
      setCreateRawText("");
      setCreateUrl("");
      setCreateFiles([]);
      setCreatePresetLabel("");
      setParsedItems([]);
      setParsedSelectedIds([]);
      setStrategy("strict_fact");
      setEnableDiffPlan(true);
      return;
    }

    // 批量优化初始化
    setMode("optimize");
    setPhase("setup");
    setSharedOpen(false);
    setSharedMaterial("");
    setSharedFileName("");
    setStrategy("strict_fact");
    setEnableDiffPlan(true);
    const prepared = (targetRows || []).map((row) => {
      const editorProduct = toEditorProduct(row);
      const health = classifyProductHealth(row);
      return {
        id: row.id,
        bizId: row.id,
        title: row.name,
        categoryName: row.category || "产品中心",
        industry: row.industry || "",
        origTextLen: detailRichTextLength(row.contentHtml || ""),
        health,
        editorProduct,
      };
    });
    setOptItems(prepared);
  }, [open, initialMode, targetRows, focusItemId]);

  // 后台异步队列跑完后自动无缝进入速审工作台
  useEffect(() => {
    if (!open || phase !== "running") return;
    const active = batchState.activeBatch;
    if (!active) return;
    if (!active.running && !autoSwitchedToReviewRef.current) {
      autoSwitchedToReviewRef.current = true;
      const readyItems = active.items.filter((it) => it.status === "ready");
      setCheckedReviewIds(readyItems.filter((it) => it.confidence === "high").map((it) => it.id));
      setActiveReviewId(readyItems[0]?.id || active.items[0]?.id || "");
      setPhase("review");
    }
  }, [open, phase, batchState]);

  const activeBatch = batchState.activeBatch;
  const reviewItems = activeBatch?.items || [];

  const filteredReviewItems = useMemo(() => {
    if (reviewFilter === "high") return reviewItems.filter((it) => it.status === "ready" && it.confidence === "high");
    if (reviewFilter === "review") return reviewItems.filter((it) => it.status === "ready" && it.confidence === "review");
    if (reviewFilter === "published") return reviewItems.filter((it) => it.status === "published");
    return reviewItems;
  }, [reviewItems, reviewFilter]);

  const currentReviewItem = useMemo(
    () => reviewItems.find((it) => it.id === activeReviewId) || filteredReviewItems[0] || null,
    [reviewItems, activeReviewId, filteredReviewItems],
  );

  // 切换速审选中项时同步富文本编辑器内容
  useEffect(() => {
    if (phase !== "review" || !reviewEditorRef.current || !currentReviewItem) return;
    const html = currentReviewItem.draftHtml || "";
    if (reviewEditorRef.current.innerHTML !== html) {
      reviewEditorRef.current.innerHTML = html;
    }
  }, [phase, currentReviewItem?.id, reviewViewMode]);

  // 速审工作台键盘 ↑/↓ 连续切换产品
  useEffect(() => {
    if (!open || phase !== "review") return undefined;
    const onKeyDown = (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || document.activeElement?.isContentEditable) return;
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

  if (!open) return null;

  function currentConfig(extraInstruction = globalInstruction) {
    return {
      mode,
      strategy,
      enableWebSearch,
      enableDiffPlan,
      sharedMaterial,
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

  function applyCreatePreset(presetKey) {
    const preset = BATCH_CREATE_PRESETS[presetKey];
    if (!preset) return;
    setSourceTab(presetKey);
    setCreatePresetLabel(preset.fileName || preset.url || preset.label);
    if (preset.url) setCreateUrl(preset.url);
    const cloned = preset.items.map((item) => ({
      ...item,
      images: (item.images || []).map((img) => ({ ...img })),
    }));
    setParsedItems(cloned);
    setParsedSelectedIds(cloned.map((it) => it.id));
    setPhase("parsed");
  }

  function handleCreateFilesPick(fileList) {
    const picked = [...(fileList || [])];
    if (!picked.length) return;
    setCreateFiles(picked);
    setCreatePresetLabel(picked.length === 1 ? picked[0].name : `已选 ${picked.length} 个文件`);
    if (picked.length === 1 && /\.(txt|md|csv)$/i.test(picked[0].name)) {
      const reader = new FileReader();
      reader.onload = () => setCreateRawText(String(reader.result || "").slice(0, 4000));
      reader.readAsText(picked[0]);
    }
  }

  function handleParseCreateSource() {
    if (parsing) return;
    setParsing(true);
    setNotice("");
    window.setTimeout(() => {
      let items = parseBatchSourceMaterial({
        sourceType: sourceTab,
        rawText: createRawText,
        files: createFiles,
        url: createUrl,
      });
      if (!items.length) {
        const preset = BATCH_CREATE_PRESETS[sourceTab] || BATCH_CREATE_PRESETS.catalog;
        items = preset.items.map((it) => ({ ...it, images: (it.images || []).map((img) => ({ ...img })) }));
      }
      setParsedItems(items);
      setParsedSelectedIds(items.map((it) => it.id));
      setParsing(false);
      setPhase("parsed");
    }, 360);
  }

  function launchSampleRun(sourceList, overrideInstruction = "") {
    if (!sourceList.length) return;
    const cfg = currentConfig(overrideInstruction);
    const planned = cfg.enableDiffPlan ? planBatchDifferentiation(sourceList) : sourceList;
    const idxs = pickRepresentativeIndexes(planned, mode);
    setPlannedAll(planned);
    setSampleIndexes(idxs);
    setSampleBusy(true);
    if (phase !== "sample") setPhase("sampling");

    window.setTimeout(() => {
      const nextMap = {};
      idxs.forEach((idx) => {
        nextMap[idx] = runSingleBatchItemGeneration(planned[idx], cfg);
      });
      setSampleResults(nextMap);
      setActiveSampleIdx(idxs[0]);
      setSampleBusy(false);
      setPhase("sample");
    }, 420);
  }

  function handleStartRemainingBatch() {
    const cfg = currentConfig(globalInstruction);
    const mergedItems = plannedAll.map((item, idx) => sampleResults[idx] || item);
    autoSwitchedToReviewRef.current = false;
    const nextState = startBatchAsyncRun({
      mode,
      config: cfg,
      items: mergedItems,
    });
    setBatchState(nextState);
    if (nextState.activeBatch?.running) {
      setPhase("running");
    } else {
      const readyItems = nextState.activeBatch?.items.filter((it) => it.status === "ready") || [];
      setCheckedReviewIds(readyItems.filter((it) => it.confidence === "high").map((it) => it.id));
      setActiveReviewId(readyItems[0]?.id || "");
      setPhase("review");
    }
  }

  function handleSingleRefine(instructionText) {
    const cmd = String(instructionText || "").trim();
    if (!cmd || !currentReviewItem || singleRefineBusy || currentReviewItem.status === "published") return;
    setSingleRefineBusy(true);
    const latestHtml = reviewEditorRef.current?.innerHTML ?? currentReviewItem.draftHtml;
    window.setTimeout(() => {
      const refined = refineWholeDraft({
        currentHtml: latestHtml,
        currentSummary: currentReviewItem.draftSummary,
        instruction: cmd,
        productName: currentReviewItem.draftTitle || currentReviewItem.title,
        usedInstructions: [],
      });
      updateBatchTaskItem(currentReviewItem.id, {
        draftSummary: refined.summary,
        draftHtml: refined.html,
        suggestedRefines: refined.suggestedRefines || [],
        manualEdited: true,
      });
      if (reviewEditorRef.current) {
        reviewEditorRef.current.innerHTML = refined.html;
      }
      setSingleRefineInput("");
      setSingleRefineBusy(false);
      setNotice(refined.note);
    }, 320);
  }

  function handlePublishSelected() {
    const validIds = checkedReviewIds.filter((id) =>
      reviewItems.some((it) => it.id === id && it.status === "ready"),
    );
    if (!validIds.length) return;
    const published = publishBatchTaskItems(validIds);
    setCheckedReviewIds((prev) => prev.filter((id) => !validIds.includes(id)));
    onBatchPublished?.(published);
    setNotice(`已发布 ${published.length} 个产品上线`);
  }

  function handleOpenCurrentInEditor() {
    if (!currentReviewItem) return;
    const latestHtml = reviewEditorRef.current?.innerHTML ?? currentReviewItem.draftHtml;
    const cleaned = stripPreviewMarkup(latestHtml, currentReviewItem.draftSummary);
    const base =
      activeBatch?.mode === "optimize" && currentReviewItem.editorProduct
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
            mainImages: (currentReviewItem.images || []).filter((img) => img.url && !img.url.startsWith("blob:")),
            attachments: [],
            customParams: [],
            moq: "",
            priceTiers: [],
            summary: cleaned.summary,
            contentHtml: cleaned.html,
            publishTime: "",
            aiOptimized: true,
            aiTag: "AI生成",
            thumb: "photo",
          };
    onClose?.();
    onOpenEditor?.(base);
  }

  // 统计数字
  const optRichCount = optItems.filter((it) => it.health?.richData).length;
  const optThinCount = optItems.length - optRichCount;
  const selectedParsedList = parsedItems.filter((it) => parsedSelectedIds.includes(it.id));

  const readyHighCount = reviewItems.filter((it) => it.status === "ready" && it.confidence === "high").length;
  const readyReviewCount = reviewItems.filter((it) => it.status === "ready" && it.confidence === "review").length;
  const publishedCount = reviewItems.filter((it) => it.status === "published").length;
  const checkedReadyCount = checkedReviewIds.filter((id) =>
    reviewItems.some((it) => it.id === id && it.status === "ready"),
  ).length;

  const runningDoneCount = reviewItems.filter((it) => it.status === "ready" || it.status === "published").length;
  const runningPct = reviewItems.length ? Math.round((runningDoneCount / reviewItems.length) * 100) : 0;

  const activeSampleItem = sampleResults[activeSampleIdx] || null;
  const remainingCount = Math.max(0, plannedAll.length - sampleIndexes.length);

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
      ? "AI 批量任务箱"
      : phase === "running"
        ? "批量生成中"
        : phase === "sample" || phase === "sampling"
          ? "样板试跑定调"
          : phase === "parsed"
            ? "确认拆品清单"
            : mode === "create"
              ? "AI 批量新建产品"
              : "AI 批量优化详情";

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
                返回上一步
              </button>
            )}
            {phase !== "parsed" && phase !== "sample" && <AiSpark />}
            <h2 className="pdp-head-title">{headTitle}</h2>
            {phase === "review" && activeBatch && (
              <span className="pdp-source-tag">
                {activeBatch.mode === "create" ? "批量新建" : "批量优化"} · {reviewItems.length} 项
              </span>
            )}
          </div>

          <div className="pdp-head-right">
            {phase === "setup" && mode === "create" && (
              <div className="pdp-head-presets">
                {["catalog", "excel", "images"].map((key) => (
                  <button
                    key={key}
                    type="button"
                    className="pdp-ghost-btn"
                    onClick={() => applyCreatePreset(key)}
                  >
                    {BATCH_CREATE_PRESETS[key].label}
                  </button>
                ))}
              </div>
            )}

            {phase === "sample" && mode === "optimize" && (
              <div className="pdp-seg" role="group" aria-label="样板对照">
                <button
                  type="button"
                  className={sampleViewMode === "result" ? "is-on" : ""}
                  onClick={() => setSampleViewMode("result")}
                >
                  优化后
                </button>
                <button
                  type="button"
                  className={sampleViewMode === "compare" ? "is-on" : ""}
                  onClick={() => setSampleViewMode("compare")}
                >
                  原文对照
                </button>
              </div>
            )}

            {phase === "review" && activeBatch?.mode === "optimize" && (
              <div className="pdp-seg" role="group" aria-label="审稿对照">
                <button
                  type="button"
                  className={reviewViewMode === "result" ? "is-on" : ""}
                  onClick={() => setReviewViewMode("result")}
                >
                  优化后
                </button>
                <button
                  type="button"
                  className={reviewViewMode === "compare" ? "is-on" : ""}
                  onClick={() => setReviewViewMode("compare")}
                >
                  原文对照
                </button>
              </div>
            )}

            {phase === "review" && reviewItems.length > 0 && (
              <button
                type="button"
                className="pdp-ghost-btn"
                onClick={() => {
                  clearBatchTaskBox();
                  onClose?.();
                }}
              >
                清空任务箱
              </button>
            )}

            <button type="button" className="pdp-icon-close" aria-label="关闭弹窗" onClick={onClose}>
              ×
            </button>
          </div>
        </header>

        {/* 批量新建 4 通道轻量底线 Tab */}
        {phase === "setup" && mode === "create" && (
          <div className="pdp-form-tabs" role="tablist" aria-label="资料导入方式">
            {[
              { id: "catalog", label: "产品画册" },
              { id: "excel", label: "Excel 报价表" },
              { id: "images", label: "多图文件夹" },
              { id: "link", label: "老站/店铺链接" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={sourceTab === tab.id}
                className={`pdp-form-tab${sourceTab === tab.id ? " is-on" : ""}`}
                onClick={() => {
                  setSourceTab(tab.id);
                  setCreateFiles([]);
                  setCreatePresetLabel("");
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        <div className="pdp-modal-body">
          {/* STAGE 1A：存量批量优化准备态 */}
          {phase === "setup" && mode === "optimize" && (
            <div className="pdp-form-body">
              <div className="pdp-form-stack">
                <div className="pdp-stat-strip">
                  <div className="pdp-stat-cell">
                    <span>待优化产品</span>
                    <strong>{optItems.length} 个</strong>
                  </div>
                  <div className="pdp-stat-cell">
                    <span>资料较足</span>
                    <strong>{optRichCount} 个</strong>
                  </div>
                  <div className="pdp-stat-cell">
                    <span>资料偏少</span>
                    <strong>{optThinCount} 个</strong>
                  </div>
                </div>

                <div className="pdp-field">
                  <div className="pdp-label-row">
                    <span className="pdp-label">已选范围</span>
                    <span className="pdp-opt">点 × 移除</span>
                  </div>
                  <div className="pdpb-chip-wrap">
                    {optItems.map((it) => (
                      <span key={it.id} className="pdpb-prod-chip" title={it.title}>
                        <i className={`pdpb-dot${it.health?.richData ? " is-high" : " is-review"}`} />
                        <span className="pdpb-prod-chip-name">{it.title}</span>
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
                    <span className="pdp-label">本批共用资料</span>
                    <span className="pdp-label-side">
                      <button
                        type="button"
                        className="pdp-link-btn"
                        onClick={() => {
                          setSharedOpen(true);
                          setSharedMaterial(BATCH_SHARED_DEMO_TEXT);
                        }}
                      >
                        填入示例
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
                        placeholder="粘贴本批共用的工艺、认证、包装、质保说明，或上传产品画册"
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
                            上传画册 / 规格书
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
                        <span className="pdp-source-empty">+ 粘贴共用卖点/交付或上传画册</span>
                      )}
                    </button>
                  )}
                </div>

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

                <div className="pdp-more">
                  <button
                    type="button"
                    className="pdp-more-toggle"
                    aria-expanded={moreOpen}
                    onClick={() => setMoreOpen((v) => !v)}
                  >
                    <span>更多设置</span>
                    <span className={`pdp-more-caret${moreOpen ? " is-open" : ""}`} aria-hidden="true" />
                  </button>
                  {moreOpen && (
                    <div className="pdp-more-panel">
                      <div className="pdp-label-row">
                        <span className="pdp-label">批次防同质化规划</span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={enableDiffPlan}
                          className={`pdp-switch${enableDiffPlan ? " is-on" : ""}`}
                          onClick={() => setEnableDiffPlan((v) => !v)}
                        />
                      </div>
                      <div className="pdp-label-row">
                        <span className="pdp-label">联网搜索</span>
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
              </div>
            </div>
          )}

          {/* STAGE 1B：批量新建非结构化投喂态 */}
          {phase === "setup" && mode === "create" && (
            <div className="pdp-form-body">
              <div className="pdp-form-stack">
                {sourceTab === "link" ? (
                  <div className="pdp-field">
                    <div className="pdp-label-row">
                      <label className="pdp-label" htmlFor="pdpb-link-input">
                        自有网站或店铺链接
                      </label>
                      <button
                        type="button"
                        className="pdp-link-btn"
                        onClick={() => setCreateUrl(BATCH_CREATE_PRESETS.link.url)}
                      >
                        填入示例链接
                      </button>
                    </div>
                    <input
                      id="pdpb-link-input"
                      className="pdp-input"
                      value={createUrl}
                      placeholder="https:// 粘贴老站产品列表页或 1688 店铺链接"
                      onChange={(e) => setCreateUrl(e.target.value)}
                    />
                  </div>
                ) : (
                  <>
                    <div
                      className="pdpb-dropzone"
                      role="button"
                      tabIndex={0}
                      onClick={() => createFileRef.current?.click()}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") createFileRef.current?.click();
                      }}
                    >
                      <div className="pdpb-drop-title">
                        {createPresetLabel
                          ? createPresetLabel
                          : sourceTab === "catalog"
                            ? "+ 上传 PDF / Word / PPT 产品画册"
                            : sourceTab === "excel"
                              ? "+ 上传任意格式 Excel / CSV 报价单"
                              : "+ 选择多张产品实拍图（自动按名称聚类）"}
                      </div>
                      <div className="pdpb-drop-meta">
                        {sourceTab === "catalog"
                          ? "自动识别产品条目、参数表与对应配图"
                          : sourceTab === "excel"
                            ? "无需套固定模板，自动映射列头"
                            : "支持一次选多张，自动归组绑定"}
                      </div>
                      <input
                        ref={createFileRef}
                        type="file"
                        multiple={sourceTab === "images"}
                        accept={
                          sourceTab === "images"
                            ? "image/*"
                            : sourceTab === "excel"
                              ? ".xlsx,.xls,.csv,.txt"
                              : ".pdf,.doc,.docx,.ppt,.pptx,.txt,.md"
                        }
                        hidden
                        onChange={(e) => {
                          handleCreateFilesPick(e.target.files);
                          e.target.value = "";
                        }}
                      />
                    </div>

                    {sourceTab !== "images" && (
                      <div className="pdp-field">
                        <div className="pdp-label-row">
                          <span className="pdp-label">或直接粘贴多产品文本 / 表格内容</span>
                          <span className="pdp-opt">选填</span>
                        </div>
                        <textarea
                          className="pdp-textarea"
                          rows={4}
                          value={createRawText}
                          placeholder={
                            sourceTab === "excel"
                              ? "直接从 Excel 复制多行粘贴到这里"
                              : "粘贴多个产品介绍、目录或聊天记录，自动拆条识别"
                          }
                          onChange={(e) => setCreateRawText(e.target.value)}
                        />
                      </div>
                    )}
                  </>
                )}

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
              </div>
            </div>
          )}

          {/* STAGE 1B-2：批量新建拆品确认清单 */}
          {phase === "parsed" && (
            <div className="pdpb-parse-wrap">
              <div className="pdpb-parse-bar">
                <span>
                  识别出 <strong>{parsedItems.length}</strong> 个产品，已选 <strong>{selectedParsedList.length}</strong> 个
                </span>
                {createPresetLabel && <span>来源：{createPresetLabel}</span>}
              </div>
              <table className="pdpb-table">
                <thead>
                  <tr>
                    <th style={{ width: 34 }}>
                      <input
                        type="checkbox"
                        aria-label="全选拆品"
                        checked={parsedItems.length > 0 && parsedSelectedIds.length === parsedItems.length}
                        onChange={(e) =>
                          setParsedSelectedIds(e.target.checked ? parsedItems.map((it) => it.id) : [])
                        }
                      />
                    </th>
                    <th style={{ width: 220 }}>产品名称</th>
                    <th style={{ width: 130 }}>产品分类</th>
                    <th>识别规格摘要</th>
                    <th style={{ width: 92 }}>自动配图</th>
                    <th style={{ width: 88 }}>状态</th>
                  </tr>
                </thead>
                <tbody>
                  {parsedItems.map((item) => {
                    const checked = parsedSelectedIds.includes(item.id);
                    return (
                      <tr key={item.id} className={checked ? "" : "is-unchecked"}>
                        <td>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setParsedSelectedIds((prev) =>
                                prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id],
                              )
                            }
                          />
                        </td>
                        <td>
                          <input
                            className="pdpb-inline-input"
                            value={item.title}
                            onChange={(e) =>
                              setParsedItems((prev) =>
                                prev.map((x) => (x.id === item.id ? { ...x, title: e.target.value } : x)),
                              )
                            }
                          />
                        </td>
                        <td>
                          <select
                            className="pdpb-inline-input"
                            style={{ minWidth: 110 }}
                            value={item.categoryName}
                            onChange={(e) =>
                              setParsedItems((prev) =>
                                prev.map((x) => (x.id === item.id ? { ...x, categoryName: e.target.value } : x)),
                              )
                            }
                          >
                            {PRODUCT_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <div className="pdpb-spec-cell" title={item.specs || item.highlightsAndScenes}>
                            {item.specs?.replace(/\n/g, " · ") || item.highlightsAndScenes || "—"}
                          </div>
                        </td>
                        <td>
                          {item.images?.length ? (
                            <div className="pdpb-thumb-row">
                              {item.images.slice(0, 2).map((img) => (
                                <img key={img.id} src={img.url} alt={img.name} className="pdpb-mini-img" title={img.name} />
                              ))}
                            </div>
                          ) : (
                            <span style={{ color: "var(--pdp-ink-meta)" }}>暂无</span>
                          )}
                        </td>
                        <td>
                          <span
                            className={`pdpb-badge${item.matchConfidence === "high" ? " is-high" : " is-review"}`}
                            title={item.matchNote}
                          >
                            {item.matchConfidence === "high" ? "完整" : "待核对"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* STAGE 2-LOADING：样板生成中 */}
          {phase === "sampling" && (
            <main className="pdp-work-pane">
              <div className="pdp-loading-state">
                <div className="pdp-gen-head">
                  <span className="pdp-spinner" aria-hidden="true" />
                  <div className="pdp-gen-title">正在生成代表样板</div>
                </div>
                <div className="pdp-step-list">
                  <div className="pdp-step-row is-done">
                    <span className="pdp-step-dot" />
                    <span>规划批次差异化写作锚点</span>
                  </div>
                  <div className="pdp-step-row is-active">
                    <span className="pdp-step-dot" />
                    <span>试跑 {sampleIndexes.length} 篇样板供定调</span>
                  </div>
                </div>
              </div>
            </main>
          )}

          {/* STAGE 2：样板试跑定调态 */}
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
                      <i className={`pdpb-dot${item.confidence === "high" ? " is-high" : " is-review"}`} />
                      <span>
                        样板 {i + 1} · {item.draftTitle || item.title}
                      </span>
                    </button>
                  );
                })}
                {enableDiffPlan && activeSampleItem.diffAngle && (
                  <span className="pdp-mini-pill is-blue" style={{ marginLeft: "auto" }}>
                    {activeSampleItem.diffAngle}
                  </span>
                )}
              </div>

              <div className="pdp-canvas-scroll">
                {sampleViewMode === "compare" && mode === "optimize" ? (
                  <div className="pdp-compare-grid">
                    <div className="pdp-compare-col">
                      <div className="pdp-compare-head">优化前原文</div>
                      <div className="pdp-compare-label">产品概述</div>
                      <div className="pdp-compare-value">{activeSampleItem.editorProduct?.summary || "—"}</div>
                      <div className="pdp-compare-label">产品详情</div>
                      <div
                        className="pdp-compare-html"
                        dangerouslySetInnerHTML={{ __html: activeSampleItem.editorProduct?.contentHtml || "<p>—</p>" }}
                      />
                    </div>
                    <div className="pdp-compare-col is-ai">
                      <div className="pdp-compare-head is-ai">样板效果</div>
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
                        <span className="pdp-char-count">{mode === "optimize" ? "保持原值" : `${(activeSampleItem.draftTitle || "").length} 字`}</span>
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
                        {activeSampleItem.reviewReason && (
                          <span className="pdpb-badge is-review">{activeSampleItem.reviewReason}</span>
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
                    placeholder="输入整批统一调整要求（将作用于全部产品）"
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

          {/* STAGE 3：后台异步生成队列进度 */}
          {phase === "running" && (
            <div className="pdpb-run-wrap">
              <div className="pdpb-progress-head">
                <strong>正在按样板标准批量生成</strong>
                <span>
                  {runningDoneCount} / {reviewItems.length} ({runningPct}%)
                </span>
              </div>
              <div className="pdpb-progress-track">
                <div className="pdpb-progress-fill" style={{ width: `${runningPct}%` }} />
              </div>
              <div className="pdpb-run-list">
                {reviewItems.map((it) => (
                  <div key={it.id} className={`pdpb-run-row${it.status === "running" ? " is-running" : ""}`}>
                    <div className="pdpb-run-left">
                      {it.status === "running" ? (
                        <span className="pdp-spinner" style={{ width: 13, height: 13, borderWidth: 1.5 }} />
                      ) : (
                        <i
                          className={`pdpb-dot${
                            it.status === "published"
                              ? " is-pub"
                              : it.status === "ready"
                                ? it.confidence === "high"
                                  ? " is-high"
                                  : " is-review"
                                : ""
                          }`}
                        />
                      )}
                      <span className="pdpb-run-name">{it.draftTitle || it.title}</span>
                    </div>
                    <span className="pdpb-run-angle">
                      {it.status === "running"
                        ? "生成中…"
                        : it.status === "queued"
                          ? "排队中"
                          : it.confidence === "high"
                            ? "已完成 · 推荐发布"
                            : `已完成 · ${it.reviewReason || "待复核"}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* STAGE 4：独立任务箱 · 置信度分级速审工作台 */}
          {phase === "review" && (
            <div className="pdpb-review-shell">
              <aside className="pdpb-queue-pane">
                <div className="pdpb-queue-filters">
                  {[
                    ["all", `全部 (${reviewItems.length})`],
                    ["high", `推荐发布 (${readyHighCount})`],
                    ["review", `待复核 (${readyReviewCount})`],
                    ["published", `已发布 (${publishedCount})`],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`pdpb-q-tab${reviewFilter === key ? " is-on" : ""}`}
                      onClick={() => setReviewFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="pdpb-queue-list">
                  {filteredReviewItems.map((item) => {
                    const isActive = currentReviewItem?.id === item.id;
                    const isChecked = checkedReviewIds.includes(item.id);
                    const isPub = item.status === "published";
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
                          disabled={isPub}
                          checked={!isPub && isChecked}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() =>
                            setCheckedReviewIds((prev) =>
                              prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id],
                            )
                          }
                        />
                        <div className="pdpb-q-main">
                          <div className="pdpb-q-title-row">
                            <i
                              className={`pdpb-dot${
                                isPub ? " is-pub" : item.confidence === "high" ? " is-high" : " is-review"
                              }`}
                            />
                            <span className="pdpb-q-title" title={item.draftTitle || item.title}>
                              {item.draftTitle || item.title}
                            </span>
                          </div>
                          <div className={`pdpb-q-sub${!isPub && item.confidence === "review" ? " is-warn" : ""}`}>
                            {isPub
                              ? "已发布上线"
                              : item.confidence === "review"
                                ? item.reviewReason || "建议人工复核"
                                : item.diffAngle || "事实完整 · 可直接发布"}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {filteredReviewItems.length === 0 && (
                    <div style={{ padding: 24, textAlign: "center", fontSize: 12, color: "var(--pdp-ink-meta)" }}>
                      暂无条目
                    </div>
                  )}
                </div>
              </aside>

              <main className="pdpb-preview-pane">
                {notice && (
                  <div className="pdp-banner is-blue">
                    <span>{notice}</span>
                    <button type="button" className="pdp-link-btn" onClick={() => setNotice("")}>
                      知道了
                    </button>
                  </div>
                )}

                {currentReviewItem ? (
                  <>
                    <div className="pdp-status-strip">
                      <div className="pdp-status-tags">
                        <span
                          className={`pdpb-badge${
                            currentReviewItem.status === "published"
                              ? " is-pub"
                              : currentReviewItem.confidence === "high"
                                ? " is-high"
                                : " is-review"
                          }`}
                        >
                          {currentReviewItem.status === "published"
                            ? "已发布"
                            : currentReviewItem.confidence === "high"
                              ? "推荐直接发布"
                              : `待复核 · ${currentReviewItem.reviewReason || "请核对"}`}
                        </span>
                        {currentReviewItem.diffAngle && (
                          <span className="pdp-mini-pill is-blue">{currentReviewItem.diffAngle}</span>
                        )}
                      </div>
                      <span style={{ fontSize: 11, color: "var(--pdp-ink-meta)" }}>↑ / ↓ 切换</span>
                    </div>

                    <div className="pdp-canvas-scroll">
                      {reviewViewMode === "compare" && activeBatch?.mode === "optimize" ? (
                        <div className="pdp-compare-grid">
                          <div className="pdp-compare-col">
                            <div className="pdp-compare-head">优化前原文</div>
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
                              <strong>产品名称</strong>
                              <span className="pdp-char-count">
                                {activeBatch?.mode === "optimize" ? "保持原值" : `${(currentReviewItem.draftTitle || "").length} 字`}
                              </span>
                            </div>
                            {activeBatch?.mode === "optimize" || currentReviewItem.status === "published" ? (
                              <div className="pdp-readonly-value">
                                {currentReviewItem.draftTitle || currentReviewItem.title}
                              </div>
                            ) : (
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
                            )}
                          </section>

                          <section className="pdp-summary-card">
                            <div className="pdp-summary-head">
                              <strong>产品概述</strong>
                              <span className="pdp-char-count">{(currentReviewItem.draftSummary || "").length} 字</span>
                            </div>
                            <textarea
                              value={currentReviewItem.draftSummary || ""}
                              readOnly={currentReviewItem.status === "published"}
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
                            <div
                              ref={reviewEditorRef}
                              className="pdp-editable-body"
                              contentEditable={currentReviewItem.status !== "published"}
                              suppressContentEditableWarning
                              onInput={() => {
                                if (!reviewEditorRef.current) return;
                                updateBatchTaskItem(currentReviewItem.id, {
                                  draftHtml: reviewEditorRef.current.innerHTML,
                                  manualEdited: true,
                                });
                              }}
                            />
                          </section>
                        </div>
                      )}
                    </div>

                    {currentReviewItem.status !== "published" && (
                      <div className="pdp-refine-bar">
                        <div className="pdp-quick-row">
                          <span className="pdp-quick-label">单篇微调</span>
                          {(currentReviewItem.suggestedRefines || []).map((chip) => (
                            <button
                              key={chip}
                              type="button"
                              className={`pdp-quick-chip${singleRefineInput === chip ? " is-on" : ""}`}
                              disabled={singleRefineBusy}
                              onClick={() => setSingleRefineInput(chip)}
                            >
                              {chip}
                            </button>
                          ))}
                        </div>
                        <div className="pdp-refine-input-row">
                          <input
                            value={singleRefineInput}
                            disabled={singleRefineBusy}
                            placeholder="针对当前产品输入微调要求"
                            onChange={(e) => setSingleRefineInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleSingleRefine(singleRefineInput);
                            }}
                          />
                          <button
                            type="button"
                            className="pdp-btn"
                            disabled={singleRefineBusy || !singleRefineInput.trim()}
                            onClick={() => handleSingleRefine(singleRefineInput)}
                          >
                            {singleRefineBusy ? "微调中…" : "微调"}
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div style={{ padding: 48, textAlign: "center", color: "var(--pdp-ink-meta)", fontSize: 13 }}>
                    请在左侧选择要预览的产品
                  </div>
                )}
              </main>
            </div>
          )}
        </div>

        <footer className="pdp-modal-foot">
          <div className="pdp-foot-note">
            {phase === "review" ? (
              <>
                <button
                  type="button"
                  className="pdp-link-btn"
                  disabled={readyHighCount === 0}
                  onClick={() =>
                    setCheckedReviewIds(
                      reviewItems
                        .filter((it) => it.status === "ready" && it.confidence === "high")
                        .map((it) => it.id),
                    )
                  }
                >
                  全选推荐发布 ({readyHighCount})
                </button>
                <span style={{ color: "var(--pdp-rule-strong)" }}>|</span>
                <button
                  type="button"
                  className="pdp-link-btn"
                  disabled={readyHighCount + readyReviewCount === 0}
                  onClick={() =>
                    setCheckedReviewIds(
                      reviewItems.filter((it) => it.status === "ready").map((it) => it.id),
                    )
                  }
                >
                  全选待发布 ({readyHighCount + readyReviewCount})
                </button>
              </>
            ) : (
              <div className="pdp-suite-bar">
                <span className="pdp-fixed-dots" aria-hidden="true">
                  <i />
                  <i />
                </span>
                <span className="pdp-suite-label">AI 内容生成 · 二期批量</span>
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
                  {optItems.length <= 2 ? `生成预览 (${optItems.length})` : "试跑 2 篇样板"}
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
                  disabled={parsing || (!createFiles.length && !createRawText.trim() && !createUrl.trim())}
                  onClick={handleParseCreateSource}
                >
                  {parsing ? "识别拆品中…" : "识别并拆品"}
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
                    : `试跑 2 篇样板（共 ${selectedParsedList.length} 个）`}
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
                  返回修改
                </button>
                <button type="button" className="pdp-btn is-primary" disabled={sampleBusy} onClick={handleStartRemainingBatch}>
                  {remainingCount > 0 ? `按此标准生成剩余 ${remainingCount} 篇` : "进入任务箱发布"}
                </button>
              </>
            )}

            {phase === "running" && (
              <>
                <button type="button" className="pdp-btn is-danger-outline" onClick={stopBatchRunner}>
                  停止
                </button>
                <button type="button" className="pdp-btn is-primary" onClick={onClose}>
                  后台运行
                </button>
              </>
            )}

            {phase === "review" && (
              <>
                <button type="button" className="pdp-btn" onClick={onClose}>
                  暂存稍后看
                </button>
                {currentReviewItem && currentReviewItem.status !== "published" && (
                  <button type="button" className="pdp-btn" onClick={handleOpenCurrentInEditor}>
                    填入编辑页完善
                  </button>
                )}
                <button
                  type="button"
                  className="pdp-btn is-primary"
                  disabled={checkedReadyCount === 0}
                  onClick={handlePublishSelected}
                >
                  批量发布已选 ({checkedReadyCount})
                </button>
              </>
            )}
          </div>
        </footer>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalNode, document.body) : modalNode;
}

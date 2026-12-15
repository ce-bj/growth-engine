import { useEffect, useMemo, useRef, useState } from "react";
import { AiSpark } from "./Icons";
import {
  countPlaceholders,
  extractExistingImages,
  generateProductDetail,
  refineWholeDraft,
  stripPreviewMarkup,
} from "../pdpGenerator";
import {
  SITE_PROFILE_ARCHIVE,
  createTraceId,
  detailRichTextLength,
  readPdpTelemetry,
  trackPdpEvent,
} from "../productStore";
import "./product-ai-workbench.css";

const QUICK_REFINES = [
  "参数转对比表格",
  "精简全文",
  "语气更偏技术专业",
  "补充选型 FAQ",
];

const WEB_SEARCH_TIMEOUT_MS = 120000; // PRD 明确：L4 外部联网抓取超时上限 2 分钟

function buildSteps(enableWebSearch) {
  const steps = ["读取当前详情与补充资料", "对照知识画像整理内容"];
  if (enableWebSearch) steps.push("联网搜索同类产品，学习写法与优点");
  steps.push("生成摘要与正文");
  return steps;
}

export default function ProductAiWorkbenchModal({
  open,
  product,
  source = "product_edit_button", // 'product_edit_button' | 'ai_ready_optimize'
  aiReadyContext = null,
  onClose,
  onApply,
}) {
  const productName = product?.title || "未命名产品";
  const categoryName = product?.categoryName || "";
  const existingSummary = product?.summary || "";
  const existingHtml = product?.contentHtml || "";
  const existingImages = useMemo(() => extractExistingImages(existingHtml), [existingHtml]);
  const hasExistingContent = Boolean(existingSummary.trim() || existingHtml.replace(/<[^>]+>/g, "").trim());

  // 透传异常模拟兜底状态
  const [payloadError, setPayloadError] = useState(Boolean(aiReadyContext?.payloadError));

  // L1~L4 输入状态
  const [extraText, setExtraText] = useState("");
  const [uploadedFileName, setUploadedFileName] = useState("");
  const [uploadedText, setUploadedText] = useState("");
  const [profileFields, setProfileFields] = useState(() =>
    SITE_PROFILE_ARCHIVE.fields.map((item) => ({ ...item, enabled: true })),
  );
  const [materialOpen, setMaterialOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [enableWebSearch, setEnableWebSearch] = useState(false);
  const [strategy, setStrategy] = useState("honest_placeholder");

  // 阶段与生成状态
  const [phase, setPhase] = useState("idle"); // 'idle' | 'generating' | 'ready' | 'error'
  const [stepIndex, setStepIndex] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMessage, setErrorMessage] = useState("");
  const [traceId, setTraceId] = useState("");

  // 成稿与编辑状态
  const [draftSummary, setDraftSummary] = useState("");
  const [draftTitle, setDraftTitle] = useState(() => product?.title || "");
  const [draftMeta, setDraftMeta] = useState(null);
  const [placeholderCount, setPlaceholderCount] = useState(0);
  const [initialSnapshot, setInitialSnapshot] = useState(null);
  const [history, setHistory] = useState([]); // 支持整稿微调后一键撤销上一版
  const [versions, setVersions] = useState([]); // 仅记录 AI 初次生成与整稿微调：V1、V1.1、V1.2
  const [activeVersionId, setActiveVersionId] = useState("");
  const [versionAligned, setVersionAligned] = useState(true);
  const [manualEdited, setManualEdited] = useState(false);
  const [refineRounds, setRefineRounds] = useState(0);
  const [placeholderFilledCount, setPlaceholderFilledCount] = useState(0);
  const [refineInput, setRefineInput] = useState("");
  const [refineBusy, setRefineBusy] = useState(false);
  const [statusNotice, setStatusNotice] = useState("");
  const [viewMode, setViewMode] = useState("result");
  const [phonePreview, setPhonePreview] = useState(false);

  // 占位符内联填空弹窗 + 防呆拦截弹窗
  const [fillingChip, setFillingChip] = useState(null); // { label, value, nodeIndex }
  const [interceptOpen, setInterceptOpen] = useState(false);
  const [overwriteConfirm, setOverwriteConfirm] = useState(null); // { cleanHtml, cleanSummary }
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);

  // 轻量埋点日志查看
  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const [telemetryRows, setTelemetryRows] = useState(() => readPdpTelemetry());
  const [editorSyncTick, setEditorSyncTick] = useState(0);

  const editorRef = useRef(null);
  const refineInputRef = useRef(null);
  const versionsRef = useRef([]);
  const currentHtmlRef = useRef("");
  const timersRef = useRef([]);
  const clockRef = useRef(0);
  const focusCursorRef = useRef(0);

  const hasAiReadySupplied = Boolean(
    aiReadyContext?.supplied && Object.keys(aiReadyContext.supplied).length > 0,
  );
  const isZeroMaterial =
    !hasExistingContent &&
    !hasAiReadySupplied &&
    !extraText.trim() &&
    !uploadedFileName;

  const activeProfileCount = profileFields.filter((f) => f.enabled).length;

  function clearRunTimers() {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    if (clockRef.current) {
      window.clearInterval(clockRef.current);
      clockRef.current = 0;
    }
  }

  useEffect(() => {
    const syncTelemetry = () => setTelemetryRows(readPdpTelemetry());
    window.addEventListener("pdp-telemetry-update", syncTelemetry);
    return () => window.removeEventListener("pdp-telemetry-update", syncTelemetry);
  }, []);

  // 打开弹窗时初始化与埋点
  useEffect(() => {
    if (!open) return undefined;
    clearRunTimers();
    setPayloadError(Boolean(aiReadyContext?.payloadError));
    setStrategy("honest_placeholder");
    setMaterialOpen(false);
    setMoreOpen(false);
    setPhase("idle");
    setDraftMeta(null);
    setDraftTitle(product?.title || "");
    setDraftSummary("");
    currentHtmlRef.current = "";
    setHistory([]);
    versionsRef.current = [];
    setVersions([]);
    setActiveVersionId("");
    setVersionAligned(true);
    setManualEdited(false);
    setRefineRounds(0);
    setPlaceholderFilledCount(0);
    setStatusNotice("");
    setErrorMessage("");
    setViewMode("result");
    setPhonePreview(false);
    setRefineInput("");

    trackPdpEvent("pdp_ai_modal_open", {
      source,
      product_id: product?.bizId || "",
      has_existing_content: hasExistingContent,
      has_ai_ready_payload: Boolean(aiReadyContext && !aiReadyContext.payloadError),
    });

    return () => clearRunTimers();
  }, [open, product?.bizId, source, aiReadyContext]);

  // 仅在切换成稿 / 撤销 / 整稿微调 / phase 切换至 ready 后，可靠同步 HTML 到 contentEditable（避免手动打字光标跳动）
  function syncEditorHtml(nextHtml, nextSummary) {
    currentHtmlRef.current = nextHtml;
    if (editorRef.current) {
      editorRef.current.innerHTML = nextHtml;
    }
    setEditorSyncTick((t) => t + 1);
    setPlaceholderCount(countPlaceholders(nextHtml, nextSummary));
  }

  useEffect(() => {
    if (phase === "ready" && editorRef.current && currentHtmlRef.current) {
      if (editorRef.current.innerHTML !== currentHtmlRef.current) {
        editorRef.current.innerHTML = currentHtmlRef.current;
      }
    }
  }, [phase, editorSyncTick]);

  function runGenerate(triggerType = "manual", overrides = {}) {
    clearRunTimers();
    const useStrategy = overrides.strategyOverride || strategy;
    const useWebSearch =
      typeof overrides.webSearchOverride === "boolean" ? overrides.webSearchOverride : enableWebSearch;
    const nextTrace = createTraceId();
    const startAt = Date.now();
    const steps = buildSteps(useWebSearch);

    setTraceId(nextTrace);
    setPhase("generating");
    setStepIndex(0);
    setElapsedSec(0);
    setErrorMessage("");
    setStatusNotice("");

    trackPdpEvent("pdp_ai_generate_start", {
      optimize_trace_id: nextTrace,
      source,
      product_id: product?.bizId || "",
      strategy: useStrategy,
      enable_web_search: useWebSearch,
      has_uploaded_file: Boolean(uploadedFileName),
      has_site_profile: activeProfileCount > 0,
      trigger_type: triggerType,
    });

    clockRef.current = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startAt) / 1000));
    }, 300);

    const stepGap = useWebSearch ? 750 : 480;
    const nextTimers = [];
    for (let i = 1; i < steps.length; i += 1) {
      nextTimers.push(window.setTimeout(() => setStepIndex(i), stepGap * i));
    }

    // 2 分钟超时降级兜底保护（若开启联网超时，自动降级为无联网继续生成）
    const totalMs = Math.min(stepGap * steps.length + 320, WEB_SEARCH_TIMEOUT_MS);
    const webFallback = useWebSearch && totalMs >= WEB_SEARCH_TIMEOUT_MS;

    nextTimers.push(
      window.setTimeout(() => {
        clearRunTimers();
        const result = generateProductDetail({
          productName,
          categoryName,
          autoIndustry: true,
          existingSummary,
          existingHtml,
          extraText,
          uploadedFileName,
          uploadedText,
          siteProfileFields: profileFields,
          keywords: "",
          strategy: useStrategy,
          enableWebSearch: useWebSearch,
          webSearchFallback: webFallback,
          aiReadyContext: payloadError ? null : aiReadyContext,
        });

        setDraftSummary(result.summary);
        setDraftMeta(result);
        setInitialSnapshot({ html: result.html, summary: result.summary });
        setHistory([]);
        commitGeneratedVersion(result.html, result.summary);
        setManualEdited(false);
        setRefineRounds(0);
        setPlaceholderFilledCount(0);
        currentHtmlRef.current = result.html;
        setPlaceholderCount(countPlaceholders(result.html, result.summary));
        setPhase("ready");
        setEditorSyncTick((t) => t + 1);

        trackPdpEvent("pdp_ai_generate_result", {
          optimize_trace_id: nextTrace,
          source,
          product_id: product?.bizId || "",
          strategy: useStrategy,
          enable_web_search: useWebSearch,
          status: "success",
          duration_ms: Date.now() - startAt,
          web_search_fallback: webFallback,
          placeholder_count: result.placeholderCount,
        });
      }, totalMs),
    );

    timersRef.current = nextTimers;
  }

  function stopGenerate() {
    clearRunTimers();
    setPhase(draftMeta ? "ready" : "idle");
    setStatusNotice("已停止本次生成，您的资料与策略配置已完整保留。");
    trackPdpEvent("pdp_ai_generate_result", {
      optimize_trace_id: traceId,
      source,
      product_id: product?.bizId || "",
      strategy,
      enable_web_search: enableWebSearch,
      status: "stopped",
      duration_ms: elapsedSec * 1000,
    });
  }

  function handleFileUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadedFileName(file.name);
    // 演示读取：若为文本直接读内容，PDF/Word 提取结构化规格示例便于立刻体验效果
    if (/\.txt$/i.test(file.name)) {
      const reader = new FileReader();
      reader.onload = () => setUploadedText(String(reader.result || "").slice(0, 600));
      reader.readAsText(file);
    } else {
      setUploadedText(
        `公称规格：按 ${file.name.replace(/\.[^.]+$/, "")} 实测图纸；表面处理：环保镀锌 / 盐雾 72h；出厂检验：附材质化验单与尺寸全检记录`,
      );
    }
    event.target.value = "";
  }

  function commitVersionList(next, activeId) {
    versionsRef.current = next;
    setVersions(next);
    setActiveVersionId(activeId);
    setVersionAligned(true);
  }

  function commitGeneratedVersion(html, summary) {
    const original = {
      id: "v0",
      label: "V0",
      html: existingHtml,
      summary: existingSummary,
      title: productName,
      kind: "original",
      instruction: "客户原文",
    };
    const generated = {
      id: `v-${Date.now()}-1`,
      label: "V1",
      html,
      summary,
      title: productName,
      kind: "generate",
      instruction: "初次生成",
    };
    commitVersionList([original, generated], generated.id);
  }

  function appendAiRevision(html, summary, instruction) {
    const prev = versionsRef.current;
    const aiCount = prev.filter((item) => item.kind !== "original").length;
    const item = {
      id: `v-${Date.now()}-${prev.length}`,
      label: aiCount <= 1 ? "V1.1" : `V1.${aiCount}`,
      html,
      summary,
      title: draftTitle,
      kind: "refine",
      instruction,
    };
    commitVersionList([...prev, item], item.id);
    return item;
  }

  function markManualDrift() {
    if (versionsRef.current.length) setVersionAligned(false);
  }

  function switchVersion(version) {
    if (!version) return;
    setActiveVersionId(version.id);
    setVersionAligned(true);
    if (version.kind === "original") {
      setViewMode("result");
      setStatusNotice("已载入 V0 · 客户原文。原文只读。");
      return;
    }
    if (version.title) setDraftTitle(version.title);
    setDraftSummary(version.summary);
    syncEditorHtml(version.html, version.summary);
    setStatusNotice(`已载入 ${version.label} · ${version.instruction}。手动修改不会另存为新版本。`);
  }

  function fillRefineInput(instruction) {
    const text = String(instruction || "").trim();
    if (!text) return;
    setRefineInput((prev) => {
      const current = prev.trim();
      if (!current) return text;
      if (current.split(/[；;]/).map((part) => part.trim()).includes(text)) return prev;
      return `${current}；${text}`;
    });
    window.setTimeout(() => refineInputRef.current?.focus(), 0);
  }

  function handleEditorInput() {
    if (activeVersionId === "v0") return;
    if (!editorRef.current) return;
    const html = editorRef.current.innerHTML;
    currentHtmlRef.current = html;
    setManualEdited(true);
    markManualDrift();
    setPlaceholderCount(countPlaceholders(html, draftSummary));
  }

  function handleTitleChange(nextValue) {
    setDraftTitle(nextValue);
    setManualEdited(true);
  }

  function handleSummaryChange(nextValue) {
    setDraftSummary(nextValue);
    setManualEdited(true);
    markManualDrift();
    setPlaceholderCount(countPlaceholders(currentHtmlRef.current, nextValue));
  }

  function execRichCmd(command, value = null) {
    if (!editorRef.current) return;
    editorRef.current.focus();
    document.execCommand(command, false, value);
    handleEditorInput();
  }

  // 点击正文内黄色高亮占位符芯片，直接内联填空替换
  function handleEditorClick(event) {
    const chip = event.target.closest?.("[data-pdp-placeholder='1'], .pdp-placeholder-chip");
    if (!chip || !editorRef.current) return;
    event.preventDefault();
    const chips = Array.from(
      editorRef.current.querySelectorAll("[data-pdp-placeholder='1'], .pdp-placeholder-chip"),
    );
    const nodeIndex = chips.indexOf(chip);
    const label = chip.getAttribute("data-placeholder-label") || chip.textContent?.replace(/^【请补充：|】$/g, "") || "参数";
    setFillingChip({ label, value: "", nodeIndex });
  }

  function confirmFillChip() {
    if (!fillingChip || !editorRef.current) return;
    const val = fillingChip.value.trim();
    if (!val) return;
    const chips = Array.from(
      editorRef.current.querySelectorAll("[data-pdp-placeholder='1'], .pdp-placeholder-chip"),
    );
    const target = chips[fillingChip.nodeIndex] || chips[0];
    if (target) {
      // 推入撤销栈，便于回退
      setHistory((prev) => [
        ...prev.slice(-8),
        { html: currentHtmlRef.current, summary: draftSummary, label: `填写「${fillingChip.label}」前` },
      ]);
      target.replaceWith(document.createTextNode(val));
      const nextHtml = editorRef.current.innerHTML;
      currentHtmlRef.current = nextHtml;
      setManualEdited(true);
      markManualDrift();
      setPlaceholderFilledCount((c) => c + 1);
      setPlaceholderCount(countPlaceholders(nextHtml, draftSummary));
      setStatusNotice(`已补充「${fillingChip.label}」，黄色占位高亮已清除。`);
    }
    setFillingChip(null);
  }

  function locateNextPlaceholder() {
    if (!editorRef.current) return;
    const chips = Array.from(
      editorRef.current.querySelectorAll("[data-pdp-placeholder='1'], .pdp-placeholder-chip"),
    );
    if (!chips.length) return;
    const idx = focusCursorRef.current % chips.length;
    focusCursorRef.current += 1;
    const target = chips[idx];
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    target.classList.add("is-focus-pulse");
    window.setTimeout(() => target.classList.remove("is-focus-pulse"), 1400);
  }

  // 底部整稿对话微调（传入当前最新手改 HTML + 摘要，保留撤销上一版）
  function triggerGlobalRefine(instructionText, refineType = "custom_input") {
    const cmd = String(instructionText || "").trim();
    if (!cmd || refineBusy || phase !== "ready" || activeVersionId === "v0") return;
    setRefineBusy(true);
    const prevHtml = editorRef.current?.innerHTML ?? currentHtmlRef.current;
    const prevSummary = draftSummary;
    const nextRound = refineRounds + 1;

    trackPdpEvent("pdp_ai_global_refine", {
      optimize_trace_id: traceId,
      source,
      product_id: product?.bizId || "",
      refine_type: refineType,
      round_index: nextRound,
    });

    window.setTimeout(() => {
      setHistory((prev) => [
        ...prev.slice(-8),
        { html: prevHtml, summary: prevSummary, label: `整稿微调 #${nextRound} 前` },
      ]);
      const refined = refineWholeDraft({
        currentHtml: prevHtml,
        currentSummary: prevSummary,
        instruction: cmd,
        productName,
      });
      setDraftSummary(refined.summary);
      syncEditorHtml(refined.html, refined.summary);
      const saved = appendAiRevision(refined.html, refined.summary, cmd);
      setRefineRounds(nextRound);
      setRefineInput("");
      setRefineBusy(false);
      setStatusNotice(`已保存 ${saved.label} · ${cmd}。${refined.note}`);
    }, 520);
  }

  function handleUndoVersion() {
    if (!history.length) return;
    const last = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));
    setDraftSummary(last.summary);
    syncEditorHtml(last.html, last.summary);
    const matched = versionsRef.current.find((item) => item.html === last.html && item.summary === last.summary);
    if (matched) {
      setActiveVersionId(matched.id);
      setVersionAligned(true);
    } else {
      setVersionAligned(false);
    }
    setStatusNotice(`已恢复到「${last.label}」。该步骤若是手改，不会写入版本列表。`);
  }

  // 步骤 1：点击【应用到编辑页】→ 先拦截未填占位符，再剥离预览样式，再按原内容是否存在决定是否弹覆盖确认
  function handleRequestApply() {
    const latestHtml = editorRef.current?.innerHTML ?? currentHtmlRef.current;
    const remaining = countPlaceholders(latestHtml, draftSummary);
    if (remaining > 0) {
      setPlaceholderCount(remaining);
      setInterceptOpen(true);
      return;
    }
    proceedCleanAndConfirm({ stripUnfilledPlaceholders: false });
  }

  function proceedCleanAndConfirm({ stripUnfilledPlaceholders }) {
    const latestHtml = editorRef.current?.innerHTML ?? currentHtmlRef.current;
    const cleaned = stripPreviewMarkup(latestHtml, draftSummary, {
      stripUnfilledPlaceholders,
    });

    if (hasExistingContent) {
      setOverwriteConfirm({
        cleanHtml: cleaned.html,
        cleanSummary: cleaned.summary,
      });
      return;
    }

    finalizeApply(cleaned.html, cleaned.summary);
  }

  function finalizeApply(cleanHtml, cleanSummary) {
    const nextTitle = draftTitle.trim() || productName;
    const wasModified =
      manualEdited ||
      refineRounds > 0 ||
      nextTitle !== (product?.title || "") ||
      Boolean(initialSnapshot && (cleanSummary !== initialSnapshot.summary || cleanHtml !== initialSnapshot.html));

    trackPdpEvent("pdp_ai_apply_to_editor", {
      optimize_trace_id: traceId,
      source,
      product_id: product?.bizId || "",
      strategy,
      enable_web_search: enableWebSearch,
      had_existing_content: hasExistingContent,
      manual_edited: manualEdited,
      refine_rounds: refineRounds,
      placeholder_filled_count: placeholderFilledCount,
    });

    setOverwriteConfirm(null);
    onApply?.({
      title: draftTitle.trim() || productName,
      summary: cleanSummary,
      contentHtml: cleanHtml,
      traceId,
      source,
      strategy,
      wasModified,
      aiReadyContext: payloadError ? null : aiReadyContext,
    });
  }

  function handleAttemptClose() {
    if (phase === "generating") {
      stopGenerate();
      return;
    }
    if (phase === "ready") {
      setCloseConfirmOpen(true);
      return;
    }
    onClose?.();
  }

  function confirmAbandonClose() {
    trackPdpEvent("pdp_ai_modal_abandon", {
      optimize_trace_id: traceId,
      source,
      product_id: product?.bizId || "",
      had_manual_edit: manualEdited,
    });
    setCloseConfirmOpen(false);
    onClose?.();
  }

  if (!open) return null;

  const isViewingV0 = activeVersionId === "v0";
  const liveHtml = currentHtmlRef.current;
  const steps = buildSteps(enableWebSearch);
  const qualifiedCount = draftMeta?.keptQualifiedModules?.length || 0;
  const sourcePreview = [extraText.replace(/\s+/g, " ").trim(), uploadedFileName].filter(Boolean).join(" · ");
  const suppliedCount = aiReadyContext?.supplied ? Object.keys(aiReadyContext.supplied).length : 0;
  const modalSize = phase === "ready" ? "is-wide" : phase === "generating" ? "is-narrow" : "is-form";

  return (
    <div className="pdp-modal-backdrop" role="dialog" aria-modal="true" aria-label="AI优化详情">
      <div className={`pdp-modal ${modalSize}`} onClick={(e) => e.stopPropagation()}>
        <header className="pdp-modal-head">
          <div className="pdp-head-left">
            {phase === "ready" ? (
              <button type="button" className="pdp-back-btn" onClick={() => setPhase("idle")}>
                返回修改并重新生成
              </button>
            ) : (
              <AiSpark />
            )}
            <h2 className="pdp-head-title">{phase === "ready" ? "详情预览" : "AI优化详情"}</h2>
            {phase === "ready" && versions.length > 0 && (
              <div className="pdp-version-list" role="tablist" aria-label="版本">
                {versions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={versionAligned && item.id === activeVersionId}
                    className={`pdp-version-chip${versionAligned && item.id === activeVersionId ? " is-on" : ""}`}
                    title={`${item.label} · ${item.instruction}`}
                    onClick={() => switchVersion(item)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
            {phase === "ready" && !versionAligned && <span className="pdp-version-hint">手改未记版本</span>}
            {phase !== "ready" && source === "ai_ready_optimize" && !payloadError && (
              <span className="pdp-source-tag">AI Ready</span>
            )}
            {phase !== "ready" && (
              <span className="pdp-head-product" title={productName}>
                {productName}
              </span>
            )}
          </div>

          <div className="pdp-head-right">
            {phase === "ready" && (
              <>
                <div className="pdp-seg" role="group" aria-label="结果查看">
                  <button
                    type="button"
                    className={viewMode === "result" ? "is-on" : ""}
                    onClick={() => setViewMode("result")}
                  >
                    优化后
                  </button>
                  <button
                    type="button"
                    className={viewMode === "compare" ? "is-on" : ""}
                    onClick={() => setViewMode("compare")}
                  >
                    原文对照
                  </button>
                </div>
                {viewMode !== "compare" && (
                  <div className="pdp-seg" role="group" aria-label="预览视口">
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
                {history.length > 0 && (
                  <button type="button" className="pdp-btn is-sm" onClick={handleUndoVersion}>
                    撤销
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              className="pdp-icon-close"
              aria-label="关闭弹窗"
              onClick={handleAttemptClose}
            >
              ×
            </button>
          </div>
        </header>

        <div className="pdp-modal-body">
          {phase === "idle" && (
            <div className="pdp-form-body">
              <div className="pdp-form-stack">
                {payloadError && (
                  <div className="pdp-banner is-error" style={{ margin: 0 }}>
                    <span>AI Ready 资料没有载入</span>
                    <button
                      type="button"
                      className="pdp-btn is-sm"
                      onClick={() => {
                        setPayloadError(false);
                        setStatusNotice("已重新拉取 AI Ready 诊断清单与补充资料。");
                      }}
                    >
                      重试
                    </button>
                  </div>
                )}

                <div className="pdp-stat-strip">
                  <div className="pdp-stat-cell">
                    <span>正文字数</span>
                    <strong>{detailRichTextLength(existingHtml)} 字</strong>
                  </div>
                  <div className="pdp-stat-cell">
                    <span>详情图片</span>
                    <strong>{existingImages.length} 张</strong>
                  </div>
                  <div className="pdp-stat-cell">
                    <span>分类</span>
                    <strong>{categoryName || "未分类"}</strong>
                  </div>
                  {suppliedCount > 0 && (
                    <div className="pdp-stat-cell">
                      <span>已带资料</span>
                      <strong>{suppliedCount} 项</strong>
                    </div>
                  )}
                </div>

                <div className="pdp-field">
                  <div className="pdp-label-row">
                    <span className="pdp-label">补充资料</span>
                    {materialOpen ? (
                      <button type="button" className="pdp-link-btn" onClick={() => setMaterialOpen(false)}>
                        收起
                      </button>
                    ) : (
                      <span className="pdp-opt">选填</span>
                    )}
                  </div>
                  {materialOpen ? (
                    <div className="pdp-source-box">
                      <textarea
                        id="pdp-extra-input"
                        className="pdp-textarea"
                        placeholder="如有额外信息请补充，比如规格参数、应用场景、认证资质、交付与售后"
                        value={extraText}
                        onChange={(e) => setExtraText(e.target.value)}
                      />
                      <div className="pdp-source-actions">
                        {uploadedFileName ? (
                          <span className="pdp-file-name" title={uploadedFileName}>
                            {uploadedFileName}
                            <button
                              type="button"
                              aria-label="移除文档"
                              onClick={() => {
                                setUploadedFileName("");
                                setUploadedText("");
                              }}
                            >
                              ×
                            </button>
                          </span>
                        ) : (
                          <label className="pdp-link-btn">
                            上传规格书
                            <input type="file" accept=".pdf,.doc,.docx,.txt" onChange={handleFileUpload} />
                          </label>
                        )}
                      </div>
                    </div>
                  ) : (
                    <button type="button" className="pdp-source-slot" onClick={() => setMaterialOpen(true)}>
                      {sourcePreview ? (
                        <span className="pdp-source-preview">{sourcePreview}</span>
                      ) : (
                        <span className="pdp-source-empty">+ 粘贴或导入</span>
                      )}
                    </button>
                  )}
                </div>

                <div className="pdp-field">
                  <div className="pdp-label-row">
                    <span className="pdp-label" id="pdp-strategy-label">
                      缺资料时
                    </span>
                    <div className="pdp-mode-switch" role="radiogroup" aria-labelledby="pdp-strategy-label">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={strategy === "honest_placeholder"}
                        className={strategy === "honest_placeholder" ? "is-on" : ""}
                        onClick={() => setStrategy("honest_placeholder")}
                      >
                        留白待补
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
                      <div className="pdp-label-row is-tip">
                        <span className="pdp-label-with-tip">
                          <span className="pdp-label">联网搜索</span>
                          <span className="pdp-tip-mark" aria-hidden="true">?</span>
                        </span>
                        <span className="pdp-tip-bubble" role="tooltip">
                          按产品名与型号联网查找同类或相同产品，提炼行业必填参数维度、公共工作原理、执行标准与采购选型 FAQ 辅助成稿。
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

          {phase !== "idle" && (
          <main className="pdp-work-pane">
            {phase === "generating" && (
              <div className="pdp-loading-state">
                <div className="pdp-gen-title">正在生成详情</div>
                <div className="pdp-gen-time">{elapsedSec}s</div>
                <div className="pdp-step-list">
                  {steps.map((step, idx) => (
                    <div
                      key={step}
                      className={`pdp-step-row${idx < stepIndex ? " is-done" : idx === stepIndex ? " is-active" : ""}`}
                    >
                      <span className="pdp-step-dot" />
                      <span>{step}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Ready */}
            {phase === "ready" && (
              <>
                <div className="pdp-status-strip">
                  <div className="pdp-status-tags">
                    <span className="pdp-mini-pill">
                      {strategy === "honest_placeholder" ? "留白待补" : "先写通用"}
                    </span>
                    {qualifiedCount > 0 && (
                      <span className="pdp-mini-pill is-blue">
                        AI Ready {qualifiedCount} 个合格模块保持原样
                      </span>
                    )}
                  </div>
                </div>

                {/* 占位符汇总条（诚实留白模式下存在未填占位符时醒目提示） */}
                {placeholderCount > 0 && (
                  <div className="pdp-banner is-amber">
                    <span>
                      <strong>{placeholderCount} 处待补充</strong>
                    </span>
                    <button type="button" className="pdp-btn is-sm" onClick={locateNextPlaceholder}>
                      定位下一处
                    </button>
                  </div>
                )}

                {draftMeta?.webSearchFallback && (
                  <div className="pdp-banner is-amber">
                    <span>联网搜索超时，已按已有资料写作。</span>
                  </div>
                )}

                {statusNotice && (
                  <div className="pdp-banner is-blue">
                    <span>{statusNotice}</span>
                    <button type="button" className="pdp-link-btn" onClick={() => setStatusNotice("")}>
                      知道了
                    </button>
                  </div>
                )}

                <div className={`pdp-canvas-scroll${phonePreview && viewMode !== "compare" ? " is-phone" : ""}`}>
                  {viewMode === "compare" ? (
                    <div className="pdp-compare-grid">
                      <div className="pdp-compare-col">
                        <div className="pdp-compare-head">优化前原文</div>
                        <div className="pdp-compare-label">产品名称</div>
                        <div className="pdp-compare-value">{productName || "—"}</div>
                        <div className="pdp-compare-label">产品概述</div>
                        <div className="pdp-compare-value">{existingSummary || "—"}</div>
                        <div className="pdp-compare-label">产品详情</div>
                        <div
                          className="pdp-compare-html"
                          dangerouslySetInnerHTML={{ __html: existingHtml || "<p>—</p>" }}
                        />
                      </div>
                      <div className="pdp-compare-col is-ai">
                        <div className="pdp-compare-head is-ai">优化后</div>
                        <div className="pdp-compare-label">产品名称</div>
                        <div className="pdp-compare-value">{draftTitle || "—"}</div>
                        <div className="pdp-compare-label">产品概述</div>
                        <div className="pdp-compare-value">{draftSummary || "—"}</div>
                        <div className="pdp-compare-label">产品详情</div>
                        <div
                          className="pdp-compare-html"
                          dangerouslySetInnerHTML={{ __html: liveHtml || "<p>—</p>" }}
                        />
                      </div>
                    </div>
                  ) : (
                  <div className="pdp-canvas-inner">
                  {isViewingV0 ? (
                    <>
                      <section className="pdp-summary-card">
                        <div className="pdp-summary-head"><strong>产品名称</strong></div>
                        <input className="pdp-input" value={productName} readOnly />
                      </section>
                      <section className="pdp-summary-card">
                        <div className="pdp-summary-head"><strong>产品概述</strong></div>
                        <textarea value={existingSummary} readOnly />
                      </section>
                      <section className="pdp-rich-card">
                        <div className="pdp-rich-toolbar"><strong>产品详情</strong></div>
                        <div className="pdp-compare-html" dangerouslySetInnerHTML={{ __html: existingHtml || "<p>—</p>" }} />
                      </section>
                    </>
                  ) : (
                  <>
                  <section className="pdp-summary-card">
                    <div className="pdp-summary-head">
                      <strong>产品名称</strong>
                    </div>
                    <input
                      className="pdp-input"
                      value={draftTitle}
                      onChange={(e) => handleTitleChange(e.target.value)}
                    />
                  </section>

                  <section className="pdp-summary-card">
                    <div className="pdp-summary-head">
                      <strong>产品概述</strong>
                    </div>
                    <textarea
                      value={draftSummary}
                      onChange={(e) => handleSummaryChange(e.target.value)}
                    />
                  </section>

                  <section className="pdp-rich-card">
                    <div className="pdp-rich-toolbar">
                      <strong>产品详情</strong>
                      <div className="pdp-tool-group" role="toolbar" aria-label="富文本快捷编辑">
                        <button type="button" className="pdp-tool-btn" onClick={() => execRichCmd("bold")} title="加粗">
                          B
                        </button>
                        <button type="button" className="pdp-tool-btn" onClick={() => execRichCmd("italic")} title="斜体">
                          <em>I</em>
                        </button>
                        <button
                          type="button"
                          className="pdp-tool-btn"
                          onClick={() => execRichCmd("formatBlock", "H2")}
                          title="小标题"
                        >
                          H2
                        </button>
                        <button
                          type="button"
                          className="pdp-tool-btn"
                          onClick={() => execRichCmd("insertUnorderedList")}
                          title="无序列表"
                        >
                          • 列表
                        </button>
                        <button
                          type="button"
                          className="pdp-tool-btn"
                          onClick={() => execRichCmd("insertOrderedList")}
                          title="有序列表"
                        >
                          1. 步骤
                        </button>
                        <button
                          type="button"
                          className="pdp-tool-btn"
                          onClick={() => execRichCmd("removeFormat")}
                          title="清除格式"
                        >
                          清除格式
                        </button>
                      </div>
                    </div>

                    <div
                      ref={editorRef}
                      className="pdp-editable-body"
                      contentEditable
                      suppressContentEditableWarning
                      onInput={handleEditorInput}
                      onClick={handleEditorClick}
                    />
                  </section>
                  </>
                  )}
                  </div>
                  )}
                </div>

                <div className="pdp-refine-bar">
                  <div className="pdp-quick-row">
                    <span className="pdp-quick-label">微调</span>
                    {QUICK_REFINES.map((item) => {
                      const picked = refineInput.split(/[；;]/).map((part) => part.trim()).includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          className={`pdp-quick-chip${picked ? " is-on" : ""}`}
                          disabled={refineBusy || isViewingV0}
                          onClick={() => fillRefineInput(item)}
                        >
                          {item}
                        </button>
                      );
                    })}
                  </div>
                  <div className="pdp-refine-input-row">
                    <input
                      ref={refineInputRef}
                      value={refineInput}
                      disabled={refineBusy || isViewingV0}
                      placeholder={isViewingV0 ? "正在看原文，切回优化后再微调" : "输入微调要求"}
                      onChange={(e) => setRefineInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") triggerGlobalRefine(refineInput, "custom_input");
                      }}
                    />
                    <button
                      type="button"
                      className="pdp-btn"
                      disabled={refineBusy || isViewingV0 || !refineInput.trim()}
                      onClick={() => triggerGlobalRefine(refineInput, "custom_input")}
                    >
                      {refineBusy ? "微调中…" : "微调"}
                    </button>
                  </div>
                </div>
              </>
            )}
          </main>
          )}
        </div>

        {/* Footer */}
        <footer className="pdp-modal-foot">
          <div className="pdp-foot-note">
            <div
              className="pdp-suite-bar"
              title="产品详情生成、FAQ生成与客户案例生成共享同一套知识画像与 AI 内容生成能力"
            >
              <span className="pdp-fixed-dots" aria-hidden="true">
                <i />
                <i />
              </span>
              <span className="pdp-suite-label">AI 内容生成</span>
              <span className="pdp-suite-sep">·</span>
              <span className="pdp-suite-item is-current">产品详情</span>
              <span className="pdp-suite-sep">/</span>
              <span className="pdp-suite-item">FAQ</span>
              <span className="pdp-suite-sep">/</span>
              <span className="pdp-suite-item">客户案例</span>
            </div>
            <button
              type="button"
              className="pdp-link-btn"
              onClick={() => setTelemetryOpen((v) => !v)}
            >
              埋点 ({telemetryRows.length})
            </button>
          </div>
          <div className="pdp-foot-actions">
            {phase === "generating" ? (
              <button type="button" className="pdp-btn is-danger-outline" onClick={stopGenerate}>
                停止
              </button>
            ) : (
              <>
                <button type="button" className="pdp-btn" onClick={handleAttemptClose}>
                  取消
                </button>
                {phase === "ready" ? (
                  <button
                    type="button"
                    className="pdp-btn is-primary"
                    disabled={refineBusy}
                    onClick={handleRequestApply}
                  >
                    应用到编辑页
                  </button>
                ) : (
                  <button
                    type="button"
                    className="pdp-btn is-primary"
                    disabled={payloadError}
                    onClick={() => runGenerate(draftMeta ? "retry" : "manual")}
                  >
                    {draftMeta ? "重新生成" : "生成详情预览"}
                  </button>
                )}
              </>
            )}
          </div>

          {telemetryOpen && (
            <div className="pdp-telemetry-pop">
              <div className="pdp-telemetry-head">
                <span>神策埋点实时记录（trace_id 贯通）</span>
                <button type="button" className="pdp-link-btn" onClick={() => setTelemetryOpen(false)}>
                  收起
                </button>
              </div>
              <div className="pdp-telemetry-list">
                {telemetryRows.length === 0 ? (
                  <div className="pdp-layer-meta">暂无上报事件</div>
                ) : (
                  telemetryRows.slice(0, 12).map((row) => (
                    <div key={row.id} className="pdp-telemetry-item">
                      <div>
                        <code>{row.event}</code> · <span>{row.ts}</span>
                      </div>
                      <div style={{ color: "var(--pdp-ink-meta)", marginTop: 2, wordBreak: "break-all" }}>
                        {JSON.stringify(row.props)}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </footer>
      </div>

      {/* 子弹窗 1：点击黄色占位符快捷填空 */}
      {fillingChip && (
        <div className="pdp-submask" onClick={() => setFillingChip(null)}>
          <div className="pdp-subdialog" onClick={(e) => e.stopPropagation()}>
            <h3>补充参数：{fillingChip.label}</h3>
            <p>输入真实可核验的参数或说明，确认后将直接替换正文中的黄色占位符。</p>
            <input
              autoFocus
              className="pdp-input"
              style={{ height: 34, fontSize: 13 }}
              placeholder={`请输入「${fillingChip.label}」的实际内容`}
              value={fillingChip.value}
              onChange={(e) => setFillingChip((prev) => ({ ...prev, value: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === "Enter") confirmFillChip();
              }}
            />
            <div className="pdp-subdialog-actions">
              <button type="button" className="pdp-btn" onClick={() => setFillingChip(null)}>
                取消
              </button>
              <button
                type="button"
                className="pdp-btn is-primary"
                disabled={!fillingChip.value.trim()}
                onClick={confirmFillChip}
              >
                确认填入
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 子弹窗 2：未填占位符强制拦截 */}
      {interceptOpen && (
        <div className="pdp-submask" onClick={() => setInterceptOpen(false)}>
          <div className="pdp-subdialog" onClick={(e) => e.stopPropagation()}>
            <h3>检测到 {placeholderCount} 处待补充占位符未填写</h3>
            <p>
              未填写的 <code>【请补充：XX】</code> 占位文案严禁直接带入官网上线。请选择返回弹窗补充，或由系统自动剔除未填占位行后再填入编辑页。
            </p>
            <div className="pdp-subdialog-actions">
              <button
                type="button"
                className="pdp-btn"
                onClick={() => {
                  trackPdpEvent("pdp_ai_placeholder_intercept", {
                    optimize_trace_id: traceId,
                    source,
                    product_id: product?.bizId || "",
                    remaining_placeholder_count: placeholderCount,
                    user_choice: "strip_and_apply",
                  });
                  setInterceptOpen(false);
                  proceedCleanAndConfirm({ stripUnfilledPlaceholders: true });
                }}
              >
                忽略并自动剔除未填占位行后再填入
              </button>
              <button
                type="button"
                className="pdp-btn is-primary"
                onClick={() => {
                  trackPdpEvent("pdp_ai_placeholder_intercept", {
                    optimize_trace_id: traceId,
                    source,
                    product_id: product?.bizId || "",
                    remaining_placeholder_count: placeholderCount,
                    user_choice: "back_to_fill",
                  });
                  setInterceptOpen(false);
                  locateNextPlaceholder();
                }}
              >
                返回继续补充
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 子弹窗 3：原编辑页已有内容 → 覆盖二次确认（已去掉追加选项） */}
      {overwriteConfirm && (
        <div className="pdp-submask" onClick={() => setOverwriteConfirm(null)}>
          <div className="pdp-subdialog" onClick={(e) => e.stopPropagation()}>
            <h3>确认替换原编辑页内容？</h3>
            <p>
              将使用本次生成的<strong>产品名称</strong>、<strong>产品概述</strong>和<strong>产品详情</strong>替换原编辑页已有内容（
              {existingImages.length > 0 ? `原有 ${existingImages.length} 张图片已强制保留，` : ""}
              所有预览高亮标记已自动剥离）。
              <br />
              替换后<strong>不会自动发布上线</strong>，您仍可在编辑页核对后手动点击「发布」。
            </p>
            <div className="pdp-subdialog-actions">
              <button type="button" className="pdp-btn" onClick={() => setOverwriteConfirm(null)}>
                取消
              </button>
              <button
                type="button"
                className="pdp-btn is-primary"
                onClick={() => finalizeApply(overwriteConfirm.cleanHtml, overwriteConfirm.cleanSummary)}
              >
                确认覆盖填入
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 子弹窗 4：弹窗内有未应用成稿时的防误关确认 */}
      {closeConfirmOpen && (
        <div className="pdp-submask" onClick={() => setCloseConfirmOpen(false)}>
          <div className="pdp-subdialog" onClick={(e) => e.stopPropagation()}>
            <h3>当前优化内容尚未应用到编辑页</h3>
            <p>关闭弹窗后本次生成及手动修改的内容将会丢失，确认关闭吗？</p>
            <div className="pdp-subdialog-actions">
              <button type="button" className="pdp-btn" onClick={() => setCloseConfirmOpen(false)}>
                继续编辑
              </button>
              <button type="button" className="pdp-btn is-danger-outline" onClick={confirmAbandonClose}>
                确认放弃并关闭
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

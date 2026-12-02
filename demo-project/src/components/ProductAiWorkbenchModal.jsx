import { useEffect, useMemo, useRef, useState } from "react";
import {
  INDUSTRY_OPTIONS,
  countPlaceholders,
  extractExistingImages,
  generateProductDetail,
  refineWholeDraft,
  stripPreviewMarkup,
} from "../pdpGenerator";
import {
  SITE_PROFILE_ARCHIVE,
  createTraceId,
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
  const steps = [
    "读取 L1 单品资料、原有正文及图片并锁定原图",
    "注入 L2 网站画像档案与 L3 行业/SEO 规范",
  ];
  if (enableWebSearch) {
    steps.push("L4 外部联网检索同品类结构与高频 FAQ（超时上限 2 分钟）");
  }
  steps.push("生成摘要与结构化 HTML 正文并执行格式清洗");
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
  const [profileOpen, setProfileOpen] = useState(false);
  const [industry, setIndustry] = useState(
    () => aiReadyContext?.industry || product?.industry || (productName.includes("搅拌") ? "饲料加工机械" : productName.includes("螺栓") || productName.includes("螺母") ? "紧固件" : "通用工业品"),
  );
  const [keywords, setKeywords] = useState("");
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
  const versionsRef = useRef([]);
  const currentHtmlRef = useRef("");
  const timersRef = useRef([]);
  const clockRef = useRef(0);
  const focusCursorRef = useRef(0);
  const autoTriggeredRef = useRef(false);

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
    setIndustry(
      aiReadyContext?.industry ||
        product?.industry ||
        (productName.includes("搅拌")
          ? "饲料加工机械"
          : productName.includes("螺栓") || productName.includes("螺母")
            ? "紧固件"
            : "通用工业品"),
    );
    setStrategy("honest_placeholder");
    setPhase("idle");
    setDraftMeta(null);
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
    autoTriggeredRef.current = false;

    trackPdpEvent("pdp_ai_modal_open", {
      source,
      product_id: product?.bizId || "",
      has_existing_content: hasExistingContent,
      has_ai_ready_payload: Boolean(aiReadyContext && !aiReadyContext.payloadError),
    });

    return () => clearRunTimers();
  }, [open, product?.bizId, source, aiReadyContext]);

  // AI Ready 入口透传正常时，按 PRD 自动触发首轮生成（默认策略 A 诚实留白）
  useEffect(() => {
    if (!open) return;
    if (source === "ai_ready_optimize" && aiReadyContext && !payloadError && !autoTriggeredRef.current) {
      autoTriggeredRef.current = true;
      runGenerate("auto", { strategyOverride: "honest_placeholder" });
    }
  }, [open, source, aiReadyContext, payloadError]);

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
          industryName: industry,
          existingSummary,
          existingHtml,
          extraText,
          uploadedFileName,
          uploadedText,
          siteProfileFields: profileFields,
          keywords,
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
    const item = {
      id: `v-${Date.now()}-0`,
      label: "V1",
      html,
      summary,
      kind: "generate",
      instruction: "初次生成",
    };
    commitVersionList([item], item.id);
  }

  function appendAiRevision(html, summary, instruction) {
    const prev = versionsRef.current;
    const item = {
      id: `v-${Date.now()}-${prev.length}`,
      label: prev.length === 0 ? "V1" : `V1.${prev.length}`,
      html,
      summary,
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
    setDraftSummary(version.summary);
    syncEditorHtml(version.html, version.summary);
    setStatusNotice(`已载入 ${version.label} · ${version.instruction}。手动修改不会另存为新版本。`);
  }

  function handleEditorInput() {
    if (!editorRef.current) return;
    const html = editorRef.current.innerHTML;
    currentHtmlRef.current = html;
    setManualEdited(true);
    markManualDrift();
    setPlaceholderCount(countPlaceholders(html, draftSummary));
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
    if (!cmd || refineBusy || phase !== "ready") return;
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
    const wasModified =
      manualEdited ||
      refineRounds > 0 ||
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

  const steps = buildSteps(enableWebSearch);
  const qualifiedCount = draftMeta?.keptQualifiedModules?.length || 0;

  return (
    <div className="pdp-modal-backdrop" role="dialog" aria-modal="true" aria-label="AI 产品详情工作台">
      <div className="pdp-modal" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <header className="pdp-modal-head">
          <div className="pdp-head-left">
            <span className="pdp-ink-dots" aria-hidden>
              <i />
              <i />
            </span>
            <h2 className="pdp-head-title">AI 产品详情工作台</h2>
            <span className="pdp-source-tag">
              {source === "ai_ready_optimize" ? "AI Ready 诊断透传" : "产品编辑页发起"}
            </span>
            <span className="pdp-head-product" title={productName}>
              当前产品：<strong>{productName}</strong>
            </span>
            <span className="pdp-head-rule-hint">标题保持不变 · 仅优化摘要与正文</span>
          </div>

          <div className="pdp-head-right">
            {phase === "ready" && (
              <button
                type="button"
                className="pdp-btn is-sm"
                disabled={!history.length}
                onClick={handleUndoVersion}
                title="恢复至上一次修改或整稿微调前的版本"
              >
                撤销上一版{history.length ? ` (${history.length})` : ""}
              </button>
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

        {/* Body */}
        <div className="pdp-modal-body">
          {/* Left: L1-L4 Input & Strategy Config */}
          <aside className="pdp-config-pane" aria-label="多源参考资料与策略配置">
            <div className="pdp-config-scroll">
              {/* L1 单品核心资料 */}
              <section className={`pdp-layer-card${aiReadyContext && !payloadError ? " is-trace" : ""}`}>
                <div className="pdp-layer-head">
                  <div className="pdp-layer-title">
                    <span className="pdp-layer-code">L1</span>
                    单品核心资料
                  </div>
                  <span className="pdp-layer-meta">最高事实锚点</span>
                </div>

                <div className="pdp-kv-row">
                  <span className="pdp-mini-pill">分类：{categoryName || "未分类"}</span>
                  <span className="pdp-mini-pill">
                    原正文：{hasExistingContent ? "已读取" : "空白"}
                  </span>
                  {existingImages.length > 0 && (
                    <span className="pdp-mini-pill is-blue">
                      原图 {existingImages.length} 张 · 强制保留
                    </span>
                  )}
                </div>

                {/* AI Ready 透传块 */}
                {source === "ai_ready_optimize" && aiReadyContext && !payloadError && (
                  <div
                    style={{
                      padding: "8px 9px",
                      borderRadius: 4,
                      background: "#ffffff",
                      border: "1px solid var(--pdp-trace-line)",
                      marginBottom: 8,
                      fontSize: 11,
                      color: "var(--pdp-ink-soft)",
                    }}
                  >
                    <div style={{ fontWeight: 600, color: "var(--pdp-stamp-ink)", marginBottom: 4 }}>
                      已透传 AI Ready 诊断与补充资料
                    </div>
                    <div>
                      锁定行业：<strong>{aiReadyContext.industry}</strong> · 合格保留{" "}
                      <strong>
                        {(aiReadyContext.modules || []).filter((m) => m.status === "pass").length}
                      </strong>{" "}
                      项 · 待优化{" "}
                      <strong>
                        {(aiReadyContext.modules || []).filter((m) => m.status !== "pass").length}
                      </strong>{" "}
                      项
                    </div>
                    {Object.entries(aiReadyContext.supplied || {}).map(([modKey, ev]) => (
                      <div key={modKey} style={{ marginTop: 4, color: "var(--pdp-ink)" }}>
                        • 补充资料（{modKey === "spec" ? "规格参数" : modKey === "service" ? "售后服务" : "包装物流"}）：
                        {ev.text || ev.fileName}
                      </div>
                    ))}
                  </div>
                )}

                <label className="pdp-field-label" htmlFor="pdp-extra-input">
                  补充卖点 / 原始参数文本（可选）
                </label>
                <textarea
                  id="pdp-extra-input"
                  className="pdp-textarea"
                  placeholder="粘贴产品参数、材质、工况卖点，例如：材质：304不锈钢；强度等级：8.8级；盐雾测试：72小时"
                  value={extraText}
                  onChange={(e) => setExtraText(e.target.value)}
                />

                {uploadedFileName ? (
                  <div className="pdp-file-chip">
                    <span title={uploadedFileName}>已解析文档：{uploadedFileName}</span>
                    <button
                      type="button"
                      className="pdp-link-btn"
                      onClick={() => {
                        setUploadedFileName("");
                        setUploadedText("");
                      }}
                    >
                      移除
                    </button>
                  </div>
                ) : (
                  <div className="pdp-upload-row">
                    <label className="pdp-upload-label">
                      <span>+ 上传规格书 / 手册（PDF / Word / TXT）</span>
                      <input type="file" accept=".pdf,.doc,.docx,.txt" onChange={handleFileUpload} />
                    </label>
                  </div>
                )}
              </section>

              {/* L2 网站画像档案（现网 6 项） */}
              <section className="pdp-layer-card">
                <div className="pdp-layer-head">
                  <div className="pdp-layer-title">
                    <span className="pdp-layer-code">L2</span>
                    网站画像档案
                  </div>
                  <button
                    type="button"
                    className="pdp-link-btn"
                    onClick={() => setProfileOpen((v) => !v)}
                  >
                    {profileOpen ? "收起详情" : `已启用 ${activeProfileCount}/6`}
                  </button>
                </div>

                <div className="pdp-profile-grid">
                  {profileFields.map((item) => (
                    <label
                      key={item.key}
                      className={`pdp-profile-toggle${item.enabled ? " is-on" : ""}`}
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

                {activeProfileCount === 0 && (
                  <p className="pdp-helper-text">
                    当前未启用企业背书项，完善网站画像档案可自动丰富企业实力与客户案例。
                  </p>
                )}

                {profileOpen && (
                  <div className="pdp-profile-detail">
                    {profileFields.map((item) => (
                      <div key={item.key} className="pdp-profile-item">
                        <strong>{item.label}：</strong>
                        {item.value}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* L3 行业与 SEO/GEO 规范 */}
              <section className="pdp-layer-card">
                <div className="pdp-layer-head">
                  <div className="pdp-layer-title">
                    <span className="pdp-layer-code">L3</span>
                    行业与 SEO/GEO 规范
                  </div>
                  <span className="pdp-layer-meta">
                    {source === "ai_ready_optimize" && aiReadyContext?.industry ? "已锁定" : "15 项规范"}
                  </span>
                </div>

                <label className="pdp-field-label" htmlFor="pdp-industry-select">
                  行业内容规范
                </label>
                <select
                  id="pdp-industry-select"
                  className="pdp-select"
                  value={industry}
                  disabled={source === "ai_ready_optimize" && Boolean(aiReadyContext?.industry) && !payloadError}
                  onChange={(e) => setIndustry(e.target.value)}
                >
                  {INDUSTRY_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>

                <label className="pdp-field-label" htmlFor="pdp-keywords-input">
                  目标 SEO/GEO 核心关键词（选填）
                </label>
                <input
                  id="pdp-keywords-input"
                  className="pdp-input"
                  placeholder="例如：304不锈钢外六角螺栓, 钢结构锚固"
                  value={keywords}
                  onChange={(e) => setKeywords(e.target.value)}
                />
              </section>

              {/* L4 外部联网参考 */}
              <section className="pdp-layer-card">
                <div className="pdp-switch-row">
                  <div className="pdp-layer-title">
                    <span className="pdp-layer-code">L4</span>
                    外部联网参考（可选）
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={enableWebSearch}
                    className={`pdp-switch${enableWebSearch ? " is-on" : ""}`}
                    onClick={() => setEnableWebSearch((v) => !v)}
                  />
                </div>
                <p className={`pdp-helper-text${isZeroMaterial && !enableWebSearch ? " is-warn" : ""}`}>
                  {isZeroMaterial && !enableWebSearch
                    ? "当前单品无原详情且未上传资料，建议开启联网参考以补充同类应用场景与高频 FAQ。"
                    : "仅参考同行结构写法与采购 FAQ，严禁引入竞品参数或资质；抓取超时上限 2 分钟，超时自动降级。"}
                </p>
              </section>

              {/* 缺失信息处理策略 */}
              <section className="pdp-layer-card">
                <div className="pdp-layer-head">
                  <div className="pdp-layer-title">缺失信息处理策略</div>
                  <span className="pdp-layer-meta">必选</span>
                </div>
                <div className="pdp-strategy-list">
                  <label className={`pdp-strategy-option${strategy === "honest_placeholder" ? " is-on" : ""}`}>
                    <input
                      type="radio"
                      name="pdp-strategy"
                      checked={strategy === "honest_placeholder"}
                      onChange={() => setStrategy("honest_placeholder")}
                    />
                    <div>
                      <strong>诚实留白（默认 · 严谨型工业品）</strong>
                      <span>缺失参数打黄色【请补充】占位符，严禁编造具体数值或认证。</span>
                    </div>
                  </label>
                  <label className={`pdp-strategy-option${strategy === "general_draft" ? " is-on" : ""}`}>
                    <input
                      type="radio"
                      name="pdp-strategy"
                      checked={strategy === "general_draft"}
                      onChange={() => setStrategy("general_draft")}
                    />
                    <div>
                      <strong>写个通用的自己改（快速建站铺货）</strong>
                      <span>缺少单品资料时输出行业通用描述兜底，仍严禁编造假数值与假认证。</span>
                    </div>
                  </label>
                </div>
              </section>
            </div>

            <div className="pdp-config-foot">
              {phase === "generating" ? (
                <button type="button" className="pdp-btn is-danger-outline" onClick={stopGenerate}>
                  停止生成（已用时 {elapsedSec}s）
                </button>
              ) : (
                <button
                  type="button"
                  className="pdp-btn is-primary"
                  disabled={payloadError}
                  onClick={() => runGenerate(draftMeta ? "retry" : "manual")}
                >
                  {draftMeta ? "按当前配置重新生成" : "开始生成详情成稿"}
                </button>
              )}
            </div>
          </aside>

          {/* Right: Preview + Dual-mode Edit Workspace */}
          <main className="pdp-work-pane">
            {/* AI Ready 透传异常兜底强提示 */}
            {payloadError && (
              <div className="pdp-banner is-error">
                <span>未能加载 AI Ready 诊断清单与已补充资料，为避免误覆盖合格模块已暂停自动生成。</span>
                <button
                  type="button"
                  className="pdp-btn is-sm"
                  onClick={() => {
                    setPayloadError(false);
                    setStatusNotice("已重新拉取 AI Ready 诊断清单与补充资料。");
                  }}
                >
                  一键重试拉取
                </button>
              </div>
            )}

            {/* Idle */}
            {phase === "idle" && (
              <div className="pdp-empty-state">
                <div className="pdp-empty-box">
                  <h3>独立安全工作台 · 成稿审校后再回填</h3>
                  <p>
                    确认左侧参考资料与缺失处理策略后，点击左下角「开始生成详情成稿」。
                    <br />
                    生成结果支持<strong>直接手动编辑摘要与富文本</strong>、点击黄色占位符填空及底部整稿微调，<strong>绝不会自动发布上线</strong>。
                  </p>
                  {isZeroMaterial && (
                    <div className="pdp-banner is-amber" style={{ margin: "14px 0 0", textAlign: "left" }}>
                      当前单品仅有产品名称，建议上传规格书或开启左侧「L4 外部联网参考」以获得更贴合的选型与 FAQ 结构。
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Generating */}
            {phase === "generating" && (
              <div className="pdp-loading-state">
                <div style={{ fontSize: 15, fontWeight: 600, color: "var(--pdp-ink)" }}>
                  ProductDetail_Skill 正在生成摘要与结构化详情…
                </div>
                <div style={{ fontSize: 12, color: "var(--pdp-ink-meta)", marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
                  已耗时 {elapsedSec}s{enableWebSearch ? " · 联网检索超时上限 02:00（超时将自动降级）" : ""}
                </div>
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
                    <span className="pdp-mini-pill is-blue">
                      行业规范：{draftMeta?.industryName || industry}
                    </span>
                    <span className="pdp-mini-pill">
                      策略：{strategy === "honest_placeholder" ? "诚实留白" : "写个通用的自己改"}
                    </span>
                    {draftMeta?.keptImageCount > 0 && (
                      <span className="pdp-mini-pill is-blue">
                        已保留全部 {draftMeta.keptImageCount} 张原图
                        {draftMeta.optimizedAltCount > 0 ? ` · 补全 ${draftMeta.optimizedAltCount} 处图片说明` : ""}
                      </span>
                    )}
                    {qualifiedCount > 0 && (
                      <span className="pdp-mini-pill is-blue">
                        AI Ready {qualifiedCount} 个合格模块保持原样
                      </span>
                    )}
                  </div>
                  <span className="pdp-layer-meta">直接点击正文可手动改字 · 黄色项可点选填空</span>
                </div>

                {/* 占位符汇总条（诚实留白模式下存在未填占位符时醒目提示） */}
                {placeholderCount > 0 && (
                  <div className="pdp-banner is-amber">
                    <span>
                      <strong>当前有 {placeholderCount} 处参数待补充</strong>
                      （黄色高亮处点击可直接填写；应用到编辑页前将拦截未填占位符）
                    </span>
                    <button type="button" className="pdp-btn is-sm" onClick={locateNextPlaceholder}>
                      定位下一处
                    </button>
                  </div>
                )}

                {/* 零资料 / 通用兜底 / 联网降级 / 微调回执提示 */}
                {isZeroMaterial && !statusNotice && (
                  <div className="pdp-banner is-blue">
                    <span>
                      {strategy === "honest_placeholder"
                        ? "当前参考资料较少，建议上传规格书或直接点击正文黄色高亮处补充参数。"
                        : "当前单品资料较少，已为您生成行业通用版本，请核对并手动修改关键参数。"}
                    </span>
                  </div>
                )}

                  {draftMeta?.webSearchFallback && (
                    <div className="pdp-banner is-amber">
                      <span>外部联网参考超时（超过 2 分钟），已自动降级为基于站内及您提供的资料为您生成。</span>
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

                <div className="pdp-canvas-scroll">
                  {/* 摘要独立编辑区 */}
                  <section className="pdp-summary-card">
                    <div className="pdp-summary-head">
                      <strong>产品摘要（summary · 同步回填至编辑页「摘要描述」）</strong>
                      <span className="pdp-char-count">{draftSummary.length} 字（建议 80–120 字）</span>
                    </div>
                    <textarea
                      value={draftSummary}
                      onChange={(e) => handleSummaryChange(e.target.value)}
                      placeholder="优化后的产品搜索摘要，可直接编辑修改"
                    />
                  </section>

                  {/* 所见即所得轻富文本编辑区 */}
                  <section className="pdp-rich-card">
                    <div className="pdp-rich-toolbar">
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
                      <span className="pdp-layer-meta">
                        所见即所得编辑 · 预览高亮标记在回填时自动剥离
                      </span>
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
                </div>

                {/* 底部整稿对话微调条（不做单模块选中局部微调） */}
                <div className="pdp-refine-bar">
                  <div className="pdp-version-row">
                    <span className="pdp-quick-label">版本</span>
                    <div className="pdp-version-list" role="tablist" aria-label="AI 整稿版本">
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
                    <span className="pdp-version-hint">
                      {versionAligned ? "只记 AI 整稿，手改不记版本" : "当前手改未记入版本"}
                    </span>
                  </div>
                  <div className="pdp-quick-row">
                    <span className="pdp-quick-label">整稿快捷微调：</span>
                    {QUICK_REFINES.map((item) => (
                      <button
                        key={item}
                        type="button"
                        className="pdp-quick-chip"
                        disabled={refineBusy}
                        onClick={() => triggerGlobalRefine(item, "quick_action")}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                  <div className="pdp-refine-input-row">
                    <input
                      value={refineInput}
                      disabled={refineBusy}
                      placeholder="输入整稿微调指令（将承接上方最新编辑内容调整整篇，支持右上角撤销上一版）"
                      onChange={(e) => setRefineInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") triggerGlobalRefine(refineInput, "custom_input");
                      }}
                    />
                    <button
                      type="button"
                      className="pdp-btn"
                      disabled={refineBusy || !refineInput.trim()}
                      onClick={() => triggerGlobalRefine(refineInput, "custom_input")}
                    >
                      {refineBusy ? "微调中…" : "微调整稿"}
                    </button>
                  </div>
                </div>
              </>
            )}
          </main>
        </div>

        {/* Footer */}
        <footer className="pdp-modal-foot">
          <div className="pdp-foot-note">
            <span>产品详情无草稿态 · 应用后仅回填编辑页，绝不自动发布上线</span>
            <button
              type="button"
              className="pdp-link-btn"
              onClick={() => setTelemetryOpen((v) => !v)}
            >
              埋点日志 ({telemetryRows.length})
            </button>
          </div>
          <div className="pdp-foot-actions">
            <button type="button" className="pdp-btn" onClick={handleAttemptClose}>
              取消
            </button>
            <button
              type="button"
              className="pdp-btn is-primary"
              disabled={phase !== "ready" || refineBusy}
              onClick={handleRequestApply}
            >
              应用到编辑页
            </button>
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
              将使用本次生成的<strong>摘要描述</strong>和<strong>产品详情正文</strong>替换原编辑页已有内容（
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

import { useEffect, useMemo, useRef, useState } from "react";
import { AiSpark } from "./Icons";
import ProductLayoutStyleBar from "./ProductLayoutStyleBar";
import { stashSingleProductDraft } from "../batchTaskStore";
import {
  PDP_LAYOUT_STYLES,
  PDP_THEME_COLORS,
  extractExistingImages,
  generateProductDetail,
  refineWholeDraft,
  rerenderDetailLayout,
  stripPreviewMarkup,
} from "../pdpGenerator";
import {
  SITE_PROFILE_ARCHIVE,
  collectStructuredProductFields,
  createTraceId,
  detailRichTextLength,
  trackPdpEvent,
} from "../productStore";
import "./product-ai-workbench.css";

const WEB_SEARCH_TIMEOUT_MS = 120000;

function buildSteps(enableWebSearch, hasStructured, hasAttachments) {
  const steps = [
    hasStructured || hasAttachments
      ? "读取编辑页全量字段、原图与附件"
      : "读取当前详情、原图与补充资料",
    "匹配行业规范与企业知识画像",
  ];
  if (enableWebSearch) steps.push("联网参考同类产品参数维度与选型结构");
  steps.push("编排图文并生成优化预览");
  return steps;
}

export default function ProductAiWorkbenchModal({
  open,
  product,
  source = "product_edit_button", // 'product_edit_button' | 'product_publish_thin_intercept' | 'ai_ready_optimize'
  aiReadyContext = null,
  onClose,
  onApply,
  onDirectPublish,
  onStashed,
}) {
  const productName = product?.title || "未命名产品";
  const categoryName = product?.categoryName || "";
  const existingSummary = product?.summary || "";
  const existingHtml = product?.contentHtml || "";
  const existingImages = useMemo(() => extractExistingImages(existingHtml), [existingHtml]);
  const structuredInfo = useMemo(() => collectStructuredProductFields(product), [product]);
  const hasExistingContent = Boolean(existingSummary.trim() || existingHtml.replace(/<[^>]+>/g, "").trim());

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
  const [strategy, setStrategy] = useState("strict_fact"); // 'strict_fact' | 'general_draft'
  const [layoutStyle, setLayoutStyle] = useState("structured"); // 'structured' | 'minimal' | 'plain'
  const [themeColor, setThemeColor] = useState("#2563eb");
  const [keepImagesInPlain, setKeepImagesInPlain] = useState(true);

  // 阶段与生成状态
  const [phase, setPhase] = useState("idle"); // 'idle' | 'generating' | 'ready'
  const [stepIndex, setStepIndex] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [traceId, setTraceId] = useState("");

  // 成稿与编辑状态（优化态严格保持原标题不变）
  const [draftSummary, setDraftSummary] = useState("");
  const [draftMeta, setDraftMeta] = useState(null);
  const [suggestedRefines, setSuggestedRefines] = useState([]);
  const [usedRefines, setUsedRefines] = useState([]);
  const [initialSnapshot, setInitialSnapshot] = useState(null);
  const [history, setHistory] = useState([]);
  const [versions, setVersions] = useState([]);
  const [activeVersionId, setActiveVersionId] = useState("");
  const [versionAligned, setVersionAligned] = useState(true);
  const [manualEdited, setManualEdited] = useState(false);
  const [refineRounds, setRefineRounds] = useState(0);
  const [refineInput, setRefineInput] = useState("");
  const [refineBusy, setRefineBusy] = useState(false);
  const [statusNotice, setStatusNotice] = useState("");
  const [viewMode, setViewMode] = useState("result");
  const [phonePreview, setPhonePreview] = useState(false);

  // 覆盖/发布二次确认 + 防误关弹窗
  const [confirmCommit, setConfirmCommit] = useState(null); // { action: 'editor' | 'publish', cleanHtml, cleanSummary }
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const [editorSyncTick, setEditorSyncTick] = useState(0);

  const editorRef = useRef(null);
  const refineInputRef = useRef(null);
  const versionsRef = useRef([]);
  const currentHtmlRef = useRef("");
  const currentAstRef = useRef(null);
  const timersRef = useRef([]);
  const clockRef = useRef(0);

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
    if (!open) return undefined;
    clearRunTimers();
    setPayloadError(Boolean(aiReadyContext?.payloadError));
    setStrategy("strict_fact");
    setLayoutStyle("structured");
    setThemeColor("#2563eb");
    setKeepImagesInPlain(true);
    setMaterialOpen(false);
    setMoreOpen(false);
    setPhase("idle");
    setDraftMeta(null);
    setDraftSummary("");
    setSuggestedRefines([]);
    setUsedRefines([]);
    currentHtmlRef.current = "";
    currentAstRef.current = null;
    setHistory([]);
    versionsRef.current = [];
    setVersions([]);
    setActiveVersionId("");
    setVersionAligned(true);
    setManualEdited(false);
    setRefineRounds(0);
    setStatusNotice("");
    setViewMode("result");
    setPhonePreview(false);
    setRefineInput("");
    setConfirmCommit(null);
    setCloseConfirmOpen(false);

    trackPdpEvent("pdp_ai_modal_open", {
      source,
      mode: "optimize",
      product_id: product?.bizId || "",
      has_existing_content: hasExistingContent,
      structured_fields_count: structuredInfo.count,
      attachment_count: structuredInfo.attachments.length,
      has_ai_ready_payload: Boolean(aiReadyContext && !aiReadyContext.payloadError),
    });

    // AI Ready 透传正常时自动触发首轮生成
    if (source === "ai_ready_optimize" && aiReadyContext && !aiReadyContext.payloadError) {
      window.setTimeout(() => runGenerate("auto"), 60);
    }

    return () => clearRunTimers();
  }, [open, product?.bizId, source, aiReadyContext]);

  function syncEditorHtml(nextHtml) {
    currentHtmlRef.current = nextHtml;
    if (editorRef.current) {
      editorRef.current.innerHTML = nextHtml;
    }
    setEditorSyncTick((t) => t + 1);
  }

  useEffect(() => {
    if (phase === "ready" && editorRef.current && currentHtmlRef.current) {
      if (editorRef.current.innerHTML !== currentHtmlRef.current) {
        editorRef.current.innerHTML = currentHtmlRef.current;
      }
    }
  }, [phase, editorSyncTick]);

  function commitVersionList(next, activeId) {
    versionsRef.current = next;
    setVersions(next);
    setActiveVersionId(activeId);
    setVersionAligned(true);
  }

  function commitGeneratedVersion(html, summary, nextRefines, ast, styleId, keepImgs, color = themeColor) {
    const original = {
      id: "v0",
      label: "V0",
      html: existingHtml,
      summary: existingSummary,
      kind: "original",
      instruction: "客户原文",
      suggestedRefines: [],
    };
    const generated = {
      id: `v-${Date.now()}-1`,
      label: "V1",
      html,
      summary,
      ast: ast || null,
      layoutStyle: styleId || "structured",
      themeColor: color || "#2563eb",
      keepImagesInPlain: keepImgs !== false,
      kind: "generate",
      instruction: "初次优化",
      suggestedRefines: nextRefines || [],
    };
    commitVersionList([original, generated], generated.id);
  }

  function appendAiRevision(html, summary, instruction, nextRefines, ast, styleId, keepImgs, color = themeColor) {
    const prev = versionsRef.current;
    const aiCount = prev.filter((item) => item.kind !== "original").length;
    const item = {
      id: `v-${Date.now()}-${prev.length}`,
      label: aiCount <= 1 ? "V1.1" : `V1.${aiCount}`,
      html,
      summary,
      ast: ast || null,
      layoutStyle: styleId || "structured",
      themeColor: color || "#2563eb",
      keepImagesInPlain: keepImgs !== false,
      kind: "refine",
      instruction,
      suggestedRefines: nextRefines || [],
    };
    commitVersionList([...prev, item], item.id);
    return item;
  }

  function runGenerate(triggerType = "manual", overrides = {}) {
    clearRunTimers();
    const useStrategy = overrides.strategyOverride || strategy;
    const useWebSearch =
      typeof overrides.webSearchOverride === "boolean" ? overrides.webSearchOverride : enableWebSearch;
    const nextTrace = createTraceId();
    const startAt = Date.now();
    const steps = buildSteps(useWebSearch, structuredInfo.count > 0, structuredInfo.attachments.length > 0);

    setTraceId(nextTrace);
    setPhase("generating");
    setStepIndex(0);
    setElapsedSec(0);
    setStatusNotice("");

    trackPdpEvent("pdp_ai_generate_start", {
      optimize_trace_id: nextTrace,
      source,
      product_id: product?.bizId || "",
      strategy: useStrategy,
      enable_web_search: useWebSearch,
      has_uploaded_file: Boolean(uploadedFileName),
      structured_fields_count: structuredInfo.count,
      has_site_profile: activeProfileCount > 0,
      trigger_type: triggerType,
    });

    clockRef.current = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startAt) / 1000));
    }, 300);

    const stepGap = useWebSearch ? 620 : 420;
    const nextTimers = [];
    for (let i = 1; i < steps.length; i += 1) {
      nextTimers.push(window.setTimeout(() => setStepIndex(i), stepGap * i));
    }

    const totalMs = Math.min(stepGap * steps.length + 280, WEB_SEARCH_TIMEOUT_MS);
    const webFallback = useWebSearch && totalMs >= WEB_SEARCH_TIMEOUT_MS;

    nextTimers.push(
      window.setTimeout(() => {
        clearRunTimers();
        const result = generateProductDetail({
          mode: "optimize",
          product,
          productName,
          categoryName,
          autoIndustry: true,
          existingSummary,
          existingHtml,
          extraText,
          uploadedFileName,
          uploadedText,
          siteProfileFields: profileFields,
          strategy: useStrategy,
          layoutStyle,
          themeColor,
          keepImagesInPlain,
          enableWebSearch: useWebSearch,
          webSearchFallback: webFallback,
          aiReadyContext: payloadError ? null : aiReadyContext,
        });

        setDraftSummary(result.summary);
        setDraftMeta(result);
        currentAstRef.current = result.ast || null;
        setSuggestedRefines(result.suggestedRefines || []);
        setUsedRefines([]);
        setInitialSnapshot({ html: result.html, summary: result.summary });
        setHistory([]);
        commitGeneratedVersion(
          result.html,
          result.summary,
          result.suggestedRefines || [],
          result.ast || null,
          result.layoutStyle || layoutStyle,
          result.keepImagesInPlain !== false,
          result.themeColor || themeColor,
        );
        setManualEdited(false);
        setRefineRounds(0);
        currentHtmlRef.current = result.html;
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
          vision_fallback: false,
          suggested_refines_count: (result.suggestedRefines || []).length,
        });
      }, totalMs),
    );

    timersRef.current = nextTimers;
  }

  function stopGenerate() {
    clearRunTimers();
    setPhase(draftMeta ? "ready" : "idle");
    setStatusNotice("已停止本次生成");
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
    if (/\.txt$/i.test(file.name)) {
      const reader = new FileReader();
      reader.onload = () => setUploadedText(String(reader.result || "").slice(0, 800));
      reader.readAsText(file);
    } else {
      setUploadedText(
        `规格书《${file.name.replace(/\.[^.]+$/, "")}》：表面防腐处理：环保镀锌（盐雾 ≥ 72h）；出厂附材质化验单与尺寸检验记录`,
      );
    }
    event.target.value = "";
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
      setStatusNotice("正在查看 V0 原文（只读）");
      return;
    }
    setDraftSummary(version.summary);
    setSuggestedRefines(version.suggestedRefines || []);
    if (version.ast) currentAstRef.current = version.ast;
    if (version.layoutStyle) setLayoutStyle(version.layoutStyle);
    if (version.themeColor) setThemeColor(version.themeColor);
    if (typeof version.keepImagesInPlain === "boolean") setKeepImagesInPlain(version.keepImagesInPlain);
    syncEditorHtml(version.html);
    setStatusNotice(`已切换至 ${version.label}`);
  }

  function handleSwitchLayoutStyle(nextStyle, nextKeepImages = keepImagesInPlain, nextColor = themeColor) {
    if (refineBusy || activeVersionId === "v0") return;
    const latestHtml = editorRef.current?.innerHTML ?? currentHtmlRef.current;
    const rerendered = rerenderDetailLayout({
      ast: currentAstRef.current,
      currentHtml: latestHtml,
      styleId: nextStyle,
      themeColor: nextColor,
      keepImagesInPlain: nextKeepImages,
    });
    setLayoutStyle(nextStyle);
    setThemeColor(nextColor);
    setKeepImagesInPlain(nextKeepImages);
    syncEditorHtml(rerendered);
    const styleMeta = PDP_LAYOUT_STYLES.find((s) => s.id === nextStyle);
    const colorMeta = PDP_THEME_COLORS.find((c) => c.value === String(nextColor).toLowerCase());
    setStatusNotice(
      nextStyle === "structured" && colorMeta
        ? `已切换为「${styleMeta?.label || "工业规格书风"} · ${colorMeta.label}」`
        : `已切换为「${styleMeta?.label || "展示版式"}」`,
    );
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
    if (activeVersionId === "v0" || !editorRef.current) return;
    currentHtmlRef.current = editorRef.current.innerHTML;
    setManualEdited(true);
    markManualDrift();
  }

  function handleSummaryChange(nextValue) {
    setDraftSummary(nextValue);
    setManualEdited(true);
    markManualDrift();
  }

  function execRichCmd(command, value = null) {
    if (!editorRef.current) return;
    editorRef.current.focus();
    document.execCommand(command, false, value);
    handleEditorInput();
  }

  function triggerGlobalRefine(instructionText) {
    const cmd = String(instructionText || "").trim();
    if (!cmd || refineBusy || phase !== "ready" || activeVersionId === "v0") return;
    setRefineBusy(true);
    const prevHtml = editorRef.current?.innerHTML ?? currentHtmlRef.current;
    const prevSummary = draftSummary;
    const nextRound = refineRounds + 1;

    const chipParts = cmd.split(/[；;]/).map((s) => s.trim()).filter(Boolean);
    const hitChip = chipParts.some((p) => suggestedRefines.includes(p));
    const refineType = hitChip
      ? chipParts.every((p) => suggestedRefines.includes(p))
        ? "dynamic_chip"
        : "mixed"
      : "custom_input";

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
        {
          html: prevHtml,
          summary: prevSummary,
          ast: currentAstRef.current,
          layoutStyle,
          themeColor,
          keepImagesInPlain,
          suggestedRefines,
          label: `微调 #${nextRound} 前`,
        },
      ]);
      const refined = refineWholeDraft({
        currentHtml: prevHtml,
        currentSummary: prevSummary,
        currentAst: currentAstRef.current,
        layoutStyle,
        themeColor,
        keepImagesInPlain,
        instruction: cmd,
        productName,
        usedInstructions: usedRefines,
      });
      setDraftSummary(refined.summary);
      currentAstRef.current = refined.ast || currentAstRef.current;
      setSuggestedRefines(refined.suggestedRefines || []);
      setUsedRefines((prev) => [...prev, ...chipParts]);
      syncEditorHtml(refined.html);
      const saved = appendAiRevision(
        refined.html,
        refined.summary,
        cmd,
        refined.suggestedRefines || [],
        refined.ast || currentAstRef.current,
        layoutStyle,
        keepImagesInPlain,
        themeColor,
      );
      setRefineRounds(nextRound);
      setRefineInput("");
      setRefineBusy(false);
      setStatusNotice(`已生成 ${saved.label} · ${refined.note}`);
    }, 420);
  }

  function handleUndoVersion() {
    if (!history.length) return;
    const last = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));
    setDraftSummary(last.summary);
    if (last.ast) currentAstRef.current = last.ast;
    if (last.layoutStyle) setLayoutStyle(last.layoutStyle);
    if (last.themeColor) setThemeColor(last.themeColor);
    if (typeof last.keepImagesInPlain === "boolean") setKeepImagesInPlain(last.keepImagesInPlain);
    if (last.suggestedRefines) setSuggestedRefines(last.suggestedRefines);
    syncEditorHtml(last.html);
    const matched = versionsRef.current.find((item) => item.html === last.html && item.summary === last.summary);
    if (matched) {
      setActiveVersionId(matched.id);
      setVersionAligned(true);
    } else {
      setVersionAligned(false);
    }
    setStatusNotice(`已恢复到「${last.label}」`);
  }

  function handleStashToDraftBox() {
    const latestHtml = editorRef.current?.innerHTML ?? currentHtmlRef.current;
    const cleaned = stripPreviewMarkup(latestHtml, draftSummary);
    stashSingleProductDraft({
      mode: "optimize",
      product,
      draftTitle: productName,
      draftSummary: cleaned.summary,
      draftHtml: cleaned.html,
      draftAst: currentAstRef.current,
      layoutStyle,
      themeColor,
      keepImagesInPlain,
      suggestedRefines,
      categoryName,
      industryName: draftMeta?.industryName || product?.industry || "",
      strategy,
      qualifiedCount: draftMeta?.keptQualifiedModules?.length || 0,
      attachmentCount: draftMeta?.attachmentCount || 0,
      versions: versionsRef.current,
      activeVersionId,
    });
    setCloseConfirmOpen(false);
    onStashed?.();
    onClose?.();
  }

  function handleRequestCommit(action) {
    const latestHtml = editorRef.current?.innerHTML ?? currentHtmlRef.current;
    const cleaned = stripPreviewMarkup(latestHtml, draftSummary);
    if (hasExistingContent) {
      setConfirmCommit({
        action,
        cleanHtml: cleaned.html,
        cleanSummary: cleaned.summary,
      });
      return;
    }
    executeCommit(action, cleaned.html, cleaned.summary);
  }

  function executeCommit(action, cleanHtml, cleanSummary) {
    const wasModified =
      manualEdited ||
      refineRounds > 0 ||
      Boolean(initialSnapshot && (cleanSummary !== initialSnapshot.summary || cleanHtml !== initialSnapshot.html));

    const payload = {
      title: productName,
      summary: cleanSummary,
      contentHtml: cleanHtml,
      traceId,
      source,
      strategy,
      wasModified,
      aiReadyContext: payloadError ? null : aiReadyContext,
    };

    setConfirmCommit(null);

    if (action === "publish" && onDirectPublish) {
      onDirectPublish(payload);
      return;
    }

    trackPdpEvent("pdp_ai_apply_to_editor", {
      optimize_trace_id: traceId,
      source,
      mode: "optimize",
      product_id: product?.bizId || "",
      strategy,
      enable_web_search: enableWebSearch,
      had_existing_content: hasExistingContent,
      manual_edited: manualEdited,
      refine_rounds: refineRounds,
      version_count: versions.filter((v) => v.kind !== "original").length,
    });
    onApply?.(payload);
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
      mode: "optimize",
      product_id: product?.bizId || "",
      had_manual_edit: manualEdited,
      refine_rounds: refineRounds,
    });
    setCloseConfirmOpen(false);
    onClose?.();
  }

  if (!open) return null;

  const isViewingV0 = activeVersionId === "v0";
  const liveHtml = currentHtmlRef.current;
  const steps = buildSteps(enableWebSearch, structuredInfo.count > 0, structuredInfo.attachments.length > 0);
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
                返回修改资料
              </button>
            ) : (
              <AiSpark />
            )}
            <h2 className="pdp-head-title">{phase === "ready" ? "优化预览" : "AI优化详情"}</h2>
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
            <button type="button" className="pdp-icon-close" aria-label="关闭弹窗" onClick={handleAttemptClose}>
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
                    <span>AI Ready 资料未载入</span>
                    <button
                      type="button"
                      className="pdp-btn is-sm"
                      onClick={() => {
                        setPayloadError(false);
                        setStatusNotice("已重新拉取 AI Ready 诊断清单与补充资料");
                      }}
                    >
                      重试
                    </button>
                  </div>
                )}

                {/* 自动读取摘要条 */}
                <div className="pdp-stat-strip">
                  <div className="pdp-stat-cell">
                    <span>正文字数</span>
                    <strong>{detailRichTextLength(existingHtml)} 字</strong>
                  </div>
                  <div className="pdp-stat-cell">
                    <span>详情图片</span>
                    <strong>{existingImages.length} 张</strong>
                  </div>
                  {structuredInfo.attachments.length > 0 && (
                    <div className="pdp-stat-cell" title={structuredInfo.attachments.map((a) => a.name).join("\n")}>
                      <span>产品附件</span>
                      <strong>{structuredInfo.attachments.length} 份</strong>
                    </div>
                  )}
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
                        placeholder="粘贴额外规格参数、应用场景、认证资质或交付售后信息"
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

                <ProductLayoutStyleBar
                  variant="field"
                  value={layoutStyle}
                  onChange={setLayoutStyle}
                  themeColor={themeColor}
                  onThemeColorChange={setThemeColor}
                  keepImagesInPlain={keepImagesInPlain}
                  onKeepImagesChange={setKeepImagesInPlain}
                  imageCount={existingImages.length || structuredInfo.mainImages.length}
                />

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
                  <div className="pdp-gen-head">
                    <span className="pdp-spinner" aria-hidden="true" />
                    <div className="pdp-gen-title">正在生成优化详情</div>
                  </div>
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

              {phase === "ready" && (
                <>
                  <div className="pdp-status-strip">
                    <div className="pdp-status-tags">
                      <span className="pdp-mini-pill">
                        {strategy === "strict_fact" ? "严谨事实" : "先写通用"}
                      </span>
                      {draftMeta?.attachmentCount > 0 && (
                        <span className="pdp-mini-pill is-blue">
                          已关联 {draftMeta.attachmentCount} 份附件
                        </span>
                      )}
                      {qualifiedCount > 0 && (
                        <span className="pdp-mini-pill is-blue">
                          保留 {qualifiedCount} 个合格模块
                        </span>
                      )}
                    </div>
                    <ProductLayoutStyleBar
                      variant="toolbar"
                      value={layoutStyle}
                      onChange={(nextStyle) => handleSwitchLayoutStyle(nextStyle, keepImagesInPlain, themeColor)}
                      themeColor={themeColor}
                      onThemeColorChange={(nextColor) => handleSwitchLayoutStyle(layoutStyle, keepImagesInPlain, nextColor)}
                      keepImagesInPlain={keepImagesInPlain}
                      onKeepImagesChange={(checked) => handleSwitchLayoutStyle(layoutStyle, checked, themeColor)}
                      imageCount={draftMeta?.ast?.images?.length || existingImages.length || structuredInfo.mainImages.length}
                      disabled={refineBusy || isViewingV0}
                    />
                  </div>

                  {draftMeta?.webSearchFallback && (
                    <div className="pdp-banner is-amber">
                      <span>联网搜索超时，已按已有资料生成。</span>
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
                          <div className="pdp-compare-value">{productName || "—"}</div>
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
                        <section className="pdp-summary-card">
                          <div className="pdp-summary-head">
                            <strong>产品名称</strong>
                            <span className="pdp-char-count">保持原值</span>
                          </div>
                          <div className="pdp-readonly-value">{productName}</div>
                        </section>

                        {isViewingV0 ? (
                          <>
                            <section className="pdp-summary-card">
                              <div className="pdp-summary-head">
                                <strong>产品概述</strong>
                              </div>
                              <textarea value={existingSummary} readOnly />
                            </section>
                            <section className="pdp-rich-card">
                              <div className="pdp-rich-toolbar">
                                <strong>产品详情</strong>
                              </div>
                              <div
                                className="pdp-compare-html"
                                dangerouslySetInnerHTML={{ __html: existingHtml || "<p>—</p>" }}
                              />
                            </section>
                          </>
                        ) : (
                          <>
                            <section className="pdp-summary-card">
                              <div className="pdp-summary-head">
                                <strong>产品概述</strong>
                                <span className="pdp-char-count">{draftSummary.length} 字</span>
                              </div>
                              <textarea value={draftSummary} onChange={(e) => handleSummaryChange(e.target.value)} />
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
                              />
                            </section>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 方案 B：动态建议芯片 + 整稿微调 */}
                  <div className="pdp-refine-bar">
                    <div className="pdp-quick-row">
                      <span className="pdp-quick-label">微调</span>
                      {suggestedRefines.map((item) => {
                        const picked = refineInput
                          .split(/[；;]/)
                          .map((part) => part.trim())
                          .includes(item);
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
                        placeholder={isViewingV0 ? "切回优化版本后可微调" : "输入整稿微调要求"}
                        onChange={(e) => setRefineInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") triggerGlobalRefine(refineInput);
                        }}
                      />
                      <button
                        type="button"
                        className="pdp-btn"
                        disabled={refineBusy || isViewingV0 || !refineInput.trim()}
                        onClick={() => triggerGlobalRefine(refineInput)}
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
          </div>
          <div className="pdp-foot-actions">
            {phase === "generating" ? (
              <button type="button" className="pdp-btn is-danger-outline" onClick={stopGenerate}>
                停止
              </button>
            ) : phase === "ready" ? (
              <>
                <button type="button" className="pdp-btn" onClick={handleAttemptClose}>
                  取消
                </button>
                <button
                  type="button"
                  className="pdp-btn"
                  disabled={refineBusy || isViewingV0}
                  onClick={handleStashToDraftBox}
                >
                  暂存草稿箱
                </button>
                <button
                  type="button"
                  className="pdp-btn"
                  disabled={refineBusy || isViewingV0}
                  onClick={() => handleRequestCommit("editor")}
                >
                  填入编辑页
                </button>
                <button
                  type="button"
                  className="pdp-btn is-primary"
                  disabled={refineBusy || isViewingV0}
                  onClick={() => handleRequestCommit("publish")}
                >
                  确认并发布
                </button>
              </>
            ) : (
              <>
                <button type="button" className="pdp-btn" onClick={handleAttemptClose}>
                  取消
                </button>
                <button
                  type="button"
                  className="pdp-btn is-primary"
                  disabled={payloadError}
                  onClick={() => runGenerate(draftMeta ? "retry" : "manual")}
                >
                  {draftMeta ? "重新生成" : "生成详情预览"}
                </button>
              </>
            )}
          </div>
        </footer>
      </div>

      {/* 覆盖确认（区分「填入编辑页完善」与「确认并发布」） */}
      {confirmCommit && (
        <div className="pdp-submask" onClick={() => setConfirmCommit(null)}>
          <div className="pdp-subdialog" onClick={(e) => e.stopPropagation()}>
            <h3>{confirmCommit.action === "publish" ? "确认覆盖并发布上线？" : "确认替换编辑页内容？"}</h3>
            <p>
              {confirmCommit.action === "publish"
                ? `将替换原产品概述与详情并立即发布上线（标题保持不变${existingImages.length > 0 ? `，已保留原有 ${existingImages.length} 张图片` : ""}）。`
                : `将替换编辑页的摘要与产品详情（标题保持不变${existingImages.length > 0 ? `，已保留原有 ${existingImages.length} 张图片` : ""}），替换后不会自动发布。`}
            </p>
            <div className="pdp-subdialog-actions">
              <button type="button" className="pdp-btn" onClick={() => setConfirmCommit(null)}>
                取消
              </button>
              <button
                type="button"
                className="pdp-btn is-primary"
                onClick={() => executeCommit(confirmCommit.action, confirmCommit.cleanHtml, confirmCommit.cleanSummary)}
              >
                {confirmCommit.action === "publish" ? "确认发布" : "确认填入"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 防误关确认 */}
      {closeConfirmOpen && (
        <div className="pdp-submask" onClick={() => setCloseConfirmOpen(false)}>
          <div className="pdp-subdialog" onClick={(e) => e.stopPropagation()}>
            <h3>尚未保存，是否暂存草稿箱？</h3>
            <div className="pdp-subdialog-actions">
              <button type="button" className="pdp-btn" onClick={() => setCloseConfirmOpen(false)}>
                继续编辑
              </button>
              <button type="button" className="pdp-btn is-primary" onClick={handleStashToDraftBox}>
                暂存并关闭
              </button>
              <button type="button" className="pdp-btn is-danger-outline" onClick={confirmAbandonClose}>
                直接放弃
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

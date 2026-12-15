import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AiSpark } from "./Icons";
import {
  PRODUCT_CATEGORIES,
  PRODUCT_DEMO_PRESETS,
  countPlaceholders,
  extractProductFields,
  generateProductDetail,
  refineWholeDraft,
  stripPreviewMarkup,
} from "../pdpGenerator";
import {
  SITE_PROFILE_ARCHIVE,
  createTraceId,
  publishProductRecord,
  toEditorProduct,
  trackPdpEvent,
} from "../productStore";
import "./product-ai-workbench.css";

const QUICK_REFINES = [
  "参数转对比表格",
  "精简全文",
  "语气更偏技术专业",
  "补充选型 FAQ",
];

function createEmptyForm() {
  return {
    rawMaterial: "",
    uploadedFileName: "",
    uploadedText: "",
    productName: "",
    categoryName: PRODUCT_CATEGORIES[0],
    specs: "",
    highlightsAndScenes: "",
    serviceAndDelivery: "",
    specialCompliance: "",
    keywords: "",
    strategy: "honest_placeholder",
    language: "zh",
    enableWebSearch: false,
    autoMatchPhoto: false,
    images: [],
  };
}

function buildSteps(hasImages, enableWebSearch) {
  const list = [hasImages ? "识别产品图片与特征" : "整理产品资料与补充信息"];
  list.push("对照知识画像整理内容");
  if (enableWebSearch) list.push("联网检索同类产品，提炼参数维度、标准与选型结构");
  list.push("生成产品名称、概述与详情");
  return list;
}

function revokeBlobImages(list) {
  (list || []).forEach((item) => {
    if (item?.url && item.url.startsWith("blob:")) {
      URL.revokeObjectURL(item.url);
    }
  });
}

function SuiteFooterBar({ current = "product" }) {
  return (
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
      <span className={`pdp-suite-item${current === "product" ? " is-current" : ""}`}>产品详情</span>
      <span className="pdp-suite-sep">/</span>
      <span className={`pdp-suite-item${current === "faq" ? " is-current" : ""}`}>FAQ</span>
      <span className="pdp-suite-sep">/</span>
      <span className={`pdp-suite-item${current === "case" ? " is-current" : ""}`}>客户案例</span>
    </div>
  );
}

export default function ProductCreateDialog({ open, onClose, onOpenEditor, onPublished }) {
  const [form, setForm] = useState(createEmptyForm);
  const [profileFields, setProfileFields] = useState(() =>
    SITE_PROFILE_ARCHIVE.fields.map((item) => ({ ...item, enabled: true })),
  );
  const [rawOpen, setRawOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [uploadNotice, setUploadNotice] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState("");

  // 三阶段：idle（单栏填单） -> generating（居中进度） -> ready（全宽预览与发布）
  const [phase, setPhase] = useState("idle");
  const [stepIndex, setStepIndex] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [traceId, setTraceId] = useState("");

  // 成稿、版本、手改与微调状态
  const [draftTitle, setDraftTitle] = useState("");
  const [draftSummary, setDraftSummary] = useState("");
  const [draftMeta, setDraftMeta] = useState(null);
  const [placeholderCount, setPlaceholderCount] = useState(0);
  const [versions, setVersions] = useState([]);
  const [activeVersionId, setActiveVersionId] = useState("");
  const [versionAligned, setVersionAligned] = useState(true);
  const [history, setHistory] = useState([]);
  const [phonePreview, setPhonePreview] = useState(false);
  const [refineInput, setRefineInput] = useState("");
  const [refineBusy, setRefineBusy] = useState(false);
  const [statusNotice, setStatusNotice] = useState("");
  const [publishedRecord, setPublishedRecord] = useState(null);

  // 子弹窗：点击占位符填空 / 未填占位符拦截 / 误关确认
  const [fillingChip, setFillingChip] = useState(null);
  const [interceptAction, setInterceptAction] = useState(null); // 'publish' | 'editor' | null
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const [editorSyncTick, setEditorSyncTick] = useState(0);

  const editorRef = useRef(null);
  const currentHtmlRef = useRef("");
  const versionsRef = useRef([]);
  const imagesRef = useRef([]);
  const timersRef = useRef([]);
  const clockRef = useRef(0);
  const focusCursorRef = useRef(0);
  const materialFileRef = useRef(null);
  const imageFileRef = useRef(null);
  const refineInputRef = useRef(null);
  const requestCloseRef = useRef(() => {});

  const activeProfileCount = profileFields.filter((f) => f.enabled).length;

  useEffect(() => {
    imagesRef.current = form.images;
  }, [form.images]);

  function clearRunTimers() {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    if (clockRef.current) {
      window.clearInterval(clockRef.current);
      clockRef.current = 0;
    }
  }

  function resetAll() {
    clearRunTimers();
    revokeBlobImages(imagesRef.current);
    setForm(createEmptyForm());
    setProfileFields(SITE_PROFILE_ARCHIVE.fields.map((item) => ({ ...item, enabled: true })));
    setRawOpen(false);
    setMoreOpen(false);
    setUploadNotice("");
    setExtracting(false);
    setError("");
    setPhase("idle");
    setStepIndex(0);
    setElapsedSec(0);
    setDraftTitle("");
    setDraftSummary("");
    setDraftMeta(null);
    setPlaceholderCount(0);
    currentHtmlRef.current = "";
    versionsRef.current = [];
    setVersions([]);
    setActiveVersionId("");
    setVersionAligned(true);
    setHistory([]);
    setPhonePreview(false);
    setRefineInput("");
    setRefineBusy(false);
    setStatusNotice("");
    setPublishedRecord(null);
    setFillingChip(null);
    setInterceptAction(null);
    setCloseConfirmOpen(false);
  }

  useEffect(() => {
    if (!open) return undefined;
    resetAll();
    trackPdpEvent("pdp_ai_modal_open", {
      source: "product_list_create",
      has_existing_content: false,
      has_ai_ready_payload: false,
    });
    return () => {
      clearRunTimers();
      revokeBlobImages(imagesRef.current);
    };
  }, [open]);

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

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (fillingChip) {
        setFillingChip(null);
        return;
      }
      if (interceptAction) {
        setInterceptAction(null);
        return;
      }
      if (closeConfirmOpen) {
        setCloseConfirmOpen(false);
        return;
      }
      requestCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, fillingChip, interceptAction, closeConfirmOpen]);

  function patchForm(next) {
    setForm((current) => ({ ...current, ...next }));
    setError("");
  }

  function applyDemoPreset(preset) {
    revokeBlobImages(imagesRef.current);
    setForm({
      ...createEmptyForm(),
      ...preset.form,
      images: (preset.form.images || []).map((img) => ({ ...img })),
    });
    setRawOpen(false);
    setError("");
    setUploadNotice("");
  }

  function handleMaterialFile(file) {
    if (!file) return;
    const name = file.name;
    const isTextLike = /\.(txt|md|csv)$/i.test(name) || file.type.startsWith("text/");
    if (isTextLike) {
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result || "").trim();
        patchForm({
          uploadedFileName: name,
          uploadedText: text.slice(0, 1200),
          rawMaterial: form.rawMaterial.trim() ? `${form.rawMaterial.trim()}\n${text.slice(0, 1200)}` : text.slice(0, 1200),
        });
        setUploadNotice(`已导入 ${name}`);
      };
      reader.readAsText(file);
    } else {
      const fallbackText = `来源规格书《${name}》：请结合产品型号与参数核验细节。`;
      patchForm({
        uploadedFileName: name,
        uploadedText: fallbackText,
        rawMaterial: form.rawMaterial.trim() ? `${form.rawMaterial.trim()}\n${fallbackText}` : fallbackText,
      });
      setUploadNotice(`已导入 ${name}`);
    }
  }

  function handleExtractFromMaterial() {
    const raw = form.rawMaterial.trim();
    if (!raw || extracting) return;
    setExtracting(true);
    window.setTimeout(() => {
      const extracted = extractProductFields(raw);
      setForm((prev) => ({
        ...prev,
        productName: extracted.productName || prev.productName,
        categoryName: extracted.categoryName || prev.categoryName,
        specs: extracted.specs || prev.specs,
        highlightsAndScenes: extracted.highlightsAndScenes || prev.highlightsAndScenes,
        serviceAndDelivery: extracted.serviceAndDelivery || prev.serviceAndDelivery,
        specialCompliance: extracted.specialCompliance || prev.specialCompliance,
      }));
      setExtracting(false);
      setUploadNotice("已提取并填入下方字段");
    }, 280);
  }

  function handleUploadImages(fileList) {
    const room = 6 - form.images.length;
    if (room <= 0) return;
    const picked = [...(fileList || [])].filter((file) => file.type.startsWith("image/")).slice(0, room);
    if (!picked.length) return;
    const nextImages = picked.map((file) => ({
      id: `${file.name}-${file.lastModified}-${Math.random().toString(36).slice(2, 6)}`,
      name: file.name,
      url: URL.createObjectURL(file),
      caption: file.name.replace(/\.[^.]+$/, ""),
      role: "product_photo",
    }));
    patchForm({ images: [...form.images, ...nextImages] });
  }

  function removeImage(id) {
    setForm((prev) => {
      const target = prev.images.find((item) => item.id === id);
      if (target?.url && target.url.startsWith("blob:")) {
        URL.revokeObjectURL(target.url);
      }
      return {
        ...prev,
        images: prev.images.filter((item) => item.id !== id),
      };
    });
  }

  function runGenerate() {
    if (!form.productName.trim()) {
      setError("请填写产品名称");
      return;
    }
    clearRunTimers();
    const nextTrace = createTraceId();
    const startAt = Date.now();
    const steps = buildSteps(form.images.length > 0, form.enableWebSearch);

    setError("");
    setTraceId(nextTrace);
    setPhase("generating");
    setStepIndex(0);
    setElapsedSec(0);
    setStatusNotice("");
    setPublishedRecord(null);

    trackPdpEvent("pdp_ai_generate_start", {
      optimize_trace_id: nextTrace,
      source: "product_list_create",
      strategy: form.strategy,
      enable_web_search: form.enableWebSearch,
      has_uploaded_file: Boolean(form.uploadedFileName),
      has_site_profile: activeProfileCount > 0,
      trigger_type: "manual",
    });

    clockRef.current = window.setInterval(() => {
      setElapsedSec(Math.max(1, Math.floor((Date.now() - startAt) / 1000)));
    }, 300);

    const stepGap = form.enableWebSearch ? 520 : 380;
    const nextTimers = [];
    for (let i = 1; i < steps.length; i += 1) {
      nextTimers.push(window.setTimeout(() => setStepIndex(i), stepGap * i));
    }

    nextTimers.push(
      window.setTimeout(() => {
        clearRunTimers();
        const result = generateProductDetail({
          mode: "create",
          productName: form.productName.trim(),
          categoryName: form.categoryName,
          autoIndustry: true,
          extraText: form.rawMaterial,
          uploadedFileName: form.uploadedFileName,
          uploadedText: form.uploadedText,
          specs: form.specs,
          highlightsAndScenes: form.highlightsAndScenes,
          serviceAndDelivery: form.serviceAndDelivery,
          specialCompliance: form.specialCompliance,
          uploadedImages: form.images,
          autoMatchPhoto: false,
          siteProfileFields: profileFields,
          keywords: "",
          strategy: form.strategy,
          language: "zh",
          enableWebSearch: form.enableWebSearch,
        });

        const v1 = {
          id: "v1",
          label: "V1",
          instruction: "首次生成",
          title: result.title,
          summary: result.summary,
          html: result.html,
        };

        setDraftTitle(result.title);
        setDraftSummary(result.summary);
        setDraftMeta(result);
        setHistory([]);
        versionsRef.current = [v1];
        setVersions([v1]);
        setActiveVersionId("v1");
        setVersionAligned(true);
        syncEditorHtml(result.html, result.summary);
        setPhase("ready");

        trackPdpEvent("pdp_ai_generate_result", {
          optimize_trace_id: nextTrace,
          status: "success",
          duration_ms: Date.now() - startAt,
          placeholder_count: result.placeholderCount,
          industry: result.industryName,
        });
      }, stepGap * steps.length + 260),
    );
    timersRef.current = nextTimers;
  }

  function stopGenerate() {
    clearRunTimers();
    setPhase("idle");
    setStepIndex(0);
  }

  function handleTitleChange(nextTitle) {
    setDraftTitle(nextTitle);
    setVersionAligned(false);
    setPublishedRecord(null);
  }

  function handleSummaryChange(nextSummary) {
    setDraftSummary(nextSummary);
    setVersionAligned(false);
    setPublishedRecord(null);
    setPlaceholderCount(countPlaceholders(currentHtmlRef.current, nextSummary));
  }

  function handleEditorInput() {
    const html = editorRef.current?.innerHTML || "";
    currentHtmlRef.current = html;
    setVersionAligned(false);
    setPublishedRecord(null);
    setPlaceholderCount(countPlaceholders(html, draftSummary));
  }

  function handleEditorClick(e) {
    const chip = e.target.closest?.("[data-pdp-placeholder='1'], .pdp-placeholder-chip");
    if (!chip || !editorRef.current) return;
    e.preventDefault();
    const allChips = Array.from(editorRef.current.querySelectorAll("[data-pdp-placeholder='1'], .pdp-placeholder-chip"));
    const nodeIndex = allChips.indexOf(chip);
    const label = chip.getAttribute("data-placeholder-label") || chip.textContent?.replace(/^【请补充：|】$/g, "") || "参数";
    setFillingChip({ label, value: "", nodeIndex });
  }

  function confirmFillChip() {
    if (!fillingChip || !editorRef.current) return;
    const val = fillingChip.value.trim();
    if (!val) return;
    const allChips = Array.from(editorRef.current.querySelectorAll("[data-pdp-placeholder='1'], .pdp-placeholder-chip"));
    const target = allChips[fillingChip.nodeIndex];
    if (target) {
      setHistory((prev) => [...prev.slice(-4), { title: draftTitle, summary: draftSummary, html: editorRef.current.innerHTML }]);
      target.replaceWith(document.createTextNode(val));
      const updated = editorRef.current.innerHTML;
      currentHtmlRef.current = updated;
      setVersionAligned(false);
      setPublishedRecord(null);
      setPlaceholderCount(countPlaceholders(updated, draftSummary));
    }
    setFillingChip(null);
  }

  function locateNextPlaceholder() {
    if (!editorRef.current) return;
    const chips = Array.from(editorRef.current.querySelectorAll("[data-pdp-placeholder='1'], .pdp-placeholder-chip"));
    if (!chips.length) return;
    chips.forEach((c) => c.classList.remove("is-focus-pulse"));
    const target = chips[focusCursorRef.current % chips.length];
    focusCursorRef.current += 1;
    target.classList.add("is-focus-pulse");
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => target.classList.remove("is-focus-pulse"), 1800);
  }

  function execRichCmd(cmd, value = null) {
    if (!editorRef.current) return;
    editorRef.current.focus();
    document.execCommand(cmd, false, value);
    handleEditorInput();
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

  function triggerGlobalRefine(instruction, refineType) {
    const cmd = String(instruction || "").trim();
    if (!cmd || refineBusy) return;
    const latestHtml = editorRef.current?.innerHTML || currentHtmlRef.current;
    setHistory((prev) => [...prev.slice(-5), { title: draftTitle, summary: draftSummary, html: latestHtml }]);
    setRefineBusy(true);
    setStatusNotice("");
    setPublishedRecord(null);

    const nextRound = versionsRef.current.length;
    trackPdpEvent("pdp_ai_global_refine", {
      optimize_trace_id: traceId,
      refine_type: refineType,
      round_index: nextRound,
    });

    window.setTimeout(() => {
      const refined = refineWholeDraft({
        currentHtml: latestHtml,
        currentSummary: draftSummary,
        instruction: cmd,
        productName: draftTitle || form.productName,
      });
      const nextIndex = versionsRef.current.length;
      const nextVersion = {
        id: `v1_${nextIndex}`,
        label: `V1.${nextIndex}`,
        instruction: cmd,
        title: draftTitle,
        summary: refined.summary,
        html: refined.html,
      };
      const nextVersions = [...versionsRef.current, nextVersion];
      versionsRef.current = nextVersions;
      setVersions(nextVersions);
      setActiveVersionId(nextVersion.id);
      setVersionAligned(true);
      setDraftSummary(refined.summary);
      syncEditorHtml(refined.html, refined.summary);
      setRefineInput("");
      setRefineBusy(false);
      setStatusNotice(refined.note);
    }, 360);
  }

  function switchVersion(version) {
    if (!version || refineBusy) return;
    const latestHtml = editorRef.current?.innerHTML || currentHtmlRef.current;
    if (latestHtml !== version.html || draftSummary !== version.summary || draftTitle !== version.title) {
      setHistory((prev) => [...prev.slice(-5), { title: draftTitle, summary: draftSummary, html: latestHtml }]);
    }
    setDraftTitle(version.title);
    setDraftSummary(version.summary);
    syncEditorHtml(version.html, version.summary);
    setActiveVersionId(version.id);
    setVersionAligned(true);
    setPublishedRecord(null);
    setStatusNotice(`已切换至 ${version.label}（${version.instruction}）`);
  }

  function handleUndoVersion() {
    if (!history.length) return;
    const prevSnap = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));
    setDraftTitle(prevSnap.title);
    setDraftSummary(prevSnap.summary);
    syncEditorHtml(prevSnap.html, prevSnap.summary);
    setVersionAligned(false);
    setPublishedRecord(null);
    setStatusNotice("已撤销并返回上一版本");
  }

  function requestCommit(action) {
    const latestHtml = editorRef.current?.innerHTML || currentHtmlRef.current;
    const remaining = countPlaceholders(latestHtml, draftSummary);
    setPlaceholderCount(remaining);
    if (remaining > 0) {
      setInterceptAction(action);
      return;
    }
    executeCommit(action, { stripUnfilledPlaceholders: false });
  }

  function executeCommit(action, { stripUnfilledPlaceholders }) {
    const latestHtml = editorRef.current?.innerHTML || currentHtmlRef.current;
    const { html: cleanHtml, summary: cleanSummary } = stripPreviewMarkup(latestHtml, draftSummary, {
      stripUnfilledPlaceholders,
    });
    const finalTitle = draftTitle.trim() || form.productName.trim() || "未命名产品";
    const matchedIndustry = draftMeta?.industryName || "通用工业品";
    setInterceptAction(null);

    const payload = {
      bizId: publishedRecord?.id || "",
      title: finalTitle,
      categoryName: form.categoryName || "产品中心",
      industry: matchedIndustry,
      sku: "",
      model: "",
      weight: "",
      volume: "",
      delivery: "",
      summary: cleanSummary,
      contentHtml: cleanHtml,
      publishTime: "",
      aiOptimized: true,
      aiTag: "AI生成",
      thumb: form.categoryName.includes("螺母") ? "nut" : form.categoryName.includes("紧固件") ? "bolt" : "photo",
    };

    if (action === "editor") {
      onClose?.();
      onOpenEditor?.(payload);
      return;
    }

    const saved = publishProductRecord(payload, {
      aiOptimized: true,
      aiTag: "AI生成",
      contentThin: false,
    });
    setPublishedRecord(saved);
    onPublished?.(saved);
  }

  function hasUnsavedInput() {
    return Boolean(
      form.productName.trim() ||
        form.rawMaterial.trim() ||
        form.specs.trim() ||
        form.highlightsAndScenes.trim() ||
        form.serviceAndDelivery.trim() ||
        form.specialCompliance.trim() ||
        form.images.length,
    );
  }

  function requestClose() {
    if (phase === "generating") {
      stopGenerate();
      return;
    }
    if (!publishedRecord && (phase === "ready" || hasUnsavedInput())) {
      setCloseConfirmOpen(true);
      return;
    }
    onClose?.();
  }

  requestCloseRef.current = requestClose;

  if (!open) return null;

  const steps = buildSteps(form.images.length > 0, form.enableWebSearch);
  const sourcePreview = [form.rawMaterial.replace(/\s+/g, " ").trim(), form.uploadedFileName]
    .filter(Boolean)
    .join(" · ");
  const modalSize = phase === "ready" ? "is-wide" : phase === "generating" ? "is-narrow" : "is-form";

  const dialogNode = (
    <div
      className="pdp-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-create-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div className={`pdp-modal ${modalSize}`} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <header className="pdp-modal-head">
          <div className="pdp-head-left">
            {phase === "ready" ? (
              <button
                type="button"
                className="pdp-back-btn"
                onClick={() => {
                  setPublishedRecord(null);
                  setPhase("idle");
                }}
              >
                返回修改资料并重新生成
              </button>
            ) : (
              <AiSpark />
            )}
            <h2 id="pdp-create-title" className="pdp-head-title">
              {phase === "ready" ? "详情预览" : "AI生成产品详情"}
            </h2>
            {phase === "ready" && versions.length > 0 && (
              <>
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
              {!versionAligned && <span className="pdp-version-hint">手改未记版本</span>}
              </>
            )}
          </div>

          <div className="pdp-head-right">
            {phase === "idle" && (
              <div className="pdp-head-presets">
                {PRODUCT_DEMO_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="pdp-ghost-btn"
                    onClick={() => applyDemoPreset(preset)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            )}

            {phase === "ready" && (
              <>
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
                {history.length > 0 && (
                  <button
                    type="button"
                    className="pdp-btn is-sm"
                    onClick={handleUndoVersion}
                  >
                    撤销 ({history.length})
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              className="pdp-icon-close"
              aria-label="关闭弹窗"
              onClick={requestClose}
            >
              ×
            </button>
          </div>
        </header>

        {/* Body */}
        <div className="pdp-modal-body">
          {/* STAGE 1: 聚焦单栏表单（前置测试环境 Skill 全部待补充资料） */}
          {phase === "idle" && (
            <div className="pdp-form-body">
              <div className="pdp-form-stack">
                {/* 1. 原始资料（收起态槽位 + AI 自动提取填表） */}
                <div className="pdp-field">
                  <div className="pdp-label-row">
                    <span className="pdp-label">原始资料</span>
                    <span className="pdp-label-side">
                      {uploadNotice && <span className="pdp-ok-mini">{uploadNotice}</span>}
                      {rawOpen ? (
                        <button type="button" className="pdp-link-btn" onClick={() => setRawOpen(false)}>
                          收起
                        </button>
                      ) : (
                        <span className="pdp-opt">选填</span>
                      )}
                    </span>
                  </div>
                  {rawOpen ? (
                    <div className="pdp-source-box">
                      <textarea
                        className="pdp-textarea"
                        rows={3}
                        value={form.rawMaterial}
                        placeholder="粘贴产品手册、参数表、报价单或聊天介绍，支持 AI 自动提取到下方表单"
                        onChange={(e) => patchForm({ rawMaterial: e.target.value })}
                      />
                      <div className="pdp-source-actions">
                        {form.uploadedFileName ? (
                          <span className="pdp-file-name" title={form.uploadedFileName}>
                            {form.uploadedFileName}
                            <button
                              type="button"
                              aria-label="移除文档"
                              onClick={() => patchForm({ uploadedFileName: "", uploadedText: "" })}
                            >
                              ×
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="pdp-link-btn"
                            onClick={() => materialFileRef.current?.click()}
                          >
                            上传 Word / PDF / TXT
                          </button>
                        )}
                        <button
                          type="button"
                          className="pdp-extract-btn"
                          disabled={extracting || !form.rawMaterial.trim()}
                          onClick={handleExtractFromMaterial}
                        >
                          {extracting ? "提取中…" : "AI 提取并填入下方"}
                        </button>
                        <input
                          ref={materialFileRef}
                          type="file"
                          accept=".txt,.md,.csv,.doc,.docx,.pdf"
                          hidden
                          onChange={(e) => {
                            handleMaterialFile(e.target.files?.[0]);
                            e.target.value = "";
                          }}
                        />
                      </div>
                    </div>
                  ) : (
                    <button type="button" className="pdp-source-slot" onClick={() => setRawOpen(true)}>
                      {sourcePreview ? (
                        <span className="pdp-source-preview">{sourcePreview}</span>
                      ) : (
                        <span className="pdp-source-empty">+ 粘贴或导入</span>
                      )}
                    </button>
                  )}
                </div>

                {/* 2. 产品名称 */}
                <div className="pdp-field">
                  <label className="pdp-label" htmlFor="pdp-create-name">
                    <span className="pdp-req">*</span>产品名称
                  </label>
                  <input
                    id="pdp-create-name"
                    className={`pdp-input${error ? " is-invalid" : ""}`}
                    value={form.productName}
                    placeholder="如：弹性座封闸阀 DN100 / 304不锈钢外六角螺栓 M8×30"
                    onChange={(e) => patchForm({ productName: e.target.value })}
                  />
                </div>

                {/* 3. 产品分类 */}
                <div className="pdp-field">
                  <label className="pdp-label" htmlFor="pdp-create-cat">
                    <span className="pdp-req">*</span>产品分类
                  </label>
                  <select
                    id="pdp-create-cat"
                    className="pdp-select"
                    value={form.categoryName}
                    onChange={(e) => patchForm({ categoryName: e.target.value })}
                  >
                    {PRODUCT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 4. 产品图片（实拍图 / 参数表 / 铭牌） */}
                <div className="pdp-field">
                  <div className="pdp-label-row">
                    <span className="pdp-label">产品图片</span>
                    <button
                      type="button"
                      className="pdp-link-btn"
                      disabled={form.images.length >= 6}
                      onClick={() => imageFileRef.current?.click()}
                    >
                      + 上传产品图片（{form.images.length}/6）
                    </button>
                    <input
                      ref={imageFileRef}
                      type="file"
                      accept="image/*"
                      multiple
                      hidden
                      onChange={(e) => {
                        handleUploadImages(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </div>
                  {form.images.length > 0 && (
                    <div className="pdp-img-grid">
                      {form.images.map((img) => (
                        <div key={img.id} className="pdp-img-card">
                          <img src={img.url} alt={img.caption || img.name} />
                          <input
                            className="pdp-img-cap"
                            value={img.caption}
                            placeholder="图注"
                            onChange={(e) =>
                              patchForm({
                                images: form.images.map((x) =>
                                  x.id === img.id ? { ...x, caption: e.target.value } : x,
                                ),
                              })
                            }
                          />
                          <button
                            type="button"
                            className="pdp-img-del"
                            aria-label={`移除${img.name}`}
                            onClick={() => removeImage(img.id)}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 6. 规格参数（敏感缺口前置组①：yjpqi） */}
                <div className="pdp-field">
                  <div className="pdp-label-row">
                    <label className="pdp-label" htmlFor="pdp-create-specs">
                      规格参数
                    </label>
                    <span className="pdp-opt">选填</span>
                  </div>
                  <textarea
                    id="pdp-create-specs"
                    className="pdp-textarea"
                    rows={2}
                    value={form.specs}
                    placeholder="型号、尺寸、材质、功率或执行标准，如：DN100、PN16、球墨铸铁、GB/T 24924"
                    onChange={(e) => patchForm({ specs: e.target.value })}
                  />
                </div>

                {/* 7. 核心卖点与应用场景（ysupd + rudao） */}
                <div className="pdp-field">
                  <div className="pdp-label-row">
                    <label className="pdp-label" htmlFor="pdp-create-scenes">
                      核心卖点与应用场景
                    </label>
                    <span className="pdp-opt">选填</span>
                  </div>
                  <textarea
                    id="pdp-create-scenes"
                    className="pdp-textarea"
                    rows={2}
                    value={form.highlightsAndScenes}
                    placeholder="突出优势与适用工况，如：弹性软密封零泄漏、耐腐蚀；用于市政供水管网、泵房"
                    onChange={(e) => patchForm({ highlightsAndScenes: e.target.value })}
                  />
                </div>

                {/* 7. 商务与交付 */}
                <div className="pdp-field">
                  <div className="pdp-label-row">
                    <label className="pdp-label" htmlFor="pdp-create-delivery">
                      商务与交付
                    </label>
                    <span className="pdp-opt">选填</span>
                  </div>
                  <textarea
                    id="pdp-create-delivery"
                    className="pdp-textarea"
                    rows={2}
                    value={form.serviceAndDelivery}
                    placeholder="质保期限、响应时效、包装方式与交期（与知识画像一致可留空）"
                    onChange={(e) => patchForm({ serviceAndDelivery: e.target.value })}
                  />
                </div>

                <div className="pdp-field">
                  <div className="pdp-label-row">
                    <label className="pdp-label" htmlFor="pdp-create-other">
                      其他
                    </label>
                    <span className="pdp-opt">选填</span>
                  </div>
                  <textarea
                    id="pdp-create-other"
                    className="pdp-textarea"
                    rows={2}
                    value={form.specialCompliance}
                    placeholder="如有额外信息请补充，比如认证资质、非标定制、应用限制，或食品/医药的有效成分、适用人群、禁忌事项"
                    onChange={(e) => patchForm({ specialCompliance: e.target.value })}
                  />
                </div>

                {/* 9. 缺资料策略（对齐 Skill 步骤 5 的 A/B 澄清选择） */}
                <div className="pdp-field">
                  <div className="pdp-label-row">
                    <span className="pdp-label" id="pdp-create-strategy-label">
                      缺资料时
                    </span>
                    <div className="pdp-mode-switch" role="radiogroup" aria-labelledby="pdp-create-strategy-label">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={form.strategy === "honest_placeholder"}
                        className={form.strategy === "honest_placeholder" ? "is-on" : ""}
                        onClick={() => patchForm({ strategy: "honest_placeholder" })}
                      >
                        留白待补
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={form.strategy === "general_draft"}
                        className={form.strategy === "general_draft" ? "is-on" : ""}
                        onClick={() => patchForm({ strategy: "general_draft" })}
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

                      <div className="pdp-more-switches">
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
                            aria-checked={form.enableWebSearch}
                            className={`pdp-switch${form.enableWebSearch ? " is-on" : ""}`}
                            onClick={() => patchForm({ enableWebSearch: !form.enableWebSearch })}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STAGE 2 & STAGE 3 */}
          {phase !== "idle" && (
            <main className="pdp-work-pane">
              {phase === "generating" && (
                <div className="pdp-loading-state">
                  <div className="pdp-gen-head">
                    <span className="pdp-spinner" aria-hidden="true" />
                    <div className="pdp-gen-title">正在生成产品详情</div>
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
                  {publishedRecord && (
                    <div className="pdp-done-banner">
                      <div className="pdp-done-text">
                        <strong>已发布上线</strong>
                        <span>「{publishedRecord.name}」已写入产品列表，可前往编辑页继续完善价格、库存与附件</span>
                      </div>
                      <div className="pdp-done-actions">
                        <button
                          type="button"
                          className="pdp-btn is-sm"
                          onClick={() => {
                            onClose?.();
                            onOpenEditor?.(toEditorProduct(publishedRecord));
                          }}
                        >
                          去编辑页
                        </button>
                        <button
                          type="button"
                          className="pdp-btn is-sm"
                          onClick={resetAll}
                        >
                          继续生成下一个
                        </button>
                        <button
                          type="button"
                          className="pdp-btn is-sm is-primary"
                          onClick={onClose}
                        >
                          完成
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="pdp-status-strip">
                    <div className="pdp-status-tags">
                      <span className="pdp-mini-pill">
                        {form.strategy === "honest_placeholder" ? "留白待补" : "先写通用"}
                      </span>
                      <span className="pdp-mini-pill">
                        分类：{form.categoryName}
                      </span>
                      {draftMeta?.uploadedImageCount > 0 && (
                        <span className="pdp-mini-pill is-blue">
                          已融入 {draftMeta.uploadedImageCount} 张配图
                        </span>
                      )}
                      {activeProfileCount > 0 && (
                        <span className="pdp-mini-pill">
                          知识画像 {activeProfileCount}/6
                        </span>
                      )}
                    </div>
                  </div>

                  {placeholderCount > 0 && (
                    <div className="pdp-banner is-amber">
                      <span>
                        <strong>{placeholderCount} 处待补充</strong>（点击正文黄色高亮处可直接填写）
                      </span>
                      <button type="button" className="pdp-btn is-sm" onClick={locateNextPlaceholder}>
                        定位下一处
                      </button>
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

                  <div className={`pdp-canvas-scroll${phonePreview ? " is-phone" : ""}`}>
                    <div className="pdp-canvas-inner">
                      <section className="pdp-summary-card">
                        <div className="pdp-summary-head">
                          <strong>产品名称</strong>
                          <span className="pdp-char-count">{draftTitle.length} 字</span>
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
                          <span className="pdp-char-count">{draftSummary.length} 字</span>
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
                    </div>
                  </div>

                  {/* 底部整稿对话微调条 */}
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
                          disabled={refineBusy}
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
                        disabled={refineBusy}
                        placeholder="输入整稿微调要求，如：突出防腐耐盐雾优势、精简段落"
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
            {error ? (
              <span className="pdp-error-inline">{error}</span>
            ) : (
              <SuiteFooterBar current="product" />
            )}
          </div>
          <div className="pdp-foot-actions">
            {phase === "generating" ? (
              <button type="button" className="pdp-btn is-danger-outline" onClick={stopGenerate}>
                停止
              </button>
            ) : phase === "ready" ? (
              <>
                <button type="button" className="pdp-btn" onClick={requestClose}>
                  {publishedRecord ? "关闭" : "取消"}
                </button>
                <button
                  type="button"
                  className="pdp-btn"
                  disabled={refineBusy}
                  onClick={() => requestCommit("editor")}
                >
                  填入编辑页完善
                </button>
                <button
                  type="button"
                  className="pdp-btn is-primary"
                  disabled={refineBusy}
                  onClick={() => requestCommit("publish")}
                >
                  {publishedRecord ? "更新发布" : "确认并发布产品"}
                </button>
              </>
            ) : (
              <>
                <button type="button" className="pdp-btn" onClick={requestClose}>
                  取消
                </button>
                <button type="button" className="pdp-btn is-primary" onClick={runGenerate}>
                  {draftMeta ? "重新生成" : "生成详情预览"}
                </button>
              </>
            )}
          </div>
        </footer>
      </div>

      {/* 子弹窗 1：点击黄色占位符快捷填空 */}
      {fillingChip && (
        <div className="pdp-submask" onClick={() => setFillingChip(null)}>
          <div className="pdp-subdialog" onClick={(e) => e.stopPropagation()}>
            <h3>补充参数：{fillingChip.label}</h3>
            <p>输入真实可核验的参数或说明，确认后直接替换正文中的黄色占位符。</p>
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
      {interceptAction && (
        <div className="pdp-submask" onClick={() => setInterceptAction(null)}>
          <div className="pdp-subdialog" onClick={(e) => e.stopPropagation()}>
            <h3>检测到 {placeholderCount} 处待补充占位符未填写</h3>
            <p>
              未填写的 <code>【请补充：XX】</code> 占位文案不会直接带入官网上线。可返回补充，或自动剔除未填占位行后再继续。
            </p>
            <div className="pdp-subdialog-actions">
              <button
                type="button"
                className="pdp-btn"
                onClick={() => executeCommit(interceptAction, { stripUnfilledPlaceholders: true })}
              >
                剔除未填项并继续
              </button>
              <button
                type="button"
                className="pdp-btn is-primary"
                onClick={() => {
                  setInterceptAction(null);
                  locateNextPlaceholder();
                }}
              >
                返回继续补充
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 子弹窗 3：未保存离开确认 */}
      {closeConfirmOpen && (
        <div className="pdp-submask" onClick={() => setCloseConfirmOpen(false)}>
          <div className="pdp-subdialog" onClick={(e) => e.stopPropagation()}>
            <h3>{phase === "ready" ? "当前生成的详情尚未保存或发布" : "关闭后将清空已填写内容"}</h3>
            <p>确认放弃本次内容并关闭窗口吗？</p>
            <div className="pdp-subdialog-actions">
              <button type="button" className="pdp-btn" onClick={() => setCloseConfirmOpen(false)}>
                继续编辑
              </button>
              <button
                type="button"
                className="pdp-btn is-danger-outline"
                onClick={() => {
                  setCloseConfirmOpen(false);
                  onClose?.();
                }}
              >
                确认关闭
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return typeof document !== "undefined" ? createPortal(dialogNode, document.body) : dialogNode;
}

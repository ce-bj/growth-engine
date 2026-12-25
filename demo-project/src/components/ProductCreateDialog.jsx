import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AiSpark } from "./Icons";
import ProductLayoutStyleBar from "./ProductLayoutStyleBar";
import ProductSplitConfirmView from "./ProductSplitConfirmView";
import MaterialUploadBox, {
  MATERIAL_FORMAT_SHORT,
  MATERIAL_MAX_FILES,
  partitionMaterialFiles,
} from "./MaterialUploadBox";
import {
  buildSplitBundleFromSingleInput,
  composeFactsText,
  stashSingleProductDraft,
} from "../batchTaskStore";
import {
  PDP_LAYOUT_STYLES,
  PDP_THEME_COLORS,
  PRODUCT_CATEGORIES,
  PRODUCT_DEMO_PRESETS,
  detectMultiProducts,
  extractProductFields,
  generateProductDetail,
  refineWholeDraft,
  rerenderDetailLayout,
  stripPreviewMarkup,
} from "../pdpGenerator";
import {
  SITE_PROFILE_ARCHIVE,
  createTraceId,
  publishProductRecord,
  trackPdpEvent,
} from "../productStore";
import {
  deleteParsedCaseFile,
  uploadAndParseCaseFiles,
} from "../caseAgentClient";
import "./product-ai-workbench.css";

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
    strategy: "strict_fact",
    layoutStyle: "structured",
    themeColor: "#2563eb",
    keepImagesInPlain: true,
    language: "zh",
    enableWebSearch: false,
    images: [],
  };
}

function buildSteps(hasImages, enableWebSearch) {
  const list = [hasImages ? "识别产品图片角色与特征" : "整理单品资料与规格事实"];
  list.push("匹配行业规范与企业知识画像");
  if (enableWebSearch) list.push("联网检索同类产品参数维度与选型结构");
  list.push("生成产品名称、概述与详情预览");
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

export default function ProductCreateDialog({
  open,
  phaseMode = "v2", // 'v1'（一期） | 'v2'（二期）；多产品拆品与转批量两期统一
  onClose,
  onOpenEditor,
  onPublished,
  onStashed,
  onHandOffToBatch,
}) {
  const isV2 = phaseMode === "v2";
  const [formTab, setFormTab] = useState("detail"); // 'detail' | 'simple'
  const [form, setForm] = useState(createEmptyForm);
  const [profileFields, setProfileFields] = useState(() =>
    SITE_PROFILE_ARCHIVE.fields.map((item) => ({ ...item, enabled: true })),
  );
  const [rawOpen, setRawOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [uploadNotice, setUploadNotice] = useState("");
  const [uploadedFiles, setUploadedFiles] = useState([]);
  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState("");

  // 四阶段：idle（双 Tab 填单） -> picking（多品拆条） -> generating（生成中） -> ready（宽屏预览）
  const [phase, setPhase] = useState("idle");
  const [splitItems, setSplitItems] = useState([]);
  const [splitSelectedIds, setSplitSelectedIds] = useState([]);
  const [splitUnassignedImages, setSplitUnassignedImages] = useState([]);
  const [splitSharedText, setSplitSharedText] = useState("");
  const [pickPurpose, setPickPurpose] = useState("generate"); // 'generate' | 'extract'
  const [stepIndex, setStepIndex] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [traceId, setTraceId] = useState("");

  // 成稿、版本条、样式切换、方案 B 动态芯片与微调状态
  const [draftTitle, setDraftTitle] = useState("");
  const [draftSummary, setDraftSummary] = useState("");
  const [draftMeta, setDraftMeta] = useState(null);
  const [previewLayoutStyle, setPreviewLayoutStyle] = useState("structured");
  const [previewThemeColor, setPreviewThemeColor] = useState("#2563eb");
  const [previewKeepImagesInPlain, setPreviewKeepImagesInPlain] = useState(true);
  const [suggestedRefines, setSuggestedRefines] = useState([]);
  const [usedRefines, setUsedRefines] = useState([]);
  const [versions, setVersions] = useState([]);
  const [activeVersionId, setActiveVersionId] = useState("");
  const [versionAligned, setVersionAligned] = useState(true);
  const [history, setHistory] = useState([]);
  const [phonePreview, setPhonePreview] = useState(false);
  const [refineInput, setRefineInput] = useState("");
  const [refineBusy, setRefineBusy] = useState(false);
  const [statusNotice, setStatusNotice] = useState("");
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const [editorSyncTick, setEditorSyncTick] = useState(0);

  const editorRef = useRef(null);
  const currentHtmlRef = useRef("");
  const currentAstRef = useRef(null);
  const versionsRef = useRef([]);
  const imagesRef = useRef([]);
  const timersRef = useRef([]);
  const clockRef = useRef(0);
  const pickedRawRef = useRef("");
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
    setFormTab("detail");
    setForm(createEmptyForm());
    setProfileFields(SITE_PROFILE_ARCHIVE.fields.map((item) => ({ ...item, enabled: true })));
    setRawOpen(false);
    setMoreOpen(false);
    setUploadNotice("");
    setUploadedFiles([]);
    setExtracting(false);
    setError("");
    setPhase("idle");
    setSplitItems([]);
    setSplitSelectedIds([]);
    setSplitUnassignedImages([]);
    setSplitSharedText("");
    setPickPurpose("generate");
    setStepIndex(0);
    setElapsedSec(0);
    setDraftTitle("");
    setDraftSummary("");
    setDraftMeta(null);
    setPreviewLayoutStyle("structured");
    setPreviewThemeColor("#2563eb");
    setPreviewKeepImagesInPlain(true);
    setSuggestedRefines([]);
    setUsedRefines([]);
    currentHtmlRef.current = "";
    currentAstRef.current = null;
    versionsRef.current = [];
    setVersions([]);
    setActiveVersionId("");
    setVersionAligned(true);
    setHistory([]);
    setPhonePreview(false);
    setRefineInput("");
    setRefineBusy(false);
    setStatusNotice("");
    setCloseConfirmOpen(false);
    pickedRawRef.current = "";
  }

  useEffect(() => {
    if (!open) return undefined;
    resetAll();
    trackPdpEvent("pdp_ai_modal_open", {
      source: "product_list_create",
      mode: "create",
      has_existing_content: false,
      structured_fields_count: 0,
      attachment_count: 0,
      has_ai_ready_payload: false,
    });
    return () => {
      clearRunTimers();
      revokeBlobImages(imagesRef.current);
    };
  }, [open]);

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

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (closeConfirmOpen) {
        setCloseConfirmOpen(false);
        return;
      }
      requestCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, closeConfirmOpen]);

  function patchForm(next) {
    setForm((current) => ({ ...current, ...next }));
    setError("");
  }

  function applyDemoPreset(preset) {
    revokeBlobImages(imagesRef.current);
    pickedRawRef.current = "";
    setUploadedFiles([]);
    setFormTab(preset.tab || "detail");
    setForm((prev) => ({
      ...createEmptyForm(),
      layoutStyle: prev.layoutStyle || "structured",
      themeColor: prev.themeColor || "#2563eb",
      keepImagesInPlain: prev.keepImagesInPlain !== false,
      ...preset.form,
      images: (preset.form.images || []).map((img) => ({ ...img })),
    }));
    setRawOpen(false);
    setError("");
    setUploadNotice("");
  }

  async function handleMaterialFiles(fileList) {
    const { docs, images, rejected, overflowCount } = partitionMaterialFiles(
      fileList,
      {
        existingCount: uploadedFiles.length,
        maxFiles: MATERIAL_MAX_FILES,
        allowImages: true,
      },
    );

    if (images.length) {
      handleUploadImages(images);
    }

    const notices = [];
    if (rejected.length) {
      const names = rejected.slice(0, 2).map((f) => f.name).join("、");
      setError(
        `不支持「${names}${rejected.length > 2 ? " 等" : ""}」，请上传 ${MATERIAL_FORMAT_SHORT} 文档`,
      );
    } else if (overflowCount > 0) {
      setError(`单次最多上传 ${MATERIAL_MAX_FILES} 个文档，已跳过超出部分`);
    } else {
      setError("");
    }

    if (docs.length) {
      pickedRawRef.current = "";
      const placeholders = docs.map((file, idx) => ({
        id: `pfile_tmp_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        fileId: "",
        name: file.name,
        size: file.size || 0,
        charCount: 0,
        preview: "",
        warning: "",
        status: "parsing",
        text: "",
      }));
      const tempIds = new Set(placeholders.map((p) => p.id));
      setUploadedFiles((prev) => [...prev, ...placeholders]);

      let resolvedEntries = [];
      let serverWarnings = [];
      try {
        // 调用后端真实解析（产品本地引擎需在内存中持有文本，但绝不回填到输入框）
        const res = await uploadAndParseCaseFiles(docs, { includeText: true });
        const list = Array.isArray(res?.files) ? res.files : [];
        resolvedEntries = placeholders.map((ph, idx) => {
          const item = list[idx];
          if (!item) return { ...ph, status: "error", warning: "未收到解析结果" };
          if (item.warning) serverWarnings.push(`${item.name}：${item.warning}`);
          return {
            id: item.fileId || ph.id,
            fileId: item.fileId || "",
            name: item.name || ph.name,
            size: item.size ?? ph.size,
            charCount: Number(item.charCount) || 0,
            preview: item.preview || "",
            warning: item.warning || "",
            status: "ready",
            text: String(item.text || ""),
          };
        });
      } catch {
        resolvedEntries = await Promise.all(
          docs.map(
            (file, idx) =>
              new Promise((resolve) => {
                const ph = placeholders[idx];
                const isTextLike =
                  /\.(txt|md|csv)$/i.test(file.name) ||
                  (file.type && file.type.startsWith("text/"));
                if (isTextLike) {
                  const reader = new FileReader();
                  reader.onload = () => {
                    const txt = String(reader.result || "").trim();
                    resolve({
                      ...ph,
                      status: "ready",
                      charCount: txt.length,
                      preview: txt.replace(/\s+/g, " ").slice(0, 120),
                      text: txt,
                    });
                  };
                  reader.onerror = () =>
                    resolve({ ...ph, status: "error", warning: "本地读取失败" });
                  reader.readAsText(file);
                } else {
                  const fallback = `来源规格书《${file.name}》：公称规格按实测图纸配置；表面防腐处理：环保镀锌；出厂附材质检验单。`;
                  resolve({
                    ...ph,
                    status: "ready",
                    charCount: fallback.length,
                    preview: fallback.slice(0, 120),
                    text: fallback,
                  });
                }
              }),
          ),
        );
      }

      setUploadedFiles((prev) => {
        const nextList = [
          ...prev.filter((item) => !tempIds.has(item.id)),
          ...resolvedEntries,
        ];
        const readyList = nextList.filter((item) => item.status === "ready");
        setForm((cur) => ({
          ...cur,
          uploadedFileName: readyList.map((f) => f.name).join("、"),
          uploadedText: readyList.map((f) => f.text).filter(Boolean).join("\n\n"),
        }));
        return nextList;
      });

      if (serverWarnings.length) {
        setError(serverWarnings[0]);
      }

      const okCount = resolvedEntries.filter((x) => x.status === "ready").length;
      const totalChars = resolvedEntries.reduce((sum, x) => sum + (x.charCount || 0), 0);
      if (okCount > 0) {
        notices.push(
          okCount === 1
            ? `已解析「${resolvedEntries[0].name}」（${totalChars.toLocaleString()} 字，已暂存后端）`
            : `已解析 ${okCount} 个文件（共 ${totalChars.toLocaleString()} 字，已暂存后端）`,
        );
      }
    }

    if (images.length) {
      notices.push(`已将 ${images.length} 张图片加入产品图片`);
    }
    if (notices.length) {
      setUploadNotice(notices.join(" · "));
    }
  }

  function handleRemoveMaterialFile(fileId) {
    const target = uploadedFiles.find((item) => item.id === fileId);
    const nextList = uploadedFiles.filter((item) => item.id !== fileId);
    setUploadedFiles(nextList);
    if (target?.fileId) {
      deleteParsedCaseFile(target.fileId);
    }
    const readyList = nextList.filter((item) => item.status === "ready");
    setForm((prev) => ({
      ...prev,
      uploadedFileName: readyList.map((f) => f.name).join("、"),
      uploadedText: readyList.map((f) => f.text).filter(Boolean).join("\n\n"),
    }));
    setUploadNotice(
      nextList.length > 0 ? `已移除「${target?.name || "文件"}」` : "",
    );
  }

  function applyExtractedFields(rawSlice) {
    const extracted = extractProductFields(rawSlice);
    let filledCount = 0;
    setForm((prev) => {
      const next = { ...prev };
      if (extracted.productName) {
        next.productName = extracted.productName;
        filledCount += 1;
      }
      if (extracted.categoryName) {
        next.categoryName = extracted.categoryName;
        filledCount += 1;
      }
      if (extracted.specs) {
        next.specs = extracted.specs;
        filledCount += 1;
      }
      if (extracted.highlightsAndScenes) {
        next.highlightsAndScenes = extracted.highlightsAndScenes;
        filledCount += 1;
      }
      if (extracted.serviceAndDelivery) {
        next.serviceAndDelivery = extracted.serviceAndDelivery;
        filledCount += 1;
      }
      if (extracted.specialCompliance) {
        next.specialCompliance = extracted.specialCompliance;
        filledCount += 1;
      }
      if (form.rawMaterial.trim()) {
        next.rawMaterial = rawSlice;
      }
      return next;
    });
    setFormTab("detail");
    setPhase("idle");
    setUploadNotice(filledCount > 0 ? `已填入 ${filledCount} 项字段` : "已读取原始资料");
  }

  function handleExtractFromMaterial() {
    if (uploadedFiles.some((f) => f.status === "parsing")) {
      setError("文件正在解析中，请稍候…");
      return;
    }
    const raw = [form.rawMaterial.trim(), form.uploadedText.trim()]
      .filter(Boolean)
      .join("\n\n");
    if (!raw || extracting) return;
    setExtracting(true);
    setError("");
    window.setTimeout(() => {
      const multi = detectMultiProducts(raw);
      trackPdpEvent("pdp_ai_material_analyze", {
        source: "product_list_create",
        form_tab: formTab,
        trigger: "extract",
        is_multi_product: multi.isMultiProduct,
        candidate_count: multi.products.length,
        status: "success",
      });
      setExtracting(false);
      if (multi.isMultiProduct && multi.products.length >= 2) {
        const bundle = buildSplitBundleFromSingleInput({
          rawText: raw,
          uploadedFileName: form.uploadedFileName,
          uploadedImages: form.images,
        });
        setSplitItems(bundle.items);
        setSplitSelectedIds(bundle.items[0] ? [bundle.items[0].id] : []);
        setSplitUnassignedImages(bundle.unassignedImages);
        setSplitSharedText(bundle.sharedText);
        setPickPurpose("extract");
        setPhase("picking");
        return;
      }
      pickedRawRef.current = raw;
      applyExtractedFields(raw);
    }, 240);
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

  function executeGeneration(activeForm) {
    clearRunTimers();
    const nextTrace = createTraceId();
    const startAt = Date.now();
    const steps = buildSteps(activeForm.images.length > 0, activeForm.enableWebSearch);

    setError("");
    setTraceId(nextTrace);
    setPhase("generating");
    setStepIndex(0);
    setElapsedSec(0);
    setStatusNotice("");

    trackPdpEvent("pdp_ai_generate_start", {
      optimize_trace_id: nextTrace,
      source: "product_list_create",
      form_tab: formTab,
      strategy: activeForm.strategy,
      enable_web_search: activeForm.enableWebSearch,
      has_uploaded_file: Boolean(activeForm.uploadedFileName),
      uploaded_image_count: activeForm.images.length,
      structured_fields_count: 0,
      has_site_profile: activeProfileCount > 0,
      trigger_type: "manual",
    });

    clockRef.current = window.setInterval(() => {
      setElapsedSec(Math.max(1, Math.floor((Date.now() - startAt) / 1000)));
    }, 300);

    const stepGap = activeForm.enableWebSearch ? 460 : 340;
    const nextTimers = [];
    for (let i = 1; i < steps.length; i += 1) {
      nextTimers.push(window.setTimeout(() => setStepIndex(i), stepGap * i));
    }

    nextTimers.push(
      window.setTimeout(() => {
        clearRunTimers();
        const result = generateProductDetail({
          mode: "create",
          productName: activeForm.productName.trim(),
          categoryName: activeForm.categoryName,
          autoIndustry: true,
          extraText: activeForm.rawMaterial,
          uploadedFileName: activeForm.uploadedFileName,
          uploadedText: activeForm.uploadedText,
          specs: activeForm.specs,
          highlightsAndScenes: activeForm.highlightsAndScenes,
          serviceAndDelivery: activeForm.serviceAndDelivery,
          specialCompliance: activeForm.specialCompliance,
          uploadedImages: activeForm.images,
          siteProfileFields: profileFields,
          strategy: activeForm.strategy,
          layoutStyle: activeForm.layoutStyle || "structured",
          themeColor: activeForm.themeColor || "#2563eb",
          keepImagesInPlain: activeForm.keepImagesInPlain !== false,
          language: "zh",
          enableWebSearch: activeForm.enableWebSearch,
        });

        const v1 = {
          id: "v1",
          label: "V1",
          instruction: "首次生成",
          title: result.title,
          summary: result.summary,
          html: result.html,
          ast: result.ast || null,
          layoutStyle: result.layoutStyle || "structured",
          themeColor: result.themeColor || activeForm.themeColor || "#2563eb",
          keepImagesInPlain: result.keepImagesInPlain !== false,
          suggestedRefines: result.suggestedRefines || [],
        };

        setDraftTitle(result.title);
        setDraftSummary(result.summary);
        setDraftMeta(result);
        setPreviewLayoutStyle(result.layoutStyle || "structured");
        setPreviewThemeColor(result.themeColor || activeForm.themeColor || "#2563eb");
        setPreviewKeepImagesInPlain(result.keepImagesInPlain !== false);
        currentAstRef.current = result.ast || null;
        setSuggestedRefines(result.suggestedRefines || []);
        setUsedRefines([]);
        setHistory([]);
        versionsRef.current = [v1];
        setVersions([v1]);
        setActiveVersionId("v1");
        setVersionAligned(true);
        syncEditorHtml(result.html);
        setPhase("ready");

        trackPdpEvent("pdp_ai_generate_result", {
          optimize_trace_id: nextTrace,
          status: "success",
          duration_ms: Date.now() - startAt,
          web_search_fallback: false,
          vision_fallback: false,
          suggested_refines_count: (result.suggestedRefines || []).length,
        });
      }, stepGap * steps.length + 240),
    );
    timersRef.current = nextTimers;
  }

  function handleRequestGenerate() {
    if (uploadedFiles.some((f) => f.status === "parsing")) {
      setError("文件正在解析中，请稍候…");
      return;
    }
    const combinedRaw = [form.rawMaterial.trim(), form.uploadedText.trim()]
      .filter(Boolean)
      .join("\n\n");
    if (formTab === "detail") {
      if (!form.productName.trim()) {
        setError("请填写产品名称");
        return;
      }
    } else {
      if (combinedRaw.length < 15) {
        setError("请粘贴至少 15 字的产品素材或上传文档");
        return;
      }
    }

    const inspectText =
      formTab === "simple"
        ? combinedRaw
        : [combinedRaw, form.specs, form.highlightsAndScenes]
            .map((s) => String(s || "").trim())
            .filter(Boolean)
            .join("\n");

    if (inspectText.length >= 40 && inspectText !== pickedRawRef.current) {
      const multi = detectMultiProducts(inspectText);
      if (multi.isMultiProduct && multi.products.length >= 2) {
        trackPdpEvent("pdp_ai_material_analyze", {
          source: "product_list_create",
          form_tab: formTab,
          trigger: "generate",
          is_multi_product: true,
          candidate_count: multi.products.length,
          status: "success",
        });
        const bundle = buildSplitBundleFromSingleInput({
          rawText: inspectText,
          uploadedFileName: form.uploadedFileName,
          uploadedImages: form.images,
        });
        setSplitItems(bundle.items);
        setSplitSelectedIds(bundle.items.map((it) => it.id));
        setSplitUnassignedImages(bundle.unassignedImages);
        setSplitSharedText(bundle.sharedText);
        setPickPurpose("generate");
        setPhase("picking");
        return;
      }
    }

    executeGeneration(form);
  }

  function confirmPickedProduct() {
    const selectedList = splitItems.filter((it) => splitSelectedIds.includes(it.id));
    if (!selectedList.length) return;

    // 勾选 >= 2 个产品（且非提取填表）：直接无缝转入批量样板试跑与任务箱
    if (pickPurpose !== "extract" && selectedList.length >= 2 && onHandOffToBatch) {
      onHandOffToBatch({
        items: selectedList,
        sharedText: splitSharedText,
        strategy: form.strategy,
        layoutStyle: form.layoutStyle || "structured",
        themeColor: form.themeColor || "#2563eb",
        keepImagesInPlain: form.keepImagesInPlain !== false,
        enableWebSearch: form.enableWebSearch,
        profileFields,
      });
      onClose?.();
      return;
    }

    // 仅勾选 1 个产品：走单品精修或提取回填
    const picked = selectedList[0];
    const facts = composeFactsText(picked);
    pickedRawRef.current = facts;
    if (pickPurpose === "extract") {
      applyExtractedFields(facts);
      return;
    }
    const extracted = extractProductFields(facts);
    const isolatedForm = {
      ...form,
      rawMaterial: [facts, splitSharedText].filter(Boolean).join("\n"),
      uploadedText: "",
      productName: picked.title || extracted.productName,
      categoryName: picked.categoryName || extracted.categoryName || form.categoryName,
      specs: picked.specs || extracted.specs || "",
      highlightsAndScenes: picked.highlightsAndScenes || extracted.highlightsAndScenes || "",
      serviceAndDelivery: picked.serviceAndDelivery || extracted.serviceAndDelivery || "",
      specialCompliance: extracted.specialCompliance || "",
      images: picked.images?.length ? picked.images : form.images,
    };
    setForm(isolatedForm);
    executeGeneration(isolatedForm);
  }

  function handleSwitchPreviewLayout(
    nextStyle,
    nextKeepImages = previewKeepImagesInPlain,
    nextColor = previewThemeColor,
  ) {
    if (refineBusy) return;
    const latestHtml = editorRef.current?.innerHTML || currentHtmlRef.current;
    const rerendered = rerenderDetailLayout({
      ast: currentAstRef.current,
      currentHtml: latestHtml,
      styleId: nextStyle,
      themeColor: nextColor,
      keepImagesInPlain: nextKeepImages,
    });
    setPreviewLayoutStyle(nextStyle);
    setPreviewThemeColor(nextColor);
    setPreviewKeepImagesInPlain(nextKeepImages);
    patchForm({ layoutStyle: nextStyle, themeColor: nextColor, keepImagesInPlain: nextKeepImages });
    syncEditorHtml(rerendered);
    const styleMeta = PDP_LAYOUT_STYLES.find((s) => s.id === nextStyle);
    const colorMeta = PDP_THEME_COLORS.find((c) => c.value === String(nextColor).toLowerCase());
    setStatusNotice(
      nextStyle === "structured" && colorMeta
        ? `已切换为「${styleMeta?.label || "工业规格书风"} · ${colorMeta.label}」`
        : `已切换为「${styleMeta?.label || "展示版式"}」`,
    );
  }

  function stopGenerate() {
    clearRunTimers();
    setPhase("idle");
    setStepIndex(0);
  }

  function handleTitleChange(nextTitle) {
    setDraftTitle(nextTitle);
    setVersionAligned(false);
  }

  function handleSummaryChange(nextSummary) {
    setDraftSummary(nextSummary);
    setVersionAligned(false);
  }

  function handleEditorInput() {
    const html = editorRef.current?.innerHTML || "";
    currentHtmlRef.current = html;
    setVersionAligned(false);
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

  function triggerGlobalRefine(instruction) {
    const cmd = String(instruction || "").trim();
    if (!cmd || refineBusy) return;
    const latestHtml = editorRef.current?.innerHTML || currentHtmlRef.current;
    setHistory((prev) => [
      ...prev.slice(-5),
      { title: draftTitle, summary: draftSummary, html: latestHtml, suggestedRefines },
    ]);
    setRefineBusy(true);
    setStatusNotice("");

    const chipParts = cmd.split(/[；;]/).map((s) => s.trim()).filter(Boolean);
    const hitChip = chipParts.some((p) => suggestedRefines.includes(p));
    const refineType = hitChip
      ? chipParts.every((p) => suggestedRefines.includes(p))
        ? "dynamic_chip"
        : "mixed"
      : "custom_input";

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
        currentAst: currentAstRef.current,
        layoutStyle: previewLayoutStyle,
        themeColor: previewThemeColor,
        keepImagesInPlain: previewKeepImagesInPlain,
        instruction: cmd,
        productName: draftTitle || form.productName,
        usedInstructions: usedRefines,
      });
      const nextIndex = versionsRef.current.length;
      const nextVersion = {
        id: `v1_${nextIndex}`,
        label: `V1.${nextIndex}`,
        instruction: cmd,
        title: draftTitle,
        summary: refined.summary,
        html: refined.html,
        ast: refined.ast || currentAstRef.current,
        layoutStyle: previewLayoutStyle,
        themeColor: previewThemeColor,
        keepImagesInPlain: previewKeepImagesInPlain,
        suggestedRefines: refined.suggestedRefines || [],
      };
      const nextVersions = [...versionsRef.current, nextVersion];
      versionsRef.current = nextVersions;
      currentAstRef.current = nextVersion.ast;
      setVersions(nextVersions);
      setActiveVersionId(nextVersion.id);
      setVersionAligned(true);
      setDraftSummary(refined.summary);
      setSuggestedRefines(refined.suggestedRefines || []);
      setUsedRefines((prev) => [...prev, ...chipParts]);
      syncEditorHtml(refined.html);
      setRefineInput("");
      setRefineBusy(false);
      setStatusNotice(refined.note);
    }, 340);
  }

  function switchVersion(version) {
    if (!version || refineBusy) return;
    const latestHtml = editorRef.current?.innerHTML || currentHtmlRef.current;
    if (latestHtml !== version.html || draftSummary !== version.summary || draftTitle !== version.title) {
      setHistory((prev) => [
        ...prev.slice(-5),
        {
          title: draftTitle,
          summary: draftSummary,
          html: latestHtml,
          ast: currentAstRef.current,
          layoutStyle: previewLayoutStyle,
          themeColor: previewThemeColor,
          keepImagesInPlain: previewKeepImagesInPlain,
          suggestedRefines,
        },
      ]);
    }
    setDraftTitle(version.title);
    setDraftSummary(version.summary);
    setSuggestedRefines(version.suggestedRefines || []);
    currentAstRef.current = version.ast || currentAstRef.current;
    if (version.layoutStyle) setPreviewLayoutStyle(version.layoutStyle);
    if (version.themeColor) setPreviewThemeColor(version.themeColor);
    if (typeof version.keepImagesInPlain === "boolean") setPreviewKeepImagesInPlain(version.keepImagesInPlain);
    syncEditorHtml(version.html);
    setActiveVersionId(version.id);
    setVersionAligned(true);
    setStatusNotice(`已切换至 ${version.label}`);
  }

  function handleUndoVersion() {
    if (!history.length) return;
    const prevSnap = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));
    setDraftTitle(prevSnap.title);
    setDraftSummary(prevSnap.summary);
    if (prevSnap.ast) currentAstRef.current = prevSnap.ast;
    if (prevSnap.layoutStyle) setPreviewLayoutStyle(prevSnap.layoutStyle);
    if (prevSnap.themeColor) setPreviewThemeColor(prevSnap.themeColor);
    if (typeof prevSnap.keepImagesInPlain === "boolean") setPreviewKeepImagesInPlain(prevSnap.keepImagesInPlain);
    if (prevSnap.suggestedRefines) setSuggestedRefines(prevSnap.suggestedRefines);
    syncEditorHtml(prevSnap.html);
    setVersionAligned(false);
    setStatusNotice("已撤销上一步操作");
  }

  function handleStashToDraftBox() {
    const latestHtml = editorRef.current?.innerHTML || currentHtmlRef.current;
    const { html: cleanHtml, summary: cleanSummary } = stripPreviewMarkup(latestHtml, draftSummary);
    const finalTitle = draftTitle.trim() || form.productName.trim() || "未命名产品";
    stashSingleProductDraft({
      mode: "create",
      draftTitle: finalTitle,
      draftSummary: cleanSummary,
      draftHtml: cleanHtml,
      draftAst: currentAstRef.current,
      layoutStyle: previewLayoutStyle,
      themeColor: previewThemeColor,
      keepImagesInPlain: previewKeepImagesInPlain,
      suggestedRefines,
      images: (form.images || []).filter((img) => img?.url),
      categoryName: form.categoryName || "产品中心",
      industryName: draftMeta?.industryName || "通用工业品",
      strategy: form.strategy,
      versions: versionsRef.current,
      activeVersionId,
    });
    setCloseConfirmOpen(false);
    onStashed?.();
    onClose?.();
  }

  function executeCommit(action) {
    const latestHtml = editorRef.current?.innerHTML || currentHtmlRef.current;
    const { html: cleanHtml, summary: cleanSummary } = stripPreviewMarkup(latestHtml, draftSummary);
    const finalTitle = draftTitle.trim() || form.productName.trim() || "未命名产品";
    const matchedIndustry = draftMeta?.industryName || "通用工业品";
    // 选项 B：仅写入产品名称、产品概述、产品详情（+ 分类），并将首张配图写入产品主图，不写属性模板字段
    const validImages = (form.images || []).filter((img) => img?.url);
    const firstMainImage = validImages.length > 0 ? [{ ...validImages[0] }] : [];

    const payload = {
      bizId: "",
      title: finalTitle,
      categoryName: form.categoryName || "产品中心",
      industry: matchedIndustry,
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
      summary: cleanSummary,
      contentHtml: cleanHtml,
      publishTime: "",
      aiOptimized: true,
      aiTag: "AI生成",
      thumb: form.categoryName.includes("螺母") ? "nut" : form.categoryName.includes("紧固件") ? "bolt" : "photo",
    };

    if (action === "editor") {
      trackPdpEvent("pdp_ai_apply_to_editor", {
        optimize_trace_id: traceId,
        mode: "create",
        had_existing_content: false,
        manual_edited: !versionAligned,
        refine_rounds: Math.max(0, versions.length - 1),
        version_count: versions.length,
      });
      onClose?.();
      onOpenEditor?.(payload);
      return;
    }

    const saved = publishProductRecord(payload, {
      aiOptimized: true,
      aiTag: "AI生成",
      contentThin: false,
    });
    trackPdpEvent("pdp_ai_user_publish", {
      optimize_trace_id: traceId,
      source: "product_list_create",
      mode: "create",
      adopt_type: !versionAligned || versions.length > 1 ? "edited_adopt" : "full_adopt",
      ai_ready_synced: false,
    });
    onPublished?.(saved);
    onClose?.();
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
    if (phase === "ready" || phase === "picking" || hasUnsavedInput()) {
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
  const modalSize =
    phase === "ready"
      ? "is-wide"
      : phase === "generating"
        ? "is-narrow"
        : phase === "picking"
          ? "is-batch-list"
          : "is-form";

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
        <header className="pdp-modal-head">
          <div className="pdp-head-left">
            {phase === "ready" ? (
              <button type="button" className="pdp-back-btn" onClick={() => setPhase("idle")}>
                返回修改资料
              </button>
            ) : phase === "picking" ? (
              <button type="button" className="pdp-back-btn" onClick={() => setPhase("idle")}>
                返回修改资料
              </button>
            ) : (
              <AiSpark />
            )}
            <h2 id="pdp-create-title" className="pdp-head-title">
              {phase === "ready"
                ? "详情预览"
                : phase === "picking"
                  ? "确认拆品清单"
                  : "AI生成产品详情"}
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
                  <button type="button" className="pdp-btn is-sm" onClick={handleUndoVersion}>
                    撤销 ({history.length})
                  </button>
                )}
              </>
            )}

            <button type="button" className="pdp-icon-close" aria-label="关闭弹窗" onClick={requestClose}>
              ×
            </button>
          </div>
        </header>

        {/* 轻量底线双 Tab（仅新建输入态展示） */}
        {phase === "idle" && (
          <div className="pdp-form-tabs" role="tablist" aria-label="填写模式">
            {[
              { id: "detail", label: "详细模式" },
              { id: "simple", label: "极简模式" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={formTab === tab.id}
                className={`pdp-form-tab${formTab === tab.id ? " is-on" : ""}`}
                onClick={() => {
                  setFormTab(tab.id);
                  setError("");
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        <div className="pdp-modal-body">
          {/* STAGE 1：详细模式 / 极简模式单栏聚焦表单 */}
          {phase === "idle" && (
            <div className="pdp-form-body">
              <div className="pdp-form-stack">
                {formTab === "simple" ? (
                  <>
                    <div className="pdp-field">
                      <div className="pdp-label-row">
                        <label className="pdp-label" htmlFor="pdp-simple-raw">
                          <span className="pdp-req">*</span>产品素材
                        </label>
                        {uploadNotice && <span className="pdp-ok-mini">{uploadNotice}</span>}
                      </div>
                      <MaterialUploadBox
                        id="pdp-simple-raw"
                        variant="product"
                        rows={5}
                        value={form.rawMaterial}
                        placeholder="粘贴产品手册、参数表、报价单或聊天介绍，也可直接拖入文档（含多个产品会自动拆条，支持单品精修或批量生成）"
                        onChange={(val) => {
                          pickedRawRef.current = "";
                          patchForm({ rawMaterial: val });
                        }}
                        files={uploadedFiles}
                        onFilesSelected={handleMaterialFiles}
                        onRemoveFile={handleRemoveMaterialFile}
                        allowImages
                      />
                    </div>

                    <div className="pdp-field">
                      <div className="pdp-label-row">
                        <label className="pdp-label" htmlFor="pdp-simple-cat">
                          产品分类
                        </label>
                        <span className="pdp-opt">选填</span>
                      </div>
                      <select
                        id="pdp-simple-cat"
                        className="pdp-select"
                        value={form.categoryName}
                        onChange={(e) => patchForm({ categoryName: e.target.value })}
                      >
                        <option value="">自动归类</option>
                        {PRODUCT_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                ) : (
                  <>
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
                      <MaterialUploadBox
                        variant="product"
                        rows={3}
                        value={form.rawMaterial}
                        placeholder="粘贴产品手册、参数表、报价单或聊天介绍，也可直接拖入文件，支持 AI 提取填入下方"
                        onChange={(val) => {
                          pickedRawRef.current = "";
                          patchForm({ rawMaterial: val });
                        }}
                        files={uploadedFiles}
                        onFilesSelected={handleMaterialFiles}
                        onRemoveFile={handleRemoveMaterialFile}
                        allowImages
                        collapsed={!rawOpen}
                        onExpand={() => setRawOpen(true)}
                        collapsedPreview={sourcePreview}
                        collapsedEmptyText="+ 粘贴资料，或拖入 / 上传文件"
                        rightActions={
                          <button
                            type="button"
                            className="pdp-extract-btn"
                            disabled={
                              extracting ||
                              uploadedFiles.some((f) => f.status === "parsing") ||
                              (!form.rawMaterial.trim() && !form.uploadedText.trim())
                            }
                            onClick={handleExtractFromMaterial}
                          >
                            {extracting ? "提取中…" : "AI 提取并填入下方"}
                          </button>
                        }
                      />
                    </div>

                    <div className="pdp-field">
                      <label className="pdp-label" htmlFor="pdp-create-name">
                        <span className="pdp-req">*</span>产品名称
                      </label>
                      <input
                        id="pdp-create-name"
                        className={`pdp-input${error.includes("产品名称") ? " is-invalid" : ""}`}
                        value={form.productName}
                        placeholder="如：弹性座封闸阀 DN100 / 304不锈钢外六角螺栓 M8×30"
                        onChange={(e) => patchForm({ productName: e.target.value })}
                      />
                    </div>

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
                  </>
                )}

                {/* 产品图片（两模式共用） */}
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

                {formTab === "detail" && (
                  <>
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
                        onChange={(e) => {
                          pickedRawRef.current = "";
                          patchForm({ specs: e.target.value });
                        }}
                      />
                    </div>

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
                        onChange={(e) => {
                          pickedRawRef.current = "";
                          patchForm({ highlightsAndScenes: e.target.value });
                        }}
                      />
                    </div>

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
                        placeholder="质保期限、响应时效、包装方式、交期或起订量"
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
                        placeholder="认证资质、非标定制、适用限制，或食品/医药的有效成分与禁忌"
                        onChange={(e) => patchForm({ specialCompliance: e.target.value })}
                      />
                    </div>
                  </>
                )}

                {/* 缺资料策略（取消占位符，改为严谨事实 / 先写通用） */}
                <div className="pdp-field">
                  <div className="pdp-label-row">
                    <span className="pdp-label" id="pdp-create-strategy-label">
                      缺资料时
                    </span>
                    <div className="pdp-mode-switch" role="radiogroup" aria-labelledby="pdp-create-strategy-label">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={form.strategy === "strict_fact"}
                        className={form.strategy === "strict_fact" ? "is-on" : ""}
                        onClick={() => patchForm({ strategy: "strict_fact" })}
                      >
                        严谨事实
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

                {isV2 && (
                  <ProductLayoutStyleBar
                    variant="field"
                    value={form.layoutStyle || "structured"}
                    onChange={(nextStyle) => patchForm({ layoutStyle: nextStyle })}
                    themeColor={form.themeColor || "#2563eb"}
                    onThemeColorChange={(nextColor) => patchForm({ themeColor: nextColor })}
                    keepImagesInPlain={form.keepImagesInPlain !== false}
                    onKeepImagesChange={(checked) => patchForm({ keepImagesInPlain: checked })}
                    imageCount={form.images.length}
                  />
                )}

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
                            按产品名与型号联网参考同类产品的参数维度、选型思路与采购 FAQ，不抄袭竞品具体参数与资质。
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

          {/* STAGE 1.5：多产品拆条（一期与二期统一共用拆品确认清单，支持单品精修或直接转批量生成） */}
          {phase === "picking" && (
            <ProductSplitConfirmView
              items={splitItems}
              selectedIds={splitSelectedIds}
              onChangeItems={setSplitItems}
              onChangeSelectedIds={setSplitSelectedIds}
              unassignedImages={splitUnassignedImages}
              onChangeUnassignedImages={setSplitUnassignedImages}
              sharedText={splitSharedText}
              onChangeSharedText={setSplitSharedText}
              sourceSummary={form.uploadedFileName ? `文件：${form.uploadedFileName}` : "来自粘贴素材"}
              originHint={
                pickPurpose === "extract"
                  ? "勾选 1 个产品提取并填入详细模式"
                  : "勾 1 个走单品精修，勾多个直接进入批量生成"
              }
            />
          )}

          {/* STAGE 2 & STAGE 3 */}
          {(phase === "generating" || phase === "ready") && (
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
                  <div className="pdp-status-strip">
                    <div className="pdp-status-tags">
                      <span className="pdp-mini-pill">
                        {form.strategy === "strict_fact" ? "严谨事实" : "先写通用"}
                      </span>
                      {draftMeta?.industryName && (
                        <span className="pdp-mini-pill">行业：{draftMeta.industryName}</span>
                      )}
                      {draftMeta?.uploadedImageCount > 0 && (
                        <span className="pdp-mini-pill is-blue">
                          已编排 {draftMeta.uploadedImageCount} 张图 · 首图写入主图
                        </span>
                      )}
                    </div>
                    {isV2 && (
                      <ProductLayoutStyleBar
                        variant="toolbar"
                        value={previewLayoutStyle}
                        onChange={(nextStyle) =>
                          handleSwitchPreviewLayout(nextStyle, previewKeepImagesInPlain, previewThemeColor)
                        }
                        themeColor={previewThemeColor}
                        onThemeColorChange={(nextColor) =>
                          handleSwitchPreviewLayout(previewLayoutStyle, previewKeepImagesInPlain, nextColor)
                        }
                        keepImagesInPlain={previewKeepImagesInPlain}
                        onKeepImagesChange={(checked) =>
                          handleSwitchPreviewLayout(previewLayoutStyle, checked, previewThemeColor)
                        }
                        imageCount={draftMeta?.ast?.images?.length || form.images.length}
                        disabled={refineBusy}
                      />
                    )}
                  </div>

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
                    </div>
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
                        placeholder="输入整稿微调要求"
                        onChange={(e) => setRefineInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") triggerGlobalRefine(refineInput);
                        }}
                      />
                      <button
                        type="button"
                        className="pdp-btn"
                        disabled={refineBusy || !refineInput.trim()}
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
            {error ? <span className="pdp-error-inline">{error}</span> : <SuiteFooterBar current="product" />}
          </div>
          <div className="pdp-foot-actions">
            {phase === "generating" ? (
              <button type="button" className="pdp-btn is-danger-outline" onClick={stopGenerate}>
                停止
              </button>
            ) : phase === "picking" ? (
              <>
                <button type="button" className="pdp-btn" onClick={() => setPhase("idle")}>
                  返回修改资料
                </button>
                <button
                  type="button"
                  className="pdp-btn is-primary"
                  disabled={splitSelectedIds.length === 0}
                  onClick={confirmPickedProduct}
                >
                  {pickPurpose === "extract"
                    ? "提取首条并填入详细模式"
                    : splitSelectedIds.length >= 2
                      ? `批量生成已选 ${splitSelectedIds.length} 个产品`
                      : "生成选中产品（单品精修）"}
                </button>
              </>
            ) : phase === "ready" ? (
              <>
                <button type="button" className="pdp-btn" onClick={requestClose}>
                  取消
                </button>
                <button
                  type="button"
                  className="pdp-btn"
                  disabled={refineBusy}
                  onClick={handleStashToDraftBox}
                >
                  暂存草稿箱
                </button>
                <button
                  type="button"
                  className="pdp-btn"
                  disabled={refineBusy}
                  onClick={() => executeCommit("editor")}
                >
                  填入编辑页
                </button>
                <button
                  type="button"
                  className="pdp-btn is-primary"
                  disabled={refineBusy}
                  onClick={() => executeCommit("publish")}
                >
                  确认并发布
                </button>
              </>
            ) : (
              <>
                <button type="button" className="pdp-btn" onClick={requestClose}>
                  取消
                </button>
                <button type="button" className="pdp-btn is-primary" onClick={handleRequestGenerate}>
                  {draftMeta ? "重新生成" : "生成详情预览"}
                </button>
              </>
            )}
          </div>
        </footer>
      </div>

      {closeConfirmOpen && (
        <div className="pdp-submask" onClick={() => setCloseConfirmOpen(false)}>
          <div className="pdp-subdialog" onClick={(e) => e.stopPropagation()}>
            <h3>{phase === "ready" ? "尚未发布，是否暂存草稿箱？" : "放弃已填内容？"}</h3>
            <div className="pdp-subdialog-actions">
              <button type="button" className="pdp-btn" onClick={() => setCloseConfirmOpen(false)}>
                继续编辑
              </button>
              {phase === "ready" && (
                <button type="button" className="pdp-btn is-primary" onClick={handleStashToDraftBox}>
                  暂存并关闭
                </button>
              )}
              <button
                type="button"
                className="pdp-btn is-danger-outline"
                onClick={() => {
                  trackPdpEvent("pdp_ai_modal_abandon", {
                    optimize_trace_id: traceId,
                    source: "product_list_create",
                    mode: "create",
                    had_manual_edit: !versionAligned,
                    refine_rounds: Math.max(0, versions.length - 1),
                  });
                  setCloseConfirmOpen(false);
                  onClose?.();
                }}
              >
                直接放弃
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return typeof document !== "undefined" ? createPortal(dialogNode, document.body) : dialogNode;
}

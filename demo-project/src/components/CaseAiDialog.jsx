import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AiSpark } from "./Icons";
import CaseSplitConfirmView from "./CaseSplitConfirmView";
import CaseLayoutStylePicker from "./CaseLayoutStylePicker";
import { buildCaseSplitBundle, stashSingleCaseDraft } from "../caseBatchStore";
import {
  CASE_CATEGORIES,
  CASE_DEMO_PRESETS,
  CASE_PRODUCTS,
  CASE_SITE_ARCHIVE,
  buildCaseRequest,
  buildSuggestedRefines,
  detectMultiCases,
  diagnoseExistingCase,
  extractCaseFields,
  extractExistingImages,
  generateCaseDraft,
  optimizeCaseDraft,
  predictCreateTier,
  refineCaseDraft,
  rerenderCaseHtml,
} from "../caseStudyEngine";
import {
  createCaseTraceId,
  getCases,
  trackCaseAiEvent,
} from "../customerCaseStore";
import {
  analyzeCaseMaterial,
  fetchCaseActivity,
  fetchCaseAgentHealth,
  rerenderCustomerCase,
  runCustomerCaseAgent,
} from "../caseAgentClient";

function createEmptyForm() {
  return {
    rawMaterial: "",
    industry: "",
    anonymityMode: "anonymous",
    customerDisplayName: "",
    challenge: "",
    outcomes: "",
    productIds: [],
    autoMatch: true,
    categories: [],
    language: "zh",
    customTitle: "",
    productForm: "auto",
    industryRule: "transport",
    isProjectCompleted: true,
    enableWebSearch: true,
    layoutStyle: "case_review",
    themeColor: "#2563eb",
    keepImagesInPlain: true,
    images: [],
  };
}

const FIXED_PROGRESS = ["已收到材料", "正在组织正文", "正在核对事实", "正在整理成预览"];

function clipRefineText(value, limit = 36) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (text.length <= limit) return text;
  return `${text.slice(0, limit).trimEnd()}…`;
}

function localRefineLines(instruction) {
  const text = String(instruction || "").trim();
  const brief = clipRefineText(text);
  const parts = text.split(/[；;]/).map((part) => part.trim()).filter(Boolean);
  let focus = "只改要求里点到的部分";
  if (parts.length > 1) focus = "按这几条逐项改，其他不动";
  else if (/痛点写具体|原来的做法|现场约束/.test(text)) focus = "只改痛点，写成原来的做法和卡点";
  else if (/结果写成一句|完整句|已有的数字/.test(text)) focus = "只把已有成果写成完整句子";
  else if (/突出选型理由|为什么选/.test(text)) focus = "只强化方案选型理由，其他不动";
  else if (/精简篇幅|精简字数|缩短/.test(text)) focus = "精简重复表述，保留关键事实和数字";
  else if (/改短标题|标题更精炼|优化标题/.test(text)) focus = "只改短案例名称，正文不动";
  else if (/去掉空话|不能被引用的空话|显著提升/.test(text)) focus = "删掉不能被引用的空话";
  else if (/补采购两问|采购方选型|采购方会问/.test(text)) focus = "只补采购方会问的问题";
  return [brief ? `按你的要求改：${brief}` : "已收到微调要求", focus, "改完了，可以看预览"];
}

export default function CaseAiDialog({
  open,
  mode = "create", // 'create' | 'optimize'
  phaseMode = "v2", // 'v1'（1217一期） | 'v2'（二期批量迭代）
  entrySource = "list",
  source = null,
  onClose,
  onCommit,
  onOpenCase,
  onHandOffToBatch,
  onStashed,
  engine = "local",
}) {
  const optimize = mode === "optimize";
  const realAgent = engine === "real";
  const isV2 = phaseMode === "v2";

  // 'idle'（填单） -> 'picking'（一期n选1 / 二期拆条清单） -> 'generating'（生成进度） -> 'ready'（预览确认）
  const [phase, setPhase] = useState("idle");

  // 录入表单（新建态双 Tab：'detail' 详细模式（默认） | 'simple' 极简模式）
  const [formTab, setFormTab] = useState("detail");
  const [form, setForm] = useState(createEmptyForm);
  const [rawOpen, setRawOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [productQuery, setProductQuery] = useState("");
  const [productOpen, setProductOpen] = useState(false);
  const [enabledL2, setEnabledL2] = useState(() =>
    CASE_SITE_ARCHIVE.fields.map((f) => f.key),
  );

  const [extra, setExtra] = useState("");

  // 多案例识别与拆条状态（一期：detectedCases + pickedCaseId；二期：splitItems + splitSelectedIds）
  const [analyzing, setAnalyzing] = useState(false);
  const [detectedCases, setDetectedCases] = useState([]);
  const [pickedCaseId, setPickedCaseId] = useState("");
  const [splitItems, setSplitItems] = useState([]);
  const [splitSelectedIds, setSplitSelectedIds] = useState([]);
  const [splitUnassignedImages, setSplitUnassignedImages] = useState([]);
  const [splitSourceSummary, setSplitSourceSummary] = useState("");
  const [pickPurpose, setPickPurpose] = useState("generate"); // 'generate' | 'extract'
  const [uploadedFileFlag, setUploadedFileFlag] = useState(false);
  const pickedRawRef = useRef("");

  // 运行与校验状态
  const [runStep, setRunStep] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState("");
  const [uploadNotice, setUploadNotice] = useState("");
  const [multiExtractNotice, setMultiExtractNotice] = useState("");
  const [extracting, setExtracting] = useState(false);

  // 预览与版本状态
  const [draft, setDraft] = useState(null);
  const [versions, setVersions] = useState([]);
  const [activeVersionId, setActiveVersionId] = useState("");
  const [viewMode, setViewMode] = useState("result"); // 'result' | 'compare'
  const [phonePreview, setPhonePreview] = useState(false);
  const [refineInput, setRefineInput] = useState("");
  const [refineBusy, setRefineBusy] = useState(false);
  const [styleSwitching, setStyleSwitching] = useState(false);
  const [refineNotice, setRefineNotice] = useState("");
  const [activityLines, setActivityLines] = useState([]);
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const [modelNote, setModelNote] = useState("");

  const editorRef = useRef(null);
  const syncedTokenRef = useRef("");
  const lastGenContextRef = useRef(null);
  const timersRef = useRef([]);
  const clockRef = useRef(0);
  const activityRef = useRef(0);
  const materialFileRef = useRef(null);
  const imageFileRef = useRef(null);
  const refineInputRef = useRef(null);
  const productBoxRef = useRef(null);
  const requestCloseRef = useRef(() => {});

  const existingImages = useMemo(
    () => extractExistingImages(source?.body || ""),
    [source?.body],
  );
  const diagnosis = useMemo(
    () => (optimize && source ? diagnoseExistingCase(source) : null),
    [optimize, source],
  );
  const predictedTier = useMemo(
    () => (optimize ? diagnosis?.predictedTier : predictCreateTier(form)),
    [optimize, diagnosis, form],
  );
  const refineChips = useMemo(() => {
    const fromModel = Array.isArray(draft?.suggestedRefines)
      ? draft.suggestedRefines.map((item) => String(item || "").trim()).filter(Boolean)
      : [];
    if (fromModel.length) return fromModel.slice(0, 4);
    if (!draft) return [];
    return buildSuggestedRefines({
      optimize,
      tier: draft.tier,
      title: draft.title,
      bodyHtml: draft.body,
    });
  }, [optimize, draft]);

  function clearTimers() {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    if (clockRef.current) {
      window.clearInterval(clockRef.current);
      clockRef.current = 0;
    }
    if (activityRef.current) {
      window.clearInterval(activityRef.current);
      activityRef.current = 0;
    }
  }

  function watchActivity(traceId, afterSeq) {
    if (activityRef.current) {
      window.clearInterval(activityRef.current);
      activityRef.current = 0;
    }
    let after = afterSeq || 0;
    let pending = false;
    const tick = async () => {
      if (pending) return;
      pending = true;
      try {
        const data = await fetchCaseActivity(traceId, after);
        if (typeof data.seq === "number") after = data.seq;
        const texts = (data.lines || []).map((line) => line.text).filter(Boolean);
        if (texts.length) {
          setActivityLines((prev) => {
            const next = [...prev];
            texts.forEach((line) => {
              if (next[next.length - 1] !== line) next.push(line);
            });
            return next.slice(-6);
          });
        }
      } catch {
        // 轮询失败不打断这一次生成或微调
      } finally {
        pending = false;
      }
    };
    tick();
    activityRef.current = window.setInterval(tick, 1200);
  }

  useEffect(() => {
    if (!open || !realAgent) return undefined;
    let cancelled = false;
    fetchCaseAgentHealth()
      .then((data) => {
        if (!cancelled) setModelNote(data.note || `真实 Agent · ${data.model || "Qwen3.7"}`);
      })
      .catch(() => {
        if (!cancelled) setModelNote("真实 Agent 服务未连接");
      });
    return () => {
      cancelled = true;
    };
  }, [open, realAgent]);

  useEffect(() => {
    if (!open) return undefined;
    clearTimers();
    setPhase("idle");
    setFormTab("detail");
    setForm(createEmptyForm());
    setRawOpen(false);
    setMoreOpen(false);
    setProductQuery("");
    setProductOpen(false);
    setEnabledL2(CASE_SITE_ARCHIVE.fields.map((f) => f.key));
    setExtra("");
    setAnalyzing(false);
    setDetectedCases([]);
    setPickedCaseId("");
    setSplitItems([]);
    setSplitSelectedIds([]);
    setSplitUnassignedImages([]);
    setSplitSourceSummary("");
    setPickPurpose("generate");
    setUploadedFileFlag(false);
    pickedRawRef.current = "";
    setRunStep(0);
    setElapsedSec(0);
    setError("");
    setUploadNotice("");
    setMultiExtractNotice("");
    setExtracting(false);
    setDraft(null);
    setVersions([]);
    setActiveVersionId("");
    setViewMode("result");
    setPhonePreview(false);
    setRefineInput("");
    setRefineBusy(false);
    setStyleSwitching(false);
    setRefineNotice("");
    setActivityLines([]);
    setCloseConfirmOpen(false);
    syncedTokenRef.current = "";

    trackCaseAiEvent("case_ai_entry_click", {
      mode,
      entry_source: entrySource,
      biz_id: source?.id || "",
    });
    return () => clearTimers();
  }, [open, mode, entrySource, source?.id]);

  useEffect(() => {
    if (!productOpen) return undefined;
    const onPointer = (event) => {
      if (!productBoxRef.current?.contains(event.target)) setProductOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [productOpen]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") requestCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const isViewingV0 = activeVersionId === "v0";

  useEffect(() => {
    if (phase !== "ready" || !draft || viewMode === "compare" || !editorRef.current) return;
    const token = `${draft.traceId}_${activeVersionId}_${draft.body || ""}`;
    if (syncedTokenRef.current === token) return;
    editorRef.current.innerHTML = isViewingV0
      ? draft.originalBody || ""
      : draft.body || "";
    syncedTokenRef.current = token;
  }, [phase, draft, activeVersionId, viewMode, isViewingV0]);

  if (!open) return null;

  function patchForm(patch) {
    setForm((prev) => ({ ...prev, ...patch }));
    if (error) setError("");
  }

  function toggleProduct(id) {
    setForm((prev) => {
      const has = prev.productIds.includes(id);
      if (has) return { ...prev, productIds: prev.productIds.filter((x) => x !== id) };
      if (prev.productIds.length >= 3) return prev;
      return { ...prev, productIds: [...prev.productIds, id] };
    });
  }

  function matchingProducts() {
    const keyword = productQuery.trim().toLowerCase();
    return CASE_PRODUCTS.filter((prod) => {
      if (form.productIds.includes(prod.id)) return false;
      return !keyword || prod.name.toLowerCase().includes(keyword);
    });
  }

  function toggleL2(key) {
    setEnabledL2((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key],
    );
  }

  function applyDemoPreset(preset) {
    const presetForm = preset.form || preset.data || {};
    pickedRawRef.current = "";
    setUploadedFileFlag(false);
    setMultiExtractNotice("");
    const keepStyle = (prev) => ({
      layoutStyle: prev.layoutStyle,
      themeColor: prev.themeColor,
      keepImagesInPlain: prev.keepImagesInPlain,
    });
    if (preset.id === "preset-multi") {
      if (!isV2) {
        setForm((prev) => ({
          ...createEmptyForm(),
          ...keepStyle(prev),
          ...presetForm,
          industry: "智慧交通",
          rawMaterial: presetForm.rawMaterial || "",
          challenge: "",
          images: [],
        }));
        setFormTab("detail");
        setRawOpen(true);
        setUploadNotice("已填入 3 篇案例（可点下方 AI 提取）");
        setError("");
        return;
      }
      if (formTab === "detail") {
        setForm((prev) => ({
          ...createEmptyForm(),
          ...keepStyle(prev),
          ...presetForm,
          industry: "智慧交通",
          rawMaterial: "",
          challenge: presetForm.rawMaterial || "",
          images: [],
        }));
        setRawOpen(false);
      } else {
        setForm((prev) => ({
          ...createEmptyForm(),
          ...keepStyle(prev),
          ...presetForm,
          images: [],
        }));
      }
      setUploadNotice("已填入 3 篇案例");
      setError("");
      return;
    }
    if (preset.id === "preset-b") {
      setForm((prev) => ({
        ...createEmptyForm(),
        ...keepStyle(prev),
        ...presetForm,
        rawMaterial: presetForm.rawMaterial || presetForm.challenge || "",
        images: [],
      }));
      setFormTab(isV2 ? "simple" : "detail");
      setRawOpen(false);
      setUploadNotice("");
      setError("");
      return;
    }
    setForm((prev) => ({
      ...createEmptyForm(),
      ...keepStyle(prev),
      ...presetForm,
      images: [],
    }));
    setFormTab("detail");
    setRawOpen(Boolean(presetForm.rawMaterial));
    setUploadNotice("");
    setError("");
  }

  function onMaterialFile(file) {
    if (!file) return;
    const isTextLike = /\.(txt|md|csv)$/i.test(file.name);
    const writeMaterial = (text, notice) => {
      pickedRawRef.current = "";
      setUploadedFileFlag(true);
      setMultiExtractNotice("");
      if (optimize) setExtra(text);
      else patchForm({ rawMaterial: text });
      setUploadNotice(notice);
    };
    if (isTextLike) {
      const reader = new FileReader();
      reader.onload = () => writeMaterial(String(reader.result || "").trim(), `已导入「${file.name}」`);
      reader.readAsText(file, "utf-8");
    } else {
      const multiDemo = CASE_DEMO_PRESETS.find((item) => item.id === "preset-multi")?.form?.rawMaterial || "";
      const sampleText = /汇总|合集|画册|多/.test(file.name) && multiDemo
        ? multiDemo
        : `从文档「${file.name}」解析：客户推进区域智慧交通数字化建设，完成外场设备接入、数据中心联调与运营人员培训，上线后按期通过验收。`;
      writeMaterial(sampleText, `已解析「${file.name}」`);
    }
  }

  function onUploadImages(fileList) {
    const files = Array.from(fileList || []).slice(
      0,
      Math.max(0, 4 - form.images.length),
    );
    if (!files.length) return;
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        setForm((prev) => {
          if (prev.images.length >= 4) return prev;
          return {
            ...prev,
            images: [
              ...prev.images,
              {
                id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                url: String(reader.result || ""),
                caption: file.name.replace(/\.[^.]+$/, ""),
              },
            ],
          };
        });
      };
      reader.readAsDataURL(file);
    });
  }

  function validateCreate(input, tab = formTab) {
    if (input.anonymityMode === "public" && !input.customerDisplayName.trim()) {
      return "实名公开模式需填写已获授权的客户全称";
    }
    if (tab === "simple") {
      const rawText = `${input.rawMaterial} ${input.challenge}`.trim();
      if (rawText.length < 15) return "请粘贴项目素材或上传资料（至少 15 字）";
      return "";
    }
    if (!input.industry.trim()) return "请填写客户所属行业";
    const coreText = `${input.challenge} ${input.rawMaterial}`.trim();
    if (coreText.length < 15) return "请简述核心需求与交付内容（至少 15 字）";
    return "";
  }

  function applyExtractedFields(extracted, sliceText, chosenTitle = "", totalCases = 1) {
    const patch = {};
    if (sliceText) {
      patch.rawMaterial = sliceText;
      pickedRawRef.current = sliceText;
    }
    if (extracted?.industry) patch.industry = extracted.industry;
    if (extracted?.anonymityMode) patch.anonymityMode = extracted.anonymityMode;
    if (extracted?.customerDisplayName) patch.customerDisplayName = extracted.customerDisplayName;
    if (extracted?.challenge) patch.challenge = extracted.challenge;
    if (extracted?.outcomes) patch.outcomes = extracted.outcomes;
    if (Array.isArray(extracted?.productIds) && extracted.productIds.length) {
      patch.productIds = extracted.productIds.slice(0, 3);
    }
    if (Array.isArray(extracted?.categories) && extracted.categories.length) {
      patch.categories = extracted.categories;
    }
    if (extracted?.language) patch.language = extracted.language;
    const count = [
      patch.industry,
      patch.customerDisplayName,
      patch.challenge,
      patch.outcomes,
      patch.productIds,
      patch.categories,
    ].filter((item) => (Array.isArray(item) ? item.length : item)).length;
    setForm((prev) => ({ ...prev, ...patch }));
    setFormTab("detail");
    setRawOpen(true);
    setPhase("idle");
    if (totalCases >= 2) {
      setMultiExtractNotice(
        `识别到 ${totalCases} 个案例，单次仅支持生成 1 个案例，已默认提取第 1 个${chosenTitle ? `「${chosenTitle}」` : ""}填入下方。`,
      );
      setUploadNotice(count ? `已默认提取第 1 个（${count} 项）` : "已定位第 1 个案例");
    } else {
      setMultiExtractNotice("");
      setUploadNotice(
        count
          ? chosenTitle
            ? `已提取「${chosenTitle}」的 ${count} 项字段`
            : `已填入 ${count} 项`
          : "原文里没识别出可填字段",
      );
    }
  }

  async function inspectMaterial(rawText, { extractFields = false } = {}) {
    const text = String(rawText || "").trim();
    const shouldCheckRemote =
      realAgent && (extractFields || uploadedFileFlag || text.length >= 120);
    if (shouldCheckRemote) {
      try {
        const res = await analyzeCaseMaterial({
          rawText: text,
          detectMulti: true,
          extractFields,
          categories: CASE_CATEGORIES,
        });
        if (res?.ok) return res;
      } catch {
        // 预处理接口异常时静默回退到本地规则，不阻塞主流程
      }
    }
    const localMulti = detectMultiCases(text);
    if (localMulti.isMultiCase) {
      return { ok: true, isMultiCase: true, cases: localMulti.cases, fields: null };
    }
    return {
      ok: true,
      isMultiCase: false,
      cases: [],
      fields: extractFields ? extractCaseFields(text) : null,
    };
  }

  async function onExtractFields() {
    const text = form.rawMaterial.trim();
    if (text.length < 8) {
      setError("请先粘贴或导入原始资料");
      return;
    }
    setExtracting(true);
    setError("");
    try {
      if (!realAgent) {
        await new Promise((resolve) => window.setTimeout(resolve, 320));
      }
      const res = await inspectMaterial(text, { extractFields: true });
      if (res.isMultiCase && res.cases.length >= 2) {
        if (!isV2) {
          // 一期：大模型识别出多个案例时，提示单次仅生成 1 个案例，并默认只把第 1 个提取填入下方
          const firstCase = res.cases[0];
          const slice = String(firstCase.rawSlice || firstCase.brief || "").trim();
          let firstFields = null;
          if (realAgent && slice) {
            try {
              const singleRes = await analyzeCaseMaterial({
                rawText: slice,
                detectMulti: false,
                extractFields: true,
                categories: CASE_CATEGORIES,
              });
              if (singleRes?.ok && singleRes.fields) firstFields = singleRes.fields;
            } catch {
              // 预处理接口异常时回退到本地抽取
            }
          }
          applyExtractedFields(
            firstFields || extractCaseFields(slice || text),
            slice,
            firstCase.title,
            res.cases.length,
          );
          return;
        }
        const bundle = buildCaseSplitBundle({
          detectedCases: res.cases,
          uploadedImages: form.images,
          baseForm: form,
          sourceEngine: realAgent ? "real" : "local",
        });
        setSplitItems(bundle.items);
        setSplitSelectedIds(bundle.items[0] ? [bundle.items[0].id] : []);
        setSplitUnassignedImages(bundle.unassignedImages);
        setSplitSourceSummary(bundle.sourceSummary);
        setPickPurpose("extract");
        setPhase("picking");
        return;
      }
      applyExtractedFields(res.fields || extractCaseFields(text), text);
    } finally {
      setExtracting(false);
    }
  }

  async function confirmPickedCase() {
    if (!isV2) {
      const chosen = detectedCases.find((item) => item.id === pickedCaseId) || detectedCases[0];
      if (!chosen) return;
      const slice = String(chosen.rawSlice || chosen.brief || "").trim();
      pickedRawRef.current = slice;
      setUploadedFileFlag(false);

      if (pickPurpose === "extract") {
        setExtracting(true);
        setError("");
        try {
          let fields = null;
          if (realAgent) {
            try {
              const res = await analyzeCaseMaterial({
                rawText: slice,
                detectMulti: false,
                extractFields: true,
                categories: CASE_CATEGORIES,
              });
              if (res?.ok && res.fields) fields = res.fields;
            } catch {
              // 回退本地抽取
            }
          }
          applyExtractedFields(fields || extractCaseFields(slice), slice, chosen.title);
        } finally {
          setExtracting(false);
        }
        return;
      }

      const nextForm =
        formTab === "simple"
          ? {
              ...form,
              rawMaterial: slice,
              challenge: "",
              outcomes: "",
              industry: "",
              autoMatch: true,
            }
          : {
              ...form,
              rawMaterial: "",
              challenge: slice,
              outcomes: "",
            };
      setForm(nextForm);
      executeGeneration(nextForm);
      return;
    }

    const selectedList = splitItems.filter((item) => splitSelectedIds.includes(item.id));
    if (!selectedList.length) return;

    // 勾选 >= 2 篇案例（且非提取填表）：直接无缝转入异步批量队列与案例任务箱
    if (pickPurpose !== "extract" && selectedList.length >= 2 && onHandOffToBatch) {
      onHandOffToBatch({
        mode: "create",
        items: selectedList,
        engine: realAgent ? "real" : "local",
        baseForm: form,
        enabledL2,
        layoutStyle: form.layoutStyle || "case_review",
        themeColor: form.themeColor || "#2563eb",
        keepImagesInPlain: form.keepImagesInPlain !== false,
      });
      onClose?.();
      return;
    }

    // 仅勾选 1 篇案例：将清单中确认的脱敏称谓、分类、归属图片与切片带入单篇流程
    const chosen = selectedList[0];
    const slice = String(chosen.rawSlice || chosen.brief || "").trim();
    pickedRawRef.current = slice;
    setUploadedFileFlag(false);

    if (pickPurpose === "extract") {
      setExtracting(true);
      setError("");
      try {
        let fields = null;
        if (realAgent) {
          try {
            const res = await analyzeCaseMaterial({
              rawText: slice,
              detectMulti: false,
              extractFields: true,
              categories: CASE_CATEGORIES,
            });
            if (res?.ok && res.fields) fields = res.fields;
          } catch {
            // 回退本地抽取
          }
        }
        const mergedFields = {
          ...(fields || extractCaseFields(slice)),
          anonymityMode: chosen.anonymityMode || "anonymous",
          customerDisplayName: chosen.customerDisplayName || "",
          categories: chosen.category ? [chosen.category] : [],
        };
        applyExtractedFields(mergedFields, slice, chosen.title);
        if (chosen.images?.length) {
          setForm((prev) => ({ ...prev, images: chosen.images }));
        }
      } finally {
        setExtracting(false);
      }
      return;
    }

    const nextForm =
      formTab === "simple"
        ? {
            ...form,
            rawMaterial: slice,
            challenge: "",
            outcomes: "",
            industry: chosen.industry || "",
            anonymityMode: chosen.anonymityMode || "anonymous",
            customerDisplayName: chosen.customerDisplayName || "",
            categories: chosen.category ? [chosen.category] : form.categories,
            images: chosen.images?.length ? chosen.images : [],
            autoMatch: true,
          }
        : {
            ...form,
            rawMaterial: "",
            challenge: slice,
            outcomes: chosen.outcomes || "",
            industry: chosen.industry || form.industry,
            anonymityMode: chosen.anonymityMode || "anonymous",
            customerDisplayName: chosen.customerDisplayName || "",
            categories: chosen.category ? [chosen.category] : form.categories,
            images: chosen.images?.length ? chosen.images : [],
          };
    setForm(nextForm);
    executeGeneration(nextForm);
  }

  async function runGeneration(overrideForm) {
    const activeForm = overrideForm || form;
    if (!optimize) {
      const msg = validateCreate(activeForm, formTab);
      if (msg) {
        setError(msg);
        return;
      }
      const inspectText =
        formTab === "simple"
          ? String(activeForm.rawMaterial || "").trim()
          : [activeForm.rawMaterial, activeForm.challenge, activeForm.outcomes]
              .map((part) => String(part || "").trim())
              .filter(Boolean)
              .join("\n");
      const shouldDetect =
        inspectText.length >= 40 &&
        inspectText !== pickedRawRef.current &&
        (uploadedFileFlag || inspectText.length >= 120 || !realAgent);
      if (shouldDetect) {
        setAnalyzing(true);
        setError("");
        try {
          const res = await inspectMaterial(inspectText, { extractFields: false });
          if (res.isMultiCase && res.cases.length >= 2) {
            if (!isV2) {
              setDetectedCases(res.cases);
              setPickedCaseId(res.cases[0].id);
              setPickPurpose("generate");
              setPhase("picking");
              return;
            }
            const bundle = buildCaseSplitBundle({
              detectedCases: res.cases,
              uploadedImages: activeForm.images,
              baseForm: activeForm,
              sourceEngine: realAgent ? "real" : "local",
            });
            setSplitItems(bundle.items);
            setSplitSelectedIds(bundle.items.map((it) => it.id));
            setSplitUnassignedImages(bundle.unassignedImages);
            setSplitSourceSummary(bundle.sourceSummary);
            setPickPurpose("generate");
            setPhase("picking");
            return;
          }
        } finally {
          setAnalyzing(false);
        }
      }
    }
    const preparedForm =
      !optimize && formTab === "simple"
        ? {
            ...activeForm,
            autoMatch: true,
          }
        : activeForm;
    executeGeneration(preparedForm);
  }

  function executeGeneration(activeForm) {
    setError("");
    setRefineNotice("");
    clearTimers();
    setPhase("generating");
    setRunStep(0);
    setElapsedSec(0);

    const traceId = createCaseTraceId();
    const requestPayload = buildCaseRequest({
      mode,
      form: activeForm,
      source,
      extra,
      keepTitle: false,
      enabledL2Keys: enabledL2,
    });

    trackCaseAiEvent("case_ai_generate_submit", {
      trace_id: traceId,
      mode,
      tier_predicted: predictedTier,
      language: activeForm.language,
      web_search: activeForm.enableWebSearch,
    });

    const steps = FIXED_PROGRESS;

    const startTime = Date.now();
    clockRef.current = window.setInterval(() => {
      setElapsedSec(Math.max(1, Math.round((Date.now() - startTime) / 1000)));
    }, 350);

    setActivityLines([]);
    if (realAgent) {
      watchActivity(traceId, 0);
      const existingTitles = getCases()
        .filter((item) => !item.bin && item.id !== source?.id)
        .map((item) => item.name);
      runCustomerCaseAgent({
        mode: optimize ? "optimize" : "create",
        traceId,
        form: optimize ? { ...activeForm, anonymityMode: "public" } : activeForm,
        source: optimize ? source : null,
        extra,
        enabledL2,
        existingTitles,
        layoutStyle: activeForm.layoutStyle || "case_review",
        themeColor: activeForm.themeColor || "#2563eb",
        keepImagesInPlain: activeForm.keepImagesInPlain !== false,
      })
        .then((data) => {
          clearTimers();
          const result = {
            traceId: data.traceId || traceId,
            tier: data.tier,
            title: (data.title || "").trim() || (optimize ? source?.name || "" : ""),
            summary: data.summary || "",
            body: data.bodyHtml || "",
            canonicalBody: data.bodyHtml || "",
            layoutStyle: data.layoutStyle || activeForm.layoutStyle || "case_review",
            themeColor: data.themeColor || activeForm.themeColor || "#2563eb",
            keepImagesInPlain:
              typeof data.keepImagesInPlain === "boolean"
                ? data.keepImagesInPlain
                : activeForm.keepImagesInPlain !== false,
            categories: activeForm.categories?.length
              ? [...activeForm.categories]
              : [...(source?.categories || [])],
            cover: activeForm.images?.[0]?.url || source?.cover || "",
            seoTitle: optimize ? source?.seoTitle || "" : "",
            keywords: optimize ? source?.keywords || "" : "",
            seoDesc: optimize ? source?.seoDesc || "" : "",
            tags: optimize ? [...(source?.tags || [])] : [],
            suggestedRefines: Array.isArray(data.suggestedRefines) ? data.suggestedRefines : [],
            quality: {
              retainedImageCount: data.retainedImageCount || 0,
              removedComplianceCount: data.removedComplianceCount || 0,
            },
            originalTitle: source?.name || "",
            originalSummary: source?.summary || "",
            originalBody: source?.body || "",
          };
          const v1 = {
            id: "v1",
            label: "V1",
            title: result.title,
            summary: result.summary,
            body: result.body,
            seoTitle: result.seoTitle,
            keywords: result.keywords,
            seoDesc: result.seoDesc,
            tags: [...result.tags],
            suggestedRefines: [...result.suggestedRefines],
            note: optimize ? "真实 Agent 优化版" : "真实 Agent 生成版",
          };
          const initVersions = optimize
            ? [
                {
                  id: "v0",
                  label: "V0 原文",
                  title: source?.name || "",
                  summary: source?.summary || "",
                  body: source?.body || "",
                  seoTitle: source?.seoTitle || "",
                  keywords: source?.keywords || "",
                  seoDesc: source?.seoDesc || "",
                  tags: [...(source?.tags || [])],
                  note: "优化前原文",
                },
                v1,
              ]
            : [v1];
          lastGenContextRef.current = {
            lastInput: activeForm,
            lastOptions: { enabledL2Keys: enabledL2, existingTitles, traceId },
          };
          setDraft(result);
          setVersions(initVersions);
          setActiveVersionId("v1");
          setViewMode("result");
          setPhase("ready");
          setModelNote(data.modelNote || modelNote);
          setRefineNotice((data.changeSummary || []).filter(Boolean).join(" · "));
          trackCaseAiEvent("case_ai_generate_success", {
            trace_id: result.traceId,
            mode,
            tier: result.tier,
            engine: "real",
            model: data.model || "",
            retained_images: result.quality.retainedImageCount,
            compliance_removed: result.quality.removedComplianceCount,
          });
        })
        .catch((err) => {
          clearTimers();
          setPhase("idle");
          setError(err?.message || "真实 Agent 调用失败");
        });
      return;
    }

    const nextTimers = [];
    steps.forEach((_, idx) => {
      nextTimers.push(window.setTimeout(() => setRunStep(idx + 1), 300 * (idx + 1)));
    });

    nextTimers.push(
      window.setTimeout(() => {
        clearTimers();
        const existingTitles = getCases()
          .filter((item) => !item.bin && item.id !== source?.id)
          .map((item) => item.name);

        const commonOptions = {
          enabledL2Keys: enabledL2,
          existingTitles,
          traceId,
          layoutStyle: activeForm.layoutStyle || "case_review",
          themeColor: activeForm.themeColor || "#2563eb",
          keepImagesInPlain: activeForm.keepImagesInPlain !== false,
        };

        let result;
        if (optimize) {
          result = optimizeCaseDraft(
            source,
            {
              extra,
              keepTitle: false,
              customTitle: activeForm.customTitle,
              language: activeForm.language,
              enableWebSearch: activeForm.enableWebSearch,
              industryRule: activeForm.industryRule,
              layoutStyle: activeForm.layoutStyle || "case_review",
              themeColor: activeForm.themeColor || "#2563eb",
              keepImagesInPlain: activeForm.keepImagesInPlain !== false,
              enabledL2Keys: enabledL2,
              traceId,
            },
          );
          lastGenContextRef.current = {
            lastInput: {
              ...activeForm,
              industry: source?.categories?.[0] || "智慧交通",
              challenge: `${source?.summary || ""} ${extra}`.trim(),
            },
            lastOptions: commonOptions,
          };
        } else {
          result = generateCaseDraft(activeForm, commonOptions);
          lastGenContextRef.current = {
            lastInput: activeForm,
            lastOptions: commonOptions,
          };
        }

        const v1 = {
          id: "v1",
          label: "V1",
          title: result.title,
          summary: result.summary,
          body: result.body,
          seoTitle: result.seoTitle,
          keywords: result.keywords,
          seoDesc: result.seoDesc,
          tags: [...(result.tags || [])],
          suggestedRefines: [...(result.suggestedRefines || [])],
          note: optimize ? "一键优化版" : "首次生成版",
        };

        const initVersions = optimize
          ? [
              {
                id: "v0",
                label: "V0 原文",
                title: source?.name || "",
                summary: source?.summary || "",
                body: source?.body || "",
                seoTitle: source?.seoTitle || "",
                keywords: source?.keywords || "",
                seoDesc: source?.seoDesc || "",
                tags: [...(source?.tags || [])],
                note: "优化前原文",
              },
              v1,
            ]
          : [v1];

        setDraft({
          ...result,
          originalTitle: result.originalTitle || source?.name || "",
          originalSummary: result.originalSummary || source?.summary || "",
          originalBody: result.originalBody || source?.body || "",
          requestPayload,
        });
        setVersions(initVersions);
        setActiveVersionId("v1");
        setViewMode("result");
        setPhase("ready");

        trackCaseAiEvent("case_ai_generate_success", {
          trace_id: traceId,
          mode,
          tier: result.tier,
          retained_images: result.quality.retainedImageCount,
          compliance_removed: result.quality.removedComplianceCount || 0,
        });
      }, 300 * steps.length + 220),
    );
    timersRef.current = nextTimers;
  }

  async function handleSwitchPreviewStyle(patch) {
    if (!draft || refineBusy || styleSwitching || isViewingV0) return;
    const nextStyle = patch.layoutStyle || draft.layoutStyle || form.layoutStyle || "case_review";
    const nextColor = patch.themeColor || draft.themeColor || form.themeColor || "#2563eb";
    const nextKeep =
      typeof patch.keepImagesInPlain === "boolean"
        ? patch.keepImagesInPlain
        : draft.keepImagesInPlain !== false;

    patchForm({
      layoutStyle: nextStyle,
      themeColor: nextColor,
      keepImagesInPlain: nextKeep,
    });

    if (realAgent && draft.traceId) {
      setStyleSwitching(true);
      try {
        const res = await rerenderCustomerCase({
          traceId: draft.traceId,
          layoutStyle: nextStyle,
          themeColor: nextColor,
          keepImagesInPlain: nextKeep,
        });
        if (res?.ok && res.bodyHtml) {
          syncedTokenRef.current = "";
          setDraft((prev) => ({
            ...prev,
            body: res.bodyHtml,
            layoutStyle: nextStyle,
            themeColor: nextColor,
            keepImagesInPlain: nextKeep,
          }));
          setRefineNotice(
            `已 0 Token 切换为「${
              nextStyle === "case_review"
                ? "项目复盘风"
                : nextStyle === "native_html"
                  ? "官网原生排版"
                  : "极简纯文本"
            }」`,
          );
          return;
        }
      } catch {
        // 缓存失效时自动降级本地无损重绘
      } finally {
        setStyleSwitching(false);
      }
    }

    const latestBody = editorRef.current?.innerHTML || draft.body;
    const rerendered = rerenderCaseHtml({
      canonicalBody: draft.canonicalBody || latestBody,
      currentBody: latestBody,
      layoutStyle: nextStyle,
      themeColor: nextColor,
      keepImagesInPlain: nextKeep,
    });
    syncedTokenRef.current = "";
    setDraft((prev) => ({
      ...prev,
      body: rerendered,
      layoutStyle: nextStyle,
      themeColor: nextColor,
      keepImagesInPlain: nextKeep,
    }));
    setRefineNotice(
      `已切换为「${
        nextStyle === "case_review"
          ? "项目复盘风"
          : nextStyle === "native_html"
            ? "官网原生排版"
            : "极简纯文本"
      }」`,
    );
  }

  function handleSelectVersion(version) {
    if (!draft) return;
    if (version.id === "v0") {
      setActiveVersionId("v0");
      setViewMode("result");
      return;
    }
    syncedTokenRef.current = "";
    setDraft((prev) => ({
      ...prev,
      title: version.title,
      summary: version.summary,
      body: version.body,
      seoTitle: version.seoTitle,
      keywords: version.keywords,
      seoDesc: version.seoDesc,
      tags: [...(version.tags || [])],
      suggestedRefines: [...(version.suggestedRefines || prev.suggestedRefines || [])],
    }));
    setActiveVersionId(version.id);
    setRefineNotice(`已切换至 ${version.label}`);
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

  function handleQuickRefine(instruction) {
    const text = String(instruction || refineInput).trim();
    if (!text || !draft || refineBusy) return;

    if (realAgent) {
      setRefineBusy(true);
      setRefineNotice("");
      setActivityLines([]);
      const baseDraft = {
        ...draft,
        body: isViewingV0 ? draft.body : editorRef.current?.innerHTML || draft.body,
      };
      const traceId = draft.traceId;
      fetchCaseActivity(traceId, 0, true)
        .then((head) => head?.seq || 0)
        .catch(() => 0)
        .then((seq) => {
          watchActivity(traceId, seq);
          return runCustomerCaseAgent({
            mode: "refine",
            traceId,
            instruction: text,
            form: optimize ? { ...form, anonymityMode: "public" } : form,
            source,
            extra,
            enabledL2,
            layoutStyle: draft.layoutStyle || form.layoutStyle || "case_review",
            themeColor: draft.themeColor || form.themeColor || "#2563eb",
            keepImagesInPlain: draft.keepImagesInPlain !== false,
            currentDraft: {
              title: baseDraft.title,
              summary: baseDraft.summary,
              body: baseDraft.body,
              seoTitle: baseDraft.seoTitle,
              keywords: baseDraft.keywords,
              seoDesc: baseDraft.seoDesc,
              tags: baseDraft.tags || [],
            },
          });
        })
        .then((data) => {
          const refined = {
            ...baseDraft,
            traceId: data.traceId || baseDraft.traceId,
            tier: data.tier || baseDraft.tier,
            title: (data.title || "").trim() || baseDraft.title,
            summary: data.summary || baseDraft.summary,
            body: data.bodyHtml || baseDraft.body,
            seoTitle: baseDraft.seoTitle,
            keywords: baseDraft.keywords,
            seoDesc: baseDraft.seoDesc,
            tags: baseDraft.tags,
            suggestedRefines: Array.isArray(data.suggestedRefines) && data.suggestedRefines.length
              ? data.suggestedRefines
              : baseDraft.suggestedRefines || [],
          };
          const aiCount = versions.filter((v) => v.id !== "v0").length;
          const nextLabel = `V1.${aiCount}`;
          const nextId = `v1_${aiCount}`;
          syncedTokenRef.current = "";
          setDraft(refined);
          setVersions((prev) => [
            ...prev,
            {
              id: nextId,
              label: nextLabel,
              title: refined.title,
              summary: refined.summary,
              body: refined.body,
              seoTitle: refined.seoTitle,
              keywords: refined.keywords,
              seoDesc: refined.seoDesc,
              tags: [...(refined.tags || [])],
              suggestedRefines: [...(refined.suggestedRefines || [])],
              note: data.changeSummary?.[0] || text,
            },
          ]);
          setActiveVersionId(nextId);
          setRefineInput("");
          setModelNote(data.modelNote || modelNote);
          setRefineNotice(
            `${nextLabel}${data.changeSummary?.length ? ` · ${data.changeSummary.join(" · ")}` : ""}`,
          );
          trackCaseAiEvent("case_ai_quick_refine", {
            trace_id: refined.traceId,
            instruction: text,
            version: nextLabel,
            engine: "real",
          });
        })
        .catch((err) => {
          setRefineNotice(err?.message || "真实 Agent 微调失败");
        })
        .finally(() => {
          clearTimers();
          setRefineBusy(false);
        });
      return;
    }

    setRefineBusy(true);
    setRefineNotice("");
    const lines = localRefineLines(text);
    setActivityLines([lines[0]]);
    timersRef.current.push(window.setTimeout(() => setActivityLines(lines.slice(0, 2)), 450));
    const baseDraft = {
      ...draft,
      body: isViewingV0 ? draft.body : editorRef.current?.innerHTML || draft.body,
    };

    timersRef.current.push(window.setTimeout(() => {
      const refined = refineCaseDraft(baseDraft, text, {
        optimize,
        language: form.language,
        lastInput: lastGenContextRef.current?.lastInput,
        lastOptions: lastGenContextRef.current?.lastOptions,
      });
      const aiCount = versions.filter((v) => v.id !== "v0").length;
      const nextLabel = `V1.${aiCount}`;
      const nextId = `v1_${aiCount}`;
      const nextVer = {
        id: nextId,
        label: nextLabel,
        title: refined.title,
        summary: refined.summary,
        body: refined.body,
        seoTitle: refined.seoTitle,
        keywords: refined.keywords,
        seoDesc: refined.seoDesc,
        tags: [...(refined.tags || [])],
        suggestedRefines: [...(refined.suggestedRefines || [])],
        note: refined.refineNote,
      };
      syncedTokenRef.current = "";
      setDraft(refined);
      setVersions((prev) => [...prev, nextVer]);
      setActiveVersionId(nextId);
      setRefineInput("");
      setRefineBusy(false);
      setActivityLines(lines);
      setRefineNotice(`${nextLabel} · ${refined.refineNote}`);
      trackCaseAiEvent("case_ai_quick_refine", {
        trace_id: draft.traceId,
        instruction: text,
        version: nextLabel,
      });
    }, 900));
  }

  function buildCommitPayload(status) {
    if (!draft) return null;
    const latestBody = isViewingV0
      ? draft.body
      : editorRef.current?.innerHTML || draft.body;
    const cleanTitle = draft.title.trim() || "未命名客户案例";
    return {
      title: cleanTitle,
      name: cleanTitle,
      summary: draft.summary.trim(),
      body: latestBody,
      categories: draft.categories?.length ? draft.categories : [],
      seoTitle: draft.seoTitle || "",
      keywords: draft.keywords || "",
      seoDesc: draft.seoDesc || "",
      tags: draft.tags || [],
      cover: draft.cover || source?.cover || "",
      status,
      traceId: draft.traceId,
    };
  }

  function handleStashToTaskBox() {
    if (!draft) return;
    const latestBody = isViewingV0
      ? draft.body
      : editorRef.current?.innerHTML || draft.body;
    stashSingleCaseDraft({
      mode: optimize ? "optimize" : "create",
      engine: realAgent ? "real" : "local",
      source: optimize ? source : null,
      form,
      draft: {
        ...draft,
        body: latestBody,
      },
      versions,
      activeVersionId,
      enabledL2,
    });
    setCloseConfirmOpen(false);
    onStashed?.();
    onClose?.();
  }

  function handleCommit(status) {
    const payload = buildCommitPayload(status);
    if (!payload) return;
    const saved = onCommit?.(payload, status);
    const eventName =
      status === "published" ? "case_ai_save_publish" : "case_ai_save_draft";
    trackCaseAiEvent(eventName, {
      trace_id: draft.traceId,
      mode,
      tier: draft.tier,
      saved_id: saved?.id || source?.id || "",
    });
    if (saved === null) return;
    onClose?.();
  }

  function hasUnsavedInput() {
    if (optimize) {
      return (
        extra.trim().length > 0 ||
        form.customTitle.trim().length > 0 ||
        !form.enableWebSearch ||
        enabledL2.length !== CASE_SITE_ARCHIVE.fields.length
      );
    }
    const baseline = createEmptyForm();
    return Boolean(
      form.rawMaterial.trim() ||
        form.industry.trim() ||
        form.customerDisplayName.trim() ||
        form.challenge.trim() ||
        form.outcomes.trim() ||
        form.customTitle.trim() ||
        form.productIds.length ||
        form.images.length ||
        form.anonymityMode !== baseline.anonymityMode ||
        form.language !== baseline.language ||
        form.enableWebSearch !== baseline.enableWebSearch ||
        form.categories.join("|") !== baseline.categories.join("|") ||
        enabledL2.length !== CASE_SITE_ARCHIVE.fields.length,
    );
  }

  function requestClose() {
    if (closeConfirmOpen) {
      setCloseConfirmOpen(false);
      return;
    }
    const unsaved =
      phase === "ready" || phase === "generating" || phase === "picking" || hasUnsavedInput();
    if (unsaved) {
      setCloseConfirmOpen(true);
      return;
    }
    onClose?.();
  }

  function confirmAbandonClose() {
    clearTimers();
    setCloseConfirmOpen(false);
    onClose?.();
  }

  requestCloseRef.current = requestClose;

  const genSteps = FIXED_PROGRESS;

  const modalSizeClass =
    phase === "ready"
      ? "is-wide"
      : phase === "generating"
        ? "is-narrow"
        : phase === "picking" && isV2
          ? "is-batch-list"
          : optimize
            ? "is-opt-form"
            : "is-form";

  const dialogNode = (
    <div
      className="ccw-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ccw-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div className={`ccw-modal ${modalSizeClass}`}>
        {/* 极简顶栏 */}
        <header className="ccw-head">
          <div className="ccw-head-left">
            {phase === "ready" ? (
              <button
                type="button"
                className="ccw-back-btn"
                onClick={() => setPhase("idle")}
              >
                返回修改素材并重新生成
              </button>
            ) : phase === "picking" ? (
              <button
                type="button"
                className="ccw-back-btn"
                onClick={() => setPhase("idle")}
              >
                返回修改资料
              </button>
            ) : (
              <AiSpark />
            )}
            <h2 id="ccw-title" className="ccw-title">
              {phase === "ready"
                ? optimize
                  ? "优化预览"
                  : "案例预览"
                : phase === "picking"
                  ? isV2
                    ? "确认拆案例清单"
                    : "选择要生成的案例"
                  : optimize
                    ? `客户案例一键优化${realAgent ? "（真实Agent）" : ""}`
                    : `AI 生成客户案例${realAgent ? "（真实Agent）" : ""}`}
            </h2>
            {phase === "idle" && entrySource === "ai_ready" && (
              <span className="ccw-badge">AI Ready 补案</span>
            )}
            {realAgent && phase === "idle" && modelNote && (
              <span className="ccw-badge">{modelNote}</span>
            )}
            {phase === "ready" && draft && (
              <>
                <div className="ccw-ver-group" role="tablist" aria-label="版本切换">
                  {versions.map((ver) => (
                    <button
                      key={ver.id}
                      type="button"
                      role="tab"
                      aria-selected={activeVersionId === ver.id}
                      className={`ccw-ver-pill${activeVersionId === ver.id ? " is-on" : ""}`}
                      title={ver.note}
                      onClick={() => handleSelectVersion(ver)}
                    >
                      {ver.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="ccw-head-right">
            {phase === "idle" && !optimize && (
              <div className="ccw-demo-links">
                {CASE_DEMO_PRESETS.filter((preset) => isV2 || preset.id !== "preset-b").map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="ccw-ghost-btn"
                    title={preset.label}
                    onClick={() => applyDemoPreset(preset)}
                  >
                    {preset.id === "preset-a" ? "完整示例" : preset.id === "preset-b" ? "极简示例" : "多案例示例"}
                  </button>
                ))}
              </div>
            )}

            {phase === "ready" && (
              <>
                {optimize && (
                  <div className="ccw-seg">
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
                )}
                {viewMode !== "compare" && (
                  <div className="ccw-seg">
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
              </>
            )}

            <button
              type="button"
              className="ccw-close"
              aria-label="关闭窗口"
              onClick={requestClose}
            >
              ×
            </button>
          </div>
        </header>

        {/* ================= STAGE 1：单栏聚焦填单 / 优化配置 ================= */}
        {phase === "idle" && (
          <>
            {isV2 && !optimize && (
              <div className="ccw-form-tabs" role="tablist" aria-label="填写模式">
                {[
                  { id: "detail", label: "详细模式" },
                  { id: "simple", label: "极简模式" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={formTab === tab.id}
                    className={`ccw-form-tab${formTab === tab.id ? " is-on" : ""}`}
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
            <div className="ccw-form-body">
              {optimize ? (
                <div className="ccw-form-stack">
                  <div className="ccw-stat-strip">
                    <div className="ccw-stat-cell">
                      <span className="ccw-stat-k">详情正文</span>
                      <strong className="ccw-stat-v">{diagnosis?.wordCount || 0} 字</strong>
                    </div>
                    <div className="ccw-stat-cell">
                      <span className="ccw-stat-k">详情图片</span>
                      <strong className="ccw-stat-v">{existingImages.length} 张</strong>
                    </div>
                  </div>

                  <div className="ccw-field">
                    <div className="ccw-label-row">
                      <span className="ccw-label">补充资料</span>
                      <span className="ccw-label-side">
                        {uploadNotice && <span className="ccw-ok-mini">{uploadNotice}</span>}
                        {rawOpen ? (
                          <button type="button" className="ccw-link-btn" onClick={() => setRawOpen(false)}>
                            收起
                          </button>
                        ) : (
                          <span className="ccw-opt-tag">选填</span>
                        )}
                      </span>
                    </div>
                    {rawOpen ? (
                      <div className="ccw-raw-box">
                        <textarea
                          className="ccw-textarea"
                          rows={3}
                          value={extra}
                          placeholder="如有额外信息请补充，比如项目背景、实施过程、量化结果或客户原话"
                          onChange={(e) => setExtra(e.target.value)}
                        />
                        <div className="ccw-raw-foot">
                          <button
                            type="button"
                            className="ccw-link-btn"
                            onClick={() => materialFileRef.current?.click()}
                          >
                            上传 Word / PDF / TXT
                          </button>
                          <input
                            ref={materialFileRef}
                            type="file"
                            accept=".txt,.md,.csv,.doc,.docx,.pdf"
                            hidden
                            onChange={(e) => {
                              onMaterialFile(e.target.files?.[0]);
                              e.target.value = "";
                            }}
                          />
                        </div>
                      </div>
                    ) : (
                      <button type="button" className="ccw-source-slot" onClick={() => setRawOpen(true)}>
                        {extra.trim() ? (
                          <span className="ccw-source-preview">{extra.replace(/\s+/g, " ").trim()}</span>
                        ) : (
                          <span className="ccw-source-empty">+ 粘贴或导入</span>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="ccw-form-stack">
                  {isV2 && formTab === "simple" ? (
                    <>
                      <div className="ccw-field">
                        <div className="ccw-label-row">
                          <label className="ccw-label" htmlFor="ccw-simple-raw">
                            <span className="ccw-req">*</span>项目素材
                          </label>
                          {uploadNotice && <span className="ccw-ok-mini">{uploadNotice}</span>}
                        </div>
                        <div className="ccw-raw-box">
                          <textarea
                            id="ccw-simple-raw"
                            className="ccw-textarea"
                            rows={5}
                            value={form.rawMaterial}
                            placeholder="粘贴微信聊天记录、项目简介或上传文档"
                            onChange={(e) => {
                              pickedRawRef.current = "";
                              patchForm({ rawMaterial: e.target.value });
                            }}
                          />
                          <div className="ccw-raw-foot">
                            <button
                              type="button"
                              className="ccw-link-btn"
                              onClick={() => materialFileRef.current?.click()}
                            >
                              上传 Word / PDF / TXT
                            </button>
                            <input
                              ref={materialFileRef}
                              type="file"
                              accept=".txt,.md,.csv,.doc,.docx,.pdf"
                              hidden
                              onChange={(e) => {
                                onMaterialFile(e.target.files?.[0]);
                                e.target.value = "";
                              }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="ccw-field">
                        <div className="ccw-label-row">
                          <label className="ccw-label" htmlFor="ccw-simple-client">
                            {form.anonymityMode === "public" && <span className="ccw-req">*</span>}
                            客户展示方式
                          </label>
                          <div className="ccw-mode-switch" role="radiogroup" aria-label="客户展示方式">
                            {[
                              { value: "anonymous", label: "匿名脱敏" },
                              { value: "public", label: "实名公开" },
                            ].map((opt) => (
                              <button
                                key={opt.value}
                                type="button"
                                role="radio"
                                aria-checked={form.anonymityMode === opt.value}
                                className={form.anonymityMode === opt.value ? "is-on" : ""}
                                onClick={() => patchForm({ anonymityMode: opt.value })}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        {form.anonymityMode === "public" && (
                          <input
                            id="ccw-simple-client"
                            className={`ccw-input${error.includes("客户全称") ? " is-invalid" : ""}`}
                            value={form.customerDisplayName}
                            aria-label="客户全称"
                            aria-required="true"
                            placeholder="客户全称或项目名称"
                            onChange={(e) => patchForm({ customerDisplayName: e.target.value })}
                          />
                        )}
                      </div>

                      <div className="ccw-field">
                        <label className="ccw-label" htmlFor="ccw-simple-cat">
                          案例分类
                        </label>
                        <select
                          id="ccw-simple-cat"
                          className="ccw-select"
                          value={form.categories[0] || ""}
                          onChange={(e) =>
                            patchForm({ categories: e.target.value ? [e.target.value] : [] })
                          }
                        >
                          <option value="">请选择分类</option>
                          {CASE_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="ccw-field">
                        <div className="ccw-label-row">
                          <span className="ccw-label">项目实拍图</span>
                          <button
                            type="button"
                            className="ccw-link-btn"
                            disabled={form.images.length >= 4}
                            onClick={() => imageFileRef.current?.click()}
                          >
                            + 上传图片（{form.images.length}/4）
                          </button>
                          <input
                            ref={imageFileRef}
                            type="file"
                            accept="image/*"
                            multiple
                            hidden
                            onChange={(e) => {
                              onUploadImages(e.target.files);
                              e.target.value = "";
                            }}
                          />
                        </div>
                        {form.images.length > 0 && (
                          <div className="ccw-img-grid">
                            {form.images.map((img) => (
                              <div key={img.id} className="ccw-img-card">
                                <img src={img.url} alt={img.caption || "现场实拍"} />
                                <input
                                  className="ccw-img-cap"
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
                                  className="ccw-img-del"
                                  aria-label="删除图片"
                                  onClick={() =>
                                    patchForm({
                                      images: form.images.filter((x) => x.id !== img.id),
                                    })
                                  }
                                >
                                  ×
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                  <div className="ccw-field">
                    <div className="ccw-label-row">
                      <span className="ccw-label">原始资料</span>
                      <span className="ccw-label-side">
                        {uploadNotice && <span className="ccw-ok-mini">{uploadNotice}</span>}
                        {rawOpen ? (
                          <button
                            type="button"
                            className="ccw-link-btn"
                            onClick={() => setRawOpen(false)}
                          >
                            收起
                          </button>
                        ) : (
                          <span className="ccw-opt-tag">选填</span>
                        )}
                      </span>
                    </div>
                    {rawOpen ? (
                      <div className="ccw-raw-box">
                        <textarea
                          className="ccw-textarea"
                          rows={3}
                          value={form.rawMaterial}
                          placeholder={
                            !isV2
                              ? "粘贴微信聊天、合同摘要或项目说明（单次仅支持生成 1 个案例）"
                              : "粘贴微信聊天、合同摘要或项目说明"
                          }
                          onChange={(e) => {
                            pickedRawRef.current = "";
                            setMultiExtractNotice("");
                            patchForm({ rawMaterial: e.target.value });
                          }}
                        />
                        <div className="ccw-raw-foot">
                          <button
                            type="button"
                            className="ccw-link-btn"
                            onClick={() => materialFileRef.current?.click()}
                          >
                            上传 Word / PDF / TXT
                          </button>
                          <button
                            type="button"
                            className="ccw-extract-btn"
                            disabled={extracting || !form.rawMaterial.trim()}
                            onClick={onExtractFields}
                          >
                            {extracting ? "提取中…" : "AI 提取并填入下方"}
                          </button>
                          <input
                            ref={materialFileRef}
                            type="file"
                            accept=".txt,.md,.csv,.doc,.docx,.pdf"
                            hidden
                            onChange={(e) => {
                              onMaterialFile(e.target.files?.[0]);
                              e.target.value = "";
                            }}
                          />
                        </div>
                        {!isV2 && (
                          <p className={`ccw-raw-hint${multiExtractNotice ? " is-multi" : ""}`}>
                            {multiExtractNotice || "提醒：单次仅支持生成 1 个客户案例；若粘贴或上传多个案例，AI 提取会自动识别数量并默认只把第 1 个填入下方。"}
                          </p>
                        )}
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="ccw-source-slot"
                        onClick={() => setRawOpen(true)}
                      >
                        {form.rawMaterial.trim() ? (
                          <span className="ccw-source-preview">
                            {form.rawMaterial.replace(/\s+/g, " ").trim()}
                          </span>
                        ) : (
                          <span className="ccw-source-empty">+ 粘贴或导入</span>
                        )}
                      </button>
                    )}
                  </div>

                  <div className="ccw-field">
                    <label className="ccw-label" htmlFor="ccw-industry">
                      <span className="ccw-req">*</span>客户所属行业
                    </label>
                    <input
                      id="ccw-industry"
                      className="ccw-input"
                      value={form.industry}
                      placeholder="如：货运通道治超 / 市政水务"
                      onChange={(e) => patchForm({ industry: e.target.value })}
                    />
                  </div>

                  <div className="ccw-field">
                    <div className="ccw-label-row">
                      <label className="ccw-label" htmlFor="ccw-client-name">
                        {form.anonymityMode === "public" && <span className="ccw-req">*</span>}
                        客户展示方式
                      </label>
                      <div className="ccw-mode-switch" role="radiogroup" aria-label="客户展示方式">
                        {[
                          { value: "anonymous", label: "匿名脱敏" },
                          { value: "public", label: "实名公开" },
                        ].map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            role="radio"
                            aria-checked={form.anonymityMode === opt.value}
                            className={form.anonymityMode === opt.value ? "is-on" : ""}
                            onClick={() => patchForm({ anonymityMode: opt.value })}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <input
                      id="ccw-client-name"
                      className={`ccw-input${error.includes("客户全称") ? " is-invalid" : ""}`}
                      value={form.customerDisplayName}
                      aria-label={form.anonymityMode === "public" ? "客户全称" : "脱敏称谓"}
                      aria-required={form.anonymityMode === "public"}
                      placeholder={
                        form.anonymityMode === "public"
                          ? "客户全称或项目名称，需已获公开展示授权"
                          : "如：华北某煤炭大县交通运输执法部门，留空自动生成"
                      }
                      onChange={(e) => patchForm({ customerDisplayName: e.target.value })}
                    />
                  </div>

                  {/* 第三行：核心需求与交付内容 */}
                  <div className="ccw-field">
                    <label className="ccw-label" htmlFor="ccw-challenge">
                      <span className="ccw-req">*</span>核心需求与交付内容
                    </label>
                    <textarea
                      id="ccw-challenge"
                      className="ccw-textarea"
                      rows={3}
                      value={form.challenge}
                      placeholder="客户面临什么难题，我们交付了哪些产品/方案与关键节点"
                      onChange={(e) => {
                        pickedRawRef.current = "";
                        patchForm({ challenge: e.target.value });
                      }}
                    />
                  </div>

                  {/* 交付成果紧接核心需求 */}
                  <div className="ccw-field">
                    <div className="ccw-label-row">
                      <label className="ccw-label" htmlFor="ccw-outcomes">
                        交付成果 / 量化指标 / 客户原话
                      </label>
                      <span className="ccw-opt-tag">选填</span>
                    </div>
                    <textarea
                      id="ccw-outcomes"
                      className="ccw-textarea"
                      rows={2}
                      value={form.outcomes}
                      placeholder="如：接入 12 处站点、90 天验收；“夜班核验省力很多”（无数据请留空）"
                      onChange={(e) => {
                        pickedRawRef.current = "";
                        patchForm({ outcomes: e.target.value });
                      }}
                    />
                  </div>

                  <div className="ccw-field">
                    <div className="ccw-label-row">
                      <label className="ccw-label" htmlFor="ccw-product">
                        关联本站产品
                      </label>
                      <span className="ccw-opt-tag">
                        {form.productIds.length
                          ? `已选 ${form.productIds.length}/3`
                          : "不选则不匹配产品"}
                      </span>
                    </div>
                    <div className="ccw-combo" ref={productBoxRef}>
                      <input
                        id="ccw-product"
                        className="ccw-input"
                        value={productQuery}
                        disabled={form.productIds.length >= 3}
                        placeholder={form.productIds.length >= 3 ? "已选 3 个" : "搜索产品名称"}
                        onFocus={() => {
                          if (form.productIds.length < 3) setProductOpen(true);
                        }}
                        onChange={(e) => {
                          setProductQuery(e.target.value);
                          setProductOpen(true);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            e.stopPropagation();
                            setProductOpen(false);
                            return;
                          }
                          if (e.key !== "Enter" || !productOpen) return;
                          const first = matchingProducts()[0];
                          if (!first) return;
                          e.preventDefault();
                          toggleProduct(first.id);
                          setProductQuery("");
                          if (form.productIds.length >= 2) setProductOpen(false);
                        }}
                      />
                      {productOpen && form.productIds.length < 3 && (
                        <div className="ccw-combo-list" role="listbox">
                          {matchingProducts().length === 0 ? (
                            <div className="ccw-combo-empty">没有匹配的产品</div>
                          ) : (
                            matchingProducts().map((prod) => (
                              <button
                                key={prod.id}
                                type="button"
                                role="option"
                                className="ccw-combo-option"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                  toggleProduct(prod.id);
                                  setProductQuery("");
                                  if (form.productIds.length >= 2) setProductOpen(false);
                                }}
                              >
                                {prod.name}
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                    {form.productIds.length > 0 && (
                      <div className="ccw-picked">
                        {CASE_PRODUCTS.filter((prod) => form.productIds.includes(prod.id)).map((prod) => (
                          <span key={prod.id} className="ccw-picked-chip">
                            {prod.name}
                            <button
                              type="button"
                              aria-label={`移除${prod.name}`}
                              onClick={() => toggleProduct(prod.id)}
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="ccw-field">
                    <label className="ccw-label" htmlFor="ccw-cat">
                      案例分类
                    </label>
                    <select
                      id="ccw-cat"
                      className="ccw-select"
                      value={form.categories[0] || ""}
                      onChange={(e) =>
                        patchForm({ categories: e.target.value ? [e.target.value] : [] })
                      }
                    >
                      <option value="">请选择分类</option>
                      {CASE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="ccw-field">
                    <div className="ccw-label-row">
                      <span className="ccw-label">项目实拍图</span>
                      <button
                        type="button"
                        className="ccw-link-btn"
                        disabled={form.images.length >= 4}
                        onClick={() => imageFileRef.current?.click()}
                      >
                        + 上传图片（{form.images.length}/4）
                      </button>
                      <input
                        ref={imageFileRef}
                        type="file"
                        accept="image/*"
                        multiple
                        hidden
                        onChange={(e) => {
                          onUploadImages(e.target.files);
                          e.target.value = "";
                        }}
                      />
                    </div>
                    {form.images.length > 0 && (
                      <div className="ccw-img-grid">
                        {form.images.map((img) => (
                          <div key={img.id} className="ccw-img-card">
                            <img src={img.url} alt={img.caption || "现场实拍"} />
                            <input
                              className="ccw-img-cap"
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
                              className="ccw-img-del"
                              aria-label="删除图片"
                              onClick={() =>
                                patchForm({
                                  images: form.images.filter((x) => x.id !== img.id),
                                })
                              }
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                    </>
                  )}
                </div>
              )}

              {/* 官网展示版式（二期：微缩骨架图卡片 + 网站主色跟随） */}
              {isV2 && (
                <div style={{ marginTop: 14 }}>
                  <CaseLayoutStylePicker
                    variant="cards"
                    value={form.layoutStyle || "case_review"}
                    onChange={(layoutStyle) => patchForm({ layoutStyle })}
                    themeColor={form.themeColor || "#2563eb"}
                    onThemeColorChange={(themeColor) => patchForm({ themeColor })}
                    keepImagesInPlain={form.keepImagesInPlain !== false}
                    onKeepImagesChange={(keepImagesInPlain) => patchForm({ keepImagesInPlain })}
                    imageCount={optimize ? existingImages.length : form.images.length}
                  />
                </div>
              )}

              {/* 折叠：更多设置（默认收起，保持主界面极其干净） */}
              <div className="ccw-more-wrap">
                <button
                  type="button"
                  className="ccw-more-toggle"
                  onClick={() => setMoreOpen((v) => !v)}
                >
                  <span>更多设置</span>
                  <span className="ccw-more-meta">
                    知识画像 {enabledL2.length}/{CASE_SITE_ARCHIVE.fields.length} · {form.enableWebSearch ? "联网开" : "仅内源"}
                    {moreOpen ? " ▴" : " ▾"}
                  </span>
                </button>

                {moreOpen && (
                  <div className="ccw-more-panel">
                    {!realAgent && (
                    <div className="ccw-field">
                      <div className="ccw-label-row">
                        <label className="ccw-label" htmlFor="ccw-custom-title">
                          案例名称
                        </label>
                        <span className="ccw-opt-tag">选填</span>
                      </div>
                      <input
                        id="ccw-custom-title"
                        className="ccw-input"
                        value={form.customTitle}
                        placeholder="留空自动生成"
                        onChange={(e) => patchForm({ customTitle: e.target.value })}
                      />
                    </div>
                    )}

                    <div className="ccw-field">
                      <span className="ccw-label">引用知识画像</span>
                      <div className="ccw-chip-grid">
                        {CASE_SITE_ARCHIVE.fields.map((f) => {
                          const on = enabledL2.includes(f.key);
                          return (
                            <button
                              key={f.key}
                              type="button"
                              className={`ccw-toggle-chip is-sm${on ? " is-on" : ""}`}
                              title={f.value}
                              onClick={() => toggleL2(f.key)}
                            >
                              {on ? "✓ " : ""}
                              {f.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="ccw-web-search-row">
                      <label className="ccw-check-box is-tip">
                        <input
                          type="checkbox"
                          checked={form.enableWebSearch}
                          onChange={(e) =>
                            patchForm({ enableWebSearch: e.target.checked })
                          }
                        />
                        <span>联网搜索</span>
                        <span className="ccw-tip-mark" aria-hidden="true">?</span>
                        <span className="ccw-tip-bubble" role="tooltip">
                          按行业与业务场景联网查找相似优质客户案例，提炼其行业术语、写作思路与采购关注点辅助成稿；具体事实、数字与客户评价仍严格以本次提供资料为准，不套用他人数据。
                        </span>
                      </label>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <footer className="ccw-form-foot">
              <div className="ccw-foot-left">
                {error ? (
                  <span className="ccw-error-inline">{error}</span>
                ) : !isV2 && !optimize ? (
                  <span className="ccw-single-tip">
                    单次仅支持生成 1 个客户案例
                  </span>
                ) : null}
              </div>
              <div className="ccw-foot-actions">
                <button type="button" className="ccw-btn" onClick={requestClose}>
                  取消
                </button>
                <button
                  type="button"
                  className="ccw-btn is-primary"
                  disabled={analyzing || extracting}
                  onClick={() => runGeneration()}
                >
                  {analyzing
                    ? "识别资料中…"
                    : optimize
                      ? "开始一键优化"
                      : "生成案例预览"}
                </button>
              </div>
            </footer>
          </>
        )}

        {/* ================= STAGE 1.5：一期 n 选 1 单选 / 二期多案例拆条清单 ================= */}
        {phase === "picking" && (
          isV2 ? (
            <>
              <CaseSplitConfirmView
                items={splitItems}
                selectedIds={splitSelectedIds}
                onChangeItems={setSplitItems}
                onChangeSelectedIds={setSplitSelectedIds}
                unassignedImages={splitUnassignedImages}
                onChangeUnassignedImages={setSplitUnassignedImages}
                sourceSummary={splitSourceSummary}
                pickPurpose={pickPurpose}
                originHint={
                  pickPurpose === "extract"
                    ? "勾选 1 篇案例提取并填入详细模式"
                    : "勾 1 篇走单篇精修，勾多个直接进入异步批量生成"
                }
              />
              <footer className="ccw-form-foot">
                <div className="ccw-foot-left">
                  <span style={{ fontSize: 12, color: "var(--cc-ink-meta)" }}>
                    {realAgent
                      ? "真实 Agent 批量队列限制 2 路并发，支持后台运行与单篇重试"
                      : "生成后先进入任务箱核对脱敏与事实，再批量存草稿或发布"}
                  </span>
                </div>
                <div className="ccw-foot-actions">
                  <button
                    type="button"
                    className="ccw-btn"
                    disabled={extracting}
                    onClick={() => setPhase("idle")}
                  >
                    返回修改资料
                  </button>
                  <button
                    type="button"
                    className="ccw-btn is-primary"
                    disabled={extracting || splitSelectedIds.length === 0}
                    onClick={confirmPickedCase}
                  >
                    {extracting
                      ? "正在提取字段…"
                      : pickPurpose === "extract"
                        ? "提取首条并填入详细模式"
                        : splitSelectedIds.length >= 2 && onHandOffToBatch
                          ? `批量生成已选 ${splitSelectedIds.length} 篇案例`
                          : "生成选中案例（单篇精修）"}
                  </button>
                </div>
              </footer>
            </>
          ) : (
            <>
              <div className="ccw-pick-body">
                <div className="ccw-pick-intro">
                  <strong>
                    检测到 {detectedCases.length} 个项目案例，单次仅支持生成 1 个，请单选本次要
                    {pickPurpose === "extract" ? "提取的" : "生成的"} 1 篇
                  </strong>
                </div>
                <div className="ccw-pick-list" role="radiogroup" aria-label="选择案例">
                  {detectedCases.map((item, idx) => {
                    const selected = pickedCaseId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={`ccw-pick-card${selected ? " is-on" : ""}`}
                        onClick={() => setPickedCaseId(item.id)}
                      >
                        <span className="ccw-pick-radio" aria-hidden="true" />
                        <div className="ccw-pick-content">
                          <div className="ccw-pick-title-row">
                            <span className="ccw-pick-title">{item.title}</span>
                            {idx === 0 && <span className="ccw-pick-tag is-rec">推荐</span>}
                            {item.hasMetrics && <span className="ccw-pick-tag">含实测数据</span>}
                          </div>
                          <p className="ccw-pick-brief">{item.brief}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
                {form.images.length > 0 && (
                  <div className="ccw-pick-img-note">
                    已上传的 {form.images.length} 张实拍图将用于所选案例
                  </div>
                )}
              </div>
              <footer className="ccw-form-foot">
                <div className="ccw-foot-left" />
                <div className="ccw-foot-actions">
                  <button
                    type="button"
                    className="ccw-btn"
                    disabled={extracting}
                    onClick={() => setPhase("idle")}
                  >
                    返回修改资料
                  </button>
                  <button
                    type="button"
                    className="ccw-btn is-primary"
                    disabled={extracting || !pickedCaseId}
                    onClick={confirmPickedCase}
                  >
                    {extracting
                      ? "正在提取字段…"
                      : pickPurpose === "extract"
                        ? "提取并填入详细模式"
                        : "生成选中案例"}
                  </button>
                </div>
              </footer>
            </>
          )
        )}

        {/* ================= STAGE 2：居中简洁生成进度 ================= */}
        {phase === "generating" && (
          <div className="ccw-gen-body">
            <div className="ccw-gen-head">
              <span className="ccw-spinner" aria-hidden="true" />
              <strong>
                {realAgent
                  ? optimize
                    ? "正在调用真实 Agent 优化"
                    : "正在调用真实 Agent 生成"
                  : optimize
                    ? "正在优化案例"
                    : "正在生成案例"}
              </strong>
              <span className="ccw-gen-sec">{elapsedSec}s</span>
            </div>
            <ol className="ccw-gen-steps">
              {(realAgent
                ? activityLines.length
                  ? activityLines
                  : ["已收到材料"]
                : genSteps
              ).map((stepText, idx, list) => {
                const done = realAgent ? idx < list.length - 1 : runStep > idx;
                const active = realAgent ? idx === list.length - 1 : runStep === idx;
                return (
                  <li
                    key={`${idx}-${stepText}`}
                    className={done ? "is-done" : active ? "is-active" : ""}
                  >
                    <span className="ccw-step-dot">{done ? "✓" : idx + 1}</span>
                    <span>{stepText}</span>
                  </li>
                );
              })}
            </ol>
            <button
              type="button"
              className="ccw-btn"
              onClick={() => {
                clearTimers();
                setPhase("idle");
              }}
            >
              取消
            </button>
          </div>
        )}

        {/* ================= STAGE 3：聚焦预览与确认落库 ================= */}
        {phase === "ready" && draft && (
          <>
            {isV2 && !isViewingV0 && (
              <div className="ccw-style-bar">
                <CaseLayoutStylePicker
                  variant="toolbar"
                  value={draft.layoutStyle || form.layoutStyle || "case_review"}
                  onChange={(layoutStyle) => handleSwitchPreviewStyle({ layoutStyle })}
                  themeColor={draft.themeColor || form.themeColor || "#2563eb"}
                  onThemeColorChange={(themeColor) => handleSwitchPreviewStyle({ themeColor })}
                  keepImagesInPlain={draft.keepImagesInPlain !== false}
                  onKeepImagesChange={(keepImagesInPlain) => handleSwitchPreviewStyle({ keepImagesInPlain })}
                  imageCount={draft.quality?.retainedImageCount || (optimize ? existingImages.length : form.images.length)}
                  disabled={refineBusy || styleSwitching}
                />
              </div>
            )}
            <div className="ccw-ready-split">
              {/* 主画布：所见即所得预览 / 对照 */}
              <div className="ccw-paper-scroll">
                {refineNotice && (
                  <div className="ccw-inline-toast">{refineNotice}</div>
                )}

                {optimize && viewMode === "compare" ? (
                  <div className="ccw-compare-grid">
                    <div className="ccw-compare-col">
                      <div className="ccw-compare-head">优化前原文</div>
                      <div className="ccw-preview-field">
                        <span>案例名称</span>
                        <div className="ccw-compare-value">{draft.originalTitle || "—"}</div>
                      </div>
                      <div className="ccw-preview-field">
                        <span>案例描述</span>
                        <div className="ccw-compare-value">{draft.originalSummary || "—"}</div>
                      </div>
                      <div className="ccw-preview-field">
                        <span>案例介绍</span>
                        <div
                          className="ccw-html-preview"
                          dangerouslySetInnerHTML={{
                            __html: draft.originalBody || "<p>—</p>",
                          }}
                        />
                      </div>
                    </div>
                    <div className="ccw-compare-col is-ai">
                      <div className="ccw-compare-head is-ai">
                        {versions.find((ver) => ver.id === activeVersionId)?.label || "优化后"}
                      </div>
                      <div className="ccw-preview-field">
                        <span>案例名称</span>
                        <div className="ccw-compare-value">{draft.title || "—"}</div>
                      </div>
                      <div className="ccw-preview-field">
                        <span>案例描述</span>
                        <div className="ccw-compare-value">{draft.summary || "—"}</div>
                      </div>
                      <div className="ccw-preview-field">
                        <span>案例介绍</span>
                        <div
                          className="ccw-html-preview"
                          dangerouslySetInnerHTML={{ __html: draft.body || "<p>—</p>" }}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className={`ccw-paper${phonePreview ? " is-phone" : ""}`}>
                    <label className="ccw-preview-field">
                      <span>案例名称</span>
                      <input
                        className="ccw-input"
                        value={isViewingV0 ? draft.originalTitle || "" : draft.title}
                        disabled={isViewingV0}
                        onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                      />
                    </label>
                    <label className="ccw-preview-field">
                      <span>案例描述</span>
                      <textarea
                        className="ccw-textarea"
                        rows={3}
                        value={isViewingV0 ? draft.originalSummary || "" : draft.summary}
                        disabled={isViewingV0}
                        onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
                      />
                    </label>
                    <div className="ccw-preview-field">
                      <span>案例介绍</span>
                      <div
                        ref={editorRef}
                        className="ccw-html-editor"
                        contentEditable={!isViewingV0}
                        suppressContentEditableWarning
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 底部：微调 + 确认落库 */}
            <footer className="ccw-ready-foot">
              {refineBusy && (
                <ol className="ccw-refine-log">
                  {(activityLines.length
                    ? activityLines
                    : [`按你的要求改：${clipRefineText(refineInput) || "已收到微调要求"}`]
                  ).map(
                    (line, idx, list) => (
                      <li key={`${idx}-${line}`} className={idx === list.length - 1 ? "is-active" : "is-done"}>
                        {line}
                      </li>
                    ),
                  )}
                </ol>
              )}
              <div className="ccw-refine-row">
                <div className="ccw-refine-chips">
                  {refineChips.map((label) => {
                    const picked = refineInput
                      .split(/[；;]/)
                      .map((part) => part.trim())
                      .includes(label);
                    return (
                      <button
                        key={label}
                        type="button"
                        className={`ccw-chip-btn${picked ? " is-on" : ""}`}
                        disabled={refineBusy || isViewingV0}
                        onClick={() => fillRefineInput(label)}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                <form
                  className="ccw-refine-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleQuickRefine(refineInput);
                  }}
                >
                  <input
                    ref={refineInputRef}
                    className="ccw-refine-input"
                    value={refineInput}
                    disabled={refineBusy || isViewingV0}
                    placeholder="输入微调要求（如：突出 90 天验收）"
                    onChange={(e) => setRefineInput(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="ccw-btn is-sm"
                    disabled={refineBusy || isViewingV0 || !refineInput.trim()}
                  >
                    {refineBusy ? "…" : "微调"}
                  </button>
                </form>
              </div>

              <div className="ccw-commit-row">
                <div className="ccw-foot-left" />
                <div className="ccw-foot-actions">
                  {isV2 && (
                    <button
                      type="button"
                      className="ccw-btn"
                      disabled={refineBusy}
                      onClick={handleStashToTaskBox}
                    >
                      暂存任务箱
                    </button>
                  )}
                  {optimize ? (
                    <>
                      <button
                        type="button"
                        className="ccw-btn"
                        onClick={() => handleCommit("draft")}
                      >
                        仅保存为草稿
                      </button>
                      <button
                        type="button"
                        className="ccw-btn is-accent"
                        onClick={() => handleCommit("published")}
                      >
                        保存并发布
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="ccw-btn"
                        onClick={() => handleCommit("draft")}
                      >
                        仅保存为草稿
                      </button>
                      <button
                        type="button"
                        className="ccw-btn is-primary"
                        onClick={() => handleCommit("published")}
                      >
                        保存并发布
                      </button>
                    </>
                  )}
                </div>
              </div>
            </footer>
          </>
        )}
      </div>

      {closeConfirmOpen && (
        <div
          className="ccw-confirm-mask"
          onClick={() => setCloseConfirmOpen(false)}
        >
          <div
            className="ccw-confirm"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="ccw-close-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="ccw-close-title">
              {isV2
                ? phase === "ready" && draft
                  ? "尚未保存，是否暂存任务箱？"
                  : "放弃已填内容？"
                : "退出后未保存内容将丢失"}
            </h3>
            {!isV2 && <p>当前案例还没有保存。退出后，本次填写和生成的内容都会丢失。</p>}
            <div className="ccw-confirm-actions">
              <button
                type="button"
                className="ccw-btn"
                onClick={() => setCloseConfirmOpen(false)}
              >
                继续编辑
              </button>
              {isV2 && phase === "ready" && draft && (
                <button
                  type="button"
                  className="ccw-btn is-primary"
                  onClick={handleStashToTaskBox}
                >
                  暂存并关闭
                </button>
              )}
              <button
                type="button"
                className="ccw-btn is-danger"
                onClick={confirmAbandonClose}
              >
                {isV2 ? "直接放弃" : "确认退出"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return createPortal(dialogNode, document.body);
}

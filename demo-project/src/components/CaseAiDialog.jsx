import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AiSpark } from "./Icons";
import CaseSplitConfirmView from "./CaseSplitConfirmView";
import CaseLayoutStylePicker from "./CaseLayoutStylePicker";
import MaterialUploadBox, {
  MATERIAL_FORMAT_SHORT,
  MATERIAL_MAX_FILES,
  partitionMaterialFiles,
} from "./MaterialUploadBox";
import {
  buildCaseInputForm,
  buildCaseSplitBundle,
  stashMultipleCaseDrafts,
  stashSingleCaseDraft,
} from "../caseBatchStore";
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
  deleteParsedCaseFile,
  fetchCaseActivity,
  fetchCaseAgentHealth,
  rerenderCustomerCase,
  resolveCaseAssetUrl,
  runCustomerCaseAgent,
  uploadAndParseCaseFiles,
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
  const [pickOrigin, setPickOrigin] = useState("generate"); // 'generate' | 'extract'
  const [uploadedFileFlag, setUploadedFileFlag] = useState(false);
  const [uploadedFiles, setUploadedFiles] = useState([]);
  const pickedRawRef = useRef("");
  const extractedSourceSigRef = useRef("");

  // 多案例同窗预览队列（二期勾选 >= 2 篇后留在当前弹窗内，左侧多案例列表 + 右侧同单篇预览）
  const [multiCases, setMultiCases] = useState([]);
  const [activeMultiId, setActiveMultiId] = useState("");
  const [stashConfirm, setStashConfirm] = useState(null); // { scope, entries }
  const [backConfirm, setBackConfirm] = useState(null); // { target: 'idle' | 'picking', title, desc, confirmLabel }

  // 运行与校验状态
  const [runStep, setRunStep] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState("");
  const [uploadNotice, setUploadNotice] = useState("");
  const [multiExtractNotice, setMultiExtractNotice] = useState("");
  const [extracting, setExtracting] = useState(false);

  // 预览与版本状态（单篇态）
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
  const multiRunTokenRef = useRef(0);
  const multiCasesRef = useRef([]);
  const timersRef = useRef([]);
  const clockRef = useRef(0);
  const activityRef = useRef(0);
  const imageFileRef = useRef(null);
  const refineInputRef = useRef(null);
  const productBoxRef = useRef(null);
  const requestCloseRef = useRef(() => {});

  const isMultiMode = multiCases.length > 1;
  const activeMultiItem = useMemo(
    () => (isMultiMode ? multiCases.find((c) => c.id === activeMultiId) || multiCases[0] || null : null),
    [isMultiMode, multiCases, activeMultiId],
  );
  const currentDraft = isMultiMode ? activeMultiItem?.draft || null : draft;
  const currentVersions = isMultiMode ? activeMultiItem?.versions || [] : versions;
  const currentActiveVersionId = isMultiMode ? activeMultiItem?.activeVersionId || "" : activeVersionId;
  const currentRefineNotice = isMultiMode ? activeMultiItem?.refineNotice || "" : refineNotice;
  const currentCommittedStatus = isMultiMode ? activeMultiItem?.committedStatus || "" : "";

  useEffect(() => {
    multiCasesRef.current = multiCases;
  }, [multiCases]);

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
    const fromModel = Array.isArray(currentDraft?.suggestedRefines)
      ? currentDraft.suggestedRefines.map((item) => String(item || "").trim()).filter(Boolean)
      : [];
    if (fromModel.length) return fromModel.slice(0, 4);
    if (!currentDraft) return [];
    return buildSuggestedRefines({
      optimize,
      tier: currentDraft.tier,
      title: currentDraft.title,
      bodyHtml: currentDraft.body,
    });
  }, [optimize, currentDraft]);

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
    multiRunTokenRef.current += 1;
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
    setPickOrigin("generate");
    setUploadedFileFlag(false);
    setUploadedFiles([]);
    pickedRawRef.current = "";
    extractedSourceSigRef.current = "";
    setMultiCases([]);
    setActiveMultiId("");
    setStashConfirm(null);
    setBackConfirm(null);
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
    return () => {
      multiRunTokenRef.current += 1;
      clearTimers();
    };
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

  const isViewingV0 = currentActiveVersionId === "v0";

  useEffect(() => {
    if (phase !== "ready" || !currentDraft || viewMode === "compare" || !editorRef.current) return;
    const token = `${activeMultiItem?.id || "single"}_${currentDraft.traceId}_${currentActiveVersionId}_${currentDraft.layoutStyle || ""}_${currentDraft.themeColor || ""}_${currentDraft.keepImagesInPlain !== false}_${currentDraft.body || ""}`;
    if (syncedTokenRef.current === token) return;
    editorRef.current.innerHTML = isViewingV0
      ? currentDraft.originalBody || ""
      : currentDraft.body || "";
    syncedTokenRef.current = token;
  }, [phase, activeMultiItem?.id, currentDraft, currentActiveVersionId, viewMode, isViewingV0]);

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
    setUploadedFiles([]);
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
          rawMaterial: presetForm.rawMaterial || "",
          industry: "",
          challenge: "",
          outcomes: "",
          images: [],
        }));
        setRawOpen(true);
        setUploadNotice("已填入 3 篇案例（可点下方「AI 提取并填入下方」或直接生成）");
      } else {
        setForm((prev) => ({
          ...createEmptyForm(),
          ...keepStyle(prev),
          ...presetForm,
          images: [],
        }));
        setUploadNotice("已填入 3 篇案例");
      }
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

  async function onMaterialFiles(fileList) {
    const { docs, images, rejected, overflowCount } = partitionMaterialFiles(
      fileList,
      {
        existingCount: uploadedFiles.length,
        maxFiles: MATERIAL_MAX_FILES,
        allowImages: !optimize,
      },
    );

    if (images.length && !optimize) {
      onUploadImages(images);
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
      const placeholders = docs.map((file, idx) => ({
        id: `mfile_tmp_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        fileId: "",
        name: file.name,
        size: file.size || 0,
        charCount: 0,
        preview: "",
        warning: "",
        status: "parsing",
        localText: "",
      }));
      const tempIds = new Set(placeholders.map((p) => p.id));
      pickedRawRef.current = "";
      extractedSourceSigRef.current = "";
      setUploadedFileFlag(true);
      setMultiExtractNotice("");
      setUploadedFiles((prev) => [...prev, ...placeholders]);

      let resolvedEntries = [];
      let serverWarnings = [];
      try {
        // 真实 Agent 模式下文字仅存在后端，前端只取轻量元数据，绝不回填输入框
        const res = await uploadAndParseCaseFiles(docs, { includeText: !realAgent });
        const list = Array.isArray(res?.files) ? res.files : [];
        resolvedEntries = placeholders.map((ph, idx) => {
          const item = list[idx];
          if (!item) {
            return { ...ph, status: "error", warning: "未收到解析结果" };
          }
          if (item.warning) serverWarnings.push(`${item.name}：${item.warning}`);
          return {
            id: item.fileId || ph.id,
            fileId: item.fileId || "",
            name: item.name || ph.name,
            size: item.size ?? ph.size,
            charCount: Number(item.charCount) || 0,
            imageCount: Number(item.imageCount) || 0,
            images: Array.isArray(item.images)
              ? item.images.map((img) => ({
                  ...img,
                  url: resolveCaseAssetUrl(img.url || img.urlPath),
                  fromDoc: true,
                }))
              : [],
            preview: item.preview || "",
            warning: item.warning || "",
            shortWarning: item.shortWarning || "",
            status: "ready",
            localText: !realAgent ? String(item.text || "") : "",
          };
        });
      } catch {
        if (realAgent) {
          resolvedEntries = placeholders.map((ph) => ({
            ...ph,
            status: "error",
            shortWarning: "未连上解析服务",
            warning: "未连上 8791 文档解析服务，请确认后端已启动",
          }));
          serverWarnings.push("未连上 8791 文档解析服务，请确认后端服务已启动");
        } else {
          // 纯本地演示模式离线兜底：仅在内存持有文本，不塞进输入框
          const multiDemo =
            CASE_DEMO_PRESETS.find((item) => item.id === "preset-multi")?.form
              ?.rawMaterial || "";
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
                        localText: txt,
                      });
                    };
                    reader.onerror = () =>
                      resolve({
                        ...ph,
                        status: "error",
                        shortWarning: "读取失败",
                        warning: "本地读取失败",
                      });
                    reader.readAsText(file, "utf-8");
                  } else {
                    const sampleText =
                      /汇总|合集|画册|多|清单/.test(file.name) && multiDemo
                        ? multiDemo
                        : `从文档「${file.name}」解析：客户推进区域智慧交通数字化建设，完成外场设备接入、数据中心联调与运营人员培训，上线后按期通过验收。`;
                    resolve({
                      ...ph,
                      status: "ready",
                      charCount: sampleText.length,
                      preview: sampleText.slice(0, 120),
                      localText: sampleText,
                    });
                  }
                }),
            ),
          );
        }
      }

      setUploadedFiles((prev) => [
        ...prev.filter((item) => !tempIds.has(item.id)),
        ...resolvedEntries,
      ]);

      if (serverWarnings.length) {
        setError(serverWarnings[0]);
      }

      const okList = resolvedEntries.filter((x) => x.status === "ready");
      const totalChars = okList.reduce((sum, x) => sum + (x.charCount || 0), 0);
      const totalImgs = okList.reduce((sum, x) => sum + (x.imageCount || 0), 0);
      if (okList.length > 0) {
        const statText = [
          totalChars > 0 ? `${totalChars.toLocaleString()} 字` : "",
          totalImgs > 0 ? `${totalImgs} 张图` : "",
        ]
          .filter(Boolean)
          .join(" · ");
        notices.push(
          okList.length === 1
            ? `已解析「${okList[0].name}」${statText ? `（${statText}）` : ""}`
            : `已解析 ${okList.length} 个文件${statText ? `（共 ${statText}）` : ""}`,
        );
      }
    }

    if (images.length && !optimize) {
      notices.push(`已将 ${images.length} 张图片加入实拍图`);
    }
    if (notices.length) {
      setUploadNotice(notices.join(" · "));
    }
  }

  function onRemoveMaterialFile(fileId) {
    const target = uploadedFiles.find((item) => item.id === fileId);
    const nextList = uploadedFiles.filter((item) => item.id !== fileId);
    setUploadedFiles(nextList);
    if (nextList.length === 0) {
      setUploadedFileFlag(false);
    }
    if (target?.fileId) {
      deleteParsedCaseFile(target.fileId);
    }
    setUploadNotice(
      nextList.length > 0 ? `已移除「${target?.name || "文件"}」` : "",
    );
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

  function getReadyFileIds() {
    return uploadedFiles
      .filter((item) => item.status === "ready" && item.fileId)
      .map((item) => item.fileId);
  }

  function getLocalAttachedText() {
    return uploadedFiles
      .filter((item) => item.status === "ready" && (item.localText || item.preview))
      .map((item) => item.localText || item.preview)
      .filter(Boolean)
      .join("\n\n");
  }

  function getSourceSignature(rawText = form.rawMaterial) {
    const fids = getReadyFileIds().join(",");
    return `${fids}::${String(rawText || "").trim()}`;
  }

  function hasReadyFiles() {
    return uploadedFiles.some(
      (item) =>
        item.status === "ready" &&
        (item.charCount > 0 || item.imageCount > 0 || item.localText),
    );
  }

  function hydrateAnalyzedCases(rawCases = []) {
    return (rawCases || []).map((c) => ({
      ...c,
      images: Array.isArray(c.images)
        ? c.images
            .map((img) => ({
              ...img,
              url: resolveCaseAssetUrl(img.url || img.urlPath),
              fromDoc: true,
            }))
            .filter((img) => img.url)
        : [],
    }));
  }

  function collectSplitImages(baseImages = [], extractedImages = []) {
    const docImgs = (extractedImages || [])
      .map((img) => ({
        ...img,
        url: resolveCaseAssetUrl(img.url || img.urlPath),
        fromDoc: true,
      }))
      .filter((img) => img.url);
    return [...(baseImages || []), ...docImgs];
  }

  function validateCreate(input, tab = formTab) {
    if (uploadedFiles.some((item) => item.status === "parsing")) {
      return "文件正在解析中，请稍候…";
    }
    if (input.anonymityMode === "public" && !input.customerDisplayName.trim()) {
      return "实名公开模式需填写已获授权的客户全称";
    }
    if (tab === "simple") {
      const rawText = `${input.rawMaterial} ${input.challenge}`.trim();
      if (rawText.length < 15 && !hasReadyFiles()) {
        return "请粘贴项目素材或上传文件（至少 15 字）";
      }
      return "";
    }
    if (!input.industry.trim()) return "请填写客户所属行业";
    const coreText = `${input.challenge} ${input.rawMaterial}`.trim();
    if (coreText.length < 15 && !hasReadyFiles()) {
      return "请简述核心需求与交付内容（至少 15 字）或上传文件";
    }
    return "";
  }

  function applyExtractedFields(
    extracted,
    sliceText,
    chosenTitle = "",
    totalCases = 1,
    { skipAttachedFiles = false, replaceImages = false } = {},
  ) {
    const patch = {};
    if (sliceText && totalCases >= 2 && form.rawMaterial.trim()) {
      patch.rawMaterial = sliceText;
      pickedRawRef.current = sliceText;
    } else if (sliceText) {
      pickedRawRef.current = sliceText;
    }
    if (skipAttachedFiles) {
      patch.skipAttachedFiles = true;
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
    const extractedDocImgs = Array.isArray(extracted?.images)
      ? extracted.images
          .map((img, iIdx) => ({
            id: img.id || `docimg_${Date.now()}_${iIdx}`,
            url: resolveCaseAssetUrl(img.url || img.urlPath),
            caption: img.caption || img.name || "",
          }))
          .filter((img) => img.url)
          .slice(0, 4)
      : [];
    const count = [
      patch.industry,
      patch.customerDisplayName,
      patch.challenge,
      patch.outcomes,
      patch.productIds,
      patch.categories,
    ].filter((item) => (Array.isArray(item) ? item.length : item)).length;
    setForm((prev) => ({
      ...prev,
      ...patch,
      images:
        replaceImages && extractedDocImgs.length > 0
          ? extractedDocImgs
          : prev.images.length > 0
            ? prev.images
            : extractedDocImgs,
    }));
    setFormTab("detail");
    setRawOpen(true);
    setPhase("idle");
    const imgHint = extractedDocImgs.length ? `，并带入 ${extractedDocImgs.length} 张配图` : "";
    if (totalCases >= 2) {
      setMultiExtractNotice(
        `识别到 ${totalCases} 个案例，单次仅支持生成 1 个案例，已默认提取第 1 个${chosenTitle ? `「${chosenTitle}」` : ""}填入下方${imgHint}。`,
      );
      setUploadNotice(
        count
          ? `已默认提取第 1 个（${count} 项${imgHint}）`
          : `已定位第 1 个案例${imgHint}`,
      );
    } else {
      setMultiExtractNotice("");
      setUploadNotice(
        count
          ? chosenTitle
            ? `已提取「${chosenTitle}」的 ${count} 项字段${imgHint}`
            : `已填入 ${count} 项${imgHint}`
          : "原文里没识别出可填字段",
      );
    }
  }

  async function inspectMaterial(rawText, { extractFields = false } = {}) {
    const text = String(rawText || "").trim();
    const fileIds = getReadyFileIds();
    const shouldCheckRemote =
      realAgent &&
      (extractFields || fileIds.length > 0 || uploadedFileFlag || text.length >= 120);
    if (shouldCheckRemote) {
      try {
        const res = await analyzeCaseMaterial({
          rawText: text,
          fileIds,
          detectMulti: true,
          extractFields,
          categories: CASE_CATEGORIES,
        });
        if (res?.ok) return res;
      } catch {
        // 预处理接口异常时静默回退到本地规则，不阻塞主流程
      }
    }
    const localCombined = [text, getLocalAttachedText()].filter(Boolean).join("\n\n").trim();
    const localMulti = detectMultiCases(localCombined);
    if (localMulti.isMultiCase) {
      return { ok: true, isMultiCase: true, cases: localMulti.cases, fields: null };
    }
    return {
      ok: true,
      isMultiCase: false,
      cases: [],
      fields: extractFields ? extractCaseFields(localCombined) : null,
    };
  }

  async function onExtractFields() {
    if (uploadedFiles.some((item) => item.status === "parsing")) {
      setError("文件正在解析中，请稍候…");
      return;
    }
    const text = form.rawMaterial.trim();
    if (text.length < 8 && !hasReadyFiles()) {
      setError("请先粘贴内容或上传原始资料文件");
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
          // 一期：识别出多个案例时，优先选用带配图的首条并直接结构化填入下方（后续点击生成不再二次弹窗选择）
          const hydratedCases = hydrateAnalyzedCases(res.cases);
          const firstCase =
            hydratedCases.find((item) => item.images && item.images.length > 0) ||
            hydratedCases[0];
          const slice = String(firstCase.rawSlice || firstCase.brief || "").trim();
          const hasStructuredFromList = Boolean(
            firstCase.industry || firstCase.challenge || firstCase.customerDisplayName,
          );
          let firstFields = hasStructuredFromList
            ? {
                industry: firstCase.industry,
                anonymityMode: firstCase.anonymityMode,
                customerDisplayName: firstCase.customerDisplayName,
                challenge: firstCase.challenge || firstCase.brief,
                outcomes: firstCase.outcomes,
                productIds: firstCase.productIds,
                categories: firstCase.categories,
                images: firstCase.images,
                language: "zh",
              }
            : null;
          if (!firstFields && realAgent && slice) {
            try {
              const singleRes = await analyzeCaseMaterial({
                rawText: slice,
                detectMulti: false,
                extractFields: true,
                categories: CASE_CATEGORIES,
              });
              if (singleRes?.ok && singleRes.fields) {
                firstFields = {
                  ...singleRes.fields,
                  images: firstCase.images?.length
                    ? firstCase.images
                    : singleRes.fields.images || [],
                };
              }
            } catch {
              // 预处理接口异常时回退到本地抽取
            }
          }
          const finalFields = firstFields || {
            ...extractCaseFields(slice || text),
            images: firstCase.images || [],
          };
          if (
            (!finalFields.images || !finalFields.images.length) &&
            Array.isArray(res.extractedImages) &&
            res.extractedImages.length
          ) {
            finalFields.images = res.extractedImages.slice(0, 2);
          }
          extractedSourceSigRef.current = getSourceSignature(slice || text);
          applyExtractedFields(
            finalFields,
            slice,
            firstCase.title,
            res.cases.length,
            { skipAttachedFiles: true, replaceImages: true },
          );
          return;
        }
        const bundle = buildCaseSplitBundle({
          detectedCases: hydrateAnalyzedCases(res.cases),
          uploadedImages: collectSplitImages(form.images, res.extractedImages),
          baseForm: form,
          sourceEngine: realAgent ? "real" : "local",
        });
        setSplitItems(bundle.items);
        setSplitSelectedIds(bundle.items.map((it) => it.id));
        setSplitUnassignedImages(bundle.unassignedImages);
        setSplitSourceSummary(bundle.sourceSummary);
        setPickOrigin("extract");
        setPickPurpose("generate");
        setError("");
        setPhase("picking");
        return;
      }
      const singleFields = res.fields || extractCaseFields(text);
      if (
        singleFields &&
        (!Array.isArray(singleFields.images) || !singleFields.images.length) &&
        Array.isArray(res.extractedImages) &&
        res.extractedImages.length
      ) {
        singleFields.images = res.extractedImages.slice(0, 4);
      }
      extractedSourceSigRef.current = getSourceSignature(text);
      applyExtractedFields(singleFields, text);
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

      const chosenImages = Array.isArray(chosen.images)
        ? chosen.images
            .map((img, iIdx) => ({
              id: img.id || `cimg_${Date.now()}_${iIdx}`,
              url: resolveCaseAssetUrl(img.url || img.urlPath),
              caption: img.caption || img.name || "",
            }))
            .filter((img) => img.url)
            .slice(0, 4)
        : [];
      const nextImages = form.images.length > 0 ? form.images : chosenImages;
      const nextForm =
        formTab === "simple"
          ? {
              ...form,
              rawMaterial: slice,
              challenge: "",
              outcomes: "",
              industry: "",
              images: nextImages,
              autoMatch: true,
              skipAttachedFiles: true,
            }
          : {
              ...form,
              rawMaterial: "",
              challenge: slice,
              outcomes: "",
              images: nextImages,
              skipAttachedFiles: true,
            };
      setForm(nextForm);
      executeGeneration(nextForm);
      return;
    }

    const selectedList = splitItems.filter((item) => splitSelectedIds.includes(item.id));
    if (!selectedList.length) return;

    const missingPublic = selectedList.find(
      (item) => item.anonymityMode === "public" && !String(item.customerDisplayName || "").trim(),
    );
    if (missingPublic) {
      setError(`案例「${missingPublic.title || "未命名"}」已选实名公开，请先填写已获授权的客户名称`);
      return;
    }
    setError("");

    // 勾选 >= 2 篇案例：留在当前弹窗内生成与预览（左侧多案例列表 + 右侧同单篇预览，不自动进任务箱）
    if (selectedList.length >= 2) {
      startMultiGeneration(selectedList);
      return;
    }

    // 仅勾选 1 篇案例：将清单中确认的结构化字段带入单篇生成
    const chosen = selectedList[0];
    const nextForm = buildCaseInputForm(chosen, form, {
      layoutStyle: form.layoutStyle || "case_review",
      themeColor: form.themeColor || "#2563eb",
      keepImagesInPlain: form.keepImagesInPlain !== false,
    });
    pickedRawRef.current = String(chosen.rawSlice || chosen.challenge || "").trim();
    setUploadedFileFlag(false);
    setMultiCases([]);
    setActiveMultiId("");
    setForm(nextForm);
    executeGeneration(nextForm);
  }

  function fillDetailFormFromSelectedSplit() {
    const selectedList = splitItems.filter((item) => splitSelectedIds.includes(item.id));
    if (!selectedList.length) return;
    const chosen = selectedList[0];
    const slice = String(chosen.rawSlice || chosen.challenge || "").trim();
    pickedRawRef.current = slice;
    setUploadedFileFlag(false);
    setForm((prev) => ({
      ...prev,
      rawMaterial: slice,
      customTitle: chosen.title || prev.customTitle,
      industry: chosen.industry || "",
      anonymityMode: chosen.anonymityMode === "public" ? "public" : "anonymous",
      customerDisplayName: chosen.customerDisplayName || "",
      challenge: chosen.challenge || slice,
      outcomes: chosen.outcomes || "",
      productIds: Array.isArray(chosen.productIds) ? chosen.productIds.slice(0, 3) : [],
      categories: chosen.category ? [chosen.category] : prev.categories,
      images: chosen.images?.length ? chosen.images : prev.images,
    }));
    setFormTab("detail");
    setRawOpen(true);
    setUploadNotice(`已将「${chosen.title}」的结构化字段填入详细模式`);
    setError("");
    setPhase("idle");
  }

  function patchMultiCase(caseId, updater) {
    setMultiCases((prev) =>
      prev.map((item) => {
        if (item.id !== caseId) return item;
        return typeof updater === "function" ? updater(item) : { ...item, ...updater };
      }),
    );
  }

  function flushEditorToCurrentState() {
    if (phase !== "ready" || viewMode === "compare" || isViewingV0 || !editorRef.current) return null;
    const html = editorRef.current.innerHTML;
    if (isMultiMode && activeMultiItem && activeMultiItem.draft && !activeMultiItem.committedStatus) {
      patchMultiCase(activeMultiItem.id, (item) => {
        if (!item.draft) return item;
        return {
          ...item,
          draft: { ...item.draft, body: html },
          versions: (item.versions || []).map((v) =>
            v.id === item.activeVersionId && v.id !== "v0" ? { ...v, body: html } : v,
          ),
        };
      });
      return html;
    }
    if (!isMultiMode && draft) {
      setDraft((prev) => (prev ? { ...prev, body: html } : prev));
      setVersions((prev) =>
        prev.map((v) => (v.id === activeVersionId && v.id !== "v0" ? { ...v, body: html } : v)),
      );
      return html;
    }
    return html;
  }

  function selectMultiCase(nextId) {
    if (!nextId || nextId === activeMultiId) return;
    flushEditorToCurrentState();
    syncedTokenRef.current = "";
    setRefineInput("");
    setActiveMultiId(nextId);
  }

  function buildGeneratedMultiResult(inputForm, rawData, isReal) {
    if (isReal) {
      const bodyHtml = rawData.bodyHtml || "";
      const result = {
        traceId: rawData.traceId || createCaseTraceId(),
        tier: rawData.tier,
        title: (rawData.title || "").trim() || inputForm.customTitle || "未命名客户案例",
        summary: rawData.summary || "",
        body: bodyHtml,
        canonicalBody: bodyHtml,
        layoutStyle: rawData.layoutStyle || inputForm.layoutStyle || "case_review",
        themeColor: rawData.themeColor || inputForm.themeColor || "#2563eb",
        keepImagesInPlain:
          typeof rawData.keepImagesInPlain === "boolean"
            ? rawData.keepImagesInPlain
            : inputForm.keepImagesInPlain !== false,
        categories: inputForm.categories?.length ? [...inputForm.categories] : [CASE_CATEGORIES[0]],
        cover: inputForm.images?.[0]?.url || "",
        seoTitle: "",
        keywords: "",
        seoDesc: "",
        tags: Array.isArray(rawData.tags) ? rawData.tags : [],
        suggestedRefines: Array.isArray(rawData.suggestedRefines) ? rawData.suggestedRefines : [],
        quality: {
          retainedImageCount: rawData.retainedImageCount || inputForm.images?.length || 0,
          removedComplianceCount: rawData.removedComplianceCount || 0,
        },
        originalTitle: "",
        originalSummary: "",
        originalBody: "",
      };
      const v1 = {
        id: "v1",
        label: "V1",
        title: result.title,
        summary: result.summary,
        body: result.body,
        canonicalBody: result.canonicalBody,
        layoutStyle: result.layoutStyle,
        themeColor: result.themeColor,
        keepImagesInPlain: result.keepImagesInPlain,
        seoTitle: result.seoTitle,
        keywords: result.keywords,
        seoDesc: result.seoDesc,
        tags: [...result.tags],
        suggestedRefines: [...result.suggestedRefines],
        note: "真实 Agent 生成版",
      };
      return {
        draft: result,
        versions: [v1],
        activeVersionId: "v1",
        notice: (rawData.changeSummary || []).filter(Boolean).join(" · "),
      };
    }

    const v1 = {
      id: "v1",
      label: "V1",
      title: rawData.title,
      summary: rawData.summary,
      body: rawData.body,
      canonicalBody: rawData.canonicalBody || rawData.body,
      layoutStyle: rawData.layoutStyle || inputForm.layoutStyle || "case_review",
      themeColor: rawData.themeColor || inputForm.themeColor || "#2563eb",
      keepImagesInPlain: rawData.keepImagesInPlain !== false,
      seoTitle: rawData.seoTitle || "",
      keywords: rawData.keywords || "",
      seoDesc: rawData.seoDesc || "",
      tags: [...(rawData.tags || [])],
      suggestedRefines: [...(rawData.suggestedRefines || [])],
      note: "首次生成版",
    };
    return {
      draft: {
        ...rawData,
        cover: inputForm.images?.[0]?.url || rawData.cover || "",
        categories: rawData.categories?.length ? [...rawData.categories] : inputForm.categories || [CASE_CATEGORIES[0]],
        originalTitle: "",
        originalSummary: "",
        originalBody: "",
      },
      versions: [v1],
      activeVersionId: "v1",
      notice: "",
    };
  }

  async function runOneMultiCaseEntry(entry, runToken, usedTitles) {
    const traceId = createCaseTraceId();
    patchMultiCase(entry.id, {
      status: "generating",
      errorMessage: "",
      activityLines: ["已收到结构化项目事实", "正在组织案例正文与核对口径"],
    });
    const styleCfg = {
      layoutStyle: entry.inputForm.layoutStyle || form.layoutStyle || "case_review",
      themeColor: entry.inputForm.themeColor || form.themeColor || "#2563eb",
      keepImagesInPlain: entry.inputForm.keepImagesInPlain !== false,
    };

    try {
      if (realAgent) {
        const data = await runCustomerCaseAgent({
          mode: "create",
          traceId,
          form: entry.inputForm,
          source: null,
          extra: "",
          enabledL2,
          existingTitles: [...usedTitles],
          layoutStyle: styleCfg.layoutStyle,
          themeColor: styleCfg.themeColor,
          keepImagesInPlain: styleCfg.keepImagesInPlain,
        });
        if (multiRunTokenRef.current !== runToken) return;
        const built = buildGeneratedMultiResult(entry.inputForm, data, true);
        if (built.draft.title) usedTitles.add(built.draft.title);
        if (data.modelNote) setModelNote(data.modelNote);
        patchMultiCase(entry.id, {
          status: "ready",
          errorMessage: "",
          draft: built.draft,
          versions: built.versions,
          activeVersionId: built.activeVersionId,
          activityLines: ["已完成生成并校验通过"],
          refineNotice: built.notice,
        });
        return;
      }

      await new Promise((resolve) => window.setTimeout(resolve, 460));
      if (multiRunTokenRef.current !== runToken) return;
      const result = generateCaseDraft(entry.inputForm, {
        enabledL2Keys: enabledL2,
        existingTitles: [...usedTitles],
        traceId,
        layoutStyle: styleCfg.layoutStyle,
        themeColor: styleCfg.themeColor,
        keepImagesInPlain: styleCfg.keepImagesInPlain,
      });
      const built = buildGeneratedMultiResult(entry.inputForm, result, false);
      if (built.draft.title) usedTitles.add(built.draft.title);
      patchMultiCase(entry.id, {
        status: "ready",
        errorMessage: "",
        draft: built.draft,
        versions: built.versions,
        activeVersionId: built.activeVersionId,
        activityLines: ["已整理成预览"],
        refineNotice: "",
      });
    } catch (err) {
      if (multiRunTokenRef.current !== runToken) return;
      patchMultiCase(entry.id, {
        status: "failed",
        errorMessage: err?.message || "生成失败，请重试",
      });
    }
  }

  function startMultiGeneration(selectedList) {
    clearTimers();
    const runToken = multiRunTokenRef.current + 1;
    multiRunTokenRef.current = runToken;
    syncedTokenRef.current = "";

    const styleCfg = {
      layoutStyle: form.layoutStyle || "case_review",
      themeColor: form.themeColor || "#2563eb",
      keepImagesInPlain: form.keepImagesInPlain !== false,
    };

    const queue = selectedList.map((splitItem) => ({
      id: splitItem.id,
      splitItem,
      inputForm: buildCaseInputForm(splitItem, form, styleCfg),
      status: "queued",
      errorMessage: "",
      committedStatus: "",
      savedCaseId: "",
      draft: null,
      versions: [],
      activeVersionId: "",
      activityLines: ["排队等待生成…"],
      refineNotice: "",
    }));

    setMultiCases(queue);
    setActiveMultiId(queue[0]?.id || "");
    setDraft(null);
    setVersions([]);
    setActiveVersionId("");
    setRefineInput("");
    setRefineNotice("");
    setViewMode("result");
    setPhonePreview(false);
    setPhase("ready");

    const usedTitles = new Set(
      getCases()
        .filter((item) => !item.bin)
        .map((item) => item.name)
        .filter(Boolean),
    );
    const concurrency = realAgent ? 2 : 1;
    let cursor = 0;

    async function worker() {
      while (multiRunTokenRef.current === runToken) {
        const idx = cursor;
        cursor += 1;
        if (idx >= queue.length) break;
        await runOneMultiCaseEntry(queue[idx], runToken, usedTitles);
      }
    }

    Promise.all(Array.from({ length: concurrency }, () => worker()));
  }

  async function retryMultiCaseItem(caseId) {
    const entry = multiCasesRef.current.find((c) => c.id === caseId);
    if (!entry || entry.status === "generating") return;
    const runToken = multiRunTokenRef.current;
    const usedTitles = new Set([
      ...getCases().filter((c) => !c.bin).map((c) => c.name),
      ...multiCasesRef.current.map((c) => c.draft?.title).filter(Boolean),
    ]);
    await runOneMultiCaseEntry(entry, runToken, usedTitles);
  }

  async function runGeneration(overrideForm) {
    const activeForm = overrideForm || form;
    if (!optimize) {
      const inspectText =
        formTab === "simple"
          ? String(activeForm.rawMaterial || "").trim()
          : [activeForm.rawMaterial, activeForm.challenge, activeForm.outcomes]
              .map((part) => String(part || "").trim())
              .filter(Boolean)
              .join("\n");
      const fileIds = getReadyFileIds();
      const hasFiles = fileIds.length > 0 || hasReadyFiles();
      const alreadyExtracted =
        Boolean(activeForm.skipAttachedFiles) ||
        (Boolean(extractedSourceSigRef.current) &&
          extractedSourceSigRef.current === getSourceSignature(activeForm.rawMaterial));
      const shouldDetect =
        isV2 &&
        !alreadyExtracted &&
        (inspectText.length >= 40 || hasFiles) &&
        (hasFiles || inspectText !== pickedRawRef.current) &&
        (hasFiles || uploadedFileFlag || inspectText.length >= 120 || !realAgent);

      // 二期详细模式若在原始资料/需求框中直接贴了多篇案例汇总，优先识别并进入批量拆条清单，不因单篇行业未填而阻断
      if (isV2 && shouldDetect) {
        setAnalyzing(true);
        setError("");
        try {
          const res = await inspectMaterial(inspectText, { extractFields: false });
          if (res.isMultiCase && res.cases.length >= 2) {
            const bundle = buildCaseSplitBundle({
              detectedCases: hydrateAnalyzedCases(res.cases),
              uploadedImages: collectSplitImages(activeForm.images, res.extractedImages),
              baseForm: activeForm,
              sourceEngine: realAgent ? "real" : "local",
            });
            setSplitItems(bundle.items);
            setSplitSelectedIds(bundle.items.map((it) => it.id));
            setSplitUnassignedImages(bundle.unassignedImages);
            setSplitSourceSummary(bundle.sourceSummary);
            setPickOrigin("generate");
            setPickPurpose("generate");
            setPhase("picking");
            return;
          }
        } finally {
          setAnalyzing(false);
        }
      }

      const msg = validateCreate(activeForm, formTab);
      if (msg) {
        setError(msg);
        return;
      }

      // 一期在「AI 提取并填入下方」阶段已完成单篇提取，点击生成直接按下方表单生成，不再二次弹出「选择要生成的案例」
    }
    const preparedForm =
      !optimize && formTab === "simple"
        ? {
            ...activeForm,
            autoMatch: true,
          }
        : activeForm;
    setMultiCases([]);
    setActiveMultiId("");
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
      const attachedIds = activeForm.skipAttachedFiles ? [] : getReadyFileIds();
      runCustomerCaseAgent({
        mode: optimize ? "optimize" : "create",
        traceId,
        form: optimize ? { ...activeForm, anonymityMode: "public" } : activeForm,
        source: optimize ? source : null,
        extra,
        fileIds: attachedIds,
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

        const localDocText = activeForm.skipAttachedFiles ? "" : getLocalAttachedText();
        const localExtra = [extra, localDocText].filter(Boolean).join("\n\n");
        const localActiveForm = localDocText
          ? {
              ...activeForm,
              rawMaterial: [activeForm.rawMaterial, localDocText]
                .filter((s) => String(s || "").trim())
                .join("\n\n"),
            }
          : activeForm;

        let result;
        if (optimize) {
          result = optimizeCaseDraft(
            source,
            {
              extra: localExtra,
              keepTitle: false,
              customTitle: localActiveForm.customTitle,
              language: localActiveForm.language,
              enableWebSearch: localActiveForm.enableWebSearch,
              industryRule: localActiveForm.industryRule,
              layoutStyle: localActiveForm.layoutStyle || "case_review",
              themeColor: localActiveForm.themeColor || "#2563eb",
              keepImagesInPlain: localActiveForm.keepImagesInPlain !== false,
              enabledL2Keys: enabledL2,
              traceId,
            },
          );
          lastGenContextRef.current = {
            lastInput: {
              ...localActiveForm,
              industry: source?.categories?.[0] || "智慧交通",
              challenge: `${source?.summary || ""} ${localExtra}`.trim(),
            },
            lastOptions: commonOptions,
          };
        } else {
          result = generateCaseDraft(localActiveForm, commonOptions);
          lastGenContextRef.current = {
            lastInput: localActiveForm,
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

  function updateCurrentDraftFields(patch) {
    if (isMultiMode && activeMultiItem) {
      patchMultiCase(activeMultiItem.id, (item) => {
        if (!item.draft || item.committedStatus) return item;
        const nextDraft = { ...item.draft, ...patch };
        return {
          ...item,
          draft: nextDraft,
          versions: (item.versions || []).map((v) =>
            v.id === item.activeVersionId && v.id !== "v0"
              ? {
                  ...v,
                  ...(patch.title !== undefined ? { title: patch.title } : {}),
                  ...(patch.summary !== undefined ? { summary: patch.summary } : {}),
                  ...(patch.body !== undefined ? { body: patch.body } : {}),
                }
              : v,
          ),
        };
      });
      return;
    }
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
    setVersions((prev) =>
      prev.map((v) =>
        v.id === activeVersionId && v.id !== "v0"
          ? {
              ...v,
              ...(patch.title !== undefined ? { title: patch.title } : {}),
              ...(patch.summary !== undefined ? { summary: patch.summary } : {}),
              ...(patch.body !== undefined ? { body: patch.body } : {}),
            }
          : v,
      ),
    );
  }

  async function applyStyleToDraftObj(targetDraft, stylePatch) {
    const nextStyle = stylePatch.layoutStyle || targetDraft.layoutStyle || form.layoutStyle || "case_review";
    const nextColor = stylePatch.themeColor || targetDraft.themeColor || form.themeColor || "#2563eb";
    const nextKeep =
      typeof stylePatch.keepImagesInPlain === "boolean"
        ? stylePatch.keepImagesInPlain
        : targetDraft.keepImagesInPlain !== false;

    if (realAgent && targetDraft.traceId) {
      try {
        const res = await rerenderCustomerCase({
          traceId: targetDraft.traceId,
          layoutStyle: nextStyle,
          themeColor: nextColor,
          keepImagesInPlain: nextKeep,
        });
        if (res?.ok && res.bodyHtml) {
          return {
            body: res.bodyHtml,
            layoutStyle: nextStyle,
            themeColor: nextColor,
            keepImagesInPlain: nextKeep,
            zeroToken: true,
          };
        }
      } catch {
        // 缓存失效时自动降级本地无损重绘
      }
    }

    const rerendered = rerenderCaseHtml({
      canonicalBody: targetDraft.canonicalBody || targetDraft.body,
      currentBody: targetDraft.body,
      layoutStyle: nextStyle,
      themeColor: nextColor,
      keepImagesInPlain: nextKeep,
    });
    return {
      body: rerendered,
      layoutStyle: nextStyle,
      themeColor: nextColor,
      keepImagesInPlain: nextKeep,
      zeroToken: false,
    };
  }

  async function handleSwitchPreviewStyle(patch) {
    if (!currentDraft || refineBusy || styleSwitching || isViewingV0 || currentCommittedStatus) return;
    const latestHtml = editorRef.current?.innerHTML || currentDraft.body;
    const baseDraft = { ...currentDraft, body: latestHtml };
    const nextStyle = patch.layoutStyle || baseDraft.layoutStyle || form.layoutStyle || "case_review";
    const nextColor = patch.themeColor || baseDraft.themeColor || form.themeColor || "#2563eb";
    const nextKeep =
      typeof patch.keepImagesInPlain === "boolean"
        ? patch.keepImagesInPlain
        : baseDraft.keepImagesInPlain !== false;

    patchForm({
      layoutStyle: nextStyle,
      themeColor: nextColor,
      keepImagesInPlain: nextKeep,
    });

    setStyleSwitching(true);
    try {
      const styled = await applyStyleToDraftObj(baseDraft, {
        layoutStyle: nextStyle,
        themeColor: nextColor,
        keepImagesInPlain: nextKeep,
      });
      const styleLabel =
        nextStyle === "case_review"
          ? "项目复盘风"
          : nextStyle === "native_html"
            ? "官网原生排版"
            : "极简纯文本";
      const noticeText = `${styled.zeroToken ? "已 0 Token " : "已"}切换为「${styleLabel}」`;
      syncedTokenRef.current = "";

      if (isMultiMode && activeMultiItem) {
        patchMultiCase(activeMultiItem.id, (item) => {
          if (!item.draft) return item;
          return {
            ...item,
            draft: {
              ...item.draft,
              body: styled.body,
              layoutStyle: styled.layoutStyle,
              themeColor: styled.themeColor,
              keepImagesInPlain: styled.keepImagesInPlain,
            },
            versions: (item.versions || []).map((v) =>
              v.id === item.activeVersionId && v.id !== "v0"
                ? {
                    ...v,
                    body: styled.body,
                    layoutStyle: styled.layoutStyle,
                    themeColor: styled.themeColor,
                    keepImagesInPlain: styled.keepImagesInPlain,
                  }
                : v,
            ),
            refineNotice: noticeText,
          };
        });
      } else {
        setDraft((prev) => ({
          ...prev,
          body: styled.body,
          layoutStyle: styled.layoutStyle,
          themeColor: styled.themeColor,
          keepImagesInPlain: styled.keepImagesInPlain,
        }));
        setVersions((prev) =>
          prev.map((v) =>
            v.id === activeVersionId && v.id !== "v0"
              ? {
                  ...v,
                  body: styled.body,
                  layoutStyle: styled.layoutStyle,
                  themeColor: styled.themeColor,
                  keepImagesInPlain: styled.keepImagesInPlain,
                }
              : v,
          ),
        );
        setRefineNotice(noticeText);
      }
    } finally {
      setStyleSwitching(false);
    }
  }

  async function handleApplyStyleToAllMulti() {
    if (!isMultiMode || !currentDraft || styleSwitching || refineBusy) return;
    flushEditorToCurrentState();
    const stylePatch = {
      layoutStyle: currentDraft.layoutStyle || form.layoutStyle || "case_review",
      themeColor: currentDraft.themeColor || form.themeColor || "#2563eb",
      keepImagesInPlain: currentDraft.keepImagesInPlain !== false,
    };
    const targets = multiCasesRef.current.filter(
      (item) => item.status === "ready" && item.draft && !item.committedStatus,
    );
    if (!targets.length) return;
    setStyleSwitching(true);
    try {
      const updates = new Map();
      await Promise.all(
        targets.map(async (item) => {
          const styled = await applyStyleToDraftObj(item.draft, stylePatch);
          updates.set(item.id, styled);
        }),
      );
      syncedTokenRef.current = "";
      setMultiCases((prev) =>
        prev.map((item) => {
          const styled = updates.get(item.id);
          if (!styled || !item.draft) return item;
          return {
            ...item,
            draft: {
              ...item.draft,
              body: styled.body,
              layoutStyle: styled.layoutStyle,
              themeColor: styled.themeColor,
              keepImagesInPlain: styled.keepImagesInPlain,
            },
            versions: (item.versions || []).map((v) =>
              v.id === item.activeVersionId && v.id !== "v0"
                ? {
                    ...v,
                    body: styled.body,
                    layoutStyle: styled.layoutStyle,
                    themeColor: styled.themeColor,
                    keepImagesInPlain: styled.keepImagesInPlain,
                  }
                : v,
            ),
            refineNotice:
              item.id === activeMultiItem?.id
                ? `已将当前版式同步至全部 ${updates.size} 篇待处理案例`
                : item.refineNotice,
          };
        }),
      );
    } finally {
      setStyleSwitching(false);
    }
  }

  function handleSelectVersion(version) {
    if (!currentDraft) return;
    flushEditorToCurrentState();
    if (isMultiMode && activeMultiItem) {
      syncedTokenRef.current = "";
      patchMultiCase(activeMultiItem.id, (item) => {
        if (!item.draft) return item;
        return {
          ...item,
          activeVersionId: version.id,
          draft: {
            ...item.draft,
            title: version.title,
            summary: version.summary,
            body: version.body,
            canonicalBody: version.canonicalBody || item.draft.canonicalBody,
            layoutStyle: version.layoutStyle || item.draft.layoutStyle,
            themeColor: version.themeColor || item.draft.themeColor,
            keepImagesInPlain:
              typeof version.keepImagesInPlain === "boolean"
                ? version.keepImagesInPlain
                : item.draft.keepImagesInPlain,
            seoTitle: version.seoTitle ?? item.draft.seoTitle,
            keywords: version.keywords ?? item.draft.keywords,
            seoDesc: version.seoDesc ?? item.draft.seoDesc,
            tags: [...(version.tags || item.draft.tags || [])],
            suggestedRefines: [...(version.suggestedRefines || item.draft.suggestedRefines || [])],
          },
          refineNotice: `已切换至 ${version.label}`,
        };
      });
      return;
    }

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
      canonicalBody: version.canonicalBody || prev.canonicalBody,
      layoutStyle: version.layoutStyle || prev.layoutStyle,
      themeColor: version.themeColor || prev.themeColor,
      keepImagesInPlain:
        typeof version.keepImagesInPlain === "boolean"
          ? version.keepImagesInPlain
          : prev.keepImagesInPlain,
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
    if (!text || !currentDraft || refineBusy || isViewingV0 || currentCommittedStatus) return;

    const targetMultiId = isMultiMode ? activeMultiItem?.id || "" : "";
    const targetForm = isMultiMode ? activeMultiItem?.inputForm || form : form;
    const targetVersions = currentVersions;
    const baseDraft = {
      ...currentDraft,
      body: isViewingV0 ? currentDraft.body : editorRef.current?.innerHTML || currentDraft.body,
    };

    const commitRefinedVersion = (refined, nextLabel, nextId, noteText, noticeText) => {
      const nextVer = {
        id: nextId,
        label: nextLabel,
        title: refined.title,
        summary: refined.summary,
        body: refined.body,
        canonicalBody: refined.canonicalBody || refined.body,
        layoutStyle: refined.layoutStyle || baseDraft.layoutStyle || targetForm.layoutStyle || "case_review",
        themeColor: refined.themeColor || baseDraft.themeColor || targetForm.themeColor || "#2563eb",
        keepImagesInPlain: refined.keepImagesInPlain !== false,
        seoTitle: refined.seoTitle || "",
        keywords: refined.keywords || "",
        seoDesc: refined.seoDesc || "",
        tags: [...(refined.tags || [])],
        suggestedRefines: [...(refined.suggestedRefines || [])],
        note: noteText,
      };
      syncedTokenRef.current = "";
      if (targetMultiId) {
        patchMultiCase(targetMultiId, (item) => ({
          ...item,
          draft: refined,
          versions: [...(item.versions || []), nextVer],
          activeVersionId: nextId,
          refineNotice: noticeText,
        }));
      } else {
        setDraft(refined);
        setVersions((prev) => [...prev, nextVer]);
        setActiveVersionId(nextId);
        setRefineNotice(noticeText);
      }
      setRefineInput("");
    };

    if (realAgent) {
      setRefineBusy(true);
      if (targetMultiId) patchMultiCase(targetMultiId, { refineNotice: "" });
      else setRefineNotice("");
      setActivityLines([]);
      const traceId = baseDraft.traceId;
      fetchCaseActivity(traceId, 0, true)
        .then((head) => head?.seq || 0)
        .catch(() => 0)
        .then((seq) => {
          watchActivity(traceId, seq);
          return runCustomerCaseAgent({
            mode: "refine",
            traceId,
            instruction: text,
            form: optimize ? { ...targetForm, anonymityMode: "public" } : targetForm,
            source: targetMultiId ? null : source,
            extra: targetMultiId ? "" : extra,
            fileIds: targetMultiId || targetForm?.skipAttachedFiles ? [] : getReadyFileIds(),
            enabledL2,
            layoutStyle: baseDraft.layoutStyle || targetForm.layoutStyle || "case_review",
            themeColor: baseDraft.themeColor || targetForm.themeColor || "#2563eb",
            keepImagesInPlain: baseDraft.keepImagesInPlain !== false,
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
            canonicalBody: data.bodyHtml || baseDraft.canonicalBody || baseDraft.body,
            seoTitle: baseDraft.seoTitle,
            keywords: baseDraft.keywords,
            seoDesc: baseDraft.seoDesc,
            tags: baseDraft.tags,
            suggestedRefines:
              Array.isArray(data.suggestedRefines) && data.suggestedRefines.length
                ? data.suggestedRefines
                : baseDraft.suggestedRefines || [],
          };
          const aiCount = targetVersions.filter((v) => v.id !== "v0").length;
          const nextLabel = `V1.${aiCount}`;
          const nextId = `v1_${aiCount}`;
          setModelNote(data.modelNote || modelNote);
          commitRefinedVersion(
            refined,
            nextLabel,
            nextId,
            data.changeSummary?.[0] || text,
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
          const errMsg = err?.message || "真实 Agent 微调失败";
          if (targetMultiId) patchMultiCase(targetMultiId, { refineNotice: errMsg });
          else setRefineNotice(errMsg);
        })
        .finally(() => {
          clearTimers();
          setRefineBusy(false);
        });
      return;
    }

    setRefineBusy(true);
    if (targetMultiId) patchMultiCase(targetMultiId, { refineNotice: "" });
    else setRefineNotice("");
    const lines = localRefineLines(text);
    setActivityLines([lines[0]]);
    timersRef.current.push(window.setTimeout(() => setActivityLines(lines.slice(0, 2)), 450));

    timersRef.current.push(
      window.setTimeout(() => {
        const refined = refineCaseDraft(baseDraft, text, {
          optimize: targetMultiId ? false : optimize,
          language: targetForm.language || "zh",
          layoutStyle: baseDraft.layoutStyle || targetForm.layoutStyle || "case_review",
          themeColor: baseDraft.themeColor || targetForm.themeColor || "#2563eb",
          keepImagesInPlain: baseDraft.keepImagesInPlain !== false,
          lastInput: targetMultiId ? targetForm : lastGenContextRef.current?.lastInput,
          lastOptions: targetMultiId
            ? { enabledL2Keys: enabledL2 }
            : lastGenContextRef.current?.lastOptions,
        });
        const aiCount = targetVersions.filter((v) => v.id !== "v0").length;
        const nextLabel = `V1.${aiCount}`;
        const nextId = `v1_${aiCount}`;
        commitRefinedVersion(
          refined,
          nextLabel,
          nextId,
          refined.refineNote,
          `${nextLabel} · ${refined.refineNote}`,
        );
        setRefineBusy(false);
        setActivityLines(lines);
        trackCaseAiEvent("case_ai_quick_refine", {
          trace_id: baseDraft.traceId,
          instruction: text,
          version: nextLabel,
        });
      }, 900),
    );
  }

  function buildCommitPayloadFor(targetDraft, status, latestBodyOverride) {
    if (!targetDraft) return null;
    const latestBody =
      typeof latestBodyOverride === "string" ? latestBodyOverride : targetDraft.body || "";
    const cleanTitle = String(targetDraft.title || "").trim() || "未命名客户案例";
    return {
      title: cleanTitle,
      name: cleanTitle,
      summary: String(targetDraft.summary || "").trim(),
      body: latestBody,
      categories: targetDraft.categories?.length ? targetDraft.categories : [],
      seoTitle: targetDraft.seoTitle || "",
      keywords: targetDraft.keywords || "",
      seoDesc: targetDraft.seoDesc || "",
      tags: targetDraft.tags || [],
      cover: targetDraft.cover || source?.cover || "",
      status,
      traceId: targetDraft.traceId,
    };
  }

  function buildStashEntryInfo({ id = "single", targetDraft, targetVersions, targetActiveVerId, targetForm, bodyOverride }) {
    const aiVers = (targetVersions || []).filter((v) => v.id !== "v0");
    const activeVer =
      aiVers.find((v) => v.id === targetActiveVerId) || aiVers[aiVers.length - 1] || null;
    const versionLabel = activeVer?.label || "V1";
    const otherLabels = aiVers.filter((v) => v.id !== activeVer?.id).map((v) => v.label);
    return {
      id,
      title: String(targetDraft?.title || "未命名客户案例").trim(),
      versionLabel,
      totalAiVersions: Math.max(1, aiVers.length),
      otherLabels,
      draft: {
        ...targetDraft,
        body: typeof bodyOverride === "string" ? bodyOverride : targetDraft?.body || "",
      },
      versions: targetVersions || [],
      activeVersionId: activeVer?.id || targetActiveVerId || "",
      form: targetForm || form,
    };
  }

  function requestStashConfirm(scope = "single") {
    if (refineBusy) return;
    const latestHtml = flushEditorToCurrentState();

    if (scope === "multi_all") {
      const pending = multiCasesRef.current.filter(
        (item) => item.status === "ready" && item.draft && !item.committedStatus,
      );
      if (!pending.length) return;
      const entries = pending.map((item) =>
        buildStashEntryInfo({
          id: item.id,
          targetDraft: item.draft,
          targetVersions: item.versions,
          targetActiveVerId: item.activeVersionId,
          targetForm: item.inputForm,
          bodyOverride: item.id === activeMultiItem?.id && latestHtml !== null ? latestHtml : undefined,
        }),
      );
      setStashConfirm({ scope: "multi_all", entries });
      return;
    }

    if (isMultiMode && activeMultiItem) {
      if (!activeMultiItem.draft || activeMultiItem.committedStatus) return;
      const entry = buildStashEntryInfo({
        id: activeMultiItem.id,
        targetDraft: activeMultiItem.draft,
        targetVersions: activeMultiItem.versions,
        targetActiveVerId: activeMultiItem.activeVersionId,
        targetForm: activeMultiItem.inputForm,
        bodyOverride: latestHtml !== null ? latestHtml : undefined,
      });
      setStashConfirm({ scope: "multi_one", entries: [entry] });
      return;
    }

    if (!draft || isViewingV0) return;
    const entry = buildStashEntryInfo({
      id: "single",
      targetDraft: draft,
      targetVersions: versions,
      targetActiveVerId: activeVersionId,
      targetForm: form,
      bodyOverride: latestHtml !== null ? latestHtml : undefined,
    });
    setStashConfirm({ scope: "single", entries: [entry] });
  }

  function advanceToNextPendingMulti(excludeIds = []) {
    const excludeSet = new Set(excludeIds);
    const nextPending = multiCasesRef.current.find(
      (item) => !excludeSet.has(item.id) && !item.committedStatus,
    );
    if (nextPending) {
      syncedTokenRef.current = "";
      setRefineInput("");
      setActiveMultiId(nextPending.id);
    }
  }

  function executeConfirmedStash(confirmPayload = stashConfirm, closeAfter = false) {
    if (!confirmPayload?.entries?.length) return;
    const { scope, entries } = confirmPayload;

    if (scope === "single") {
      const entry = entries[0];
      stashSingleCaseDraft({
        mode: optimize ? "optimize" : "create",
        engine: realAgent ? "real" : "local",
        source: optimize ? source : null,
        form: entry.form,
        draft: entry.draft,
        versions: entry.versions,
        activeVersionId: entry.activeVersionId,
        enabledL2,
        onlyActiveVersion: true,
      });
      setStashConfirm(null);
      setCloseConfirmOpen(false);
      onStashed?.(`已仅将当前选定版本（${entry.versionLabel}）暂存至 AI 案例任务箱`);
      onClose?.();
      return;
    }

    if (scope === "multi_one") {
      const entry = entries[0];
      stashSingleCaseDraft({
        mode: "create",
        engine: realAgent ? "real" : "local",
        source: null,
        form: entry.form,
        draft: entry.draft,
        versions: entry.versions,
        activeVersionId: entry.activeVersionId,
        enabledL2,
        onlyActiveVersion: true,
      });
      patchMultiCase(entry.id, {
        committedStatus: "stashed",
        refineNotice: `已仅将当前选定版本（${entry.versionLabel}）暂存至 AI 案例任务箱`,
      });
      setStashConfirm(null);
      setCloseConfirmOpen(false);
      onStashed?.(`「${entry.title}」当前选定版本（${entry.versionLabel}）已暂存至 AI 案例任务箱`);
      if (closeAfter) {
        onClose?.();
      } else {
        advanceToNextPendingMulti([entry.id]);
      }
      return;
    }

    // multi_all
    stashMultipleCaseDrafts(
      entries.map((entry) => ({
        form: entry.form,
        draft: entry.draft,
        activeVersionLabel: entry.versionLabel,
      })),
      { engine: realAgent ? "real" : "local", enabledL2 },
    );
    const idSet = new Set(entries.map((e) => e.id));
    setMultiCases((prev) =>
      prev.map((item) =>
        idSet.has(item.id)
          ? { ...item, committedStatus: "stashed", refineNotice: "已仅暂存当前选定版本至 AI 案例任务箱" }
          : item,
      ),
    );
    setStashConfirm(null);
    setCloseConfirmOpen(false);
    onStashed?.(`已将 ${entries.length} 篇案例各自当前选定版本暂存至 AI 案例任务箱`);
    onClose?.();
  }

  function handleStashAndCloseFromConfirm() {
    const latestHtml = flushEditorToCurrentState();
    if (isMultiMode) {
      const pending = multiCasesRef.current.filter(
        (item) => item.status === "ready" && item.draft && !item.committedStatus,
      );
      if (!pending.length) {
        confirmAbandonClose();
        return;
      }
      const entries = pending.map((item) =>
        buildStashEntryInfo({
          id: item.id,
          targetDraft: item.draft,
          targetVersions: item.versions,
          targetActiveVerId: item.activeVersionId,
          targetForm: item.inputForm,
          bodyOverride: item.id === activeMultiItem?.id && latestHtml !== null ? latestHtml : undefined,
        }),
      );
      executeConfirmedStash({ scope: "multi_all", entries }, true);
      return;
    }
    if (!draft) {
      confirmAbandonClose();
      return;
    }
    const entry = buildStashEntryInfo({
      id: "single",
      targetDraft: draft,
      targetVersions: versions,
      targetActiveVerId: activeVersionId,
      targetForm: form,
      bodyOverride: latestHtml !== null ? latestHtml : undefined,
    });
    executeConfirmedStash({ scope: "single", entries: [entry] }, true);
  }

  function handleCommit(status) {
    const latestHtml = flushEditorToCurrentState();

    if (isMultiMode && activeMultiItem) {
      if (!activeMultiItem.draft || activeMultiItem.committedStatus) return;
      const payload = buildCommitPayloadFor(
        activeMultiItem.draft,
        status,
        latestHtml !== null ? latestHtml : activeMultiItem.draft.body,
      );
      if (!payload) return;
      const saved = onCommit?.(payload, status);
      const eventName = status === "published" ? "case_ai_save_publish" : "case_ai_save_draft";
      trackCaseAiEvent(eventName, {
        trace_id: activeMultiItem.draft.traceId,
        mode,
        tier: activeMultiItem.draft.tier,
        saved_id: saved?.id || "",
      });
      if (saved === null) return;
      patchMultiCase(activeMultiItem.id, {
        committedStatus: status === "published" ? "published" : "draft",
        savedCaseId: saved?.id || "",
        refineNotice: status === "published" ? "本篇案例已发布上线" : "本篇案例已保存为草稿",
      });
      advanceToNextPendingMulti([activeMultiItem.id]);
      return;
    }

    const payload = buildCommitPayloadFor(
      draft,
      status,
      isViewingV0 ? draft?.body : latestHtml !== null ? latestHtml : draft?.body,
    );
    if (!payload) return;
    const saved = onCommit?.(payload, status);
    const eventName = status === "published" ? "case_ai_save_publish" : "case_ai_save_draft";
    trackCaseAiEvent(eventName, {
      trace_id: draft.traceId,
      mode,
      tier: draft.tier,
      saved_id: saved?.id || source?.id || "",
    });
    if (saved === null) return;
    onClose?.();
  }

  function handleCommitAllMulti(status) {
    if (!isMultiMode) return;
    const latestHtml = flushEditorToCurrentState();
    const pending = multiCasesRef.current.filter(
      (item) => item.status === "ready" && item.draft && !item.committedStatus,
    );
    if (!pending.length) return;
    const savedMap = new Map();
    pending.forEach((item) => {
      const payload = buildCommitPayloadFor(
        item.draft,
        status,
        item.id === activeMultiItem?.id && latestHtml !== null ? latestHtml : item.draft.body,
      );
      if (!payload) return;
      const saved = onCommit?.(payload, status, { silent: true });
      if (saved !== null) savedMap.set(item.id, saved?.id || "");
    });
    if (!savedMap.size) return;
    setMultiCases((prev) =>
      prev.map((item) =>
        savedMap.has(item.id)
          ? {
              ...item,
              committedStatus: status === "published" ? "published" : "draft",
              savedCaseId: savedMap.get(item.id) || "",
              refineNotice: status === "published" ? "已发布上线" : "已保存为草稿",
            }
          : item,
      ),
    );
    onStashed?.(
      status === "published"
        ? `已批量发布 ${savedMap.size} 篇客户案例`
        : `已批量保存 ${savedMap.size} 篇客户案例为草稿`,
    );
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

  const pendingMultiReadyList = isMultiMode
    ? multiCases.filter((item) => item.status === "ready" && item.draft && !item.committedStatus)
    : [];
  const multiWorkingCount = isMultiMode
    ? multiCases.filter((item) => item.status === "queued" || item.status === "generating").length
    : 0;
  const multiDoneCount = isMultiMode
    ? multiCases.filter((item) => item.status === "ready" || item.status === "failed").length
    : 0;
  const multiPendingTotal = isMultiMode
    ? multiCases.filter((item) => !item.committedStatus).length
    : 0;

  function requestBackStep(target) {
    if (target === "idle" && phase === "picking") {
      setBackConfirm({
        target: "idle",
        title: "确认返回修改资料？",
        desc: "返回修改资料后，当前识别拆分出的案例清单与已编辑内容不会保留，修改完成后将重新识别并生成。",
        confirmLabel: "确认返回",
      });
      return;
    }
    if (target === "picking" && phase === "ready" && isMultiMode) {
      if (multiPendingTotal === 0 && multiWorkingCount === 0) {
        setPhase("picking");
        return;
      }
      setBackConfirm({
        target: "picking",
        title: "确认返回修改拆条清单？",
        desc: "返回修改拆条清单后，当前未保存的案例预览与微调版本不会保留，修改完成后需要重新生成。",
        confirmLabel: "确认返回",
      });
      return;
    }
    if (target === "idle" && phase === "ready") {
      setBackConfirm({
        target: "idle",
        title: "确认返回修改素材？",
        desc: "返回修改素材后，当前已生成的预览内容与微调版本不会保留，修改完成后将重新生成。",
        confirmLabel: "确认返回",
      });
      return;
    }
    setError("");
    setPhase(target);
  }

  function executeConfirmedBack() {
    if (!backConfirm) return;
    const { target } = backConfirm;
    multiRunTokenRef.current += 1;
    clearTimers();
    setBackConfirm(null);
    setError("");
    setPhase(target);
  }

  function requestClose() {
    if (backConfirm) {
      setBackConfirm(null);
      return;
    }
    if (stashConfirm) {
      setStashConfirm(null);
      return;
    }
    if (closeConfirmOpen) {
      setCloseConfirmOpen(false);
      return;
    }
    if (phase === "ready" && isMultiMode && multiPendingTotal === 0 && multiWorkingCount === 0) {
      onClose?.();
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
    multiRunTokenRef.current += 1;
    clearTimers();
    setBackConfirm(null);
    setStashConfirm(null);
    setCloseConfirmOpen(false);
    onClose?.();
  }

  requestCloseRef.current = requestClose;

  const genSteps = FIXED_PROGRESS;

  const modalSizeClass =
    phase === "ready"
      ? isMultiMode
        ? "is-wide is-multi-wide"
        : "is-wide"
      : phase === "generating"
        ? "is-narrow"
        : phase === "picking" && isV2
          ? "is-batch-list"
          : optimize
            ? "is-opt-form"
            : "is-form";

  const activeSingleVersionLabel =
    (currentVersions.find((v) => v.id === currentActiveVersionId && v.id !== "v0") ||
      currentVersions[currentVersions.length - 1])?.label || "V1";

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
                onClick={() => requestBackStep(isMultiMode ? "picking" : "idle")}
              >
                {isMultiMode ? "返回修改拆条清单" : "返回修改素材并重新生成"}
              </button>
            ) : phase === "picking" ? (
              <button
                type="button"
                className="ccw-back-btn"
                onClick={() => requestBackStep("idle")}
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
                  : isMultiMode
                    ? `案例预览（${multiCases.length} 篇）`
                    : "案例预览"
                : phase === "picking"
                  ? isV2
                    ? "批量选择生成案例"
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
            {phase === "ready" && currentDraft && (
              <>
                <div className="ccw-ver-group" role="tablist" aria-label="版本切换">
                  {currentVersions.map((ver) => (
                    <button
                      key={ver.id}
                      type="button"
                      role="tab"
                      aria-selected={currentActiveVersionId === ver.id}
                      className={`ccw-ver-pill${currentActiveVersionId === ver.id ? " is-on" : ""}`}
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
                    <MaterialUploadBox
                      variant="case"
                      rows={3}
                      value={extra}
                      placeholder="如有额外信息请补充，比如项目背景、实施过程、量化结果或客户原话，也可直接拖入本地文件"
                      onChange={(val) => setExtra(val)}
                      files={uploadedFiles}
                      onFilesSelected={onMaterialFiles}
                      onRemoveFile={onRemoveMaterialFile}
                      collapsed={!rawOpen}
                      onExpand={() => setRawOpen(true)}
                      collapsedPreview={extra.replace(/\s+/g, " ").trim()}
                      collapsedEmptyText="+ 粘贴补充内容，或拖入 / 上传文件"
                    />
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
                        <MaterialUploadBox
                          id="ccw-simple-raw"
                          variant="case"
                          rows={5}
                          value={form.rawMaterial}
                          placeholder="粘贴微信聊天记录、项目简介，或直接拖入本地文档"
                          onChange={(val) => {
                            pickedRawRef.current = "";
                            patchForm({ rawMaterial: val });
                          }}
                          files={uploadedFiles}
                          onFilesSelected={onMaterialFiles}
                          onRemoveFile={onRemoveMaterialFile}
                          allowImages
                        />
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
                    <MaterialUploadBox
                      variant="case"
                      rows={3}
                      value={form.rawMaterial}
                      placeholder={
                        !isV2
                          ? "粘贴微信聊天、合同摘要或项目说明，也可直接拖入文件（单次仅支持生成 1 个案例）"
                          : "粘贴微信聊天、合同摘要或项目说明，也可直接拖入本地文件"
                      }
                      onChange={(val) => {
                        pickedRawRef.current = "";
                        setMultiExtractNotice("");
                        patchForm({ rawMaterial: val });
                      }}
                      files={uploadedFiles}
                      onFilesSelected={onMaterialFiles}
                      onRemoveFile={onRemoveMaterialFile}
                      allowImages
                      collapsed={!rawOpen}
                      onExpand={() => setRawOpen(true)}
                      collapsedPreview={form.rawMaterial.replace(/\s+/g, " ").trim()}
                      collapsedEmptyText="+ 粘贴资料，或拖入 / 上传文件"
                      rightActions={
                        <button
                          type="button"
                          className="ccw-extract-btn"
                          disabled={
                            extracting ||
                            uploadedFiles.some((f) => f.status === "parsing") ||
                            (!form.rawMaterial.trim() && !hasReadyFiles())
                          }
                          onClick={onExtractFields}
                        >
                          {extracting ? "提取中…" : "AI 提取并填入下方"}
                        </button>
                      }
                      footerExtra={
                        !isV2 ? (
                          <p className={`ccw-raw-hint${multiExtractNotice ? " is-multi" : ""}`}>
                            {multiExtractNotice || "提醒：单次仅支持生成 1 个客户案例；若粘贴或上传多个案例，AI 提取会自动识别数量并默认只把第 1 个填入下方。"}
                          </p>
                        ) : null
                      }
                    />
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

        {/* ================= STAGE 1.5：一期 n 选 1 单选 / 二期多案例结构化批量选择清单 ================= */}
        {phase === "picking" && (
          isV2 ? (
            <>
              <CaseSplitConfirmView
                items={splitItems}
                selectedIds={splitSelectedIds}
                onChangeItems={(nextItems) => {
                  setSplitItems(nextItems);
                  if (error) setError("");
                }}
                onChangeSelectedIds={setSplitSelectedIds}
                unassignedImages={splitUnassignedImages}
                onChangeUnassignedImages={setSplitUnassignedImages}
                sourceSummary={splitSourceSummary}
                originHint={
                  pickOrigin === "extract"
                    ? "已自动结构化提取各案例事实，勾选后可直接批量生成（仅勾 1 篇也可填入详细模式）"
                    : "核对各案例结构化字段、关联产品与实拍图，勾选后直接在弹窗内生成预览"
                }
              />
              <footer className="ccw-form-foot">
                <div className="ccw-foot-left">
                  {error ? (
                    <span className="ccw-error-inline">{error}</span>
                  ) : (
                    <span style={{ fontSize: 12, color: "var(--cc-ink-meta)" }}>
                      生成后留在当前弹窗逐篇预览、微调并切换版本，仅点击「暂存任务箱」时才存入任务箱
                    </span>
                  )}
                </div>
                <div className="ccw-foot-actions">
                  <button
                    type="button"
                    className="ccw-btn"
                    disabled={extracting}
                    onClick={() => requestBackStep("idle")}
                  >
                    返回修改资料
                  </button>
                  {pickOrigin === "extract" && splitSelectedIds.length === 1 && (
                    <button
                      type="button"
                      className="ccw-btn"
                      disabled={extracting}
                      onClick={fillDetailFormFromSelectedSplit}
                    >
                      仅填入详细模式
                    </button>
                  )}
                  <button
                    type="button"
                    className="ccw-btn is-primary"
                    disabled={extracting || splitSelectedIds.length === 0}
                    onClick={confirmPickedCase}
                  >
                    {splitSelectedIds.length >= 2
                      ? `批量生成已选 ${splitSelectedIds.length} 篇案例`
                      : "生成选中案例（单篇预览）"}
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

        {/* ================= STAGE 3：聚焦预览与确认落库（单篇 & 多案例同窗预览共用） ================= */}
        {phase === "ready" && (isMultiMode || currentDraft) && (
          <>
            {isV2 && currentDraft && !isViewingV0 && !currentCommittedStatus && (
              <div className="ccw-style-bar">
                <CaseLayoutStylePicker
                  variant="toolbar"
                  value={currentDraft.layoutStyle || form.layoutStyle || "case_review"}
                  onChange={(layoutStyle) => handleSwitchPreviewStyle({ layoutStyle })}
                  themeColor={currentDraft.themeColor || form.themeColor || "#2563eb"}
                  onThemeColorChange={(themeColor) => handleSwitchPreviewStyle({ themeColor })}
                  keepImagesInPlain={currentDraft.keepImagesInPlain !== false}
                  onKeepImagesChange={(keepImagesInPlain) => handleSwitchPreviewStyle({ keepImagesInPlain })}
                  imageCount={
                    currentDraft.quality?.retainedImageCount ||
                    (isMultiMode
                      ? activeMultiItem?.inputForm?.images?.length || 0
                      : optimize
                        ? existingImages.length
                        : form.images.length)
                  }
                  disabled={refineBusy || styleSwitching}
                  extraAction={
                    isMultiMode && pendingMultiReadyList.length > 1 ? (
                      <button
                        type="button"
                        className="ccw-link-btn"
                        style={{ fontSize: 11.5 }}
                        disabled={styleSwitching || refineBusy}
                        onClick={handleApplyStyleToAllMulti}
                      >
                        应用到全部 ({pendingMultiReadyList.length})
                      </button>
                    ) : null
                  }
                />
              </div>
            )}
            <div className={`ccw-ready-split${isMultiMode ? " has-multi-sidebar" : ""}`}>
              {/* 左侧多案例选择列表（仅多案例同窗预览时显示） */}
              {isMultiMode && (
                <aside className="ccw-multi-sidebar" aria-label="多案例切换列表">
                  <div className="ccw-multi-side-head">
                    <strong>已选案例 ({multiCases.length})</strong>
                    <span>
                      {multiWorkingCount > 0
                        ? `生成中 ${multiDoneCount}/${multiCases.length}`
                        : `已就绪 ${multiCases.filter((c) => c.status === "ready").length}/${multiCases.length}`}
                    </span>
                  </div>
                  {multiWorkingCount > 0 && (
                    <div className="ccw-multi-progress">
                      <div
                        className="ccw-multi-progress-fill"
                        style={{ width: `${Math.round((multiDoneCount / Math.max(1, multiCases.length)) * 100)}%` }}
                      />
                    </div>
                  )}
                  <div className="ccw-multi-list" role="listbox" aria-label="案例列表">
                    {multiCases.map((item, idx) => {
                      const isActive = activeMultiItem?.id === item.id;
                      const verLabel =
                        item.versions?.find((v) => v.id === item.activeVersionId)?.label ||
                        (item.status === "ready" ? "V1" : "");
                      const statusText =
                        item.committedStatus === "published"
                          ? "已发布"
                          : item.committedStatus === "draft"
                            ? "已存草稿"
                            : item.committedStatus === "stashed"
                              ? "已暂存任务箱"
                              : item.status === "generating"
                                ? "生成中…"
                                : item.status === "queued"
                                  ? "排队中"
                                  : item.status === "failed"
                                    ? "生成失败"
                                    : "待确认";
                      const statusTone =
                        item.committedStatus === "published"
                          ? "is-pub"
                          : item.committedStatus === "stashed"
                            ? "is-stashed"
                            : item.committedStatus === "draft"
                              ? "is-draft"
                              : item.status === "failed"
                                ? "is-fail"
                                : item.status === "ready"
                                  ? "is-ready"
                                  : "is-wait";
                      const displayTitle = item.draft?.title || item.splitItem?.title || `案例 ${idx + 1}`;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          className={`ccw-multi-item${isActive ? " is-active" : ""}${item.committedStatus ? " is-done" : ""}`}
                          onClick={() => selectMultiCase(item.id)}
                        >
                          <div className="ccw-multi-item-top">
                            {item.status === "generating" ? (
                              <span className="ccw-spinner is-xs" aria-hidden="true" />
                            ) : (
                              <i className={`ccw-multi-dot ${statusTone}`} aria-hidden="true" />
                            )}
                            <span className="ccw-multi-item-title" title={displayTitle}>
                              {idx + 1}. {displayTitle}
                            </span>
                          </div>
                          <div className="ccw-multi-item-meta">
                            <span className={`ccw-multi-status ${statusTone}`}>{statusText}</span>
                            <span className="ccw-multi-meta-right">
                              {verLabel && (
                                <span className="ccw-multi-ver-chip">
                                  {verLabel}
                                  {item.versions?.length > 1 ? `/${item.versions.length}版` : ""}
                                </span>
                              )}
                              {item.inputForm?.anonymityMode === "public" && (
                                <span className="ccw-multi-pub-tag">公开</span>
                              )}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </aside>
              )}

              {/* 主画布：所见即所得预览 / 对照 / 单篇生成中占位 */}
              <div className="ccw-paper-scroll">
                {currentRefineNotice && (
                  <div className="ccw-inline-toast">{currentRefineNotice}</div>
                )}

                {isMultiMode && activeMultiItem && activeMultiItem.status !== "ready" ? (
                  <div className="ccw-paper ccw-multi-state-paper">
                    {activeMultiItem.status === "failed" ? (
                      <>
                        <div className="ccw-gen-head">
                          <strong>「{activeMultiItem.splitItem?.title || "当前案例"}」生成失败</strong>
                        </div>
                        <p className="ccw-multi-err-msg">
                          {activeMultiItem.errorMessage || "请检查网络或素材后重试"}
                        </p>
                        <button
                          type="button"
                          className="ccw-btn is-primary"
                          onClick={() => retryMultiCaseItem(activeMultiItem.id)}
                        >
                          重新生成本篇
                        </button>
                      </>
                    ) : (
                      <>
                        <div className="ccw-gen-head">
                          <span className="ccw-spinner" aria-hidden="true" />
                          <strong>
                            {activeMultiItem.status === "generating"
                              ? `正在生成「${activeMultiItem.splitItem?.title || "当前案例"}」…`
                              : `排队等待生成「${activeMultiItem.splitItem?.title || "当前案例"}」…`}
                          </strong>
                        </div>
                        <p className="ccw-multi-wait-tip">
                          可先点击左侧已生成的其他案例进行预览、微调或切换版本，本篇完成后自动呈现。
                        </p>
                      </>
                    )}
                  </div>
                ) : currentDraft ? (
                  optimize && viewMode === "compare" ? (
                    <div className="ccw-compare-grid">
                      <div className="ccw-compare-col">
                        <div className="ccw-compare-head">优化前原文</div>
                        <div className="ccw-preview-field">
                          <span>案例名称</span>
                          <div className="ccw-compare-value">{currentDraft.originalTitle || "—"}</div>
                        </div>
                        <div className="ccw-preview-field">
                          <span>案例描述</span>
                          <div className="ccw-compare-value">{currentDraft.originalSummary || "—"}</div>
                        </div>
                        <div className="ccw-preview-field">
                          <span>案例介绍</span>
                          <div
                            className="ccw-html-preview"
                            dangerouslySetInnerHTML={{
                              __html: currentDraft.originalBody || "<p>—</p>",
                            }}
                          />
                        </div>
                      </div>
                      <div className="ccw-compare-col is-ai">
                        <div className="ccw-compare-head is-ai">
                          {currentVersions.find((ver) => ver.id === currentActiveVersionId)?.label || "优化后"}
                        </div>
                        <div className="ccw-preview-field">
                          <span>案例名称</span>
                          <div className="ccw-compare-value">{currentDraft.title || "—"}</div>
                        </div>
                        <div className="ccw-preview-field">
                          <span>案例描述</span>
                          <div className="ccw-compare-value">{currentDraft.summary || "—"}</div>
                        </div>
                        <div className="ccw-preview-field">
                          <span>案例介绍</span>
                          <div
                            className="ccw-html-preview"
                            dangerouslySetInnerHTML={{ __html: currentDraft.body || "<p>—</p>" }}
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className={`ccw-paper${phonePreview ? " is-phone" : ""}`}>
                      {currentCommittedStatus && (
                        <div className={`ccw-committed-bar is-${currentCommittedStatus}`}>
                          <span>
                            {currentCommittedStatus === "published"
                              ? "本篇案例已发布上线"
                              : currentCommittedStatus === "draft"
                                ? "本篇案例已保存为案例草稿"
                                : "本篇当前选定版本已暂存至 AI 案例任务箱"}
                          </span>
                          {activeMultiItem?.savedCaseId && onOpenCase && (
                            <button
                              type="button"
                              className="ccw-link-btn"
                              onClick={() => {
                                onClose?.();
                                onOpenCase(activeMultiItem.savedCaseId);
                              }}
                            >
                              打开编辑页
                            </button>
                          )}
                        </div>
                      )}
                      <label className="ccw-preview-field">
                        <span>案例名称</span>
                        <input
                          className="ccw-input"
                          value={isViewingV0 ? currentDraft.originalTitle || "" : currentDraft.title}
                          disabled={isViewingV0 || Boolean(currentCommittedStatus)}
                          onChange={(e) => updateCurrentDraftFields({ title: e.target.value })}
                        />
                      </label>
                      <label className="ccw-preview-field">
                        <span>案例描述</span>
                        <textarea
                          className="ccw-textarea"
                          rows={3}
                          value={isViewingV0 ? currentDraft.originalSummary || "" : currentDraft.summary}
                          disabled={isViewingV0 || Boolean(currentCommittedStatus)}
                          onChange={(e) => updateCurrentDraftFields({ summary: e.target.value })}
                        />
                      </label>
                      <div className="ccw-preview-field">
                        <span>案例介绍</span>
                        <div
                          ref={editorRef}
                          className="ccw-html-editor"
                          contentEditable={!isViewingV0 && !currentCommittedStatus}
                          suppressContentEditableWarning
                        />
                      </div>
                    </div>
                  )
                ) : null}
              </div>
            </div>

            {/* 底部：微调 + 确认落库 */}
            <footer className="ccw-ready-foot">
              {refineBusy && (
                <ol className="ccw-refine-log">
                  {(activityLines.length
                    ? activityLines
                    : [`按你的要求改：${clipRefineText(refineInput) || "已收到微调要求"}`]
                  ).map((line, idx, list) => (
                    <li key={`${idx}-${line}`} className={idx === list.length - 1 ? "is-active" : "is-done"}>
                      {line}
                    </li>
                  ))}
                </ol>
              )}
              {currentDraft && !currentCommittedStatus && (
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
              )}

              <div className="ccw-commit-row">
                <div className="ccw-foot-left">
                  {isMultiMode && pendingMultiReadyList.length >= 2 && (
                    <div className="ccw-multi-batch-ops">
                      <button
                        type="button"
                        className="ccw-link-btn"
                        disabled={refineBusy}
                        onClick={() => requestStashConfirm("multi_all")}
                      >
                        全部暂存任务箱 ({pendingMultiReadyList.length})
                      </button>
                      <span className="ccw-multi-sep">·</span>
                      <button
                        type="button"
                        className="ccw-link-btn"
                        disabled={refineBusy}
                        onClick={() => handleCommitAllMulti("draft")}
                      >
                        全部存草稿 ({pendingMultiReadyList.length})
                      </button>
                      <span className="ccw-multi-sep">·</span>
                      <button
                        type="button"
                        className="ccw-link-btn"
                        disabled={refineBusy}
                        onClick={() => handleCommitAllMulti("published")}
                      >
                        全部发布 ({pendingMultiReadyList.length})
                      </button>
                    </div>
                  )}
                </div>
                <div className="ccw-foot-actions">
                  {isV2 && currentDraft && !currentCommittedStatus && (
                    <button
                      type="button"
                      className="ccw-btn"
                      disabled={refineBusy || isViewingV0}
                      title={isViewingV0 ? "请先切回 AI 生成/优化版本后再暂存" : "仅暂存当前选定版本至 AI 案例任务箱"}
                      onClick={() => requestStashConfirm(isMultiMode ? "multi_one" : "single")}
                    >
                      {isMultiMode ? "本篇暂存任务箱" : "暂存任务箱"}
                    </button>
                  )}
                  {currentDraft && !currentCommittedStatus ? (
                    optimize ? (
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
                          {isMultiMode ? "本篇存为草稿" : "仅保存为草稿"}
                        </button>
                        <button
                          type="button"
                          className="ccw-btn is-primary"
                          onClick={() => handleCommit("published")}
                        >
                          {isMultiMode ? "本篇保存并发布" : "保存并发布"}
                        </button>
                      </>
                    )
                  ) : isMultiMode && multiPendingTotal === 0 && multiWorkingCount === 0 ? (
                    <button type="button" className="ccw-btn is-primary" onClick={onClose}>
                      全部已处理，关闭弹窗
                    </button>
                  ) : null}
                </div>
              </div>
            </footer>
          </>
        )}
      </div>

      {/* 返回修改资料 / 素材二次确认弹窗（告知将重新识别或重新生成） */}
      {backConfirm && (
        <div
          className="ccw-confirm-mask"
          onClick={() => setBackConfirm(null)}
        >
          <div
            className="ccw-confirm"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="ccw-back-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="ccw-back-title">{backConfirm.title}</h3>
            <p>{backConfirm.desc}</p>
            <div className="ccw-confirm-actions">
              <button
                type="button"
                className="ccw-btn"
                onClick={() => setBackConfirm(null)}
              >
                取消
              </button>
              <button
                type="button"
                className="ccw-btn is-primary"
                onClick={executeConfirmedBack}
              >
                {backConfirm.confirmLabel || "确认返回"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 暂存至 AI 案例任务箱提示确认弹窗（明确告知仅存入当前选定版本） */}
      {stashConfirm && (
        <div
          className="ccw-confirm-mask"
          onClick={() => setStashConfirm(null)}
        >
          <div
            className="ccw-confirm ccw-stash-confirm"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="ccw-stash-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="ccw-stash-title">
              {stashConfirm.scope === "multi_all"
                ? `确认将 ${stashConfirm.entries.length} 篇案例暂存至任务箱？`
                : "确认暂存当前选定版本至任务箱？"}
            </h3>
            {stashConfirm.scope === "multi_all" ? (
              <>
                <p>
                  系统将仅把以下案例<strong>各自当前选定的版本</strong>存入「AI 案例任务箱」，其余未选中的历史微调版本不会同步存入：
                </p>
                <ul className="ccw-stash-ver-list">
                  {stashConfirm.entries.map((entry) => (
                    <li key={entry.id}>
                      <span className="ccw-stash-ver-name" title={entry.title}>{entry.title}</span>
                      <span className="ccw-stash-ver-badge">{entry.versionLabel}</span>
                      {entry.otherLabels.length > 0 && (
                        <span className="ccw-stash-ver-drop">不存 {entry.otherLabels.join(" / ")}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>
                本次仅将当前选定的版本 <strong>{stashConfirm.entries[0]?.versionLabel || "V1"}</strong> 存入「AI 案例任务箱」
                {stashConfirm.entries[0]?.otherLabels?.length > 0
                  ? `，未选中的其余历史版本（${stashConfirm.entries[0].otherLabels.join("、")}）不会同步存入。`
                  : "，任务箱仅保留此选定定稿，后续可在任务箱继续微调或发布。"}
              </p>
            )}
            <div className="ccw-confirm-actions">
              <button
                type="button"
                className="ccw-btn"
                onClick={() => setStashConfirm(null)}
              >
                取消
              </button>
              <button
                type="button"
                className="ccw-btn is-primary"
                onClick={() => executeConfirmedStash(stashConfirm)}
              >
                确认暂存
              </button>
            </div>
          </div>
        </div>
      )}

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
                ? phase === "ready" && (isMultiMode ? pendingMultiReadyList.length > 0 : Boolean(draft))
                  ? isMultiMode
                    ? `还有 ${pendingMultiReadyList.length} 篇案例未保存，是否暂存任务箱？`
                    : "尚未保存，是否暂存任务箱？"
                  : "放弃已填内容？"
                : "退出后未保存内容将丢失"}
            </h3>
            {isV2 && phase === "ready" && (isMultiMode ? pendingMultiReadyList.length > 0 : Boolean(draft)) ? (
              <p>
                {isMultiMode
                  ? `选择「暂存并关闭」时，仅将这 ${pendingMultiReadyList.length} 篇案例各自当前选定的版本存入「AI 案例任务箱」，其余历史版本不会同步存入。`
                  : `选择「暂存并关闭」时，仅将当前选定版本（${activeSingleVersionLabel}）存入「AI 案例任务箱」，其余历史版本不会同步存入。`}
              </p>
            ) : !isV2 ? (
              <p>当前案例还没有保存。退出后，本次填写和生成的内容都会丢失。</p>
            ) : null}
            <div className="ccw-confirm-actions">
              <button
                type="button"
                className="ccw-btn"
                onClick={() => setCloseConfirmOpen(false)}
              >
                继续编辑
              </button>
              {isV2 &&
                phase === "ready" &&
                (isMultiMode ? pendingMultiReadyList.length > 0 : Boolean(draft) && !isViewingV0) && (
                  <button
                    type="button"
                    className="ccw-btn is-primary"
                    onClick={handleStashAndCloseFromConfirm}
                  >
                    仅暂存选定版本并关闭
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

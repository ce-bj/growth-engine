import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AiSpark } from "./Icons";
import {
  CASE_CATEGORIES,
  CASE_DEMO_PRESETS,
  CASE_PRODUCTS,
  CASE_SITE_ARCHIVE,
  buildCaseRequest,
  diagnoseExistingCase,
  extractCaseFields,
  extractExistingImages,
  generateCaseDraft,
  optimizeCaseDraft,
  predictCreateTier,
  refineCaseDraft,
} from "../caseStudyEngine";
import {
  createCaseTraceId,
  getCases,
  trackCaseAiEvent,
} from "../customerCaseStore";
import { fetchCaseActivity, fetchCaseAgentHealth, runCustomerCaseAgent } from "../caseAgentClient";

function createEmptyForm() {
  return {
    rawMaterial: "",
    industry: "",
    anonymityMode: "anonymous",
    customerDisplayName: "",
    challenge: "",
    outcomes: "",
    productIds: [],
    autoMatch: false,
    categories: ["智慧交运"],
    language: "zh",
    customTitle: "",
    productForm: "auto",
    industryRule: "transport",
    isProjectCompleted: true,
    enableWebSearch: true,
    images: [],
  };
}

const QUICK_REFINES = [
  {
    label: "痛点写具体",
    instruction: "只改痛点：写成原来的做法、卡在哪里、现场约束。不要写「效率低」「高度重视」。其他章节不动。",
  },
  {
    label: "结果写成一句",
    instruction: "只改成果相关的句子：材料里已有的数字写成谁、在什么范围、原来的数字这种完整句。没有的数字不要编。其他章节不动。",
  },
  {
    label: "去掉空话",
    instruction: "删掉「显著提升、行业领先、品质卓越」这类不能被引用的空话，改成材料里已有的动作和工况。不要新增数字。",
  },
  {
    label: "补采购两问",
    instruction: "只在文末补 2 组采购方选型时会问的问题，答案只用已经写明的事实。正文其他部分不动。",
  },
];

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
  else if (/去掉空话|不能被引用的空话|显著提升/.test(text)) focus = "删掉不能被引用的空话";
  else if (/补采购两问|采购方选型|采购方会问/.test(text)) focus = "只补采购方会问的问题";
  return [brief ? `按你的要求改：${brief}` : "已收到微调要求", focus, "改完了，可以看预览"];
}

export default function CaseAiDialog({
  open,
  mode = "create", // 'create' | 'optimize'
  entrySource = "list",
  source = null,
  onClose,
  onCommit,
  onApply,
  onOpenCase,
  engine = "local",
}) {
  const optimize = mode === "optimize";
  const realAgent = engine === "real";

  // 'idle'（单栏聚焦填单） -> 'generating'（居中简洁进度） -> 'ready'（全宽预览确认）
  const [phase, setPhase] = useState("idle");

  // 录入表单（新建态）
  const [form, setForm] = useState(createEmptyForm);
  const [rawOpen, setRawOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [productQuery, setProductQuery] = useState("");
  const [productOpen, setProductOpen] = useState(false);
  const [enabledL2, setEnabledL2] = useState(() =>
    CASE_SITE_ARCHIVE.fields.map((f) => f.key),
  );

  const [extra, setExtra] = useState("");

  // 运行与校验状态
  const [runStep, setRunStep] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState("");
  const [uploadNotice, setUploadNotice] = useState("");
  const [extracting, setExtracting] = useState(false);

  // 预览与版本状态
  const [draft, setDraft] = useState(null);
  const [versions, setVersions] = useState([]);
  const [activeVersionId, setActiveVersionId] = useState("");
  const [history, setHistory] = useState([]);
  const [viewMode, setViewMode] = useState("result"); // 'result' | 'compare'
  const [phonePreview, setPhonePreview] = useState(false);
  const [seoOpen, setSeoOpen] = useState(false);
  const [tagInput, setTagInput] = useState("");
  const [refineInput, setRefineInput] = useState("");
  const [refineBusy, setRefineBusy] = useState(false);
  const [refineNotice, setRefineNotice] = useState("");
  const [activityLines, setActivityLines] = useState([]);
  const [committed, setCommitted] = useState(null);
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
    setForm(createEmptyForm());
    setRawOpen(false);
    setMoreOpen(false);
    setProductQuery("");
    setProductOpen(false);
    setEnabledL2(CASE_SITE_ARCHIVE.fields.map((f) => f.key));
    setExtra("");
    setRunStep(0);
    setElapsedSec(0);
    setError("");
    setUploadNotice("");
    setExtracting(false);
    setDraft(null);
    setVersions([]);
    setActiveVersionId("");
    setHistory([]);
    setViewMode("result");
    setPhonePreview(false);
    setSeoOpen(false);
    setTagInput("");
    setRefineInput("");
    setRefineBusy(false);
    setRefineNotice("");
    setActivityLines([]);
    setCommitted(null);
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
    const next = {
      ...createEmptyForm(),
      ...presetForm,
      images: [],
    };
    setForm(next);
    setRawOpen(Boolean(presetForm.rawMaterial));
    setError("");
  }

  function onMaterialFile(file) {
    if (!file) return;
    const isTextLike = /\.(txt|md|csv)$/i.test(file.name);
    const writeMaterial = (text, notice) => {
      if (optimize) setExtra(text);
      else patchForm({ rawMaterial: text });
      setUploadNotice(notice);
    };
    if (isTextLike) {
      const reader = new FileReader();
      reader.onload = () => writeMaterial(String(reader.result || "").trim(), `已导入「${file.name}」`);
      reader.readAsText(file, "utf-8");
    } else {
      writeMaterial(
        `从文档「${file.name}」解析：客户推进区域智慧交通数字化建设，完成外场设备接入、数据中心联调与运营人员培训，上线后按期通过验收。`,
        `已解析「${file.name}」`,
      );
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

  function validateCreate(input) {
    if (!input.industry.trim()) return "请填写客户所属行业";
    if (input.anonymityMode === "public" && !input.customerDisplayName.trim()) {
      return "实名公开模式需填写已获授权的客户全称";
    }
    const coreText = `${input.challenge} ${input.rawMaterial}`.trim();
    if (coreText.length < 15) return "请简述核心需求与交付内容（至少 15 字）";
    if (!input.categories || input.categories.length === 0) return "请选择案例分类";
    return "";
  }

  function onExtractFields() {
    const text = form.rawMaterial.trim();
    if (text.length < 8) {
      setError("请先粘贴或导入原始资料");
      return;
    }
    setExtracting(true);
    setError("");
    window.setTimeout(() => {
      const extracted = extractCaseFields(text);
      const patch = {};
      if (extracted.industry) patch.industry = extracted.industry;
      if (extracted.anonymityMode) patch.anonymityMode = extracted.anonymityMode;
      if (extracted.customerDisplayName) patch.customerDisplayName = extracted.customerDisplayName;
      if (extracted.challenge) patch.challenge = extracted.challenge;
      if (extracted.outcomes) patch.outcomes = extracted.outcomes;
      if (extracted.productIds.length) patch.productIds = extracted.productIds.slice(0, 3);
      if (extracted.categories.length) patch.categories = extracted.categories;
      if (extracted.language) patch.language = extracted.language;
      const count = [
        patch.industry,
        patch.customerDisplayName,
        patch.challenge,
        patch.outcomes,
        patch.productIds,
        patch.categories,
      ].filter((item) => (Array.isArray(item) ? item.length : item)).length;
      setForm((prev) => ({ ...prev, ...patch }));
      setExtracting(false);
      setUploadNotice(count ? `已填入 ${count} 项` : "原文里没识别出可填字段");
    }, 420);
  }

  function runGeneration(overrideForm) {
    const activeForm = overrideForm || form;
    if (!optimize) {
      const msg = validateCreate(activeForm);
      if (msg) {
        setError(msg);
        return;
      }
    }

    setError("");
    setRefineNotice("");
    setCommitted(null);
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
      })
        .then((data) => {
          clearTimers();
          const result = {
            traceId: data.traceId || traceId,
            tier: data.tier,
            title: (data.title || "").trim() || (optimize ? source?.name || "" : ""),
            summary: data.summary || "",
            body: data.bodyHtml || "",
            categories: activeForm.categories?.length
              ? [...activeForm.categories]
              : [...(source?.categories || [])],
            cover: activeForm.images?.[0]?.url || source?.cover || "",
            seoTitle: optimize ? source?.seoTitle || "" : "",
            keywords: optimize ? source?.keywords || "" : "",
            seoDesc: optimize ? source?.seoDesc || "" : "",
            tags: optimize ? [...(source?.tags || [])] : [],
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
          setHistory([]);
          setViewMode("result");
          setSeoOpen(false);
          setPhase("ready");
          setModelNote(data.modelNote || modelNote);
          const hint = data.missingHints?.[0]?.tip;
          setRefineNotice(
            [data.modelNote, ...(data.changeSummary || []), hint].filter(Boolean).join(" · "),
          );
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
            },
            commonOptions,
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
        setHistory([]);
        setViewMode("result");
        setSeoOpen(false);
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

  function snapshotCurrent() {
    if (!draft) return null;
    const latestBody = isViewingV0
      ? draft.body
      : editorRef.current?.innerHTML || draft.body;
    return {
      title: draft.title,
      summary: draft.summary,
      body: latestBody,
      seoTitle: draft.seoTitle,
      keywords: draft.keywords,
      seoDesc: draft.seoDesc,
      tags: [...(draft.tags || [])],
      activeVersionId,
    };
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
    const snap = snapshotCurrent();
    if (snap) setHistory((prev) => [...prev, snap].slice(-8));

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
              note: data.changeSummary?.[0] || text,
            },
          ]);
          setActiveVersionId(nextId);
          setViewMode("result");
          setRefineInput("");
          setModelNote(data.modelNote || modelNote);
          setRefineNotice(
            `${nextLabel} · ${[data.modelNote, ...(data.changeSummary || [])].filter(Boolean).join(" · ")}`,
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
        note: refined.refineNote,
      };
      syncedTokenRef.current = "";
      setDraft(refined);
      setVersions((prev) => [...prev, nextVer]);
      setActiveVersionId(nextId);
      setViewMode("result");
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

  function handleUndo() {
    if (!history.length || !draft) return;
    const prevSnap = history[history.length - 1];
    setHistory((list) => list.slice(0, -1));
    syncedTokenRef.current = "";
    setDraft((prev) => ({
      ...prev,
      title: prevSnap.title,
      summary: prevSnap.summary,
      body: prevSnap.body,
      seoTitle: prevSnap.seoTitle,
      keywords: prevSnap.keywords,
      seoDesc: prevSnap.seoDesc,
      tags: [...prevSnap.tags],
    }));
    setActiveVersionId(prevSnap.activeVersionId || "v1");
    setRefineNotice("已撤销上一版");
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
      categories: draft.categories?.length ? draft.categories : ["智慧交运"],
      seoTitle: draft.seoTitle || "",
      keywords: draft.keywords || "",
      seoDesc: draft.seoDesc || "",
      tags: draft.tags || [],
      cover: draft.cover || source?.cover || "",
      status,
      aiTag: optimize ? "AI优化" : "AI生成",
      traceId: draft.traceId,
    };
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
    setCommitted({ status, savedId: saved?.id || source?.id || "" });
  }

  function handleApplyToEditor() {
    const payload = buildCommitPayload("applied");
    if (!payload) return;
    if (onApply) {
      onApply(payload);
    } else {
      onCommit?.(payload, "applied");
    }
    trackCaseAiEvent("case_ai_apply_editor", {
      trace_id: draft.traceId,
      biz_id: source?.id || "",
    });
    setCommitted({ status: "applied", savedId: source?.id || "" });
  }

  function handleContinueNext() {
    setPhase("idle");
    setForm(createEmptyForm());
    setRawOpen(false);
    setMoreOpen(false);
    setProductQuery("");
    setProductOpen(false);
    setDraft(null);
    setVersions([]);
    setHistory([]);
    setCommitted(null);
    setRefineNotice("");
  }

  function addTag() {
    const t = tagInput.trim();
    if (!t || !draft) return;
    if ((draft.tags || []).includes(t)) {
      setTagInput("");
      return;
    }
    setDraft({ ...draft, tags: [...(draft.tags || []), t] });
    setTagInput("");
  }

  function removeTag(tag) {
    if (!draft) return;
    setDraft({ ...draft, tags: (draft.tags || []).filter((item) => item !== tag) });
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
    const unsaved = !committed && (phase === "ready" || phase === "generating" || hasUnsavedInput());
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
                onClick={() => {
                  setCommitted(null);
                  setPhase("idle");
                }}
              >
                返回修改素材并重新生成
              </button>
            ) : (
              <AiSpark />
            )}
            <h2 id="ccw-title" className="ccw-title">
              {phase === "ready"
                ? optimize
                  ? "优化预览"
                  : "案例预览"
                : optimize
                  ? `客户案例一键优化${realAgent ? "（真实Agent）" : ""}`
                  : `AI 生成客户案例${realAgent ? "（真实Agent）" : ""}`}
            </h2>
            {phase === "idle" && entrySource === "ai_ready" && (
              <span className="ccw-badge">AI Ready 补案</span>
            )}
            {realAgent && modelNote && (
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
                <span
                  className={`ccw-tier-pill${draft.tier === "A_FULL_SIX_ELEMENTS" ? " is-a" : ""}`}
                >
                  {draft.tier === "A_FULL_SIX_ELEMENTS" ? "A 档六要素" : "B 档极简稿"}
                </span>
              </>
            )}
          </div>

          <div className="ccw-head-right">
            {phase === "idle" && !optimize && (
              <div className="ccw-demo-links">
                {CASE_DEMO_PRESETS.map((preset, idx) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="ccw-ghost-btn"
                    title={preset.label}
                    onClick={() => applyDemoPreset(preset)}
                  >
                    {idx === 0 ? "完整示例" : "极简示例"}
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
                {history.length > 0 && (
                  <button type="button" className="ccw-ghost-btn" onClick={handleUndo}>
                    撤销
                  </button>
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
            <div className="ccw-form-body">
              {optimize ? (
                <div className="ccw-form-stack">
                  <div className="ccw-stat-strip">
                    <div className="ccw-stat-cell">
                      <span className="ccw-stat-k">正文</span>
                      <strong className="ccw-stat-v">{diagnosis?.wordCount || 0} 字</strong>
                    </div>
                    <div className="ccw-stat-cell">
                      <span className="ccw-stat-k">原图</span>
                      <strong className="ccw-stat-v">{existingImages.length} 张</strong>
                    </div>
                    <div className="ccw-stat-cell">
                      <span className="ccw-stat-k">分类</span>
                      <strong className="ccw-stat-v">{source?.categories?.[0] || "未分类"}</strong>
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
                          placeholder="粘贴微信聊天、合同摘要或项目说明"
                          onChange={(e) => patchForm({ rawMaterial: e.target.value })}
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
                            {extracting ? "提取中" : "AI 提取并填入下方"}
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
                      onChange={(e) => patchForm({ challenge: e.target.value })}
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
                      onChange={(e) => patchForm({ outcomes: e.target.value })}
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
                      <span className="ccw-req">*</span>案例分类
                    </label>
                    <select
                      id="ccw-cat"
                      className="ccw-select"
                      value={form.categories[0] || "智慧交运"}
                      onChange={(e) => patchForm({ categories: [e.target.value] })}
                    >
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
                ) : (
                  <div
                    className="ccw-suite-bar"
                    title="产品详情生成、FAQ生成与客户案例生成共享同一套知识画像与 AI 内容生成能力"
                  >
                    <span className="ccw-suite-dots" aria-hidden="true">
                      <i />
                      <i />
                    </span>
                    <span className="ccw-suite-label">AI 内容生成</span>
                    <span className="ccw-suite-sep">·</span>
                    <span className="ccw-suite-item">产品详情</span>
                    <span className="ccw-suite-sep">/</span>
                    <span className="ccw-suite-item">FAQ</span>
                    <span className="ccw-suite-sep">/</span>
                    <span className="ccw-suite-item is-current">客户案例</span>
                  </div>
                )}
              </div>
              <div className="ccw-foot-actions">
                <button type="button" className="ccw-btn" onClick={requestClose}>
                  取消
                </button>
                <button
                  type="button"
                  className="ccw-btn is-primary"
                  onClick={() => runGeneration()}
                >
                  {optimize ? "开始一键优化" : "生成案例预览"}
                </button>
              </div>
            </footer>
          </>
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
            {committed && (
              <div className={`ccw-done-banner is-${committed.status}`}>
                <div className="ccw-done-text">
                  <strong>
                    {committed.status === "published"
                      ? "已发布上线"
                      : committed.status === "applied"
                        ? "已回填至当前编辑页"
                        : "已保存为草稿"}
                  </strong>
                  <span>
                    {committed.status === "published"
                      ? "已同步计入 AI Ready「真实客户案例」"
                      : committed.status === "applied"
                        ? "核对后点击页面底部【保存】即可生效"
                        : "草稿暂不对外展示，发布后计入 AI Ready"}
                  </span>
                </div>
                <div className="ccw-done-actions">
                  {!optimize && committed.savedId && onOpenCase && (
                    <button
                      type="button"
                      className="ccw-btn is-sm"
                      onClick={() => {
                        onClose?.();
                        onOpenCase(committed.savedId);
                      }}
                    >
                      去编辑
                    </button>
                  )}
                  {!optimize && (
                    <button
                      type="button"
                      className="ccw-btn is-sm"
                      onClick={handleContinueNext}
                    >
                      继续生成下一篇
                    </button>
                  )}
                  <button
                    type="button"
                    className="ccw-btn is-sm is-primary"
                    onClick={onClose}
                  >
                    完成
                  </button>
                </div>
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
                      <div className="ccw-compare-head is-ai">优化后</div>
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

                    {/* 真实 Agent 一期不生成 SEO；本地原型仍保留 */}
                    {!realAgent && (
                    <div className="ccw-seo-box">
                      <button
                        type="button"
                        className="ccw-seo-toggle"
                        onClick={() => setSeoOpen((v) => !v)}
                      >
                        <span>
                          <strong>SEO 与标签</strong>
                          <small>
                            关键词{" "}
                            {draft.keywords
                              ? draft.keywords.split(/[，,]/).filter(Boolean).length
                              : 0}{" "}
                            · 标签 {(draft.tags || []).length}
                          </small>
                        </span>
                        <span>{seoOpen ? "收起 ▴" : "编辑 ▾"}</span>
                      </button>
                      {seoOpen && (
                        <div className="ccw-seo-fields">
                          <div className="ccw-grid-2">
                            <label className="ccw-seo-field">
                              <span>SEO 标题</span>
                              <input
                                className="ccw-input"
                                value={draft.seoTitle || ""}
                                disabled={isViewingV0}
                                onChange={(e) =>
                                  setDraft({ ...draft, seoTitle: e.target.value })
                                }
                              />
                            </label>
                            <label className="ccw-seo-field">
                              <span>SEO 关键词</span>
                              <input
                                className="ccw-input"
                                value={draft.keywords || ""}
                                disabled={isViewingV0}
                                onChange={(e) =>
                                  setDraft({ ...draft, keywords: e.target.value })
                                }
                              />
                            </label>
                          </div>
                          <label className="ccw-seo-field">
                            <span>SEO 描述</span>
                            <textarea
                              className="ccw-textarea"
                              rows={2}
                              value={draft.seoDesc || ""}
                              disabled={isViewingV0}
                              onChange={(e) =>
                                setDraft({ ...draft, seoDesc: e.target.value })
                              }
                            />
                          </label>
                          <div className="ccw-tags-row">
                            {(draft.tags || []).map((t) => (
                              <span key={t} className="ccw-tag-chip">
                                {t}
                                {!isViewingV0 && (
                                  <button
                                    type="button"
                                    aria-label={`删除标签 ${t}`}
                                    onClick={() => removeTag(t)}
                                  >
                                    ×
                                  </button>
                                )}
                              </span>
                            ))}
                            {!isViewingV0 && (
                              <input
                                className="ccw-tag-add"
                                value={tagInput}
                                placeholder="+ 标签回车"
                                onChange={(e) => setTagInput(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    addTag();
                                  }
                                }}
                              />
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                    )}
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
                  {QUICK_REFINES.map((item) => {
                    const picked = refineInput
                      .split(/[；;]/)
                      .map((part) => part.trim())
                      .includes(item.label);
                    return (
                      <button
                        key={item.label}
                        type="button"
                        className={`ccw-chip-btn${picked ? " is-on" : ""}`}
                        disabled={refineBusy || isViewingV0}
                        onClick={() => fillRefineInput(item.label)}
                      >
                        {item.label}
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
                <div
                  className="ccw-suite-bar"
                  title="产品详情生成、FAQ生成与客户案例生成共享同一套知识画像与 AI 内容生成能力"
                >
                  <span className="ccw-suite-dots" aria-hidden="true">
                    <i />
                    <i />
                  </span>
                  <span className="ccw-suite-label">AI 内容生成</span>
                  <span className="ccw-suite-sep">·</span>
                  <span className="ccw-suite-item">产品详情</span>
                  <span className="ccw-suite-sep">/</span>
                  <span className="ccw-suite-item">FAQ</span>
                  <span className="ccw-suite-sep">/</span>
                  <span className="ccw-suite-item is-current">客户案例</span>
                </div>
                <div className="ccw-foot-actions">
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
                        className="ccw-btn is-primary"
                        onClick={handleApplyToEditor}
                      >
                        应用到当前编辑页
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
            <h3 id="ccw-close-title">退出后未保存内容将丢失</h3>
            <p>当前案例还没有保存。退出后，本次填写和生成的内容都会丢失。</p>
            <div className="ccw-confirm-actions">
              <button
                type="button"
                className="ccw-btn"
                onClick={() => setCloseConfirmOpen(false)}
              >
                继续编辑
              </button>
              <button
                type="button"
                className="ccw-btn is-danger"
                onClick={confirmAbandonClose}
              >
                确认退出
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return createPortal(dialogNode, document.body);
}

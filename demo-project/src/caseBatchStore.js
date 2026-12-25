/**
 * 客户案例持久化 AI 任务箱 Store（多批次累积 + 单篇暂存 + 新建/优化同池共存）
 *
 * 核心设计原则：
 * 1. localStorage 持久化草稿池（batches[] + items[]），多批新建/优化互不覆盖、刷新不丢失
 * 2. 同时支持本地演示引擎与真实 Agent（8791，2 路并发、单篇重试、防撞题）
 * 3. 防双草稿分叉：未入库待审项留任务箱；一经「转案例草稿 / 发布 / 覆盖更新」即归档只读
 * 4. 优化态严格「所选即所优」+ 同案例去重合并版本 + 保留原发布状态防误下线
 * 5. 红线：无论新建还是优化，落库一律写入 aiTag: ""（绝不打任何 AI 标记）
 */

import {
  CASE_CATEGORIES,
  CASE_SITE_ARCHIVE,
  buildAutoAnonymousClientName,
  extractCaseFields,
  extractExistingImages,
  formatNow,
  generateCaseDraft,
  inferCaseAnonymity,
  optimizeCaseDraft,
  rerenderCaseHtml,
} from "./caseStudyEngine";
import { rerenderCustomerCase, runCustomerCaseAgent } from "./caseAgentClient";
import { createCaseTraceId, getCase, getCases, saveCase, trackCaseAiEvent } from "./customerCaseStore";

const CASE_POOL_STORAGE_KEY = "growth-case-draft-pool-v3";
const MAX_BATCH_CASES = 10;
const REAL_AGENT_CONCURRENCY = 2;

const listeners = new Set();
const batchRunTokens = new Map(); // batchId -> runToken

function nowShortStamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function plainWordCount(html = "") {
  return String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, "")
    .trim().length;
}

function isCaseCommittedStatus(status) {
  return status === "published" || status === "updated" || status === "saved_draft";
}

function createEmptyCaseState() {
  return {
    batches: [],
    items: [],
    latestBatchId: "",
  };
}

function loadStoredCasePool() {
  try {
    const raw = localStorage.getItem(CASE_POOL_STORAGE_KEY);
    if (!raw) return createEmptyCaseState();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.items)) {
      return createEmptyCaseState();
    }
    const items = parsed.items.map((it) => {
      const taskType = it.taskType || (it.sourceId || it.sourceCase ? "optimize" : "create");
      if (it.status === "queued" || it.status === "running") {
        return { ...it, taskType, status: "failed", errorMessage: "刷新中断" };
      }
      return { ...it, taskType };
    });
    const batches = (Array.isArray(parsed.batches) ? parsed.batches : []).map((b) => ({
      ...b,
      running: false,
    }));
    return {
      batches,
      items,
      latestBatchId: parsed.latestBatchId || batches[0]?.id || "",
    };
  } catch {
    return createEmptyCaseState();
  }
}

let state = loadStoredCasePool();

function pruneEmptyBatches(pool) {
  const used = new Set((pool.items || []).map((it) => it.batchId));
  return {
    ...pool,
    batches: (pool.batches || []).filter((b) => used.has(b.id)),
  };
}

function persistCasePool(pool) {
  try {
    localStorage.setItem(CASE_POOL_STORAGE_KEY, JSON.stringify(pool));
  } catch {
    try {
      const slim = {
        ...pool,
        items: (pool.items || []).map((it) =>
          isCaseCommittedStatus(it.status) ? { ...it, canonicalBody: "", versions: [] } : it,
        ),
      };
      localStorage.setItem(CASE_POOL_STORAGE_KEY, JSON.stringify(slim));
    } catch {
      /* ignore quota */
    }
  }
}

function emit() {
  state = pruneEmptyBatches(state);
  persistCasePool(state);
  const snapshot = {
    batches: state.batches.map((b) => ({ ...b })),
    items: state.items.map((it) => ({ ...it })),
    latestBatchId: state.latestBatchId,
  };
  listeners.forEach((fn) => fn(snapshot));
}

export function getCaseBatchState() {
  return {
    batches: state.batches.map((b) => ({ ...b })),
    items: state.items.map((it) => ({ ...it })),
    latestBatchId: state.latestBatchId,
  };
}

export function subscribeCaseBatchState(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** 汇总案例任务箱指标（列表顶栏徽标 + 行级“优化稿待审”反显） */
export function getCaseBatchBoxSummary(snapshot = state) {
  const items = snapshot?.items || [];
  const batches = snapshot?.batches || [];
  let pendingCount = 0;
  let createPendingCount = 0;
  let optimizePendingCount = 0;
  let runningCount = 0;
  let failedCount = 0;
  let committedCount = 0;
  const pendingOptimizeMap = new Map();

  items.forEach((it) => {
    if (it.status === "queued" || it.status === "running") {
      runningCount += 1;
    } else if (it.status === "failed") {
      failedCount += 1;
    } else if (it.status === "ready") {
      pendingCount += 1;
      if (it.taskType === "optimize") {
        optimizePendingCount += 1;
        if (it.sourceId) pendingOptimizeMap.set(it.sourceId, it);
      } else {
        createPendingCount += 1;
      }
    } else if (isCaseCommittedStatus(it.status)) {
      committedCount += 1;
    }
  });

  const running = runningCount > 0 || batches.some((b) => b.running);
  return {
    hasItems: items.length > 0,
    total: items.length,
    pendingCount,
    createPendingCount,
    optimizePendingCount,
    runningCount,
    failedCount,
    committedCount,
    running,
    pendingOptimizeMap,
  };
}

/** 检测案例优化稿对应的线上原案例是否已被改动 */
export function isCaseSourceStale(item) {
  if (!item || item.taskType !== "optimize" || !item.sourceId || !item.sourceUpdatedAt) return false;
  const live = getCase(item.sourceId);
  if (!live || !live.updatedAt) return false;
  return live.updatedAt !== item.sourceUpdatedAt;
}

/** 构造批量优化待选条目（仅记录客观字数与原图数） */
export function buildOptimizeBatchItems(caseRows = []) {
  return (caseRows || []).map((row) => {
    const images = extractExistingImages(row.body || "");
    return {
      id: `copt-${row.id}`,
      sourceId: row.id,
      sourceCase: row,
      sourceUpdatedAt: row.updatedAt || "",
      title: row.name || "未命名案例",
      category: row.categories?.[0] || CASE_CATEGORIES[0],
      origStatus: row.status || "draft",
      origWordCount: plainWordCount(row.body || ""),
      origImageCount: images.length,
      anonymityMode: inferCaseAnonymity(row),
      customerDisplayName: "",
      images: images.map((img, i) => ({
        id: img.id || `orig-${i}`,
        name: img.alt || `原图${i + 1}`,
        url: img.src,
        caption: img.alt || "",
      })),
    };
  });
}

/**
 * 将多案例识别结果（本地或真实 Agent）组装为统一「结构化拆案例清单」数据包
 * - 结构化提取：案例名称、客户名称（公开用真实公开名，匿名优先原文脱敏名或自动自创）、客户所属行业、核心需求与交付内容、交付成果/量化指标/客户原话、关联本站产品、实拍图
 * - 已上传图片不自动分配，全部进入 unassignedImages 待归属池，同时也支持在单条案例内直接上传图片
 */
export function buildCaseSplitBundle({
  detectedCases = [],
  uploadedImages = [],
  baseForm = {},
  sourceEngine = "local",
} = {}) {
  const defaultCategory = baseForm.categories?.[0] || CASE_CATEGORIES[0];

  const items = (detectedCases || []).slice(0, MAX_BATCH_CASES).map((raw, idx) => {
    const slice = String(raw.rawSlice || raw.brief || "").trim();
    const extracted = extractCaseFields(slice);
    const category =
      (Array.isArray(raw.categories) && raw.categories[0]) ||
      raw.category ||
      extracted.categories?.[0] ||
      defaultCategory;

    const industry = String(raw.industry || extracted.industry || baseForm.industry || "").trim();

    // 客户名称策略：原文给出真实公开名称则走 public 并用真名；否则走 anonymous，有脱敏称谓用原文，没有则自动自创
    const rawMode =
      raw.anonymityMode === "public" || raw.anonymityMode === "anonymous"
        ? raw.anonymityMode
        : extracted.anonymityMode || "anonymous";
    const rawDisplayName = String(raw.customerDisplayName || extracted.customerDisplayName || "").trim();
    const isPublic = rawMode === "public" && Boolean(rawDisplayName) && !/某|匿名|脱敏/.test(rawDisplayName);
    const autoAnonymousName = buildAutoAnonymousClientName(industry, slice);
    const customerDisplayName = isPublic
      ? rawDisplayName
      : rawDisplayName || autoAnonymousName;
    const isAutoAnonymous = !isPublic && !rawDisplayName;

    const challenge = String(raw.challenge || extracted.challenge || slice).trim();
    const outcomes = String(raw.outcomes || extracted.outcomes || "").trim();
    const productIds = (
      Array.isArray(raw.productIds) && raw.productIds.length
        ? raw.productIds
        : Array.isArray(extracted.productIds)
          ? extracted.productIds
          : []
    ).slice(0, 3);

    const matchedImages = (Array.isArray(raw.images) ? raw.images : [])
      .filter((img) => img?.url)
      .slice(0, 4)
      .map((img, iIdx) => ({
        id: img.id || `cimg-${Date.now()}-${idx}-${iIdx}`,
        url: img.url,
        caption: img.caption || img.name || `文档配图 ${iIdx + 1}`,
      }));

    return {
      id: raw.id || `csplit-${Date.now()}-${idx}`,
      title: String(raw.title || extracted.title || `案例 ${idx + 1}`).trim(),
      brief: String(raw.brief || challenge.slice(0, 64) || slice.slice(0, 60)).trim(),
      hasMetrics: Boolean(raw.hasMetrics || outcomes),
      rawSlice: slice,
      category,
      industry,
      anonymityMode: isPublic ? "public" : "anonymous",
      customerDisplayName,
      anonClientName: isPublic ? autoAnonymousName : customerDisplayName,
      publicClientName: isPublic ? rawDisplayName : "",
      autoAnonymousName,
      isAutoAnonymous,
      challenge,
      outcomes,
      productIds,
      images: matchedImages,
      sourceLabel: sourceEngine === "real" ? `Agent 拆条#${idx + 1}` : `拆条#${idx + 1}`,
    };
  });

  const assignedUrls = new Set();
  items.forEach((it) => {
    (it.images || []).forEach((img) => {
      if (img?.url) assignedUrls.add(img.url);
    });
  });

  const seenPoolUrls = new Set();
  const unassignedImages = (uploadedImages || [])
    .filter((img) => {
      if (!img?.url || assignedUrls.has(img.url) || seenPoolUrls.has(img.url)) return false;
      seenPoolUrls.add(img.url);
      return true;
    })
    .map((img, idx) => ({
      id: img.id || `cuimg-${Date.now()}-${idx}`,
      name: img.name || img.caption || `现场实拍图_${idx + 1}.jpg`,
      url: img.url,
      caption: img.caption || "",
      reason: img.fromDoc
        ? `来自上传文档${img.page ? `第 ${img.page} 页` : ""}，可指派给对应案例`
        : "多案例需手动指定所属项目，避免图文错配",
    }));

  return {
    items,
    unassignedImages,
    sourceSummary:
      sourceEngine === "real"
        ? `真实 Agent 识别并结构化提取 ${items.length} 个独立案例`
        : `识别并结构化提取 ${items.length} 个独立案例`,
  };
}

/** 合并拆案例清单中勾选的多个条目为 1 篇案例 */
export function mergeCaseSplitItems(items = [], selectedIds = []) {
  const picked = items.filter((it) => selectedIds.includes(it.id));
  if (picked.length < 2) return items;
  const primary = picked[0];
  const rest = picked.slice(1);

  const mergedSlice = picked
    .map((it) => String(it.rawSlice || "").trim())
    .filter(Boolean)
    .join("\n\n");

  const mergedChallenge = picked
    .map((it) => String(it.challenge || "").trim())
    .filter(Boolean)
    .join("\n");

  const mergedOutcomes = picked
    .map((it) => String(it.outcomes || "").trim())
    .filter(Boolean)
    .join("\n");

  const imgMap = new Map();
  picked.forEach((it) => {
    (it.images || []).forEach((img) => {
      if (img?.url && !imgMap.has(img.url)) imgMap.set(img.url, img);
    });
  });

  const extracted = extractCaseFields(mergedSlice);
  const merged = {
    ...primary,
    rawSlice: mergedSlice,
    brief: picked.map((it) => it.brief).filter(Boolean).join("；").slice(0, 90),
    hasMetrics: picked.some((it) => it.hasMetrics) || Boolean(mergedOutcomes || extracted.outcomes),
    industry: primary.industry || extracted.industry || "",
    challenge: mergedChallenge || extracted.challenge || mergedSlice,
    outcomes: mergedOutcomes || extracted.outcomes || primary.outcomes,
    productIds: [...new Set(picked.flatMap((it) => it.productIds || []))].slice(0, 3),
    images: [...imgMap.values()].slice(0, 4),
    sourceLabel: `已合并 ${picked.length} 条`,
  };

  const restSet = new Set(rest.map((it) => it.id));
  return items.map((it) => (it.id === primary.id ? merged : it)).filter((it) => !restSet.has(it.id));
}

export function buildCaseInputForm(item, baseForm = {}, styleCfg = {}) {
  const cleanTitle = String(item.title || "").trim();
  const cleanProductIds = Array.isArray(item.productIds) ? item.productIds.slice(0, 3) : [];
  return {
    ...baseForm,
    rawMaterial: item.rawSlice || "",
    industry: item.industry || baseForm.industry || "",
    anonymityMode: item.anonymityMode === "public" ? "public" : "anonymous",
    customerDisplayName: String(item.customerDisplayName || "").trim(),
    challenge: item.challenge || item.rawSlice || "",
    outcomes: item.outcomes || "",
    productIds: cleanProductIds,
    autoMatch: cleanProductIds.length > 0 ? false : true,
    categories: item.category ? [item.category] : baseForm.categories || [],
    customTitle: cleanTitle,
    layoutStyle: styleCfg.layoutStyle || baseForm.layoutStyle || "case_review",
    themeColor: styleCfg.themeColor || baseForm.themeColor || "#2563eb",
    keepImagesInPlain:
      typeof styleCfg.keepImagesInPlain === "boolean"
        ? styleCfg.keepImagesInPlain
        : baseForm.keepImagesInPlain !== false,
    images: (item.images || []).map((img) => ({ ...img })),
  };
}

function collectCurrentTitles(extraTitles = []) {
  const fromStore = getCases()
    .filter((c) => !c.bin)
    .map((c) => c.name);
  const fromPool = (state.items || [])
    .map((it) => it.draftTitle)
    .filter(Boolean);
  return [...new Set([...fromStore, ...fromPool, ...extraTitles])];
}

function isBatchTokenValid(batchId, runToken) {
  return batchRunTokens.get(batchId) === runToken;
}

function buildInitialCaseVersions(item, payload, taskType) {
  const v1 = {
    id: `cv1-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    label: "V1",
    kind: "generate",
    instruction: taskType === "optimize" ? "初次优化" : "首次生成",
    title: payload.draftTitle,
    summary: payload.draftSummary,
    body: payload.draftBody,
    canonicalBody: payload.canonicalBody || payload.draftBody,
    layoutStyle: payload.layoutStyle,
    themeColor: payload.themeColor,
    keepImagesInPlain: payload.keepImagesInPlain,
    suggestedRefines: payload.suggestedRefines || [],
  };
  if (taskType === "optimize" && item.sourceCase) {
    return {
      versions: [
        {
          id: "v0",
          label: "V0",
          kind: "original",
          instruction: "原文",
          title: item.sourceCase.name || item.title,
          summary: item.sourceCase.summary || "",
          body: item.sourceCase.body || "",
          canonicalBody: item.sourceCase.body || "",
          layoutStyle: payload.layoutStyle,
          themeColor: payload.themeColor,
          keepImagesInPlain: payload.keepImagesInPlain,
          suggestedRefines: [],
        },
        v1,
      ],
      activeVersionId: v1.id,
    };
  }
  return { versions: [v1], activeVersionId: v1.id };
}

async function generateOneBatchCase(item, batchConfig, engine, mode, batchId, runToken) {
  const traceId = createCaseTraceId();
  const enabledL2 = batchConfig.enabledL2 || CASE_SITE_ARCHIVE.fields.map((f) => f.key);
  const styleCfg = {
    layoutStyle: batchConfig.layoutStyle || item.layoutStyle || "case_review",
    themeColor: batchConfig.themeColor || item.themeColor || "#2563eb",
    keepImagesInPlain:
      typeof batchConfig.keepImagesInPlain === "boolean"
        ? batchConfig.keepImagesInPlain
        : item.keepImagesInPlain !== false,
  };
  const existingTitles = collectCurrentTitles();

  if (mode === "optimize") {
    const src = item.sourceCase;
    const keepTitle = batchConfig.keepTitle !== false;
    const extra = String(batchConfig.sharedExtra || "").trim();

    if (engine === "real") {
      const optForm = {
        ...(batchConfig.baseForm || {}),
        anonymityMode: inferCaseAnonymity(src),
        customTitle: keepTitle ? src?.name || "" : "",
        language: batchConfig.language || "zh",
        industry: src?.categories?.[0] || "智慧交通",
        categories: src?.categories || [],
        layoutStyle: styleCfg.layoutStyle,
        themeColor: styleCfg.themeColor,
        keepImagesInPlain: styleCfg.keepImagesInPlain,
        enableWebSearch: Boolean(batchConfig.enableWebSearch),
      };
      const data = await runCustomerCaseAgent({
        mode: "optimize",
        traceId,
        form: optForm,
        source: src,
        extra,
        enabledL2,
        existingTitles: existingTitles.filter((t) => t !== src?.name),
        layoutStyle: styleCfg.layoutStyle,
        themeColor: styleCfg.themeColor,
        keepImagesInPlain: styleCfg.keepImagesInPlain,
      });
      if (!isBatchTokenValid(batchId, runToken)) return null;
      const draftBody = data.bodyHtml || "";
      return {
        traceId: data.traceId || traceId,
        tier: data.tier || "",
        draftTitle: keepTitle ? src?.name || data.title || item.title : (data.title || "").trim() || src?.name || item.title,
        draftSummary: data.summary || "",
        draftBody,
        canonicalBody: draftBody,
        newWordCount: plainWordCount(draftBody),
        layoutStyle: data.layoutStyle || styleCfg.layoutStyle,
        themeColor: data.themeColor || styleCfg.themeColor,
        keepImagesInPlain:
          typeof data.keepImagesInPlain === "boolean" ? data.keepImagesInPlain : styleCfg.keepImagesInPlain,
        keepTitle,
        categories: src?.categories?.length ? [...src.categories] : [CASE_CATEGORIES[0]],
        tags: [...(src?.tags || [])],
        cover: src?.cover || false,
        suggestedRefines: Array.isArray(data.suggestedRefines) ? data.suggestedRefines : [],
        retainedImageCount: data.retainedImageCount || item.origImageCount || 0,
        removedComplianceCount: data.removedComplianceCount || 0,
        modelNote: data.modelNote || "",
        inputForm: optForm,
        enabledL2,
        engine: "real",
        changeNote: (data.changeSummary || []).filter(Boolean).join(" · "),
      };
    }

    await new Promise((resolve) => window.setTimeout(resolve, 420));
    if (!isBatchTokenValid(batchId, runToken)) return null;
    const result = optimizeCaseDraft(src, {
      extra,
      keepTitle,
      language: batchConfig.language || "zh",
      enableWebSearch: Boolean(batchConfig.enableWebSearch),
      enabledL2Keys: enabledL2,
      traceId,
      layoutStyle: styleCfg.layoutStyle,
      themeColor: styleCfg.themeColor,
      keepImagesInPlain: styleCfg.keepImagesInPlain,
    });
    const draftBody = result.body || "";
    return {
      traceId: result.traceId || traceId,
      tier: result.tier || "",
      draftTitle: keepTitle ? src?.name || result.title : (result.title || "").trim() || src?.name || item.title,
      draftSummary: result.summary || "",
      draftBody,
      canonicalBody: result.canonicalBody || draftBody,
      newWordCount: plainWordCount(draftBody),
      layoutStyle: result.layoutStyle || styleCfg.layoutStyle,
      themeColor: result.themeColor || styleCfg.themeColor,
      keepImagesInPlain: result.keepImagesInPlain !== false,
      keepTitle,
      categories: src?.categories?.length ? [...src.categories] : result.categories || [CASE_CATEGORIES[0]],
      tags: [...(src?.tags || result.tags || [])],
      cover: src?.cover || result.cover || false,
      suggestedRefines: Array.isArray(result.suggestedRefines) ? result.suggestedRefines : [],
      retainedImageCount: result.quality?.retainedImageCount || item.origImageCount || 0,
      removedComplianceCount: result.quality?.removedComplianceCount || 0,
      modelNote: "本地演示引擎",
      inputForm: {
        industry: src?.categories?.[0] || "智慧交通",
        challenge: `${src?.summary || ""} ${extra}`.trim(),
        language: batchConfig.language || "zh",
      },
      enabledL2,
      engine: "local",
      changeNote: (result.quality?.changeSummary || []).slice(0, 2).join(" · "),
    };
  }

  // 新建态
  const inputForm = buildCaseInputForm(item, batchConfig.baseForm, styleCfg);

  if (engine === "real") {
    const data = await runCustomerCaseAgent({
      mode: "create",
      traceId,
      form: inputForm,
      source: null,
      extra: "",
      enabledL2,
      existingTitles,
      layoutStyle: styleCfg.layoutStyle,
      themeColor: styleCfg.themeColor,
      keepImagesInPlain: styleCfg.keepImagesInPlain,
    });
    if (!isBatchTokenValid(batchId, runToken)) return null;
    const draftBody = data.bodyHtml || "";
    return {
      traceId: data.traceId || traceId,
      tier: data.tier || "",
      draftTitle: String(data.title || "").trim() || item.title,
      draftSummary: data.summary || "",
      draftBody,
      canonicalBody: draftBody,
      newWordCount: plainWordCount(draftBody),
      layoutStyle: data.layoutStyle || styleCfg.layoutStyle,
      themeColor: data.themeColor || styleCfg.themeColor,
      keepImagesInPlain:
        typeof data.keepImagesInPlain === "boolean" ? data.keepImagesInPlain : styleCfg.keepImagesInPlain,
      categories: inputForm.categories.length ? [...inputForm.categories] : [CASE_CATEGORIES[0]],
      tags: Array.isArray(data.tags) ? data.tags : [],
      cover: inputForm.images?.[0]?.url || "",
      suggestedRefines: Array.isArray(data.suggestedRefines) ? data.suggestedRefines : [],
      retainedImageCount: data.retainedImageCount || inputForm.images.length || 0,
      removedComplianceCount: data.removedComplianceCount || 0,
      modelNote: data.modelNote || "",
      inputForm,
      enabledL2,
      engine: "real",
      changeNote: (data.changeSummary || []).filter(Boolean).join(" · "),
    };
  }

  await new Promise((resolve) => window.setTimeout(resolve, 420));
  if (!isBatchTokenValid(batchId, runToken)) return null;
  const result = generateCaseDraft(inputForm, {
    enabledL2Keys: enabledL2,
    existingTitles,
    traceId,
    layoutStyle: styleCfg.layoutStyle,
    themeColor: styleCfg.themeColor,
    keepImagesInPlain: styleCfg.keepImagesInPlain,
  });
  const draftBody = result.body || "";
  return {
    traceId: result.traceId || traceId,
    tier: result.tier || "",
    draftTitle: String(result.title || "").trim() || item.title,
    draftSummary: result.summary || "",
    draftBody,
    canonicalBody: result.canonicalBody || draftBody,
    newWordCount: plainWordCount(draftBody),
    layoutStyle: result.layoutStyle || styleCfg.layoutStyle,
    themeColor: result.themeColor || styleCfg.themeColor,
    keepImagesInPlain: result.keepImagesInPlain !== false,
    categories: result.categories?.length ? [...result.categories] : inputForm.categories,
    tags: Array.isArray(result.tags) ? result.tags : [],
    cover: inputForm.images?.[0]?.url || result.cover || "",
    suggestedRefines: Array.isArray(result.suggestedRefines) ? result.suggestedRefines : [],
    retainedImageCount: result.quality?.retainedImageCount || inputForm.images.length || 0,
    removedComplianceCount: result.quality?.removedComplianceCount || 0,
    modelNote: "本地演示引擎",
    inputForm,
    enabledL2,
    engine: "local",
    changeNote: "",
  };
}

function patchCaseItem(itemId, patch) {
  state = {
    ...state,
    items: state.items.map((it) => {
      if (it.id !== itemId) return it;
      const nextBody = typeof patch.draftBody === "string" ? patch.draftBody : it.draftBody;
      return {
        ...it,
        ...patch,
        newWordCount: typeof patch.draftBody === "string" ? plainWordCount(nextBody) : it.newWordCount,
        updatedAt: nowShortStamp(),
      };
    }),
  };
  emit();
}

function refreshBatchRunningFlag(batchId) {
  const stillWorking = state.items.some(
    (it) => it.batchId === batchId && (it.status === "queued" || it.status === "running"),
  );
  const changed = state.batches.some((b) => b.id === batchId && b.running !== stillWorking);
  if (changed) {
    state = {
      ...state,
      batches: state.batches.map((b) => (b.id === batchId ? { ...b, running: stillWorking } : b)),
    };
    emit();
  }
}

function appendOrMergeCaseItems({ batchId, taskType, incomingItems }) {
  const nextItems = [...state.items];
  const ids = [];

  [...incomingItems].reverse().forEach((incoming) => {
    const sourceId = incoming.sourceId || incoming.sourceCase?.id || "";
    if (taskType === "optimize" && sourceId) {
      const existIdx = nextItems.findIndex(
        (it) => it.taskType === "optimize" && it.sourceId === sourceId && !isCaseCommittedStatus(it.status),
      );
      if (existIdx >= 0) {
        const prev = nextItems[existIdx];
        const prevVersions = Array.isArray(prev.versions) ? prev.versions : [];
        let mergedVersions = incoming.versions || prevVersions;
        let nextActiveId = incoming.activeVersionId || prev.activeVersionId;

        if (incoming.status === "ready" && prev.status === "ready" && prev.draftBody) {
          const aiCount = prevVersions.filter((v) => v.kind !== "original").length;
          const nextVer = {
            id: `cv-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            label: aiCount === 0 ? "V1" : `V${aiCount + 1}`,
            kind: "generate",
            instruction: "重新优化",
            title: incoming.draftTitle || incoming.title,
            summary: incoming.draftSummary || "",
            body: incoming.draftBody || "",
            canonicalBody: incoming.canonicalBody || incoming.draftBody || "",
            layoutStyle: incoming.layoutStyle || "case_review",
            themeColor: incoming.themeColor || "#2563eb",
            keepImagesInPlain: incoming.keepImagesInPlain !== false,
            suggestedRefines: incoming.suggestedRefines || [],
          };
          mergedVersions = [...prevVersions, nextVer];
          nextActiveId = nextVer.id;
        }

        const merged = {
          ...prev,
          ...incoming,
          id: prev.id,
          batchId,
          taskType: "optimize",
          versions: mergedVersions,
          activeVersionId: nextActiveId,
          updatedAt: nowShortStamp(),
        };
        nextItems.splice(existIdx, 1);
        nextItems.unshift(merged);
        ids.unshift(merged.id);
        return;
      }
    }

    const uid = `cb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const normalized = {
      ...incoming,
      id: uid,
      batchId,
      taskType,
      createdAt: incoming.createdAt || nowShortStamp(),
      updatedAt: nowShortStamp(),
    };
    nextItems.unshift(normalized);
    ids.unshift(uid);
  });

  state = {
    ...state,
    items: nextItems,
  };
  return ids;
}

async function runQueueWorker(batchId, runToken) {
  const batch = state.batches.find((b) => b.id === batchId);
  if (!batch) return;
  const concurrency = batch.engine === "real" ? REAL_AGENT_CONCURRENCY : 1;

  async function workerLoop() {
    while (isBatchTokenValid(batchId, runToken)) {
      const liveBatch = state.batches.find((b) => b.id === batchId);
      if (!liveBatch || liveBatch.stopped) break;
      const next = state.items.find((it) => it.batchId === batchId && it.status === "queued");
      if (!next) break;

      patchCaseItem(next.id, { status: "running", errorMessage: "" });
      try {
        const generated = await generateOneBatchCase(
          next,
          liveBatch.config,
          liveBatch.engine,
          next.taskType,
          batchId,
          runToken,
        );
        if (!generated || !isBatchTokenValid(batchId, runToken)) return;

        const liveItem = state.items.find((it) => it.id === next.id) || next;
        const prevVersions = Array.isArray(liveItem.versions) ? liveItem.versions : [];
        let versions;
        let activeVersionId;
        if (prevVersions.length > 1) {
          const aiCount = prevVersions.filter((v) => v.kind !== "original").length;
          const nextVer = {
            id: `cv-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            label: `V${aiCount + 1}`,
            kind: "generate",
            instruction: "重新优化",
            title: generated.draftTitle,
            summary: generated.draftSummary,
            body: generated.draftBody,
            canonicalBody: generated.canonicalBody || generated.draftBody,
            layoutStyle: generated.layoutStyle,
            themeColor: generated.themeColor,
            keepImagesInPlain: generated.keepImagesInPlain,
            suggestedRefines: generated.suggestedRefines || [],
          };
          versions = [...prevVersions, nextVer];
          activeVersionId = nextVer.id;
        } else {
          const built = buildInitialCaseVersions(liveItem, generated, liveItem.taskType);
          versions = built.versions;
          activeVersionId = built.activeVersionId;
        }

        patchCaseItem(next.id, {
          status: "ready",
          errorMessage: "",
          ...generated,
          versions,
          activeVersionId,
        });
      } catch (err) {
        if (!isBatchTokenValid(batchId, runToken)) return;
        patchCaseItem(next.id, {
          status: "failed",
          errorMessage: err?.message || "处理失败",
        });
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => workerLoop()));
  if (isBatchTokenValid(batchId, runToken)) {
    refreshBatchRunningFlag(batchId);
  }
}

/** 累加启动客户案例批量异步新建或批量优化（不覆盖已有草稿！） */
export function startCaseBatchRun({
  mode = "create", // 'create' | 'optimize'
  items = [],
  engine = "local",
  baseForm = {},
  enabledL2,
  layoutStyle = "case_review",
  themeColor = "#2563eb",
  keepImagesInPlain = true,
  keepTitle = true,
  sharedExtra = "",
  enableWebSearch = false,
  batchLabel = "",
} = {}) {
  const taskType = mode === "optimize" ? "optimize" : "create";
  const batchId = `cbatch-${Date.now()}`;
  const runToken = Date.now() + Math.random();
  batchRunTokens.set(batchId, runToken);

  const effectiveL2 = Array.isArray(enabledL2) ? [...enabledL2] : CASE_SITE_ARCHIVE.fields.map((f) => f.key);
  const styleCfg = {
    layoutStyle: layoutStyle || baseForm.layoutStyle || "case_review",
    themeColor: themeColor || baseForm.themeColor || "#2563eb",
    keepImagesInPlain:
      typeof keepImagesInPlain === "boolean"
        ? keepImagesInPlain
        : baseForm.keepImagesInPlain !== false,
  };

  const batchItems = (items || []).slice(0, MAX_BATCH_CASES).map((it, idx) => ({
    ...it,
    taskType,
    engine: engine === "real" ? "real" : "local",
    status: "queued",
    errorMessage: "",
    traceId: "",
    tier: "",
    draftTitle: it.title || it.sourceCase?.name || `案例 ${idx + 1}`,
    draftSummary: "",
    draftBody: "",
    canonicalBody: "",
    origWordCount: taskType === "optimize" ? it.origWordCount ?? plainWordCount(it.sourceCase?.body || "") : 0,
    newWordCount: 0,
    origStatus: taskType === "optimize" ? it.origStatus || it.sourceCase?.status || "draft" : "draft",
    sourceUpdatedAt: taskType === "optimize" ? it.sourceUpdatedAt || it.sourceCase?.updatedAt || "" : "",
    layoutStyle: styleCfg.layoutStyle,
    themeColor: styleCfg.themeColor,
    keepImagesInPlain: styleCfg.keepImagesInPlain,
    keepTitle: keepTitle !== false,
    categories: it.category ? [it.category] : it.sourceCase?.categories || [CASE_CATEGORIES[0]],
    tags: [],
    cover: it.images?.[0]?.url || it.sourceCase?.cover || "",
    suggestedRefines: [],
    savedCaseId: taskType === "optimize" ? it.sourceId || it.sourceCase?.id || "" : "",
    manualEdited: false,
    retainedImageCount: it.origImageCount || it.images?.length || 0,
    removedComplianceCount: 0,
    inputForm: taskType === "create" ? buildCaseInputForm(it, baseForm, styleCfg) : {},
    enabledL2: effectiveL2,
  }));

  const stamp = nowShortStamp();
  const label =
    batchLabel ||
    `${taskType === "optimize" ? "批量优化" : "批量新建"} · ${batchItems.length} 篇 (${stamp.slice(6)})`;

  const newBatch = {
    id: batchId,
    taskType,
    label,
    engine: engine === "real" ? "real" : "local",
    createdAt: stamp,
    running: batchItems.length > 0,
    stopped: false,
    config: {
      baseForm: { ...baseForm },
      enabledL2: effectiveL2,
      layoutStyle: styleCfg.layoutStyle,
      themeColor: styleCfg.themeColor,
      keepImagesInPlain: styleCfg.keepImagesInPlain,
      keepTitle: keepTitle !== false,
      sharedExtra: String(sharedExtra || ""),
      enableWebSearch: Boolean(enableWebSearch),
      language: baseForm.language || "zh",
    },
  };

  state = {
    ...state,
    batches: [newBatch, ...state.batches],
    latestBatchId: batchId,
  };

  const itemIds = appendOrMergeCaseItems({ batchId, taskType, incomingItems: batchItems });

  trackCaseAiEvent("case_ai_batch_start", {
    batch_id: batchId,
    mode: taskType,
    engine: newBatch.engine,
    layout_style: styleCfg.layoutStyle,
    count: batchItems.length,
  });

  emit();
  if (batchItems.length > 0) {
    runQueueWorker(batchId, runToken);
  }
  return { batchId, itemIds, state: getCaseBatchState() };
}

/**
 * 单篇新建 / 一键优化弹窗暂存到 AI 案例任务箱（打通单篇与批量）
 * - 默认 onlyActiveVersion = true：仅把当前选定的单一定稿版本存入任务箱，不带入生成弹窗中的其他历史微调版本
 */
export function stashSingleCaseDraft({
  mode = "create",
  engine = "local",
  source = null,
  form = {},
  draft = {},
  versions = [],
  activeVersionId = "",
  enabledL2 = [],
  onlyActiveVersion = true,
  batchLabel = "",
}) {
  const taskType = mode === "optimize" ? "optimize" : "create";
  const stamp = nowShortStamp();
  const dayKey = stamp.slice(0, 5);

  let targetBatch = batchLabel
    ? null
    : state.batches.find((b) => b.taskType === "single" && b.createdAt.startsWith(dayKey));
  if (!targetBatch) {
    targetBatch = {
      id: `cbatch-single-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      taskType: batchLabel ? taskType : "single",
      label: batchLabel || `手动暂存 (${dayKey})`,
      engine: engine === "real" ? "real" : "local",
      createdAt: stamp,
      running: false,
      stopped: false,
      config: {
        baseForm: { ...form },
        enabledL2: Array.isArray(enabledL2) ? [...enabledL2] : CASE_SITE_ARCHIVE.fields.map((f) => f.key),
        layoutStyle: draft.layoutStyle || form.layoutStyle || "case_review",
        themeColor: draft.themeColor || form.themeColor || "#2563eb",
        keepImagesInPlain: draft.keepImagesInPlain !== false,
        keepTitle: false,
        sharedExtra: "",
        language: form.language || "zh",
      },
    };
    state = {
      ...state,
      batches: [targetBatch, ...state.batches],
    };
  }

  const draftBody = draft.body || "";
  const origWordCount = taskType === "optimize" ? plainWordCount(source?.body || "") : 0;
  const origImageCount =
    taskType === "optimize"
      ? extractExistingImages(source?.body || "").length
      : (form.images || []).length;

  const activeVerObj = Array.isArray(versions)
    ? versions.find((v) => v.id === activeVersionId && v.id !== "v0") || versions[versions.length - 1]
    : null;
  const activeVerLabel = activeVerObj?.label || "V1";

  const built = onlyActiveVersion
    ? buildInitialCaseVersions(
        { sourceCase: source, title: draft.title || source?.name || "未命名案例" },
        {
          draftTitle: draft.title || source?.name || "未命名案例",
          draftSummary: draft.summary || "",
          draftBody,
          canonicalBody: draft.canonicalBody || draftBody,
          layoutStyle: draft.layoutStyle || form.layoutStyle || "case_review",
          themeColor: draft.themeColor || form.themeColor || "#2563eb",
          keepImagesInPlain: draft.keepImagesInPlain !== false,
          suggestedRefines: draft.suggestedRefines || [],
        },
        taskType,
      )
    : Array.isArray(versions) && versions.length
      ? {
          versions: versions.map((v) => ({
            ...v,
            kind: v.id === "v0" ? "original" : "generate",
          })),
          activeVersionId: activeVersionId || versions[versions.length - 1]?.id || "",
        }
      : buildInitialCaseVersions(
          { sourceCase: source, title: draft.title || source?.name || "未命名案例" },
          {
            draftTitle: draft.title || source?.name || "未命名案例",
            draftSummary: draft.summary || "",
            draftBody,
            canonicalBody: draft.canonicalBody || draftBody,
            layoutStyle: draft.layoutStyle || form.layoutStyle || "case_review",
            themeColor: draft.themeColor || form.themeColor || "#2563eb",
            keepImagesInPlain: draft.keepImagesInPlain !== false,
            suggestedRefines: draft.suggestedRefines || [],
          },
          taskType,
        );

  if (onlyActiveVersion && built.versions?.length) {
    built.versions = built.versions.map((v) =>
      v.kind === "original"
        ? v
        : {
            ...v,
            instruction: activeVerLabel !== "V1" ? `暂存定稿（原 ${activeVerLabel}）` : "暂存定稿",
          },
    );
  }

  const incoming = {
    sourceId: taskType === "optimize" ? source?.id || "" : "",
    sourceCase: taskType === "optimize" ? source : null,
    sourceUpdatedAt: taskType === "optimize" ? source?.updatedAt || "" : "",
    origStatus: taskType === "optimize" ? source?.status || "draft" : "draft",
    origWordCount,
    newWordCount: plainWordCount(draftBody),
    origImageCount,
    retainedImageCount: draft.quality?.retainedImageCount || origImageCount,
    removedComplianceCount: draft.quality?.removedComplianceCount || 0,
    title: draft.title || source?.name || "未命名案例",
    draftTitle: draft.title || source?.name || "未命名案例",
    draftSummary: draft.summary || "",
    draftBody,
    canonicalBody: draft.canonicalBody || draftBody,
    categories: draft.categories?.length ? [...draft.categories] : source?.categories || [CASE_CATEGORIES[0]],
    tags: [...(draft.tags || source?.tags || [])],
    cover: draft.cover || source?.cover || "",
    images: Array.isArray(form.images) ? form.images.map((img) => ({ ...img })) : [],
    anonymityMode: taskType === "optimize" ? inferCaseAnonymity(source) : form.anonymityMode || "anonymous",
    customerDisplayName: form.customerDisplayName || "",
    layoutStyle: draft.layoutStyle || form.layoutStyle || "case_review",
    themeColor: draft.themeColor || form.themeColor || "#2563eb",
    keepImagesInPlain: draft.keepImagesInPlain !== false,
    keepTitle: false,
    traceId: draft.traceId || createCaseTraceId(),
    tier: draft.tier || "",
    suggestedRefines: Array.isArray(draft.suggestedRefines) ? draft.suggestedRefines : [],
    engine: engine === "real" ? "real" : "local",
    inputForm: { ...form },
    enabledL2: Array.isArray(enabledL2) ? [...enabledL2] : CASE_SITE_ARCHIVE.fields.map((f) => f.key),
    status: "ready",
    errorMessage: "",
    savedCaseId: taskType === "optimize" ? source?.id || "" : "",
    versions: built.versions,
    activeVersionId: built.activeVersionId,
    manualEdited: false,
  };

  const [itemId] = appendOrMergeCaseItems({
    batchId: targetBatch.id,
    taskType,
    incomingItems: [incoming],
  });
  state = { ...state, latestBatchId: targetBatch.id };
  emit();
  return itemId;
}

/** 将多案例弹窗中选定/剩余的多个已生成案例（各自仅存当前选定版本）一次性暂存至 AI 案例任务箱 */
export function stashMultipleCaseDrafts(entries = [], { engine = "local", enabledL2 = [] } = {}) {
  const valid = (entries || []).filter((entry) => entry?.draft);
  if (!valid.length) return [];
  const stamp = nowShortStamp();
  const batch = {
    id: `cbatch-stash-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    taskType: "create",
    label: `多案例暂存 · ${valid.length} 篇 (${stamp.slice(6)})`,
    engine: engine === "real" ? "real" : "local",
    createdAt: stamp,
    running: false,
    stopped: false,
    config: {
      baseForm: { ...(valid[0].form || {}) },
      enabledL2: Array.isArray(enabledL2) ? [...enabledL2] : CASE_SITE_ARCHIVE.fields.map((f) => f.key),
      layoutStyle: valid[0].draft?.layoutStyle || valid[0].form?.layoutStyle || "case_review",
      themeColor: valid[0].draft?.themeColor || valid[0].form?.themeColor || "#2563eb",
      keepImagesInPlain: valid[0].draft?.keepImagesInPlain !== false,
      keepTitle: false,
      sharedExtra: "",
      language: valid[0].form?.language || "zh",
    },
  };
  state = {
    ...state,
    batches: [batch, ...state.batches],
  };

  const incomingItems = valid.map(({ form = {}, draft = {}, activeVersionLabel = "V1" }) => {
    const draftBody = draft.body || "";
    const origImageCount = (form.images || []).length;
    const built = buildInitialCaseVersions(
      { sourceCase: null, title: draft.title || "未命名案例" },
      {
        draftTitle: draft.title || "未命名案例",
        draftSummary: draft.summary || "",
        draftBody,
        canonicalBody: draft.canonicalBody || draftBody,
        layoutStyle: draft.layoutStyle || form.layoutStyle || "case_review",
        themeColor: draft.themeColor || form.themeColor || "#2563eb",
        keepImagesInPlain: draft.keepImagesInPlain !== false,
        suggestedRefines: draft.suggestedRefines || [],
      },
      "create",
    );
    built.versions = built.versions.map((v) => ({
      ...v,
      instruction: activeVersionLabel !== "V1" ? `暂存定稿（原 ${activeVersionLabel}）` : "暂存定稿",
    }));
    return {
      sourceId: "",
      sourceCase: null,
      sourceUpdatedAt: "",
      origStatus: "draft",
      origWordCount: 0,
      newWordCount: plainWordCount(draftBody),
      origImageCount,
      retainedImageCount: draft.quality?.retainedImageCount || origImageCount,
      removedComplianceCount: draft.quality?.removedComplianceCount || 0,
      title: draft.title || "未命名案例",
      draftTitle: draft.title || "未命名案例",
      draftSummary: draft.summary || "",
      draftBody,
      canonicalBody: draft.canonicalBody || draftBody,
      categories: draft.categories?.length ? [...draft.categories] : form.categories || [CASE_CATEGORIES[0]],
      tags: [...(draft.tags || [])],
      cover: draft.cover || form.images?.[0]?.url || "",
      images: Array.isArray(form.images) ? form.images.map((img) => ({ ...img })) : [],
      anonymityMode: form.anonymityMode || "anonymous",
      customerDisplayName: form.customerDisplayName || "",
      layoutStyle: draft.layoutStyle || form.layoutStyle || "case_review",
      themeColor: draft.themeColor || form.themeColor || "#2563eb",
      keepImagesInPlain: draft.keepImagesInPlain !== false,
      keepTitle: false,
      traceId: draft.traceId || createCaseTraceId(),
      tier: draft.tier || "",
      suggestedRefines: Array.isArray(draft.suggestedRefines) ? draft.suggestedRefines : [],
      engine: engine === "real" ? "real" : "local",
      inputForm: { ...form },
      enabledL2: Array.isArray(enabledL2) ? [...enabledL2] : CASE_SITE_ARCHIVE.fields.map((f) => f.key),
      status: "ready",
      errorMessage: "",
      savedCaseId: "",
      versions: built.versions,
      activeVersionId: built.activeVersionId,
      manualEdited: false,
    };
  });

  const ids = appendOrMergeCaseItems({
    batchId: batch.id,
    taskType: "create",
    incomingItems,
  });
  state = { ...state, latestBatchId: batch.id };
  emit();
  return ids;
}

/** 停止指定批次（或全部运行中批次）剩余排队任务 */
export function stopCaseBatchRun(targetBatchId = "") {
  const idSet = new Set(
    targetBatchId ? [targetBatchId] : state.batches.filter((b) => b.running).map((b) => b.id),
  );
  if (!idSet.size) return;
  idSet.forEach((bid) => batchRunTokens.set(bid, Date.now() + Math.random()));

  state = {
    ...state,
    batches: state.batches.map((b) => (idSet.has(b.id) ? { ...b, running: false, stopped: true } : b)),
    items: state.items.map((it) =>
      idSet.has(it.batchId) && (it.status === "queued" || it.status === "running")
        ? { ...it, status: "failed", errorMessage: "已暂停" }
        : it,
    ),
  };
  emit();
}

/** 单篇失败重试 */
export async function retryCaseBatchItem(itemId) {
  const target = state.items.find((it) => it.id === itemId);
  if (!target || target.status === "running") return;
  const batch = state.batches.find((b) => b.id === target.batchId);
  const batchId = target.batchId || `retry-${Date.now()}`;
  const runToken = Date.now() + Math.random();
  batchRunTokens.set(batchId, runToken);

  const cfg = batch?.config || {
    baseForm: target.inputForm || {},
    enabledL2: target.enabledL2 || CASE_SITE_ARCHIVE.fields.map((f) => f.key),
    layoutStyle: target.layoutStyle || "case_review",
    themeColor: target.themeColor || "#2563eb",
    keepImagesInPlain: target.keepImagesInPlain !== false,
    keepTitle: target.keepTitle !== false,
    sharedExtra: "",
    language: target.inputForm?.language || "zh",
  };
  const engine = target.engine || batch?.engine || "local";

  patchCaseItem(itemId, { status: "running", errorMessage: "" });
  try {
    const generated = await generateOneBatchCase(target, cfg, engine, target.taskType, batchId, runToken);
    if (!generated || !isBatchTokenValid(batchId, runToken)) return;
    const built = buildInitialCaseVersions(target, generated, target.taskType);
    patchCaseItem(itemId, {
      status: "ready",
      errorMessage: "",
      ...generated,
      versions: built.versions,
      activeVersionId: built.activeVersionId,
    });
  } catch (err) {
    if (!isBatchTokenValid(batchId, runToken)) return;
    patchCaseItem(itemId, {
      status: "failed",
      errorMessage: err?.message || "重试失败",
    });
  } finally {
    refreshBatchRunningFlag(batchId);
  }
}

export function updateCaseBatchItem(itemId, patch) {
  patchCaseItem(itemId, patch);
}

export function appendCaseBatchItemRevision(
  itemId,
  { draftTitle, draftSummary, draftBody, canonicalBody, suggestedRefines, instruction },
) {
  state = {
    ...state,
    items: state.items.map((it) => {
      if (it.id !== itemId) return it;
      let prevVersions = Array.isArray(it.versions) ? [...it.versions] : [];
      if (prevVersions.length === 0) {
        prevVersions = [
          {
            id: `cv1-base-${Date.now()}`,
            label: "V1",
            kind: "generate",
            instruction: it.taskType === "optimize" ? "初次优化" : "初始版本",
            title: it.draftTitle || it.title || "未命名案例",
            summary: it.draftSummary || "",
            body: it.draftBody || "",
            canonicalBody: it.canonicalBody || it.draftBody || "",
            layoutStyle: it.layoutStyle || "case_review",
            themeColor: it.themeColor || "#2563eb",
            keepImagesInPlain: it.keepImagesInPlain !== false,
            suggestedRefines: it.suggestedRefines || [],
          },
        ];
      }
      const aiCount = prevVersions.filter((v) => v.kind !== "original").length;
      const nextVer = {
        id: `cv-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        label: aiCount <= 1 ? "V1.1" : `V1.${aiCount}`,
        kind: "refine",
        instruction: instruction || "微调",
        title: draftTitle || it.draftTitle,
        summary: draftSummary ?? it.draftSummary,
        body: draftBody ?? it.draftBody,
        canonicalBody: canonicalBody || draftBody || it.canonicalBody,
        layoutStyle: it.layoutStyle || "case_review",
        themeColor: it.themeColor || "#2563eb",
        keepImagesInPlain: it.keepImagesInPlain !== false,
        suggestedRefines: suggestedRefines || [],
      };
      return {
        ...it,
        draftTitle: nextVer.title,
        draftSummary: nextVer.summary,
        draftBody: nextVer.body,
        canonicalBody: nextVer.canonicalBody,
        newWordCount: plainWordCount(nextVer.body),
        suggestedRefines: suggestedRefines?.length ? suggestedRefines : it.suggestedRefines,
        versions: [...prevVersions, nextVer],
        activeVersionId: nextVer.id,
        manualEdited: true,
        updatedAt: nowShortStamp(),
      };
    }),
  };
  emit();
}

export function switchCaseBatchItemVersion(itemId, versionId) {
  state = {
    ...state,
    items: state.items.map((it) => {
      if (it.id !== itemId) return it;
      const ver = (it.versions || []).find((v) => v.id === versionId);
      if (!ver) return it;
      if (ver.kind === "original") {
        return { ...it, activeVersionId: ver.id };
      }
      return {
        ...it,
        activeVersionId: ver.id,
        draftTitle: ver.title || it.draftTitle,
        draftSummary: ver.summary ?? it.draftSummary,
        draftBody: ver.body ?? it.draftBody,
        canonicalBody: ver.canonicalBody || ver.body || it.canonicalBody,
        newWordCount: plainWordCount(ver.body ?? it.draftBody),
        layoutStyle: ver.layoutStyle || it.layoutStyle,
        themeColor: ver.themeColor || it.themeColor,
        keepImagesInPlain:
          typeof ver.keepImagesInPlain === "boolean" ? ver.keepImagesInPlain : it.keepImagesInPlain,
        suggestedRefines: ver.suggestedRefines?.length ? ver.suggestedRefines : it.suggestedRefines,
      };
    }),
  };
  emit();
}

export function removeCaseBatchItem(itemId) {
  state = {
    ...state,
    items: state.items.filter((it) => it.id !== itemId),
  };
  emit();
}

/** 任务箱单篇实时切换版式/网站主色 */
export async function switchCaseBatchItemStyle(
  itemId,
  { layoutStyle, themeColor, keepImagesInPlain },
) {
  const item = state.items.find((it) => it.id === itemId);
  if (!item || isCaseCommittedStatus(item.status)) return;

  const nextStyle = layoutStyle || item.layoutStyle || "case_review";
  const nextColor = themeColor || item.themeColor || "#2563eb";
  const nextKeep =
    typeof keepImagesInPlain === "boolean" ? keepImagesInPlain : item.keepImagesInPlain !== false;

  if (item.engine === "real" && item.traceId) {
    try {
      const res = await rerenderCustomerCase({
        traceId: item.traceId,
        layoutStyle: nextStyle,
        themeColor: nextColor,
        keepImagesInPlain: nextKeep,
      });
      if (res?.ok && res.bodyHtml) {
        patchCaseItem(itemId, {
          draftBody: res.bodyHtml,
          layoutStyle: nextStyle,
          themeColor: nextColor,
          keepImagesInPlain: nextKeep,
        });
        return;
      }
    } catch {
      // 回退前端无损重绘
    }
  }

  const nextHtml = rerenderCaseHtml({
    canonicalBody: item.canonicalBody || item.draftBody,
    currentBody: item.draftBody,
    layoutStyle: nextStyle,
    themeColor: nextColor,
    keepImagesInPlain: nextKeep,
  });
  patchCaseItem(itemId, {
    draftBody: nextHtml,
    layoutStyle: nextStyle,
    themeColor: nextColor,
    keepImagesInPlain: nextKeep,
  });
}

/** 将当前版式与主色一键应用到任务箱全部待处理条目 */
export async function switchAllCaseBatchStyle(styleOpts) {
  const targets = state.items.filter((it) => it.status === "ready");
  await Promise.all(targets.map((it) => switchCaseBatchItemStyle(it.id, styleOpts)));
  return targets.length;
}

/**
 * 批量/单条落库客户案例（支持混合勾选新建 + 优化，且严格防双草稿分叉）：
 * - create 项：'draft' → 写入案例库草稿态并归档为 saved_draft（只读）；'published'/'auto' → 直接发布并归档为 published
 * - optimize 项：'overwrite'/'auto' → 原地覆盖更新，严格保留原发布/草稿状态，归档为 updated；'published' → 覆盖并发布，归档为 published
 * 红线：aiTag 一律为空 ""。
 */
export function commitCaseBatchItems(itemIds = [], targetAction = "auto") {
  if (!itemIds?.length) return { records: [], createdDraftCount: 0, createdPublishedCount: 0, updatedCount: 0 };
  const idSet = new Set(itemIds);
  const records = [];
  let createdDraftCount = 0;
  let createdPublishedCount = 0;
  let updatedCount = 0;

  const nextItems = state.items.map((item) => {
    if (!idSet.has(item.id) || item.status !== "ready") return item;

    if (item.taskType === "optimize") {
      const liveOrig = getCase(item.sourceId) || item.sourceCase || {};
      const finalStatus = targetAction === "published" ? "published" : liveOrig.status || "draft";
      const saved = saveCase({
        ...liveOrig,
        id: item.sourceId || liveOrig.id,
        name: String(item.draftTitle || liveOrig.name || "未命名案例").trim(),
        summary: item.draftSummary || liveOrig.summary || "",
        body: item.draftBody || liveOrig.body || "",
        categories: item.categories?.length ? [...item.categories] : liveOrig.categories || [],
        tags: item.tags?.length ? [...item.tags] : liveOrig.tags || [],
        status: finalStatus,
        visible: finalStatus === "published",
        publishedAt:
          finalStatus === "published" ? liveOrig.publishedAt || formatNow() : liveOrig.publishedAt || "",
        aiTag: "",
      });
      if (saved) records.push(saved);
      updatedCount += 1;
      return {
        ...item,
        savedCaseId: saved?.id || item.sourceId,
        status: targetAction === "published" ? "published" : "updated",
        committedAt: nowShortStamp(),
      };
    }

    const status = targetAction === "draft" ? "draft" : "published";
    const saved = saveCase({
      id: "",
      name: String(item.draftTitle || item.title || "未命名案例").trim(),
      summary: item.draftSummary || "",
      body: item.draftBody || "",
      categories: item.categories?.length ? [...item.categories] : [CASE_CATEGORIES[0]],
      tags: item.tags?.length ? [...item.tags] : [],
      cover: item.cover || false,
      seoTitle: String(item.draftTitle || item.title || "").trim(),
      keywords: item.categories?.[0] || "",
      seoDesc: item.draftSummary || "",
      status,
      visible: status === "published",
      publishedAt: status === "published" ? formatNow() : "",
      aiTag: "",
    });
    if (saved) records.push(saved);
    if (status === "draft") createdDraftCount += 1;
    else createdPublishedCount += 1;
    return {
      ...item,
      savedCaseId: saved?.id || "",
      status: status === "published" ? "published" : "saved_draft",
      committedAt: nowShortStamp(),
    };
  });

  state = {
    ...state,
    items: nextItems,
  };
  emit();

  if (records.length > 0) {
    trackCaseAiEvent("case_ai_batch_commit", {
      action: targetAction,
      count: records.length,
    });
  }
  return { records, createdDraftCount, createdPublishedCount, updatedCount };
}

/** 仅清理已入库归档（已发布 / 已更新 / 已转草稿）记录，保留全部待处理草稿 */
export function clearCommittedCaseItems() {
  state = {
    ...state,
    items: state.items.filter((it) => !isCaseCommittedStatus(it.status)),
  };
  emit();
}

export function clearCaseBatchBox() {
  stopCaseBatchRun();
  state = createEmptyCaseState();
  emit();
}

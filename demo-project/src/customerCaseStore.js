const STORAGE_KEY = "growth-portal-customer-cases-v2";
const TELEMETRY_KEY = "growth-case-ai-telemetry-v1";
const listeners = new Set();

function svgDataUri(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

export const SAMPLE_CASE_IMAGES = {
  shanxiGantry: svgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" width="600" height="300" viewBox="0 0 600 300">
      <rect width="600" height="300" fill="#f1f5f9"/>
      <rect x="20" y="20" width="560" height="260" rx="6" fill="#ffffff" stroke="#cbd5e1"/>
      <rect x="44" y="182" width="512" height="72" rx="4" fill="#334155"/>
      <line x1="64" y1="218" x2="536" y2="218" stroke="#f8fafc" stroke-width="3" stroke-dasharray="18 14"/>
      <rect x="116" y="76" width="14" height="122" fill="#64748b"/>
      <rect x="470" y="76" width="14" height="122" fill="#64748b"/>
      <rect x="112" y="76" width="376" height="16" rx="2" fill="#475569"/>
      <rect x="178" y="92" width="44" height="22" rx="3" fill="#2563eb"/>
      <rect x="278" y="92" width="44" height="22" rx="3" fill="#2563eb"/>
      <rect x="378" y="92" width="44" height="22" rx="3" fill="#2563eb"/>
      <rect x="210" y="156" width="146" height="48" rx="4" fill="#94a3b8" stroke="#1e293b" stroke-width="2"/>
      <rect x="356" y="168" width="48" height="36" rx="3" fill="#cbd5e1" stroke="#1e293b" stroke-width="2"/>
      <circle cx="242" cy="206" r="12" fill="#0f172a"/>
      <circle cx="332" cy="206" r="12" fill="#0f172a"/>
      <circle cx="384" cy="206" r="12" fill="#0f172a"/>
      <text x="44" y="50" font-size="14" font-weight="600" fill="#0f172a" font-family="sans-serif">祁县国道非现场不停车称重检测门架 · 现场实拍示意</text>
      <text x="44" y="68" font-size="12" fill="#64748b" font-family="sans-serif">原正文实拍图（AI 一键优化时 100% 强制保留，不删图不替换）</text>
    </svg>
  `),
  shanxiConsole: svgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" width="600" height="300" viewBox="0 0 600 300">
      <rect width="600" height="300" fill="#f1f5f9"/>
      <rect x="20" y="20" width="560" height="260" rx="6" fill="#ffffff" stroke="#cbd5e1"/>
      <rect x="44" y="84" width="512" height="170" rx="6" fill="#0f172a"/>
      <rect x="64" y="102" width="210" height="134" rx="4" fill="#1e293b" stroke="#334155"/>
      <path d="M84 198 L128 164 L172 178 L216 132 L252 146" fill="none" stroke="#38bdf8" stroke-width="2.5"/>
      <circle cx="128" cy="164" r="4" fill="#38bdf8"/>
      <circle cx="216" cy="132" r="4" fill="#f59e0b"/>
      <rect x="292" y="102" width="244" height="58" rx="4" fill="#1e293b" stroke="#334155"/>
      <rect x="292" y="172" width="244" height="64" rx="4" fill="#1e293b" stroke="#334155"/>
      <text x="308" y="128" font-size="12" fill="#94a3b8" font-family="sans-serif">北斗轨迹与电子围栏联动核验</text>
      <text x="308" y="148" font-size="13" font-weight="600" fill="#38bdf8" font-family="sans-serif">源头企业围栏预警 · 历史轨迹回查</text>
      <text x="308" y="200" font-size="12" fill="#94a3b8" font-family="sans-serif">非现场综合执法证据链归档</text>
      <text x="308" y="220" font-size="13" font-weight="600" fill="#34d399" font-family="sans-serif">称重 / 抓拍 / 大件许可自动比对</text>
      <text x="44" y="50" font-size="14" font-weight="600" fill="#0f172a" font-family="sans-serif">非现场治超综合执法研判大屏 · 系统界面示意</text>
      <text x="44" y="68" font-size="12" fill="#64748b" font-family="sans-serif">原正文实拍图（AI 一键优化自动保留并补齐 alt 与图注）</text>
    </svg>
  `),
  highwaySite: svgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" width="600" height="280" viewBox="0 0 600 280">
      <rect width="600" height="280" fill="#f1f5f9"/>
      <rect x="20" y="20" width="560" height="240" rx="6" fill="#ffffff" stroke="#cbd5e1"/>
      <rect x="44" y="88" width="512" height="148" rx="6" fill="#e2e8f0"/>
      <path d="M90 236 L248 106 L352 106 L510 236 Z" fill="#475569"/>
      <line x1="300" y1="112" x2="300" y2="232" stroke="#f8fafc" stroke-width="3" stroke-dasharray="14 10"/>
      <rect x="256" y="136" width="88" height="26" rx="4" fill="#1d4ed8"/>
      <text x="300" y="153" text-anchor="middle" font-size="12" font-weight="600" fill="#ffffff" font-family="sans-serif">路网运行监测</text>
      <text x="44" y="50" font-size="14" font-weight="600" fill="#0f172a" font-family="sans-serif">省域智慧公路路网运行监测节点 · 现场图</text>
      <text x="44" y="68" font-size="12" fill="#64748b" font-family="sans-serif">原正文配图（含旧版夸大文案，适合体验一键合规清理与结构翻新）</text>
    </svg>
  `),
};

function stamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

const SHANXI_SUMMARY =
  "山西作为煤炭大省，公路货运车辆通行压力巨大。祁县古为“川陕通衢”，如今仍是三晋腹地的重要交通枢纽，是全省运输大县之一。山西省拟通过省市共推、合理共建的方式，为全省探索出一套行之有效、可借鉴、可复制的非现场综合执法模式和经验。";

const SHANXI_BODY = [
  "<h3>项目背景</h3>",
  "<p>山西作为煤炭大省，公路货运车辆通行压力巨大。祁县古为“川陕通衢”，如今仍是三晋腹地的重要交通枢纽，是全省运输大县之一。山西省拟通过省市共推、合理共建的方式，为全省探索出一套行之有效、可借鉴、可复制的非现场综合执法模式和经验，进一步推进综合执法改革，为交通运输产业健康有序发展提供助力。</p>",
  `<p><img src="${SAMPLE_CASE_IMAGES.shanxiGantry}" alt="祁县非现场治超检测门架" style="max-width:100%;height:auto;border-radius:6px;" /></p>`,
  "<h3>问题分析</h3>",
  "<p>随着社会经济发展，传统人力为主的治超模式难以长期维持，亟需通过科技手段实现治超和综合执法信息化、网络化、电子化。</p>",
  "<ol>",
  "<li>需对途经站点的货运车辆实行超限检测、北斗（卫星）动态终端检测、大件运输车辆许可检测、拉运重质流散物品苫盖等情况检测</li>",
  "<li>需查询途经站点所有车辆位置信息及历史轨迹，对重点区域和源头企业绘制电子围栏</li>",
  "</ol>",
  `<p><img src="${SAMPLE_CASE_IMAGES.shanxiConsole}" alt="非现场综合执法系统界面" style="max-width:100%;height:auto;border-radius:6px;" /></p>`,
].join("");

const HEILONGJIANG_SUMMARY =
  "黑龙江省智慧公路管控（服务）平台面向省域干线公路冬季除雪保通、路网运行监测与养护工单调度，我司打造了行业领先、100% 解决人工巡检盲区的一站式赋能方案，深得客户好评。";

const HEILONGJIANG_BODY = [
  "<h3>项目概述</h3>",
  "<p>黑龙江省冬季寒冷漫长，干线公路里程长、冰雪天气多，传统人工巡检效率低，无法第一时间掌握路网阻断和养护进度。</p>",
  `<p><img src="${SAMPLE_CASE_IMAGES.highwaySite}" alt="黑龙江省智慧公路路网监测节点" style="max-width:100%;height:auto;border-radius:6px;" /></p>`,
  "<p>我司交付全国第一、最先进的智慧公路管控平台，实现全网路况监测、养护工单闭环与应急调度，大幅提升管养效率，显著改善冬季保通响应能力，品质卓越，广泛应用于各行各业，深得客户好评。</p>",
].join("");

function published(partial) {
  const categories = partial.categories || [];
  return {
    status: "published",
    publishedAt: "2025-03-04 19:07:19",
    createdAt: "2025-03-04 19:07:19",
    updatedAt: "2025-03-04 19:07:19",
    visible: true,
    views: "0",
    realViews: 0,
    access: "all",
    page: "",
    bin: false,
    cover: true,
    tags: categories.length ? [...categories] : [],
    summary: partial.summary || `${partial.name}已发布到客户案例。`,
    body:
      partial.body ||
      `<h3>项目背景</h3><p>${partial.name}已收录在客户案例中，可在此继续完善项目背景与问题分析。</p>`,
    seoTitle: partial.name,
    keywords: categories[0] || "",
    seoDesc: partial.summary || "",
    aiTag: "",
    ...partial,
    categories: [...categories],
  };
}

const INITIAL_CASES = [
  {
    id: "c1",
    status: "draft",
    publishedAt: "",
    createdAt: "2026-12-04 14:22:18",
    updatedAt: "2026-12-09 09:16:40",
    visible: false,
    views: "0",
    realViews: 0,
    access: "all",
    page: "",
    bin: false,
    cover: false,
    categories: [],
    tags: [],
    name: "长江水利工程",
    summary: "",
    body: "<h3>项目背景</h3><p></p><h3>问题分析</h3><ol><li></li><li></li></ol>",
    seoTitle: "长江水利工程",
    keywords: "",
    seoDesc: "",
    aiTag: "",
  },
  published({
    id: "c2",
    categories: ["智慧交运"],
    tags: ["智慧交运", "非现场治超", "北斗终端核验"],
    name: "山西祁县非现场治超综合执法系统（区县级）项目",
    summary: SHANXI_SUMMARY,
    body: SHANXI_BODY,
    seoDesc: SHANXI_SUMMARY,
  }),
  published({
    id: "c6",
    categories: ["智慧路网"],
    tags: ["智慧路网", "冬季保通"],
    name: "黑龙江省智慧公路管控（服务）平台",
    summary: HEILONGJIANG_SUMMARY,
    body: HEILONGJIANG_BODY,
    seoDesc: HEILONGJIANG_SUMMARY,
  }),
  published({
    id: "c3",
    categories: ["智慧交运"],
    name: "重庆市重点营运车辆联网联控系统（二期）项目",
  }),
  published({
    id: "c4",
    categories: ["智慧交运"],
    name: "重庆市出租车服务管理信息系统项目",
  }),
  published({
    id: "c5",
    categories: ["智慧交运"],
    name: "长江数字航道综合管理平台项目",
  }),
  published({
    id: "c7",
    categories: ["智慧路网"],
    name: "成都公路建管养一体化项目",
  }),
  published({
    id: "c8",
    categories: ["智慧路网"],
    name: "川九路智能交通项目",
  }),
  published({
    id: "c9",
    categories: ["智慧通网"],
    name: "祁农农林区四好农村路综合信息化",
  }),
  published({
    id: "c10",
    categories: ["Omni-T全域交通"],
    name: "杭州市滨江区大数据+全域交通综合治理项目",
  }),
  published({
    id: "c11",
    categories: ["智慧交运"],
    name: "吕梁市货运源头治超监管平台",
  }),
  published({
    id: "c12",
    categories: ["智慧路网"],
    name: "太原绕城高速智慧管养项目",
  }),
  {
    id: "c13",
    status: "draft",
    publishedAt: "",
    createdAt: "2026-12-08 11:06:22",
    updatedAt: "2026-12-09 08:41:05",
    visible: false,
    views: "0",
    realViews: 0,
    access: "all",
    page: "",
    bin: false,
    cover: false,
    categories: [],
    tags: [],
    name: "京津冀货运通道联合执法试点",
    summary: "",
    body: "<h3>项目背景</h3><p></p><h3>问题分析</h3><ol><li></li></ol>",
    seoTitle: "京津冀货运通道联合执法试点",
    keywords: "",
    seoDesc: "",
    aiTag: "",
  },
];

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function loadInitialCases() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length) {
        return parsed.map((item) => (item.aiTag ? { ...item, aiTag: "" } : item));
      }
    }
  } catch {
    /* ignore */
  }
  return clone(INITIAL_CASES);
}

let cases = loadInitialCases();

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cases));
  } catch {
    /* ignore */
  }
}

function emit() {
  persist();
  listeners.forEach((listener) => listener(cases));
}

export function getCases() {
  return cases;
}

export function getCase(id) {
  return cases.find((item) => item.id === id) || null;
}

export function subscribeCases(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function resetCasesDemo() {
  cases = clone(INITIAL_CASES);
  emit();
  return cases;
}

export function saveCase(draft) {
  const now = stamp();
  const categories = [...(draft.categories || [])];
  const tags = [...(draft.tags || [])];
  if (!draft.id) {
    const status = draft.status || "draft";
    const row = {
      visible: status === "published",
      views: "0",
      realViews: 0,
      access: "all",
      page: "",
      bin: false,
      cover: false,
      summary: "",
      body: "",
      seoTitle: draft.name || "",
      keywords: categories[0] || "",
      seoDesc: draft.summary || "",
      ...draft,
      aiTag: "",
      id: `c${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      status,
      categories,
      tags,
      createdAt: now,
      updatedAt: now,
      publishedAt: status === "published" ? draft.publishedAt || now : draft.publishedAt || "",
    };
    cases = [row, ...cases];
    emit();
    return row;
  }
  let saved = null;
  cases = cases.map((item) => {
    if (item.id !== draft.id) return item;
    saved = { ...item, ...draft, aiTag: "", categories, tags, updatedAt: now };
    return saved;
  });
  emit();
  return saved;
}

export function duplicateCase(id) {
  const found = getCase(id);
  if (!found) return null;
  const now = stamp();
  const row = {
    ...found,
    id: `c${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: `${found.name}（副本）`,
    status: "draft",
    publishedAt: "",
    visible: false,
    createdAt: now,
    updatedAt: now,
    bin: false,
    aiTag: "",
    categories: [...(found.categories || [])],
    tags: [...(found.tags || [])],
  };
  cases = [row, ...cases];
  emit();
  return row;
}

export function moveCases(ids, bin) {
  const picked = new Set(ids);
  const now = stamp();
  cases = cases.map((item) => (picked.has(item.id) ? { ...item, bin, updatedAt: now } : item));
  emit();
}

export function publishCases(ids, status) {
  const picked = new Set(ids);
  const now = stamp();
  cases = cases.map((item) => {
    if (!picked.has(item.id)) return item;
    if (status === "published") {
      return { ...item, status, visible: true, publishedAt: item.publishedAt || now, updatedAt: now };
    }
    return { ...item, status: "draft", visible: false, updatedAt: now };
  });
  emit();
}

export function createCaseTraceId() {
  return `case_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function trackCaseAiEvent(eventName, payload = {}) {
  try {
    const raw = localStorage.getItem(TELEMETRY_KEY);
    const list = raw ? JSON.parse(raw) : [];
    const entry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      event: eventName,
      at: stamp(),
      ...payload,
    };
    const next = [entry, ...(Array.isArray(list) ? list : [])].slice(0, 60);
    localStorage.setItem(TELEMETRY_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("case-ai-telemetry-update", { detail: entry }));
  } catch {
    /* ignore */
  }
}

export function readCaseAiTelemetry() {
  try {
    const raw = localStorage.getItem(TELEMETRY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * 数字门户「产品管理」演示态持久化存储 + 网站画像档案（现网 6 项） + 神策埋点记录
 * 打通「产品列表 / 产品编辑页」与「5176 AI Ready 产品详情页信息不足」联动。
 */

const STORAGE_KEY = "growth-portal-products-v2";
const TELEMETRY_KEY = "growth-pdp-telemetry-v1";

function svgDataUri(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

/** 内置工业品示意原图（不会裂图，便于演示“强制保留原正文所有 <img> 与优化说明”） */
export const SAMPLE_PRODUCT_IMAGES = {
  hexBoltPhoto: svgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" width="560" height="280" viewBox="0 0 560 280">
      <rect width="560" height="280" fill="#f1f5f9"/>
      <rect x="20" y="20" width="520" height="240" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(86,86)">
        <polygon points="36,12 72,32 72,74 36,94 0,74 0,32" fill="#64748b" stroke="#334155" stroke-width="2.5"/>
        <polygon points="36,24 60,38 60,68 36,82 12,68 12,38" fill="#94a3b8"/>
        <rect x="72" y="36" width="236" height="34" rx="4" fill="#94a3b8" stroke="#334155" stroke-width="2"/>
        <path d="M128 36v34M144 36v34M160 36v34M176 36v34M192 36v34M208 36v34M224 36v34M240 36v34M256 36v34M272 36v34M288 36v34" stroke="#475569" stroke-width="2"/>
        <line x1="72" y1="96" x2="308" y2="96" stroke="#2563eb" stroke-width="1.5" stroke-dasharray="4 3"/>
        <text x="190" y="114" text-anchor="middle" font-size="13" fill="#1e40af" font-family="sans-serif">L = 30 mm / M8 外六角全牙结构示意</text>
      </g>
      <text x="38" y="48" font-size="14" font-weight="600" fill="#0f172a" font-family="sans-serif">六角螺栓 M8×30 · 实物结构图</text>
      <text x="38" y="68" font-size="12" fill="#64748b" font-family="sans-serif">原有正文配图（AI 优化时须强制保留）</text>
    </svg>
  `),
  anchorBoltPhoto: svgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" width="560" height="260" viewBox="0 0 560 260">
      <rect width="560" height="260" fill="#f1f5f9"/>
      <rect x="20" y="20" width="520" height="220" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(76,84)">
        <rect x="0" y="26" width="38" height="44" rx="3" fill="#475569"/>
        <rect x="38" y="34" width="130" height="28" fill="#94a3b8" stroke="#334155" stroke-width="2"/>
        <rect x="168" y="26" width="142" height="44" rx="4" fill="#cbd5e1" stroke="#334155" stroke-width="2"/>
        <polygon points="310,26 362,38 362,58 310,70" fill="#64748b" stroke="#334155" stroke-width="2"/>
        <line x1="210" y1="26" x2="210" y2="70" stroke="#475569" stroke-width="1.5" stroke-dasharray="3 3"/>
        <line x1="260" y1="26" x2="260" y2="70" stroke="#475569" stroke-width="1.5" stroke-dasharray="3 3"/>
      </g>
      <text x="38" y="48" font-size="14" font-weight="600" fill="#0f172a" font-family="sans-serif">膨胀螺栓 M10×80 · 套管胀紧剖面图</text>
      <text x="38" y="68" font-size="12" fill="#64748b" font-family="sans-serif">原有正文配图（含锥母与防转套管结构）</text>
    </svg>
  `),
  flangeNutPhoto: svgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" width="560" height="250" viewBox="0 0 560 250">
      <rect width="560" height="250" fill="#f1f5f9"/>
      <rect x="20" y="20" width="520" height="210" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(185,68)">
        <ellipse cx="95" cy="96" rx="90" ry="26" fill="#cbd5e1" stroke="#334155" stroke-width="2"/>
        <polygon points="95,12 152,38 152,82 95,108 38,82 38,38" fill="#94a3b8" stroke="#334155" stroke-width="2"/>
        <ellipse cx="95" cy="58" rx="28" ry="18" fill="#f8fafc" stroke="#334155" stroke-width="2"/>
      </g>
      <text x="38" y="48" font-size="14" font-weight="600" fill="#0f172a" font-family="sans-serif">法兰螺母 M12 · 齿面防松法兰结构图</text>
      <text x="38" y="68" font-size="12" fill="#64748b" font-family="sans-serif">原有正文配图（M12 带垫法兰防松面）</text>
    </svg>
  `),
  mixerPhoto: svgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" width="560" height="260" viewBox="0 0 560 260">
      <rect width="560" height="260" fill="#f1f5f9"/>
      <rect x="20" y="20" width="520" height="220" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
      <g transform="translate(120,66)">
        <rect x="0" y="24" width="120" height="106" rx="8" fill="#dbeafe" stroke="#2563eb" stroke-width="2"/>
        <polygon points="10,130 110,130 82,162 38,162" fill="#93c5fd" stroke="#2563eb" stroke-width="2"/>
        <rect x="150" y="42" width="160" height="84" rx="6" fill="#e2e8f0" stroke="#475569" stroke-width="2"/>
        <line x1="120" y1="78" x2="150" y2="78" stroke="#2563eb" stroke-width="3"/>
        <text x="60" y="82" text-anchor="middle" font-size="13" font-weight="600" fill="#1e3a8a" font-family="sans-serif">称重搅拌筒</text>
        <text x="230" y="88" text-anchor="middle" font-size="13" font-weight="600" fill="#334155" font-family="sans-serif">8 通道配料控制柜</text>
      </g>
      <text x="38" y="48" font-size="14" font-weight="600" fill="#0f172a" font-family="sans-serif">多通道称重搅拌器 · 主机与控制柜示意图</text>
      <text x="38" y="66" font-size="12" fill="#64748b" font-family="sans-serif">原有正文配图（称重传感器 + 暂存筒体）</text>
    </svg>
  `),
};

/** 现网网站画像档案（精准对齐 PRD 的 6 个已支持模块） */
export const SITE_PROFILE_ARCHIVE = {
  siteName: "越通紧固件官网",
  domain: "cndemo.xuoumaill.cn",
  updatedAt: "2026-11-26 14:20",
  fields: [
    {
      key: "companyInfo",
      label: "公司信息",
      value: "河北越通紧固件制造有限公司，位于河北省邯郸市永年区，20 年紧固件制造经验，年产能 5 万吨，自有冷镦、热锻、表面处理及盐雾检测车间。",
    },
    {
      key: "certificates",
      label: "资质证书",
      value: "通过 ISO 9001:2015 质量管理体系认证、CE 工业紧固件符合性认证、出厂批次附带材质化验单与力学性能检测报告。",
    },
    {
      key: "brand",
      label: "品牌",
      value: "对外统一品牌名「越通紧固件」，专注工业级高强度紧固件研发与稳定批供，杜绝泛化口号表述。",
    },
    {
      key: "mainBusiness",
      label: "主营业务",
      value: "主营外六角螺栓、膨胀螺栓、高强度法兰螺母、地脚螺栓、不锈钢平弹垫圈，支持国标（GB）、德标（DIN）、美标（ANSI）及来图非标定制。",
    },
    {
      key: "advantages",
      label: "产品与服务优势",
      value: "常规 M6–M30 规格常备现货，支持按批次激光溯源打标、达克罗/热镀锌/发黑等多种表面防腐处理，可配合工程项目分批直发工地。",
    },
    {
      key: "cases",
      label: "真实客户案例",
      value: "华北某大型钢结构工程集团：累计配套供货 8.8 级外六角及膨胀锚栓 420 吨；华东某自动化设备成套厂：长期年度集采法兰防松螺母与不锈钢垫圈，批次抽检合格率 99.7%。",
    },
  ],
};

function nowDateTime() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return {
    date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`,
    time: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`,
  };
}

const MIXER_HTML = `
<section class="pdp-section">
  <h2>产品概述</h2>
  <p>搅拌器将种类不同的饲料按照设定的重量比例进行搅拌称重，最多可配备 8 种饲料，配料称重搅拌完成后，再由料线输送到食槽中，所有数据都通过生产计算机输入和读取。</p>
  <figure style="margin:14px 0;">
    <img src="${SAMPLE_PRODUCT_IMAGES.mixerPhoto}" alt="img_01.jpg" style="max-width:100%;border-radius:6px;border:1px solid #e2e8f0;display:block;" />
    <figcaption style="font-size:12px;color:#64748b;margin-top:6px;">主机外观</figcaption>
  </figure>
</section>
<section class="pdp-section">
  <h2>产品规格参数</h2>
  <table>
    <thead>
      <tr><th>参数项</th><th>规格说明</th></tr>
    </thead>
    <tbody>
      <tr><td>通道数量</td><td>最多 8 种饲料通道</td></tr>
      <tr><td>称重系统</td><td>搅拌筒体配备称重传感器</td></tr>
      <tr><td>暂存监测</td><td>可配空料感应或称重传感器</td></tr>
    </tbody>
  </table>
</section>
`.trim();

const BOLT_0_HTML = `
<section class="pdp-section">
  <h2>产品介绍</h2>
  <p>六角螺栓 M8×30，品质可靠，广泛应用于各行业机械连接与钢结构装配，工艺成熟，按说明书使用即可，定期维护注意安全。</p>
  <figure style="margin:14px 0;">
    <img src="${SAMPLE_PRODUCT_IMAGES.hexBoltPhoto}" alt="" style="max-width:100%;border-radius:6px;border:1px solid #e2e8f0;display:block;" />
  </figure>
</section>
<section class="pdp-section">
  <h2>包装与物流</h2>
  <p>标准瓦楞纸箱封装，每箱 1000 件，托盘缠膜防潮发货；华北、华东常规订单款到 3 个工作日内直发。</p>
</section>
`.trim();

const BOLT_1_HTML = `
<section class="pdp-section">
  <h2>产品规格参数</h2>
  <table>
    <thead>
      <tr><th>参数项</th><th>规格指标</th></tr>
    </thead>
    <tbody>
      <tr><td>公称直径</td><td>M10（10 mm）</td></tr>
      <tr><td>锚栓全长</td><td>80 mm</td></tr>
      <tr><td>推荐钻孔直径</td><td>12 mm（混凝土基体 C25 及以上）</td></tr>
      <tr><td>材质与表面处理</td><td>Q235 碳钢 / 环保蓝白镀锌（盐雾 ≥ 48h）</td></tr>
    </tbody>
  </table>
  <figure style="margin:14px 0;">
    <img src="${SAMPLE_PRODUCT_IMAGES.anchorBoltPhoto}" alt="image" style="max-width:100%;border-radius:6px;border:1px solid #e2e8f0;display:block;" />
  </figure>
</section>
<section class="pdp-section">
  <h2>产品介绍</h2>
  <p>膨胀螺栓 M10×80 品质可靠，技术先进，按说明书安装并注意安全，适合各类墙体和设备固定。</p>
</section>
<section class="pdp-section">
  <h2>包装与物流</h2>
  <p>内盒 100 套/盒、外箱 500 套/箱，全国物流汽运直达，现货规格 48 小时内发出。</p>
</section>
`.trim();

const NUT_0_HTML = `
<section class="pdp-section">
  <h2>产品规格参数</h2>
  <table>
    <thead>
      <tr><th>参数项</th><th>规格说明</th></tr>
    </thead>
    <tbody>
      <tr><td>公称规格</td><td></td></tr>
      <tr><td>法兰外径</td><td></td></tr>
    </tbody>
  </table>
  <figure style="margin:14px 0;">
    <img src="${SAMPLE_PRODUCT_IMAGES.flangeNutPhoto}" alt="法兰螺母M12实拍" style="max-width:100%;border-radius:6px;border:1px solid #e2e8f0;display:block;" />
    <figcaption style="font-size:12px;color:#64748b;margin-top:6px;">法兰螺母 M12 防松齿面实拍</figcaption>
  </figure>
</section>
<section class="pdp-section">
  <h2>包装与物流</h2>
  <p>防潮编织袋或 25kg 标准纸箱包装，支持汽运与整托发运。</p>
</section>
`.trim();

export const SEED_PRODUCTS = [
  {
    id: "bolt-0",
    name: "六角螺栓 M8×30",
    code: "YT-HB-M830",
    category: "紧固件 > 螺栓",
    industry: "紧固件",
    publishedAt: "2026-11-24",
    publishTime: "2026-11-24 10:15:00",
    views: 128,
    visible: true,
    thumb: "bolt",
    bin: "list",
    summary: "越通紧固件六角螺栓 M8×30，品质可靠，用途广泛。",
    contentHtml: BOLT_0_HTML,
    aiOptimized: false,
  },
  {
    id: "bolt-1",
    name: "膨胀螺栓 M10×80",
    code: "YT-AB-M1080",
    category: "紧固件 > 螺栓",
    industry: "紧固件",
    publishedAt: "2026-11-23",
    publishTime: "2026-11-23 16:40:00",
    views: 96,
    visible: true,
    thumb: "bolt",
    bin: "list",
    summary: "膨胀螺栓 M10×80，Q235 碳钢镀锌，适用于建筑幕墙与设备基座锚固。",
    contentHtml: BOLT_1_HTML,
    aiOptimized: false,
  },
  {
    id: "nut-0",
    name: "法兰螺母 M12",
    code: "YT-FN-M12",
    category: "紧固件 > 螺母",
    industry: "紧固件",
    publishedAt: "2026-11-22",
    publishTime: "2026-11-22 11:20:00",
    views: 74,
    visible: true,
    thumb: "nut",
    bin: "list",
    summary: "",
    contentHtml: NUT_0_HTML,
    aiOptimized: false,
  },
  {
    id: "p1",
    name: "搅拌器",
    code: "SL-MIX-800",
    category: "产品中心 > 饲料机械",
    industry: "饲料加工机械",
    publishedAt: "2026-11-20",
    publishTime: "2026-11-20 17:03:05",
    views: 32,
    visible: true,
    thumb: "photo",
    bin: "list",
    summary: "多通道自动称重饲料搅拌器，支持最多 8 种原料精准配料与计算机联动控制。",
    contentHtml: MIXER_HTML,
    aiOptimized: false,
  },
  {
    id: "p2",
    name: "TM900 ProgressiveTraction® 农机轮胎",
    code: "TM900",
    category: "产品中心 > 农机轮胎",
    industry: "轮胎制造",
    publishedAt: "2026-11-12",
    publishTime: "2026-11-12 09:18:00",
    views: 0,
    visible: true,
    thumb: "broken",
    bin: "list",
    summary: "",
    contentHtml: "",
    aiOptimized: false,
  },
  {
    id: "p3",
    name: "TM1000 High Power",
    code: "TM1000",
    category: "产品中心 > 农机轮胎",
    industry: "轮胎制造",
    publishedAt: "2026-11-12",
    publishTime: "2026-11-12 09:20:00",
    views: 0,
    visible: true,
    thumb: "broken",
    bin: "list",
    summary: "",
    contentHtml: "",
    aiOptimized: false,
  },
  {
    id: "p5",
    name: "蓝色卡通防摔手机壳 | 防水防油污 屏幕保护",
    code: "PC-BLUE-01",
    category: "产品中心",
    industry: "消费电子配件",
    publishedAt: "2026-11-10",
    publishTime: "2026-11-10 15:06:00",
    views: 4,
    visible: true,
    thumb: "phone",
    bin: "list",
    summary: "",
    contentHtml: "",
    aiOptimized: false,
  },
];

let cache = readStored();
const listeners = new Set();

function clone(list) {
  return JSON.parse(JSON.stringify(list));
}

function readStored() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return clone(SEED_PRODUCTS);
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.length) return clone(SEED_PRODUCTS);
    return parsed;
  } catch {
    return clone(SEED_PRODUCTS);
  }
}

function commit(next) {
  cache = next;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {
    /* ignore storage quota */
  }
  const snap = clone(cache);
  listeners.forEach((fn) => fn(snap));
}

export function getProducts() {
  return clone(cache);
}

export function getProductById(id) {
  const found = cache.find((item) => item.id === id);
  return found ? clone(found) : null;
}

export function subscribeProducts(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function toEditorProduct(row) {
  if (!row) {
    return {
      bizId: "",
      title: "",
      categoryName: "",
      industry: "",
      sku: "",
      model: "",
      weight: "",
      volume: "",
      delivery: "",
      summary: "",
      contentHtml: "",
      publishTime: nowDateTime().time,
      aiOptimized: false,
    };
  }
  return {
    bizId: row.id,
    title: row.name,
    categoryName: row.category || "",
    industry: row.industry || "",
    sku: row.code || "",
    model: row.model || "",
    weight: row.weight || "",
    volume: row.volume || "",
    delivery: row.delivery || "",
    summary: row.summary || "",
    contentHtml: row.contentHtml || "",
    publishTime: row.publishTime || nowDateTime().time,
    aiOptimized: Boolean(row.aiOptimized),
  };
}

const OPTIMIZE_MS = 6000;
const optimizeTimers = new Map();

/** 富文本详情的可见字数（去掉标签和空白） */
export function detailRichTextLength(html) {
  const text = String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, "");
  return [...text].length;
}

function assistantDetailHtml(name, industry) {
  const title = String(name || "该产品").trim() || "该产品";
  const field = String(industry || "所在行业").trim() || "所在行业";
  return `
<section class="pdp-section">
  <h2>产品介绍</h2>
  <p>${title}面向${field}的采购与使用场景。以下正文由 AI 运营助手按产品标题和行业规范生成，用来补足原先过短的详情，方便搜索引擎理解这款产品是什么、用在哪里、怎么安装。</p>
</section>
<section class="pdp-section">
  <h2>规格与品质</h2>
  <p>规格、材质、表面处理和执行标准按标题中的型号整理。出厂前按行业常规做尺寸、外观和防护抽检，关键尺寸允许偏差符合该品类通行公差。包装按销售单位计数，外箱标明型号、数量和批次，便于入库和复检。</p>
</section>
<section class="pdp-section">
  <h2>适用场景</h2>
  <p>可用于设备固定、产线装配、维修更换和工程项目备件。选型时按载荷、基体材质和工作环境确认规格；潮湿或户外环境优先选用已做防腐蚀处理的表面。批量采购可按常用规格备库，非常规尺寸按订单安排。</p>
</section>
<section class="pdp-section">
  <h2>交付与售后</h2>
  <p>现货规格按订单顺序发出，随货提供规格标签。安装前核对孔径、扭矩和配套零件，避免过拧造成滑牙或涂层破损。质保期内因材质或制造缺陷导致的问题，可按批次更换。检测报告、图纸或定制规格可在发布后继续补充到本页。</p>
</section>
`.trim();
}

function clearOptimizeTimer(id) {
  const timer = optimizeTimers.get(id);
  if (!timer) return;
  clearTimeout(timer);
  optimizeTimers.delete(id);
}

/** 发布保存产品（产品详情后台仅有发布态，点击「发布」才写入） */
export function publishProductRecord(editorProduct, { aiOptimized = false, aiTag = "", contentThin = false } = {}) {
  const { date, time } = nowDateTime();
  const id = editorProduct.bizId || `prod-${Date.now()}`;
  clearOptimizeTimer(id);
  const prev = cache.find((item) => item.id === id) || null;
  const exists = Boolean(prev);
  const record = {
    id,
    name: (editorProduct.title || "").trim() || "未命名产品",
    code: editorProduct.sku || "",
    category: editorProduct.categoryName || "产品中心",
    industry: editorProduct.industry || "",
    model: editorProduct.model || "",
    weight: editorProduct.weight || "",
    volume: editorProduct.volume || "",
    delivery: editorProduct.delivery || "",
    publishedAt: date,
    publishTime: time,
    views: exists ? prev.views : 0,
    visible: exists ? prev.visible : true,
    thumb: editorProduct.thumb || (exists ? prev.thumb : "photo"),
    bin: "list",
    summary: editorProduct.summary || "",
    contentHtml: editorProduct.contentHtml || "",
    aiOptimized: aiOptimized || Boolean(editorProduct.aiOptimized),
    aiTag: aiTag || editorProduct.aiTag || prev?.aiTag || "",
    contentThin: Boolean(contentThin),
    optimizing: false,
  };
  const next = exists
    ? cache.map((item) => (item.id === id ? record : item))
    : [record, ...cache];
  commit(next);
  return clone(record);
}

function queueAssistOptimize(id, editorProduct) {
  clearOptimizeTimer(id);
  const timer = setTimeout(() => {
    optimizeTimers.delete(id);
    const current = cache.find((item) => item.id === id);
    if (!current?.optimizing) return;
    const name = editorProduct.title || current.name;
    const html = assistantDetailHtml(name, editorProduct.industry || current.industry);
    publishProductRecord(
      {
        ...editorProduct,
        bizId: id,
        title: name,
        categoryName: editorProduct.categoryName || current.category,
        industry: editorProduct.industry || current.industry,
        summary: `${String(name).trim()}已按产品标题和行业规范完成详情优化，补充规格、场景与售后说明。`,
        contentHtml: html,
        aiOptimized: true,
      },
      { aiOptimized: true, contentThin: false },
    );
  }, OPTIMIZE_MS);
  optimizeTimers.set(id, timer);
}

/** 发布拦截后的一键优化：先离开编辑页，由 AI 运营助手在列表后台生成并发布 */
export function startProductAssistOptimize(editorProduct) {
  const id = editorProduct.bizId || `prod-${Date.now()}`;
  const prev = cache.find((item) => item.id === id) || null;
  const { date, time } = nowDateTime();
  const record = {
    id,
    name: (editorProduct.title || "").trim() || "未命名产品",
    code: editorProduct.sku || prev?.code || "",
    category: editorProduct.categoryName || prev?.category || "产品中心",
    industry: editorProduct.industry || prev?.industry || "",
    model: editorProduct.model || prev?.model || "",
    weight: editorProduct.weight || prev?.weight || "",
    volume: editorProduct.volume || prev?.volume || "",
    delivery: editorProduct.delivery || prev?.delivery || "",
    publishedAt: prev?.publishedAt || date,
    publishTime: prev?.publishTime || time,
    views: prev?.views || 0,
    visible: prev ? prev.visible !== false : true,
    thumb: prev?.thumb || "bolt",
    bin: "list",
    summary: editorProduct.summary || prev?.summary || "",
    contentHtml: editorProduct.contentHtml || "",
    aiOptimized: false,
    contentThin: false,
    optimizing: true,
  };
  const next = prev
    ? cache.map((item) => (item.id === id ? record : item))
    : [record, ...cache];
  commit(next);
  queueAssistOptimize(id, { ...editorProduct, bizId: id, title: record.name });
  return clone(record);
}

function resumeAssistOptimize() {
  cache.filter((item) => item.optimizing).forEach((item) => {
    queueAssistOptimize(item.id, toEditorProduct(item));
  });
}

export function updateProductList(updater) {
  const next = updater(clone(cache));
  commit(next);
}

/** 轻量神策埋点收集器（对应 PRD 第六章 8 个事件，供验收弹窗实时查看） */
export function createTraceId() {
  return `pdp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function trackPdpEvent(eventName, props = {}) {
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    event: eventName,
    ts: new Date().toLocaleTimeString("zh-CN", { hour12: false }),
    props,
  };
  try {
    const raw = sessionStorage.getItem(TELEMETRY_KEY);
    const list = raw ? JSON.parse(raw) : [];
    const next = [entry, ...list].slice(0, 40);
    sessionStorage.setItem(TELEMETRY_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent("pdp-telemetry-update", { detail: entry }));
  return entry;
}

export function readPdpTelemetry() {
  try {
    const raw = sessionStorage.getItem(TELEMETRY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

resumeAssistOptimize();

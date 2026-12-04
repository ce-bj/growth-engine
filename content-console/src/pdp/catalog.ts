/**
 * 内容中心 · 产品详情同源产品目录、网站画像 6 项、内容草稿箱与埋点工具
 * 与 demo-project/src/productStore.js 保持演示数据、ID、SVG 原图与画像字段完全对齐，
 * 并通过 5176 宿主桥接实现与 5174 产品管理、AI Ready 的跨端口实时同步。
 */

export interface ProductRecord {
  id: string
  name: string
  code: string
  category: string
  industry: string
  publishedAt: string
  publishTime: string
  views: number
  visible: boolean
  thumb: string
  summary: string
  contentHtml: string
  aiOptimized: boolean
  contentThin?: boolean
}

export interface SiteProfileField {
  key: string
  label: string
  value: string
  enabled?: boolean
}

export interface AiReadyModuleItem {
  id: string
  name: string
  status: 'pass' | 'done' | 'missing'
  tag?: string
  exists?: boolean
  comment?: string
  suggestion?: string
  sensitive?: boolean
}

export interface AiReadyContextPayload {
  source?: string
  productId?: string
  productName?: string
  industry?: string
  category?: string
  short?: boolean
  basis?: string
  modules?: AiReadyModuleItem[]
  supplied?: Record<string, { text?: string; fileName?: string }>
  note?: string
  traceHint?: string
  payloadError?: boolean
}

export interface StrategyContextPayload {
  focusKey?: string
  todoId?: string
  from?: string
  title?: string
  targetUrl?: string
  note?: string
  highlights?: Array<{ tag: string; label: string; before: string; after: string }>
}

export interface DraftVersion {
  id: string
  label: string
  summary: string
  html: string
  note: string
  createdAt: string
}

export interface CanvasChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  meta?: string
  versionId?: string
  versionLabel?: string
  ts: string
}

export interface PdpContentDraft {
  draftId: string
  mode: 'optimize' | 'create'
  source: 'content_center' | 'ai_ready_optimize' | 'strategy_handoff' | 'todo_fix'
  productId: string
  productName: string
  categoryName: string
  industry: string
  originalSummary: string
  originalHtml: string
  summary: string
  contentHtml: string
  extraText: string
  uploadedFileName: string
  uploadedText: string
  keywords: string
  strategy: 'honest_placeholder' | 'general_draft'
  enableWebSearch: boolean
  aiReadyContext: AiReadyContextPayload | null
  strategyContext: StrategyContextPayload | null
  versions: DraftVersion[]
  activeVersionId: string
  versionAligned: boolean
  manualEdited: boolean
  refineRounds: number
  placeholderCount: number
  messages: CanvasChatMessage[]
  updatedAt: string
  autoGenerate?: boolean
  initialPrompt?: string
}

const CATALOG_KEY = 'growth-content-center-products-v1'
const DRAFTS_KEY = 'growth-content-center-drafts-v1'
const TELEMETRY_KEY = 'growth-content-center-telemetry-v1'

function svgDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`
}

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
}

/** 现网网站画像档案（严格对应 PRD 6 项） */
export const SITE_PROFILE_ARCHIVE: {
  siteName: string
  domain: string
  updatedAt: string
  fields: SiteProfileField[]
} = {
  siteName: '越通紧固件官网',
  domain: 'cndemo.xuoumaill.cn',
  updatedAt: '2026-11-26 14:20',
  fields: [
    {
      key: 'companyInfo',
      label: '公司信息',
      value:
        '河北越通紧固件制造有限公司，位于河北省邯郸市永年区，20 年紧固件制造经验，年产能 5 万吨，自有冷镦、热锻、表面处理及盐雾检测车间。',
    },
    {
      key: 'certificates',
      label: '资质证书',
      value:
        '通过 ISO 9001:2015 质量管理体系认证、CE 工业紧固件符合性认证、出厂批次附带材质化验单与力学性能检测报告。',
    },
    {
      key: 'brand',
      label: '品牌',
      value:
        '对外统一品牌名「越通紧固件」，专注工业级高强度紧固件研发与稳定批供，杜绝泛化口号表述。',
    },
    {
      key: 'mainBusiness',
      label: '主营业务',
      value:
        '主营外六角螺栓、膨胀螺栓、高强度法兰螺母、地脚螺栓、不锈钢平弹垫圈，支持国标（GB）、德标（DIN）、美标（ANSI）及来图非标定制。',
    },
    {
      key: 'advantages',
      label: '产品与服务优势',
      value:
        '常规 M6–M30 规格常备现货，支持按批次激光溯源打标、达克罗/热镀锌/发黑等多种表面防腐处理，可配合工程项目分批直发工地。',
    },
    {
      key: 'cases',
      label: '真实客户案例',
      value:
        '华北某大型钢结构工程集团：累计配套供货 8.8 级外六角及膨胀锚栓 420 吨；华东某自动化设备成套厂：长期年度集采法兰防松螺母与不锈钢垫圈，批次抽检合格率 99.7%。',
    },
  ],
}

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
`.trim()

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
`.trim()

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
`.trim()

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
`.trim()

export const SEED_PRODUCTS: ProductRecord[] = [
  {
    id: 'bolt-0',
    name: '六角螺栓 M8×30',
    code: 'YT-HB-M830',
    category: '紧固件 > 螺栓',
    industry: '紧固件',
    publishedAt: '2026-11-24',
    publishTime: '2026-11-24 10:15:00',
    views: 128,
    visible: true,
    thumb: 'bolt',
    summary: '越通紧固件六角螺栓 M8×30，品质可靠，用途广泛。',
    contentHtml: BOLT_0_HTML,
    aiOptimized: false,
    contentThin: true,
  },
  {
    id: 'bolt-1',
    name: '膨胀螺栓 M10×80',
    code: 'YT-AB-M1080',
    category: '紧固件 > 螺栓',
    industry: '紧固件',
    publishedAt: '2026-11-23',
    publishTime: '2026-11-23 16:40:00',
    views: 96,
    visible: true,
    thumb: 'bolt',
    summary: '膨胀螺栓 M10×80，Q235 碳钢镀锌，适用于建筑幕墙与设备基座锚固。',
    contentHtml: BOLT_1_HTML,
    aiOptimized: false,
  },
  {
    id: 'nut-0',
    name: '法兰螺母 M12',
    code: 'YT-FN-M12',
    category: '紧固件 > 螺母',
    industry: '紧固件',
    publishedAt: '2026-11-22',
    publishTime: '2026-11-22 11:20:00',
    views: 74,
    visible: true,
    thumb: 'nut',
    summary: '',
    contentHtml: NUT_0_HTML,
    aiOptimized: false,
    contentThin: true,
  },
  {
    id: 'p1',
    name: '搅拌器',
    code: 'SL-MIX-800',
    category: '产品中心 > 饲料机械',
    industry: '饲料加工机械',
    publishedAt: '2026-11-20',
    publishTime: '2026-11-20 17:03:05',
    views: 32,
    visible: true,
    thumb: 'photo',
    summary: '多通道自动称重饲料搅拌器，支持最多 8 种原料精准配料与计算机联动控制。',
    contentHtml: MIXER_HTML,
    aiOptimized: false,
  },
  {
    id: 'p2',
    name: 'TM900 ProgressiveTraction® 农机轮胎',
    code: 'TM900',
    category: '产品中心 > 农机轮胎',
    industry: '轮胎制造',
    publishedAt: '2026-11-12',
    publishTime: '2026-11-12 09:18:00',
    views: 0,
    visible: true,
    thumb: 'broken',
    summary: '',
    contentHtml: '',
    aiOptimized: false,
    contentThin: true,
  },
]

export function readCatalogProducts(): ProductRecord[] {
  try {
    const raw = window.localStorage.getItem(CATALOG_KEY)
    if (!raw) return structuredClone(SEED_PRODUCTS)
    const parsed = JSON.parse(raw) as ProductRecord[]
    if (!Array.isArray(parsed) || parsed.length === 0) return structuredClone(SEED_PRODUCTS)
    return parsed
  } catch {
    return structuredClone(SEED_PRODUCTS)
  }
}

export function writeCatalogProducts(products: ProductRecord[]): void {
  try {
    window.localStorage.setItem(CATALOG_KEY, JSON.stringify(products))
  } catch {
    /* ignore */
  }
}

export function readContentDrafts(): PdpContentDraft[] {
  try {
    const raw = window.localStorage.getItem(DRAFTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as PdpContentDraft[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function writeContentDrafts(drafts: PdpContentDraft[]): void {
  try {
    window.localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts.slice(0, 20)))
  } catch {
    /* ignore */
  }
}

export function createTraceId(): string {
  return `pdp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export interface TelemetryEntry {
  id: string
  event: string
  ts: string
  props: Record<string, unknown>
}

export function trackPdpEvent(eventName: string, props: Record<string, unknown> = {}): TelemetryEntry {
  const entry: TelemetryEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    event: eventName,
    ts: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
    props,
  }
  try {
    const raw = sessionStorage.getItem(TELEMETRY_KEY)
    const list = raw ? (JSON.parse(raw) as TelemetryEntry[]) : []
    sessionStorage.setItem(TELEMETRY_KEY, JSON.stringify([entry, ...list].slice(0, 40)))
  } catch {
    /* ignore */
  }
  return entry
}

export function readPdpTelemetry(): TelemetryEntry[] {
  try {
    const raw = sessionStorage.getItem(TELEMETRY_KEY)
    return raw ? (JSON.parse(raw) as TelemetryEntry[]) : []
  } catch {
    return []
  }
}

export function detailRichTextLength(html: string): number {
  const text = String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, '')
  return [...text].length
}

export function formatNowTime(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

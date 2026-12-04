/**
 * 内容中心大对话框意图识别与周期发布计划解析器
 * 一期聚焦两个完整真闭环：
 * 1. 产品详情优化 / 生成（命中已有产品 → 优化态；未命中已有产品 → 新建态）
 * 2. 创建周期发布计划（解析自然语言为结构化计划确认卡，可一键创建或进完整表单细配）
 */
import type { ProductRecord } from './catalog'
import { TODAY } from '../data'

export interface ParsedPublishPlan {
  title: string
  topics: string[]
  kws: string[]
  app: string
  col: string
  freqText: string
  countText: string
  start: string
  mode: 'review' | 'publish'
  imgOn: boolean
  note: string
  sourcePrompt: string
}

export type ComposerIntent =
  | {
      kind: 'product_detail'
      mode: 'optimize' | 'create'
      product: ProductRecord | null
      productName: string
      extraPrompt: string
    }
  | {
      kind: 'publish_plan'
      plan: ParsedPublishPlan
    }

const PLAN_TRIGGERS = /周期|发布计划|定时发布|每周|每天|每月|定期|持续发|自动发|专栏计划|排期|发\s*\d+\s*篇/

export function isPeriodicPlanIntent(text: string, forcedMode?: 'auto' | 'pdp' | 'plan'): boolean {
  if (forcedMode === 'plan') return true
  if (forcedMode === 'pdp') return false
  return PLAN_TRIGGERS.test(text)
}

export function matchProductFromPrompt(text: string, products: ProductRecord[]): ProductRecord | null {
  const normalized = text.toLowerCase().replace(/\s+/g, '')
  for (const p of products) {
    const pName = p.name.toLowerCase().replace(/\s+/g, '')
    const pCode = p.code.toLowerCase().replace(/\s+/g, '')
    if (pName && normalized.includes(pName)) return p
    if (pCode && pCode.length >= 4 && normalized.includes(pCode)) return p
  }
  // 模糊匹配常用关键词（如 M8 / M10 / M12 / 膨胀螺栓 / 六角螺栓 / 法兰螺母 / 搅拌器）
  for (const p of products) {
    const core = p.name.split(/[（(\s]/)[0]
    if (core.length >= 2 && text.includes(core)) return p
  }
  return null
}

function extractNewProductName(text: string): string {
  const quoted = text.match(/[「『“"]([^」』”"]{2,40})[」』”"]/)
  if (quoted?.[1]) return quoted[1].trim()

  const cleaned = text
    .replace(/^(请)?(帮我|给我|帮忙)?(写一份|生成一份|新建一个|新建|生成|写一个|写|优化一下|优化|改写|完善|补齐)?(新产品|产品)?/g, '')
    .replace(/(的)?(产品详情页|产品详情|详情页|详情内容|产品介绍|文案|正文).*$/g, '')
    .replace(/^[：:，,\s]+|[：:，,\s]+$/g, '')
    .trim()

  if (cleaned.length >= 2 && cleaned.length <= 42) return cleaned
  return '高强度不锈钢法兰螺栓 M10×40'
}

export function parsePublishPlanPrompt(text: string): ParsedPublishPlan {
  const raw = text.trim()

  // 频率
  let freqText = '每周'
  if (/每天|每日/.test(raw)) freqText = '每天'
  else if (/每月/.test(raw)) freqText = '每月'
  else if (/仅一次|一次性/.test(raw)) freqText = '仅一次'

  // 数量
  let countText = '2 篇'
  const cntMatch = raw.match(/(\d+)\s*篇/)
  if (cntMatch) {
    const n = Number(cntMatch[1])
    if (n <= 1) countText = '1 篇'
    else if (n === 2) countText = '2 篇'
    else if (n <= 4) countText = '3 篇'
    else countText = '5 篇'
  } else if (freqText === '每天') {
    countText = '1 篇'
  }

  // 推送应用 & 栏目
  let app = '常见问题'
  let col = '技术解读'
  if (/新闻|资讯|动态/.test(raw)) {
    app = '新闻资讯'
    col = '新闻资讯'
  } else if (/产品中心|产品管理|产品速递/.test(raw)) {
    app = '产品管理'
    col = '产品速递'
  } else if (/图册|案例|百科/.test(raw)) {
    app = '企业图册'
    col = '技术解读'
  } else if (/公司动态/.test(raw)) {
    app = '新闻资讯'
    col = '公司动态'
  }

  // 主题提取
  const topicCandidates = [
    '行业方案',
    '应用场景',
    '常见问题',
    '选型指南',
    '知识百科',
    '注意事项',
    '工作原理',
    '产品介绍',
    '行业动态',
    '行业案例',
  ]
  const topics = topicCandidates.filter((t) => raw.includes(t))
  if (/防松|防腐|选型|规格|公差/.test(raw) && !topics.includes('常见问题')) topics.push('常见问题')
  if (/散热|安装|维护/.test(raw) && !topics.includes('注意事项')) topics.push('注意事项')
  if (/应用|场景|方案/.test(raw) && !topics.includes('应用场景')) topics.push('应用场景')
  if (topics.length === 0) topics.push('常见问题', '应用场景')

  // 关键词提取
  const kws: string[] = []
  const knownKws = [
    '紧固件',
    '防松螺母',
    '防腐工艺',
    '膨胀螺栓',
    '外六角螺栓',
    '法兰螺母',
    '达克罗',
    '伺服驱动器',
    '散热设计',
    'CNC加工',
    '6061铝支架',
    '氧化膜厚',
    '图纸规范',
    '温度传感器',
    '选型',
  ]
  knownKws.forEach((k) => {
    if (raw.includes(k) && !kws.includes(k)) kws.push(k)
  })
  // 也从引号或“关于/围绕XXX”里抓关键词
  const aboutMatch = raw.match(/(?:围绕|关于|主题[是为]?|针对)([^，。,\n]{2,18})/)
  if (aboutMatch?.[1]) {
    const core = aboutMatch[1].replace(/(的)?(内容|文章|发布计划|计划|专题|指南).*$/, '').trim()
    if (core && !kws.includes(core)) kws.unshift(core)
  }
  if (kws.length === 0) {
    kws.push('高强度紧固件', '防松选型', '防腐处理')
  }

  const titleCore = kws.slice(0, 2).join('与')
  const title = raw.length <= 24 && !/帮我|创建|建立/.test(raw)
    ? raw
    : `${titleCore} · ${freqText}${countText}发布计划`

  const imgOn = /配图|带图|插图/.test(raw)
  const mode: 'review' | 'publish' = /直接发|自动发布|免审/.test(raw) ? 'publish' : 'review'

  return {
    title,
    topics: topics.slice(0, 4),
    kws: kws.slice(0, 5),
    app,
    col,
    freqText,
    countText,
    start: TODAY,
    mode,
    imgOn,
    note: `由内容中心对话解析生成：${raw}`,
    sourcePrompt: raw,
  }
}

export function resolveComposerIntent(params: {
  text: string
  selectedProduct: ProductRecord | null
  products: ProductRecord[]
  forcedMode: 'auto' | 'pdp' | 'plan'
}): ComposerIntent {
  const { text, selectedProduct, products, forcedMode } = params
  const trimmed = text.trim()

  if (!selectedProduct && isPeriodicPlanIntent(trimmed, forcedMode)) {
    return {
      kind: 'publish_plan',
      plan: parsePublishPlanPrompt(trimmed || '每周发 2 篇紧固件防松与防腐选型指南到常见问题'),
    }
  }

  if (selectedProduct) {
    return {
      kind: 'product_detail',
      mode: 'optimize',
      product: selectedProduct,
      productName: selectedProduct.name,
      extraPrompt: trimmed,
    }
  }

  const matched = matchProductFromPrompt(trimmed, products)
  if (matched && !/新建|新品/.test(trimmed)) {
    return {
      kind: 'product_detail',
      mode: 'optimize',
      product: matched,
      productName: matched.name,
      extraPrompt: trimmed,
    }
  }

  return {
    kind: 'product_detail',
    mode: 'create',
    product: null,
    productName: extractNewProductName(trimmed),
    extraPrompt: trimmed,
  }
}

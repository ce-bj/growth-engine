const STORAGE_KEY = 'growth-faq-app-v1'
const PASS_LINE = 20
const EXTRA_AT = 16
const EXTRA_COUNT = 5

export const FAQ_DIMENSIONS = ['产品参数与选型', '定制与服务流程', '交付与售后保障', '公司资质与实力', '行业合作案例']

export const FAQ_CATEGORIES = [
  { id: '1724995909930405888', name: '常见问题' },
  { id: '1724995909930405889', name: '产品选型' },
  { id: '1724995909930405890', name: '交付与售后' },
  { id: '1724995909930405891', name: '企业与资质' },
]

export function getFaqCategories() {
  return FAQ_CATEGORIES.map((item) => ({ ...item }))
}

export function resolveFaqCategory(categoryId) {
  return FAQ_CATEGORIES.find((item) => item.id === categoryId) || FAQ_CATEGORIES[0]
}

function nowText() {
  const date = new Date()
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

const SEED = [
  { id: 'm1', key: 'what', question: '你们是做什么的？', answer: '越通紧固件生产紧固件，已公开的产品包括六角螺栓 M8×30。', status: 'published', dimension: '产品参数与选型', categoryId: FAQ_CATEGORIES[0].id, category: FAQ_CATEGORIES[0].name, origin: 'manual', time: '2026-11-20 09:12:08' },
  { id: 'm2', key: 'city', question: '公司在哪个城市？', answer: '公司在河北省邯郸市永年区。', status: 'published', dimension: '公司资质与实力', categoryId: FAQ_CATEGORIES[0].id, category: FAQ_CATEGORIES[0].name, origin: 'manual', time: '2026-11-18 14:03:21' },
  { id: 'm3', key: 'phone', question: '联系电话是多少？', answer: '联系电话是 0310-88888888。', status: 'published', dimension: '公司资质与实力', categoryId: FAQ_CATEGORIES[0].id, category: FAQ_CATEGORIES[0].name, origin: 'manual', time: '2026-11-18 14:06:02' },
  { id: 'm4', key: 'cert', question: '有没有体系认证？', answer: '公司通过 ISO 9001 认证。', status: 'published', dimension: '公司资质与实力', categoryId: FAQ_CATEGORIES[0].id, category: FAQ_CATEGORIES[0].name, origin: 'manual', time: '2026-11-12 10:22:40' },
  { id: 'm5', key: 'brand', question: '品牌对外怎么称呼？', answer: '对外统一称为越通紧固件。', status: 'draft', dimension: '公司资质与实力', categoryId: FAQ_CATEGORIES[0].id, category: FAQ_CATEGORIES[0].name, origin: 'manual', time: '2026-11-26 16:40:11' },
  { id: 'm6', key: 'capacity', question: '年产能是多少？', answer: '年产能 5 万吨。', status: 'draft', dimension: '公司资质与实力', categoryId: FAQ_CATEGORIES[0].id, category: FAQ_CATEGORIES[0].name, origin: 'manual', time: '2026-11-26 16:41:02' },
]

const CANDIDATES = [
  { key: 'c1', dimension: '定制与服务流程', question: '供货前要确认哪些信息？', answer: '先确认产品规格、收货地和联系电话。目前公开的规格包括六角螺栓 M8×30，地址是河北省邯郸市永年区，电话是 0310-88888888。' },
  { key: 'c2', dimension: '交付与售后保障', question: '发货信息跟哪个地址走？', answer: '发货信息按河北省邯郸市永年区这个地址对接。' },
  { key: 'c3', dimension: '行业合作案例', question: '网站上能看到哪款产品？', answer: '网站已公开的产品包括六角螺栓 M8×30。' },
  { key: 'c4', dimension: '定制与服务流程', question: '规格以哪里公布的为准？', answer: '以网站已发布的产品规格为准，目前包括六角螺栓 M8×30。' },
  { key: 'c5', dimension: '交付与售后保障', question: '到货后先核对什么？', answer: '先核对是否为约定规格，例如六角螺栓 M8×30。' },
  { key: 'c6', dimension: '行业合作案例', question: '这款产品对应哪个品牌？', answer: '六角螺栓 M8×30 对应的品牌是越通紧固件。' },
  { key: 'c7', dimension: '定制与服务流程', question: '合作时公司名称写哪个？', answer: '对外统一写越通紧固件。' },
  { key: 'c8', dimension: '交付与售后保障', question: '质量依据是什么？', answer: '公司通过 ISO 9001 认证。' },
  { key: 'c9', dimension: '行业合作案例', question: '公开资料里的企业在哪里？', answer: '越通紧固件位于河北省邯郸市永年区。' },
  { key: 'c10', dimension: '定制与服务流程', question: '批量供货前先看什么能力？', answer: '先看已公开的年产能，年产能 5 万吨。' },
  { key: 'c11', dimension: '交付与售后保障', question: '交付能力怎么了解？', answer: '按已公开的年产能 5 万吨了解交付能力。' },
  { key: 'c12', dimension: '行业合作案例', question: '介绍合作方时能引用哪些实力？', answer: '可以引用通过 ISO 9001 认证、年产能 5 万吨。' },
  { key: 'c13', dimension: '产品参数与选型', question: '六角螺栓 M8×30 是哪家的产品？', answer: '是越通紧固件的产品。' },
  { key: 'c14', dimension: '产品参数与选型', question: '选型时先看哪一项？', answer: '先看已经公开的规格，例如六角螺栓 M8×30。' },
  { key: 'c15', dimension: '产品参数与选型', question: '产品和认证怎么一起看？', answer: '产品包括六角螺栓 M8×30，公司通过 ISO 9001 认证。' },
  { key: 'c16', dimension: '产品参数与选型', question: '选供应商时产能怎么参考？', answer: '已公开的年产能是 5 万吨。' },
  { key: 'c17', dimension: '公司资质与实力', question: '工厂地址是哪一条？', answer: '河北省邯郸市永年区。' },
  { key: 'c18', dimension: '公司资质与实力', question: '对外电话用哪一个？', answer: '对外电话是 0310-88888888。' },
  { key: 'c19', dimension: '公司资质与实力', question: '认证和产能分别是什么？', answer: '通过 ISO 9001 认证，年产能 5 万吨。' },
  { key: 'c20', dimension: '公司资质与实力', question: '品牌和地址怎么一起介绍？', answer: '越通紧固件，位于河北省邯郸市永年区。' },
  { key: 'c21', dimension: '定制与服务流程', question: '联系时先说哪个品牌？', answer: '先说越通紧固件。' },
  { key: 'c22', dimension: '交付与售后保障', question: '售后沟通用哪个电话？', answer: '用 0310-88888888。' },
  { key: 'c23', dimension: '行业合作案例', question: '现有产品资料能支撑哪类说明？', answer: '能说明越通紧固件已公开六角螺栓 M8×30，并通过 ISO 9001 认证。' },
  { key: 'c24', dimension: '产品参数与选型', question: '目前公开的螺栓规格是什么？', answer: '六角螺栓 M8×30。' },
  { key: 'c25', dimension: '公司资质与实力', question: '电话和地址一起是什么？', answer: '河北省邯郸市永年区，电话 0310-88888888。' },
  { key: 'c26', dimension: '行业合作案例', question: '对外介绍时用哪组已公开事实？', answer: '越通紧固件、河北省邯郸市永年区、ISO 9001 认证、年产能 5 万吨、六角螺栓 M8×30。' },
]

let items = readStored()
const listeners = new Set()

function normalizeItem(item) {
  const matched = item.categoryId
    ? resolveFaqCategory(item.categoryId)
    : FAQ_CATEGORIES.find((entry) => entry.name === item.category) || FAQ_CATEGORIES[0]
  return {
    ...item,
    categoryId: matched.id,
    category: item.category || matched.name,
  }
}

function clone(list) {
  return list.map((item) => normalizeItem({ ...item }))
}

function readStored() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return clone(SEED)
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed) || !parsed.length) return clone(SEED)
    return parsed
  } catch {
    return clone(SEED)
  }
}

function emit() {
  const snapshot = clone(items)
  listeners.forEach((listener) => listener(snapshot))
}

function commit(next, silent = false) {
  items = next
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  } catch {
    /* 会话存储不可用时只保留本次内存数据 */
  }
  emit()
  if (!silent && window.parent && window.parent !== window) {
    window.parent.postMessage({ type: 'growth-faq-change', items: clone(items) }, '*')
  }
}

export function replaceFaqs(next) {
  if (!Array.isArray(next)) return
  commit(clone(next), true)
}

export function getFaqs() {
  return clone(items)
}

export function subscribeFaqs(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function countFaqs(list = items) {
  const published = list.filter((item) => item.status === 'published').length
  const drafts = list.filter((item) => item.status === 'draft').length
  return { published, drafts, total: list.length }
}

export function planFaqGenerate(list = items, entry = 'ready') {
  const counts = countFaqs(list)
  if (entry === 'app') {
    const count = Math.max(0, PASS_LINE - counts.published)
    if (count === 0) return { mode: 'none', count: 0, ...counts }
    return { mode: 'fill', count, ...counts }
  }
  if (entry === 'ready' && counts.published < PASS_LINE && counts.drafts >= PASS_LINE) {
    return { mode: 'drafts', count: 0, ...counts }
  }
  const count = entry === 'portal' && counts.total >= EXTRA_AT
    ? EXTRA_COUNT
    : entry === 'ready'
      ? Math.max(0, PASS_LINE - counts.published)
      : Math.max(0, PASS_LINE - counts.total)
  if (count === 0) return { mode: 'none', count: 0, ...counts }
  return { mode: 'fill', count, ...counts }
}

function rankCandidates(list) {
  const questions = new Set(list.map((item) => item.question.trim()))
  const keys = new Set(list.map((item) => item.key))
  const available = CANDIDATES.filter((item) => !questions.has(item.question) && !keys.has(item.key))
  const covered = new Set(list.map((item) => item.dimension))
  const missing = FAQ_DIMENSIONS.filter((dimension) => !covered.has(dimension))
  const order = [...missing, ...FAQ_DIMENSIONS.filter((dimension) => !missing.includes(dimension))]
  const buckets = new Map(order.map((dimension) => [dimension, available.filter((item) => item.dimension === dimension)]))
  const ranked = []
  let progressed = true
  while (progressed) {
    progressed = false
    order.forEach((dimension) => {
      const bucket = buckets.get(dimension)
      if (!bucket || !bucket.length) return
      ranked.push(bucket.shift())
      progressed = true
    })
  }
  return ranked
}

export function generateFaqs(entry, categoryId) {
  const plan = planFaqGenerate(items, entry)
  if (plan.mode !== 'fill') return []
  const targetCategory = resolveFaqCategory(categoryId)
  const stamp = Date.now()
  const picked = rankCandidates(items).slice(0, plan.count).map((item, index) => ({
    ...item,
    id: `ai-${stamp}-${index}`,
    status: 'published',
    categoryId: targetCategory.id,
    category: targetCategory.name,
    origin: 'ai',
    time: nowText(),
  }))
  if (!picked.length) return []
  commit([...picked, ...items])
  return picked
}

export function publishFaq(id) {
  commit(items.map((item) => (item.id === id ? { ...item, status: 'published' } : item)))
}

export function unpublishFaq(id) {
  commit(items.map((item) => (item.id === id ? { ...item, status: 'draft' } : item)))
}

export function publishAllDrafts() {
  commit(items.map((item) => (item.status === 'draft' ? { ...item, status: 'published' } : item)))
}

export function publishFaqs(ids) {
  const picked = new Set(ids)
  commit(items.map((item) => (picked.has(item.id) ? { ...item, status: 'published' } : item)))
}

export function updateFaq(id, { question, answer, categoryId }) {
  const text = question.trim()
  const body = answer.trim()
  if (!text || !body) return null
  const targetCategory = categoryId ? resolveFaqCategory(categoryId) : null
  let updated = null
  commit(items.map((item) => {
    if (item.id !== id) return item
    updated = {
      ...item,
      question: text,
      answer: body,
      ...(targetCategory ? { categoryId: targetCategory.id, category: targetCategory.name } : {}),
    }
    return updated
  }))
  return updated
}

export function deleteFaqs(ids) {
  const picked = new Set(ids)
  commit(items.filter((item) => !picked.has(item.id)))
}

export function addDraft({ question, answer, dimension, categoryId }) {
  const text = question.trim()
  const body = answer.trim()
  if (!text || !body) return null
  const targetCategory = resolveFaqCategory(categoryId)
  const row = {
    id: `manual-${Date.now()}`,
    key: `manual-${Date.now()}`,
    question: text,
    answer: body,
    status: 'draft',
    dimension: FAQ_DIMENSIONS.includes(dimension) ? dimension : FAQ_DIMENSIONS[3],
    categoryId: targetCategory.id,
    category: targetCategory.name,
    origin: 'manual',
    time: nowText(),
  }
  commit([row, ...items])
  return row
}

export function applyFaqScenario(name) {
  if (name === 'drafts') {
    const drafts = CANDIDATES.slice(0, PASS_LINE).map((item, index) => ({
      ...item,
      id: `preset-draft-${index}`,
      status: 'draft',
      categoryId: FAQ_CATEGORIES[0].id,
      category: FAQ_CATEGORIES[0].name,
      origin: 'manual',
      time: nowText(),
    }))
    commit([...clone(SEED.filter((item) => item.status === 'published')), ...drafts])
    return
  }
  commit(clone(SEED))
}

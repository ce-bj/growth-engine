/**
 * AI Ready「产品详情页信息不足」状态持久化存储
 * 保证跳转到「网站管理 → 产品编辑页」弹窗优化并发布后，切回「AI 友好度体检」时：
 * 1. 已补充的单品资料与共用事实不丢失；
 * 2. 发布成功的产品自动进入「已通过（AI优化）」状态，且一期/本期不做复检。
 */

const STORAGE_KEY = 'growth-ai-ready-pdp-state-v2'

/** 默认预设 1 条膨胀螺栓的已补充售后资料，便于同时演示：
 *  - 六角螺栓 M8×30：需先补资料再解锁「执行优化」；
 *  - 膨胀螺栓 M10×80：已补齐敏感资料，可直接点击「执行优化」进入独立弹窗工作台。
 */
const INITIAL_STATE = {
  supplied: {
    'bolt-1': {
      service: {
        text: '非人为损坏的产品本体，自出厂之日起质保 12 个月；工作日 24 小时内响应，质量问题支持批次补发。',
        fileName: '越通紧固件-售后服务承诺书.pdf',
      },
    },
  },
  optimized: {},
  aiPassed: {},
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function readStored() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return clone(INITIAL_STATE)
    const parsed = JSON.parse(raw)
    return {
      supplied: parsed.supplied || clone(INITIAL_STATE.supplied),
      optimized: parsed.optimized || {},
      aiPassed: parsed.aiPassed || {},
    }
  } catch {
    return clone(INITIAL_STATE)
  }
}

let state = readStored()
const listeners = new Set()

function commit(next) {
  state = next
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    /* ignore */
  }
  const snap = clone(state)
  listeners.forEach((fn) => fn(snap))
}

export function getPdpReadyState() {
  return clone(state)
}

export function subscribePdpReadyState(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function resetPdpReadyState() {
  commit(clone(INITIAL_STATE))
}

export function savePdpSupplied(moduleId, ids, text, fileName) {
  const next = clone(state)
  ids.forEach((id) => {
    next.supplied[id] = {
      ...(next.supplied[id] || {}),
      [moduleId]: { text, fileName },
    }
  })
  commit(next)
}

/**
 * 收到产品编辑页「发布成功」回传后调用：
 * 直接标记为已通过（AI优化），即使客户删改了部分 AI 模块，发布即完成（不复检）。
 */
const ALL_MODULE_IDS = [
  'spec',
  'perf',
  'scene',
  'solution',
  'process',
  'install',
  'maintain',
  'safety',
  'service',
  'pack',
  'env',
  'faq',
]

export function markProductPublishedFromWorkbench(productId, moduleIds = []) {
  if (!productId) return
  const next = clone(state)
  const bag = { ...(next.optimized[productId] || {}) }
  const targets = new Set([...ALL_MODULE_IDS, ...(Array.isArray(moduleIds) ? moduleIds : [])])
  targets.forEach((id) => {
    bag[id] = true
  })
  next.optimized[productId] = bag
  next.aiPassed[productId] = true
  commit(next)
}

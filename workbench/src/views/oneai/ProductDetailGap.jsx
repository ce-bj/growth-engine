import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  getPdpReadyState,
  markProductPublishedFromWorkbench,
  resetPdpReadyState,
  savePdpSupplied,
  subscribePdpReadyState,
} from './pdpReadyStore.js'

const CHECKED = 10
const PAGE_SIZE = 10
const FAILED = 0

const BOLTS = [
  '六角螺栓 M8×30',
  '膨胀螺栓 M10×80',
  '内六角螺栓 M6×20',
  '马车螺栓 M10×40',
  '地脚螺栓 M16×200',
  '双头螺栓 M12×60',
  '吊环螺栓 M8',
  'U型螺栓 M10',
  '方头螺栓 M12×40',
  '活节螺栓 M8×50',
  '沉头螺栓 M6×25',
  '半圆头螺栓 M8×20',
  'T型螺栓 M10×30',
  '铰链螺栓 M8×35',
  '法兰螺栓 M10×25',
  '不锈钢螺栓 M8×40',
  '高强度螺栓 M16×60',
  '化学锚栓 M12×110',
  '膨胀钩 M8',
  '止动螺栓 M6×16',
  '蝶形螺栓 M6',
  '焊接螺栓 M8×20',
  '台阶螺栓 M10×45',
  '防松螺栓 M12×35',
]

const NUTS = [
  '法兰螺母 M12',
  '六角螺母 M8',
  '尼龙锁紧螺母 M10',
  '盖形螺母 M8',
  '焊接螺母 M6',
  '蝶形螺母 M8',
  '开槽螺母 M12',
  '法兰尼龙螺母 M10',
  '四方螺母 M8',
  '高螺母 M12',
  '薄螺母 M8',
  '防松螺母 M10',
  '铆螺母 M6',
  '铜螺母 M8',
  '尼龙螺母 M6',
  '六角法兰螺母 M16',
  '锁紧螺母 M20',
  '盖形螺母 M10',
]

const WASHERS = [
  '平垫圈 M8',
  '弹垫圈 M8',
  '平垫圈 M10',
  '弹垫圈 M10',
  '鞍形垫圈 M8',
  '方斜垫圈 M12',
  '止动垫圈 M10',
  '波形垫圈 M8',
  '齿形垫圈 M6',
  '球面垫圈 M12',
  '锥形垫圈 M16',
  '加大平垫 M10',
  '绝缘垫圈 M8',
  '铜垫圈 M6',
  '尼龙垫圈 M8',
  '密封垫圈 M12',
  '平垫圈 M16',
  '弹垫圈 M12',
]

const CATEGORY_LABEL = { bolt: '螺栓', nut: '螺母', washer: '垫圈' }

function buildCatalog() {
  const groups = [
    ['bolt', BOLTS],
    ['nut', NUTS],
    ['washer', WASHERS],
  ]
  return groups.flatMap(([category, names]) => names.map((name, index) => ({ id: `${category}-${index}`, name, category })))
}

const CATALOG = buildCatalog()
const BY_ID = Object.fromEntries(CATALOG.map((item) => [item.id, item]))

const ISSUES = {
  'bolt-0': {
    specReason: '整页没有规格，看不出哪项对应哪个值',
  },
  'bolt-1': {},
  'nut-0': {
    specReason: '只有表头，没有数值',
  },
}

const SHORT = {
  'bolt-2': true,
  'nut-1': true,
}

const PRODUCT_SITE_ORIGIN = 'https://www.demo-cnc-oem.com'
const OPENED_WORKBENCH_KEY = 'growth-pdp-opened-workbench'
const FILE_ACCEPT = '.pdf,.xls,.xlsx,.doc,.docx,.jpg,.jpeg,.png'

function readOpenedWorkbench() {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(OPENED_WORKBENCH_KEY) || '{}')
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function OpenedViewMenu({ open, onToggle, onPick }) {
  const buttonRef = useRef(null)
  const popRef = useRef(null)
  const [box, setBox] = useState(null)

  useEffect(() => {
    if (!open) return undefined
    const place = () => {
      const rect = buttonRef.current?.getBoundingClientRect()
      if (!rect) return
      setBox({ top: rect.bottom + 4, right: Math.max(8, window.innerWidth - rect.right) })
    }
    place()
    const onPointer = (event) => {
      const target = event.target
      if (buttonRef.current?.contains(target) || popRef.current?.contains(target)) return
      onToggle(false)
    }
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    document.addEventListener('mousedown', onPointer)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      document.removeEventListener('mousedown', onPointer)
    }
  }, [onToggle, open])

  return (
    <div className="pd-view-menu">
      <button
        ref={buttonRef}
        type="button"
        className="pd-cell-btn"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => onToggle(!open)}
      >
        去查看
        <i className={`pd-chevron${open ? ' is-open' : ''}`} />
      </button>
      {open && box
        ? createPortal(
            <div
              ref={popRef}
              className="pd-view-menu-pop"
              role="menu"
              style={{ top: box.top, right: box.right }}
            >
              <button type="button" role="menuitem" onClick={() => onPick('web')}>
                查看网页
              </button>
              <button type="button" role="menuitem" onClick={() => onPick('content')}>
                去内容中心
              </button>
              <button type="button" role="menuitem" onClick={() => onPick('current')}>
                当前页打开
              </button>
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
const ASSIST_STEP_MS = 700
const ASSIST_TAIL_MS = 400
const ASSIST_SHORT_STEPS = ['交给 AI 运营助手', '按产品标题和行业规范生成', '发布上线']
const ASSIST_LONG_STEPS = ['交给 AI 运营助手', '按模块诊断和已补充资料生成', '发布上线']
const ASSIST_BATCH_STEPS = ['交给 AI 运营助手', '逐个生成产品详情', '发布上线']

const SHARED = [
  {
    id: 'service',
    name: '售后服务',
    placeholder: '建议写清保修范围、保修期限、响应方式。例如：非人为损坏的产品本体，出厂之日起 12 个月，工作日 24 小时内回复',
    applies: () => true,
  },
  {
    id: 'pack',
    name: '包装与物流',
    placeholder: '建议写清包装方式、运输或交付信息。例如：纸箱每箱 500 件，国内汽运，款到 7 日内发货',
    applies: (product) => product.category === 'washer',
  },
]

const SPEC_PLACEHOLDER = '建议至少写两项名称和对应数值。例如：直径 8 mm，长度 30 mm'

const MODULE_DEFS = [
  { id: 'spec', name: '规格参数', sensitive: true },
  { id: 'perf', name: '功能性能' },
  { id: 'scene', name: '应用场景' },
  { id: 'solution', name: '行业解决方案' },
  { id: 'process', name: '技术原理或工艺' },
  { id: 'install', name: '安装与使用' },
  { id: 'maintain', name: '维护保养' },
  { id: 'safety', name: '安全注意事项' },
  { id: 'service', name: '售后服务', sensitive: true },
  { id: 'pack', name: '包装与物流', sensitive: true },
  { id: 'env', name: '环保说明' },
  { id: 'faq', name: '常见问题' },
]

const PASS_LINE = {
  spec: '至少两项，名称和对应值对得上。合格。',
  perf: '写了能做什么、做到什么程度。合格。',
  scene: '写了一个具体情形，能看出谁在什么情况下用。合格。',
  solution: '写明了面对谁或哪个问题，以及对应做法。合格。',
  process: '能看出步骤或因果关系。合格。',
  install: '写清了怎么开始和怎么完成，至少两个条件或动作是具体的。合格。',
  maintain: '写了后续要做的动作，或写清了周期和对应动作。合格。',
  safety: '至少两条具体注意事项，能看出要避免什么。合格。',
  service: '有可核验的服务范围、响应方式或期限。合格。',
  pack: '有可核验的包装、运输或交付事实。合格。',
  env: '写清了一件具体的环境事实。合格。',
  faq: '至少三组问答，涉及两类问题。合格。',
}

const SERVICE_GAP = {
  exists: false,
  comment: '要写清可核验的服务范围、响应方式或期限。质保年数和上门时效用客户补充的资料，不能编造。不合格。',
  suggestion: '新增模块',
}
const PACK_GAP = {
  exists: false,
  comment: '要写清包装、运输或交付里至少一件可核验事实。运费和交货天数用客户补充的资料，不能编造。不合格。',
  suggestion: '新增模块',
}

function reviewSentence(row) {
  const body = `${row.comment}建议：${row.suggestion}。`
  return row.exists ? body : `原文缺失。${body}`
}

const WEAK = {
  perf: { exists: true, comment: '只有产品名称和「品质可靠」，没有说明能做什么、做到什么程度。不合格。', suggestion: '基于原模块内容扩写' },
  scene: { exists: true, comment: '只写了「广泛应用于各行业」，看不出谁在什么情况下用。不合格。', suggestion: '基于原模块内容扩写' },
  solution: { exists: true, comment: '把功能介绍又写了一遍，看不出针对谁或哪个问题。不合格。', suggestion: '基于原模块内容扩写' },
  process: { exists: true, comment: '只写了「技术先进、工艺成熟」，看不出步骤或因果关系。不合格。', suggestion: '基于原模块内容扩写' },
  install: { exists: true, comment: '只写了「按说明书使用」，看不出怎么开始、怎么完成。不合格。', suggestion: '基于原模块内容扩写' },
  maintain: { exists: true, comment: '只写了「定期维护」，没有对应动作。不合格。', suggestion: '基于原模块内容扩写' },
  safety: { exists: true, comment: '只写了「注意安全」，不足两条具体注意事项。不合格。', suggestion: '基于原模块内容扩写' },
  env: { exists: true, comment: '只写了「绿色环保」，没有具体的材料、能耗、排放或回收。不合格。', suggestion: '基于原模块内容扩写' },
  faq: { exists: true, comment: '只有一组问答，不足 3 组，也没有两类问题。不合格。', suggestion: '基于原模块内容扩写' },
}

const ADD = {
  perf: { exists: false, comment: '要写能做什么、做到什么程度，至少一段或 3 条，不要只有产品名称或广告口号。不合格。', suggestion: '新增模块' },
  scene: { exists: false, comment: '要写至少一个具体情形，能看出谁在什么情况下用，或用完得到什么结果。不要只写「用途广泛」。不合格。', suggestion: '新增模块' },
  solution: { exists: false, comment: '要写明面对谁或哪个问题，以及对应做法，不能只把功能介绍再抄一遍。不合格。', suggestion: '新增模块' },
  process: { exists: false, comment: '要写清这件事怎么完成，让读者看出步骤或因果关系，不要只写「技术先进、工艺成熟」。不合格。', suggestion: '新增模块' },
  install: { exists: false, comment: '要写清怎么开始和怎么完成，其中至少两个条件或动作是具体的。不要只写「按说明书使用」。不合格。', suggestion: '新增模块' },
  maintain: { exists: false, comment: '要写至少两个后续动作，或写清周期和对应动作，不要只写「注意保养」。不合格。', suggestion: '新增模块' },
  safety: { exists: false, comment: '要写至少两条具体注意事项，能看出要避免什么或要做什么。不要只写「注意安全」。不合格。', suggestion: '新增模块' },
  env: { exists: false, comment: '要写清一件具体的环境事实，例如材料、能耗、排放或回收，不要只写「绿色环保」。不合格。', suggestion: '新增模块' },
  faq: { exists: false, comment: '要新增至少 3 组问答，至少涉及两类问题。答案里的参数、价格、期限只用页面上已有的事实。不合格。', suggestion: '新增模块' },
}

const GAP = {
  'bolt-0': {
    spec: { exists: false, comment: '要补至少两项，每项写明名称和对应值。表格、分项或逐行都可以，数值用客户补充的资料，不能编造。不合格。', suggestion: '新增模块' },
    perf: WEAK.perf,
    scene: WEAK.scene,
    solution: ADD.solution,
    process: ADD.process,
    install: WEAK.install,
    maintain: ADD.maintain,
    safety: WEAK.safety,
    env: WEAK.env,
    faq: WEAK.faq,
  },
  'bolt-1': {
    perf: WEAK.perf,
    scene: ADD.scene,
    solution: ADD.solution,
    process: WEAK.process,
    install: WEAK.install,
    maintain: ADD.maintain,
    safety: WEAK.safety,
    env: ADD.env,
    faq: WEAK.faq,
  },
  'nut-0': {
    spec: { exists: true, comment: '只有表头，没有数值。按原表补上至少两项名称和对应值，数值用客户补充的资料，不能编造。不合格。', suggestion: '基于原模块内容扩写' },
    perf: WEAK.perf,
    scene: ADD.scene,
    solution: WEAK.solution,
    process: ADD.process,
    install: ADD.install,
    maintain: WEAK.maintain,
    safety: ADD.safety,
    env: WEAK.env,
    faq: ADD.faq,
  },
}

function emptyDraft(ids) {
  const categories = {}
  ids.forEach((id) => {
    categories[BY_ID[id].category] = true
  })
  return { text: '', fileName: '', mode: 'all', categories, picked: {}, query: '' }
}

function evidenceText(item) {
  if (!item) return ''
  return [item.text, item.fileName ? `附件 ${item.fileName}` : ''].filter(Boolean).join(' · ')
}

function AssistRunView({ run }) {
  const percent = Math.round((Math.min(run.step, run.steps.length) / run.steps.length) * 100)
  const spinning = run.step < run.steps.length
  return (
    <div className="pd-run" aria-live="polite">
      <div className="pd-run-head">
        {spinning ? <i className="spin" /> : <span className="pd-run-check">✓</span>}
        <span>{spinning ? 'AI 运营助手正在执行' : 'AI 运营助手执行完成'}</span>
        <span className="pd-run-pct">{percent}%</span>
      </div>
      <div className="pd-run-bar">
        <span style={{ width: `${percent}%` }} />
      </div>
      <div className="pd-run-steps">
        {run.steps.map((label, index) => (
          <div key={label} className={`pd-run-step${index < run.step ? ' is-done' : ''}${index === run.step ? ' is-current' : ''}`}>
            {index < run.step ? <span className="pd-run-check">✓</span> : index === run.step ? <i className="spin" /> : <span className="pd-run-dot" />}
            <span>{label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

const PRODUCT_IGNORE_REASONS = [
  { id: 'keep', label: '客户确认保留原内容，不修改' },
  { id: 'manual', label: '已在页面或后台手动修改' },
  { id: 'mismatch', label: 'AI 建议与页面实际情况不符' },
  { id: 'missing', label: '客户暂未提供相关资料/素材' },
  { id: 'skip', label: '客户暂不需要展示该类内容' },
  { id: 'later', label: '客户将在上线后自行处理' },
  { id: 'other', label: '其他原因' },
]

export default function ProductDetailGap({ detecting, onResolved, onProductIgnored, onSettled, anchorId, edition = 'phase3' }) {
  const [storeState, setStoreState] = useState(getPdpReadyState)
  const supplied = storeState.supplied
  const optimized = storeState.optimized
  const aiPassed = storeState.aiPassed
  const [editing, setEditing] = useState(null)
  const [draft, setDraft] = useState(() => emptyDraft([]))
  const [namesOpen, setNamesOpen] = useState({})
  const [productForm, setProductForm] = useState(null)
  const [productDraft, setProductDraft] = useState({ text: '', fileName: '' })
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [evidenceOpen, setEvidenceOpen] = useState({})
  const [detailOpen, setDetailOpen] = useState(true)
  const [detailId, setDetailId] = useState(null)
  const [queuePage, setQueuePage] = useState(1)
  const [ownFocus, setOwnFocus] = useState(() => {
    const snap = getPdpReadyState()
    const firstPending = CATALOG.find((item) => ISSUES[item.id] && !snap.aiPassed?.[item.id])
    return firstPending?.id || CATALOG.find((item) => ISSUES[item.id])?.id || null
  })
  const [ownCategory, setOwnCategory] = useState('all')
  const [ownQuery, setOwnQuery] = useState('')
  const [ownStatus, setOwnStatus] = useState('pending')
  const [ignored, setIgnored] = useState({})
  const [ignoreOpen, setIgnoreOpen] = useState(false)
  const [ignoreTargetId, setIgnoreTargetId] = useState(null)
  const [ignoreType, setIgnoreType] = useState('missing')
  const [ignoreNote, setIgnoreNote] = useState('')
  const [assistRun, setAssistRun] = useState(null)
  const [openedWorkbench, setOpenedWorkbench] = useState(readOpenedWorkbench)
  const [viewMenuId, setViewMenuId] = useState(null)
  const assistTimers = useRef([])
  const assistLock = useRef(false)
  const reported = useRef(false)
  const onResolvedRef = useRef(onResolved)
  onResolvedRef.current = onResolved

  useEffect(() => subscribePdpReadyState(setStoreState), [])

  useEffect(() => () => {
    assistTimers.current.forEach((id) => window.clearTimeout(id))
  }, [])

  useEffect(() => {
    if (!detailId && !ignoreOpen) return undefined
    function onKey(event) {
      if (event.key !== 'Escape') return
      if (ignoreOpen) {
        setIgnoreOpen(false)
        return
      }
      setDetailId(null)
    }
    window.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [detailId, ignoreOpen])

  function materialStatus(productId, moduleId) {
    if (optimized[productId]?.[moduleId]) return 'done'
    if (supplied[productId]?.[moduleId]) return 'supplied'
    return 'pending'
  }

  function directLeft(productId) {
    const gaps = GAP[productId] || {}
    return MODULE_DEFS.filter((def) => !def.sensitive && gaps[def.id] && !optimized[productId]?.[def.id]).map((def) => ({ id: def.id, name: def.name }))
  }

  function sensitiveLeft(product) {
    const rows = []
    SHARED.forEach((shared) => {
      if (!shared.applies(product)) return
      const status = materialStatus(product.id, shared.id)
      if (status === 'done') return
      rows.push({
        id: shared.id,
        name: shared.name,
        status,
        reason: '还没有可核验事实',
        placeholder: shared.placeholder,
        evidence: supplied[product.id]?.[shared.id],
      })
    })
    if (ISSUES[product.id]?.specReason && materialStatus(product.id, 'spec') !== 'done') {
      rows.push({
        id: 'spec',
        name: '规格参数',
        status: materialStatus(product.id, 'spec'),
        reason: ISSUES[product.id].specReason,
        placeholder: SPEC_PLACEHOLDER,
        evidence: supplied[product.id]?.spec,
      })
    }
    return rows
  }

  function isClear(product) {
    return directLeft(product.id).length === 0 && sensitiveLeft(product).length === 0
  }

  function confirmIgnore(product) {
    if (ignoreType === 'other' && !ignoreNote.trim()) {
      setError('请填写补充说明')
      return
    }
    const reason = PRODUCT_IGNORE_REASONS.find((item) => item.id === ignoreType)
    const record = { type: ignoreType, label: reason.label, note: ignoreNote.trim() }
    setIgnored((current) => ({ ...current, [product.id]: record }))
    setIgnoreOpen(false)
    setIgnoreNote('')
    setError('')
    setOwnStatus('ignored')
    setQueuePage(1)
    onProductIgnored?.(product, record)
  }

  function restoreIgnored(product) {
    setIgnored((current) => {
      const next = { ...current }
      delete next[product.id]
      return next
    })
    setDetailId(null)
    setOwnStatus('pending')
    setQueuePage(1)
  }

  function ignoreReasonText(product) {
    const record = ignored[product.id]
    if (!record) return ''
    return record.note ? `${record.label}。${record.note}` : record.label
  }

  function canOptimize(product) {
    const sensitive = sensitiveLeft(product)
    if (sensitive.some((item) => item.status === 'pending')) return false
    return directLeft(product.id).length > 0 || sensitive.some((item) => item.status === 'supplied')
  }

  const ownIssueProducts = CATALOG.filter((item) => ISSUES[item.id] || SHORT[item.id] || aiPassed[item.id] || ignored[item.id])
  const ignoredCount = ownIssueProducts.filter((item) => ignored[item.id]).length
  const issuePending = ownIssueProducts.filter((item) => !isClear(item) && !ignored[item.id]).length
  const passed = Math.max(0, CHECKED - issuePending - FAILED - ignoredCount)
  const ownProducts = ownIssueProducts.filter((item) => {
    if (ownStatus === 'checked') return true
    if (ownStatus === 'failed') return false
    if (ownStatus === 'ignored') return Boolean(ignored[item.id])
    if (ignored[item.id]) return false
    return isClear(item) ? ownStatus === 'passed' : ownStatus === 'pending'
  })
  const readyProducts = ownProducts.filter((item) => !ignored[item.id] && !aiPassed[item.id] && (isShort(item) || canOptimize(item)))
  const readyModuleCount = readyProducts.reduce((sum, item) => sum + directLeft(item.id).length + sensitiveLeft(item).length, 0)
  const readySharedOnly = CATALOG.filter((item) => !ISSUES[item.id] && !aiPassed[item.id] && canOptimize(item))
  const ownQueryText = ownQuery.trim()
  const ownShown = ownProducts.filter((item) => {
    if (ownCategory !== 'all' && item.category !== ownCategory) return false
    if (ownQueryText && !item.name.includes(ownQueryText)) return false
    return true
  })
  const focusedProduct = ownShown.find((item) => item.id === ownFocus) || ownShown[0] || null

  useEffect(() => {
    if (issuePending > 0 || reported.current) return
    if (!Object.keys(ignored).length && !Object.keys(aiPassed).length) return
    reported.current = true
    const optimized = Object.keys(aiPassed).length > 0
    if (optimized) onResolvedRef.current?.()
    onSettled?.({ optimized, ignored })
  }, [issuePending, ignored, aiPassed])

  useEffect(() => {
    if (!detecting) return
    reported.current = false
    setIgnored({})
    setIgnoreOpen(false)
    resetPdpReadyState()
    setEditing(null)
    setDraft(emptyDraft([]))
    setNamesOpen({})
    setProductForm(null)
    setProductDraft({ text: '', fileName: '' })
    setBusy('')
    setError('')
    setNote('')
    setEvidenceOpen({})
    setOwnFocus(CATALOG.find((item) => ISSUES[item.id])?.id || null)
    setOwnCategory('all')
    setOwnQuery('')
    setOwnStatus('pending')
  }, [detecting])

  function pendingIds(shared) {
    return CATALOG.filter((item) => shared.applies(item) && materialStatus(item.id, shared.id) === 'pending').map((item) => item.id)
  }

  function suppliedIds(shared) {
    return CATALOG.filter((item) => shared.applies(item) && materialStatus(item.id, shared.id) === 'supplied').map((item) => item.id)
  }

  function scopeIds(ids) {
    if (draft.mode === 'all') return ids
    if (draft.mode === 'category') return ids.filter((id) => draft.categories[BY_ID[id].category])
    return ids.filter((id) => draft.picked[id])
  }

  function groupsOf(moduleId, ids) {
    const groups = []
    ids.forEach((id) => {
      const item = supplied[id][moduleId]
      const key = `${item.text}\n${item.fileName}`
      let group = groups.find((entry) => entry.key === key)
      if (!group) {
        group = { key, text: item.text, fileName: item.fileName, ids: [] }
        groups.push(group)
      }
      group.ids.push(id)
    })
    return groups
  }

  function markSupplied(moduleId, ids, text, fileName) {
    savePdpSupplied(moduleId, ids, text, fileName)
  }

  function submitShared(shared, ids) {
    const chosen = scopeIds(ids)
    if (!draft.text.trim() && !draft.fileName) {
      setError('先填写资料，或上传文件')
      return
    }
    if (!chosen.length) {
      setError('先指定这一套用在哪些产品')
      return
    }
    const payload = { text: draft.text.trim(), fileName: draft.fileName }
    setBusy(shared.id)
    setError('')
    window.setTimeout(() => {
      markSupplied(shared.id, chosen, payload.text, payload.fileName)
      setEditing(null)
      setBusy('')
      setNote(
        edition === 'phase2'
          ? `已为 ${chosen.length} 个产品补充「${shared.name}」。资料齐了就可以执行优化，由 AI 运营助手生成并发布。`
          : `已为 ${chosen.length} 个产品补充「${shared.name}」，点击「执行优化」将在当前页打开工作台。`,
      )
    }, 350)
  }

  function submitProduct(product, module) {
    if (!productDraft.text.trim() && !productDraft.fileName) {
      setError('先填写资料，或上传文件')
      return
    }
    const payload = { text: productDraft.text.trim(), fileName: productDraft.fileName }
    setBusy(`${product.id}-${module.id}`)
    setError('')
    window.setTimeout(() => {
      markSupplied(module.id, [product.id], payload.text, payload.fileName)
      setProductForm(null)
      setBusy('')
      setNote(
        edition === 'phase2'
          ? `已为「${product.name}」补充${module.name}。资料齐了就可以执行优化，由 AI 运营助手生成并发布。`
          : `已为「${product.name}」补充${module.name}，可点击「执行优化」在当前页打开工作台。`,
      )
    }, 350)
  }

  function isShort(product) {
    return Boolean(SHORT[product.id]) && !aiPassed[product.id]
  }

  function hasBrief(product) {
    const item = supplied[product.id]?.brief
    return Boolean(item && (item.text || item.fileName))
  }

  function submitShort(product) {
    if (!productDraft.text.trim() && !productDraft.fileName) {
      setError('先填写资料，或上传文件')
      return
    }
    const payload = { text: productDraft.text.trim(), fileName: productDraft.fileName }
    setBusy(`${product.id}-brief`)
    setError('')
    window.setTimeout(() => {
      markSupplied('brief', [product.id], payload.text, payload.fileName)
      setProductForm(null)
      setBusy('')
      setNote(`已为「${product.name}」补充资料。可以按这些资料优化，也可以直接按产品标题和行业规范优化。`)
    }, 350)
  }

  function rememberWorkbench(productId) {
    setOpenedWorkbench((current) => {
      if (current[productId]) return current
      const next = { ...current, [productId]: true }
      try {
        sessionStorage.setItem(OPENED_WORKBENCH_KEY, JSON.stringify(next))
      } catch {
        /* 会话存储不可用时，本次页面内仍然显示入口 */
      }
      return next
    })
  }

  function openWorkbenchForProduct(product, surface = 'popup') {
    if (!product || busy) return
    if (edition !== 'phase2') rememberWorkbench(product.id)
    if (isShort(product)) {
      const brief = supplied[product.id]?.brief
      window.dispatchEvent(
        new CustomEvent('growth-open-product-optimize', {
          detail: {
            source: 'ai_ready',
            productId: product.id,
            productName: product.name,
            industry: '紧固件',
            category: CATEGORY_LABEL[product.category] || '紧固件',
            short: true,
            basis: brief && (brief.text || brief.fileName) ? 'title-industry-material' : 'title-industry',
            modules: [],
            supplied: brief ? { brief: { text: brief.text || '', fileName: brief.fileName || '' } } : {},
            note: '正文少于 300 字，未调用大模型做模块诊断。按产品标题和行业规范生成，已补充的资料一并带上。',
            traceHint: `${product.id}-${Date.now()}`,
            surface,
          },
        }),
      )
      return
    }
    const rows = moduleRows(product)
    const suppliedMap = {}
    Object.entries(supplied[product.id] || {}).forEach(([modId, val]) => {
      if (val && (val.text || val.fileName)) {
        suppliedMap[modId] = { text: val.text || '', fileName: val.fileName || '' }
      }
    })
    const payload = {
      source: 'ai_ready',
      productId: product.id,
      productName: product.name,
      industry: '紧固件',
      category: CATEGORY_LABEL[product.category] || '紧固件',
      modules: rows.map((m) => ({
        id: m.id,
        name: m.name,
        status: m.status === 'pass' || m.status === 'done' ? 'pass' : 'missing',
        tag: m.tag,
        exists: Boolean(m.exists),
        comment: m.comment,
        suggestion: m.suggestion,
        sensitive: Boolean(m.sensitive),
      })),
      supplied: suppliedMap,
      traceHint: `${product.id}-${Date.now()}`,
      surface,
    }
    window.dispatchEvent(new CustomEvent('growth-open-product-optimize', { detail: payload }))
  }

  function locateOpened(product, where) {
    setViewMenuId(null)
    if (where === 'web') {
      window.open(`${PRODUCT_SITE_ORIGIN}/product_detail/${product.id}.html`, '_blank', 'noopener,noreferrer')
      return
    }
    openWorkbenchForProduct(product, where === 'content' ? 'content' : 'popup')
  }

  function finishAssist(ids) {
    assistLock.current = false
    ids.forEach((id) => markProductPublishedFromWorkbench(id))
    setAssistRun(null)
    setOwnStatus('passed')
    setNote(
      ids.length === 1
        ? `「${BY_ID[ids[0]].name}」已由 AI 运营助手发布，放入已通过，标记为 AI优化完成。`
        : `${ids.length} 个产品已由 AI 运营助手发布，放入已通过，标记为 AI优化完成。`,
    )
  }

  function startAssist(ids, steps) {
    if (!ids.length || assistRun || busy || assistLock.current) return
    assistLock.current = true
    assistTimers.current.forEach((id) => window.clearTimeout(id))
    setAssistRun({ ids, steps, step: 0 })
    const timers = steps.map((_, index) =>
      window.setTimeout(() => {
        setAssistRun((current) => (current ? { ...current, step: index + 1 } : current))
      }, ASSIST_STEP_MS * (index + 1)),
    )
    timers.push(window.setTimeout(() => finishAssist(ids), ASSIST_STEP_MS * steps.length + ASSIST_TAIL_MS))
    assistTimers.current = timers
  }

  function runOptimize(product) {
    if (!product || busy || assistRun) return
    if (edition === 'phase2') {
      startAssist([product.id], SHORT[product.id] ? ASSIST_SHORT_STEPS : ASSIST_LONG_STEPS)
      return
    }
    openWorkbenchForProduct(product)
  }

  function runBatch() {
    if (!readyProducts.length || busy || assistRun) return
    if (edition === 'phase2') {
      startAssist(readyProducts.map((item) => item.id), ASSIST_BATCH_STEPS)
      return
    }
    openWorkbenchForProduct(readyProducts[0])
  }

  function toggleEvidence(key) {
    setEvidenceOpen((current) => ({ ...current, [key]: !current[key] }))
  }

  function evidenceGroups(products) {
    const groups = []
    products.forEach((product) => {
      sensitiveLeft(product)
        .filter((module) => module.status === 'supplied')
        .forEach((module) => {
          const text = module.evidence?.text || ''
          const fileName = module.evidence?.fileName || ''
          const key = `${module.id}\n${text}\n${fileName}`
          let group = groups.find((entry) => entry.key === key)
          if (!group) {
            group = { key, name: module.name, text, fileName, ids: [] }
            groups.push(group)
          }
          group.ids.push(product.id)
        })
    })
    return groups
  }

  function gapOf(product, def) {
    if (def.id === 'service') return SERVICE_GAP
    if (def.id === 'pack') return product.category === 'washer' ? PACK_GAP : null
    return GAP[product.id]?.[def.id] || null
  }

  function moduleRows(product) {
    return MODULE_DEFS.map((def) => {
      if (optimized[product.id]?.[def.id]) {
        return {
          ...def,
          tag: '合格',
          tone: 'pass',
          exists: true,
          comment: '已写入页面，达到合格线。合格。',
          suggestion: '保持原内容不变',
          status: 'done',
        }
      }
      const gap = gapOf(product, def)
      if (!gap) {
        return {
          ...def,
          tag: '合格',
          tone: 'pass',
          exists: true,
          comment: PASS_LINE[def.id],
          suggestion: '保持原内容不变',
          status: 'pass',
        }
      }
      if (def.sensitive) {
        const status = materialStatus(product.id, def.id)
        const shared = SHARED.find((item) => item.id === def.id)
        return {
          ...def,
          ...gap,
          tag: status === 'supplied' ? '已补充资料可优化' : '待补充资料',
          tone: status === 'supplied' ? 'supplied' : 'wait',
          status,
          placeholder: def.id === 'spec' ? SPEC_PLACEHOLDER : shared?.placeholder || '',
          evidence: supplied[product.id]?.[def.id],
        }
      }
      return { ...def, ...gap, tag: '可优化', tone: 'direct', status: 'direct' }
    })
  }

  function categoriesIn(ids) {
    return ['bolt', 'nut', 'washer']
      .map((key) => ({ key, count: ids.filter((id) => BY_ID[id].category === key).length }))
      .filter((item) => item.count)
  }

  function togglePicked(id) {
    setDraft((current) => ({ ...current, picked: { ...current.picked, [id]: !current.picked[id] } }))
  }

  function analysisParts(product) {
    if (ignored[product.id]) return ['已忽略']
    if (assistRun?.ids.includes(product.id)) return ['执行中']
    if (aiPassed[product.id]) return edition === 'phase2' ? ['已通过', 'AI优化完成'] : ['已通过']
    if (isClear(product)) return ['已通过']
    if (isShort(product)) return hasBrief(product) ? ['内容过少', '已补充资料'] : ['内容过少']
    const waiting = sensitiveLeft(product).filter((item) => item.status === 'pending').length
    const direct = directLeft(product.id).length
    const parts = []
    if (!waiting && !direct) parts.push('待确认检测结果')
    if (waiting) parts.push(`待补充 ${waiting}`)
    if (direct) parts.push(`可优化 ${direct}`)
    return parts
  }

  function analysisTone(part) {
    if (part === '内容过少' || part.startsWith('待补充') || part === '已忽略') return 'is-warning'
    if (part.startsWith('可优化')) return 'is-direct'
    if (part === '已通过' || part === 'AI优化完成') return 'is-pass'
    if (part === '执行中') return 'is-direct'
    return 'is-processing'
  }

  function openIgnore(product) {
    setIgnoreTargetId(product.id)
    setIgnoreOpen(true)
    setError('')
    setIgnoreNote('')
  }

  function closeDetail() {
    setDetailId(null)
    setIgnoreOpen(false)
  }

  function nextStep(product) {
    if (isShort(product) && !ignored[product.id]) return 'short'
    if (ignored[product.id] || isClear(product) || aiPassed[product.id]) return 'view'
    if (sensitiveLeft(product).some((item) => item.status === 'pending')) return 'supply'
    if (canOptimize(product)) return 'optimize'
    return 'view'
  }

  function openDetail(product, supply) {
    setDetailId(product.id)
    setOwnFocus(product.id)
    setIgnoreOpen(false)
    setError('')
    if (!supply) {
      setProductForm(null)
      return
    }
    if (isShort(product)) {
      setProductForm({ productId: product.id, moduleId: 'brief' })
      setProductDraft({ text: '', fileName: '' })
      return
    }
    const pending = sensitiveLeft(product).filter((item) => item.status === 'pending')
    const first = pending.find((item) => item.id === 'spec') || pending[0]
    setProductForm(first ? { productId: product.id, moduleId: first.id } : null)
    setProductDraft({ text: '', fileName: '' })
  }

  const queue = ownProducts
  const pageCount = Math.max(1, Math.ceil(queue.length / PAGE_SIZE))
  const safePage = Math.min(queuePage, pageCount)
  const pageRows = queue.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  return (
    <section className="pd-panel" id={anchorId || undefined}>
      <div className="pd-head">
        <div className="pd-head-main">
          <span className="pd-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 3.5l1.8 4.7 4.7 1.8-4.7 1.8L10 16.5l-1.8-4.7L3.5 10l4.7-1.8L10 3.5zM18 14.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z" />
            </svg>
          </span>
          <h4>产品详情页信息不足</h4>
          <span className="pd-auto">AI 可自动优化</span>
          <button type="button" className="pd-fold" aria-expanded={detailOpen} onClick={() => setDetailOpen((open) => !open)}>
            <i className={`pd-chevron${detailOpen ? ' is-open' : ''}`} />
            {detailOpen ? '收起' : '展开'}
          </button>
        </div>
      </div>
      <div className="pd-under">
      <div className="pd-stats">
        {[
          ['checked', `已检测 ${CHECKED}`],
          ['pending', `待处理 ${issuePending}`],
          ['passed', `已通过 ${passed}`],
          ['ignored', `已忽略 ${ignoredCount}`],
          ['failed', `优化失败 ${FAILED}`],
        ].map(([key, label]) => (
          <button key={key} type="button" className={ownStatus === key ? 'is-on' : ''} aria-pressed={ownStatus === key} onClick={() => {
            setOwnStatus(key)
            setQueuePage(1)
            setOwnFocus(
              key === 'pending'
                ? CATALOG.find((item) => ISSUES[item.id] && !isClear(item) && !ignored[item.id])?.id || null
                : key === 'ignored'
                  ? CATALOG.find((item) => ignored[item.id])?.id || null
                  : null,
            )
            setOwnCategory('all')
            setOwnQuery('')
          }}>
            {label}
          </button>
        ))}
      </div>
      {detailOpen && note ? <p className="pd-note">{note}</p> : null}
      {detailOpen && busy ? (
        <p className="pd-busy">
          <i className="spin" /> {busy === 'recheck' ? '复检中' : '正在处理'}
        </p>
      ) : null}

      {detailOpen ? (
      <>
      <h5 className="pd-label">本产品自己的问题</h5>
      {ownStatus === 'passed' || ownStatus === 'failed' || ownStatus === 'ignored' ? null : (
      <>
      <div className="pd-batch">
        <button
          type="button"
          className={`pd-btn${readyProducts.length ? ' is-primary' : ''}`}
          disabled={!readyProducts.length || !!busy || !!assistRun}
          onClick={runBatch}
        >
          {`一键优化 ${readyProducts.length} 个产品详情`}
        </button>
        {assistRun ? <AssistRunView run={assistRun} /> : null}
      </div>
      </>
      )}
      {ownProducts.length ? (
        <>
          <table className="pd-queue">
            <thead>
              <tr>
                <th>产品</th>
                <th>URL</th>
                <th>分析结果</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((product) => {
                const step = nextStep(product)
                const openedHere = edition !== 'phase2' && Boolean(openedWorkbench[product.id])
                return (
                  <tr key={product.id}>
                    <td className="pd-name">{product.name}</td>
                    <td className="pd-url">{`/product_detail/${product.id}.html`}</td>
                    <td>
                      <div className="pd-analysis">
                        {analysisParts(product).map((part) => (
                          <span key={part} className={`pd-badge ${analysisTone(part)}`}>
                            {part}
                          </span>
                        ))}
                        {ignored[product.id] ? (
                          <span className="pd-ignore-reason" title={ignoreReasonText(product)}>
                            {ignoreReasonText(product)}
                          </span>
                        ) : null}
                        <button type="button" className="pd-text-link" onClick={() => openDetail(product, false)}>
                          详情
                        </button>
                      </div>
                    </td>
                    <td>
                      <div className="pd-ops">
                        {assistRun?.ids.includes(product.id) ? (
                          <span className="pd-running">
                            <i className="spin" /> 执行中
                          </span>
                        ) : ignored[product.id] ? (
                          <button type="button" className="pd-cell-btn" onClick={() => restoreIgnored(product)}>
                            取消忽略
                          </button>
                        ) : step === 'short' ? (
                          <>
                            <button type="button" className="pd-cell-btn" onClick={() => openDetail(product, true)}>
                              补充资料
                            </button>
                            <button type="button" className="pd-cell-btn is-primary" disabled={!!busy} onClick={() => runOptimize(product)}>
                              优化
                            </button>
                          </>
                        ) : step === 'supply' ? (
                          <button type="button" className="pd-cell-btn is-primary" onClick={() => openDetail(product, true)}>
                            补充资料
                          </button>
                        ) : step === 'optimize' ? (
                          <button type="button" className="pd-cell-btn is-primary" disabled={!!busy} onClick={() => runOptimize(product)}>
                            优化
                          </button>
                        ) : openedHere ? null : (
                          <button type="button" className="pd-cell-btn" onClick={() => (edition === 'phase2' ? openDetail(product, false) : runOptimize(product))}>
                            去查看
                          </button>
                        )}
                        {!assistRun?.ids.includes(product.id) && step !== 'view' ? (
                          <button type="button" className="pd-cell-btn" onClick={() => openIgnore(product)}>
                            忽略
                          </button>
                        ) : null}
                        {openedHere ? (
                          <OpenedViewMenu
                            open={viewMenuId === product.id}
                            onToggle={(next) => setViewMenuId(next ? product.id : null)}
                            onPick={(where) => locateOpened(product, where)}
                          />
                        ) : null}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className="pd-pager">
            <span>{`共 ${queue.length} 个产品`}</span>
            {pageCount > 1 ? (
              <span>
                <button type="button" disabled={safePage <= 1} onClick={() => setQueuePage(safePage - 1)}>
                  上一页
                </button>
                <b>{safePage}</b>
                <button type="button" disabled={safePage >= pageCount} onClick={() => setQueuePage(safePage + 1)}>
                  下一页
                </button>
              </span>
            ) : (
              <b>1</b>
            )}
          </div>
          {detailId && BY_ID[detailId] ? createPortal(
            <div className="pd-dialog-mask" onClick={closeDetail}>
              <div className="pd-dialog" role="dialog" aria-modal="true" aria-labelledby="pd-dialog-title" onClick={(event) => event.stopPropagation()}>
                <header className="pd-dialog-head">
                  <h3 id="pd-dialog-title">
                    {BY_ID[detailId].name}
                    <span className="pd-dialog-sub">{CATEGORY_LABEL[BY_ID[detailId].category]}</span>
                  </h3>
                  <button type="button" className="pd-dialog-close" aria-label="关闭" onClick={closeDetail}>
                    ×
                  </button>
                </header>
            {(() => {
              const product = BY_ID[detailId]
              const runningHere = assistRun?.ids.includes(product.id)
              if (runningHere) {
                return (
                  <div className="pd-dialog-body">
                    <AssistRunView run={assistRun} />
                  </div>
                )
              }
              const ignoredFoot = ignored[product.id] ? (
                <footer className="pd-dialog-foot is-start">
                  <button type="button" className="pd-btn" onClick={() => restoreIgnored(product)}>
                    取消忽略
                  </button>
                  <button type="button" className="pd-btn" onClick={() => locateOpened(product, 'web')}>
                    去查看
                  </button>
                </footer>
              ) : null
              if (edition === 'phase2' && aiPassed[product.id] && SHORT[product.id]) {
                return (
                  <>
                    <div className="pd-dialog-body">
                      <article className="pd-product">
                        <div className="pd-product-top">
                          <span className="pd-tag is-ai">AI优化完成</span>
                        </div>
                        <p className="pd-short-lead">原文内容过少，AI已优化完成。</p>
                      </article>
                    </div>
                  </>
                )
              }
              if (edition === 'phase2' && aiPassed[product.id]) {
                const rows = moduleRows(product)
                return (
                  <>
                    <div className="pd-dialog-body">
                      <article className="pd-product">
                        <div className="pd-product-top">
                          <span className="pd-tag is-ai">AI优化完成</span>
                        </div>
                        <p className="pd-short-lead">正文达到 300 字，已完成模块诊断。AI 运营助手按诊断结果和已补充资料生成并发布上线。合格模块保持原内容，其余模块已改写。</p>
                        <ul>
                          {rows.map((module) => (
                            <li key={module.id} className="pd-mod">
                              <div className="pd-mod-side">
                                <strong>{module.name}</strong>
                                <span className={`pd-tag ${module.tone === 'pass' ? 'is-pass' : 'is-supplied'}`}>{module.tag}</span>
                              </div>
                              <p className="pd-review">{reviewSentence(module)}</p>
                            </li>
                          ))}
                        </ul>
                      </article>
                    </div>
                    <footer className="pd-dialog-foot">
                      <span className="pd-action-hint">以上为发布后的模块结果。</span>
                    </footer>
                  </>
                )
              }
              if (isShort(product)) {
                const brief = supplied[product.id]?.brief
                return (
                  <>
                    <div className="pd-dialog-body">
                      <article className="pd-product">
                        <div className="pd-product-top">
                          <span className="pd-tag is-wait">内容过少</span>
                        </div>
                        <p className="pd-short-lead">正文内容过少，可以先补充规格、场景等资料，AI再根据资料、产品标题、行业规范优化；也可以不补充，AI直接按产品标题和行业规范优化。</p>
                        {brief && (brief.text || brief.fileName) && !ignored[product.id] ? <p className="pd-short-brief">已补充：{brief.text || brief.fileName}</p> : null}
                        {!ignored[product.id] && productForm?.productId === product.id ? (
                          <div className="pd-form">
                            <textarea value={productDraft.text} placeholder="可写规格、用途、材质等。例如：直径 6 mm，长度 20 mm，用于机械装配" onChange={(event) => setProductDraft((current) => ({ ...current, text: event.target.value }))} />
                            <FilePick fileName={productDraft.fileName} onPick={(fileName) => setProductDraft((current) => ({ ...current, fileName }))} />
                            {error && !ignoreOpen ? <p className="pd-error">{error}</p> : null}
                            <button type="button" className="pd-btn is-primary" disabled={!!busy} onClick={() => submitShort(product)}>
                              保存资料
                            </button>
                          </div>
                        ) : !ignored[product.id] ? (
                          <button type="button" className="pd-btn" onClick={() => openDetail(product, true)}>
                            补充资料
                          </button>
                        ) : null}
                      </article>
                    </div>
                    {ignoredFoot || (
                    <footer className="pd-dialog-foot">
                      <button type="button" className="pd-btn is-primary" disabled={!!busy} onClick={() => runOptimize(product)}>
                        优化
                      </button>
                      <button type="button" className="pd-btn" onClick={() => openIgnore(product)}>
                        忽略此产品
                      </button>
                    </footer>
                    )}
                  </>
                )
              }
              const rows = moduleRows(product)
              const sensitive = rows.filter((module) => module.sensitive && module.status !== 'done' && module.status !== 'pass')
              const allowed = canOptimize(product)
              return (
              <>
              <div className="pd-dialog-body">
              <article className="pd-product">
                {ownStatus === 'passed' && aiPassed[product.id] ? (
                  <div className="pd-product-top">
                    <span className="pd-tag is-ai">AI优化通过</span>
                  </div>
                ) : null}
                <ul>
                  {rows.map((module) => {
                    const viewKey = `${product.id}:${module.id}`
                    return (
                      <li key={module.id} className="pd-mod">
                        <div className="pd-mod-side">
                          <strong>{module.name}</strong>
                          <span className={`pd-tag ${module.tone === 'pass' ? 'is-pass' : module.tone === 'direct' ? 'is-direct' : module.tone === 'supplied' ? 'is-supplied' : 'is-wait'}`}>{module.tag}</span>
                          {module.status === 'supplied' ? (
                            <button type="button" className="pd-link" onClick={() => toggleEvidence(viewKey)}>
                              {evidenceOpen[viewKey] ? '收起资料' : '查看资料'}
                            </button>
                          ) : null}
                          {module.status === 'pending' && !ignored[product.id] ? (
                            <button
                              type="button"
                              className="pd-link"
                              onClick={() => {
                                const opening = !(productForm?.productId === product.id && productForm?.moduleId === module.id)
                                setProductForm(opening ? { productId: product.id, moduleId: module.id } : null)
                                setProductDraft({ text: '', fileName: '' })
                                setEditing(null)
                                setError('')
                              }}
                            >
                              {productForm?.productId === product.id && productForm?.moduleId === module.id ? '收起' : '补充资料'}
                            </button>
                          ) : null}
                        </div>
                        <p className="pd-review">{reviewSentence(module)}</p>
                        {module.status === 'supplied' && evidenceOpen[viewKey] ? (
                          <EvidenceView text={module.evidence?.text} fileName={module.evidence?.fileName} />
                        ) : null}
                      </li>
                    )
                  })}
                </ul>
                {productForm?.productId === product.id ? (
                  <div className="pd-form">
                    <textarea
                      value={productDraft.text}
                      placeholder={sensitive.find((item) => item.id === productForm.moduleId)?.placeholder || ''}
                      onChange={(event) => setProductDraft((current) => ({ ...current, text: event.target.value }))}
                    />
                    <FilePick fileName={productDraft.fileName} onPick={(fileName) => setProductDraft((current) => ({ ...current, fileName }))} />
                    {error && !ignoreOpen ? <p className="pd-error">{error}</p> : null}
                    <button
                      type="button"
                      className="pd-btn is-primary"
                      disabled={!!busy}
                      onClick={() => submitProduct(product, sensitive.find((item) => item.id === productForm.moduleId))}
                    >
                      只补充这个产品
                    </button>
                  </div>
                ) : null}
              </article>
              </div>
              {ignoredFoot || (
              <footer className="pd-dialog-foot">
                  {isClear(product) ? (
                    <>
                      <span className="pd-action-hint">
                        {edition === 'phase2' ? '已发布上线。需要再改时，交给 AI 运营助手执行。' : '已发布上线，并同步为「已通过（AI优化）」。'}
                      </span>
                      <button type="button" className="pd-btn" onClick={() => runOptimize(product)}>
                        再次优化
                      </button>
                    </>
                  ) : allowed ? (
                    <>
                      <span className="pd-action-hint">
                        {edition === 'phase2'
                          ? '由 AI 运营助手按诊断结果和已补充资料生成，并直接发布上线。'
                          : '透传锁定行业「紧固件」+ 12 项诊断清单（合格模块原样不动）+ 已补充资料，在当前页打开工作台'}
                      </span>
                      <button type="button" className="pd-btn is-primary" disabled={!!busy} onClick={() => runOptimize(product)}>
                        {edition === 'phase2' ? '执行优化' : '执行优化'}
                      </button>
                    </>
                  ) : edition === 'phase2' ? (
                    <>
                      <span className="pd-action-hint">仍有待补充事实，补齐后再执行优化。</span>
                      <button type="button" className="pd-btn" disabled>
                        补齐资料后执行优化
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="pd-action-hint">仍有待补充事实，建议先在上方补充后再优化；也可直接在当前页打开工作台留白。</span>
                      <button type="button" className="pd-btn" disabled={!!busy} onClick={() => openWorkbenchForProduct(product)}>
                        跳过补充，进画布留白
                      </button>
                      <button type="button" className="pd-btn" disabled>
                        补齐资料后执行优化
                      </button>
                    </>
                  )}
                  {!ignored[product.id] && !isClear(product) ? (
                    <button type="button" className="pd-btn" onClick={() => openIgnore(product)}>
                      忽略此产品
                    </button>
                  ) : null}
              </footer>
              )}
              </>
              )
            })()}
              </div>
            </div>,
            document.body,
          ) : null}
        </>
      ) : (
        <p className="pd-empty">
          {ownStatus === 'failed'
            ? '没有检测失败的产品。'
            : ownStatus === 'passed'
              ? '没有已通过、且带有本产品自己问题的产品。'
              : ownStatus === 'ignored'
                ? '没有已忽略的产品。'
                : ownStatus === 'checked'
                  ? '没有已检测、且带有本产品自己问题的产品。'
                  : '没有待处理、且带有本产品自己问题的产品。'}
        </p>
      )}

      </>
      ) : null}
      </div>
      {ignoreOpen && BY_ID[ignoreTargetId]
        ? createPortal(
            <div className="ignore-mask pd-ignore-mask" onClick={() => setIgnoreOpen(false)}>
              <div className="ignore-dialog" role="dialog" aria-modal="true" aria-label="填写忽略原因" onClick={(event) => event.stopPropagation()}>
                <h3>忽略「{BY_ID[ignoreTargetId].name}」</h3>
                {PRODUCT_IGNORE_REASONS.map((reason) => (
                  <label key={reason.id}>
                    <input
                      type="radio"
                      name="pd-ignore-reason"
                      checked={ignoreType === reason.id}
                      onChange={() => {
                        setIgnoreType(reason.id)
                        setError('')
                      }}
                    />
                    {reason.label}
                  </label>
                ))}
                <p className="ignore-note-label">
                  <span>
                    {ignoreType === 'other' ? '补充说明（必填，200 字内）' : '补充说明（选填）'}
                    {ignoreType === 'other' ? <em>*</em> : null}
                  </span>
                </p>
                <p className={`ignore-note-count${ignoreNote.length >= 200 ? ' is-full' : ''}`}>{`最多 200 字，已输入 ${ignoreNote.length} 字`}</p>
                <textarea
                  className={error ? 'is-error' : ''}
                  maxLength={200}
                  rows={3}
                  placeholder={error || '可补充说明'}
                  value={ignoreNote}
                  onChange={(event) => {
                    setIgnoreNote(event.target.value.slice(0, 200))
                    if (event.target.value.trim()) setError('')
                  }}
                />
                <div className="ignore-actions">
                  <button type="button" onClick={() => setIgnoreOpen(false)}>
                    取消
                  </button>
                  <button type="button" className="is-primary" onClick={() => confirmIgnore(BY_ID[ignoreTargetId])}>
                    确认忽略
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </section>
  )
}

function EvidenceView({ text, fileName }) {
  return (
    <div className="pd-evidence">
      {text ? <p>{text}</p> : null}
      {fileName ? (
        <div className="pd-file">
          <span>{fileName}</span>
        </div>
      ) : null}
    </div>
  )
}

function FilePick({ fileName, onPick }) {
  return fileName ? (
    <div className="pd-file">
      <span>{fileName}</span>
      <button type="button" onClick={() => onPick('')}>
        移除
      </button>
    </div>
  ) : (
    <label className="pd-file is-pick">
      <span>上传文件（PDF / Excel / Word / JPG / PNG）</span>
      <input
        type="file"
        accept={FILE_ACCEPT}
        onChange={(event) => {
          const file = event.target.files && event.target.files[0]
          onPick(file ? file.name : '')
          event.target.value = ''
        }}
      />
    </label>
  )
}

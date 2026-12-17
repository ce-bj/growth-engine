import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  DASH_STATS,
  DIRECTIONS,
  INITIAL_ITEMS,
  INITIAL_TASKS,
  INITIAL_TODOS,
  PUBLISH_LOGS,
  STRATEGIES,
  TODAY,
} from './data'
import {
  formatNowTime,
  readCatalogProducts,
  readContentDrafts,
  writeCatalogProducts,
  writeContentDrafts,
  type AiReadyContextPayload,
  type PdpContentDraft,
  type ProductRecord,
} from './pdp/catalog'
import { parsePublishPlanPrompt, type ParsedPublishPlan } from './pdp/planParser'
import type {
  CalendarItem,
  ContentRow,
  Direction,
  PublishLog,
  PublishTask,
  Strategy,
  TaskStatus,
  TodoRow,
  TodoSource,
} from './types'
import {
  INITIAL_BATCH_JOB,
  INITIAL_CONTENT_ASSETS,
  INITIAL_KNOWLEDGE_FACTS,
  INITIAL_SINGLE_POINT_STATUS,
  INITIAL_TOPIC_CLUSTERS,
  INITIAL_WAR_ROOM_PACKS,
  TOTAL_SITE_SKUS,
} from './v2/seedData'
import type {
  BatchJob,
  BatchSkuRow,
  ContentAsset,
  KnowledgeFact,
  RoleMode,
  SinglePointStatus,
  TopicCluster,
  WarRoomPack,
} from './v2/types'

export function taskStatus(t: PublishTask): TaskStatus {
  if (t.status === 'draft') return 'draft'
  if (t.status === 'paused') return 'paused'
  if (t.status === 'done') return 'done'
  if (t.status === 'pending') return 'pending'
  return 'active'
}

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  draft: '草稿',
  pending: '未开始',
  active: '进行中',
  paused: '已暂停',
  done: '已完成',
}

export const TODO_SOURCE_LABEL: Record<TodoSource, string> = {
  'behavior-fix': '优化策略 · 修改',
  'behavior-new': '优化策略 · 新增',
  'self-new': '自建发布任务 · 新增',
}

export type ItemState = 'published' | 'draft' | 'planned' | 'rejected'
export function itemState(r: ContentRow): ItemState {
  if (r.published) return 'published'
  if (r.audit === 'rejected') return 'rejected'
  if (r.planned) return 'planned'
  return 'draft'
}

function typeLabel(t: string): string {
  const map: Record<string, string> = { prod: '产品管理', blog: '常见问题', news: '新闻资讯', case: '企业图册' }
  return map[t] || t
}

function stratName(k: string): string {
  const s = STRATEGIES.find((x) => x.key === k)
  return s ? s.name : k
}

function taskOf(id: string, tasks: PublishTask[]): PublishTask | null {
  return tasks.find((t) => t.id === id) || null
}

function buildStore(items: CalendarItem[], tasks: PublishTask[]): ContentRow[] {
  const rows: ContentRow[] = []
  items.forEach((x) => {
    const tk = x.tid ? taskOf(x.tid, tasks) : null
    rows.push({
      id: x.id,
      cid: '',
      title: x.title,
      type: x.type || 'prod',
      date: x.date || TODAY,
      published: x.status === 'published',
      planned: x.status === 'planned',
      tid: x.tid || '',
      taskTitle: tk ? tk.title : '',
      source: tk ? '任务产出的内容' : '历史内容',
      strat: (x.strat || []).slice(),
      body: x.body || '',
      fixed: false,
      fixNote: '',
      skipped: false,
      audit: x.status === 'rejected' ? 'rejected' : '',
      score: '',
      mode: '',
      kw: [],
      desc: '',
    })
  })
  return rows
}

interface IncomingStrategyTask {
  id?: string
  focusKey?: string
  title?: string
  summary?: string
  note?: string
  intent?: string
  from?: string
  target?: string
  draftPreview?: {
    pageType?: string
    targetUrl?: string
    heroHeadline?: string
    heroSubhead?: string
    highlights?: Array<{ tag: string; label: string; before: string; after: string }>
    sections?: Array<{ title: string; content: string }>
  }
}

function decodeBase64UrlJson<T>(raw: string | null): T | null {
  if (!raw) return null
  try {
    const base64 = raw.replace(/-/g, '+').replace(/_/g, '/')
    const binary = atob(base64)
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
    return JSON.parse(new TextDecoder().decode(bytes)) as T
  } catch {
    return null
  }
}

function readInitialPdpOptimize(): AiReadyContextPayload | null {
  if (typeof window === 'undefined') return null
  return decodeBase64UrlJson<AiReadyContextPayload>(
    new URLSearchParams(window.location.search).get('pdpOptimize'),
  )
}

function readInitialHandoffTask(): IncomingStrategyTask | null {
  if (typeof window === 'undefined') return null
  const task = decodeBase64UrlJson<IncomingStrategyTask>(
    new URLSearchParams(window.location.search).get('task'),
  )
  return task?.title ? task : null
}

function inferIndustry(name: string, fallback = ''): string {
  if (fallback) return fallback
  if (/搅拌/.test(name)) return '饲料加工机械'
  if (/螺栓|螺母|垫圈|锚栓|紧固|螺柱/.test(name)) return '紧固件'
  if (/轮胎/.test(name)) return '轮胎制造'
  return '紧固件'
}

function buildAiReadyDraft(
  payload: AiReadyContextPayload,
  products: ProductRecord[],
): PdpContentDraft {
  const matched =
    products.find((p) => p.id === payload.productId) ||
    products.find((p) => p.name === payload.productName) ||
    null
  const name = matched?.name || payload.productName || '待优化产品'
  const industry = payload.industry || matched?.industry || inferIndustry(name)
  const suppliedLines = Object.values(payload.supplied || {})
    .map((item) => item?.text)
    .filter(Boolean)
    .join('；')

  return {
    draftId: `draft-aiready-${payload.productId || Date.now()}`,
    mode: 'optimize',
    source: 'ai_ready_optimize',
    productId: matched?.id || payload.productId || `ai-${Date.now()}`,
    productName: name,
    categoryName: matched?.category || payload.category || industry,
    industry,
    originalSummary: matched?.summary || '',
    originalHtml: matched?.contentHtml || '',
    summary: matched?.summary || '',
    contentHtml: matched?.contentHtml || '',
    extraText: '',
    uploadedFileName: '',
    uploadedText: '',
    keywords: '',
    strategy: 'honest_placeholder',
    enableWebSearch: false,
    aiReadyContext: payload,
    strategyContext: null,
    versions: [],
    activeVersionId: '',
    versionAligned: true,
    manualEdited: false,
    refineRounds: 0,
    placeholderCount: 0,
    messages: [
      {
        id: `m-init-${Date.now()}`,
        role: 'user',
        text: `从 AI Ready 发起「${name}」产品详情优化（行业锁定：${industry}${suppliedLines ? '；已带入补充资料' : ''}）`,
        ts: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
      },
    ],
    updatedAt: formatNowTime(),
    autoGenerate: !payload.payloadError,
  }
}

function buildStrategyDraft(
  task: IncomingStrategyTask,
  products: ProductRecord[],
): PdpContentDraft {
  const matched = products.find((p) => task.title?.includes(p.name)) || null
  const name = matched?.name || task.title || '策略待优化产品'
  const previewSections = (task.draftPreview?.sections || [])
    .map(
      (sec) =>
        `<section class="pdp-section"><h2>${sec.title}</h2><p>${sec.content}</p></section>`,
    )
    .join('\n')
  const originalHtml = matched?.contentHtml || previewSections
  const originalSummary = matched?.summary || task.draftPreview?.heroSubhead || ''
  const highlightSummary = (task.draftPreview?.highlights || [])
    .map((h) => `${h.label}：${h.after}`)
    .join('；')

  return {
    draftId: `draft-strategy-${task.focusKey || task.id || Date.now()}`,
    mode: 'optimize',
    source: 'strategy_handoff',
    productId: matched?.id || task.focusKey || `st-${Date.now()}`,
    productName: name,
    categoryName: matched?.category || '紧固件 > 螺栓',
    industry: inferIndustry(name, matched?.industry),
    originalSummary,
    originalHtml,
    summary: originalSummary,
    contentHtml: originalHtml,
    extraText: highlightSummary || task.note || task.summary || '',
    uploadedFileName: '',
    uploadedText: '',
    keywords: '',
    strategy: 'honest_placeholder',
    enableWebSearch: false,
    aiReadyContext: null,
    strategyContext: {
      focusKey: task.focusKey || task.id,
      from: task.from || '访客洞察派单',
      title: task.title,
      targetUrl: task.draftPreview?.targetUrl || task.target,
      note: task.note || task.summary,
      highlights: task.draftPreview?.highlights || [],
    },
    versions: [],
    activeVersionId: '',
    versionAligned: true,
    manualEdited: false,
    refineRounds: 0,
    placeholderCount: 0,
    messages: [
      {
        id: `m-st-${Date.now()}`,
        role: 'user',
        text: `承接「${task.from || '访客洞察派单'}」任务：${task.title}`,
        ts: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
      },
    ],
    updatedAt: formatNowTime(),
    autoGenerate: true,
  }
}

export type View =
  | { name: 'war-room' }
  | { name: 'batch'; jobId?: string; initialStep?: 1 | 2 | 3 }
  | { name: 'topic-cluster'; focusClusterId?: string; prefillPrompt?: string }
  | { name: 'assets'; filterType?: string }
  | { name: 'canvas'; draftId: string; returnTo?: 'war-room' | 'batch' | 'assets' | 'topic-cluster'; openDiff?: boolean }
  // 保留兼容旧路由别名
  | { name: 'create'; prefillPlan?: ParsedPublishPlan; strategyFocusKey?: string }
  | { name: 'ops' }
  | { name: 'data-list'; scope: 'total' | 'week' | 'month' | 'fix' }
  | { name: 'task-list' }
  | { name: 'task-detail'; id: string }
  | { name: 'task-create'; directionId?: string; prefill?: ParsedPublishPlan; strategyFocusKey?: string }
  | { name: 'task-log'; id: string }

export interface OpenProductCanvasParams {
  mode: 'optimize' | 'create'
  product?: ProductRecord | null
  productName?: string
  extraPrompt?: string
  uploadedFileName?: string
  uploadedText?: string
  enableWebSearch?: boolean
  autoGenerate?: boolean
  source?: PdpContentDraft['source']
  returnTo?: 'war-room' | 'batch' | 'assets' | 'topic-cluster'
  openDiff?: boolean
  strategyContext?: PdpContentDraft['strategyContext']
}

interface StoreState {
  // v2.0 核心状态
  roleMode: RoleMode
  setRoleMode: (m: RoleMode) => void
  knowledgeFacts: KnowledgeFact[]
  addKnowledgeFact: (fact: Omit<KnowledgeFact, 'id' | 'updatedAt' | 'status'>) => void
  packs: WarRoomPack[]
  deferPack: (packId: string) => void
  completePack: (packId: string) => void
  batchJob: BatchJob
  updateBatchJob: (updater: (prev: BatchJob) => BatchJob) => void
  publishBatchGreenItems: (rowIds: string[], includeExtra: boolean) => number
  topicClusters: TopicCluster[]
  createTopicClusterFromPrompt: (prompt: string) => TopicCluster
  resolveClusterItemFact: (clusterId: string, itemId: string, suppliedFact: string) => void
  toggleClusterPause: (clusterId: string) => void
  run24hGatePrecheck: (clusterId: string) => string
  assets: ContentAsset[]
  deriveEnglishAsset: (assetId: string) => void
  deriveFaqsFromProduct: (productName: string) => void
  singlePointStatus: SinglePointStatus
  completeFaqSinglePoint: () => void
  extractCertSinglePoint: () => void
  aiCompliantCount: number
  totalSiteSkus: number
  creditsBalance: number
  creditsUsed: number
  handoverLogCount: number
  newCreationOpen: boolean
  setNewCreationOpen: (open: boolean) => void
  toastMessage: string
  showToast: (msg: string) => void

  // 原有基础状态与跨端口兼容方法
  tasks: PublishTask[]
  items: CalendarItem[]
  todos: TodoRow[]
  directions: Direction[]
  strategies: Strategy[]
  publishLogs: PublishLog[]
  stats: typeof DASH_STATS
  today: string
  store: ContentRow[]
  products: ProductRecord[]
  drafts: PdpContentDraft[]
  draftsDrawerOpen: boolean
  setDraftsDrawerOpen: (open: boolean) => void
  view: View
  handoffTitle: string
  handoffIntent: string
  navigate: (v: View) => void
  openProductCanvas: (params: OpenProductCanvasParams) => void
  openBatchRowInCanvas: (row: BatchSkuRow) => void
  openGate2PackInCanvas: (packId: string) => void
  openTodoInCanvas: (todoId: string) => void
  openExistingDraft: (draftId: string, returnTo?: 'war-room' | 'batch' | 'assets' | 'topic-cluster') => void
  saveDraft: (draft: PdpContentDraft) => void
  deleteDraft: (draftId: string) => void
  publishProductDraft: (params: {
    draftId: string
    cleanSummary: string
    cleanHtml: string
  }) => ProductRecord | null
  openInPortalProduct: (params: {
    mode: 'edit' | 'create'
    productId?: string
    productName: string
    categoryName?: string
    industry?: string
    summary: string
    contentHtml: string
  }) => void
  returnToAiReady: (productId?: string) => void
  returnToGrowthHome: () => void
  confirmDirection: (id: string) => void
  createTask: (
    t: Omit<PublishTask, 'id' | 'from' | 'status' | 'taskNo' | 'createdAt'>,
    status?: TaskStatus,
    strategyFocusKey?: string,
  ) => string
  cancelTask: (id: string) => void
  togglePauseTask: (id: string) => void
  setTaskStatus: (id: string, status: TaskStatus) => void
  publishTodo: (id: string) => void
  rejectTodo: (id: string) => void
  cancelFix: (id: string) => void
  reopenFix: (id: string) => void
  gotoKb: (id: string) => void
  continueAfterKb: (id: string) => void
  pendingOpsCount: number
}

const StoreContext = createContext<StoreState | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const initialProducts = useMemo(() => readCatalogProducts(), [])
  const initialPdpOptimize = useMemo(() => readInitialPdpOptimize(), [])
  const initialHandoffTask = useMemo(() => readInitialHandoffTask(), [])

  const boot = useMemo(() => {
    const savedDrafts = readContentDrafts()
    if (initialPdpOptimize) {
      const fresh = buildAiReadyDraft(initialPdpOptimize, initialProducts)
      const existing = savedDrafts.find((d) => d.draftId === fresh.draftId)
      const draft = existing || fresh
      const merged = [draft, ...savedDrafts.filter((d) => d.draftId !== draft.draftId)]
      return {
        drafts: merged,
        view: { name: 'canvas', draftId: draft.draftId, returnTo: 'war-room' } as View,
      }
    }
    if (initialHandoffTask) {
      const isPlan =
        initialHandoffTask.focusKey === 't-plan' ||
        /计划|每周|持续发布|专栏|专题/.test(initialHandoffTask.title || '')
      if (isPlan) {
        const plan = parsePublishPlanPrompt(
          `${initialHandoffTask.title} ${initialHandoffTask.summary || ''}`,
        )
        return {
          drafts: savedDrafts,
          view: {
            name: 'topic-cluster',
            prefillPrompt: plan.sourcePrompt || initialHandoffTask.title,
          } as View,
        }
      }
      if (initialHandoffTask.intent === 'list') {
        return { drafts: savedDrafts, view: { name: 'assets' } as View }
      }
      const draft = buildStrategyDraft(initialHandoffTask, initialProducts)
      const merged = [draft, ...savedDrafts.filter((d) => d.draftId !== draft.draftId)]
      return {
        drafts: merged,
        view: { name: 'canvas', draftId: draft.draftId, returnTo: 'war-room', openDiff: true } as View,
      }
    }
    return { drafts: savedDrafts, view: { name: 'war-room' } as View }
  }, [initialHandoffTask, initialPdpOptimize, initialProducts])

  // v2.0 状态
  const [roleMode, setRoleMode] = useState<RoleMode>('ops')
  const [knowledgeFacts, setKnowledgeFacts] = useState<KnowledgeFact[]>(INITIAL_KNOWLEDGE_FACTS)
  const [packs, setPacks] = useState<WarRoomPack[]>(INITIAL_WAR_ROOM_PACKS)
  const [batchJob, setBatchJob] = useState<BatchJob>(INITIAL_BATCH_JOB)
  const [topicClusters, setTopicClusters] = useState<TopicCluster[]>(INITIAL_TOPIC_CLUSTERS)
  const [assets, setAssets] = useState<ContentAsset[]>(INITIAL_CONTENT_ASSETS)
  const [singlePointStatus, setSinglePointStatus] = useState<SinglePointStatus>(INITIAL_SINGLE_POINT_STATUS)
  const [aiCompliantCount, setAiCompliantCount] = useState(18)
  const [creditsBalance, setCreditsBalance] = useState(200)
  const [creditsUsed, setCreditsUsed] = useState(24)
  const [handoverLogCount, setHandoverLogCount] = useState(12)
  const [newCreationOpen, setNewCreationOpen] = useState(false)
  const [toastMessage, setToastMessage] = useState('')

  // 既有基础状态
  const [products, setProducts] = useState<ProductRecord[]>(initialProducts)
  const [drafts, setDrafts] = useState<PdpContentDraft[]>(boot.drafts)
  const [draftsDrawerOpen, setDraftsDrawerOpen] = useState(false)
  const [tasks, setTasks] = useState<PublishTask[]>(INITIAL_TASKS)
  const [items, setItems] = useState<CalendarItem[]>(INITIAL_ITEMS)
  const [todos, setTodos] = useState<TodoRow[]>(INITIAL_TODOS)
  const [directions, setDirections] = useState<Direction[]>(DIRECTIONS)
  const [stats, setStats] = useState(DASH_STATS)
  const [view, setView] = useState<View>(boot.view)

  const handoffTitle = initialHandoffTask?.title || ''
  const handoffIntent = initialHandoffTask?.intent || ''

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg)
  }, [])

  useEffect(() => {
    if (!toastMessage) return
    const id = window.setTimeout(() => setToastMessage(''), 4200)
    return () => window.clearTimeout(id)
  }, [toastMessage])

  useEffect(() => {
    writeContentDrafts(drafts)
  }, [drafts])

  useEffect(() => {
    writeCatalogProducts(products)
  }, [products])

  // 监听 5176 宿主实时派发的优化或产品同步消息
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string
        payload?: AiReadyContextPayload
        patch?: Partial<ProductRecord> & { id: string; categoryName?: string }
        patches?: Array<Partial<ProductRecord> & { id: string; categoryName?: string }>
      } | null
      if (!data?.type) return
      if (data.type === 'growth-open-product-optimize' && data.payload) {
        setProducts((curProducts) => {
          const fresh = buildAiReadyDraft(data.payload!, curProducts)
          setDrafts((prev) => {
            const existing = prev.find((d) => d.draftId === fresh.draftId)
            const draft = existing || fresh
            setView({ name: 'canvas', draftId: draft.draftId, returnTo: 'war-room' })
            return existing ? prev : [fresh, ...prev]
          })
          return curProducts
        })
      }
      if (data.type === 'growth-sync-product-patch') {
        const list = Array.isArray(data.patches)
          ? data.patches
          : data.patch?.id
            ? [data.patch]
            : []
        if (list.length > 0) {
          setProducts((prev) => {
            let next = [...prev]
            for (const item of list) {
              if (!item?.id) continue
              const exists = next.some((p) => p.id === item.id)
              if (exists) {
                next = next.map((p) =>
                  p.id === item.id
                    ? {
                        ...p,
                        name: item.name || p.name,
                        category: item.categoryName || item.category || p.category,
                        industry: item.industry || p.industry,
                        summary: typeof item.summary === 'string' ? item.summary : p.summary,
                        contentHtml: typeof item.contentHtml === 'string' ? item.contentHtml : p.contentHtml,
                        aiOptimized: true,
                      }
                    : p,
                )
              } else {
                next = [
                  {
                    id: item.id,
                    name: item.name || '新发布产品',
                    code: item.code || '',
                    category: item.categoryName || item.category || '紧固件',
                    industry: item.industry || '紧固件',
                    publishedAt: new Date().toISOString().slice(0, 10),
                    publishTime: formatNowTime(),
                    views: 0,
                    visible: true,
                    thumb: 'bolt',
                    summary: item.summary || '',
                    contentHtml: item.contentHtml || '',
                    aiOptimized: true,
                    contentThin: false,
                  },
                  ...next,
                ]
              }
            }
            return next
          })
        }
      }
    }
    window.addEventListener('message', onMessage)
    try {
      if (window.parent !== window) {
        window.parent.postMessage({ type: 'growth-flow-ready' }, '*')
      }
    } catch {
      /* ignore */
    }
    return () => window.removeEventListener('message', onMessage)
  }, [])

  const navigate = useCallback((v: View) => {
    setView(v)
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
  }, [])

  const store = useMemo(() => buildStore(items, tasks), [items, tasks])

  const pendingOpsCount = useMemo(
    () => packs.filter((p) => p.status === 'open').length,
    [packs],
  )

  const addKnowledgeFact = useCallback(
    (fact: Omit<KnowledgeFact, 'id' | 'updatedAt' | 'status'>) => {
      setKnowledgeFacts((prev) => {
        const idx = prev.findIndex((f) => f.label === fact.label)
        const nextFact: KnowledgeFact = {
          ...fact,
          id: idx >= 0 ? prev[idx].id : `kf-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          status: 'ready',
          updatedAt: formatNowTime(),
          isFresh: true,
        }
        if (idx >= 0) {
          return prev.map((item, i) => (i === idx ? nextFact : item))
        }
        return [nextFact, ...prev]
      })
      setHandoverLogCount((c) => c + 1)
    },
    [],
  )

  const deferPack = useCallback(
    (packId: string) => {
      setPacks((prev) => prev.map((p) => (p.id === packId ? { ...p, status: 'deferred' } : p)))
      showToast('已将该作战包标记为暂缓，后续可随时在筛选中恢复处理')
    },
    [showToast],
  )

  const completePack = useCallback((packId: string) => {
    setPacks((prev) => prev.map((p) => (p.id === packId ? { ...p, status: 'done' } : p)))
  }, [])

  const updateBatchJob = useCallback((updater: (prev: BatchJob) => BatchJob) => {
    setBatchJob((prev) => updater(prev))
  }, [])

  const publishBatchGreenItems = useCallback(
    (rowIds: string[], includeExtra: boolean): number => {
      const targetRows = batchJob.rows.filter((r) => rowIds.includes(r.id) && r.risk === 'green' && !r.published)
      const extraNewlyPublished = includeExtra && batchJob.publishedGreenCount === 0 ? batchJob.extraCount : 0
      const totalNewlyPublished = targetRows.length + extraNewlyPublished
      if (totalNewlyPublished === 0) return 0

      const nowStr = formatNowTime()
      setBatchJob((prev) => ({
        ...prev,
        publishedGreenCount: prev.publishedGreenCount + totalNewlyPublished,
        rows: prev.rows.map((r) => (rowIds.includes(r.id) && r.risk === 'green' ? { ...r, published: true } : r)),
        updatedAt: nowStr,
      }))

      // 更新产品达标进度、Credits 计费与交接单
      setAiCompliantCount((c) => Math.min(TOTAL_SITE_SKUS, c + totalNewlyPublished))
      setCreditsBalance((b) => Math.max(0, b - totalNewlyPublished))
      setCreditsUsed((u) => u + totalNewlyPublished)
      setHandoverLogCount((h) => h + totalNewlyPublished)

      // 同步写入内容资产库
      setAssets((prev) => {
        const next = [...prev]
        targetRows.forEach((r) => {
          const existingIdx = next.findIndex((a) => a.productId === r.productId)
          const assetRow: ContentAsset = {
            id: existingIdx >= 0 ? next[existingIdx].id : `asset-batch-${r.id}`,
            title: r.name,
            skuCode: r.code,
            productId: r.productId,
            type: 'product',
            sourceLabel: '批量补参台 (AI Ready)',
            progress: 'published',
            versionTag: '绿灯批发布',
            updatedAt: nowStr,
            knowledgeDep: 'complete',
            knowledgeDepText: '事实 100% 有出处',
            langs: { zh: 'published', en: batchJob.targetLangs.en ? 'draft' : 'missing' },
            metricTag: '刚上线 · 已回写 AI Ready',
            metricTone: 'ok',
          }
          if (existingIdx >= 0) next[existingIdx] = assetRow
          else next.unshift(assetRow)
        })
        return next
      })

      // 将共用事实写入知识库（生产即沉淀）
      if (batchJob.syncToKb) {
        batchJob.sharedFacts
          .filter((f) => f.value.trim())
          .forEach((f) => {
            if (f.key === 'packaging' || f.key === 'standard_finish') {
              addKnowledgeFact({
                domain: 'product',
                label: f.label,
                value: f.value.trim(),
                quote: `“${f.value.trim()}”（来自「${batchJob.seriesName}」批量补参沉淀，24 篇复用）`,
                sourceLabel: '批量补参台 · 生产即沉淀',
              })
            }
          })
      }

      // 更新作战包状态
      setPacks((prev) =>
        prev.map((p) => {
          if (p.id !== 'pack-batch-bolts') return p
          const remaining = Math.max(0, 24 - (batchJob.publishedGreenCount + totalNewlyPublished))
          return remaining === 0
            ? { ...p, status: 'done' }
            : {
                ...p,
                badge: `批量治理 · 剩 ${remaining} 篇待审`,
                readinessLine: `已绿灯批发布 ${batchJob.publishedGreenCount + totalNewlyPublished} 篇并回写 AI Ready，剩余黄/红灯需确认后发布`,
              }
        }),
      )

      showToast(
        `已一键发布 ${totalNewlyPublished} 篇绿灯产品详情（扣 ${totalNewlyPublished} Credits），同步回写 AI Ready 并沉淀共用事实至企业知识库`,
      )
      return totalNewlyPublished
    },
    [addKnowledgeFact, batchJob, showToast],
  )

  const openProductCanvas = useCallback((params: OpenProductCanvasParams) => {
    const product = params.product || null
    const productName = (product?.name || params.productName || '未命名产品').trim()
    const industry = inferIndustry(productName, product?.industry)
    const draftId = `draft-${params.mode}-${product?.id || Date.now()}`
    const promptText =
      params.extraPrompt?.trim() ||
      (params.mode === 'optimize'
        ? `优化已有产品「${productName}」的产品详情与摘要`
        : `为新产品「${productName}」生成完整产品详情与摘要`)

    const nextDraft: PdpContentDraft = {
      draftId,
      mode: params.mode,
      source: params.source || 'content_center',
      productId: product?.id || `new-${Date.now()}`,
      productName,
      categoryName: product?.category || industry,
      industry,
      originalSummary: product?.summary || '',
      originalHtml: product?.contentHtml || '',
      summary: product?.summary || '',
      contentHtml: product?.contentHtml || '',
      extraText: params.extraPrompt?.trim() || '',
      uploadedFileName: params.uploadedFileName || '',
      uploadedText: params.uploadedText || '',
      keywords: '',
      strategy: 'honest_placeholder',
      enableWebSearch: Boolean(params.enableWebSearch),
      aiReadyContext: null,
      strategyContext: params.strategyContext || null,
      versions: [],
      activeVersionId: '',
      versionAligned: true,
      manualEdited: false,
      refineRounds: 0,
      placeholderCount: 0,
      messages: [
        {
          id: `m-${Date.now()}`,
          role: 'user',
          text: promptText,
          ts: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
        },
      ],
      updatedAt: formatNowTime(),
      autoGenerate: params.autoGenerate !== false,
      initialPrompt: promptText,
    }

    setDrafts((prev) => [nextDraft, ...prev.filter((d) => d.draftId !== draftId)])
    setView({
      name: 'canvas',
      draftId,
      returnTo: params.returnTo || 'war-room',
      openDiff: params.openDiff,
    })
  }, [])

  const openGate2PackInCanvas = useCallback(
    (packId: string) => {
      const targetProdId = packId === 'pack-decay-nut' ? 'nut-0' : 'bolt-1'
      const matched = products.find((p) => p.id === targetProdId) || products[0]
      if (!matched) return
      const isDecay = packId === 'pack-decay-nut'
      openProductCanvas({
        mode: 'optimize',
        product: matched,
        source: 'strategy_handoff',
        returnTo: 'war-room',
        openDiff: !isDecay,
        extraPrompt: isDecay
          ? '修复规格表空单元格，补齐 M12 齿面法兰防松原理与华东自动化成套厂 99.7% 合格率案例，降低 74% 跳出率'
          : '首屏前置 C25 混凝土 Ø12 钻孔规范、25–30 N·m 推荐扭矩与 48h 现货发出承诺，提升 21.9% 有效浏览率',
        strategyContext: isDecay
          ? {
              focusKey: 'decay-nut-0',
              from: 'T+14 效果回流',
              title: '法兰螺母 M12 高跳出二次优化',
              targetUrl: '/product_detail/nut-0.html',
              note: '近 14 天跳出率 74%，补全公称规格表并注入真实交付案例',
              highlights: [
                {
                  tag: '规格补全',
                  label: '补齐空规格表',
                  before: '公称规格 / 法兰外径单元格为空',
                  after: '明确 M12 齿面防松结构与适用标准，缺失项诚实标注',
                },
                {
                  tag: '信任背书',
                  label: '引用脱敏案例',
                  before: '缺少真实客户验证数据',
                  after: '注入知识画像：华东自动化设备成套厂批次合格率 99.7%',
                },
              ],
            }
          : {
              focusKey: 'gate2-bolt-1',
              from: '访客洞察派单 · Gate 1 已批',
              title: '膨胀螺栓 M10×80 首屏止血整改',
              targetUrl: '/product_detail/bolt-1.html',
              note: '主指标已冻住（有效浏览率 · T+7 复盘）；首屏突出钻孔参数、抗腐蚀与 48h 发货周期',
              highlights: [
                {
                  tag: '首屏止血',
                  label: '前置核心承载与钻孔规范',
                  before: '首屏仅有泛泛“品质可靠、技术先进”',
                  after: '首屏清晰呈现 Q235 碳钢镀锌、Ø12 钻孔（C25 以上）、48h 现货直发',
                },
                {
                  tag: '事实溯源',
                  label: '注入 ISO 9001 与质保承诺',
                  before: '无认证与售后说明',
                  after: '自动挂载知识画像：ISO 9001 / CE 认证、12 个月质保与 24h 技术响应',
                },
              ],
            },
      })
    },
    [openProductCanvas, products],
  )

  const openBatchRowInCanvas = useCallback(
    (row: BatchSkuRow) => {
      const matched = products.find((p) => p.id === row.productId) || null
      const draftId = `draft-batch-${row.id}`
      const cleanNote =
        row.risk === 'red'
          ? `红灯处置：${row.riskReason || '请脱敏未授权客户全称后确认发布'}`
          : row.risk === 'yellow'
            ? `黄灯补参：缺失 ${row.placeholderLabels.join('、')}，请补充或剔除后发布`
            : `来自批量审核台抽检精修（绿灯）`

      const v1Label = 'V1'
      const v1Id = `v1-batch-${row.id}`
      const draft: PdpContentDraft = {
        draftId,
        mode: 'optimize',
        source: 'ai_ready_optimize',
        productId: row.productId,
        productName: row.name,
        categoryName: row.category,
        industry: '紧固件',
        originalSummary: matched?.summary || '',
        originalHtml: matched?.contentHtml || row.originalHtml,
        summary: row.summary,
        contentHtml: row.generatedHtml,
        extraText: `材质：${row.material || '待补'}；尺寸：${row.dimension || '待补'}；扭矩：${row.torque || '待补'}`,
        uploadedFileName: '',
        uploadedText: '',
        keywords: '',
        strategy: 'honest_placeholder',
        enableWebSearch: false,
        aiReadyContext: {
          source: 'ai_ready_batch',
          productId: row.productId,
          productName: row.name,
          industry: '紧固件',
          modules: row.qualifiedModules.map((m, idx) => ({
            id: `qm-${idx}`,
            name: m,
            status: 'pass',
          })),
        },
        strategyContext: {
          focusKey: row.id,
          from: '批量审核台 · 单篇精修',
          title: row.name,
          note: cleanNote,
        },
        versions: [
          {
            id: v1Id,
            label: v1Label,
            summary: row.summary,
            html: row.generatedHtml,
            note: '批量并发生成首稿',
            createdAt: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
          },
        ],
        activeVersionId: v1Id,
        versionAligned: true,
        manualEdited: false,
        refineRounds: 0,
        placeholderCount: row.placeholderLabels.length,
        messages: [
          {
            id: `m-br-${Date.now()}`,
            role: 'assistant',
            text: `已从批量审核台载入「${row.name}」。${cleanNote}`,
            versionId: v1Id,
            versionLabel: v1Label,
            ts: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
          },
        ],
        updatedAt: formatNowTime(),
        autoGenerate: false,
      }

      setDrafts((prev) => [draft, ...prev.filter((d) => d.draftId !== draftId)])
      setView({ name: 'canvas', draftId, returnTo: 'batch' })
    },
    [products],
  )

  const openTodoInCanvas = useCallback(
    (todoId: string) => {
      const td = todos.find((x) => x.id === todoId)
      if (!td) return
      const draftId = `draft-todo-${td.id}`
      const existing = drafts.find((d) => d.draftId === draftId)
      if (existing) {
        setView({ name: 'canvas', draftId, returnTo: 'war-room' })
        return
      }
      const cleanName = td.title.replace(/（修正：.*?）/g, '').trim()
      const nextDraft: PdpContentDraft = {
        draftId,
        mode: 'optimize',
        source: 'todo_fix',
        productId: td.id,
        productName: cleanName,
        categoryName: td.type,
        industry: inferIndustry(cleanName),
        originalSummary: td.note,
        originalHtml: td.body || '',
        summary: td.note,
        contentHtml: td.body || '',
        extraText: td.note,
        uploadedFileName: '',
        uploadedText: '',
        keywords: '',
        strategy: 'honest_placeholder',
        enableWebSearch: false,
        aiReadyContext: null,
        strategyContext: {
          todoId: td.id,
          focusKey: td.id,
          from: TODO_SOURCE_LABEL[td.source],
          title: td.title,
          note: td.note,
        },
        versions: [],
        activeVersionId: '',
        versionAligned: true,
        manualEdited: false,
        refineRounds: 0,
        placeholderCount: 0,
        messages: [
          {
            id: `m-td-${Date.now()}`,
            role: 'user',
            text: `处理待办「${td.title}」：${td.note}`,
            ts: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
          },
        ],
        updatedAt: formatNowTime(),
        autoGenerate: true,
      }
      setDrafts((prev) => [nextDraft, ...prev])
      setView({ name: 'canvas', draftId, returnTo: 'war-room' })
    },
    [drafts, todos],
  )

  const openExistingDraft = useCallback(
    (draftId: string, returnTo: 'war-room' | 'batch' | 'assets' | 'topic-cluster' = 'assets') => {
      setDraftsDrawerOpen(false)
      setView({ name: 'canvas', draftId, returnTo })
    },
    [],
  )

  const saveDraft = useCallback((updated: PdpContentDraft) => {
    setDrafts((prev) => {
      const stamped = {
        ...updated,
        updatedAt: formatNowTime(),
        autoGenerate: updated.versions.length === 0 && updated.autoGenerate,
      }
      const exists = prev.some((d) => d.draftId === updated.draftId)
      return exists ? prev.map((d) => (d.draftId === updated.draftId ? stamped : d)) : [stamped, ...prev]
    })
  }, [])

  const deleteDraft = useCallback((draftId: string) => {
    setDrafts((prev) => prev.filter((d) => d.draftId !== draftId))
    setView((cur) => (cur.name === 'canvas' && cur.draftId === draftId ? { name: 'war-room' } : cur))
  }, [])

  const publishProductDraft = useCallback(
    ({
      draftId,
      cleanSummary,
      cleanHtml,
    }: {
      draftId: string
      cleanSummary: string
      cleanHtml: string
    }): ProductRecord | null => {
      const target = drafts.find((d) => d.draftId === draftId)
      if (!target) return null

      const nowStr = formatNowTime()
      let publishedRecord: ProductRecord | null = null

      setProducts((prev) => {
        const exists = prev.some((p) => p.id === target.productId)
        if (exists) {
          return prev.map((p) => {
            if (p.id !== target.productId) return p
            publishedRecord = {
              ...p,
              summary: cleanSummary,
              contentHtml: cleanHtml,
              aiOptimized: true,
              contentThin: false,
              publishTime: nowStr,
              publishedAt: TODAY,
            }
            return publishedRecord
          })
        }
        publishedRecord = {
          id: target.productId,
          name: target.productName,
          code: `YT-${Math.floor(1000 + Math.random() * 9000)}`,
          category: target.categoryName || target.industry || '紧固件',
          industry: target.industry || '紧固件',
          publishedAt: TODAY,
          publishTime: nowStr,
          views: 0,
          visible: true,
          thumb: 'bolt',
          summary: cleanSummary,
          contentHtml: cleanHtml,
          aiOptimized: true,
          contentThin: false,
        }
        return [publishedRecord, ...prev]
      })

      setAiCompliantCount((c) => Math.min(TOTAL_SITE_SKUS, c + 1))
      setCreditsBalance((b) => Math.max(0, b - 1))
      setCreditsUsed((u) => u + 1)
      setHandoverLogCount((h) => h + 1)

      // 同步批量台中的对应红/黄灯行状态为绿灯已发布
      setBatchJob((prev) => ({
        ...prev,
        rows: prev.rows.map((r) =>
          r.productId === target.productId
            ? { ...r, risk: 'green', riskReason: undefined, placeholderLabels: [], published: true, generatedHtml: cleanHtml, summary: cleanSummary }
            : r,
        ),
      }))

      // 同步更新作战台对应待办包
      setPacks((prev) =>
        prev.map((p) => (p.targetId === target.productId ? { ...p, status: 'done' } : p)),
      )

      // 同步更新内容资产库
      setAssets((prev) => {
        const idx = prev.findIndex((a) => a.productId === target.productId || a.title === target.productName)
        const nextRow: ContentAsset = {
          id: idx >= 0 ? prev[idx].id : `asset-pub-${Date.now()}`,
          title: target.productName,
          skuCode: idx >= 0 ? prev[idx].skuCode : undefined,
          productId: target.productId,
          type: 'product',
          sourceLabel: target.strategyContext?.from || '内容中心精修画布',
          progress: 'published',
          versionTag: '已上线',
          updatedAt: nowStr,
          knowledgeDep: 'complete',
          knowledgeDepText: '事实 100% 完整',
          langs: { zh: 'published', en: idx >= 0 ? prev[idx].langs.en || 'missing' : 'missing' },
          metricTag: '刚发布 · T+7 自动复盘已开启',
          metricTone: 'ok',
        }
        if (idx >= 0) return prev.map((a, i) => (i === idx ? nextRow : a))
        return [nextRow, ...prev]
      })

      setItems((prev) => [
        {
          id: `pdp-pub-${Date.now()}`,
          title: `${target.productName} — 产品详情`,
          type: 'prod',
          date: TODAY,
          status: 'published',
          tid: '',
          strat: ['eeat', 'geo'],
          body: cleanHtml,
        },
        ...prev,
      ])
      setStats((prev) => ({
        ...prev,
        total: prev.total + 1,
        thisWeek: prev.thisWeek + 1,
        thisMonth: prev.thisMonth + 1,
        fixed: target.mode === 'optimize' ? prev.fixed + 1 : prev.fixed,
      }))

      if (target.strategyContext?.todoId) {
        setTodos((prev) => prev.filter((x) => x.id !== target.strategyContext!.todoId))
      }

      setDrafts((prev) => prev.filter((d) => d.draftId !== draftId))

      if (window.parent && window.parent !== window) {
        const missingModuleIds = (target.aiReadyContext?.modules || [])
          .filter((m) => m.status === 'missing')
          .map((m) => m.id)

        window.parent.postMessage(
          {
            type: 'growth-product-published',
            productId: target.productId,
            productName: target.productName,
            categoryName: target.categoryName,
            industry: target.industry,
            summary: cleanSummary,
            contentHtml: cleanHtml,
            fromAiReady: target.source === 'ai_ready_optimize',
            moduleIds: missingModuleIds,
            strategyFocusKey: target.strategyContext?.focusKey,
          },
          '*',
        )

        if (target.strategyContext?.focusKey) {
          window.parent.postMessage(
            {
              type: 'growth-flow-update',
              action: 'publish',
              focusKey: target.strategyContext.focusKey,
              title: target.strategyContext.title || target.productName,
            },
            '*',
          )
        }
      }

      return publishedRecord
    },
    [drafts],
  )

  const createTopicClusterFromPrompt = useCallback(
    (prompt: string): TopicCluster => {
      const clean = prompt.trim() || '不锈钢高强紧固件防腐与选型专题'
      const shortTitle = clean.length > 26 ? `${clean.slice(0, 26)}…` : clean
      const cluster: TopicCluster = {
        id: `cluster-${Date.now()}`,
        title: `专题矩阵：${shortTitle}`,
        sourceLabel: '运营主动规划',
        anchorProductId: 'bolt-0',
        anchorProductName: '六角螺栓 M8×30 / 膨胀螺栓 M10×80',
        publishChannel: '选型指南 / 常见问题',
        sites: ['中文站', '英语站'],
        cadence: '每周三、六 10:00（4 篇确定性矩阵）',
        autoGreenGate: true,
        status: 'active',
        items: [
          {
            id: `tc-new-1-${Date.now()}`,
            seq: 1,
            title: `${shortTitle} — 核心标准与工况选型指南`,
            targetKeyword: '选型指南 / 工况适配',
            contentType: '选型指南',
            factStatus: 'ready',
            factDetail: '已自动命中企业知识画像 6 项事实',
            scheduledDate: '2026-12-20',
            status: 'scheduled',
            risk: 'green',
          },
          {
            id: `tc-new-2-${Date.now()}`,
            seq: 2,
            title: `${shortTitle} — 常见材质与防腐工艺成本对比`,
            targetKeyword: '材质对比 / 防腐等级',
            contentType: '对比文章',
            factStatus: 'ready',
            factDetail: '已命中镀锌 ≥48h / 达克罗 ≥500h 工艺事实',
            scheduledDate: '2026-12-23',
            status: 'scheduled',
            risk: 'green',
          },
          {
            id: `tc-new-3-${Date.now()}`,
            seq: 3,
            title: `${shortTitle} — 采购与工程验收高频 FAQ（3 条）`,
            targetKeyword: '采购 FAQ / 批次检验',
            contentType: '官网FAQ',
            factStatus: 'ready',
            factDetail: '100% 来源官网现有产品与售后档案',
            scheduledDate: '2026-12-27',
            status: 'scheduled',
            risk: 'green',
          },
          {
            id: `tc-new-4-${Date.now()}`,
            seq: 4,
            title: `${shortTitle} — 非标定制图纸与最小起订量说明`,
            targetKeyword: '非标定制 / MOQ',
            contentType: '选型指南',
            factStatus: 'missing_fact',
            factDetail: '缺 1 项事实：非标定制最小起订量与打样周期',
            scheduledDate: '2026-12-30',
            status: 'pending_fill',
            risk: 'yellow',
          },
        ],
      }
      setTopicClusters((prev) => [cluster, ...prev])
      showToast(`已生成确定性专题矩阵（4 篇），发射前 24h 自动跑事实门禁，绝不盲发水文`)
      return cluster
    },
    [showToast],
  )

  const resolveClusterItemFact = useCallback(
    (clusterId: string, itemId: string, suppliedFact: string) => {
      const val = suppliedFact.trim()
      if (!val) return
      setTopicClusters((prev) =>
        prev.map((c) => {
          if (c.id !== clusterId) return c
          return {
            ...c,
            items: c.items.map((it) =>
              it.id === itemId
                ? {
                    ...it,
                    factStatus: 'ready',
                    factDetail: `已补充事实：${val}`,
                    status: 'scheduled',
                    risk: 'green',
                  }
                : it,
            ),
          }
        }),
      )
      addKnowledgeFact({
        domain: 'product',
        label: '专题补录业务事实',
        value: val,
        quote: `“${val}”（来自专题排产事实补齐，已同步沉淀）`,
        sourceLabel: '专题排产 · 生产即沉淀',
      })
      showToast('缺失事实已补齐并同步沉淀进企业知识库，该篇目已转为 [绿灯] 排期')
    },
    [addKnowledgeFact, showToast],
  )

  const toggleClusterPause = useCallback((clusterId: string) => {
    setTopicClusters((prev) =>
      prev.map((c) =>
        c.id === clusterId ? { ...c, status: c.status === 'paused' ? 'active' : 'paused' } : c,
      ),
    )
  }, [])

  const run24hGatePrecheck = useCallback(
    (clusterId: string): string => {
      const cluster = topicClusters.find((c) => c.id === clusterId)
      if (!cluster) return ''
      const greenCount = cluster.items.filter((i) => i.status === 'scheduled' && i.risk === 'green').length
      const blockedCount = cluster.items.filter((i) => i.risk !== 'green' && i.status !== 'published').length
      const msg = `24h 预检完成：${greenCount} 篇 [绿灯] 可按期自动上线；${blockedCount} 篇因缺事实/缺授权已自动拦截，已推送至「作战台」待人工处理`
      showToast(msg)
      return msg
    },
    [showToast, topicClusters],
  )

  const deriveEnglishAsset = useCallback(
    (assetId: string) => {
      setAssets((prev) =>
        prev.map((a) =>
          a.id === assetId
            ? {
                ...a,
                langs: { ...a.langs, en: 'draft' },
                metricTag: '已按术语库派生英语站草稿（待核对发布）',
                metricTone: 'info',
              }
            : a,
        ),
      )
      showToast('已按企业术语库（Hex Bolt / Expansion Anchor）锁定专业译名，生成英语站草稿')
    },
    [showToast],
  )

  const deriveFaqsFromProduct = useCallback(
    (productName: string) => {
      const nowStr = formatNowTime()
      setAssets((prev) => [
        {
          id: `asset-faq-derived-${Date.now()}`,
          title: `${productName} 采购选型与安装高频问答（3 条）`,
          type: 'faq',
          sourceLabel: '单篇详情一源多用派生',
          progress: 'published',
          versionTag: '已上线 · JSON-LD',
          updatedAt: nowStr,
          knowledgeDep: 'complete',
          knowledgeDepText: '100% 源自已发布详情页',
          langs: { zh: 'published', en: 'missing' },
          metricTag: '已同步写入官网常见问题并生效',
          metricTone: 'ok',
        },
        ...prev,
      ])
      setSinglePointStatus((prev) => ({
        ...prev,
        faqPublished: Math.min(prev.faqTarget, prev.faqPublished + 3),
      }))
      showToast(`已基于「${productName}」拆出 3 条官网 FAQ 并同步至内容资产库`)
    },
    [showToast],
  )

  const completeFaqSinglePoint = useCallback(() => {
    const missing = Math.max(0, singlePointStatus.faqTarget - singlePointStatus.faqPublished)
    if (missing === 0) return
    const nowStr = formatNowTime()
    setSinglePointStatus((prev) => ({ ...prev, faqPublished: prev.faqTarget }))
    setHandoverLogCount((h) => h + 1)
    setAssets((prev) => [
      {
        id: `asset-faq-inc-${Date.now()}`,
        title: `官网增量 FAQ 补齐包（新增 ${missing} 条 · 达标 20/20 条）`,
        type: 'faq',
        sourceLabel: 'AI Ready 单点工具（增量生成）',
        progress: 'published',
        versionTag: '20/20 达标',
        updatedAt: nowStr,
        knowledgeDep: 'complete',
        knowledgeDepText: '100% 来源官网已有页面 · 自动去重',
        langs: { zh: 'published', en: 'missing' },
        metricTag: '已写入常见问题 · JSON-LD 已生效',
        metricTone: 'ok',
      },
      ...prev,
    ])
    showToast(`单点 FAQ 引擎已基于官网语料增量生成 ${missing} 条并发布（20/20 达标），已同步写入客户交接单`)
  }, [showToast, singlePointStatus.faqPublished, singlePointStatus.faqTarget])

  const extractCertSinglePoint = useCallback(() => {
    if (singlePointStatus.certExtracted) return
    const nowStr = formatNowTime()
    setSinglePointStatus((prev) => ({ ...prev, certPendingCount: 0, certExtracted: true }))
    setHandoverLogCount((h) => h + 1)
    addKnowledgeFact({
      domain: 'certificate',
      label: 'ISO 9001:2015 证书结构化档案',
      value: '证书号 CN-2025-YT8891 · 发证机构：中质协质量保证中心 · 有效期至 2028-06 · 附国家认监委官方核验操作指引',
      quote: '“通过荣誉资质应用(196602)看图提取：证书编号 CN-2025-YT8891，有效期至 2028-06，支持官方查验。”',
      sourceLabel: '荣誉资质应用 (196602) 沉淀',
    })
    setAssets((prev) =>
      prev.map((a) =>
        a.id === 'asset-cert-iso'
          ? {
              ...a,
              progress: 'published',
              versionTag: '4 张已结构化',
              updatedAt: nowStr,
              knowledgeDep: 'complete',
              knowledgeDepText: '已生成表格与官方核验指引，并反哺知识库',
              langs: { zh: 'published' },
              metricTag: 'AI Ready 资质项已达标 · 全站可引用',
              metricTone: 'ok',
            }
          : a,
      ),
    )
    showToast('荣誉资质(196602)已提取 4 张证书结构化表格与官方核验链接，并自动沉淀入企业知识库')
  }, [addKnowledgeFact, showToast, singlePointStatus.certExtracted])

  const openInPortalProduct = useCallback(
    (params: {
      mode: 'edit' | 'create'
      productId?: string
      productName: string
      categoryName?: string
      industry?: string
      summary: string
      contentHtml: string
    }) => {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(
          {
            type: 'growth-open-portal-product',
            mode: params.mode,
            product: {
              id: params.productId || '',
              title: params.productName,
              categoryName: params.categoryName || params.industry || '紧固件',
              industry: params.industry || '',
              summary: params.summary,
              contentHtml: params.contentHtml,
            },
          },
          '*',
        )
      } else {
        showToast(`已准备带入数字门户「${params.productName}」编辑页（独立预览模式下已模拟联动）`)
      }
    },
    [showToast],
  )

  const returnToAiReady = useCallback(
    (productId?: string) => {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'growth-return-ai-ready', productId }, '*')
        return
      }
      setView({ name: 'war-room' })
    },
    [],
  )

  const returnToGrowthHome = useCallback(() => {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'growth-navigate', view: 'dashboard' }, '*')
      return
    }
    setView({ name: 'war-room' })
  }, [])

  // —— 保留原任务与待办兼容方法 ——
  const confirmDirection = (id: string) => {
    const d = directions.find((x) => x.id === id)
    if (!d) return
    setDirections((prev) => prev.map((x) => (x.id === id ? { ...x, status: 'confirmed' } : x)))
    setTasks((prev) => [
      {
        id: 'tk' + Date.now(),
        taskNo: genTaskNo(),
        title: d.title,
        from: 'agent',
        status: 'active',
        app: d.app,
        col: d.col,
        freqText: d.freqText,
        countText: d.countText,
        start: TODAY,
        createdAt: TODAY,
        next: d.freqText === '仅一次' ? '' : addDays(TODAY, 7),
        topic: d.topic,
        kw: d.kw,
        note: '智能体依据已确认的选题方向自动排产',
        imgOn: false,
        mode: 'review',
        map: [],
        strat: ['eeat', 'geo'],
      },
      ...prev,
    ])
  }

  const createTask = (
    t: Omit<PublishTask, 'id' | 'from' | 'status' | 'taskNo' | 'createdAt'>,
    status: TaskStatus = 'active',
    strategyFocusKey?: string,
  ): string => {
    const tid = 'tk' + Date.now()
    setTasks((prev) => [
      { ...t, id: tid, taskNo: genTaskNo(), createdAt: TODAY, from: strategyFocusKey ? 'agent' : 'manual', status },
      ...prev,
    ])
    return tid
  }

  const cancelTask = (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id))
    setItems((prev) => prev.filter((x) => x.tid !== id || x.status === 'published'))
  }

  const togglePauseTask = (id: string) => {
    setTasks((prev) =>
      prev.map((t) => (t.id !== id ? t : { ...t, status: t.status === 'paused' ? 'active' : 'paused' })),
    )
  }

  const setTaskStatus = (id: string, status: TaskStatus) => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, status } : t)))
  }

  const publishTodo = (id: string) => {
    const td = todos.find((x) => x.id === id)
    if (!td) return
    setTodos((prev) => prev.filter((x) => x.id !== id))
    setItems((prev) => [
      {
        id: 'todo-' + id,
        title: td.title,
        type: typeKey(td.type),
        date: TODAY,
        status: 'published',
        tid: '',
        strat: td.strat.map(stratKey),
        body: td.body || '',
      },
      ...prev,
    ])
  }

  const rejectTodo = (id: string) => {
    const td = todos.find((x) => x.id === id)
    if (!td) return
    setTodos((prev) => prev.filter((x) => x.id !== id))
  }

  const cancelFix = (id: string) => {
    setTodos((prev) => prev.map((x) => (x.id === id ? { ...x, fixStatus: '已取消' } : x)))
  }

  const reopenFix = (id: string) => {
    setTodos((prev) => prev.map((x) => (x.id === id ? { ...x, fixStatus: '重新生成中' } : x)))
  }

  const gotoKb = (id: string) => {
    const td = todos.find((x) => x.id === id)
    if (!td) return
    showToast(`请补充知识库「${td.kbName}」后继续`)
  }

  const continueAfterKb = (id: string) => {
    setTodos((prev) => prev.map((x) => (x.id === id ? { ...x, needKb: false } : x)))
  }

  const value: StoreState = {
    roleMode,
    setRoleMode,
    knowledgeFacts,
    addKnowledgeFact,
    packs,
    deferPack,
    completePack,
    batchJob,
    updateBatchJob,
    publishBatchGreenItems,
    topicClusters,
    createTopicClusterFromPrompt,
    resolveClusterItemFact,
    toggleClusterPause,
    run24hGatePrecheck,
    assets,
    deriveEnglishAsset,
    deriveFaqsFromProduct,
    singlePointStatus,
    completeFaqSinglePoint,
    extractCertSinglePoint,
    aiCompliantCount,
    totalSiteSkus: TOTAL_SITE_SKUS,
    creditsBalance,
    creditsUsed,
    handoverLogCount,
    newCreationOpen,
    setNewCreationOpen,
    toastMessage,
    showToast,
    tasks,
    items,
    todos,
    directions,
    strategies: STRATEGIES,
    publishLogs: PUBLISH_LOGS,
    stats,
    today: TODAY,
    store,
    products,
    drafts,
    draftsDrawerOpen,
    setDraftsDrawerOpen,
    view,
    handoffTitle,
    handoffIntent,
    navigate,
    openProductCanvas,
    openBatchRowInCanvas,
    openGate2PackInCanvas,
    openTodoInCanvas,
    openExistingDraft,
    saveDraft,
    deleteDraft,
    publishProductDraft,
    openInPortalProduct,
    returnToAiReady,
    returnToGrowthHome,
    confirmDirection,
    createTask,
    cancelTask,
    togglePauseTask,
    setTaskStatus,
    publishTodo,
    rejectTodo,
    cancelFix,
    reopenFix,
    gotoKb,
    continueAfterKb,
    pendingOpsCount,
  }

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreState {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore must be used within StoreProvider')
  return ctx
}

function addDays(date: string, n: number): string {
  const d = new Date(date)
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}

function genTaskNo(): string {
  return String(Math.floor(1000000000 + Math.random() * 9000000000))
}

function typeKey(label: string): string {
  const map: Record<string, string> = { 产品管理: 'prod', 常见问题: 'blog', 新闻资讯: 'news', 企业图册: 'case' }
  return map[label] || 'prod'
}

function stratKey(name: string): string {
  const map: Record<string, string> = { 'EEAT 强化': 'eeat', 'GEO 4 项': 'geo', 红线自检: 'red', 权威信源: 'auth' }
  return map[name] || 'geo'
}

export { taskOf, typeLabel, stratName }

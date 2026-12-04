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
  type StrategyContextPayload,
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

// —— 任务状态判定（五态）：草稿 / 未开始 / 进行中 / 已暂停 / 已完成 ——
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
  if (/螺栓|螺母|垫圈|锚栓|紧固/.test(name)) return '紧固件'
  if (/轮胎/.test(name)) return '轮胎制造'
  return '通用工业品'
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
        text: `从 AI Ready 发起「${name}」产品详情优化（行业锁定：${industry}${suppliedLines ? `；已带入补充资料` : ''}）`,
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
  const matched =
    products.find((p) => task.title?.includes(p.name)) || null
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
    categoryName: matched?.category || '产品管理',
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
      from: task.from || '访客洞察与策略',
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
        text: `承接「${task.from || '访客洞察策略'}」优化任务：${task.title}`,
        ts: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
      },
    ],
    updatedAt: formatNowTime(),
    autoGenerate: true,
  }
}

export type View =
  | { name: 'create'; prefillPlan?: ParsedPublishPlan; strategyFocusKey?: string }
  | { name: 'canvas'; draftId: string }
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
}

interface StoreState {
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
  // 产品详情创作与草稿
  openProductCanvas: (params: OpenProductCanvasParams) => void
  openTodoInCanvas: (todoId: string) => void
  openExistingDraft: (draftId: string) => void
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
  // 原 5178 任务与待办能力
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
        view: { name: 'canvas', draftId: draft.draftId } as View,
      }
    }
    if (initialHandoffTask) {
      const isPlan =
        initialHandoffTask.focusKey === 't-plan' ||
        /计划|每周|持续发布|专栏/.test(initialHandoffTask.title || '')
      if (isPlan) {
        const plan = parsePublishPlanPrompt(
          `${initialHandoffTask.title} ${initialHandoffTask.summary || ''}`,
        )
        return {
          drafts: savedDrafts,
          view: {
            name: 'create',
            prefillPlan: plan,
            strategyFocusKey: initialHandoffTask.focusKey || initialHandoffTask.id,
          } as View,
        }
      }
      if (initialHandoffTask.intent === 'list') {
        return { drafts: savedDrafts, view: { name: 'task-list' } as View }
      }
      const draft = buildStrategyDraft(initialHandoffTask, initialProducts)
      const merged = [draft, ...savedDrafts.filter((d) => d.draftId !== draft.draftId)]
      return {
        drafts: merged,
        view: { name: 'canvas', draftId: draft.draftId } as View,
      }
    }
    return { drafts: savedDrafts, view: { name: 'create' } as View }
  }, [initialHandoffTask, initialPdpOptimize, initialProducts])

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
            setView({ name: 'canvas', draftId: draft.draftId })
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
                    category: item.categoryName || item.category || '产品中心',
                    industry: item.industry || '通用工业品',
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

  const pendingOpsCount = useMemo(() => {
    const pendingDirections = directions.filter((d) => d.status === 'pending').length
    const activeTodos = todos.filter((t) => t.fixStatus !== '已完成' && t.fixStatus !== '已取消').length
    return pendingDirections + activeTodos
  }, [directions, todos])

  const openProductCanvas = useCallback(
    (params: OpenProductCanvasParams) => {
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
        source: 'content_center',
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
        strategyContext: null,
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
      setView({ name: 'canvas', draftId })
    },
    [],
  )

  const openTodoInCanvas = useCallback(
    (todoId: string) => {
      const td = todos.find((x) => x.id === todoId)
      if (!td) return
      const draftId = `draft-todo-${td.id}`
      const existing = drafts.find((d) => d.draftId === draftId)
      if (existing) {
        setView({ name: 'canvas', draftId })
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
      setView({ name: 'canvas', draftId })
    },
    [drafts, todos],
  )

  const openExistingDraft = useCallback((draftId: string) => {
    setDraftsDrawerOpen(false)
    setView({ name: 'canvas', draftId })
  }, [])

  const saveDraft = useCallback((updated: PdpContentDraft) => {
    setDrafts((prev) => {
      const stamped = {
        ...updated,
        updatedAt: formatNowTime(),
        autoGenerate: updated.versions.length === 0 && updated.autoGenerate,
      }
      const exists = prev.some((d) => d.draftId === updated.draftId)
      return exists
        ? prev.map((d) => (d.draftId === updated.draftId ? stamped : d))
        : [stamped, ...prev]
    })
  }, [])

  const deleteDraft = useCallback(
    (draftId: string) => {
      setDrafts((prev) => prev.filter((d) => d.draftId !== draftId))
      setView((cur) => (cur.name === 'canvas' && cur.draftId === draftId ? { name: 'create' } : cur))
    },
    [],
  )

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
          category: target.categoryName || target.industry || '产品中心',
          industry: target.industry || '通用工业品',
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

      // 同步计入内容中心已发布台账与统计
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

      // 若来源于待办，清除对应待办项
      if (target.strategyContext?.todoId) {
        setTodos((prev) => prev.filter((x) => x.id !== target.strategyContext!.todoId))
      }

      // 发布完成后从草稿箱移除
      setDrafts((prev) => prev.filter((d) => d.draftId !== draftId))

      // 通知 5176 宿主同步 AI Ready、增长首页与 5174 产品库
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
              categoryName: params.categoryName || params.industry || '产品中心',
              industry: params.industry || '',
              summary: params.summary,
              contentHtml: params.contentHtml,
            },
          },
          '*',
        )
      }
    },
    [],
  )

  const returnToAiReady = useCallback((productId?: string) => {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'growth-return-ai-ready', productId }, '*')
      return
    }
    setView({ name: 'create' })
  }, [])

  const returnToGrowthHome = useCallback(() => {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'growth-navigate', view: 'dashboard' }, '*')
      return
    }
    setView({ name: 'ops' })
  }, [])

  // —— 原 5178 任务与待办动作 ——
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
    if (strategyFocusKey && window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'growth-flow-update',
          action: 'publish',
          focusKey: strategyFocusKey,
          title: t.title,
        },
        '*',
      )
    }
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
    setStats((prev) => ({
      ...prev,
      total: prev.total + 1,
      thisWeek: prev.thisWeek + 1,
      thisMonth: prev.thisMonth + 1,
      fixed: td.source === 'behavior-fix' ? prev.fixed + 1 : prev.fixed,
    }))
  }

  const rejectTodo = (id: string) => {
    const td = todos.find((x) => x.id === id)
    if (!td) return
    setTodos((prev) => prev.filter((x) => x.id !== id))
    setItems((prev) => [
      {
        id: 'todo-' + id,
        title: td.title,
        type: typeKey(td.type),
        date: TODAY,
        status: 'rejected',
        tid: '',
        strat: td.strat.map(stratKey),
        body: '',
      },
      ...prev,
    ])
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
    alert('已打开知识库产品，请在「' + td.kbName + '」中补充对应内容')
  }

  const continueAfterKb = (id: string) => {
    setTodos((prev) => prev.map((x) => (x.id === id ? { ...x, needKb: false } : x)))
  }

  const value: StoreState = {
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

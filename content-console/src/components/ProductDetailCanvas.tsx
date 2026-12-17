import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUp,
  Bold,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Columns2,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  List,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  Quote,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Wand2,
  X,
} from 'lucide-react'
import {
  SITE_PROFILE_ARCHIVE,
  createTraceId,
  readPdpTelemetry,
  trackPdpEvent,
  type CanvasChatMessage,
  type DraftVersion,
  type PdpContentDraft,
  type SiteProfileField,
  type TelemetryEntry,
} from '../pdp/catalog'
import {
  INDUSTRY_OPTIONS,
  countPlaceholders,
  extractExistingImages,
  generateProductDetail,
  refineWholeDraft,
  stripPreviewMarkup,
} from '../pdp/generator'
import { useStore } from '../store'

const QUICK_REFINES = ['参数转对比表格', '精简全文', '语气更偏技术专业', '补充选型 FAQ']

const PRODUCT_SITE_ORIGIN = 'https://www.demo-cnc-oem.com'

function encodeJsonBase64Url(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value))
  let binary = ''
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte)
  })
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const SOURCE_BADGE: Record<PdpContentDraft['source'], string> = {
  content_center: '内容中心发起',
  ai_ready_optimize: '来自 AI Ready 诊断',
  strategy_handoff: '来自访客洞察策略',
  todo_fix: '来自策略修改待办',
}

function customerOriginalVersion(draft: PdpContentDraft): DraftVersion {
  return {
    id: `v0-${draft.productId}`,
    label: 'V0',
    summary: draft.originalSummary || '',
    html: draft.originalHtml || '',
    note: '客户原文',
    createdAt: '',
  }
}

function withCustomerOriginal(draft: PdpContentDraft, versions: DraftVersion[]) {
  return [customerOriginalVersion(draft), ...versions.filter((item) => item.label !== 'V0')]
}

function buildGenerationSteps(enableWebSearch: boolean): string[] {
  const steps = [
    '读取 L1 单品资料、原正文与全部图片并锁定原图地址',
    '注入 L2 网站画像 6 项与 L3 行业/SEO 规范',
  ]
  if (enableWebSearch) {
    steps.push('L4 外部联网检索同品类结构与高频 FAQ（超时上限 2 分钟）')
  }
  steps.push('生成产品摘要与结构化 HTML 正文并执行格式清洗')
  return steps
}

interface Snapshot {
  summary: string
  html: string
  activeVersionId: string
  versionAligned: boolean
  label: string
}

export function ProductDetailCanvas({
  draftId,
  returnTo = 'war-room',
  initialDiffOpen = false,
}: {
  draftId: string
  returnTo?: 'war-room' | 'batch' | 'assets' | 'topic-cluster'
  initialDiffOpen?: boolean
}) {
  const {
    drafts,
    assets,
    saveDraft,
    publishProductDraft,
    openInPortalProduct,
    returnToAiReady,
    returnToGrowthHome,
    addKnowledgeFact,
    deriveEnglishAsset,
    deriveFaqsFromProduct,
    showToast,
    navigate,
  } = useStore()

  const liveDraft = useMemo(
    () => drafts.find((d) => d.draftId === draftId) || null,
    [drafts, draftId],
  )
  const [cachedDraft, setCachedDraft] = useState<PdpContentDraft | null>(liveDraft)

  useEffect(() => {
    if (liveDraft) {
      setCachedDraft(liveDraft)
    } else if (cachedDraft && cachedDraft.draftId !== draftId) {
      setCachedDraft(null)
    }
  }, [liveDraft, draftId, cachedDraft])

  const draft = liveDraft || (cachedDraft?.draftId === draftId ? cachedDraft : null)

  if (!draft) {
    return (
      <div className="cc-canvas-missing">
        <p>该草稿已发布或已被删除。</p>
        <button type="button" className="btn btn-primary" onClick={() => navigate({ name: 'war-room' })}>
          返回作战台
        </button>
      </div>
    )
  }

  const backTargetLabel =
    returnTo === 'batch'
      ? '返回批量审核台'
      : returnTo === 'assets'
        ? '返回内容资产库'
        : returnTo === 'topic-cluster'
          ? '返回专题排产'
          : '返回作战台'

  const handleBack = () => {
    if (returnTo === 'batch') navigate({ name: 'batch', initialStep: 3 })
    else if (returnTo === 'assets') navigate({ name: 'assets' })
    else if (returnTo === 'topic-cluster') navigate({ name: 'topic-cluster' })
    else navigate({ name: 'war-room' })
  }

  return (
    <CanvasInner
      key={draft.draftId}
      initialDraft={draft}
      backLabel={backTargetLabel}
      initialDiffOpen={initialDiffOpen}
      onSaveDraft={saveDraft}
      onPublish={publishProductDraft}
      onOpenInPortal={openInPortalProduct}
      onReturnAiReady={returnToAiReady}
      onReturnGrowthHome={returnToGrowthHome}
      onAddKnowledgeFact={addKnowledgeFact}
      onDeriveEnglish={() => {
        const matched = assets.find((a) => a.productId === draft.productId || a.title === draft.productName)
        if (matched) deriveEnglishAsset(matched.id)
        else showToast(`已按企业术语库派生「${draft.productName}」英语站草稿，可在内容资产库查看`)
      }}
      onDeriveFaqs={() => deriveFaqsFromProduct(draft.productName)}
      onBack={handleBack}
      onContinueNext={() => navigate({ name: 'war-room' })}
      onGoOps={() => navigate({ name: 'assets' })}
    />
  )
}

function CanvasInner({
  initialDraft,
  backLabel,
  initialDiffOpen,
  onSaveDraft,
  onPublish,
  onOpenInPortal,
  onReturnAiReady,
  onReturnGrowthHome,
  onAddKnowledgeFact,
  onDeriveEnglish,
  onDeriveFaqs,
  onBack,
  onContinueNext,
  onGoOps,
}: {
  initialDraft: PdpContentDraft
  backLabel: string
  initialDiffOpen: boolean
  onSaveDraft: (d: PdpContentDraft) => void
  onPublish: (p: { draftId: string; cleanSummary: string; cleanHtml: string }) => unknown
  onOpenInPortal: (p: {
    mode: 'edit' | 'create'
    productId?: string
    productName: string
    categoryName?: string
    industry?: string
    summary: string
    contentHtml: string
  }) => void
  onReturnAiReady: (productId?: string) => void
  onReturnGrowthHome: () => void
  onAddKnowledgeFact: (fact: {
    domain: 'company' | 'product' | 'case' | 'term' | 'certificate'
    label: string
    value: string
    quote: string
    sourceLabel: string
  }) => void
  onDeriveEnglish: () => void
  onDeriveFaqs: () => void
  onBack: () => void
  onContinueNext: () => void
  onGoOps: () => void
}) {
  const existingImages = useMemo(
    () => extractExistingImages(initialDraft.originalHtml),
    [initialDraft.originalHtml],
  )
  const hasExistingContent = Boolean(
    initialDraft.originalSummary.trim() ||
      initialDraft.originalHtml.replace(/<[^>]+>/g, '').trim(),
  )
  const hasAiReadySupplied = Boolean(
    initialDraft.aiReadyContext?.supplied &&
      Object.keys(initialDraft.aiReadyContext.supplied).length > 0,
  )

  // L1~L4 输入与策略配置
  const [payloadError, setPayloadError] = useState(
    Boolean(initialDraft.aiReadyContext?.payloadError),
  )
  const [configOpen, setConfigOpen] = useState(false)
  const [leftCollapsed, setLeftCollapsed] = useState(false)
  const [extraText, setExtraText] = useState(initialDraft.extraText || '')
  const [uploadedFileName, setUploadedFileName] = useState(initialDraft.uploadedFileName || '')
  const [uploadedText, setUploadedText] = useState(initialDraft.uploadedText || '')
  const [profileFields, setProfileFields] = useState<SiteProfileField[]>(() =>
    SITE_PROFILE_ARCHIVE.fields.map((f) => ({ ...f, enabled: true })),
  )
  const [industry, setIndustry] = useState(initialDraft.industry || '紧固件')
  const [keywords, setKeywords] = useState(initialDraft.keywords || '')
  const [enableWebSearch, setEnableWebSearch] = useState(initialDraft.enableWebSearch)
  const [strategy, setStrategy] = useState<'honest_placeholder' | 'general_draft'>(
    initialDraft.strategy || 'honest_placeholder',
  )

  // 生成阶段状态
  const [phase, setPhase] = useState<'idle' | 'generating' | 'ready'>(
    initialDraft.versions.length > 0 ? 'ready' : 'idle',
  )
  const [stepIndex, setStepIndex] = useState(0)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [traceId, setTraceId] = useState(() => createTraceId())

  // 成稿与版本状态
  const [draftSummary, setDraftSummary] = useState(initialDraft.summary || '')
  const [contentHtml, setContentHtml] = useState(initialDraft.contentHtml || '')
  const [versions, setVersions] = useState<DraftVersion[]>(() => withCustomerOriginal(initialDraft, initialDraft.versions || []))
  const [activeVersionId, setActiveVersionId] = useState(initialDraft.activeVersionId || '')
  const [versionAligned, setVersionAligned] = useState(initialDraft.versionAligned ?? true)
  const [manualEdited, setManualEdited] = useState(initialDraft.manualEdited)
  const [refineRounds, setRefineRounds] = useState(initialDraft.refineRounds || 0)
  const [placeholderCount, setPlaceholderCount] = useState(() =>
    countPlaceholders(initialDraft.contentHtml || '', initialDraft.summary || ''),
  )
  const [keptQualified, setKeptQualified] = useState<string[]>([])
  const [statusNotice, setStatusNotice] = useState('')
  const [history, setHistory] = useState<Snapshot[]>([])
  const [messages, setMessages] = useState<CanvasChatMessage[]>(initialDraft.messages || [])

  // 微调输入
  const [refineInput, setRefineInput] = useState('')
  const [refineBusy, setRefineBusy] = useState(false)

  // 占位符内联填空 & 发布防呆 & 发布成功态
  const [fillingChip, setFillingChip] = useState<{
    label: string
    value: string
    nodeIndex: number
  } | null>(null)
  const [interceptAction, setInterceptAction] = useState<'publish' | 'portal_create' | null>(null)
  const [publishConfirm, setPublishConfirm] = useState<{
    cleanSummary: string
    cleanHtml: string
  } | null>(null)
  const [publishedResult, setPublishedResult] = useState<{
    cleanSummary: string
    cleanHtml: string
  } | null>(null)

  // 埋点日志查看 & v2.0 升级能力（改前后对比 / 事实出处溯源 / 单块重写 / 填空沉淀知识库）
  const [telemetryOpen, setTelemetryOpen] = useState(false)
  const [telemetryRows, setTelemetryRows] = useState<TelemetryEntry[]>(() => readPdpTelemetry())
  const [viewMenuOpen, setViewMenuOpen] = useState(false)
  const [diffMode, setDiffMode] = useState(initialDiffOpen)
  const [showSources, setShowSources] = useState(true)
  const [syncFillToKb, setSyncFillToKb] = useState(true)
  const [rewriteMenuOpen, setRewriteMenuOpen] = useState(false)

  const editorRef = useRef<HTMLDivElement>(null)
  const currentHtmlRef = useRef(initialDraft.contentHtml || '')
  const chatEndRef = useRef<HTMLDivElement>(null)
  const timersRef = useRef<number[]>([])
  const clockRef = useRef<number | null>(null)
  const focusCursorRef = useRef(0)
  const autoTriggeredRef = useRef(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const viewMenuRef = useRef<HTMLDivElement>(null)
  const popupMode = new URLSearchParams(window.location.search).get('popup') === '1'
  const fromAiReady = initialDraft.source === 'ai_ready_optimize'

  const isZeroMaterial =
    !hasExistingContent &&
    !hasAiReadySupplied &&
    !extraText.trim() &&
    !uploadedText.trim()

  const industryLocked = Boolean(initialDraft.aiReadyContext?.industry)

  const recordTelemetry = useCallback((eventName: string, props: Record<string, unknown>) => {
    trackPdpEvent(eventName, props)
    setTelemetryRows(readPdpTelemetry())
  }, [])

  // 同步外部 HTML 到 contentEditable 容器（避免打字时光标跳动）
  const syncHtmlToEditor = useCallback((html: string) => {
    currentHtmlRef.current = html
    setContentHtml(html)
    if (editorRef.current && editorRef.current.innerHTML !== html) {
      editorRef.current.innerHTML = html
    }
  }, [])

  useEffect(() => {
    if (editorRef.current && editorRef.current.innerHTML !== currentHtmlRef.current) {
      editorRef.current.innerHTML = currentHtmlRef.current
    }
  }, [phase])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length, phase])

  // 自动保存草稿回内容中心草稿箱
  useEffect(() => {
    if (publishedResult) return
    const timer = window.setTimeout(() => {
      onSaveDraft({
        ...initialDraft,
        industry,
        keywords,
        extraText,
        uploadedFileName,
        uploadedText,
        strategy,
        enableWebSearch,
        summary: draftSummary,
        contentHtml: currentHtmlRef.current,
        versions,
        activeVersionId,
        versionAligned,
        manualEdited,
        refineRounds,
        placeholderCount,
        messages,
      })
    }, 350)
    return () => window.clearTimeout(timer)
  }, [
    activeVersionId,
    contentHtml,
    draftSummary,
    enableWebSearch,
    extraText,
    industry,
    initialDraft,
    keywords,
    manualEdited,
    messages,
    onSaveDraft,
    placeholderCount,
    publishedResult,
    refineRounds,
    strategy,
    uploadedFileName,
    uploadedText,
    versionAligned,
    versions,
  ])

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id))
    timersRef.current = []
    if (clockRef.current !== null) {
      window.clearInterval(clockRef.current)
      clockRef.current = null
    }
  }, [])

  useEffect(() => {
    recordTelemetry('pdp_ai_modal_open', {
      source: initialDraft.source,
      product_id: initialDraft.productId,
      has_existing_content: hasExistingContent,
      has_ai_ready_payload: Boolean(initialDraft.aiReadyContext),
    })
  }, [hasExistingContent, initialDraft.aiReadyContext, initialDraft.productId, initialDraft.source, recordTelemetry])

  useEffect(() => {
    return () => {
      clearTimers()
      autoTriggeredRef.current = false
    }
  }, [clearTimers])

  const finalizeGeneration = useCallback(
    (
      runTraceId: string,
      opts: { webSearchFallback?: boolean; triggerType: 'auto' | 'manual' | 'retry' },
    ) => {
      clearTimers()
      const res = generateProductDetail({
        productName: initialDraft.productName,
        categoryName: initialDraft.categoryName,
        industryName: industry,
        existingSummary: initialDraft.originalSummary,
        existingHtml: initialDraft.originalHtml,
        extraText,
        uploadedFileName,
        uploadedText,
        siteProfileFields: profileFields,
        keywords,
        strategy,
        enableWebSearch,
        webSearchFallback: Boolean(opts.webSearchFallback),
        aiReadyContext: initialDraft.aiReadyContext,
        strategyContext: initialDraft.strategyContext,
      })

      const v1: DraftVersion = {
        id: `v1-${Date.now()}`,
        label: 'V1',
        summary: res.summary,
        html: res.html,
        note: 'AI 首次生成',
        createdAt: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
      }

      setDraftSummary(res.summary)
      syncHtmlToEditor(res.html)
      setPlaceholderCount(res.placeholderCount)
      setKeptQualified(res.keptQualifiedModules)
      setVersions(withCustomerOriginal(initialDraft, [v1]))
      setActiveVersionId(v1.id)
      setVersionAligned(true)
      setManualEdited(false)
      setRefineRounds(0)
      setHistory([])
      setPhase('ready')

      const notices: string[] = []
      if (opts.webSearchFallback) {
        notices.push('外部联网参考超时（>2分钟），已自动降级为站内及您提供的资料生成')
      }
      if (res.keptImageCount > 0) {
        notices.push(`已原样保留 ${res.keptImageCount} 张原有正文配图`)
      }
      if (res.keptQualifiedModules.length > 0) {
        notices.push(`AI Ready 合格模块已锁定保留：${res.keptQualifiedModules.join('、')}`)
      }
      if (isZeroMaterial && strategy === 'general_draft') {
        notices.push('当前单品资料较少，已生成行业通用版本，请核对并修改关键参数')
      }
      setStatusNotice(notices.join(' · '))

      const assistantReply = [
        `已为你生成「${initialDraft.productName}」的摘要与详情成稿（V1）。`,
        res.keptImageCount > 0 ? `强制保留原正文 ${res.keptImageCount} 张配图。` : '',
        res.keptQualifiedModules.length > 0
          ? `保留 AI Ready 合格模块（${res.keptQualifiedModules.join('、')}）不变。`
          : '',
        res.placeholderCount > 0
          ? `严格执行「诚实留白」，标注了 ${res.placeholderCount} 处黄色待补参数，点一下即可内联填空。`
          : '全部模块已对齐当前事实依据，可直接在右侧编辑或下方整稿微调。',
      ]
        .filter(Boolean)
        .join('')

      setMessages((prev) => [
        ...prev,
        {
          id: `m-gen-${Date.now()}`,
          role: 'assistant',
          text: assistantReply,
          meta: opts.webSearchFallback ? 'L4 联网超时降级 · 已基于站内资料生成' : undefined,
          versionId: v1.id,
          versionLabel: 'V1',
          ts: v1.createdAt,
        },
      ])

      recordTelemetry('pdp_ai_generate_result', {
        optimize_trace_id: runTraceId,
        source: initialDraft.source,
        product_id: initialDraft.productId,
        status: 'success',
        trigger_type: opts.triggerType,
        web_search_fallback: Boolean(opts.webSearchFallback),
        placeholder_count: res.placeholderCount,
      })
    },
    [
      clearTimers,
      enableWebSearch,
      extraText,
      industry,
      initialDraft.aiReadyContext,
      initialDraft.categoryName,
      initialDraft.originalHtml,
      initialDraft.originalSummary,
      initialDraft.productId,
      initialDraft.productName,
      initialDraft.source,
      initialDraft.strategyContext,
      isZeroMaterial,
      keywords,
      profileFields,
      recordTelemetry,
      strategy,
      syncHtmlToEditor,
      uploadedFileName,
      uploadedText,
    ],
  )

  const startGeneration = useCallback(
    (triggerType: 'auto' | 'manual' | 'retry' = 'manual') => {
      if (payloadError) return
      clearTimers()
      const nextTrace = createTraceId()
      setTraceId(nextTrace)
      setPhase('generating')
      setStepIndex(0)
      setElapsedSec(0)
      setPublishedResult(null)
      setStatusNotice('')

      recordTelemetry('pdp_ai_generate_start', {
        optimize_trace_id: nextTrace,
        source: initialDraft.source,
        product_id: initialDraft.productId,
        strategy,
        enable_web_search: enableWebSearch,
        has_uploaded_file: Boolean(uploadedFileName),
        has_site_profile: profileFields.some((f) => f.enabled),
        trigger_type: triggerType,
      })

      const steps = buildGenerationSteps(enableWebSearch)
      const stepDuration = enableWebSearch ? 520 : 340

      clockRef.current = window.setInterval(() => {
        setElapsedSec((s) => s + 1)
      }, 1000)

      steps.forEach((_, idx) => {
        const tid = window.setTimeout(() => setStepIndex(idx), idx * stepDuration)
        timersRef.current.push(tid)
      })

      const doneTid = window.setTimeout(
        () => finalizeGeneration(nextTrace, { triggerType }),
        steps.length * stepDuration + 240,
      )
      timersRef.current.push(doneTid)
    },
    [
      clearTimers,
      enableWebSearch,
      finalizeGeneration,
      initialDraft.productId,
      initialDraft.source,
      payloadError,
      profileFields,
      recordTelemetry,
      strategy,
      uploadedFileName,
    ],
  )

  const startGenerationRef = useRef(startGeneration)
  startGenerationRef.current = startGeneration

  // 自动触发首轮生成（新建会话 / AI Ready / 策略待办进入时）
  useEffect(() => {
    if (autoTriggeredRef.current) return
    if (initialDraft.autoGenerate && initialDraft.versions.length === 0 && !payloadError) {
      autoTriggeredRef.current = true
      startGenerationRef.current('auto')
    }
  }, [initialDraft.draftId, initialDraft.autoGenerate, initialDraft.versions.length, payloadError])

  const stopGeneration = () => {
    clearTimers()
    setPhase(versions.length > 0 ? 'ready' : 'idle')
    setStatusNotice('已停止本次生成，已保留您配置的所有资料与策略')
    recordTelemetry('pdp_ai_generate_result', {
      optimize_trace_id: traceId,
      status: 'stopped',
    })
  }

  const pushSnapshot = (label: string) => {
    setHistory((prev) => [
      ...prev.slice(-14),
      {
        summary: draftSummary,
        html: currentHtmlRef.current,
        activeVersionId,
        versionAligned,
        label,
      },
    ])
  }

  const handleUndo = () => {
    if (history.length === 0) return
    const last = history[history.length - 1]
    setHistory((prev) => prev.slice(0, -1))
    setDraftSummary(last.summary)
    syncHtmlToEditor(last.html)
    setActiveVersionId(last.activeVersionId)
    setVersionAligned(last.versionAligned)
    setPlaceholderCount(countPlaceholders(last.html, last.summary))
    setStatusNotice(`已撤销「${last.label}」，退回上一操作快照`)
  }

  // 切换版本条芯片
  const selectVersion = (ver: DraftVersion) => {
    if (ver.id === activeVersionId && versionAligned) return
    pushSnapshot('切换版本前快照')
    setDraftSummary(ver.summary)
    syncHtmlToEditor(ver.html)
    setActiveVersionId(ver.id)
    setVersionAligned(true)
    setPlaceholderCount(countPlaceholders(ver.html, ver.summary))
    setStatusNotice(`已切换到 ${ver.label}（${ver.note}）`)
  }

  // 右侧手动编辑监听：不新开版本号，当前版本芯片取消选中
  const handleManualEditorInput = () => {
    if (!editorRef.current) return
    const nextHtml = editorRef.current.innerHTML
    currentHtmlRef.current = nextHtml
    setContentHtml(nextHtml)
    setPlaceholderCount(countPlaceholders(nextHtml, draftSummary))
    if (versionAligned) {
      pushSnapshot('手改前快照')
      setVersionAligned(false)
    }
    setManualEdited(true)
  }

  const handleManualSummaryChange = (nextSummary: string) => {
    if (versionAligned) {
      pushSnapshot('修改摘要前快照')
      setVersionAligned(false)
    }
    setDraftSummary(nextSummary)
    setPlaceholderCount(countPlaceholders(currentHtmlRef.current, nextSummary))
    setManualEdited(true)
  }

  // 点击黄色占位符弹出内联填空
  const openChipFillerByIndex = (idx: number) => {
    if (!editorRef.current) return
    const chips = Array.from(
      editorRef.current.querySelectorAll<HTMLElement>("[data-pdp-placeholder='1'], .pdp-placeholder-chip"),
    )
    const target = chips[idx]
    if (!target) return
    target.scrollIntoView({ behavior: 'smooth', block: 'center' })
    target.classList.add('is-pulse')
    window.setTimeout(() => target.classList.remove('is-pulse'), 900)
    const label =
      target.getAttribute('data-placeholder-label') ||
      (target.textContent || '').replace(/^【请补充：|】$/g, '')
    setFillingChip({ label, value: '', nodeIndex: idx })
  }

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const chip = (e.target as HTMLElement).closest<HTMLElement>(
      "[data-pdp-placeholder='1'], .pdp-placeholder-chip",
    )
    if (!chip || !editorRef.current) return
    const chips = Array.from(
      editorRef.current.querySelectorAll<HTMLElement>("[data-pdp-placeholder='1'], .pdp-placeholder-chip"),
    )
    const idx = chips.indexOf(chip)
    if (idx >= 0) {
      e.preventDefault()
      openChipFillerByIndex(idx)
    }
  }

  const locateNextPlaceholder = () => {
    if (!editorRef.current) return
    const chips = Array.from(
      editorRef.current.querySelectorAll<HTMLElement>("[data-pdp-placeholder='1'], .pdp-placeholder-chip"),
    )
    if (chips.length === 0) return
    const idx = focusCursorRef.current % chips.length
    focusCursorRef.current = (idx + 1) % chips.length
    openChipFillerByIndex(idx)
  }

  const submitFillChip = () => {
    if (!fillingChip || !fillingChip.value.trim() || !editorRef.current) return
    const chips = Array.from(
      editorRef.current.querySelectorAll<HTMLElement>("[data-pdp-placeholder='1'], .pdp-placeholder-chip"),
    )
    const node = chips[fillingChip.nodeIndex]
    if (!node) {
      setFillingChip(null)
      return
    }
    const cleanVal = fillingChip.value.trim()
    pushSnapshot(`填写参数「${fillingChip.label}」`)
    node.replaceWith(document.createTextNode(cleanVal))
    const nextHtml = editorRef.current.innerHTML
    currentHtmlRef.current = nextHtml
    setContentHtml(nextHtml)
    setPlaceholderCount(countPlaceholders(nextHtml, draftSummary))
    setVersionAligned(false)
    setManualEdited(true)

    if (syncFillToKb) {
      onAddKnowledgeFact({
        domain: 'product',
        label: `${initialDraft.productName} · ${fillingChip.label}`,
        value: cleanVal,
        quote: `“${initialDraft.productName} ${fillingChip.label}：${cleanVal}”（单篇精修画布内联填空自动沉淀）`,
        sourceLabel: '单篇精修画布 · 生产即沉淀',
      })
    }

    setFillingChip(null)
    setStatusNotice(
      syncFillToKb
        ? `已补充「${fillingChip.label}」并同步沉淀至企业知识库，对应黄色高亮已消除`
        : `已补充「${fillingChip.label}」，对应黄色高亮已消除`,
    )
  }

  // v2.0 块级微调：仅重写指定模块，其余已满意/锁定模块保持零改动
  const handleRewriteSection = (sectionKeyword: string) => {
    setRewriteMenuOpen(false)
    const latestHtml = editorRef.current ? editorRef.current.innerHTML : currentHtmlRef.current
    if (!latestHtml || typeof DOMParser === 'undefined') return
    pushSnapshot(`仅重写「${sectionKeyword}」块前`)
    const doc = new DOMParser().parseFromString(latestHtml, 'text/html')
    const sections = Array.from(doc.querySelectorAll('section'))
    const target = sections.find((sec) =>
      (sec.querySelector('h2, h3')?.textContent || '').includes(sectionKeyword),
    )
    if (!target) {
      setStatusNotice(`当前正文未找到「${sectionKeyword}」模块，可通过下方整稿微调补充`)
      return
    }
    if (target.hasAttribute('data-pdp-kept-module')) {
      setStatusNotice(`「${sectionKeyword}」为 AI Ready 合格锁定模块，已受保护拒绝覆盖`)
      return
    }
    const noteEl = doc.createElement('p')
    noteEl.setAttribute('style', 'margin:8px 0 0;color:#1d4ed8;font-size:13px;line-height:1.65;')
    noteEl.innerHTML = `<strong>[本块已局部重构 · 其余模块锁定未动]</strong> 已结合越通紧固件知识画像强化 B2B 工程选型要素与可核验依据（ISO 9001 批次质检 / 48h 常规现货响应）。`
    target.appendChild(noteEl)

    const nextHtml = doc.body.innerHTML
    const aiCount = versions.filter((item) => item.label !== 'V0').length
    const label = `V1.${Math.max(aiCount, 1)}`
    const nextVer: DraftVersion = {
      id: `v-sec-${Date.now()}`,
      label,
      summary: draftSummary,
      html: nextHtml,
      note: `仅重写「${sectionKeyword}」`,
      createdAt: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
    }
    syncHtmlToEditor(nextHtml)
    setVersions((prev) => [...prev, nextVer])
    setActiveVersionId(nextVer.id)
    setVersionAligned(true)
    setStatusNotice(`已仅重写「${sectionKeyword}」模块并记入 ${label}，其余已确认模块与原图保持不变`)
  }

  // 底部整稿对话微调（基于当前最新手改正文，新开 V1.1 / V1.2...）
  const handleRefine = (instructionText: string, refineType: 'quick_action' | 'custom_input') => {
    const cmd = instructionText.trim()
    if (!cmd || refineBusy || phase !== 'ready') return
    setRefineBusy(true)
    setRefineInput('')

    const userMsg: CanvasChatMessage = {
      id: `m-u-${Date.now()}`,
      role: 'user',
      text: cmd,
      ts: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
    }
    setMessages((prev) => [...prev, userMsg])

    const latestHtml = editorRef.current ? editorRef.current.innerHTML : currentHtmlRef.current
    pushSnapshot(`整稿微调「${cmd}」前`)

    window.setTimeout(() => {
      const nextRound = refineRounds + 1
      const refined = refineWholeDraft({
        currentHtml: latestHtml,
        currentSummary: draftSummary,
        instruction: cmd,
        productName: initialDraft.productName,
      })
      const aiCount = versions.filter((item) => item.label !== 'V0').length
      const label = `V1.${Math.max(aiCount, 1)}`
      const nextVer: DraftVersion = {
        id: `v-${Date.now()}`,
        label,
        summary: refined.summary,
        html: refined.html,
        note: cmd.slice(0, 18),
        createdAt: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
      }

      setDraftSummary(refined.summary)
      syncHtmlToEditor(refined.html)
      setPlaceholderCount(countPlaceholders(refined.html, refined.summary))
      setVersions((prev) => [...prev, nextVer])
      setActiveVersionId(nextVer.id)
      setVersionAligned(true)
      setRefineRounds(nextRound)
      setRefineBusy(false)
      setStatusNotice(`${refined.note}（已记入 ${label}）`)

      setMessages((prev) => [
        ...prev,
        {
          id: `m-a-${Date.now()}`,
          role: 'assistant',
          text: refined.note,
          versionId: nextVer.id,
          versionLabel: label,
          ts: nextVer.createdAt,
        },
      ])

      recordTelemetry('pdp_ai_global_refine', {
        optimize_trace_id: traceId,
        refine_type: refineType,
        round_index: nextRound,
      })
    }, 420)
  }

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadedFileName(file.name)
    if (/\.(txt|md|csv|json)$/i.test(file.name)) {
      const reader = new FileReader()
      reader.onload = () => setUploadedText(String(reader.result || '').slice(0, 1200))
      reader.readAsText(file)
    } else {
      setUploadedText(
        `规格书提取参考（${file.name}）：强度等级：8.8 级；材质：304 不锈钢 / Q235 碳钢；表面处理：热镀锌 / 达克罗。`,
      )
    }
    e.target.value = ''
  }

  // 触发发布或带入新建产品页：先执行未填占位符强制拦截
  const initiateCommit = (action: 'publish' | 'portal_create', stripPlaceholders = false) => {
    const latestHtml = editorRef.current ? editorRef.current.innerHTML : currentHtmlRef.current
    const remaining = countPlaceholders(latestHtml, draftSummary)
    if (remaining > 0 && !stripPlaceholders) {
      setInterceptAction(action)
      return
    }
    if (stripPlaceholders) {
      recordTelemetry('pdp_ai_placeholder_intercept', {
        optimize_trace_id: traceId,
        remaining_placeholder_count: remaining,
        user_choice: 'strip_and_apply',
      })
    }

    const cleaned = stripPreviewMarkup(latestHtml, draftSummary, {
      stripUnfilledPlaceholders: stripPlaceholders,
    })

    if (action === 'portal_create') {
      recordTelemetry('pdp_ai_apply_to_editor', {
        optimize_trace_id: traceId,
        had_existing_content: false,
        manual_edited: manualEdited,
        refine_rounds: refineRounds,
      })
      onOpenInPortal({
        mode: 'create',
        productName: initialDraft.productName,
        categoryName: initialDraft.categoryName,
        industry,
        summary: cleaned.summary,
        contentHtml: cleaned.html,
      })
      return
    }

    setPublishConfirm({ cleanSummary: cleaned.summary, cleanHtml: cleaned.html })
  }

  const confirmFinalPublish = () => {
    if (!publishConfirm) return
    const { cleanSummary, cleanHtml } = publishConfirm
    setPublishConfirm(null)

    onPublish({
      draftId: initialDraft.draftId,
      cleanSummary,
      cleanHtml,
    })

    recordTelemetry('pdp_ai_user_publish', {
      optimize_trace_id: traceId,
      source: initialDraft.source,
      adopt_type: manualEdited || refineRounds > 0 ? 'edited_adopt' : 'full_adopt',
      ai_ready_synced: initialDraft.source === 'ai_ready_optimize',
    })

    setDraftSummary(cleanSummary)
    syncHtmlToEditor(cleanHtml)
    setPlaceholderCount(0)
    setPublishedResult({ cleanSummary, cleanHtml })
  }

  const execFormat = (cmd: 'bold' | 'insertUnorderedList' | 'removeFormat') => {
    editorRef.current?.focus()
    document.execCommand(cmd, false)
    handleManualEditorInput()
  }

  const steps = buildGenerationSteps(enableWebSearch)
  const suppliedCount = Object.keys(initialDraft.aiReadyContext?.supplied || {}).length

  useEffect(() => {
    if (!viewMenuOpen) return
    const onPointer = (event: MouseEvent) => {
      if (!viewMenuRef.current?.contains(event.target as Node)) setViewMenuOpen(false)
    }
    document.addEventListener('mousedown', onPointer)
    return () => document.removeEventListener('mousedown', onPointer)
  }, [viewMenuOpen])

  useEffect(() => {
    if (!popupMode) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (fillingChip || interceptAction || publishConfirm) return
      window.parent?.postMessage({ type: 'growth-close-pdp-workbench' }, '*')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fillingChip, interceptAction, popupMode, publishConfirm])

  const closePopup = () => {
    window.parent?.postMessage({ type: 'growth-close-pdp-workbench' }, '*')
  }

  const locateDraft = (where: 'web' | 'content' | 'current') => {
    setViewMenuOpen(false)
    if (where === 'current' && popupMode) return
    if (where === 'content' && !popupMode) return
    const pagePath = `/product_detail/${initialDraft.productId}.html`
    window.parent?.postMessage(
      {
        type: 'growth-pdp-locate',
        where,
        url: `${PRODUCT_SITE_ORIGIN}${pagePath}`,
        encoded: initialDraft.aiReadyContext ? encodeJsonBase64Url(initialDraft.aiReadyContext) : '',
        productId: initialDraft.productId,
        productName: initialDraft.productName,
      },
      '*',
    )
  }

  return (
    <div className="cc-canvas-shell">
      {/* 顶栏 */}
      <div className="cc-canvas-bar">
        <div className="cc-canvas-bar-left">
          <button
            type="button"
            className="cc-back-btn"
            onClick={popupMode ? closePopup : onBack}
          >
            {popupMode ? <X size={15} /> : <ArrowLeft size={15} />}
            <span>{popupMode ? '关闭' : backLabel}</span>
          </button>

          <span className="cc-bar-sep" aria-hidden />

          <div className="cc-canvas-identity">
            <h1 title={initialDraft.productName}>{initialDraft.productName}</h1>
            <span className="cc-mini-tag is-blue">
              {initialDraft.mode === 'create' ? '新建详情' : '详情优化'}
            </span>
            <span className="cc-mini-tag is-soft cc-hide-narrow">{SOURCE_BADGE[initialDraft.source]}</span>
          </div>
        </div>

        <div className="cc-canvas-bar-right">
          {!publishedResult && !popupMode && (
            <span className="cc-autosave-hint cc-hide-narrow">已自动存草稿</span>
          )}

          <button
            type="button"
            className={`btn btn-ghost cc-btn-sm${diffMode ? ' is-diff-on' : ''}`}
            onClick={() =>
              setDiffMode((v) => {
                const next = !v
                setLeftCollapsed(next)
                return next
              })
            }
            disabled={phase !== 'ready'}
            title="切换改前客户原文（V0）与当前成稿的双栏对比"
          >
            <Columns2 size={13} />
            <span>{diffMode ? '退出对比' : '改前/改后对比'}</span>
          </button>

          <button
            type="button"
            className="btn btn-ghost cc-btn-sm"
            onClick={handleUndo}
            disabled={history.length === 0 || phase !== 'ready' || Boolean(publishedResult)}
            title="退回上一步手改、填空或整稿微调前的快照"
          >
            <RotateCcw size={13} />
            <span>撤销</span>
          </button>

          {fromAiReady && !popupMode && (
            <div className="cc-view-menu" ref={viewMenuRef}>
              <button
                type="button"
                className="btn btn-ghost cc-btn-sm"
                aria-expanded={viewMenuOpen}
                aria-haspopup="menu"
                onClick={() => setViewMenuOpen((open) => !open)}
              >
                <span>去查看</span>
                <ChevronDown size={13} />
              </button>
              {viewMenuOpen && (
                <div className="cc-view-menu-pop" role="menu">
                  <button type="button" role="menuitem" onClick={() => locateDraft('web')}>
                    查看网页
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    aria-current={!popupMode ? 'true' : undefined}
                    onClick={() => locateDraft('content')}
                  >
                    去内容中心
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    aria-current={popupMode ? 'true' : undefined}
                    onClick={() => locateDraft('current')}
                  >
                    当前页打开
                  </button>
                </div>
              )}
            </div>
          )}

          {initialDraft.mode === 'optimize' && phase === 'ready' && !publishedResult && !popupMode && (
            <button
              type="button"
              className="btn btn-ghost cc-btn-sm"
              title="带入数字门户产品编辑页核对主图、SKU、分类后发布"
              onClick={() => {
                const cleaned = stripPreviewMarkup(
                  editorRef.current ? editorRef.current.innerHTML : currentHtmlRef.current,
                  draftSummary,
                  { stripUnfilledPlaceholders: false },
                )
                onOpenInPortal({
                  mode: 'edit',
                  productId: initialDraft.productId,
                  productName: initialDraft.productName,
                  categoryName: initialDraft.categoryName,
                  industry,
                  summary: cleaned.summary,
                  contentHtml: cleaned.html,
                })
              }}
            >
              <ExternalLink size={13} />
              <span>去编辑页核对</span>
            </button>
          )}

          {!publishedResult && (
            <button
              type="button"
              className="btn btn-primary cc-btn-sm"
              disabled={phase !== 'ready'}
              onClick={() =>
                initiateCommit(initialDraft.mode === 'create' ? 'portal_create' : 'publish', false)
              }
            >
              {initialDraft.mode === 'create' ? '带入新建产品页并发布' : '确认发布上线 (1 Credit)'}
            </button>
          )}
        </div>
      </div>

      {/* 发布成功闭环横幅 */}
      {publishedResult && (
        <div className="cc-publish-banner">
          <div className="cc-publish-banner-main">
            <CheckCircle2 size={18} />
            <div>
              <strong>「{initialDraft.productName}」已发布上线</strong>
              <p>
                已自动剥离预览态标记并同步至官网产品库
                {initialDraft.source === 'ai_ready_optimize'
                  ? '；AI Ready 中该产品已直接标记为「已通过（AI优化）」（本期不复检）'
                  : initialDraft.source === 'strategy_handoff'
                    ? '；已同步回写增长首页「本周已完成」'
                    : ''}
                。
              </p>
            </div>
          </div>
          <div className="cc-publish-banner-acts">
            <button type="button" className="btn btn-primary cc-btn-sm" onClick={onDeriveEnglish}>
              <Globe size={13} />
              <span>一键派生英语站版本</span>
            </button>
            <button type="button" className="btn btn-ghost cc-btn-sm" onClick={onDeriveFaqs}>
              <HelpCircle size={13} />
              <span>基于本页拆出 3 条官网 FAQ</span>
            </button>
            {fromAiReady && (
              <button
                type="button"
                className="btn btn-ghost cc-btn-sm"
                onClick={popupMode ? closePopup : () => onReturnAiReady(initialDraft.productId)}
              >
                {popupMode ? '返回体检' : '返回 AI Ready'}
              </button>
            )}
            {initialDraft.source === 'strategy_handoff' && (
              <button type="button" className="btn btn-ghost cc-btn-sm" onClick={onReturnGrowthHome}>
                返回作战台
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost cc-btn-sm"
              onClick={popupMode ? closePopup : onContinueNext}
            >
              {popupMode ? '关闭' : '返回继续处理下一项'}
            </button>
          </div>
        </div>
      )}

      {/* AI Ready 透传异常强提示 */}
      {payloadError && (
        <div className="cc-error-banner">
          <AlertTriangle size={16} />
          <span>未能加载 AI Ready 诊断与补充资料，为避免误覆盖合格模块，已暂停自动生成。</span>
          <button
            type="button"
            className="btn btn-primary cc-btn-sm"
            onClick={() => {
              setPayloadError(false)
              window.setTimeout(() => startGeneration('retry'), 100)
            }}
          >
            一键重试拉取
          </button>
        </div>
      )}

      {/* 主体双栏工作区 */}
      <div className={`cc-canvas-body${leftCollapsed ? ' is-left-collapsed' : ''}`}>
        {/* 左栏：智能体对话 + L1~L4 资料与策略 */}
        <aside className="cc-left-pane">
          <div className="cc-left-pane-head">
            <div className="cc-left-pane-title">
              <Sparkles size={14} />
              <span>内容智能体 · 资料与微调</span>
            </div>
            <button
              type="button"
              className="cc-pane-toggle"
              onClick={() => setLeftCollapsed(true)}
              title="收起左侧栏，专注编辑画布"
            >
              <PanelLeftClose size={15} />
            </button>
          </div>

          {/* 可折叠 L1~L4 资料与策略配置卡 */}
          <div className="cc-config-card">
            <button
              type="button"
              className="cc-config-summary"
              onClick={() => setConfigOpen((v) => !v)}
            >
              <div className="cc-config-summary-left">
                {configOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <strong>参考资料与生成策略（L1–L4）</strong>
              </div>
              <span className="cc-config-pill">
                {strategy === 'honest_placeholder' ? '诚实留白' : '通用草稿'}
              </span>
            </button>

            <div className="cc-config-facts">
              <span className="cc-fact-chip">
                <ImageIcon size={12} /> 原图锁定 {existingImages.length} 张
              </span>
              <span className="cc-fact-chip">
                <ShieldCheck size={12} /> 画像 {profileFields.filter((f) => f.enabled).length}/6 项
              </span>
              <span className="cc-fact-chip">
                {industryLocked && <Lock size={11} />} 行业：{industry}
              </span>
              {suppliedCount > 0 && (
                <span className="cc-fact-chip is-accent">AI Ready 已补 {suppliedCount} 项</span>
              )}
              {enableWebSearch && <span className="cc-fact-chip is-accent">L4 联网开</span>}
            </div>

            {configOpen && (
              <div className="cc-config-detail">
                <div className="cc-cfg-group">
                  <label>L1 单品补充卖点 / 规格文本</label>
                  <textarea
                    rows={2}
                    value={extraText}
                    onChange={(e) => setExtraText(e.target.value)}
                    placeholder="可粘贴型号参数、表面处理、包装交期（如 材质：304不锈钢；交期：48小时发货）"
                  />
                  <div className="cc-cfg-upload-row">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".txt,.md,.pdf,.doc,.docx,.csv"
                      style={{ display: 'none' }}
                      onChange={handleFileUpload}
                    />
                    <button
                      type="button"
                      className="cc-mini-btn"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Paperclip size={12} />
                      <span>{uploadedFileName ? `已附：${uploadedFileName}` : '上传规格书/手册'}</span>
                    </button>
                    {uploadedFileName && (
                      <button
                        type="button"
                        className="cc-mini-btn"
                        onClick={() => {
                          setUploadedFileName('')
                          setUploadedText('')
                        }}
                      >
                        移除
                      </button>
                    )}
                  </div>
                </div>

                <div className="cc-cfg-group">
                  <label>L2 网站画像档案（现网 6 项，空项静默跳过）</label>
                  <div className="cc-cfg-checks">
                    {profileFields.map((f) => (
                      <label key={f.key} className="cc-check-pill">
                        <input
                          type="checkbox"
                          checked={f.enabled !== false}
                          onChange={(e) =>
                            setProfileFields((prev) =>
                              prev.map((item) =>
                                item.key === f.key ? { ...item, enabled: e.target.checked } : item,
                              ),
                            )
                          }
                        />
                        <span>{f.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="cc-cfg-row-2">
                  <div className="cc-cfg-group">
                    <label>L3 所属行业{industryLocked ? '（AI Ready 已锁定）' : ''}</label>
                    <select
                      value={industry}
                      disabled={industryLocked}
                      onChange={(e) => setIndustry(e.target.value)}
                    >
                      {INDUSTRY_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="cc-cfg-group">
                    <label>SEO / GEO 关键词（选填）</label>
                    <input
                      value={keywords}
                      onChange={(e) => setKeywords(e.target.value)}
                      placeholder="逗号分隔，如 8.8级螺栓, 钢结构"
                    />
                  </div>
                </div>

                <div className="cc-cfg-group">
                  <label className="cc-switch-line">
                    <span>
                      <Globe size={12} style={{ verticalAlign: '-1px', marginRight: 4 }} />
                      L4 外部联网参考（仅借结构与 FAQ，超时 2 分钟降级）
                    </span>
                    <input
                      type="checkbox"
                      checked={enableWebSearch}
                      onChange={(e) => setEnableWebSearch(e.target.checked)}
                    />
                  </label>
                  {isZeroMaterial && !enableWebSearch && (
                    <div className="cc-cfg-tip">当前单品资料较少，建议开启 L4 联网或上传规格书。</div>
                  )}
                </div>

                <div className="cc-cfg-group">
                  <label>缺失信息处理策略</label>
                  <div className="cc-strategy-radios">
                    <label className={strategy === 'honest_placeholder' ? 'is-on' : ''}>
                      <input
                        type="radio"
                        name="cc-strategy"
                        checked={strategy === 'honest_placeholder'}
                        onChange={() => setStrategy('honest_placeholder')}
                      />
                      <div>
                        <b>诚实留白（默认）</b>
                        <span>无依据参数输出黄色【请补充：XX】，绝不编造数字</span>
                      </div>
                    </label>
                    <label className={strategy === 'general_draft' ? 'is-on' : ''}>
                      <input
                        type="radio"
                        name="cc-strategy"
                        checked={strategy === 'general_draft'}
                        onChange={() => setStrategy('general_draft')}
                      />
                      <div>
                        <b>写个通用的自己改</b>
                        <span>补常规功能说明方便铺货，仍严禁编造精确值与认证</span>
                      </div>
                    </label>
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-primary cc-regen-btn"
                  disabled={phase === 'generating' || payloadError}
                  onClick={() => {
                    setConfigOpen(false)
                    startGeneration('retry')
                  }}
                >
                  <RefreshCw size={13} />
                  <span>按当前配置重新生成（重置为 V1）</span>
                </button>
              </div>
            )}
          </div>

          {/* v2.0 本轮事实与合规自检回执 */}
          <div className="v2-audit-card">
            <div className="v2-audit-card-head">
              <ShieldCheck size={13} />
              <span>本轮事实与合规自检回执</span>
            </div>
            <div className="v2-audit-grid">
              <span className="is-ok">[通过] 原图保留 {existingImages.length}/{existingImages.length}</span>
              <span className="is-ok">[通过] 合格模块锁定 {keptQualified.length} 项</span>
              <span className="is-ok">[通过] 品牌合规 0 违规</span>
              <span className={placeholderCount > 0 ? 'is-warn' : 'is-ok'}>
                {placeholderCount > 0 ? `[待填] ${placeholderCount} 处参数占位` : '[通过] 0 处留白占位'}
              </span>
            </div>
          </div>

          {/* 策略整改修改点速览（来自访客洞察策略或待办时展示） */}
          {initialDraft.strategyContext?.highlights &&
            initialDraft.strategyContext.highlights.length > 0 && (
              <div className="cc-strategy-card">
                <div className="cc-strategy-card-head">
                  <span>本次策略重点修改点</span>
                  <small>{initialDraft.strategyContext.targetUrl}</small>
                </div>
                {initialDraft.strategyContext.highlights.map((h) => (
                  <div key={h.label} className="cc-strategy-hl">
                    <span className="cc-mini-tag is-blue">{h.tag}</span>
                    <b>{h.label}</b>
                    <p>{h.after}</p>
                  </div>
                ))}
              </div>
            )}

          {/* 对话流与执行状态 */}
          <div className="cc-chat-stream">
            {messages.map((m) => (
              <div key={m.id} className={`cc-msg is-${m.role}`}>
                <div className="cc-msg-bubble">
                  <p>{m.text}</p>
                  {m.meta && <div className="cc-msg-meta">{m.meta}</div>}
                  {m.versionId && (
                    <button
                      type="button"
                      className="cc-msg-ver-link"
                      onClick={() => {
                        const found = versions.find((v) => v.id === m.versionId)
                        if (found) selectVersion(found)
                      }}
                    >
                      查看 {m.versionLabel} 成稿 ›
                    </button>
                  )}
                </div>
                <span className="cc-msg-time">{m.ts}</span>
              </div>
            ))}

            {phase === 'generating' && (
              <div className="cc-gen-progress-card">
                <div className="cc-gen-progress-head">
                  <span className="cc-spin-dot" />
                  <strong>正在生成摘要与产品详情…（{elapsedSec}s）</strong>
                </div>
                <ul className="cc-gen-steps">
                  {steps.map((st, idx) => (
                    <li
                      key={st}
                      className={
                        idx < stepIndex ? 'is-done' : idx === stepIndex ? 'is-current' : ''
                      }
                    >
                      <span className="cc-step-mark">{idx < stepIndex ? '✓' : idx + 1}</span>
                      <span>{st}</span>
                    </li>
                  ))}
                </ul>
                <div className="cc-gen-acts">
                  <button type="button" className="cc-mini-btn" onClick={stopGeneration}>
                    <Square size={11} /> 停止生成
                  </button>
                  {enableWebSearch && (
                    <button
                      type="button"
                      className="cc-mini-btn"
                      onClick={() =>
                        finalizeGeneration(traceId, {
                          webSearchFallback: true,
                          triggerType: 'manual',
                        })
                      }
                    >
                      模拟 L4 超时降级
                    </button>
                  )}
                </div>
              </div>
            )}

            {phase === 'idle' && !payloadError && (
              <div className="cc-idle-start">
                <p>确认上方参考资料与缺失策略后，点击下方按钮生成首稿 V1。</p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => startGeneration('manual')}
                >
                  开始生成首稿
                </button>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* 底部整稿快捷微调 + 输入框 */}
          <div className="cc-refine-box">
            <div className="cc-quick-chips">
              {QUICK_REFINES.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="cc-quick-chip"
                  disabled={phase !== 'ready' || refineBusy || Boolean(publishedResult)}
                  onClick={() => handleRefine(q, 'quick_action')}
                >
                  {q}
                </button>
              ))}
            </div>
            <div className="cc-refine-input-row">
              <input
                value={refineInput}
                disabled={phase !== 'ready' || refineBusy || Boolean(publishedResult)}
                onChange={(e) => setRefineInput(e.target.value)}
                placeholder={
                  refineBusy
                    ? '正在基于最新内容整稿微调…'
                    : '输入整稿微调指令（承接右侧最新手改内容）…'
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleRefine(refineInput, 'custom_input')
                  }
                }}
              />
              <button
                type="button"
                className="cc-refine-send"
                disabled={
                  phase !== 'ready' || refineBusy || !refineInput.trim() || Boolean(publishedResult)
                }
                onClick={() => handleRefine(refineInput, 'custom_input')}
                aria-label="发送整稿微调"
              >
                <ArrowUp size={15} />
              </button>
            </div>
          </div>
        </aside>

        {/* 右栏：所见即所得成稿画布 */}
        <section className="cc-right-canvas">
          {/* 顶部工具与版本条 */}
          <div className="cc-canvas-toolbar">
            <div className="cc-canvas-toolbar-left">
              {leftCollapsed && (
                <button
                  type="button"
                  className="cc-pane-toggle is-expand"
                  onClick={() => setLeftCollapsed(false)}
                  title="展开左侧对话与资料栏"
                >
                  <PanelLeftOpen size={15} />
                  <span>展开对话栏</span>
                </button>
              )}

              {versions.length > 0 && (
                <div className="cc-version-bar" role="group" aria-label="成稿版本切换">
                  <span className="cc-version-label">版本</span>
                  {versions.map((ver) => {
                    const active = versionAligned && activeVersionId === ver.id
                    return (
                      <button
                        key={ver.id}
                        type="button"
                        className={`cc-ver-chip${active ? ' is-active' : ''}`}
                        title={`${ver.label} · ${ver.note}（${ver.createdAt}）`}
                        onClick={() => selectVersion(ver)}
                      >
                        {ver.label}
                      </button>
                    )
                  })}
                  {!versionAligned && (
                    <span className="cc-ver-untracked">当前手改未记入版本</span>
                  )}
                </div>
              )}
            </div>

            <div className="cc-canvas-toolbar-right">
              <button
                type="button"
                className={`cc-fmt-btn cc-fmt-text${showSources ? ' is-active-tool' : ''}`}
                onClick={() => setShowSources((v) => !v)}
                title="显示本篇引用的企业知识底座出处与原句 quote"
              >
                <Quote size={13} />
                <span>事实出处</span>
              </button>

              <div className="cc-view-menu">
                <button
                  type="button"
                  className="cc-fmt-btn cc-fmt-text"
                  disabled={phase !== 'ready' || Boolean(publishedResult)}
                  onClick={() => setRewriteMenuOpen((v) => !v)}
                  title="仅重写选中的单个模块，不影响其余已确认或锁定段落"
                >
                  <Wand2 size={13} />
                  <span>仅重写此块</span>
                  <ChevronDown size={12} />
                </button>
                {rewriteMenuOpen && (
                  <div className="cc-view-menu-pop" role="menu">
                    <button type="button" onClick={() => handleRewriteSection('概述')}>
                      仅重写「核心概述」
                    </button>
                    <button type="button" onClick={() => handleRewriteSection('性能')}>
                      仅重写「结构特点与性能」
                    </button>
                    <button type="button" onClick={() => handleRewriteSection('应用')}>
                      仅重写「应用场景与选型」
                    </button>
                    <button type="button" onClick={() => handleRewriteSection('FAQ')}>
                      仅重写「采购 FAQ」
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                className="cc-fmt-btn"
                title="加粗选中文字"
                disabled={phase !== 'ready' || Boolean(publishedResult)}
                onClick={() => execFormat('bold')}
              >
                <Bold size={14} />
              </button>
              <button
                type="button"
                className="cc-fmt-btn"
                title="无序列表"
                disabled={phase !== 'ready' || Boolean(publishedResult)}
                onClick={() => execFormat('insertUnorderedList')}
              >
                <List size={14} />
              </button>
              <button
                type="button"
                className="cc-fmt-btn cc-fmt-text"
                onClick={() => setTelemetryOpen((v) => !v)}
              >
                <FileSpreadsheet size={13} />
                <span>埋点 ({telemetryRows.length})</span>
              </button>
            </div>
          </div>

          {/* 黄色占位符汇总提示条 */}
          {phase === 'ready' && placeholderCount > 0 && !publishedResult && (
            <div className="cc-placeholder-banner">
              <div className="cc-placeholder-banner-left">
                <AlertTriangle size={15} />
                <span>
                  当前有 <b>{placeholderCount}</b> 处待补充参数（黄色高亮），点击任意占位芯片可直接填空，未填完前禁止直接发布。
                </span>
              </div>
              <button type="button" className="cc-locate-btn" onClick={locateNextPlaceholder}>
                定位下一处 ▾
              </button>
            </div>
          )}

          {statusNotice && !publishedResult && (
            <div className="cc-notice-bar">
              <span>{statusNotice}</span>
              <button type="button" onClick={() => setStatusNotice('')} aria-label="关闭提示">
                <X size={13} />
              </button>
            </div>
          )}

          {/* 成稿纸面主体 */}
          <div className="cc-paper-scroll">
            {phase === 'generating' && versions.length === 0 ? (
              <div className="cc-canvas-skeleton">
                <div className="cc-skel-line is-title" />
                <div className="cc-skel-box" />
                <div className="cc-skel-line" />
                <div className="cc-skel-line is-short" />
                <div className="cc-skel-box is-tall" />
              </div>
            ) : diffMode ? (
              <div className="v2-canvas-diff-wrap">
                <div className="v2-diff-grid">
                  <div className="v2-diff-col is-before">
                    <div className="v2-diff-col-head">改前客户原文（V0）</div>
                    <div className="v2-diff-summary">
                      <strong>原摘要：</strong>
                      {initialDraft.originalSummary || '（原页面未填写摘要）'}
                    </div>
                    <div
                      className="v2-diff-body"
                      dangerouslySetInnerHTML={{
                        __html: initialDraft.originalHtml || '<p>（原页面暂无详情正文）</p>',
                      }}
                    />
                  </div>
                  <div className="v2-diff-col is-after">
                    <div className="v2-diff-col-head">当前优化成稿（可点击「退出对比」继续编辑）</div>
                    <div className="v2-diff-summary">
                      <strong>新摘要：</strong>
                      {draftSummary}
                    </div>
                    <div
                      className="v2-diff-body"
                      dangerouslySetInnerHTML={{ __html: contentHtml }}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className={`cc-paper${showSources ? ' is-showing-sources' : ''}`}>
                {showSources && (
                  <div className="v2-source-strip">
                    <div className="v2-source-strip-head">
                      <Quote size={12} />
                      <strong>本篇事实出处溯源（quote · 严守有据才写）</strong>
                    </div>
                    <div className="v2-source-items">
                      <span>[源:知识画像] ISO 9001:2015 / CE 认证，批次附材质化验单与力学报告</span>
                      <span>[源:L1产品库] 保留原有正文结构图 {existingImages.length} 张及已有规格参数</span>
                      <span>[源:AI Ready] 12 个月质保与工作日 24h 技术响应承诺</span>
                    </div>
                  </div>
                )}

                {/* 标题只读锁定条 */}
                <div className="cc-paper-title-lock">
                  <span className="cc-paper-field-label">
                    <Lock size={12} /> 产品标题（严格保持原样不变）
                  </span>
                  <div className="cc-paper-title-val">{initialDraft.productName}</div>
                </div>

                {/* 产品摘要独立编辑区 */}
                <div className="cc-paper-summary-box">
                  <div className="cc-paper-field-head">
                    <span className="cc-paper-field-label">产品摘要（summary · 建议 80–120 字）</span>
                    <span className="cc-char-count">{draftSummary.length} 字</span>
                  </div>
                  <textarea
                    rows={2}
                    value={draftSummary}
                    disabled={Boolean(publishedResult)}
                    onChange={(e) => handleManualSummaryChange(e.target.value)}
                    placeholder="生成后可在此直接核对和手改搜索摘要…"
                  />
                </div>

                {/* 详情正文所见即所得富文本区 */}
                <div className="cc-paper-body-wrap">
                  <div className="cc-paper-field-head">
                    <span className="cc-paper-field-label">
                      产品详情正文（所见即所得，可直接改字或点击黄色占位符填空）
                    </span>
                    <div className="cc-paper-guards">
                      {existingImages.length > 0 && (
                        <span>已保留原图 {existingImages.length} 张</span>
                      )}
                      {keptQualified.length > 0 && (
                        <span>已保护合格模块 {keptQualified.length} 项</span>
                      )}
                    </div>
                  </div>
                  <div
                    ref={editorRef}
                    className="cc-wysiwyg-editor"
                    contentEditable={!publishedResult && phase === 'ready'}
                    suppressContentEditableWarning
                    onInput={handleManualEditorInput}
                    onClick={handleEditorClick}
                  />
                </div>
              </div>
            )}
          </div>

          {/* 轻量埋点日志抽屉（底部可折叠） */}
          {telemetryOpen && (
            <div className="cc-telemetry-panel">
              <div className="cc-telemetry-head">
                <strong>全链路埋点日志（原型暂存 · trace_id: {traceId}）</strong>
                <button type="button" onClick={() => setTelemetryOpen(false)}>
                  <X size={14} />
                </button>
              </div>
              <div className="cc-telemetry-list">
                {telemetryRows.slice(0, 8).map((row) => (
                  <div key={row.id} className="cc-telemetry-row">
                    <span className="cc-tel-ts">{row.ts}</span>
                    <code className="cc-tel-name">{row.event}</code>
                    <span className="cc-tel-props">{JSON.stringify(row.props)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* 内联占位符填空弹窗 */}
      {fillingChip && (
        <div className="cc-modal-mask" onClick={() => setFillingChip(null)}>
          <div className="cc-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cc-modal-head">
              <h3>补充真实参数</h3>
              <button type="button" onClick={() => setFillingChip(null)} aria-label="关闭">
                <X size={16} />
              </button>
            </div>
            <p className="cc-modal-desc">
              占位项：<b>{fillingChip.label}</b>（填入后将原地替换为正文并消除黄色高亮）
            </p>
            <input
              autoFocus
              className="cc-modal-input"
              value={fillingChip.value}
              onChange={(e) => setFillingChip({ ...fillingChip, value: e.target.value })}
              placeholder={`请输入真实的「${fillingChip.label}」`}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  submitFillChip()
                }
              }}
            />
            <label className="v2-modal-kb-check">
              <input
                type="checkbox"
                checked={syncFillToKb}
                onChange={(e) => setSyncFillToKb(e.target.checked)}
              />
              <span>同步沉淀至「企业知识库 / 产品库」（后续批量优化、营销页与英语站自动复用）</span>
            </label>
            <div className="cc-modal-foot">
              <button type="button" className="btn btn-ghost" onClick={() => setFillingChip(null)}>
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!fillingChip.value.trim()}
                onClick={submitFillChip}
              >
                确认填入
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 未填占位符强制拦截弹窗 */}
      {interceptAction && (
        <div className="cc-modal-mask" onClick={() => setInterceptAction(null)}>
          <div className="cc-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cc-modal-head">
              <h3>检测到未填写的参数占位符</h3>
              <button type="button" onClick={() => setInterceptAction(null)} aria-label="关闭">
                <X size={16} />
              </button>
            </div>
            <p className="cc-modal-desc">
              当前摘要或正文中仍有 <b>{placeholderCount}</b> 处 <code>【请补充：XX】</code>{' '}
              尚未填写。为防止占位提示文案流入官网影响专业度，系统已拦截本次提交。
            </p>
            <div className="cc-modal-foot">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  recordTelemetry('pdp_ai_placeholder_intercept', {
                    optimize_trace_id: traceId,
                    remaining_placeholder_count: placeholderCount,
                    user_choice: 'back_to_fill',
                  })
                  setInterceptAction(null)
                  focusCursorRef.current = 0
                  locateNextPlaceholder()
                }}
              >
                返回继续补充
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  const act = interceptAction
                  setInterceptAction(null)
                  initiateCommit(act, true)
                }}
              >
                忽略并自动剔除未填占位行后再继续
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 覆盖发布上线二次确认弹窗 */}
      {publishConfirm && (
        <div className="cc-modal-mask" onClick={() => setPublishConfirm(null)}>
          <div className="cc-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cc-modal-head">
              <h3>确认发布「{initialDraft.productName}」到官网？</h3>
              <button type="button" onClick={() => setPublishConfirm(null)} aria-label="关闭">
                <X size={16} />
              </button>
            </div>
            <p className="cc-modal-desc">
              本次发布将使用当前核对好的摘要与产品详情覆盖线上内容：
            </p>
            <ul className="cc-confirm-checks">
              <li>产品标题严格保持不变</li>
              <li>已原样保留原有正文全部 {existingImages.length} 张配图并清除预览高亮标记</li>
              {initialDraft.source === 'ai_ready_optimize' && (
                <li>发布后自动将该产品在 AI Ready 中标记为「已通过（AI优化）」</li>
              )}
            </ul>
            <div className="cc-modal-foot">
              <button type="button" className="btn btn-ghost" onClick={() => setPublishConfirm(null)}>
                再检查一下
              </button>
              <button type="button" className="btn btn-primary" onClick={confirmFinalPublish}>
                确认发布上线
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

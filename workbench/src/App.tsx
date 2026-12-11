import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { useEffect, useRef, useState } from 'react'
import { AdminShell } from './components/AdminShell'
import {
  EmbedFrame,
  contentAgentUrl,
  dataBoardUrl,
  marketingAgentUrl,
  opsAssistantUrl,
  portalLegacyAnalysisUrl,
  portalPageUrl,
  visitorAnalysisUrl,
} from './components/EmbedFrame'
import { FixDrawer } from './components/FixDrawer'
import { ToastStack } from './components/ToastStack'
import { WorkbenchProvider, useWorkbench } from './context/WorkbenchContext'
import { portalTheme } from './theme'
import type { ViewId } from './types'
import { isLegacyAnalysisView } from './data/analysisNav'
import { isPortalView, portalTabOf } from './data/portalNav'
import { AgentOverviewView } from './views/AgentOverviewView'
import { LegacyAnalysisView } from './views/data-analysis/LegacyAnalysisView'
import { GeoMonitorView } from './views/GeoMonitorView'
import { KnowledgeBaseView } from './views/KnowledgeBaseView'
import { ScanProgressView } from './views/ScanProgressView'
import { SettingsView } from './views/WeeklySettingsViews'
import AIReady from './views/oneai/AIReady.jsx'
import { getFaqs, replaceFaqs } from './views/oneai/faqStore.js'
import { markProductPublishedFromWorkbench } from './views/oneai/pdpReadyStore.js'
import Credits from './views/oneai/Credits.jsx'
import 'antd/dist/reset.css'
import './styles.css'

export type AgentTaskPayload = {
  id?: string
  focusKey?: string
  title?: string
  view?: string
  executor?: string
  from?: string
  approvedAt?: string
  stage?: string
  note?: string
  summary?: string
  target?: string
  requirements?: string[]
  requirementSections?: { label: string; mode?: string; lines?: string[] }[]
  constraints?: string[]
  extra?: string
  draftPreview?: {
    pageType: string
    targetUrl: string
    heroHeadline: string
    heroSubhead: string
    highlights: Array<{ tag: string; label: string; before: string; after: string }>
    sections: Array<{ title: string; content: string }>
  }
}

type AgentHandoff = {
  view: string
  stamp: number
  task?: AgentTaskPayload
  focusKey?: string
  focusKeys?: string[]
  lens?: 'funnel' | 'trend'
}

function encodeTask(task: AgentTaskPayload) {
  const bytes = new TextEncoder().encode(JSON.stringify(task))
  let binary = ''
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte)
  })
  return btoa(binary)
}

function withTask(url: string, handoff: AgentHandoff | null, view: string) {
  if (!handoff || handoff.view !== view) return url
  const next = new URL(url, window.location.origin)
  next.searchParams.set('handoff', String(handoff.stamp))
  if (handoff.focusKey) {
    next.searchParams.set('focus', handoff.focusKey)
  }
  if (handoff.focusKeys?.length) {
    next.searchParams.set('keys', handoff.focusKeys.join(','))
  }
  if (handoff.lens) {
    next.searchParams.set('lens', handoff.lens)
  }
  if (handoff.task) {
    next.searchParams.set('task', encodeTask(handoff.task))
  }
  return next.toString()
}

function encodeJsonBase64Url(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value))
  let binary = ''
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte)
  })
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

type SyncedProductPatch = {
  id: string
  name?: string
  categoryName?: string
  industry?: string
  summary?: string
  contentHtml?: string
  aiOptimized?: boolean
}

const PRODUCT_PATCH_STORAGE_KEY = 'growth-workbench-pdp-patches-v1'

function readStoredPatches(): Record<string, SyncedProductPatch> {
  try {
    const raw = sessionStorage.getItem(PRODUCT_PATCH_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeStoredPatches(patches: Record<string, SyncedProductPatch>) {
  try {
    sessionStorage.setItem(PRODUCT_PATCH_STORAGE_KEY, JSON.stringify(patches))
  } catch {
    /* ignore */
  }
}

function Pages() {
  const { view, toasts, dismissToast, navigate, pushToast } = useWorkbench()
  const [handoff, setHandoff] = useState<AgentHandoff | null>(null)
  const [portalHighlight, setPortalHighlight] = useState('')
  const [portalContent, setPortalContent] = useState('')
  const [portalOpenAiCase, setPortalOpenAiCase] = useState(false)
  const [portalPdpOptimize, setPortalPdpOptimize] = useState<{ encoded: string; stamp: number } | null>(null)
  const [portalProductBridge, setPortalProductBridge] = useState<{ encoded: string; stamp: number } | null>(null)
  const [contentPdpOptimize, setContentPdpOptimize] = useState<{ encoded: string; stamp: number } | null>(null)
  const [pdpPopup, setPdpPopup] = useState<{ encoded: string; stamp: number } | null>(null)
  const [portalSeo, setPortalSeo] = useState<{ page: string; stamp: number } | null>(null)
  const syncedPatchesRef = useRef<Record<string, SyncedProductPatch>>(readStoredPatches())
  const viewRef = useRef(view)
  viewRef.current = view

  useEffect(() => {
    if (view !== 'portalMarketing') setPortalHighlight('')
    if (view !== 'portalSite') {
      setPortalContent('')
      setPortalOpenAiCase(false)
      setPortalPdpOptimize(null)
      setPortalProductBridge(null)
      setPortalSeo(null)
    }
    if (view !== 'content') {
      setContentPdpOptimize(null)
    }
    if (view !== 'ready') {
      setPdpPopup(null)
    }
  }, [view])

  useEffect(() => {
    if (!pdpPopup) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPdpPopup(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pdpPopup])

  useEffect(() => {
    const allowed = new Set(['marketing', 'assistant', 'content', 'visitor'])
    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string
        view?: string
        focusKey?: string
        focusKeys?: string[]
        lens?: 'funnel' | 'trend'
        task?: AgentTaskPayload
        highlightId?: string
        items?: unknown[]
        productId?: string
        productName?: string
        categoryName?: string
        industry?: string
        summary?: string
        contentHtml?: string
        fromAiReady?: boolean
        moduleIds?: string[]
        mode?: 'edit' | 'create'
        product?: Record<string, unknown>
        where?: 'web' | 'content' | 'current'
        url?: string
        encoded?: string
      } | null
      if (!data) return
      if (data.type === 'growth-product-published' && data.productId) {
        markProductPublishedFromWorkbench(data.productId, data.moduleIds)
        if (typeof data.summary === 'string' || typeof data.contentHtml === 'string') {
          syncedPatchesRef.current = {
            ...syncedPatchesRef.current,
            [data.productId]: {
              id: data.productId,
              name: data.productName,
              categoryName: data.categoryName,
              industry: data.industry,
              summary: data.summary,
              contentHtml: data.contentHtml,
              aiOptimized: true,
            },
          }
          writeStoredPatches(syncedPatchesRef.current)
        }
        pushToast(
          'success',
          `「${data.productName || '产品'}」已发布上线${data.fromAiReady ? '，AI Ready 已直接同步为「已通过（AI优化）」' : '，并已同步至数字门户产品库'}`,
        )
        return
      }
      if (data.type === 'growth-portal-ready' || data.type === 'growth-flow-ready') {
        const target = event.source as Window | null
        const patches = Object.values(syncedPatchesRef.current)
        if (patches.length > 0) {
          target?.postMessage({ type: 'growth-sync-product-patch', patches }, '*')
        }
        return
      }
      if (data.type === 'growth-open-portal-product' && data.product) {
        setPortalContent('')
        setPortalSeo(null)
        setPortalPdpOptimize(null)
        setPortalProductBridge({
          encoded: encodeJsonBase64Url({
            mode: data.mode || 'edit',
            product: data.product,
          }),
          stamp: Date.now(),
        })
        navigate('portalSite')
        return
      }
      if (data.type === 'growth-close-pdp-workbench') {
        setPdpPopup(null)
        return
      }
      if (data.type === 'growth-pdp-locate') {
        if (data.where === 'web' && data.url) {
          window.open(data.url, '_blank', 'noopener,noreferrer')
          return
        }
        if (!data.encoded) return
        if (data.where === 'content') {
          setPdpPopup(null)
          setContentPdpOptimize({ encoded: data.encoded, stamp: Date.now() })
          navigate('content')
          return
        }
        if (data.where === 'current') {
          setContentPdpOptimize(null)
          setPdpPopup({ encoded: data.encoded, stamp: Date.now() })
          if (viewRef.current !== 'ready') navigate('ready')
        }
        return
      }
      if (data.type === 'growth-return-ai-ready') {
        setPortalPdpOptimize(null)
        setContentPdpOptimize(null)
        setPdpPopup(null)
        setHandoff({
          view: 'ready',
          stamp: Date.now(),
          focusKey: 'readable-product',
        })
        navigate('ready')
        return
      }
      if (data.type === 'growth-faq-ready') {
        const target = event.source as Window | null
        target?.postMessage({ type: 'growth-faq-sync', items: getFaqs() }, '*')
        return
      }
      if (data.type === 'growth-faq-change' && Array.isArray(data.items)) {
        replaceFaqs(data.items)
        return
      }
      if (data.type === 'growth-navigate' && data.view === 'portalMarketing' && data.highlightId) {
        setPortalHighlight(data.highlightId)
      }
      if (data.type === 'growth-open-task' && data.view && allowed.has(data.view) && data.task?.title) {
        setHandoff({
          view: data.view,
          stamp: Date.now(),
          task: data.task,
          focusKey: data.focusKey || data.task.focusKey || data.task.id,
        })
        navigate(data.view as ViewId)
        return
      }
      if (data.type === 'growth-navigate' && (data.view === 'visitor' || data.view === 'intake')) {
        setHandoff({
          view: 'visitor',
          stamp: Date.now(),
          focusKey: data.focusKey,
          focusKeys: data.focusKeys,
          lens: data.lens,
        })
        navigate('visitor')
      }
    }

    const onFocusStrategy = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          view?: string
          focusKey?: string
          focusKeys?: string[]
          lens?: 'funnel' | 'trend'
          task?: AgentTaskPayload
        }>
      ).detail
      if (!detail) return
      const targetView = detail.view === 'intake' ? 'visitor' : detail.view || 'visitor'
      setHandoff({
        view: targetView,
        stamp: Date.now(),
        focusKey: detail.focusKey,
        focusKeys: detail.focusKeys,
        lens: detail.lens,
        task: detail.task,
      })
      navigate(targetView as ViewId)
    }

    const onOpenPortalContent = (event: Event) => {
      const detail = (event as CustomEvent<{ content?: string; openAiCase?: boolean }>).detail
      setPortalPdpOptimize(null)
      setPortalSeo(null)
      setPortalContent(detail?.content || '常见问题')
      setPortalOpenAiCase(Boolean(detail?.openAiCase))
      navigate('portalSite')
    }

    const onOpenPortalSeo = (event: Event) => {
      const detail = (event as CustomEvent<{ page?: string }>).detail
      setPortalContent('')
      setPortalPdpOptimize(null)
      setPortalSeo({ page: detail?.page || 'tdk', stamp: Date.now() })
      navigate('portalSite')
    }

    const onOpenProductOptimize = (event: Event) => {
      const detail = (event as CustomEvent<Record<string, unknown>>).detail
      if (!detail) return
      const surface = detail.surface === 'content' ? 'content' : 'popup'
      const payload = { ...detail }
      delete payload.surface
      const encoded = encodeJsonBase64Url(payload)
      setPortalContent('')
      setPortalSeo(null)
      setPortalPdpOptimize(null)
      if (surface === 'content') {
        setPdpPopup(null)
        setContentPdpOptimize({ encoded, stamp: Date.now() })
        navigate('content')
        return
      }
      setContentPdpOptimize(null)
      setPdpPopup({ encoded, stamp: Date.now() })
    }

    const onOpenAssistantTask = (event: Event) => {
      const task = (event as CustomEvent<AgentTaskPayload>).detail
      if (!task?.title) return
      setPortalPdpOptimize(null)
      setHandoff({
        view: 'assistant',
        stamp: Date.now(),
        task: { ...task, view: 'assistant' },
        focusKey: task.focusKey || task.id,
      })
      navigate('assistant')
    }

    window.addEventListener('message', onMessage)
    window.addEventListener('growth-focus-strategy', onFocusStrategy)
    window.addEventListener('growth-open-portal-content', onOpenPortalContent)
    window.addEventListener('growth-open-portal-seo', onOpenPortalSeo)
    window.addEventListener('growth-open-product-optimize', onOpenProductOptimize)
    window.addEventListener('growth-open-assistant-task', onOpenAssistantTask)
    return () => {
      window.removeEventListener('message', onMessage)
      window.removeEventListener('growth-focus-strategy', onFocusStrategy)
      window.removeEventListener('growth-open-portal-content', onOpenPortalContent)
      window.removeEventListener('growth-open-portal-seo', onOpenPortalSeo)
      window.removeEventListener('growth-open-product-optimize', onOpenProductOptimize)
      window.removeEventListener('growth-open-assistant-task', onOpenAssistantTask)
    }
  }, [navigate, pushToast])

  useEffect(() => {
    const normalized = view === 'intake' ? 'visitor' : view
    if (handoff && handoff.view !== normalized) setHandoff(null)
  }, [view, handoff])

  return (
    <AdminShell>
      {view === 'board' && <EmbedFrame src={dataBoardUrl()} title="数据分析总览" />}
      {view === 'analysisLegacy' && <EmbedFrame src={portalLegacyAnalysisUrl()} title="数据分析-旧" />}
      {isLegacyAnalysisView(view) && <LegacyAnalysisView view={view} />}
      {isPortalView(view) && (
        <EmbedFrame
          key={`${view}-${view === 'portalMarketing' ? portalHighlight : ''}-${view === 'portalSite' ? portalContent : ''}-${view === 'portalSite' && portalOpenAiCase ? 'aiCase' : ''}-${view === 'portalSite' ? portalPdpOptimize?.stamp ?? '' : ''}-${view === 'portalSite' ? portalProductBridge?.stamp ?? '' : ''}-${view === 'portalSite' ? portalSeo?.stamp ?? '' : ''}`}
          src={portalPageUrl(
            portalTabOf(view) ?? '概况',
            view === 'portalMarketing' ? portalHighlight : '',
            view === 'portalSite' ? portalContent : '',
            view === 'portalSite' ? portalPdpOptimize?.encoded ?? '' : '',
            view === 'portalSite' ? portalSeo?.page ?? '' : '',
            view === 'portalSite' ? portalProductBridge?.encoded ?? '' : '',
            view === 'portalSite' && portalOpenAiCase,
          )}
          title={portalTabOf(view) ?? '数字门户'}
        />
      )}
      {view === 'dashboard' && <AgentOverviewView />}
      {view === 'scanning' && <ScanProgressView />}
      {(view === 'visitor' || view === 'intake') && (
        <EmbedFrame src={withTask(visitorAnalysisUrl(), handoff, 'visitor')} title="访客洞察与策略" />
      )}
      {view === 'marketing' && (
        <EmbedFrame src={withTask(marketingAgentUrl(), handoff, 'marketing')} title="智能营销页" />
      )}
      {view === 'content' && (
        <EmbedFrame
          key={contentPdpOptimize ? `content-${contentPdpOptimize.stamp}` : 'content'}
          src={withTask(contentAgentUrl(contentPdpOptimize?.encoded ?? ''), handoff, 'content')}
          title="内容中心"
        />
      )}
      {view === 'settings' && <SettingsView />}
      {view === 'ready' && (
        <AIReady
          focusKey={handoff?.view === 'ready' ? handoff.focusKey : undefined}
          focusStamp={handoff?.view === 'ready' ? handoff.stamp : undefined}
        />
      )}
      {view === 'credits' && <Credits />}
      {view === 'assistant' && (
        <EmbedFrame src={withTask(opsAssistantUrl(), handoff, 'assistant')} title="AI 运营助手" />
      )}
      {view === 'knowledge' && <KnowledgeBaseView />}
      {view === 'geoMonitor' && <GeoMonitorView />}
      {pdpPopup && (
        <div className="pdp-workbench-modal" role="dialog" aria-modal="true" aria-label="产品详情工作台">
          <div className="pdp-workbench-modal__panel">
            <iframe
              key={pdpPopup.stamp}
              className="pdp-workbench-modal__frame"
              src={contentAgentUrl(pdpPopup.encoded, true)}
              title="产品详情工作台"
            />
          </div>
        </div>
      )}
      <FixDrawer />
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </AdminShell>
  )
}

export default function App() {
  return (
    <ConfigProvider locale={zhCN} theme={portalTheme}>
      <WorkbenchProvider>
        <Pages />
      </WorkbenchProvider>
    </ConfigProvider>
  )
}

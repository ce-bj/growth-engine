import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { useEffect, useState } from 'react'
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

function Pages() {
  const { view, toasts, dismissToast, navigate, pushToast } = useWorkbench()
  const [handoff, setHandoff] = useState<AgentHandoff | null>(null)
  const [portalHighlight, setPortalHighlight] = useState('')
  const [portalContent, setPortalContent] = useState('')
  const [portalPdpOptimize, setPortalPdpOptimize] = useState<{ encoded: string; stamp: number } | null>(null)
  const [portalSeo, setPortalSeo] = useState<{ page: string; stamp: number } | null>(null)

  useEffect(() => {
    if (view !== 'portalMarketing') setPortalHighlight('')
    if (view !== 'portalSite') {
      setPortalContent('')
      setPortalPdpOptimize(null)
      setPortalSeo(null)
    }
  }, [view])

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
        fromAiReady?: boolean
        moduleIds?: string[]
      } | null
      if (!data) return
      if (data.type === 'growth-product-published' && data.productId) {
        markProductPublishedFromWorkbench(data.productId, data.moduleIds)
        pushToast(
          'success',
          `「${data.productName || '产品'}」已发布上线${data.fromAiReady ? '，AI Ready 已直接同步为「已通过（AI优化）」' : ''}`,
        )
        return
      }
      if (data.type === 'growth-return-ai-ready') {
        setPortalPdpOptimize(null)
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
      const detail = (event as CustomEvent<{ content?: string }>).detail
      setPortalPdpOptimize(null)
      setPortalSeo(null)
      setPortalContent(detail?.content || '常见问题')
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
      setPortalContent('')
      setPortalSeo(null)
      setPortalPdpOptimize({
        encoded: encodeJsonBase64Url(detail),
        stamp: Date.now(),
      })
      navigate('portalSite')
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
          key={`${view}-${view === 'portalMarketing' ? portalHighlight : ''}-${view === 'portalSite' ? portalContent : ''}-${view === 'portalSite' ? portalPdpOptimize?.stamp ?? '' : ''}-${view === 'portalSite' ? portalSeo?.stamp ?? '' : ''}`}
          src={portalPageUrl(
            portalTabOf(view) ?? '概况',
            view === 'portalMarketing' ? portalHighlight : '',
            view === 'portalSite' ? portalContent : '',
            view === 'portalSite' ? portalPdpOptimize?.encoded ?? '' : '',
            view === 'portalSite' ? portalSeo?.page ?? '' : '',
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
        <EmbedFrame src={withTask(contentAgentUrl(), handoff, 'content')} title="官网内容发布" />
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

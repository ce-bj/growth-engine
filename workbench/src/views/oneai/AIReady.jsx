import { useEffect, useMemo, useRef, useState } from 'react'
import { readyData } from './readyData.js'
import ProductDetailGap from './ProductDetailGap.jsx'
import { generateFaqs, getFaqCategories, getFaqs, planFaqGenerate, resolveFaqCategory, subscribeFaqs } from './faqStore.js'
import { getPdpReadyState, subscribePdpReadyState } from './pdpReadyStore.js'
import { setOptimizeDone } from './readyRecheckStore.js'
import './ready.css'

const S = {
  icon: 'b856b8ea',
  summary: '29bdbfb0',
  title: '4713926b',
  check: 'e1e739d0',
  llms: 'd5da6e54',
  schema: 'e6578b55',
  robots: '1b4b3e4e',
  og: '742dd540',
  opt: 'b46e1206',
  card: 'f015f100',
  log: 'b088ec6d',
  report: 'c97cc663',
  ready: 'fd7d41c4',
}

const ICONS = {
  activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  'book-open': '<path d="M12 6.5C10.5 5.2 8 4.5 4 4.5v13c4 0 6.5.7 8 2 1.5-1.3 4-2 8-2v-13c-4 0-6.5.7-8 2zM12 6.5v13"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  'check-circle': '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
  'chevron-down': '<path d="M6 9l6 6 6-6"/>',
  'chevron-right': '<path d="M9 6l6 6-6 6"/>',
  circle: '<circle cx="12" cy="12" r="9"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  code: '<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 6l-3 12"/>',
  edit: '<path d="M4 20h4L19 9a2.1 2.1 0 00-3-3L5 17v3zM14.5 7.5l3 3"/>',
  eye: '<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/>',
  'external-link': '<path d="M13 5h6v6M19 5l-8 8M17 14v4.5a1.5 1.5 0 01-1.5 1.5h-9A1.5 1.5 0 015 18.5v-9A1.5 1.5 0 016.5 8H11"/>',
  'file-check': '<path d="M14 3H7.5A1.5 1.5 0 006 4.5v15A1.5 1.5 0 007.5 21h9a1.5 1.5 0 001.5-1.5V7l-4-4z"/><path d="M14 3v4h4M9.5 14l2 2 3.5-3.5"/>',
  'file-text': '<path d="M14 3H7.5A1.5 1.5 0 006 4.5v15A1.5 1.5 0 007.5 21h9a1.5 1.5 0 001.5-1.5V7l-4-4z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9S14.5 18.4 12 21c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5h.01"/>',
  refresh: '<path d="M20 11a8 8 0 00-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0014.5 4.5L20 16M20 20v-4h-4"/>',
  robot: '<rect x="5" y="8" width="14" height="11" rx="2.5"/><path d="M12 8V5"/><circle cx="12" cy="4" r="1"/><path d="M3 13v2M21 13v2M9 14.5h.01M15 14.5h.01M10 17h4"/>',
  scan: '<path d="M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M20 16v2a2 2 0 01-2 2h-2M8 20H6a2 2 0 01-2-2v-2M4 12h16"/>',
  shield: '<path d="M12 3l7 3v5.5c0 4.3-2.9 7.7-7 9.5-4.1-1.8-7-5.2-7-9.5V6l7-3z"/>',
  'shield-check': '<path d="M12 3l7 3v5.5c0 4.3-2.9 7.7-7 9.5-4.1-1.8-7-5.2-7-9.5V6l7-3z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  sparkle: '<path d="M10 3.5l1.8 4.7 4.7 1.8-4.7 1.8L10 16.5l-1.8-4.7L3.5 10l4.7-1.8L10 3.5zM18 14.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z"/>',
  tag: '<path d="M4 4h7.5l8.5 8.5-7.5 7.5L4 11.5V4z"/><circle cx="8.5" cy="8.5" r="1.2"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
  upload: '<path d="M12 16V5M7.5 9.5L12 5l4.5 4.5M4.5 15v3.5a1.5 1.5 0 001.5 1.5h12a1.5 1.5 0 001.5-1.5V15"/>',
  warning: '<path d="M12 4l9 15.5H3L12 4z"/><path d="M12 10v4M12 17h.01"/>',
  'x-circle': '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>',
}

const STATUS_TEXT = { pending: '检测中', ready: '已就绪', warn: '需关注' }
const HTTPS_INSTALL_URL = 'https://new2024070216590098191.fastindexs.com/npmanager/manage/domain/'

function attentionChecks(source, schemaReady) {
  return source.map((item) => {
    if (item.code === 'llms') {
      return {
        ...item,
        status: 'warn',
        note: '网站上线后才可生成、上传和预览',
        detail: { ...item.detail, props: { ...item.detail.props, prelaunch: true } },
      }
    }
    if (item.code === 'schema') {
      const rows = item.detail.props.rows.map((row) => ({ ...row, configured: schemaReady }))
      return {
        ...item,
        status: schemaReady ? 'ready' : 'warn',
        note: schemaReady ? '核心页面 Schema 已一键配置' : '核心页面 Schema 尚未配置',
        detail: { ...item.detail, props: { ...item.detail.props, rows, showBatch: !schemaReady } },
      }
    }
    if (item.code === 'opengraph') {
      return {
        ...item,
        status: 'warn',
        note: '分享标题、描述、图片尚未配置',
        detail: {
          ...item.detail,
          props: {
            checks: item.detail.props.checks.map((check) => ({ ...check, ok: false, text: '未配置', action: '' })),
          },
        },
      }
    }
    if (item.code === 'https') {
      return {
        ...item,
        status: 'warn',
        hasDetail: true,
        note: '尚未安装 SSL 证书，全站未启用 HTTPS',
        detail: { type: 'https', props: { installUrl: HTTPS_INSTALL_URL } },
      }
    }
    return item
  })
}
const ROBOTS = [
  { name: 'GPTBot', ua: 'GPTBot' },
  { name: 'ClaudeBot', ua: 'ClaudeBot' },
  { name: 'PerplexityBot', ua: 'PerplexityBot' },
  { name: 'Bytespider', ua: 'Bytespider' },
  { name: 'Googlebot', ua: 'Googlebot' },
  { name: 'Bingbot', ua: 'Bingbot' },
  { name: 'AppleBot', ua: 'Applebot' },
  { name: 'Meta-ExternalAgent', ua: 'meta-externalagent' },
]
const FILE_ACCEPT = '.pdf,.xls,.xlsx,.doc,.docx,.jpg,.jpeg,.png'
const DIAGNOSED_KEY = 'ai-ready-content-detected'

function hasDiagnosed() {
  try {
    return sessionStorage.getItem(DIAGNOSED_KEY) === '1'
  } catch {
    return false
  }
}
const IGNORE_REASONS = [
  { id: 'keep', label: '客户确认保留原内容，不修改' },
  { id: 'manual', label: '已在页面或后台手动修改' },
  { id: 'mismatch', label: 'AI 建议与页面实际情况不符' },
  { id: 'missing', label: '客户暂未提供相关资料/素材' },
  { id: 'skip', label: '客户暂不需要展示该类内容' },
  { id: 'later', label: '客户将在上线后自行处理' },
  { id: 'other', label: '其他原因' },
]

function reasonText(reason) {
  if (!reason) return ''
  return reason.note ? `${reason.label}。${reason.note}` : reason.label
}

const STEP_MS = 700
const STEP_TAIL = 400
const CONTENT_SCAN = [
  { code: 'brand', duration: 2800, steps: ['扫描全站品牌名称', '核对核心卖点表述', '核对联系方式与地址'] },
  { code: 'readable', duration: 5600, steps: ['检查 FAQ 与图片说明', '诊断产品详情页', '检查营销化表达'] },
  { code: 'trust', duration: 2800, steps: ['查找资质证书', '查找客户案例', '整理待补充项'] },
]
const CONTENT_RECHECK_LOCKED = '还有待处理项。优化或忽略完成后，才能重新检测。'
const CONTENT_RECHECK_READY = '待处理项已全部处理，可以重新检测。'
const CONTENT_RECHECK_CONFIRM = '重新检测会按最新页面重新评估全部 8 项内容，上一轮已忽略的记录会清空，确认重检？'

function pdpSignature(snap) {
  return JSON.stringify({
    supplied: snap?.supplied || {},
    optimized: snap?.optimized || {},
    aiPassed: snap?.aiPassed || {},
  })
}

function faqSignature(list) {
  return JSON.stringify(list || [])
}

function phaseFor(code, scan, now) {
  if (!scan) return null
  const item = CONTENT_SCAN.find((entry) => entry.code === code)
  if (!item) return null
  const elapsed = Math.max(0, now - scan.startedAt)
  const ratio = Math.min(1, elapsed / item.duration)
  const done = ratio >= 1
  const step = done ? item.steps.length : Math.min(item.steps.length - 1, Math.floor(ratio * item.steps.length))
  return { status: done ? 'done' : 'run', steps: item.steps, step, percent: Math.round(ratio * 100) }
}

function marks(...scopes) {
  const attrs = {}
  scopes.forEach((scope) => {
    attrs[`data-v-${scope}`] = ''
  })
  return attrs
}

function AiIcon({ name, size = 16, className, scopes = [] }) {
  const cls = className ? `ai-icon ${className}` : 'ai-icon'
  return (
    <svg
      {...marks(S.icon, ...scopes)}
      className={cls}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      dangerouslySetInnerHTML={{ __html: ICONS[name] || '' }}
    />
  )
}

function statusClass(code) {
  const value = Number(code)
  if (value >= 400) return 'error'
  if (value >= 300) return 'warn'
  return 'ok'
}

function botLabel(name) {
  const tab = readyData.crawlerTabs.find((item) => item.code && item.code.toLowerCase() === String(name || '').toLowerCase())
  return tab ? tab.label : name
}

function robotsText(sitemap) {
  const lines = ROBOTS.map((bot) => `User-agent: ${bot.ua}\nAllow: /`)
  lines.push('User-agent: *\nAllow: /')
  if (sitemap) lines.push(sitemap)
  return lines.join('\n\n')
}

function niceMax(max) {
  if (max <= 0) return 1
  const pow = 10 ** Math.floor(Math.log10(max))
  const n = max / pow
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10
  return nice * pow
}

function smoothPath(points) {
  if (!points.length) return ''
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`
  let d = `M ${points[0].x} ${points[0].y}`
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] || points[i]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[i + 2] || p2
    const c1x = p1.x + (p2.x - p0.x) / 6
    const c1y = p1.y + (p2.y - p0.y) / 6
    const c2x = p2.x - (p3.x - p1.x) / 6
    const c2y = p2.y - (p3.y - p1.y) / 6
    d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`
  }
  return d
}

function TrendChart({ trend }) {
  const width = 920
  const height = 260
  const pad = { l: 40, r: 16, t: 24, b: 28 }
  const max = niceMax(Math.max(...trend.map((item) => item.count), 0))
  const innerW = width - pad.l - pad.r
  const innerH = height - pad.t - pad.b
  const step = trend.length > 1 ? innerW / (trend.length - 1) : innerW
  const points = trend.map((item, index) => ({
    x: pad.l + index * step,
    y: pad.t + innerH - (item.count / max) * innerH,
  }))
  const line = smoothPath(points)
  const area = points.length
    ? `${line} L ${points[points.length - 1].x} ${pad.t + innerH} L ${points[0].x} ${pad.t + innerH} Z`
    : ''
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(max * ratio))
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height="260" role="img" aria-label="近 30 天访问趋势">
      <defs>
        <linearGradient id="readyTrendFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(47, 107, 255, 0.25)" />
          <stop offset="100%" stopColor="rgba(47, 107, 255, 0)" />
        </linearGradient>
      </defs>
      {ticks.map((tick) => {
        const y = pad.t + innerH - (tick / max) * innerH
        return (
          <g key={tick}>
            <line x1={pad.l} y1={y} x2={width - pad.r} y2={y} stroke="#eef0f4" />
            <text x={pad.l - 8} y={y + 4} textAnchor="end" fontSize="12" fill="#8a92a3">
              {tick}
            </text>
          </g>
        )
      })}
      <path d={area} fill="url(#readyTrendFill)" />
      <path d={line} fill="none" stroke="#2f6bff" strokeWidth="3" />
      {points.map((point, index) => (
        <circle key={trend[index].date} cx={point.x} cy={point.y} r="3.5" fill="#2f6bff" />
      ))}
      {trend.map((item, index) =>
        index % 4 === 0 ? (
          <text key={item.date} x={points[index].x} y={height - 6} textAnchor="middle" fontSize="12" fill="#8a92a3">
            {item.date}
          </text>
        ) : null,
      )}
    </svg>
  )
}

function Dialog({ dialog, onClose }) {
  useEffect(() => {
    if (!dialog) return undefined
    function onKey(event) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dialog, onClose])
  if (!dialog) return null
  return (
    <div className="ready-dialog-mask" onClick={onClose}>
      <div className="ready-dialog" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true">
        <header>
          <span>{dialog.title}</span>
          <button type="button" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </header>
        <div className="body">
          <pre {...marks(dialog.scope)} className="code">
            {dialog.text}
          </pre>
        </div>
      </div>
    </div>
  )
}

function SectionTitle({ title, icon, tip, tipIcon, color, sectionRef, className = '', action = null }) {
  return (
    <div
      {...marks(S.report, S.title)}
      ref={sectionRef}
      className={`section-title report-section ${className}`.trim()}
      style={color ? { '--color': color } : undefined}
    >
      <span {...marks(S.title)} className="bar" />
      {icon ? <AiIcon scopes={[S.title]} className="icon" name={icon} size={20} /> : null}
      <h2 {...marks(S.title)} className="text">
        {title}
      </h2>
      {action}
      {tip ? (
        <span {...marks(S.title)} className="tip">
          {tipIcon ? <AiIcon scopes={[S.title]} name={tipIcon} size={14} /> : null} {tip}
        </span>
      ) : null}
    </div>
  )
}

function Summary({ checks, brandPending, readablePending, trustPending, detected, scanning, onJump }) {
  const total = checks.length
  const readyCount = checks.filter((item) => item.status === 'ready').length
  const attentionCount = checks.filter((item) => item.status === 'warn').length
  const contentPending = brandPending + readablePending + trustPending
  const techTone = total && readyCount / total >= 1 ? 'good' : 'fair'
  const contentTone = scanning || !detected ? 'checking' : contentPending ? 'fair' : 'good'
  const techDesc =
    techTone === 'good'
      ? `技术层：${total} 项关键项已由网站出厂完成配置，网站可被主流 AI 引擎正常抓取与收录。`
      : `技术层：还有 ${attentionCount} 项关键项需要关注，处理后网站才能被主流 AI 引擎正常抓取与收录。`
  const techMeta = attentionCount ? `${total} 项关键项 · ${attentionCount} 项需关注` : `${total} 项关键项 · 全部已就绪`
  const contentDesc = scanning
    ? '内容层：正在同时检测品牌一致性、AI 可读性和 AI 可信性。'
    : !detected
      ? '内容层：三个板块尚未检测。点击「立即检测」后，才会列出需要你确认或补充的内容。'
      : contentPending
        ? `内容层：AI 持续检测全站内容，把 AI 读不准、用不上的部分找出来，当前有 ${contentPending} 项待你确认或补充。`
        : '内容层：全站内容已优化完成，AI 可以准确读懂并引用你的产品和品牌。'
  const contentMeta = scanning
    ? '品牌一致性 / AI 可读性 / AI 可信性 · 检测中'
    : !detected
      ? '品牌一致性 / AI 可读性 / AI 可信性 · 待检测'
      : `品牌一致性 / AI 可读性 / AI 可信性 · ${contentPending ? `${contentPending} 项待确认` : '全部已处理'}`
  const contentPill = scanning ? '检测中' : !detected ? '待检测' : contentTone === 'good' ? 'Good' : '待关注'

  return (
    <div {...marks(S.report, S.summary)} className="summary">
      <div {...marks(S.summary)} className="summary-head">
        <div {...marks(S.summary)}>
          <h1 {...marks(S.summary)} className="summary-title">
            AI Ready · 对 AI 友好
          </h1>
          <p {...marks(S.summary)} className="summary-sub">
            让 AI 引擎看得见你的网站，也读得懂你的核心内容。
          </p>
        </div>
      </div>
      <div {...marks(S.summary)} className="overview">
        <OverviewCard
          tone={techTone}
          icon="shield"
          title="被 AI 看见"
          desc={techDesc}
          meta={techMeta}
          pill={techTone === 'good' ? 'Good' : '待关注'}
          onClick={() => onJump('check')}
        />
        <OverviewCard
          tone={contentTone}
          icon="book-open"
          title="被 AI 理解"
          desc={contentDesc}
          meta={contentMeta}
          pill={contentPill}
          onClick={() => onJump('brand')}
        />
      </div>
    </div>
  )
}

function OverviewCard({ tone, icon, title, desc, meta, pill, onClick }) {
  return (
    <div {...marks(S.summary)} className={`ov-card is-link is-${tone}`} role="button" onClick={onClick}>
      <div {...marks(S.summary)} className="ov-main">
        <span {...marks(S.summary)} className="ov-icon">
          <AiIcon scopes={[S.summary]} name={icon} size={20} />
        </span>
        <div {...marks(S.summary)} className="ov-body">
          <h3 {...marks(S.summary)} className="ov-title">
            {title}
          </h3>
          <p {...marks(S.summary)} className="ov-desc">
            {desc}
          </p>
          <p {...marks(S.summary)} className="ov-meta">
            <AiIcon scopes={[S.summary]} className={tone === 'good' ? 'is-good' : 'is-warn'} name={tone === 'good' ? 'check' : 'clock'} size={12} /> {meta}
          </p>
        </div>
      </div>
      <div {...marks(S.summary)} className={`ov-badge is-${tone}`}>
        <span {...marks(S.summary)} className="ov-badge-icon">
          <AiIcon scopes={[S.summary]} name={tone === 'good' ? 'check' : 'clock'} size={tone === 'good' ? 24 : 20} />
        </span>
        <span {...marks(S.summary)} className="ov-badge-text">
          {pill}
        </span>
      </div>
    </div>
  )
}

function llmsStamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function LlmsDetail({ prelaunch, onPreview, onGenerate, onUpload }) {
  const [updatedAt, setUpdatedAt] = useState('2026-09-23 16:32:14')
  const [generatedToday, setGeneratedToday] = useState(false)

  function refreshStamp() {
    setUpdatedAt(llmsStamp())
  }

  function handleGenerate() {
    if (generatedToday) return
    onGenerate?.()
    refreshStamp()
    setGeneratedToday(true)
  }

  function handleUpload(event) {
    const file = event.target.files?.[0]
    onUpload?.(event)
    if (file && file.name.toLowerCase().endsWith('.txt') && file.size <= 10 * 1024 * 1024) refreshStamp()
  }

  const viewButton = (
    <button type="button" className="llms-view" disabled={prelaunch} onClick={prelaunch ? undefined : onPreview}>
      <AiIcon name="eye" size={14} />
      查看
    </button>
  )

  if (prelaunch) {
    return (
      <div className="llms-admin">
        <p className="llms-alert">llms.txt 要等网站上线后才能生成、上传和预览。</p>
        <div className="llms-actions">
          {viewButton}
          <button type="button" disabled>
            一键生成
          </button>
          <button type="button" disabled>
            手动上传
          </button>
          <span>仅支持上传txt文件，文件大小不超过10M；</span>
        </div>
      </div>
    )
  }
  return (
    <div className="llms-admin">
      <div className="llms-meta">
        <span className="llms-source">系统生成</span>
        <span className="llms-time">更新时间：{updatedAt}</span>
      </div>
      <div className="llms-actions">
        {viewButton}
        {generatedToday ? (
          <span className="llms-generate">
            <button type="button" disabled>
              一键生成
            </button>
            <span className="llms-hint">今天已自动生成</span>
          </span>
        ) : (
          <button type="button" className="is-primary" onClick={handleGenerate}>
            一键生成
          </button>
        )}
        <label className="is-primary">
          手动上传
          <input type="file" accept=".txt,text/plain" onChange={handleUpload} />
        </label>
        <span>仅支持上传txt文件，文件大小不超过10M；</span>
      </div>
    </div>
  )
}

function SchemaDetail({ rows, regenerating, showBatch, onOpen, onRegenerate, onBatch }) {
  return (
    <div {...marks(S.check, S.schema)} className="detail-schema">
      <div className="schema-head">
        <p {...marks(S.schema)} className="title">
          核心页面 Schema 配置一览
        </p>
        {showBatch ? (
          <button type="button" className="schema-batch" onClick={onBatch}>
            一键配置
          </button>
        ) : null}
      </div>
      {rows.map((row) => (
        <div {...marks(S.schema)} key={row.code} className={`row${row.configured ? '' : ' off'}`}>
          <AiIcon scopes={[S.schema]} className="ok" name={row.configured ? 'check-circle' : 'warning'} size={16} />
          <span {...marks(S.schema)} className="label">
            {row.label}
          </span>
          <span {...marks(S.schema)} className={`type${row.configured ? '' : ' off'}`}>
            {row.configured ? row.type : '未配置'}
          </span>
          <button {...marks(S.schema)} type="button" className="action" disabled={!row.configured} onClick={() => onOpen(row)}>
            <AiIcon scopes={[S.schema]} name="code" size={14} /> 查看代码
          </button>
          {row.code === 'home' ? (
            <button {...marks(S.schema)} type="button" className="action" disabled={!!regenerating || !row.configured} onClick={() => onRegenerate(row)}>
              {regenerating === row.code ? <i className="spin" /> : <AiIcon scopes={[S.schema]} name="refresh" size={14} />}{' '}
              {regenerating === row.code ? '生成中…' : 'AI 重新生成'}
            </button>
          ) : null}
        </div>
      ))}
    </div>
  )
}

function RobotsDetail({ enabled, onOpen }) {
  return (
    <div {...marks(S.check, S.robots)} className="detail-robots">
      <div {...marks(S.robots)} className="head">
        <p {...marks(S.robots)} className="title">
          AI 爬虫准入状态
        </p>
        {enabled ? (
          <button type="button" className="ready-mini-btn" onClick={onOpen}>
            查看
          </button>
        ) : null}
      </div>
      <div {...marks(S.robots)} className="bots">
        {ROBOTS.map((bot) => (
          <div {...marks(S.robots)} key={bot.name} className={`bot${enabled ? '' : ' off'}`}>
            <AiIcon scopes={[S.robots]} className="icon" name={enabled ? 'check-circle' : 'warning'} size={14} />
            <span {...marks(S.robots)} className="name">
              {bot.name}
            </span>
            <span {...marks(S.robots)} className="state">
              {enabled ? 'Allow' : '未放行'}
            </span>
          </div>
        ))}
      </div>
      {enabled ? null : (
        <div {...marks(S.robots)} className="empty">
          robots 功能已关闭，AI 爬虫准入规则未生效
        </div>
      )}
    </div>
  )
}

function HttpsDetail({ ready, installUrl }) {
  if (ready) {
    return (
      <div className="https-box is-ready">
        <p>SSL 证书已安装，全站已启用 HTTPS。</p>
        <a href={installUrl} target="_blank" rel="noreferrer">
          前往后台查看
        </a>
      </div>
    )
  }
  return (
    <div className="https-box">
      <p>SSL 证书需要单独购买。请提醒客户联系销售购买并安装。如果已经购买，请到后台安装。</p>
      <a href={installUrl} target="_blank" rel="noreferrer">
        前往后台安装
      </a>
    </div>
  )
}

function openOgConfig() {
  window.dispatchEvent(new CustomEvent('growth-open-portal-seo', { detail: { page: 'tdk' } }))
}

function OgDetail({ checks, showConfigure }) {
  return (
    <div {...marks(S.check, S.og)} className="detail-og">
      <div {...marks(S.og)} className="og-head">
        <p {...marks(S.og)} className="title">
          Open Graph 标签检查
        </p>
        {showConfigure ? (
          <button {...marks(S.og)} type="button" className="og-config" onClick={openOgConfig}>
            去配置
          </button>
        ) : null}
      </div>
      {checks.map((item) => (
        <div {...marks(S.og)} key={item.code} className={`row ${item.ok ? 'ok' : 'warn'}`}>
          <AiIcon scopes={[S.og]} className="icon" name={item.ok ? 'check-circle' : 'warning'} size={16} />
          <span {...marks(S.og)} className="label">
            {item.label}
          </span>
          <span {...marks(S.og)} className="text">
            {item.text}
          </span>
          {item.action ? (
            <button {...marks(S.og)} type="button" className="action">
              {item.action}
            </button>
          ) : null}
        </div>
      ))}
    </div>
  )
}

function CheckList({ items, openMap, onToggle, onDialog, regenerating, onRegenerate, checking, onConfigureSchema, onLlmsPreview, onLlmsGenerate, onLlmsUpload }) {
  return (
    <div {...marks(S.report, S.check)} className="check-list">
      {items.map((item) => {
        const open = Boolean(openMap[item.code])
        return (
          <div {...marks(S.check)} key={item.code} className={`check-card${open ? ' open' : ''}`}>
            <div {...marks(S.check)} className="card-top">
              <span {...marks(S.check)} className={`icon ${item.status}`}>
                <AiIcon scopes={[S.check]} name={item.icon} size={20} />
              </span>
              <div {...marks(S.check)} className="main">
                <div {...marks(S.check)} className="head">
                  <h3 {...marks(S.check)} className="title">
                    {item.title}
                  </h3>
                  <span {...marks(S.check)} className={`status ${item.status}`}>
                    {checking ? <i className="spin" /> : <AiIcon scopes={[S.check]} name={item.status === 'ready' ? 'check-circle' : 'warning'} size={12} />} {checking ? '检测中' : STATUS_TEXT[item.status]}
                  </span>
                </div>
                <p {...marks(S.check)} className="note">
                  {item.note}
                </p>
              </div>
              <button {...marks(S.check)} type="button" className={`toggle${open ? ' open' : ''}`} onClick={() => onToggle(item.code)}>
                详情 <AiIcon scopes={[S.check]} className="arrow" name="chevron-down" size={14} />
              </button>
            </div>
            {open ? (
              <div {...marks(S.check)} className="detail">
                <div {...marks(S.check)} className="detail-inner">
                  <div {...marks(S.check)} className="intro">
                    <div {...marks(S.check)} className="intro-box">
                      <p {...marks(S.check)} className="intro-label">
                        这是什么
                      </p>
                      <p {...marks(S.check)} className="intro-text">
                        {item.desc}
                      </p>
                    </div>
                    <div {...marks(S.check)} className="intro-box is-why">
                      <p {...marks(S.check)} className="intro-label">
                        为什么重要
                      </p>
                      <p {...marks(S.check)} className="intro-text">
                        {item.why}
                      </p>
                    </div>
                  </div>
                  {item.hasDetail && item.detail ? (
                    <div {...marks(S.check)} className="detail-body">
                      {item.detail.type === 'llms' ? (
                        <LlmsDetail prelaunch={item.detail.props.prelaunch} onPreview={onLlmsPreview} onGenerate={onLlmsGenerate} onUpload={onLlmsUpload} />
                      ) : null}
                      {item.detail.type === 'schema' ? (
                        <SchemaDetail
                          rows={item.detail.props.rows}
                          regenerating={regenerating}
                          showBatch={item.detail.props.showBatch}
                          onOpen={(row) => onDialog({ title: `${row.label} Schema 代码`, text: row.json, scope: S.schema })}
                          onRegenerate={onRegenerate}
                          onBatch={onConfigureSchema}
                        />
                      ) : null}
                      {item.detail.type === 'https' ? <HttpsDetail installUrl={item.detail.props.installUrl} /> : null}
                      {item.detail.type === 'robots' ? (
                        <RobotsDetail
                          enabled={item.detail.props.enabled}
                          onOpen={() => onDialog({ title: 'robots.txt 内容', text: robotsText(item.detail.props.sitemap), scope: S.robots })}
                        />
                      ) : null}
                      {item.detail.type === 'og' ? (
                        <OgDetail checks={item.detail.props.checks} showConfigure={item.status === 'warn' && !checking} />
                      ) : null}
                    </div>
                  ) : null}
                  {item.code === 'https' && item.status === 'ready' ? (
                    <div {...marks(S.check)} className="detail-body">
                      <HttpsDetail ready installUrl={HTTPS_INSTALL_URL} />
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

const VARIANT_PREVIEW = 3

const BRAND_HITS = {
  'brand-name': {
    summary: '18 个页面 · 27 处 · 4 种说法',
    variants: [
      {
        id: 'keep',
        text: '越通紧固件',
        count: 6,
        role: 'keep',
        pages: ['首页', '产品列表'],
        pageCount: 4,
        places: [
          { page: '首页', where: '标题', quote: '越通紧固件' },
          { page: '产品列表', where: '页头', quote: '越通紧固件产品中心' },
        ],
      },
      {
        id: 'wujin',
        text: '越通五金',
        count: 15,
        role: 'replace',
        pages: ['产品页', '关于我们'],
        pageCount: 12,
        places: [
          { page: '产品页', where: '标题', quote: '越通五金' },
          { page: '关于我们', where: '正文', quote: '越通五金专注紧固件制造' },
          { page: '新闻中心', where: '标题', quote: '越通五金参加展会' },
        ],
      },
      {
        id: 'en',
        text: 'YT Fastener',
        count: 4,
        role: 'replace',
        pages: ['英文产品页', '英文关于我们'],
        pageCount: 3,
        places: [
          { page: '英文产品页', where: '标题', quote: 'YT Fastener' },
          { page: '英文关于我们', where: '正文', quote: 'YT Fastener was founded in...' },
        ],
      },
      {
        id: 'short',
        text: '越通',
        count: 2,
        role: 'replace',
        pages: ['页脚', '网站地图'],
        pageCount: 2,
        places: [
          { page: '页脚', where: '版权', quote: '© 越通' },
          { page: '网站地图', where: '栏目名', quote: '越通' },
        ],
      },
    ],
  },
  'brand-selling': {
    summary: '14 个页面 · 28 处 · 4 种说法',
    variants: [
      {
        id: 'keep',
        text: '20 年紧固件制造经验',
        count: 8,
        role: 'keep',
        pages: ['首页', '产品列表'],
        pageCount: 5,
        places: [
          { page: '首页', where: '首屏', quote: '20 年紧固件制造经验' },
          { page: '产品列表', where: '导语', quote: '20 年紧固件制造经验' },
        ],
      },
      {
        id: 'deep',
        text: '深耕行业二十年',
        count: 11,
        role: 'replace',
        pages: ['关于我们', '新闻中心'],
        pageCount: 7,
        places: [
          { page: '关于我们', where: '正文', quote: '深耕行业二十年' },
          { page: '新闻中心', where: '导语', quote: '深耕行业二十年的制造商' },
        ],
      },
      {
        id: 'ten',
        text: '十余年沉淀',
        count: 6,
        role: 'replace',
        pages: ['产品页', '解决方案'],
        pageCount: 4,
        places: [
          { page: '产品页', where: '卖点', quote: '十余年沉淀' },
          { page: '解决方案', where: '导语', quote: '十余年沉淀，服务全球客户' },
        ],
      },
      {
        id: 'leader',
        text: '行业领军制造商',
        count: 3,
        role: 'replace',
        pages: ['首页横幅', '关于我们'],
        pageCount: 2,
        places: [
          { page: '首页横幅', where: '副标题', quote: '行业领军制造商' },
          { page: '关于我们', where: '标题', quote: '行业领军制造商' },
        ],
      },
    ],
  },
  'brand-contact': {
    groups: [
      {
        id: 'address',
        name: '地址',
        proposalField: '统一地址',
        proposal: '河北省邯郸市永年区',
        summary: '9 个页面 · 14 处 · 3 种说法',
        variants: [
          {
            id: 'keep',
            text: '河北省邯郸市永年区',
            count: 4,
            role: 'keep',
            pages: ['联系我们', '页脚'],
            pageCount: 3,
            places: [
              { page: '联系我们', where: '地址', quote: '河北省邯郸市永年区' },
              { page: '页脚', where: '地址', quote: '河北省邯郸市永年区' },
            ],
          },
          {
            id: 'park',
            text: '邯郸永年标准件产业园',
            count: 8,
            role: 'replace',
            pages: ['关于我们', '联系我们'],
            pageCount: 6,
            places: [
              { page: '关于我们', where: '地址', quote: '邯郸永年标准件产业园' },
              { page: '联系我们', where: '地图说明', quote: '邯郸永年标准件产业园' },
            ],
          },
          {
            id: 'zone',
            text: '永年区工业园区',
            count: 2,
            role: 'replace',
            pages: ['招聘页', '页脚'],
            pageCount: 2,
            places: [
              { page: '招聘页', where: '工作地点', quote: '永年区工业园区' },
              { page: '页脚', where: '英文地址', quote: 'Yongnian Industrial Park' },
            ],
          },
        ],
      },
      {
        id: 'phone',
        name: '电话',
        proposalField: '统一电话',
        proposal: '0310-88888888',
        summary: '7 个页面 · 10 处 · 4 种说法',
        variants: [
          {
            id: 'keep',
            text: '0310-88888888',
            count: 3,
            role: 'keep',
            pages: ['联系我们', '页脚'],
            pageCount: 2,
            places: [
              { page: '联系我们', where: '电话', quote: '0310-88888888' },
              { page: '页脚', where: '电话', quote: '0310-88888888' },
            ],
          },
          {
            id: 'spaced',
            text: '0310-8888 8888',
            count: 4,
            role: 'replace',
            pages: ['首页', '关于我们'],
            pageCount: 3,
            places: [
              { page: '首页', where: '顶栏', quote: '0310-8888 8888' },
              { page: '关于我们', where: '联系方式', quote: '0310-8888 8888' },
            ],
          },
          {
            id: 'short',
            text: '88888888',
            count: 2,
            role: 'replace',
            pages: ['产品页', '页脚'],
            pageCount: 2,
            places: [{ page: '产品页', where: '询盘旁', quote: '88888888' }],
          },
          {
            id: 'intl',
            text: '+86 310 8888 8888',
            count: 1,
            role: 'replace',
            pages: ['英文联系页'],
            pageCount: 1,
            places: [{ page: '英文联系页', where: '电话', quote: '+86 310 8888 8888' }],
          },
        ],
      },
    ],
  },
}

function pagePreview(variant) {
  const names = variant.pages || []
  const total = variant.pageCount || names.length
  const head = names.slice(0, 2).join('、')
  if (total > 2) return `${head}等 ${total} 个页面`
  return head
}

function roleText(variant, proposal, skip) {
  if (skip) return '不改'
  if (variant.role === 'keep') return '建议保留'
  return `将改为「${proposal}」`
}

const PAGE_PATH = {
  首页: '/',
  关于我们: '/about.html',
  产品页: '/product.html',
  产品列表: '/products.html',
  英文产品页: '/en/product.html',
  英文关于我们: '/en/about.html',
  页脚: '/about.html',
  网站地图: '/sitemap.html',
  新闻中心: '/news.html',
  解决方案: '/solutions.html',
  首页横幅: '/',
  联系我们: '/contact.html',
  招聘页: '/jobs.html',
  英文联系页: '/en/contact.html',
}

function pagePath(page) {
  return PAGE_PATH[page] || '/page.html'
}

function hitRows(hit, fallbackProposal, customCopy, groupCopy) {
  if (!hit) return []
  const groups = hit.groups || [{ id: 'main', proposal: fallbackProposal, variants: hit.variants }]
  return groups.flatMap((group) => {
    const target = groupCopy[group.id] || (hit.groups ? group.proposal : customCopy || fallbackProposal)
    return (group.variants || [])
      .filter((variant) => variant.role !== 'keep')
      .flatMap((variant) => {
        const places = variant.places?.length ? variant.places : [{ page: variant.pages?.[0] || '页面', quote: variant.text }]
        return places.map((place, index) => ({
          id: `${group.id}-${variant.id}-${index}`,
          keyword: place.quote || variant.text,
          target,
          url: pagePath(place.page),
        }))
      })
  })
}

function replaceKeys(hit, itemId) {
  if (!hit) return []
  const groups = hit.groups || [{ id: '', variants: hit.variants }]
  return groups.flatMap((group) =>
    group.variants.filter((variant) => variant.role === 'replace').map((variant) => (group.id ? `${itemId}:${group.id}:${variant.id}` : `${itemId}:${variant.id}`)),
  )
}

function fieldLabel(field, suggestOnly) {
  if (suggestOnly && (field === '统一地址' || field === '统一电话')) return `建议${field}`
  return field
}

const ACTION_LINKS = {
  'trust-cert': 'https://new2024062018064084554.fastindexs.com/npmanager/lowcode/np/app/196602/1724686942397616128?instance=NEW2024062018064084554',
  'trust-case': 'https://new2024062018064084554.fastindexs.com/npmanager/lowcode/np/app/60003/1817967681753530368?instance=NEW2024062018064084554',
}

const CERT_EMPTY_PAGES = [
  { name: '荣誉资质', url: '/certifications' },
  { name: '荣誉资质详情', url: '/certifications/detail' },
]

const PRODUCT_EMPTY_PAGES = [
  { name: '产品列表', url: '/products' },
  { name: '产品详情页', url: '/products/detail' },
]

function EmptyPageMock({ published, pagesRemoved, onPublished, onTogglePages, productMode, onProductMode }) {
  return (
    <details className="empty-gate-mock">
      <summary>原型 · 空页面校验演示（荣誉资质 / 产品详情 0 条态）</summary>
      <p>已发布数据只算此刻后台显示/已发布条数，草稿与隐藏不算。页面按配置服务返回的未删除页面判断，地址以接口为准；详情页需要单独删除。</p>
      <div className="see-mock" role="group" aria-label="资质证书空页面校验">
        <span>
          荣誉资质 · 已发布 {published} 条 · 页面{pagesRemoved ? '已删除' : '已绑定'}
        </span>
        <button type="button" className={published === 0 ? 'is-on' : ''} onClick={() => onPublished(0)}>
          已发布 0 条
        </button>
        <button type="button" className={published > 0 ? 'is-on' : ''} onClick={() => onPublished(1)}>
          已发布 1 条
        </button>
        <button type="button" className={pagesRemoved ? 'is-on' : ''} onClick={onTogglePages}>
          {pagesRemoved ? '恢复绑定页面' : '删除绑定页面'}
        </button>
      </div>
      <div className="see-mock" role="group" aria-label="产品详情 0 条态短期止血演示">
        <span>产品详情（Sitemap 检测）</span>
        <button type="button" className={productMode === 'normal' ? 'is-on' : ''} onClick={() => onProductMode('normal')}>
          正常（抽检 10 条）
        </button>
        <button type="button" className={productMode === 'zero-bound' ? 'is-on' : ''} onClick={() => onProductMode('zero-bound')}>
          0 条 · 仍有产品页（拦截忽略）
        </button>
        <button type="button" className={productMode === 'zero-unbound' ? 'is-on' : ''} onClick={() => onProductMode('zero-unbound')}>
          0 条 · 无产品页/自定义应用（可忽略）
        </button>
      </div>
    </details>
  )
}

function ProductEmptyCard({ item, state, ignoreReason, onIgnore, onRestore, productMode }) {
  const ignored = state === 'ignored'
  return (
    <div id={`opt-item-${item.id}`} {...marks(S.card)} className={`opt-card${ignored ? ' is-ignored' : ''}`}>
      <span {...marks(S.card)} className="icon">
        <AiIcon scopes={[S.card]} name={ignored ? 'x-circle' : 'sparkle'} size={16} />
      </span>
      <div {...marks(S.card)} className="main">
        <div {...marks(S.card)} className="head">
          <h4 {...marks(S.card)} className="title">
            {item.title}
          </h4>
          {ignored ? (
            <span {...marks(S.card)} className="badge is-ignored">
              <AiIcon scopes={[S.card]} name="x-circle" size={12} />
              已忽略
            </span>
          ) : (
            <span {...marks(S.card)} className="badge pd-empty-badge">
              已检测 0 条
            </span>
          )}
        </div>
        {ignored && ignoreReason ? <p className="ignore-reason">忽略原因：{ignoreReason}</p> : null}
        {ignored ? null : (
          <>
            <div {...marks(S.card)} className="tags">
              <span {...marks(S.card)} className="tag">
                未检测到标准产品详情页
              </span>
              <span {...marks(S.card)} className="tag">
                {productMode === 'zero-bound' ? '设计器仍绑定产品管理页面' : '未绑定标准产品管理页面'}
              </span>
            </div>
            <div {...marks(S.card)} className="suggest">
              <p {...marks(S.card)}>
                <b {...marks(S.card)}>处理建议：</b>
                未检测到标准「产品管理」详情页。若使用自定义低代码应用承载，或本站无独立产品详情页，可点击「忽略」并填写原因放行；若尚未录入产品，请先在产品管理后台发布后重新检测。
              </p>
            </div>
          </>
        )}
        <div {...marks(S.card)} className="foot">
          {ignored ? (
            <button {...marks(S.card)} type="button" className="restore" onClick={onRestore}>
              恢复处理
            </button>
          ) : (
            <button {...marks(S.card)} type="button" className="btn" onClick={onIgnore}>
              忽略
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function presentFaqItem(item, faqs, faqNote) {
  if (item.id !== 'readable-faq') return item
  const plan = planFaqGenerate(faqs, 'ready')
  const tags = [`已发布 ${plan.published} 条`, `草稿 ${plan.drafts} 条`]
  const result = faqNote || item.result || 'FAQ 已自动补充并上线到数字门户常见问题应用'
  if (plan.mode === 'drafts') {
    return {
      ...item,
      tags,
      result,
      faqJump: true,
      explain: `已发布 ${plan.published} 条，少于 20 条。检测到后台有 ${plan.drafts} 条草稿待发布，发布后即可被 AI 识别。`,
      suggest: `检测到后台有 ${plan.drafts} 条草稿待发布，发布后即可被 AI 识别。`,
    }
  }
  return {
    ...item,
    tags,
    result,
    faqJump: false,
    explain: `已发布 ${plan.published} 条，少于 20 条。草稿不计入达标，当前草稿 ${plan.drafts} 条。`,
    suggest: `当前常见问题应用中已发布 FAQ 共 ${plan.published} 条，不足 20 条。AI 会结合网站上的产品、服务、公司实力与案例，在现有问答基础上增量补充至 20 条，并直接发布到常见问题。`,
  }
}

function VariantList({ variants, proposal, listKey, skipped, moreOpen, placeOpen, onSkip, onMore, onPlace }) {
  const shown = moreOpen ? variants : variants.slice(0, VARIANT_PREVIEW)
  const rest = variants.length - VARIANT_PREVIEW
  return (
    <div className="variant-list">
      {shown.map((variant) => {
        const key = `${listKey}:${variant.id}`
        const skip = variant.role === 'replace' && skipped[key]
        const placesOn = Boolean(placeOpen[key])
        return (
          <div key={variant.id} className={`variant-row${skip ? ' is-skip' : ''}`}>
            <div className="variant-top">
              <span className="variant-text">{variant.text}</span>
              <span className="variant-count">{variant.count} 处</span>
              <span className={`variant-role${skip ? ' is-skip' : variant.role === 'keep' ? ' is-keep' : ' is-replace'}`}>{roleText(variant, proposal, skip)}</span>
              <span className="variant-pages">{pagePreview(variant)}</span>
            </div>
            <div className="variant-actions">
              <button type="button" onClick={() => onPlace(key)}>
                {placesOn ? '收起位置' : '查看位置'}
              </button>
              {variant.role === 'replace' ? (
                <button type="button" onClick={() => onSkip(key)}>
                  {skip ? '恢复替换' : '这处不改'}
                </button>
              ) : null}
            </div>
            {placesOn ? (
              <div className="variant-places">
                {variant.places.map((place) => (
                  <div key={`${place.page}-${place.where}`} className="variant-place">
                    <b>
                      {place.page} · {place.where}
                    </b>
                    <span>{place.quote}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        )
      })}
      {rest > 0 ? (
        <button type="button" className="variant-more" onClick={() => onMore(listKey)}>
          {moreOpen ? '收起说法' : `还有 ${rest} 种说法`}
        </button>
      ) : null}
    </div>
  )
}

function OptimizeCard({ item, state, skipped, ignoreReason, onSkip, onHandle, onIgnore, onAct, onToast, onOpenFaq, faqCategories = [], faqCategoryId = '', onFaqCategoryChange }) {
  const [explainOpen, setExplainOpen] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [content, setContent] = useState('')
  const [fileName, setFileName] = useState('')
  const [runStep, setRunStep] = useState(null)
  const [customCopy, setCustomCopy] = useState('')
  const [editingCopy, setEditingCopy] = useState(false)
  const [copyDraft, setCopyDraft] = useState('')
  const [moreOpen, setMoreOpen] = useState({})
  const [placeOpen, setPlaceOpen] = useState({})
  const [groupCopy, setGroupCopy] = useState({})
  const [groupEdit, setGroupEdit] = useState('')
  const [groupDraft, setGroupDraft] = useState('')
  const [hitOpen, setHitOpen] = useState(false)
  const timers = useRef([])
  const hit = BRAND_HITS[item.id]
  const skipKeys = replaceKeys(hit, item.id)
  const allSkipped = skipKeys.length > 0 && skipKeys.every((key) => skipped[key])
  const showFaqCategory = item.id === 'readable-faq' && !item.faqJump
  const faqNoCategory = showFaqCategory && faqCategories.length === 0
  const actionDisabled = allSkipped || faqNoCategory
  const done = state === 'done'
  const ignored = state === 'ignored'
  const running = runStep !== null
  const steps = item.steps
    || (item.action.form
      ? item.action.form.type === 'upload'
        ? ['解析上传的文件', 'AI 提取并生成内容', '校验并生效']
        : ['读取你补充的资料', 'AI 生成网站内容', '校验并生效']
      : ['扫描全站，定位待改内容', 'AI 改写并替换内容', '校验并生效'])
  const percent = Math.round((Math.min(runStep || 0, steps.length) / steps.length) * 100)
  const doneNote = customCopy ? `已按你确认的文案生效：「${customCopy}」` : item.result || '已生效'

  function clearTimers() {
    timers.current.forEach((id) => window.clearTimeout(id))
    timers.current = []
  }

  useEffect(() => () => clearTimers(), [])

  useEffect(() => {
    if (!state) {
      clearTimers()
      setRunStep(null)
      setFormOpen(false)
      setContent('')
      setFileName('')
      setCustomCopy('')
      setEditingCopy(false)
      setExplainOpen(false)
      setMoreOpen({})
      setPlaceOpen({})
      setGroupCopy({})
      setGroupEdit('')
      setGroupDraft('')
    }
  }, [state])

  function startRun() {
    if (running) return
    clearTimers()
    setRunStep(0)
    setFormOpen(false)
    setEditingCopy(false)
    const next = []
    for (let index = 0; index < steps.length; index += 1) {
      next.push(window.setTimeout(() => setRunStep(index + 1), STEP_MS * (index + 1)))
    }
    next.push(
      window.setTimeout(() => {
        setRunStep(null)
        onHandle(item, 'agree')
      }, STEP_MS * steps.length + STEP_TAIL),
    )
    timers.current = next
  }

  function handleAction() {
    if (actionDisabled) return
    if (item.faqJump) {
      onOpenFaq?.()
      return
    }
    if (item.id === 'trust-case') {
      onAct?.(item)
      window.dispatchEvent(new CustomEvent('growth-open-portal-content', { detail: { content: '客户案例', openAiCase: true } }))
      return
    }
    const link = ACTION_LINKS[item.id]
    if (link) {
      onAct?.(item)
      window.open(link, '_blank', 'noopener,noreferrer')
      return
    }
    if (item.action.form) setFormOpen((value) => !value)
    else startRun()
  }

  function handleSubmit() {
    if (!content.trim() && !fileName) {
      onToast('warning', '请先填写资料或选择文件')
      return
    }
    startRun()
  }

  return (
    <div id={`opt-item-${item.id}`} {...marks(S.card)} className={`opt-card${done ? ' is-done' : ''}${ignored ? ' is-ignored' : ''}`}>
      <span {...marks(S.card)} className="icon">
        <AiIcon scopes={[S.card]} name={done ? 'check-circle' : 'sparkle'} size={16} />
      </span>
      <div {...marks(S.card)} className="main">
        <div {...marks(S.card)} className="head">
          <h4 {...marks(S.card)} className="title">
            {item.title}
          </h4>
          {done ? (
            <span {...marks(S.card)} className="badge is-done">
              <AiIcon scopes={[S.card]} name="check-circle" size={12} />
              已生效
            </span>
          ) : ignored ? (
            <span {...marks(S.card)} className="badge is-ignored">
              <AiIcon scopes={[S.card]} name="x-circle" size={12} />
              已忽略
            </span>
          ) : item.auto ? (
            <span {...marks(S.card)} className="badge">
              AI 可自动优化
            </span>
          ) : null}
        </div>
        {ignored && ignoreReason ? <p className="ignore-reason">忽略原因：{ignoreReason}</p> : null}
        {done ? (
          <p {...marks(S.card)} className="result">
            <AiIcon scopes={[S.card]} name="check-circle" size={14} />
            {doneNote}
          </p>
        ) : (
          <>
            {(item.tags.length && !hit) || (showFaqCategory && !running && !ignored) ? (
              <div {...marks(S.card)} className="tags">
                {item.tags.map((tag) => (
                  <span {...marks(S.card)} key={tag} className="tag">
                    {tag}
                  </span>
                ))}
                {showFaqCategory && !running && !ignored ? (
                  <span className="faq-cat-inline">
                    <label htmlFor={`faq-cat-${item.id}`}>发布至分类：</label>
                    <select
                      id={`faq-cat-${item.id}`}
                      className="faq-cat-select"
                      value={faqCategoryId}
                      onChange={(event) => onFaqCategoryChange?.(event.target.value)}
                    >
                      {faqCategories.length > 0 ? (
                        faqCategories.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.name}
                          </option>
                        ))
                      ) : (
                        <option value="">暂无分类</option>
                      )}
                    </select>
                  </span>
                ) : null}
              </div>
            ) : null}
            {ignored ? null : (
              <div {...marks(S.card)} className="suggest">
                <p {...marks(S.card)}>
                  <b {...marks(S.card)}>优化建议：</b>
                  {item.suggest}
                </p>
                {hit && !running ? (
                  <div className="hit-bar">
                    <button type="button" className="hit-fold" aria-expanded={hitOpen} onClick={() => setHitOpen((open) => !open)}>
                      {hitOpen ? '收起' : '详情'} <AiIcon scopes={[S.card]} className={`arrow${hitOpen ? ' open' : ''}`} name="chevron-down" size={12} />
                    </button>
                    <button
                      type="button"
                      className="proposal-edit"
                      onClick={() => {
                        setCopyDraft(customCopy || item.proposal || '')
                        setEditingCopy((open) => !open)
                      }}
                    >
                      <AiIcon scopes={[S.card]} name="edit" size={12} /> 改用其他文案
                    </button>
                  </div>
                ) : null}
                {hit && editingCopy && !running ? (
                  hit.groups ? (
                    hit.groups.map((group) => (
                      <div key={group.id} className="variant-edit">
                        <span>{group.proposalField}：</span>
                        <textarea
                          rows={2}
                          value={groupCopy[group.id] ?? group.proposal}
                          onChange={(event) => setGroupCopy((current) => ({ ...current, [group.id]: event.target.value }))}
                        />
                      </div>
                    ))
                  ) : (
                    <div {...marks(S.card)} className="proposal">
                      <div {...marks(S.card)} className="proposal-label">
                        {item.proposalField}：
                      </div>
                      <textarea {...marks(S.card)} className="proposal-input" rows={2} value={copyDraft} placeholder={item.proposal} onChange={(event) => setCopyDraft(event.target.value)} />
                      <div {...marks(S.card)} className="proposal-actions">
                        <button
                          {...marks(S.card)}
                          type="button"
                          className="proposal-apply"
                          onClick={() => {
                            setCustomCopy(copyDraft.trim())
                            setEditingCopy(false)
                          }}
                        >
                          <AiIcon scopes={[S.card]} name="check" size={12} /> 就用这个
                        </button>
                        <button
                          {...marks(S.card)}
                          type="button"
                          className="proposal-reset"
                          onClick={() => {
                            setCustomCopy('')
                            setEditingCopy(false)
                          }}
                        >
                          恢复 AI 建议
                        </button>
                      </div>
                    </div>
                  )
                ) : null}
              </div>
            )}
            {hit && hitOpen && !running && !ignored ? (
              <div className="hit">
                <table className="hit-table">
                  <thead>
                    <tr>
                      <th>关键词</th>
                      <th>统一为</th>
                      <th>所在 URL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hitRows(hit, item.proposal, customCopy, groupCopy).map((row) => (
                      <tr key={row.id}>
                        <td className="keyword">{row.keyword}</td>
                        <td className="target">{row.target}</td>
                        <td>
                          <div className="url">{row.url}</div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </>
        )}
        {running ? (
          <div {...marks(S.card)} className="run">
            <div {...marks(S.card)} className="run-head">
              <i className="spin" />
              <span {...marks(S.card)} className="run-title">
                AI 正在执行…
              </span>
              <span {...marks(S.card)} className="run-pct">
                {percent}%
              </span>
            </div>
            <div {...marks(S.card)} className="run-bar">
              <span style={{ width: `${percent}%` }} />
            </div>
            <div {...marks(S.card)} className="run-steps">
              {steps.map((step, index) => (
                <div {...marks(S.card)} key={step} className={`run-step${index < runStep ? ' is-done' : ''}${index === runStep ? ' is-current' : ''}`}>
                  {index < runStep ? <AiIcon scopes={[S.card]} name="check-circle" size={14} /> : index === runStep ? <i className="spin" /> : <AiIcon scopes={[S.card]} name="circle" size={14} />}
                  <span>{step}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div {...marks(S.card)} className="foot">
            {ignored ? (
              <button {...marks(S.card)} type="button" className="restore" onClick={() => onHandle(item, 'restore')}>
                恢复处理
              </button>
            ) : done ? (
              item.id === 'readable-faq' || item.resultLink ? (
                <button
                  {...marks(S.card)}
                  type="button"
                  className="btn primary"
                  onClick={() => (item.id === 'readable-faq' ? onOpenFaq?.() : window.open(item.resultLink, '_blank', 'noopener,noreferrer'))}
                >
                  {item.resultAction || '去查看'}
                </button>
              ) : null
            ) : (
              <>
                <button {...marks(S.card)} type="button" className="btn primary" disabled={actionDisabled} onClick={handleAction}>
                  <AiIcon scopes={[S.card]} name={item.action.icon} size={14} /> {formOpen ? '收起' : item.action.text}
                </button>
                <button {...marks(S.card)} type="button" className="btn" onClick={() => (onIgnore ? onIgnore(item) : onHandle(item, 'ignore'))}>
                  忽略
                </button>
              </>
            )}
            <button {...marks(S.card)} type="button" className="explain" onClick={() => setExplainOpen((value) => !value)}>
              {explainOpen ? '收起说明' : '问题说明'} <AiIcon scopes={[S.card]} className={`arrow${explainOpen ? ' open' : ''}`} name="chevron-down" size={12} />
            </button>
          </div>
        )}
        {explainOpen && !running ? (
          <p {...marks(S.card)} className="explain-text">
            {item.explain}
          </p>
        ) : null}
        {formOpen && !running && !done && !ignored ? (
          <div {...marks(S.card)} className="form">
            <textarea
              {...marks(S.card)}
              className="form-input"
              rows={3}
              placeholder={item.action.form.placeholder}
              value={content}
              onChange={(event) => setContent(event.target.value)}
            />
            <div {...marks(S.card)} className="form-or">
              或上传文件
            </div>
            {fileName ? (
              <div {...marks(S.card)} className="file-chip">
                <AiIcon scopes={[S.card]} name="file-text" size={16} />
                <span>{fileName}</span>
                <button type="button" onClick={() => setFileName('')}>
                  移除
                </button>
              </div>
            ) : (
              <label {...marks(S.card)} className="file-pick">
                <AiIcon scopes={[S.card]} name="upload" size={16} />
                <span>点击选择文件（支持 PDF / Excel / Word / JPG / PNG）</span>
                <input
                  type="file"
                  accept={FILE_ACCEPT}
                  onChange={(event) => {
                    const file = event.target.files && event.target.files[0]
                    setFileName(file ? file.name : '')
                    event.target.value = ''
                  }}
                />
              </label>
            )}
            <div {...marks(S.card)} className="form-foot">
              <button {...marks(S.card)} type="button" className="btn primary" onClick={handleSubmit}>
                {item.action.form.submit}
              </button>
              <span {...marks(S.card)} className="form-tip">
                提交后 AI 会自动执行，无需其他操作
              </span>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}

function SectionScan({ steps, step, percent }) {
  const doneAll = step >= steps.length
  const shown = typeof percent === 'number' ? percent : Math.round((Math.min(step, steps.length) / steps.length) * 100)
  return (
    <div className="opt-scan">
      <div className="opt-scan-head">
        {doneAll ? <AiIcon name="check-circle" size={14} /> : <i className="spin" />}
        <span className="opt-scan-title">{doneAll ? '本板块检测完成' : '正在检测'}</span>
        <span className="opt-scan-pct">{shown}%</span>
      </div>
      <div className="opt-scan-bar">
        <span style={{ width: `${shown}%` }} />
      </div>
      <div className="opt-scan-steps">
        {steps.map((label, index) => (
          <div key={label} className={`opt-scan-step${index < step ? ' is-done' : ''}${index === step ? ' is-current' : ''}`}>
            {index < step ? <AiIcon name="check-circle" size={14} /> : index === step ? <i className="spin" /> : <AiIcon name="circle" size={14} />}
            <span>{label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function OptimizeSection({ section, handled, skipped, ignoreReasons, detecting, detected, phase, open, onToggle, onSkip, onHandle, onIgnore, onAct, onToast, faqs, faqNote, faqCategories, faqCategoryId, onFaqCategoryChange, onOpenFaq, onProductIgnored, onProductSettled, productMode = 'normal', edition = 'phase3' }) {
  const [introOpen, setIntroOpen] = useState(false)
  const publishedShort = planFaqGenerate(faqs, 'ready').published < 20
  const visibleItems = section.items
  const pendingCount = visibleItems.filter((item) => (item.id === 'readable-faq' && !publishedShort ? false : !handled[item.id])).length
  const done = pendingCount === 0 && !phase
  const running = phase?.status === 'run'
  const waiting = phase?.status === 'wait'
  const scanned = phase?.status === 'done'
  const awaiting = !detected && !phase
  const percent = typeof phase?.percent === 'number' ? phase.percent : phase ? Math.round((Math.min(phase.step, phase.steps.length) / phase.steps.length) * 100) : 0
  const track = waiting ? 0 : percent
  const idleBrief = section.code === 'readable'
    ? (publishedShort ? '已发布 FAQ 少于 20 条、产品详情信息不足、营销化表达过多' : 'FAQ 已补充上线、产品详情信息不足、营销化表达过多')
    : section.brief
  const brief = running ? phase.steps[phase.step] : scanned ? '本板块检测完成' : awaiting ? '尚未检测' : done ? '本板块问题已全部优化完成' : idleBrief
  return (
    <div
      {...marks(S.report, S.opt)}
      id={`opt-${section.code}`}
      className={`opt-section report-section theme-${section.theme}${open ? ' is-open' : ''}${running ? ' is-scanning' : ''}${waiting ? ' is-scan-wait' : ''}${scanned ? ' is-scanned' : ''}`}
    >
      <div
        {...marks(S.opt)}
        className="opt-bar"
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={onToggle}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            onToggle()
          }
        }}
      >
        <span {...marks(S.opt)} className="bar" />
        <span {...marks(S.opt)} className="bar-icon">
          <AiIcon scopes={[S.opt]} name={section.icon} size={16} />
        </span>
        <div {...marks(S.opt)} className="bar-text">
          <span {...marks(S.opt)} className="bar-title">
            {section.title}
          </span>
          <p {...marks(S.opt)} className="bar-brief">
            {brief}
          </p>
          {phase ? (
            <span className={`scan-track${running ? ' is-run' : ''}`}>
              <span style={{ width: `${track}%` }} />
            </span>
          ) : null}
        </div>
        <div {...marks(S.opt)} className="bar-right">
          {running ? (
            <span className="opt-scan-pct">{percent}%</span>
          ) : waiting ? (
            <span {...marks(S.opt)} className="pending">
              等待检测
            </span>
          ) : scanned ? (
            <span {...marks(S.opt)} className="pending is-scanned">
              已检测
            </span>
          ) : awaiting ? (
            <span {...marks(S.opt)} className="pending is-await">
              待检测
            </span>
          ) : done ? (
            <span {...marks(S.opt)} className="good-pill">
              <i>
                <AiIcon scopes={[S.opt]} name="check" size={10} />
              </i>
              Good
            </span>
          ) : (
            <span {...marks(S.opt)} className="pending">
              {pendingCount} 项待确认
            </span>
          )}
          <AiIcon scopes={[S.opt]} className="chevron" name={open ? 'chevron-down' : 'chevron-right'} size={16} />
        </div>
      </div>
      {phase && !waiting ? <SectionScan steps={phase.steps} step={phase.step} percent={percent} /> : null}
      {open && awaiting ? (
        <div className="opt-await">
          <p>本板块尚未检测。请点击上方「立即检测」按钮进行检测。</p>
        </div>
      ) : null}
      {open && !phase && detected ? (
        <div {...marks(S.opt)} className="opt-detail">
          <div {...marks(S.opt)} className="detail-tools">
            <button {...marks(S.opt)} type="button" className="what" onClick={() => setIntroOpen((value) => !value)}>
              <AiIcon scopes={[S.opt]} name="info" size={14} /> {introOpen ? '收起说明' : '这项做什么'}
            </button>
          </div>
          {introOpen ? (
            <div {...marks(S.opt)} className="intro">
              <AiIcon scopes={[S.opt]} className="intro-icon" name="info" size={16} />
              <div {...marks(S.opt)} className="intro-body">
                <p {...marks(S.opt)} className="intro-sub">
                  {section.subtitle}
                </p>
                <p {...marks(S.opt)}>
                  <b {...marks(S.opt)}>这是什么：</b>
                  {section.purpose}
                </p>
                <p {...marks(S.opt)}>
                  <b {...marks(S.opt)} className="is-theme">
                    对你的价值：
                  </b>
                  {section.value}
                </p>
              </div>
            </div>
          ) : null}
          <div {...marks(S.opt)} className="opt-list">
            {visibleItems.map((item) =>
              item.id === 'readable-product' ? (
                productMode === 'normal' ? (
                  <ProductDetailGap
                    key={item.id}
                    anchorId={`opt-item-${item.id}`}
                    detecting={detecting}
                    edition={edition}
                    onResolved={() => onHandle(item, 'agree')}
                    onProductIgnored={onProductIgnored}
                    onSettled={onProductSettled}
                  />
                ) : (
                  <ProductEmptyCard
                    key={item.id}
                    item={item}
                    state={handled[item.id]}
                    ignoreReason={ignoreReasons?.[item.id]}
                    productMode={productMode}
                    onIgnore={() => (onIgnore ? onIgnore(item) : onHandle(item, 'ignore'))}
                    onRestore={() => onHandle(item, 'restore')}
                  />
                )
              ) : (
                <OptimizeCard key={item.id} item={presentFaqItem(item, faqs, faqNote)} state={item.id === 'readable-faq' && !publishedShort ? 'done' : handled[item.id]} ignoreReason={ignoreReasons?.[item.id]} skipped={skipped} onSkip={onSkip} onHandle={onHandle} onIgnore={onIgnore} onAct={onAct} onToast={onToast} onOpenFaq={onOpenFaq} faqCategories={faqCategories} faqCategoryId={faqCategoryId} onFaqCategoryChange={onFaqCategoryChange} />
              ),
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}

function CrawlerLogs() {
  const [active, setActive] = useState('all')
  const [refreshing, setRefreshing] = useState(false)
  const series = readyData.crawlerSeries[active] || readyData.crawlerSeries.all
  const activeName = active === 'all' ? '全部爬虫' : botLabel(readyData.crawlerTabs.find((item) => item.key === active)?.code || active)
  return (
    <div {...marks(S.report, S.log)} className="crawler-logs">
      <p {...marks(S.log)} className="caption">
        近 30 天各爬虫访问次数
      </p>
      <div {...marks(S.log)} className="bots">
        {readyData.crawlerTabs.map((tab) => (
          <button {...marks(S.log)} key={tab.key} type="button" className={`bot${active === tab.key ? ' active' : ''}`} onClick={() => setActive(tab.key)}>
            <span {...marks(S.log)} className="name" title={tab.code}>
              {tab.label}
            </span>
            <span {...marks(S.log)} className="count">
              {tab.count}
            </span>
          </button>
        ))}
      </div>
      <div {...marks(S.log)} className="panel">
        <div {...marks(S.log)} className="panel-head">
          <p {...marks(S.log)} className="panel-title">
            <AiIcon scopes={[S.log]} className="icon" name="trend" size={18} />
            近 30 天访问趋势
            <small {...marks(S.log)}>{activeName}</small>
          </p>
          <div {...marks(S.log)} className="stats">
            <span {...marks(S.log)}>
              合计 <b {...marks(S.log)}>{series.total}</b> 次
            </span>
            <span {...marks(S.log)}>
              日均 <b {...marks(S.log)}>{series.avg}</b> 次
            </span>
            <span {...marks(S.log)}>
              峰值 <b {...marks(S.log)}>{series.max}</b> 次
            </span>
          </div>
        </div>
        <TrendChart trend={series.trend} />
      </div>
      <div {...marks(S.log)} className="panel">
        <div {...marks(S.log)} className="panel-head">
          <p {...marks(S.log)} className="panel-title">
            <AiIcon scopes={[S.log]} className="icon" name="activity" size={18} />
            访问日志
            <small {...marks(S.log)}>
              {activeName} · 共 {series.rows.length} 条
            </small>
          </p>
          <div {...marks(S.log)} className="tools">
            <span {...marks(S.log)} className="range">
              <AiIcon scopes={[S.log]} name="clock" size={14} />
              最近 24 小时
            </span>
            <button
              {...marks(S.log)}
              type="button"
              className="refresh"
              disabled={refreshing}
              onClick={() => {
                setRefreshing(true)
                window.setTimeout(() => setRefreshing(false), 500)
              }}
            >
              {refreshing ? <i className="spin" /> : <AiIcon scopes={[S.log]} name="refresh" size={14} />} 刷新
            </button>
          </div>
        </div>
        {series.rows.length === 0 ? (
          <div {...marks(S.log)} className="state">
            最近 24 小时暂无访问记录
          </div>
        ) : (
          <div className="ready-table-wrap">
            <table className="ready-table">
              <thead>
                <tr>
                  <th style={{ width: 170 }}>时间</th>
                  <th style={{ width: 160 }}>AI 爬虫</th>
                  <th>访问页面</th>
                  <th style={{ width: 90 }}>状态</th>
                  <th style={{ width: 90 }}>耗时</th>
                  <th>User-Agent</th>
                </tr>
              </thead>
              <tbody>
                {series.rows.map((row) => (
                  <tr key={`${row.time}-${row.bot}-${row.path}`}>
                    <td>{row.time}</td>
                    <td>
                      <span {...marks(S.log)} className="bot-tag" title={row.bot}>
                        {botLabel(row.bot)}
                      </span>
                    </td>
                    <td className="path" title={row.path}>
                      {row.path}
                    </td>
                    <td>
                      <span {...marks(S.log)} className={`status ${statusClass(row.status)}`}>
                        {row.status}
                      </span>
                    </td>
                    <td>{row.duration}s</td>
                    <td className="ua" title={row.ua}>
                      {row.ua}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

function PhaseSwitch({ edition, onChange }) {
  return (
    <div className="ready-phase" role="tablist" aria-label="版本">
      <span>Mock</span>
      <button type="button" role="tab" aria-selected={edition === 'phase2'} className={edition === 'phase2' ? 'is-on' : ''} onClick={() => onChange('phase2')}>
        二期
      </button>
      <button type="button" role="tab" aria-selected={edition === 'phase3'} className={edition === 'phase3' ? 'is-on' : ''} onClick={() => onChange('phase3')}>
        三期
      </button>
    </div>
  )
}

function ReadyGate({ onStart, edition, onEdition }) {
  return (
    <div className="ready-gate">
      <PhaseSwitch edition={edition} onChange={onEdition} />
      <div className="ready-gate-card">
        <div className="ready-gate-inner">
          <div className="ready-gate-kicker">
            <span className="ready-gate-pill">
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <path fill="currentColor" d="M8 1.2l1.15 3.55L12.7 5.9 9.15 7.05 8 10.6 6.85 7.05 3.3 5.9l3.55-1.15L8 1.2zM12.4 9.2l.55 1.65 1.65.55-1.65.55-.55 1.65-.55-1.65-1.65-.55 1.65-.55.55-1.65z" />
              </svg>
              AI READY
            </span>
            <span>数字门户 · AI 友好性基础层</span>
          </div>
          <h1>让 AI 看见你、看懂你</h1>
          <p>
            AI 友好性检测分两层：技术层确认 AI 抓得到，服务层确保 AI 看得懂。
            <br />
            逐项检查站点的 <em>7 项 AI 友好性关键项</em>。
            <br />
            诊断站点核心内容，把 AI 读不懂的表达改写成它能直接引用的内容。
          </p>
          <button type="button" className="ready-gate-start" onClick={onStart}>
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path fill="currentColor" d="M5.2 3.2v9.6L13 8 5.2 3.2z" />
            </svg>
            开始一键诊断
          </button>
          <small>全程自动，完成后只需确认发布</small>
        </div>
      </div>
    </div>
  )
}

function sectionOf(focusKey) {
  if (!focusKey) return null
  if (focusKey.startsWith('readable')) return 'readable'
  if (focusKey.startsWith('trust')) return 'trust'
  if (focusKey.startsWith('brand')) return 'brand'
  return null
}

export function ContentOptimizeBoard() {
  const sections = useMemo(() => readyData.optimizeSections, [])
  const [openGroup, setOpenGroup] = useState(null)
  const [handled, setHandled] = useState({})
  const [skipped, setSkipped] = useState({})
  const [toast, setToast] = useState(null)
  const [faqs, setFaqs] = useState(() => getFaqs())
  const faqCategories = useMemo(() => getFaqCategories(), [])
  const [faqCategoryId, setFaqCategoryId] = useState(() => faqCategories[0]?.id || '')
  const [faqNote, setFaqNote] = useState('')
  const toastTimer = useRef(0)

  useEffect(() => subscribeFaqs(setFaqs), [])

  useEffect(() => {
    setOptimizeDone(Object.values(handled).some((value) => value === 'done'))
  }, [handled])

  useEffect(() => () => setOptimizeDone(false), [])

  useEffect(() => {
    if (planFaqGenerate(faqs, 'ready').mode !== 'drafts') return
    setHandled((current) => {
      if (!current['readable-faq']) return current
      const next = { ...current }
      delete next['readable-faq']
      return next
    })
  }, [faqs])

  function showToast(type, text) {
    window.clearTimeout(toastTimer.current)
    setToast({ type, text })
    toastTimer.current = window.setTimeout(() => setToast(null), 2200)
  }

  function handleOptimize(item, action) {
    if (action === 'agree' && item.id === 'readable-faq') {
      const targetCategory = resolveFaqCategory(faqCategoryId)
      generateFaqs('ready', targetCategory.id)
      setFaqNote(`FAQ 已自动补充并发布至「${targetCategory.name}」`)
    }
    if (action === 'agree' && !item.action.ignorable && !item.action.form) {
      showToast('info', '该入口即将开放')
      return
    }
    setHandled((current) => {
      const next = { ...current }
      if (action === 'restore') delete next[item.id]
      else next[item.id] = action === 'agree' ? 'done' : 'ignored'
      return next
    })
  }

  return (
    <div className="ai-ready ed-ready-live">
      <SectionTitle
        title="被 AI 理解 · 内容优化"
        icon="book-open"
        color="#9333ea"
        tip="AI 自动检测 → 生成建议 → 你确认或补充 → 自动生效"
        tipIcon="sparkle"
        action={
          <span {...marks(S.title)} className="detect-wrap">
            <button {...marks(S.title)} type="button" className="detect is-done" disabled>
              <AiIcon scopes={[S.title]} name="check" size={14} /> 已检测
            </button>
          </span>
        }
      />
      {sections.map((section) => (
        <OptimizeSection
          key={section.code}
          section={section}
          handled={handled}
          skipped={skipped}
          detecting={false}
          detected
          phase={null}
          open={openGroup === section.code}
          onToggle={() => setOpenGroup((current) => (current === section.code ? null : section.code))}
          onHandle={handleOptimize}
          onSkip={(key) => setSkipped((current) => ({ ...current, [key]: !current[key] }))}
          onAct={() => {}}
          onToast={showToast}
          faqs={faqs}
          faqNote={faqNote}
          faqCategories={faqCategories}
          faqCategoryId={faqCategoryId}
          onFaqCategoryChange={setFaqCategoryId}
          onOpenFaq={() => {
            window.dispatchEvent(new CustomEvent('growth-open-portal-content', { detail: { content: '常见问题' } }))
          }}
        />
      ))}
      {toast ? <div className={`ready-toast is-${toast.type}`}>{toast.text}</div> : null}
    </div>
  )
}

function MockPageSwitch({ page, onChange }) {
  return (
    <div className="ready-mock-switch" role="tablist" aria-label="Mock 页面切换">
      <button type="button" role="tab" aria-selected={page === 'current'} className={page === 'current' ? 'is-on' : ''} onClick={() => onChange('current')}>
        当前版本
      </button>
      <button type="button" role="tab" aria-selected={page === 'editor'} className={page === 'editor' ? 'is-on' : ''} onClick={() => onChange('editor')}>
        建站编辑
      </button>
    </div>
  )
}

export default function AIReady({ focusKey, focusStamp }) {
  const diagnosed = hasDiagnosed()
  const jumped = Boolean(focusKey)
  const [entered, setEntered] = useState(diagnosed || jumped)
  const [seeMock, setSeeMock] = useState('ready')
  const [edition, setEditionState] = useState(() => {
    try {
      return sessionStorage.getItem('ai-ready-edition') === 'phase2' ? 'phase2' : 'phase3'
    } catch {
      return 'phase3'
    }
  })
  function setEdition(next) {
    setEditionState(next)
    try {
      sessionStorage.setItem('ai-ready-edition', next)
    } catch {
      /* ignore */
    }
  }
  const [schemaReady, setSchemaReady] = useState(false)
  const checks = useMemo(() => (seeMock === 'attention' ? attentionChecks(readyData.checks, schemaReady) : readyData.checks), [seeMock, schemaReady])
  const [openMap, setOpenMap] = useState({})
  const [openGroup, setOpenGroup] = useState(() => sectionOf(focusKey))
  const [handled, setHandled] = useState({})
  const [skipped, setSkipped] = useState({})
  const [acted, setActed] = useState({})
  const [detected, setDetected] = useState(diagnosed || jumped)
  const [detecting, setDetecting] = useState({})
  const [scan, setScan] = useState(null)
  const [now, setNow] = useState(0)
  const [dialog, setDialog] = useState(null)
  const [toast, setToast] = useState(null)
  const [regenerating, setRegenerating] = useState('')
  const [faqs, setFaqs] = useState(() => getFaqs())
  const faqCategories = useMemo(() => getFaqCategories(), [])
  const [faqCategoryId, setFaqCategoryId] = useState(() => faqCategories[0]?.id || '')
  const [faqNote, setFaqNote] = useState('')
  const [seeScanning, setSeeScanning] = useState(false)
  const [ignoreAsk, setIgnoreAsk] = useState(null)
  const [recheckAsk, setRecheckAsk] = useState(false)
  const [ignoreType, setIgnoreType] = useState('keep')
  const [ignoreNote, setIgnoreNote] = useState('')
  const [ignoreError, setIgnoreError] = useState(false)
  const [ignoreReasons, setIgnoreReasons] = useState({})
  const [certPublished, setCertPublished] = useState(0)
  const [certPagesRemoved, setCertPagesRemoved] = useState(false)
  const [productMode, setProductMode] = useState('normal')
  const [emptyBlock, setEmptyBlock] = useState(null)
  const [contentChanges, setContentChanges] = useState({})
  const checkRef = useRef(null)
  const brandRef = useRef(null)
  const toastTimer = useRef(0)
  const scanTimers = useRef([])
  const armScan = useRef(false)
  const contentScanOn = useRef(false)
  const pdpBase = useRef(pdpSignature(getPdpReadyState()))
  const faqBase = useRef(faqSignature(getFaqs()))

  function gateBlock(item) {
    if (item?.id === 'trust-cert') {
      if (certPublished > 0 || certPagesRemoved) return null
      return { appName: '荣誉资质', pages: CERT_EMPTY_PAGES }
    }
    if (item?.id === 'readable-product' && productMode === 'zero-bound') {
      return { appName: '产品管理', pages: PRODUCT_EMPTY_PAGES }
    }
    return null
  }

  function switchProductMode(next) {
    setProductMode(next)
    setOpenGroup('readable')
    setHandled((current) => {
      if (!current['readable-product']) return current
      const copy = { ...current }
      delete copy['readable-product']
      return copy
    })
    setIgnoreReasons((current) => {
      if (!current['readable-product']) return current
      const copy = { ...current }
      delete copy['readable-product']
      return copy
    })
  }

  function markContentChange(id) {
    if (!id || contentScanOn.current) return
    setContentChanges((current) => (current[id] ? current : { ...current, [id]: true }))
  }

  function showToast(type, text) {
    window.clearTimeout(toastTimer.current)
    setToast({ type, text })
    toastTimer.current = window.setTimeout(() => setToast(null), 2200)
  }

  function itemVisible(item) {
    return item.id !== 'readable-faq' || planFaqGenerate(faqs, 'ready').published < 20
  }

  function pendingOf(code) {
    const section = readyData.optimizeSections.find((item) => item.code === code)
    return section.items.filter((item) => itemVisible(item) && !handled[item.id]).length
  }

  useEffect(() => subscribeFaqs(setFaqs), [])

  useEffect(() => {
    if (contentScanOn.current) return
    const next = faqSignature(faqs)
    if (next === faqBase.current) {
      setContentChanges((current) => {
        if (!current['readable-faq']) return current
        const copy = { ...current }
        delete copy['readable-faq']
        return copy
      })
      return
    }
    setContentChanges((current) => (current['readable-faq'] ? current : { ...current, 'readable-faq': true }))
  }, [faqs])

  useEffect(
    () =>
      subscribePdpReadyState((snap) => {
        if (contentScanOn.current) return
        const next = pdpSignature(snap)
        if (next === pdpBase.current) {
          setContentChanges((current) => {
            if (!current['readable-product']) return current
            const copy = { ...current }
            delete copy['readable-product']
            return copy
          })
          return
        }
        setContentChanges((current) => (current['readable-product'] ? current : { ...current, 'readable-product': true }))
      }),
    [],
  )

  useEffect(() => {
    if (planFaqGenerate(faqs, 'ready').mode !== 'drafts') return
    setHandled((current) => {
      if (!current['readable-faq']) return current
      const next = { ...current }
      delete next['readable-faq']
      return next
    })
  }, [faqs])

  function handleOptimize(item, action) {
    if (action === 'agree' && item.id === 'readable-faq') {
      const targetCategory = resolveFaqCategory(faqCategoryId)
      generateFaqs('ready', targetCategory.id)
      setFaqNote(`FAQ 已自动补充并发布至「${targetCategory.name}」`)
    }
    if (action === 'agree' && !item.action.ignorable && !item.action.form) {
      showToast('info', '该入口即将开放')
      return
    }
    if (action === 'agree') markContentChange(item.id)
    setHandled((current) => {
      const next = { ...current }
      if (action === 'restore') delete next[item.id]
      else next[item.id] = action === 'agree' ? 'done' : 'ignored'
      return next
    })
  }

  function clearScanTimers() {
    scanTimers.current.forEach((id) => window.clearTimeout(id))
    scanTimers.current = []
  }

  useEffect(() => () => clearScanTimers(), [])

  function switchSeeMock(next) {
    setSeeMock(next)
    setSchemaReady(false)
    setOpenMap({ llms: true, schema: true, opengraph: true, https: true })
  }

  function handleLlmsPreview() {
    setDialog({ title: 'llms.txt 内容', text: readyData.llmsText, scope: S.llms })
  }

  function handleLlmsGenerate() {
    showToast('success', 'llms.txt 已重新生成')
  }

  function handleLlmsUpload(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const name = file.name || ''
    if (!name.toLowerCase().endsWith('.txt')) {
      showToast('warning', '仅支持上传 txt 文件')
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      showToast('warning', '文件大小不超过 10M')
      return
    }
    showToast('success', `已上传 ${name}`)
  }

  function handleDetectSee() {
    if (seeScanning) return
    setSeeScanning(true)
    window.setTimeout(() => {
      setSeeScanning(false)
      showToast('success', '关键项检查已重新检测')
    }, 1600)
  }

  function handleDetectContent(force = false) {
    if (detectingAny || contentScanOn.current) return
    if (!force && contentPending > 0) return
    contentScanOn.current = true
    clearScanTimers()
    setFaqNote('')
    setIgnoreReasons({})
    const startedAt = Date.now()
    setDetecting(Object.fromEntries(CONTENT_SCAN.map((item) => [item.code, true])))
    setScan({ startedAt })
    setNow(startedAt)
    document.getElementById('opt-brand')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    const maxDuration = Math.max(...CONTENT_SCAN.map((item) => item.duration))
    scanTimers.current.push(
      window.setTimeout(() => {
        setHandled((current) => {
          const next = { ...current }
          readyData.optimizeSections.forEach((section) => {
            section.items.forEach((item) => {
              delete next[item.id]
            })
          })
          return next
        })
        setActed({})
        setSkipped({})
        setDetecting({})
        setScan(null)
        setDetected(true)
        try {
          sessionStorage.setItem(DIAGNOSED_KEY, '1')
        } catch {
          /* ignore */
        }
        setOpenGroup('readable')
        pdpBase.current = pdpSignature(getPdpReadyState())
        faqBase.current = faqSignature(getFaqs())
        contentScanOn.current = false
        setContentChanges({})
        brandRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        showToast('success', '内容检测完成')
      }, maxDuration + STEP_TAIL),
    )
  }

  function handleRegenerate(row) {
    setRegenerating(row.code)
    window.setTimeout(() => {
      setRegenerating('')
      showToast('success', `${row.label} 已重新生成`)
    }, 900)
  }

  const sections = useMemo(() => readyData.optimizeSections, [])
  const detectingAny = sections.some((section) => detecting[section.code])
  const contentPending = pendingOf('brand') + pendingOf('readable') + pendingOf('trust')
  const contentLocked = detectingAny || !detected || contentPending > 0

  function enterDetail() {
    armScan.current = true
    setDetected(false)
    setEntered(true)
  }

  useEffect(() => {
    if (!armScan.current) return undefined
    const timer = window.setTimeout(() => {
      if (!armScan.current) return
      armScan.current = false
      handleDetectContent(true)
      handleDetectSee()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [entered])

  useEffect(() => {
    if (!focusKey) return undefined
    const section = sectionOf(focusKey)
    setEntered(true)
    setDetected(true)
    if (section) setOpenGroup(section)
    const timer = window.setTimeout(() => {
      const node = document.getElementById(`opt-item-${focusKey}`)
      if (!node) return
      node.scrollIntoView({ behavior: 'smooth', block: 'center' })
      node.classList.add('is-flash')
      window.setTimeout(() => node.classList.remove('is-flash'), 2000)
    }, 160)
    return () => window.clearTimeout(timer)
  }, [focusKey, focusStamp])

  useEffect(() => {
    if (!scan) return undefined
    const timer = window.setInterval(() => setNow(Date.now()), 120)
    return () => window.clearInterval(timer)
  }, [scan])

  function openIgnore(item) {
    const block = gateBlock(item)
    if (block) {
      setEmptyBlock(block)
      return
    }
    const isProductZero = item?.id === 'readable-product'
    setIgnoreType(isProductZero ? 'other' : 'keep')
    setIgnoreNote(isProductZero ? '本网站已使用自定义应用承载' : '')
    setIgnoreError(false)
    setIgnoreAsk(item)
  }

  function confirmIgnore() {
    if (!ignoreAsk) return
    const block = gateBlock(ignoreAsk)
    if (block) {
      setIgnoreAsk(null)
      setEmptyBlock(block)
      return
    }
    if (ignoreType === 'other' && !ignoreNote.trim()) {
      setIgnoreError(true)
      return
    }
    const reason = IGNORE_REASONS.find((item) => item.id === ignoreType)
    setIgnoreReasons((current) => ({ ...current, [ignoreAsk.id]: { ...reason, note: ignoreNote.trim() } }))
    handleOptimize(ignoreAsk, 'ignore')
    setIgnoreAsk(null)
  }

  const currentPage = !entered ? (
    <ReadyGate onStart={enterDetail} edition={edition} onEdition={setEdition} />
  ) : (
    <div {...marks(S.ready)} className="ai-ready">
      <div {...marks(S.ready, S.report)} className="report no-tabs">
        <PhaseSwitch edition={edition} onChange={setEdition} />
        <Summary
          checks={checks}
          brandPending={pendingOf('brand')}
          readablePending={pendingOf('readable')}
          trustPending={pendingOf('trust')}
          detected={detected}
          scanning={Boolean(scan)}
          onJump={(code) => (code === 'check' ? checkRef : brandRef).current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
        />
        <SectionTitle
          sectionRef={checkRef}
          title="被 AI 看见 · 关键项检查"
          icon="shield"
          tip="技术层 · 这 7 项决定网站能不能被 AI 抓取"
          action={
            <span {...marks(S.title)} className="detect-wrap">
              <button
                {...marks(S.title)}
                type="button"
                className={`detect${seeScanning ? ' is-locked' : ''}`}
                aria-disabled={seeScanning}
                onClick={() => {
                  if (seeScanning) return
                  handleDetectSee()
                }}
              >
                {seeScanning ? <i className="spin" /> : <AiIcon scopes={[S.title]} name="scan" size={14} />} {seeScanning ? '检测中…' : '重新检测'}
              </button>
              <span className="detect-hint">只刷新这 7 项技术检查。</span>
            </span>
          }
        />
        <div className="see-mock" role="tablist" aria-label="被 AI 看见 Mock 状态">
          <span>Mock 状态</span>
          <button type="button" role="tab" aria-selected={seeMock === 'ready'} className={seeMock === 'ready' ? 'is-on' : ''} onClick={() => switchSeeMock('ready')}>
            Mock1 · 全部已就绪
          </button>
          <button type="button" role="tab" aria-selected={seeMock === 'attention'} className={seeMock === 'attention' ? 'is-on' : ''} onClick={() => switchSeeMock('attention')}>
            Mock2 · 需关注
          </button>
        </div>
        <CheckList
          items={checks}
          checking={seeScanning}
          openMap={openMap}
          onToggle={(code) => setOpenMap((current) => ({ ...current, [code]: !current[code] }))}
          onDialog={setDialog}
          regenerating={regenerating}
          onRegenerate={handleRegenerate}
          onConfigureSchema={() => {
            setSchemaReady(true)
            showToast('success', '核心页面 Schema 已配置')
          }}
          onLlmsPreview={handleLlmsPreview}
          onLlmsGenerate={handleLlmsGenerate}
          onLlmsUpload={handleLlmsUpload}
        />
        <SectionTitle
          sectionRef={brandRef}
          className="report-section-gap"
          title="被 AI 理解 · 内容优化"
          icon="book-open"
          color="#9333ea"
          tip="AI 自动检测 → 生成建议 → 你确认或补充 → 自动生效"
          tipIcon="sparkle"
          action={
            <span {...marks(S.title)} className="detect-wrap is-end">
              <button
                {...marks(S.title)}
                type="button"
                className={`detect${detectingAny || contentLocked ? ' is-locked' : ''}`}
                aria-disabled={detectingAny || contentLocked}
                onClick={() => {
                  if (detectingAny || contentLocked) return
                  setRecheckAsk(true)
                }}
              >
                {detectingAny ? <i className="spin" /> : <AiIcon scopes={[S.title]} name="scan" size={14} />} {detectingAny ? '检测中…' : '重新检测'}
              </button>
              <span className="detect-hint">{detectingAny ? '正在重新检测内容三项。' : contentLocked ? CONTENT_RECHECK_LOCKED : CONTENT_RECHECK_READY}</span>
            </span>
          }
        />
        <EmptyPageMock
          published={certPublished}
          pagesRemoved={certPagesRemoved}
          onPublished={setCertPublished}
          onTogglePages={() => setCertPagesRemoved((current) => !current)}
          productMode={productMode}
          onProductMode={switchProductMode}
        />
        {sections.map((section) => (
          <OptimizeSection
            key={section.code}
            section={section}
            handled={handled}
            skipped={skipped}
            ignoreReasons={Object.fromEntries(Object.entries(ignoreReasons).map(([id, reason]) => [id, reasonText(reason)]))}
            detecting={!!detecting[section.code]}
            detected={detected}
            phase={phaseFor(section.code, scan, now)}
            open={scan ? false : openGroup === section.code}
            onToggle={() => {
              if (scan) return
              setOpenGroup((current) => (current === section.code ? null : section.code))
            }}
            onHandle={handleOptimize}
            onIgnore={openIgnore}
            onSkip={(key) => setSkipped((current) => ({ ...current, [key]: !current[key] }))}
            onAct={(item) => setActed((current) => ({ ...current, [item.id]: true }))}
            onToast={showToast}
            faqs={faqs}
            faqNote={faqNote}
            faqCategories={faqCategories}
            faqCategoryId={faqCategoryId}
            onFaqCategoryChange={setFaqCategoryId}
            productMode={productMode}
            edition={edition}
            onOpenFaq={() => {
              window.dispatchEvent(new CustomEvent('growth-open-portal-content', { detail: { content: '常见问题' } }))
            }}
            onProductSettled={({ optimized, ignored }) => {
              if (optimized || !Object.keys(ignored).length) return
              const item = sections.flatMap((section) => section.items).find((entry) => entry.id === 'readable-product')
              if (!item) return
              setIgnoreReasons((current) => ({
                ...current,
                [item.id]: { id: 'missing', label: '客户暂未提供相关资料/素材', note: Object.values(ignored).map((entry) => entry.label).join('；') },
              }))
              handleOptimize(item, 'ignore')
            }}
          />
        ))}
        <SectionTitle className="report-section-gap" title="AI 模型访问日志" icon="robot" color="#0891b2" tip="点击爬虫切换趋势和日志" />
        <CrawlerLogs />
      </div>
      <Dialog dialog={dialog} onClose={() => setDialog(null)} />
      {recheckAsk ? (
        <div className="ignore-mask" onClick={() => setRecheckAsk(false)}>
          <div className="ignore-dialog" role="dialog" aria-modal="true" aria-label="确认重新检测" onClick={(event) => event.stopPropagation()}>
            <h3>重新检测</h3>
            <p>{CONTENT_RECHECK_CONFIRM}</p>
            <div className="ignore-actions">
              <button type="button" onClick={() => setRecheckAsk(false)}>
                取消
              </button>
              <button
                type="button"
                className="is-primary"
                onClick={() => {
                  setRecheckAsk(false)
                  handleDetectContent(true)
                }}
              >
                确认重检
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {emptyBlock ? (
        <div className="ignore-mask" onClick={() => setEmptyBlock(null)}>
          <div className="ignore-dialog empty-block-dialog" role="dialog" aria-modal="true" aria-label="暂不可忽略" onClick={(event) => event.stopPropagation()}>
            <h3>暂不可忽略</h3>
            <div className="empty-block-copy">检测到「{emptyBlock.appName}」后台暂无已发布内容，但设计器中仍绑定了以下前台页面：</div>
            <ul className="empty-page-list">
              {emptyBlock.pages.map((page) => (
                <li key={page.url}>
                  {page.name}（{page.url}）
                </li>
              ))}
            </ul>
            <div className="empty-block-copy">为避免网站上线后出现空页面，请先在后台补充并发布内容，或联系设计师删除以上页面后再操作忽略。</div>
            <div className="ignore-actions">
              <button type="button" className="is-primary" onClick={() => setEmptyBlock(null)}>
                我知道了
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {ignoreAsk ? (
        <div className="ignore-mask" onClick={() => setIgnoreAsk(null)}>
          <div className="ignore-dialog" role="dialog" aria-modal="true" aria-label="填写忽略原因" onClick={(event) => event.stopPropagation()}>
            <h3>忽略「{ignoreAsk.title}」</h3>
            {IGNORE_REASONS.map((reason) => (
              <label key={reason.id}>
                <input
                  type="radio"
                  name="ignore-reason"
                  checked={ignoreType === reason.id}
                  onChange={() => {
                    setIgnoreType(reason.id)
                    setIgnoreError(false)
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
              className={ignoreError ? 'is-error' : ''}
              maxLength={200}
              rows={3}
              placeholder={ignoreError ? '请填写补充说明' : '可补充说明'}
              value={ignoreNote}
              onChange={(event) => {
                setIgnoreNote(event.target.value.slice(0, 200))
                if (event.target.value.trim()) setIgnoreError(false)
              }}
            />
            <div className="ignore-actions">
              <button type="button" onClick={() => setIgnoreAsk(null)}>
                取消
              </button>
              <button type="button" className="is-primary" onClick={confirmIgnore}>
                确认忽略
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {toast ? <div className={`ready-toast is-${toast.type}`}>{toast.text}</div> : null}
    </div>
  )

  return currentPage
}

import { useEffect, useRef, useState } from 'react'
import { readyData } from './readyData.js'
import { getOptimizeDone, setOptimizeDone, subscribeOptimizeDone } from './readyRecheckStore.js'
import './editor-mock.css'

const CONTENT_SCAN = [
  { code: 'brand', duration: 2800, steps: ['扫描全站品牌名称', '核对核心卖点表述', '核对联系方式与地址'] },
  { code: 'readable', duration: 5600, steps: ['检查 FAQ 与图片说明', '诊断产品详情页', '检查营销化表达'] },
  { code: 'trust', duration: 2800, steps: ['查找资质证书', '查找客户案例', '整理待补充项'] },
]

function scanPhase(code, startedAt, now) {
  const item = CONTENT_SCAN.find((entry) => entry.code === code)
  const elapsed = Math.max(0, now - startedAt)
  const ratio = Math.min(1, elapsed / item.duration)
  const done = ratio >= 1
  const step = done ? item.steps.length : Math.min(item.steps.length - 1, Math.floor(ratio * item.steps.length))
  return { done, step, steps: item.steps, percent: Math.round(ratio * 100), label: done ? '本板块检测完成' : item.steps[step] }
}

function Icon({ size = 16, children }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

function Caret() {
  return (
    <svg className="ed-caret" viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
      <path d="M2.2 4.2L6 8l3.8-3.8" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function LogoMark() {
  return (
    <svg className="ed-logo" viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">
      <path
        fill="#ef3d45"
        fillRule="evenodd"
        d="M6.2 3.6h9.2C22.6 3.6 27.6 8.2 27.6 16S22.6 28.4 15.4 28.4H6.2V3.6zm5.4 4.8v15.2h3.4c3.6 0 6-2.6 6-7.6s-2.4-7.6-6-7.6h-3.4z"
      />
    </svg>
  )
}

const NAV = ['首页', '公司简介', '资质荣誉', '产品展示', '工程案例', '电子样本', '新闻中心', '工厂设备', '客户服务', '联系我们', '咨询']

const CONTENTS = [
  { id: 'product', label: '产品详情' },
  { id: 'faq', label: '常见问题' },
  { id: 'honor', label: '荣誉资质' },
  { id: 'case', label: '客户案例' },
]

const RECHECK_LOCKED = '未检测到AI优化动作/相关页面和内容修改，不可重新检测。'
const RECHECK_READY = '已检测到AI优化动作或相关页面和内容修改，可以重新检测。'
const RECHECK_PAGES = '相关页面：设计器中的全部物理页面。'
const RECHECK_CONTENTS = '相关内容：产品详情、常见问题、荣誉资质、客户案例。'

function blankPages() {
  return Object.fromEntries(NAV.map((name) => [name, '']))
}

function blankContents() {
  return Object.fromEntries(CONTENTS.map((item) => [item.id, '']))
}

function changedFrom(current, base) {
  return Object.keys(current).some((key) => current[key] !== base[key])
}

const SIDE = [
  {
    label: '模块',
    icon: (
      <Icon size={18}>
        <path d="M12 3.2l7.2 8.8L12 20.8 4.8 12 12 3.2z" />
      </Icon>
    ),
  },
  {
    label: '页面',
    icon: (
      <Icon size={18}>
        <rect x="6" y="3.5" width="12" height="17" rx="1.2" />
        <path d="M9 8h6M9 11.5h6M9 15h4" />
      </Icon>
    ),
  },
  {
    label: '风格',
    icon: (
      <Icon size={18}>
        <path d="M8.2 7.2L12 9.2l3.8-2 2.6 2.4-1.8 1.6V19H7.4V11.2L5.6 9.6l2.6-2.4z" />
      </Icon>
    ),
  },
  {
    label: '应用',
    icon: (
      <Icon size={18}>
        <rect x="4" y="4" width="6.2" height="6.2" rx="1.2" />
        <rect x="13.8" y="4" width="6.2" height="6.2" rx="1.2" />
        <rect x="4" y="13.8" width="6.2" height="6.2" rx="1.2" />
        <rect x="13.8" y="13.8" width="6.2" height="6.2" rx="1.2" />
      </Icon>
    ),
  },
  {
    label: '后台',
    icon: (
      <Icon size={18}>
        <rect x="3.5" y="5" width="17" height="11.5" rx="1.4" />
        <path d="M8 20h8M12 16.5V20" />
      </Icon>
    ),
  },
  {
    label: '层级',
    icon: (
      <Icon size={18}>
        <path d="M12 4l7 3.5L12 11 5 7.5 12 4z" />
        <path d="M5 12l7 3.5 7-3.5" />
        <path d="M5 16.2L12 19.7l7-3.5" />
      </Icon>
    ),
  },
  {
    label: '剪贴板',
    icon: (
      <Icon size={18}>
        <rect x="6.5" y="5.5" width="11" height="14" rx="1.2" />
        <path d="M9 5.2h6v2.4H9z" />
      </Icon>
    ),
  },
  {
    label: '回收站',
    icon: (
      <Icon size={18}>
        <path d="M5 7.5h14" />
        <path d="M9 7.2V5.2h6v2" />
        <path d="M7.2 7.5l.8 12h8l.8-12" />
      </Icon>
    ),
  },
  {
    label: '个人',
    icon: (
      <Icon size={18}>
        <circle cx="12" cy="8" r="3" />
        <path d="M6.2 19.2c.8-2.8 3-4.2 5.8-4.2s5 1.4 5.8 4.2" />
      </Icon>
    ),
  },
]

function ReadyMark() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path fill="currentColor" d="M8 1.2l1.15 3.55L12.7 5.9 9.15 7.05 8 10.6 6.85 7.05 3.3 5.9l3.55-1.15L8 1.2z" />
    </svg>
  )
}

const SECTION_ICON = {
  brand: (
    <Icon size={16}>
      <path d="M4 4h7.2l8 8-7.2 7.2L4 11.2V4z" />
      <circle cx="8.2" cy="8.2" r="1.1" />
    </Icon>
  ),
  readable: (
    <Icon size={16}>
      <path d="M12 6.2C10.6 5 8.2 4.4 4.5 4.4v12.2c3.7 0 6.1.6 7.5 1.8 1.4-1.2 3.8-1.8 7.5-1.8V4.4c-3.7 0-6.1.6-7.5 1.8z" />
      <path d="M12 6.2v12.2" />
    </Icon>
  ),
  trust: (
    <Icon size={16}>
      <path d="M12 3.2l6.2 2.6v4.8c0 3.8-2.5 6.6-6.2 8.2-3.7-1.6-6.2-4.4-6.2-8.2V5.8L12 3.2z" />
      <path d="M8.8 12.1l2.2 2.2 4.2-4.4" />
    </Icon>
  ),
}

export default function SiteEditorMock({ result }) {
  const sections = readyData.optimizeSections
  const [run, setRun] = useState('idle')
  const [panel, setPanel] = useState('closed')
  const [acked, setAcked] = useState(false)
  const [startedAt, setStartedAt] = useState(0)
  const [now, setNow] = useState(0)
  const [fly, setFly] = useState(null)
  const btnRef = useRef(null)
  const panelRef = useRef(null)
  const flyTimer = useRef(0)
  const [optimizeDone, setOptimizeDoneState] = useState(getOptimizeDone)
  const [activePage, setActivePage] = useState('产品展示')
  const [drawer, setDrawer] = useState(null)
  const [pageCopy, setPageCopy] = useState(blankPages)
  const [pageBase, setPageBase] = useState(blankPages)
  const [contentCopy, setContentCopy] = useState(blankContents)
  const [contentBase, setContentBase] = useState(blankContents)
  const running = run === 'running'
  const done = run === 'done'
  const pageDirty = changedFrom(pageCopy, pageBase)
  const contentDirty = changedFrom(contentCopy, contentBase)
  const allowRecheck = optimizeDone || pageDirty || contentDirty
  const phases = running || done ? sections.map((section) => ({ section, phase: scanPhase(section.code, startedAt, done ? startedAt + 99999 : now) })) : []
  const overall = phases.length ? Math.round(phases.reduce((sum, item) => sum + item.phase.percent, 0) / phases.length) : 0

  useEffect(() => {
    if (!running) return undefined
    const timer = window.setInterval(() => setNow(Date.now()), 120)
    return () => window.clearInterval(timer)
  }, [running])

  useEffect(() => {
    if (!running || !startedAt) return
    const maxDuration = Math.max(...CONTENT_SCAN.map((item) => item.duration))
    if (now - startedAt >= maxDuration) setRun('done')
  }, [running, startedAt, now])

  useEffect(() => {
    if (done && panel === 'open') setAcked(true)
  }, [done, panel])

  useEffect(() => subscribeOptimizeDone(setOptimizeDoneState), [])

  function openPanel() {
    window.clearTimeout(flyTimer.current)
    if (run === 'idle') {
      const stamp = Date.now()
      setStartedAt(stamp)
      setNow(stamp)
      setRun('running')
      setAcked(false)
    }
    setFly(null)
    setPanel('open')
  }

  function collapse() {
    const button = btnRef.current?.getBoundingClientRect()
    const dialog = panelRef.current?.getBoundingClientRect()
    if (!button || !dialog) {
      setPanel('closed')
      return
    }
    setFly({
      x: `${button.left + button.width / 2 - (dialog.left + dialog.width / 2)}px`,
      y: `${button.top + button.height / 2 - (dialog.top + dialog.height / 2)}px`,
    })
    window.clearTimeout(flyTimer.current)
    flyTimer.current = window.setTimeout(() => {
      setFly(null)
      setPanel('closed')
    }, 320)
  }

  function closePanel() {
    if (done) setAcked(true)
    setPanel('closed')
  }

  function recheck() {
    if (!allowRecheck || running) return
    setPageBase(pageCopy)
    setContentBase(contentCopy)
    setOptimizeDone(false)
    const stamp = Date.now()
    setStartedAt(stamp)
    setNow(stamp)
    setRun('running')
    setAcked(false)
    setFly(null)
    setPanel('open')
  }

  function toggleDrawer(next) {
    setDrawer((current) => (current === next ? null : next))
  }

  return (
    <div className="ed-root">
      <header className="ed-toolbar">
        <div className="ed-toolbar-left">
          <LogoMark />
          <button type="button" className="ed-home">首页</button>
          <button type="button" className="ed-ai">
            AI智能生成<i>h</i>
          </button>
          <button type="button" className="ed-textbtn ed-quick">
            <Icon size={14}>
              <path d="M13 3L5.5 13H11l-1 8 8.2-11H13l1-7z" />
            </Icon>
            极速建站
          </button>
          <button type="button" className="ed-textbtn">
            <Icon size={14}>
              <rect x="4" y="4" width="16" height="16" rx="1.4" />
              <path d="M4 9h16M9 9v11" />
            </Icon>
            行业站模版
          </button>
        </div>
        <div className="ed-toolbar-mid">
          <button type="button" className="ed-iconbtn" aria-label="撤销">
            <Icon>
              <path d="M8 8H5V5" />
              <path d="M5.2 13.5A7 7 0 1 0 7 7.2L5 5.2" />
            </Icon>
          </button>
          <button type="button" className="ed-iconbtn" aria-label="重做">
            <Icon>
              <path d="M16 8h3V5" />
              <path d="M18.8 13.5A7 7 0 1 1 17 7.2l2-2" />
            </Icon>
          </button>
          <button type="button" className="ed-iconbtn" aria-label="复制">
            <Icon>
              <rect x="8" y="7" width="11" height="12" rx="1.2" />
              <path d="M6 16H5.2A1.2 1.2 0 0 1 4 14.8V5.2A1.2 1.2 0 0 1 5.2 4H14a1.2 1.2 0 0 1 1.2 1.2V6" />
            </Icon>
          </button>
          <button type="button" className="ed-iconbtn" aria-label="粘贴">
            <Icon>
              <rect x="6" y="5" width="12" height="15" rx="1.3" />
              <path d="M9 4.5h6V7H9z" />
            </Icon>
          </button>
          <button type="button" className="ed-iconbtn" aria-label="删除">
            <Icon>
              <path d="M5 7.5h14" />
              <path d="M9.2 7.2V5h5.6v2.2" />
              <path d="M7.4 7.5l.7 12h7.8l.7-12" />
            </Icon>
          </button>
          <i className="ed-split" />
          <button type="button" className="ed-pc">
            <Icon size={14}>
              <rect x="3" y="4.5" width="18" height="12" rx="1.3" />
              <path d="M8 20h8M12 16.5V20" />
            </Icon>
            PC视图
            <Caret />
          </button>
        </div>
        <div className="ed-toolbar-right">
          <div className={`ed-ready-slot${panel === 'open' ? ' is-open' : ''}`} ref={btnRef}>
            <button type="button" className={`ed-ready-btn${running ? ' is-run' : ''}`} onClick={openPanel}>
              {running ? <i className="ed-spin" /> : <ReadyMark />}
              AIready检测
            </button>
            {done && !acked ? <i className="ed-ready-dot" aria-label="检测完成" /> : null}
            <p className="ed-ready-tip" role="tooltip">
              该能力是检测网站内容是否合格，建议建站完成且录入完内容后再检测。
            </p>
          </div>
          <button type="button" className="ed-menu">
            辅助工具
            <Caret />
          </button>
          <button type="button" className="ed-menu">
            更多设置
            <Caret />
          </button>
          <i className="ed-split" />
          <button type="button" className="ed-save">保存</button>
          <button type="button" className="ed-preview">保存并预览</button>
          <button type="button" className="ed-exit">退出</button>
        </div>
      </header>

      <div className="ed-body">
        <aside className="ed-side">
          {SIDE.map((item) => (
            <button
              type="button"
              className={`ed-side-item${(item.label === '页面' && drawer === 'page') || (item.label === '应用' && drawer === 'content') ? ' is-on' : ''}`}
              key={item.label}
              onClick={item.label === '页面' ? () => toggleDrawer('page') : item.label === '应用' ? () => toggleDrawer('content') : undefined}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </aside>
        <div className="ed-main">
          {drawer ? (
            <aside className="ed-change-panel" aria-label={drawer === 'page' ? '物理页面' : '相关内容'}>
              <div className="ed-change-head">
                <strong>{drawer === 'page' ? '物理页面' : '相关内容'}</strong>
                <button type="button" onClick={() => setDrawer(null)}>
                  收起
                </button>
              </div>
              <p>{drawer === 'page' ? '设计器中的全部物理页面。改动文案后即可重新检测。' : '产品详情、常见问题、荣誉资质、客户案例。改动内容后即可重新检测。'}</p>
              {drawer === 'page'
                ? NAV.map((name) => (
                    <label className={`ed-change-row${pageCopy[name] !== pageBase[name] ? ' is-dirty' : ''}`} key={name}>
                      <span>{name}</span>
                      <input
                        value={pageCopy[name]}
                        placeholder="页面文案"
                        onFocus={() => setActivePage(name)}
                        onChange={(event) => setPageCopy((current) => ({ ...current, [name]: event.target.value }))}
                      />
                    </label>
                  ))
                : CONTENTS.map((item) => (
                    <label className={`ed-change-row${contentCopy[item.id] !== contentBase[item.id] ? ' is-dirty' : ''}`} key={item.id}>
                      <span>{item.label}</span>
                      <textarea
                        rows={2}
                        value={contentCopy[item.id]}
                        placeholder={`${item.label}内容`}
                        onChange={(event) => setContentCopy((current) => ({ ...current, [item.id]: event.target.value }))}
                      />
                    </label>
                  ))}
            </aside>
          ) : null}
          <div className="ed-info">
            <span className="ed-info-welcome">欢迎光临样例公司官网！</span>
            <div className="ed-info-contacts">
              <span>400-000-0000</span>
              <span>159888999666</span>
              <span>dome@300.cn</span>
              <span className="ed-lang">
                <Icon size={13}>
                  <circle cx="12" cy="12" r="8" />
                  <path d="M4 12h16M12 4c2 2.2 3 5 3 8s-1 5.8-3 8c-2-2.2-3-5-3-8s1-5.8 3-8z" />
                </Icon>
                语言版本
              </span>
            </div>
          </div>
          <nav className="ed-nav" aria-label="样例站导航">
            <span className="ed-module-tag">模块</span>
            <div className="ed-nav-menu">
              {NAV.map((name) => (
                <button type="button" className={`ed-nav-item${name === activePage ? ' is-on' : ''}`} key={name} onClick={() => setActivePage(name)}>
                  {name}
                </button>
              ))}
            </div>
            <div className="ed-nav-tools">
              <button type="button" aria-label="搜索">
                <Icon size={16}>
                  <circle cx="11" cy="11" r="6" />
                  <path d="M15.5 15.5L20 20" />
                </Icon>
              </button>
              <button type="button" aria-label="客服">
                <Icon size={18}>
                  <path d="M5 12a7 7 0 0 1 14 0" />
                  <path d="M5 12v3.2A1.8 1.8 0 0 0 6.8 17H8v-5H6.2" />
                  <path d="M19 12v3.2A1.8 1.8 0 0 1 17.2 17H16v-5h1.8" />
                  <path d="M16 17.2c0 1.6-1.4 2.6-4 2.6" />
                </Icon>
              </button>
            </div>
          </nav>
          <div className="ed-hero">
            <img src="/mock-editor-hero.jpg" alt="" />
          </div>
        </div>
      </div>
      <footer className="ed-foot">层级位置：请选择</footer>
      {panel === 'open' || fly || done ? (
        <div className={`ed-ready-mask${fly ? ' is-leave' : ''}${panel !== 'open' && !fly ? ' is-held' : ''}`} hidden={panel !== 'open' && !fly} onClick={running || fly ? collapse : closePanel}>
          <div
            className={`ed-ready-dialog${fly ? ' is-fly' : ''}`}
            ref={panelRef}
            style={fly ? { '--fly-x': fly.x, '--fly-y': fly.y } : undefined}
            role="dialog"
            aria-modal="true"
            aria-label="AI Ready 内容检测"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="ed-ready-dialog-bar">
              <strong>AI Ready 内容检测</strong>
              <div className="ed-ready-dialog-tools">
                {done ? (
                  <span className="ed-recheck">
                    <button type="button" className={`ed-recheck-btn${allowRecheck ? '' : ' is-locked'}`} aria-disabled={!allowRecheck} onClick={recheck}>
                      重新检测
                    </button>
                    <p className="ed-recheck-tip" role="tooltip">
                      <span>{allowRecheck ? RECHECK_READY : RECHECK_LOCKED}</span>
                      <span>{RECHECK_PAGES}</span>
                      <span>{RECHECK_CONTENTS}</span>
                    </p>
                  </span>
                ) : null}
                {running ? (
                  <button type="button" onClick={collapse}>
                    收起
                  </button>
                ) : (
                  <button type="button" onClick={closePanel}>
                    关闭
                  </button>
                )}
              </div>
            </header>
            {done ? (
              <div className="ed-detect ed-detect-live">{result}</div>
            ) : (
              <div className="ed-detect">
                <div className="ed-detect-head">
                  <span className="ed-detect-mark" />
                  <Icon size={18}>
                    <path d="M12 5.5C10.4 4.2 7.6 3.5 4 3.5v14.2c3.6 0 6.4.7 8 2 1.6-1.3 4.4-2 8-2V3.5c-3.6 0-6.4.7-8 2z" />
                    <path d="M12 5.5v14.2" />
                  </Icon>
                  <h2>被 AI 理解 · 内容优化</h2>
                  <span className="ed-detect-state is-run">
                    <i className="ed-spin" />
                    检测中 {overall}%
                  </span>
                </div>
                <div className="ed-scan-total">
                  <span>正在检测网站内容是否合格</span>
                  <div className="ed-scan-track">
                    <span style={{ width: `${overall}%` }} />
                  </div>
                </div>
                <div className="ed-detect-list">
                  {phases.map(({ section, phase }) => (
                    <div className={`ed-detect-card is-${section.code}`} key={section.code}>
                      <span className="ed-detect-ico">{SECTION_ICON[section.code]}</span>
                      <div className="ed-detect-copy">
                        <b>{section.title}</b>
                        <p>{phase.label}</p>
                        <div className="ed-scan-track">
                          <span style={{ width: `${phase.percent}%` }} />
                        </div>
                      </div>
                      <span className="ed-detect-count is-run">{phase.percent}%</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}

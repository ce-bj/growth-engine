import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUp,
  AtSign,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronRight,
  FileSpreadsheet,
  Globe,
  Package,
  Paperclip,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react'
import { SITE_PROFILE_ARCHIVE, type ProductRecord } from '../pdp/catalog'
import {
  parsePublishPlanPrompt,
  resolveComposerIntent,
  type ParsedPublishPlan,
} from '../pdp/planParser'
import { useStore } from '../store'

type CapabilityFocus = 'auto' | 'pdp' | 'plan'

const PDP_EXAMPLES = [
  { label: '优化膨胀螺栓 M10×80', productId: 'bolt-1', text: '帮我优化「膨胀螺栓 M10×80」的产品详情，补齐安装规范与选型 FAQ，保留原有结构图' },
  { label: '优化六角螺栓 M8×30', productId: 'bolt-0', text: '优化「六角螺栓 M8×30」的产品详情，参数缺失处请诚实留白，帮我标注出来' },
  { label: '新建新品详情', productId: '', text: '给新产品「不锈钢法兰螺栓 M10×40」写一份完整产品详情，材质 304 不锈钢，适用户外钢结构连接' },
]

const PLAN_EXAMPLES = [
  '帮我建一个每周发 2 篇紧固件防松与防腐选型指南的发布计划，推送到常见问题',
  '每天发 1 篇伺服驱动器散热设计与选型解读到新闻资讯，先人工审核再发布',
  '每月发 3 篇高强度地脚螺栓应用场景与施工注意事项到产品管理',
]

const FREQ_OPTIONS = ['仅一次', '每天', '每周', '每月']
const COUNT_OPTIONS = ['1 篇', '2 篇', '3 篇', '5 篇']
const APP_OPTIONS = ['常见问题', '新闻资讯', '产品管理', '企业图册']

export function ContentCenterHome({
  prefillPlan,
  strategyFocusKey,
}: {
  prefillPlan?: ParsedPublishPlan
  strategyFocusKey?: string
}) {
  const {
    products,
    drafts,
    stats,
    pendingOpsCount,
    openProductCanvas,
    openExistingDraft,
    createTask,
    navigate,
  } = useStore()

  const [focus, setFocus] = useState<CapabilityFocus>(prefillPlan ? 'plan' : 'auto')
  const [prompt, setPrompt] = useState('')
  const [selectedProductId, setSelectedProductId] = useState('')
  const [productPickerOpen, setProductPickerOpen] = useState(false)
  const [profilePopoverOpen, setProfilePopoverOpen] = useState(false)
  const [enableWebSearch, setEnableWebSearch] = useState(false)
  const [uploadedFileName, setUploadedFileName] = useState('')
  const [uploadedText, setUploadedText] = useState('')

  // 周期发布计划对话确认流状态
  const [planDraft, setPlanDraft] = useState<ParsedPublishPlan | null>(prefillPlan || null)
  const [planCreatedId, setPlanCreatedId] = useState<string | null>(null)
  const [planStrategyKey, setPlanStrategyKey] = useState<string | undefined>(strategyFocusKey)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const pickerRef = useRef<HTMLDivElement>(null)
  const profileRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (prefillPlan) {
      setFocus('plan')
      setPlanDraft(prefillPlan)
      setPlanCreatedId(null)
      setPlanStrategyKey(strategyFocusKey)
    }
  }, [prefillPlan, strategyFocusKey])

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setProductPickerOpen(false)
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfilePopoverOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  const selectedProduct: ProductRecord | null = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId],
  )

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
        `规格书提取参考（${file.name}）：强度等级：8.8 级；材质：中碳合金钢 / 304 不锈钢可选；表面处理：环保镀锌；检验标准：批次出厂检验。`,
      )
    }
    e.target.value = ''
  }

  const handleSubmit = (overrideText?: string, overrideMode?: CapabilityFocus, overrideProduct?: ProductRecord | null) => {
    const text = (overrideText ?? prompt).trim()
    const mode = overrideMode ?? focus
    const prod = overrideProduct !== undefined ? overrideProduct : selectedProduct

    if (!text && !prod) {
      if (mode === 'plan') {
        const parsed = parsePublishPlanPrompt('每周发 2 篇紧固件防松与防腐选型指南到常见问题')
        setPlanDraft(parsed)
        setPlanCreatedId(null)
        return
      }
      textareaRef.current?.focus()
      return
    }

    const intent = resolveComposerIntent({
      text,
      selectedProduct: prod,
      products,
      forcedMode: mode,
    })

    if (intent.kind === 'publish_plan') {
      setFocus('plan')
      setPlanDraft(intent.plan)
      setPlanCreatedId(null)
      setPrompt('')
      return
    }

    openProductCanvas({
      mode: intent.mode,
      product: intent.product,
      productName: intent.productName,
      extraPrompt: intent.extraPrompt,
      uploadedFileName,
      uploadedText,
      enableWebSearch,
      autoGenerate: true,
    })
  }

  const confirmCreatePlan = () => {
    if (!planDraft) return
    const tid = createTask(
      {
        title: planDraft.title.trim() || '新建周期内容发布计划',
        app: planDraft.app,
        col: planDraft.col,
        freqText: planDraft.freqText,
        countText: planDraft.countText,
        start: planDraft.start,
        next: planDraft.freqText === '仅一次' ? '' : planDraft.start,
        topic: planDraft.topics.join(' / '),
        kw: planDraft.kws,
        note: planDraft.note,
        imgOn: planDraft.imgOn,
        mode: planDraft.mode,
        map: ['资讯标题', 'SEO 关键词', '正文内容', '摘要', '封面图'],
        strat: ['eeat', 'geo'],
      },
      'active',
      planStrategyKey,
    )
    setPlanCreatedId(tid)
  }

  const placeholderText =
    focus === 'pdp'
      ? '输入产品名或改写诉求，例如：优化「六角螺栓 M8×30」的产品详情，或给新产品「不锈钢法兰螺栓 M10×40」写一份详情…'
      : focus === 'plan'
        ? '描述发布计划，例如：每周发 2 篇紧固件防松与防腐选型指南，推送到常见问题，审核后发布…'
        : '告诉我你想生成或优化什么内容：@选择已有产品优化详情、输入新品名写详情，或直接说一句「每周发 2 篇…」创建周期发布计划'

  return (
    <div className="cc-home">
      {/* 顶部 1 行轻量待办动态条，避免上游策略单被埋没 */}
      <div className="cc-signal-strip">
        <div className="cc-signal-left">
          <span className="cc-signal-dot" aria-hidden />
          <span>
            当前有 <b>{pendingOpsCount}</b> 条策略待办与冷启动推荐待处理 · 本月已发布 <b>{stats.thisMonth}</b> 篇官网内容
          </span>
        </div>
        <button type="button" className="cc-signal-link" onClick={() => navigate({ name: 'ops' })}>
          去任务与待办 <ChevronRight size={14} />
        </button>
      </div>

      {/* 居中主工作区：任务型内容智能体大对话框 */}
      <div className="cc-hero-wrap">
        <div className="cc-hero-head">
          <div className="cc-hero-kicker">
            <Sparkles size={13} />
            <span>官网内容智能体</span>
          </div>
          <h1>今天想生成或优化哪类官网内容？</h1>
          <p>
            已关联网站画像 6 项与站内产品库：产品详情保留原图并标注缺省占位，周期计划一句话排产。
          </p>
        </div>

        {/* 核心任务型大对话框 */}
        <div className={`cc-composer${focus !== 'auto' ? ` is-mode-${focus}` : ''}`}>
          {/* 已挂载的上下文胶囊 */}
          {(selectedProduct || uploadedFileName || focus !== 'auto') && (
            <div className="cc-composer-chips">
              {focus !== 'auto' && (
                <span className="cc-ctx-chip is-mode">
                  {focus === 'pdp' ? <Package size={12} /> : <CalendarClock size={12} />}
                  <span>{focus === 'pdp' ? '产品详情优化 / 生成' : '创建周期发布计划'}</span>
                  <button type="button" onClick={() => setFocus('auto')} aria-label="清除模式">
                    <X size={11} />
                  </button>
                </span>
              )}
              {selectedProduct && (
                <span className="cc-ctx-chip is-product">
                  <AtSign size={12} />
                  <span>{selectedProduct.name}</span>
                  <small>{selectedProduct.contentThin ? '内容过少' : selectedProduct.aiOptimized ? '已优化' : '已有正文'}</small>
                  <button type="button" onClick={() => setSelectedProductId('')} aria-label="移除产品">
                    <X size={11} />
                  </button>
                </span>
              )}
              {uploadedFileName && (
                <span className="cc-ctx-chip">
                  <FileSpreadsheet size={12} />
                  <span>{uploadedFileName}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setUploadedFileName('')
                      setUploadedText('')
                    }}
                    aria-label="移除文件"
                  >
                    <X size={11} />
                  </button>
                </span>
              )}
            </div>
          )}

          <textarea
            ref={textareaRef}
            className="cc-composer-input"
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={placeholderText}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                handleSubmit()
              }
            }}
          />

          <div className="cc-composer-bar">
            <div className="cc-composer-tools">
              {/* @ 关联已有产品 */}
              <div className="cc-tool-anchor" ref={pickerRef}>
                <button
                  type="button"
                  className={`cc-tool-btn${selectedProduct ? ' is-active' : ''}`}
                  onClick={() => setProductPickerOpen((v) => !v)}
                >
                  <AtSign size={14} />
                  <span>{selectedProduct ? '更换产品' : '选择已有产品'}</span>
                </button>
                {productPickerOpen && (
                  <div className="cc-popover cc-product-picker">
                    <div className="cc-popover-head">
                      <span>选择站内产品（自动带入 L1 正文与原图）</span>
                    </div>
                    <div className="cc-picker-list">
                      {products.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className={`cc-picker-item${selectedProductId === p.id ? ' is-selected' : ''}`}
                          onClick={() => {
                            setSelectedProductId(p.id)
                            setFocus('pdp')
                            setProductPickerOpen(false)
                            textareaRef.current?.focus()
                          }}
                        >
                          <div className="cc-picker-main">
                            <strong>{p.name}</strong>
                            <span>{p.category} · {p.code}</span>
                          </div>
                          <div className="cc-picker-tags">
                            {p.aiOptimized ? (
                              <span className="cc-mini-tag is-ok">已优化</span>
                            ) : p.contentThin ? (
                              <span className="cc-mini-tag is-warn">内容过少</span>
                            ) : (
                              <span className="cc-mini-tag">有原图</span>
                            )}
                            {selectedProductId === p.id && <Check size={14} />}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* 上传规格书/资料 */}
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.pdf,.doc,.docx,.csv"
                style={{ display: 'none' }}
                onChange={handleFileUpload}
              />
              <button
                type="button"
                className={`cc-tool-btn${uploadedFileName ? ' is-active' : ''}`}
                onClick={() => fileInputRef.current?.click()}
              >
                <Paperclip size={14} />
                <span>上传规格书</span>
              </button>

              {/* L2 网站画像 6 项 */}
              <div className="cc-tool-anchor" ref={profileRef}>
                <button
                  type="button"
                  className="cc-tool-btn is-passive"
                  onClick={() => setProfilePopoverOpen((v) => !v)}
                >
                  <Building2 size={14} />
                  <span>网站画像 6 项已载入</span>
                </button>
                {profilePopoverOpen && (
                  <div className="cc-popover cc-profile-popover">
                    <div className="cc-popover-head">
                      <span>{SITE_PROFILE_ARCHIVE.siteName} · L2 网站画像档案</span>
                      <small>自动注入，不编造</small>
                    </div>
                    <div className="cc-profile-list">
                      {SITE_PROFILE_ARCHIVE.fields.map((f) => (
                        <div key={f.key} className="cc-profile-row">
                          <b>{f.label}</b>
                          <p>{f.value}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* L4 联网参考开关 */}
              <button
                type="button"
                className={`cc-tool-btn${enableWebSearch ? ' is-active' : ''}`}
                onClick={() => setEnableWebSearch((v) => !v)}
                title="仅作同品类结构与高频 FAQ 参考，严禁抄袭竞品参数与证书，超时 2 分钟自动降级"
              >
                <Globe size={14} />
                <span>联网参考：{enableWebSearch ? '开' : '关'}</span>
              </button>
            </div>

            <button
              type="button"
              className="cc-send-btn"
              onClick={() => handleSubmit()}
              disabled={!prompt.trim() && !selectedProduct && focus !== 'plan'}
            >
              <span>{focus === 'plan' ? '解析发布计划' : '开始创作'}</span>
              <ArrowUp size={15} />
            </button>
          </div>
        </div>

        {/* 周期发布计划对话解析确认卡（当用户发起周期计划时在主对话框下方直接呈现） */}
        {planDraft && (
          <div className="cc-plan-confirm-card">
            <div className="cc-plan-card-head">
              <div className="cc-plan-card-title">
                <CalendarClock size={16} />
                <span>已解析为周期发布计划（可微调后一键创建）</span>
              </div>
              <button
                type="button"
                className="cc-icon-close"
                onClick={() => {
                  setPlanDraft(null)
                  setPlanCreatedId(null)
                }}
                aria-label="收起计划卡片"
              >
                <X size={15} />
              </button>
            </div>

            {planDraft.sourcePrompt && (
              <div className="cc-plan-source">原始需求：「{planDraft.sourcePrompt}」</div>
            )}

            <div className="cc-plan-grid">
              <label className="cc-plan-field is-wide">
                <span>任务标题</span>
                <input
                  value={planDraft.title}
                  disabled={Boolean(planCreatedId)}
                  onChange={(e) => setPlanDraft({ ...planDraft, title: e.target.value })}
                />
              </label>

              <label className="cc-plan-field">
                <span>推送应用</span>
                <select
                  value={planDraft.app}
                  disabled={Boolean(planCreatedId)}
                  onChange={(e) => setPlanDraft({ ...planDraft, app: e.target.value })}
                >
                  {APP_OPTIONS.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>

              <label className="cc-plan-field">
                <span>推送频率</span>
                <select
                  value={planDraft.freqText}
                  disabled={Boolean(planCreatedId)}
                  onChange={(e) => setPlanDraft({ ...planDraft, freqText: e.target.value })}
                >
                  {FREQ_OPTIONS.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>

              <label className="cc-plan-field">
                <span>单次产出数量</span>
                <select
                  value={planDraft.countText}
                  disabled={Boolean(planCreatedId)}
                  onChange={(e) => setPlanDraft({ ...planDraft, countText: e.target.value })}
                >
                  {COUNT_OPTIONS.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>

              <label className="cc-plan-field">
                <span>发布方式</span>
                <select
                  value={planDraft.mode}
                  disabled={Boolean(planCreatedId)}
                  onChange={(e) =>
                    setPlanDraft({ ...planDraft, mode: e.target.value as 'review' | 'publish' })
                  }
                >
                  <option value="review">生成后人工审核再发布（推荐）</option>
                  <option value="publish">到期自动发布</option>
                </select>
              </label>
            </div>

            <div className="cc-plan-tags-row">
              <div>
                <span className="cc-plan-tag-label">内容主题</span>
                <div className="cc-inline-tags">
                  {planDraft.topics.map((t) => (
                    <span key={t} className="cc-mini-tag is-blue">{t}</span>
                  ))}
                </div>
              </div>
              <div>
                <span className="cc-plan-tag-label">核心关键词</span>
                <div className="cc-inline-tags">
                  {planDraft.kws.map((k) => (
                    <span key={k} className="cc-mini-tag">{k}</span>
                  ))}
                </div>
              </div>
            </div>

            {planCreatedId ? (
              <div className="cc-plan-success-bar">
                <div className="cc-plan-success-text">
                  <CheckCircle2 size={16} />
                  <span>发布计划「{planDraft.title}」已创建并启动排产，已同步至「任务与待办 → 发布任务」。</span>
                </div>
                <div className="cc-plan-card-acts">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => navigate({ name: 'task-detail', id: planCreatedId })}
                  >
                    查看任务详情
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => navigate({ name: 'task-list' })}
                  >
                    去发布任务列表
                  </button>
                </div>
              </div>
            ) : (
              <div className="cc-plan-card-foot">
                <span className="cc-plan-estimate">
                  预计按「{planDraft.freqText} {planDraft.countText}」持续排产，共覆盖{' '}
                  <b>{planDraft.topics.length * planDraft.kws.length}</b> 篇内容组合
                </span>
                <div className="cc-plan-card-acts">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() =>
                      navigate({
                        name: 'task-create',
                        prefill: planDraft,
                        strategyFocusKey: planStrategyKey,
                      })
                    }
                  >
                    <SlidersHorizontal size={13} />
                    <span>进完整表单细配（含字段映射）</span>
                  </button>
                  <button type="button" className="btn btn-primary" onClick={confirmCreatePlan}>
                    确认创建发布任务
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 一期两大核心能力入口卡（聚焦真闭环，不堆砌虚占位） */}
        <div className="cc-cap-grid">
          <section className={`cc-cap-card${focus === 'pdp' ? ' is-selected' : ''}`}>
            <div className="cc-cap-head">
              <div className="cc-cap-icon is-pdp">
                <Package size={18} />
              </div>
              <div className="cc-cap-meta">
                <div className="cc-cap-title-row">
                <h2>产品详情优化与生成</h2>
                <span className="cc-cap-pill">主能力</span>
                </div>
                <p>
                  自动读入单品原图与网站画像 6 项，缺参数「诚实留白」高亮填空，支持手改、对话微调与版本对比。
                </p>
              </div>
            </div>

            <div className="cc-cap-samples">
              {PDP_EXAMPLES.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  className="cc-sample-row"
                  onClick={() => {
                    const matched = ex.productId
                      ? products.find((p) => p.id === ex.productId) || null
                      : null
                    handleSubmit(ex.text, 'pdp', matched)
                  }}
                >
                  <span className="cc-sample-tag">{ex.label}</span>
                  <span className="cc-sample-text">{ex.text}</span>
                  <ArrowRight size={13} className="cc-sample-arrow" />
                </button>
              ))}
            </div>
          </section>

          <section className={`cc-cap-card${focus === 'plan' ? ' is-selected' : ''}`}>
            <div className="cc-cap-head">
              <div className="cc-cap-icon is-plan">
                <CalendarClock size={18} />
              </div>
              <div className="cc-cap-meta">
                <div className="cc-cap-title-row">
                  <h2>创建周期发布计划</h2>
                  <button
                    type="button"
                    className="cc-cap-form-link"
                    onClick={() => navigate({ name: 'task-create' })}
                  >
                    完整表单配置 ›
                  </button>
                </div>
                <p>
                  一句话描述主题、关键词和推送节奏，自动生成发布计划确认卡并接入「任务与待办」持续排产。
                </p>
              </div>
            </div>

            <div className="cc-cap-samples">
              {PLAN_EXAMPLES.map((text, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="cc-sample-row"
                  onClick={() => {
                    setFocus('plan')
                    setPlanDraft(parsePublishPlanPrompt(text))
                    setPlanCreatedId(null)
                    setPlanStrategyKey(undefined)
                  }}
                >
                  <span className="cc-sample-tag">示例 {idx + 1}</span>
                  <span className="cc-sample-text">{text}</span>
                  <ArrowRight size={13} className="cc-sample-arrow" />
                </button>
              ))}
            </div>
          </section>
        </div>

        {/* 底部最近未发布草稿快捷恢复条 */}
        {drafts.length > 0 && (
          <section className="cc-recent-drafts">
            <div className="cc-recent-head">
              <span>继续未完成的创作草稿</span>
              <small>草稿留存在内容中心，确认发布后才会生效至官网</small>
            </div>
            <div className="cc-recent-grid">
              {drafts.slice(0, 3).map((d) => (
                <button
                  key={d.draftId}
                  type="button"
                  className="cc-recent-card"
                  onClick={() => openExistingDraft(d.draftId)}
                >
                  <div className="cc-recent-title">{d.productName}</div>
                  <div className="cc-recent-meta">
                    <span>{d.mode === 'create' ? '新建产品详情' : '优化已有产品'}</span>
                    {d.placeholderCount > 0 && (
                      <span className="is-warn">待补 {d.placeholderCount} 处</span>
                    )}
                    <span>{d.updatedAt}</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}

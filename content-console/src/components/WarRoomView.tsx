import { useMemo, useState } from 'react'
import {
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  HelpCircle,
  Layers,
  Sparkles,
} from 'lucide-react'
import { useStore } from '../store'
import type { PackCategory, WarRoomPack } from '../v2/types'

type FilterKey = 'all' | PackCategory

export function WarRoomView() {
  const {
    roleMode,
    packs,
    deferPack,
    batchJob,
    aiCompliantCount,
    totalSiteSkus,
    singlePointStatus,
    completeFaqSinglePoint,
    extractCertSinglePoint,
    knowledgeFacts,
    handoverLogCount,
    navigate,
    openGate2PackInCanvas,
    showToast,
    setNewCreationOpen,
  } = useStore()

  const [filter, setFilter] = useState<FilterKey>('all')
  const [expandedPackId, setExpandedPackId] = useState<string | null>(null)

  const openPacks = useMemo(() => {
    const base = packs.filter((p) => p.status === 'open')
    if (roleMode === 'delivery') {
      // 制作期优先展示 AI Ready 内容单相关批量包与单点基础包
      const order: Record<PackCategory, number> = {
        ai_ready: 1,
        single_point: 2,
        gate2: 3,
        geo_topic: 4,
        decay: 5,
      }
      return [...base].sort((a, b) => order[a.category] - order[b.category])
    }
    return [...base].sort((a, b) => a.priority - b.priority)
  }, [packs, roleMode])

  const filteredPacks = useMemo(() => {
    if (filter === 'all') return openPacks
    return openPacks.filter((p) => p.category === filter)
  }, [openPacks, filter])

  const counts = useMemo(
    () => ({
      all: openPacks.length,
      gate2: openPacks.filter((p) => p.category === 'gate2').length,
      ai_ready: openPacks.filter((p) => p.category === 'ai_ready' || p.category === 'single_point').length,
      geo_topic: openPacks.filter((p) => p.category === 'geo_topic').length,
      decay: openPacks.filter((p) => p.category === 'decay').length,
    }),
    [openPacks],
  )

  const compliantPct = Math.round((aiCompliantCount / totalSiteSkus) * 100)
  const remainingSkus = Math.max(0, totalSiteSkus - aiCompliantCount)

  // 制作期 8 项内容单进度（演示动态推进）
  const contentOrderDone =
    5 +
    (singlePointStatus.faqPublished >= singlePointStatus.faqTarget ? 1 : 0) +
    (singlePointStatus.certExtracted ? 1 : 0) +
    (aiCompliantCount >= 36 ? 1 : 0)

  const missingFactCount = Math.max(
    0,
    batchJob.sharedFacts.filter((f) => f.status === 'missing').length +
      batchJob.rows.filter((r) => r.risk === 'yellow' && !r.published).length +
      (singlePointStatus.certExtracted ? 0 : 4),
  )

  const greenCount = batchJob.rows.filter((r) => r.risk === 'green' && !r.published).length
  const yellowCount = batchJob.rows.filter((r) => r.risk === 'yellow' && !r.published).length
  const redCount = batchJob.rows.filter((r) => r.risk === 'red' && !r.published).length

  const handlePrimaryPackAction = (pack: WarRoomPack) => {
    if (pack.actionType === 'open_gate2_canvas' || pack.actionType === 'open_decay_canvas') {
      openGate2PackInCanvas(pack.id)
      return
    }
    if (pack.actionType === 'open_batch') {
      navigate({ name: 'batch', jobId: batchJob.id, initialStep: batchJob.step })
      return
    }
    if (pack.actionType === 'open_cluster') {
      navigate({ name: 'topic-cluster', focusClusterId: pack.targetId })
      return
    }
  }

  return (
    <div className="v2-page">
      {/* 1. 双模式结果指标条（Outcome 而非发稿计数） */}
      <section className="v2-sheet v2-kpi-sheet">
        <div className="v2-sheet-head">
          <div className="v2-sheet-title">
            <span className="ai-mark">AI 作战台</span>
            <h1>
              {roleMode === 'ops'
                ? '上线运营期 · 优先处置高价值转化漏洞与待审发布'
                : '建站制作期 · 聚焦「被 AI 理解」内容单批量达标交付'}
            </h1>
          </div>
          <span className="v2-head-meta">
            {roleMode === 'ops'
              ? '按商机与流量价值自动排序 · 仅发布上线扣减 Credits'
              : `制作期库内 Sitemap 实时联动 · 动作自动留痕至客户交接单（${handoverLogCount} 条）`}
          </span>
        </div>

        <div className="v2-kpi-grid">
          {roleMode === 'ops' ? (
            <>
              <button
                type="button"
                className="v2-metric-cell"
                onClick={() => navigate({ name: 'batch', jobId: batchJob.id, initialStep: batchJob.step })}
              >
                <span className="v2-m-label">产品详情 AI 达标率</span>
                <strong className="v2-m-val">
                  {aiCompliantCount} / {totalSiteSkus}
                  <em>{compliantPct}%</em>
                </strong>
                <span className="v2-m-sub">距全站 62 个 SKU 达标还差 {remainingSkus} 个</span>
              </button>

              <button
                type="button"
                className={`v2-metric-cell${counts.gate2 > 0 ? ' has-stamp-rail' : ''}`}
                onClick={() => setFilter('gate2')}
              >
                <span className="v2-m-label">待审发布（Gate 2）</span>
                <strong className="v2-m-val">{counts.gate2} 项</strong>
                <span className="v2-m-sub">策略已批 · 草稿就绪等拍板</span>
              </button>

              <button
                type="button"
                className="v2-metric-cell"
                onClick={() => navigate({ name: 'assets', filterType: 'all' })}
              >
                <span className="v2-m-label">AI 引擎已引用页面</span>
                <strong className="v2-m-val">
                  8 页 <em className="is-up">↑3 本周</em>
                </strong>
                <span className="v2-m-sub">豆包 / DeepSeek / 通义千问信源收录</span>
              </button>

              <button
                type="button"
                className="v2-metric-cell"
                onClick={() => navigate({ name: 'assets', filterType: 'all' })}
              >
                <span className="v2-m-label">近 30 天内容带来留资</span>
                <strong className="v2-m-val">
                  19 条 <em className="is-up">↑26%</em>
                </strong>
                <span className="v2-m-sub">已优化页平均有效浏览率 41.2%</span>
              </button>
            </>
          ) : (
            <>
              <div className="v2-metric-cell has-stamp-rail">
                <span className="v2-m-label">AI Ready 内容单进度</span>
                <strong className="v2-m-val">
                  {Math.min(8, contentOrderDone)} / 8 项
                </strong>
                <span className="v2-m-sub">
                  {contentOrderDone >= 8 ? '8 项全部达标，可生成客户交接单' : '仅卡「被 AI 理解」8 项内容优化'}
                </span>
              </div>

              <button
                type="button"
                className="v2-metric-cell"
                onClick={() => navigate({ name: 'batch', jobId: batchJob.id, initialStep: batchJob.step })}
              >
                <span className="v2-m-label">产品详情达标率（≥300字）</span>
                <strong className="v2-m-val">
                  {aiCompliantCount} / {totalSiteSkus}
                  <em>{compliantPct}%</em>
                </strong>
                <span className="v2-m-sub">按系列批量补参可一次性治 24 个螺栓</span>
              </button>

              <div className="v2-metric-cell has-decision-rail">
                <span className="v2-m-label">待补企业事实缺口</span>
                <strong className="v2-m-val">{missingFactCount} 项</strong>
                <span className="v2-m-sub">已沉淀 {knowledgeFacts.length} 项事实至知识底座</span>
              </div>

              <div className="v2-metric-cell">
                <span className="v2-m-label">客户交接单留痕</span>
                <strong className="v2-m-val">{handoverLogCount} 条</strong>
                <span className="v2-m-sub">批量优化、单点提取与忽略原因自动归档</span>
              </div>
            </>
          )}
        </div>
      </section>

      {/* 2. 优先级作战包队列 */}
      <section className="v2-sheet v2-queue-sheet">
        <div className="v2-queue-toolbar">
          <div className="v2-seg-filter" role="tablist" aria-label="作战包分类筛选">
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'all'}
              className={filter === 'all' ? 'is-on' : ''}
              onClick={() => setFilter('all')}
            >
              全部 <span className="v2-cnt">{counts.all}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'gate2'}
              className={filter === 'gate2' ? 'is-on' : ''}
              onClick={() => setFilter('gate2')}
            >
              待审发布 <span className="v2-cnt">{counts.gate2}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'ai_ready'}
              className={filter === 'ai_ready' ? 'is-on' : ''}
              onClick={() => setFilter('ai_ready')}
            >
              AI Ready 缺口 <span className="v2-cnt">{counts.ai_ready}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'geo_topic'}
              className={filter === 'geo_topic' ? 'is-on' : ''}
              onClick={() => setFilter('geo_topic')}
            >
              零结果 / GEO 拓新 <span className="v2-cnt">{counts.geo_topic}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'decay'}
              className={filter === 'decay' ? 'is-on' : ''}
              onClick={() => setFilter('decay')}
            >
              效果衰退复优 <span className="v2-cnt">{counts.decay}</span>
            </button>
          </div>

          <span className="v2-sort-label">
            排序：{roleMode === 'ops' ? '按商机价值与 Gate 2 优先' : '按交付内容单卡点优先'}
          </span>
        </div>

        {filteredPacks.length === 0 ? (
          <div className="v2-empty-state">
            <CheckCircle2 size={20} />
            <strong>当前分类下无待处理作战包</strong>
            <p>你可以批量派生英语站资产，或点击右上角「发起新创作」规划下一组选型专题。</p>
            <div className="v2-empty-acts">
              <button type="button" className="btn btn-ghost" onClick={() => setFilter('all')}>
                查看全部作战包
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setNewCreationOpen(true)}>
                发起新创作
              </button>
            </div>
          </div>
        ) : (
          <div className="v2-queue-list">
            {filteredPacks.map((pack, idx) => {
              const isFirstFocus = idx === 0 && filter === 'all'
              const isExpanded = expandedPackId === pack.id
              const isSinglePoint = pack.actionType === 'single_point_bundle'
              const faqDone = singlePointStatus.faqPublished >= singlePointStatus.faqTarget
              const faqDiff = Math.max(0, singlePointStatus.faqTarget - singlePointStatus.faqPublished)

              return (
                <article
                  key={pack.id}
                  className={`v2-pack-row rail-${pack.railTone}${isFirstFocus ? ' is-next-focus' : ''}`}
                >
                  <div className="v2-pack-main">
                    <div className="v2-pack-meta-line">
                      <span className={`v2-status-word tone-${pack.railTone}`}>{pack.badge}</span>
                      <span className="v2-sep">·</span>
                      <span className="v2-src-text">来自：{pack.sourceLabel}</span>
                      {isFirstFocus && <span className="v2-priority-hint">建议优先拍板</span>}
                      {typeof pack.creditCost === 'number' && (
                        <span className="v2-credit-hint">上线最多扣 {pack.creditCost} Credits</span>
                      )}
                    </div>

                    <h2 className="v2-pack-title">{pack.title}</h2>

                    <p className="v2-pack-evidence">
                      <strong>依据：</strong>
                      {pack.evidence}
                    </p>

                    <div className="v2-pack-readiness">
                      <span>{pack.readinessLine}</span>
                    </div>

                    {/* 批量包可展开 SKU 明细 */}
                    {pack.detailItems && pack.detailItems.length > 0 && isExpanded && (
                      <div className="v2-pack-detail-box">
                        <div className="v2-pack-detail-head">本批自动归组的 24 个紧固件 · 螺栓 SKU（同系列共用 80% 事实）</div>
                        <ul>
                          {pack.detailItems.map((line) => (
                            <li key={line}>{line}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* 应用内单点工具协同区（一脑多端演示） */}
                    {isSinglePoint && (
                      <div className="v2-single-point-strip">
                        <button
                          type="button"
                          className={`v2-sp-btn${faqDone ? ' is-done' : ''}`}
                          disabled={faqDone}
                          onClick={completeFaqSinglePoint}
                        >
                          <HelpCircle size={14} />
                          <span>
                            {faqDone
                              ? '官网 FAQ 已达标（20/20 条）'
                              : `一键增量补齐 ${faqDiff} 条官网 FAQ`}
                          </span>
                        </button>

                        <button
                          type="button"
                          className={`v2-sp-btn${singlePointStatus.certExtracted ? ' is-done' : ''}`}
                          disabled={singlePointStatus.certExtracted}
                          onClick={extractCertSinglePoint}
                        >
                          <Award size={14} />
                          <span>
                            {singlePointStatus.certExtracted
                              ? '荣誉资质 4 张已提取并沉淀知识库'
                              : '去荣誉资质(196602)提取 4 张证书'}
                          </span>
                        </button>

                        <button
                          type="button"
                          className="v2-sp-btn"
                          onClick={() =>
                            showToast(
                              '一脑多端分流：单条真实案例在低代码应用「客户案例(60003)」内由独立案例 Agent 生成（严禁占位符与网图），发布后自动同步至本资产库并反哺知识画像',
                            )
                          }
                        >
                          <FileText size={14} />
                          <span>去客户案例(60003) AI 生成 ›</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* 右侧操作区 */}
                  {!isSinglePoint && (
                    <div className="v2-pack-actions">
                      <button
                        type="button"
                        className={`btn ${
                          pack.actionType === 'open_gate2_canvas' || pack.actionType === 'open_batch'
                            ? 'btn-primary'
                            : 'btn-ghost'
                        }`}
                        onClick={() => handlePrimaryPackAction(pack)}
                      >
                        {pack.actionType === 'open_gate2_canvas' && (
                          <>
                            <span>查看对比并发布</span>
                            <ArrowRight size={14} />
                          </>
                        )}
                        {pack.actionType === 'open_batch' && (
                          <>
                            <Sparkles size={14} />
                            <span>
                              {batchJob.step === 3
                                ? `进入分级审核台 (${greenCount + yellowCount + redCount} 待审)`
                                : '进入批量补参台 (24篇)'}
                            </span>
                          </>
                        )}
                        {pack.actionType === 'open_cluster' && (
                          <>
                            <Layers size={14} />
                            <span>确认选题包并排产</span>
                          </>
                        )}
                        {pack.actionType === 'open_decay_canvas' && (
                          <>
                            <span>进画布二次优化</span>
                            <ArrowRight size={14} />
                          </>
                        )}
                      </button>

                      {pack.detailItems && (
                        <button
                          type="button"
                          className="v2-text-act"
                          onClick={() => setExpandedPackId(isExpanded ? null : pack.id)}
                        >
                          {isExpanded ? (
                            <>
                              <span>收起产品明细</span>
                              <ChevronUp size={13} />
                            </>
                          ) : (
                            <>
                              <span>展开产品明细</span>
                              <ChevronDown size={13} />
                            </>
                          )}
                        </button>
                      )}

                      {pack.actionType === 'open_gate2_canvas' && (
                        <button
                          type="button"
                          className="v2-text-act"
                          onClick={() => deferPack(pack.id)}
                        >
                          暂缓
                        </button>
                      )}
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </section>

      {/* 3. 底部后台批处理常驻条 */}
      <section className="v2-bg-job-bar">
        <div className="v2-bg-job-left">
          <span className="v2-bg-dot" aria-hidden />
          <strong>批处理任务状态：</strong>
          <span>
            {batchJob.seriesName}（{batchJob.totalCount} 篇）·{' '}
            {batchJob.step === 1
              ? '待集中补参（填 2 项共用事实即可并发生产 24 篇）'
              : batchJob.step === 2
                ? `后台并发生产中 ${batchJob.progressCount}/${batchJob.totalCount}`
                : `已生成待分级审核 · 绿灯 ${greenCount + (batchJob.publishedGreenCount === 0 ? batchJob.extraCount : 0)} / 黄灯 ${yellowCount} / 红灯 ${redCount} · 已发布 ${batchJob.publishedGreenCount} 篇`}
          </span>
        </div>
        <button
          type="button"
          className="v2-bg-job-link"
          onClick={() => navigate({ name: 'batch', jobId: batchJob.id, initialStep: batchJob.step })}
        >
          <span>{batchJob.step === 3 ? '进入分级审核台' : '进入批量补参台'}</span>
          <ArrowRight size={13} />
        </button>
      </section>
    </div>
  )
}

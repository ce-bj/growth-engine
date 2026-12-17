import { useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Layers,
  Pause,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { useStore } from '../store'
import type { TopicClusterItem } from '../v2/types'

const QUICK_PROMPTS = [
  '围绕「达克罗 vs 热镀锌」沿海防腐选型，规划 4 篇带产品内链的选型矩阵',
  '针对外贸英语站高频询盘「DIN 933 与 GB/T 5783 互换」，规划双语专题簇',
]

export function TopicClusterView({ prefillPrompt }: { prefillPrompt?: string }) {
  const {
    topicClusters,
    createTopicClusterFromPrompt,
    resolveClusterItemFact,
    toggleClusterPause,
    run24hGatePrecheck,
    openProductCanvas,
    products,
  } = useStore()

  const [promptInput, setPromptInput] = useState(prefillPrompt || '')
  const [fillingItem, setFillingItem] = useState<{ clusterId: string; itemId: string; hint: string } | null>(null)
  const [fillValue, setFillValue] = useState('')

  const handlePlanSubmit = (override?: string) => {
    const text = (override ?? promptInput).trim()
    if (!text) return
    createTopicClusterFromPrompt(text)
    setPromptInput('')
  }

  const openItemInCanvas = (item: TopicClusterItem, anchorProductId: string) => {
    const anchor = products.find((p) => p.id === anchorProductId) || null
    openProductCanvas({
      mode: 'create',
      product: null,
      productName: item.title,
      extraPrompt: `专题矩阵篇目（形态：${item.contentType}；目标覆盖词：${item.targetKeyword}；锚定内链产品：${anchor?.name || '主力紧固件'}；已有事实依据：${item.factDetail}）`,
      autoGenerate: true,
      returnTo: 'topic-cluster',
    })
  }

  return (
    <div className="v2-page">
      {/* 一句话规划专题矩阵（替代原定时按篇灌水） */}
      <section className="v2-sheet v2-cluster-planner">
        <div className="v2-sheet-head">
          <div className="v2-sheet-title">
            <span className="ai-mark">Topic Cluster</span>
            <h1>专题排产 · 有限篇目矩阵（废除无意图定时灌水）</h1>
          </div>
          <span className="v2-head-meta">
            绑定零结果搜索词 / GEO 引用缺口与主力产品内链 · 发射前 24h 事实门禁，仅绿灯自动上线
          </span>
        </div>

        <div className="v2-planner-input-row">
          <input
            value={promptInput}
            onChange={(e) => setPromptInput(e.target.value)}
            placeholder="一句话规划主题簇，例如：围绕「不锈钢螺栓盐雾防腐与拧紧扭矩」，规划 4 篇带产品内链的选型矩阵…"
            onKeyDown={(e) => {
              if (e.key === 'Enter') handlePlanSubmit()
            }}
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={!promptInput.trim()}
            onClick={() => handlePlanSubmit()}
          >
            <Sparkles size={14} />
            <span>生成确定性选题矩阵</span>
          </button>
        </div>

        <div className="v2-planner-chips">
          <span>高意图参考：</span>
          {QUICK_PROMPTS.map((q) => (
            <button key={q} type="button" onClick={() => handlePlanSubmit(q)}>
              {q}
            </button>
          ))}
        </div>
      </section>

      {/* 专题矩阵列表 */}
      {topicClusters.map((cluster, idx) => {
        const publishedCount = cluster.items.filter((i) => i.status === 'published').length
        const isPaused = cluster.status === 'paused'

        return (
          <section key={cluster.id} className="v2-sheet v2-cluster-card">
            <div className="v2-cluster-head">
              <div className="v2-cluster-title-group">
                <div className="v2-cluster-kicker">
                  <span className={`v2-status-word ${isPaused ? 'tone-decision' : 'tone-stamp'}`}>
                    专题 #{idx + 1} · {isPaused ? '已暂停' : `进行中 (${publishedCount}/${cluster.items.length} 篇已上线)`}
                  </span>
                  <span className="v2-sep">·</span>
                  <span>来源：{cluster.sourceLabel}</span>
                </div>
                <h2>{cluster.title}</h2>
                <div className="v2-cluster-meta">
                  <span>锚定主力产品：{cluster.anchorProductName}</span>
                  <span>·</span>
                  <span>发布栏目：{cluster.publishChannel}</span>
                  <span>·</span>
                  <span>覆盖站点：{cluster.sites.join(' / ')}</span>
                  <span>·</span>
                  <span>节奏：{cluster.cadence}</span>
                </div>
              </div>

              <div className="v2-cluster-acts">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => run24hGatePrecheck(cluster.id)}
                >
                  <ShieldCheck size={13} />
                  <span>模拟 24h 发射前预检</span>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => toggleClusterPause(cluster.id)}
                >
                  {isPaused ? <Play size={13} /> : <Pause size={13} />}
                  <span>{isPaused ? '恢复排产' : '暂停专题'}</span>
                </button>
              </div>
            </div>

            <div className="v2-gate-policy-strip">
              <Layers size={13} />
              <span>
                门禁策略：<strong>[绿灯]</strong> 事实 100% 就绪自动发布 ·{' '}
                <strong>[黄/红灯]</strong> 发射前 24h 自动拦截转入「作战台」待人工补料或授权，绝不自动发空洞水文
              </span>
            </div>

            <div className="v2-table-wrap">
              <table className="v2-grid-table">
                <thead>
                  <tr>
                    <th style={{ width: '5%' }}>序</th>
                    <th style={{ width: '31%' }}>规划篇目 & 目标覆盖词</th>
                    <th style={{ width: '10%' }}>内容形态</th>
                    <th style={{ width: '25%' }}>事实就绪度（关联知识底座）</th>
                    <th style={{ width: '11%' }}>预计发布</th>
                    <th style={{ width: '18%', textAlign: 'right' }}>门禁状态与操作</th>
                  </tr>
                </thead>
                <tbody>
                  {cluster.items.map((item) => {
                    const isFilling =
                      fillingItem?.clusterId === cluster.id && fillingItem?.itemId === item.id
                    return (
                      <tr key={item.id}>
                        <td className="v2-mono-sub">{item.seq}</td>
                        <td>
                          <div className="v2-td-bold">{item.title}</div>
                          <div className="v2-src-sub">目标词：{item.targetKeyword}</div>
                        </td>
                        <td>
                          <span className="v2-type-pill">{item.contentType}</span>
                        </td>
                        <td>
                          <div className="v2-fact-cell">
                            <span
                              className={`v2-pill-status ${
                                item.factStatus === 'ready'
                                  ? 'is-ok'
                                  : item.factStatus === 'missing_fact'
                                    ? 'is-warn'
                                    : 'is-danger'
                              }`}
                            >
                              {item.factStatus === 'ready'
                                ? '100% 就绪'
                                : item.factStatus === 'missing_fact'
                                  ? '缺事实'
                                  : '缺授权'}
                            </span>
                            <span className="v2-fact-detail">{item.factDetail}</span>
                          </div>

                          {isFilling && (
                            <div className="v2-inline-fill-row">
                              <input
                                autoFocus
                                value={fillValue}
                                onChange={(e) => setFillValue(e.target.value)}
                                placeholder={fillingItem.hint}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && fillValue.trim()) {
                                    resolveClusterItemFact(cluster.id, item.id, fillValue)
                                    setFillingItem(null)
                                    setFillValue('')
                                  }
                                }}
                              />
                              <button
                                type="button"
                                className="btn btn-primary"
                                disabled={!fillValue.trim()}
                                onClick={() => {
                                  resolveClusterItemFact(cluster.id, item.id, fillValue)
                                  setFillingItem(null)
                                  setFillValue('')
                                }}
                              >
                                补齐并转绿
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="v2-mono-sub">{item.scheduledDate}</td>
                        <td style={{ textAlign: 'right' }}>
                          <div className="v2-row-end-acts">
                            {item.status === 'published' && (
                              <span className="v2-state-inline is-ok">
                                <CheckCircle2 size={13} /> 已上线
                              </span>
                            )}
                            {item.status === 'pending_fill' && (
                              <button
                                type="button"
                                className="v2-link-act is-warn"
                                onClick={() => {
                                  setFillingItem({
                                    clusterId: cluster.id,
                                    itemId: item.id,
                                    hint: '输入真实事实，如：达克罗 MOQ 500kg，交期 5 个工作日',
                                  })
                                  setFillValue('')
                                }}
                              >
                                <AlertTriangle size={12} /> 补齐缺失事实
                              </button>
                            )}
                            {item.status === 'blocked' && (
                              <button
                                type="button"
                                className="v2-link-act is-danger"
                                onClick={() => {
                                  setFillingItem({
                                    clusterId: cluster.id,
                                    itemId: item.id,
                                    hint: '如：已确认采用匿名脱敏「华北某大型钢结构集团」',
                                  })
                                  setFillValue('已确认采用匿名脱敏表述「华北某大型钢结构集团」并附出厂检测图')
                                }}
                              >
                                <ShieldAlert size={12} /> 确认匿名脱敏
                              </button>
                            )}
                            {(item.status === 'scheduled' || item.status === 'gate2_ready') && (
                              <button
                                type="button"
                                className="v2-link-act"
                                onClick={() => openItemInCanvas(item, cluster.anchorProductId)}
                              >
                                <span>{item.status === 'gate2_ready' ? '审稿发布' : '立即生成进画布'}</span>
                                <ArrowRight size={12} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )
      })}
    </div>
  )
}

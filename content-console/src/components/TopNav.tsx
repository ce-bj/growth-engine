import { useEffect, useRef, useState } from 'react'
import {
  BookOpenCheck,
  Coins,
  FolderKanban,
  Layers,
  Plus,
  Target,
} from 'lucide-react'
import { useStore } from '../store'

export function TopNav() {
  const {
    view,
    navigate,
    roleMode,
    setRoleMode,
    pendingOpsCount,
    topicClusters,
    assets,
    drafts,
    knowledgeFacts,
    creditsBalance,
    setNewCreationOpen,
  } = useStore()

  const [kbOpen, setKbOpen] = useState(false)
  const kbRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!kbOpen) return
    const onDoc = (e: MouseEvent) => {
      if (kbRef.current && !kbRef.current.contains(e.target as Node)) setKbOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [kbOpen])

  const activeTab =
    view.name === 'topic-cluster'
      ? 'topic-cluster'
      : view.name === 'assets'
        ? 'assets'
        : view.name === 'batch' || view.name === 'war-room'
          ? 'war-room'
          : view.name === 'canvas'
            ? view.returnTo === 'assets'
              ? 'assets'
              : view.returnTo === 'topic-cluster'
                ? 'topic-cluster'
                : 'war-room'
            : 'war-room'

  const activeClusterCount = topicClusters.filter((c) => c.status === 'active').length
  const totalAssetsCount = assets.length + drafts.filter((d) => !assets.some((a) => a.productId === d.productId)).length
  const freshFactCount = knowledgeFacts.filter((f) => f.isFresh).length

  return (
    <header className="cc-topbar v2-topbar">
      <div className="cc-topbar-left">
        <button
          type="button"
          className="cc-brand v2-brand-btn"
          onClick={() => navigate({ name: 'war-room' })}
          title="返回内容中心作战台"
        >
          <span className="ai-mark v2-brand-mark" aria-hidden>
            AI
          </span>
          <span className="cc-brand-name">内容中心</span>
          <span className="v2-site-tag">越通紧固件</span>
        </button>

        <nav className="v2-main-tabs" aria-label="内容中心主视图切换">
          <button
            type="button"
            className={`v2-tab-btn${activeTab === 'war-room' ? ' is-active' : ''}`}
            onClick={() => navigate({ name: 'war-room' })}
          >
            <Target size={14} />
            <span>作战台</span>
            {pendingOpsCount > 0 && <span className="v2-tab-num">{pendingOpsCount}</span>}
          </button>

          <button
            type="button"
            className={`v2-tab-btn${activeTab === 'topic-cluster' ? ' is-active' : ''}`}
            onClick={() => navigate({ name: 'topic-cluster' })}
          >
            <Layers size={14} />
            <span>专题排产</span>
            <span className="v2-tab-num">{activeClusterCount}</span>
          </button>

          <button
            type="button"
            className={`v2-tab-btn${activeTab === 'assets' ? ' is-active' : ''}`}
            onClick={() => navigate({ name: 'assets' })}
          >
            <FolderKanban size={14} />
            <span>内容资产库</span>
            <span className="v2-tab-num">{totalAssetsCount}</span>
          </button>
        </nav>
      </div>

      <div className="cc-topbar-right">
        {/* 双角色模式切换（评审可现场一键对比运营期 vs 制作期） */}
        <div className="v2-role-switch" role="group" aria-label="视角模式切换">
          <button
            type="button"
            className={roleMode === 'ops' ? 'is-on' : ''}
            onClick={() => setRoleMode('ops')}
            title="上线运营期：老板 / 运营视角（Gate 2 审发布与增长复盘）"
          >
            运营期
          </button>
          <button
            type="button"
            className={roleMode === 'delivery' ? 'is-on' : ''}
            onClick={() => setRoleMode('delivery')}
            title="建站制作期：设计助理视角（AI Ready 内容单批量交付）"
          >
            制作期
          </button>
        </div>

        {/* 企业知识画像事实飞轮实时查看 */}
        <div className="v2-kb-anchor" ref={kbRef}>
          <button
            type="button"
            className={`v2-util-btn${freshFactCount > 0 ? ' has-fresh' : ''}`}
            onClick={() => setKbOpen((v) => !v)}
            title="查看当前已沉淀并全站共享的企业事实底座（知识画像）"
          >
            <BookOpenCheck size={14} />
            <span>知识底座 {knowledgeFacts.length}</span>
            {freshFactCount > 0 && <span className="v2-fresh-pill">+{freshFactCount}</span>}
          </button>

          {kbOpen && (
            <div className="v2-kb-popover">
              <div className="v2-kb-pop-head">
                <div>
                  <strong>企业事实底座 · 知识画像（SSOT）</strong>
                  <p>内容中心补参、填空与单点工具提取的事实自动反哺此处，全站详情/营销页/FAQ/多语共享</p>
                </div>
              </div>
              <div className="v2-kb-pop-list">
                {knowledgeFacts.map((f) => (
                  <div key={f.id} className={`v2-kb-row${f.isFresh ? ' is-fresh' : ''}`}>
                    <div className="v2-kb-row-top">
                      <strong>{f.label}</strong>
                      <span className="v2-kb-src">
                        {f.isFresh && <em className="v2-kb-fresh-tag">刚沉淀</em>}
                        {f.sourceLabel}
                      </span>
                    </div>
                    <p className="v2-kb-val">{f.value}</p>
                    <div className="v2-kb-quote">原文出处：{f.quote}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 按达标上线结果扣减的 Credits 配额 */}
        <div
          className="v2-credits-chip"
          title="Credits 仅在内容确认发布写回网站并达标上线时扣减；预检、补参与沉淀知识库免费"
        >
          <Coins size={13} />
          <span>{creditsBalance} Credits</span>
        </div>

        {/* 右上主按钮：发起新创作 */}
        <button
          type="button"
          className="btn btn-primary v2-create-cta"
          onClick={() => setNewCreationOpen(true)}
        >
          <Plus size={14} />
          <span>发起新创作</span>
        </button>
      </div>
    </header>
  )
}

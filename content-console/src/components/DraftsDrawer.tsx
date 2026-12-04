import { FileText, Trash2, X } from 'lucide-react'
import { useStore } from '../store'

const SOURCE_TEXT: Record<string, string> = {
  content_center: '内容中心发起',
  ai_ready_optimize: 'AI Ready 诊断',
  strategy_handoff: '访客洞察策略',
  todo_fix: '策略修改待办',
}

export function DraftsDrawer() {
  const { drafts, draftsDrawerOpen, setDraftsDrawerOpen, openExistingDraft, deleteDraft } = useStore()

  if (!draftsDrawerOpen) return null

  return (
    <>
      <div className="drawer-mask" onClick={() => setDraftsDrawerOpen(false)} />
      <aside className="drawer cc-drafts-drawer" aria-label="内容中心草稿箱">
        <div className="drawer-head">
          <div>
            <div className="drawer-title">创作草稿箱</div>
            <div className="cc-drafts-sub">
              未发布的产品详情草稿自动暂存于内容中心，确认发布前不会影响官网线上内容
            </div>
          </div>
          <button
            type="button"
            className="cc-icon-close"
            onClick={() => setDraftsDrawerOpen(false)}
            aria-label="关闭草稿箱"
          >
            <X size={16} />
          </button>
        </div>

        <div className="drawer-body">
          {drafts.length === 0 ? (
            <div className="cc-drafts-empty">
              <FileText size={28} strokeWidth={1.5} />
              <p>暂无未发布草稿</p>
              <span>在创作中心发起产品详情优化或生成后，进度会自动保存在这里。</span>
            </div>
          ) : (
            <div className="cc-drafts-list">
              {drafts.map((d) => (
                <div
                  key={d.draftId}
                  className="cc-draft-card"
                  onClick={() => openExistingDraft(d.draftId)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      openExistingDraft(d.draftId)
                    }
                  }}
                >
                  <div className="cc-draft-card-head">
                    <span className="cc-draft-title">{d.productName}</span>
                    <button
                      type="button"
                      className="cc-draft-del"
                      title="删除草稿"
                      onClick={(e) => {
                        e.stopPropagation()
                        deleteDraft(d.draftId)
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <div className="cc-draft-tags">
                    <span className="cc-mini-tag is-blue">
                      {d.mode === 'create' ? '新建产品详情' : '优化已有产品'}
                    </span>
                    <span className="cc-mini-tag">{SOURCE_TEXT[d.source] || '内容中心'}</span>
                    {d.versions.length > 0 && (
                      <span className="cc-mini-tag">
                        {d.versions[d.versions.length - 1].label}
                        {!d.versionAligned ? ' · 有手改' : ''}
                      </span>
                    )}
                    {d.placeholderCount > 0 && (
                      <span className="cc-mini-tag is-warn">待补 {d.placeholderCount} 处参数</span>
                    )}
                  </div>
                  <div className="cc-draft-foot">
                    <span>最近保存：{d.updatedAt}</span>
                    <span className="cc-draft-open">继续编辑 ›</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    </>
  )
}

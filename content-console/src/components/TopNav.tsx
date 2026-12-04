import { FileEdit, FolderClock, ListChecks, Sparkles } from 'lucide-react'
import { useStore } from '../store'

export function TopNav() {
  const { view, navigate, drafts, setDraftsDrawerOpen, pendingOpsCount } = useStore()

  const inCreateSpace = view.name === 'create' || view.name === 'canvas'
  const inOpsSpace = !inCreateSpace

  return (
    <header className="cc-topbar">
      <div className="cc-topbar-left">
        <div className="cc-brand">
          <span className="cc-brand-dot" aria-hidden>
            <Sparkles size={14} />
          </span>
          <span className="cc-brand-name">内容中心</span>
        </div>

        <nav className="cc-segmented" aria-label="内容中心视图切换">
          <button
            type="button"
            className={`cc-seg-btn${inCreateSpace ? ' is-active' : ''}`}
            onClick={() => navigate({ name: 'create' })}
          >
            <FileEdit size={14} />
            <span>创作中心</span>
          </button>
          <button
            type="button"
            className={`cc-seg-btn${inOpsSpace ? ' is-active' : ''}`}
            onClick={() => navigate({ name: 'ops' })}
          >
            <ListChecks size={14} />
            <span>任务与待办</span>
            {pendingOpsCount > 0 && <span className="cc-seg-badge">{pendingOpsCount}</span>}
          </button>
        </nav>
      </div>

      <div className="cc-topbar-right">
        <button
          type="button"
          className="cc-drafts-trigger"
          onClick={() => setDraftsDrawerOpen(true)}
        >
          <FolderClock size={14} />
          <span>草稿箱</span>
          <span className={`cc-drafts-count${drafts.length > 0 ? ' has-items' : ''}`}>
            {drafts.length}
          </span>
        </button>
      </div>
    </header>
  )
}

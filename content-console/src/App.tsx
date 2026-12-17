import { StoreProvider, useStore } from './store'
import { TopNav } from './components/TopNav'
import { DraftsDrawer } from './components/DraftsDrawer'
import { WarRoomView } from './components/WarRoomView'
import { BatchWorkbenchView } from './components/BatchWorkbenchView'
import { TopicClusterView } from './components/TopicClusterView'
import { AssetLibraryView } from './components/AssetLibraryView'
import { NewCreationModal } from './components/NewCreationModal'
import { ProductDetailCanvas } from './components/ProductDetailCanvas'
import { DataListView } from './components/DataListView'
import { TaskListView } from './components/TaskListView'
import { TaskDetailView } from './components/TaskDetailView'
import { TaskCreateView } from './components/TaskCreateView'
import { TaskLogView } from './components/TaskLogView'

export function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  )
}

function Shell() {
  const { view, toastMessage, showToast } = useStore()
  const isCanvas = view.name === 'canvas'
  const popup = new URLSearchParams(window.location.search).get('popup') === '1'

  return (
    <div className={`app-shell${isCanvas ? ' is-canvas-mode' : ''}${popup ? ' is-popup' : ''}`}>
      {popup ? null : <TopNav />}
      {popup ? null : <DraftsDrawer />}
      {popup ? null : <NewCreationModal />}

      <main className={`app-main${isCanvas ? ' is-canvas-main' : ''}`}>
        {(view.name === 'war-room' || view.name === 'create' || view.name === 'ops') && (
          <WarRoomView />
        )}
        {view.name === 'batch' && <BatchWorkbenchView initialStep={view.initialStep} />}
        {view.name === 'topic-cluster' && (
          <TopicClusterView prefillPrompt={view.prefillPrompt} />
        )}
        {view.name === 'assets' && <AssetLibraryView initialType={view.filterType} />}
        {view.name === 'canvas' && (
          <ProductDetailCanvas
            draftId={view.draftId}
            returnTo={view.returnTo}
            initialDiffOpen={view.openDiff}
          />
        )}
        {/* 兼容保留的旧二级视图路由 */}
        {view.name === 'data-list' && <DataListView initialTab={view.scope} />}
        {view.name === 'task-list' && <TaskListView />}
        {view.name === 'task-detail' && <TaskDetailView id={view.id} />}
        {view.name === 'task-create' && (
          <TaskCreateView
            directionId={view.directionId}
            prefill={view.prefill}
            strategyFocusKey={view.strategyFocusKey}
          />
        )}
        {view.name === 'task-log' && <TaskLogView id={view.id} />}
      </main>

      {toastMessage && (
        <div className="v2-toast" role="status" aria-live="polite">
          <span>{toastMessage}</span>
          <button type="button" onClick={() => showToast('')} aria-label="关闭通知">
            ×
          </button>
        </div>
      )}
    </div>
  )
}

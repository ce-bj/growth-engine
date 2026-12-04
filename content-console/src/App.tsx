import { StoreProvider, useStore } from './store'
import { TopNav } from './components/TopNav'
import { DraftsDrawer } from './components/DraftsDrawer'
import { ContentCenterHome } from './components/ContentCenterHome'
import { ProductDetailCanvas } from './components/ProductDetailCanvas'
import { DataBar } from './components/DataBar'
import { ColdStart } from './components/ColdStart'
import { TodoArea } from './components/TodoArea'
import { TaskArea } from './components/TaskArea'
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
  const { view } = useStore()
  const isCanvas = view.name === 'canvas'
  const popup = new URLSearchParams(window.location.search).get('popup') === '1'

  return (
    <div className={`app-shell${isCanvas ? ' is-canvas-mode' : ''}${popup ? ' is-popup' : ''}`}>
      {popup ? null : <TopNav />}
      {popup ? null : <DraftsDrawer />}
      <main className={`app-main${isCanvas ? ' is-canvas-main' : ''}`}>
        {view.name === 'create' && (
          <ContentCenterHome
            prefillPlan={view.prefillPlan}
            strategyFocusKey={view.strategyFocusKey}
          />
        )}
        {view.name === 'canvas' && <ProductDetailCanvas draftId={view.draftId} />}
        {view.name === 'ops' && <OpsTasksHomeView />}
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
    </div>
  )
}

function OpsTasksHomeView() {
  return (
    <>
      <DataBar />
      <ColdStart />
      <TodoArea />
      <TaskArea />
    </>
  )
}

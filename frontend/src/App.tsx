import { useState } from 'react'

import './App.css'
import { ToastViewport } from './ToastViewport'
import { LoginPage } from './pages/LoginPage'
import { DashboardPage } from './pages/DashboardPage'
import { PipelinePage } from './pages/PipelinePage'
import { useAuthStore } from './stores/authStore'
import type { Project } from './api/mmm'

function App() {
  const user = useAuthStore((state) => state.user)
  const clearSession = useAuthStore((state) => state.clearSession)
  const [selectedProject, setSelectedProject] = useState<Project | null>(null)

  if (!user) {
    return <LoginPage />
  }

  return (
    <>
      <div className="app-shell">
        <nav className="topbar">
          <div className="brand-block">
            <span className="eyebrow">Marketing Mix Modeling</span>
            <div className="brand-row">
              <strong>MMM Platform</strong>
              <span className="muted">Workspace de {user.display_name}</span>
            </div>
          </div>
          <button className="secondary-button" onClick={() => clearSession()}>
            Salir
          </button>
        </nav>
        <main className="app-content">
          {selectedProject ? (
            <PipelinePage
              project={selectedProject}
              onBack={() => setSelectedProject(null)}
              onDeleteProject={() => setSelectedProject(null)}
            />
          ) : (
            <DashboardPage onOpenProject={setSelectedProject} />
          )}
        </main>
      </div>
      <ToastViewport />
    </>
  )
}

export default App

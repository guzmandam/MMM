import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'

import { createProject, deleteProject, listProjects, type Project } from '../api/mmm'
import { extractErrorMessage, pushErrorToast } from '../stores/toastStore'

interface DashboardPageProps {
  onOpenProject: (project: Project) => void
}

export function DashboardPage({ onOpenProject }: DashboardPageProps) {
  const [projects, setProjects] = useState<Project[]>([])
  const [name, setName] = useState('MMM Demo Project')
  const [description, setDescription] = useState('Proyecto base para validar el dataset geo_all_channels')
  const [loading, setLoading] = useState(true)
  const [deletingProjectId, setDeletingProjectId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function refreshProjects() {
    setLoading(true)
    try {
      setProjects(await listProjects())
      setError(null)
    } catch (err: any) {
      const message = extractErrorMessage(err, 'No fue posible cargar proyectos')
      setError(message)
      pushErrorToast(message, 'Error al cargar proyectos')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refreshProjects()
  }, [])

  async function handleCreate(event: FormEvent) {
    event.preventDefault()
    try {
      setError(null)
      const project = await createProject({ name, description })
      setProjects((current) => [project, ...current])
      onOpenProject(project)
    } catch (err: any) {
      const message = extractErrorMessage(err, 'No fue posible crear el proyecto')
      setError(message)
      pushErrorToast(message, 'Error al crear proyecto')
    }
  }

  async function handleDelete(project: Project) {
    const confirmed = window.confirm(`Se borrara el proyecto "${project.name}" y todos sus datos asociados. Esta accion no se puede deshacer.`)
    if (!confirmed) {
      return
    }
    setDeletingProjectId(project.project_id)
    try {
      setError(null)
      await deleteProject(project.project_id)
      setProjects((current) => current.filter((item) => item.project_id !== project.project_id))
    } catch (err: any) {
      const message = extractErrorMessage(err, 'No fue posible borrar el proyecto')
      setError(message)
      pushErrorToast(message, 'Error al borrar proyecto')
    } finally {
      setDeletingProjectId(null)
    }
  }

  return (
    <div className="screen">
      <header className="page-header">
        <div className="page-header-copy">
          <span className="eyebrow">Dashboard</span>
          <h1>Proyectos MMM</h1>
          <p className="muted">
            Crea un proyecto y avanza por un flujo simple de ingestión, mapping, configuración, entrenamiento y reporte.
          </p>
        </div>
      </header>

      <section className="hero-banner">
        <div>
          <span className="eyebrow">Workspace overview</span>
          <h2>Todo el pipeline MMM, ordenado en una sola vista.</h2>
          <p className="muted">
            Administra tus proyectos activos, crea nuevos modelos y entra directo al flujo de trabajo cuando estés listo.
          </p>
        </div>
        <div className="hero-stats">
          <div className="stat-tile">
            <span className="label">Proyectos</span>
            <strong>{projects.length}</strong>
          </div>
          <div className="stat-tile">
            <span className="label">Estado</span>
            <strong>{loading ? 'Cargando' : 'Listo'}</strong>
          </div>
          <div className="stat-tile">
            <span className="label">Acción</span>
            <strong>Crear o abrir</strong>
          </div>
        </div>
      </section>

      <div className="dashboard-grid">
        <section className="panel panel-accent">
          <div className="panel-heading">
            <span className="eyebrow">Nuevo proyecto</span>
            <h2>Empieza un modelo nuevo</h2>
            <p className="muted">Define un nombre y una breve descripción para abrir el pipeline inmediatamente.</p>
          </div>
          <form className="stack" onSubmit={handleCreate}>
            <label className="field">
              <span className="label">Nombre</span>
              <input value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <label className="field">
              <span className="label">Descripción</span>
              <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={4} />
            </label>
            <button type="submit">Crear proyecto</button>
          </form>
        </section>

        <section className="panel">
          <div className="section-header">
            <div className="panel-heading">
              <span className="eyebrow">Proyectos existentes</span>
              <h2>Continúa donde lo dejaste</h2>
            </div>
            <button className="secondary-button" onClick={() => void refreshProjects()}>
              Refrescar
            </button>
          </div>
          {loading && <p className="muted">Cargando proyectos...</p>}
          {error && <div className="error-banner">{error}</div>}
          <div className="project-list">
            {projects.map((project) => (
              <article className="project-card" key={project.project_id}>
                <div className="project-card-top">
                  <strong>{project.name}</strong>
                  <span className="badge">{project.granularity ?? 'Pendiente'}</span>
                </div>
                <span className="muted">{project.description}</span>
                <div className="project-card-footer">
                  <span className="project-meta">ID {project.project_id.slice(0, 8)}</span>
                  <div className="project-card-actions">
                    <button className="secondary-button" onClick={() => onOpenProject(project)}>
                      Abrir pipeline
                    </button>
                    <button
                      className="secondary-button danger-button"
                      onClick={() => void handleDelete(project)}
                      disabled={deletingProjectId === project.project_id}
                    >
                      {deletingProjectId === project.project_id ? 'Borrando...' : 'Borrar'}
                    </button>
                  </div>
                </div>
              </article>
            ))}
            {!loading && projects.length === 0 && <p className="muted">Todavía no hay proyectos creados.</p>}
          </div>
        </section>
      </div>
    </div>
  )
}

import { useState } from 'react'
import type { FormEvent } from 'react'

import { login, register } from '../api/auth'
import { extractErrorMessage, pushErrorToast } from '../stores/toastStore'
import { useAuthStore } from '../stores/authStore'

export function LoginPage() {
  const setSession = useAuthStore((state) => state.setSession)
  const [isRegistering, setIsRegistering] = useState(false)
  const [email, setEmail] = useState('demo@example.com')
  const [displayName, setDisplayName] = useState('Demo User')
  const [password, setPassword] = useState('password123')
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    try {
      if (isRegistering) {
        await register({ email, display_name: displayName, password })
      }
      const response = await login({ email, password })
      setSession(response.access_token, response.user)
    } catch (err: any) {
      const message = extractErrorMessage(err, 'Authentication failed')
      setError(message)
      pushErrorToast(message, 'No se pudo iniciar sesion')
    }
  }

  return (
    <div className="screen screen-center">
      <div className="auth-layout">
        <section className="auth-hero">
          <span className="eyebrow">MMM Analytics</span>
          <h1>Modela impacto, ROI y presupuesto en un solo lugar.</h1>
          <p className="muted">
            Una interfaz más simple para crear proyectos, subir datasets y recorrer el pipeline completo de Marketing Mix
            Modeling sin fricción.
          </p>
          <div className="feature-list">
            <div className="feature-item">
              <strong>Upload guiado</strong>
              <span className="muted">Carga y valida datasets rápidamente.</span>
            </div>
            <div className="feature-item">
              <strong>Pipeline claro</strong>
              <span className="muted">Mapping, configuración, training y reporte en pasos visibles.</span>
            </div>
            <div className="feature-item">
              <strong>Insights accionables</strong>
              <span className="muted">Contribuciones, curvas de saturación y ROI por canal.</span>
            </div>
          </div>
        </section>

        <section className="panel auth-panel">
          <div className="auth-card-header">
            <span className="eyebrow">{isRegistering ? 'Crear cuenta' : 'Acceso'}</span>
            <h2>{isRegistering ? 'Crea tu espacio de trabajo' : 'Bienvenido de nuevo'}</h2>
            <p className="muted">
              {isRegistering
                ? 'Regístrate para crear proyectos y continuar con el flujo MMM.'
                : 'Ingresa para gestionar proyectos, datasets y reportes.'}
            </p>
          </div>

          <form className="stack" onSubmit={handleSubmit}>
            <label className="field">
              <span className="label">Email</span>
              <input value={email} onChange={(event) => setEmail(event.target.value)} />
            </label>
            {isRegistering && (
              <label className="field">
                <span className="label">Nombre</span>
                <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
              </label>
            )}
            <label className="field">
              <span className="label">Password</span>
              <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
          {error && <div className="error-banner">{error}</div>}
            <button type="submit">{isRegistering ? 'Registrar y entrar' : 'Entrar'}</button>
          </form>
          <button className="secondary-button" onClick={() => setIsRegistering((value) => !value)}>
            {isRegistering ? 'Ya tengo cuenta' : 'Crear cuenta demo'}
          </button>
        </section>
      </div>
    </div>
  )
}

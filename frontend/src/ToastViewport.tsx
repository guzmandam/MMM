import { useEffect } from 'react'

import { useToastStore } from './stores/toastStore'

const TOAST_TTL_MS = 5000

export function ToastViewport() {
  const toasts = useToastStore((state) => state.toasts)
  const dismissToast = useToastStore((state) => state.dismissToast)

  useEffect(() => {
    if (!toasts.length) {
      return
    }

    const timers = toasts.map((toast) =>
      window.setTimeout(() => {
        dismissToast(toast.id)
      }, TOAST_TTL_MS),
    )

    return () => {
      timers.forEach((timer) => window.clearTimeout(timer))
    }
  }, [dismissToast, toasts])

  return (
    <div className="toast-viewport" aria-live="polite" aria-atomic="true">
      {toasts.map((toast) => (
        <div className={`toast-card toast-card-${toast.tone}`} key={toast.id} role="status">
          <div className="toast-copy">
            <strong>{toast.title}</strong>
            <p>{toast.message}</p>
          </div>
          <button
            className="toast-dismiss"
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Cerrar notificacion"
          >
            Cerrar
          </button>
        </div>
      ))}
    </div>
  )
}

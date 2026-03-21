import { create } from 'zustand'

export interface ToastItem {
  id: string
  title: string
  message: string
  tone: 'error'
}

interface ToastState {
  toasts: ToastItem[]
  pushToast: (toast: Omit<ToastItem, 'id'>) => string
  dismissToast: (id: string) => void
}

function createToastId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  pushToast: (toast) => {
    const id = createToastId()
    set((state) => ({
      toasts: [...state.toasts, { ...toast, id }],
    }))
    return id
  },
  dismissToast: (id) => {
    set((state) => ({
      toasts: state.toasts.filter((toast) => toast.id !== id),
    }))
  },
}))

export function extractErrorMessage(error: unknown, fallback: string): string {
  if (!error || typeof error !== 'object') return fallback
  const response = (error as { response?: { data?: unknown } }).response
  const data = response?.data
  if (!data || typeof data !== 'object') return fallback
  const d = data as Record<string, unknown>
  const nested = d.error
  if (nested && typeof nested === 'object' && 'message' in nested) {
    const m = (nested as { message?: unknown }).message
    if (typeof m === 'string') return m
  }
  if (typeof d.detail === 'string') return d.detail
  return fallback
}

export function pushErrorToast(message: string, title = 'Accion fallida') {
  return useToastStore.getState().pushToast({
    title,
    message,
    tone: 'error',
  })
}

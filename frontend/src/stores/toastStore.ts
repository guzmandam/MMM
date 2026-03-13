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

export function extractErrorMessage(error: any, fallback: string) {
  return error?.response?.data?.error?.message ?? error?.response?.data?.detail ?? fallback
}

export function pushErrorToast(message: string, title = 'Accion fallida') {
  return useToastStore.getState().pushToast({
    title,
    message,
    tone: 'error',
  })
}

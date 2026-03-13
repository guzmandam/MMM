import { create } from 'zustand'

import type { AuthUser } from '../api/auth'

interface AuthState {
  user: AuthUser | null
  token: string | null
  setSession: (token: string, user: AuthUser) => void
  clearSession: () => void
}

const initialToken = window.localStorage.getItem('mmm_access_token')
const initialUser = window.localStorage.getItem('mmm_user')

export const useAuthStore = create<AuthState>((set) => ({
  user: initialUser ? (JSON.parse(initialUser) as AuthUser) : null,
  token: initialToken,
  setSession: (token, user) => {
    window.localStorage.setItem('mmm_access_token', token)
    window.localStorage.setItem('mmm_user', JSON.stringify(user))
    set({ token, user })
  },
  clearSession: () => {
    window.localStorage.removeItem('mmm_access_token')
    window.localStorage.removeItem('mmm_user')
    set({ token: null, user: null })
  },
}))

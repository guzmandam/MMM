import { apiClient } from './client'

export interface AuthUser {
  id: string
  email: string
  display_name: string
}

export interface LoginResponse {
  access_token: string
  token_type: string
  user: AuthUser
}

export async function register(payload: {
  email: string
  display_name: string
  password: string
}) {
  const response = await apiClient.post('/auth/register', payload)
  return response.data.data as AuthUser
}

export async function login(payload: { email: string; password: string }) {
  const response = await apiClient.post('/auth/login', payload)
  return response.data.data as LoginResponse
}

export async function getMe() {
  const response = await apiClient.get('/auth/me')
  return response.data.data as AuthUser
}

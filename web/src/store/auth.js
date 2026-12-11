import { defineStore } from 'pinia'
import api from '../api'

export const useAuthStore = defineStore('auth', {
  state: () => ({
    token: localStorage.getItem('crm_token') || '',
    user: null,
  }),
  getters: {
    role: (s) => s.user?.role || '',
    isAdmin: (s) => s.user?.role === 'admin',
    isCs: (s) => s.user?.role === 'cs',
    isWorker: (s) => s.user?.role === 'worker',
    isFinance: (s) => s.user?.role === 'finance',
  },
  actions: {
    setToken(token) {
      this.token = token
      localStorage.setItem('crm_token', token)
    },
    async login(username, password) {
      const data = await api.post('/auth/login', { username, password })
      this.setToken(data.token)
      this.user = data.user
      return data.user
    },
    async fetchMe() {
      const data = await api.get('/auth/me')
      this.user = data.user
      return data.user
    },
    logout() {
      api.post('/auth/logout').catch(() => {})
      this.token = ''
      this.user = null
      localStorage.removeItem('crm_token')
    },
  },
})

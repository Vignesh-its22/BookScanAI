import axios from 'axios'

function resolveApiBase() {
  if (import.meta.env.VITE_API_URL) return import.meta.env.VITE_API_URL
  const host = window.location.hostname
  // Support GitHub Codespaces forwarded ports automatically
  if (host.includes('-5173.app.github.dev')) {
    return `https://${host.replace('-5173.app.github.dev', '-8000.app.github.dev')}`
  }
  return `http://${host}:8000`
}

export const API_BASE = resolveApiBase()

const api = axios.create({
  baseURL: API_BASE,
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('bookscan_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && !err.config?.url?.includes('/api/auth/login')) {
      localStorage.removeItem('bookscan_token')
      localStorage.removeItem('bookscan_user')
      window.location.href = '/login'
    }
    return Promise.reject(err)
  }
)

export function getImageUrl(relPath) {
  if (!relPath) return ''
  if (relPath.startsWith('http')) return relPath
  const cleaned = relPath.replace(/^\/+/, '').replace(/^uploads\//, '')
  return `${API_BASE}/uploads/${cleaned}`
}

export function getCopyQrUrl(copyId) {
  return `${API_BASE}/api/copies/${copyId}/qr`
}

export default api

import axios from 'axios'
import { generateQrDataUrl, handleStandaloneRequest } from './standaloneApi'

export function resolveApiBase() {
  const saved = localStorage.getItem('bookscan_api_url')
  if (saved) return saved.replace(/\/+$/, '')
  if (import.meta.env.VITE_API_URL) return import.meta.env.VITE_API_URL.replace(/\/+$/, '')
  const host = window.location.hostname
  if (host.includes('-5173.app.github.dev')) {
    return `https://${host.replace('-5173.app.github.dev', '-8000.app.github.dev')}`
  }
  if (host.endsWith('github.io')) {
    return ''
  }
  return `http://${host}:8000`
}

export function isStandaloneMode() {
  return resolveApiBase() === ''
}

export let API_BASE = resolveApiBase()

const defaultAdapter = axios.getAdapter(axios.defaults.adapter)

const api = axios.create({
  baseURL: API_BASE,
  adapter: async (config) => {
    if (isStandaloneMode()) {
      const result = await handleStandaloneRequest(config)
      return {
        data: result.data,
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }
    }
    return defaultAdapter(config)
  },
})

export function setApiBase(url) {
  const cleaned = (url || '').trim().replace(/\/+$/, '')
  if (cleaned) {
    localStorage.setItem('bookscan_api_url', cleaned)
  } else {
    localStorage.removeItem('bookscan_api_url')
  }
  API_BASE = resolveApiBase()
  api.defaults.baseURL = API_BASE
  return API_BASE
}

api.interceptors.request.use((config) => {
  config.baseURL = resolveApiBase()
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
      window.location.hash = '#/login'
    }
    return Promise.reject(err)
  }
)

export function getImageUrl(relPath) {
  if (!relPath) return ''
  if (relPath.startsWith('http') || relPath.startsWith('data:')) return relPath
  const cleaned = relPath.replace(/^\/+/, '').replace(/^uploads\//, '')
  return `${resolveApiBase()}/uploads/${cleaned}`
}

export function getCopyQrUrl(copyId) {
  return `${resolveApiBase()}/api/copies/${copyId}/qr`
}

export async function resolveCopyQrSrc(copy) {
  if (!copy) return ''
  if (isStandaloneMode()) {
    return generateQrDataUrl(copy.qr_payload || copy.accession_number)
  }
  return getCopyQrUrl(copy.id)
}

export default api

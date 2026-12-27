import { createContext, useContext, useEffect, useState } from 'react'
import api from '../services/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('bookscan_user')
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const token = localStorage.getItem('bookscan_token')
    if (!token) {
      setLoading(false)
      return
    }
    api
      .get('/api/auth/me')
      .then((res) => {
        setUser(res.data)
        localStorage.setItem('bookscan_user', JSON.stringify(res.data))
      })
      .catch(() => {
        localStorage.removeItem('bookscan_token')
        localStorage.removeItem('bookscan_user')
        setUser(null)
      })
      .finally(() => setLoading(false))
  }, [])

  async function login(username, password) {
    const res = await api.post('/api/auth/login', { username, password })
    localStorage.setItem('bookscan_token', res.data.access_token)
    localStorage.setItem('bookscan_user', JSON.stringify(res.data.user))
    setUser(res.data.user)
    return res.data.user
  }

  function logout() {
    localStorage.removeItem('bookscan_token')
    localStorage.removeItem('bookscan_user')
    setUser(null)
  }

  const canEdit = user?.role === 'Administrator' || user?.role === 'Librarian'
  const isAdmin = user?.role === 'Administrator'

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, canEdit, isAdmin }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}

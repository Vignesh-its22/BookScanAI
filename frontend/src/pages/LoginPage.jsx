import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BookOpen, Lock, User as UserIcon, ArrowRight, ShieldCheck, Server } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { resolveApiBase, setApiBase } from '../services/api'

export default function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [apiUrl, setApiUrl] = useState(() => resolveApiBase())
  const [showApiConfig, setShowApiConfig] = useState(() => window.location.hostname.endsWith('github.io'))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    const targetUrl = apiUrl.trim() || resolveApiBase()
    if (!targetUrl) {
      setShowApiConfig(true)
      setError('GitHub Pages hosts only the frontend. Enter your deployed HTTPS FastAPI Backend URL below (e.g. https://bookscan-ai-api.onrender.com) before signing in.')
      return
    }
    setBusy(true)
    try {
      if (apiUrl.trim()) {
        setApiBase(apiUrl.trim())
      }
      await login(username, password)
      navigate('/')
    } catch (err) {
      setError(
        err.response?.data?.detail ||
          `Cannot reach backend API at ${resolveApiBase()}. Verify the FastAPI server is running or update the Backend API URL below.`
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-left">
        <div className="login-brand">
          <span className="brand-icon lg"><BookOpen size={28} /></span>
          <div>
            <h2>BookScan AI</h2>
            <span>Smart College Library Management</span>
          </div>
        </div>
        <h1>Intelligent Book Recognition &amp; Digital Cataloguing</h1>
        <p>
          Scan book covers, title pages, copyright pages, and ISBN barcodes to automatically extract
          bibliographic metadata, generate accession numbers, and maintain a permanent MySQL library catalog.
        </p>
        <div className="login-highlights">
          <div><ShieldCheck size={18} /> Multi-page OpenCV &amp; OCR extraction</div>
          <div><ShieldCheck size={18} /> Unique Book ID &amp; QR accession labels</div>
          <div><ShieldCheck size={18} /> Chronological registration audit &amp; Excel/PDF exports</div>
        </div>
      </div>

      <div className="login-right">
        <form className="login-card" onSubmit={handleSubmit}>
          <h3>Sign in to Library Portal</h3>
          <p className="muted">Enter your institutional credentials to continue.</p>

          {error && <div className="alert alert-danger">{error}</div>}

          <label className="form-field">
            <span>Username</span>
            <div className="input-icon">
              <UserIcon size={16} />
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. admin or librarian"
                autoFocus
              />
            </div>
          </label>

          <label className="form-field">
            <span>Password</span>
            <div className="input-icon">
              <Lock size={16} />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
              />
            </div>
          </label>

          <button className="btn btn-primary btn-full" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign In'} <ArrowRight size={16} />
          </button>

          <div style={{ marginTop: 12, textAlign: 'right' }}>
            <button
              type="button"
              className="link-btn"
              onClick={() => setShowApiConfig((v) => !v)}
              style={{ fontSize: 12 }}
            >
              {showApiConfig ? 'Hide Backend Server Settings' : 'Configure Backend API URL'}
            </button>
          </div>

          {showApiConfig && (
            <label className="form-field" style={{ marginTop: 10 }}>
              <span>Backend API URL (FastAPI + MySQL)</span>
              <div className="input-icon">
                <Server size={15} />
                <input
                  type="url"
                  value={apiUrl}
                  onChange={(e) => setApiUrl(e.target.value)}
                  placeholder="https://your-backend.onrender.com"
                />
              </div>
            </label>
          )}

          <div className="login-hint">
            <b>Default Accounts (First Run):</b>
            <span>Admin: <code>admin</code> / <code>Admin@123</code></span>
            <span>Librarian: <code>librarian</code> / <code>Librarian@123</code></span>
            <span>Viewer: <code>viewer</code> / <code>Viewer@123</code></span>
          </div>
        </form>
      </div>
    </div>
  )
}

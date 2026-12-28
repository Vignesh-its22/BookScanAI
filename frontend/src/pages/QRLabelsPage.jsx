import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { QrCode, Search, Printer } from 'lucide-react'
import api, { resolveCopyQrSrc } from '../services/api'
import QRModal from '../components/QRModal'

function CopyQrThumb({ copy }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    resolveCopyQrSrc(copy).then(setSrc).catch(() => {})
  }, [copy])
  return src ? <img src={src} alt={copy.accession_number} /> : <div style={{ width: 84, height: 84 }} />
}

export default function QRLabelsPage() {
  const navigate = useNavigate()
  const [copies, setCopies] = useState([])
  const [q, setQ] = useState('')
  const [lookupCode, setLookupCode] = useState('')
  const [lookupError, setLookupError] = useState('')
  const [selectedCopy, setSelectedCopy] = useState(null)

  async function loadCopies(search = q) {
    const res = await api.get('/api/copies', { params: { q: search } })
    setCopies(res.data || [])
  }

  useEffect(() => {
    loadCopies('')
  }, [])

  async function handleLookup(e) {
    e.preventDefault()
    setLookupError('')
    if (!lookupCode.trim()) return
    try {
      const res = await api.get('/api/books/lookup-qr', { params: { code: lookupCode.trim() } })
      navigate(`/library/${res.data.id}`)
    } catch (err) {
      setLookupError(err.response?.data?.detail || 'No book matched that QR / Accession code.')
    }
  }

  return (
    <div className="stack-lg">
      <section className="card">
        <div className="card-head">
          <div>
            <h3><QrCode size={18} /> Scan or Lookup QR / Accession Number</h3>
            <p>Enter a scanned QR payload, Accession Number (e.g. ACC-000001), or Book ID (e.g. BK0001)</p>
          </div>
        </div>
        <form className="lookup-row" onSubmit={handleLookup}>
          <input
            value={lookupCode}
            onChange={(e) => setLookupCode(e.target.value)}
            placeholder="Scan QR or type ACC-000001 / BK0001…"
          />
          <button type="submit" className="btn btn-primary">Open Book Record</button>
        </form>
        {lookupError && <div className="alert alert-danger" style={{ marginTop: 12 }}>{lookupError}</div>}
      </section>

      <section className="card">
        <div className="toolbar-row">
          <div className="search-input-wrap" style={{ maxWidth: 420 }}>
            <Search size={16} />
            <input
              value={q}
              onChange={(e) => { setQ(e.target.value); loadCopies(e.target.value) }}
              placeholder="Filter physical copies by title, Book ID, or Accession…"
            />
          </div>
          <button className="btn btn-secondary btn-sm" onClick={() => window.print()}>
            <Printer size={15} /> Print Page
          </button>
        </div>

        <div className="qr-grid">
          {copies.map((c) => (
            <div className="qr-tile" key={c.id}>
              <CopyQrThumb copy={c} />
              <div className="qr-tile-info">
                <b className="code-badge">{c.accession_number}</b>
                <div className="qr-tile-title">{c.book_title}</div>
                <small>{c.book_code} · Copy #{c.copy_number}</small>
                <div className="btn-group" style={{ marginTop: 8 }}>
                  <button className="btn btn-secondary btn-sm" onClick={() => setSelectedCopy(c)}>
                    Print Label
                  </button>
                  <button className="btn btn-secondary btn-sm" onClick={() => navigate(`/library/${c.book_id}`)}>
                    Open
                  </button>
                </div>
              </div>
            </div>
          ))}
          {!copies.length && <p className="muted">No physical copies registered yet.</p>}
        </div>
      </section>

      <QRModal open={!!selectedCopy} copy={selectedCopy} onClose={() => setSelectedCopy(null)} />
    </div>
  )
}

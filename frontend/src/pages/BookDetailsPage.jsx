import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, BookOpen, QrCode, PlusCircle, FileText, History, Image as ImageIcon } from 'lucide-react'
import api, { getImageUrl } from '../services/api'
import { useAuth } from '../hooks/useAuth'
import QRModal from '../components/QRModal'

export default function BookDetailsPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { canEdit } = useAuth()
  const [book, setBook] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [qrCopy, setQrCopy] = useState(null)
  const [issueCopy, setIssueCopy] = useState(null)
  const [borrowerName, setBorrowerName] = useState('')

  async function loadBook() {
    setLoading(true)
    try {
      const res = await api.get(`/api/books/${id}`)
      setBook(res.data)
    } catch (err) {
      setError(err.response?.data?.detail || 'Book not found.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadBook()
  }, [id])

  async function addQuickCopy() {
    try {
      await api.post(`/api/books/${id}/copies`, { copies_count: 1, shelf_location: 'Main Stack' })
      await loadBook()
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to add physical copy.')
    }
  }

  async function handleIssueSubmit(e) {
    e.preventDefault()
    if (!issueCopy) return
    try {
      await api.patch(`/api/copies/${issueCopy.id}/status`, {
        availability_status: 'Issued',
        issued_to: borrowerName,
      })
      setIssueCopy(null)
      setBorrowerName('')
      await loadBook()
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to issue book copy.')
    }
  }

  async function handleReturnCopy(copyId) {
    try {
      await api.patch(`/api/copies/${copyId}/status`, {
        availability_status: 'Available',
        issued_to: '',
      })
      await loadBook()
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to mark copy as available.')
    }
  }

  if (loading) return <div className="card">Loading book details…</div>
  if (error) return <div className="alert alert-danger">{error}</div>
  if (!book) return null

  const metaRows = [
    ['Book ID', book.book_code],
    ['Availability', `${book.availability_status} (${book.available_copies}/${book.copies_count})`],
    ['Subtitle', book.subtitle || 'Not Detected'],
    ['Author', book.author || 'Not Detected'],
    ['Editor', book.editor || 'Not Detected'],
    ['Publisher', book.publisher || 'Not Detected'],
    ['Publication Year', book.publication_year || 'Not Detected'],
    ['Edition', book.edition || 'Not Detected'],
    ['ISBN', book.isbn || 'Not Detected'],
    ['Printed Price', book.price || 'Not Detected'],
    ['Subject', book.subject || 'Not Detected'],
    ['Department', book.department || 'Unassigned'],
    ['Language', book.language || 'English'],
    ['Pages', book.pages || 'Not Detected'],
    ['Country', book.country || 'Not Detected'],
    ['Registered By', book.registered_by_name],
    ['Registered At', book.created_at ? new Date(book.created_at).toLocaleString() : '—'],
  ]

  return (
    <div className="stack-lg">
      <div className="toolbar-row">
        <button className="btn btn-secondary" onClick={() => navigate('/library')}>
          <ArrowLeft size={16} /> Back to Library
        </button>
        {canEdit && (
          <button className="btn btn-primary" onClick={addQuickCopy}>
            <PlusCircle size={16} /> Add Physical Copy
          </button>
        )}
      </div>

      <section className="card book-hero">
        <div className="book-cover-box">
          {book.cover_image_path ? (
            <img src={getImageUrl(book.cover_image_path)} alt={book.title} />
          ) : (
            <div className="cover-placeholder"><BookOpen size={44} /></div>
          )}
        </div>
        <div className="book-hero-info">
          <span className="code-badge">{book.book_code}</span>
          <h2>{book.title}</h2>
          {book.subtitle && <p className="subtitle-text">{book.subtitle}</p>}
          <p className="muted">
            By <b>{book.author || 'Unknown Author'}</b> · {book.publisher || 'Unknown Publisher'}{' '}
            {book.publication_year ? `(${book.publication_year})` : ''}
          </p>
          <div className="meta-grid">
            {metaRows.map(([k, v]) => (
              <div className="meta-cell" key={k}>
                <span>{k}</span>
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          {book.notes && (
            <div className="notes-box">
              <b>Notes:</b> {book.notes}
            </div>
          )}
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <h3><QrCode size={18} /> Physical Copies &amp; Accession Numbers ({book.copies?.length || 0})</h3>
            <p>Each physical copy has a unique accession number and printable QR label</p>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Copy #</th>
                <th>Accession Number</th>
                <th>Shelf Location</th>
                <th>Condition</th>
                <th>Availability</th>
                <th>Taken By</th>
                <th>Registered At</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {(book.copies || []).map((c) => (
                <tr key={c.id}>
                  <td>#{c.copy_number}</td>
                  <td><b className="code-badge">{c.accession_number}</b></td>
                  <td>{c.shelf_location}</td>
                  <td>{c.condition_status}</td>
                  <td>
                    <span className={`pill ${c.availability_status === 'Available' ? 'pill-registered' : 'pill-deleted'}`}>
                      {c.availability_status === 'Available' ? 'Available' : 'Unavailable (Taken)'}
                    </span>
                  </td>
                  <td>{c.issued_to || '—'}</td>
                  <td>{c.created_at ? new Date(c.created_at).toLocaleString() : '—'}</td>
                  <td>
                    <div className="btn-group">
                      {canEdit && c.availability_status === 'Available' && (
                        <button className="btn btn-primary btn-sm" onClick={() => { setIssueCopy(c); setBorrowerName('') }}>
                          Issue / Mark Taken
                        </button>
                      )}
                      {canEdit && c.availability_status !== 'Available' && (
                        <button className="btn btn-success btn-sm" onClick={() => handleReturnCopy(c.id)}>
                          Mark Returned
                        </button>
                      )}
                      <button className="btn btn-secondary btn-sm" onClick={() => setQrCopy(c)}>
                        <QrCode size={14} /> QR
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <h3><ImageIcon size={18} /> Original Scanned Pages ({book.images?.length || 0})</h3>
            <p>Stored securely with per-page OCR confidence</p>
          </div>
        </div>
        {book.images?.length ? (
          <div className="gallery-grid">
            {book.images.map((img) => (
              <div className="gallery-item" key={img.id}>
                <img src={getImageUrl(img.file_path)} alt={img.page_label} />
                <div className="gallery-caption">
                  <b>{img.page_label}</b>
                  {img.ocr_confidence != null && <small>{img.ocr_confidence}% OCR</small>}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">No scanned images stored for this book.</p>
        )}
      </section>

      {book.ocr_text && (
        <section className="card">
          <div className="card-head">
            <div><h3><FileText size={18} /> OCR Extracted Text</h3></div>
          </div>
          <pre className="ocr-pre">{book.ocr_text}</pre>
        </section>
      )}

      <section className="card">
        <div className="card-head">
          <div><h3><History size={18} /> Registration &amp; Audit History</h3></div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Date &amp; Time</th><th>Action</th><th>Copies</th><th>Accession Numbers</th><th>Registered By</th><th>Notes</th></tr>
            </thead>
            <tbody>
              {(book.registration_history || []).map((h) => (
                <tr key={h.id}>
                  <td>{h.registered_at ? new Date(h.registered_at).toLocaleString() : '—'}</td>
                  <td><span className={`pill pill-${h.action_type.toLowerCase()}`}>{h.action_type}</span></td>
                  <td>{h.copies_count}</td>
                  <td>{h.accession_numbers || '—'}</td>
                  <td>{h.registered_by_name}</td>
                  <td>{h.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <QRModal open={!!qrCopy} copy={qrCopy} book={book} onClose={() => setQrCopy(null)} />

      {issueCopy && (
        <div className="modal-backdrop">
          <form className="modal-card modal-sm" onSubmit={handleIssueSubmit}>
            <div className="modal-head">
              <h3>Issue Copy — {issueCopy.accession_number}</h3>
            </div>
            <label className="form-field">
              <span>Borrower Name / Student Roll No. *</span>
              <input
                required
                autoFocus
                value={borrowerName}
                onChange={(e) => setBorrowerName(e.target.value)}
                placeholder="e.g. Rahul Verma (22CS104)"
              />
            </label>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setIssueCopy(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Confirm Issue (Mark Unavailable)</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

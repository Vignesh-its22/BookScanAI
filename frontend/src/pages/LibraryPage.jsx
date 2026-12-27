import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Search, RefreshCw, Eye, Edit3, Trash2, Image as ImageIcon,
  History, PlusCircle, ChevronLeft, ChevronRight, X, Save, BookCheck
} from 'lucide-react'
import api, { getImageUrl } from '../services/api'
import { useAuth } from '../hooks/useAuth'
import ConfirmModal from '../components/ConfirmModal'

export default function LibraryPage() {
  const { canEdit } = useAuth()
  const navigate = useNavigate()

  const [books, setBooks] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [filters, setFilters] = useState({ departments: [], publishers: [], years: [] })

  const [q, setQ] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [publicationYear, setPublicationYear] = useState('')
  const [publisher, setPublisher] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [sortBy, setSortBy] = useState('created_at')
  const [sortDir, setSortDir] = useState('desc')

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [copyTarget, setCopyTarget] = useState(null)
  const [copyCount, setCopyCount] = useState(1)
  const [copyShelf, setCopyShelf] = useState('Main Stack')

  const [editTarget, setEditTarget] = useState(null)
  const [editForm, setEditForm] = useState({})
  const [imagesModalBook, setImagesModalBook] = useState(null)
  const [historyModalBook, setHistoryModalBook] = useState(null)
  const [circulationBook, setCirculationBook] = useState(null)
  const [borrowerInput, setBorrowerInput] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    api.get('/api/books/filters').then((r) => setFilters(r.data)).catch(() => {})
  }, [])

  async function loadBooks(targetPage = page) {
    setLoading(true)
    try {
      const res = await api.get('/api/books', {
        params: {
          q,
          department_id: departmentId || undefined,
          publication_year: publicationYear || undefined,
          publisher: publisher || undefined,
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
          sort_by: sortBy,
          sort_dir: sortDir,
          page: targetPage,
          page_size: 12,
        },
      })
      setBooks(res.data.items || [])
      setTotal(res.data.total || 0)
      setPage(res.data.page || 1)
      setTotalPages(res.data.total_pages || 1)
    } catch {
      setNotice('Could not load library records.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadBooks(1)
  }, [q, departmentId, publicationYear, publisher, dateFrom, dateTo, sortBy, sortDir])

  function toggleSort(col) {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortBy(col)
      setSortDir('asc')
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return
    try {
      await api.delete(`/api/books/${deleteTarget.id}`)
      setNotice(`Removed ${deleteTarget.book_code} from active catalog.`)
      setDeleteTarget(null)
      loadBooks(page)
    } catch (err) {
      setNotice(err.response?.data?.detail || 'Delete failed.')
    }
  }

  async function handleAddCopy(e) {
    e.preventDefault()
    if (!copyTarget) return
    try {
      const res = await api.post(`/api/books/${copyTarget.id}/copies`, {
        copies_count: Number(copyCount) || 1,
        shelf_location: copyShelf,
      })
      setNotice(`${res.data.message} (${res.data.accession_numbers.join(', ')})`)
      setCopyTarget(null)
      loadBooks(page)
    } catch (err) {
      setNotice(err.response?.data?.detail || 'Could not add copy.')
    }
  }

  async function openBookModal(bookId, type) {
    try {
      const res = await api.get(`/api/books/${bookId}`)
      if (type === 'images') setImagesModalBook(res.data)
      if (type === 'history') setHistoryModalBook(res.data)
      if (type === 'edit') {
        setEditTarget(res.data)
        setEditForm({
          title: res.data.title || '',
          author: res.data.author || '',
          publisher: res.data.publisher || '',
          publication_year: res.data.publication_year || '',
          edition: res.data.edition || '',
          isbn: res.data.isbn || '',
          price: res.data.price || '',
          subject: res.data.subject || '',
          department: res.data.department || '',
        })
      }
    } catch {
      setNotice('Could not load book details.')
    }
  }

  async function handleSaveEdit(e) {
    e.preventDefault()
    if (!editTarget) return
    try {
      await api.put(`/api/books/${editTarget.id}`, editForm)
      setNotice(`Updated ${editTarget.book_code}.`)
      setEditTarget(null)
      loadBooks(page)
    } catch (err) {
      setNotice(err.response?.data?.detail || 'Update failed.')
    }
  }

  async function handleCopyCirculation(copyId, nextStatus) {
    if (nextStatus === 'Issued' && !borrowerInput.trim()) {
      setNotice('Please enter borrower name / ID before issuing.')
      return
    }
    try {
      const res = await api.patch(`/api/copies/${copyId}/status`, {
        availability_status: nextStatus,
        issued_to: nextStatus === 'Issued' ? borrowerInput.trim() : '',
      })
      setCirculationBook(res.data.book)
      setBorrowerInput('')
      setNotice(res.data.message)
      loadBooks(page)
    } catch (err) {
      setNotice(err.response?.data?.detail || 'Could not update availability.')
    }
  }

  return (
    <div className="stack-lg">
      {notice && (
        <div className="alert alert-info">
          <span>{notice}</span>
          <button className="icon-btn" onClick={() => setNotice('')}><X size={16} /></button>
        </div>
      )}

      <section className="card">
        <div className="filter-bar">
          <div className="search-input-wrap">
            <Search size={17} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search title, author, ISBN, publisher, Book ID, or accession number…"
            />
          </div>

          <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
            <option value="">All Departments</option>
            {filters.departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>

          <select value={publicationYear} onChange={(e) => setPublicationYear(e.target.value)}>
            <option value="">All Years</option>
            {filters.years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>

          <select value={publisher} onChange={(e) => setPublisher(e.target.value)}>
            <option value="">All Publishers</option>
            {filters.publishers.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>

          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} title="Registered From" />
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} title="Registered To" />

          <button className="btn btn-secondary btn-sm" onClick={() => {
            setQ(''); setDepartmentId(''); setPublicationYear(''); setPublisher(''); setDateFrom(''); setDateTo('')
          }}>
            Reset
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => loadBooks(page)}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
          </button>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>S.No.</th>
                <th className="sortable" onClick={() => toggleSort('book_code')}>Book ID</th>
                <th className="sortable" onClick={() => toggleSort('title')}>Book Title</th>
                <th className="sortable" onClick={() => toggleSort('author')}>Author</th>
                <th className="sortable" onClick={() => toggleSort('publisher')}>Publisher</th>
                <th className="sortable" onClick={() => toggleSort('publication_year')}>Year</th>
                <th>Edition</th>
                <th>ISBN</th>
                <th>Copies</th>
                <th>Availability</th>
                <th className="sortable" onClick={() => toggleSort('created_at')}>Reg. Date</th>
                <th>Reg. Time</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {books.map((b, idx) => {
                const dt = b.created_at ? new Date(b.created_at) : null
                const isAvail = b.availability_status === 'Available'
                return (
                  <tr key={b.id}>
                    <td>{(page - 1) * 12 + idx + 1}</td>
                    <td><b className="code-badge">{b.book_code}</b></td>
                    <td>
                      <button className="link-btn" onClick={() => navigate(`/library/${b.id}`)}>
                        {b.title}
                      </button>
                    </td>
                    <td>{b.author || '—'}</td>
                    <td>{b.publisher || '—'}</td>
                    <td>{b.publication_year || '—'}</td>
                    <td>{b.edition || '—'}</td>
                    <td><code>{b.isbn || '—'}</code></td>
                    <td><span className="pill pill-info">{b.copies_count}</span></td>
                    <td>
                      <span className={`pill ${isAvail ? 'pill-registered' : 'pill-deleted'}`}>
                        {isAvail ? `Available (${b.available_copies}/${b.copies_count})` : 'Unavailable'}
                      </span>
                    </td>
                    <td>{dt ? dt.toLocaleDateString() : '—'}</td>
                    <td>{dt ? dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}</td>
                    <td>
                      <div className="row-actions">
                        <button className="icon-btn" title="View Details" onClick={() => navigate(`/library/${b.id}`)}><Eye size={15} /></button>
                        {canEdit && (
                          <button className="icon-btn" title="Issue / Return Copy" onClick={() => { setCirculationBook(b); setBorrowerInput('') }}><BookCheck size={15} /></button>
                        )}
                        <button className="icon-btn" title="View Scanned Images" onClick={() => openBookModal(b.id, 'images')}><ImageIcon size={15} /></button>
                        <button className="icon-btn" title="View Registration History" onClick={() => openBookModal(b.id, 'history')}><History size={15} /></button>
                        {canEdit && (
                          <>
                            <button className="icon-btn" title="Add Physical Copy" onClick={() => { setCopyTarget(b); setCopyCount(1) }}><PlusCircle size={15} /></button>
                            <button className="icon-btn" title="Edit" onClick={() => openBookModal(b.id, 'edit')}><Edit3 size={15} /></button>
                            <button className="icon-btn danger" title="Delete" onClick={() => setDeleteTarget(b)}><Trash2 size={15} /></button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
              {!books.length && (
                <tr>
                  <td colSpan="13" className="empty-cell">
                    {loading ? 'Loading library records…' : 'No matching book records found.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="pagination-row">
          <span className="muted">Showing {books.length} of {total} book(s)</span>
          <div className="btn-group">
            <button className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => loadBooks(page - 1)}>
              <ChevronLeft size={15} /> Prev
            </button>
            <span className="page-indicator">Page {page} of {totalPages}</span>
            <button className="btn btn-secondary btn-sm" disabled={page >= totalPages} onClick={() => loadBooks(page + 1)}>
              Next <ChevronRight size={15} />
            </button>
          </div>
        </div>
      </section>

      <ConfirmModal
        open={!!deleteTarget}
        title="Confirm Book Removal"
        message={`Remove "${deleteTarget?.title}" (${deleteTarget?.book_code}) from the active library catalog? Registration history is preserved for audit.`}
        confirmLabel="Remove Book"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {copyTarget && (
        <div className="modal-backdrop">
          <form className="modal-card modal-sm" onSubmit={handleAddCopy}>
            <div className="modal-head">
              <h3>Add Physical Copy — {copyTarget.book_code}</h3>
              <button type="button" className="icon-btn" onClick={() => setCopyTarget(null)}><X size={18} /></button>
            </div>
            <label className="form-field">
              <span>Number of New Copies</span>
              <input type="number" min={1} max={100} value={copyCount} onChange={(e) => setCopyCount(e.target.value)} required />
            </label>
            <label className="form-field">
              <span>Shelf Location</span>
              <input value={copyShelf} onChange={(e) => setCopyShelf(e.target.value)} />
            </label>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setCopyTarget(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Generate Accession &amp; Save</button>
            </div>
          </form>
        </div>
      )}

      {editTarget && (
        <div className="modal-backdrop">
          <form className="modal-card modal-md" onSubmit={handleSaveEdit}>
            <div className="modal-head">
              <h3>Edit Book — {editTarget.book_code}</h3>
              <button type="button" className="icon-btn" onClick={() => setEditTarget(null)}><X size={18} /></button>
            </div>
            <div className="form-grid-2">
              {Object.entries(editForm).map(([k, v]) => (
                <label className="form-field" key={k}>
                  <span>{k.replace('_', ' ').toUpperCase()}</span>
                  <input value={v} onChange={(e) => setEditForm((p) => ({ ...p, [k]: e.target.value }))} required={k === 'title'} />
                </label>
              ))}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setEditTarget(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary"><Save size={15} /> Save Changes</button>
            </div>
          </form>
        </div>
      )}

      {imagesModalBook && (
        <div className="modal-backdrop">
          <div className="modal-card modal-md">
            <div className="modal-head">
              <h3>Scanned Images — {imagesModalBook.book_code}</h3>
              <button className="icon-btn" onClick={() => setImagesModalBook(null)}><X size={18} /></button>
            </div>
            {imagesModalBook.images?.length ? (
              <div className="gallery-grid">
                {imagesModalBook.images.map((img) => (
                  <div className="gallery-item" key={img.id}>
                    <img src={getImageUrl(img.file_path)} alt={img.page_label} />
                    <span>{img.page_label}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">No scanned images attached to this record.</p>
            )}
          </div>
        </div>
      )}

      {historyModalBook && (
        <div className="modal-backdrop">
          <div className="modal-card modal-md">
            <div className="modal-head">
              <h3>Registration History — {historyModalBook.book_code}</h3>
              <button className="icon-btn" onClick={() => setHistoryModalBook(null)}><X size={18} /></button>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Date &amp; Time</th><th>Action</th><th>Copies</th><th>Accessions</th><th>By</th></tr></thead>
                <tbody>
                  {(historyModalBook.registration_history || []).map((h) => (
                    <tr key={h.id}>
                      <td>{new Date(h.registered_at).toLocaleString()}</td>
                      <td>{h.action_type}</td>
                      <td>{h.copies_count}</td>
                      <td>{h.accession_numbers || '—'}</td>
                      <td>{h.registered_by_name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {circulationBook && (
        <div className="modal-backdrop">
          <div className="modal-card modal-md">
            <div className="modal-head">
              <h3>Book Availability &amp; Issue — {circulationBook.book_code}</h3>
              <button className="icon-btn" onClick={() => setCirculationBook(null)}><X size={18} /></button>
            </div>
            <p className="muted" style={{ marginBottom: 12 }}>
              <b>{circulationBook.title}</b> · Current Status:{' '}
              <span className={`pill ${circulationBook.availability_status === 'Available' ? 'pill-registered' : 'pill-deleted'}`}>
                {circulationBook.availability_status}
              </span>
            </p>
            <label className="form-field">
              <span>Borrower Name / Roll No. (required when marking a copy Taken/Issued)</span>
              <input
                value={borrowerInput}
                onChange={(e) => setBorrowerInput(e.target.value)}
                placeholder="e.g. Priya S. (22CSE045)"
              />
            </label>
            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table>
                <thead><tr><th>Accession No.</th><th>Status</th><th>Taken By</th><th>Action</th></tr></thead>
                <tbody>
                  {(circulationBook.copies || []).map((c) => (
                    <tr key={c.id}>
                      <td><b className="code-badge">{c.accession_number}</b></td>
                      <td>
                        <span className={`pill ${c.availability_status === 'Available' ? 'pill-registered' : 'pill-deleted'}`}>
                          {c.availability_status === 'Available' ? 'Available' : 'Unavailable (Taken)'}
                        </span>
                      </td>
                      <td>{c.issued_to || '—'}</td>
                      <td>
                        {c.availability_status === 'Available' ? (
                          <button className="btn btn-primary btn-sm" onClick={() => handleCopyCirculation(c.id, 'Issued')}>
                            Mark Taken (Unavailable)
                          </button>
                        ) : (
                          <button className="btn btn-success btn-sm" onClick={() => handleCopyCirculation(c.id, 'Available')}>
                            Mark Returned (Available)
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Upload, Camera, ScanLine, RefreshCw, ArrowUp, ArrowDown, Trash2,
  CheckCircle2, AlertTriangle, Save, X, Edit3, Plus, ShieldCheck, BookOpen
} from 'lucide-react'
import api, { getImageUrl } from '../services/api'

const PAGE_LABELS = ['Front Cover', 'Back Cover', 'Title Page', 'Copyright Page', 'ISBN Page', 'Other']

const EMPTY_FORM = {
  title: '',
  subtitle: '',
  author: '',
  editor: '',
  publisher: '',
  publication_year: '',
  edition: '',
  isbn: '',
  price: '',
  subject: '',
  department: '',
  language: 'English',
  pages: '',
  country: '',
  copies_count: 1,
  shelf_location: 'Main Stack',
  notes: '',
}

const FIELD_DEFS = [
  ['title', 'Book Title', true],
  ['subtitle', 'Subtitle', false],
  ['author', 'Author Name', false],
  ['editor', 'Editor', false],
  ['publisher', 'Publisher', false],
  ['publication_year', 'Publication Year', false],
  ['edition', 'Edition', false],
  ['isbn', 'ISBN', false],
  ['price', 'Printed Price', false],
  ['subject', 'Subject', false],
  ['department', 'Department', false],
  ['language', 'Language', false],
  ['pages', 'Pages', false],
  ['country', 'Country', false],
]

export default function ScannerPage() {
  const navigate = useNavigate()
  const fileInputRef = useRef(null)
  const addMoreInputRef = useRef(null)
  const videoRef = useRef(null)
  const streamRef = useRef(null)

  const [pages, setPages] = useState([]) // { id, file, previewUrl, label, ocrResult? }
  const [cameraOpen, setCameraOpen] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [saving, setSaving] = useState(false)
  const [scanProgress, setScanProgress] = useState('')
  const [scanResult, setScanResult] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [provenanceMap, setProvenanceMap] = useState({})
  const [isEditing, setIsEditing] = useState(true)
  const [verified, setVerified] = useState(false)
  const [departments, setDepartments] = useState([])
  const [notice, setNotice] = useState({ type: '', text: '' })

  useEffect(() => {
    api.get('/api/books/filters').then((res) => setDepartments(res.data.departments || [])).catch(() => {})
    return () => stopCamera()
  }, [])

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    setCameraOpen(false)
  }

  async function startCamera() {
    setNotice({ type: '', text: '' })
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      })
      streamRef.current = stream
      setCameraOpen(true)
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream
        }
      }, 100)
    } catch {
      setNotice({ type: 'danger', text: 'Camera access denied or unavailable on this device. Please upload image files instead.' })
    }
  }

  function capturePhoto() {
    if (!videoRef.current) return
    const video = videoRef.current
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth || 1280
    canvas.height = video.videoHeight || 720
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob((blob) => {
      if (!blob) return
      const file = new File([blob], `camera_${Date.now()}.jpg`, { type: 'image/jpeg' })
      addFiles([file])
      stopCamera()
    }, 'image/jpeg', 0.92)
  }

  function addFiles(fileList) {
    const incoming = Array.from(fileList || []).map((file, idx) => ({
      id: `${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
      file,
      previewUrl: URL.createObjectURL(file),
      label: inferDefaultLabel(pages.length + idx, file.name),
      ocrResult: null,
    }))
    setPages((prev) => [...prev, ...incoming])
    setNotice({ type: '', text: '' })
  }

  function inferDefaultLabel(index, name = '') {
    const low = name.toLowerCase()
    if (low.includes('front') || low.includes('cover')) return 'Front Cover'
    if (low.includes('back')) return 'Back Cover'
    if (low.includes('title')) return 'Title Page'
    if (low.includes('copy')) return 'Copyright Page'
    if (low.includes('isbn')) return 'ISBN Page'
    return PAGE_LABELS[Math.min(index, PAGE_LABELS.length - 1)]
  }

  function updateLabel(id, label) {
    setPages((prev) => prev.map((p) => (p.id === id ? { ...p, label } : p)))
  }

  function movePage(index, dir) {
    const target = index + dir
    if (target < 0 || target >= pages.length) return
    setPages((prev) => {
      const next = [...prev]
      const [item] = next.splice(index, 1)
      next.splice(target, 0, item)
      return next
    })
  }

  function removePage(id) {
    setPages((prev) => prev.filter((p) => p.id !== id))
  }

  async function handleScan() {
    if (!pages.length) {
      setNotice({ type: 'danger', text: 'Upload or capture at least one book image first.' })
      return
    }
    setScanning(true)
    setVerified(false)
    setScanProgress('Validating and preprocessing images with OpenCV…')
    setNotice({ type: '', text: '' })

    try {
      const fd = new FormData()
      pages.forEach((p) => {
        fd.append('files', p.file)
        fd.append('page_labels', p.label)
      })
      setScanProgress(`Running OCR on ${pages.length} page(s) and extracting metadata…`)
      const res = await api.post('/api/scan', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      const data = res.data
      setScanResult(data)

      // Map per-page OCR results back to preview items
      setPages((prev) =>
        prev.map((p, idx) => ({
          ...p,
          ocrResult: data.images?.[idx] || null,
        }))
      )

      const extracted = data.fields || {}
      setForm((prev) => ({
        ...prev,
        ...Object.fromEntries(
          Object.keys(EMPTY_FORM)
            .filter((k) => k in extracted)
            .map((k) => [k, extracted[k] || ''])
        ),
      }))

      const pMap = {}
      ;(data.provenance || []).forEach((item) => {
        pMap[item.field_name] = item
      })
      setProvenanceMap(pMap)
      setIsEditing(true)

      if (data.ocr_status === 'failed') {
        setNotice({
          type: 'danger',
          text: 'OCR failed to extract text from the uploaded images. You can still enter book details manually or rescan clearer images.',
        })
      } else if (data.ocr_status === 'partial') {
        setNotice({
          type: 'warning',
          text: `OCR completed partially (${data.image_count} pages). Some pages failed; please verify all fields.`,
        })
      } else {
        setNotice({
          type: 'success',
          text: `OCR completed via ${data.ocr_engine} for ${data.image_count} image(s).${data.open_library_enriched ? ' Enriched with Open Library ISBN data.' : ''} Review and verify details before saving.`,
        })
      }
    } catch (err) {
      setNotice({
        type: 'danger',
        text: err.response?.data?.detail || 'Scanning failed. Please check the backend server.',
      })
    } finally {
      setScanning(false)
      setScanProgress('')
    }
  }

  async function handleRescanSingle(pageItem) {
    if (!pageItem.ocrResult?.file_path) {
      await handleScan()
      return
    }
    setScanning(true)
    setScanProgress(`Rescanning ${pageItem.label}…`)
    try {
      const fd = new FormData()
      fd.append('file_path', pageItem.ocrResult.file_path)
      fd.append('page_label', pageItem.label)
      const res = await api.post('/api/scan/rescan', fd)
      setPages((prev) =>
        prev.map((p) =>
          p.id === pageItem.id ? { ...p, ocrResult: { ...p.ocrResult, ...res.data } } : p
        )
      )
      setNotice({
        type: res.data.ocr_status === 'success' ? 'success' : 'danger',
        text:
          res.data.ocr_status === 'success'
            ? `Rescanned ${pageItem.label} (${res.data.ocr_confidence}% confidence).`
            : `Rescan failed: ${res.data.error}`,
      })
    } catch (err) {
      setNotice({ type: 'danger', text: err.response?.data?.detail || 'Rescan failed.' })
    } finally {
      setScanning(false)
      setScanProgress('')
    }
  }

  async function handleAddCopyToDuplicate() {
    const dupId = scanResult?.duplicate_alert?.existing_book_id
    if (!dupId) return
    setSaving(true)
    try {
      const res = await api.post(`/api/books/${dupId}/copies`, {
        copies_count: Number(form.copies_count) || 1,
        shelf_location: form.shelf_location || 'Main Stack',
        condition_status: 'New',
        notes: 'Added via Smart Scanner duplicate detection',
      })
      setNotice({
        type: 'success',
        text: `${res.data.message} Accession: ${res.data.accession_numbers.join(', ')}`,
      })
      setTimeout(() => navigate(`/library/${dupId}`), 900)
    } catch (err) {
      setNotice({ type: 'danger', text: err.response?.data?.detail || 'Could not add physical copy.' })
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveBook(e) {
    e.preventDefault()
    if (!form.title.trim()) {
      setNotice({ type: 'danger', text: 'Book Title is required before saving.' })
      return
    }
    setSaving(true)
    setNotice({ type: '', text: '' })
    try {
      const imagesPayload = pages
        .filter((p) => p.ocrResult?.file_path)
        .map((p, idx) => ({
          file_path: p.ocrResult.file_path,
          original_filename: p.file.name,
          page_label: p.label,
          sort_order: idx,
          ocr_text: p.ocrResult.ocr_text || '',
          ocr_confidence: p.ocrResult.ocr_confidence ?? null,
          ocr_status: p.ocrResult.ocr_status || 'success',
        }))

      const provenancePayload = Object.keys(provenanceMap).map((k) => ({
        field_name: k,
        field_value: String(form[k] ?? ''),
        confidence: provenanceMap[k]?.confidence ?? null,
        source_page: provenanceMap[k]?.source_page || 'Manual',
        extraction_source:
          form[k] === provenanceMap[k]?.field_value
            ? provenanceMap[k]?.extraction_source || 'OCR'
            : 'Manual',
      }))

      const res = await api.post('/api/books', {
        ...form,
        copies_count: Number(form.copies_count) || 1,
        scan_session_uuid: scanResult?.scan_session_uuid || '',
        ocr_text: scanResult?.raw_text || '',
        images: imagesPayload,
        metadata_provenance: provenancePayload,
      })

      setNotice({
        type: 'success',
        text: `Book registered! Book ID: ${res.data.book_code} · Accession: ${res.data.accession_numbers.join(', ')}`,
      })
      setTimeout(() => navigate(`/library/${res.data.id}`), 900)
    } catch (err) {
      setNotice({ type: 'danger', text: err.response?.data?.detail || 'Failed to save book record.' })
    } finally {
      setSaving(false)
    }
  }

  function handleCancel() {
    setPages([])
    setScanResult(null)
    setForm(EMPTY_FORM)
    setProvenanceMap({})
    setVerified(false)
    setIsEditing(true)
    setNotice({ type: '', text: '' })
  }

  return (
    <div className="stack-lg">
      {notice.text && (
        <div className={`alert alert-${notice.type || 'info'}`}>
          <span>{notice.text}</span>
          <button className="icon-btn" onClick={() => setNotice({ type: '', text: '' })}><X size={16} /></button>
        </div>
      )}

      {scanResult?.duplicate_alert?.detected && (
        <div className="duplicate-banner">
          <div className="dup-info">
            <AlertTriangle size={20} />
            <div>
              <b>Duplicate Book Detected: {scanResult.duplicate_alert.existing_book_code}</b>
              <p>
                “{scanResult.duplicate_alert.existing_title}” already exists in the library with{' '}
                {scanResult.duplicate_alert.existing_copies_count} physical copy/copies.
              </p>
            </div>
          </div>
          <div className="btn-group">
            <button className="btn btn-secondary btn-sm" onClick={() => navigate(`/library/${scanResult.duplicate_alert.existing_book_id}`)}>
              View Existing
            </button>
            <button className="btn btn-primary btn-sm" onClick={handleAddCopyToDuplicate} disabled={saving}>
              <Plus size={15} /> Add as New Physical Copy
            </button>
          </div>
        </div>
      )}

      <div className="scanner-grid">
        {/* LEFT PANEL: IMAGE UPLOAD, CAMERA, ORDERING & OCR TRIGGER */}
        <section className="card">
          <div className="card-head">
            <div>
              <h3><ScanLine size={18} /> Step 1 · Upload &amp; Label Book Pages</h3>
              <p>Front cover, back cover, title page, copyright page &amp; ISBN page</p>
            </div>
            <span className="step-pill">MULTI-PAGE OCR</span>
          </div>

          <div
            className="dropzone"
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              addFiles(e.dataTransfer.files)
            }}
          >
            <Upload size={28} />
            <b>Drop book images here or click to browse</b>
            <span>Supports JPG, PNG, WEBP, TIFF, BMP · Max 12 MB per image</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => addFiles(e.target.files)}
            />
          </div>

          <div className="scanner-actions-row">
            <button type="button" className="btn btn-secondary" onClick={startCamera}>
              <Camera size={16} /> Capture via Camera
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => addMoreInputRef.current?.click()}>
              <Plus size={16} /> Add More Pages
            </button>
            <input
              ref={addMoreInputRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => addFiles(e.target.files)}
            />
          </div>

          {cameraOpen && (
            <div className="camera-box">
              <video ref={videoRef} autoPlay playsInline className="camera-video" />
              <div className="btn-group">
                <button type="button" className="btn btn-primary" onClick={capturePhoto}>
                  <Camera size={15} /> Capture Page
                </button>
                <button type="button" className="btn btn-secondary" onClick={stopCamera}>
                  Close Camera
                </button>
              </div>
            </div>
          )}

          {pages.length > 0 && (
            <div className="page-preview-list">
              {pages.map((p, idx) => (
                <div className="page-preview-item" key={p.id}>
                  <img
                    src={p.ocrResult?.file_path ? getImageUrl(p.ocrResult.file_path) : p.previewUrl}
                    alt={p.label}
                    className="page-thumb"
                  />
                  <div className="page-meta">
                    <div className="page-name">{p.file.name}</div>
                    <select
                      value={p.label}
                      onChange={(e) => updateLabel(p.id, e.target.value)}
                      className="page-label-select"
                    >
                      {PAGE_LABELS.map((lbl) => (
                        <option key={lbl} value={lbl}>{lbl}</option>
                      ))}
                    </select>
                    {p.ocrResult && (
                      <div className="ocr-mini-status">
                        {p.ocrResult.ocr_status === 'success' ? (
                          <span className="badge-ok">OCR {p.ocrResult.ocr_confidence}%</span>
                        ) : (
                          <span className="badge-fail">OCR Failed</span>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="page-controls">
                    <button type="button" className="icon-btn" title="Move up" onClick={() => movePage(idx, -1)} disabled={idx === 0}>
                      <ArrowUp size={14} />
                    </button>
                    <button type="button" className="icon-btn" title="Move down" onClick={() => movePage(idx, 1)} disabled={idx === pages.length - 1}>
                      <ArrowDown size={14} />
                    </button>
                    {p.ocrResult && (
                      <button type="button" className="icon-btn" title="Rescan Image" onClick={() => handleRescanSingle(p)}>
                        <RefreshCw size={14} />
                      </button>
                    )}
                    <button type="button" className="icon-btn danger" title="Remove" onClick={() => removePage(p.id)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            className="btn btn-primary btn-full btn-lg"
            disabled={scanning || !pages.length}
            onClick={handleScan}
          >
            {scanning ? <RefreshCw size={18} className="spin" /> : <ScanLine size={18} />}
            {scanning ? 'PROCESSING IMAGES…' : 'SCAN AND EXTRACT BOOK INFORMATION'}
          </button>

          {scanProgress && <div className="progress-note">{scanProgress}</div>}

          {scanResult?.raw_text && (
            <details className="ocr-details">
              <summary>View Combined OCR Extracted Text ({scanResult.image_count} pages)</summary>
              <pre>{scanResult.raw_text}</pre>
            </details>
          )}
        </section>

        {/* RIGHT PANEL: METADATA VERIFICATION & REGISTRATION FORM */}
        <section className="card">
          <div className="card-head">
            <div>
              <h3><BookOpen size={18} /> Step 2 · Verify &amp; Register Book</h3>
              <p>Review OCR confidence, correct any missing fields, and save to MySQL</p>
            </div>
            <div className="btn-group">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setIsEditing((v) => !v)}>
                <Edit3 size={14} /> {isEditing ? 'Lock Preview' : 'Edit Information'}
              </button>
              <button
                type="button"
                className={`btn btn-sm ${verified ? 'btn-success' : 'btn-secondary'}`}
                onClick={() => setVerified(true)}
              >
                <ShieldCheck size={14} /> {verified ? 'Verified' : 'Verify Details'}
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveBook}>
            <div className="form-grid-2">
              {FIELD_DEFS.map(([key, label, req]) => {
                const prov = provenanceMap[key]
                const notDetected = scanResult && !form[key]
                return (
                  <label className="form-field" key={key}>
                    <div className="field-label-row">
                      <span>{label}{req ? ' *' : ''}</span>
                      {prov && prov.confidence > 0 ? (
                        <span className="conf-pill" title={`Source: ${prov.source_page}`}>
                          {prov.confidence}% · {prov.source_page}
                        </span>
                      ) : notDetected ? (
                        <span className="not-detected-pill">Not Detected</span>
                      ) : null}
                    </div>
                    {key === 'department' ? (
                      <input
                        list="dept-options"
                        value={form[key]}
                        disabled={!isEditing}
                        onChange={(e) => setForm((p) => ({ ...p, [key]: e.target.value }))}
                        placeholder={notDetected ? 'Not Detected — enter department' : `Enter ${label.toLowerCase()}`}
                      />
                    ) : (
                      <input
                        required={req}
                        value={form[key]}
                        disabled={!isEditing}
                        onChange={(e) => setForm((p) => ({ ...p, [key]: e.target.value }))}
                        placeholder={notDetected ? 'Not Detected' : `Enter ${label.toLowerCase()}`}
                      />
                    )}
                  </label>
                )
              })}

              <datalist id="dept-options">
                {departments.map((d) => (
                  <option key={d.id} value={d.name} />
                ))}
              </datalist>

              <label className="form-field">
                <span>Number of Physical Copies *</span>
                <input
                  type="number"
                  min={1}
                  max={500}
                  required
                  disabled={!isEditing}
                  value={form.copies_count}
                  onChange={(e) => setForm((p) => ({ ...p, copies_count: e.target.value }))}
                />
              </label>

              <label className="form-field">
                <span>Shelf Location</span>
                <input
                  disabled={!isEditing}
                  value={form.shelf_location}
                  onChange={(e) => setForm((p) => ({ ...p, shelf_location: e.target.value }))}
                  placeholder="e.g. Rack A-12"
                />
              </label>
            </div>

            <label className="form-field">
              <span>Library Remarks / Notes</span>
              <textarea
                rows={2}
                disabled={!isEditing}
                value={form.notes}
                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                placeholder="Condition notes, donor info, or cataloguing remarks"
              />
            </label>

            <div className="form-footer-actions">
              <button type="button" className="btn btn-secondary" onClick={handleCancel} disabled={saving}>
                Cancel
              </button>
              <div className="btn-group">
                {pages.length > 0 && (
                  <button type="button" className="btn btn-secondary" onClick={handleScan} disabled={scanning}>
                    <RefreshCw size={15} /> Rescan Image
                  </button>
                )}
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <RefreshCw size={16} className="spin" /> : <Save size={16} />}
                  {saving ? 'Saving to MySQL…' : 'Save Book'}
                </button>
              </div>
            </div>
          </form>
        </section>
      </div>
    </div>
  )
}

import QRCode from 'qrcode'
import {
  cleanIsbn,
  extractMetadataInBrowser,
  fileToPreprocessedDataUrl,
  runBrowserOcr,
} from './browserOcr'

const STORE_KEY = 'bookscan_ai_browser_db_v1'

const DEFAULT_DEPARTMENTS = [
  { id: 1, name: 'Computer Science & Engineering', code: 'CSE' },
  { id: 2, name: 'Electronics & Communication', code: 'ECE' },
  { id: 3, name: 'Mechanical Engineering', code: 'MECH' },
  { id: 4, name: 'Civil Engineering', code: 'CIVIL' },
  { id: 5, name: 'Mathematics', code: 'MATH' },
  { id: 6, name: 'Physics', code: 'PHY' },
  { id: 7, name: 'Chemistry', code: 'CHEM' },
  { id: 8, name: 'Management & Commerce', code: 'MGMT' },
  { id: 9, name: 'Humanities & Social Sciences', code: 'HSS' },
]

const DEFAULT_USERS = [
  { id: 1, username: 'admin', full_name: 'Library Administrator', email: 'admin@college.edu', password: 'Admin@123', role: 'Administrator', is_active: 1, created_at: new Date().toISOString() },
  { id: 2, username: 'librarian', full_name: 'Chief Librarian', email: 'librarian@college.edu', password: 'Librarian@123', role: 'Librarian', is_active: 1, created_at: new Date().toISOString() },
  { id: 3, username: 'viewer', full_name: 'Faculty Viewer', email: 'viewer@college.edu', password: 'Viewer@123', role: 'Viewer', is_active: 1, created_at: new Date().toISOString() },
]

function loadDb() {
  try {
    const raw = localStorage.getItem(STORE_KEY)
    if (raw) return JSON.parse(raw)
  } catch {
    // ignore parse errors
  }
  const initial = {
    users: DEFAULT_USERS,
    departments: DEFAULT_DEPARTMENTS,
    books: [],
    history: [],
    scanSessions: [],
    nextBookId: 1,
    nextCopyId: 1,
    nextImageId: 1,
    nextHistoryId: 1,
    nextUserId: 4,
    nextDeptId: 10,
  }
  saveDb(initial)
  return initial
}

function saveDb(db) {
  localStorage.setItem(STORE_KEY, JSON.stringify(db))
}

function httpError(status, detail) {
  const err = new Error(detail)
  err.response = { status, data: { detail } }
  return err
}

function getAuthUser(db, config) {
  const auth = config.headers?.Authorization || config.headers?.authorization || ''
  const token = auth.replace(/^Bearer\s+/i, '').trim()
  if (!token.startsWith('browser-token:')) throw httpError(401, 'Authentication required.')
  const userId = Number(token.split(':')[1])
  const user = db.users.find((u) => u.id === userId && u.is_active)
  if (!user) throw httpError(401, 'Session expired or user disabled.')
  return user
}

function serializeUser(u) {
  return {
    id: u.id, username: u.username, full_name: u.full_name, email: u.email,
    role: u.role, is_active: u.is_active, created_at: u.created_at,
  }
}

function serializeBook(b, includeDetails = false) {
  const copies = b.copies || []
  const availCount = copies.filter((c) => c.availability_status === 'Available').length
  const base = {
    id: b.id,
    book_code: b.book_code,
    title: b.title,
    subtitle: b.subtitle || '',
    author: b.author || '',
    editor: b.editor || '',
    publisher: b.publisher || '',
    publication_year: b.publication_year || '',
    copyright_year: b.copyright_year || '',
    edition: b.edition || '',
    isbn_10: b.isbn_10 || '',
    isbn_13: b.isbn_13 || '',
    isbn: b.isbn || '',
    price: b.price || '',
    subject: b.subject || '',
    department: b.department || '',
    department_id: b.department_id || null,
    language: b.language || 'English',
    pages: b.pages || '',
    country: b.country || '',
    notes: b.notes || '',
    cover_image_path: b.cover_image_path || '',
    copies_count: copies.length,
    available_copies: availCount,
    availability_status: availCount > 0 ? 'Available' : 'Unavailable',
    accession_numbers: copies.map((c) => c.accession_number),
    copies,
    registered_by_name: b.registered_by_name || 'System',
    created_at: b.created_at,
    updated_at: b.updated_at,
  }
  if (includeDetails) {
    base.ocr_text = b.ocr_text || ''
    base.images = b.images || []
    base.metadata_provenance = b.metadata_provenance || []
    base.registration_history = b.registration_history || []
  }
  return base
}

export async function generateQrDataUrl(payload) {
  return QRCode.toDataURL(typeof payload === 'string' ? payload : JSON.stringify(payload), {
    width: 240,
    margin: 1,
    color: { dark: '#12243B', light: '#FFFFFF' },
  })
}

export async function handleStandaloneRequest(config) {
  const method = (config.method || 'get').toUpperCase()
  const rawUrl = config.url || ''
  const path = rawUrl.split('?')[0]
  const params = config.params || {}
  const db = loadDb()

  // Parse body
  let body = config.data
  if (typeof body === 'string') {
    try { body = JSON.parse(body) } catch { /* ignore */ }
  }

  // 1. Auth
  if (method === 'POST' && path === '/api/auth/login') {
    const user = db.users.find((u) => u.username === String(body?.username || '').trim())
    if (!user || user.password !== body?.password) throw httpError(401, 'Invalid username or password.')
    if (!user.is_active) throw httpError(403, 'This account has been disabled.')
    return {
      data: {
        access_token: `browser-token:${user.id}`,
        token_type: 'bearer',
        user: serializeUser(user),
      },
    }
  }

  if (method === 'GET' && path === '/api/auth/me') {
    const user = getAuthUser(db, config)
    return { data: serializeUser(user) }
  }

  // 2. Users (Admin only)
  if (path === '/api/users' && method === 'GET') {
    const user = getAuthUser(db, config)
    if (user.role !== 'Administrator') throw httpError(403, 'Administrator access required.')
    return { data: db.users.map(serializeUser) }
  }
  if (path === '/api/users' && method === 'POST') {
    const user = getAuthUser(db, config)
    if (user.role !== 'Administrator') throw httpError(403, 'Administrator access required.')
    if (db.users.some((u) => u.username === body.username)) throw httpError(409, 'Username already exists.')
    const newUser = {
      id: db.nextUserId++,
      username: body.username.trim(),
      full_name: body.full_name.trim(),
      email: body.email.trim(),
      password: body.password,
      role: body.role || 'Librarian',
      is_active: 1,
      created_at: new Date().toISOString(),
    }
    db.users.unshift(newUser)
    saveDb(db)
    return { data: serializeUser(newUser) }
  }
  const userIdMatch = path.match(/^\/api\/users\/(\d+)$/)
  if (userIdMatch) {
    const actor = getAuthUser(db, config)
    if (actor.role !== 'Administrator') throw httpError(403, 'Administrator access required.')
    const uid = Number(userIdMatch[1])
    const idx = db.users.findIndex((u) => u.id === uid)
    if (idx === -1) throw httpError(404, 'User not found.')
    if (method === 'PUT') {
      Object.assign(db.users[idx], {
        ...(body.full_name !== undefined ? { full_name: body.full_name } : {}),
        ...(body.email !== undefined ? { email: body.email } : {}),
        ...(body.role !== undefined ? { role: body.role } : {}),
        ...(body.is_active !== undefined ? { is_active: body.is_active ? 1 : 0 } : {}),
        ...(body.password ? { password: body.password } : {}),
      })
      saveDb(db)
      return { data: serializeUser(db.users[idx]) }
    }
    if (method === 'DELETE') {
      if (uid === actor.id) throw httpError(400, 'Cannot delete your own account.')
      db.users.splice(idx, 1)
      saveDb(db)
      return { data: { message: 'User deleted.' } }
    }
  }

  // Require auth for all remaining routes
  const currentUser = getAuthUser(db, config)

  // 3. Smart Scanner (Tesseract.js in Browser)
  if (method === 'POST' && path === '/api/scan') {
    if (!['Administrator', 'Librarian'].includes(currentUser.role)) throw httpError(403, 'Permission denied.')
    const fd = config.data
    const files = fd.getAll('files')
    const labels = fd.getAll('page_labels')
    if (!files.length) throw httpError(400, 'Please upload at least one image.')

    const processedPages = []
    const chunks = []
    let anySuccess = false
    let anyFailed = false

    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      const label = labels[i] || 'Other'
      const { displayDataUrl, ocrDataUrl } = await fileToPreprocessedDataUrl(file)
      const ocrRes = await runBrowserOcr(ocrDataUrl)
      if (ocrRes.status === 'success') {
        anySuccess = true
        chunks.push(`=== ${label} (${file.name}) ===\n${ocrRes.text}`)
      } else {
        anyFailed = true
        chunks.push(`=== ${label} (${file.name}) ===\n[OCR FAILED: ${ocrRes.error}]`)
      }
      processedPages.push({
        file_path: displayDataUrl,
        original_filename: file.name,
        page_label: label,
        sort_order: i,
        ocr_text: ocrRes.text,
        ocr_confidence: ocrRes.confidence,
        ocr_status: ocrRes.status,
        error: ocrRes.error,
      })
    }

    const extraction = await extractMetadataInBrowser(
      processedPages.filter((p) => p.ocr_status === 'success').map((p) => ({
        page_label: p.page_label, text: p.ocr_text, confidence: p.ocr_confidence,
      }))
    )

    const fields = extraction.fields
    const dupBook = db.books.find((b) =>
      !b.is_deleted && (
        (fields.isbn && b.isbn && cleanIsbn(b.isbn) === cleanIsbn(fields.isbn)) ||
        (fields.title && fields.title.length >= 4 && b.title.toLowerCase() === fields.title.toLowerCase())
      )
    )

    if (dupBook) {
      db.scanSessions.push({ id: Date.now(), duplicate_detected: 1, created_at: new Date().toISOString() })
      saveDb(db)
    }

    return {
      data: {
        scan_session_uuid: `br-${Date.now()}`,
        ocr_status: anySuccess && !anyFailed ? 'completed' : anySuccess ? 'partial' : 'failed',
        ocr_engine: 'tesseract.js (browser)',
        image_count: processedPages.length,
        images: processedPages,
        raw_text: chunks.join('\n\n'),
        fields,
        provenance: extraction.provenance,
        isbn_valid: extraction.isbn_valid,
        open_library_enriched: extraction.open_library_enriched,
        duplicate_alert: {
          detected: Boolean(dupBook),
          existing_book_id: dupBook?.id || null,
          existing_book_code: dupBook?.book_code || null,
          existing_title: dupBook?.title || null,
          existing_copies_count: dupBook?.copies?.length || 0,
        },
      },
    }
  }

  // 4. Books Filters & Lookup
  if (method === 'GET' && path === '/api/books/filters') {
    const active = db.books.filter((b) => !b.is_deleted)
    return {
      data: {
        departments: db.departments,
        publishers: [...new Set(active.map((b) => b.publisher).filter(Boolean))].sort(),
        years: [...new Set(active.map((b) => b.publication_year).filter(Boolean))].sort().reverse(),
      },
    }
  }

  if (method === 'GET' && path === '/api/books/lookup-qr') {
    let q = String(params.code || '').trim()
    if (q.startsWith('{')) {
      try { const p = JSON.parse(q); q = p.accession_number || p.book_code || q } catch { /* ignore */ }
    }
    const found = db.books.find((b) =>
      !b.is_deleted && (b.book_code === q || (b.copies || []).some((c) => c.accession_number === q))
    )
    if (!found) throw httpError(404, `No book found for code '${q}'.`)
    return { data: serializeBook(found, true) }
  }

  // 5. Books List & Create
  if (path === '/api/books' && method === 'GET') {
    let list = db.books.filter((b) => !b.is_deleted)
    const q = String(params.q || '').trim().toLowerCase()
    if (q) {
      list = list.filter((b) =>
        [b.title, b.subtitle, b.author, b.publisher, b.isbn, b.book_code, b.subject, ...(b.copies || []).map((c) => c.accession_number)]
          .some((v) => String(v || '').toLowerCase().includes(q))
      )
    }
    if (params.department_id) list = list.filter((b) => String(b.department_id) === String(params.department_id))
    if (params.publication_year) list = list.filter((b) => b.publication_year === params.publication_year)
    if (params.publisher) list = list.filter((b) => (b.publisher || '').toLowerCase().includes(params.publisher.toLowerCase()))
    if (params.date_from) list = list.filter((b) => b.created_at.slice(0, 10) >= params.date_from)
    if (params.date_to) list = list.filter((b) => b.created_at.slice(0, 10) <= params.date_to)

    const sortBy = params.sort_by || 'created_at'
    const dir = params.sort_dir === 'asc' ? 1 : -1
    list.sort((a, b) => String(a[sortBy] || '').localeCompare(String(b[sortBy] || '')) * dir)

    const page = Number(params.page || 1)
    const pageSize = Number(params.page_size || 12)
    const total = list.length
    const items = list.slice((page - 1) * pageSize, page * pageSize).map((b) => serializeBook(b))
    return {
      data: {
        items,
        total,
        page,
        page_size: pageSize,
        total_pages: Math.max(1, Math.ceil(total / pageSize)),
      },
    }
  }

  if (path === '/api/books' && method === 'POST') {
    if (!['Administrator', 'Librarian'].includes(currentUser.role)) throw httpError(403, 'Permission denied.')
    if (!String(body?.title || '').trim()) throw httpError(400, 'Book title is required.')

    const bookId = db.nextBookId++
    const bookCode = `BK${String(bookId).padStart(4, '0')}`
    const nowIso = new Date().toISOString()

    let deptObj = null
    const deptName = (body.department || body.subject || '').trim()
    if (deptName) {
      deptObj = db.departments.find((d) => d.name.toLowerCase() === deptName.toLowerCase())
      if (!deptObj) {
        deptObj = { id: db.nextDeptId++, name: deptName, code: deptName.slice(0, 4).toUpperCase() }
        db.departments.push(deptObj)
      }
    }

    const copiesCount = Math.max(1, Number(body.copies_count || 1))
    const copies = []
    for (let i = 1; i <= copiesCount; i++) {
      const cid = db.nextCopyId++
      const acc = `ACC-${String(cid).padStart(6, '0')}`
      copies.push({
        id: cid,
        accession_number: acc,
        copy_number: i,
        shelf_location: body.shelf_location || 'Main Stack',
        condition_status: 'New',
        availability_status: 'Available',
        issued_to: '',
        qr_payload: JSON.stringify({ book_id: bookCode, accession_number: acc, title: body.title.slice(0, 120) }),
        created_at: nowIso,
      })
    }

    const images = (body.images || []).map((img, idx) => ({
      id: db.nextImageId++,
      page_label: img.page_label || 'Other',
      sort_order: idx,
      file_path: img.file_path,
      original_filename: img.original_filename || '',
      ocr_text: img.ocr_text || '',
      ocr_confidence: img.ocr_confidence ?? null,
      ocr_status: img.ocr_status || 'success',
      created_at: nowIso,
    }))

    const cover = images.find((im) => im.page_label === 'Front Cover')?.file_path || images[0]?.file_path || ''
    const histEntry = {
      id: db.nextHistoryId++,
      book_id: bookId,
      book_code: bookCode,
      book_title: body.title.trim(),
      action_type: 'REGISTERED',
      copies_count: copiesCount,
      accession_numbers: copies.map((c) => c.accession_number).join(', '),
      registered_by_name: currentUser.full_name,
      notes: `Initial registration (${copiesCount} physical copy/copies)`,
      registered_at: nowIso,
    }

    const book = {
      id: bookId,
      book_code: bookCode,
      title: body.title.trim(),
      subtitle: body.subtitle || '',
      author: body.author || '',
      editor: body.editor || '',
      publisher: body.publisher || '',
      publication_year: body.publication_year || '',
      edition: body.edition || '',
      isbn: cleanIsbn(body.isbn || body.isbn_13 || body.isbn_10),
      price: body.price || '',
      subject: body.subject || '',
      department: deptObj?.name || '',
      department_id: deptObj?.id || null,
      language: body.language || 'English',
      pages: body.pages || '',
      country: body.country || '',
      notes: body.notes || '',
      cover_image_path: cover,
      ocr_text: body.ocr_text || '',
      copies,
      images,
      metadata_provenance: body.metadata_provenance || [],
      registration_history: [histEntry],
      registered_by_name: currentUser.full_name,
      is_deleted: 0,
      created_at: nowIso,
      updated_at: nowIso,
    }

    db.books.unshift(book)
    db.history.unshift(histEntry)
    saveDb(db)
    return { data: serializeBook(book, true) }
  }

  // 6. Single Book & Copies
  const bookMatch = path.match(/^\/api\/books\/(\d+)$/)
  if (bookMatch) {
    const bid = Number(bookMatch[1])
    const book = db.books.find((b) => b.id === bid && !b.is_deleted)
    if (!book) throw httpError(404, 'Book record not found.')
    if (method === 'GET') return { data: serializeBook(book, true) }
    if (method === 'PUT') {
      if (!['Administrator', 'Librarian'].includes(currentUser.role)) throw httpError(403, 'Permission denied.')
      Object.assign(book, body, { updated_at: new Date().toISOString() })
      const hist = {
        id: db.nextHistoryId++, book_id: book.id, book_code: book.book_code, book_title: book.title,
        action_type: 'UPDATED', copies_count: book.copies.length,
        accession_numbers: book.copies.map((c) => c.accession_number).join(', '),
        registered_by_name: currentUser.full_name, notes: 'Metadata updated', registered_at: new Date().toISOString(),
      }
      book.registration_history.unshift(hist)
      db.history.unshift(hist)
      saveDb(db)
      return { data: serializeBook(book, true) }
    }
    if (method === 'DELETE') {
      if (!['Administrator', 'Librarian'].includes(currentUser.role)) throw httpError(403, 'Permission denied.')
      book.is_deleted = 1
      const hist = {
        id: db.nextHistoryId++, book_id: book.id, book_code: book.book_code, book_title: book.title,
        action_type: 'DELETED', copies_count: book.copies.length,
        accession_numbers: book.copies.map((c) => c.accession_number).join(', '),
        registered_by_name: currentUser.full_name, notes: 'Book archived', registered_at: new Date().toISOString(),
      }
      db.history.unshift(hist)
      saveDb(db)
      return { data: { message: `Book ${book.book_code} removed.` } }
    }
  }

  const addCopyMatch = path.match(/^\/api\/books\/(\d+)\/copies$/)
  if (addCopyMatch && method === 'POST') {
    if (!['Administrator', 'Librarian'].includes(currentUser.role)) throw httpError(403, 'Permission denied.')
    const book = db.books.find((b) => b.id === Number(addCopyMatch[1]) && !b.is_deleted)
    if (!book) throw httpError(404, 'Book not found.')
    const count = Math.max(1, Number(body.copies_count || 1))
    const newAccs = []
    const nowIso = new Date().toISOString()
    for (let i = 1; i <= count; i++) {
      const cid = db.nextCopyId++
      const acc = `ACC-${String(cid).padStart(6, '0')}`
      newAccs.push(acc)
      book.copies.push({
        id: cid, accession_number: acc, copy_number: book.copies.length + 1,
        shelf_location: body.shelf_location || 'Main Stack', condition_status: 'New',
        availability_status: 'Available', issued_to: '',
        qr_payload: JSON.stringify({ book_id: book.book_code, accession_number: acc, title: book.title.slice(0, 120) }),
        created_at: nowIso,
      })
    }
    const hist = {
      id: db.nextHistoryId++, book_id: book.id, book_code: book.book_code, book_title: book.title,
      action_type: 'COPY_ADDED', copies_count: count, accession_numbers: newAccs.join(', '),
      registered_by_name: currentUser.full_name, notes: `Added ${count} physical copy/copies`, registered_at: nowIso,
    }
    book.registration_history.unshift(hist)
    db.history.unshift(hist)
    saveDb(db)
    return { data: { message: `Added ${count} physical copy/copies.`, accession_numbers: newAccs, book: serializeBook(book, true) } }
  }

  const copyStatusMatch = path.match(/^\/api\/copies\/(\d+)\/status$/)
  if (copyStatusMatch && method === 'PATCH') {
    if (!['Administrator', 'Librarian'].includes(currentUser.role)) throw httpError(403, 'Permission denied.')
    const cid = Number(copyStatusMatch[1])
    let targetBook = null
    let targetCopy = null
    for (const b of db.books) {
      if (b.is_deleted) continue
      const c = (b.copies || []).find((cp) => cp.id === cid)
      if (c) { targetBook = b; targetCopy = c; break }
    }
    if (!targetCopy) throw httpError(404, 'Physical copy not found.')
    if (body.availability_status === 'Issued' && !String(body.issued_to || '').trim()) {
      throw httpError(400, 'Please enter borrower name or ID.')
    }
    targetCopy.availability_status = body.availability_status
    targetCopy.issued_to = body.availability_status === 'Issued' ? body.issued_to.trim() : ''
    const note = body.availability_status === 'Issued'
      ? `Copy ${targetCopy.accession_number} issued to ${targetCopy.issued_to} (marked Unavailable)`
      : `Copy ${targetCopy.accession_number} returned (marked Available)`
    const hist = {
      id: db.nextHistoryId++, book_id: targetBook.id, book_code: targetBook.book_code, book_title: targetBook.title,
      action_type: 'UPDATED', copies_count: 1, accession_numbers: targetCopy.accession_number,
      registered_by_name: currentUser.full_name, notes: note, registered_at: new Date().toISOString(),
    }
    targetBook.registration_history.unshift(hist)
    db.history.unshift(hist)
    saveDb(db)
    return { data: { message: note, book: serializeBook(targetBook, true) } }
  }

  // 7. Copies list
  if (path === '/api/copies' && method === 'GET') {
    const q = String(params.q || '').toLowerCase()
    const allCopies = []
    for (const b of db.books.filter((x) => !x.is_deleted)) {
      for (const c of (b.copies || [])) {
        if (!q || c.accession_number.toLowerCase().includes(q) || b.title.toLowerCase().includes(q) || b.book_code.toLowerCase().includes(q)) {
          allCopies.push({ ...c, book_id: b.id, book_code: b.book_code, book_title: b.title, author: b.author })
        }
      }
    }
    return { data: allCopies }
  }

  // 8. Dashboard
  if (path === '/api/dashboard' && method === 'GET') {
    const active = db.books.filter((b) => !b.is_deleted)
    const todayStr = new Date().toISOString().slice(0, 10)
    const monthStr = todayStr.slice(0, 7)

    const countBy = (arr, fn) => {
      const m = {}
      arr.forEach((x) => { const k = fn(x); if (k) m[k] = (m[k] || 0) + 1 })
      return Object.entries(m)
    }

    return {
      data: {
        kpis: {
          total_books: active.length,
          total_copies: active.reduce((s, b) => s + (b.copies?.length || 0), 0),
          total_authors: new Set(active.map((b) => b.author).filter(Boolean)).size,
          total_publishers: new Set(active.map((b) => b.publisher).filter(Boolean)).size,
          books_today: active.filter((b) => b.created_at.slice(0, 10) === todayStr).length,
          books_this_month: active.filter((b) => b.created_at.slice(0, 7) === monthStr).length,
          total_departments: db.departments.length,
          duplicate_alerts: db.scanSessions.filter((s) => s.duplicate_detected).length,
        },
        charts: {
          books_by_month: countBy(active, (b) => b.created_at.slice(0, 7)).map(([month, count]) => ({ month, count })),
          books_by_department: countBy(active, (b) => b.department || 'Unassigned').map(([department, count]) => ({ department, count })),
          books_by_year: countBy(active, (b) => b.publication_year).map(([year, count]) => ({ year, count })),
          books_by_publisher: countBy(active, (b) => b.publisher).map(([publisher, count]) => ({ publisher, count })),
        },
        recent_activity: db.history.slice(0, 10),
      },
    }
  }

  // 9. History
  if (path === '/api/history' && method === 'GET') {
    const now = new Date()
    const todayStr = now.toISOString().slice(0, 10)
    const yest = new Date(now); yest.setDate(yest.getDate() - 1)
    const yestStr = yest.toISOString().slice(0, 10)
    const period = params.period || 'all'
    let items = [...db.history]
    if (period === 'today') items = items.filter((h) => h.registered_at.slice(0, 10) === todayStr)
    else if (period === 'yesterday') items = items.filter((h) => h.registered_at.slice(0, 10) === yestStr)
    else if (period === 'week') {
      const w = new Date(now); w.setDate(w.getDate() - 7)
      items = items.filter((h) => new Date(h.registered_at) >= w)
    } else if (period === 'month') {
      items = items.filter((h) => h.registered_at.slice(0, 7) === todayStr.slice(0, 7))
    } else if (period === 'custom') {
      if (params.date_from) items = items.filter((h) => h.registered_at.slice(0, 10) >= params.date_from)
      if (params.date_to) items = items.filter((h) => h.registered_at.slice(0, 10) <= params.date_to)
    }
    return {
      data: {
        period,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local Browser',
        total: items.length,
        items,
      },
    }
  }

  // 10. Reports
  const reportMatch = path.match(/^\/api\/reports\/([a-z_]+)$/)
  if (reportMatch && method === 'GET') {
    const rType = reportMatch[1]
    const active = db.books.filter((b) => !b.is_deleted)
    let title = 'Library Report'
    let headers = []
    let rows = []

    if (rType === 'collection') {
      title = 'Total Book Collection Report'
      headers = ['Book ID', 'Title', 'Author', 'Publisher', 'Year', 'ISBN', 'Department', 'Copies', 'Registered At']
      rows = active.map((b) => [b.book_code, b.title, b.author || '—', b.publisher || '—', b.publication_year || '—', b.isbn || '—', b.department || 'Unassigned', b.copies?.length || 0, b.created_at.slice(0, 19).replace('T', ' ')])
    } else if (rType === 'accession') {
      title = 'College Library Accession Register'
      headers = ['Accession Number', 'Book ID', 'Book Title', 'Copy #', 'Status', 'Taken By']
      active.forEach((b) => (b.copies || []).forEach((c) => rows.push([c.accession_number, b.book_code, b.title, c.copy_number, c.availability_status, c.issued_to || '—'])))
    } else if (rType === 'registration_date') {
      title = 'Date-Wise Registration Report'
      headers = ['Date & Time', 'Book ID', 'Book Title', 'Action', 'Copies', 'Registered By']
      rows = db.history.map((h) => [h.registered_at.slice(0, 19).replace('T', ' '), h.book_code, h.book_title, h.action_type, h.copies_count, h.registered_by_name])
    } else {
      title = `${rType.toUpperCase()} Report`
      headers = ['Category', 'Titles']
      const map = {}
      active.forEach((b) => {
        const key = rType === 'author' ? (b.author || 'Unknown') : rType === 'publisher' ? (b.publisher || 'Unknown') : rType === 'year' ? (b.publication_year || 'N/A') : (b.department || 'Unassigned')
        map[key] = (map[key] || 0) + 1
      })
      rows = Object.entries(map)
    }

    const fmt = params.export || 'json'
    if (fmt === 'json') return { data: { report_type: rType, title, headers, rows, total_rows: rows.length } }
    const csv = [headers, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    return { data: new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }) }
  }

  throw httpError(404, `Endpoint not found: ${path}`)
}

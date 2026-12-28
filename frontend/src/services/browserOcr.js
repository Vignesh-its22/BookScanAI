import Tesseract from 'tesseract.js'

const PUBLISHER_KEYWORDS = [
  'press', 'publications', 'publishers', 'publishing', 'books', 'house',
  'mcgraw', 'pearson', 'springer', 'wiley', "o'reilly", 'oreilly', 'oxford',
  'cambridge', 'prentice', 'hall', 'elsevier', 'packt', 'apress', 'manning',
  'scholastic', 'penguin', 'harpercollins', 'macmillan', 'cengage', 's. chand',
  'phi learning', 'tata mcgraw', 'jaico', 'himalaya', 'kalyani', 'laxmi',
  'dhanpat rai', 'khanna', 'arihant', 'tmh', 'mit press', 'addison-wesley',
  'pvt. ltd', 'pvt ltd', 'limited', 'inc.', 'llc',
]

const SUBJECT_KEYWORDS = {
  'Computer Science': ['machine learning', 'artificial intelligence', 'data structures', 'algorithms', 'python', 'java', 'programming', 'database', 'operating system', 'computer', 'software', 'cloud', 'network', 'cyber', 'deep learning', 'web development', 'compiler'],
  'Mathematics': ['calculus', 'linear algebra', 'probability', 'statistics', 'discrete mathematics', 'differential equations', 'mathematics', 'numerical methods'],
  'Physics': ['quantum', 'mechanics', 'thermodynamics', 'electromagnetism', 'optics', 'physics', 'relativity'],
  'Chemistry': ['organic chemistry', 'inorganic chemistry', 'physical chemistry', 'analytical chemistry', 'chemistry'],
  'Electronics & ECE': ['microprocessor', 'digital electronics', 'vlsi', 'signals and systems', 'control systems', 'communication', 'semiconductor', 'embedded'],
  'Mechanical Engineering': ['fluid mechanics', 'strength of materials', 'machine design', 'heat transfer', 'manufacturing'],
  'Civil Engineering': ['structural analysis', 'surveying', 'concrete', 'geotechnical', 'hydraulics', 'transportation'],
  'Commerce & Management': ['accounting', 'financial management', 'marketing', 'economics', 'business', 'management', 'human resource', 'auditing'],
  'Literature & Humanities': ['literature', 'history', 'philosophy', 'sociology', 'psychology', 'political science', 'english grammar'],
  'Biology & Biotechnology': ['biology', 'genetics', 'microbiology', 'biochemistry', 'biotechnology', 'anatomy', 'botany', 'zoology'],
}

const DEPARTMENT_MAP = {
  'Computer Science': 'Computer Science & Engineering',
  'Mathematics': 'Mathematics',
  'Physics': 'Physics',
  'Chemistry': 'Chemistry',
  'Electronics & ECE': 'Electronics & Communication',
  'Mechanical Engineering': 'Mechanical Engineering',
  'Civil Engineering': 'Civil Engineering',
  'Commerce & Management': 'Management & Commerce',
  'Literature & Humanities': 'Humanities & Social Sciences',
  'Biology & Biotechnology': 'Biotechnology & Life Sciences',
}

export function cleanIsbn(raw) {
  return String(raw || '').replace(/[^0-9Xx]/g, '').toUpperCase()
}

export function isValidIsbn10(isbn) {
  const s = cleanIsbn(isbn)
  if (s.length !== 10) return false
  let total = 0
  for (let i = 0; i < 10; i++) {
    const ch = s[i]
    const val = i === 9 && ch === 'X' ? 10 : /^\d$/.test(ch) ? Number(ch) : -1
    if (val < 0) return false
    total += val * (10 - i)
  }
  return total % 11 === 0
}

export function isValidIsbn13(isbn) {
  const s = cleanIsbn(isbn)
  if (s.length !== 13 || !/^\d{13}$/.test(s)) return false
  let total = 0
  for (let i = 0; i < 13; i++) {
    total += Number(s[i]) * (i % 2 === 0 ? 1 : 3)
  }
  return total % 10 === 0
}

function isbn10To13(isbn10) {
  const s = cleanIsbn(isbn10)
  if (s.length !== 10) return ''
  const core = '978' + s.slice(0, 9)
  let total = 0
  for (let i = 0; i < 12; i++) {
    total += Number(core[i]) * (i % 2 === 0 ? 1 : 3)
  }
  const check = (10 - (total % 10)) % 10
  return core + String(check)
}

export function extractIsbnsFromText(text) {
  const matches = String(text || '').match(/(?:ISBN(?:-1[03])?\s*[:#-]?\s*)?((?:97[89][\s-]?)?(?:\d[\s-]?){9,12}[\dXx])/gi) || []
  let found13 = ''
  let found10 = ''
  for (const raw of matches) {
    const c = cleanIsbn(raw)
    if (c.length === 13 && isValidIsbn13(c) && !found13) found13 = c
    else if (c.length === 10 && isValidIsbn10(c) && !found10) found10 = c
  }
  if (found10 && !found13) found13 = isbn10To13(found10)
  return { isbn10: found10, isbn13: found13, valid: Boolean(found13 || found10) }
}

export function fileToPreprocessedDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const maxDim = 1600
        const scale = Math.max(img.width, img.height) < 1000
          ? 1200 / Math.max(img.width, img.height)
          : Math.max(img.width, img.height) > maxDim
            ? maxDim / Math.max(img.width, img.height)
            : 1
        const w = Math.round(img.width * scale)
        const h = Math.round(img.height * scale)

        const origCanvas = document.createElement('canvas')
        origCanvas.width = Math.min(img.width, 900)
        origCanvas.height = Math.round(img.height * (origCanvas.width / img.width))
        origCanvas.getContext('2d').drawImage(img, 0, 0, origCanvas.width, origCanvas.height)
        const displayDataUrl = origCanvas.toDataURL('image/jpeg', 0.82)

        const ocrCanvas = document.createElement('canvas')
        ocrCanvas.width = w
        ocrCanvas.height = h
        const ctx = ocrCanvas.getContext('2d')
        ctx.filter = 'grayscale(100%) contrast(140%)'
        ctx.drawImage(img, 0, 0, w, h)
        resolve({ displayDataUrl, ocrDataUrl: ocrCanvas.toDataURL('image/png') })
      }
      img.onerror = reject
      img.src = reader.result
    }
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

export async function runBrowserOcr(ocrDataUrl) {
  try {
    const result = await Tesseract.recognize(ocrDataUrl, 'eng')
    const text = (result?.data?.text || '').trim()
    const conf = Number(result?.data?.confidence || 0)
    return {
      text,
      confidence: Math.round(conf * 10) / 10,
      engine: 'tesseract.js (browser)',
      status: 'success',
      error: null,
    }
  } catch (err) {
    return {
      text: '',
      confidence: 0,
      engine: 'tesseract.js (browser)',
      status: 'failed',
      error: err?.message || 'Browser OCR failed',
    }
  }
}

async function lookupOpenLibrary(isbn) {
  const clean = cleanIsbn(isbn)
  if (!clean) return null
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 3500)
    const resp = await fetch(`https://openlibrary.org/api/books?bibkeys=ISBN:${clean}&format=json&jscmd=data`, {
      signal: ctrl.signal,
    })
    clearTimeout(timer)
    if (!resp.ok) return null
    const data = await resp.json()
    const entry = data[`ISBN:${clean}`]
    if (!entry) return null
    const pubDate = String(entry.publish_date || '')
    const ym = pubDate.match(/\b(19\d{2}|20\d{2})\b/)
    return {
      title: entry.title || '',
      subtitle: entry.subtitle || '',
      author: (entry.authors || []).map((a) => a.name).filter(Boolean).join(', '),
      publisher: (entry.publishers || []).map((p) => p.name).filter(Boolean).join(', '),
      publication_year: ym ? ym[1] : '',
      pages: entry.number_of_pages ? String(entry.number_of_pages) : '',
      subject: (entry.subjects || []).slice(0, 3).map((s) => s.name).filter(Boolean).join(', '),
    }
  } catch {
    return null
  }
}

function isPublisherLine(line) {
  const low = line.toLowerCase()
  return PUBLISHER_KEYWORDS.some((kw) => low.includes(kw))
}

export async function extractMetadataInBrowser(pages) {
  const fields = {
    title: '', subtitle: '', author: '', editor: '', publisher: '',
    publication_year: '', copyright_year: '', edition: '', isbn_10: '', isbn_13: '',
    isbn: '', price: '', subject: '', department: '', language: 'English', pages: '', country: '',
  }
  const provenance = {}

  function setField(name, value, conf, sourcePage, source = 'OCR') {
    const val = String(value || '').trim()
    if (!val) return
    const existing = provenance[name]
    if (!existing || conf > existing.confidence) {
      fields[name] = val
      provenance[name] = {
        field_name: name,
        field_value: val,
        confidence: Math.round(Math.min(Math.max(conf, 0), 100) * 10) / 10,
        source_page: sourcePage,
        extraction_source: source,
      }
    }
  }

  const allLines = []
  for (const p of pages) {
    const label = p.page_label || 'Other'
    const baseConf = Number(p.confidence || 75)
    const lines = String(p.text || '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').replace(/^[\s\-|•·]+|[\s\-|•·]+$/g, '')).filter((l) => l.length >= 2)
    lines.forEach((ln, idx) => allLines.push({ label, ln, idx, baseConf }))
  }

  const sortedIsbnPages = [...pages].sort((a, b) =>
    (['ISBN Page', 'Copyright Page', 'Back Cover'].includes(a.page_label) ? 0 : 1) -
    (['ISBN Page', 'Copyright Page', 'Back Cover'].includes(b.page_label) ? 0 : 1)
  )
  for (const p of sortedIsbnPages) {
    const { isbn10, isbn13, valid } = extractIsbnsFromText(p.text)
    if (isbn10 && !fields.isbn_10) setField('isbn_10', isbn10, valid ? 95 : 75, p.page_label || 'Other')
    if (isbn13 && !fields.isbn_13) setField('isbn_13', isbn13, valid ? 97 : 75, p.page_label || 'Other')
  }
  fields.isbn = fields.isbn_13 || fields.isbn_10
  if (fields.isbn) provenance.isbn = provenance.isbn_13 || provenance.isbn_10

  for (const { label, ln, baseConf } of allLines) {
    const cM = ln.match(/(?:copyright|©|\(c\)).*?\b(19\d{2}|20\d{2})\b/i)
    if (cM) setField('copyright_year', cM[1], Math.min(baseConf + 6, 94), label)

    const pM = ln.match(/(?:published|reprinted|printing|impression|publication\s+year|year)\s*[:.-]?\s*(?:in\s+)?(19\d{2}|20\d{2})\b/i)
    if (pM) setField('publication_year', pM[1], Math.min(baseConf + 5, 93), label)

    const edM = ln.match(/\b((?:first|second|third|fourth|fifth|sixth|\d+(?:st|nd|rd|th)|revised|international|indian|student)\s+edition)\b/i)
    if (edM) setField('edition', edM[1], Math.min(baseConf + 5, 92), label)

    const prM = ln.match(/(?:Price\s*[:.-]?\s*)?(?:₹|Rs\.?|INR|USD|\$|£|€)\s*[\d,]+(?:\.\d{1,2})?/i)
    if (prM) setField('price', prM[0].replace(/^Price\s*[:.-]?\s*/i, '').trim(), Math.min(baseConf + 4, 92), label)

    const edBy = ln.match(/(?:edited by|editor[s]?)\s*[:.-]\s*(.+)$/i)
    if (edBy && !isPublisherLine(edBy[1])) setField('editor', edBy[1].trim(), baseConf * 0.88, label)

    const pubLabel = ln.match(/(?:published\s+by|publisher[s]?)\s*[:.-]\s*(.+)$/i)
    if (pubLabel) setField('publisher', pubLabel[1].trim(), Math.min(baseConf + 5, 93), label)
    else if (isPublisherLine(ln) && ln.length <= 120 && !/^(by|author)\s*[:.-]/i.test(ln)) {
      setField('publisher', ln, baseConf * 0.85, label)
    }

    const authM = ln.match(/^(?:by|author[s]?)\s*[:.-]?\s+(.+)$/i)
    if (authM && !isPublisherLine(authM[1]) && !/\b(isbn|edition|price|copyright)\b/i.test(authM[1])) {
      setField('author', authM[1].trim(), Math.min(baseConf + 4, 91), label)
    }

    const pgM = ln.match(/\b(\d{2,4})\s+pages\b/i)
    if (pgM) setField('pages', pgM[1], baseConf * 0.85, label)

    const ctryM = ln.match(/printed\s+in\s+([A-Za-z\s]{3,35})/i)
    if (ctryM) setField('country', ctryM[1].trim(), baseConf * 0.86, label)
  }

  if (!fields.publication_year) {
    for (const { label, ln, baseConf } of allLines) {
      if (['Copyright Page', 'Title Page', 'Back Cover'].includes(label) && !/copyright|©|\(c\)/i.test(ln)) {
        const yM = ln.match(/\b(19[6-9]\d|20[0-2]\d)\b/)
        if (yM) {
          setField('publication_year', yM[1], baseConf * 0.8, label)
          break
        }
      }
    }
  }

  const ignoredTitleRe = /\b(isbn|published by|publisher|edition|copyright|price|www\.|http|printed in|all rights reserved|reprinted)\b/i
  const titlePages = pages.filter((p) => ['Front Cover', 'Title Page'].includes(p.page_label))
  for (const p of (titlePages.length ? titlePages : pages)) {
    const baseConf = Number(p.confidence || 75)
    const lines = String(p.text || '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l.length >= 4)
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i]
      if (ignoredTitleRe.test(ln) || isPublisherLine(ln) || /^(by|author|editor)\s*[:.-]/i.test(ln)) continue
      if (fields.author && ln.toLowerCase() === fields.author.toLowerCase()) continue
      if (/^[\d\W]+$/.test(ln)) continue
      setField('title', ln, baseConf * 0.9, p.page_label || 'Other')
      if (i + 1 < lines.length) {
        const nxt = lines[i + 1]
        if (nxt.length >= 4 && !ignoredTitleRe.test(nxt) && !isPublisherLine(nxt)) {
          setField('subtitle', nxt, baseConf * 0.72, p.page_label || 'Other')
        }
      }
      break
    }
    if (fields.title) break
  }

  const combinedLower = (pages.map((p) => p.text || '').join(' ') + ' ' + fields.title).toLowerCase()
  for (const [subj, kws] of Object.entries(SUBJECT_KEYWORDS)) {
    if (kws.some((kw) => combinedLower.includes(kw))) {
      setField('subject', subj, 78, 'Combined Pages')
      setField('department', DEPARTMENT_MAP[subj] || subj, 74, 'Combined Pages')
      break
    }
  }

  let openLibUsed = false
  if (fields.isbn) {
    const ol = await lookupOpenLibrary(fields.isbn)
    if (ol) {
      openLibUsed = true
      for (const k of ['title', 'subtitle', 'author', 'publisher', 'publication_year', 'pages', 'subject']) {
        if (ol[k] && !fields[k]) setField(k, ol[k], 90, 'Open Library ISBN Lookup', 'OpenLibrary')
      }
    }
  }

  return {
    fields,
    provenance: Object.values(provenance),
    isbn_valid: Boolean(fields.isbn),
    open_library_enriched: openLibUsed,
  }
}

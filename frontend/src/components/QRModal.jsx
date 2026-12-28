import { useEffect, useState } from 'react'
import { Printer, X } from 'lucide-react'
import { resolveCopyQrSrc } from '../services/api'

export default function QRModal({ open, copy, book, onClose }) {
  const [qrSrc, setQrSrc] = useState('')

  useEffect(() => {
    if (!open || !copy) return
    resolveCopyQrSrc(copy).then(setQrSrc).catch(() => setQrSrc(''))
  }, [open, copy])

  if (!open || !copy) return null

  function handlePrint() {
    window.print()
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card modal-sm print-target">
        <div className="modal-head no-print">
          <h3>Physical Copy QR Label</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="qr-label-card">
          <div className="qr-label-header">BOOKSCAN AI · COLLEGE LIBRARY</div>
          {qrSrc && (
            <img
              src={qrSrc}
              alt={`QR for ${copy.accession_number}`}
              className="qr-img"
            />
          )}
          <div className="qr-meta">
            <strong>{book?.title || copy.book_title}</strong>
            <span>Book ID: <b>{book?.book_code || copy.book_code}</b></span>
            <span>Accession No: <b>{copy.accession_number}</b></span>
            <span>Copy #{copy.copy_number} · {copy.shelf_location || 'Main Stack'}</span>
          </div>
        </div>
        <div className="modal-actions no-print">
          <button className="btn btn-secondary" onClick={onClose}>Close</button>
          <button className="btn btn-primary" onClick={handlePrint}>
            <Printer size={16} /> Print QR Label
          </button>
        </div>
      </div>
    </div>
  )
}

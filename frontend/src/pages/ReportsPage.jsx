import { useEffect, useState } from 'react'
import { FileSpreadsheet, Download, FileText } from 'lucide-react'
import api, { API_BASE } from '../services/api'

const REPORT_TYPES = [
  ['collection', 'Total Book Collection Report'],
  ['author', 'Author-Wise Report'],
  ['publisher', 'Publisher-Wise Report'],
  ['department', 'Department-Wise Report'],
  ['year', 'Year-Wise Report'],
  ['registration_date', 'Date-Wise Registration Report'],
  ['accession', 'Accession Register'],
  ['price', 'Book Price Report'],
]

export default function ReportsPage() {
  const [reportType, setReportType] = useState('collection')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(false)

  async function loadReport() {
    setLoading(true)
    try {
      const res = await api.get(`/api/reports/${reportType}`, {
        params: {
          export: 'json',
          date_from: reportType === 'registration_date' ? dateFrom : undefined,
          date_to: reportType === 'registration_date' ? dateTo : undefined,
        },
      })
      setReport(res.data)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadReport()
  }, [reportType, dateFrom, dateTo])

  async function downloadExport(format) {
    const res = await api.get(`/api/reports/${reportType}`, {
      params: {
        export: format,
        date_from: reportType === 'registration_date' ? dateFrom : undefined,
        date_to: reportType === 'registration_date' ? dateTo : undefined,
      },
      responseType: 'blob',
    })
    const url = URL.createObjectURL(res.data)
    const a = document.createElement('a')
    a.href = url
    a.download = `bookscan_${reportType}.${format}`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="stack-lg">
      <section className="card">
        <div className="report-selector-grid">
          {REPORT_TYPES.map(([key, label]) => (
            <button
              key={key}
              className={`report-chip ${reportType === key ? 'active' : ''}`}
              onClick={() => setReportType(key)}
            >
              <FileText size={16} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {reportType === 'registration_date' && (
          <div className="custom-range-row" style={{ marginTop: 14 }}>
            <label className="form-field">
              <span>From Date</span>
              <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            </label>
            <label className="form-field">
              <span>To Date</span>
              <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </label>
          </div>
        )}
      </section>

      <section className="card">
        <div className="toolbar-row">
          <div>
            <h3>{report?.title || 'Report Preview'}</h3>
            <p className="muted">{report ? `${report.total_rows} record(s) from MySQL` : ''}</p>
          </div>
          <div className="btn-group">
            <button className="btn btn-primary btn-sm" onClick={() => downloadExport('xlsx')}>
              <FileSpreadsheet size={15} /> Export Excel (.xlsx)
            </button>
            <button className="btn btn-secondary btn-sm" onClick={() => downloadExport('pdf')}>
              <Download size={15} /> Export PDF
            </button>
            <button className="btn btn-secondary btn-sm" onClick={() => downloadExport('csv')}>
              <Download size={15} /> Export CSV
            </button>
          </div>
        </div>

        <div className="table-wrap" style={{ marginTop: 14 }}>
          <table>
            <thead>
              <tr>
                {(report?.headers || []).map((h) => <th key={h}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {(report?.rows || []).map((row, idx) => (
                <tr key={idx}>
                  {row.map((cell, cIdx) => <td key={cIdx}>{cell}</td>)}
                </tr>
              ))}
              {!loading && (!report?.rows || report.rows.length === 0) && (
                <tr>
                  <td colSpan={report?.headers?.length || 1} className="empty-cell">
                    No records available for this report.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

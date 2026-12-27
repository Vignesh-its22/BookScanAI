import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarDays, RefreshCw } from 'lucide-react'
import api from '../services/api'

const PERIODS = [
  ['all', 'All Records'],
  ['today', 'Today'],
  ['yesterday', 'Yesterday'],
  ['week', 'This Week'],
  ['month', 'This Month'],
  ['custom', 'Custom Range'],
]

export default function HistoryPage() {
  const navigate = useNavigate()
  const [period, setPeriod] = useState('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [items, setItems] = useState([])
  const [timezone, setTimezone] = useState('')
  const [loading, setLoading] = useState(true)

  async function loadHistory() {
    setLoading(true)
    try {
      const res = await api.get('/api/history', {
        params: {
          period,
          date_from: period === 'custom' ? dateFrom : undefined,
          date_to: period === 'custom' ? dateTo : undefined,
        },
      })
      setItems(res.data.items || [])
      setTimezone(res.data.timezone || '')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadHistory()
  }, [period, dateFrom, dateTo])

  // Group records by local calendar date (e.g., "27 December 2026")
  const grouped = items.reduce((acc, item) => {
    const d = item.registered_at ? new Date(item.registered_at) : null
    const dateKey = d
      ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })
      : 'Unknown Date'
    if (!acc[dateKey]) acc[dateKey] = []
    acc[dateKey].push(item)
    return acc
  }, {})

  return (
    <div className="stack-lg">
      <section className="card">
        <div className="toolbar-row">
          <div className="period-tabs">
            {PERIODS.map(([key, label]) => (
              <button
                key={key}
                className={`tab-btn ${period === key ? 'active' : ''}`}
                onClick={() => setPeriod(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="btn-group">
            {timezone && <span className="muted">Timezone: {timezone}</span>}
            <button className="btn btn-secondary btn-sm" onClick={loadHistory}>
              <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh
            </button>
          </div>
        </div>

        {period === 'custom' && (
          <div className="custom-range-row">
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

      {Object.keys(grouped).length === 0 ? (
        <section className="card empty-cell">
          {loading ? 'Loading chronological registration history…' : 'No registrations found for the selected period.'}
        </section>
      ) : (
        Object.entries(grouped).map(([dateLabel, rows]) => (
          <section className="card" key={dateLabel}>
            <div className="card-head">
              <div className="date-group-head">
                <CalendarDays size={18} />
                <h3>{dateLabel}</h3>
                <span className="pill pill-info">{rows.length} event(s)</span>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Book ID</th>
                    <th>Book Title</th>
                    <th>Action</th>
                    <th>Copies / Accession</th>
                    <th>Registered By</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="clickable-row" onClick={() => navigate(`/library/${r.book_id}`)}>
                      <td>
                        <b>
                          {r.registered_at
                            ? new Date(r.registered_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                            : '—'}
                        </b>
                      </td>
                      <td><b className="code-badge">{r.book_code}</b></td>
                      <td>{r.book_title}</td>
                      <td><span className={`pill pill-${r.action_type.toLowerCase()}`}>{r.action_type}</span></td>
                      <td>{r.copies_count} ({r.accession_numbers || '—'})</td>
                      <td>{r.registered_by_name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}
    </div>
  )
}

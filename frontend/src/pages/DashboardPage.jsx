import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BookOpen, Copy, Users, Building2, CalendarCheck, CalendarRange,
  GraduationCap, AlertTriangle, RefreshCw, ArrowRight, ScanLine
} from 'lucide-react'
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, PieChart, Pie, Cell
} from 'recharts'
import api from '../services/api'
import { useAuth } from '../hooks/useAuth'

const CHART_COLORS = ['#246CC1', '#0F2A4D', '#3B82F6', '#0EA5E9', '#6366F1', '#14B8A6', '#F59E0B', '#64748B']

export default function DashboardPage() {
  const { canEdit } = useAuth()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function loadDashboard() {
    setLoading(true)
    setError('')
    try {
      const res = await api.get('/api/dashboard')
      setData(res.data)
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load dashboard metrics from MySQL.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadDashboard()
  }, [])

  const kpis = data?.kpis || {}
  const charts = data?.charts || {}
  const recent = data?.recent_activity || []

  const kpiCards = [
    { label: 'Total Books Registered', value: kpis.total_books ?? 0, icon: BookOpen, tone: 'blue' },
    { label: 'Total Physical Copies', value: kpis.total_copies ?? 0, icon: Copy, tone: 'navy' },
    { label: 'Total Authors', value: kpis.total_authors ?? 0, icon: Users, tone: 'indigo' },
    { label: 'Total Publishers', value: kpis.total_publishers ?? 0, icon: Building2, tone: 'teal' },
    { label: 'Books Added Today', value: kpis.books_today ?? 0, icon: CalendarCheck, tone: 'sky' },
    { label: 'Books Added This Month', value: kpis.books_this_month ?? 0, icon: CalendarRange, tone: 'blue' },
    { label: 'Total Departments', value: kpis.total_departments ?? 0, icon: GraduationCap, tone: 'navy' },
    { label: 'Duplicate Scan Alerts', value: kpis.duplicate_alerts ?? 0, icon: AlertTriangle, tone: 'amber' },
  ]

  return (
    <div className="stack-lg">
      <div className="toolbar-row">
        <div>
          <p className="muted">Live metrics calculated directly from the MySQL college library database.</p>
        </div>
        <div className="btn-group">
          <button className="btn btn-secondary" onClick={loadDashboard} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh
          </button>
          {canEdit && (
            <button className="btn btn-primary" onClick={() => navigate('/scan')}>
              <ScanLine size={16} /> Scan New Book
            </button>
          )}
        </div>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      <section className="kpi-grid">
        {kpiCards.map((card) => {
          const Icon = card.icon
          return (
            <div className="kpi-card" key={card.label}>
              <div className={`kpi-icon tone-${card.tone}`}>
                <Icon size={21} />
              </div>
              <div>
                <div className="kpi-value">{loading ? '—' : card.value}</div>
                <div className="kpi-label">{card.label}</div>
              </div>
            </div>
          )
        })}
      </section>

      <section className="charts-grid">
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Books Registered Month-Wise</h3>
              <p>Monthly cataloguing volume</p>
            </div>
          </div>
          <div className="chart-box">
            {charts.books_by_month?.length ? (
              <ResponsiveContainer width="100%" height={250}>
                <AreaChart data={charts.books_by_month}>
                  <defs>
                    <linearGradient id="monthGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#246CC1" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#246CC1" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="count" stroke="#246CC1" strokeWidth={2.5} fill="url(#monthGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="chart-empty">No monthly registration records yet.</div>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <h3>Books by Department</h3>
              <p>Distribution across academic departments</p>
            </div>
          </div>
          <div className="chart-box">
            {charts.books_by_department?.length ? (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={charts.books_by_department} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis dataKey="department" type="category" width={130} tick={{ fontSize: 11, fill: '#334155' }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#246CC1" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="chart-empty">No department data available yet.</div>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <h3>Books by Publication Year</h3>
              <p>Collection age distribution</p>
            </div>
          </div>
          <div className="chart-box">
            {charts.books_by_year?.length ? (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={charts.books_by_year}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#0F2A4D" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="chart-empty">No publication year data recorded yet.</div>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <h3>Books by Publisher</h3>
              <p>Top publishing houses in catalog</p>
            </div>
          </div>
          <div className="chart-box">
            {charts.books_by_publisher?.length ? (
              <ResponsiveContainer width="100%" height={250}>
                <PieChart>
                  <Pie
                    data={charts.books_by_publisher}
                    dataKey="count"
                    nameKey="publisher"
                    cx="50%"
                    cy="50%"
                    outerRadius={82}
                    label={({ publisher, count }) => `${publisher.slice(0, 16)} (${count})`}
                  >
                    {charts.books_by_publisher.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="chart-empty">No publisher data recorded yet.</div>
            )}
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <h3>Recent Book Registration Activity</h3>
            <p>Chronological log from database</p>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={() => navigate('/history')}>
            View Full History <ArrowRight size={14} />
          </button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date &amp; Time</th>
                <th>Book ID</th>
                <th>Book Title</th>
                <th>Action</th>
                <th>Copies</th>
                <th>Registered By</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((r) => (
                <tr key={r.id} className="clickable-row" onClick={() => navigate(`/library/${r.book_id}`)}>
                  <td>{r.registered_at ? new Date(r.registered_at).toLocaleString() : '—'}</td>
                  <td><b className="code-badge">{r.book_code}</b></td>
                  <td>{r.book_title}</td>
                  <td><span className={`pill pill-${r.action_type.toLowerCase()}`}>{r.action_type}</span></td>
                  <td>{r.copies_count}</td>
                  <td>{r.registered_by_name}</td>
                </tr>
              ))}
              {!recent.length && (
                <tr>
                  <td colSpan="6" className="empty-cell">No registration activity recorded yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

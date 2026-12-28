import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  BookOpen, LayoutDashboard, ScanLine, Library, History,
  QrCode, FileSpreadsheet, Users, LogOut, Menu, X
} from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { isStandaloneMode } from '../services/api'

const PAGE_TITLES = {
  '/': { eyebrow: 'ANALYTICS OVERVIEW', title: 'Library Dashboard' },
  '/scan': { eyebrow: 'AI-POWERED OCR CATALOGUING', title: 'Smart Book Scanner' },
  '/library': { eyebrow: 'CATALOG MANAGEMENT', title: 'Digital Book Library' },
  '/history': { eyebrow: 'CHRONOLOGICAL AUDIT', title: 'Registration History' },
  '/qr-labels': { eyebrow: 'ACCESSION & BARCODE', title: 'QR Code & Accession' },
  '/reports': { eyebrow: 'INSTITUTIONAL EXPORTS', title: 'Reports & Export' },
  '/users': { eyebrow: 'ACCESS CONTROL', title: 'User Management' },
}

export default function AppLayout() {
  const { user, logout, canEdit, isAdmin } = useAuth()
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()

  const headerInfo =
    PAGE_TITLES[location.pathname] ||
    (location.pathname.startsWith('/library/')
      ? { eyebrow: 'BIBLIOGRAPHIC RECORD', title: 'Book Details' }
      : { eyebrow: 'BOOKSCAN AI', title: 'College Library' })

  const navItems = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, show: true },
    { to: '/scan', label: 'Scan New Book', icon: ScanLine, show: canEdit },
    { to: '/library', label: 'Book Library', icon: Library, show: true },
    { to: '/history', label: 'Registration History', icon: History, show: true },
    { to: '/qr-labels', label: 'QR & Accession', icon: QrCode, show: true },
    { to: '/reports', label: 'Reports & Export', icon: FileSpreadsheet, show: true },
    { to: '/users', label: 'User Management', icon: Users, show: isAdmin },
  ].filter((item) => item.show)

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
        <div className="brand">
          <span className="brand-icon"><BookOpen size={22} /></span>
          <div>
            <b>BookScan AI</b>
            <small>College Digital Library</small>
          </div>
          <button className="mobile-close" onClick={() => setMobileOpen(false)} aria-label="Close menu">
            <X size={18} />
          </button>
        </div>

        <div className="nav-section-label">WORKSPACE</div>
        <nav className="nav-list">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                onClick={() => setMobileOpen(false)}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </NavLink>
            )
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="user-pill">
            <div className="user-avatar">{user?.full_name?.slice(0, 2).toUpperCase() || 'LB'}</div>
            <div className="user-meta">
              <b>{user?.full_name || 'User'}</b>
              <small>{user?.role}</small>
            </div>
          </div>
          <button className="logout-btn" onClick={logout}>
            <LogOut size={16} /> Sign Out
          </button>
        </div>
      </aside>

      {mobileOpen && <div className="sidebar-overlay" onClick={() => setMobileOpen(false)} />}

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu-btn" onClick={() => setMobileOpen(true)} aria-label="Open menu">
              <Menu size={20} />
            </button>
            <div>
              <span className="eyebrow">{headerInfo.eyebrow}</span>
              <h1>{headerInfo.title}</h1>
            </div>
          </div>
          <div className="topbar-right">
            <span className={`role-badge role-${(user?.role || 'viewer').toLowerCase()}`}>
              {user?.role}
            </span>
          </div>
        </header>

        <main className="page-content">
          <Outlet />
        </main>

        <footer className="app-footer">
          <span>BookScan AI · Intelligent College Library Management System</span>
          <span>{isStandaloneMode() ? 'Browser Standalone Mode (Tesseract.js OCR)' : 'MySQL Persistent Storage · OCR-Assisted Cataloguing'}</span>
        </footer>
      </div>
    </div>
  )
}

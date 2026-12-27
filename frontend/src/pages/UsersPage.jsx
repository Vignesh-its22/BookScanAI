import { useEffect, useState } from 'react'
import { UserPlus, Trash2, Shield, X } from 'lucide-react'
import api from '../services/api'
import ConfirmModal from '../components/ConfirmModal'

export default function UsersPage() {
  const [users, setUsers] = useState([])
  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm] = useState({ username: '', full_name: '', email: '', password: '', role: 'Librarian' })
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [notice, setNotice] = useState('')

  async function loadUsers() {
    try {
      const res = await api.get('/api/users')
      setUsers(res.data || [])
    } catch (err) {
      setNotice(err.response?.data?.detail || 'Could not load users.')
    }
  }

  useEffect(() => {
    loadUsers()
  }, [])

  async function handleCreate(e) {
    e.preventDefault()
    try {
      await api.post('/api/users', form)
      setNotice(`Created user ${form.username}.`)
      setForm({ username: '', full_name: '', email: '', password: '', role: 'Librarian' })
      setShowCreate(false)
      loadUsers()
    } catch (err) {
      setNotice(err.response?.data?.detail || 'Could not create user.')
    }
  }

  async function toggleActive(u) {
    try {
      await api.put(`/api/users/${u.id}`, { is_active: u.is_active ? 0 : 1 })
      loadUsers()
    } catch (err) {
      setNotice(err.response?.data?.detail || 'Update failed.')
    }
  }

  async function changeRole(u, role) {
    try {
      await api.put(`/api/users/${u.id}`, { role })
      loadUsers()
    } catch (err) {
      setNotice(err.response?.data?.detail || 'Role update failed.')
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return
    try {
      await api.delete(`/api/users/${deleteTarget.id}`)
      setDeleteTarget(null)
      loadUsers()
    } catch (err) {
      setNotice(err.response?.data?.detail || 'Delete failed.')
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
        <div className="toolbar-row">
          <div>
            <h3><Shield size={18} /> Institutional User Accounts</h3>
            <p className="muted">Manage Administrator, Librarian, and Viewer access roles</p>
          </div>
          <button className="btn btn-primary" onClick={() => setShowCreate(true)}>
            <UserPlus size={16} /> Add User
          </button>
        </div>

        <div className="table-wrap" style={{ marginTop: 14 }}>
          <table>
            <thead>
              <tr><th>Username</th><th>Full Name</th><th>Email</th><th>Role</th><th>Status</th><th>Created</th><th>Action</th></tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td><b>{u.username}</b></td>
                  <td>{u.full_name}</td>
                  <td>{u.email}</td>
                  <td>
                    <select value={u.role} onChange={(e) => changeRole(u, e.target.value)}>
                      <option value="Administrator">Administrator</option>
                      <option value="Librarian">Librarian</option>
                      <option value="Viewer">Viewer</option>
                    </select>
                  </td>
                  <td>
                    <button className={`pill ${u.is_active ? 'pill-registered' : 'pill-deleted'}`} onClick={() => toggleActive(u)}>
                      {u.is_active ? 'Active' : 'Disabled'}
                    </button>
                  </td>
                  <td>{u.created_at ? new Date(u.created_at).toLocaleDateString() : '—'}</td>
                  <td>
                    <button className="icon-btn danger" onClick={() => setDeleteTarget(u)}><Trash2 size={15} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {showCreate && (
        <div className="modal-backdrop">
          <form className="modal-card modal-sm" onSubmit={handleCreate}>
            <div className="modal-head">
              <h3>Create New User</h3>
              <button type="button" className="icon-btn" onClick={() => setShowCreate(false)}><X size={18} /></button>
            </div>
            <label className="form-field"><span>Username *</span><input required value={form.username} onChange={(e) => setForm((p) => ({ ...p, username: e.target.value }))} /></label>
            <label className="form-field"><span>Full Name *</span><input required value={form.full_name} onChange={(e) => setForm((p) => ({ ...p, full_name: e.target.value }))} /></label>
            <label className="form-field"><span>Email *</span><input type="email" required value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} /></label>
            <label className="form-field"><span>Password *</span><input type="password" minLength={6} required value={form.password} onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))} /></label>
            <label className="form-field">
              <span>Role</span>
              <select value={form.role} onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}>
                <option value="Administrator">Administrator</option>
                <option value="Librarian">Librarian</option>
                <option value="Viewer">Viewer</option>
              </select>
            </label>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setShowCreate(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Create User</button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={!!deleteTarget}
        title="Delete User"
        message={`Permanently delete user "${deleteTarget?.username}"?`}
        confirmLabel="Delete"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}

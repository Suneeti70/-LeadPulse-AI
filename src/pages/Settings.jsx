import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LogOut, Save, Shield } from 'lucide-react'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import { Panel } from '../components/ui.jsx'

export default function Settings() {
  const { user, setUser, refreshUser } = useAuth()
  const navigate = useNavigate()
  const [profile, setProfile] = useState({ name: user?.name || '', email: user?.email || '' })
  const [passwords, setPasswords] = useState({ current_password: '', new_password: '', confirm: '' })
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (user) setProfile({ name: user.name || '', email: user.email || '' })
  }, [user])

  async function saveProfile(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    setSaving(true)
    try {
      const result = await api('/api/auth/profile', { method: 'PATCH', body: profile })
      setUser(result.user)
      setNotice('Profile updated.')
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function savePassword(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    if (passwords.new_password !== passwords.confirm) {
      setError('New password and confirmation do not match.')
      return
    }
    setSaving(true)
    try {
      const result = await api('/api/auth/password', {
        method: 'POST',
        body: {
          current_password: passwords.current_password,
          new_password: passwords.new_password,
        },
      })
      setPasswords({ current_password: '', new_password: '', confirm: '' })
      setNotice(result.message)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function logout() {
    try {
      await api('/api/auth/logout', { method: 'POST' })
    } finally {
      setUser(null)
      navigate('/login', { replace: true })
    }
  }

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-slate-800">Settings</h1>
        <p className="text-xs text-muted mt-1">Account details for the currently signed-in user.</p>
      </div>
      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {notice && <div className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-700">{notice}</div>}

      <Panel title="Profile">
        <form className="grid grid-cols-1 md:grid-cols-2 gap-4" onSubmit={saveProfile}>
          <label className="text-sm space-y-1">
            <span className="font-medium text-slate-700">Full name</span>
            <input className="input w-full" value={profile.name} onChange={(event) => setProfile({ ...profile, name: event.target.value })} required />
          </label>
          <label className="text-sm space-y-1">
            <span className="font-medium text-slate-700">Email</span>
            <input className="input w-full" type="email" value={profile.email} onChange={(event) => setProfile({ ...profile, email: event.target.value })} required />
          </label>
          <div className="md:col-span-2 text-xs text-muted">Account created: {user?.created_at || 'Not available'}</div>
          <div>
            <button className="btn btn-primary" type="submit" disabled={saving}><Save size={14}/>{saving ? 'Saving…' : 'Save profile'}</button>
          </div>
        </form>
      </Panel>

      <Panel title="Change password">
        <form className="grid grid-cols-1 md:grid-cols-2 gap-4" onSubmit={savePassword}>
          <label className="text-sm space-y-1 md:col-span-2">
            <span className="font-medium text-slate-700">Current password</span>
            <input className="input w-full" type="password" value={passwords.current_password} onChange={(event) => setPasswords({ ...passwords, current_password: event.target.value })} required />
          </label>
          <label className="text-sm space-y-1">
            <span className="font-medium text-slate-700">New password</span>
            <input className="input w-full" type="password" minLength={8} value={passwords.new_password} onChange={(event) => setPasswords({ ...passwords, new_password: event.target.value })} required />
          </label>
          <label className="text-sm space-y-1">
            <span className="font-medium text-slate-700">Confirm new password</span>
            <input className="input w-full" type="password" minLength={8} value={passwords.confirm} onChange={(event) => setPasswords({ ...passwords, confirm: event.target.value })} required />
          </label>
          <div className="md:col-span-2">
            <button className="btn btn-primary" type="submit" disabled={saving}><Shield size={14}/>Update password</button>
          </div>
        </form>
      </Panel>

      <Panel title="Session">
        <p className="text-sm text-slate-600 mb-3">Sign out of this browser session. Your SQLite data stays on this computer.</p>
        <button className="btn" type="button" onClick={logout}><LogOut size={14}/>Log out</button>
        <button className="btn ml-2" type="button" onClick={refreshUser}>Refresh account</button>
      </Panel>
    </div>
  )
}

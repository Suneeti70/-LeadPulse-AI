import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Activity as ActivityIcon, RefreshCw, Clock3, UserRound, AlertCircle } from 'lucide-react'
import { api } from '../api.js'

function formatDate(value) {
  if (!value) return 'Unknown time'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

function eventStyle(type = '') {
  if (type.toLowerCase().includes('created') || type.toLowerCase().includes('imported')) return 'bg-emerald-50 text-emerald-700'
  if (type.toLowerCase().includes('status')) return 'bg-indigo-50 text-indigo-700'
  if (type.toLowerCase().includes('notes')) return 'bg-amber-50 text-amber-700'
  if (type.toLowerCase().includes('score')) return 'bg-violet-50 text-violet-700'
  if (type.toLowerCase().includes('follow')) return 'bg-sky-50 text-sky-700'
  return 'bg-slate-100 text-slate-700'
}

export default function Activity() {
  const navigate = useNavigate()
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [query, setQuery] = useState('')

  async function loadEvents() {
    setLoading(true)
    setError('')
    try {
      const data = await api('/api/activity?limit=200')
      setEvents(Array.isArray(data) ? data : [])
    } catch (err) {
      setError(err.message || 'Could not connect to the backend.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadEvents() }, [])

  const types = useMemo(
    () => [...new Set(events.map((event) => event.activity_type).filter(Boolean))],
    [events]
  )
  const filtered = events.filter((event) => {
    const matchesType = !typeFilter || event.activity_type === typeFilter
    const haystack = `${event.lead_name || ''} ${event.lead_email || ''} ${event.details || ''}`.toLowerCase()
    return matchesType && (!query || haystack.includes(query.toLowerCase()))
  })

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-800">Activity Tracking</h2>
          <p className="text-sm text-muted mt-1">A history of lead changes recorded for your account.</p>
        </div>
        <button className="btn flex items-center justify-center gap-2" onClick={loadEvents} disabled={loading}>
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''}/> Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="card p-4"><div className="text-xs text-muted">Events loaded</div><div className="text-2xl font-bold mt-1 text-slate-800">{loading ? '—' : events.length}</div></div>
        <div className="card p-4"><div className="text-xs text-muted">Lead creations / imports</div><div className="text-2xl font-bold mt-1 text-slate-800">{loading ? '—' : events.filter((event) => /created|imported/i.test(event.activity_type || '')).length}</div></div>
        <div className="card p-4"><div className="text-xs text-muted">Status and notes updates</div><div className="text-2xl font-bold mt-1 text-slate-800">{loading ? '—' : events.filter((event) => /status|notes/i.test(event.activity_type || '')).length}</div></div>
      </div>

      <div className="flex flex-wrap gap-2">
        <input className="input w-56" placeholder="Filter by lead or details" value={query} onChange={(event) => setQuery(event.target.value)} />
        <select className="input" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
          <option value="">All activity types</option>
          {types.map((type) => <option key={type} value={type}>{type}</option>)}
        </select>
      </div>

      <section className="card p-4 md:p-5">
        <div className="flex items-center gap-2 mb-4">
          <ActivityIcon size={18} className="text-indigo-600"/>
          <h3 className="font-semibold text-slate-800">Recent events</h3>
          <span className="ml-auto text-xs text-muted">{filtered.length} shown</span>
        </div>
        {loading ? <p className="text-sm text-muted py-8 text-center">Loading activity history…</p> : error ? (
          <div className="flex items-center gap-2 text-sm text-rose-700 bg-rose-50 rounded-xl p-4"><AlertCircle size={17}/>{error}</div>
        ) : filtered.length === 0 ? (
          <div className="py-10 text-center">
            <ActivityIcon size={28} className="mx-auto text-slate-300"/>
            <p className="font-semibold text-slate-700 mt-2">No activity recorded yet</p>
            <p className="text-sm text-muted mt-1">Create a lead or update a lead's status or notes to see events here.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((event) => (
              <button key={event.id} className="py-4 first:pt-1 last:pb-1 flex gap-3 items-start w-full text-left" onClick={() => navigate(`/leads/${event.lead_id}`)}>
                <div className="h-9 w-9 rounded-xl bg-slate-50 border border-slate-100 grid place-items-center shrink-0"><Clock3 size={16} className="text-slate-500"/></div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`text-xs font-semibold rounded-full px-2.5 py-1 ${eventStyle(event.activity_type)}`}>{event.activity_type}</span>
                    <span className="text-xs text-muted">{formatDate(event.created_at)}</span>
                  </div>
                  <p className="text-sm font-semibold text-slate-800 mt-2">{event.lead_name || 'Unknown lead'}</p>
                  {event.lead_email && <p className="text-xs text-muted mt-0.5">{event.lead_email}</p>}
                  {event.details && <p className="text-sm text-slate-600 mt-1">{event.details}</p>}
                </div>
                <UserRound size={16} className="text-slate-300 shrink-0 mt-1"/>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

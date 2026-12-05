import { useEffect, useMemo, useState } from 'react'
import { CalendarClock, CheckCircle2, CirclePlus, RefreshCw, Trash2, ClipboardList, Pencil } from 'lucide-react'
import { Panel } from '../components/ui.jsx'
import { api } from '../api.js'

const today = () => new Date().toLocaleDateString('en-CA')

function dateLabel(value) {
  if (!value) return 'No due date'
  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

export default function Followups() {
  const [leads, setLeads] = useState([])
  const [tasks, setTasks] = useState([])
  const [form, setForm] = useState({ lead_id: '', title: '', due_date: today(), notes: '' })
  const [editing, setEditing] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [filter, setFilter] = useState('all')

  async function loadData() {
    setLoading(true)
    setError('')
    try {
      const [leadData, taskData] = await Promise.all([api('/api/leads'), api('/api/followups')])
      setLeads(leadData)
      setTasks(taskData)
      setForm((current) => ({ ...current, lead_id: current.lead_id || (leadData[0] ? String(leadData[0].id) : '') }))
    } catch (err) {
      setError(err.message || 'Could not connect to the backend.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadData() }, [])

  const pending = useMemo(() => tasks.filter((task) => task.status === 'Pending'), [tasks])
  const completed = useMemo(() => tasks.filter((task) => task.status === 'Completed'), [tasks])
  const overdue = pending.filter((task) => task.due_date < today())
  const upcoming = pending.filter((task) => task.due_date >= today())

  async function createTask(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    if (!form.lead_id || !form.title.trim() || !form.due_date) {
      setError('Choose a lead, enter a task title, and select a due date.')
      return
    }
    setSaving(true)
    try {
      const result = await api('/api/followups', { method: 'POST', body: { ...form, lead_id: Number(form.lead_id) } })
      setTasks((current) => [result, ...current])
      setForm((current) => ({ ...current, title: '', notes: '' }))
      setNotice('Follow-up saved successfully.')
    } catch (err) {
      setError(err.message || 'Could not save follow-up.')
    } finally {
      setSaving(false)
    }
  }

  async function updateTask(task, updates) {
    setError('')
    setNotice('')
    try {
      const result = await api(`/api/followups/${task.id}`, { method: 'PATCH', body: updates })
      setTasks((current) => current.map((item) => item.id === result.id ? result : item))
      setNotice(updates.status === 'Completed' ? 'Follow-up marked completed.' : 'Follow-up updated.')
      setEditing(null)
    } catch (err) {
      setError(err.message || 'Could not update follow-up.')
    }
  }

  async function deleteTask(task) {
    if (!window.confirm(`Delete the follow-up “${task.title}”?`)) return
    setError('')
    try {
      await api(`/api/followups/${task.id}`, { method: 'DELETE' })
      setTasks((current) => current.filter((item) => item.id !== task.id))
      setNotice('Follow-up deleted.')
    } catch (err) {
      setError(err.message || 'Could not delete follow-up.')
    }
  }

  function TaskList({ title, items, isCompleted = false }) {
    return (
      <Panel title={`${title} (${items.length})`}>
        {items.length === 0 ? <p className="text-sm text-muted">No {title.toLowerCase()}.</p> : (
          <div className="space-y-3">
            {items.map((task) => {
              const isOverdue = !isCompleted && task.due_date < today()
              const isEditing = editing === task.id
              return (
                <div key={task.id} className="rounded-xl border border-slate-200 p-4">
                  {isEditing ? (
                    <form className="space-y-3" onSubmit={(event) => {
                      event.preventDefault()
                      const data = new FormData(event.target)
                      updateTask(task, {
                        title: String(data.get('title') || ''),
                        due_date: String(data.get('due_date') || ''),
                        notes: String(data.get('notes') || ''),
                      })
                    }}>
                      <input className="input w-full" name="title" defaultValue={task.title} required />
                      <input className="input w-full" type="date" name="due_date" defaultValue={task.due_date} required />
                      <textarea className="input w-full" name="notes" defaultValue={task.notes || ''} />
                      <div className="flex gap-2">
                        <button className="btn btn-primary" type="submit">Save changes</button>
                        <button className="btn" type="button" onClick={() => setEditing(null)}>Cancel</button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className={`font-semibold ${isCompleted ? 'text-slate-500 line-through' : 'text-slate-800'}`}>{task.title}</h3>
                          {isOverdue && <span className="rounded-full bg-red-50 px-2 py-1 text-xs font-semibold text-red-700">Overdue</span>}
                          {isCompleted && <span className="rounded-full bg-green-50 px-2 py-1 text-xs font-semibold text-green-700">Completed</span>}
                        </div>
                        <p className="mt-1 text-sm text-slate-600">{task.lead_name} · {task.lead_email}</p>
                        <p className={`mt-2 flex items-center gap-2 text-xs ${isOverdue ? 'text-red-600' : 'text-slate-500'}`}><CalendarClock size={14}/> Due {dateLabel(task.due_date)}</p>
                        {task.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{task.notes}</p>}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button className="btn" onClick={() => setEditing(task.id)}><Pencil size={14}/> Edit</button>
                        {!isCompleted && <button className="btn" onClick={() => updateTask(task, { status: 'Completed' })}><CheckCircle2 size={14}/> Complete</button>}
                        {isCompleted && <button className="btn" onClick={() => updateTask(task, { status: 'Pending' })}>Reopen</button>}
                        <button className="btn" title="Delete follow-up" onClick={() => deleteTask(task)}><Trash2 size={14}/></button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </Panel>
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Follow-ups</h1>
          <p className="mt-1 text-xs text-muted">Create and track follow-up tasks for your leads. Tasks are saved in SQLite.</p>
        </div>
        <button className="btn" onClick={loadData}><RefreshCw size={14}/> Refresh</button>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Panel><div className="flex items-center gap-3"><ClipboardList className="text-indigo-600" size={22}/><div><p className="text-xs text-muted">Pending</p><p className="text-2xl font-bold text-slate-800">{pending.length}</p></div></div></Panel>
        <Panel><div className="flex items-center gap-3"><CalendarClock className="text-red-600" size={22}/><div><p className="text-xs text-muted">Overdue</p><p className="text-2xl font-bold text-slate-800">{overdue.length}</p></div></div></Panel>
        <Panel><div className="flex items-center gap-3"><CheckCircle2 className="text-green-600" size={22}/><div><p className="text-xs text-muted">Completed</p><p className="text-2xl font-bold text-slate-800">{completed.length}</p></div></div></Panel>
      </div>
      <Panel title="Create a follow-up">
        {leads.length === 0 ? <p className="text-sm text-muted">Add a lead before creating a follow-up.</p> : (
          <form onSubmit={createTask} className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="space-y-1 text-sm"><span className="font-medium text-slate-700">Lead</span>
              <select className="input w-full" value={form.lead_id} onChange={(event) => setForm({ ...form, lead_id: event.target.value })} required>
                <option value="">Select a lead</option>
                {leads.map((lead) => <option key={lead.id} value={lead.id}>{lead.name} — {lead.email}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-sm"><span className="font-medium text-slate-700">Due date</span>
              <input className="input w-full" type="date" value={form.due_date} onChange={(event) => setForm({ ...form, due_date: event.target.value })} required />
            </label>
            <label className="space-y-1 text-sm md:col-span-2"><span className="font-medium text-slate-700">Task title</span>
              <input className="input w-full" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="e.g. Call to discuss property requirements" maxLength={200} required />
            </label>
            <label className="space-y-1 text-sm md:col-span-2"><span className="font-medium text-slate-700">Notes (optional)</span>
              <textarea className="input w-full" rows={3} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Add details for this follow-up" />
            </label>
            <div className="md:col-span-2"><button className="btn btn-primary" type="submit" disabled={saving}><CirclePlus size={15}/>{saving ? 'Saving…' : 'Save follow-up'}</button></div>
          </form>
        )}
      </Panel>
      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {notice && <div className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-700">{notice}</div>}
      <div className="flex gap-2">
        {[['all', 'All pending'], ['upcoming', 'Upcoming'], ['overdue', 'Overdue'], ['completed', 'Completed']].map(([key, label]) => (
          <button key={key} className={`btn ${filter === key ? 'btn-primary' : ''}`} onClick={() => setFilter(key)}>{label}</button>
        ))}
      </div>
      {loading ? <p className="text-sm text-muted">Loading follow-ups...</p> : (
        <div className="space-y-4">
          {filter !== 'completed' && filter !== 'overdue' && <TaskList title="Upcoming follow-ups" items={upcoming} />}
          {filter !== 'completed' && filter !== 'upcoming' && <TaskList title="Overdue follow-ups" items={overdue} />}
          {filter === 'all' || filter === 'completed' ? <TaskList title="Completed follow-ups" items={completed} isCompleted /> : null}
        </div>
      )}
    </div>
  )
}

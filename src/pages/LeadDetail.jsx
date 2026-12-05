import { useEffect, useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Mail, Wallet, Activity, CalendarDays, Save, Trash2, Gauge } from 'lucide-react'
import { SOURCES, STATUSES, FEATURE_DEFAULTS as emptyFeatures, FEATURE_FIELDS as featureFields, toModelPayload } from '../features.js'
import { Badge, Panel } from '../components/ui.jsx'
import { api, leadId } from '../api.js'

export default function LeadDetail() {
  const { id } = useParams()
  const databaseId = leadId(id)
  const navigate = useNavigate()
  const [lead, setLead] = useState(null)
  const [form, setForm] = useState({ name: '', email: '', source: 'Website', budget: '', status: 'New', notes: '' })
  const [features, setFeatures] = useState(emptyFeatures)
  const [msg, setMsg] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    async function loadLead() {
      setLoading(true)
      try {
        const found = await api(`/api/leads/${databaseId}`)
        if (active) {
          setLead(found)
          setForm({
            name: found.name || '',
            email: found.email || '',
            source: found.source || 'Website',
            budget: found.budget || '',
            status: found.status || 'New',
            notes: found.notes || '',
          })
          setFeatures({ ...emptyFeatures, ...(found.ml_features || {}) })
          setMsg('')
        }
      } catch (error) {
        if (active) {
          setLead(null)
          setMsg(error.message)
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    loadLead()
    return () => { active = false }
  }, [databaseId])

  async function saveLead(event) {
    event.preventDefault()
    setSaving(true)
    setMsg('')
    try {
      const result = await api(`/api/leads/${databaseId}`, { method: 'PATCH', body: form })
      setLead((previous) => ({ ...previous, ...result }))
      setMsg('Lead details saved successfully.')
    } catch (error) {
      setMsg(error.message)
    } finally {
      setSaving(false)
    }
  }

  async function rescore(event) {
    event.preventDefault()
    setSaving(true)
    setMsg('')
    try {
      const payload = toModelPayload(features)
      const result = await api(`/api/leads/${databaseId}/rescore`, { method: 'POST', body: payload })
      setLead((previous) => ({ ...previous, ...result }))
      setMsg(`Score recalculated: ${result.score} (${result.category}).`)
    } catch (error) {
      setMsg(error.message)
    } finally {
      setSaving(false)
    }
  }

  async function deleteLead() {
    if (!window.confirm(`Delete lead “${lead.name}”? This also removes related activity and follow-ups.`)) return
    try {
      await api(`/api/leads/${databaseId}`, { method: 'DELETE' })
      navigate('/leads')
    } catch (error) {
      setMsg(error.message)
    }
  }

  if (loading) return <div className="card p-8 text-center text-muted">Loading lead profile…</div>
  if (!lead) return <div className="card p-8 text-center"><p className="font-semibold">Lead not found</p><p className="text-sm text-muted mt-2">{msg}</p><Link className="btn mt-4" to="/leads"><ArrowLeft size={14}/> Back to leads</Link></div>

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/leads" className="btn w-fit"><ArrowLeft size={14}/> Back to lead pipeline</Link>
        <button className="btn" onClick={deleteLead}><Trash2 size={14}/> Delete lead</button>
      </div>
      <section className="rounded-2xl bg-gradient-to-r from-[#171f3a] to-[#5145e5] p-6 md:p-8 text-white">
        <div className="flex flex-col md:flex-row md:items-center gap-5">
          <div className="h-16 w-16 rounded-2xl bg-white/15 border border-white/20 grid place-items-center text-xl font-bold">{lead.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</div>
          <div className="flex-1 min-w-0">
            <div className="text-[10px] uppercase tracking-widest text-indigo-200 font-bold">Lead profile</div>
            <h1 className="text-2xl font-bold mt-1">{lead.name}</h1>
            <p className="text-sm text-indigo-100 mt-1">{lead.email}</p>
          </div>
          <div className="rounded-2xl border border-white/15 bg-white/10 p-4 min-w-[150px]">
            <div className="text-[10px] text-indigo-100">Intent score</div>
            <div className="flex items-baseline gap-1 mt-1"><span className="text-4xl font-bold">{lead.score}</span><span className="text-sm text-indigo-100">/100</span></div>
            <div className="mt-2"><Badge category={lead.category}/></div>
          </div>
        </div>
      </section>
      {msg && <p className={`text-xs ${msg.toLowerCase().includes('success') || msg.toLowerCase().includes('recalculated') ? 'text-emerald-600' : 'text-rose-600'}`}>{msg}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Panel title="Lead information">
          <form className="space-y-3" onSubmit={saveLead}>
            <label className="block text-xs font-semibold text-slate-600">Name<input className="input w-full mt-1" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label>
            <label className="block text-xs font-semibold text-slate-600">Email<input className="input w-full mt-1" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required /></label>
            <label className="block text-xs font-semibold text-slate-600">Source
              <select className="input w-full mt-1" value={form.source} onChange={(event) => setForm({ ...form, source: event.target.value })}>
                {[form.source, ...SOURCES.filter((item) => item !== form.source)].map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            <label className="block text-xs font-semibold text-slate-600">Budget<input className="input w-full mt-1" value={form.budget} onChange={(event) => setForm({ ...form, budget: event.target.value })} required /></label>
            <button className="btn btn-primary" type="submit" disabled={saving}><Save size={14}/>Save details</button>
          </form>
        </Panel>
        <Panel title="Pipeline status">
          <label className="block text-xs font-semibold text-slate-600 mb-2">Update lead status</label>
          <select className="input w-full" value={form.status} disabled={saving} onChange={(event) => {
            const status = event.target.value
            setForm((current) => ({ ...current, status }))
            api(`/api/leads/${databaseId}`, { method: 'PATCH', body: { status } })
              .then((result) => {
                setLead((previous) => ({ ...previous, ...result }))
                setMsg('Status saved successfully.')
              })
              .catch((error) => setMsg(error.message))
          }}>
            {STATUSES.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
          <div className="mt-4 rounded-xl bg-slate-50 border border-slate-100 p-4">
            <div className="text-[10px] text-muted">Last activity</div>
            <div className="text-xs font-semibold mt-1">{lead.last_activity || 'No activity recorded'}</div>
          </div>
          <div className="mt-4 space-y-2 text-xs text-muted">
            <div className="flex items-center gap-2"><Mail size={14}/> {lead.email}</div>
            <div className="flex items-center gap-2"><Activity size={14}/> {lead.source}</div>
            <div className="flex items-center gap-2"><Wallet size={14}/> {lead.budget}</div>
            <div className="flex items-center gap-2"><CalendarDays size={14}/> Created {lead.created}</div>
          </div>
        </Panel>
        <Panel title="AI score overview">
          <div className="flex items-center gap-4">
            <div className="h-24 w-24 rounded-full grid place-items-center shrink-0" style={{ background: `conic-gradient(#5145e5 ${lead.score * 3.6}deg, #e9eaf5 0deg)` }}>
              <div className="h-[74px] w-[74px] rounded-full bg-white grid place-items-center"><span className="text-xl font-bold text-slate-800">{lead.score}</span></div>
            </div>
            <div>
              <Badge category={lead.category}/>
              <p className="text-xs text-muted leading-relaxed mt-2">
                {lead.category === 'Hot' ? 'High-priority prospect. Consider prompt follow-up.' : lead.category === 'Warm' ? 'Potential prospect. Follow up and qualify their needs.' : 'Lower current intent score. Continue nurturing and monitor activity.'}
              </p>
            </div>
          </div>
          <p className="text-[10px] text-muted mt-4">Hot is 75+, Warm is 40–74, Cold is below 40. This uses the saved Random Forest model.</p>
        </Panel>
      </div>

      <Panel title="Recalculate ML score">
        <p className="text-xs text-muted mb-4">Enter the 15 bank-marketing features expected by the trained model. Defaults are only starting values; the prediction uses whatever you submit.</p>
        <form className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" onSubmit={rescore}>
          {featureFields.map((field) => (
            <label key={field.key} className="block text-sm">
              <span className="block mb-1 text-muted">{field.label}</span>
              {field.options ? (
                <select className="input w-full" value={features[field.key]} onChange={(event) => setFeatures({ ...features, [field.key]: event.target.value })}>
                  {field.options.map((option) => <option key={option} value={option}>{option}</option>)}
                </select>
              ) : (
                <input className="input w-full" type={field.type} required value={features[field.key]} onChange={(event) => setFeatures({ ...features, [field.key]: event.target.value })} />
              )}
            </label>
          ))}
          <div className="sm:col-span-2 lg:col-span-3">
            <button className="btn btn-primary" type="submit" disabled={saving}><Gauge size={14}/>{saving ? 'Scoring…' : 'Recalculate score'}</button>
          </div>
        </form>
      </Panel>

      <Panel title="Notes">
        <textarea className="input w-full !h-24 py-3" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Add notes about this lead…"/>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mt-3">
          <p className="text-[10px] text-muted">Notes are saved to the local SQLite database.</p>
          <button className="btn btn-primary w-fit" type="button" disabled={saving} onClick={() => {
            setSaving(true)
            api(`/api/leads/${databaseId}`, { method: 'PATCH', body: { notes: form.notes } })
              .then((result) => {
                setLead((previous) => ({ ...previous, ...result }))
                setMsg('Notes saved successfully.')
              })
              .catch((error) => setMsg(error.message))
              .finally(() => setSaving(false))
          }}>
            <Save size={14}/>Save Notes
          </button>
        </div>
      </Panel>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel title="Activity history">
          {!lead.activities?.length ? (
            <p className="text-sm text-muted">No activity recorded for this lead yet.</p>
          ) : (
            <div className="space-y-3">
              {lead.activities.map((event) => (
                <div key={event.id} className="rounded-xl border border-slate-100 p-3">
                  <p className="text-xs font-semibold text-slate-800">{event.activity_type}</p>
                  <p className="text-[11px] text-muted mt-1">{event.created_at}</p>
                  {event.details && <p className="text-xs text-slate-600 mt-1">{event.details}</p>}
                </div>
              ))}
            </div>
          )}
        </Panel>
        <Panel title="Follow-ups">
          {!lead.followups?.length ? (
            <p className="text-sm text-muted">No follow-ups for this lead. Create one from the Follow-ups page.</p>
          ) : (
            <div className="space-y-3">
              {lead.followups.map((task) => (
                <div key={task.id} className="rounded-xl border border-slate-100 p-3">
                  <p className="text-xs font-semibold text-slate-800">{task.title}</p>
                  <p className="text-[11px] text-muted mt-1">{task.status} · due {task.due_date}</p>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  )
}

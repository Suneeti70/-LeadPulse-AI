import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, Download, Plus, Trash2, Upload } from 'lucide-react'
import { SOURCES, STATUSES, FEATURE_DEFAULTS, FEATURE_FIELDS, toModelPayload } from '../features.js'
import { Badge } from '../components/ui.jsx'
import { api, formatLead, leadId } from '../api.js'

const PAGE = 8
const blank = { q: '', cat: '', source: '', status: '', sort: 'score' }

export default function Leads() {
  const nav = useNavigate()
  const [showForm, setShowForm] = useState(false)
  const [allLeads, setAllLeads] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [f, setF] = useState(blank)
  const [page, setPage] = useState(0)
  const [sel, setSel] = useState([])
  const blankLead = { name: '', email: '', source: 'Website', budget: '' }
  const [newLead, setNewLead] = useState(blankLead)
  const [newFeatures, setNewFeatures] = useState(FEATURE_DEFAULTS)
  const [saving, setSaving] = useState(false)

  async function loadSavedLeads() {
    setLoading(true)
    setError('')
    try {
      const savedLeads = await api('/api/leads')
      setAllLeads((savedLeads || []).map(formatLead))
    } catch (err) {
      setError(err.message || 'Could not load leads.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadSavedLeads()
  }, [])

  const set = (key, value) => {
    setF({ ...f, [key]: value })
    setPage(0)
  }

  const rows = useMemo(() => {
    const q = f.q.toLowerCase()
    return allLeads
      .filter((lead) =>
        (!q || lead.name.toLowerCase().includes(q) || lead.email.toLowerCase().includes(q)) &&
        (!f.cat || lead.category === f.cat) &&
        (!f.source || lead.source === f.source) &&
        (!f.status || lead.status === f.status)
      )
      .sort((a, b) => (f.sort === 'score' ? b.score - a.score : String(b.created).localeCompare(String(a.created))))
  }, [allLeads, f])

  const pages = Math.max(1, Math.ceil(rows.length / PAGE))
  const view = rows.slice(page * PAGE, page * PAGE + PAGE)

  const exportCsv = () => {
    const csv = [
      'Name,Email,Source,Budget,Score,Category,Status',
      ...rows.map((lead) =>
        [lead.name, lead.email, lead.source, lead.budget, lead.score, lead.category, lead.status]
          .map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`)
          .join(',')
      ),
    ].join('\n')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    link.download = 'leads.csv'
    link.click()
    URL.revokeObjectURL(link.href)
  }

  async function handleAddLead(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    setSaving(true)
    try {
      const savedLead = await api('/api/leads', {
        method: 'POST',
        body: {
          name: newLead.name.trim(),
          email: newLead.email.trim(),
          source: newLead.source,
          budget: newLead.budget.trim(),
          status: 'New',
          ml_features: toModelPayload(newFeatures),
        },
      })
      setAllLeads((previous) => [formatLead(savedLead), ...previous])
      setF(blank)
      setPage(0)
      setNewLead(blankLead)
      setNewFeatures(FEATURE_DEFAULTS)
      setShowForm(false)
      setNotice(`Lead saved and scored by the AI model: ${savedLead.score} (${savedLead.category}).`)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function handleStatusChange(lead, newStatus) {
    try {
      const result = await api(`/api/leads/${leadId(lead.id)}`, {
        method: 'PATCH',
        body: { status: newStatus },
      })
      setAllLeads((previous) => previous.map((item) => (item.id === lead.id ? formatLead(result) : item)))
    } catch (err) {
      alert(`Could not update status: ${err.message}`)
    }
  }

  async function deleteSelected() {
    if (!sel.length) return
    if (!window.confirm(`Delete ${sel.length} selected lead(s)? This cannot be undone.`)) return
    setError('')
    try {
      for (const id of sel) {
        await api(`/api/leads/${leadId(id)}`, { method: 'DELETE' })
      }
      setAllLeads((previous) => previous.filter((lead) => !sel.includes(lead.id)))
      setSel([])
      setNotice('Selected leads deleted.')
    } catch (err) {
      setError(err.message)
    }
  }

  async function importCsv(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const csv = await file.text()
    setError('')
    try {
      const result = await api('/api/leads/import', { method: 'POST', body: { csv } })
      setNotice(`CSV import finished. Imported ${result.imported}, skipped ${result.skipped}.`)
      if (result.errors?.length) setError(result.errors.join(' '))
      await loadSavedLeads()
    } catch (err) {
      setError(err.message)
    }
  }

  const Sel = ({ k, label, opts }) => (
    <select className="input" aria-label={label} value={f[k]} onChange={(event) => set(k, event.target.value)}>
      <option value="">{label}</option>
      {opts.map((option) => <option key={option} value={option}>{option}</option>)}
    </select>
  )

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search size={14} className="absolute left-2 top-2 text-muted" />
          <input className="input pl-7 w-56" placeholder="Search name or email" value={f.q} onChange={(event) => set('q', event.target.value)} />
        </div>
        <Sel k="cat" label="All categories" opts={['Hot', 'Warm', 'Cold']} />
        <Sel k="source" label="All sources" opts={SOURCES} />
        <Sel k="status" label="All statuses" opts={STATUSES} />
        <select className="input" aria-label="Sort" value={f.sort} onChange={(event) => set('sort', event.target.value)}>
          <option value="score">Sort: Intent score</option>
          <option value="created">Sort: Newest</option>
        </select>
        <button className="btn" onClick={() => { setF(blank); setPage(0) }}>Clear filters</button>
        <div className="ml-auto flex flex-wrap gap-2">
          <label className="btn cursor-pointer">
            <Upload size={14}/> Import CSV
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={importCsv} />
          </label>
          <button className="btn" onClick={exportCsv}><Download size={14}/> Export CSV</button>
          <button className="btn btn-primary" onClick={() => setShowForm(true)}><Plus size={14}/> Add Lead</button>
        </div>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {notice && <div className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-700">{notice}</div>}

      {showForm && (
        <div className="card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Add New Lead</h2>
            <button className="btn" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
          <form className="grid grid-cols-1 md:grid-cols-2 gap-4" onSubmit={handleAddLead}>
            <div>
              <label className="block text-sm mb-1">Full Name</label>
              <input className="input w-full" value={newLead.name} onChange={(event) => setNewLead({ ...newLead, name: event.target.value })} placeholder="Enter full name" required />
            </div>
            <div>
              <label className="block text-sm mb-1">Email</label>
              <input className="input w-full" type="email" value={newLead.email} onChange={(event) => setNewLead({ ...newLead, email: event.target.value })} placeholder="Enter email address" required />
            </div>
            <div>
              <label className="block text-sm mb-1">Source</label>
              <select className="input w-full" value={newLead.source} onChange={(event) => setNewLead({ ...newLead, source: event.target.value })}>
                {SOURCES.map((source) => <option key={source} value={source}>{source}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm mb-1">Budget</label>
              <input className="input w-full" value={newLead.budget} onChange={(event) => setNewLead({ ...newLead, budget: event.target.value })} placeholder="e.g. ₹50L – ₹70L" required />
            </div>
            <div className="md:col-span-2 border-t pt-4">
              <h3 className="text-sm font-semibold">AI scoring inputs</h3>
              <p className="text-xs text-muted mb-3">These 15 fields are the features the model was trained on. The intent score and Hot/Warm/Cold category are calculated from them when you save.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {FEATURE_FIELDS.map((field) => (
                  <div key={field.key}>
                    <label className="block text-xs mb-1">{field.label}</label>
                    {field.options ? (
                      <select className="input w-full" value={newFeatures[field.key]} onChange={(event) => setNewFeatures({ ...newFeatures, [field.key]: event.target.value })}>
                        {field.options.map((option) => <option key={option} value={option}>{option}</option>)}
                      </select>
                    ) : (
                      <input className="input w-full" type="number" required value={newFeatures[field.key]} onChange={(event) => setNewFeatures({ ...newFeatures, [field.key]: event.target.value })} />
                    )}
                  </div>
                ))}
              </div>
            </div>
            <div className="md:col-span-2 flex gap-2">
              <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Scoring…' : 'Score & Save Lead'}</button>
              <button type="button" className="btn" onClick={() => setShowForm(false)}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      {sel.length > 0 && (
        <div className="card px-3 py-2 text-xs flex gap-3 items-center">
          {sel.length} selected
          <button className="btn" onClick={() => setSel([])}>Deselect</button>
          <button className="btn" onClick={deleteSelected}><Trash2 size={14}/> Delete selected</button>
        </div>
      )}

      <div className="card overflow-x-auto">
        {loading ? (
          <p className="text-sm text-muted p-8 text-center">Loading leads...</p>
        ) : (
          <table className="w-full">
            <thead>
              <tr>
                <th />
                {['Lead', 'Source', 'Budget', 'Score', 'Category', 'Status', 'Last activity', ''].map((heading) => (
                  <th key={heading}>{heading}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {view.map((lead) => (
                <tr key={lead.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => nav(`/leads/${leadId(lead.id)}`)}>
                  <td onClick={(event) => event.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={sel.includes(lead.id)}
                      onChange={() => setSel((current) => current.includes(lead.id) ? current.filter((id) => id !== lead.id) : [...current, lead.id])}
                    />
                  </td>
                  <td>
                    <div className="font-medium">{lead.name}</div>
                    <div className="text-[11px] text-muted">{lead.email}</div>
                  </td>
                  <td>{lead.source}</td>
                  <td>{lead.budget}</td>
                  <td className="font-semibold">{lead.score}</td>
                  <td><Badge category={lead.category} /></td>
                  <td onClick={(event) => event.stopPropagation()}>
                    <select className="input text-xs py-1" value={lead.status} onChange={(event) => handleStatusChange(lead, event.target.value)} aria-label={`Change status for ${lead.name}`}>
                      {STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                    </select>
                  </td>
                  <td className="text-muted">{lead.lastActivity}</td>
                  <td onClick={(event) => event.stopPropagation()}>
                    <button
                      className="btn"
                      onClick={async () => {
                        if (!window.confirm(`Delete lead “${lead.name}”?`)) return
                        try {
                          await api(`/api/leads/${leadId(lead.id)}`, { method: 'DELETE' })
                          setAllLeads((previous) => previous.filter((item) => item.id !== lead.id))
                        } catch (err) {
                          alert(err.message)
                        }
                      }}
                    >
                      <Trash2 size={14}/>
                    </button>
                  </td>
                </tr>
              ))}
              {view.length === 0 && (
                <tr>
                  <td colSpan={9} className="text-center text-muted py-8">
                    {allLeads.length === 0
                      ? 'No leads saved yet. Add a lead or import a CSV file.'
                      : 'No leads match these filters. Clear filters to see all leads.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      <div className="flex items-center justify-between text-xs text-muted">
        <span>{rows.length} leads · Stored in SQLite</span>
        <div className="flex items-center gap-2">
          <button className="btn" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
          Page {page + 1} of {pages}
          <button className="btn" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      </div>
    </div>
  )
}

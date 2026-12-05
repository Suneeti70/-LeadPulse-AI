import { useEffect, useMemo, useState } from 'react'
import { Megaphone, Users, CheckCircle, TrendingUp, Plus, Pencil, Trash2, UserPlus, RefreshCw } from 'lucide-react'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts'
import { api } from '../api.js'
import { Panel, Kpi, Badge } from '../components/ui.jsx'

const blank = { name: '', description: '', channel: 'Email', status: 'Active', start_date: '', end_date: '' }
const STATUS_STYLE = {
  Draft: 'bg-slate-100 text-slate-600',
  Active: 'bg-emerald-50 text-emerald-700',
  Paused: 'bg-amber-50 text-amber-700',
  Completed: 'bg-indigo-50 text-indigo-700',
}

export default function Campaigns() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [form, setForm] = useState(null) // null = closed, otherwise campaign form values
  const [editingId, setEditingId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [assign, setAssign] = useState(null) // { campaign, leads, selected }

  async function load() {
    setLoading(true)
    setError('')
    try {
      setData(await api('/api/campaigns'))
    } catch (err) {
      setError(err.message || 'Could not load campaigns.')
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { load() }, [])

  const chartData = useMemo(
    () => (data?.campaigns || []).filter((c) => c.total > 0).map((c) => ({ name: c.name, Hot: c.hot, Warm: c.warm, Cold: c.cold })),
    [data]
  )

  function openCreate() { setEditingId(null); setForm(blank); setNotice(''); setError('') }
  function openEdit(c) {
    setEditingId(c.id)
    setForm({ name: c.name, description: c.description || '', channel: c.channel, status: c.status, start_date: c.start_date || '', end_date: c.end_date || '' })
    setNotice(''); setError('')
  }

  async function submit(event) {
    event.preventDefault()
    setSaving(true); setError('')
    try {
      if (editingId) await api(`/api/campaigns/${editingId}`, { method: 'PATCH', body: form })
      else await api('/api/campaigns', { method: 'POST', body: form })
      setNotice(editingId ? 'Campaign updated.' : 'Campaign created.')
      setForm(null); setEditingId(null)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function remove(c) {
    if (!window.confirm(`Delete campaign “${c.name}”? Its leads are kept but become unassigned.`)) return
    setError('')
    try {
      await api(`/api/campaigns/${c.id}`, { method: 'DELETE' })
      setNotice('Campaign deleted.')
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  async function openAssign(c) {
    setError(''); setNotice('')
    try {
      const leads = await api(`/api/campaigns/${c.id}/leads`)
      setAssign({ campaign: c, leads, selected: new Set(leads.filter((l) => l.campaign_id === c.id).map((l) => l.id)) })
    } catch (err) {
      setError(err.message)
    }
  }

  function toggleLead(id) {
    setAssign((prev) => {
      const selected = new Set(prev.selected)
      selected.has(id) ? selected.delete(id) : selected.add(id)
      return { ...prev, selected }
    })
  }

  async function saveAssign() {
    setSaving(true); setError('')
    try {
      await api(`/api/campaigns/${assign.campaign.id}/leads`, { method: 'PUT', body: { lead_ids: [...assign.selected] } })
      setNotice(`Updated leads for “${assign.campaign.name}”.`)
      setAssign(null)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }))

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Campaigns</h1>
          <p className="mt-1 text-xs text-muted">Group leads into campaigns and compare how each one performs. All figures come from your saved leads.</p>
        </div>
        <div className="flex gap-2">
          <button className="btn" onClick={load} disabled={loading}><RefreshCw size={14} /> Refresh</button>
          <button className="btn btn-primary" onClick={openCreate}><Plus size={14} /> New Campaign</button>
        </div>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {notice && <div className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-700">{notice}</div>}

      {form && (
        <div className="card p-5 space-y-4">
          <h2 className="text-lg font-semibold">{editingId ? 'Edit Campaign' : 'New Campaign'}</h2>
          <form className="grid grid-cols-1 md:grid-cols-2 gap-4" onSubmit={submit}>
            <div>
              <label className="block text-sm mb-1">Name</label>
              <input className="input w-full" required maxLength={80} value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Home Loan Festive Offer" />
            </div>
            <div>
              <label className="block text-sm mb-1">Channel</label>
              <select className="input w-full" value={form.channel} onChange={(e) => set('channel', e.target.value)}>
                {(data?.channels || []).map((o) => <option key={o}>{o}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm mb-1">Status</label>
              <select className="input w-full" value={form.status} onChange={(e) => set('status', e.target.value)}>
                {(data?.statuses || []).map((o) => <option key={o}>{o}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm mb-1">Start date</label>
                <input className="input w-full" type="date" value={form.start_date} onChange={(e) => set('start_date', e.target.value)} />
              </div>
              <div>
                <label className="block text-sm mb-1">End date</label>
                <input className="input w-full" type="date" value={form.end_date} min={form.start_date || undefined} onChange={(e) => set('end_date', e.target.value)} />
              </div>
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm mb-1">Description</label>
              <textarea className="input w-full" rows={2} maxLength={500} value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="Optional" />
            </div>
            <div className="md:col-span-2 flex gap-2">
              <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save changes' : 'Create campaign'}</button>
              <button className="btn" type="button" onClick={() => { setForm(null); setEditingId(null) }}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      {assign && (
        <div className="card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Assign leads to “{assign.campaign.name}”</h2>
            <span className="text-xs text-muted">{assign.selected.size} selected</span>
          </div>
          {assign.leads.length === 0 ? (
            <p className="text-sm text-muted">No unassigned leads available. Add leads in Lead Pipeline first.</p>
          ) : (
            <div className="max-h-72 overflow-y-auto divide-y border rounded-lg">
              {assign.leads.map((lead) => (
                <label key={lead.id} className="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-slate-50">
                  <input type="checkbox" checked={assign.selected.has(lead.id)} onChange={() => toggleLead(lead.id)} />
                  <span className="flex-1 min-w-0"><span className="font-medium">{lead.name}</span> <span className="text-xs text-muted">{lead.email}</span></span>
                  <span className="font-semibold">{lead.score}</span>
                  <Badge category={lead.category} />
                </label>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <button className="btn btn-primary" onClick={saveAssign} disabled={saving}>{saving ? 'Saving…' : 'Save assignment'}</button>
            <button className="btn" onClick={() => setAssign(null)}>Cancel</button>
          </div>
        </div>
      )}

      {loading && !data ? (
        <div className="card p-8 text-center text-sm text-muted">Loading campaigns...</div>
      ) : data && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Kpi label="Campaigns" value={data.campaigns.length} icon={Megaphone} note="Created by you" />
            <Kpi label="Leads in campaigns" value={data.assigned_leads} icon={Users} note={`${data.unassigned_leads} not assigned`} />
            <Kpi label="Converted Leads" value={data.converted_leads} icon={CheckCircle} note="Status = Converted" />
            <Kpi label="Conversion rate" value={`${data.conversion_rate_percent}%`} icon={TrendingUp} note="Of campaign leads" />
          </div>

          <Panel title="All campaigns">
            {data.campaigns.length === 0 ? (
              <p className="text-sm text-muted">No campaigns yet. Click “New Campaign” to create one, then assign leads to it.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead>
                    <tr className="border-b">
                      <th className="py-3 pr-3">Campaign</th><th className="px-3">Status</th><th className="px-3">Leads</th>
                      <th className="px-3">Hot / Warm / Cold</th><th className="px-3">Avg score</th><th className="px-3">Converted</th><th className="px-3">Rate</th><th />
                    </tr>
                  </thead>
                  <tbody>
                    {data.campaigns.map((c) => (
                      <tr key={c.id} className="border-b last:border-0">
                        <td className="py-3 pr-3">
                          <div className="font-medium">{c.name}</div>
                          <div className="text-[11px] text-muted">{c.channel}{c.start_date ? ` · ${c.start_date}` : ''}{c.end_date ? ` → ${c.end_date}` : ''}</div>
                        </td>
                        <td className="px-3"><span className={`px-2 py-1 rounded-full text-[10px] font-bold ${STATUS_STYLE[c.status]}`}>{c.status}</span></td>
                        <td className="px-3">{c.total}</td>
                        <td className="px-3 text-xs">{c.hot} / {c.warm} / {c.cold}</td>
                        <td className="px-3">{c.total ? c.avg_score : '—'}</td>
                        <td className="px-3">{c.converted}</td>
                        <td className="px-3">{c.rate}%</td>
                        <td className="px-3">
                          <div className="flex gap-1 justify-end">
                            <button className="btn" title="Assign leads" aria-label="Assign leads" onClick={() => openAssign(c)}><UserPlus size={14} /></button>
                            <button className="btn" title="Edit" aria-label="Edit campaign" onClick={() => openEdit(c)}><Pencil size={14} /></button>
                            <button className="btn" title="Delete" aria-label="Delete campaign" onClick={() => remove(c)}><Trash2 size={14} /></button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          {chartData.length > 0 && (
            <Panel title="Lead quality by campaign">
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="name" fontSize={11} />
                    <YAxis fontSize={11} width={28} allowDecimals={false} />
                    <Tooltip /><Legend />
                    <Bar dataKey="Hot" stackId="a" fill="#ef4444" />
                    <Bar dataKey="Warm" stackId="a" fill="#f59e0b" />
                    <Bar dataKey="Cold" stackId="a" fill="#64748b" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          )}
        </>
      )}
    </div>
  )
}

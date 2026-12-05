import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Users, Flame, Gauge, PhoneCall, Activity, CheckCircle2 } from 'lucide-react'
import {
  PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip,
  ResponsiveContainer, LineChart, Line, CartesianGrid,
} from 'recharts'
import { SOURCES, STATUSES } from '../features.js'
import { Badge, Kpi, Panel, COLORS } from '../components/ui.jsx'
import { api, formatLead, leadId } from '../api.js'

const count = (items, getKey) => items.reduce((result, item) => {
  const key = getKey(item)
  result[key] = (result[key] || 0) + 1
  return result
}, {})

const toRows = (object, keys) => keys.map((key) => ({ name: key, value: object[key] || 0 }))

export default function Overview() {
  const nav = useNavigate()
  const [leads, setLeads] = useState([])
  const [activities, setActivities] = useState([])
  const [recent, setRecent] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function loadDashboard() {
      try {
        const [savedLeads, trend, events] = await Promise.all([
          api('/api/leads'),
          api('/api/activities'),
          api('/api/activity?limit=8'),
        ])
        if (!active) return
        setLeads((savedLeads || []).map(formatLead))
        setActivities(Array.isArray(trend) ? trend : [])
        setRecent(Array.isArray(events) ? events : [])
        setError('')
      } catch (err) {
        if (active) setError(err.message || 'Something went wrong while loading leads.')
      } finally {
        if (active) setLoading(false)
      }
    }
    loadDashboard()
    return () => { active = false }
  }, [])

  if (loading) return <p className="text-sm text-muted">Loading dashboard statistics...</p>
  if (error) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-red-600">Could not load dashboard data: {error}</p>
        <p className="text-sm text-muted">Check that Flask is running on port 5000 and the Vite API proxy is configured.</p>
      </div>
    )
  }

  const total = leads.length
  const hot = leads.filter((lead) => lead.category === 'Hot').length
  const warm = leads.filter((lead) => lead.category === 'Warm').length
  const cold = leads.filter((lead) => lead.category === 'Cold').length
  const converted = leads.filter((lead) => lead.status === 'Converted').length
  const conversionRate = total ? ((converted / total) * 100).toFixed(1) : '0.0'
  const avg = total ? Math.round(leads.reduce((sum, lead) => sum + lead.score, 0) / total) : 0
  const follow = leads.filter((lead) => lead.score >= 40 && ['New', 'Contacted'].includes(lead.status)).length
  const intent = toRows(count(leads, (lead) => lead.category), ['Cold', 'Warm', 'Hot'])
  const src = toRows(count(leads, (lead) => lead.source), SOURCES)
  const extraSources = Object.keys(count(leads, (lead) => lead.source)).filter((name) => !SOURCES.includes(name))
  const sourceRows = extraSources.length ? [...src, ...toRows(count(leads, (lead) => lead.source), extraSources)] : src
  const stat = toRows(count(leads, (lead) => lead.status), STATUSES)
  const top = [...leads].sort((a, b) => b.score - a.score).slice(0, 6)

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#171f3a] via-[#29265b] to-[#5145e5] p-5 md:p-7 text-white shadow-lg shadow-indigo-950/10">
        <div className="relative z-[1] max-w-2xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[10px] font-semibold tracking-wide text-indigo-100"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300"/> LEAD INTELLIGENCE OVERVIEW</div>
          <h1 className="mt-4 text-2xl md:text-3xl font-bold tracking-tight">Turn lead signals into <span className="text-indigo-200">smart action.</span></h1>
          <p className="mt-2 max-w-xl text-xs md:text-sm leading-relaxed text-indigo-100/80">Track intent, prioritize high-potential prospects, and monitor your pipeline from one workspace.</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button className="btn !border-white/20 !bg-white !text-indigo-700" onClick={() => nav('/leads')}>Explore leads <Users size={14}/></button>
            <button className="btn !border-white/20 !bg-white/10 !text-white hover:!bg-white/20" onClick={() => nav('/predict')}>Try AI scoring <Gauge size={14}/></button>
          </div>
        </div>
        <div className="pointer-events-none absolute -right-10 -top-20 h-64 w-64 rounded-full border border-white/10 bg-white/[0.04]"/>
        <div className="pointer-events-none absolute right-12 -bottom-28 h-64 w-64 rounded-full border border-white/10"/>
      </section>

      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-800">Performance snapshot</h2>
          <p className="text-[11px] text-muted mt-1">Live metrics calculated from leads saved in SQLite. Hot {hot} · Warm {warm} · Cold {cold}.</p>
        </div>
        <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-3 py-2 text-[10px] font-semibold text-slate-500"><Activity size={13} className="text-indigo-500"/> Updated from your data</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Kpi label="Total Leads" value={total} icon={Users} note="Saved leads" />
        <Kpi label="Hot Leads" value={hot} icon={Flame} note={`Warm ${warm} · Cold ${cold}`} />
        <Kpi label="Converted Leads" value={converted} icon={CheckCircle2} note={`${conversionRate}% conversion rate`} />
        <Kpi label="Needs Follow-up" value={follow} icon={PhoneCall} note={`Avg score ${avg}/100`} />
      </div>

      {total === 0 && (
        <div className="card p-5 text-sm text-muted">No saved leads yet. Add a lead from Lead Pipeline to populate this dashboard.</div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <Panel title="Lead Intent Distribution">
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={intent} dataKey="value" nameKey="name" innerRadius={36} outerRadius={64}>
                  {intent.map((item) => <Cell key={item.name} fill={COLORS[item.name]} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex justify-center gap-3 text-[11px] text-muted">
            {intent.map((item) => (
              <span key={item.name}><i className="inline-block w-2 h-2 mr-1 rounded-sm" style={{ background: COLORS[item.name] }} />{item.name} {item.value}</span>
            ))}
          </div>
        </Panel>
        <Panel title="Leads by Source">
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sourceRows} layout="vertical" margin={{ left: 24 }}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="name" fontSize={11} width={96} tickLine={false} axisLine={false} />
                <Tooltip />
                <Bar dataKey="value" fill="#4F46E5" radius={2} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Lead Activity Trend">
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={activities}>
                <CartesianGrid stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="day" fontSize={11} />
                <YAxis fontSize={11} width={28} allowDecimals={false} />
                <Tooltip />
                <Line dataKey="events" stroke="#4F46E5" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="text-[10px] text-muted mt-2">Recorded lead changes · Last 7 days</p>
        </Panel>
        <Panel title="Lead Status Distribution">
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stat}>
                <XAxis dataKey="name" fontSize={10} interval={0} tickLine={false} />
                <YAxis fontSize={11} width={24} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="value" fill="#64748B" radius={2} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2">
          <Panel title="Priority Leads" action={<Link to="/leads" className="btn">View All Leads</Link>}>
            {top.length === 0 ? (
              <p className="text-sm text-muted py-4">No saved leads yet. Add a lead to see dashboard statistics.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr>{['Lead', 'Source', 'Budget', 'Score', 'Category', 'Last activity', 'Status', ''].map((heading) => <th key={heading}>{heading}</th>)}</tr>
                  </thead>
                  <tbody>
                    {top.map((lead) => (
                      <tr key={lead.id} className="hover:bg-slate-50">
                        <td className="font-medium">{lead.name}</td>
                        <td>{lead.source}</td>
                        <td>{lead.budget}</td>
                        <td className="font-semibold">{lead.score}</td>
                        <td><Badge category={lead.category} /></td>
                        <td className="text-muted">{lead.lastActivity}</td>
                        <td>{lead.status}</td>
                        <td><button className="btn" onClick={() => nav(`/leads/${leadId(lead.id)}`)}>View</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
        <Panel title="Recent activity">
          {recent.length === 0 ? (
            <p className="text-sm text-muted">No activity recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {recent.map((event) => (
                <button key={event.id} className="w-full text-left rounded-xl border border-slate-100 p-3 hover:bg-slate-50" onClick={() => nav(`/leads/${event.lead_id}`)}>
                  <p className="text-xs font-semibold text-slate-800">{event.activity_type}</p>
                  <p className="text-[11px] text-muted mt-1">{event.lead_name} · {event.created_at}</p>
                </button>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { Activity, Flame, Gauge, TrendingUp, RefreshCw, AlertCircle, Lightbulb } from 'lucide-react'
import { Panel, Kpi } from '../components/ui.jsx'
import { api } from '../api.js'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts'

function Distribution({ title, items = [] }) {
  const max = Math.max(1, ...items.map((item) => Number(item.value) || 0))
  return (
    <Panel title={title}>
      {items.length === 0 ? (
        <p className="text-sm text-muted">No saved data yet.</p>
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <div key={item.name}>
              <div className="mb-1 flex items-center justify-between gap-3 text-xs">
                <span className="text-slate-600">{item.name}</span>
                <strong className="text-slate-800">{item.value}</strong>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-indigo-500" style={{ width: `${(Number(item.value || 0) / max) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </Panel>
  )
}

export default function Insights() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  async function loadInsights() {
    setLoading(true)
    setError('')
    try {
      setData(await api('/api/insights'))
    } catch (err) {
      setError(err.message || 'Could not connect to the backend.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadInsights() }, [])

  if (loading) return <p className="text-sm text-muted">Calculating insights from saved leads...</p>
  if (error) return <div className="space-y-3"><p className="text-sm text-red-600">{error}</p><button className="btn" onClick={loadInsights}><RefreshCw size={14}/> Retry</button></div>
  if (!data) return null

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800">AI Insights</h1>
          <p className="mt-1 text-xs text-muted">Descriptive insights calculated from your SQLite leads and follow-ups. No external generative AI service is connected.</p>
        </div>
        <button className="btn" onClick={loadInsights}><RefreshCw size={14}/> Refresh insights</button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Total Leads" value={data.total_leads} icon={Activity} note="Saved in database" />
        <Kpi label="Average Score" value={`${data.average_score}/100`} icon={Gauge} note="Average saved score" />
        <Kpi label="Hot Leads" value={data.hot_leads} icon={Flame} note={`Warm ${data.warm_leads} · Cold ${data.cold_leads}`} />
        <Kpi label="Converted Leads" value={data.converted_leads} icon={TrendingUp} note={`${data.conversion_rate_percent}% of saved leads`} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Distribution title="Lead Intent Categories" items={data.category_distribution} />
        <Distribution title="Lead Status Distribution" items={data.status_distribution} />
        <Distribution title="Lead Sources" items={data.source_distribution} />
        <Distribution title="Score Bands" items={data.score_bands} />
      </div>

      <Panel title="Lead trend by created month">
        {data.monthly_trend?.length ? (
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.monthly_trend}>
                <CartesianGrid stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" fontSize={11} />
                <YAxis fontSize={11} width={28} allowDecimals={false} />
                <Tooltip />
                <Line dataKey="value" stroke="#4F46E5" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-sm text-muted">Add leads to see monthly volume.</p>
        )}
      </Panel>

      <Panel title="Source conversion">
        {!data.source_conversion?.length ? (
          <p className="text-sm text-muted">No source data yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr><th>Source</th><th>Leads</th><th>Converted</th><th>Rate</th></tr>
              </thead>
              <tbody>
                {data.source_conversion.map((item) => (
                  <tr key={item.name}>
                    <td>{item.name}</td>
                    <td>{item.leads}</td>
                    <td>{item.converted}</td>
                    <td>{item.rate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Follow-up patterns">
        <p className="text-sm text-slate-600">
          Pending {data.followups?.pending || 0} · Completed {data.followups?.completed || 0} · Overdue {data.followups?.overdue || 0}.
        </p>
      </Panel>

      <Panel title="Recommendations from current data">
        <div className="space-y-3">
          {(data.recommendations || []).map((item) => (
            <div key={item} className="flex items-start gap-3 text-sm text-slate-600">
              <Lightbulb size={16} className="mt-0.5 text-indigo-500 shrink-0"/>
              <p>{item}</p>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="What the current data suggests">
        <div className="space-y-3 text-sm text-slate-600">
          <p>There are <strong className="text-slate-800">{data.total_leads}</strong> saved leads. The average saved score is <strong className="text-slate-800">{data.average_score}/100</strong>.</p>
          {data.top_source ? <p>The most common lead source is <strong className="text-slate-800">{data.top_source}</strong>. This is volume, not proof of best performance.</p> : <p>Add leads to see source-level observations.</p>}
          <p><strong className="text-slate-800">{data.hot_leads}</strong> leads are Hot and <strong className="text-slate-800">{data.converted_leads}</strong> are Converted.</p>
        </div>
      </Panel>

      <Panel title="Model evaluation status">
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <AlertCircle size={20} className="mt-0.5 shrink-0 text-amber-700" />
          <div className="space-y-1 text-sm">
            <p className="font-semibold text-amber-900">Not evaluated in this application</p>
            <p className="text-amber-900/80">{data.model_evaluation.message} Scores come from the saved model's predicted probability.</p>
          </div>
        </div>
      </Panel>
    </div>
  )
}

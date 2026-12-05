export const COLORS = { Hot: '#ef4444', Warm: '#f59e0b', Cold: '#64748b' }

export function Badge({ category }) {
  const styles = {
    Hot: 'bg-rose-50 text-rose-700 ring-rose-200',
    Warm: 'bg-amber-50 text-amber-700 ring-amber-200',
    Cold: 'bg-slate-100 text-slate-600 ring-slate-200',
  }
  return <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold ring-1 ring-inset ${styles[category] || styles.Cold}`}><span className={`h-1.5 w-1.5 rounded-full ${category === 'Hot' ? 'bg-rose-500' : category === 'Warm' ? 'bg-amber-500' : 'bg-slate-400'}`}/>{category || 'Cold'}</span>
}

export function Kpi({ label, value, icon: Icon, note }) {
  const iconColors = {
    'Total Leads': 'bg-indigo-50 text-indigo-600',
    'Hot Leads': 'bg-rose-50 text-rose-600',
    'Average Intent Score': 'bg-violet-50 text-violet-600',
    'Needs Follow-up': 'bg-amber-50 text-amber-600',
    'Converted Leads': 'bg-emerald-50 text-emerald-600',
    'Average Score': 'bg-violet-50 text-violet-600',
  }
  return (
    <div className="card kpi-card">
      <div className={`kpi-icon ${iconColors[label] || 'bg-indigo-50 text-indigo-600'}`}><Icon size={19}/></div>
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-semibold text-muted">{label}</div>
        <div className="text-[27px] font-bold tracking-tight text-slate-800 leading-tight mt-1">{value}</div>
        <div className="text-[10px] text-muted mt-1">{note}</div>
      </div>
    </div>
  )
}

export function Panel({ title, children, action }) {
  return (
    <section className="card p-4 md:p-5 min-w-0">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h3 className="panel-title">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  )
}

import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Users, Activity, Sparkles, BarChart3, BellRing,
  Settings, LogOut, Search, Bell, Menu, Zap, ChevronRight, Gauge
} from 'lucide-react'
import { api } from '../api.js'
import { initials, useAuth } from '../auth.jsx'

const nav = [
  ['/', 'Overview', LayoutDashboard],
  ['/leads', 'Lead Pipeline', Users],
  ['/predict', 'AI Score Lab', Gauge],
  ['/activity', 'Activity Tracking', Activity],
  ['/insights', 'AI Insights', Sparkles],
  ['/campaigns', 'Campaigns', BarChart3],
  ['/followups', 'Follow-ups', BellRing],
  ['/settings', 'Settings', Settings],
]

export default function Layout() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [notesOpen, setNotesOpen] = useState(false)
  const [notifications, setNotifications] = useState([])
  const searchRef = useRef(null)
  const notesRef = useRef(null)
  const navigate = useNavigate()
  const { user, setUser } = useAuth()
  const { pathname } = useLocation()
  const current = nav.find((item) => item[0] === pathname) || (pathname.startsWith('/leads') ? nav[1] : nav[0])

  async function handleLogout() {
    try {
      await api('/api/auth/logout', { method: 'POST' })
    } catch (error) {
      console.error('Logout failed:', error)
    } finally {
      setUser(null)
      navigate('/login', { replace: true })
    }
  }

  useEffect(() => {
    let active = true
    async function loadNotifications() {
      try {
        const data = await api('/api/notifications')
        if (active) setNotifications(data.notifications || [])
      } catch {
        if (active) setNotifications([])
      }
    }
    loadNotifications()
    const timer = setInterval(loadNotifications, 30000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [pathname])

  useEffect(() => {
    if (!query.trim() || query.trim().length < 2) {
      setResults(null)
      return undefined
    }
    const timer = setTimeout(async () => {
      try {
        const data = await api(`/api/search?q=${encodeURIComponent(query.trim())}`)
        setResults(data)
        setSearchOpen(true)
      } catch {
        setResults({ leads: [], followups: [] })
      }
    }, 250)
    return () => clearTimeout(timer)
  }, [query])

  useEffect(() => {
    function onClick(event) {
      if (searchRef.current && !searchRef.current.contains(event.target)) setSearchOpen(false)
      if (notesRef.current && !notesRef.current.contains(event.target)) setNotesOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  const overdue = notifications.filter((item) => item.kind === 'overdue').length

  return (
    <div className="min-h-screen flex">
      {open && <button className="fixed inset-0 bg-slate-950/50 z-20 lg:hidden" aria-label="Close navigation" onClick={() => setOpen(false)} />}
      <aside className={`app-sidebar fixed lg:sticky top-0 z-30 h-screen w-[250px] shrink-0 flex flex-col transition-transform ${open ? '' : '-translate-x-full lg:translate-x-0'}`}>
        <div className="h-[76px] px-5 flex items-center gap-3 border-b border-white/10">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-indigo-400 to-violet-600 text-white grid place-items-center shadow-lg shadow-indigo-950/40"><Zap size={20} fill="currentColor"/></div>
          <div><div className="brand-name font-bold tracking-tight text-[15px]">LeadPulse <span className="text-indigo-300">AI</span></div><div className="text-[10px] text-slate-400 mt-0.5">LEAD INTELLIGENCE</div></div>
        </div>
        <div className="px-5 pt-6 pb-2 side-label">Workspace</div>
        <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
          {nav.map(([to, label, Icon]) => (
            <NavLink key={to} to={to} end={to === '/'} onClick={() => setOpen(false)}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''} flex items-center gap-3 min-h-[43px] px-3 rounded-xl text-[12px] font-semibold`}
            >
              <Icon size={17} strokeWidth={1.9}/><span className="flex-1">{label}</span>
              {pathname === to && <ChevronRight size={14} className="text-indigo-300"/>}
            </NavLink>
          ))}
        </nav>
        <div className="mx-3 mb-4 rounded-xl border border-white/10 bg-white/[0.04] p-3">
          <div className="flex items-center gap-2 mb-2"><span className="h-2 w-2 rounded-full bg-emerald-400"/><span className="text-[11px] font-semibold text-slate-200">System status</span></div>
          <p className="text-[10px] leading-relaxed text-slate-400">Lead scoring workspace ready. Data is stored locally in SQLite.</p>
        </div>
        <div className="p-4 border-t border-white/10 flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-indigo-300 to-violet-500 text-white grid place-items-center text-xs font-bold">{initials(user?.name)}</div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold text-white truncate">{user?.name || 'User'}</div>
            <div className="text-[10px] text-slate-400 truncate">{user?.email || 'LeadPulse workspace'}</div>
          </div>
          <button className="text-slate-400 hover:text-white" aria-label="Logout" title="Logout" onClick={handleLogout}>
            <LogOut size={15} />
          </button>
        </div>
      </aside>
      <div className="flex-1 min-w-0">
        <header className="app-main-header h-[76px] px-4 md:px-7 flex items-center gap-3 sticky top-0 z-10">
          <button className="btn !px-2 lg:hidden" aria-label="Open menu" onClick={() => setOpen(true)}><Menu size={17}/></button>
          <div className="min-w-0">
            <div className="text-[10px] font-semibold text-muted flex items-center gap-1">Workspace <ChevronRight size={11}/> {current[1]}</div>
            <div className="text-lg font-bold text-slate-800 leading-tight mt-1">{current[1]}</div>
          </div>
          <div className="ml-auto flex items-center gap-2 md:gap-3">
            <div className="relative hidden sm:block" ref={searchRef}>
              <Search size={15} className="absolute left-3 top-2.5 text-slate-400"/>
              <input
                className="input pl-9 w-44 md:w-60 !h-9"
                placeholder="Search leads..."
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onFocus={() => results && setSearchOpen(true)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && results?.leads?.[0]) {
                    navigate(`/leads/${results.leads[0].id}`)
                    setSearchOpen(false)
                    setQuery('')
                  }
                }}
              />
              {searchOpen && results && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white shadow-lg p-2 z-20">
                  {(!results.leads.length && !results.followups.length) ? (
                    <p className="text-xs text-muted p-3">No matching leads or follow-ups.</p>
                  ) : (
                    <>
                      {results.leads.map((lead) => (
                        <button
                          key={`lead-${lead.id}`}
                          className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50"
                          onClick={() => {
                            navigate(`/leads/${lead.id}`)
                            setSearchOpen(false)
                            setQuery('')
                          }}
                        >
                          <div className="text-xs font-semibold text-slate-800">{lead.name}</div>
                          <div className="text-[10px] text-muted">{lead.email} · {lead.category} · {lead.status}</div>
                        </button>
                      ))}
                      {results.followups.map((task) => (
                        <button
                          key={`task-${task.id}`}
                          className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50"
                          onClick={() => {
                            navigate('/followups')
                            setSearchOpen(false)
                            setQuery('')
                          }}
                        >
                          <div className="text-xs font-semibold text-slate-800">{task.title}</div>
                          <div className="text-[10px] text-muted">Follow-up · {task.lead_name} · {task.due_date}</div>
                        </button>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
            <span className="hidden md:flex items-center gap-2 rounded-full border border-emerald-100 bg-emerald-50 px-3 py-2 text-[10px] font-semibold text-emerald-700"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500"/> Local API</span>
            <div className="relative" ref={notesRef}>
              <button
                className="relative h-9 w-9 rounded-xl border border-slate-200 bg-white grid place-items-center text-slate-500 hover:text-indigo-600"
                aria-label="Notifications"
                onClick={() => setNotesOpen((value) => !value)}
              >
                <Bell size={16}/>
                {notifications.length > 0 && <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-rose-500"/>}
              </button>
              {notesOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white shadow-lg p-3 z-20">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-semibold text-slate-800">Notifications</p>
                    <span className="text-[10px] text-muted">{overdue} overdue</span>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-xs text-muted py-6 text-center">No upcoming or overdue follow-ups.</p>
                  ) : (
                    <div className="space-y-2 max-h-80 overflow-y-auto">
                      {notifications.map((item) => (
                        <button
                          key={item.id}
                          className="w-full text-left rounded-lg border border-slate-100 p-2 hover:bg-slate-50"
                          onClick={() => {
                            navigate('/followups')
                            setNotesOpen(false)
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-800">{item.title}</span>
                            <span className={`text-[10px] font-semibold ${item.kind === 'overdue' ? 'text-rose-600' : 'text-amber-600'}`}>
                              {item.kind === 'overdue' ? 'Overdue' : 'Upcoming'}
                            </span>
                          </div>
                          <p className="text-[10px] text-muted mt-1">{item.lead_name} · due {item.due_date}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
            <button
              className="h-9 w-9 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-100 grid place-items-center text-xs font-bold"
              onClick={() => navigate('/settings')}
              title="Open settings"
            >
              {initials(user?.name)}
            </button>
          </div>
        </header>
        <main className="p-4 md:p-7"><div className="page-wrap"><Outlet/></div></main>
      </div>
    </div>
  )
}

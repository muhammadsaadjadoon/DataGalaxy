import { useCallback, useEffect, useState } from 'react'
import { Activity, Axis3d, Bell, BookOpen, ChevronsUpDown, CircleAlert, CircleCheck, Columns3, FolderOpen, House, LocateFixed, LogOut, Map as MapIcon, Menu, Moon, PanelLeft, Plus, Scale, Search, ShieldQuestion, SlidersHorizontal, Sun, Ungroup, UserRound, Wrench, type LucideIcon } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ago, api, type Notice } from '../api'
import { useSession } from '../session'
import Find from './Find'
import { Avatar, useOutside } from './ui'

const PAGES: [string, string, LucideIcon][] = [['/', 'Home', House], ['/studies', 'Studies', FolderOpen], ['/placed', 'New rows', LocateFixed], ['/workbench', 'Workbench', Wrench], ['/guide', 'Guide', BookOpen], ['/account', 'Account', UserRound]]
export const SECTIONS: [string, string, LucideIcon][] = [['', 'Map', MapIcon], ['three', 'Three maps', Columns3], ['classes', 'Class separation', Ungroup], ['trust', 'Can you trust it?', ShieldQuestion], ['components', 'Components', Axis3d], ['settings', 'Settings', SlidersHorizontal], ['decision', 'Which map?', Scale], ['place', 'Place new rows', LocateFixed]]

export default function Shell() {
  const { user, setUser, toast, dark, setDark, studies } = useSession(), go = useNavigate(), { pathname } = useLocation()
  const [small, setSmall] = useState(() => { try { return localStorage.getItem('datagalaxy-side') === 'small' } catch { return false } }), [drawer, setDrawer] = useState(false), [find, setFind] = useState(false), [seenPath, setSeenPath] = useState(pathname)
  const [me, setMe] = useState(false), [bell, setBell] = useState(false), [pick, setPick] = useState(false), [notes, setNotes] = useState<Notice[]>([])
  if (seenPath !== pathname) { setSeenPath(pathname); setDrawer(false); setMe(false); setBell(false); setPick(false) }
  const meRef = useOutside(me, useCallback(() => setMe(false), [])), bellRef = useOutside(bell, useCallback(() => setBell(false), [])), pickRef = useOutside(pick, useCallback(() => setPick(false), []))
  const load = useCallback(() => { api.notices().then(setNotes, () => undefined) }, [])
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t) }, [load, pathname, studies])
  useEffect(() => { const f = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setFind(true) } }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f) }, [])
  const fold = () => { setSmall(!small); try { localStorage.setItem('datagalaxy-side', small ? 'wide' : 'small') } catch { /* storage can be blocked */ } }
  const leave = async () => { try { await api.logout() } catch { /* the cookie is gone either way */ } setUser(null); go('/login') }
  const [, part = '', id = '', sub = ''] = pathname.split('/'), here = part === 'studies' && id ? studies.find((s) => s.id === id) : undefined, open = here ?? studies.find((s) => s.status === 'running') ?? studies[0], fresh = notes.filter((n) => !n.seen).length
  const showBell = () => { setBell(!bell); if (!bell && fresh) { api.seen().then(() => setTimeout(load, 1500), () => toast('Could not update the notifications.', true)) } }
  const title = here ? (here.status === 'done' ? SECTIONS.find(([k]) => k === sub)?.[1] : here.status === 'running' ? 'Drawing the maps' : 'No result') : part === 'new' ? 'New study' : part === 'placed' && id ? `New rows ${id}` : PAGES.find(([p]) => p === `/${part}`)?.[1] ?? 'Page'
  return (
    <div className={`app ${small ? 'small' : ''} ${drawer ? 'drawer' : ''}`}>
      <a href="#main" className="skip">Skip to content</a>
      <aside className="side" aria-label="Sidebar">
        <Link to="/" className="brand"><img src="/logo.svg" width={36} height={36} alt="" /><span>DataGalaxy</span></Link>
        <div className="scroll"><nav aria-label="Main">{PAGES.map(([p, t, I]) => <NavLink key={p} to={p} end title={t}><I size={19} strokeWidth={1.9} /><span>{t}</span></NavLink>)}</nav>
          {open && <section className="group"><div ref={pickRef} className="switch"><button type="button" aria-expanded={pick} aria-label={`Open study: ${open.name}`} title={open.name} onClick={() => setPick(!pick)}><strong>{open.name}</strong><ChevronsUpDown size={15} /></button>{pick && <div className="menu wide">{studies.slice(0, 12).map((s) => <Link key={s.id} to={`/studies/${s.id}${here && s.status === 'done' && sub ? `/${sub}` : ''}`} aria-current={s.id === open.id ? 'true' : undefined} onClick={() => setPick(false)}><span>{s.name}</span>{s.status === 'running' && <small>{s.progress}%</small>}</Link>)}</div>}</div>
            <nav aria-label="Study pages">{open.status === 'done' ? SECTIONS.map(([k, t, I]) => <NavLink key={k} to={`/studies/${open.id}${k ? `/${k}` : ''}`} end title={t}><I size={19} strokeWidth={1.9} /><span>{t}</span></NavLink>) : <NavLink to={`/studies/${open.id}`} end title="Progress"><Activity size={19} /><span>{open.status === 'running' ? `Drawing, ${open.progress}%` : 'Not finished'}</span></NavLink>}</nav></section>}</div>
        <div ref={meRef} className="me"><button type="button" aria-expanded={me} aria-label="Account menu" onClick={() => setMe(!me)}><Avatar user={user!} size={36} /><span><strong>{user!.name}</strong><small>{user!.guest ? 'Guest, kept for 7 days' : user!.role || user!.email}</small></span></button>
          {me && <div className="menu up">{user!.guest && <Link to="/register" className="btn main">Keep my work</Link>}<Link to="/account"><UserRound size={17} />Account</Link><button type="button" onClick={leave}><LogOut size={17} />Sign out</button></div>}</div>
      </aside>
      <button type="button" className="shade" aria-label="Close the menu" tabIndex={-1} onClick={() => setDrawer(false)} />
      <div className="page">
        <header className="top"><button type="button" className="icon fold" aria-label={small ? 'Open the sidebar' : 'Fold the sidebar'} onClick={fold}><PanelLeft size={19} /></button><button type="button" className="icon burger" aria-label="Open the menu" onClick={() => setDrawer(true)}><Menu size={22} /></button><h1>{title}{here && <small>{here.name}</small>}</h1>
          <button type="button" className="icon" aria-label="Search" title="Search (Ctrl K)" onClick={() => setFind(true)}><Search size={19} /></button><button type="button" className="icon" aria-label={dark ? 'Use light colours' : 'Use dark colours'} onClick={() => setDark(!dark)}>{dark ? <Sun size={19} /> : <Moon size={19} />}</button>
          <div ref={bellRef} className="bell"><button type="button" className="icon" aria-label={fresh ? `Notifications, ${fresh} new` : 'Notifications'} aria-expanded={bell} onClick={showBell}><Bell size={19} />{fresh > 0 && <b>{fresh > 9 ? '9+' : fresh}</b>}</button>
            {bell && <div className="menu notices"><h2>Notifications</h2>{notes.length ? notes.slice(0, 8).map((n) => <Link key={n.id} to={`/studies/${n.study_id}`} className={`${n.kind} ${n.seen ? '' : 'new'}`}>{n.kind === 'done' ? <CircleCheck size={19} /> : <CircleAlert size={19} />}<span><strong>{n.study}</strong>{n.text}<small>{ago(n.created)}</small></span></Link>) : <p>Finished studies appear here.</p>}</div>}</div><Link to="/new" className="btn main"><Plus size={18} /><span>New study</span></Link></header>
        <main id="main" key={part + id}><Outlet /></main>
      </div>
      {find && <Find onClose={() => setFind(false)} />}
    </div>
  )
}

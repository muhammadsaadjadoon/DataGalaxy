import { useEffect, useState, type FormEvent } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api, type User, type XY } from '../api'
import { useSession } from '../session'
import { bell, dice } from '../tsne'
import Sky from '../parts/Sky'

/** One shapeless cloud, and the same stars in seven islands. */
const N = 700, d = dice(11), GROUP = Array.from({ length: N }, (_, i) => i % 7), CLOUD: XY[] = GROUP.map(() => [bell(d) * 0.34, bell(d) * 0.34]), ISLANDS: XY[] = GROUP.map((k) => { const a = (k / 7) * 2 * Math.PI + 0.4, r = k % 2 ? 0.95 : 0.6; return [Math.cos(a) * r + bell(d) * 0.1, Math.sin(a) * r + bell(d) * 0.1] })
export default function SignIn({ mode }: { mode: 'login' | 'register' }) {
  const { user, setUser } = useSession(), go = useNavigate(), state = useLocation().state as { from?: string } | null, [apart, setApart] = useState(false)
  const [f, setF] = useState({ name: '', email: '', password: '' }), [error, setError] = useState(''), [busy, setBusy] = useState(false), [see, setSee] = useState(false), up = mode === 'register', keep = up && user?.guest
  useEffect(() => { const t = setTimeout(() => setApart(true), 700); return () => clearTimeout(t) }, [])
  const set = (n: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [n]: e.target.value })
  const run = async (work: () => Promise<{ user: User }>) => { setBusy(true); setError(''); try { const r = await work(); setUser(r.user); go(state?.from ?? '/', { replace: true }) } catch (e) { setError((e as Error).message); setBusy(false) } }
  const send = (e: FormEvent) => { e.preventDefault(); run(() => (up ? api.register(f) : api.login(f))) }
  return (
    <main className="signin"><form onSubmit={send}><span className="brand"><img src="/logo.svg" width={44} height={44} alt="" /><span>DataGalaxy</span></span><h1>{keep ? 'Keep your work' : up ? 'Create your account' : 'Welcome back'}</h1><p className="muted">{keep ? 'Your studies move into the new account.' : up ? 'It stays on this computer. No email is sent.' : 'See many dimensions on one map, and know how far to trust it.'}</p>
      {up && <label className="field"><span>Name</span><input value={f.name} onChange={set('name')} autoComplete="name" required maxLength={80} /></label>}
      <label className="field"><span>Email</span><input type="email" value={f.email} onChange={set('email')} autoComplete="email" required /></label>
      <div className="field"><label htmlFor="pw">Password</label><span className="with-icon"><input id="pw" type={see ? 'text' : 'password'} value={f.password} onChange={set('password')} autoComplete={up ? 'new-password' : 'current-password'} required minLength={up ? 8 : 1} /><button type="button" className="icon" aria-label={see ? 'Hide password' : 'Show password'} onClick={() => setSee(!see)}>{see ? <EyeOff size={18} /> : <Eye size={18} />}</button></span>{up && <small>At least 8 characters</small>}</div>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="row"><button className="btn main big" disabled={busy}>{up ? 'Create account' : 'Sign in'}</button>{!user && <button type="button" className="btn big" disabled={busy} onClick={() => run(api.guest)}>Continue as a guest</button>}</div>
      <p className="muted">{up ? <>You have an account? <Link to="/login" state={state}>Sign in</Link></> : <>New here? <Link to="/register" state={state}>Create an account</Link></>}</p><small className="muted">© 2027 Muhammad Saad Jadoon. All rights reserved.</small></form>
      <div className="signin-sky"><Sky xy={apart ? ISLANDS : CLOUD} y={GROUP} name="A cloud that turns into islands" height={typeof window === 'undefined' ? 700 : Math.max(260, window.innerWidth < 920 ? 260 : window.innerHeight - 32)} size={3.2} /></div></main>
  )
}

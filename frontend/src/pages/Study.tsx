import { useCallback, useEffect, useRef, useState } from 'react'
import { Ellipsis, FileText, Square, TriangleAlert } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, KNOB, NAME, num, type Drawn, type FullStudy } from '../api'
import { useSession } from '../session'
import Sky, { type Pictures } from '../parts/Sky'
import { Card, Dialog, Empty, Loading, useOutside } from '../parts/ui'
import { SECTIONS } from '../parts/Shell'
import MapPage from './Map'
import Three from './Three'
import Classes from './Classes'
import Trust from './Trust'
import Components from './Components'
import Settings from './Settings'
import Decision from './Decision'
import Place from './Place'

export default function StudyPage() {
  const { id = '', tab = '' } = useParams(), { toast, refresh } = useSession(), go = useNavigate(), [s, setS] = useState<FullStudy | null>(null), [error, setError] = useState(''), [menu, setMenu] = useState(false), [ask, setAsk] = useState<'' | 'rename' | 'delete'>(''), [name, setName] = useState(''), [pictures, setPictures] = useState<Pictures | null>(null)
  const box = useOutside(menu, useCallback(() => setMenu(false), [])), load = useCallback(() => api.study(id).then(setS, (e: Error) => setError(e.message)), [id]), side = s?.result?.side
  useEffect(() => { load() }, [load])
  useEffect(() => { if (side) api.pictures(id).then((bytes) => setPictures({ bytes, side }), () => undefined) }, [id, side])
  useEffect(() => { if (s) document.title = `${tab ? `${SECTIONS.find(([k]) => k === tab)?.[1]}, ` : ''}${s.name} | DataGalaxy` }, [s, tab])
  const ended = useCallback(() => { load(); refresh() }, [load, refresh])
  if (error) return <Card><Empty icon={<FileText size={26} />} title="This study cannot be opened" text={error}><Link to="/studies" className="btn main">All studies</Link></Empty></Card>
  if (!s) return <Loading rows={4} />
  const run = async (work: () => Promise<unknown>, after?: () => void) => { try { await work(); after?.() } catch (e) { toast((e as Error).message, true) } }, again = () => run(() => api.rerun(id), () => { setMenu(false); ended() }), r = s.result
  const actions = <div className="row">{r && <Link to={`/studies/${id}/report`} className="btn"><FileText size={17} />Report</Link>}<div ref={box} className="bell"><button type="button" className="btn square" aria-label="More actions" aria-expanded={menu} onClick={() => setMenu(!menu)}><Ellipsis size={19} /></button>{menu && <div className="menu"><button type="button" onClick={() => { setName(s.name); setAsk('rename'); setMenu(false) }}>Rename</button>{r && <><a href={`/api/studies/${id}/maps.csv`} download>Download the maps</a><a href={`/api/studies/${id}/maps.py`} download>Download Python script</a></>}<a href={`/api/studies/${id}/data.csv`} download>Download the table</a>{s.status !== 'running' && <button type="button" onClick={again}>Draw again</button>}<button type="button" className="bad-text" onClick={() => { setAsk('delete'); setMenu(false) }}>Delete</button></div>}</div></div>
  return (
    <>{s.status === 'running' ? <Live key={s.id} study={s} onEnd={ended} /> : s.status === 'failed' ? <Card title={s.name} aside={actions}><Empty icon={<TriangleAlert size={26} />} title="This study has no maps" text={s.step}><button type="button" className="btn main" onClick={again}>Draw again</button></Empty></Card>
      : r && (tab === 'three' ? <Three r={r} pictures={pictures} /> : tab === 'classes' ? <Classes r={r} /> : tab === 'trust' ? <Trust r={r} /> : tab === 'components' ? <Components r={r} /> : tab === 'settings' ? <Settings r={r} /> : tab === 'decision' ? <Decision r={r} /> : tab === 'place' ? <Place study={s} onChange={ended} /> : <MapPage r={r} study={s} actions={actions} pictures={pictures} />)}
      {ask === 'rename' && <Dialog title="Rename study" onClose={() => setAsk('')}><form onSubmit={(e) => { e.preventDefault(); run(() => api.rename(id, name), () => { setAsk(''); ended() }) }}><label className="field"><span>Name</span><input value={name} maxLength={120} required onChange={(e) => setName(e.target.value)} /></label><button className="btn main">Save</button></form></Dialog>}
      {ask === 'delete' && <Dialog title="Delete this study?" onClose={() => setAsk('')}><p>The maps and {num(s.used)} placed rows will be gone. This cannot be undone.</p><div className="row"><button type="button" className="btn danger" onClick={() => run(() => api.deleteStudy(id), () => { refresh(); go('/studies'); toast('Study deleted.') })}>Delete</button><button type="button" className="btn" onClick={() => setAsk('')}>Keep it</button></div></Dialog>}</>
  )
}

/** What a key like tsne-noise-5 means. */
export function called(key: string): string {
  const [m, ...rest] = key.split('-')
  return `${NAME[m]}${rest[0] === 'again' ? ', drawn again' : rest[0] === 'noise' ? `, pure noise${rest[1] ? `, ${KNOB[m]} ${rest[1]}` : ''}` : rest[0] ? `, ${KNOB[m]} ${rest[0]}` : ''}`
}
function Live({ study, onEnd }: { study: FullStudy; onEnd: () => void }) {
  const { toast } = useSession(), [cells, setCells] = useState<Drawn[]>([]), [now, setNow] = useState({ progress: study.progress, step: study.step }), [stopping, setStopping] = useState(false), count = useRef(0)
  useEffect(() => {
    let on = true, t = 0
    const look = async () => { try { const v = await api.live(study.id, count.current); if (!on) return; if (v.cells.length) { count.current += v.cells.length; setCells((a) => [...a, ...v.cells]) } setNow({ progress: v.progress, step: v.step }); if (v.status !== 'running') { onEnd(); return } } catch { /* try again */ } if (on) t = window.setTimeout(look, 700) }
    look()
    return () => { on = false; clearTimeout(t) }
  }, [study.id, onEnd])
  return <><Card title={now.step} aside={<button type="button" className="btn" disabled={stopping} onClick={() => { setStopping(true); api.stop(study.id).catch((e: Error) => { toast(e.message, true); setStopping(false) }) }}><Square size={15} />{stopping ? 'Stopping' : 'Stop'}</button>}><progress max={100} value={now.progress} aria-label="Progress" /><p className="muted">{cells.length} of 15 maps are drawn. You can leave this page.</p></Card><div className="wall">{cells.map((c) => <figure key={c.id}><Sky xy={c.xy} y={c.y ?? undefined} name={called(c.id)} height={210} size={2.1} /><figcaption>{called(c.id)}<small>{num(c.seconds, 1)} s</small></figcaption></figure>)}</div></>
}

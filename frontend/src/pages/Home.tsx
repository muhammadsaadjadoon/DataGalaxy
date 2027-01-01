import { useEffect, useState } from 'react'
import { ArrowRight, Orbit, Plus, Scale, ShieldQuestion } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api, METHODS, NAME, num, pct, type FullStudy, type MethodId, type Placed, type Sample, type Study } from '../api'
import { useSession } from '../session'
import { verdict } from '../words'
import Sky from '../parts/Sky'
import { Card, Loading, Seg } from '../parts/ui'
import { PlacedTable } from './Placed'
import { StudyCards } from './Studies'

export default function Home() {
  const { user, studies } = useSession(), [d, setD] = useState<{ studies: Study[]; placed: Placed[] } | null>(null), [samples, setSamples] = useState<Sample[]>([]), [error, setError] = useState(''), [s, setS] = useState<FullStudy | null>(null), [m, setM] = useState<MethodId | null>(null), newest = d?.studies.find((x) => x.status === 'done')?.id
  useEffect(() => { api.overview().then(setD, (e: Error) => setError(e.message)) }, [studies])
  useEffect(() => { api.samples().then(setSamples, () => undefined) }, [])
  useEffect(() => { if (newest) api.study(newest).then(setS, () => undefined) }, [newest])
  if (error) return <p className="alert" role="alert">{error}</p>
  if (!d) return <Loading rows={3} />
  const cards = <div className="four">{samples.map((x) => <Link key={x.id} to={`/new?sample=${x.id}`} className="tile starter"><h3>{x.about}</h3><p>{x.text}</p><small>{num(x.rows)} rows, {num(x.dims)} columns. {x.source}.</small><strong>Open {x.title.toLowerCase()}<ArrowRight size={17} /></strong></Link>)}</div>
  if (!d.studies.length) return (
    <><section className="tile hello"><h2>{user!.guest ? '' : `${user!.name.split(' ')[0]}, `}{user!.guest ? 'Many' : 'many'} columns, one map</h2><p>A table with 20 or 700 columns cannot be drawn on paper. PCA, t-SNE and UMAP squeeze it onto a flat map, each in its own way, and each map leaves something out. DataGalaxy draws all three and measures what you can believe.</p><Link to="/new" className="btn main big"><Plus size={19} />Use my own table</Link></section>{cards}
      <div className="three">{([[Orbit, 'Draw', 'The same rows with all three methods. Watch the points fly from one map to the other.'], [ShieldQuestion, 'Question', 'Does the map keep neighbours and distances? Does it invent groups in pure noise?'], [Scale, 'Decide', 'Say what you need. The measurements tell which map suits it, and why.']] as const).map(([I, t, x]) => <div key={t} className="idea"><I size={23} /><h3>{t}</h3><p>{x}</p></div>)}</div></>
  )
  const r = s?.result, now = m ?? s?.summary?.best ?? 'tsne', v = r && verdict(r)
  return (
    <>{r && v && s ? <section className="stage"><Sky xy={r.maps[now].xy} y={r.y} classes={r.classes} labels name={`${NAME[now]} map of ${s.name}`} height={440} free><div className="sky-top"><Seg value={now} options={METHODS.map((k) => [k, NAME[k]])} onPick={setM} name="Method" /></div></Sky><div className="tile stage-side"><small>{s.name}</small><h2>{v.title}</h2><p>{v.text}</p><dl className="facts">{METHODS.map((k) => <div key={k}><dt>{NAME[k]}</dt><dd>{pct(r.maps[k].classes.value, 1)}</dd></div>)}<div><dt>All {num(r.dims)} dimensions</dt><dd>{pct(r.data.classes.value, 1)}</dd></div></dl><Link to={`/studies/${s.id}`} className="btn main">Open the map<ArrowRight size={17} /></Link></div></section> : <Loading rows={2} />}
      <div className="toolbar"><h2>Studies</h2><Link to="/studies" className="more">See all</Link></div><StudyCards list={d.studies.slice(0, 4)} />{d.placed.length > 0 && <Card title="New rows" aside={<Link to="/placed" className="more">See all</Link>} className="flush"><PlacedTable list={d.placed} study /></Card>}{d.studies.length < 3 && <><h2 className="above">Other examples</h2>{cards}</>}</>
  )
}

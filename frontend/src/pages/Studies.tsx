import { useEffect, useState } from 'react'
import { FolderOpen, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ago, METHODS, NAME, nice, num, pct, type Study } from '../api'
import { useSession } from '../session'
import { Card, Empty } from '../parts/ui'
import Sky from '../parts/Sky'
import { Mark } from '../parts/charts'

export const StudyCards = ({ list }: { list: Study[] }) => <div className="gallery">{list.map((p) => { const s = p.summary; return (
  <Link key={p.id} to={`/studies/${p.id}`} className="tile frame">{p.status === 'done' && s ? <Sky xy={s.picture.xy} y={s.picture.y} name={`Map of ${p.name}`} height={190} size={2.2} /> : <div className={`sky blank ${p.status}`}>{p.status === 'running' ? <><progress max={100} value={p.progress} aria-label="Progress" /><span>{p.step}</span></> : <span>{p.step}</span>}</div>}
    <div><h3>{p.name}</h3><small>{nice(p.target)}, {ago(p.created)}</small>{s && <><dl>{METHODS.map((m) => <div key={m} className={m === s.best ? 'best' : ''}><dt><Mark id={m} /></dt><dd>{pct(s.values[m], 1)}</dd></div>)}</dl><small>{num(s.rows)} rows, {num(s.dims)} dimensions. {NAME[s.best]} suits the classes best.</small></>}</div></Link>) })}</div>

export default function Studies() {
  const { studies, refresh } = useSession(), [q, setQ] = useState(''), found = studies.filter((p) => `${p.name} ${p.target}`.toLowerCase().includes(q.toLowerCase()))
  useEffect(refresh, [refresh])
  if (!studies.length) return <Card><Empty icon={<FolderOpen size={28} />} title="No studies yet" text="A study needs a table with many columns and one column with labels."><Link to="/new" className="btn main">Draw the first map</Link></Empty></Card>
  return <><div className="toolbar"><label className="find-in"><Search size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a study" aria-label="Find a study" /></label><span className="muted">{num(found.length)} of {num(studies.length)}. The percentages are right guesses from the 15 nearest points.</span></div>{found.length ? <StudyCards list={found} /> : <Card><Empty icon={<Search size={26} />} title="No study has this name" text="Try another word." /></Card>}</>
}

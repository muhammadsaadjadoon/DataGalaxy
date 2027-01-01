import { useEffect, useState } from 'react'
import { LocateFixed } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { ago, api, num, pct, type Placed as Rows } from '../api'
import { useSession } from '../session'
import { Card, Empty, Loading } from '../parts/ui'

export function PlacedTable({ list, study = false }: { list: Rows[]; study?: boolean }) {
  const go = useNavigate()
  if (!list.length) return <Empty icon={<LocateFixed size={26} />} title="No new rows yet" text="Rows that were placed on a map appear here." />
  return <div className="table-box"><table className="list"><thead><tr><th scope="col">Data</th><th scope="col" className="r">Rows</th><th scope="col">Most frequent class</th><th scope="col" className="r">Unlike all others</th><th scope="col" className="r">Class guessed right</th></tr></thead><tbody>{list.map((b) => { const top = Object.entries(b.info.counts).sort((p, q) => q[1] - p[1])[0]; return <tr key={b.id} className="go" onClick={() => go(`/placed/${b.id}`)}><th scope="row"><Link to={`/placed/${b.id}`} onClick={(e) => e.stopPropagation()}>{b.name}</Link><small>{study && `${b.study}, `}{ago(b.created)}</small></th><td className="r">{num(b.rows)}</td><td>{top[0]}<small>{pct(top[1] / b.rows)}</small></td><td className="r">{num(b.info.unlike)}</td><td className="r strong">{b.info.right === undefined ? <span className="muted">not known</span> : pct(b.info.right, 1)}</td></tr> })}</tbody></table></div>
}

export default function Placed() {
  const { studies } = useSession(), [study, setStudy] = useState(''), [list, setList] = useState<Rows[] | null>(null), [error, setError] = useState(''), ready = studies.filter((s) => s.status === 'done')
  useEffect(() => { api.placed(study).then(setList, (e: Error) => setError(e.message)) }, [study])
  return <><div className="toolbar"><span className="muted">Rows that were added to a finished map.</span><div className="row">{ready.length > 1 && <select aria-label="Study" value={study} onChange={(e) => { setList(null); setStudy(e.target.value) }}><option value="">All studies</option>{ready.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}{ready[0] && <Link to={`/studies/${study || ready[0].id}/place`} className="btn main">Place new rows</Link>}</div></div>{error && <p className="alert" role="alert">{error}</p>}<Card className="flush">{list ? <PlacedTable list={list} study /> : <Loading rows={3} />}</Card></>
}

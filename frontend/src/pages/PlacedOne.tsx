import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, FileX2, Trash2 } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ago, api, fine, METHODS, NAME, nice, num, pct, plural, type FullPlaced, type MethodId, type Result } from '../api'
import { useSession } from '../session'
import Sky from '../parts/Sky'
import { Dot } from '../parts/charts'
import { Card, Dialog, Empty, Loading, Seg } from '../parts/ui'

const SIZE = 15
export default function PlacedOne() {
  const id = Number(useParams().id), { toast, refresh } = useSession(), go = useNavigate(), [b, setB] = useState<FullPlaced | null>(null), [r, setR] = useState<Result | null>(null), [error, setError] = useState(''), [skip, setSkip] = useState(0), [ask, setAsk] = useState(false), [m, setM] = useState<MethodId>('umap')
  useEffect(() => { api.placedOne(id, skip).then(setB, (e: Error) => setError(e.message)) }, [id, skip])
  const study = b?.study_id, dots = b?.dots
  useEffect(() => { if (study) api.study(study).then((s) => { setR(s.result); if (s.summary) setM(s.summary.best) }, () => undefined) }, [study])
  const added = useMemo(() => (dots ? { xy: dots.xy[m], y: dots.guess, odd: dots.unlike } : undefined), [dots, m])
  if (error) return <Card><Empty icon={<FileX2 size={26} />} title="These rows cannot be opened" text={error}><Link to="/placed" className="btn main">All new rows</Link></Empty></Card>
  if (!b) return <Loading rows={4} />
  const remove = async () => { try { await api.deletePlaced(id); refresh(); go('/placed'); toast('Rows deleted.') } catch (e) { toast((e as Error).message, true) } }, i = b.info
  return (
    <><div className="toolbar"><p className="file-line"><strong>{b.name}</strong><Link to={`/studies/${b.study_id}`}>{b.study}</Link>, {plural(b.rows, 'row')}, {ago(b.created)}</p><div className="row"><a className="btn main" href={`/api/placed/${id}/rows.csv`} download><Download size={17} />Download</a><button type="button" className="btn square" aria-label="Delete these rows" onClick={() => setAsk(true)}><Trash2 size={18} /></button></div></div>
      {r ? <div className="stage"><Sky xy={r.maps[m].xy} y={r.y} added={added} name={`New rows on the map of ${NAME[m]}`} height={480} free><div className="sky-top"><Seg value={m} options={METHODS.map((k) => [k, NAME[k]])} onPick={setM} name="Method" /></div></Sky>
        <aside className="tile inspector"><h3>Likely classes</h3><ul className="share">{Object.entries(i.counts).sort((p, q) => q[1] - p[1]).map(([c, n]) => <li key={c}><Dot i={r.classes.indexOf(c)} text={c} /><b>{num(n)}</b><small>{pct(n / b.rows)}</small></li>)}</ul><dl className="facts">{i.right !== undefined && <div><dt>Guessed right</dt><dd>{pct(i.right, 1)}</dd></div>}<div><dt>Unlike all others</dt><dd>{num(i.unlike)}</dd></div>{i.right_unlike !== undefined && <div><dt>Right among those</dt><dd>{pct(i.right_unlike)}</dd></div>}</dl><p className="muted small-text">White ring: a new row. Red ring: further from everything than 99% of the rows on the map, so its class is a wild guess. Right guesses count every class the same.{m === 'tsne' ? ' On t-SNE, the places are only an approximation.' : ''}{b.rows > 2000 ? ' The map shows the first 2,000.' : ''}</p></aside></div> : <Loading rows={2} />}
      <Card title="Rows" className="flush"><div className="table-box"><table className="list tight"><thead><tr><th scope="col" className="r">Row</th>{b.columns.map((c) => <th key={c} scope="col">{nice(c)}</th>)}</tr></thead><tbody>{b.rows_shown.map((q, n) => <tr key={n}><td className="r muted">{num(skip + n + 1)}</td>{q.map((v, j) => { const c = b.columns[j]; return <td key={j} className={j === 0 ? 'strong' : ''}>{c === 'unlike all others' ? (v === 'yes' ? <span className="tag">unlike</span> : '') : c === 'neighbours of this class' ? pct(v as number) : typeof v === 'number' ? fine(v) : v ?? <span className="gone">missing</span>}</td> })}</tr>)}</tbody></table></div>{b.rows > SIZE && <footer className="pager"><span className="muted">{num(skip + 1)} to {num(Math.min(b.rows, skip + SIZE))} of {num(b.rows)}</span><div className="row"><button type="button" className="btn square" aria-label="Earlier rows" disabled={!skip} onClick={() => setSkip(skip - SIZE)}><ChevronLeft size={18} /></button><button type="button" className="btn square" aria-label="Later rows" disabled={skip + SIZE >= b.rows} onClick={() => setSkip(skip + SIZE)}><ChevronRight size={18} /></button></div></footer>}</Card>
      {ask && <Dialog title="Delete these rows?" onClose={() => setAsk(false)}><p>{plural(b.rows, 'row')} will disappear from the map. The map itself stays.</p><div className="row"><button type="button" className="btn danger" onClick={remove}>Delete</button><button type="button" className="btn" onClick={() => setAsk(false)}>Keep them</button></div></Dialog>}</>
  )
}

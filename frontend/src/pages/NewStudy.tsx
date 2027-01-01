import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api, num, pct, type Dataset, type Sample, type Scale, type Size } from '../api'
import { useSession } from '../session'
import { Card, Drop } from '../parts/ui'

const SIZES: [Size, string, string][] = [['quick', 'Quick', 'Up to 1,500 rows, about 20 seconds'], ['normal', 'Normal', 'Up to 3,000 rows, about a minute'], ['thorough', 'Thorough', 'Up to 6,000 rows, a few minutes']]
const TASKS = { binary: 'Two classes', classes: 'Several classes', number: 'A number. It is cut into four groups' }
const SCALES: [Scale, string][] = [['auto', 'Automatic'], ['each', 'Every column alone'], ['same', 'One scale for all']]

export default function NewStudy() {
  const { refresh } = useSession(), go = useNavigate(), [query] = useSearchParams(), asked = useRef(''), [samples, setSamples] = useState<Sample[]>([]), [d, setD] = useState<Dataset | null>(null), [busy, setBusy] = useState(''), [error, setError] = useState('')
  const [name, setName] = useState(''), [target, setTarget] = useState(''), [scale, setScale] = useState<Scale>('auto'), [leave, setLeave] = useState<string[]>([]), [size, setSize] = useState<Size>('normal')
  const open = useCallback(async (work: () => Promise<Dataset>, what: string, title: string) => { setBusy(what); setError(''); try { const x = await work(); setD(x); setName(title); setTarget(x.suggested.target ?? ''); setLeave([]) } catch (e) { setError((e as Error).message) } finally { setBusy('') } }, [])
  const sample = useCallback((s: Sample) => open(() => api.sample(s.id), `Opening ${s.title.toLowerCase()}`, s.title), [open])
  useEffect(() => { api.samples().then((all) => { setSamples(all); const s = all.find((x) => x.id === query.get('sample')); if (s && asked.current !== s.id) { asked.current = s.id; sample(s) } }, () => undefined) }, [query, sample])
  const upload = (f: File) => open(() => api.upload(f), `Reading ${f.name}`, f.name.replace(/\.[^.]+$/, '').replaceAll(/[_-]+/g, ' '))
  if (!d) return (
    <>{error && <p className="alert" role="alert">{error}</p>}<div className="two"><Card title="Your table" text="One row for each thing, many columns that describe it, and one column with its class."><Drop busy={busy} text="CSV, Excel or Parquet, up to 100 MB" onFile={upload} /><p className="muted">At least 200 rows. The file stays on this computer.</p></Card><Card title="Real examples"><ul className="examples">{samples.map((s) => <li key={s.id}><button type="button" disabled={!!busy} onClick={() => sample(s)}><span><strong>{s.about}</strong><small>{s.text} {num(s.rows)} rows, {num(s.dims)} columns. {s.source}.</small></span><ArrowRight size={18} /></button></li>)}</ul></Card></div></>
  )
  const col = d.columns.find((c) => c.name === target), inputs = d.columns.filter((c) => c.name !== target)
  const start = async () => { setBusy('Checking your choices'); setError(''); try { const r = await api.create({ dataset_id: d.id, name: name.trim() || d.name, target, leave, size, scale }); refresh(); go(`/studies/${r.id}`) } catch (e) { setError((e as Error).message); setBusy(''); window.scrollTo({ top: 0, behavior: 'smooth' }) } }
  return (
    <>{error && <p className="alert" role="alert">{error}</p>}<div className="toolbar"><p className="file-line"><strong>{d.name}</strong>{num(d.rows)} rows, {num(d.columns.length)} columns</p><button type="button" className="btn" onClick={() => setD(null)}><ArrowLeft size={17} />Other file</button></div>
      <div className="main-side"><div className="stack"><Card title="What gives the points their colour?"><div className="fields"><label className="field"><span>Label</span><select value={target} onChange={(e) => setTarget(e.target.value)}><option value="" disabled>Choose a column</option>{d.columns.filter((c) => c.task).slice(0, 400).map((c) => <option key={c.name}>{c.name}</option>)}</select>{col?.task && <small>{TASKS[col.task]}{col.values.length > 0 && `. ${col.values.slice(0, 4).map((v) => `${v.value} ${pct(v.share)}`).join(', ')}`}</small>}</label>
        <label className="field"><span>Scale of the numbers</span><select value={scale} onChange={(e) => setScale(e.target.value as Scale)}>{SCALES.map(([k, x]) => <option key={k} value={k}>{x}</option>)}</select><small>{scale === 'same' ? 'For columns with the same unit, such as pixels.' : scale === 'each' ? 'So that large numbers do not drown small ones.' : 'Pixels keep one scale, other columns get their own.'}</small></label></div></Card>
        <Card title="Inputs" text="These columns describe the rows. Switch off what should not count, such as columns that give the label away."><div className="chips">{inputs.slice(0, 120).map((c) => { const on = !leave.includes(c.name); return <button key={c.name} type="button" aria-pressed={on} onClick={() => setLeave(on ? [...leave, c.name] : leave.filter((x) => x !== c.name))}>{c.name}</button> })}</div>{inputs.length > 120 && <p className="muted">and {num(inputs.length - 120)} more</p>}</Card>
        <Card title="First rows" className="flush"><div className="table-box"><table className="list tight"><thead><tr>{d.columns.slice(0, 40).map((c) => <th key={c.name} scope="col">{c.name}</th>)}</tr></thead><tbody>{d.preview.map((r, i) => <tr key={i}>{r.slice(0, 40).map((v, j) => <td key={j}>{v ?? ''}</td>)}</tr>)}</tbody></table></div></Card></div>
        <Card title="Study" className="sticky"><label className="field"><span>Name</span><input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></label><fieldset className="sizes"><legend>Length</legend>{SIZES.map(([k, s, t]) => <label key={k}><input type="radio" name="size" checked={size === k} onChange={() => setSize(k)} /><span><strong>{s}</strong><small>{t}</small></span></label>)}</fieldset><p className="muted">15 maps are drawn: three methods, other settings, a second try, and pure noise. The first start of UMAP takes up to a minute more.</p><button type="button" className="btn main big" disabled={!!busy || !col?.task || inputs.length - leave.length < 3} onClick={start}>{busy || 'Draw the maps'}{!busy && <ArrowRight size={18} />}</button></Card></div></>
  )
}

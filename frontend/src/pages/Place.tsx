import { useEffect, useState } from 'react'
import { Code, Copy, FlaskConical, Upload } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { api, num, type FullStudy, type Placed } from '../api'
import { useSession } from '../session'
import { Card, Drop, Loading } from '../parts/ui'
import { PlacedTable } from './Placed'

const WAYS = [['file', 'File', Upload], ['example', 'Rows that stayed out', FlaskConical], ['api', 'Program', Code]] as const
export default function Place({ study, onChange }: { study: FullStudy; onChange: () => void }) {
  const { toast } = useSession(), go = useNavigate(), r = study.result!, [way, setWay] = useState<(typeof WAYS)[number][0]>('file'), [busy, setBusy] = useState(''), [list, setList] = useState<Placed[] | null>(null)
  useEffect(() => { api.placed(study.id).then(setList, () => undefined) }, [study.id])
  const send = async (work: () => Promise<Placed>, what: string) => { setBusy(what); try { const b = await work(); onChange(); go(`/placed/${b.id}`) } catch (e) { toast((e as Error).message, true); setBusy('') } }, code = `import requests\n\nr = requests.post(\n    "${location.origin}/api/v1/studies/${study.id}/place",\n    headers={"Authorization": "Bearer YOUR_KEY"},\n    json={"rows": [{"column": "value"}]},\n).json()\nfor row in r["results"]:\n    print(row["likely class"], row["umap_x"], row["umap_y"])`
  return (
    <><div className="main-side"><Card title="Where do they belong?"><div className="tabs" role="tablist" aria-label="Way">{WAYS.map(([v, s, I]) => <button key={v} type="button" role="tab" aria-selected={way === v} onClick={() => setWay(v)}><I size={17} />{s}</button>)}</div>
      {way === 'file' ? <Drop small busy={busy} text={`The same columns as the table of this map. If “${r.target}” is filled in, the guesses are checked.`} onFile={(f) => send(() => api.send(study.id, f), `Placing ${f.name}`)} />
        : way === 'example' ? <div className="ask"><p>{num(r.all - r.rows)} rows of your file are not on the map. Their true classes are known, so they show how well new rows are placed.</p><div className="row">{[1, 25, 200].filter((n) => n <= r.all - r.rows).map((n) => <button key={n} type="button" className={`btn ${n === 25 ? 'main' : ''}`} disabled={!!busy} onClick={() => send(() => api.example(study.id, n), 'Placing')}>{busy || (n === 1 ? 'Place one row' : `Place ${n} rows`)}</button>)}</div></div>
          : <div className="ask"><p>Other programs send rows, and get their place on all maps and the likely class. Up to {num(2000)} rows in one call.</p><pre tabIndex={0}>{code}</pre><div className="row"><button type="button" className="btn main" onClick={() => { navigator.clipboard?.writeText(code).then(() => toast('Copied.'), () => toast('Copying is blocked. Select the text instead.', true)) }}><Copy size={17} />Copy</button><Link to="/account?tab=api" className="btn">Get a key</Link></div></div>}</Card>
      <Card title="How each map does it"><dl className="how"><div><dt>PCA</dt><dd>Exactly. The same directions are used again.</dd></div><div><dt>UMAP</dt><dd>With an estimate. The net of neighbours is kept, and the row finds its place in it.</dd></div><div><dt>t-SNE</dt><dd>It has no rule for new rows. The app puts them between their five nearest neighbours, and this is only an approximation.</dd></div></dl><p className="muted small-text">The class is always guessed in all dimensions, not on a map.</p></Card></div><Card title="Placed on this map" className="flush">{list ? <PlacedTable list={list} /> : <Loading />}</Card></>
  )
}

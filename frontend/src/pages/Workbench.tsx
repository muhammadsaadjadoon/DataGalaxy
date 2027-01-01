import { useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'
import { pct } from '../api'
import { begin, dice, step, WORLDS, type Run } from '../tsne'
import Sky from '../parts/Sky'
import { Card } from '../parts/ui'

const END = 600
export default function Workbench() {
  const [world, setWorld] = useState('three'), [width, setWidth] = useState(20), [seed, setSeed] = useState(1), [going, setGoing] = useState(true), data = useMemo(() => WORLDS[world].make(dice(7)), [world]), start = useMemo(() => begin(data.X, width, seed), [data, width, seed]), [run, setRun] = useState<Run>(start), last = useRef(start)
  if (last.current !== start) { last.current = start; setRun(start) }
  useEffect(() => { if (!going || run.t >= END) return; const f = requestAnimationFrame(() => { let r = run; for (let i = 0; i < 4; i++) r = step(r); if (last.current === start) setRun(r) }); return () => cancelAnimationFrame(f) }, [going, run, start])
  const flat = useMemo(() => data.X.map((p): [number, number] => [p[0], p[1]]), [data]), read = world === 'three' ? 'The gaps look alike, although one is five times as large. Distances between islands are not to be trusted. With a high perplexity it gets a little better.' : world === 'sizes' ? 'Both islands get about the same size. t-SNE spreads dense groups and shrinks wide ones, so the size of an island says nothing.' : world === 'noise' ? 'With a perplexity of 2 to 5, small clumps appear, but there is nothing. With 30, the cloud gets round and even.' : 'One ring must be cut open, or they lie side by side. In the data, they pass through each other.'
  return (
    <><div className="goals" role="group" aria-label="Data">{Object.entries(WORLDS).map(([k, v]) => <button key={k} type="button" aria-pressed={k === world} onClick={() => { setWorld(k); setGoing(true) }}><span>{v.name}</span></button>)}</div>
      <div className="stage"><Sky xy={run.Y} y={data.y} name="t-SNE at work" height={500} size={4.5} jump /><aside className="tile inspector"><h3>{WORLDS[world].name}</h3><p>{WORLDS[world].what}</p><Sky xy={flat} y={data.y} name="The data, first two columns" height={170} size={2.6} /><small className="muted">The data, seen along two of their {data.X[0].length} columns</small>
        <label className="slider"><span>Perplexity<b>{width}</b></span><input type="range" min={2} max={60} value={width} aria-label="Perplexity" style={{ '--v': pct((width - 2) / 58, 1) } as React.CSSProperties} onChange={(e) => { setWidth(Number(e.target.value)); setGoing(true) }} /></label><label className="slider"><span>Steps<b>{run.t}</b></span><progress max={END} value={run.t} aria-label="Steps" /></label><div className="row"><button type="button" className="btn main" disabled={run.t >= END} onClick={() => setGoing(!going)}>{going && run.t < END ? <Pause size={17} /> : <Play size={17} />}{run.t >= END ? 'Finished' : going ? 'Pause' : 'Go on'}</button><button type="button" className="btn" onClick={() => { setSeed(seed + 1); setGoing(true) }}><RotateCcw size={17} />Other start</button></div></aside></div>
      <Card title="What to see here"><p>{read}</p><p className="muted">This is a complete t-SNE with 120 points that runs in your browser. Near points pull each other, and all points push each other away, until the forces are in balance.</p></Card></>
  )
}

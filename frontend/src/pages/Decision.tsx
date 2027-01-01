import { useState } from 'react'
import { Copy } from 'lucide-react'
import { NAME, num, type Result } from '../api'
import { useSession } from '../session'
import { judge, reason } from '../words'
import { Mark } from '../parts/charts'
import { Card } from '../parts/ui'

export default function Decision({ r }: { r: Result }) {
  const { toast } = useSession(), goals = Object.entries(r.goals), [goal, setGoal] = useState(goals[0][0]), [w, setW] = useState<Record<string, number>>(goals[0][1].weights), own = goal === '', list = judge(r, w), why = reason(r, w), sum = Object.values(w).reduce((a, b) => a + b, 0), keys = Object.keys(r.rules), name = own ? 'Your own goal' : r.goals[goal].name
  const text = `Goal: ${name}. ${why} Weights: ${keys.filter((k) => w[k]).map((k) => `${r.rules[k].name.toLowerCase()} ${num(((w[k] ?? 0) / sum) * 100)}%`).join(', ')}. Measured on ${num(r.rows)} rows with ${num(r.dims)} dimensions.`
  return (
    <><div className="goals" role="group" aria-label="Goal">{goals.map(([k, g]) => <button key={k} type="button" aria-pressed={k === goal} onClick={() => { setGoal(k); setW(g.weights) }}><span>{g.name}</span><b>{NAME[g.ranking[0].id]}</b></button>)}</div>
      <div className="main-side"><section className="tile answer"><small>{name}</small><h2 className="huge">{sum ? NAME[list[0].id] : 'Give at least one weight'}</h2>{sum > 0 && <p>{why}</p>}<ul className="totals">{list.map((q) => <li key={q.id} className={`m-${q.id}`}><Mark id={q.id} /><div role="img" aria-label={`${NAME[q.id]}: ${num(q.value, 2)}`}>{q.parts.filter((p) => p.part > 0).map((p, i) => <i key={p.key} title={`${r.rules[p.key].name}: ${num(p.part, 2)}`} style={{ width: `${p.part * 100}%`, opacity: 1 - i * 0.14 }} />)}</div><b>{num(q.value, 2)}</b></li>)}</ul><button type="button" className="btn" onClick={() => { navigator.clipboard?.writeText(text).then(() => toast('Copied.'), () => toast('Copying is blocked.', true)) }}><Copy size={17} />Copy the reason</button></section>
        <Card title="What matters to you?" text="Move a slider to make your own goal.">{keys.map((k) => <label key={k} className="slider"><span>{r.rules[k].name}<b>{sum ? `${num(((w[k] ?? 0) / sum) * 100)}%` : '0%'}</b></span><input type="range" min={0} max={10} value={w[k] ?? 0} aria-label={`Weight of ${r.rules[k].name.toLowerCase()}`} style={{ '--v': `${(w[k] ?? 0) * 10}%` } as React.CSSProperties} onChange={(e) => { setW({ ...w, [k]: Number(e.target.value) }); setGoal('') }} /></label>)}</Card></div>
      <Card title="The measurements behind it" text="Every criterion goes from 0 to 1. The total is their weighted average, nothing else." className="flush"><div className="table-box"><table className="list"><thead><tr><th scope="col">Criterion</th><th scope="col" className="r">Weight</th>{(['pca', 'tsne', 'umap'] as const).map((m) => <th key={m} scope="col" className="r"><Mark id={m} /></th>)}</tr></thead><tbody>{keys.map((k) => { const v = (['pca', 'tsne', 'umap'] as const).map((m) => r.criteria[m][k]), best = Math.max(...v); return <tr key={k} className={w[k] ? '' : 'faded'}><th scope="row">{r.rules[k].name}<small>{r.rules[k].how}</small></th><td className="r">{sum ? num(((w[k] ?? 0) / sum) * 100) : 0}%</td>{v.map((q, i) => <td key={i} className={`r ${q === best ? 'strong' : ''}`}>{num(q, 2)}</td>)}</tr> })}</tbody></table></div><p className="foot">The weights are a proposal, not a law of nature. If a small change of the weights turns the order around, both maps are good enough.</p></Card></>
  )
}

import { useState } from 'react'
import { NAME, num, pct, type Span } from '../api'
import { ink } from '../words'
import { useWidth } from './ui'

export function ticks(a: number, b: number, n = 4): number[] {
  const raw = (b - a || Math.abs(a) || 1) / n, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= raw)!
  const out = []; for (let v = Math.ceil(a / s - 1e-9) * s; v <= b + s * 1e-9; v += s) out.push(Number(v.toPrecision(12)))
  return out
}
export const signed = (v: number, d = 3) => `${v < 0 ? '−' : '+'}${num(Math.abs(v), d)}`
const SHAPES: Record<string, string> = { pca: 'M-5 0a5 5 0 1 0 10 0a5 5 0 1 0-10 0', tsne: 'M-4.500-4.500h9v9h-9z', umap: 'M0-5.800 5.500 4.300h-11z', data: 'M0-6.200 5.800 0 0 6.200-5.800 0z' }
/** Every method has its own colour and its own shape. */
export const Mark = ({ id, text }: { id: string; text?: string }) => <span className={`mark m-${id}`}><svg viewBox="-8 -8 16 16" width={15} height={15} aria-hidden><path d={SHAPES[id]} /></svg>{text ?? NAME[id]}</span>
export const Dot = ({ i, text }: { i: number; text: string }) => <span className="star"><i style={{ background: ink(i) }} />{text}</span>

export interface Line { id: string; name?: string; pts: { x: number; y: number }[] }
/** Curves over steps of equal width, with names at their ends. */
export function Curves({ lines, height = 330, xName, yText, xText = (v) => String(v), limits }: { lines: Line[]; height?: number; xName: string; yText: (v: number) => string; xText?: (v: number) => string; limits?: [number, number] }) {
  const [ref, w] = useWidth<HTMLDivElement>(700), [hit, setHit] = useState<number | null>(null), wide = w > 520, L = 58, R = wide ? (lines.length > 1 ? 118 : 20) : 14, T = 14, B = 46, xs = [...new Set(lines.flatMap((l) => l.pts.map((p) => p.x)))].sort((a, b) => a - b), all = lines.flatMap((l) => l.pts.map((p) => p.y)), [lo, hi] = limits ?? [Math.min(...all), Math.max(...all)], pad = limits ? 0 : (hi - lo) * 0.07, a = lo - pad, b = hi + pad, x = (v: number) => L + (xs.indexOf(v) / (xs.length - 1 || 1)) * (w - L - R), y = (v: number) => T + (1 - (v - a) / (b - a || 1)) * (height - T - B)
  const ends = lines.map((l) => ({ ...l, y: y(l.pts[l.pts.length - 1].y) })).sort((p, q) => p.y - q.y)
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 19)
  if (ends.length) ends[ends.length - 1].y = Math.min(ends[ends.length - 1].y, height - B)
  for (let i = ends.length - 2; i >= 0; i--) ends[i].y = Math.min(ends[i].y, ends[i + 1].y - 19)
  const move = (e: React.PointerEvent<SVGSVGElement>) => { const q = e.clientX - e.currentTarget.getBoundingClientRect().left; setHit(xs.reduce((p, c) => (Math.abs(x(c) - q) < Math.abs(x(p) - q) ? c : p))) }, name = (l: Line) => l.name ?? NAME[l.id]
  return (
    <div ref={ref} className="plot"><svg width={w} height={height} role="img" aria-label={`${xName}. ${lines.map((l) => `${name(l)}: ${l.pts.map((p) => `${yText(p.y)} at ${xText(p.x)}`).join(', ')}`).join('. ')}`} onPointerMove={move} onPointerLeave={() => setHit(null)}>
      {ticks(a, b).map((v) => <g key={v}><line x1={L} x2={w - R} y1={y(v)} y2={y(v)} className="rule" /><text x={L - 11} y={y(v) + 4} textAnchor="end">{yText(v)}</text></g>)}{xs.map((v, i) => (w / xs.length > 44 || i % 2 === 0) && <text key={v} x={x(v)} y={height - B + 22} textAnchor="middle">{xText(v)}</text>)}<text x={(L + w - R) / 2} y={height - 4} textAnchor="middle" className="axis">{xName}</text>
      {lines.map((l) => <g key={l.id} className={`m-${l.id}`}><path className="line" d={l.pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.x)} ${y(p.y)}`).join('')} />{l.pts.map((p) => <path key={p.x} className="shape" d={SHAPES[l.id]} transform={`translate(${x(p.x)} ${y(p.y)})`} />)}</g>)}
      {wide && lines.length > 1 && ends.map((e) => <text key={e.id} x={w - R + 15} y={e.y + 5} className="name">{name(e)}</text>)}{hit !== null && <line x1={x(hit)} x2={x(hit)} y1={T} y2={height - B} className="cursor" />}</svg>
      {!wide && lines.length > 1 && <div className="keys">{lines.map((l) => <Mark key={l.id} id={l.id} text={name(l)} />)}</div>}
      {hit !== null && <div className={`tip ${x(hit) > w * 0.55 ? 'left' : ''}`} style={{ left: x(hit), top: T + 70 }}><b>{xText(hit)} {xName.toLowerCase()}</b>{lines.map((l) => { const p = l.pts.find((q) => q.x === hit); return p && <span key={l.id}><Mark id={l.id} text={name(l)} /><em>{yText(p.y)}</em></span> })}</div>}</div>
  )
}

/** Shares from a start line to 100%, with their 95% range. */
export function Bars({ rows, from, text }: { rows: { id: string; v: Span }[]; from: number; text: string }) {
  const x = (v: number) => pct(Math.max(0, (v - from) / (1 - from)), 2)
  return <ul className="bars">{rows.map(({ id, v }) => <li key={id} className={`m-${id}`}><Mark id={id} /><div role="img" aria-label={`${pct(v.value, 1)}, range ${pct(v.low, 1)} to ${pct(v.high, 1)}`}><i style={{ width: x(v.value) }} /><s style={{ left: x(v.low), right: `calc(100% - ${x(v.high)})` }} /></div><b>{pct(v.value, 1)}</b></li>)}<li className="scale"><span /><div><span>{pct(from)} {text}</span><span>100%</span></div><span /></li></ul>
}

/** Who sits among whom. */
export function Mix({ mix, classes }: { mix: number[][]; classes: string[] }) {
  return <div className="table-box"><table className="mix"><thead><tr><td />{classes.map((c, i) => <th key={c} scope="col"><Dot i={i} text={c} /></th>)}</tr></thead><tbody>{mix.map((row, i) => <tr key={i}><th scope="row"><Dot i={i} text={classes[i]} /></th>{row.map((v, j) => <td key={j} className={i === j ? 'own' : v >= 0.05 ? 'seen' : ''} style={{ '--h': v } as React.CSSProperties}>{v >= 0.005 ? num(v * 100) : ''}</td>)}</tr>)}</tbody></table></div>
}

/** How many pairs have which distance in the data (to the right) and on the map (up). */
export function Shepard({ cells, name }: { cells: number[][]; name: string }) {
  const n = cells.length
  return <svg viewBox={`-3 -3 ${n + 6} ${n + 6}`} className="shepard" role="img" aria-label={`Distances in the data against distances on the map of ${name}`}><rect width={n} height={n} className="base" />{cells.flatMap((c, x) => c.map((v, y) => v > 0.004 && <rect key={`${x}-${y}`} x={x} y={n - 1 - y} width={1.02} height={1.02} style={{ opacity: Math.min(1, 0.12 + v ** 0.6) }} />))}</svg>
}

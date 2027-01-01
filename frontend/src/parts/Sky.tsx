import { useEffect, useMemo, useRef, useState } from 'react'
import { Maximize, Minus, Plus } from 'lucide-react'
import type { XY } from '../api'
import { fit, ink, middle, within } from '../words'
import { useWidth } from './ui'

export interface Pictures { bytes: Uint8Array; side: number }
interface Props {
  xy: XY[]; y?: number[]; name: string; height: number; classes?: string[]; hidden?: Set<number>; labels?: boolean; focus?: number | null; onFocus?: (i: number | null) => void; onPick?: (i: number) => void
  lasso?: boolean; onLasso?: (points: number[]) => void; chosen?: Set<number> | null; pictures?: Pictures | null; free?: boolean; jump?: boolean; size?: number; added?: { xy: XY[]; y: number[]; odd: boolean[] }; children?: React.ReactNode
}
const SKY = '#0b1420', still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/** All thumbnails in one large picture, each in the colour of its class. */
function sheet({ bytes, side }: Pictures, y: number[]): HTMLCanvasElement | null {
  const n = Math.floor(bytes.length / (side * side)), cols = Math.ceil(Math.sqrt(n)), c = document.createElement('canvas')
  c.width = cols * side; c.height = Math.ceil(n / cols) * side
  const g = c.getContext('2d')
  if (!g) return null
  const img = g.createImageData(c.width, c.height), rgb = [...Array(12)].map((_, i) => [1, 3, 5].map((k) => parseInt(ink(i).slice(k, k + 2), 16)))
  for (let i = 0; i < n; i++) { const ox = (i % cols) * side, oy = Math.floor(i / cols) * side, k = rgb[y[i] % 12]; for (let p = 0; p < side * side; p++) { const at = ((oy + Math.floor(p / side)) * c.width + ox + (p % side)) * 4, v = bytes[i * side * side + p]; img.data[at] = k[0]; img.data[at + 1] = k[1]; img.data[at + 2] = k[2]; img.data[at + 3] = v } }
  g.putImageData(img, 0, 0)
  return c
}

/** The sky: every row is a star. New coordinates make the stars fly to their new places. */
export default function Sky({ xy, y, name, height, classes, hidden, labels = false, focus = null, onFocus, onPick, lasso = false, onLasso, chosen, pictures, free = false, jump = false, size = 2.6, added, children }: Props) {
  const [box, w] = useWidth<HTMLDivElement>(500), ref = useRef<HTMLCanvasElement>(null), [view, setView] = useState({ z: 1, x: 0, y: 0 }), [line, setLine] = useState<XY[]>([]), drag = useRef<{ x: number; y: number; moved: boolean } | null>(null), now = useRef<XY[]>([]), [tick, setTick] = useState(0)
  const to = useMemo(() => fit(added ? [...xy, ...added.xy] : xy), [xy, added]), goal = useMemo(() => xy.map(to), [xy, to]), extra = useMemo(() => added?.xy.map(to), [added, to]), atlas = useMemo(() => (pictures && y ? sheet(pictures, y) : null), [pictures, y])
  useEffect(() => {
    const from = now.current
    if (jump || from.length !== goal.length || still()) { now.current = goal; setTick((t) => t + 1); return }
    const start = performance.now(); let f = 0
    const go = (t: number) => { const q = Math.min(1, (t - start) / 900), e = q < 0.5 ? 4 * q ** 3 : 1 - (-2 * q + 2) ** 3 / 2; now.current = goal.map((p, i) => [from[i][0] + (p[0] - from[i][0]) * e, from[i][1] + (p[1] - from[i][1]) * e]); setTick((k) => k + 1); if (q < 1) f = requestAnimationFrame(go) }
    f = requestAnimationFrame(go)
    return () => cancelAnimationFrame(f)
  }, [goal, jump])
  const bar = free ? (w < 560 && children ? 104 : 62) : 0, R = (Math.min(w, height - bar) / 2) * (free ? 0.95 : 0.9) * view.z, sx = (p: XY) => w / 2 + view.x + p[0] * R, sy = (p: XY) => (height + bar * 0.9) / 2 + view.y - p[1] * R
  useEffect(() => {
    const c = ref.current, g = c?.getContext('2d')
    if (!c || !g) return
    const d = Math.min(2, window.devicePixelRatio || 1), P = now.current, r = size * Math.min(2.2, view.z ** 0.5), show = (i: number) => !(y && hidden?.has(y[i]))
    c.width = w * d; c.height = height * d; g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = SKY; g.fillRect(0, 0, w, height)
    g.fillStyle = '#ffffff12'; const gap = 46; for (let a = ((w / 2 + view.x) % gap) - gap; a < w; a += gap) for (let b = ((height / 2 + view.y) % gap) - gap; b < height; b += gap) g.fillRect(a, b, 1.5, 1.5)
    const faint = added ? 0.32 : 0.9
    if (atlas && pictures) { const s = pictures.side, cols = atlas.width / s, big = Math.max(13, Math.min(64, 15 * view.z ** 0.8)); g.imageSmoothingEnabled = big > s; for (let i = 0; i < P.length; i++) { if (!show(i)) continue; const a = sx(P[i]), b = sy(P[i]); if (a < -big || b < -big || a > w + big || b > height + big) continue; g.globalAlpha = chosen && !chosen.has(i) ? 0.12 : 1; g.drawImage(atlas, (i % cols) * s, Math.floor(i / cols) * s, s, s, a - big / 2, b - big / 2, big, big) } }
    else { const groups = y ? [...new Set(y)] : [-1]; for (const k of groups) { if (hidden?.has(k)) continue; g.fillStyle = k < 0 ? '#c5d3df' : ink(k); for (const dim of chosen ? [true, false] : [false]) { g.globalAlpha = dim ? 0.14 : faint; g.beginPath(); for (let i = 0; i < P.length; i++) { if ((y && y[i] !== k) || (chosen && chosen.has(i) === dim)) continue; const a = sx(P[i]), b = sy(P[i]); if (a < -9 || b < -9 || a > w + 9 || b > height + 9) continue; g.moveTo(a + r, b); g.arc(a, b, r, 0, 7) } g.fill() } } }
    g.globalAlpha = 1
    extra?.forEach((p, i) => { const a = sx(p), b = sy(p); g.beginPath(); g.arc(a, b, 6.5, 0, 7); g.fillStyle = ink(added!.y[i]); g.fill(); g.lineWidth = 2; g.strokeStyle = added!.odd[i] ? '#ff5047' : '#fff'; g.stroke(); if (added!.odd[i]) { g.beginPath(); g.arc(a, b, 11, 0, 7); g.stroke() } })
    if (labels && y && classes) { g.font = '650 13px "Red Hat Text Variable", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const put: [number, number, number][] = []; classes.forEach((t, k) => { if (hidden?.has(k)) return; const own = P.filter((_, i) => y[i] === k); if (!own.length) return; const mx = sx([middle(own.map((p) => p[0])), 0]), my = sy([0, middle(own.map((p) => p[1]))]); if (mx < 0 || my < 0 || mx > w || my > height) return; const wide = g.measureText(t).width + 16; let a = Math.min(w - wide / 2 - 4, Math.max(wide / 2 + 4, mx)), b = Math.min(height - 16, Math.max(16, my)); for (let n = 0; n < 24 && put.some(([u, v, m]) => Math.abs(u - a) < (m + wide) / 2 && Math.abs(v - b) < 25); n++) b += n % 2 ? -25 * (n + 1) : 25 * (n + 1); b = Math.min(height - 16, Math.max(16, b)); put.push([a, b, wide]); g.fillStyle = '#0b1420d9'; g.beginPath(); g.roundRect(a - wide / 2, b - 11.5, wide, 23, 11.5); g.fill(); g.strokeStyle = ink(k); g.lineWidth = 1.5; g.stroke(); g.fillStyle = '#fff'; g.fillText(t, a, b + 0.5) }) }
    if (focus !== null && P[focus] && show(focus)) { const a = sx(P[focus]), b = sy(P[focus]); g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(a, b, 10, 0, 7); g.stroke(); if (y) { g.fillStyle = ink(y[focus]); g.beginPath(); g.arc(a, b, 4.5, 0, 7); g.fill() } }
    if (line.length > 1) { g.beginPath(); line.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.closePath(); g.fillStyle = '#c8f03122'; g.fill(); g.strokeStyle = '#c8f031'; g.lineWidth = 2; g.stroke() }
  })
  void tick
  const at = (e: React.PointerEvent): XY => { const b = e.currentTarget.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top] }
  const nearest = ([a, b]: XY) => { let best = -1, top = 260; now.current.forEach((p, i) => { if (y && hidden?.has(y[i])) return; const q = (sx(p) - a) ** 2 + (sy(p) - b) ** 2; if (q < top) { top = q; best = i } }); return best < 0 ? null : best }
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => { const [a, b] = at(e); if (lasso) { e.currentTarget.setPointerCapture?.(e.pointerId); setLine([[a, b]]) } else { drag.current = { x: a, y: b, moved: false }; if (free) e.currentTarget.setPointerCapture?.(e.pointerId) } }
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => { const p = at(e), d = drag.current; if (line.length) { setLine((l) => [...l, p]); return } if (d && free && (view.z > 1 || d.moved || e.pointerType === 'mouse')) { const dx = p[0] - d.x, dy = p[1] - d.y; if (d.moved || Math.hypot(dx, dy) > 4) { d.moved = true; d.x = p[0]; d.y = p[1]; setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy })) } return } onFocus?.(nearest(p)) }
  const up = (e: React.PointerEvent<HTMLCanvasElement>) => { if (line.length) { if (line.length > 5) { const found: number[] = []; now.current.forEach((p, i) => { if (!(y && hidden?.has(y[i])) && within([sx(p), sy(p)], line)) found.push(i) }); onLasso?.(found) } setLine([]); return } const d = drag.current; drag.current = null; if (d && !d.moved) { const i = nearest(at(e)); if (i !== null) onPick?.(i) } }
  const zoom = (k: number, a = w / 2, b = height / 2) => setView((v) => { const z = Math.min(24, Math.max(1, v.z * k)), q = z / v.z; return z === 1 ? { z, x: 0, y: 0 } : { z, x: (v.x - (a - w / 2)) * q + (a - w / 2), y: (v.y - (b - height / 2)) * q + (b - height / 2) } })
  useEffect(() => { const c = ref.current; if (!c || !free) return; const f = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey && view.z === 1 && e.deltaY > 0) return; e.preventDefault(); const b = c.getBoundingClientRect(); zoom(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.clientX - b.left, e.clientY - b.top) }; c.addEventListener('wheel', f, { passive: false }); return () => c.removeEventListener('wheel', f) })
  return (
    <div ref={box} className={`sky ${lasso ? 'drawing' : ''} ${free ? 'free' : ''}`} style={{ height }}><canvas ref={ref} style={{ width: w, height, touchAction: lasso || view.z > 1 ? 'none' : 'pan-y' }} role="img" aria-label={`${name}, ${xy.length} points`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={() => { if (!drag.current) onFocus?.(null) }} />
      {children}{free && <div className="sky-zoom"><button type="button" aria-label="Zoom in" onClick={() => zoom(1.5)}><Plus size={18} /></button><button type="button" aria-label="Zoom out" disabled={view.z === 1} onClick={() => zoom(1 / 1.5)}><Minus size={18} /></button><button type="button" aria-label="Show everything" disabled={view.z === 1 && !view.x && !view.y} onClick={() => setView({ z: 1, x: 0, y: 0 })}><Maximize size={16} /></button></div>}</div>
  )
}

/** One picture from its pixels. */
export function Picture({ values, side, size = 84, signed = false, color = '#ffffff', label }: { values: ArrayLike<number>; side: number; size?: number; signed?: boolean; color?: string; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const g = ref.current?.getContext('2d')
    if (!g) return
    const img = g.createImageData(side, side), v = Array.from(values), lo = Math.min(...v), hi = Math.max(...v), top = Math.max(Math.abs(lo), Math.abs(hi)) || 1, rgb = (c: string) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)), sky = rgb(SKY), a = rgb(color), b = rgb('#ff8f45'), c = rgb('#4db8ff')
    v.forEach((q, i) => { const t = signed ? Math.abs(q) / top : (q - lo) / (hi - lo || 1), k = signed ? (q > 0 ? b : c) : a; for (let j = 0; j < 3; j++) img.data[i * 4 + j] = sky[j] + (k[j] - sky[j]) * t; img.data[i * 4 + 3] = 255 })
    g.putImageData(img, 0, 0)
  }, [values, side, signed, color])
  return <canvas ref={ref} width={side} height={side} className="picture" style={{ width: size, height: size }} role="img" aria-label={label} />
}

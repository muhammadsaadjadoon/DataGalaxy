import { METHODS, NAME, pct, type MethodId, type Result, type Span, type XY } from './api'

/** Colours of the classes. They stand on the dark sky in both themes. */
export const INK = ['#4db8ff', '#ffc53d', '#ff6b8b', '#3ddc97', '#b794ff', '#ff8f45', '#6fe3e1', '#ef6bf0', '#c8f031', '#a9b8c6', '#ff5047', '#6f8cff']
export const ink = (i: number) => INK[i % INK.length]
export const clear = (g: Span) => (g.low > 0 ? 'better' : g.high < 0 ? 'worse' : 'open')
export const versus = (r: Result, a: string, b: string): Span => { const q = r.versus[`${a}-${b}`]; if (q) return q; const p = r.versus[`${b}-${a}`]; return { value: -p.value, low: -p.high, high: -p.low } }
export const byClasses = (r: Result) => [...METHODS].sort((a, b) => r.maps[b].classes.value - r.maps[a].classes.value)
/** Share of the way from blind guessing to always right. */
export const skill = (v: number, guess: number) => Math.max(0, (v - guess) / (1 - guess))

/** Moves and scales a map into the square from -1 to 1. Both directions keep the same scale. */
export function fit(xy: XY[]): (p: XY) => XY {
  let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity
  for (const [x, y] of xy) { if (x < a) a = x; if (x > b) b = x; if (y < c) c = y; if (y > d) d = y }
  const s = Math.max(b - a, d - c) / 2 || 1, mx = (a + b) / 2, my = (c + d) / 2
  return ([x, y]) => [(x - mx) / s, (y - my) / s]
}
/** Is the point inside the line that was drawn by hand? */
export function within([x, y]: XY, line: XY[]): boolean {
  let on = false
  for (let i = 0, j = line.length - 1; i < line.length; j = i++) { const [a, b] = line[i], [c, d] = line[j]; if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) on = !on }
  return on
}
export const middle = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0 }

export function verdict(r: Result): { title: string; text: string; weak: boolean } {
  const [a, b] = byClasses(r), v = (m: string) => pct(r.maps[m].classes.value, 1), s = skill(r.data.classes.value, r.guess), same = clear(versus(r, a, b)) === 'open', all = pct(r.data.classes.value, 1)
  if (s < 0.45) return { weak: true, title: 'The classes overlap, and no map can change that', text: `The 15 nearest points guess the class right in ${v(a)} at best, on the map of ${NAME[a]}. In all ${r.dims} dimensions it is ${all}, and blind guessing gives ${pct(r.guess, 0)}. What you see on the maps is something else than “${r.target}”.` }
  return { weak: false, title: same ? `${NAME[a]} and ${NAME[b]} show the classes equally well` : `${NAME[a]} shows the classes best`, text: `On the map of ${NAME[a]}, the 15 nearest points guess the class right in ${v(a)}${same ? `, with ${NAME[b]} in ${v(b)}` : ''}. In all ${r.dims} dimensions it is ${all}. PCA keeps ${v('pca')}.` }
}

/** Islands that are not the classes. */
export function foreign(r: Result): MethodId[] { return METHODS.filter((m) => { const q = r.maps[m].islands!; return q.strength > 0.55 && q.match < 0.3 }) }

/** The pairs of classes that sit among each other. */
export function mixed(mix: number[][]): { a: number; b: number; share: number }[] {
  const out = []
  for (let i = 0; i < mix.length; i++) for (let j = i + 1; j < mix.length; j++) out.push({ a: i, b: j, share: (mix[i][j] + mix[j][i]) / 2 })
  return out.sort((p, q) => q.share - p.share)
}

export interface Judged { id: MethodId; value: number; parts: { key: string; part: number }[] }
/** The weighted average of the criteria. The same arithmetic as on the server. */
export function judge(r: Result, weights: Record<string, number>): Judged[] {
  const sum = Object.values(weights).reduce((a, b) => a + b, 0) || 1
  return METHODS.map((id) => { const parts = Object.keys(r.rules).map((key) => ({ key, part: ((weights[key] ?? 0) * r.criteria[id][key]) / sum })); return { id, parts, value: parts.reduce((a, b) => a + b.part, 0) } }).sort((a, b) => b.value - a.value)
}
/** The reason in words: where the winner gains most on the next one, and where it loses. */
export function reason(r: Result, weights: Record<string, number>): string {
  const [a, b] = judge(r, weights), gap = a.parts.map((p, i) => ({ key: p.key, d: p.part - b.parts[i].part })).sort((p, q) => q.d - p.d), name = (k: string) => `“${r.rules[k].name.toLowerCase()}”`, plus = gap.filter((g) => g.d > 0.004).slice(0, 2), minus = gap.filter((g) => g.d < -0.004).slice(-1)
  if (a.value - b.value < 0.03) return `${NAME[a.id]} and ${NAME[b.id]} are practically equal for this goal (${a.value.toFixed(2)} and ${b.value.toFixed(2)}). Take the one that you can explain better.`
  return `${NAME[a.id]} reaches ${a.value.toFixed(2)}, ${NAME[b.id]} ${b.value.toFixed(2)}. The difference comes from ${plus.map((p) => name(p.key)).join(' and ')}${minus.length ? `. ${NAME[b.id]} is better at ${name(minus[0].key)}, but this weighs less here` : ''}.`
}

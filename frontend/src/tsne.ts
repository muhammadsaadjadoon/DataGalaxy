import type { XY } from './api'
/** A small exact t-SNE that can be watched step by step (van der Maaten and Hinton 2008). */
export const dice = (seed: number) => { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296 } }
export const bell = (d: () => number) => Math.sqrt(-2 * Math.log(d() || 1e-9)) * Math.cos(2 * Math.PI * d())

/** How near every pair is, seen from both points. The width of each view is set so that it holds `perplexity` neighbours. */
export function nearness(X: number[][], perplexity: number): Float64Array {
  const n = X.length, P = new Float64Array(n * n), D = new Float64Array(n * n), goal = Math.log(Math.min(perplexity, (n - 1) / 1.5))
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) { let s = 0; for (let k = 0; k < X[i].length; k++) s += (X[i][k] - X[j][k]) ** 2; D[i * n + j] = D[j * n + i] = s }
  for (let i = 0; i < n; i++) {
    let lo = 0, hi = Infinity, b = 1
    for (let t = 0; t < 60; t++) {
      let sum = 0, h = 0
      for (let j = 0; j < n; j++) if (j !== i) { const p = Math.exp(-D[i * n + j] * b); P[i * n + j] = p; sum += p; h += p * D[i * n + j] }
      sum = sum || 1e-300
      const entropy = Math.log(sum) + (b * h) / sum
      if (Math.abs(entropy - goal) < 1e-5) break
      if (entropy > goal) { lo = b; b = hi === Infinity ? b * 2 : (b + hi) / 2 } else { hi = b; b = (b + lo) / 2 }
    }
    let sum = 0; for (let j = 0; j < n; j++) if (j !== i) sum += P[i * n + j]
    for (let j = 0; j < n; j++) P[i * n + j] = i === j ? 0 : P[i * n + j] / (sum || 1)
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) { const v = Math.max((P[i * n + j] + P[j * n + i]) / (2 * n), 1e-12); P[i * n + j] = P[j * n + i] = v }
  return P
}
export interface Run { P: Float64Array; Y: XY[]; V: XY[]; G: XY[]; t: number }
export function begin(X: number[][], perplexity: number, seed = 1): Run {
  const d = dice(seed), zero = (): XY[] => X.map(() => [0, 0])
  return { P: nearness(X, perplexity), Y: X.map(() => [bell(d) * 0.01, bell(d) * 0.01]), V: zero(), G: X.map(() => [1, 1]), t: 0 }
}
/** One step: near pairs pull each other, all pairs push each other away. */
export function step(r: Run): Run {
  const n = r.Y.length, Q = new Float64Array(n * n), early = r.t < 80 ? 4 : 1, keep = r.t < 80 ? 0.5 : 0.8, rate = Math.max(n / 4, 20)
  let sum = 0
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) { const q = 1 / (1 + (r.Y[i][0] - r.Y[j][0]) ** 2 + (r.Y[i][1] - r.Y[j][1]) ** 2); Q[i * n + j] = Q[j * n + i] = q; sum += 2 * q }
  const V: XY[] = [], G: XY[] = [], Y: XY[] = []
  let mx = 0, my = 0
  for (let i = 0; i < n; i++) {
    let gx = 0, gy = 0
    for (let j = 0; j < n; j++) if (j !== i) { const q = Q[i * n + j], f = 4 * (early * r.P[i * n + j] - q / sum) * q; gx += f * (r.Y[i][0] - r.Y[j][0]); gy += f * (r.Y[i][1] - r.Y[j][1]) }
    const g: XY = [Math.sign(gx) === Math.sign(r.V[i][0]) ? Math.max(0.01, r.G[i][0] * 0.8) : r.G[i][0] + 0.2, Math.sign(gy) === Math.sign(r.V[i][1]) ? Math.max(0.01, r.G[i][1] * 0.8) : r.G[i][1] + 0.2], v: XY = [keep * r.V[i][0] - rate * g[0] * gx, keep * r.V[i][1] - rate * g[1] * gy]
    G.push(g); V.push(v); Y.push([r.Y[i][0] + v[0], r.Y[i][1] + v[1]]); mx += Y[i][0] / n; my += Y[i][1] / n
  }
  return { P: r.P, V, G, Y: Y.map(([a, b]) => [a - mx, b - my]), t: r.t + 1 }
}

export const WORLDS: Record<string, { name: string; what: string; make: (d: () => number) => { X: number[][]; y: number[] } }> = {
  three: { name: 'Two near, one far', what: 'Three equal groups. The third is five times as far away. Does the map show it?', make: (d) => cloud(d, [[0, 0, 0], [6, 0, 0], [3, 30, 0]], [1, 1, 1]) },
  sizes: { name: 'Dense and wide', what: 'Two groups with the same number of points. One is ten times as wide. Does the map show it?', make: (d) => cloud(d, [[0, 0, 0], [40, 0, 0]], [0.6, 6]) },
  noise: { name: 'Only noise', what: 'One round cloud in ten dimensions. There are no groups. Does the map invent some?', make: (d) => ({ X: Array.from({ length: 120 }, () => Array.from({ length: 10 }, () => bell(d))), y: Array.from({ length: 120 }, () => 0) }) },
  ring: { name: 'Two linked rings', what: 'Two rings like the links of a chain. No flat map can keep both whole.', make: (d) => ({ X: Array.from({ length: 120 }, (_, i) => { const t = (i >> 1) / 60 * 2 * Math.PI, e = () => bell(d) * 0.03; return i % 2 ? [Math.cos(t) + e(), Math.sin(t) + e(), e()] : [1 + Math.cos(t) + e(), e(), Math.sin(t) + e()] }), y: Array.from({ length: 120 }, (_, i) => i % 2) }) },
}
function cloud(d: () => number, at: number[][], wide: number[]) { const n = Math.floor(120 / at.length) * at.length, y = Array.from({ length: n }, (_, i) => i % at.length); return { X: y.map((k) => at[k].map((c) => c + bell(d) * wide[k])), y } }

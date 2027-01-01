export type Task = 'binary' | 'classes' | 'number'
export type MethodId = 'pca' | 'tsne' | 'umap'
export type XY = [number, number]
export type Values = Record<string, number | string | null>
export interface User { id: number; name: string; email: string | null; role: string; avatar: string | null; guest: boolean; key: string | null; since: string }
export interface Span { value: number; low: number; high: number }
export interface Clumps { strength: number; groups: number }
export interface Look { classes: Span; line: number; silhouette: number; each?: number[]; mix?: number[][] }
export interface Faith { k: number; trust: number; complete: number; kept: number; chance: number }
export interface MapInfo extends Look {
  id: string; method: MethodId; setting: number | null; xy: XY[]; faithful: Faith[]; distances: { link: number; cells?: number[][] }; centres: number | null; seconds: number
  again?: { distances: number; neighbours: number; xy: XY[]; y: number[] }; noise?: Clumps & { xy: XY[]; small?: Clumps & { xy: XY[] } }; islands?: Clumps & { match: number }
}
export interface Goal { name: string; weights: Record<string, number>; ranking: { id: MethodId; value: number }[] }
export interface Result {
  target: string; classes: string[]; counts: number[]; rows: number; all: number; columns: number; dims: number; side: number; same_scale: boolean; guess: number; k: number; y: number[]; where: number[]; data: Required<Look>; maps: Record<string, MapInfo>; versus: Record<string, Span>
  pca: { share: number[]; parts: { share: number; top: { name: string; weight: number }[]; picture?: number[] }[]; by_dims: { dims: number; classes: number; share: number }[]; scores: number[][] }
  criteria: Record<MethodId, Record<string, number>>; goals: Record<string, Goal>; rules: Record<string, { name: string; how: string }>; notes: string[]
}
export interface Summary { target: string; classes: string[]; rows: number; dims: number; best: MethodId; data: number; guess: number; values: Record<MethodId, number>; picture: { xy: XY[]; y: number[] } }
export interface Study { id: string; name: string; file: string; status: 'running' | 'done' | 'failed'; progress: number; step: string; summary: Summary | null; target: string; used: number; created: string }
export type Size = 'quick' | 'normal' | 'thorough'
export type Scale = 'auto' | 'each' | 'same'
export interface Setup { target: string; leave: string[]; size: Size; scale: Scale }
export interface FullStudy extends Study { setup: Setup; result: Result | null }
export interface Drawn { id: string; xy: XY[]; y: number[] | null; seconds: number }
export interface Column { name: string; kind: 'date' | 'text' | 'number'; unique: number; missing: number; values: { value: string; count: number; share: number }[]; task: Task | null }
export interface Dataset { id: string; name: string; rows: number; columns: Column[]; preview: (string | null)[][]; suggested: { target: string | null; time: string | null } }
export interface Sample { id: string; title: string; about: string; text: string; rows: number; dims: number; source: string }
export interface Placed { id: number; study_id: string; study: string; source: 'file' | 'example' | 'api'; name: string; rows: number; info: { unlike: number; counts: Record<string, number>; known?: number; right?: number; right_like?: number; right_unlike?: number }; created: string }
export interface FullPlaced extends Placed { columns: string[]; rows_shown: (string | number | null)[][]; dots: { xy: Record<MethodId, XY[]>; guess: number[]; unlike: boolean[] } }
export interface Notice { id: number; study_id: string | null; study: string | null; kind: 'done' | 'failed'; text: string; seen: boolean; created: string }
export interface Explained { size: number; counts: number[]; usual: number[]; columns?: { name: string; gap: number }[]; picture?: number[] }

export class ApiError extends Error {
  readonly status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}

async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let r: Response
  const form = body instanceof FormData
  try {
    r = await fetch(path, { method, credentials: 'same-origin', headers: { 'X-DataGalaxy': '1', ...(body && !form ? { 'Content-Type': 'application/json' } : {}) }, body: form ? body : body ? JSON.stringify(body) : undefined })
  } catch { throw new ApiError('DataGalaxy is not answering. Check that the program is still running.', 0) }
  if (r.status === 204) return undefined as T
  const data = await r.json().catch(() => null)
  if (!r.ok) {
    if (r.status === 401 && !path.startsWith('/api/auth')) window.dispatchEvent(new Event('datagalaxy-signed-out'))
    const d = data?.detail
    throw new ApiError(typeof d === 'string' ? d : Array.isArray(d) ? String(d[0]?.msg ?? '').replace(/^Value error, /, '') || 'Check your entries.' : 'Something went wrong. Try again.', r.status)
  }
  return data as T
}
const file = (f: File) => { const d = new FormData(); d.append('file', f); return d }

export const api = {
  me: () => call<{ user: User | null }>('/api/me'),
  register: (b: { name: string; email: string; password: string }) => call<{ user: User }>('/api/auth/register', 'POST', b),
  login: (b: { email: string; password: string }) => call<{ user: User }>('/api/auth/login', 'POST', b),
  guest: () => call<{ user: User }>('/api/auth/guest', 'POST'),
  logout: () => call<void>('/api/auth/logout', 'POST'),
  profile: (b: { name?: string; role?: string; avatar?: string }) => call<{ user: User }>('/api/me', 'PATCH', b),
  password: (b: { current: string; new: string }) => call<void>('/api/me/password', 'POST', b),
  remove: (password: string) => call<void>('/api/me/delete', 'POST', { password }),
  key: () => call<{ key: string; user: User }>('/api/me/key', 'POST'),
  dropKey: () => call<{ user: User }>('/api/me/key', 'DELETE'),
  samples: () => call<Sample[]>('/api/samples'),
  sample: (id: string) => call<Dataset>(`/api/datasets/sample/${id}`, 'POST'),
  upload: (f: File) => call<Dataset>('/api/datasets', 'POST', file(f)),
  studies: () => call<Study[]>('/api/studies'),
  study: (id: string) => call<FullStudy>(`/api/studies/${id}`),
  live: (id: string, after: number) => call<{ status: Study['status']; progress: number; step: string; cells: Drawn[] }>(`/api/studies/${id}/live?after=${after}`),
  create: (b: Setup & { dataset_id: string; name: string }) => call<Study>('/api/studies', 'POST', b),
  rename: (id: string, name: string) => call<Study>(`/api/studies/${id}`, 'PATCH', { name }),
  stop: (id: string) => call<void>(`/api/studies/${id}/stop`, 'POST'),
  rerun: (id: string) => call<Study>(`/api/studies/${id}/rerun`, 'POST'),
  deleteStudy: (id: string) => call<void>(`/api/studies/${id}`, 'DELETE'),
  overview: () => call<{ studies: Study[]; placed: Placed[] }>('/api/overview'),
  notices: () => call<Notice[]>('/api/notices'),
  seen: () => call<void>('/api/notices/seen', 'POST'),
  row: (id: string, point: number) => call<{ row: number; values: Values }>(`/api/studies/${id}/row/${point}`),
  pictures: async (id: string) => { const r = await fetch(`/api/studies/${id}/pictures`, { credentials: 'same-origin' }); if (!r.ok) throw new Error('The pictures could not be loaded.'); return new Uint8Array(await r.arrayBuffer()) },
  explain: (id: string, points: number[]) => call<Explained>(`/api/studies/${id}/explain`, 'POST', { points }),
  placed: (study = '') => call<Placed[]>(`/api/placed${study ? `?study=${study}` : ''}`),
  placedOne: (id: number, skip = 0) => call<FullPlaced>(`/api/placed/${id}?skip=${skip}&take=15`),
  deletePlaced: (id: number) => call<void>(`/api/placed/${id}`, 'DELETE'),
  send: (id: string, f: File) => call<Placed>(`/api/studies/${id}/place`, 'POST', file(f)),
  example: (id: string, rows: number) => call<Placed>(`/api/studies/${id}/example`, 'POST', { rows }),
}

export const METHODS: MethodId[] = ['pca', 'tsne', 'umap']
export const NAME: Record<string, string> = { pca: 'PCA', tsne: 't-SNE', umap: 'UMAP', data: 'All dimensions' }
export const KNOB: Record<string, string> = { tsne: 'perplexity', umap: 'neighbours' }
export const num = (v: number, d = 0) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
export const pct = (v: number, d = 0) => `${num(v * 100, d)}%`
export const fix = (v: number) => num(v, 3)
/** A loss or a value with a sensible number of digits for its size. */
export const fine = (v: number) => num(v, Math.abs(v) >= 1000 ? 0 : Math.abs(v) >= 100 ? 1 : Math.abs(v) >= 10 ? 2 : 3)
export const show = (v: number | string | null | undefined) => (v === null || v === undefined || v === '' ? '' : typeof v === 'string' ? v : v.toLocaleString('en-US', { maximumFractionDigits: 4, useGrouping: Math.abs(v) >= 10000 }))
export const day = (s: string) => new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
export function ago(s: string) {
  const m = (Date.now() - new Date(s).getTime()) / 60000
  return m < 1 ? 'just now' : m < 60 ? `${Math.floor(m)} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : day(s)
}
/** A name inside a sentence. */
export const low = (s: string) => s[0].toLowerCase() + s.slice(1)
export const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`
export const nice = (s: string) => s.replaceAll('_', ' ')
export const list = (v: string[]) => (v.length < 2 ? v.join('') : `${v.slice(0, -1).join(', ')} and ${v[v.length - 1]}`)

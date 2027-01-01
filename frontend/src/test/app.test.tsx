import { readFileSync } from 'node:fs'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from '../App'
import { METHODS, NAME, type Drawn, type FullStudy, type Result, type Span, type Study, type User } from '../api'
import { begin, dice, nearness, step, WORLDS } from '../tsne'
import { clear, fit, foreign, judge, mixed, reason, verdict, versus, within as inside } from '../words'

const r = JSON.parse(readFileSync('src/test/study.json', 'utf8')) as Result
const user: User = { id: 1, name: 'Saad Jadoon', email: 's@example.com', role: '', avatar: null, guest: false, key: null, since: '2027-01-01T00:00:00Z' }
const study: Study = { id: 's1', name: 'Digits', file: 'digits.parquet', status: 'done', progress: 100, step: 'Finished', target: 'digit', used: 0, created: '2027-01-01T10:00:00Z',
  summary: { target: 'digit', classes: r.classes, rows: r.rows, dims: r.dims, best: 'tsne', data: r.data.classes.value, guess: r.guess, values: { pca: 0.65, tsne: 0.98, umap: 0.97 }, picture: { xy: r.maps.tsne.xy.slice(0, 50), y: r.y.slice(0, 50) } } }
const full: FullStudy = { ...study, setup: { target: 'digit', leave: [], size: 'quick', scale: 'auto' }, result: r }
const cells: Drawn[] = ['pca', 'tsne', 'umap-noise-5'].map((id, i) => ({ id, xy: [[0, 0], [1, 1], [2, 0]], y: i < 2 ? [0, 1, 2] : null, seconds: 1 }))
const placed = { id: 3, study_id: 's1', study: 'Digits', source: 'example', name: '25 rows that are not on the map', rows: 25, info: { unlike: 2, counts: { 3: 20, 5: 5 }, known: 25, right: 0.96 }, created: '2027-01-01T10:00:00Z' }
let me: User | null, sent: [string, string, unknown][], running: boolean

beforeEach(() => {
  me = user; sent = []; running = false
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} }); window.scrollTo = () => undefined; window.matchMedia = (() => ({ matches: true })) as never
  vi.stubGlobal('fetch', async (url: string, o: RequestInit = {}) => {
    const method = o.method ?? 'GET', body = typeof o.body === 'string' ? JSON.parse(o.body) : undefined, reply = (x: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(x), { status })
    if (method !== 'GET') { sent.push([method, url, body]); expect((o.headers as Record<string, string>)['X-DataGalaxy']).toBe('1') }
    if (url === '/api/me') return reply({ user: me })
    if (url === '/api/auth/login') return reply({ detail: 'Email or password is not correct.' }, 401)
    if (url === '/api/auth/guest') { me = { ...user, guest: true }; return reply({ user: me }) }
    if (url.startsWith('/api/notices')) return method === 'POST' ? reply(null, 204) : reply([])
    if (url === '/api/samples') return reply([{ id: 'digits', title: 'Digits', about: 'Ten digits, ten islands?', text: 'Digits.', rows: 1797, dims: 64, source: 'Real' }])
    if (url === '/api/datasets/sample/digits') return reply({ id: 'd1', name: 'digits.parquet', rows: 1797, columns: ['digit', 'a', 'b', 'c', 'd'].map((name, i) => ({ name, kind: i ? 'number' : 'text', unique: 10, missing: 0, values: [], task: i ? 'number' : 'classes' })), preview: [['3', '1', '2', '3', '4']], suggested: { target: 'digit', time: null } }, 201)
    if (url === '/api/studies') return method === 'POST' ? reply({ ...study, status: 'running' }, 201) : reply([running ? { ...study, status: 'running', progress: 40, summary: null } : study])
    if (url === '/api/studies/s1') return reply(running ? { ...full, status: 'running', progress: 40, result: null } : full)
    if (url === '/api/studies/s1/pictures') return new Response(new Uint8Array(r.rows * 64))
    if (url.startsWith('/api/studies/s1/live')) return reply({ status: 'running', progress: 40, step: 'Drawing the maps', cells: cells.slice(Number(url.split('=')[1])) })
    if (url === '/api/studies/s1/stop') return reply(null, 204)
    if (url === '/api/studies/s1/example') return reply(placed, 201)
    if (url === '/api/overview') return reply({ studies: [study], placed: [placed] })
    if (url.startsWith('/api/placed/3')) return reply({ ...placed, columns: ['likely class', 'true class', 'neighbours of this class', 'unlike all others'], rows_shown: [['3', '3', 0.9, 'no'], ['5', '9', 0.4, 'yes']], dots: { xy: { pca: [[0, 0]], tsne: [[0, 0]], umap: [[0, 0]] }, guess: [3], unlike: [false] } })
    if (url.startsWith('/api/placed')) return reply([placed])
    return reply({ detail: 'Not found' }, 404)
  })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const open = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
const span = (value: number, low: number, high: number): Span => ({ value, low, high })

test('the browser decides like the server', () => {
  for (const g of Object.values(r.goals)) { const j = judge(r, g.weights); expect(j.map((q) => q.id)).toEqual(g.ranking.map((q) => q.id)); j.forEach((q, i) => expect(q.value).toBeCloseTo(g.ranking[i].value, 9)) }
  expect(judge(r, { readable: 3 })[0]).toMatchObject({ id: 'pca', value: 1 }); expect(reason(r, { readable: 1 })).toContain('axes have a meaning')
  expect(reason({ ...r, criteria: { pca: { ...r.criteria.pca, classes: 0.5 }, tsne: { ...r.criteria.tsne, classes: 0.9 }, umap: { ...r.criteria.umap, classes: 0.89 } } }, { classes: 1 })).toContain('practically equal')
})

test('the words follow from the numbers', () => {
  expect(verdict(r).weak).toBe(false); expect(verdict({ ...r, data: { ...r.data, classes: span(0.3, 0.2, 0.4) } }).title).toContain('overlap')
  const same = { ...r, versus: { ...r.versus, 'tsne-umap': span(0, -0.01, 0.01) } }, other = { ...r, versus: { ...r.versus, 'tsne-umap': span(0.1, 0.05, 0.2) }, maps: { ...r.maps, tsne: { ...r.maps.tsne, classes: span(0.99, 0.98, 1) } } }
  expect(verdict(same).title).toContain('equally well'); expect(verdict(other).title).toBe('t-SNE shows the classes best')
  expect(versus(other, 'umap', 'tsne')).toEqual(span(-0.1, -0.2, -0.05)); expect(clear(versus(other, 'umap', 'tsne'))).toBe('worse')
  expect(foreign({ ...r, maps: { ...r.maps, umap: { ...r.maps.umap, islands: { strength: 0.8, groups: 9, match: 0.04 } } } })).toContain('umap')
  expect(mixed([[0.9, 0.1, 0], [0.3, 0.7, 0], [0, 0, 1]])[0]).toEqual({ a: 0, b: 1, share: 0.2 })
})

test('points, squares and lines drawn by hand', () => {
  const f = fit([[0, 0], [10, 2]]); expect(f([0, 1])).toEqual([-1, 0]); expect(f([10, 2])[1]).toBeCloseTo(0.2)
  const square: [number, number][] = [[0, 0], [4, 0], [4, 4], [0, 4]]; expect(inside([2, 2], square)).toBe(true); expect(inside([5, 2], square)).toBe(false)
  const u: [number, number][] = [[0, 0], [6, 0], [6, 6], [4, 6], [4, 2], [2, 2], [2, 6], [0, 6]]; expect(inside([3, 4], u)).toBe(false); expect(inside([1, 4], u)).toBe(true)
})

test('the small t-SNE behaves as the page says', () => {
  const run = (world: string, width: number) => { const d = WORLDS[world].make(dice(7)); let q = begin(d.X, width, 1); for (let i = 0; i < 600; i++) q = step(q); return { ...q, y: d.y } }
  const P = nearness(WORLDS.three.make(dice(7)).X, 20); expect(P.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 3)
  const mid = (q: ReturnType<typeof run>, k: number) => { const own = q.Y.filter((_, i) => q.y[i] === k); return [0, 1].map((a) => own.reduce((s, p) => s + p[a], 0) / own.length) }, gap = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const t = run('three', 20), near = gap(mid(t, 0), mid(t, 1)), far = gap(mid(t, 0), mid(t, 2)); expect(far / near).toBeLessThan(2.5) // it is five times as far in the data
  const s = run('sizes', 20), wide = (k: number) => { const m = mid(s, k), own = s.Y.filter((_, i) => s.y[i] === k); return own.reduce((a, p) => a + gap(p, m), 0) / own.length }; expect(wide(1) / wide(0)).toBeLessThan(2) // ten times as wide in the data
}, 60000)

test('signed out people see the sign-in form, and a wrong password says so', async () => {
  me = null; open('/')
  await userEvent.type(await screen.findByLabelText('Email'), 'a@example.com'); await userEvent.type(screen.getByLabelText('Password'), 'wrong'); await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  expect((await screen.findByRole('alert')).textContent).toContain('not correct')
  await userEvent.click(screen.getByRole('button', { name: 'Continue as a guest' })); await screen.findByRole('link', { name: 'Open the map' })
})

test('every side tab opens its page', async () => {
  open('/studies/s1'); await screen.findByText('True neighbours kept')
  const pages = screen.getByRole('navigation', { name: 'Study pages' })
  for (const [tab, text] of [['Three maps', 'All measures'], ['Class separation', 'Who sits among whom?'], ['Can you trust it?', 'Does the map invent groups?'], ['Components', 'How much does each direction hold?'], ['Settings', 'All settings'], ['Which map?', 'What matters to you?'], ['Place new rows', 'Where do they belong?']]) { await userEvent.click(within(pages).getByRole('link', { name: tab })); await screen.findByText(text) }
  const main = screen.getByRole('navigation', { name: 'Main' })
  for (const t of ['Studies', 'New rows', 'Workbench', 'Guide', 'Account', 'Home']) { await userEvent.click(within(main).getByRole('link', { name: t })); await screen.findByRole('heading', { level: 1, name: t }) }
})

test('the map changes its method, and classes can be switched off', async () => {
  open('/studies/s1'); await screen.findByRole('img', { name: /^t-SNE map of Digits/ }); await userEvent.click(screen.getByRole('button', { name: 'PCA' })); await screen.findByRole('img', { name: /^PCA map of Digits/ }); screen.getByLabelText('Right')
  const legend = screen.getAllByRole('button', { pressed: true }).find((b) => b.textContent!.startsWith(r.classes[3]))!; await userEvent.click(legend); expect(legend.getAttribute('aria-pressed')).toBe('false'); await userEvent.click(screen.getByRole('button', { name: 'Show all classes' })); expect(legend.getAttribute('aria-pressed')).toBe('true')
})

test('own weights change the decision', async () => {
  open('/studies/s1/decision'); await screen.findByText('What matters to you?')
  for (const s of screen.getAllByRole('slider')) fireEvent.change(s, { target: { value: '0' } })
  fireEvent.change(screen.getByLabelText('Weight of axes have a meaning'), { target: { value: '5' } }); screen.getByText('Your own goal'); expect(screen.getByRole('heading', { level: 2, name: 'PCA' })).toBeTruthy()
})

test('a new study sends the setup, and a running one shows its maps', async () => {
  open('/new'); await userEvent.click(await screen.findByRole('button', { name: /Ten digits/ })); await userEvent.click(await screen.findByLabelText(/Quick/)); await userEvent.click(screen.getByRole('button', { name: 'd' })); running = true; await userEvent.click(screen.getByRole('button', { name: 'Draw the maps' }))
  await waitFor(() => expect(sent.at(-1)).toEqual(['POST', '/api/studies', { dataset_id: 'd1', name: 'Digits', target: 'digit', leave: ['d'], size: 'quick', scale: 'auto' }]))
  await screen.findByText('UMAP, pure noise, neighbours 5'); await userEvent.click(screen.getByRole('button', { name: 'Stop' })); await waitFor(() => expect(sent.at(-1)![1]).toBe('/api/studies/s1/stop'))
})

test('rows that stayed out are placed', async () => {
  open('/studies/s1/place'); await userEvent.click(await screen.findByRole('tab', { name: 'Rows that stayed out' })); await userEvent.click(screen.getByRole('button', { name: 'Place 25 rows' })); await screen.findByText('Likely classes'); expect(sent.at(-1)).toEqual(['POST', '/api/studies/s1/example', { rows: 25 }]); screen.getByText('unlike')
  for (const m of METHODS) { await userEvent.click(screen.getByRole('button', { name: NAME[m] })); await screen.findByRole('img', { name: new RegExp(`map of ${NAME[m]}`) }) }
})

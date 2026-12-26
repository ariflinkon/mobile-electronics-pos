import { useSyncExternalStore } from 'react'
import { get, place, post, Refusal, Silence } from './api'
import { foresee, OFFLINE } from './foresee'
import { forget, meta, outbox, photos, rows, write, type Act, type Row } from './keep'
import { setLetters } from './letters'
import { speak, t } from './words'

/**
 * The shop on this device. `kept` is what the server said last; `shown` is that with everything on top that was done here and not sent yet.
 * Pages read `shown` and never wait for the internet.
 */
export type Tables = Record<string, Map<string, Row>>
const NAMES = ['branches', 'members', 'parties', 'products', 'stocks', 'units', 'unit_events', 'purchases', 'sales', 'sale_items', 'quotes', 'warranties', 'claims', 'centers', 'deeds', 'blacklist', 'loans', 'instalments', 'repairs', 'repair_parts', 'transfers', 'counts', 'closings', 'targets', 'dealer_claims', 'entries', 'sent', 'conflicts']
const empty = (): Tables => Object.fromEntries(NAMES.map((n) => [n, new Map()]))
let kept = empty()
let shown = kept
export let boot: any = null
export const state = { online: true, busy: false, waiting: 0, photos: 0, synced: null as string | null, stuck: null as string | null, loading: false, out: false, broken: false, balances: {} as Record<string, Record<string, number>> }
let queue: Act[] = []

let version = 0
const ears = new Set<() => void>()
const tell = () => { version++; indexed.clear(); ears.forEach((e) => e()) }
/** A page that calls this is drawn again whenever anything of the shop changes. */
export const useShop = () => useSyncExternalStore((e) => { ears.add(e); return () => ears.delete(e) }, () => version)

export const all = (table: string): Row[] => [...shown[table].values()]
export const one = (table: string, id: string | null | undefined): Row | undefined => (id ? shown[table].get(id) : undefined)
const indexed = new Map<string, Map<unknown, Row[]>>()
/** The rows of a table with this value in a column. The index is made once for each state of the shop. */
export function by(table: string, column: string, value: unknown): Row[] {
  const name = `${table}.${column}`
  let index = indexed.get(name)
  if (!index) { index = new Map(); for (const row of shown[table].values()) { const v = row[column]; const list = index.get(v); if (list) list.push(row); else index.set(v, [row]) } indexed.set(name, index) }
  return index.get(value) ?? []
}
export const may = (right: string): boolean => boot?.me.may.includes(right) ?? false
export const role = (): string => boot?.me.role ?? ''
export const is = (...roles: string[]) => roles.includes(role())
export const setting = (name: string) => boot?.shop.settings[name]
/** The branch where work happens now. */
export const branch = (): string => place.branch ?? boot?.me.branch

function redraw() {
  shown = queue.length ? foresee(kept, queue, { me: boot?.me.id, branch: branch() }) : kept
  state.waiting = queue.length
  state.stuck = queue.find((a) => a.stuck)?.stuck ?? null
  tell()
}

// ---------------------------------------------------------------- start

export async function wake(): Promise<boolean> {
  const list = await rows()
  for (const [table, row] of list) kept[table]?.set(row.id, row)
  queue = await outbox.all()
  state.photos = await photos.count()
  state.synced = (await meta.get<string>('synced')) ?? null
  state.balances = (await meta.get<any>('balances')) ?? {}
  place.branch = (await meta.get<string>('branch')) ?? null
  const b = await meta.get<any>('boot')
  if (b) await wear(b)
  redraw()
  return !!b
}
async function wear(b: any) { boot = b; if (b.me.role !== 'owner') place.branch = null; speak(b.look.language); await setLetters(b.look.body, b.look.heading, b.look.size, b.brand.colours.main) }

/** What the server said becomes what is kept. */
async function take(answer: any) {
  const { feed } = answer
  if (answer.boot) await wear(answer.boot)
  const more: Record<string, unknown> = { synced: (state.synced = new Date().toISOString()) }
  if (answer.boot) more.boot = answer.boot
  if (feed.balances) more.balances = state.balances = feed.balances
  if (feed.tables) {
    if (feed.fresh) kept = empty()
    for (const [table, list] of Object.entries<Row[]>(feed.tables)) for (const row of list) kept[table]?.set(row.id, row)
    more.rev = feed.rev; more.stamp = feed.stamp
    await write(feed.tables, more, feed.fresh)
  } else await write({}, more, false)
  marks = { since: feed.rev, stamp: feed.stamp, boot: answer.boot?.mark ?? boot?.mark }
  return feed.more as boolean
}
let marks: { since?: number; stamp?: string; boot?: string } | null = null
const where = async () => (marks ??= { since: (await meta.get<number>('rev')) ?? 0, stamp: await meta.get<string>('stamp'), boot: boot?.mark })
/** Rows that were asked for by number stay until the next fresh start. */
export async function merge(tables: Record<string, Row[]>) { for (const [table, list] of Object.entries(tables)) for (const row of list) kept[table]?.set(row.id, row); await write(tables, {}, false); redraw() }

// ---------------------------------------------------------------- sending

let running: Promise<void> | null = null
const waits = new Map<string, { yes: (result: any) => void; no: (e: Error) => void }>()

export function sync(): Promise<void> { return (running ??= run().finally(() => { running = null })) }
async function run() {
  state.busy = true
  try {
    for (let more = true; more;) {
      const acts = queue.filter((a) => !a.stuck).slice(0, 20)
      if (acts.length) {
        const answer = await post('acts', { acts: acts.map(({ uuid, type, data, at, offline }) => ({ uuid, type, data, at, offline })), ...(await where()) }, 60000)
        for (const r of answer.results) {
          const act = acts.find((a) => a.uuid === r.uuid)!
          queue = queue.filter((a) => a !== act)
          await outbox.drop(act)
          const wait = waits.get(act.uuid)
          if (r.ok) wait?.yes(r.result); else wait?.no(new Refusal(r.error.code, r.error.bn, r.error.en, 422, r.error))
          waits.delete(act.uuid)
        }
        more = (await take(answer)) || queue.some((a) => !a.stuck)
      } else {
        state.loading = !marks?.since && kept.products.size === 0
        more = await take(await get('feed', (await where()) as any))
      }
      state.online = true; state.broken = false; redraw()
    }
    await sendPhotos()
    state.out = false
  } catch (e) { fell(e as Error) } finally { state.busy = false; state.loading = false; redraw() }
}
function fell(e: Error) {
  if (e instanceof Silence) state.online = false
  else if (e instanceof Refusal && e.status === 401) state.out = true
  else if (e instanceof Refusal && e.status === 402) { for (const a of queue) { a.stuck = e.message; void outbox.change(a) } }
  else if (!(e instanceof Refusal && e.code === 'SLOW')) { state.broken = true; console.error(e) }
  // Whoever waits in front of the screen hears what happened. What can wait stays in the queue.
  for (const [uuid, w] of waits) {
    const act = queue.find((a) => a.uuid === uuid)
    const later = act && e instanceof Silence && OFFLINE.has(act.type)
    if (act && later) { act.offline = true; void outbox.change(act); w.yes({ later: true }) }
    else { if (act) { queue = queue.filter((a) => a !== act); void outbox.drop(act) } w.no(e) }
  }
  waits.clear()
}
async function sendPhotos() {
  for (let p = await photos.first(); p; p = await photos.first()) {
    const form = new FormData()
    form.set('uuid', p.uuid); form.set('subject', p.subject); form.set('of', p.of); form.set('kind', p.kind); form.set('picture', p.blob, 'p.jpg')
    try { await post('files', form, 90000) } catch (e) { if (!(e instanceof Refusal) || e.status === 401 || e.status === 402 || e.status === 429) { state.photos = await photos.count(); if (e instanceof Refusal && e.status === 402) { state.stuck = e.message; return } throw e } }
    await photos.drop(p.uuid)
  }
  state.photos = 0
}

export const uuid = () => crypto.randomUUID()
/** Does something in the shop. The page shows it at once; the promise ends when the server agreed, or when it waits for the internet ({ later: true }). */
export async function act(type: string, data: any): Promise<any> {
  if (!OFFLINE.has(type) && !navigator.onLine) throw new Refusal('OFFLINE', 'এই কাজে নেট লাগবে।', 'This needs the internet.')
  if (boot && !boot.running) throw new Refusal('ENDED', 'প্যাকেজের মেয়াদ শেষ। পুরোনো সব দেখা যাবে, নতুন এন্ট্রির জন্য নবায়ন করুন।', 'The package has ended. You can still see everything; renew to add new work.')
  if (boot && !(__APP__ ? boot.app : boot.web)) throw new Refusal('PLATFORM', __APP__ ? 'আপনার প্যাকেজ শুধু কম্পিউটারের জন্য। মোবাইল অ্যাপে লিখতে প্যাকেজ বদলান।' : 'আপনার প্যাকেজ শুধু মোবাইল অ্যাপের জন্য। এখানে লিখতে প্যাকেজ বদলান।', __APP__ ? 'Your package is for the browser only.' : 'Your package is for the phone app only.')
  const a: Act = { uuid: uuid(), type, data, at: new Date().toISOString(), offline: false }
  await outbox.add(a)
  queue = [...queue, a]
  redraw()
  const done = new Promise<any>((yes, no) => waits.set(a.uuid, { yes, no }))
  if (running) void running.then(() => { if (queue.includes(a)) void sync() }); else void sync()
  // A slow line must not keep a customer waiting at the counter.
  const slow = OFFLINE.has(type) ? new Promise<any>((yes) => setTimeout(() => { if (queue.includes(a)) { a.offline = true; void outbox.change(a); waits.delete(a.uuid); yes({ later: true }) } }, 6000)) : done
  return Promise.race([done, slow])
}
/** An act the owner takes out of the queue, because the package will not take it. */
export async function dropWaiting(a: Act) { queue = queue.filter((x) => x !== a); await outbox.drop(a); redraw() }
export const waiting = () => queue
export async function retry() { for (const a of queue) { delete a.stuck; await outbox.change(a) } redraw(); return sync() }

export async function addPhoto(subject: string, of: string, kind: string, blob: Blob) { await photos.add({ uuid: uuid(), subject, of, kind, blob }); state.photos++; tell(); void sync() }

export async function goTo(id: string | null) { place.branch = id; await meta.put('branch', id); redraw(); void sync() }
export async function signedOut() { await forget(); kept = empty(); queue = []; marks = null; boot = null; place.branch = null; await meta.drop('branch'); redraw() }

let timer = 0
/** Looks for news while somebody looks at the screen: the owner sees the shop almost live, and shared hosting hardly notices. */
export function watch() {
  const next = () => { clearTimeout(timer); timer = window.setTimeout(async () => { if (document.visibilityState === 'visible') await sync(); next() }, state.online ? (is('owner') ? 20000 : 45000) : 12000) }
  window.addEventListener('online', () => void sync())
  window.addEventListener('offline', () => { state.online = false; tell() })
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void sync() })
  void sync(); next()
}
export const problem = (e: unknown) => (e instanceof Error ? e.message : t('কাজটি হয়নি, আবার চেষ্টা করুন।', 'That did not work. Try again.'))

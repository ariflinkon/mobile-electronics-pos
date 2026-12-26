import { openDB, type IDBPDatabase } from 'idb'

/** What this device keeps, so that the shop goes on without internet. */
export type Row = { id: string; [key: string]: any }
export interface Act { n?: number; uuid: string; type: string; data: any; at: string; offline: boolean; stuck?: string }
export interface Photo { uuid: string; subject: string; of: string; kind: string; blob: Blob }

let base: IDBPDatabase
let key: CryptoKey
export async function open() {
  base = await openDB('gadget', 1, { upgrade(db) { db.createObjectStore('rows'); db.createObjectStore('meta'); db.createObjectStore('fonts'); db.createObjectStore('photos'); db.createObjectStore('outbox', { autoIncrement: true }) } })
  void navigator.storage?.persist?.()
  key = (await base.get('meta', 'key')) ?? await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  await base.put('meta', key, 'key')
}

// What waits to be sent can hold identity cards and the locks of phones. It lies sealed with a key the browser never hands out.
const seal = async (bytes: BufferSource) => { const iv = crypto.getRandomValues(new Uint8Array(12)); return { iv, box: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes) } }
const unseal = ({ iv, box }: { iv: BufferSource; box: BufferSource }) => crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, box)

export const meta = { get: <T>(name: string): Promise<T | undefined> => base.get('meta', name), put: (name: string, value: unknown) => base.put('meta', value, name), drop: (name: string) => base.delete('meta', name) }
export const fonts = { get: (file: string): Promise<ArrayBuffer | undefined> => base.get('fonts', file), put: (file: string, bytes: ArrayBuffer) => base.put('fonts', bytes, file) }

export async function rows(): Promise<[string, Row][]> {
  const [names, all] = await Promise.all([base.getAllKeys('rows'), base.getAll('rows')])
  return names.map((name, i) => [String(name).split('/')[0], all[i]])
}
/** The rows and the number they belong to are written together or not at all. */
export async function write(tables: Record<string, Row[]>, more: Record<string, unknown>, fresh: boolean) {
  const x = base.transaction(['rows', 'meta'], 'readwrite')
  if (fresh) void x.objectStore('rows').clear()
  for (const [table, list] of Object.entries(tables)) for (const row of list) void x.objectStore('rows').put(row, `${table}/${row.id}`)
  for (const [name, value] of Object.entries(more)) void x.objectStore('meta').put(value, name)
  await x.done
}

export const outbox = {
  async all(): Promise<Act[]> {
    const [names, all] = await Promise.all([base.getAllKeys('outbox'), base.getAll('outbox')])
    return Promise.all(all.map(async (box, i) => ({ ...JSON.parse(new TextDecoder().decode(await unseal(box))), n: names[i] as number })))
  },
  async add(act: Act) { act.n = (await base.add('outbox', await seal(new TextEncoder().encode(JSON.stringify(act))))) as number },
  async change(act: Act) { await base.put('outbox', await seal(new TextEncoder().encode(JSON.stringify(act))), act.n) },
  drop: (act: Act) => base.delete('outbox', act.n!),
}
export const photos = {
  async add(p: Photo) { const { blob, ...rest } = p; await base.put('photos', { ...rest, type: blob.type, ...(await seal(await blob.arrayBuffer())) }, p.uuid) },
  async first(): Promise<Photo | null> { const c = await base.transaction('photos').store.openCursor(); if (!c) return null; const { iv, box, type, ...rest } = c.value; return { ...rest, blob: new Blob([await unseal({ iv, box })], { type }) } },
  async of(subject: string, of: string): Promise<Photo[]> { const all = (await base.getAll('photos')).filter((p) => p.subject === subject && p.of === of); return Promise.all(all.map(async ({ iv, box, type, ...rest }) => ({ ...rest, blob: new Blob([await unseal({ iv, box })], { type }) }))) },
  count: () => base.count('photos'),
  drop: (uuid: string) => base.delete('photos', uuid),
}
/** Somebody signed out: nothing of the shop stays. The letters may. */
export async function forget() { const x = base.transaction(['rows', 'meta', 'photos', 'outbox'], 'readwrite'); for (const s of ['rows', 'photos', 'outbox']) void x.objectStore(s).clear(); for (const n of ['rev', 'stamp', 'boot', 'balances', 'synced']) void x.objectStore('meta').delete(n); await x.done }

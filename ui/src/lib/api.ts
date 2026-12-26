import { t } from './words'

/** Where the server is. In the browser the page itself comes from there (its <base>); the phone app is told when it is built. */
export const BASE: string = __APP__ ? import.meta.env.VITE_BASE : document.baseURI.replace(/\/$/, '')

/** The phone app keeps its keys itself. In a browser they are cookies no script can read. */
export const keys: { login?: string; device?: string; keep: (name: 'login' | 'device', key: string | null) => Promise<void> } = { keep: async () => {} }
/** The branch the owner looks at. */
export const place: { branch: string | null } = { branch: null }

/** The rules of the shop said no. */
export class Refusal extends Error {
  code: string; status: number; details: Record<string, any>
  constructor(code: string, bn: string, en: string, status = 422, details: Record<string, any> = {}) { super(t(bn, en)); this.code = code; this.status = status; this.details = details }
}
/** Nobody answered. */
export class Silence extends Error { constructor() { super(t('নেট নেই বা সার্ভার সাড়া দিচ্ছে না।', 'No internet, or the server does not answer.')) } }

const headers = () => ({ Accept: 'application/json', 'X-Gadget': '1', ...(__APP__ ? { 'X-Gadget-App': '1' } : {}), ...(keys.login ? { Authorization: `Bearer ${keys.login}` } : {}), ...(keys.device ? { 'X-Gadget-Device': keys.device } : {}), ...(place.branch ? { 'X-Branch': place.branch } : {}) })

async function ask(method: string, path: string, body?: unknown, wait = 25000): Promise<Response> {
  const form = body instanceof FormData
  let answer: Response
  try {
    answer = await fetch(`${BASE}/api/${path}`, { method, headers: { ...headers(), ...(body && !form ? { 'Content-Type': 'application/json' } : {}) }, body: form ? body : body ? JSON.stringify(body) : undefined, credentials: __APP__ ? 'omit' : 'same-origin', signal: AbortSignal.timeout(wait) })
  } catch { throw new Silence() }
  if (answer.ok) return answer
  const said = await answer.json().catch(() => null)
  if (said?.error) { const { code, bn, en, ...details } = said.error; throw new Refusal(code, bn, en, answer.status, details) }
  if (answer.status >= 500 || answer.status === 429) throw answer.status === 429 ? new Refusal('SLOW', 'একটু পরে আবার চেষ্টা করুন।', 'Try again in a moment.', 429) : new Silence()
  throw new Refusal('INVALID', 'তথ্য ঠিকভাবে দেওয়া হয়নি।', said?.message ?? 'Something is not filled in correctly.', answer.status)
}
const kept = (path: string) => async (answer: any) => { if (__APP__ && answer?.key) await keys.keep(path === 'join' || path === 'session/device' ? 'device' : 'login', answer.key); return answer }
export const get = <T = any>(path: string, query: Record<string, string | number | string[] | null | undefined> = {}): Promise<T> => {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) if (Array.isArray(v)) v.forEach((x) => q.append(`${k}[]`, x)); else if (v != null && v !== '') q.set(k, String(v))
  return ask('GET', path + (q.size ? `?${q}` : '')).then((r) => r.json())
}
export const post = <T = any>(path: string, body: unknown = {}, wait?: number): Promise<T> => ask('POST', path, body, wait).then((r) => r.json()).then(kept(path))
export const picture = (path: string, query: Record<string, string> = {}): Promise<Blob> => ask('GET', `${path}${Object.keys(query).length ? `?${new URLSearchParams(query)}` : ''}`).then((r) => r.blob())

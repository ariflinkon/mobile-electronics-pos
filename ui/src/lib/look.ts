import { get } from './api'
import { go } from './go'
import { banned, pieceOf } from './goods'
import { clean } from './imei'
import { all, by, merge, state } from './shop'

/** Where a code leads: the piece, the memo, the repair, the goods. The page behind it knows what can be done there. */
export function here(text: string): string | null {
  const link = text.match(/\/(w|r)\/([A-Za-z0-9]{32})/)
  if (link) { const row = by(link[1] === 'w' ? 'sales' : 'repairs', 'token', link[2])[0]; return row ? `/${link[1] === 'w' ? 'sales' : 'repairs'}/${row.id}` : null }
  const n = clean(text), u = pieceOf(n)
  if (u) return `/u/${u.id}`
  if (banned(n)) return `/scan/${n}`
  const p = all('products').find((x) => x.code && clean(x.code) === n); if (p) return `/p/${p.id}`
  const no = text.trim().toUpperCase()
  for (const [table, to] of [['sales', 'sales'], ['claims', 'claims'], ['repairs', 'repairs'], ['quotes', 'quotes'], ['loans', 'loans'], ['deeds', 'used']]) { const r = all(table).find((x) => x.no?.toUpperCase() === no); if (r) return `/${to}/${r.id}` }
  return null
}
/** What is older than the device keeps is asked from the server; then the page for new numbers opens. */
export async function look(text: string) {
  const there = here(text)
  if (there) return go(there)
  const q = text.match(/\/w\/([A-Za-z0-9]{32})/)?.[1] ?? text.trim()
  if (state.online && q.length >= 3) try { const a = await get('find', { q }); await merge(a.tables); const found = here(text) ?? here(q); if (a.unit || found) return go(found ?? `/u/${a.unit}`) } catch { /* the page says what is here */ }
  go(`/scan/${encodeURIComponent(/^\d[\d\s-]{12,}$/.test(q) ? clean(q) : q)}`)
}

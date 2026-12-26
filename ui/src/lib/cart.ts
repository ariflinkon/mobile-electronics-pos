import { useSyncExternalStore } from 'react'
import { isPhone, neir, pieceOf, priceOf, said, search, STATUS, stockOf, title } from './goods'
import { clean } from './imei'
import type { Row } from './keep'
import { act, all, may, one, setting, uuid } from './shop'
import { nextNo, token } from './no'
import { d, t } from './words'
import { asParty, nobody, type Person } from '../ui/forms'
import type { Paid } from '../ui/parts'

/** The bill on the counter. It stays when somebody looks at another page in between. */
export interface Line { key: string; product: string; unit?: string; qty: number; price: number; gift: boolean }
export interface Extra { data: any; shots: Record<string, Blob | null>; photos?: Blob[] }
export interface Bill { lines: Line[]; who: Person; discount: number | null; payments: Paid[] | null; exchange: Extra | null; loan: Extra | null; delivery: any | null; note: string; agreed: boolean; quote: string | null }
const blank = (): Bill => ({ lines: [], who: nobody(), discount: null, payments: null, exchange: null, loan: null, delivery: null, note: '', agreed: false, quote: null })
let bill = blank()
const ears = new Set<() => void>()
export const useBill = () => useSyncExternalStore((e) => { ears.add(e); return () => ears.delete(e) }, () => bill)
export const change = (c: Partial<Bill>) => { bill = { ...bill, ...c }; ears.forEach((e) => e()) }
export const clear = () => change(blank())
export const now = () => bill
export const fix = (key: string, c: Partial<Line>) => change({ lines: bill.lines.map((l) => (l.key === key ? { ...l, ...c } : l)) })
export const drop = (key: string) => change({ lines: bill.lines.filter((l) => l.key !== key) })

/** Puts a piece on the bill, or says why it cannot be sold. */
export function addUnit(u: Row): string | null {
  if (u.status !== 'in_stock') return `${title(one('products', u.product))}: ${said(STATUS, u.status)}. ${t('আবার বিক্রি করা যাবে না।', 'It cannot be sold again.')}`
  if (!bill.lines.some((l) => l.unit === u.id)) change({ lines: [...bill.lines, { key: uuid(), product: u.product, unit: u.id, qty: 1, price: priceOf(u, one('products', u.product)), gift: false }] })
  return null
}
export function addProduct(p: Row, gift = false): string | null {
  if (p.track === 'serial') return t('এই পণ্যের IMEI বা সিরিয়াল স্ক্যান করুন, অথবা তালিকা থেকে পিস বাছুন।', 'Scan the number of the piece, or choose it from the list.')
  const there = bill.lines.find((l) => l.product === p.id && l.gift === gift), qty = (there?.qty ?? 0) + 1
  if (qty > stockOf(p.id)) return `${title(p)}: ${t('স্টকে আর নেই।', 'no more in stock.')}`
  if (there) fix(there.key, { qty }); else change({ lines: [...bill.lines, { key: uuid(), product: p.id, qty: 1, price: p.price, gift }] })
  return null
}
/** A code from a scanner or from the keyboard. True when something was put on the bill. */
export function addCode(text: string): { ok: boolean; say?: string } {
  const u = pieceOf(text); if (u) { const no = addUnit(u); return no ? { ok: false, say: no } : { ok: true } }
  const c = clean(text), p = all('products').find((x) => x.is_active && x.code && clean(x.code) === c)
  if (p) { const no = addProduct(p); return no ? { ok: false, say: no } : { ok: true } }
  return { ok: false }
}
export { search }

export function sums(b: Bill = bill) {
  const subtotal = b.lines.reduce((s, l) => s + (l.gift ? 0 : l.price * l.qty), 0), discount = b.discount ?? 0, net = subtotal - discount
  const vat = setting('vat_on') ? Math.round((net * (setting('vat_rate') ?? 0)) / 100) : 0, exchange = b.exchange?.data.price ?? 0, total = net + vat - exchange
  const payments: Paid[] = b.payments ?? (b.loan || total <= 0 ? [] : [{ account: 'cash', amount: total }]), paid = payments.reduce((s, p) => s + p.amount, 0)
  const least = b.lines.reduce((s, l) => s + (l.gift ? 0 : (one('products', l.product)?.min_price ?? 0) * l.qty), 0)
  return { subtotal, discount, net, vat, exchange, total, payments, paid, due: total - paid, under: b.lines.length > 0 && (net < least || b.lines.some((l) => !l.gift && l.price < (one('products', l.product)?.min_price ?? 0))) }
}
/** Phones on the bill that nobody has verified yet. */
export const unverified = (b: Bill = bill) => b.lines.map((l) => one('units', l.unit)).filter((u): u is Row => !!u && isPhone(one('products', u.product)) && neir(u.neir).tone !== 'good')
/** Why the bill cannot be closed yet; nothing when it can. */
export function missing(b: Bill = bill): string | null {
  const s = sums(b), late = unverified(b)
  if (!b.lines.length) return t('আগে পণ্য দিন।', 'Add goods first.')
  if (s.discount > s.subtotal) return t('ছাড় বিলের চেয়ে বেশি।', 'The discount is more than the bill.')
  if (s.total < 0) return t('পুরোনো ফোনের দাম বিলের চেয়ে বেশি। আলাদা করে ফোনটি কিনুন।', 'The old phone is worth more than the bill. Buy it separately.')
  if (s.due < 0) return t('বিলের চেয়ে বেশি টাকা লেখা হয়েছে।', 'More money than the bill.')
  if (late.length && setting('neir_block')) return t(`NEIR যাচাই ছাড়া বিক্রি বন্ধ রাখা আছে: ${d(late.length)}টি ফোন যাচাই বাকি।`, `Phones are not sold before the NEIR check: ${late.length} left.`)
  if (late.length && !b.agreed) return t('NEIR যাচাই হয়নি। ক্রেতা জেনে নিলে টিক দিন।', 'Not checked with NEIR. Tick when the buyer agrees.')
  if ((s.due > 0 || b.exchange || b.loan) && (!b.who.name.trim() || !b.who.phone.trim())) return t('বাকি, কিস্তি বা এক্সচেঞ্জে কাস্টমারের নাম ও ফোন লাগবে।', 'Name and phone of the customer are needed for a due, instalments or an exchange.')
  if (b.loan && s.due <= 0) return t('কিস্তির জন্য কিছু বাকি থাকতে হবে।', 'Nothing is left to pay in instalments.')
  return null
}
export const askPin = (b: Bill = bill) => sums(b).under && !may('below_min')

/** Closes the bill: the memo, the old phone and the contract go together. */
export async function sell(pin?: string): Promise<{ id: string; result: any }> {
  const b = bill, s = sums(b), id = uuid(), party = asParty(b.who)
  const data = {
    uuid: id, no: nextNo('sales'), party, lines: b.lines.map((l) => ({ uuid: l.key, product: l.product, ...(l.unit ? { unit: l.unit } : {}), qty: l.qty, price: l.gift ? 0 : l.price, gift: l.gift })), discount: s.discount, payments: s.payments.filter((p) => p.amount > 0),
    neir_agreed: b.agreed && unverified(b).length > 0, note: b.note.trim() || null, token: token(), quote: b.quote, pin: pin ?? null, vat_rate: setting('vat_on') ? setting('vat_rate') : 0,
    ...(b.delivery ? { delivery: b.delivery } : {}), ...(b.exchange ? { exchange: { ...b.exchange.data, name: b.who.name, phone: b.who.phone, address: b.who.address || null } } : {}), ...(b.loan ? { loan: b.loan.data } : {}),
  }
  const result = await act('sale.make', data)
  const { keepAll } = await import('../ui/photos')
  if (b.exchange) { await keepAll('deed', b.exchange.data.uuid, b.exchange.shots); for (const p of b.exchange.photos ?? []) await keepAll('deed', b.exchange.data.uuid, { photo: p }) }
  if (b.loan) await keepAll('loan', b.loan.data.uuid, b.loan.shots)
  clear()
  return { id, result }
}

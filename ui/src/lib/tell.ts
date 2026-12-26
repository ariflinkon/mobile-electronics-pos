import { act, all, boot, by, one, setting, uuid } from './shop'
import { billOf, charge, KINDS, next, short, title } from './goods'
import { openLink } from './device'
import type { Row } from './keep'
import { date, plus, taka, today } from './words'

/** Messages to customers. They leave from the phone of the person who works here, with their own SMS app or WhatsApp; what was sent is written down. */
export interface Note { event: string; ref: string; phone: string; name: string; text: string; why: string }
// Customers read Bangla, whatever language the app speaks.
const BN = (n: number) => taka(n).replace('৳ ', '').replace(/\d/g, (c) => '০১২৩৪৫৬৭৮৯'[+c]) + ' টাকা'
export function words(event: string, values: Record<string, string | undefined>): string {
  const all: Record<string, string> = { shop: boot.shop.name, phone: boot.shop.phone ? `ফোন: ${boot.shop.phone}` : '', ...values } as any
  return (boot.words.messages[event] as string).replace(/\{(\w+)\}/g, (_, k) => all[k] ?? '').replace(/ {2,}/g, ' ').trim()
}
export const link = (kind: 'w' | 'r' | 'c', token: string) => `${boot.base}/${kind}/${token}`

export const memoNote = (s: Row): Note | null => { const p = one('parties', s.party); return p?.phone ? { event: 'memo', ref: `sale:${s.id}`, phone: p.phone, name: p.name, why: '', text: words('memo', { no: s.no, total: BN(s.total), link: link('w', s.token) }) } : null }
export const claimNote = (c: Row, event: 'claim_open' | 'claim_sent' | 'claim_ready'): Note | null => { const p = one('parties', c.party); return p?.phone ? { event, ref: `claim:${c.id}`, phone: p.phone, name: p.name, why: c.no, text: words(event, { no: c.no, model: short(one('products', c.product)) }) } : null }
export const repairNote = (r: Row, event: 'repair_in' | 'repair_ask' | 'repair_ready'): Note | null => { const p = one('parties', r.party); return p?.phone ? { event, ref: `repair:${r.id}`, phone: p.phone, name: p.name, why: r.no, text: words(event, { no: r.no, device: r.device, amount: BN(event === 'repair_ask' ? r.estimate : Math.max(0, billOf(r) - r.paid)), link: link('r', r.token) }) } : null }
export const dueNote = (p: Row): Note | null => (p.phone ? { event: 'due', ref: `party:${p.id}`, phone: p.phone, name: p.name, why: taka(p.due), text: words('due', { name: p.name, amount: BN(p.due) }) } : null)
export const loanNote = (l: Row): Note | null => {
  const i = next(l.id); if (!i || !l.buyer?.phone) return null
  const late = i.due_on < today()
  return { event: late ? 'loan_late' : 'loan_soon', ref: `loan:${l.id}`, phone: l.buyer.phone, name: l.buyer.name, why: `${taka(i.amount - i.paid)}, ${date(i.due_on)}`, text: words(late ? 'loan_late' : 'loan_soon', { name: l.buyer.name, amount: BN(i.amount - i.paid), day: date(i.due_on, true) }) }
}
export const paidNote = (l: Row, amount: number, no: string, left: number): Note | null => (l.buyer?.phone ? { event: 'loan_paid', ref: `loan:${l.id}`, phone: l.buyer.phone, name: l.buyer.name, why: '', text: words('loan_paid', { amount: BN(amount), no, left: BN(left) }) } : null)

/** Everybody who should hear something today. */
export function todays(): { title: [string, string]; notes: Note[] }[] {
  const soon = plus(today(), 1), some = (list: (Note | null)[]) => list.filter((n): n is Note => !!n)
  const warranty = all('warranties').filter((w) => w.sale && !w.void_reason && charge(w).days >= 0 && charge(w).days <= setting('warranty_notice')).map((w): Note | null => {
    const p = one('parties', one('sales', w.sale)?.party); if (!p?.phone) return null
    return { event: 'warranty', ref: `warranty:${w.id}`, phone: p.phone, name: p.name, why: `${short(one('products', w.product))}, ${date(w.ends_on)}`, text: words('warranty', { name: p.name, model: short(one('products', w.product)), kind: w.kind === 'part' ? w.name ?? '' : KINDS[w.kind][0].replace(' ওয়ারেন্টি', '').replace(' গ্যারান্টি', ''), day: date(w.ends_on, true) }) }
  })
  return [
    { title: ['কিস্তি', 'Instalments'], notes: some(by('loans', 'state', 'open').filter((l) => { const i = next(l.id); return i && i.due_on <= soon }).map(loanNote)) },
    { title: ['বাকি', 'Dues'], notes: some(all('parties').filter((p) => p.kind === 'customer' && p.due > 0 && ((p.promised_on && p.promised_on <= today()) || (!by('loans', 'party', p.id).some((l) => l.state === 'open') && !p.promised_on))).map(dueNote)) },
    { title: ['ক্লেইম তৈরি', 'Claims ready'], notes: some(by('claims', 'state', 'ready').map((c) => claimNote(c, 'claim_ready'))) },
    { title: ['রিপেয়ার তৈরি', 'Repairs ready'], notes: some(by('repairs', 'state', 'ready').map((r) => repairNote(r, 'repair_ready'))) },
    { title: ['ওয়ারেন্টি শেষ হচ্ছে', 'Warranties ending'], notes: some(warranty) },
  ] as { title: [string, string]; notes: Note[] }[]
}
export const lastSent = (n: Note) => by('sent', 'ref', n.ref).filter((s) => s.event === n.event).map((s) => s.created_at as string).sort().at(-1)

export function send(n: Note, via: 'sms' | 'whatsapp') {
  openLink(via === 'sms' ? `sms:${n.phone}${/iPhone|iPad/.test(navigator.userAgent) ? '&' : '?'}body=${encodeURIComponent(n.text)}` : `https://wa.me/88${n.phone}?text=${encodeURIComponent(n.text)}`)
  if (n.ref) void act('message.sent', { uuid: uuid(), event: n.event, ref: n.ref, phone: n.phone, via }).catch(() => {})
}
export { title }

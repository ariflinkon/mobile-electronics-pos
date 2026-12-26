import type { Act, Row } from './keep'
import type { Tables } from './shop'
import { clean } from './imei'
import { dayOf, plus } from './words'

/**
 * What the shop will look like once the server has done what waits here. It only shows: the server counts everything again itself, and its rows take the
 * place of these. An act that is not in this list needs the internet.
 */
type See = { me: string; branch: string }
type Do = (x: World, d: any, a: Act) => void
class World {
  readonly t: Tables; readonly see: See; private mine = new Set<string>()
  constructor(t: Tables, see: See) { this.t = { ...t }; this.see = see }
  private own(table: string) { if (!this.mine.has(table)) { this.t[table] = new Map(this.t[table]); this.mine.add(table) } return this.t[table] }
  put(table: string, row: Row) { this.own(table).set(row.id, { waits: true, ...row }) }
  fix(table: string, id: string | null | undefined, change: (row: Row) => Partial<Row>) { const row = id && this.t[table].get(id); if (row) this.own(table).set(row.id, { ...row, ...change(row), waits: true }) }
  get(table: string, id: string | null | undefined) { return id ? this.t[table].get(id) : undefined }
  find(table: string, is: (row: Row) => boolean) { for (const row of this.t[table].values()) if (is(row)) return row }
  stock(product: string, by: number) {
    const s = this.find('stocks', (r) => r.product === product && r.branch === this.see.branch)
    if (s) this.fix('stocks', s.id, (r) => ({ qty: r.qty + by })); else this.put('stocks', { id: `w-${product}`, product, branch: this.see.branch, qty: by })
  }
  person(p: any, kind = 'customer'): string | null {
    if (!p || (!p.name && !p.uuid)) return null
    const there = this.get('parties', p.uuid) ?? (p.phone ? this.find('parties', (r) => r.kind === kind && r.phone === p.phone) : undefined)
    if (there) return there.id
    const id = p.uuid ?? `w-${p.phone ?? p.name}`
    this.put('parties', { id, kind, name: p.name, phone: p.phone ?? null, address: p.address ?? null, due: 0, is_active: true })
    return id
  }
  owe(party: string | null, by: number) { if (by) this.fix('parties', party, (r) => ({ due: (r.due ?? 0) + by })) }
  book(a: Act, n: number, kind: string, line: Partial<Row>) { this.put('entries', { id: `${a.uuid}-${n}`, batch: a.uuid, branch: this.see.branch, member: this.see.me, party: null, kind, account: null, money: 0, owed: 0, ref: null, text: null, day: dayOf(a.at), undoes: null, created_at: a.at, ...line }); if (line.party) this.owe(line.party as string, line.owed ?? 0) }
  pay(a: Act, from: number, kind: string, list: any[] | undefined, way: 1 | -1, party: string | null, ref: string, text: string) { (list ?? []).forEach((p, i) => this.book(a, from + i, kind, { account: p.account, money: way * p.amount, owed: party ? -way * p.amount : 0, party, ref, text })) }
  note(a: Act, unit: string, kind: string, text: string | null = null, ref: string | null = null) { this.put('unit_events', { id: `${a.uuid}-${unit}-${kind}`, unit, member: this.see.me, kind, text, ref, at: a.at, created_at: a.at }) }
}
const sum = (list: any[] | undefined) => (list ?? []).reduce((s, p) => s + p.amount, 0)
const title = (p: Row | undefined) => (p ? [p.brand, p.model, p.ram && p.rom ? `${p.ram}/${p.rom}` : p.rom ?? p.ram, p.color].filter(Boolean).join(' ') : '')
const months = (day: string, n: number) => { const [y, m, dd] = day.split('-').map(Number); const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m - 1 + n, Math.min(dd, last))).toISOString().slice(0, 10) }
/** The same parts as on the server: whole taka, and the rest in the last one. */
export const split = (total: number, count: number) => { const part = Math.floor(Math.floor(total / count) / 100) * 100; return [...Array(count - 1).fill(part), total - part * (count - 1)] as number[] }
export const dueDays = (first: string, count: number, every: string) => Array.from({ length: count }, (_, n) => (every === 'week' ? plus(first, 7 * n) : months(first, n)))

const DO: Record<string, Do> = {
  'product.save': (x, d) => x.put('products', { avg_cost: 0, created_at: null, ...x.get('products', d.uuid), ...d, id: d.uuid }),
  'stock.in': (x, d, a) => {
    let total = 0
    for (const l of d.lines) {
      if (l.units) for (const u of l.units) {
        total += l.cost
        x.put('units', { tag: 'official', neir: 'unknown', price: null, extra_cost: 0, ...u, id: u.uuid, product: l.product, branch: x.see.branch, status: 'in_stock', origin: 'dealer', cost: l.cost, dealer: d.dealer ?? null, came_on: d.day ?? dayOf(a.at), created_at: a.at })
        x.note(a, u.uuid, 'bought', x.get('parties', d.dealer)?.name)
      } else { total += l.cost * l.qty; x.stock(l.product, l.qty) }
    }
    if (d.opening) return
    if (d.dealer) x.book(a, 0, 'purchase', { party: d.dealer, owed: -total, text: 'মাল কেনা' })
    x.pay(a, 1, 'purchase', d.payments, -1, d.dealer ?? null, `purchase:${d.uuid}`, 'মাল কেনা')
  },
  'unit.save': (x, d) => { const { unit, ...rest } = d; x.fix('units', unit, () => rest) },
  'unit.neir': (x, d, a) => { x.fix('units', d.unit, () => ({ neir: d.status, neir_on: d.on ?? dayOf(a.at), neir_note: d.note ?? null })); x.note(a, d.unit, 'neir') },
  'unit.dereg': (x, d, a) => x.fix('units', d.unit, () => ({ dereg: { done: d.done, on: dayOf(a.at) } })),
  'unit.found': (x, d) => x.fix('units', d.unit, () => ({ missing_at: null })),
  'sale.make': (x, d, a) => {
    const party = x.person(d.party), ref = `sale:${d.uuid}`
    let subtotal = 0
    for (const l of d.lines) {
      const p = x.get('products', l.product), price = l.gift ? 0 : l.price
      subtotal += price * l.qty
      x.put('sale_items', { id: l.uuid, sale: d.uuid, product: l.product, unit: l.unit ?? null, name: title(p), qty: l.qty, returned: 0, price, is_gift: !!l.gift })
      if (l.unit) { x.fix('units', l.unit, () => ({ status: 'sold' })); x.note(a, l.unit, 'sold', x.get('parties', party)?.name ?? null, ref) } else x.stock(l.product, -l.qty);
      (p?.warranties ?? []).forEach((w: any, i: number) => { const from = dayOf(a.at); x.put('warranties', { id: `${l.uuid}-${i}`, sale: d.uuid, unit: l.unit ?? null, product: l.product, kind: w.kind, name: w.name ?? null, starts_on: from, ends_on: plus(months(from, w.months ?? 0), w.days ?? 0), void_reason: null }) })
    }
    const net = subtotal - (d.discount ?? 0), vat = Math.round((net * (d.vat_rate ?? 0)) / 100), worth = d.exchange?.price ?? 0, paid = sum(d.payments), total = net + vat - worth
    x.put('sales', { id: d.uuid, branch: x.see.branch, member: x.see.me, party, no: d.no, at: a.at, subtotal, discount: d.discount ?? 0, vat, vat_rate: d.vat_rate ?? 0, exchange: worth, total, payments: d.payments ?? [], due: total - paid, refunded: 0, state: 'done', neir_agreed: !!d.neir_agreed, delivery: d.delivery ? { state: 'waiting', ...d.delivery } : null, token: d.token, note: d.note ?? null, created_at: a.at })
    if (party) x.book(a, 0, 'sale', { party, owed: net + vat, ref, text: `মেমো ${d.no}` })
    x.pay(a, 1, 'sale', d.payments, 1, party, ref, `মেমো ${d.no}`)
    if (d.exchange) { DO['used.buy'](x, { ...d.exchange, payments: [], party, inside: true }, a); x.book(a, 9, 'exchange', { party, owed: -worth, ref, text: `মেমো ${d.no}` }) }
    if (d.loan) {
      const l = d.loan, whole = total - paid + (l.charge ?? 0)
      x.put('loans', { id: l.uuid, branch: x.see.branch, member: x.see.me, party, sale: d.uuid, collector: l.collector ?? null, no: 'K-…', price: total, down: paid, charge: l.charge ?? 0, total: whole, count: l.count, every: l.every, fee_day: l.fee_day ?? 0, fee_max: l.fee_max ?? 0, buyer: d.party, guarantor: l.guarantor, lock: l.lock ?? null, state: 'open', created_at: a.at })
      const days = dueDays(l.first_on, l.count, l.every)
      split(whole, l.count).forEach((amount, n) => x.put('instalments', { id: `${l.uuid}-${n}`, loan: l.uuid, n: n + 1, due_on: days[n], amount, paid: 0, fee_paid: 0, fee_waived: 0, paid_on: null }))
      if (l.charge) x.owe(party, l.charge)
    }
    if (d.quote) x.fix('quotes', d.quote, () => ({ sale: d.uuid }))
  },
  'sale.delivery': (x, d) => { const { sale, ...rest } = d; x.fix('sales', sale, () => ({ delivery: rest })) },
  'quote.save': (x, d, a) => x.put('quotes', { created_at: a.at, sale: null, branch: x.see.branch, member: x.see.me, ...d, discount: d.discount ?? 0, id: d.uuid, total: Math.max(0, d.items.reduce((s: number, i: any) => s + i.qty * i.price, 0) - (d.discount ?? 0)) }),
  'used.buy': (x, d, a) => {
    const party = d.party && typeof d.party === 'string' ? d.party : x.person({ name: d.name, phone: d.phone, address: d.address })
    x.put('units', { id: d.unit, product: d.product, branch: x.see.branch, imei1: d.imei1 ?? null, imei2: d.imei2 ?? null, serial: d.serial ?? null, status: 'in_stock', origin: 'used', tag: d.tag ?? 'used', grade: d.grade ?? null, condition: d.condition ?? null, cost: d.price, extra_cost: 0, price: d.sell_price ?? null, neir: d.neir ?? 'unknown', neir_on: d.neir_on ?? null, came_on: dayOf(a.at), created_at: a.at })
    x.note(a, d.unit, 'used_bought', d.name, `deed:${d.uuid}`)
    x.put('deeds', { id: d.uuid, branch: x.see.branch, member: x.see.me, unit: d.unit, party, no: 'A-…', name: d.name, phone: d.phone, address: d.address ?? null, has_nid_no: !!d.nid_no, price: d.price, checks: d.checks, consent: d.consent ?? '', at: a.at, created_at: a.at })
    if (d.inside) return
    x.book(a, 20, 'used_buy', { party, owed: -d.price, ref: `deed:${d.uuid}`, text: 'পুরোনো ফোন কেনা' })
    x.pay(a, 21, 'used_buy', d.payments, -1, party, `deed:${d.uuid}`, 'পুরোনো ফোন কেনা')
  },
  'blacklist.add': (x, d, a) => { const number = clean(d.number); x.put('blacklist', { id: d.uuid, number, reason: d.reason, is_active: true, created_at: a.at }); const u = x.find('units', (r) => ['in_stock', 'returned'].includes(r.status) && [r.imei1, r.imei2, r.serial].includes(number)); if (u) x.fix('units', u.id, () => ({ status: 'blacklisted' })) },
  'claim.open': (x, d, a) => {
    const unit = x.get('units', d.unit), item = unit && x.find('sale_items', (r) => r.unit === unit.id), sale = d.sale ?? item?.sale ?? null
    x.put('claims', { id: d.uuid, branch: x.see.branch, member: x.see.me, party: x.person(d.party) ?? x.get('sales', sale)?.party ?? null, unit: d.unit ?? null, product: unit?.product ?? d.product, sale, warranty: d.warranty ?? null, no: d.no, problem: d.problem, received: d.received ?? [], void_checks: d.void_checks ?? null, state: 'shop', dealer: unit?.dealer ?? null, log: [{ state: 'shop', at: a.at }], moved_at: a.at, created_at: a.at })
    if (unit) { x.fix('units', unit.id, () => ({ status: 'claim' })); x.note(a, unit.id, 'claim', d.problem, `claim:${d.uuid}`) }
  },
  'claim.move': (x, d, a) => x.fix('claims', d.claim, (r) => ({ state: d.state, moved_at: a.at, sent_to: d.state === 'sent' ? d.sent_to ?? x.get('parties', d.dealer)?.name : r.sent_to, log: [...r.log, { state: d.state, at: a.at, note: d.note }] })),
  'loan.pay': (x, d, a) => {
    const loan = x.get('loans', d.loan); if (!loan) return
    let rest = d.amount, fee = d.fee ?? 0
    const parts = [...x.t.instalments.values()].filter((i) => i.loan === loan.id).sort((p, q) => p.n - q.n)
    for (const i of parts) { const take = Math.min(rest, i.amount - i.paid), f = fee; fee = 0; rest -= take; if (take || f) x.fix('instalments', i.id, (r) => ({ paid: r.paid + take, fee_paid: r.fee_paid + f, paid_on: r.paid + take >= r.amount ? dayOf(a.at) : null })) }
    if (d.amount) x.book(a, 0, 'instalment', { party: loan.party, account: d.account, money: d.amount, owed: -d.amount, ref: `loan:${loan.id}`, text: `কিস্তি ${loan.no}, রসিদ ${d.no}` })
    if (d.fee) x.book(a, 1, 'late_fee', { party: loan.party, account: d.account, money: d.fee, ref: `loan:${loan.id}`, text: 'বিলম্ব ফি' })
    if (parts.reduce((s, i) => s + i.amount - i.paid, 0) === d.amount) x.fix('loans', loan.id, () => ({ state: 'closed' }))
  },
  'repair.open': (x, d, a) => {
    const party = x.person(d.party), paid = sum(d.payments)
    x.put('repairs', { id: d.uuid, branch: x.see.branch, member: x.see.me, technician: d.technician ?? null, party, no: d.no, device: d.device, imei: d.imei ?? null, problem: d.problem, received: d.received ?? [], has_unlock: !!d.unlock, estimate: d.estimate ?? 0, agreed: 'none', service: d.service ?? 0, parts_price: 0, discount: 0, paid, state: 'in', due_on: d.due_on ?? null, warranty_days: d.warranty_days ?? 0, token: d.token, log: [{ state: 'in', at: a.at }], moved_at: a.at, created_at: a.at })
    x.pay(a, 0, 'repair', d.payments, 1, party, `repair:${d.uuid}`, `অ্যাডভান্স, রিপেয়ার ${d.no}`)
  },
  'repair.edit': (x, d) => { const { repair, unlock, technician, ...rest } = d; x.fix('repairs', repair, () => ({ ...rest, ...(unlock !== undefined ? { has_unlock: !!unlock } : {}), ...(technician !== undefined ? { technician } : {}) })) },
  'repair.part': (x, d) => { x.put('repair_parts', { id: d.uuid, repair: d.repair, product: d.product, qty: d.qty, price: d.price, is_removed: false }); x.stock(d.product, -d.qty); x.fix('repairs', d.repair, (r) => ({ parts_price: r.parts_price + d.qty * d.price })) },
  'repair.unpart': (x, d) => { const p = x.get('repair_parts', d.part); if (!p || p.is_removed) return; x.fix('repair_parts', p.id, () => ({ is_removed: true })); x.stock(p.product, p.qty); x.fix('repairs', p.repair, (r) => ({ parts_price: r.parts_price - p.qty * p.price })) },
  'repair.move': (x, d, a) => x.fix('repairs', d.repair, (r) => ({ ...(d.ask ? { estimate: d.ask, agreed: 'asked' } : {}), ...(d.agreed ? { agreed: d.agreed, agreed_at: a.at } : {}), ...(d.state ? { state: d.state, moved_at: a.at } : {}), log: [...r.log, { state: d.state ?? d.agreed ?? 'asked', at: a.at, note: d.note }] })),
  'repair.deliver': (x, d, a) => {
    const r = x.get('repairs', d.repair); if (!r) return
    const service = d.service ?? r.service, discount = d.discount ?? r.discount, total = Math.max(0, service + r.parts_price - discount)
    x.fix('repairs', r.id, () => ({ service, discount, state: 'delivered', has_unlock: false, paid: r.paid + sum(d.payments), moved_at: a.at, log: [...r.log, { state: 'delivered', at: a.at }] }))
    x.book(a, 0, 'repair', { party: r.party, owed: total, ref: `repair:${r.id}`, text: `রিপেয়ার ${r.no}` })
    x.pay(a, 1, 'repair', d.payments, 1, r.party, `repair:${r.id}`, `রিপেয়ার ${r.no}`)
    const days = d.warranty_days ?? r.warranty_days
    if (days) x.put('warranties', { id: `${r.id}-w`, repair: r.id, sale: null, unit: null, product: null, kind: 'repair', name: r.device, starts_on: dayOf(a.at), ends_on: plus(dayOf(a.at), days), void_reason: null })
  },
  'party.save': (x, d) => x.put('parties', { due: 0, created_at: null, ...x.get('parties', d.uuid), ...d, is_active: d.is_active ?? true, id: d.uuid }),
  'money.collect': (x, d, a) => { x.book(a, 0, 'collect', { party: d.party, account: d.account, money: d.amount, owed: -d.amount, text: d.text ?? 'বাকি আদায়' }); x.fix('parties', d.party, () => ({ promised_on: d.promised_on ?? null })) },
  'money.pay': (x, d, a) => x.book(a, 0, 'pay', { party: d.party, account: d.account, money: -d.amount, owed: d.amount, text: d.text ?? 'টাকা দেওয়া' }),
  'money.expense': (x, d, a) => x.book(a, 0, 'expense', { account: d.account, money: -d.amount, ref: `expense:${d.category}`, text: d.text ?? null }),
  'money.move': (x, d, a) => { x.book(a, 0, 'move', { account: d.account, money: -d.amount, text: d.text ?? null }); x.book(a, 1, 'move', { account: d.to, money: d.amount, text: d.text ?? null }) },
  'message.sent': (x, d, a) => x.put('sent', { ...d, id: d.uuid, member: x.see.me, created_at: a.at }),
  'center.save': (x, d) => x.put('centers', { is_active: true, ...d, id: d.uuid }),
}
/** What can be done without internet. */
export const OFFLINE = new Set(Object.keys(DO))

export function foresee(kept: Tables, queue: Act[], see: See): Tables {
  const x = new World(kept, see)
  for (const a of queue) try { DO[a.type]?.(x, a.data, a) } catch (e) { console.error(a.type, e) }
  return x.t
}

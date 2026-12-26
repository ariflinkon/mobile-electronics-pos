import { ACCOUNTS, billOf, isPhone, KINDS, neir, numbers, parts, title } from './goods'
import { spaced } from './imei'
import type { Row } from './keep'
import type { Block, Paper } from './paper'
import { boot, by, one, setting } from './shop'
import { link } from './tell'
import { amount, d, date, t, taka, time } from './words'

/** The papers of the shop. They speak the language the memo is set to. */
const head = (title: string, right: [string, string][] = []): Block => ({ is: 'head', name: boot.shop.name, logo: boot.shop.logo ?? null, title, right, lines: [boot.shop.address, boot.shop.phone ? `${t('ফোন', 'Phone')}: ${boot.shop.phone}` : null, setting('vat_on') && setting('bin') ? `BIN: ${setting('bin')}` : null].filter(Boolean) as string[] })
const account = (key: string) => t(ACCOUNTS[key][0], ACCOUNTS[key][1])
const people = (p: Row | undefined): Block[] => (p ? [{ is: 'pairs', two: true, list: [[t('ক্রেতা', 'Buyer'), p.name], [t('ফোন', 'Phone'), p.phone ?? ''], [t('ঠিকানা', 'Address'), p.address ?? '']] }] : [])

export function memo(s: Row): Paper {
  const items = by('sale_items', 'sale', s.id), party = one('parties', s.party), phones = items.map((i) => one('units', i.unit)).filter((u) => u && isPhone(one('products', u.product))) as Row[]
  const warranties = by('warranties', 'sale', s.id).filter((w) => !w.void_reason), seen = new Set<string>()
  return {
    name: `Memo-${s.no}`, blocks: [
      head(s.vat > 0 ? t('ভ্যাট চালান ও মেমো', 'VAT invoice') : t('ক্যাশ মেমো', 'Cash memo'), [[t('মেমো', 'No.'), s.no], [t('তারিখ', 'Date'), `${date(s.at)}, ${time(s.at)}`]]),
      ...people(party), { is: 'gap', by: 0.4 },
      { is: 'items', head: [t('পণ্য', 'Item'), t('সংখ্যা', 'Qty'), t('দর', 'Price'), t('টাকা', 'Total')], list: items.map((i) => { const u = one('units', i.unit); return { name: i.name, qty: d(i.qty), price: i.is_gift ? t('ফ্রি', 'Free') : amount(i.price), total: amount(i.price * i.qty), sub: u ? [...[u.imei1, u.imei2].filter(Boolean).map((n, k) => `IMEI ${k + 1}: ${spaced(n as string)}`), ...(u.serial ? [`${t('সিরিয়াল', 'Serial')}: ${u.serial}`] : [])] : [] } }) },
      { is: 'sums', list: ([[t('মোট', 'Subtotal'), amount(s.subtotal)], s.discount ? [t('ছাড়', 'Discount'), `- ${amount(s.discount)}`] : null, s.vat ? [`${t('ভ্যাট', 'VAT')} ${d(s.vat_rate)}%`, amount(s.vat)] : null, s.exchange ? [t('পুরোনো ফোন বাবদ', 'Old phone'), `- ${amount(s.exchange)}`] : null, [t('দিতে হবে', 'To pay'), taka(s.total), true], ...(s.payments ?? []).map((p: any) => [account(p.account), amount(p.amount)]), s.due ? [t('বাকি', 'Due'), taka(s.due), true] : null] as any[]).filter(Boolean) },
      ...(warranties.length ? [{ is: 'title', text: t('ওয়ারেন্টি', 'Warranty') } as Block, { is: 'pairs', list: warranties.filter((w) => { const k = `${w.product}${w.kind}${w.name}${w.ends_on}`; if (seen.has(k)) return false; seen.add(k); return true }).map((w) => [`${t(KINDS[w.kind][0], KINDS[w.kind][1])}${w.name ? ` (${w.name})` : ''}`, `${date(w.ends_on, true)} ${t('পর্যন্ত', '(last day)')}`]) } as Block] : []),
      ...(phones.length ? [{ is: 'title', text: 'NEIR' } as Block, { is: 'pairs', list: phones.map((u) => [`…${numbers(u)[0]?.slice(-6)}`, `${t(neir(u.neir).bn, neir(u.neir).en)}${u.neir_on ? `, ${t('যাচাই', 'checked')} ${date(u.neir_on)}` : ''}`]) } as Block, ...(s.neir_agreed ? [{ is: 'text', small: true, text: t('ক্রেতা NEIR স্ট্যাটাস দেখে ও জেনে ফোনটি নিয়েছেন।', 'The buyer has seen the NEIR status and agreed.') } as Block] : [])] : []),
      ...(s.delivery?.on ? [{ is: 'pairs', list: [[t('ডেলিভারি', 'Delivery'), date(s.delivery.on)], [t('ইনস্টলেশন', 'Installation'), date(s.delivery.install_on)], [t('ঠিকানা', 'Address'), s.delivery.address ?? '']] } as Block] : []),
      ...(s.note ? [{ is: 'text', text: s.note } as Block] : []), { is: 'line' },
      ...(setting('memo_terms') ? [{ is: 'text', small: true, text: setting('memo_terms') } as Block] : []), { is: 'gap', by: 0.6 },
      { is: 'qr', text: link('w', s.token), words: t('ওয়ারেন্টির বাকি দিন দেখতে স্ক্যান করুন', 'Scan to see how long the warranty lasts') },
      { is: 'signs', list: [{ words: t('ক্রেতার সই', 'Buyer') }, { words: t('বিক্রেতার সই', 'Seller') }] },
    ],
  }
}
/** The strip for a small printer leaves out the lines for signatures. */
export const slim = (p: Paper): Paper => ({ ...p, blocks: p.blocks.filter((b) => b.is !== 'signs') })

export const quote = (q: Row): Paper => ({ name: `Quotation-${q.no}`, blocks: [
  head(t('কোটেশন', 'Quotation'), [[t('নম্বর', 'No.'), q.no], [t('তারিখ', 'Date'), date(q.created_at)], ...(q.until ? [[t('মেয়াদ', 'Valid until'), date(q.until)] as [string, string]] : [])]),
  { is: 'pairs', two: true, list: [[t('নাম', 'Name'), q.name ?? ''], [t('ফোন', 'Phone'), q.phone ?? '']] }, { is: 'gap', by: 0.4 },
  { is: 'items', head: [t('পণ্য', 'Item'), t('সংখ্যা', 'Qty'), t('দর', 'Price'), t('টাকা', 'Total')], list: q.items.map((i: any) => ({ name: i.name, qty: d(i.qty), price: amount(i.price), total: amount(i.qty * i.price) })) },
  { is: 'sums', list: [...(q.discount ? [[t('ছাড়', 'Discount'), `- ${amount(q.discount)}`] as [string, string]] : []), [t('মোট', 'Total'), taka(q.total), true]] }, ...(q.note ? [{ is: 'text', text: q.note } as Block] : []), { is: 'signs', list: [{ words: boot.shop.name }] }] })

export const claimSlip = (c: Row): Paper => { const u = one('units', c.unit); return { name: `Claim-${c.no}`, blocks: [
  head(t('ওয়ারেন্টি ক্লেইম গ্রহণ', 'Warranty claim received'), [[t('ক্লেইম', 'No.'), c.no], [t('তারিখ', 'Date'), date(c.created_at)]]), ...people(one('parties', c.party)),
  { is: 'pairs', list: [[t('পণ্য', 'Item'), title(one('products', c.product))], ...numbers(u).map((n, i) => [i === 0 ? 'IMEI/SN' : 'IMEI 2', spaced(n)] as [string, string]), [t('সমস্যা', 'Problem'), c.problem], [t('সাথে জমা', 'Received with it'), (c.received ?? []).join(', ')], [t('খেয়াল করা হয়েছে', 'Noted'), (c.void_checks ?? []).join(', ')]] },
  { is: 'gap', by: 0.5 }, { is: 'bars', text: c.no }, { is: 'text', small: true, text: t('পণ্য নিতে এই রসিদ সাথে আনুন।', 'Bring this slip when you collect the item.') }, { is: 'signs', list: [{ words: t('কাস্টমার', 'Customer') }, { words: t('গ্রহণকারী', 'Received by') }] }] } }

export const repairSlip = (r: Row): Paper => ({ name: `Repair-${r.no}`, blocks: [
  head(r.state === 'delivered' ? t('রিপেয়ার বিল', 'Repair bill') : t('জব কার্ড', 'Job card'), [[t('টোকেন', 'Token'), r.no], [t('তারিখ', 'Date'), date(r.created_at)]]), ...people(one('parties', r.party)),
  { is: 'pairs', list: [[t('ডিভাইস', 'Device'), r.device], ['IMEI', r.imei ? spaced(r.imei) : ''], [t('সমস্যা', 'Problem'), r.problem], [t('সাথে জমা', 'Received with it'), (r.received ?? []).join(', ')], [t('দেওয়ার তারিখ', 'Ready on'), date(r.due_on)]] },
  ...(by('repair_parts', 'repair', r.id).some((p) => !p.is_removed) ? [{ is: 'items', head: [t('পার্টস', 'Part'), t('সংখ্যা', 'Qty'), t('দর', 'Price'), t('টাকা', 'Total')], list: by('repair_parts', 'repair', r.id).filter((p) => !p.is_removed).map((p) => ({ name: title(one('products', p.product)), qty: d(p.qty), price: amount(p.price), total: amount(p.price * p.qty) })) } as Block] : []),
  { is: 'sums', list: ([r.service ? [t('সার্ভিস চার্জ', 'Service'), amount(r.service)] : null, r.discount ? [t('ছাড়', 'Discount'), `- ${amount(r.discount)}`] : null, billOf(r) ? [t('মোট', 'Total'), taka(billOf(r)), true] : r.estimate ? [t('আনুমানিক খরচ', 'Estimate'), taka(r.estimate), true] : null, r.paid ? [t('জমা', 'Paid'), amount(r.paid)] : null, billOf(r) - r.paid > 0 ? [t('বাকি', 'Due'), taka(billOf(r) - r.paid), true] : null] as any[]).filter(Boolean) },
  ...(r.warranty_days ? [{ is: 'text', text: t(`এই কাজের ওয়ারেন্টি ${d(r.warranty_days)} দিন।`, `Warranty of this repair: ${r.warranty_days} days.`) } as Block] : []), { is: 'gap', by: 0.4 },
  { is: 'qr', text: link('r', r.token), words: t('কাজ কতদূর তা দেখতে স্ক্যান করুন', 'Scan to see how far the work is') }, { is: 'signs', list: [{ words: t('কাস্টমার', 'Customer') }, { words: t('গ্রহণকারী', 'Received by') }] }] })

export const deed = (e: Row, pictures: { image: Blob; words: string }[], sign?: Blob | null): Paper => { const u = one('units', e.unit); return { name: `Deed-${e.no}`, blocks: [
  head(t('পুরোনো ফোন ক্রয় চুক্তি ও অঙ্গীকারনামা', 'Deed of sale of a used phone'), [[t('নম্বর', 'No.'), e.no], [t('তারিখ', 'Date'), `${date(e.at)}, ${time(e.at)}`]]),
  { is: 'text', text: e.consent || fill(boot.words.deed, { name: e.name, phone: e.phone, address: e.address ?? '-', model: title(one('products', u?.product)), imei: numbers(u).join(', '), price: taka(e.price), shop: boot.shop.name }) },
  { is: 'title', text: t('যা মিলিয়ে দেখা হয়েছে', 'What was checked') }, { is: 'pairs', two: true, list: Object.entries(e.checks ?? {}).map(([k, v]) => [k, v === true ? t('হ্যাঁ', 'Yes') : v === false ? t('না', 'No') : String(v)]) },
  ...(pictures.length ? [{ is: 'title', text: t('ছবি ও NID', 'Pictures and NID') } as Block, { is: 'pictures', list: pictures } as Block] : []), { is: 'signs', list: [{ image: sign, words: `${t('বিক্রেতা', 'Seller')}: ${e.name}` }, { words: `${t('ক্রেতা', 'Buyer')}: ${boot.shop.name}` }] }] } }
export const fill = (text: string, values: Record<string, string>) => text.replace(/\{(\w+)\}/g, (_, k) => values[k] ?? '')

export const contract = (l: Row, signs: { buyer?: Blob | null; guarantor?: Blob | null; lock?: Blob | null } = {}): Paper => {
  const list = parts(l.id), items = by('sale_items', 'sale', l.sale), u = items.map((i) => one('units', i.unit)).find(Boolean)
  const words = fill(boot.words.loan, { name: l.buyer.name, phone: l.buyer.phone, address: l.buyer.address ?? '-', shop: boot.shop.name, model: items.map((i) => i.name).join(', '), imei: numbers(u).join(', ') || '-', price: taka(l.price), down: taka(l.down), charge: taka(l.charge), total: taka(l.total), count: d(l.count), first: date(list[0]?.due_on), last: date(list.at(-1)?.due_on), all: taka(l.down + l.total), guarantor: l.guarantor?.name ?? '-', guarantor_phone: l.guarantor?.phone ?? '-' })
  return { name: `Loan-${l.no}`, blocks: [head(t('কিস্তি চুক্তিপত্র', 'Instalment contract'), [[t('চুক্তি', 'No.'), l.no], [t('তারিখ', 'Date'), date(l.created_at)]]), { is: 'text', text: words }, { is: 'gap', by: 0.6 },
    { is: 'table', head: [t('কিস্তি', 'No.'), t('তারিখ', 'Due on'), t('টাকা', 'Amount'), t('পরিশোধ', 'Paid')], right: [false, false, true, true], rows: list.map((i) => [d(i.n), date(i.due_on), amount(i.amount), i.paid ? amount(i.paid) : '']), foot: ['', t('মোট', 'Total'), amount(l.total), ''] },
    ...(l.fee_day ? [{ is: 'text', small: true, text: t(`দেরি হলে দিনে ${taka(l.fee_day)} বিলম্ব ফি, প্রতি কিস্তিতে সর্বোচ্চ ${taka(l.fee_max)}।`, `Late fee ${taka(l.fee_day)} a day, at most ${taka(l.fee_max)} for each instalment.`) } as Block] : []),
    { is: 'signs', list: [{ image: signs.buyer, words: `${t('ক্রেতা', 'Buyer')}: ${l.buyer.name}` }, { image: signs.guarantor, words: `${t('জামিনদার', 'Guarantor')}: ${l.guarantor?.name ?? ''}` }, { words: boot.shop.name }] },
    ...(l.lock && boot.words.lock ? [{ is: 'title', text: t('ফোন লক সেবায় সম্মতি', 'Consent to the lock service') } as Block, { is: 'text', text: fill(boot.words.lock, { service: l.lock.name }) } as Block, { is: 'signs', list: [{ image: signs.lock, words: l.buyer.name }] } as Block] : [])] }
}
export const receipt = (title: string, no: string, lines: [string, string][], total: string): Paper => ({ name: `Receipt-${no}`, blocks: [head(title, [[t('রসিদ', 'No.'), no], [t('তারিখ', 'Date'), date(new Date().toISOString())]]), { is: 'pairs', list: lines }, { is: 'sums', list: [[t('বুঝে পেলাম', 'Received'), total, true]] }, { is: 'signs', list: [{ words: t('আদায়কারী', 'Received by') }] }] })

export interface Report { name: string; bn: string; en: string; from: string; to: string; columns: { key: string; bn: string; en: string; type: string }[]; rows: any[][]; sums: (number | null)[] }
export const cell = (type: string, v: any): string => (v === null || v === undefined ? '' : type === 'money' || type === 'rate' ? amount(v) : type === 'number' || type === 'count' ? d(v) : type === 'percent' ? `${d(v)}%` : type === 'date' ? date(v) : String(v))
export const report = (r: Report, period: string): Paper => ({ name: `${r.name}-${r.from}-${r.to}`, wide: r.columns.length > 7, blocks: [head(t(r.bn, r.en), [[t('সময়', 'Period'), period]]), { is: 'table', head: r.columns.map((c) => t(c.bn, c.en)), right: r.columns.map((c) => !['text', 'date', 'code'].includes(c.type)), rows: r.rows.map((row) => row.map((v, i) => cell(r.columns[i].type, v))), foot: r.sums.some((s) => s !== null) ? r.sums.map((s, i) => (s === null ? (i === 0 ? t('মোট', 'Total') : '') : cell(r.columns[i].type, s))) : undefined }] })

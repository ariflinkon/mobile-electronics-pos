import { useState } from 'react'
import { give } from '../lib/device'
import { CATEGORIES, isPhone, neir, said, STATUS, stockOf, TAGS, title } from '../lib/goods'
import { clean } from '../lib/imei'
import { csv, readFile, xlsx } from '../lib/sheet'
import { act, all, boot, by, may, one } from '../lib/shop'
import { d, dayOf, paisa, plain, t, today } from '../lib/words'
import { I } from '../ui/icons'
import { Choice, Mark, None, Page, Pick, Say, Tabs, toast, useBusy } from '../ui/parts'

/** Bringing in what a shop has in Excel, and taking everything out again. */
type Kind = 'stock' | 'products' | 'customers'
type Col = [key: string, bn: string, en: string, also: RegExp, kind?: 'money' | 'count' | 'code']
const GOODS: Col[] = [['category', 'ধরন', 'Category', /categor|type|ধরন|ক্যাটাগরি/i], ['brand', 'ব্র্যান্ড', 'Brand', /brand|company|ব্র্যান্ড|কোম্পানি/i], ['model', 'মডেল', 'Model', /model|product|item|মডেল|পণ্য|নাম/i], ['ram', 'RAM', 'RAM', /^ram|র‍?্যাম/i], ['rom', 'ROM', 'ROM', /rom|storage|মেমোরি|রম/i], ['color', 'রং', 'Colour', /colou?r|রং|কালার/i], ['code', 'বারকোড', 'Barcode', /barcode|sku|^code|বারকোড|কোড/i, 'code'], ['price', 'বিক্রির দাম', 'Selling price', /sell|sale|mrp|^price|বিক্রি|^দাম/i, 'money'], ['min_price', 'সর্বনিম্ন দাম', 'Lowest price', /min|lowest|সর্বনিম্ন/i, 'money'], ['low_at', 'কত হলে কম', 'Low at', /low|alert|reorder|সতর্ক|কম/i, 'count']]
const COLS: Record<Kind, Col[]> = {
  stock: [...GOODS, ['imei1', 'IMEI 1', 'IMEI 1', /imei ?-?1|^imei$|আইএমইআই/i, 'code'], ['imei2', 'IMEI 2', 'IMEI 2', /imei ?-?2/i, 'code'], ['serial', 'সিরিয়াল', 'Serial', /serial|s\/n|সিরিয়াল/i, 'code'], ['tag', 'অফিশিয়াল/ব্যবহৃত', 'Official/used', /tag|condition|official|অফিশিয়াল|কন্ডিশন/i], ['qty', 'সংখ্যা', 'Quantity', /qty|quantity|stock|pcs|সংখ্যা|পরিমাণ/i, 'count'], ['cost', 'কেনা দাম', 'Buying price', /cost|buy|purchase|কেনা|ক্রয়/i, 'money']],
  products: GOODS,
  customers: [['name', 'নাম', 'Name', /name|customer|নাম/i], ['phone', 'ফোন', 'Phone', /phone|mobile|contact|ফোন|মোবাইল/i, 'code'], ['address', 'ঠিকানা', 'Address', /address|ঠিকানা/i], ['due', 'বাকি', 'Due', /due|balance|বাকি|পাওনা/i, 'money']],
}
const SAMPLE: Record<Kind, (string | number)[][]> = { stock: [['ফোন', 'Samsung', 'Galaxy A15', '6GB', '128GB', 'Blue', '', 21500, 20800, '', '356938035643809', '', '', 'অফিশিয়াল', '', 19800], ['কভার', '', 'A15 কভার', '', '', '', '', 250, '', 5, '', '', '', '', 20, 90]], products: [['ফোন', 'Samsung', 'Galaxy A15', '6GB', '128GB', 'Blue', '', 21500, 20800, 2]], customers: [['মো. করিম', '01700000000', 'মিরপুর, ঢাকা', 1500]] }
const word = (list: Record<string, readonly unknown[]>, v: string) => { const x = v.trim().toLowerCase(); return Object.keys(list).find((k) => k === x || list[k].slice(0, 2).some((n) => String(n).toLowerCase() === x)) }

export function Bring() {
  const [tab, to] = useState<'in' | 'out'>(may('stock') ? 'in' : 'out')
  return <Page slender title={t('Excel-এ আনা ও নেওয়া', 'Import and export')}>{may('stock') && <Tabs value={tab} set={to} from={[['in', t('ফাইল থেকে আনুন', 'Import')], ['out', t('ফাইলে নিন', 'Export')]]} />}{tab === 'in' ? <In /> : <Out />}</Page>
}
function In() {
  const [kind, set] = useState<Kind>('stock'), [rows, load] = useState<string[][] | null>(null), [map, link] = useState<Record<string, string>>({}), [at, count] = useState<number | null>(null), [end, finish] = useState<{ good: number; bad: { row: number; bn: string; en: string }[] } | null>(null), { busy, run } = useBusy(), cols = COLS[kind].filter((c) => c[0] !== 'cost' || may('cost') || may('stock'))
  const read = (f?: File) => f && run(async () => {
    const all = await readFile(f).catch(() => { throw new Error(t('ফাইলটি পড়া যায়নি। .xlsx বা .csv ফাইল দিন।', 'The file could not be read. Use .xlsx or .csv.')) })
    if (all.length < 2) throw new Error(t('ফাইলে কোনো সারি নেই। প্রথম সারিতে শিরোনাম রাখুন।', 'There are no rows. The first row has to be the headings.'))
    const taken = new Set<number>(), m: Record<string, string> = {}
    // First the exact headings of our own sample, then whatever sounds like it.
    for (const exact of [true, false]) for (const [k, bn, en, also] of cols) { if (m[k]) continue; const i = all[0].findIndex((h, n) => !taken.has(n) && (exact ? [bn, en].some((x) => x.toLowerCase() === h.trim().toLowerCase()) : also.test(h.trim()))); if (i >= 0) { m[k] = String(i); taken.add(i) } }
    link(m); load(all); finish(null)
  })
  const make = (r: string[]) => { const x: Record<string, any> = {}; for (const [k, , , , type] of cols) { const v = map[k] === undefined || map[k] === '' ? '' : (r[+map[k]] ?? '').trim(); if (!v) continue; if (type === 'money') { const p = paisa(v.replace(/[^\d.,০-৯]/g, '')); if (p !== null) x[k] = p } else if (type === 'count') x[k] = parseInt(plain(v).replace(/\D/g, ''), 10) || 0; else if (k === 'category') x[k] = word(CATEGORIES, v) ?? 'other'; else if (k === 'tag') x[k] = word(TAGS, v) ?? null; else x[k] = ['imei1', 'imei2'].includes(k) ? clean(v) : k === 'phone' ? plain(v).replace(/^(\+?88)?(?=1\d{9}$)/, '0') : v } return x }
  const start = () => run(async () => {
    const list = rows!.slice(1), all = { good: 0, bad: [] as { row: number; bn: string; en: string }[] }
    count(0)
    try { for (let i = 0; i < list.length; i += 100) { const r = await act('import.rows', { kind, rows: list.slice(i, i + 100).map(make) }); all.good += r.good; all.bad.push(...r.bad.map((b: any) => ({ ...b, row: b.row + i }))); count(Math.min(list.length, i + 100)) } } finally { count(null); finish(all) }
    toast(t(`${d(all.good)}টি সারি এসেছে।`, `${all.good} rows came in.`))
  })
  const must = kind === 'customers' ? 'name' : 'model'
  return <><Pick label={t('কী আনবেন', 'What to bring in')} value={kind} set={(k) => { set(k); load(null); finish(null) }} from={[['stock', t('স্টক (IMEI বা সংখ্যাসহ)', 'Stock')], ['products', t('শুধু পণ্যের তালিকা', 'Goods only')], ['customers', t('কাস্টমার ও বাকি', 'Customers and dues')]]} />
    <div className="row wrap"><label className="b go">{t('Excel বা CSV ফাইল দিন', 'Choose an Excel or CSV file')}<input type="file" accept=".xlsx,.csv,.txt" hidden disabled={busy} onChange={(e) => { read(e.target.files?.[0]); e.target.value = '' }} /></label><button className="b" onClick={() => void give(xlsx([cols.map((c) => t(c[1], c[2])), ...SAMPLE[kind]], 'Sample'), `sample-${kind}.xlsx`)}><I of="file" />{t('নমুনা ফাইল', 'Sample file')}</button></div>
    {rows && !end && <><h2>{t('কোন কলামে কী আছে মিলিয়ে নিন', 'Check the columns')}</h2><div className="sheet pad grid2">{cols.map(([k, bn, en]) => <Choice key={k} label={`${t(bn, en)}${k === must ? ' *' : ''}`} value={map[k] ?? ''} set={(v) => link({ ...map, [k]: v })} from={rows[0].map((h, i) => [String(i), h || `${t('কলাম', 'Column')} ${i + 1}`])} none={t('নেই', 'None')} />)}</div>
      <div className="sheet tablebox"><table><thead><tr>{cols.filter(([k]) => map[k]).map(([k, bn, en]) => <th key={k}>{t(bn, en)}</th>)}</tr></thead><tbody>{rows.slice(1, 6).map((r, i) => <tr key={i}>{cols.filter(([k]) => map[k]).map(([k]) => <td key={k}>{r[+map[k]]}</td>)}</tr>)}</tbody></table></div>
      <button className="b go wide" disabled={busy || !map[must]} onClick={start}>{at !== null ? t(`${d(at)} / ${d(rows.length - 1)} হয়েছে…`, `${at} of ${rows.length - 1}…`) : t(`${d(rows.length - 1)}টি সারি আনুন`, `Bring in ${rows.length - 1} rows`)}</button></>}
    {end && <><Say tone={end.bad.length ? 'warn' : 'good'}><p className="strong">{t(`${d(end.good)}টি এসেছে, ${d(end.bad.length)}টি আসেনি`, `${end.good} came in, ${end.bad.length} did not`)}</p>{end.bad.length > 0 && <p>{t('নিচের সারিগুলো ঠিক করে শুধু সেগুলো আবার আনুন।', 'Correct the rows below and bring in only those.')}</p>}</Say>
      {end.bad.length > 0 && rows && <><button className="b" onClick={() => void give(xlsx([[...rows[0], t('সমস্যা', 'Problem')], ...end.bad.map((b) => [...rows[0].map((_, i) => rows[b.row + 1]?.[i] ?? ''), t(b.bn, b.en)])], 'Rows'), 'rows-to-correct.xlsx')}><I of="file" />{t('ভুল সারির ফাইল নামান', 'File with these rows')}</button><ul className="sheet list">{end.bad.slice(0, 200).map((b) => <li key={b.row}><Mark tone="bad">{t('সারি', 'Row')} {d(b.row + 2)}</Mark><span className="grow"><span className="cut">{rows[b.row + 1]?.filter(Boolean).slice(0, 5).join(', ')}</span><br /><span className="bad small">{t(b.bn, b.en)}</span></span></li>)}</ul></>}<button className="b" onClick={() => { load(null); finish(null) }}>{t('আরেকটি ফাইল', 'Another file')}</button></>}</>
}
type Cell = string | number | null
const money = (v: number | null | undefined) => (v == null ? null : v / 100)
function Out() {
  const cost = may('cost'), sets: { key: string; name: string; make: () => Cell[][] }[] = [
    { key: 'units', name: t('IMEI ও সিরিয়ালের স্টক', 'Stock with numbers'), make: () => [[t('মডেল', 'Model'), 'IMEI 1', 'IMEI 2', t('সিরিয়াল', 'Serial'), t('ধরন', 'Kind'), 'NEIR', t('অবস্থা', 'Status'), t('শাখা', 'Branch'), t('এসেছে', 'Came'), t('দাম', 'Price'), ...(cost ? [t('কেনা দাম', 'Cost')] : [])], ...all('units').map((u) => { const p = one('products', u.product), n = neir(u.neir); return [title(p), u.imei1, u.imei2, u.serial, said(TAGS, u.tag), isPhone(p) ? t(n.bn, n.en) : null, said(STATUS, u.status), one('branches', u.branch)?.name ?? null, dayOf(u.came_on ?? u.created_at), money(u.price ?? p?.price), ...(cost ? [money(u.cost)] : [])] })] },
    { key: 'goods', name: t('পণ্যের তালিকা', 'Goods'), make: () => [[t('ধরন', 'Category'), t('ব্র্যান্ড', 'Brand'), t('মডেল', 'Model'), 'RAM', 'ROM', t('রং', 'Colour'), t('বারকোড', 'Barcode'), t('বিক্রির দাম', 'Selling price'), t('সর্বনিম্ন দাম', 'Lowest price'), t('স্টকে', 'In stock')], ...all('products').filter((p) => p.is_active).map((p) => [said(CATEGORIES, p.category), p.brand, p.model, p.ram, p.rom, p.color, p.code, money(p.price), money(p.min_price), stockOf(p.id, null)])] },
    { key: 'people', name: t('কাস্টমার ও ডিলার', 'Customers and dealers'), make: () => [[t('নাম', 'Name'), t('ফোন', 'Phone'), t('ঠিকানা', 'Address'), t('ধরন', 'Kind'), t('হিসাব', 'Balance')], ...all('parties').map((p) => [p.name, p.phone, p.address, p.kind === 'dealer' ? t('ডিলার', 'Dealer') : t('কাস্টমার', 'Customer'), money(p.due)])] },
    { key: 'sales', name: t('বিক্রির মেমো', 'Memos'), make: () => [[t('মেমো', 'Memo'), t('তারিখ', 'Date'), t('কাস্টমার', 'Customer'), t('ফোন', 'Phone'), t('পণ্য', 'Goods'), t('মোট', 'Total'), t('ফেরত', 'Refunded'), ...(cost ? [t('লাভ', 'Profit')] : [])], ...all('sales').map((s) => { const p = one('parties', s.party); return [s.no, dayOf(s.at), p?.name ?? null, p?.phone ?? null, by('sale_items', 'sale', s.id).map((i) => i.name).join(', '), money(s.total), money(s.refunded), ...(cost ? [money(s.profit)] : [])] })] },
    { key: 'warranties', name: t('ওয়ারেন্টি', 'Warranties'), make: () => [[t('মডেল', 'Model'), 'IMEI', t('ধরন', 'Kind'), t('শুরু', 'From'), t('শেষ', 'To')], ...all('warranties').map((w) => { const u = one('units', w.unit); return [title(one('products', w.product)), u?.imei1 ?? u?.serial ?? null, w.name ?? w.kind, w.starts_on, w.ends_on] })] },
    { key: 'instalments', name: t('কিস্তি', 'Instalments'), make: () => [[t('চুক্তি', 'Contract'), t('ক্রেতা', 'Buyer'), t('ফোন', 'Phone'), t('কিস্তি', 'No.'), t('তারিখ', 'Due'), t('টাকা', 'Amount'), t('শোধ', 'Paid')], ...all('instalments').map((i) => { const l = one('loans', i.loan); return [l?.no ?? null, l?.buyer?.name ?? null, l?.buyer?.phone ?? null, i.n, i.due_on, money(i.amount), money(i.paid)] })] },
  ]
  const { busy, run } = useBusy(), name = (k: string, end: string) => `${boot.shop.name.replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')}-${k}-${today()}.${end}`
  return <><p className="soft">{t('প্যাকেজের মেয়াদ শেষ হলেও এখান থেকে সব নামাতে পারবেন। আরও পুরোনো হিসাব রিপোর্টে তারিখ দিয়ে পাবেন।', 'You can take your data out even after the package ended. Older days are in the reports.')}</p><ul className="sheet list">{sets.map((s) => { const n = s.make; return <li key={s.key}><span className="grow">{s.name}</span><button className="b low" disabled={busy} onClick={() => run(async () => give(xlsx(n(), s.name), name(s.key, 'xlsx')))}>Excel</button><button className="b low" disabled={busy} onClick={() => run(async () => give(csv(n()), name(s.key, 'csv')))}>CSV</button></li> })}</ul>{!all('products').length && <div className="sheet"><None icon="file">{t('এখনো নামানোর মতো কিছু নেই।', 'There is nothing to take out yet.')}</None></div>}</>
}

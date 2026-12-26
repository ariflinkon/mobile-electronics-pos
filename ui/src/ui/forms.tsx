import { useMemo, useState, type ReactNode } from 'react'
import { get } from '../lib/api'
import { CATEGORIES, isPhone, KINDS, neir, said, search, stockOf, TAGS, title } from '../lib/goods'
import { copy, openLink } from '../lib/device'
import { clean, valid } from '../lib/imei'
import type { Row } from '../lib/keep'
import { printA4, printer, printSmall, sharePdf, type Paper } from '../lib/paper'
import { slim } from '../lib/papers'
import { act, addPhoto, all, boot, by, may, one, uuid } from '../lib/shop'
import { d, t, taka, today } from '../lib/words'
import { I } from './icons'
import { Choice, done, Money, Pick, Text, Tick, toast, useBusy, Window } from './parts'
import { scan } from './scan'
import { Shot } from './photos'

// ---------------------------------------------------------------- people

export interface Person { uuid?: string; name: string; phone: string; address: string }
export const nobody = (): Person => ({ name: '', phone: '', address: '' })
/** What an act wants: the customer that is known, or a new one. */
export const asParty = (p: Person) => (p.uuid ? { uuid: p.uuid, name: p.name, phone: p.phone || null, address: p.address || null } : p.name.trim() ? { name: p.name.trim(), phone: p.phone || null, address: p.address || null } : null)
/** Name and phone of a customer; known ones come up while typing. */
export function Who({ value, set, need, address = true, first }: { value: Person; set: (p: Person) => void; need?: boolean; address?: boolean; first?: boolean }) {
  const text = value.phone.length >= 4 ? value.phone : value.name.trim().length >= 2 ? value.name.trim().toLowerCase() : ''
  const known = value.uuid || !text ? [] : all('parties').filter((p) => p.kind === 'customer' && p.is_active && (p.phone?.includes(text) || p.name.toLowerCase().includes(text))).slice(0, 4)
  const change = (c: Partial<Person>) => set({ ...value, ...c, uuid: 'address' in c ? value.uuid : undefined })
  return <div className="stack tight"><div className="grid2"><Text label={need ? t('মোবাইল নম্বর', 'Phone') : t('মোবাইল নম্বর (ঐচ্ছিক)', 'Phone (optional)')} value={value.phone} set={(phone) => change({ phone })} mode="tel" max={20} first={first} /><Text label={t('কাস্টমারের নাম', 'Name')} value={value.name} set={(name) => change({ name })} max={120} /></div>
    {known.length > 0 && <div className="pick">{known.map((p) => <button key={p.id} type="button" onClick={() => set({ uuid: p.id, name: p.name, phone: p.phone ?? '', address: p.address ?? '' })}>{p.name}<span className="soft small num">{p.phone}</span></button>)}</div>}
    {address && (need || value.name) && <Text label={t('ঠিকানা', 'Address')} value={value.address} set={(a) => change({ address: a })} max={300} />}</div>
}
export const dealers = (): [string, string][] => all('parties').filter((p) => p.kind === 'dealer' && p.is_active).sort((a, b) => a.name.localeCompare(b.name)).map((p) => [p.id, p.name])
export function PartyForm({ kind, row, close }: { kind: 'customer' | 'dealer'; row?: Row; close: (id?: string) => void }) {
  const [f, set] = useState({ name: row?.name ?? '', phone: row?.phone ?? '', address: row?.address ?? '', note: row?.note ?? '', promised_on: row?.promised_on ?? '' }), { busy, run } = useBusy()
  const save = () => run(async () => { const id = row?.id ?? uuid(); done(await act('party.save', { uuid: id, kind, name: f.name.trim(), phone: f.phone || null, address: f.address || null, note: f.note || null, promised_on: f.promised_on || null }), t('সেভ হয়েছে।', 'Saved.')); close(id) })
  return <Window title={kind === 'dealer' ? t('ডিলার', 'Dealer') : t('কাস্টমার', 'Customer')} close={() => close()} foot={<button className="b go" disabled={busy || !f.name.trim()} onClick={save}>{t('সেভ করুন', 'Save')}</button>}>
    <Text first label={t('নাম', 'Name')} value={f.name} set={(name) => set({ ...f, name })} max={120} /><Text label={t('মোবাইল নম্বর', 'Phone')} mode="tel" value={f.phone} set={(phone) => set({ ...f, phone })} max={20} /><Text label={t('ঠিকানা', 'Address')} value={f.address} set={(address) => set({ ...f, address })} /><Text label={t('নোট', 'Note')} value={f.note} set={(note) => set({ ...f, note })} />
  </Window>
}
export function Dealer({ value, set, none = t('ডিলার বাছুন', 'Choose a dealer') }: { value: string; set: (v: string) => void; none?: string }) {
  const [open, show] = useState(false)
  return <><div className="row" style={{ alignItems: 'flex-end' }}><div className="grow"><Choice label={t('ডিলার', 'Dealer')} value={value} set={set} from={dealers()} none={none} /></div><button type="button" className="b square" aria-label={t('নতুন ডিলার', 'New dealer')} onClick={() => show(true)}><I of="plus" /></button></div>{open && <PartyForm kind="dealer" close={(id) => { show(false); id && set(id) }} />}</>
}

// ---------------------------------------------------------------- goods

export const brands = () => [...new Set(all('products').map((p) => p.brand).filter(Boolean))].sort() as string[]
const colours = () => [...new Set(all('products').map((p) => p.color).filter(Boolean))] as string[]
export const ROM = ['32GB', '64GB', '128GB', '256GB', '512GB', '1TB'], RAM = ['2GB', '3GB', '4GB', '6GB', '8GB', '12GB', '16GB']
type W = { kind: string; name: string; months: string; days: string }
/** What a new kind of goods starts with. The shop changes it for its own models. */
const usual = (category: string): W[] => { const w = (kind: string, months: string, days = '', name = ''): W => ({ kind, name, months, days }); return ({ fridge: [w('part', '120', '', 'কম্প্রেসর'), w('part', '12', '', 'মোটর ও পার্টস')], ac: [w('part', '120', '', 'কম্প্রেসর'), w('part', '12', '', 'মোটর ও পার্টস')], tv: [w('part', '24', '', 'প্যানেল'), w('part', '12', '', 'পার্টস')], washer: [w('part', '12', '', 'মোটর')], phone: [w('replacement', '', '7'), w('brand', '12'), w('shop', '12')], button: [w('brand', '12')], tablet: [w('brand', '12')], laptop: [w('brand', '12')] } as Record<string, W[]>)[category] ?? [] }
export function ProductForm({ row, start, close }: { row?: Row; start?: Partial<Row>; close: (id?: string) => void }) {
  const s = row ?? start ?? {}
  const [f, set] = useState({ category: s.category ?? 'phone', brand: s.brand ?? '', model: s.model ?? '', ram: s.ram ?? '', rom: s.rom ?? '', color: s.color ?? '', code: s.code ?? '', price: (s.price ?? null) as number | null, min_price: (s.min_price ?? null) as number | null, low_at: s.low_at == null ? '' : String(s.low_at), fits: ((s.fits ?? []) as string[]).join(', '), is_public: s.is_public ?? true, is_active: s.is_active ?? true })
  const [ws, setWs] = useState<W[]>(row ? (row.warranties ?? []).map((w: any) => ({ kind: w.kind, name: w.name ?? '', months: w.months ? String(w.months) : '', days: w.days ? String(w.days) : '' })) : usual(s.category ?? 'phone'))
  const [photo, shoot] = useState<Blob | null>(null), { busy, run } = useBusy(), serial = CATEGORIES[f.category][2] === 'serial', phone = ['phone', 'button', 'tablet', 'laptop'].includes(f.category)
  const change = (c: Partial<typeof f>) => set({ ...f, ...c })
  const save = () => run(async () => {
    const id = row?.id ?? uuid()
    done(await act('product.save', { uuid: id, track: row?.track ?? CATEGORIES[f.category][2], category: f.category, brand: f.brand.trim() || null, model: f.model.trim(), ram: phone && f.ram.trim() || null, rom: phone && f.rom.trim() || null, color: f.color.trim() || null, code: f.code.trim() || null, price: f.price ?? 0, min_price: f.min_price, low_at: f.low_at === '' ? null : Number(f.low_at), warranties: ws.filter((w) => +w.months || +w.days).map((w) => ({ kind: w.kind, name: w.name.trim() || null, months: +w.months || 0, days: +w.days || 0 })), fits: f.fits.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean), is_public: f.is_public, is_active: f.is_active }), t('পণ্য সেভ হয়েছে।', 'Saved.'))
    if (photo) await addPhoto('product', id, 'photo', photo)
    close(id)
  })
  return <Window broad title={row ? t('পণ্য বদলান', 'Edit') : t('নতুন পণ্য', 'New product')} close={() => close()} foot={<button className="b go" disabled={busy || !f.model.trim()} onClick={save}>{t('সেভ করুন', 'Save')}</button>}>
    <Choice label={t('ধরন', 'Kind')} value={f.category} set={(category) => { change({ category }); if (!row) setWs(usual(category)) }} from={Object.keys(CATEGORIES).filter((k) => !row || CATEGORIES[k][2] === row.track).map((k) => [k, said(CATEGORIES, k)])} hint={serial ? t('প্রতিটি পিস IMEI বা সিরিয়াল ধরে থাকবে।', 'Kept piece by piece, by number.') : t('সংখ্যা ধরে থাকবে।', 'Kept by count.')} />
    <div className="grid2"><Text label={t('ব্র্যান্ড', 'Brand')} value={f.brand} set={(brand) => change({ brand })} list={brands()} max={60} /><Text label={t('মডেল বা নাম', 'Model or name')} value={f.model} set={(model) => change({ model })} max={120} /></div>
    {phone && <div className="grid2"><Text label="RAM" value={f.ram} set={(ram) => change({ ram })} list={RAM} max={12} /><Text label="ROM" value={f.rom} set={(rom) => change({ rom })} list={ROM} max={12} /></div>}
    <div className="grid2"><Text label={t('রং', 'Colour')} value={f.color} set={(color) => change({ color })} list={colours()} max={40} /><div className="row" style={{ alignItems: 'flex-end' }}><div className="grow"><Text label={t('বক্সের বারকোড', 'Barcode')} value={f.code} set={(code) => change({ code })} max={60} code /></div><button type="button" className="b square" aria-label={t('স্ক্যান', 'Scan')} onClick={async () => { const c = await scan(t('বারকোড', 'Barcode')); if (c) change({ code: c[0] }) }}><I of="scan" /></button></div></div>
    <div className="grid3"><Money label={t('বিক্রির দাম', 'Price')} value={f.price} set={(price) => change({ price })} /><Money label={t('সর্বনিম্ন দাম', 'Lowest price')} value={f.min_price} set={(min_price) => change({ min_price })} hint={t('এর নিচে মালিকের পিন লাগবে', 'Below it the PIN of the owner is needed')} /><Text label={t('কত থাকলে সতর্ক করবে', 'Warn when left')} value={f.low_at} set={(v) => /^\d*$/.test(v) && change({ low_at: v })} mode="numeric" max={5} /></div>
    <div className="stack tight"><h3>{t('ওয়ারেন্টি', 'Warranty')}</h3>{ws.map((w, i) => { const fix = (c: Partial<W>) => setWs(ws.map((x, n) => (n === i ? { ...x, ...c } : x))); return <div key={i} className="row wrap" style={{ alignItems: 'flex-end' }}><div style={{ flex: '2 1 170px' }}><Choice label={t('কিসের', 'Kind')} value={w.kind} set={(kind) => fix({ kind })} from={['replacement', 'brand', 'shop', 'part'].map((k) => [k, said(KINDS, k)])} /></div>{w.kind === 'part' && <div style={{ flex: '2 1 130px' }}><Text label={t('পার্টসের নাম', 'Part')} value={w.name} set={(name) => fix({ name })} max={80} list={['কম্প্রেসর', 'প্যানেল', 'মোটর', 'পার্টস', 'ব্যাটারি']} /></div>}<div style={{ flex: '1 1 70px' }}><Text label={t('মাস', 'Months')} value={w.months} set={(v) => /^\d*$/.test(v) && fix({ months: v })} mode="numeric" max={3} /></div><div style={{ flex: '1 1 70px' }}><Text label={t('দিন', 'Days')} value={w.days} set={(v) => /^\d*$/.test(v) && fix({ days: v })} mode="numeric" max={3} /></div><button type="button" className="b bare square" aria-label={t('বাদ দিন', 'Remove')} onClick={() => setWs(ws.filter((_, n) => n !== i))}><I of="x" /></button></div> })}<button type="button" className="b low" style={{ justifySelf: 'start' }} onClick={() => setWs([...ws, { kind: 'brand', name: '', months: '12', days: '' }])}><I of="plus" />{t('ওয়ারেন্টি যোগ', 'Add a warranty')}</button></div>
    {!serial && <Text label={t('কোন কোন মডেলে লাগে', 'Fits these models')} value={f.fits} set={(fits) => change({ fits })} max={1000} place="Galaxy A15, Redmi 13C" hint={t('কমা দিয়ে লিখুন। ফোন বিক্রির সময় এগুলো সামনে আসবে।', 'With commas. They come up when such a phone is sold.')} />}
    <div className="shots"><Shot label={t('ছবি', 'Picture')} value={photo} set={shoot} /></div>
    <div><Tick on={f.is_public} set={(is_public) => change({ is_public })}>{t('অনলাইন ক্যাটালগে দেখাবে', 'Show in the online price list')}</Tick>{row && <Tick on={f.is_active} set={(is_active) => change({ is_active })}>{t('এই পণ্য চালু আছে', 'Still sold')}</Tick>}</div>
  </Window>
}
/** Finds goods by name or barcode, or makes new ones. */
export function ProductPick({ label, value, set, only, start }: { label: string; value: string; set: (id: string) => void; only?: (p: Row) => boolean; start?: Partial<Row> }) {
  const [text, type] = useState(''), [make, show] = useState(false), p = one('products', value), list = all('products').filter((x) => !only || only(x))
  if (p) return <div className="f"><span>{label}</span><div className="sheet row" style={{ padding: '4px 4px 4px 12px' }}><span className="grow strong">{title(p)}</span><button type="button" className="b bare low" onClick={() => set('')}>{t('বদলান', 'Change')}</button></div></div>
  const found = text.trim().length > 0 ? search(text, list).slice(0, 7) : []
  return <div className="stack tight"><div className="row" style={{ alignItems: 'flex-end' }}><div className="grow"><Text label={label} value={text} set={type} place={t('ব্র্যান্ড, মডেল বা বারকোড', 'Brand, model or barcode')} /></div>{may('stock') && <button type="button" className="b" onClick={() => show(true)}><I of="plus" />{t('নতুন', 'New')}</button>}</div>
    {found.length > 0 && <div className="sheet list">{found.map((x) => <button type="button" key={x.id} onClick={() => { set(x.id); type('') }}><span className="grow">{title(x)}</span><span className="soft small num">{d(stockOf(x.id))} {t('টি আছে', 'left')}</span></button>)}</div>}
    {text.trim().length > 1 && !found.length && <p className="soft">{t('এই নামে কিছু নেই।', 'Nothing by this name.')} {may('stock') && t('নতুন বাটনে চেপে যোগ করুন।', 'Add it with the button.')}</p>}
    {make && <ProductForm start={{ category: 'phone', model: text, ...start }} close={(id) => { show(false); if (id) { set(id); type('') } }} />}</div>
}

// ---------------------------------------------------------------- numbers of a piece

export interface Numbers { imei1: string; imei2: string; serial: string }
export const noNumbers = (): Numbers => ({ imei1: '', imei2: '', serial: '' })
export const cleaned = (n: Numbers) => ({ imei1: clean(n.imei1) || null, imei2: clean(n.imei2) || null, serial: clean(n.serial) || null })
/** What is wrong with a number, in words; nothing when it may be used. */
export const wrong = (n: string) => (clean(n) && !valid(clean(n)) ? (/^\d{15}$/.test(clean(n)) ? t('IMEI ভুল, শেষ অঙ্ক মিলছে না।', 'Wrong IMEI: the last digit does not fit.') : t('IMEI ১৫ সংখ্যার হয়।', 'An IMEI has 15 digits.')) : undefined)
export function NumbersForm({ value, set, phone }: { value: Numbers; set: (n: Numbers) => void; phone: boolean }) {
  const take = async () => { const c = await scan(phone ? t('বক্সের বারকোড বা *#06# স্ক্রিন', 'Barcode on the box, or the *#06# screen') : t('সিরিয়াল নম্বর', 'Serial number')); if (!c) return; if (!phone) return set({ ...value, serial: c[0] }); const list = c.filter(valid); if (!list.length) return set({ ...value, serial: c[0] }); const next = { ...value }; for (const n of list) if (![next.imei1, next.imei2].map(clean).includes(n)) { if (!next.imei1) next.imei1 = n; else next.imei2 = n } set(next) }
  return <div className="stack tight"><button type="button" className="b" onClick={take}><I of="scan" />{t('স্ক্যান করুন', 'Scan')}</button>{phone && <div className="grid2"><Text code label="IMEI 1" mode="numeric" value={value.imei1} set={(imei1) => set({ ...value, imei1 })} wrong={!!wrong(value.imei1)} hint={wrong(value.imei1)} max={22} /><Text code label={t('IMEI 2 (থাকলে)', 'IMEI 2 (if any)')} mode="numeric" value={value.imei2} set={(imei2) => set({ ...value, imei2 })} wrong={!!wrong(value.imei2)} hint={wrong(value.imei2)} max={22} /></div>}<Text code label={phone ? t('সিরিয়াল (থাকলে)', 'Serial (if any)') : t('সিরিয়াল নম্বর', 'Serial number')} value={value.serial} set={(serial) => set({ ...value, serial })} max={60} /></div>
}
export const TagPick = ({ value, set }: { value: string; set: (v: string) => void }) => <Pick label={t('ধরন', 'Kind')} value={value} set={set} from={Object.keys(TAGS).map((k) => [k, said(TAGS, k)])} />

/** Asking BTRC: the message stands ready in the SMS app of the phone, the portal opens with the number copied, and the answer is written down here with a proof. */
export function NeirCheck({ unit, close }: { unit: Row; close: () => void }) {
  const [status, set] = useState(unit.neir === 'unknown' ? '' : unit.neir), [note, setNote] = useState(unit.neir_note ?? ''), [on, setOn] = useState(today()), [shot, shoot] = useState<Blob | null>(null), { busy, run } = useBusy()
  const n = unit.imei1 ?? '', b = boot.neir, second = unit.imei2 as string | null
  const sms = (imei: string) => openLink(`sms:${b.number}?body=${encodeURIComponent(b.text.replace('{imei}', imei))}`)
  return <Window title={t('NEIR যাচাই', 'NEIR check')} close={close} foot={<button className="b go" disabled={busy || !status} onClick={() => run(async () => { done(await act('unit.neir', { unit: unit.id, status, on, note: note || null }), t('যাচাই সেভ হয়েছে।', 'Saved.')); if (shot) await addPhoto('unit', unit.id, 'neir', shot); close() })}>{t('ফল সেভ করুন', 'Save the result')}</button>}>
    <p className="code big">{n}</p>
    {b.api && <button className="b go" disabled={busy} onClick={() => run(async () => { const a = await get(`neir/${n}`); if (a.status) { set(a.status); toast(t(neir(a.status).bn, neir(a.status).en)) } })}><I of="shield" />{t('সরাসরি যাচাই', 'Check now')}</button>}
    <div className="row wrap"><button className="b grow" onClick={() => sms(n)}><I of="chat" />{t(`SMS-এ যাচাই (${b.number})`, `By SMS (${b.number})`)}</button>{second && <button className="b" onClick={() => sms(second)}>IMEI 2</button>}<button className="b grow" onClick={() => { void copy(n); toast(t('IMEI কপি হয়েছে', 'IMEI copied')); openLink(b.portal) }}><I of="share" />{t('NEIR ওয়েবসাইট', 'NEIR website')}</button></div>
    {b.guide && <p className="soft small pre">{b.guide}</p>}
    <Pick label={t('কী ফল এল', 'The answer')} value={status} set={set} from={b.statuses.filter((s: any) => s.key !== 'unknown').map((s: any) => [s.key, t(s.bn, s.en)])} />
    <div className="grid2"><Text label={t('যাচাইয়ের তারিখ', 'Day')} type="date" value={on} set={setOn} /><Text label={t('নোট', 'Note')} value={note} set={setNote} max={300} /></div>
    <div className="f"><span>{t('প্রমাণ (স্ক্রিনশট)', 'Proof (screenshot)')}</span><div className="shots">{shot ? <Shot label="" value={shot} set={shoot} /> : <Gallery set={shoot} />}</div></div>
  </Window>
}
/** A picture that is already on the phone, such as a screenshot. */
export const Gallery = ({ set, label = t('স্ক্রিনশট', 'Screenshot') }: { set: (b: Blob) => void; label?: string }) => <label><I of="file" />{label}<input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) set(await (await import('../lib/device')).shrink(f)) }} /></label>
/** Whether another shop reported this phone. Nobody is asked twice for the same number, and no answer is no alarm. */
const asked = new Map<string, Promise<string | null>>()
export const reported = (n: string) => { const c = clean(n); if (!asked.has(c)) asked.set(c, get(`reported/${encodeURIComponent(c)}`).then((a) => (a.reported ? a.on : null), () => { asked.delete(c); return null })); return asked.get(c)! }

// ---------------------------------------------------------------- papers

/** Print on A4, on the small printer, or send the PDF. */
export function PaperButtons({ make, slip = true, low }: { make: () => Paper | Promise<Paper>; slip?: boolean; low?: boolean }) {
  const { busy, run } = useBusy(), c = `b${low ? ' low' : ''}`
  return <div className="row wrap">
    {slip && <button className={c} disabled={busy} onClick={() => run(async () => { const kept = await printer.get(); await printSmall(slim(await make()), kept ?? { width: boot.shop.settings.printer?.width ?? 58 }) })}><I of="print" />{t('ছোট প্রিন্টার', 'Small printer')}</button>}
    <button className={c} disabled={busy} onClick={() => run(async () => printA4(await make()))}><I of="print" />A4</button>
    <button className={c} disabled={busy} onClick={() => run(async () => sharePdf(await make()))}><I of="share" />PDF</button>
  </div>
}
export const Line = ({ name, children, strong }: { name: ReactNode; children: ReactNode; strong?: boolean }) => <div className={strong ? 'all' : ''}><span>{name}</span><span className="num">{children}</span></div>
export const useList = (rows: Row[], text: string, name: (r: Row) => string) => useMemo(() => { const words = text.toLowerCase().split(/\s+/).filter(Boolean); return words.length ? rows.filter((r) => { const n = name(r).toLowerCase(); return words.every((w) => n.includes(w)) }) : rows }, [rows, text])
export const Total = ({ of }: { of: number }) => <>{taka(of)}</>
export { isPhone, by }

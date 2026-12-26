import { useEffect, useState } from 'react'
import { get } from '../lib/api'
import type { Extra } from '../lib/cart'
import { go, usePath } from '../lib/go'
import { banned, isPhone, numbers, title } from '../lib/goods'
import { clean, spaced, valid } from '../lib/imei'
import type { Row } from '../lib/keep'
import { deed as deedPaper, fill } from '../lib/papers'
import { act, addPhoto, all, boot, is, may, one, sync, uuid } from '../lib/shop'
import { d, date, t, taka, time, today } from '../lib/words'
import { Board } from '../ui/board'
import { cleaned, Gallery, noNumbers, NumbersForm, PaperButtons, ProductPick, reported, TagPick, wrong } from '../ui/forms'
import { I } from '../ui/icons'
import { Ask, Code, done, Mark, Money, None, Oops, Page, Payments, Pick, Say, Sticker, Tabs, Text, Tick, useAsk, useBusy, Window, type Paid } from '../ui/parts'
import { Fact, Files, keepAll, More, Secret, Shot, Sign, type Shots } from '../ui/photos'
import { scan } from '../ui/scan'

/** What is looked at before money is given for an old phone. The words stand on the deed, so they are always Bangla. */
export const THEFT = ['বক্স আছে', 'কেনার রসিদ আছে', 'বক্স, ফোন ও *#06#-এর IMEI মিলেছে', 'iCloud / Google অ্যাকাউন্ট খোলা হয়েছে', 'বিক্রেতার চেহারা NID-র সাথে মিলেছে']
const PARTS: [string, [string, string][]][] = [['ডিসপ্লে', [['ভালো', 'Good'], ['দাগ আছে', 'Scratched'], ['বদলানো', 'Changed'], ['ভাঙা', 'Broken']]], ['ফেস আইডি / ফিঙ্গারপ্রিন্ট', [['কাজ করে', 'Works'], ['কাজ করে না', 'Does not work']]], ['ক্যামেরা ও স্পিকার', [['ভালো', 'Good'], ['সমস্যা আছে', 'Faulty']]], ['বডি', [['ভালো', 'Good'], ['দাগ আছে', 'Scratched'], ['খোলা হয়েছে', 'Opened']]]]
const EN: Record<string, string> = { 'ডিসপ্লে': 'Display', 'ফেস আইডি / ফিঙ্গারপ্রিন্ট': 'Face ID / fingerprint', 'ক্যামেরা ও স্পিকার': 'Camera and speaker', 'বডি': 'Body' }
export const Grade = ({ value, set }: { value: string; set: (v: string) => void }) => <Pick label={t('কন্ডিশন গ্রেড', 'Grade')} value={value} set={set} from={['A+', 'A', 'B', 'C', 'D'].map((g) => [g, g])} />

/** Buys an old phone from a person: alone, or in exchange inside a sale, where the money goes off the bill. */
export function UsedForm({ inside, start, close }: { inside?: boolean; start?: Extra | null; close: (x?: Extra) => void }) {
  const s = start?.data
  const [f, set] = useState({ product: s?.product ?? '', name: s?.name ?? '', phone: s?.phone ?? '', address: s?.address ?? '', nid: s?.nid_no ?? '', price: (s?.price ?? null) as number | null, sell: (s?.sell_price ?? null) as number | null, grade: s?.grade ?? 'A', tag: s?.tag ?? 'used', battery: s?.condition?.['ব্যাটারি হেলথ']?.replace('%', '') ?? '', note: s?.note ?? '', agreed: false })
  const [n, setN] = useState(s ? { imei1: s.imei1 ?? '', imei2: s.imei2 ?? '', serial: s.serial ?? '' } : noNumbers()), [checks, tick] = useState<string[]>(s ? THEFT.filter((k) => s.checks[k]) : []), [cond, setCond] = useState<Record<string, string>>(s?.condition ?? {})
  const [shots, shoot] = useState<Shots>(start?.shots ?? {}), [photos, setPhotos] = useState<Blob[]>(start?.photos ?? []), [payments, pay] = useState<Paid[] | null>(null), [step, to] = useState(0), { busy, run } = useBusy(), [alarm, warn] = useState<string | null>(null)
  const c = cleaned(n), p = one('products', f.product), change = (x: Partial<typeof f>) => set({ ...f, ...x }), phone = !p || isPhone(p), own = [c.imei1, c.imei2, c.serial].map((x) => x && banned(x)).find(Boolean)
  useEffect(() => { warn(null); if (c.imei1 && valid(c.imei1)) void reported(c.imei1).then((on) => on && warn(on)) }, [c.imei1])
  const money = payments ?? (f.price ? [{ account: 'cash', amount: f.price }] : [])
  const words = p && f.price !== null ? fill(boot.words.deed, { name: f.name, phone: f.phone, address: f.address || '-', model: title(p), imei: [c.imei1, c.imei2, c.serial].filter(Boolean).join(', '), price: taka(f.price), shop: boot.shop.name }) : ''
  const gaps = [
    !f.product ? t('মডেল বাছুন।', 'Choose the model.') : phone && !c.imei1 ? t('IMEI দিন।', 'Enter the IMEI.') : !phone && !c.serial && !c.imei1 ? t('সিরিয়াল দিন।', 'Enter the serial number.') : wrong(n.imei1) || wrong(n.imei2) ? t('IMEI ঠিক নেই।', 'The IMEI is wrong.') : own ? t('এই নম্বর ব্ল্যাকলিস্টে আছে।', 'This number is on the blacklist.') : f.price === null ? t('কেনা দাম দিন।', 'Enter the price.') : null,
    !inside && (!f.name.trim() || f.phone.trim().length < 11) ? t('বিক্রেতার নাম ও ফোন দিন।', 'Enter name and phone of the seller.') : !shots.face || !shots.nid_front || !shots.nid_back ? t('বিক্রেতার ছবি ও NID-র দুই পাশ লাগবে।', 'The photo of the seller and both sides of the NID are needed.') : null,
    !shots.sign ? t('বিক্রেতার সই নিন।', 'The seller has to sign.') : !f.agreed ? t('সম্মতির ঘরে টিক দিন।', 'Tick the consent.') : null,
  ]
  const save = () => run(async () => {
    const id = s?.uuid ?? uuid()
    const data = { uuid: id, unit: s?.unit ?? uuid(), product: f.product, name: f.name.trim(), phone: f.phone, address: f.address || null, nid_no: f.nid || null, price: f.price ?? 0, checks: Object.fromEntries(THEFT.map((k) => [k, checks.includes(k)])), agreed: true, ...c, tag: f.tag, grade: f.grade, condition: { ...cond, ...(f.battery ? { 'ব্যাটারি হেলথ': `${f.battery}%` } : {}), 'বক্স': checks.includes(THEFT[0]) ? 'আছে' : 'নেই' }, note: f.note || null, sell_price: f.sell }
    if (inside) return close({ data, shots, photos })
    done(await act('used.buy', { ...data, payments: money.filter((m) => m.amount > 0) }), t('ফোন কেনা হয়েছে, এখন স্টকে আছে।', 'Bought. It is in stock now.'))
    await keepAll('deed', id, shots); for (const b of photos) await addPhoto('deed', id, 'photo', b)
    close({ data, shots }); go(`/used/${id}`, true)
  })
  const mark = t('পুরোনো ফোন কেনা', 'Buying a used phone')
  return <Window broad title={inside ? t('পুরোনো ফোন বদল', 'Exchange') : t('পুরোনো ফোন কেনা', 'Buy a used phone')} close={() => close()} foot={<>{step > 0 && <button className="b" onClick={() => to(step - 1)}>{t('আগে', 'Back')}</button>}{step < 2 ? <button className="b go" disabled={!!gaps[step]} onClick={() => to(step + 1)}>{gaps[step] ?? t('এরপর', 'Next')}</button> : <button className="b go" disabled={busy || !!gaps[2]} onClick={save}>{gaps[2] ?? (inside ? t('বিলে যোগ করুন', 'Add to the bill') : t('ফোন কিনুন', 'Buy the phone'))}</button>}</>}>
    {(own || alarm) && <Say tone="bad"><p className="strong">{own ? t('নিজের ব্ল্যাকলিস্টে আছে, কিনবেন না।', 'On your blacklist. Do not buy it.') : t('এই IMEI নিয়ে চুরির রিপোর্ট আছে।', 'This phone was reported stolen.')}</p><p>{own ? own.reason : `${t('রিপোর্টের তারিখ', 'Reported on')} ${date(alarm)}`}</p></Say>}
    {step === 0 && <>
      <ProductPick label={t('কোন মডেল', 'Model')} value={f.product} set={(product) => change({ product })} only={(x) => x.track === 'serial'} />
      <NumbersForm value={n} set={setN} phone={phone} />
      <div className="grid2"><Money label={t('কেনা দাম', 'Price paid')} value={f.price} set={(price) => change({ price })} /><Money label={t('কত টাকায় বেচবেন', 'To be sold for')} value={f.sell} set={(sell) => change({ sell })} /></div>
      <TagPick value={f.tag} set={(tag) => change({ tag })} /><Grade value={f.grade} set={(grade) => change({ grade })} />
      <Text label={t('ব্যাটারি হেলথ (%)', 'Battery health (%)')} mode="numeric" value={f.battery} set={(v) => /^\d{0,3}$/.test(v) && Number(v) <= 100 && change({ battery: v })} />
      {PARTS.map(([k, list]) => <Pick key={k} label={t(k, EN[k])} value={cond[k]} set={(v) => setCond({ ...cond, [k]: v })} from={list.map(([bn, en]) => [bn, t(bn, en)])} />)}
      <Text label={t('নোট', 'Note')} value={f.note} set={(note) => change({ note })} />
    </>}
    {step === 1 && <>
      {!inside && <><div className="grid2"><Text first label={t('বিক্রেতার নাম', 'Name of the seller')} value={f.name} set={(name) => change({ name })} max={120} /><Text label={t('মোবাইল নম্বর', 'Phone')} mode="tel" value={f.phone} set={(x) => change({ phone: x })} max={20} /></div><Text label={t('ঠিকানা', 'Address')} value={f.address} set={(address) => change({ address })} max={300} /></>}
      <Text label={t('NID নম্বর', 'NID number')} mode="numeric" value={f.nid} set={(nid) => change({ nid })} max={20} code />
      <div className="shots"><Shot live="user" mark={mark} label={t('বিক্রেতার লাইভ ছবি', 'Photo of the seller, now')} value={shots.face} set={(b) => shoot((all) => ({ ...all, face: b }))} /><Shot mark={mark} label={t('NID সামনে', 'NID front')} value={shots.nid_front} set={(b) => shoot((all) => ({ ...all, nid_front: b }))} /><Shot mark={mark} label={t('NID পেছনে', 'NID back')} value={shots.nid_back} set={(b) => shoot((all) => ({ ...all, nid_back: b }))} /></div>
      <div className="f"><span>{t('ফোনের ছবি', 'Pictures of the phone')}</span><More list={photos} set={setPhotos} label={t('ফোনের ছবি', 'Phone')} /></div>
      <div><h3>{t('চোরাই ফোন কি না মিলিয়ে নিন', 'Make sure that it is not stolen')}</h3>{THEFT.map((k) => <Tick key={k} on={checks.includes(k)} set={(on) => tick(on ? [...checks, k] : checks.filter((x) => x !== k))}>{k}</Tick>)}</div>
      {checks.length < THEFT.length && <Say tone="warn"><p>{t(`${d(THEFT.length - checks.length)}টি বিষয় মেলেনি। কেনার আগে ভেবে দেখুন।`, `${THEFT.length - checks.length} points are open. Think twice before you buy.`)}</p></Say>}
    </>}
    {step === 2 && <>
      <div className="sheet pad pre">{words}</div><Sign label={t('বিক্রেতার সই', 'Signature of the seller')} set={(b) => shoot((all) => ({ ...all, sign: b }))} />
      <Tick on={f.agreed} set={(agreed) => change({ agreed })}>{t('বিক্রেতা পড়ে বা শুনে রাজি হয়েছেন, ছবি ও NID রাখতেও সম্মতি দিয়েছেন', 'The seller has read or heard this and agrees, also to the pictures and the NID being kept')}</Tick>
      {!inside && <div className="stack tight"><h3>{t('টাকা দেওয়া', 'Payment')}</h3><Payments value={money} set={pay} total={f.price ?? 0} due={t('পরে দেবেন', 'To be paid later')} /></div>}
    </>}
  </Window>
}

export default function Used({ id }: { id?: string }) {
  const { query } = usePath(), [text, type] = useState(''), [buy, show] = useState(id === 'new'), sel = one('deeds', id)
  const imei = query.get('imei')
  const name = (e: Row) => { const u = one('units', e.unit); return `${e.name} ${e.phone} ${e.no} ${title(one('products', u?.product))} ${numbers(u).join(' ')}` }
  const rows = all('deeds').filter((e) => name(e).toLowerCase().includes(text.trim().toLowerCase())).sort((a, b) => (a.at < b.at ? 1 : -1))
  return <><Board title={t('পুরোনো ফোন কেনা', 'Used phones bought')} base="/used" id={sel?.id} name={sel?.no} rows={rows} icon="used" none={t('এখনো কোনো পুরোনো ফোন কেনা হয়নি।', 'No used phone was bought yet.')} find={{ text, set: type, place: t('নাম, ফোন, মডেল বা IMEI', 'Name, phone, model or IMEI') }}
    action={<button className="b go low" onClick={() => show(true)}><I of="plus" />{t('ফোন কিনুন', 'Buy')}</button>} above={<div className="row wrap"><button className="b low" onClick={() => go('/blacklist')}><I of="ban" />{t('ব্ল্যাকলিস্ট', 'Blacklist')}</button></div>}
    item={(e) => <span className="grow"><span className="strong">{title(one('products', one('units', e.unit)?.product))}</span><br /><span className="soft small">{e.name}, {date(e.at)}</span></span>}
    cols={[{ name: t('নম্বর', 'No.'), cell: (e) => <span className="code">{e.no}</span> }, { name: t('তারিখ', 'Date'), cell: (e) => date(e.at) }, { name: t('ফোন', 'Phone'), cell: (e) => title(one('products', one('units', e.unit)?.product)) }, { name: t('বিক্রেতা', 'Seller'), cell: (e) => <>{e.name}<br /><span className="soft small num">{e.phone}</span></> }, ...(may('cost') ? [{ name: t('কেনা দাম', 'Price'), right: true, cell: (e: Row) => taka(e.price) }] : [])]}
    detail={sel && <Deed e={sel} />} />{buy && <UsedForm start={imei ? { data: { imei1: imei, checks: {} }, shots: {} } : null} close={() => { show(false); if (id === 'new') go('/used', true) }} />}</>
}
function Deed({ e }: { e: Row }) {
  const u = one('units', e.unit), [nid, show] = useState(false)
  return <>{u && <Sticker unit={u}><button className="b low" onClick={() => go(`/u/${u.id}`)}>{t('ফোনের পাতা', 'Open')}</button></Sticker>}
    <div className="sheet pad stack"><dl className="facts"><Fact name={t('বিক্রেতা', 'Seller')}>{e.name}</Fact><Fact name={t('ফোন', 'Phone')}>{e.phone && <a href={`tel:${e.phone}`}>{e.phone}</a>}</Fact><Fact name={t('ঠিকানা', 'Address')}>{e.address}</Fact><Fact name={t('কেনা দাম', 'Price')}>{e.price !== undefined ? taka(e.price) : null}</Fact><Fact name={t('সময়', 'Time')}>{date(e.at)}, {time(e.at)}</Fact><Fact name="NID">{e.has_nid_no ? (is('owner', 'manager') ? <button className="b low" onClick={() => show(true)}><I of="lock" />{t('দেখুন', 'Show')}</button> : t('রাখা আছে', 'Kept')) : null}</Fact></dl>
      <ul>{Object.entries(e.checks ?? {}).map(([k, v]) => <li key={k} className="row" style={{ minHeight: 32 }}><span className={v ? 'good' : 'warnt'}><I of={v ? 'check' : 'x'} /></span>{k}{!v && <span className="soft small">({t('মেলেনি', 'no')})</span>}</li>)}</ul></div>
    {is('owner', 'manager') && <Files subject="deed" of={e.id} />}
    {!String(e.no).endsWith('…') && <PaperButtons slip={false} make={() => deedPaper(e, [])} />}
    {nid && <Secret what="deed" of={e.id} close={() => show(false)} />}</>
}

// ---------------------------------------------------------------- numbers nobody should touch

export function Blacklist() {
  const [tab, to] = useState<'own' | 'shared'>('own'), [add, show] = useState(false), [send, open] = useState(false), [off, ask] = useState<Row | null>(null)
  const { value, error, again } = useAsk(() => (is('owner') ? get<{ reports: Row[] }>('reports') : Promise.resolve({ reports: [] as Row[] })), [])
  const rows = all('blacklist').filter((b) => b.is_active).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
  const STATE: Record<string, [string, string, '' | 'good' | 'warn' | 'bad']> = { waiting: ['যাচাই চলছে', 'Being checked', 'warn'], approved: ['সবাই সতর্কতা পাচ্ছে', 'Shops are warned', ''], refused: ['নেওয়া হয়নি', 'Refused', ''], withdrawn: ['তুলে নেওয়া', 'Withdrawn', ''] }
  return <Page slender title={t('ব্ল্যাকলিস্ট', 'Blacklist')} action={tab === 'own' ? <button className="b go low" onClick={() => show(true)}><I of="plus" />{t('নম্বর যোগ', 'Add')}</button> : is('owner') ? <button className="b go low" onClick={() => open(true)}><I of="plus" />{t('রিপোর্ট করুন', 'Report')}</button> : undefined}>
    <Tabs value={tab} set={to} from={[['own', t('নিজের দোকানের', 'My shop')], ['shared', t('সব দোকানের', 'All shops')]]} />
    {tab === 'own' ? rows.length ? <ul className="sheet list">{rows.map((b) => <li key={b.id}><div className="grow"><Code of={b.number} /><p className="soft small">{b.reason}, {date(b.created_at)}</p></div>{may('stock') && <button className="b low" onClick={() => ask(b)}>{t('বাদ দিন', 'Remove')}</button>}</li>)}</ul> : <div className="sheet"><None icon="ban">{t('তালিকা ফাঁকা। চোরাই বা সন্দেহের ফোনের IMEI রাখুন, স্ক্যান করলেই লাল সতর্কতা আসবে।', 'The list is empty. Add the numbers of suspicious phones and every scan warns you.')}</None></div>
      : <><Check />{is('owner') && (error ? <Oops error={error} again={again} /> : <><h2>{t('আপনার পাঠানো রিপোর্ট', 'Reports you sent')}</h2>{value?.reports.length ? <ul className="sheet list">{value.reports.map((r) => <li key={r.id}><div className="grow"><Code of={r.number} /><p className="small soft">GD {r.gd_no}, {date(r.gd_on)}</p></div><Mark tone={STATE[r.state][2]}>{t(STATE[r.state][0], STATE[r.state][1])}</Mark>{['waiting', 'approved'].includes(r.state) && <button className="b low" onClick={() => void act('report.withdraw', { report: r.id }).then(again, () => again())}>{t('তুলে নিন', 'Withdraw')}</button>}</li>)}</ul> : <p className="soft">{t('কোনো রিপোর্ট পাঠাননি।', 'No reports.')}</p>}</>)}</>}
    {add && <Ban close={() => show(false)} />}{send && <Report close={() => { open(false); again() }} />}
    {off && <Ask title={t('তালিকা থেকে বাদ?', 'Remove from the list?')} yes={t('বাদ দিন', 'Remove')} close={() => ask(null)} go={async () => done(await act('blacklist.remove', { banned: off.id }), t('বাদ দেওয়া হয়েছে।', 'Removed.'))}><p className="code">{spaced(off.number)}</p><p>{off.reason}</p></Ask>}
  </Page>
}
export function Ban({ number = '', close }: { number?: string; close: () => void }) {
  const [n, set] = useState(number), [why, say] = useState(''), { busy, run } = useBusy()
  return <Window title={t('ব্ল্যাকলিস্টে রাখুন', 'Add to the blacklist')} close={close} foot={<button className="b go" disabled={busy || clean(n).length < 4 || !why.trim()} onClick={() => run(async () => { done(await act('blacklist.add', { uuid: uuid(), number: n, reason: why.trim() }), t('তালিকায় রাখা হয়েছে।', 'Added.')); close() })}>{t('রাখুন', 'Add')}</button>}><div className="row" style={{ alignItems: 'flex-end' }}><div className="grow"><Text code first label={t('IMEI বা সিরিয়াল', 'IMEI or serial number')} value={n} set={set} max={60} /></div><button className="b square" aria-label={t('স্ক্যান', 'Scan')} onClick={async () => { const c = await scan(t('IMEI স্ক্যান', 'Scan the IMEI')); if (c) set(c[0]) }}><I of="scan" /></button></div><Text label={t('কারণ', 'Reason')} value={why} set={say} max={300} many /></Window>
}
/** Is a phone reported anywhere? And the way to object when the report is wrong. */
function Check() {
  const [n, set] = useState(''), [on, put] = useState<string | null | undefined>(undefined), [text, write] = useState(''), [more, show] = useState(false), { busy, run } = useBusy()
  return <div className="sheet pad stack"><p>{t('অন্য দোকান GD সহ যে ফোন চুরির রিপোর্ট করেছে, GeckoX যাচাইয়ের পর তার সতর্কতা সব দোকান পায়। এখানে শুধু IMEI আর তারিখ দেখা যায়।', 'Phones reported stolen by other shops with a GD, after GeckoX checked them. Only the number and the day are shown.')}</p>
    <form className="row" style={{ alignItems: 'flex-end' }} onSubmit={(e) => { e.preventDefault(); void run(async () => put((await get(`reported/${encodeURIComponent(clean(n))}`)).on)) }}><div className="grow"><Text code label="IMEI" mode="numeric" value={n} set={(v) => { set(v); put(undefined) }} max={22} /></div><button className="b" disabled={busy || clean(n).length < 14}>{t('দেখুন', 'Check')}</button></form>
    {on === null && <Say tone="good">{t('এই IMEI নিয়ে কোনো রিপোর্ট নেই।', 'No report about this number.')}</Say>}
    {on && <><Say tone="bad"><p className="strong">{t('রিপোর্ট আছে', 'Reported')}</p><p>{date(on)}</p></Say><button className="b low" onClick={() => show(true)}>{t('রিপোর্ট ভুল? আপত্তি জানান', 'Is it wrong? Object')}</button></>}
    {more && <Window title={t('আপত্তি জানান', 'Object')} close={() => show(false)} foot={<button className="b go" disabled={busy || text.trim().length < 10} onClick={() => run(async () => { done(await act('report.object', { number: clean(n), text }), t('আপত্তি জমা হয়েছে। GeckoX দেখে সিদ্ধান্ত জানাবে।', 'Received. GeckoX will decide.')); show(false) })}>{t('জমা দিন', 'Send')}</button>}><Text many first label={t('কেন ভুল মনে করেন, প্রমাণ কী আছে', 'Why it is wrong, and what proves it')} value={text} set={write} max={500} /></Window>}
  </div>
}
function Report({ close }: { close: () => void }) {
  const [f, set] = useState({ number: '', gd_no: '', gd_on: today(), note: '' }), [gd, shoot] = useState<Blob | null>(null), { busy, run } = useBusy(), bad = wrong(f.number)
  const save = () => run(async () => { const id = uuid(); await addPhoto('report', id, 'gd', gd!); await sync(); await act('report.send', { uuid: id, number: clean(f.number), gd_no: f.gd_no, gd_on: f.gd_on, note: f.note || null }); done(null, t('রিপোর্ট জমা হয়েছে। যাচাইয়ের পর সব দোকান সতর্কতা পাবে।', 'Received. After a check every shop is warned.')); close() })
  return <Window title={t('চুরি যাওয়া ফোনের রিপোর্ট', 'Report a stolen phone')} close={close} foot={<button className="b go" disabled={busy || !!bad || !f.number || !f.gd_no.trim() || !gd} onClick={save}>{t('জমা দিন', 'Send')}</button>}>
    <Text code first label="IMEI" mode="numeric" value={f.number} set={(number) => set({ ...f, number })} wrong={!!bad} hint={bad} max={22} /><div className="grid2"><Text label={t('GD নম্বর', 'GD number')} value={f.gd_no} set={(gd_no) => set({ ...f, gd_no })} max={80} /><Text type="date" label={t('GD-র তারিখ', 'Day of the GD')} value={f.gd_on} set={(gd_on) => set({ ...f, gd_on })} /></div>
    <div className="f"><span>{t('GD-র কপি', 'Copy of the GD')}</span><div className="shots">{gd ? <Shot label="GD" value={gd} set={shoot} /> : <><Shot label={t('ছবি তুলুন', 'Take a picture')} set={shoot} /><Gallery set={shoot} label={t('গ্যালারি', 'Gallery')} /></>}</div></div><Text label={t('নোট (ঐচ্ছিক)', 'Note (optional)')} value={f.note} set={(note) => set({ ...f, note })} max={300} />
    <p className="soft small">{t('অন্য দোকান শুধু IMEI, তারিখ আর রিপোর্ট আছে কি না দেখবে। আপনার নাম বা GD-র কপি কেউ দেখবে না।', 'Other shops see only the number, the day and that there is a report. Nobody sees your name or the copy.')}</p>
  </Window>
}

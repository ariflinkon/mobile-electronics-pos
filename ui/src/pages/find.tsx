import { useEffect, useState } from 'react'
import { get } from '../lib/api'
import { go } from '../lib/go'
import { banned, isPhone, neir, numbers, priceOf, said, saleOf, search, STATUS, stockOf, title, warranties } from '../lib/goods'
import { spaced, valid } from '../lib/imei'
import type { Row } from '../lib/keep'
import { act, all, boot, by, is, may, merge, one, setting, uuid } from '../lib/shop'
import { d, date, plain, t, taka } from '../lib/words'
import { NeirCheck, NumbersForm, ProductForm, reported, TagPick, cleaned, wrong, ProductPick } from '../ui/forms'
import { I } from '../ui/icons'
import { Ask, Battery, Bones, Code, done, Life, Mark, Money, None, Oops, Page, Pick, Say, Sticker, Text, Tick, useAsk, useBusy, Window, accounts } from '../ui/parts'
import { Fact, Files } from '../ui/photos'
import { ClaimForm } from './claims'
import { Ban, Grade } from './used'

// ---------------------------------------------------------------- a number this shop does not have

export function Scanned({ code }: { code: string }) {
  const ban = banned(code), good = valid(code), [on, warn] = useState<string | null>(null), [put, show] = useState(false)
  useEffect(() => { if (good) void reported(code).then(warn) }, [code])
  const digits = plain(code).replace(/\D/g, ''), people = digits.length >= 6 && digits.length <= 13 ? all('parties').filter((p) => p.phone?.includes(digits.replace(/^88/, ''))) : [], goods = !good ? search(code) : [], names = !good && code.length > 1 ? all('parties').filter((p) => p.name.toLowerCase().includes(code.toLowerCase())).slice(0, 8) : [], who = [...new Set([...people, ...names])]
  const sales = who.flatMap((p) => by('sales', 'party', p.id)).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 20)
  const looks = /^\d{14,16}$/.test(code)
  return <Page slender title={good || looks || ban ? t('স্ক্যানের ফল', 'Scanned') : t('খোঁজার ফল', 'Found')}>
    {(good || looks || ban) && <div className="sheet pad stack tight"><p className="small soft">{good ? 'IMEI' : t('নম্বর', 'Number')}</p><p className="big"><Code of={code} /></p></div>}
    {(ban || on) && <Say tone="bad" icon="ban"><p className="strong">{ban ? t('ব্ল্যাকলিস্টে আছে। কিনবেন না, বেচবেন না।', 'On the blacklist. Do not buy or sell it.') : t('অন্য দোকান এই ফোন চুরির রিপোর্ট করেছে।', 'Another shop reported this phone stolen.')}</p><p>{ban ? ban.reason : `${t('রিপোর্টের তারিখ', 'Reported on')} ${date(on)}`}</p></Say>}
    {looks && !good && !ban && <Say tone="bad"><p className="strong">{t('IMEI ভুল', 'Wrong IMEI')}</p><p>{t('শেষ অঙ্ক মিলছে না। আবার স্ক্যান করুন বা বক্সের সাথে মিলিয়ে লিখুন।', 'The last digit does not fit. Scan again, or compare it with the box.')}</p></Say>}
    {good && !ban && <><p>{t('এই IMEI আপনার দোকানে নেই।', 'This number is not in your shop.')}</p>{may('stock') && <button className="b go wide" onClick={() => go(`/stock/in?imei=${code}`)}><I of="plus" />{t('স্টকে তুলুন', 'Take into stock')}</button>}{!is('technician') && <button className="b wide" onClick={() => go(`/used/new?imei=${code}`)}><I of="used" />{t('পুরোনো ফোন হিসেবে কিনুন', 'Buy as a used phone')}</button>}<button className="b wide" onClick={() => go(`/repairs/new?imei=${code}`)}><I of="wrench" />{t('মেরামতে নিন', 'Take in for repair')}</button><button className="b wide no" onClick={() => show(true)}><I of="ban" />{t('ব্ল্যাকলিস্টে রাখুন', 'Put on the blacklist')}</button></>}
    {goods.length > 0 && <section className="stack tight"><h2>{t('পণ্য', 'Goods')}</h2><div className="sheet list">{goods.slice(0, 20).map((p) => <button key={p.id} onClick={() => go(`/p/${p.id}`)}><span className="grow strong">{title(p)}</span><span className="soft small num">{d(stockOf(p.id))} {t('টি আছে', 'in stock')}</span><span className="num">{taka(p.price)}</span></button>)}</div></section>}
    {who.length > 0 && <section className="stack tight"><h2>{t('কাস্টমার ও ডিলার', 'People')}</h2><div className="sheet list">{who.map((p) => <button key={p.id} onClick={() => go(`/people/${p.id}`)}><span className="grow"><span className="strong">{p.name}</span><br /><span className="soft small num">{p.phone}</span></span>{p.due > 0 && <Mark tone="warn">{t('বাকি', 'Due')} {taka(p.due)}</Mark>}</button>)}</div></section>}
    {sales.length > 0 && <section className="stack tight"><h2>{t('মেমো ও ওয়ারেন্টি', 'Memos and warranties')}</h2><div className="sheet list">{sales.map((s) => <button key={s.id} onClick={() => go(`/sales/${s.id}`)}><span className="grow">{by('sale_items', 'sale', s.id).map((i) => i.name).join(', ')}<br /><span className="soft small">{date(s.at)}, {s.no}</span></span><I of="next" /></button>)}</div></section>}
    {!good && !looks && !ban && !goods.length && !who.length && <div className="sheet"><None icon="search" action={may('stock') ? <button className="b" onClick={() => go('/stock/in')}>{t('স্টকে মাল তুলুন', 'Take in stock')}</button> : undefined}>{t(`"${code}" দিয়ে কিছু পাওয়া যায়নি। IMEI, ফোন নম্বর, মেমো নম্বর বা পণ্যের নাম দিন।`, `Nothing found for "${code}". Try an IMEI, a phone number, a memo number or a name.`)}</None></div>}
    {put && <Ban number={code} close={() => show(false)} />}
  </Page>
}

// ---------------------------------------------------------------- one piece

export function Unit({ id }: { id: string }) {
  const u = one('units', id), { error, again } = useAsk(async () => { const a = await get(`unit/${id}`); await merge(a.tables); return a }, [id])
  if (!u) return <Page title={t('ফোন', 'Piece')}>{error ? <Oops error={error} again={again} /> : <Bones />}</Page>
  return <Page slender title={title(one('products', u.product))}><Piece u={u} /></Page>
}
type Open = '' | 'neir' | 'claim' | 'edit' | 'cost' | 'restock' | 'dereg' | 'ban' | 'more'
export function Piece({ u }: { u: Row }) {
  const p = one('products', u.product), [open, show] = useState<Open>(''), [on, warn] = useState<string | null>(null), sale = saleOf(u), party = one('parties', sale?.party), cards = warranties(u), phone = isPhone(p), ban = numbers(u).map(banned).find(Boolean), claim = by('claims', 'unit', u.id).find((c) => c.state !== 'returned')
  useEffect(() => { warn(null); if (phone && u.imei1 && u.status !== 'sold') void reported(u.imei1).then(warn) }, [u.id])
  const life: string[] = []; for (let x: Row | undefined = u; x && !life.includes(x.id); x = one('units', x.previous)) life.push(x.id)
  const events = life.flatMap((x) => by('unit_events', 'unit', x)), sell = !is('technician') && !ban
  const main = u.status === 'in_stock' && sell ? <button className="b go wide" style={{ minHeight: 56 }} onClick={() => go(`/sell?unit=${u.id}`)}><I of="sell" />{t('বিক্রি করুন', 'Sell')} <span className="num">{taka(priceOf(u, p))}</span></button>
    : u.status === 'sold' ? <div className="stack tight"><button className="b go wide" style={{ minHeight: 56 }} onClick={() => show('claim')}><I of="shield" />{t('ওয়ারেন্টি ক্লেইম নিন', 'Take a warranty claim')}</button>{sale && may('returns') && <button className="b wide" onClick={() => go(`/sales/${sale.id}?do=return`)}><I of="back" />{t('ফেরত বা বদল', 'Return or replace')}</button>}</div>
      : u.status === 'claim' && claim ? <button className="b go wide" onClick={() => go(`/claims/${claim.id}`)}><I of="shield" />{t('ক্লেইম দেখুন', 'Open the claim')}</button>
        : u.status === 'returned' && may('stock') ? <button className="b go wide" onClick={() => show('restock')}><I of="stock" />{t('আবার স্টকে তুলুন', 'Put back into stock')}</button> : null
  return <>
    {(ban || u.status === 'blacklisted') && <Say tone="bad" icon="ban"><p className="strong">{t('ব্ল্যাকলিস্টে আছে, বিক্রি বন্ধ', 'On the blacklist, not for sale')}</p><p>{ban?.reason}</p></Say>}
    {on && <Say tone="bad" icon="ban"><p className="strong">{t('অন্য দোকান এই ফোন চুরির রিপোর্ট করেছে', 'Another shop reported this phone stolen')}</p><p>{date(on)}. <button className="strong" style={{ textDecoration: 'underline' }} onClick={() => go('/blacklist')}>{t('রিপোর্ট দেখুন', 'See the report')}</button></p></Say>}
    {u.missing_at && <Say tone="bad"><p className="strong">{t('স্টক মেলানোর সময় পাওয়া যায়নি', 'Missing at the last count')} ({date(u.missing_at)})</p><button className="b low" onClick={() => void act('unit.found', { unit: u.id }).then((r) => done(r, t('পাওয়া গেছে লেখা হয়েছে।', 'Marked as found.')))}>{t('পাওয়া গেছে', 'Found')}</button></Say>}
    <Sticker unit={u}><span className="end"><Mark tone={u.status === 'blacklisted' ? 'bad' : ''} icon={u.status === 'blacklisted' ? 'ban' : u.status === 'in_stock' ? 'stock' : undefined}>{said(STATUS, u.status)}</Mark></span></Sticker>
    {main}
    {phone && u.status !== 'sold' && neir(u.neir).tone !== 'good' && <button className="b wide" onClick={() => show('neir')}><I of="shield" />{t('NEIR যাচাই করুন', 'Check with NEIR')}</button>}
    {cards.length > 0 && <section className="sheet pad stack"><h2>{t('ওয়ারেন্টি', 'Warranty')}</h2>{cards.map((w) => <Battery key={w.id} card={w} />)}</section>}
    {sale && <section className="sheet list"><button onClick={() => go(`/sales/${sale.id}`)}><I of="file" /><span className="grow">{t('মেমো', 'Memo')} <span className="code">{sale.no}</span><br /><span className="soft small">{party ? `${party.name}, ${party.phone ?? ''}` : t('নাম লেখা নেই', 'No name')}, {date(sale.at)}</span></span><I of="next" /></button></section>}
    <section className="sheet pad stack tight"><h2>{t('ইতিহাস', 'History')}</h2>{events.length ? <Life events={events} /> : <p className="soft">{t('পুরোনো ইতিহাস দেখতে নেট লাগবে।', 'The older history needs the internet.')}</p>}</section>
    <section className="sheet pad stack"><dl className="facts"><Fact name={t('দাম', 'Price')}>{taka(priceOf(u, p))}</Fact>{u.cost !== undefined && <><Fact name={t('কেনা দাম', 'Cost')}>{taka(u.cost)}</Fact><Fact name={t('মেরামত ও পার্টস', 'Repair and parts')}>{u.extra_cost ? taka(u.extra_cost) : null}</Fact><Fact name={t('আসল কেনা দাম', 'Real cost')}>{u.extra_cost ? <strong>{taka(u.cost + u.extra_cost)}</strong> : null}</Fact></>}<Fact name={t('ডিলার', 'Dealer')}>{one('parties', u.dealer)?.name}</Fact><Fact name={t('স্টকে এসেছে', 'Came on')}>{date(u.came_on)}</Fact><Fact name={t('শাখা', 'Branch')}>{all('branches').length > 1 ? one('branches', u.branch)?.name : null}</Fact>{Object.entries(u.condition ?? {}).map(([k, v]) => <Fact key={k} name={k}>{String(v)}</Fact>)}<Fact name={t('NEIR নোট', 'NEIR note')}>{u.neir_note}</Fact><Fact name={t('নোট', 'Note')}>{u.note}</Fact></dl><Files subject="unit" of={u.id} add="photo" /></section>
    {setting('dereg') && phone && ['used', 'refurbished'].includes(u.tag) && <section className="sheet pad stack tight"><h2>{t('ডি-রেজিস্ট্রেশন', 'De-registration')}</h2><p className="soft">{t(`${d(boot.neir.dereg.length)}টির মধ্যে ${d(u.dereg?.done?.length ?? 0)}টি শেষ`, `${u.dereg?.done?.length ?? 0} of ${boot.neir.dereg.length} done`)}</p><button className="b" onClick={() => show('dereg')}>{t('চেকলিস্ট খুলুন', 'Open the list')}</button></section>}
    <div className="row wrap">{phone && <button className="b low" onClick={() => show('neir')}>NEIR</button>}{may('stock') && <button className="b low" onClick={() => show('edit')}><I of="edit" />{t('বদলান', 'Edit')}</button>}{may('stock') && u.status === 'in_stock' && <button className="b low" onClick={() => show('cost')}><I of="wrench" />{t('মেরামত খরচ', 'Repair cost')}</button>}{['in_stock'].includes(u.status) && !is('technician') && <button className="b low" onClick={() => show('claim')}><I of="shield" />{t('ডিলারের কাছে ক্লেইম', 'Claim')}</button>}{!ban && !is('technician') && <button className="b low no" onClick={() => show('ban')}><I of="ban" />{t('ব্ল্যাকলিস্ট', 'Blacklist')}</button>}</div>
    {open === 'neir' && <NeirCheck unit={u} close={() => show('')} />}{open === 'claim' && <ClaimForm unit={u} close={() => show('')} />}{open === 'edit' && <Edit u={u} close={() => show('')} />}{open === 'cost' && <Cost u={u} close={() => show('')} />}{open === 'restock' && <Restock u={u} close={() => show('')} />}{open === 'dereg' && <Dereg u={u} close={() => show('')} />}{open === 'ban' && <Ban number={numbers(u)[0]} close={() => show('')} />}
  </>
}
function Edit({ u, close }: { u: Row; close: () => void }) {
  const [n, setN] = useState({ imei1: u.imei1 ?? '', imei2: u.imei2 ?? '', serial: u.serial ?? '' }), [f, set] = useState({ tag: u.tag, grade: u.grade ?? '', price: u.price as number | null, note: u.note ?? '' }), { busy, run } = useBusy(), bad = wrong(n.imei1) || wrong(n.imei2)
  return <Window title={t('তথ্য বদলান', 'Edit')} close={close} foot={<button className="b go" disabled={busy || !!bad} onClick={() => run(async () => { done(await act('unit.save', { unit: u.id, ...cleaned(n), tag: f.tag, grade: f.grade || null, price: f.price, note: f.note || null }), t('সেভ হয়েছে।', 'Saved.')); close() })}>{t('সেভ করুন', 'Save')}</button>}><NumbersForm value={n} set={setN} phone={isPhone(one('products', u.product))} /><TagPick value={f.tag} set={(tag) => set({ ...f, tag })} /><Grade value={f.grade} set={(grade) => set({ ...f, grade })} /><Money label={t('এই পিসের দাম (আলাদা হলে)', 'Price of this piece (if its own)')} value={f.price} set={(price) => set({ ...f, price })} /><Text label={t('নোট', 'Note')} value={f.note} set={(note) => set({ ...f, note })} /></Window>
}
/** What was spent on a piece before it is sold belongs to its cost. */
function Cost({ u, close }: { u: Row; close: () => void }) {
  const [how, to] = useState<'money' | 'part'>('money'), [amount, set] = useState<number | null>(null), [account, use] = useState('cash'), [text, say] = useState(''), [product, pick] = useState(''), [qty, many] = useState('1'), { busy, run } = useBusy()
  return <Window title={t('মেরামত ও পার্টসের খরচ', 'Repair and parts')} close={close} foot={<button className="b go" disabled={busy || !text.trim() || (how === 'money' ? !amount : !product || !+qty)} onClick={() => run(async () => { done(await act('unit.cost', { unit: u.id, text: text.trim(), ...(how === 'money' ? { amount, account } : { product, qty: +qty }) }), t('খরচ যোগ হয়েছে।', 'Added.')); close() })}>{t('যোগ করুন', 'Add')}</button>}>
    <Pick value={how} set={to} from={[['money', t('টাকা খরচ', 'Money')], ['part', t('স্টকের পার্টস', 'Part from stock')]]} /><Text first label={t('কী কাজ', 'What for')} value={text} set={say} place={t('ডিসপ্লে বদল', 'New display')} max={200} />{how === 'money' ? <><Money label={t('কত টাকা', 'Amount')} value={amount} set={set} /><Pick label={t('কোথা থেকে', 'From')} value={account} set={use} from={accounts()} /></> : <><ProductPick label={t('পার্টস', 'Part')} value={product} set={pick} only={(x) => x.track === 'count'} start={{ category: 'part' }} /><Text label={t('কয়টি', 'How many')} mode="numeric" value={qty} set={(v) => /^\d{0,3}$/.test(v) && many(v)} /></>}</Window>
}
function Restock({ u, close }: { u: Row; close: () => void }) {
  const [tag, set] = useState('used'), [price, put] = useState<number | null>(u.price ?? one('products', u.product)?.price ?? null)
  return <Ask title={t('আবার স্টকে তোলা', 'Back into stock')} yes={t('স্টকে তুলুন', 'Put into stock')} close={close} go={async () => { const id = uuid(); done(await act('unit.restock', { unit: u.id, uuid: id, tag, price }), t('স্টকে উঠেছে, আগের ইতিহাস সাথে আছে।', 'In stock again, with its history.')); go(`/u/${id}`, true) }}><p className="code big">{spaced(numbers(u)[0] ?? '')}</p><TagPick value={tag} set={set} /><Money label={t('বিক্রির দাম', 'Price')} value={price} set={put} /></Ask>
}
function Dereg({ u, close }: { u: Row; close: () => void }) {
  const [on, set] = useState<string[]>(u.dereg?.done ?? [])
  return <Ask title={t('ডি-রেজিস্ট্রেশন চেকলিস্ট', 'De-registration')} yes={t('সেভ করুন', 'Save')} close={close} go={async () => done(await act('unit.dereg', { unit: u.id, done: on }), t('সেভ হয়েছে।', 'Saved.'))}><div>{boot.neir.dereg.map((k: string) => <Tick key={k} on={on.includes(k)} set={(v) => set(v ? [...on, k] : on.filter((x) => x !== k))}>{k}</Tick>)}</div></Ask>
}

// ---------------------------------------------------------------- one kind of goods

export function Product({ id }: { id: string }) {
  const p = one('products', id); return <Page slender title={title(p) || t('পণ্য', 'Goods')}>{p ? <Kind p={p} /> : <Bones />}</Page>
}
export function Kind({ p }: { p: Row }) {
  const [edit, show] = useState(false), [fix, open] = useState(false), pieces = by('units', 'product', p.id).filter((u) => ['in_stock', 'transfer', 'claim'].includes(u.status)), n = stockOf(p.id), shops = all('branches').filter((b) => b.is_active)
  const fits = p.track === 'serial' ? all('products').filter((x) => x.is_active && (x.fits ?? []).some((f: string) => `${p.brand} ${p.model}`.toLowerCase().includes(f.toLowerCase()))) : []
  return <>
    <div className="sheet pad stack"><div className="bar"><div className="grow"><p className="big num">{taka(p.price)}</p>{p.min_price != null && <p className="soft">{t('সর্বনিম্ন', 'Lowest')} {taka(p.min_price)}</p>}</div><Mark tone={n === 0 ? 'bad' : p.low_at != null && n <= p.low_at ? 'warn' : ''} icon="stock">{n === 0 ? t('স্টকে নেই', 'Out of stock') : t(`${d(n)}টি আছে`, `${n} in stock`)}</Mark></div>
      <div className="row wrap">{n > 0 && p.track === 'count' && !is('technician') && <button className="b go" onClick={() => go(`/sell?product=${p.id}`)}><I of="sell" />{t('বিক্রি', 'Sell')}</button>}{may('stock') && <button className="b" onClick={() => go(`/stock/in?product=${p.id}`)}><I of="plus" />{t('স্টকে তুলুন', 'Take in')}</button>}{may('stock') && <button className="b" onClick={() => show(true)}><I of="edit" />{t('বদলান', 'Edit')}</button>}{may('stock') && p.track === 'count' && <button className="b" onClick={() => open(true)}>{t('সংখ্যা ঠিক করুন', 'Correct the count')}</button>}</div>
      <dl className="facts">{p.avg_cost !== undefined && p.track === 'count' && <Fact name={t('গড় কেনা দাম', 'Average cost')}>{taka(p.avg_cost)}</Fact>}<Fact name={t('বারকোড', 'Barcode')}>{p.code && <Code of={p.code} />}</Fact><Fact name={t('যে মডেলে লাগে', 'Fits')}>{p.fits?.length ? p.fits.join(', ') : null}</Fact><Fact name={t('ওয়ারেন্টি', 'Warranty')}>{p.warranties?.length ? p.warranties.map((w: any) => `${w.name ?? ''} ${w.months ? t(`${d(w.months)} মাস`, `${w.months} months`) : t(`${d(w.days)} দিন`, `${w.days} days`)}`.trim()).join(', ') : null}</Fact>{shops.length > 1 && shops.map((b) => <Fact key={b.id} name={b.name}>{d(stockOf(p.id, b.id))}</Fact>)}</dl><Files subject="product" of={p.id} add={may('stock') ? 'photo' : undefined} /></div>
    {pieces.length > 0 && <section className="stack tight"><h2>{t('পিসগুলো', 'Pieces')}</h2><div className="sheet list">{pieces.map((u) => <button key={u.id} onClick={() => go(`/u/${u.id}`)}><span className="grow"><span className="code strong">{spaced(numbers(u)[0] ?? '')}</span><br /><span className="soft small">{date(u.came_on)}{shops.length > 1 && `, ${one('branches', u.branch)?.name}`}{u.status !== 'in_stock' && `, ${said(STATUS, u.status)}`}</span></span>{isPhone(p) && <Mark tone={neir(u.neir).tone}>{t(neir(u.neir).bn, neir(u.neir).en)}</Mark>}</button>)}</div></section>}
    {fits.length > 0 && <section className="stack tight"><h2>{t('এই মডেলে যা লাগে', 'Goes with this model')}</h2><div className="sheet list">{fits.map((x) => <button key={x.id} onClick={() => go(`/p/${x.id}`)}><span className="grow">{title(x)}</span><span className="soft num">{d(stockOf(x.id))} {t('টি', 'left')}</span></button>)}</div></section>}
    {edit && <ProductForm row={p} close={() => show(false)} />}{fix && <Fix p={p} close={() => open(false)} />}</>
}
function Fix({ p, close }: { p: Row; close: () => void }) {
  const n = stockOf(p.id), [v, set] = useState(String(n)), [why, say] = useState(''), { busy, run } = useBusy()
  return <Window title={t('সংখ্যা ঠিক করুন', 'Correct the count')} close={close} foot={<button className="b go" disabled={busy || v === '' || +v === n || !why.trim()} onClick={() => run(async () => { done(await act('stock.fix', { product: p.id, by: +v - n, reason: why.trim() }), t('ঠিক করা হয়েছে।', 'Corrected.')); close() })}>{t('সেভ করুন', 'Save')}</button>}><Text first label={t('আসলে কয়টি আছে', 'How many there really are')} hint={`${t('খাতায় আছে', 'In the books')} ${d(n)}`} mode="numeric" value={v} set={(x) => /^\d*$/.test(x) && set(x)} max={6} /><Text label={t('কেন কম-বেশি', 'Why')} value={why} set={say} max={200} place={t('নষ্ট হয়েছে, গোনায় ভুল', 'Broken, miscounted')} /></Window>
}

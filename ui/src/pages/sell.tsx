import { useEffect, useRef, useState } from 'react'
import { addCode, addProduct, addUnit, askPin, change, clear, drop, fix, missing, now, sell, sums, unverified, useBill, type Line as L } from '../lib/cart'
import { beep } from '../lib/device'
import { inStock, isPhone, numbers, priceOf, search, short, stockOf, title } from '../lib/goods'
import { go, usePath } from '../lib/go'
import { spaced } from '../lib/imei'
import type { Row } from '../lib/keep'
import { act, all, one, setting, uuid } from '../lib/shop'
import { nextNo } from '../lib/no'
import { d, date, plus, t, taka, today } from '../lib/words'
import { I } from '../ui/icons'
import { Field, done, Mark, Mic, Money, Neir, None, Page, Payments, Say, Text, Tick, toast, useBusy, useWide, Window } from '../ui/parts'
import { Line, NeirCheck, Who } from '../ui/forms'
import { scanMany } from '../ui/scan'
import { LoanForm } from './loans'
import { UsedForm } from './used'

/** Accessories that belong to the phones on the bill come first; that is what a customer asks for next. */
function useful(lines: L[]): Row[] {
  const models = lines.map((l) => one('products', l.product)).filter((p) => p && isPhone(p)).map((p) => short(p).toLowerCase())
  if (!models.length) return []
  return all('products').filter((p) => p.is_active && p.track === 'count' && (p.fits ?? []).some((f: string) => models.some((m) => m.includes(f.toLowerCase()))) && stockOf(p.id) > 0 && !lines.some((l) => l.product === p.id)).slice(0, 6)
}
const say = (no: string | null) => { if (no) { beep(false); toast(no, true) } else beep() }

function Finder({ desk }: { desk?: boolean }) {
  const [text, type] = useState(''), [at, point] = useState(0), [open, show] = useState<Row | null>(null), box = useRef<HTMLInputElement>(null)
  const list = text.trim() ? search(text).slice(0, desk ? 40 : 8) : [], back = () => { type(''); point(0); box.current?.focus() }
  const add = (p: Row) => { if (p.track === 'serial') show(p); else { say(addProduct(p)); desk && back() } }
  const enter = () => { if (!text.trim()) return; const r = addCode(text); if (r.ok) { beep(); back() } else if (r.say) { say(r.say); back() } else if (list[at]) add(list[at]); else { say(t('এই নম্বর বা নামে কিছু নেই।', 'Nothing with this number or name.')); box.current?.select() } }
  const camera = () => scanMany(t('বিলে যোগ করুন', 'Add to the bill'), (c) => { const r = addCode(c); return { text: c, bad: r.ok ? undefined : r.say ?? t('স্টকে নেই', 'Not in stock') } })
  useEffect(() => { if (!desk) return; box.current?.focus(); const k = (e: KeyboardEvent) => { if (e.key === 'F2') { e.preventDefault(); box.current?.focus() } }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k) }, [desk])
  return <><form className="find" role="search" onSubmit={(e) => { e.preventDefault(); enter() }}>
    <input ref={box} value={text} onChange={(e) => { type(e.target.value); point(0) }} onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); point(Math.min(at + 1, list.length - 1)) } if (e.key === 'ArrowUp') { e.preventDefault(); point(Math.max(0, at - 1)) } }} placeholder={t('IMEI, বারকোড বা নাম', 'IMEI, barcode or name')} aria-label={t('পণ্য খুঁজুন', 'Find goods')} autoComplete="off" enterKeyHint="search" />
    <Mic got={type} /><button type="button" className="go" onClick={camera} aria-label={t('স্ক্যান করুন', 'Scan')}><I of="scan" /></button></form>
    {list.length > 0 && (desk ? <div className="goods">{list.map((p, i) => <button key={p.id} disabled={!stockOf(p.id)} onClick={() => add(p)} style={i === at ? { outline: '2px solid var(--main)', outlineOffset: -2 } : undefined}><span className="strong">{title(p)}</span><span className="row"><span className="num">{taka(p.price)}</span><span className="soft small end num">{d(stockOf(p.id))} {t('টি', 'left')}</span></span></button>)}</div>
      : <div className="sheet list">{list.map((p) => <button key={p.id} disabled={!stockOf(p.id)} onClick={() => { add(p); if (p.track !== 'serial') type('') }}><span className="grow"><span className="strong">{title(p)}</span><br /><span className="soft small">{d(stockOf(p.id))} {t('টি আছে', 'in stock')}</span></span><span className="num">{taka(p.price)}</span><I of={p.track === 'serial' ? 'next' : 'plus'} /></button>)}</div>)}
    {open && <Pieces product={open} close={() => { show(null); type(''); desk && setTimeout(back) }} />}</>
}
/** The pieces of one model that can be sold, oldest first, so the stock turns over. */
function Pieces({ product, close }: { product: Row; close: () => void }) {
  const list = inStock().filter((u) => u.product === product.id && !u.missing_at).sort((a, b) => (a.came_on < b.came_on ? -1 : 1))
  return <Window title={title(product)} close={close}>{list.length ? <div className="sheet list">{list.map((u) => <button key={u.id} onClick={() => { say(addUnit(u)); close() }}><span className="grow"><span className="code strong">{spaced(numbers(u)[0] ?? '')}</span><br /><span className="soft small">{t('এসেছে', 'Came')} {date(u.came_on)}</span></span>{isPhone(product) && <Neir of={u.neir} />}<span className="num">{taka(priceOf(u, product))}</span></button>)}</div> : <None icon="stock">{t('এই মডেলের কোনো পিস স্টকে নেই।', 'No piece of this model is in stock.')}</None>}</Window>
}

function Lines() {
  const b = useBill(), [check, ask] = useState<Row | null>(null)
  if (!b.lines.length) return <div className="sheet"><None icon="sell">{t('বিল ফাঁকা। IMEI বা বারকোড স্ক্যান করুন, নয়তো নাম লিখে খুঁজুন।', 'The bill is empty. Scan a number or a barcode, or search by name.')}</None></div>
  return <><ul className="sheet list">{b.lines.map((l) => {
    const p = one('products', l.product), u = one('units', l.unit), low = !l.gift && p?.min_price && l.price < p.min_price
    return <li key={l.key} style={{ flexWrap: 'wrap' }}><div className="grow" style={{ flexBasis: 120 }}><p className="strong">{title(p)}</p>{u && <p className="code small">{numbers(u).map((n) => <span key={n} className="nb">{spaced(n)} </span>)}</p>}{u && isPhone(p) && <button onClick={() => ask(u)}><Neir of={u.neir} /></button>}{low && <p className="small warnt strong">{t('সর্বনিম্ন', 'Lowest')} {taka(p.min_price)}</p>}</div>
      {!u && <span className="row" style={{ gap: 0 }}><button className="b bare square" aria-label={t('কমান', 'Less')} onClick={() => (l.qty > 1 ? fix(l.key, { qty: l.qty - 1 }) : drop(l.key))}><I of="minus" /></button><span className="num strong" style={{ minWidth: '1.6em', textAlign: 'center' }}>{d(l.qty)}</span><button className="b bare square" aria-label={t('বাড়ান', 'More')} onClick={() => (l.qty < stockOf(l.product) ? fix(l.key, { qty: l.qty + 1 }) : say(t('স্টকে আর নেই।', 'No more in stock.')))}><I of="plus" /></button></span>}
      <span style={{ width: 128 }}>{l.gift ? <Mark tone="" icon="gift">{t('ফ্রি', 'Free')}</Mark> : <Money bare label={t('দর', 'Price')} value={l.price} set={(v) => fix(l.key, { price: v ?? 0 })} />}</span>
      {!u && <button className="b bare square" aria-pressed={l.gift} aria-label={t('ফ্রি গিফট', 'Free gift')} title={t('ফ্রি গিফট', 'Free gift')} onClick={() => fix(l.key, { gift: !l.gift, price: l.gift ? p?.price ?? 0 : l.price })}><I of="gift" /></button>}
      <button className="b bare square" aria-label={t('বাদ দিন', 'Remove')} onClick={() => drop(l.key)}><I of="x" /></button></li>
  })}</ul>{check && <NeirCheck unit={check} close={() => ask(null)} />}</>
}
function Useful() { const b = useBill(), list = useful(b.lines); return list.length ? <div className="stack tight"><h3>{t('এই ফোনে লাগে', 'Goes with this phone')}</h3><div className="pick">{list.map((p) => <button key={p.id} onClick={() => say(addProduct(p))}><I of="plus" />{title(p)}<span className="soft num">{taka(p.price)}</span></button>)}</div></div> : null }

function Extras() {
  const b = useBill(), [open, show] = useState<'' | 'exchange' | 'loan' | 'delivery'>(''), s = sums(b)
  const row = (k: 'exchange' | 'loan' | 'delivery', icon: string, name: string, on: string | null) => <li key={k}><I of={icon} /><span className="grow">{name}{on && <><br /><span className="strong">{on}</span></>}</span>{on && <button className="b bare low" onClick={() => change({ [k]: null, ...(k === 'loan' ? { payments: null } : {}) } as any)}>{t('বাদ', 'Remove')}</button>}<button className="b low" onClick={() => show(k)} disabled={k === 'loan' && (!b.lines.length)}>{on ? t('বদলান', 'Change') : t('যোগ', 'Add')}</button></li>
  return <><ul className="sheet list">
    {row('exchange', 'used', t('পুরোনো ফোন বদল', 'Exchange'), b.exchange ? `${title(one('products', b.exchange.data.product))}, - ${taka(b.exchange.data.price)}` : null)}
    {row('loan', 'cal', t('কিস্তিতে বিক্রি', 'Instalments'), b.loan ? `${d(b.loan.data.count)} ${t('কিস্তি', 'instalments')}, ${t('প্রথমটি', 'first')} ${date(b.loan.data.first_on)}` : null)}
    {row('delivery', 'truck', t('ডেলিভারি ও ইনস্টলেশন', 'Delivery and installation'), b.delivery ? [date(b.delivery.on), b.delivery.install_on && `${t('ইনস্টল', 'install')} ${date(b.delivery.install_on)}`].filter(Boolean).join(', ') : null)}
  </ul>
    {open === 'exchange' && <UsedForm inside start={b.exchange} close={(x) => { show(''); if (x) change({ exchange: x }) }} />}
    {open === 'loan' && <LoanForm total={s.total} start={b.loan} paid={b.loan ? s.paid : 0} who={b.who} close={(x) => { show(''); if (x) change({ loan: x.loan, payments: x.payments, who: x.who }) }} />}
    {open === 'delivery' && <DeliveryForm start={b.delivery ?? { on: today(), address: b.who.address }} save={async (x) => { change({ delivery: x }) }} close={() => show('')} />}</>
}
export function DeliveryForm({ start, save, close }: { start: any; save: (x: any) => Promise<void>; close: () => void }) {
  const [f, set] = useState({ on: start.on ?? '', address: start.address ?? '', install_on: start.install_on ?? '' }), { busy, run } = useBusy()
  return <Window title={t('ডেলিভারি ও ইনস্টলেশন', 'Delivery and installation')} close={close} foot={<button className="b go" disabled={busy || !f.on} onClick={() => run(async () => { await save({ on: f.on, address: f.address || null, install_on: f.install_on || null, state: start.state ?? 'waiting' }); close() })}>{t('ঠিক আছে', 'Save')}</button>}><Text type="date" label={t('ডেলিভারির তারিখ', 'Delivery on')} value={f.on} set={(on) => set({ ...f, on })} /><Text type="date" label={t('ইনস্টলেশনের তারিখ (লাগলে)', 'Installation on (if needed)')} value={f.install_on} set={(install_on) => set({ ...f, install_on })} /><Text label={t('ঠিকানা', 'Address')} value={f.address} set={(address) => set({ ...f, address })} max={300} /></Window>
}

function Sums() {
  const b = useBill(), s = sums(b)
  return <div className="sums"><Line name={t('মোট', 'Subtotal')}>{taka(s.subtotal)}</Line><div style={{ alignItems: 'center' }}><span>{t('ছাড়', 'Discount')}</span><span style={{ width: 130 }}><Money bare label={t('ছাড়', 'Discount')} value={b.discount} set={(discount) => change({ discount })} /></span></div>{s.vat > 0 && <Line name={`${t('ভ্যাট', 'VAT')} ${d(setting('vat_rate'))}%`}>{taka(s.vat)}</Line>}{s.exchange > 0 && <Line name={t('পুরোনো ফোন বাবদ', 'Old phone')}>- {taka(s.exchange)}</Line>}<Line strong name={t('দিতে হবে', 'To pay')}>{taka(s.total)}</Line></div>
}
function Agree() { const b = useBill(), late = unverified(b); if (!late.length) return null; return <Say tone={setting('neir_block') ? 'bad' : 'warn'} icon="warn"><p className="strong">{t(`${d(late.length)}টি ফোনের NEIR যাচাই বাকি`, `${late.length} phone(s) not checked with NEIR`)}</p>{setting('neir_block') ? <p>{t('মালিক যাচাই ছাড়া বিক্রি বন্ধ রেখেছেন। ওপরে স্ট্যাটাসে চেপে যাচাই করুন।', 'The owner does not allow it. Tap the status above to check.')}</p> : <Tick on={b.agreed} set={(agreed) => change({ agreed })}>{t('ক্রেতা স্ট্যাটাস জেনে ফোনটি নিচ্ছেন', 'The buyer knows the status and agrees')}</Tick>}</Say> }

function useClose() {
  const { busy, run } = useBusy(), [pin, ask] = useState<string | null>(null)
  const close = (p?: string) => run(async () => { const no = missing(); if (no) throw new Error(no); if (askPin() && !p) return ask(''); try { const { id, result } = await sell(p); done(result, t('বিক্রি হয়েছে।', 'Sold.')); ask(null); go(`/sales/${id}?new=1`) } catch (e: any) { if (e.code === 'BELOW_MIN' && !p) ask(''); else throw e } })
  const window = pin !== null && <Window title={t('মালিকের পিন', 'PIN of the owner')} close={() => ask(null)} foot={<button className="b go" disabled={busy || pin.length < 4} onClick={() => close(pin)}>{t('অনুমতি দিন', 'Allow')}</button>}><p>{t('সর্বনিম্ন দামের নিচে বিক্রি হচ্ছে। মালিক পিন দিলে বিক্রি হবে।', 'This is below the lowest price. The owner can allow it with a PIN.')}</p><Field label={t('পিন', 'PIN')}><input className="in code" data-first type="password" inputMode="numeric" maxLength={6} value={pin} autoComplete="off" onChange={(e) => ask(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => e.key === 'Enter' && pin.length >= 4 && close(pin)} /></Field></Window>
  return { busy, close, window }
}
export function saveQuote(name: string, phone: string, until: string) {
  const b = now(), s = sums(b), id = uuid()
  return act('quote.save', { uuid: id, no: nextNo('quotes'), name: name || null, phone: phone || null, items: b.lines.map((l) => ({ product: l.product, name: title(one('products', l.product)), qty: l.qty, price: l.gift ? 0 : l.price })), discount: s.discount, until: until || null, note: b.note || null }).then((r) => { done(r, t('কোটেশন তৈরি হয়েছে।', 'Quotation saved.')); clear(); go(`/quotes/${id}`) })
}
function QuoteForm({ close }: { close: () => void }) { const b = useBill(), [f, set] = useState({ name: b.who.name, phone: b.who.phone, until: plus(today(), 7) }), { busy, run } = useBusy(); return <Window title={t('কোটেশন', 'Quotation')} close={close} foot={<button className="b go" disabled={busy} onClick={() => run(async () => { await saveQuote(f.name, f.phone, f.until); close() })}>{t('কোটেশন বানান', 'Make the quotation')}</button>}><Text label={t('নাম', 'Name')} value={f.name} set={(name) => set({ ...f, name })} first /><Text label={t('মোবাইল নম্বর', 'Phone')} mode="tel" value={f.phone} set={(phone) => set({ ...f, phone })} /><Text type="date" label={t('দাম কত তারিখ পর্যন্ত', 'Valid until')} value={f.until} set={(until) => set({ ...f, until })} /></Window> }

export default function Sell() {
  const b = useBill(), s = sums(b), wide = useWide(), { query } = usePath(), { busy, close, window: pin } = useClose(), [quote, show] = useState(false), shut = useRef(close); shut.current = close
  useEffect(() => { const u = one('units', query.get('unit')), p = one('products', query.get('product')), q = one('quotes', query.get('quote')); if (u) say(addUnit(u)); if (p) say(addProduct(p)); if (q) { clear(); change({ quote: q.id, discount: q.discount || null, note: q.note ?? '', who: { name: q.name ?? '', phone: q.phone ?? '', address: '' }, lines: q.items.filter((i: any) => one('products', i.product)?.track === 'count').map((i: any) => ({ key: uuid(), product: i.product, qty: i.qty, price: i.price, gift: false })) }) } if (u || p || q) go(`/sell${q ? `?from=${q.id}` : ''}`, true) }, [])
  useEffect(() => { if (!wide) return; const k = (e: KeyboardEvent) => { if (e.key === 'F9' || (e.key === 'Enter' && e.ctrlKey)) { e.preventDefault(); void shut.current() } if (e.key === 'F4') { e.preventDefault(); document.querySelector<HTMLInputElement>('.till aside input')?.focus() } if (e.key === 'F8') { e.preventDefault(); document.querySelector<HTMLInputElement>('.till .pay input')?.focus() } }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k) }, [wide])
  // From a quotation: phones have to be chosen piece by piece, for the price that was promised.
  const from = one('quotes', b.quote), wait = (from?.items ?? []).filter((i: any) => one('products', i.product)?.track === 'serial' && b.lines.filter((l) => l.product === i.product).length < i.qty)
  const [piece, choose] = useState<Row | null>(null), promised = (i: any) => i.price
  useEffect(() => { if (from) for (const l of b.lines) { const i = from.items.find((x: any) => x.product === l.product); if (i && l.unit && !seen.current.has(l.key)) { seen.current.add(l.key); if (l.price !== promised(i)) fix(l.key, { price: promised(i) }) } } }, [b.lines]); const seen = useRef(new Set<string>())
  const waiting = wait.length > 0 && <Say icon="scan"><p className="strong">{t('কোটেশনের ফোন বাছুন', 'Choose the pieces of the quotation')}</p><div className="pick">{wait.map((i: any) => <button key={i.product} onClick={() => choose(one('products', i.product)!)}>{i.name}</button>)}</div></Say>
  const pay = <div className="pay stack tight"><h3>{t('টাকা', 'Payment')}</h3><Payments value={s.payments} set={(payments) => change({ payments })} total={s.total} due={b.loan ? t('কিস্তিতে', 'In instalments') : undefined} /></div>
  const button = <button className="b go wide" style={{ minHeight: 56, fontSize: '1.0625rem' }} disabled={busy || !b.lines.length} onClick={() => close()}><I of="check" />{t('বিক্রি শেষ করুন', 'Finish the sale')} {b.lines.length > 0 && <span className="num">{taka(s.total)}</span>}{wide && <kbd>F9</kbd>}</button>
  const note = <Text label={t('মেমোতে নোট (ঐচ্ছিক)', 'Note on the memo (optional)')} value={b.note} set={(x) => change({ note: x })} max={300} />
  const tools = b.lines.length > 0 && <div className="row wrap"><button className="b low" onClick={() => show(true)}><I of="file" />{t('কোটেশন বানান', 'Make a quotation')}</button><button className="b low bare" onClick={clear}>{t('বিল খালি করুন', 'Empty the bill')}</button></div>
  const windows = <>{pin}{quote && <QuoteForm close={() => show(false)} />}{piece && <Pieces product={piece} close={() => choose(null)} />}</>
  if (wide) return <div className="till"><section><Finder desk />{waiting}<Lines /><Useful /><Extras />{tools}<p className="soft small">{t('F2 পণ্য খোঁজা, F4 কাস্টমার, F8 টাকা, F9 বিক্রি শেষ', 'F2 goods, F4 customer, F8 payment, F9 finish')}</p></section><aside><div><h2>{t('বিল', 'Bill')}</h2><Who value={b.who} set={(who) => change({ who })} need={s.due > 0 || !!b.loan || !!b.exchange} /><Agree /><Sums />{pay}{note}</div><footer>{button}</footer></aside>{windows}</div>
  return <Page title={t('বিক্রি', 'Sale')} root action={<button className="b low" onClick={() => go('/sales')}>{t('মেমো', 'Memos')}</button>}><Finder />{waiting}<Lines /><Useful />{b.lines.length > 0 && <><div className="sheet pad"><Who value={b.who} set={(who) => change({ who })} need={s.due > 0 || !!b.loan || !!b.exchange} /></div><Agree /><div className="sheet pad stack"><Sums />{pay}</div><Extras />{note}{tools}<div className="stick">{button}</div></>}{windows}</Page>
}

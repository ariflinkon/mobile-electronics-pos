import { useState } from 'react'
import { go } from '../lib/go'
import { inStock, next, pending, stockOf, stuckDays } from '../lib/goods'
import { look } from '../lib/look'
import { all, boot, branch, by, is, may, one, setting, state } from '../lib/shop'
import { todays } from '../lib/tell'
import { ago, between, d, date, dayOf, t, taka, time, today } from '../lib/words'
import { I } from '../ui/icons'
import { Mark, Mic, None, Page, Say, useWide } from '../ui/parts'
import { scan } from '../ui/scan'

/** The big bar: one scan, and the shop knows what to do with it. */
export function Find() {
  const [text, type] = useState('')
  const camera = async () => { const c = await scan(t('IMEI, বারকোড বা মেমোর QR', 'IMEI, barcode or QR of a memo')); if (c) void look(c[0]) }
  return <form className="find" role="search" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { void look(text); type('') } }}><input value={text} onChange={(e) => type(e.target.value)} placeholder={t('IMEI, ফোন নম্বর, মেমো বা নাম', 'IMEI, phone, memo or name')} aria-label={t('খুঁজুন', 'Search')} enterKeyHint="search" autoComplete="off" /><Mic got={(x) => void look(x)} /><button type="button" className="go" aria-label={t('স্ক্যান করুন', 'Scan')} onClick={camera}><I of="scan" /></button></form>
}
export const low = () => all('products').filter((p) => p.is_active && p.low_at != null && stockOf(p.id) <= p.low_at)

interface Todo { n: number; text: string; to: string; tone: 'good' | 'warn' | 'bad'; word: string; money?: number }
/** What has to be done today, in the order that hurts most when it is forgotten. */
export function todos(): Todo[] {
  const list: Todo[] = [], add = (x: Todo) => x.n > 0 && list.push(x)
  if (is('owner', 'manager')) add({ n: all('conflicts').filter((c) => c.state === 'open').length, text: t('অফলাইনের সংঘর্ষ মেটাতে হবে', 'offline conflicts to settle'), to: '/conflicts', tone: 'bad', word: t('জরুরি', 'Urgent') })
  const due = by('loans', 'state', 'open').map((l) => next(l.id)).filter((i) => i && i.due_on <= today()), old = due.filter((i) => i!.due_on < today()).length
  add({ n: due.length, text: t('জনের কিস্তি আদায়', 'instalments to collect'), to: '/loans', tone: old ? 'bad' : 'warn', word: old ? t(`${d(old)} দেরি`, `${old} late`) : t('আজ', 'Today'), money: due.reduce((s, i) => s + i!.amount - i!.paid, 0) })
  const wait = pending().length; add({ n: wait, text: t('ফোনের NEIR যাচাই বাকি', 'phones to check with NEIR'), to: '/stock?show=neir', tone: 'warn', word: t('যাচাই বাকি', 'Not checked') })
  const ready = by('repairs', 'state', 'ready'); add({ n: ready.length, text: t('রিপেয়ার রেডি, কাস্টমারকে দিন', 'repairs ready to hand over'), to: '/repairs?show=ready', tone: 'good', word: t('রেডি', 'Ready') })
  const slow = all('repairs').filter((r) => ['in', 'working'].includes(r.state) && r.due_on && r.due_on <= today()); add({ n: slow.length, text: t('রিপেয়ার আজ দেওয়ার কথা', 'repairs promised for today'), to: '/repairs', tone: slow.some((r) => r.due_on < today()) ? 'bad' : 'warn', word: t('কাজ বাকি', 'Not done') })
  const stuck = all('claims').filter((c) => c.state !== 'returned' && stuckDays(c) >= (setting('claim_days') ?? 7)); add({ n: stuck.length, text: t('ক্লেইম আটকে আছে', 'claims stuck'), to: '/claims', tone: 'bad', word: t(`${d(Math.max(0, ...stuck.map(stuckDays)))} দিন`, `${Math.max(0, ...stuck.map(stuckDays))} days`) })
  const back = by('claims', 'state', 'ready'); add({ n: back.length, text: t('ক্লেইমের পণ্য কাস্টমারকে দিন', 'claimed goods to hand back'), to: '/claims', tone: 'good', word: t('রেডি', 'Ready') })
  const trucks = all('sales').filter((s) => s.delivery?.on && s.delivery.state !== 'installed' && !(s.delivery.state === 'delivered' && !s.delivery.install_on) && (s.delivery.state === 'delivered' ? s.delivery.install_on : s.delivery.on) <= today()); add({ n: trucks.length, text: t('ডেলিভারি বা ইনস্টলেশন', 'deliveries or installations'), to: '/deliveries', tone: 'warn', word: t('আজ', 'Today') })
  const road = all('transfers').filter((x) => x.state === 'transit' && x.to === branch()); add({ n: road.length, text: t('চালান অন্য শাখা থেকে আসছে', 'transfers on their way here'), to: '/transfers', tone: 'warn', word: t('পথে', 'In transit') })
  const few = low(); if (!is('technician')) add({ n: few.length, text: t('পণ্যের স্টক কম', 'goods running low'), to: '/stock?show=low', tone: few.some((p) => !stockOf(p.id)) ? 'bad' : 'warn', word: t('কম', 'Low') })
  return list
}
export function daySales(day = today()) { const list = all('sales').filter((s) => dayOf(s.at) === day && (!boot || is('owner') ? s.branch === branch() : true)); return { list, sum: list.reduce((s, x) => s + x.total - x.refunded, 0), profit: list.some((x) => x.profit !== undefined) ? list.reduce((s, x) => s + (x.profit ?? 0), 0) : null } }
export const cashNow = () => { const b = state.balances[branch()]; return b ? b.cash ?? 0 : null }

export default function Home() {
  const wide = useWide(), list = todos(), day = daySales(), cash = cashNow(), notes = todays().reduce((s, g) => s + g.notes.length, 0), ends = boot.package.ends_at ? between(today(), boot.package.ends_at) : null
  const work = <section className="stack tight"><h2>{t('আজ করতে হবে', 'To do today')}</h2>{list.length ? <div className="sheet list todo">{list.map((x) => <button key={x.text} onClick={() => go(x.to)}><span className="n num">{d(x.n)}</span><span className="grow">{x.text}{x.money ? <><br /><span className="soft num small">{taka(x.money)}</span></> : null}</span><Mark tone={x.tone}>{x.word}</Mark></button>)}</div> : <div className="sheet"><None icon="check">{t('আজকের জমে থাকা কোনো কাজ নেই।', 'Nothing is waiting today.')}</None></div>}</section>
  const say = <>{!boot.running && <Say tone="bad"><p className="strong">{boot.suspended ? t('অ্যাকাউন্ট সাময়িক বন্ধ। সাপোর্টে কথা বলুন।', 'The account is suspended. Please contact support.') : t('প্যাকেজের মেয়াদ শেষ। পুরোনো সব দেখা ও এক্সপোর্ট করা যাবে, নতুন এন্ট্রি বন্ধ।', 'The package has ended. You can see and export everything, but not add.')}</p>{!boot.suspended && is('owner') && <a className="b low" href={boot.package.url} target="_blank" rel="noopener" style={{ marginTop: 8 }}>{t('নবায়ন করুন', 'Renew')}</a>}</Say>}{boot.running && ends !== null && ends <= 7 && is('owner') && <Say tone="warn"><p>{boot.package.trial ? t('ফ্রি ট্রায়াল', 'The free trial') : t('প্যাকেজ', 'The package')} {ends <= 0 ? t('আজ শেষ', 'ends today') : t(`${d(ends)} দিন পর শেষ`, `ends in ${ends} days`)}। <a href={boot.package.url} target="_blank" rel="noopener">{t('প্যাকেজ দেখুন', 'See the packages')}</a></p></Say>}</>
  const start = all('products').length === 0 && may('stock') && <Say icon="stock"><p className="strong">{t('দোকান সাজানো শুরু করুন', 'Set up the shop')}</p><p>{t('আগে যা মাল আছে তা তুলুন। Excel ফাইল থাকলে একবারেই আনা যায়।', 'Take in the goods you have. An Excel file brings them in at once.')}</p><div className="row wrap" style={{ marginTop: 8 }}><button className="b go low" onClick={() => go('/stock/in?opening=1')}>{t('স্টক তুলুন', 'Take in stock')}</button><button className="b low" onClick={() => go('/import')}>{t('Excel থেকে আনুন', 'Import from Excel')}</button></div></Say>
  const money = !is('technician', 'collector') && <section className="sheet pad stack tight"><div className="row"><h2 className="grow">{t('আজকের বিক্রি', 'Sold today')}</h2><button className="b low" onClick={() => go('/sales')}>{t('সব মেমো', 'All memos')}</button></div><p className="big num" style={{ fontSize: '2rem' }}>{taka(day.sum)}</p><p className="soft">{t(`${d(day.list.length)}টি মেমো`, `${day.list.length} memos`)}{day.profit !== null && <>, {t('লাভ', 'profit')} <strong className="num">{taka(day.profit)}</strong></>}{cash !== null && <>, {t('হাতে নগদ', 'cash in hand')} <strong className="num">{taka(cash)}</strong></>}</p></section>
  const tell = notes > 0 && !is('technician') && <button className="b wide" onClick={() => go('/messages')}><I of="chat" />{t(`আজকের মেসেজ: ${d(notes)}টি`, `Messages for today: ${notes}`)}</button>
  if (!wide) return <Page title={boot.shop.name} root>{!is('collector') && <Find />}{say}{start}{is('collector') ? <button className="b go wide" onClick={() => go('/loans')}><I of="cal" />{t('আমার আদায়ের তালিকা', 'My list')}</button> : null}{work}{money}{tell}</Page>
  const last = [...all('sales')].filter((s) => s.branch === branch()).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 9)
  return <Page title={t('আজ', 'Today')} action={<>{tell && <div>{tell}</div>}{!is('technician', 'collector') && <button className="b go" onClick={() => go('/sell')}><I of="sell" />{t('নতুন বিক্রি', 'New sale')}</button>}</>}>{say}{start}<div className="cols"><div className="stack">{work}</div><div className="stack">{money}{last.length > 0 && <section className="stack tight"><h2>{t('শেষ কয়েকটি বিক্রি', 'Last sales')}</h2><div className="sheet list">{last.map((s) => <button key={s.id} onClick={() => go(`/sales/${s.id}`)}><span className="grow cut">{by('sale_items', 'sale', s.id).map((i) => i.name).join(', ')}<br /><span className="soft small">{one('parties', s.party)?.name ?? t('নগদ কাস্টমার', 'Walk-in')}, {dayOf(s.at) === today() ? time(s.at) : date(s.at)}</span></span><span className="num strong">{taka(s.total)}</span></button>)}</div></section>}{is('owner') && <Shops />}</div></div></Page>
}
/** All branches at a glance, for an owner who is somewhere else. It renews itself with the rest of the app. */
function Shops() {
  const list = all('branches').filter((b) => b.is_active)
  return <section className="stack tight"><h2>{t('শাখার অবস্থা এখন', 'The branches now')}</h2><div className="sheet tablebox"><table><thead><tr><th>{t('শাখা', 'Branch')}</th><th className="r">{t('আজ বিক্রি', 'Sold today')}</th><th className="r">{t('লাভ', 'Profit')}</th><th className="r">{t('নগদ', 'Cash')}</th><th className="r">{t('স্টকের পিস', 'Pieces')}</th></tr></thead><tbody>{list.map((b) => { const s = all('sales').filter((x) => x.branch === b.id && dayOf(x.at) === today()); return <tr key={b.id}><td>{b.name}</td><td className="r num">{taka(s.reduce((x, y) => x + y.total - y.refunded, 0))}</td><td className="r num">{taka(s.reduce((x, y) => x + (y.profit ?? 0), 0))}</td><td className="r num">{taka(state.balances[b.id]?.cash ?? 0)}</td><td className="r num">{d(inStock(b.id).length)}</td></tr> })}</tbody></table></div><p className="soft small">{t('শেষ হালনাগাদ', 'Last news')} {ago(state.synced)}</p></section>
}

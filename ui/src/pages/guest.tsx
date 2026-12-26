import { useEffect, useState } from 'react'
import { BASE, get, post } from '../lib/api'
import { CATEGORIES, said, TAGS } from '../lib/goods'
import { setLetters } from '../lib/letters'
import { date, d, speak, t, taka, time } from '../lib/words'
import { I } from '../ui/icons'
import { Battery, Bones, None, Oops, Say, useAsk, useBusy } from '../ui/parts'

/** What customers of a shop see behind a link: the warranty card, a repair, the price list. */
export function Guest({ kind, token }: { kind: 'w' | 'r' | 'c'; token: string }) {
  const { value: x, error, again } = useAsk<any>(async () => { const a = await get(`public/${kind}/${token}`); speak(a.look.language); await setLetters(a.look.body, a.look.heading, 'normal', a.brand.colours.main); document.title = `${a.shop.name}`; return a }, [])
  useEffect(() => speak('bn'), [])
  if (error) return <div className="guest"><Oops error={error} again={again} /></div>
  if (!x) return <div className="guest"><Bones /></div>
  return <main className="guest" style={kind === 'c' ? { maxWidth: 1000 } : undefined}><header>{x.shop.logo && <img src={x.shop.logo} alt="" />}<div className="grow"><h1>{x.shop.name}</h1><p className="soft">{x.shop.address}</p></div></header>{kind === 'w' ? <Card x={x} /> : kind === 'r' ? <Job x={x} token={token} /> : <Wares x={x} slug={token} />}
    {x.shop.phone && <a className="b wide" href={`tel:${x.shop.phone}`}><I of="phone" />{t('দোকানে কল করুন', 'Call the shop')} {x.shop.phone}</a>}<p className="soft small">{x.brand.name}</p></main>
}
function Card({ x }: { x: any }) {
  return <><div><h2>{t('ডিজিটাল ওয়ারেন্টি কার্ড', 'Warranty card')}</h2><p className="soft">{t('মেমো', 'Memo')} <span className="code">{x.no}</span>, {date(x.on, true)}</p></div>
    {x.items.map((i: any, n: number) => <section key={n} className="sheet pad stack"><div><h3>{i.name}</h3>{i.number && <p className="code soft">{i.number}</p>}</div>{i.warranties.length ? i.warranties.map((w: any, k: number) => <Battery key={k} card={{ id: '', kind: w.kind, name: w.name, starts_on: w.from, ends_on: w.to, void_reason: w.void ? 'x' : null }} />) : <p className="soft">{t('এই পণ্যে ওয়ারেন্টি নেই।', 'No warranty for this item.')}</p>}</section>)}
    {!x.items.length && <None icon="shield">{t('এই মেমোর পণ্য ফেরত নেওয়া হয়েছে।', 'The goods of this memo were returned.')}</None>}{x.terms && <section className="stack tight"><h3>{t('শর্ত', 'Terms')}</h3><p className="pre small">{x.terms}</p></section>}</>
}
const STATE: Record<string, [string, string]> = { in: ['দোকানে জমা হয়েছে', 'Handed in'], working: ['কাজ চলছে', 'Being repaired'], ready: ['তৈরি, নিয়ে যেতে পারেন', 'Ready to pick up'], delivered: ['দিয়ে দেওয়া হয়েছে', 'Picked up'], cancelled: ['মেরামত হয়নি, ফেরত নিন', 'Not repaired'] }
function Job({ x: first, token }: { x: any; token: string }) {
  const [x, set] = useState(first), { busy, run } = useBusy(), answer = (yes: boolean) => run(async () => set({ ...x, ...(await post(`public/r/${token}`, { yes })) }))
  useEffect(() => { const n = setInterval(() => document.visibilityState === 'visible' && void get(`public/r/${token}`).then(set, () => {}), 60000); return () => clearInterval(n) }, [])
  const list: string[] = x.state === 'cancelled' ? ['in', 'cancelled'] : ['in', 'working', 'ready', 'delivered'], at = (s: string) => x.log.findLast((l: any) => l.state === s)?.at, now = list.indexOf(x.state)
  return <><div><h2>{x.device}</h2><p className="soft">{t('টোকেন', 'Token')} <span className="code">{x.no}</span></p><p>{x.problem}</p></div>
    {x.agreed === 'asked' && <section className="sheet pad stack"><h3>{t('মেরামতে খরচ হবে', 'The repair will cost')}</h3><p className="big num">{taka(x.estimate)}</p><p>{t('কাজ করব? আপনার উত্তর সময়সহ রাখা হবে।', 'Shall we go on? Your answer is kept with its time.')}</p><div className="row"><button className="b go grow" disabled={busy} onClick={() => answer(true)}>{t('হ্যাঁ, করুন', 'Yes, go on')}</button><button className="b grow" disabled={busy} onClick={() => answer(false)}>{t('না, থাক', 'No')}</button></div></section>}
    {['yes', 'no'].includes(x.agreed) && x.agreed_at && <Say><p>{x.agreed === 'yes' ? t('খরচে রাজি হয়েছেন', 'You agreed to') : t('খরচে রাজি হননি', 'You did not agree to')} <strong className="num">{taka(x.estimate)}</strong><br /><span className="soft small">{date(x.agreed_at)}, {time(x.agreed_at)}</span></p></Say>}
    <ol className="steps">{list.map((s, i) => <li key={s} style={i > now ? { color: 'var(--soft)' } : undefined}><I of={i <= now ? 'check' : 'clock'} /><div><p className={i === now ? 'strong' : ''}>{t(...STATE[s])}</p>{at(s) && <p className="soft small">{date(at(s))}, {time(at(s))}</p>}</div></li>)}</ol>
    {x.due_on && ['in', 'working'].includes(x.state) && <p>{t('দেওয়ার কথা', 'Promised for')} <strong>{date(x.due_on, true)}</strong></p>}{x.left !== null && <p>{t('দিতে হবে', 'To pay')} <strong className="num">{taka(x.left)}</strong></p>}{x.warranty && <section className="sheet pad"><Battery card={{ id: '', kind: 'repair', starts_on: x.warranty.from, ends_on: x.warranty.to }} /></section>}</>
}
function Wares({ x, slug }: { x: any; slug: string }) {
  const [text, set] = useState(''), [kind, pick] = useState(''), kinds = [...new Set<string>(x.items.map((i: any) => i.category))], q = text.toLowerCase().split(/\s+/).filter(Boolean), list = x.items.filter((i: any) => (!kind || i.category === kind) && q.every((w) => `${i.brand ?? ''} ${i.model} ${i.ram ?? ''} ${i.rom ?? ''}`.toLowerCase().includes(w)))
  return <>{x.text && <p className="pre">{x.text}</p>}{x.items.length > 8 && <input className="in" value={text} onChange={(e) => set(e.target.value)} placeholder={t('মডেল খুঁজুন', 'Search a model')} aria-label={t('খুঁজুন', 'Search')} />}{kinds.length > 1 && <span className="pick">{['', ...kinds].map((k) => <button key={k} aria-pressed={k === kind} onClick={() => pick(k)}>{k ? said(CATEGORIES as any, k) : t('সব', 'All')}</button>)}</span>}
    {list.length ? <ul className="wares">{list.map((i: any, n: number) => <li key={n}><div className="pic">{i.photo ? <img src={`${BASE}/api/public/c/${slug}/${i.photo}`} alt="" loading="lazy" /> : <I of="phone" />}</div><div><p className="strong">{[i.brand, i.model].filter(Boolean).join(' ')}</p><p className="soft small">{[i.ram && i.rom ? `${i.ram}/${i.rom}` : i.rom ?? i.ram, i.color].filter(Boolean).join(', ')}</p>{i.tags.length > 0 && <p className="small">{i.tags.map((k: string) => said(TAGS, k)).join(', ')}</p>}<p className="strong num">{i.price ? taka(i.price) : t('দাম জানতে কল করুন', 'Call for the price')}</p></div></li>)}</ul> : <None icon="search">{t('এখন এখানে কিছু নেই।', 'Nothing here now.')}</None>}<p className="soft small">{t(`এখন স্টকে ${d(x.items.length)} ধরনের পণ্য`, `${x.items.length} kinds in stock now`)}</p></>
}

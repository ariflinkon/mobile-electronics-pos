import './tokens.css'
import './app.css'
import { useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BASE, post } from './lib/api'
import * as bill from './lib/cart'
import { APP, beep, native, start } from './lib/device'
import { go, usePath } from './lib/go'
import { pending } from './lib/goods'
import { meta, open } from './lib/keep'
import { setLetters } from './lib/letters'
import { loadLock, locked, PATIENCE } from './lib/lock'
import { look } from './lib/look'
import { all, boot, branch, by, goTo, is, may, state, sync, useShop, wake, watch } from './lib/shop'
import { ago, d, date, t } from './lib/words'
import { I } from './ui/icons'
import { Bones, Frame, None, Page, Toast, toast, useWide } from './ui/parts'
import { scan, ScanHost } from './ui/scan'
import { Bring } from './pages/bring'
import Claims, { Centers } from './pages/claims'
import { Door, Locked } from './pages/door'
import { Product, Scanned, Unit } from './pages/find'
import { Guest } from './pages/guest'
import Home, { Find } from './pages/home'
import Loans from './pages/loans'
import { Brands, Cash, People } from './pages/money'
import { Conflicts, Team } from './pages/office'
import Repairs from './pages/repairs'
import { Messages, OneReport, Reports } from './pages/reports'
import Sales, { Deliveries, Quotes } from './pages/sales'
import Sell from './pages/sell'
import { Settings } from './pages/settings'
import Stock, { Count, StockIn, StockMore, Transfers } from './pages/stock'
import Used, { Blacklist } from './pages/used'

// ---------------------------------------------------------------- what everybody may open

interface Way { to: string; icon: string; bn: string; en: string; ok: () => boolean; n?: () => number }
const shopkeeping = () => !is('technician', 'collector')
const WAYS: Way[][] = [
  [
    { to: '/', icon: 'home', bn: 'আজ', en: 'Today', ok: () => true },
    { to: '/sell', icon: 'sell', bn: 'বিক্রি', en: 'Sell', ok: shopkeeping, n: () => bill.now().lines.length },
    { to: '/stock', icon: 'stock', bn: 'স্টক', en: 'Stock', ok: () => !is('collector'), n: () => pending().length },
    { to: '/sales', icon: 'file', bn: 'মেমো ও ফেরত', en: 'Memos and returns', ok: shopkeeping },
    { to: '/claims', icon: 'shield', bn: 'ওয়ারেন্টি ক্লেইম', en: 'Claims', ok: () => !is('collector'), n: () => all('claims').filter((c) => c.state !== 'returned').length },
    { to: '/repairs', icon: 'wrench', bn: 'সার্ভিসিং', en: 'Repairs', ok: () => !is('collector'), n: () => all('repairs').filter((r) => ['in', 'working', 'ready'].includes(r.state)).length },
    { to: '/loans', icon: 'cal', bn: 'কিস্তি', en: 'Instalments', ok: () => !is('technician') },
    { to: '/used', icon: 'used', bn: 'পুরোনো ফোন', en: 'Used phones', ok: () => may('stock') },
  ],
  [
    { to: '/people', icon: 'book', bn: 'বাকি ও ডিলার খাতা', en: 'Accounts', ok: shopkeeping },
    { to: '/cash', icon: 'money', bn: 'ক্যাশ ও খরচ', en: 'Cash', ok: () => may('money') },
    { to: '/brands', icon: 'target', bn: 'টার্গেট ও পাওনা', en: 'Targets', ok: () => may('money') },
    { to: '/messages', icon: 'chat', bn: 'আজকের মেসেজ', en: 'Messages', ok: () => !is('technician') },
    { to: '/reports', icon: 'chart', bn: 'রিপোর্ট', en: 'Reports', ok: () => may('reports') },
  ],
  [
    { to: '/quotes', icon: 'edit', bn: 'কোটেশন', en: 'Quotations', ok: shopkeeping },
    { to: '/deliveries', icon: 'truck', bn: 'ডেলিভারি ও ইনস্টল', en: 'Deliveries', ok: shopkeeping },
    { to: '/transfers', icon: 'branch', bn: 'শাখায় ট্রান্সফার', en: 'Transfers', ok: () => may('stock') && all('branches').length > 1 },
    { to: '/count', icon: 'scan', bn: 'স্টক মেলানো', en: 'Count the stock', ok: () => may('stock') },
    { to: '/blacklist', icon: 'ban', bn: 'ব্ল্যাকলিস্ট', en: 'Blacklist', ok: () => !is('collector') },
    { to: '/centers', icon: 'phone', bn: 'সার্ভিস সেন্টার', en: 'Service centres', ok: () => !is('collector') },
  ],
  [
    { to: '/conflicts', icon: 'warn', bn: 'সংঘর্ষের তালিকা', en: 'Conflicts', ok: () => is('owner', 'manager'), n: () => by('conflicts', 'state', 'open').length },
    { to: '/team', icon: 'people', bn: 'স্টাফ ও শাখা', en: 'Team', ok: () => is('owner') },
    { to: '/import', icon: 'copy', bn: 'Excel আনা-নেওয়া', en: 'Import, export', ok: () => may('stock') || may('reports') },
    { to: '/settings', icon: 'gear', bn: 'সেটিংস', en: 'Settings', ok: () => true },
  ],
]
const ways = () => WAYS.map((g) => g.filter((w) => w.ok())).filter((g) => g.length)
/** Which line of the menu a page belongs to. */
const under = (path: string) => (/^\/(u|p)\//.test(path) ? '/stock' : path === '/' ? '/' : `/${path.split('/')[1]}`)

function Route({ path }: { path: string }) {
  const [, a = '', b] = path.split('/').map(decodeURIComponent), home = under(path), way = WAYS.flat().find((w) => w.to === home)
  if (way && !way.ok()) return <Page title={t(way.bn, way.en)}><div className="sheet"><None icon="lock">{t('এই পাতা দেখার অনুমতি নেই। দরকার হলে মালিককে বলুন।', 'You may not open this page. Ask the owner.')}</None></div></Page>
  switch (a) {
    case '': return <Home />
    case 'scan': return <Scanned key={b} code={b ?? ''} />
    case 'u': return <Unit key={b} id={b} />
    case 'p': return <Product key={b} id={b} />
    case 'stock': return b === 'in' ? <StockIn key={location.hash} /> : b === 'more' ? <StockMore /> : <Stock id={b} />
    case 'count': return <Count />
    case 'transfers': return <Transfers />
    case 'sell': return <Sell />
    case 'sales': return <Sales id={b} />
    case 'quotes': return <Quotes id={b} />
    case 'deliveries': return <Deliveries />
    case 'claims': return <Claims id={b} />
    case 'centers': return <Centers />
    case 'used': return <Used key={b === 'new' ? 'new' : 'list'} id={b} />
    case 'blacklist': return <Blacklist />
    case 'loans': return <Loans id={b} />
    case 'repairs': return <Repairs key={b === 'new' ? 'new' : 'list'} id={b} />
    case 'people': return <People id={b} />
    case 'cash': return <Cash />
    case 'brands': return <Brands />
    case 'messages': return <Messages />
    case 'reports': return b ? <OneReport key={b} name={b} /> : <Reports />
    case 'conflicts': return <Conflicts />
    case 'team': return <Team />
    case 'import': return <Bring />
    case 'settings': return <Settings key={b} part={b} />
    case 'more': return <More />
  }
  return <Page title={t('পাতা নেই', 'Not found')}><div className="sheet"><None icon="search" action={<button className="b go" onClick={() => go('/')}>{t('হোমে যান', 'Go home')}</button>}>{t('এই ঠিকানায় কোনো পাতা নেই।', 'There is no page here.')}</None></div></Page>
}
function More() {
  return <Page title={t('আরও', 'More')} root><Branches />{ways().map((g, i) => { const list = g.filter((w) => !['/', '/sell', '/stock'].includes(w.to)); return list.length > 0 && <div key={i} className="sheet list">{list.map((w) => { const n = w.n?.() ?? 0; return <button key={w.to} onClick={() => go(w.to)}><I of={w.icon} /><span className="grow">{t(w.bn, w.en)}</span>{n > 0 && <strong className="num">{d(n)}</strong>}<I of="next" /></button> })}</div> })}<p className="soft small">{boot.me.name}, {boot.shop.name}. {t('শেষ ব্যাকআপ', 'Last backup')}: {boot.backup_at ? date(boot.backup_at) : t('আজ রাতে হবে', 'tonight')}</p></Page>
}
function Branches() {
  const list = all('branches').filter((b) => b.is_active)
  return is('owner') && list.length > 1 ? <select className="in" aria-label={t('কোন শাখা দেখছেন', 'Branch')} value={branch()} onChange={(e) => void goTo(e.target.value)}>{list.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select> : null
}
/** Whether what stands here is also on the server. */
function Sync() {
  const wait = state.waiting + state.photos, [icon, words] = state.stuck ? ['warn', t('পাঠানো যায়নি', 'Not sent')] : !state.online ? ['off', wait ? t(`অফলাইন, ${d(wait)}টি জমা`, `Offline, ${wait} waiting`) : t('অফলাইন', 'Offline')] : state.busy && wait ? ['sync', t('পাঠানো হচ্ছে', 'Sending')] : wait ? ['clock', t(`${d(wait)}টি বাকি`, `${wait} waiting`)] : ['check', t('সিঙ্ক হয়েছে', 'In step')]
  return <button className="sync" title={state.synced ? ago(state.synced) : ''} onClick={() => go('/settings/backup')}><I of={icon} />{words}</button>
}

// ---------------------------------------------------------------- a phone, and a computer

const shot = async () => { const c = await scan(t('IMEI, বারকোড বা মেমোর QR', 'IMEI, barcode or QR of a memo')); if (c) void look(c[0]) }
function Phone({ path, children }: { path: string; children: ReactNode }) {
  const home = under(path), tab = (to: string, icon: string, name: string) => <a href={`#${to}`} aria-current={(to === '/more' ? !['/', '/stock', '/sell'].includes(home) : home === to) || undefined}><I of={icon} />{name}</a>
  const header = (name: string, action?: ReactNode, root?: boolean) => <header className="top">{root || path === '/' ? (boot.shop.logo && <img src={boot.shop.logo} alt="" />) : <button className="b bare square" aria-label={t('পেছনে', 'Back')} onClick={() => go(-1)}><I of="back" /></button>}<h1 className="grow cut">{name}</h1>{path === '/' || path === '/more' ? <Sync /> : action}</header>
  return <Frame.Provider value={{ header }}><main>{children}</main><nav className="foot" aria-label={t('মেনু', 'Menu')}>{tab('/', 'home', t('হোম', 'Home'))}{is('collector') ? tab('/loans', 'cal', t('কিস্তি', 'Loans')) : tab('/stock', 'stock', t('স্টক', 'Stock'))}<button className="shot" onClick={shot}><span><I of="scan" /></span><span>{t('স্ক্যান', 'Scan')}</span></button>{is('collector') ? tab('/messages', 'chat', t('মেসেজ', 'Messages')) : is('technician') ? tab('/repairs', 'wrench', t('সার্ভিসিং', 'Repairs')) : tab('/sell', 'sell', t('বিক্রি', 'Sell'))}{tab('/more', 'more', t('আরও', 'More'))}</nav></Frame.Provider>
}
function Desk({ path, children }: { path: string; children: ReactNode }) {
  const [slim, fold] = useState(false), home = under(path)
  useEffect(() => { void meta.get<boolean>('slim').then((x) => fold(!!x)) }, [])
  return <div className="desk"><header className="top">{(boot.shop.logo ?? boot.brand.pictures.icon) && <img src={boot.shop.logo ?? boot.brand.pictures.icon} alt="" />}<strong className="cut" style={{ maxWidth: '18vw' }}>{boot.shop.name}</strong><Find /><span className="grow" /><Branches /><Sync /><span className="cut" style={{ maxWidth: '14vw' }}>{boot.me.name}</span></header>
    <aside className={`side${slim ? ' slim' : ''}`}><nav aria-label={t('মেনু', 'Menu')}>{ways().flatMap((g, i) => [...(i ? [<hr key={`h${i}`} />] : []), ...g.map((w) => { const n = w.n?.() ?? 0; return <a key={w.to} href={`#${w.to}`} aria-current={home === w.to || undefined} title={slim ? t(w.bn, w.en) : undefined} aria-label={t(w.bn, w.en)}><I of={w.icon} /><span>{t(w.bn, w.en)}</span>{n > 0 && <span className="n num">{d(n)}</span>}</a> })])}</nav><button className="fold" aria-label={slim ? t('মেনু বড় করুন', 'Widen the menu') : t('মেনু ছোট করুন', 'Narrow the menu')} title={slim ? t('মেনু বড় করুন', 'Widen the menu') : t('মেনু ছোট করুন', 'Narrow the menu')} onClick={() => { fold(!slim); void meta.put('slim', !slim) }}><I of={slim ? 'next' : 'back'} /></button></aside>
    <main>{children}</main></div>
}

/** A scanner on a USB cable types very fast and ends with Enter. Outside a field its code goes where it belongs. */
function useScanner() {
  useEffect(() => {
    let text = '', last = 0
    const key = (e: KeyboardEvent) => {
      const on = e.target as HTMLElement
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(on.tagName) || on.isContentEditable || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.timeStamp - last > 60) text = ''
      last = e.timeStamp
      if (e.key.length === 1) { text += e.key; return }
      if (e.key !== 'Enter' || text.length < 5) return
      const code = text; text = ''; e.preventDefault(); e.stopPropagation()
      if (document.querySelector('.veil, .camera')) return
      if (location.hash.startsWith('#/sell')) { const r = bill.addCode(code); beep(r.ok); if (!r.ok) { if (r.say) toast(r.say, true); else void look(code) } } else void look(code)
    }
    document.addEventListener('keydown', key, true)
    return () => document.removeEventListener('keydown', key, true)
  }, [])
}

function App() {
  useShop()
  const { path } = usePath(), wide = useWide(), [shut, lock] = useState(locked())
  useScanner()
  useEffect(() => { window.scrollTo(0, 0); document.querySelector('.desk > main')?.scrollTo(0, 0) }, [path])
  useEffect(() => { let left = 0; const see = () => { if (document.visibilityState === 'hidden') left = Date.now(); else if (left && locked() && Date.now() - left > PATIENCE) lock(true) }; document.addEventListener('visibilitychange', see); return () => document.removeEventListener('visibilitychange', see) }, [])
  // The first phone or computer of the owner becomes a device of the shop, so its memos get their own letters.
  useEffect(() => { if (boot && !boot.device && is('owner') && boot.running && state.online) void post('session/device', { name: APP ? t('মালিকের ফোন', 'Phone of the owner') : t('মালিকের কম্পিউটার', 'Computer of the owner') }).then(() => sync(), () => {}) }, [boot?.device?.prefix, boot?.me.id, state.online])
  if (!boot && state.broken && !state.out && !state.busy) return <div className="door"><None icon="off" action={<button className="b go" onClick={() => void sync()}>{t('আবার চেষ্টা', 'Try again')}</button>}>{t('সার্ভার এখন সাড়া দিচ্ছে না। একটু পরে আবার চেষ্টা করুন।', 'The server does not answer now. Please try again in a moment.')}</None></div>
  if (!boot || state.out) return !boot && state.busy && !state.out ? <div className="door"><Bones /></div> : <><Door /><Toast /></>
  if (shut && locked()) return <><Locked open={() => lock(false)} /><Toast /></>
  const inside = state.loading ? <Page title={boot.shop.name} root><div className="sheet"><Bones /></div><p className="soft">{t('দোকানের তথ্য আনা হচ্ছে…', 'Fetching the shop…')}</p></Page> : <Route path={path} />
  return <>{wide ? <Desk path={path}>{inside}</Desk> : <Phone path={path}>{inside}</Phone>}<ScanHost /><Toast /></>
}

const root = createRoot(document.getElementById('root')!)
const real = APP ? '/' : location.pathname.slice(new URL(BASE).pathname.replace(/\/$/, '').length) || '/'
const guest = real.match(/^\/(w|r)\/([A-Za-z0-9]{32})\/?$/) ?? real.match(/^\/(c)\/([a-z0-9-]{3,40})\/?$/)
async function begin() {
  await open()
  if (guest) { void setLetters('google', 'google', 'normal'); root.render(<><Guest kind={guest[1] as 'w' | 'r' | 'c'} token={guest[2]} /><Toast /></>); return }
  // Google comes back to a real address; the app itself lives behind the #.
  if (real !== '/') history.replaceState(null, '', `${BASE}/${location.hash || `#${real}${location.search}`}`)
  await start()
  await Promise.all([loadLock(), wake().then((b) => (b ? undefined : setLetters('google', 'google', 'normal')))])
  root.render(<App />)
  watch()
  void native()?.ready()
  if (!APP && 'serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register(`${BASE}/sw.js`).catch(() => {})
}
begin().catch((e) => { console.error(e); root.render(<div className="door"><None icon="warn">{t('এই ব্রাউজারে অ্যাপ চালু করা যায়নি। প্রাইভেট মোড বন্ধ করে বা Chrome দিয়ে চেষ্টা করুন।', 'The app could not start in this browser. Leave private mode or use Chrome.')}</None></div>) })

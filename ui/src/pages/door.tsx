import { useEffect, useState } from 'react'
import { BASE, get, post } from '../lib/api'
import { APP, native } from '../lib/device'
import { ROLES, said } from '../lib/goods'
import { setLetters } from '../lib/letters'
import { byFinger, tryPin } from '../lib/lock'
import { boot, signedOut, state } from '../lib/shop'
import { d, speak, t } from '../lib/words'
import { I } from '../ui/icons'
import { Bones, fail, None, Text, useBusy } from '../ui/parts'

/** Digits big enough for a thumb, and the keyboard of a computer works too. */
export function Pad({ length, enter, busy }: { length: number; enter: (pin: string) => void; busy: boolean }) {
  const [pin, set] = useState('')
  useEffect(() => { set('') }, [length, busy])
  const press = (k: string) => { if (busy) return; if (k === 'x') set(pin.slice(0, -1)); else if (k === 'ok') { if (pin.length >= 4) enter(pin) } else if (pin.length < 6) set(pin + k) }
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.target as HTMLElement).tagName === 'INPUT') return; if (/^\d$/.test(e.key)) press(e.key); if (e.key === 'Backspace') press('x'); if (e.key === 'Enter') { e.preventDefault(); press('ok') } }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k) })
  return <div className="stack"><div className="dots" role="status" aria-label={t(`${d(pin.length)} সংখ্যা`, `${pin.length} digits`)}>{Array.from({ length: Math.max(4, pin.length) }, (_, i) => <i key={i} className={i < pin.length ? 'on' : ''} />)}</div><div className="keys">{['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => <button key={k} onClick={() => press(k)}>{d(k)}</button>)}<button aria-label={t('মুছুন', 'Delete')} onClick={() => press('x')}><I of="back" /></button><button onClick={() => press('0')}>{d(0)}</button><button aria-label={t('ঢুকুন', 'Enter')} disabled={busy || pin.length < 4} style={{ background: 'var(--main)', color: '#fff' }} onClick={() => press('ok')}><I of="check" /></button></div></div>
}
const Head = ({ logo, name }: { logo?: string | null; name: string }) => <div className="stack tight">{logo && <img className="logo" src={logo} alt="" />}<h1 style={{ fontSize: '1.6rem' }}>{name}</h1></div>

/** Before anybody is known: the owner signs in with the account of the website, the team with a PIN on a device of the shop. */
export function Door() {
  const [face, show] = useState<any>(undefined), [who, pick] = useState<any>(null), [join, open] = useState(false), [code, type] = useState(''), [tries, count] = useState(0), { busy, run } = useBusy()
  const load = () => get('door').then((x) => { if (!boot) { speak('bn'); void setLetters(x.brand.letters.body, x.brand.letters.heading, 'normal', x.brand.colours.main) } document.title = x.brand.title; show(x) }, (e) => show(e))
  useEffect(() => { void load(); native()?.whenBack((e) => fail(e ?? new Error(t('ঢোকা সম্পূর্ণ হয়নি। আবার চেষ্টা করুন।', 'Signing in was not finished.')))); if (new URLSearchParams(location.search).get('problem')) fail(new Error(t('ঢোকা সম্পূর্ণ হয়নি। আবার চেষ্টা করুন।', 'Signing in was not finished. Try again.'))) }, [])
  if (face === undefined) return <div className="door"><Bones /></div>
  if (face instanceof Error) return <div className="door"><None icon="off" action={<button className="b go" onClick={() => { show(undefined); void load() }}>{t('আবার চেষ্টা', 'Try again')}</button>}>{t('প্রথমবার ঢুকতে নেট লাগবে।', 'The first time needs the internet.')}<br />{face.message}</None></div>
  const { brand, device } = face, sign = () => run(async () => { const p = native(); if (p) await p.signIn(); else location.href = `${BASE}/login` })
  // Another person must not find, or send under their own name, what somebody else left waiting here.
  const enter = (pin: string) => run(async () => { count(tries + 1); if (boot && boot.me.id !== who.id) { if (state.waiting + state.photos) throw new Error(t(`${boot.me.name}-এর ${d(state.waiting + state.photos)}টি এন্ট্রি পাঠানো বাকি। আগে তিনি ঢুকুন।`, `${boot.me.name} has entries waiting. They sign in first.`)); await post('pin', { member: who.id, pin }); await signedOut() } else await post('pin', { member: who.id, pin }); location.replace(BASE && !APP ? `${BASE}/` : '/'); location.reload() })
  return <div className="door">
    <Head logo={device?.logo ?? brand.pictures.icon ?? brand.pictures.mark} name={device?.shop ?? brand.name} />
    {join ? <form className="stack" onSubmit={(e) => { e.preventDefault(); void run(async () => { const a = await post('join', { code: code.replace(/\s/g, '') }); show({ ...face, device: a.device }); open(false) }) }}><p>{t('মালিকের "স্টাফ ও শাখা" থেকে "ডিভাইস"-এ বানানো ৮ অক্ষরের কোড লিখুন।', 'Enter the code the owner made under Team, Devices.')}</p><Text first code label={t('কোড', 'Code')} value={code} set={(v) => type(v.toUpperCase())} max={12} /><button className="b go wide" disabled={busy || code.replace(/\s/g, '').length < 8}>{t('যুক্ত হোন', 'Join')}</button><button type="button" className="b wide" onClick={() => open(false)}>{t('ফিরে যান', 'Back')}</button></form>
      : who ? <><div className="row"><button className="b square" aria-label={t('ফিরে যান', 'Back')} onClick={() => pick(null)}><I of="back" /></button><h2>{who.name}</h2></div><Pad length={tries} busy={busy} enter={enter} /></>
        : <div className="stack">{device && (device.people.length ? <><h2>{t('কে ঢুকছেন?', 'Who is it?')}</h2><div className="sheet list">{device.people.map((p: any) => <button key={p.id} onClick={() => pick(p)}><span className="grow"><span className="strong">{p.name}</span><br /><span className="soft small">{said(ROLES, p.role)}</span></span><I of="next" /></button>)}</div></> : <p>{t('এই ডিভাইসে পিন দেওয়া কোনো স্টাফ নেই। মালিক স্টাফ তালিকায় পিন দিন।', 'Nobody has a PIN yet. The owner sets one in the team.')}</p>)}
          {!device && <p>{t('IMEI, স্টক, বিক্রি, ওয়ারেন্টি, কিস্তি ও সার্ভিসিংয়ের পুরো হিসাব এক জায়গায়।', 'IMEI, stock, sales, warranty, instalments and repairs in one place.')}</p>}
          <button className={`b wide${device ? '' : ' go'}`} disabled={busy} onClick={sign}>{device ? t('মালিক হিসেবে ঢুকুন', 'Sign in as the owner') : t('GeckoX অ্যাকাউন্ট দিয়ে ঢুকুন', 'Sign in with GeckoX')}</button>{!device && <><p className="soft small">{t('Google, Facebook বা ইমেইল দিয়ে। নতুন হলে ফ্রি ট্রায়াল শুরু হবে।', 'With Google, Facebook or e-mail. New here? The free trial starts.')}</p><button className="b wide" onClick={() => open(true)}>{t('স্টাফ? কোড দিয়ে যুক্ত হোন', 'Team? Join with a code')}</button>{!APP && <a className="b bare wide" href={brand.apk}><I of="phone" />{t('Android অ্যাপ নামান', 'Get the Android app')}</a>}</>}</div>}
  </div>
}

/** The app was left lying for a while. */
export function Locked({ open }: { open: () => void }) {
  const [tries, count] = useState(0), [say, tell] = useState(''), { busy, run } = useBusy(), touch = () => void native()?.finger().then((ok) => ok && open())
  useEffect(() => { if (byFinger()) touch() }, [])
  return <div className="door"><Head logo={boot.shop.logo ?? boot.brand.pictures.icon ?? boot.brand.pictures.mark} name={boot.shop.name} /><p className="center" role="alert">{say || t('পিন দিন', 'Enter the PIN')}</p><Pad length={tries} busy={busy} enter={(pin) => run(async () => { const r = await tryPin(pin); if (r === true) return open(); count(tries + 1); tell(r === false ? t('পিন মেলেনি।', 'Wrong PIN.') : t(`${d(Math.ceil(r / 60000))} মিনিট পর আবার চেষ্টা করুন।`, `Try again in ${Math.ceil(r / 60000)} minutes.`)) })} />{byFinger() && <button className="b" onClick={touch}><I of="finger" />{t('আঙুলের ছাপ দিন', 'Use your finger')}</button>}</div>
}

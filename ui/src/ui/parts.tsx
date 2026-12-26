import { createContext, useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { bars } from '../lib/bars'
import { beep, canHear, copy, hear } from '../lib/device'
import { go } from '../lib/go'
import { ACCOUNTS, charge, KINDS, neir, numbers, said, TAGS, title } from '../lib/goods'
import { spaced } from '../lib/imei'
import type { Row } from '../lib/keep'
import { one, problem } from '../lib/shop'
import { send, type Note } from '../lib/tell'
import { d, date, paisa, plain, t, taka, typed } from '../lib/words'
import { I } from './icons'

/** Wide enough for a table beside its details. */
const wide = matchMedia('(min-width: 960px)')
export const useWide = () => useSyncExternalStore((e) => { wide.addEventListener('change', e); return () => wide.removeEventListener('change', e) }, () => wide.matches)

// ---------------------------------------------------------------- short words at the bottom

let said_: { text: string; bad: boolean } | null = null, clear = 0
const ears = new Set<() => void>()
export function toast(text: string, bad = false) { said_ = { text, bad }; ears.forEach((e) => e()); clearTimeout(clear); clear = window.setTimeout(() => { said_ = null; ears.forEach((e) => e()) }, bad ? 6500 : 3000) }
export function Toast() { const s = useSyncExternalStore((e) => { ears.add(e); return () => ears.delete(e) }, () => said_); return s && <div className="toast" role={s.bad ? 'alert' : 'status'}><I of={s.bad ? 'warn' : 'check'} />{s.text}</div> }
export const fail = (e: unknown) => { beep(false); toast(problem(e), true) }
/** What to say after an act: done, or kept until there is internet again. */
export const done = (result: any, words: string) => toast(result?.later ? `${words} ${t('নেট এলে পাঠানো হবে।', 'It is sent when the internet is back.')}` : words)
/** Runs something once at a time and says when it fails. */
export function useBusy() { const [busy, set] = useState(false); const alive = useRef(false); return { busy, run: async (work: () => Promise<unknown>) => { if (alive.current) return; alive.current = true; set(true); try { await work() } catch (e) { fail(e) } finally { alive.current = false; set(false) } } } }

// ---------------------------------------------------------------- pages and windows

export const Frame = createContext<{ header: (title: string, action?: ReactNode, root?: boolean) => ReactNode }>({ header: () => null })
export function Page({ title: name, action, root, slender, children }: { title: string; action?: ReactNode; root?: boolean; slender?: boolean; children: ReactNode }) {
  useEffect(() => { document.title = name }, [name])
  const desk = useWide()
  return <>{!desk && useContext(Frame).header(name, action, root)}<div className={`page${slender ? ' slender' : ''}`}>{desk && <div className="bar"><h1 className="grow">{name}</h1>{action}</div>}{children}</div></>
}
export function Window({ title: name, close, children, foot, broad }: { title: string; close: () => void; children: ReactNode; foot?: ReactNode; broad?: boolean }) {
  const box = useRef<HTMLDivElement>(null), shut = useRef(close); shut.current = close
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    if (!box.current?.contains(document.activeElement)) (box.current?.querySelector<HTMLElement>('[data-first], .window > div input, .window > div select, .window > div textarea') ?? box.current)?.focus({ preventScroll: true })
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); shut.current() } }, back = (e: Event) => { e.preventDefault(); shut.current() }
    document.addEventListener('keydown', key); window.addEventListener('goback', back)
    return () => { document.removeEventListener('keydown', key); window.removeEventListener('goback', back); before?.focus?.({ preventScroll: true }) }
  }, [])
  return <div className="veil" onPointerDown={(e) => e.target === e.currentTarget && close()}><div className={`window${broad ? ' broad' : ''}`} role="dialog" aria-modal="true" aria-label={name} ref={box} tabIndex={-1}><header><h2 className="grow">{name}</h2><button className="b bare square" onClick={close} aria-label={t('বন্ধ করুন', 'Close')}><I of="x" /></button></header><div>{children}</div>{foot && <footer>{foot}</footer>}</div></div>
}
/** A question before something that cannot be taken back. */
export function Ask({ title: name, children, yes, go: work, close }: { title: string; children: ReactNode; yes: string; go: () => Promise<unknown>; close: () => void }) {
  const { busy, run } = useBusy()
  return <Window title={name} close={close} foot={<><button className="b" onClick={close}>{t('না', 'No')}</button><button className="b go" disabled={busy} onClick={() => run(async () => { await work(); close() })}>{yes}</button></>}>{children}</Window>
}

// ---------------------------------------------------------------- pieces of a form

export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => <label className="f"><span>{label}</span>{children}{hint && <span className="hint">{hint}</span>}</label>
type In = { label: string; value: string; set: (v: string) => void; hint?: string; type?: string; place?: string; many?: boolean; max?: number; first?: boolean; mode?: 'numeric' | 'tel' | 'decimal'; list?: string[]; wrong?: boolean; code?: boolean; auto?: string }
export function Text({ label, value, set, hint, type = 'text', place, many, max = 300, first, mode, list, wrong, code, auto = 'off' }: In) {
  const id = useId(), props = { className: `in${wrong ? ' wrong' : ''}${code ? ' code' : ''}`, value, placeholder: place, maxLength: max, 'data-first': first || undefined, autoComplete: auto, 'aria-invalid': wrong || undefined }
  return <Field label={label} hint={hint}>{many ? <textarea {...props} onChange={(e) => set(e.target.value)} /> : <input {...props} type={type} inputMode={mode} list={list ? id : undefined} onChange={(e) => set(mode ? plain(e.target.value) : e.target.value)} />}{list && <datalist id={id}>{list.map((o) => <option key={o} value={o} />)}</datalist>}</Field>
}
/** An amount in taka. It keeps what was typed, so 12.5 can be finished; the page gets paisa. */
export function Money({ label, value, set, hint, first, bare }: { label: string; value: number | null; set: (v: number | null) => void; hint?: string; first?: boolean; bare?: boolean }) {
  const [text, write] = useState(typed(value))
  useEffect(() => { if (paisa(text) !== value) write(typed(value)) }, [value])
  const box = <span className="money"><input className="in" inputMode="decimal" value={text} aria-label={bare ? label : undefined} data-first={first || undefined} onFocus={(e) => e.target.select()} onChange={(e) => { const v = plain(e.target.value); if (v === '' || paisa(v) !== null) { write(v); set(v === '' ? null : paisa(v)) } }} /></span>
  return bare ? box : <Field label={label} hint={hint}>{box}</Field>
}
export function Pick<K extends string>({ label, value, set, from }: { label?: string; value: K | null | undefined; set: (v: K) => void; from: [K, string][] }) { return <div className="f" role="group" aria-label={label}>{label && <span>{label}</span>}<span className="pick">{from.map(([k, name]) => <button key={k} type="button" aria-pressed={k === value} onClick={() => set(k)}>{name}</button>)}</span></div> }
export function Choice({ label, value, set, from, none, hint }: { label: string; value: string | null | undefined; set: (v: string) => void; from: [string, string][]; none?: string; hint?: string }) { return <Field label={label} hint={hint}><select className="in" value={value ?? ''} onChange={(e) => set(e.target.value)}>{none !== undefined && <option value="">{none}</option>}{from.map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select></Field> }
export const Tick = ({ on, set, children }: { on: boolean; set: (v: boolean) => void; children: ReactNode }) => <label className="tick"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /><span>{children}</span></label>
export const Many = ({ label, value, set, from }: { label: string; value: string[]; set: (v: string[]) => void; from: string[] }) => <div className="f" role="group" aria-label={label}><span>{label}</span><span className="pick">{from.map((k) => <button key={k} type="button" aria-pressed={value.includes(k)} onClick={() => set(value.includes(k) ? value.filter((x) => x !== k) : [...value, k])}>{k}</button>)}</span></div>
export const Tabs = <K extends string>({ value, set, from }: { value: K; set: (v: K) => void; from: [K, string][] }) => <div className="tabs" role="group">{from.map(([k, name]) => <button key={k} aria-pressed={k === value} onClick={() => set(k)}>{name}</button>)}</div>
export const accounts = () => Object.keys(ACCOUNTS).map((k): [string, string] => [k, said(ACCOUNTS, k)])

export interface Paid { account: string; amount: number }
/** Money by several ways at once. `total` fills the first line, and what is missing is shown. */
export function Payments({ value, set, total, due }: { value: Paid[]; set: (v: Paid[]) => void; total: number; due?: string }) {
  const sum = value.reduce((s, p) => s + p.amount, 0), rest = total - sum, free = Object.keys(ACCOUNTS).filter((k) => !value.some((p) => p.account === k))
  return <div className="stack tight">
    {value.map((p, i) => <div className="row" key={p.account}><select className="in" style={{ flex: '0 1 46%' }} value={p.account} aria-label={t('কীভাবে দিল', 'Paid by')} onChange={(e) => set(value.map((x, n) => (n === i ? { ...x, account: e.target.value } : x)))}>{[p.account, ...free].map((k) => <option key={k} value={k}>{said(ACCOUNTS, k)}</option>)}</select><span className="grow"><Money bare label={said(ACCOUNTS, p.account)} value={p.amount || null} set={(v) => set(value.map((x, n) => (n === i ? { ...x, amount: v ?? 0 } : x)))} /></span><button type="button" className="b bare square" aria-label={t('বাদ দিন', 'Remove')} onClick={() => set(value.filter((_, n) => n !== i))}><I of="x" /></button></div>)}
    <div className="bar">{free.length > 0 && <button type="button" className="b low" onClick={() => set([...value, { account: free[0], amount: Math.max(0, rest) }])}><I of="plus" />{value.length ? t('আরেকভাবে', 'Another way') : t('টাকা লিখুন', 'Enter money')}</button>}<span className={`end num ${rest < 0 ? 'bad strong' : ''}`}>{rest === 0 ? t('পুরো টাকা মিলেছে', 'All paid') : rest > 0 ? `${due ?? t('বাকি', 'Due')} ${taka(rest)}` : `${t('বেশি লেখা', 'Too much')} ${taka(-rest)}`}</span></div>
  </div>
}
export const good = (list: Paid[]) => list.filter((p) => p.amount > 0)

export const Mic = ({ got }: { got: (text: string) => void }) => { const [on, set] = useState(false); return canHear() ? <button type="button" aria-pressed={on} aria-label={t('বলে খুঁজুন', 'Search by voice')} onClick={async () => { set(true); try { const said = await hear(); if (said) got(said) } catch { toast(t('কথা শোনা যায়নি। মাইকের অনুমতি দেখুন।', 'Nothing was heard. Check the permission of the microphone.'), true) } set(false) }}><I of="mic" /></button> : null }

// ---------------------------------------------------------------- how something stands

export type Tone = 'good' | 'warn' | 'bad' | ''
const SIGN = { good: 'check', warn: 'clock', bad: 'warn', '': 'file' }
export const Mark = ({ tone, children, icon }: { tone: Tone; children: ReactNode; icon?: string }) => <span className={`mark ${tone}`}>{(tone || icon) && <I of={icon ?? SIGN[tone]} />}{children}</span>
export const Neir = ({ of }: { of: string }) => { const s = neir(of); return <Mark tone={s.tone}>NEIR: {t(s.bn, s.en)}</Mark> }
export const Say = ({ tone = '', children, icon }: { tone?: Tone; children: ReactNode; icon?: string }) => <div className={`note ${tone}`} role={tone === 'bad' ? 'alert' : undefined}><I of={icon ?? SIGN[tone]} /><div className="grow">{children}</div></div>
export const None = ({ icon = 'file', children, action }: { icon?: string; children: ReactNode; action?: ReactNode }) => <div className="none"><I of={icon} /><p>{children}</p>{action}</div>
export const Bones = () => <div className="bones" aria-busy="true" aria-label={t('লোড হচ্ছে', 'Loading')}>{Array.from({ length: 6 }, (_, i) => <i key={i} />)}</div>
export const Oops = ({ error, again }: { error: unknown; again: () => void }) => <None icon="off" action={<button className="b" onClick={again}><I of="sync" />{t('আবার চেষ্টা', 'Try again')}</button>}>{problem(error)}</None>
/** Loads something from the server for a page. */
export function useAsk<T>(work: () => Promise<T>, on: unknown[]) {
  const [state, set] = useState<{ value?: T; error?: unknown }>({}), [n, again] = useState(0)
  useEffect(() => { let alive = true; set((s) => ({ value: s.value })); work().then((value) => alive && set({ value }), (error) => alive && set((s) => ({ ...s, error }))); return () => { alive = false } }, [...on, n])
  return { ...state, again: () => again((x) => x + 1) }
}

export const Code = ({ of, bare }: { of: string; bare?: boolean }) => <button type="button" className="code" title={t('কপি করতে চাপুন', 'Tap to copy')} onClick={(e) => { e.stopPropagation(); void copy(of).then(() => toast(t('কপি হয়েছে', 'Copied'))) }}>{spaced(of)}{!bare && <span className="soft" style={{ display: 'inline-flex', verticalAlign: '-3px', marginLeft: 6 }}><I of="copy" /></span>}</button>
export function Bars({ text }: { text: string }) { const list = bars(text), all = list.reduce((x, y) => x + y, 0); let at = 0; return <svg className="bars" viewBox={`0 0 ${all} 30`} preserveAspectRatio="none" aria-hidden="true">{list.map((w, i) => { const x = at; at += w; return i % 2 === 0 ? <rect key={i} x={x} width={w} height="30" fill="#15171C" /> : null })}</svg> }

/** A phone as its box shows it. */
export function Sticker({ unit, children }: { unit: Row; children?: ReactNode }) {
  const p = one('products', unit.product), n = numbers(unit)
  return <section className="sticker">
    <header><div className="grow"><h2>{[p?.brand, p?.model].filter(Boolean).join(' ')}</h2><p className="spec">{[p?.ram && p?.rom ? `${p.ram}/${p.rom}` : p?.rom ?? p?.ram, p?.color, unit.grade && `${t('গ্রেড', 'Grade')} ${unit.grade}`].filter(Boolean).join('  ·  ')}</p></div><span className="small strong">{said(TAGS, unit.tag)}</span></header>
    {n[0] && <Bars text={n[0]} />}
    <div className="nums">{[['IMEI 1', unit.imei1], ['IMEI 2', unit.imei2], ['S/N', unit.serial]].filter(([, v]) => v).map(([k, v]) => <button key={k} type="button" onClick={() => copy(v).then(() => toast(`${k} ${t('কপি হয়েছে', 'copied')}`))} title={t('কপি করতে চাপুন', 'Tap to copy')}><b>{k}</b><span className="code">{spaced(v)}</span></button>)}</div>
    <footer><Neir of={unit.neir} />{unit.neir_on && <span className="small soft">{date(unit.neir_on)}</span>}{children}</footer>
  </section>
}
/** What is left of a warranty, as the charge of a phone. */
export function Battery({ card, name }: { card: Row; name?: string }) {
  const c = charge(card)
  return <div className="battery"><span className={`cell ${c.tone}`} aria-hidden="true"><i style={{ width: `${Math.max(c.days >= 0 ? 6 : 0, c.share * 100)}%` }} /></span><div className="txt"><p className="strong">{c.days < 0 ? (card.void_reason ? t('বাতিল', 'Void') : t('মেয়াদ শেষ', 'Ended')) : c.days === 0 ? t('আজই শেষ দিন', 'Last day today') : t(`${d(c.days)} দিন বাকি`, `${c.days} days left`)}</p><p className="small soft">{name ?? `${said(KINDS, card.kind)}${card.name ? `: ${card.name}` : ''}`}, {date(card.ends_on)}</p></div></div>
}
const STEP: Record<string, [string, string]> = { bought: ['কেনা', 'Bought'], used_bought: ['পুরোনো কেনা', 'Bought used'], neir: ['যাচাই', 'Checked'], sold: ['বিক্রি', 'Sold'], claim: ['ক্লেইম', 'Claim'], claim_sent: ['সার্ভিসে', 'Sent'], claim_done: ['ফেরত দেওয়া', 'Given back'], returned: ['ফেরত', 'Returned'], replaced: ['বদলে দেওয়া', 'Replaced'], replacement: ['বদলি ফোন', 'Replacement'], restocked: ['আবার স্টকে', 'Restocked'], transfer: ['শাখায় পাঠানো', 'Sent to branch'], received: ['শাখায় পৌঁছেছে', 'Received'], cost: ['মেরামত খরচ', 'Repair cost'], missing: ['হারানো', 'Missing'], found: ['পাওয়া গেছে', 'Found'], blacklisted: ['ব্ল্যাকলিস্ট', 'Blacklisted'], cleared: ['তালিকা থেকে বাদ', 'Cleared'] }
const WHERE: Record<string, string> = { sale: '/sales/', claim: '/claims/', deed: '/used/', unit: '/u/' }
export function Life({ events }: { events: Row[] }) {
  return <ol className="life">{[...events].sort((a, b) => (a.at < b.at ? -1 : 1)).map((e) => { const [kind, id] = (e.ref ?? '').split(':'), to = WHERE[kind], inside = <><b>{said(STEP, e.kind)}</b><span>{date(e.at)}</span>{e.text && <span>{e.text}</span>}</>; return <li key={e.id}>{to && id ? <button onClick={() => go(to + id)}>{inside}</button> : inside}</li> })}</ol>
}

/** The two ways to send a message: with the apps of the person who works here. */
export function Tell({ note, low }: { note: Note | null; low?: boolean }) { return note && <span className="row wrap"><button className={`b${low ? ' low' : ''}`} onClick={() => send(note, 'whatsapp')}><I of="send" />{t('WhatsApp-এ শেয়ার', 'WhatsApp')}</button><button className={`b${low ? ' low' : ''}`} onClick={() => send(note, 'sms')}><I of="chat" />SMS</button></span> }
export const Goods = ({ of }: { of: Row | undefined }) => <>{title(of)}</>

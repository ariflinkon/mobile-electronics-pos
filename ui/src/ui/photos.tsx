import { useEffect, useRef, useState, type ReactNode } from 'react'
import { get, picture } from '../lib/api'
import { shrink } from '../lib/device'
import { photos, type Photo } from '../lib/keep'
import { addPhoto, boot, is } from '../lib/shop'
import { date, t, today } from '../lib/words'
import { I } from './icons'
import { fail, Text, useAsk, useBusy, Window } from './parts'

const useUrl = (blob: Blob | null | undefined) => { const [url, set] = useState(''); useEffect(() => { if (!blob) return set(''); const u = URL.createObjectURL(blob); set(u); return () => URL.revokeObjectURL(u) }, [blob]); return url }
export const Shown = ({ blob, alt = '' }: { blob: Blob; alt?: string }) => { const url = useUrl(blob); return url ? <img src={url} alt={alt} /> : null }

/** One picture that belongs to a paper. A face is always taken now, with the camera, and never from the gallery. */
export function Shot({ label, value, set, mark, live }: { label: string; value?: Blob | null; set: (b: Blob | null) => void; mark?: string; live?: 'user' | 'environment' }) {
  const [open, show] = useState(false), text = mark && `${boot.shop.name} | ${mark} | ${today()}`
  const take = async (f: Blob | undefined) => { if (f) try { set(await shrink(f, 1400, text)) } catch { fail(new Error(t('ছবিটি খোলা যায়নি।', 'The picture could not be opened.'))) } }
  const inside = <>{value ? <Shown blob={value} alt={label} /> : <><I of="camera" />{label}</>}</>
  return <>{live ? <button type="button" className={value ? 'has' : ''} onClick={() => show(true)} aria-label={label}>{inside}</button> : <label className={value ? 'has' : ''} aria-label={label}>{inside}<input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void take(e.target.files?.[0]); e.target.value = '' }} /></label>}
    {open && <Live title={label} way={live!} close={() => show(false)} got={(b) => { show(false); void take(b) }} />}</>
}
function Live({ title, way, close, got }: { title: string; way: string; close: () => void; got: (b: Blob) => void }) {
  const video = useRef<HTMLVideoElement>(null), [problem, say] = useState('')
  useEffect(() => { let s: MediaStream | null = null, alive = true; const ask = navigator.mediaDevices?.getUserMedia({ video: { facingMode: way, width: { ideal: 1280 } } }); if (!ask) say(t('এই ডিভাইসে ক্যামেরা নেই।', 'This device has no camera.')); ask?.then((x) => { s = x; if (!alive) x.getTracks().forEach((k) => k.stop()); else { video.current!.srcObject = x; void video.current!.play().catch(() => {}) } }).catch(() => say(t('ক্যামেরার অনুমতি দিন, তারপর আবার খুলুন।', 'Allow the camera and open this again.'))); return () => { alive = false; s?.getTracks().forEach((k) => k.stop()) } }, [])
  const take = () => { const v = video.current; if (!v?.videoWidth) return; const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d')!.drawImage(v, 0, 0); c.toBlob((b) => b && got(b), 'image/jpeg', 0.9) }
  return <Window title={title} close={close} foot={<button className="b go" disabled={!!problem} onClick={take}><I of="camera" />{t('ছবি তুলুন', 'Take the picture')}</button>}>{problem ? <p role="alert">{problem}</p> : <video ref={video} muted playsInline style={{ width: '100%', borderRadius: 8, background: '#15171C', minHeight: 240 }} />}</Window>
}

export type Shots = Record<string, Blob | null>
/** Several pictures of one kind, taken before the paper is saved. */
export function More({ list, set, label, most = 6 }: { list: Blob[]; set: (l: Blob[]) => void; label: string; most?: number }) {
  return <div className="shots">{list.map((b, i) => <button type="button" key={i} className="has" aria-label={t('ছবি বাদ দিন', 'Remove the picture')} onClick={() => set(list.filter((_, n) => n !== i))}><Shown blob={b} /><span className="mark bad" style={{ position: 'absolute', right: 4, top: 4, padding: 2 }}><I of="x" /></span></button>)}{list.length < most && <Shot label={label} set={(b) => b && set([...list, b])} />}</div>
}
export const keepAll = async (subject: string, of: string, shots: Shots) => { for (const [kind, b] of Object.entries(shots)) if (b) await addPhoto(subject, of, kind, b) }

interface File_ { id: string; of: string; kind: string; sealed: boolean; at: string }
const NAMES: Record<string, [string, string]> = { photo: ['ছবি', 'Photo'], neir: ['NEIR প্রমাণ', 'NEIR proof'], face: ['লাইভ ছবি', 'Live photo'], nid_front: ['NID সামনে', 'NID front'], nid_back: ['NID পেছনে', 'NID back'], sign: ['সই', 'Signature'], g_face: ['জামিনদারের ছবি', 'Guarantor'], g_front: ['জামিনদারের NID সামনে', 'Guarantor NID front'], g_back: ['জামিনদারের NID পেছনে', 'Guarantor NID back'], g_sign: ['জামিনদারের সই', 'Guarantor signature'], lock_sign: ['লক সম্মতির সই', 'Consent signature'], gd: ['GD কপি', 'GD copy'] }
export const fileName = (kind: string) => t(...(NAMES[kind] ?? [kind, kind]))
/** The pictures of a paper that lie on the server, and those still waiting on this device. */
export function Files({ subject, of, add, addLabel }: { subject: string; of: string; add?: string; addLabel?: string }) {
  const { value, again } = useAsk(() => get<{ files: File_[] }>('files', { subject, of: [of] }), [subject, of])
  const [mine, setMine] = useState<Photo[]>([]), [open, show] = useState<File_ | null>(null)
  useEffect(() => { void photos.of(subject, of).then(setMine) }, [subject, of, value])
  const list = value?.files ?? []
  if (!list.length && !mine.length && !add) return null
  return <><div className="shots">
    {list.map((f) => f.sealed ? <button key={f.id} type="button" className="has" disabled={!is('owner', 'manager')} onClick={() => show(f)}><I of="lock" />{fileName(f.kind)}</button> : <button key={f.id} type="button" className="has" onClick={() => show(f)}><Thumb id={f.id} name={fileName(f.kind)} /></button>)}
    {mine.filter((p) => !list.some((f) => f.id === p.uuid)).map((p) => <span key={p.uuid} className="has"><Shown blob={p.blob} alt={fileName(p.kind)} /></span>)}
    {add && <Shot label={addLabel ?? t('ছবি যোগ', 'Add a picture')} set={async (b) => { if (!b) return; await addPhoto(subject, of, add, b); setMine(await photos.of(subject, of)); setTimeout(again, 2500) }} />}
  </div>{open && <Look file={open} close={() => show(null)} />}</>
}
function Thumb({ id, name }: { id: string; name: string }) { const [b, set] = useState<Blob | null>(null); useEffect(() => { let alive = true; void picture(`files/${id}`).then((x) => alive && set(x), () => {}); return () => { alive = false } }, [id]); return b ? <Shown blob={b} alt={name} /> : <><I of="file" />{name}</> }
/** Faces, cards and signatures open only with a reason; who looked is written down. */
function Look({ file, close }: { file: File_; close: () => void }) {
  const [why, set] = useState(''), [b, put] = useState<Blob | null>(null), { busy, run } = useBusy()
  const open = () => run(async () => put(await picture(`files/${file.id}`, file.sealed ? { why } : {})))
  useEffect(() => { if (!file.sealed) void open() }, [])
  return <Window title={`${fileName(file.kind)}, ${date(file.at)}`} close={close} foot={!b && file.sealed ? <button className="b go" disabled={busy || why.trim().length < 3} onClick={open}><I of="eye" />{t('দেখুন', 'Open')}</button> : undefined}>{b ? <Shown blob={b} alt={fileName(file.kind)} /> : file.sealed ? <><p>{t('কে, কখন, কেন দেখল তা লেখা থাকবে। ছবির ওপর দোকানের নাম ও কারণ বসবে।', 'Who looks, when and why is written down, and the reason is printed across the picture.')}</p><Text label={t('কেন দেখছেন', 'Why')} value={why} set={set} max={200} first /></> : <p>{t('খুলছে…', 'Opening…')}</p>}</Window>
}
/** Asks for a reason, then shows a number that lies sealed. */
export function Secret({ what, of, close }: { what: 'deed' | 'loan' | 'repair'; of: string; close: () => void }) {
  const [why, set] = useState(''), [v, put] = useState<any>(undefined), { busy, run } = useBusy()
  const lines = v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).filter(([, x]) => x) as [string, string][] : []
  const name: Record<string, string> = { nid: 'NID', buyer: t('ক্রেতার NID', 'Buyer NID'), guarantor: t('জামিনদারের NID', 'Guarantor NID'), unlock: t('ফোনের লক', 'Lock of the phone') }
  return <Window title={what === 'repair' ? t('ফোনের লক', 'Lock of the phone') : 'NID'} close={close} foot={v === undefined ? <button className="b go" disabled={busy || why.trim().length < 3} onClick={() => run(async () => put((await get(`secret/${what}/${of}`, { why })).value ?? null))}>{t('দেখুন', 'Open')}</button> : undefined}>
    {v === undefined ? <Text label={t('কেন দেখছেন', 'Why')} value={why} set={set} max={200} first hint={t('কে কখন দেখল তা লেখা থাকবে।', 'Who looked and when is written down.')} /> : lines.length ? <dl className="facts">{lines.map(([k, x]) => <Fact key={k} name={name[k] ?? k}>{String(x).startsWith('pattern:') ? <Pattern value={String(x)} /> : <span className="code big">{x}</span>}</Fact>)}</dl> : <p>{t('কিছু রাখা নেই।', 'Nothing is kept.')}</p>}
  </Window>
}
export const Fact = ({ name, children }: { name: string; children: ReactNode }) => (children === null || children === undefined || children === '' ? null : <><dt>{name}</dt><dd>{children}</dd></>)

/** A place to write a name with a finger. */
export function Sign({ label, set }: { label: string; set: (b: Blob | null) => void }) {
  const box = useRef<HTMLCanvasElement>(null), at = useRef<[number, number] | null>(null), [some, has] = useState(false)
  useEffect(() => { const c = box.current!; c.width = c.clientWidth * 2; c.height = c.clientHeight * 2 }, [])
  const point = (e: React.PointerEvent): [number, number] => { const r = box.current!.getBoundingClientRect(); return [(e.clientX - r.left) * 2, (e.clientY - r.top) * 2] }
  const done = () => { if (at.current) { at.current = null; box.current!.toBlob((b) => set(b), 'image/png') } }
  return <div className="f"><span className="row"><span className="grow">{label}</span>{some && <button type="button" className="b bare low" onClick={() => { const c = box.current!; c.getContext('2d')!.clearRect(0, 0, c.width, c.height); has(false); set(null) }}>{t('মুছে আবার', 'Clear')}</button>}</span>
    <canvas ref={box} className="sign" role="img" aria-label={label} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); at.current = point(e); has(true) }} onPointerMove={(e) => { if (!at.current) return; const x = box.current!.getContext('2d')!, p = point(e); x.lineWidth = 5; x.lineCap = 'round'; x.strokeStyle = '#15171C'; x.beginPath(); x.moveTo(...at.current); x.lineTo(...p); x.stroke(); at.current = p }} onPointerUp={done} onPointerCancel={done} /></div>
}
/** The pattern that opens a phone: drawn once, or shown again to the technician. */
export function Pattern({ value, set }: { value: string; set?: (v: string) => void }) {
  const [now, put] = useState<number[]>([]), kept = value.startsWith('pattern:') ? value.slice(8).split('-').map(Number) : [], list = now.length ? now : kept
  const xy = (n: number): [number, number] => [32 + ((n - 1) % 3) * 63, 32 + Math.floor((n - 1) / 3) * 63]
  const hit = (e: React.PointerEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 190, y = ((e.clientY - r.top) / r.height) * 190; for (let n = 1; n <= 9; n++) { const [a, b] = xy(n); if (Math.hypot(x - a, y - b) < 24) return n } }
  const add = (n?: number) => n && !now.includes(n) && put([...now, n])
  return <svg className="pattern" viewBox="0 0 190 190" role="img" aria-label={`${t('প্যাটার্ন', 'Pattern')} ${list.join(' ')}`} onPointerDown={(e) => { if (!set) return; e.currentTarget.setPointerCapture(e.pointerId); const n = hit(e); put(n ? [n] : []) }} onPointerMove={(e) => set && now.length > 0 && add(hit(e))} onPointerUp={() => { if (set && now.length > 1) set(`pattern:${now.join('-')}`); put([]) }}>
    {list.length > 1 && <polyline points={list.map((n) => xy(n).join(',')).join(' ')} fill="none" stroke="#15171C" strokeWidth="4" strokeLinejoin="round" />}
    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => { const [a, b] = xy(n); return <g key={n}><circle cx={a} cy={b} r={list.includes(n) ? 11 : 7} fill="#15171C" />{n === list[0] && <circle cx={a} cy={b} r="4" fill="#fff" />}</g> })}
  </svg>
}

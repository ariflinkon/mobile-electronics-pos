import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { beep } from '../lib/device'
import { spaced } from '../lib/imei'
import { codes, letters, warm } from '../lib/scan'
import { d, t } from '../lib/words'
import { I } from './icons'
import { toast } from './parts'

/** The camera. It reads barcodes by itself, and the numbers of a *#06# screen when no barcode is found. Everything happens on the device. */
export type Taken = { text: string; bad?: string }
interface Job { title: string; many?: (code: string) => Taken; end: (codes: string[] | null) => void }
let job: Job | null = null
const ears = new Set<() => void>()
const set = (j: Job | null) => { job = j; ears.forEach((e) => e()) }
/** Asks for one code, or both numbers of a phone when they are seen together. */
export const scan = (title: string) => new Promise<string[] | null>((yes) => set({ title, end: (c) => { set(null); yes(c) } }))
/** Goes on until it is closed; `each` says what a code was taken as, or what is wrong with it. */
export const scanMany = (title: string, each: (code: string) => Taken) => new Promise<void>((yes) => set({ title, many: each, end: () => { set(null); yes() } }))
export function ScanHost() { const j = useSyncExternalStore((e) => { ears.add(e); return () => ears.delete(e) }, () => job); return j && <Camera key={j.title} job={j} /> }

function Camera({ job: j }: { job: Job }) {
  const video = useRef<HTMLVideoElement>(null), seen = useRef(new Map<string, number>()), reading = useRef(false)
  const [problem, fail] = useState(''), [taken, put] = useState<Taken[]>([]), [light, setLight] = useState<boolean | null>(null), [ocr, setOcr] = useState(false), [typed, type] = useState('')
  const track = useRef<MediaStreamTrack | null>(null)
  const count = taken.filter((x) => !x.bad).length

  const got = (list: string[]) => {
    if (!list.length) return
    if (!j.many) { beep(); j.end(list); return }
    for (const code of list) {
      // The same box stays in front of the camera for a while.
      const last = seen.current.get(code); seen.current.set(code, Date.now())
      if (last && Date.now() - last < 4000) continue
      const x = j.many(code); beep(!x.bad); put((all) => [x, ...all])
    }
  }
  const take = useRef(got); take.current = got

  useEffect(() => {
    let alive = true, stream: MediaStream | null = null, timer = 0, rounds = 0
    const canvas = document.createElement('canvas'), x = canvas.getContext('2d', { willReadFrequently: true })!
    const look = async () => {
      const v = video.current
      if (alive && v?.videoWidth && !document.hidden) {
        // Only the part inside the frame, which is quicker and does not read the neighbour's box.
        const w = Math.round(v.videoWidth * 0.9), h = Math.round(v.videoHeight * 0.4)
        canvas.width = w; canvas.height = h
        x.drawImage(v, (v.videoWidth - w) / 2, v.videoHeight * 0.2, w, h, 0, 0, w, h)
        try {
          const found = await codes(x.getImageData(0, 0, w, h))
          if (alive && found.length) { rounds = 0; take.current(found) } else if (++rounds % 14 === 0 && !reading.current) void digits(canvas, false)
        } catch (e) { console.error(e) }
      }
      if (alive) timer = window.setTimeout(look, 130)
    }
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }).then(async (s) => {
      if (!alive) { s.getTracks().forEach((k) => k.stop()); return }
      stream = s; track.current = s.getVideoTracks()[0]
      if ((track.current.getCapabilities?.() as any)?.torch) setLight(false)
      video.current!.srcObject = s; await video.current!.play().catch(() => {})
      void look(); void warm().catch(() => {})
    }).catch(() => fail(t('ক্যামেরা চালু হয়নি। ক্যামেরার অনুমতি দিন, অথবা নিচে নম্বর লিখুন।', 'The camera did not start. Allow it, or type the number below.')))
    if (!navigator.mediaDevices) fail(t('এই ডিভাইসে ক্যামেরা নেই। নিচে নম্বর লিখুন।', 'No camera here. Type the number below.'))
    const back = (e: Event) => { e.preventDefault(); j.end(null) }, key = (e: KeyboardEvent) => { if (e.key === 'Escape') j.end(null) }
    window.addEventListener('goback', back); document.addEventListener('keydown', key)
    return () => { alive = false; clearTimeout(timer); stream?.getTracks().forEach((k) => k.stop()); window.removeEventListener('goback', back); document.removeEventListener('keydown', key) }
  }, [])

  async function digits(source: HTMLCanvasElement, asked: boolean) {
    if (reading.current) return
    reading.current = true; asked && setOcr(true)
    const copy = document.createElement('canvas'); copy.width = source.width; copy.height = source.height; copy.getContext('2d')!.drawImage(source, 0, 0)
    try { const found = await letters(copy); if (found.length) take.current(found); else if (asked) { beep(false); toast(t('IMEI পড়া যায়নি। ফোনটা কাছে ও সোজা ধরুন।', 'No IMEI could be read. Hold the phone closer and straight.'), true) } } catch { if (asked) toast(t('লেখা পড়ার অংশ এখনো নামেনি। একবার নেটে চালু করুন।', 'The reader is not on this device yet. Open it once with internet.'), true) }
    reading.current = false; setOcr(false)
  }
  const now = () => { const v = video.current; if (!v?.videoWidth) return; const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = Math.round(v.videoHeight * 0.6); c.getContext('2d')!.drawImage(v, 0, v.videoHeight * 0.15, v.videoWidth, c.height, 0, 0, c.width, c.height); void digits(c, true) }
  const file = async (f: File | undefined) => { if (!f) return; const found = await codes(f).catch(() => []); if (found.length) got(found); else { const b = await createImageBitmap(f), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d')!.drawImage(b, 0, 0); void digits(c, true) } }

  return <div className="camera" role="dialog" aria-modal="true" aria-label={j.title}>
    <video ref={video} muted playsInline />
    {!problem && <svg className="frame" viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true"><path d="M1 14V1H9M91 1h8v13M99 46v13h-8M9 59H1V46" /></svg>}
    <header><button className="b square" onClick={() => j.end(null)} aria-label={t('বন্ধ করুন', 'Close')}><I of="x" /></button><h2 className="grow">{j.title}</h2>{j.many && <strong className="big num" aria-live="polite">{d(count)}</strong>}{light !== null && <button className="b" aria-pressed={light} onClick={() => { void track.current?.applyConstraints({ advanced: [{ torch: !light } as any] }); setLight(!light) }}>{t('আলো', 'Light')}</button>}</header>
    <footer>
      {problem && <p role="alert">{problem}</p>}
      {j.many && taken.length > 0 && <ul className="taken">{taken.slice(0, 30).map((x, i) => <li key={taken.length - i} className="row"><I of={x.bad ? 'warn' : 'check'} /><span className="code">{spaced(x.text)}</span>{x.bad && <span className="small">{x.bad}</span>}</li>)}</ul>}
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) { got([typed.trim()]); type('') } }}><input className="in code" style={{ color: 'var(--ink)' }} value={typed} onChange={(e) => type(e.target.value)} placeholder={t('অথবা নম্বর লিখুন', 'Or type the number')} aria-label={t('নম্বর', 'Number')} enterKeyHint="done" /><button className="b square" aria-label={t('নিন', 'Take')}><I of="check" /></button></form>
      <div className="row"><button className="b grow" disabled={ocr || !!problem} onClick={now}>{ocr ? t('পড়ছে…', 'Reading…') : t('*#06# স্ক্রিন পড়ুন', 'Read a *#06# screen')}</button><label className="b">{t('ছবি থেকে', 'From a picture')}<input type="file" accept="image/*" hidden onChange={(e) => { void file(e.target.files?.[0]); e.target.value = '' }} /></label>{j.many && <button className="b go grow" onClick={() => j.end(null)}>{t('শেষ', 'Done')}</button>}</div>
    </footer>
  </div>
}

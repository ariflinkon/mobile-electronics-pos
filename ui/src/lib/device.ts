/** What a phone can do and a browser does otherwise. The parts of the phone app are loaded only there. */
export const APP = __APP__
type Phone = typeof import('./phone')
let phone: Phone | null = null
export async function start() { if (__APP__) { phone = await import('./phone'); await phone.start() } }
export const native = () => phone

export function openLink(url: string) {
  if (/^(sms|tel|mailto):/.test(url)) { location.href = url; return }
  if (phone) void phone.openLink(url); else window.open(url, '_blank', 'noopener')
}
export async function copy(text: string) {
  try { await navigator.clipboard.writeText(text) } catch {
    const box = document.createElement('textarea'); box.value = text; box.style.position = 'fixed'; box.style.opacity = '0'; document.body.append(box); box.select(); document.execCommand('copy'); box.remove()
  }
}
/** Hands a file over: to keep on a computer, to send or keep on a phone. */
export async function give(file: Blob, name: string) {
  if (phone) return phone.give(file, name)
  const f = new File([file], name, { type: file.type })
  if (/Android|iPhone|iPad/.test(navigator.userAgent) && navigator.canShare?.({ files: [f] })) return navigator.share({ files: [f], title: name }).catch(() => {})
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}

let sound: AudioContext | null = null
/** One short high tone: taken. Two low ones: look. */
export function beep(good = true) {
  try {
    sound ??= new AudioContext()
    for (const n of good ? [0] : [0, 1]) { const o = sound.createOscillator(), g = sound.createGain(), at = sound.currentTime + n * 0.18; o.frequency.value = good ? 1760 : 330; g.gain.setValueAtTime(0.25, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.14); o.connect(g).connect(sound.destination); o.start(at); o.stop(at + 0.15) }
  } catch { /* no sound */ }
  navigator.vibrate?.(good ? 40 : [80, 60, 80])
}

/** Bangla speech, with what the phone itself has for it. */
export const canHear = () => !!phone || 'webkitSpeechRecognition' in window || 'SpeechRecognition' in window
export function hear(language: 'bn-BD' | 'en-US' = 'bn-BD'): Promise<string> {
  if (phone) return phone.hear(language)
  return new Promise((yes, no) => {
    const R = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition, r = new R()
    r.lang = language; r.interimResults = false; r.maxAlternatives = 1
    r.onresult = (e: any) => yes(e.results[0][0].transcript); r.onerror = (e: any) => no(new Error(e.error)); r.onend = () => yes('')
    r.start()
  })
}

/** A picture made small before it leaves the device, with words across it when it shows who somebody is. */
export async function shrink(file: Blob, most = 1400, mark?: string): Promise<Blob> {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, most / Math.max(image.width, image.height)), c = document.createElement('canvas')
  c.width = Math.round(image.width * scale); c.height = Math.round(image.height * scale)
  const x = c.getContext('2d')!
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(image, 0, 0, c.width, c.height)
  if (mark) {
    const size = Math.max(16, Math.round(c.width / 26))
    x.font = `600 ${size}px 'Google Sans', sans-serif`; x.textAlign = 'center'; x.lineWidth = size / 6
    x.save(); x.translate(c.width / 2, c.height / 2); x.rotate(-Math.PI / 9)
    for (let y = -c.height; y < c.height; y += size * 5) { x.strokeStyle = 'rgba(255,255,255,.45)'; x.fillStyle = 'rgba(21,23,28,.42)'; x.strokeText(mark, 0, y); x.fillText(mark, 0, y) }
    x.restore()
  }
  return new Promise((yes, no) => c.toBlob((b) => (b ? yes(b) : no(new Error('picture'))), 'image/jpeg', 0.8))
}

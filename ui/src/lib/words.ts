/** Two languages, side by side in the code: t('বাংলা', 'English'). */
let en = false
export const speak = (language: string) => { en = language === 'en'; document.documentElement.lang = en ? 'en' : 'bn' }
export const english = () => en
export const t = (bn: string, english: string) => (en ? english : bn)

const BN = '০১২৩৪৫৬৭৮৯'
/** Digits as the reader is used to. Never for an IMEI, a serial number or the number of a memo. */
export const d = (text: string | number) => (en ? String(text) : String(text).replace(/\d/g, (c) => BN[+c]))
/** Whatever somebody types, with English digits. */
export const plain = (text: string) => text.replace(/[০-৯]/g, (c) => String(BN.indexOf(c)))

const grouped = (whole: string) => { const last = whole.slice(-3), front = whole.slice(0, -3); return front ? front.replace(/\B(?=(\d{2})+$)/g, ',') + ',' + last : last }
/** 1,23,456 from paisa. */
export const amount = (paisa: number) => { const p = Math.abs(Math.round(paisa)); return d((paisa < 0 ? '-' : '') + grouped(String(Math.floor(p / 100))) + (p % 100 ? '.' + String(p % 100).padStart(2, '0') : '')) }
export const taka = (paisa: number | null | undefined) => (paisa == null ? '' : `৳ ${amount(paisa)}`)
/** What somebody typed as taka, in paisa; null when it is no amount. */
export const paisa = (text: string): number | null => { const n = plain(text).replace(/[,\s৳]/g, ''); return /^\d+(\.\d{0,2})?$/.test(n) ? Math.round(Number(n) * 100) : null }
export const typed = (value: number | null | undefined) => (value == null ? '' : String(value / 100))

const MONTHS = ['জানু', 'ফেব্রু', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্ট', 'অক্টো', 'নভে', 'ডিসে']
const FULL = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর']
const EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** The day in Dhaka, whatever the clock of the device thinks where it is. */
const dhaka = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit' })
export const today = () => dhaka.format(new Date())
export const dayOf = (at: string | null | undefined) => (at ? (at.length <= 10 ? at : dhaka.format(new Date(at))) : '')
export const plus = (day: string, days: number) => { const x = new Date(`${day}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + days); return x.toISOString().slice(0, 10) }
/** Whole days from the one to the other. */
export const between = (from: string, to: string) => Math.round((Date.parse(`${dayOf(to)}T00:00:00Z`) - Date.parse(`${dayOf(from)}T00:00:00Z`)) / 864e5)
export const date = (at: string | null | undefined, long = false) => {
  const day = dayOf(at); if (!day) return ''
  if (day.length === 7) return `${en ? EN[+day.slice(5) - 1] : FULL[+day.slice(5) - 1]} ${d(day.slice(0, 4))}`
  const [y, m, n] = day.split('-').map(Number)
  return `${d(n)} ${en ? EN[m - 1] : (long ? FULL : MONTHS)[m - 1]} ${d(y)}`
}
export const month = (key: string) => date(key)
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', hour: 'numeric', minute: '2-digit', hour12: true })
/** The part of the day comes before the hour, as people say it: রাত ৯:৩০. */
export const time = (at: string) => {
  const s = clock.format(new Date(at)).toUpperCase(); if (en) return s
  const h = (parseInt(s, 10) % 12) + (s.endsWith('PM') ? 12 : 0)
  return `${h < 4 || h >= 20 ? 'রাত' : h < 6 ? 'ভোর' : h < 12 ? 'সকাল' : h < 15 ? 'দুপুর' : h < 18 ? 'বিকাল' : 'সন্ধ্যা'} ${d(s.replace(/ ?(AM|PM)/, ''))}`
}
export const ago = (at: string | null | undefined) => {
  if (!at) return t('কখনো না', 'never')
  const m = Math.round((Date.now() - Date.parse(at)) / 60000)
  return m < 1 ? t('এইমাত্র', 'just now') : m < 60 ? t(`${d(m)} মিনিট আগে`, `${m} min ago`) : m < 1440 ? t(`${d(Math.floor(m / 60))} ঘণ্টা আগে`, `${Math.floor(m / 60)} h ago`) : t(`${d(Math.floor(m / 1440))} দিন আগে`, `${Math.floor(m / 1440)} days ago`)
}

import { clean } from './imei'
import type { Row } from './keep'
import { latin } from './spoken'
import { all, boot, branch, by, one, setting } from './shop'
import { between, t, today } from './words'

/** What the app knows about goods, pieces and warranties. */
export const CATEGORIES: Record<string, [string, string, 'serial' | 'count']> = {
  phone: ['স্মার্টফোন', 'Smartphone', 'serial'], button: ['বাটন ফোন', 'Feature phone', 'serial'], tablet: ['ট্যাব', 'Tablet', 'serial'], watch: ['স্মার্টওয়াচ', 'Smartwatch', 'serial'], laptop: ['ল্যাপটপ', 'Laptop', 'serial'], tv: ['টিভি', 'TV', 'serial'], fridge: ['ফ্রিজ', 'Fridge', 'serial'], ac: ['এসি', 'AC', 'serial'], washer: ['ওয়াশিং মেশিন', 'Washing machine', 'serial'], appliance: ['অন্য ইলেকট্রনিক্স', 'Other appliance', 'serial'],
  charger: ['চার্জার', 'Charger', 'count'], cable: ['ক্যাবল', 'Cable', 'count'], earphone: ['হেডফোন', 'Earphone', 'count'], cover: ['কভার', 'Cover', 'count'], glass: ['গ্লাস', 'Glass', 'count'], battery: ['ব্যাটারি', 'Battery', 'count'], display: ['ডিসপ্লে', 'Display', 'count'], part: ['পার্টস', 'Part', 'count'], memory: ['মেমোরি ও পেনড্রাইভ', 'Memory', 'count'], other: ['অন্যান্য', 'Other', 'count'],
}
export const PHONES = ['phone', 'button', 'tablet']
export const isPhone = (p: Row | undefined) => !!p && PHONES.includes(p.category)
export const TAGS: Record<string, [string, string]> = { official: ['অফিশিয়াল', 'Official'], unofficial: ['আনঅফিশিয়াল', 'Unofficial'], used: ['ব্যবহৃত', 'Used'], refurbished: ['রিফার্বিশড', 'Refurbished'] }
export const STATUS: Record<string, [string, string]> = { in_stock: ['স্টকে আছে', 'In stock'], sold: ['বিক্রি হয়েছে', 'Sold'], returned: ['ফেরত এসেছে', 'Returned'], claim: ['ক্লেইমে আছে', 'In a claim'], transfer: ['শাখার পথে', 'In transit'], blacklisted: ['ব্ল্যাকলিস্টে', 'Blacklisted'] }
export const ACCOUNTS: Record<string, [string, string]> = { cash: ['নগদ টাকা', 'Cash'], bkash: ['বিকাশ', 'bKash'], nagad: ['নগদ অ্যাপ', 'Nagad'], rocket: ['রকেট', 'Rocket'], bank: ['কার্ড/ব্যাংক', 'Card/bank'] }
export const ROLES: Record<string, [string, string]> = { owner: ['মালিক', 'Owner'], manager: ['ম্যানেজার', 'Manager'], seller: ['সেলসম্যান', 'Salesperson'], technician: ['টেকনিশিয়ান', 'Technician'], collector: ['আদায়কারী', 'Collector'] }
export const KINDS: Record<string, [string, string]> = { replacement: ['রিপ্লেসমেন্ট গ্যারান্টি', 'Replacement'], brand: ['ব্র্যান্ড ওয়ারেন্টি', 'Brand warranty'], shop: ['দোকানের সার্ভিস', 'Shop service'], part: ['পার্টস', 'Part'], repair: ['রিপেয়ার ওয়ারেন্টি', 'Repair warranty'] }
export const said = (list: Record<string, [string, string, ...unknown[]]>, key: string | null | undefined) => (key && list[key] ? t(list[key][0], list[key][1]) : key ?? '')
export const RECEIVED = ['বক্স', 'চার্জার', 'ক্যাবল', 'হেডফোন', 'সিম', 'মেমোরি কার্ড', 'কভার', 'মেমো', 'ওয়ারেন্টি কার্ড']

export const title = (p: Row | undefined) => (p ? [p.brand, p.model, p.ram && p.rom ? `${p.ram}/${p.rom}` : p.rom ?? p.ram, p.color].filter(Boolean).join(' ') : '')
export const short = (p: Row | undefined) => (p ? [p.brand, p.model].filter(Boolean).join(' ') : '')
export const numbers = (u: Row | undefined): string[] => (u ? [u.imei1, u.imei2, u.serial].filter(Boolean) : [])
export const priceOf = (u: Row | undefined, p: Row | undefined): number => u?.price ?? p?.price ?? 0

/** The piece a number stands for now: the newest entry, for a phone can come back. */
export function pieceOf(text: string): Row | undefined {
  const n = clean(text); if (!n) return
  const found = [...by('units', 'imei1', n), ...by('units', 'imei2', n), ...by('units', 'serial', n)]
  const rank = (u: Row) => (u.status === 'sold' || u.status === 'returned' ? 0 : 1)
  const older = new Set(found.map((u) => u.previous).filter(Boolean))
  return found.filter((u) => !older.has(u.id)).sort((a, b) => rank(b) - rank(a) || (a.created_at < b.created_at ? 1 : -1))[0]
}
export const banned = (n: string) => by('blacklist', 'number', clean(n)).find((b) => b.is_active)
export const stockOf = (product: string, where: string | null = branch()): number => { const p = one('products', product); return p?.track === 'serial' ? by('units', 'product', product).filter((u) => u.status === 'in_stock' && !u.missing_at && (!where || u.branch === where)).length : by('stocks', 'product', product).filter((s) => !where || s.branch === where).reduce((s, r) => s + r.qty, 0) }
export const inStock = (where: string | null = branch()) => by('units', 'status', 'in_stock').filter((u) => !where || u.branch === where)

/** Goods for a line of words: all words have to be somewhere in the name, or the barcode is the same. */
export function search(text: string, list = all('products')): Row[] {
  const found = named(text, list)
  // Said in Bangla, written in English.
  return found.length || !/[\u0980-\u09FF]/.test(text) ? found : named(latin(text), list)
}
function named(text: string, list: Row[]): Row[] {
  const code = clean(text), words = text.toLowerCase().split(/\s+/).filter(Boolean)
  const same = list.filter((p) => p.is_active && p.code && clean(p.code) === code)
  if (same.length) return same
  return list.filter((p) => { if (!p.is_active) return false; const name = `${title(p)} ${said(CATEGORIES, p.category)} ${CATEGORIES[p.category]?.[1]} ${(p.fits ?? []).join(' ')}`.toLowerCase(); return words.every((w) => name.includes(w)) }).sort((a, b) => title(a).localeCompare(title(b)))
}

// ---------------------------------------------------------------- NEIR

export const neir = (key: string): { key: string; tone: 'good' | 'warn' | 'bad'; bn: string; en: string } => boot.neir.statuses.find((s: any) => s.key === key) ?? { key, tone: 'warn', bn: 'যাচাই বাকি', en: 'Not checked' }
export const pending = () => inStock().filter((u) => isPhone(one('products', u.product)) && neir(u.neir).tone !== 'good')

// ---------------------------------------------------------------- warranty

export const left = (w: Row) => between(today(), w.ends_on)
/** How full the battery is, and its colour. */
export function charge(w: Row): { days: number; share: number; tone: 'good' | 'warn' | 'bad' } {
  const days = w.void_reason ? -1 : left(w), whole = Math.max(1, between(w.starts_on, w.ends_on))
  return { days, share: Math.max(0, Math.min(1, days / whole)), tone: days < 0 ? 'bad' : days <= (setting('warranty_notice') ?? 15) ? 'warn' : 'good' }
}
export const warranties = (u: Row) => by('warranties', 'unit', u.id).sort((a, b) => (a.ends_on < b.ends_on ? -1 : 1))
export const saleOf = (u: Row): Row | undefined => { const item = by('sale_items', 'unit', u.id).filter((i) => i.returned < i.qty).at(-1) ?? by('sale_items', 'unit', u.id).at(-1); return one('sales', item?.sale) }
export const stuckDays = (c: Row) => between(c.moved_at, today())

// ---------------------------------------------------------------- instalments

export const parts = (loan: string) => by('instalments', 'loan', loan).sort((a, b) => a.n - b.n)
export const next = (loan: string) => parts(loan).find((i) => i.paid < i.amount)
export const fee = (loan: Row, i: Row, day = today()) => Math.max(0, Math.min(Math.max(0, between(i.due_on, i.paid >= i.amount ? i.paid_on ?? day : day)) * loan.fee_day, loan.fee_max) - i.fee_paid - i.fee_waived)
export const toneOf = (i: Row): 'good' | 'warn' | 'bad' => (i.paid >= i.amount ? 'good' : i.due_on < today() ? 'bad' : 'warn')
export const billOf = (r: Row) => Math.max(0, r.service + r.parts_price - r.discount)

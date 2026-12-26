import { all, boot } from './shop'

/** Numbers of papers. The letters of the device stand in front, so two phones without internet never write the same number. */
const LETTER = { sales: '', quotes: 'Q', claims: 'C', repairs: 'R', receipts: 'M' }
const front = () => {
  if (boot.device?.prefix) return boot.device.prefix as string
  let own = localStorage.getItem('gadget-prefix')
  if (!own) { own = `X${Array.from(crypto.getRandomValues(new Uint8Array(2)), (n) => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[n % 24]).join('')}`; localStorage.setItem('gadget-prefix', own) }
  return own
}
export function nextNo(of: keyof typeof LETTER): string {
  const start = `${front()}-${LETTER[of]}`, key = `gadget-no-${start}`
  const used = of === 'receipts' ? 0 : all(of).reduce((m, r) => (String(r.no).startsWith(start) ? Math.max(m, parseInt(String(r.no).slice(start.length), 10) || 0) : m), 0)
  const n = Math.max(Number(localStorage.getItem(key)) || 0, used) + 1
  localStorage.setItem(key, String(n))
  return `${start}${String(n).padStart(4, '0')}`
}
const SIGNS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
/** 32 letters nobody can guess, for the link of a customer. */
export const token = () => { let text = ''; while (text.length < 32) for (const n of crypto.getRandomValues(new Uint8Array(48))) if (n < 224 && text.length < 32) text += SIGNS[n % 56]; return text }

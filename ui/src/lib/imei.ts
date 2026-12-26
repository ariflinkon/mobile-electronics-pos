import { plain } from './words'

export const clean = (text: string | null | undefined) => plain(text ?? '').replace(/[\s/.\-]+/g, '').toUpperCase()
/** The last digit of an IMEI checks the others (Luhn). */
export const valid = (imei: string) => /^\d{15}$/.test(imei) && !/^(\d)\1{14}$/.test(imei) && [...imei].reduce((sum, c, n) => { const x = +c * ((n % 2) + 1); return sum + (x > 9 ? x - 9 : x) }, 0) % 10 === 0
/** 35 6938 035643 809, easier to read out and to compare with the box. */
export const spaced = (number: string) => (/^\d{15}$/.test(number) ? `${number.slice(0, 2)} ${number.slice(2, 6)} ${number.slice(6, 12)} ${number.slice(12)}` : number)

/** Reads the numbers out of the text a camera saw on a *#06# screen or a sticker. Letters that look like digits are put right, and only what passes the check counts. */
export function read(text: string): string[] {
  const found: string[] = []
  for (const line of text.split(/\n/)) {
    const digits = line.replace(/[OoQD]/g, '0').replace(/[Il|]/g, '1').replace(/S/g, '5').replace(/B/g, '8').replace(/[^0-9]+/g, (gap) => (gap.length <= 2 ? '' : ' '))
    for (const run of digits.split(' ')) for (let i = 0; i + 15 <= run.length; i++) { const n = run.slice(i, i + 15); if (valid(n) && !found.includes(n)) { found.push(n); i += 14 } }
  }
  return found.slice(0, 2)
}
/** What a barcode on a box says: an IMEI alone, or inside a longer text. */
export const inside = (text: string) => { const c = clean(text); return valid(c) ? c : (c.match(/\d{15,}/g) ?? []).flatMap((run) => Array.from({ length: run.length - 14 }, (_, i) => run.slice(i, i + 15))).find(valid) ?? c }

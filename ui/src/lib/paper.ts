import QRCode from 'qrcode'
import { bars } from './bars'
import { give, native } from './device'
import { chosen, FONTS } from './letters'
import { meta } from './keep'

/**
 * Every paper of the shop is a list of blocks. They are drawn as a picture, so Bangla is right on each printer: on A4 pages that become a PDF, or on a
 * narrow strip for a thermal printer.
 */
export type Block =
  | { is: 'head'; name: string; lines: string[]; logo?: string | null; right?: [string, string][]; title?: string }
  | { is: 'title'; text: string }
  | { is: 'text'; text: string; bold?: boolean; small?: boolean; center?: boolean }
  | { is: 'pairs'; list: [string, string][]; two?: boolean }
  | { is: 'items'; list: { name: string; sub?: string[]; qty: string; price: string; total: string }[]; head: [string, string, string, string] }
  | { is: 'table'; head: string[]; rows: string[][]; right: boolean[]; foot?: string[] }
  | { is: 'sums'; list: [string, string, boolean?][] }
  | { is: 'line' }
  | { is: 'gap'; by: number }
  | { is: 'qr'; text: string; words: string }
  | { is: 'bars'; text: string }
  | { is: 'pictures'; list: { image: Blob; words: string }[] }
  | { is: 'signs'; list: { image?: Blob | null; words: string }[] }
export interface Paper { name: string; blocks: Block[]; wide?: boolean }

interface Piece { h: number; draw: (x: CanvasRenderingContext2D, top: number) => void; alone?: boolean }
type Drawable = ImageBitmap | HTMLImageElement
const INK = '#15171C', SOFT = '#5B616C', RULE = '#C9CED6'

class Sheet {
  readonly x: CanvasRenderingContext2D
  readonly pieces: Piece[] = []
  constructor(readonly w: number, readonly em: number, readonly slim: boolean) { this.x = document.createElement('canvas').getContext('2d')! }
  font(size = 1, bold = false, heading = false) { return `${bold ? 700 : 400} ${Math.round(this.em * size)}px '${FONTS[heading ? chosen.heading : chosen.body].name}', 'Google Sans', sans-serif` }
  wrap(text: string, font: string, width: number): string[] {
    this.x.font = font
    const lines: string[] = []
    for (const part of text.split('\n')) {
      let line = ''
      for (const word of part.split(' ')) {
        const next = line ? `${line} ${word}` : word
        if (this.x.measureText(next).width <= width || !line) line = next; else { lines.push(line); line = word }
        // A word longer than the paper, such as a link.
        while (this.x.measureText(line).width > width && line.length > 1) { let n = line.length; while (n > 1 && this.x.measureText(line.slice(0, n)).width > width) n--; lines.push(line.slice(0, n)); line = line.slice(n) }
      }
      lines.push(line)
    }
    return lines
  }
  put(h: number, draw: Piece['draw'], alone = false) { this.pieces.push({ h, draw, alone }) }
  text(text: string, o: { size?: number; bold?: boolean; heading?: boolean; color?: string; align?: 'left' | 'right' | 'center'; left?: number; width?: number } = {}) {
    const font = this.font(o.size, o.bold, o.heading), left = o.left ?? 0, width = o.width ?? this.w - left, high = this.em * (o.size ?? 1) * 1.55
    for (const line of this.wrap(text, font, width)) this.put(high, (x, top) => { x.font = font; x.fillStyle = this.slim ? '#000' : o.color ?? INK; x.textAlign = o.align ?? 'left'; x.textBaseline = 'middle'; x.fillText(line, o.align === 'right' ? left + width : o.align === 'center' ? left + width / 2 : left, top + high / 2) })
  }
  rule(color = RULE, thick = 1) { this.put(this.em * 0.7, (x, top) => { x.fillStyle = this.slim ? '#000' : color; if (this.slim) for (let i = 0; i < this.w; i += 8) x.fillRect(i, top + this.em * 0.35, 5, 2); else x.fillRect(0, top + this.em * 0.35, this.w, thick * 2) }) }
  gap(by: number) { this.put(this.em * by, () => {}) }
  /** Cells side by side, each with as many lines as it needs. */
  row(cells: { text: string; left: number; width: number; right?: boolean; bold?: boolean; small?: boolean; soft?: boolean }[], o: { back?: string; rule?: boolean; pad?: number } = {}) {
    const pad = this.em * (o.pad ?? 0.25)
    const made = cells.map((c) => { const font = this.font(c.small ? 0.84 : 1, c.bold); return { ...c, font, high: this.em * (c.small ? 0.84 : 1) * 1.5, lines: this.wrap(c.text, font, c.width) } })
    const h = Math.max(...made.map((c) => c.lines.length * c.high)) + pad * 2
    this.put(h, (x, top) => {
      if (o.back && !this.slim) { x.fillStyle = o.back; x.fillRect(0, top, this.w, h) }
      for (const c of made) { x.font = c.font; x.fillStyle = this.slim ? '#000' : c.soft ? SOFT : INK; x.textAlign = c.right ? 'right' : 'left'; x.textBaseline = 'middle'; c.lines.forEach((line, i) => x.fillText(line, c.right ? c.left + c.width : c.left, top + pad + c.high * (i + 0.5))) }
      if (o.rule) { x.fillStyle = this.slim ? '#000' : RULE; x.fillRect(0, top + h - 1, this.w, 1) }
    })
  }
}

const bitmap = (b: Blob) => createImageBitmap(b)
async function remote(url: string): Promise<Drawable | null> { try { return await bitmap(await (await fetch(url)).blob()) } catch { return null } }

async function lay(paper: Paper, w: number, em: number, slim: boolean): Promise<Piece[]> {
  const s = new Sheet(w, em, slim)
  for (const b of paper.blocks) {
    if (b.is === 'head') {
      const logo = b.logo ? await remote(b.logo) : null
      if (slim) {
        if (logo) { const h = em * 3.2, lw = Math.min(w * 0.7, (logo.width / logo.height) * h); s.put(h + 6, (x, top) => x.drawImage(logo, (w - lw) / 2, top, lw, h)) }
        s.text(b.name, { size: 1.4, bold: true, heading: true, align: 'center' })
        for (const line of b.lines) s.text(line, { size: 0.9, align: 'center' })
        s.rule(); if (b.title) s.text(b.title, { bold: true, align: 'center' })
        for (const [k, v] of b.right ?? []) s.text(`${k}: ${v}`)
      } else {
        const half = w * 0.6, side = w * 0.36, left = new Sheet(half, em, false), right = new Sheet(side, em, false)
        let shift = 0
        if (logo) { const h = em * 3.6; shift = Math.min(em * 7, (logo.width / logo.height) * h) + em }
        left.text(b.name, { size: 1.7, bold: true, heading: true, left: shift }); for (const line of b.lines) left.text(line, { size: 0.92, color: SOFT, left: shift })
        if (b.title) right.text(b.title, { size: 1.3, bold: true, heading: true, align: 'right' }); for (const [k, v] of b.right ?? []) right.text(`${k}: ${v}`, { size: 0.95, align: 'right' })
        const high = (p: Piece[]) => p.reduce((sum, q) => sum + q.h, 0), h = Math.max(high(left.pieces), high(right.pieces), logo ? em * 3.8 : 0)
        s.put(h, (x, top) => { if (logo) x.drawImage(logo, 0, top + em * 0.2, shift - em, ((shift - em) * logo.height) / logo.width); let y = top; for (const p of left.pieces) { p.draw(x, y); y += p.h } x.save(); x.translate(w - side, 0); y = top; for (const p of right.pieces) { p.draw(x, y); y += p.h } x.restore() })
        s.gap(0.4); s.put(4, (x, top) => { x.fillStyle = INK; x.fillRect(0, top, w, 4) }); s.gap(0.7)
      }
    } else if (b.is === 'title') { s.gap(slim ? 0.2 : 0.5); s.text(b.text, { size: slim ? 1.1 : 1.15, bold: true, heading: true, align: slim ? 'center' : 'left' }); s.gap(0.1) }
    else if (b.is === 'text') s.text(b.text, { size: b.small ? 0.84 : 1, bold: b.bold, align: b.center ? 'center' : 'left', color: b.small ? SOFT : INK })
    else if (b.is === 'pairs') {
      const list = b.list.filter(([, v]) => v), two = b.two && !slim, col = two ? w / 2 : w, key = slim ? w * 0.36 : em * 7.5
      for (let i = 0; i < list.length; i += two ? 2 : 1) s.row(list.slice(i, i + (two ? 2 : 1)).flatMap(([k, v], n) => [{ text: k, left: n * col, width: key - em * 0.4, soft: true }, { text: v, left: n * col + key, width: col - key - em }]), { pad: 0.08 })
    } else if (b.is === 'items') {
      if (slim) for (const i of b.list) { s.text(i.name, { bold: true }); for (const line of i.sub ?? []) s.text(line, { size: 0.9 }); s.row([{ text: `${i.qty} × ${i.price}`, left: 0, width: w * 0.6 }, { text: i.total, left: w * 0.6, width: w * 0.4, right: true, bold: true }], { pad: 0.05 }) }
      else {
        const q = em * 3.5, p = em * 7, c = [em * 0.5, w - q - p * 2 - em, w - p * 2 - em * 0.5, w - p - em * 0.5]
        const cells = (name: string, qty: string, price: string, total: string, bold = false) => [{ text: name, left: c[0], width: c[1] - em, bold }, { text: qty, left: c[1], width: q, right: true, bold }, { text: price, left: c[2], width: p, right: true, bold }, { text: total, left: c[3], width: p, right: true, bold }]
        s.row(cells(...b.head, true), { back: '#E9ECF1', pad: 0.35 })
        for (const i of b.list) { s.row(cells(i.name, i.qty, i.price, i.total), { pad: 0.3, rule: !i.sub?.length }); (i.sub ?? []).forEach((line, n, l) => s.row([{ text: line, left: c[0], width: c[1] - em, small: true, soft: true }], { pad: n === l.length - 1 ? 0.2 : 0.02, rule: n === l.length - 1 })) }
      }
    } else if (b.is === 'table') {
      s.x.font = s.font(0.84, true)
      // As wide as what stands in a column, then stretched or squeezed to the paper.
      const need = b.head.map((h, i) => Math.min(w * 0.4, Math.max(s.x.measureText(h).width, ...b.rows.slice(0, 200).map((r) => s.x.measureText(r[i] ?? '').width)) + em * 1.1)), all = need.reduce((x, y) => x + y, 0)
      const wide = need.map((n) => (n * w) / all), at = wide.map((_, i) => wide.slice(0, i).reduce((x, y) => x + y, 0))
      const cells = (r: string[], bold = false) => r.map((text, i) => ({ text: text ?? '', left: at[i] + em * 0.35, width: wide[i] - em * 0.7, right: b.right[i], small: true, bold }))
      s.row(cells(b.head, true), { back: '#E9ECF1', pad: 0.3 }); for (const r of b.rows) s.row(cells(r), { rule: true, pad: 0.2 }); if (b.foot) s.row(cells(b.foot, true), { back: '#F2F4F7', pad: 0.3 })
    } else if (b.is === 'sums') { const left = slim ? 0 : w * 0.52; s.gap(0.2); for (const [k, v, bold] of b.list) s.row([{ text: k, left, width: (w - left) * 0.55, bold }, { text: v, left: left + (w - left) * 0.5, width: (w - left) * 0.5 - (slim ? 0 : em * 0.5), right: true, bold }], { pad: bold ? 0.2 : 0.06 }) }
    else if (b.is === 'line') s.rule()
    else if (b.is === 'gap') s.gap(b.by)
    else if (b.is === 'qr') {
      const c = document.createElement('canvas'), size = Math.round(slim ? w * 0.46 : em * 7)
      await QRCode.toCanvas(c, b.text, { width: size, margin: 1, errorCorrectionLevel: 'M' })
      if (slim) { s.put(size + 4, (x, top) => x.drawImage(c, (w - size) / 2, top, size, size)); s.text(b.words, { size: 0.9, align: 'center' }) }
      else { const side = new Sheet(w * 0.6, em, false); side.text(b.words, { size: 0.92, color: SOFT }); s.put(size, (x, top) => { x.drawImage(c, 0, top, size, size); x.save(); x.translate(size + em, 0); let y = top + em * 0.8; for (const p of side.pieces) { p.draw(x, y); y += p.h } x.restore() }) }
    } else if (b.is === 'bars') { const list = bars(b.text), one = Math.max(1, Math.floor((slim ? w * 0.9 : em * 16) / list.reduce((x, y) => x + y, 0))), h = em * 2.2; s.put(h + 8, (x, top) => { x.fillStyle = '#000'; let left = slim ? (w - one * list.reduce((p, q) => p + q, 0)) / 2 : 0; list.forEach((n, i) => { if (i % 2 === 0) x.fillRect(left, top, n * one, h); left += n * one }) }) }
    else if (b.is === 'pictures') {
      const each = slim ? 1 : 3, gap = em, size = (w - gap * (each - 1)) / each, high = size * 0.75
      for (let i = 0; i < b.list.length; i += each) { const row = await Promise.all(b.list.slice(i, i + each).map(async (p) => ({ ...p, image: await bitmap(p.image) }))); s.put(high + em * 2, (x, top) => row.forEach((p, n) => { const f = Math.min(size / p.image.width, high / p.image.height), left = n * (size + gap); x.drawImage(p.image, left, top, p.image.width * f, p.image.height * f); x.font = s.font(0.84); x.fillStyle = SOFT; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(p.words, left, top + p.image.height * f + em * 0.8) })) }
    } else if (b.is === 'signs') {
      const n = b.list.length, size = w / n, made = await Promise.all(b.list.map(async (p) => ({ ...p, image: p.image ? await bitmap(p.image) : null }))), h = em * 6
      s.put(h, (x, top) => made.forEach((p, i) => { const left = i * size; if (p.image) { const f = Math.min((size * 0.8) / p.image.width, (em * 3.4) / p.image.height); x.drawImage(p.image, left, top + em * 3.8 - p.image.height * f, p.image.width * f, p.image.height * f) } x.fillStyle = INK; x.fillRect(left, top + em * 4, size * 0.8, 2); x.font = s.font(0.9); x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(p.words, left, top + em * 4.8) }))
    }
  }
  return s.pieces
}

const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true })!; x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); return [c, x] as const }

export async function pages(paper: Paper): Promise<HTMLCanvasElement[]> {
  const [W, H] = paper.wide ? [2339, 1654] : [1654, 2339], edge = 118
  const list: HTMLCanvasElement[] = []
  let x: CanvasRenderingContext2D, y = H
  for (const p of await lay(paper, W - edge * 2, 27, false)) {
    if (y + p.h > H - edge) { const [c, next] = canvas(W, H); list.push(c); x = next; x.translate(edge, 0); y = edge }
    p.draw(x!, y); y += p.h
  }
  return list
}
export async function strip(paper: Paper, mm: 58 | 80): Promise<HTMLCanvasElement> {
  const w = mm === 80 ? 576 : 384, list = await lay(paper, w, mm === 80 ? 24 : 21, true)
  const [c, x] = canvas(w, Math.ceil(list.reduce((s, p) => s + p.h, 0)) + 8)
  let y = 0; for (const p of list) { p.draw(x, y); y += p.h }
  return c
}

/** A PDF with one picture on each page, written by hand: it needs nothing else. */
export async function pdf(paper: Paper): Promise<Blob> {
  const out: BlobPart[] = [], at: number[] = []
  let size = 0
  const add = (part: string | Uint8Array<ArrayBuffer>) => { const b = typeof part === 'string' ? new TextEncoder().encode(part) : part; out.push(b); size += b.length }
  const object = (n: number, ...parts: (string | Uint8Array<ArrayBuffer>)[]) => { at[n] = size; add(`${n} 0 obj\n`); parts.forEach(add); add('\nendobj\n') }
  const list = await pages(paper), [w, h] = paper.wide ? [842, 595] : [595, 842]
  add('%PDF-1.4\n')
  object(1, '<</Type/Catalog/Pages 2 0 R>>')
  object(2, `<</Type/Pages/Count ${list.length}/Kids[${list.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`)
  for (const [i, c] of list.entries()) {
    const n = 3 + i * 3, jpeg = new Uint8Array(await (await new Promise<Blob>((yes) => c.toBlob((b) => yes(b!), 'image/jpeg', 0.86))).arrayBuffer()), draw = `q ${w} 0 0 ${h} 0 0 cm /P Do Q`
    object(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Resources<</XObject<</P ${n + 1} 0 R>>>>/Contents ${n + 2} 0 R>>`)
    object(n + 1, `<</Type/XObject/Subtype/Image/Width ${c.width}/Height ${c.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpeg.length}>>stream\n`, jpeg, '\nendstream')
    object(n + 2, `<</Length ${draw.length}>>stream\n${draw}\nendstream`)
  }
  const start = size
  add(`xref\n0 ${at.length}\n0000000000 65535 f \n${at.slice(1).map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${at.length}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`)
  return new Blob(out, { type: 'application/pdf' })
}

/** The dots for a thermal printer (ESC/POS), in short bands so that a small printer keeps up. */
export function dots(c: HTMLCanvasElement): Uint8Array {
  const { width: w, height: h } = c, data = c.getContext('2d')!.getImageData(0, 0, w, h).data, row = Math.ceil(w / 8), out: number[] = [0x1b, 0x40]
  for (let y = 0; y < h; y += 128) {
    const n = Math.min(128, h - y)
    out.push(0x1d, 0x76, 0x30, 0, row & 255, row >> 8, n & 255, n >> 8)
    for (let j = y; j < y + n; j++) for (let b = 0; b < row; b++) { let byte = 0; for (let k = 0; k < 8; k++) { const i = (j * w + b * 8 + k) * 4; if (b * 8 + k < w && data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11 < 150) byte |= 128 >> k } out.push(byte) }
  }
  out.push(0x1b, 0x64, 4, 0x1d, 0x56, 1)
  return new Uint8Array(out)
}

// ---------------------------------------------------------------- out of the app

export interface PrinterChoice { width: 58 | 80; address?: string; name?: string }
export const printer = { get: () => meta.get<PrinterChoice>('printer'), set: (p: PrinterChoice) => meta.put('printer', p) }
const file = (name: string, end: string) => `${name.replace(/[\\/:*?"<>|]+/g, '-')}.${end}`
export const sharePdf = async (p: Paper) => give(await pdf(p), file(p.name, 'pdf'))

export async function printA4(p: Paper) {
  const phone = native()
  if (phone) return phone.print(await pdf(p), p.name)
  return inFrame((await pages(p)).map((c) => c.toDataURL('image/jpeg', 0.9)), p.wide ? 'A4 landscape' : 'A4', p.name)
}
export async function printSmall(p: Paper, to: PrinterChoice) {
  const c = await strip(p, to.width), phone = native()
  if (phone && to.address) return phone.send(to.address, dots(c))
  return inFrame([c.toDataURL('image/png')], `${to.width}mm ${Math.ceil((c.height / c.width) * (to.width === 80 ? 72 : 48)) + 8}mm`, p.name)
}
/** The print window of the browser, with pictures in the size of the paper. */
function inFrame(images: string[], size: string, name: string): Promise<void> {
  return new Promise((yes) => {
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
    f.srcdoc = `<!doctype html><title>${name.replace(/[<&]/g, '')}</title><style>@page{size:${size};margin:0}body{margin:0}img{display:block;width:100%;break-after:page}img:last-child{break-after:auto}</style>${images.map((i) => `<img src="${i}">`).join('')}`
    f.onload = () => { const w = f.contentWindow!; w.onafterprint = () => { f.remove(); yes() }; w.focus(); w.print(); setTimeout(yes, 1500); setTimeout(() => f.remove(), 120000) }
    document.body.append(f)
  })
}

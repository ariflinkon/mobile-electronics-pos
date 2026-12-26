import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

/** Excel files, read and written here: they are only a few small XML files in a zip. */
const esc = (v: unknown) => String(v).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
const letter = (n: number): string => (n < 26 ? '' : letter(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + (n % 26))
/** Numbers stay numbers; whatever is text, such as an IMEI, stays text and does not turn into 3.5E+14. */
export function xlsx(rows: (string | number | null)[][], name = 'Sheet1'): Blob {
  const body = rows.map((r, y) => `<row r="${y + 1}">${r.map((v, x) => (v === null || v === '' ? '' : typeof v === 'number' ? `<c r="${letter(x)}${y + 1}"${y === 0 ? ' s="1"' : ''}><v>${v}</v></c>` : `<c r="${letter(x)}${y + 1}" t="inlineStr"${y === 0 ? ' s="1"' : ''}><is><t xml:space="preserve">${esc(v)}</t></is></c>`)).join('')}</row>`).join('')
  const wide = (rows[0] ?? []).map((_, x) => Math.min(40, 4 + Math.max(...rows.slice(0, 300).map((r) => String(r[x] ?? '').length))))
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/relationships'
  const files = {
    '[Content_Types].xml': `${X}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': `${X}<Relationships xmlns="${P}"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${X}<workbook xmlns="${M}" xmlns:r="${R}"><sheets><sheet name="${esc(name).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${X}<Relationships xmlns="${P}"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${X}<styleSheet xmlns="${M}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0"/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': `${X}<worksheet xmlns="${M}"><cols>${wide.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${body}</sheetData></worksheet>`,
  }
  return new Blob([zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))) as Uint8Array<ArrayBuffer>], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
/** A cell that begins like a formula gets a quote before it, so a spreadsheet does not run it. */
export const csv = (rows: (string | number | null)[][]) => new Blob(['\ufeff' + rows.map((r) => r.map((v) => { const s = typeof v === 'string' && /^[=+\-@\t]/.test(v) ? `'${v}` : String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }).join(',')).join('\r\n')], { type: 'text/csv' })

export function fromCsv(text: string): string[][] {
  const rows: string[][] = [[]]; let cell = '', quoted = false
  const comma = (text.split('\n')[0].match(/\t/g)?.length ?? 0) > 0 ? '\t' : (text.split('\n')[0].match(/;/g)?.length ?? 0) > (text.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ','
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false } else cell += c }
    else if (c === '"') quoted = true; else if (c === comma) { rows.at(-1)!.push(cell); cell = '' } else if (c === '\n') { rows.at(-1)!.push(cell); cell = ''; rows.push([]) } else if (c !== '\r') cell += c
  }
  rows.at(-1)!.push(cell)
  return rows.filter((r) => r.some((v) => v.trim()))
}
export function fromXlsx(bytes: Uint8Array): string[][] {
  const zip = unzipSync(bytes, { filter: (f) => /sharedStrings\.xml$|worksheets\/sheet1\.xml$|worksheets\/[^/]+\.xml$/.test(f.name) && f.originalSize < 60_000_000 })
  const xml = (name: string) => new DOMParser().parseFromString(strFromU8(zip[name]), 'application/xml')
  const words = zip['xl/sharedStrings.xml'] ? [...xml('xl/sharedStrings.xml').getElementsByTagName('si')].map((s) => [...s.getElementsByTagName('t')].map((x) => x.textContent).join('')) : []
  const first = Object.keys(zip).filter((n) => n.includes('worksheets/')).sort()[0]
  return [...xml(first).getElementsByTagName('row')].map((r) => {
    const row: string[] = []
    for (const c of r.getElementsByTagName('c')) {
      const x = [...(c.getAttribute('r') ?? 'A').replace(/\d/g, '')].reduce((s, l) => s * 26 + l.charCodeAt(0) - 64, 0) - 1, kind = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]?.textContent ?? ''
      // A long number may have been stored as 3.569E+14.
      row[x] = kind === 's' ? words[+v] ?? '' : kind === 'inlineStr' ? [...c.getElementsByTagName('t')].map((e) => e.textContent).join('') : /e\+/i.test(v) ? BigInt(Math.round(Number(v))).toString() : v
    }
    return Array.from(row, (v) => v ?? '')
  }).filter((r) => r.some((v) => v.trim()))
}
export const readFile = async (f: File): Promise<string[][]> => (/\.xlsx$/i.test(f.name) ? fromXlsx(new Uint8Array(await f.arrayBuffer())) : fromCsv(await f.text()))

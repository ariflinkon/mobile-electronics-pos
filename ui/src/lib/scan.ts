import wasm from 'zxing-wasm/reader/zxing_reader.wasm?url'
import { inside, read } from './imei'

/** Barcodes and the *#06# screen, read on the device itself and without internet. */
let reader: Promise<typeof import('zxing-wasm/reader')> | null = null
const zxing = () => (reader ??= import('zxing-wasm/reader').then((z) => { z.prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? new URL(wasm, import.meta.url).href : prefix + path) } }); return z }))
export async function codes(image: ImageData | Blob): Promise<string[]> {
  const found = await (await zxing()).readBarcodes(image, { formats: ['Code128', 'Code39', 'Code93', 'EAN13', 'EAN8', 'UPCA', 'UPCE', 'ITF', 'QRCode', 'DataMatrix'], tryHarder: true, maxNumberOfSymbols: 6 })
  return found.filter((r) => r.isValid).map((r) => (r.format === 'QRCode' && /^https?:/.test(r.text) ? r.text : inside(r.text)))
}

let worker: Promise<import('tesseract.js').Worker> | null = null
/** Loading the reader takes a moment, so the scanner starts with it as soon as it is opened. */
export const warm = () => (worker ??= import('tesseract.js').then(async ({ createWorker, OEM, PSM }) => {
  const at = new URL(__APP__ ? '/ocr/' : `${document.baseURI}build/ocr/`, location.href).href
  const w = await createWorker('eng', OEM.LSTM_ONLY, { workerPath: `${at}worker.min.js`, corePath: `${at}tesseract-core-lstm.wasm.js`, langPath: at.slice(0, -1), workerBlobURL: false })
  await w.setParameters({ tessedit_char_whitelist: '0123456789IMEI/SN: ', tessedit_pageseg_mode: PSM.SPARSE_TEXT })
  return w
}).catch((e) => { worker = null; throw e }))
export async function letters(image: Blob | HTMLCanvasElement): Promise<string[]> { return read((await (await warm()).recognize(image)).data.text) }

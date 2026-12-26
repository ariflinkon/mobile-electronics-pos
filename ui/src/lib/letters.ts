import list from '../fonts.json'
import { BASE } from './api'
import { fonts as kept } from './keep'

/** Letters come from our own server and stay on the device. The phone app carries Google Sans and Baloo Da 2 inside. */
type Font = { name: string; heading?: boolean; files: { file: string; weight: string; set: string }[] }
export const FONTS = list.fonts as unknown as Record<string, Font>
const INSIDE = ['google', 'baloo']
const loaded = new Map<string, Promise<void>>()

async function bytes(key: string, file: string): Promise<ArrayBuffer> {
  const have = await kept.get(file)
  if (have) return have
  const answer = await fetch(__APP__ && INSIDE.includes(key) ? `/fonts/${file}` : `${BASE}/fonts/${file}`)
  if (!answer.ok) throw new Error(file)
  const got = await answer.arrayBuffer()
  await kept.put(file, got)
  return got
}
export function load(key: string): Promise<void> {
  const font = FONTS[key]
  if (!font) return Promise.resolve()
  const had = loaded.get(key)
  if (had) return had
  const work = Promise.all(font.files.map(async ({ file, weight, set }) => { document.fonts.add(await new FontFace(font.name, await bytes(key, file), { weight, unicodeRange: (list.ranges as Record<string, string>)[set] }).load()) })).then(() => {})
  loaded.set(key, work)
  // Without internet it is tried again next time.
  work.catch(() => loaded.delete(key))
  return work
}

export const chosen = { body: 'google', heading: 'google', main: '#0B4FD8' }
export const SIZES: Record<string, string> = { small: '14.5px', normal: '16px', large: '18.5px' }
export async function setLetters(body: string, heading: string, size: string, main?: string) {
  const root = document.documentElement.style
  Object.assign(chosen, { body, heading }, main ? { main } : {})
  // Google Sans stands behind every choice: numbers of phones are always written in it.
  root.setProperty('--body', `'${FONTS[body]?.name}', 'Google Sans'`)
  root.setProperty('--heading', `'${FONTS[heading]?.name}', '${FONTS[body]?.name}', 'Google Sans'`)
  root.setProperty('--size', SIZES[size] ?? SIZES.normal)
  if (main) root.setProperty('--main', main)
  await Promise.allSettled([load('google'), load(body), load(heading)])
}

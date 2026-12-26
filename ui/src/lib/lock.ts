import { meta } from './keep'

/** The PIN of this device. It opens the app again after a while, also without internet. Only a slow hash of it is kept. */
interface Lock { salt: Uint8Array<ArrayBuffer>; hash: string; finger: boolean; misses: number; until: number }
let lock: Lock | null = null
export const PATIENCE = 120_000
const hash = async (pin: string, salt: Uint8Array<ArrayBuffer>) => { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']); return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 200_000 }, k, 256)))) }
const save = () => meta.put('lock', lock)
export async function loadLock() { lock = (await meta.get<Lock>('lock')) ?? null }
export const locked = () => !!lock
export const byFinger = () => !!lock?.finger
export async function setLock(pin: string | null, finger = false) { if (!pin) { lock = null; await meta.drop('lock'); return } const salt = crypto.getRandomValues(new Uint8Array(16)); lock = { salt, hash: await hash(pin, salt), finger, misses: 0, until: 0 }; await save() }
export async function setFinger(finger: boolean) { if (lock) { lock = { ...lock, finger }; await save() } }
/** Milliseconds to wait after too many wrong ones, else whether it was right. */
export async function tryPin(pin: string): Promise<boolean | number> {
  if (!lock) return true
  if (lock.until > Date.now()) return lock.until - Date.now()
  if ((await hash(pin, lock.salt)) === lock.hash) { lock = { ...lock, misses: 0 }; await save(); return true }
  const misses = lock.misses + 1
  lock = { ...lock, misses: misses % 5, until: misses % 5 === 0 ? Date.now() + 5 * 60_000 : 0 }
  await save()
  return lock.until ? lock.until - Date.now() : false
}

import { BiometricAuth } from '@aparajita/capacitor-biometric-auth'
import { SecureStorage } from '@aparajita/capacitor-secure-storage'
import { SpeechRecognition } from '@capacitor-community/speech-recognition'
import { App } from '@capacitor/app'
import { Browser } from '@capacitor/browser'
import { registerPlugin } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { SplashScreen } from '@capacitor/splash-screen'
import { BASE, keys, post } from './api'
import { t } from './words'

/** What only the phone app does: its keys, signing in through the browser of the phone, printers, files and speech. The website never loads this. */
interface OurOwn {
  /** The print window of the phone with a PDF that is ready. */
  print(o: { name: string; pdf: string }): Promise<void>
  /** Bluetooth printers the phone is paired with. */
  printers(): Promise<{ printers: { name: string; address: string }[] }>
  send(o: { address: string; bytes: string }): Promise<void>
}
const Printer = registerPlugin<OurOwn>('Printer')

export const base64 = (bytes: Uint8Array) => { let text = ''; for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(text) }
const url64 = (bytes: Uint8Array) => base64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const read = (name: string) => SecureStorage.getItem(name).catch(() => null)

export async function start() {
  await SecureStorage.setKeyPrefix('gadget_')
  const [login, device] = await Promise.all([read('login'), read('device')])
  if (login) keys.login = login
  if (device) keys.device = device
  keys.keep = async (name, key) => { if (key) { keys[name] = key; await SecureStorage.setItem(name, key) } else { delete keys[name]; await SecureStorage.removeItem(name).catch(() => {}) } }
  void App.addListener('appUrlOpen', ({ url }) => void back(url))
  void App.addListener('backButton', () => { if (!window.dispatchEvent(new CustomEvent('goback', { cancelable: true }))) return; if (location.hash.length > 2) history.back(); else void App.minimizeApp() })
}
export const ready = () => SplashScreen.hide().catch(() => {})

// ---------------------------------------------------------------- signing in as the owner

let onBack: (problem: unknown) => void = () => {}
export const whenBack = (call: (problem: unknown) => void) => { onBack = call }
/** Google and Facebook refuse to sign anybody in inside an app's own window, so the browser of the phone does it and comes back with a code. */
export async function signIn() {
  const secret = url64(crypto.getRandomValues(new Uint8Array(48)))
  // The phone may close the app while the browser is in front.
  await SecureStorage.setItem('secret', secret)
  const challenge = url64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))))
  await Browser.open({ url: `${BASE}/login?app=${challenge}` })
}
async function back(url: string) {
  if (!url.startsWith('net.geckox.gadget://in')) return
  void Browser.close().catch(() => {})
  const [code, secret] = [new URL(url).searchParams.get('code'), await read('secret')]
  if (!code || !secret) return onBack(null)
  await SecureStorage.removeItem('secret').catch(() => {})
  try { await post('enter', { code, secret }); location.reload() } catch (e) { onBack(e) }
}
export const openLink = (url: string) => (url.startsWith('https://wa.me') ? void window.open(url, '_system') : Browser.open({ url }))

// ---------------------------------------------------------------- finger, files, paper, speech

export const canFinger = () => BiometricAuth.checkBiometry().then((c) => c.isAvailable, () => false)
export const finger = () => BiometricAuth.authenticate({ reason: t('দোকান খুলতে আঙুলের ছাপ দিন', 'Unlock the shop'), cancelTitle: t('পিন দেব', 'Use the PIN') }).then(() => true, () => false)

export async function give(file: Blob, name: string) {
  const { uri } = await Filesystem.writeFile({ path: name, directory: Directory.Cache, data: base64(new Uint8Array(await file.arrayBuffer())) })
  await Share.share({ title: name, files: [uri] }).catch((e: Error) => { if (!/cancel/i.test(e.message)) throw e })
}
export const print = async (pdf: Blob, name: string) => Printer.print({ name, pdf: base64(new Uint8Array(await pdf.arrayBuffer())) })
export const printers = () => Printer.printers().then((p) => p.printers)
export const send = (address: string, bytes: Uint8Array) => Printer.send({ address, bytes: base64(bytes) })

export async function hear(language: string): Promise<string> {
  if (!(await SpeechRecognition.available()).available) throw new Error('speech')
  if ((await SpeechRecognition.requestPermissions()).speechRecognition !== 'granted') throw new Error('speech')
  return (await SpeechRecognition.start({ language, maxResults: 1, popup: true, partialResults: false, prompt: t('বলুন', 'Speak') })).matches?.[0] ?? ''
}

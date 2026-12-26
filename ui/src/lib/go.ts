import { useSyncExternalStore } from 'react'

/** Where the app is, after the # of the address: the same in the browser, in a folder of a website and in the phone app. */
const read = () => location.hash.slice(1) || '/'
const on = (e: () => void) => { window.addEventListener('hashchange', e); return () => window.removeEventListener('hashchange', e) }
export const usePath = () => { const [path, query = ''] = useSyncExternalStore(on, read).split('?'); return { path, query: new URLSearchParams(query) } }
export function go(to: string | number, instead = false) {
  if (typeof to === 'number') { if (history.length > 1) history.go(to); else location.hash = '/' } else if (instead) location.replace(`#${to}`); else location.hash = to
}

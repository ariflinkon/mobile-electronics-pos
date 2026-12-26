/* Keeps the app itself on the device, so the shop opens without internet. What belongs to the shop lies in the database of the browser, never here. */
const CACHE = 'gadget-1', base = new URL('./', self.location).href
const files = async () => { const list = new Set([base, `${base}manifest.webmanifest`]); for (const f of Object.values(await (await fetch(`${base}build/manifest.json`, { cache: 'no-cache' })).json())) for (const x of [f.file, ...(f.css ?? []), ...(f.assets ?? [])]) list.add(`${base}build/${x}`); return list }
const fill = async () => { const c = await caches.open(CACHE), list = await files(), have = new Set((await c.keys()).map((r) => r.url)); await Promise.all([...list].filter((u) => !have.has(u) || !u.includes('/build/')).map(async (u) => { const a = await fetch(u, { cache: 'no-cache' }); if (a.ok && !a.redirected) await c.put(u, a) })); for (const u of have) if (u.includes('/build/') && !u.includes('/build/ocr/') && !list.has(u)) await c.delete(u) }
self.addEventListener('install', (e) => e.waitUntil(fill().then(() => self.skipWaiting())))
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('gadget-') && k !== CACHE) await caches.delete(k)
  await self.clients.claim()
  // The reader of the *#06# screen is big; it comes after everything else works.
  const c = await caches.open(CACHE); for (const f of ['worker.min.js', 'tesseract-core-lstm.wasm.js', 'eng.traineddata.gz']) if (!(await c.match(`${base}build/ocr/${f}`))) await c.add(`${base}build/ocr/${f}`).catch(() => {})
})()))
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url), path = u.href.slice(base.length)
  if (e.request.method !== 'GET' || !u.href.startsWith(base) || /^(api|site|login|sso|drive|media|fonts)(\/|$|\?)/.test(path) || /^(w|r|c)\//.test(path)) return
  if (path.startsWith('build/') && !path.startsWith('build/manifest')) { e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((a) => a ?? fetch(e.request).then((n) => { if (n.ok) { const copy = n.clone(); void caches.open(CACHE).then((c) => c.put(e.request, copy)) } return n }))); return }
  if (e.request.mode === 'navigate') { e.respondWith(fetch(e.request).then((a) => { if (a.ok && !a.redirected) { const copy = a.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(base, copy)).then(fill).catch(() => {})) } return a }).catch(async () => (await caches.match(base)) ?? Response.error())); return }
  if (path.startsWith('brand/') || path.startsWith('mark/') || path === 'manifest.webmanifest') e.respondWith(caches.match(e.request).then((a) => { const n = fetch(e.request).then((x) => { if (x.ok) { const copy = x.clone(); void caches.open(CACHE).then((c) => c.put(e.request, copy)) } return x }); return a ?? n }))
})

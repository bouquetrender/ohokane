const cacheName = '__CACHE__'
const assets = __ASSETS__

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(assets.map(path => new Request(path, { cache: 'reload' })))
  ))
})

self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('ohokane-') && name !== cacheName) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const { request } = event
  const url = new URL(request.url)
  if (url.origin !== location.origin || request.method !== 'GET') return
  const path = url.pathname === '/index.html' ? '/' : url.pathname
  if (!assets.includes(path)) return
  event.respondWith(caches.open(cacheName).then(async cache =>
    (await cache.match(path)) || fetch(request)
  ))
})

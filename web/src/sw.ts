/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core'
import { ExpirationPlugin } from 'workbox-expiration'
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { CacheFirst } from 'workbox-strategies'

declare const self: ServiceWorkerGlobalScope

self.skipWaiting()
clientsClaim()
cleanupOutdatedCaches()

// The app itself opens without signal.
precacheAndRoute(self.__WB_MANIFEST)
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/api/] }))

// API data is cached per user in IndexedDB (lib/api.ts), never here. Only signed photo links are cached by the worker,
// and signing out deletes them.
registerRoute(({ url }) => url.pathname.startsWith('/api/files/photo/'), new CacheFirst({ cacheName: 'photos', plugins: [new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 172_800 })] }))

// ---- Notifications ----
interface Push { title: string; body: string; url: string; tag: string }
// Only pages of this app. A notification must never be able to open another site.
const inside = (url: unknown) => { const u = new URL(String(url ?? '/'), self.location.origin); return u.origin === self.location.origin ? u.pathname + u.search : '/' }

self.addEventListener('push', (e) => {
  let p: Partial<Push> = {}
  try { p = e.data?.json() ?? {} } catch { /* still show something: browsers stop delivery to apps that stay silent */ }
  e.waitUntil(self.registration.showNotification(p.title || 'Site View', { body: p.body, tag: p.tag, icon: '/icon-192.png', badge: '/icon-badge.png', data: { url: inside(p.url) } }))
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = inside(e.notification.data?.url)
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    if (!open) return self.clients.openWindow(url)
    // Let the open app move by itself, so it does not have to load again.
    open.postMessage({ go: url })
    return open.focus()
  })())
})

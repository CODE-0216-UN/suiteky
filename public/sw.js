const offlineCachePrefix = "suiteky-offline-";
const offlineCache = offlineCachePrefix + "v1";
const offlinePage = "/offline.html";
const appIcon = "/brand/suiteky-icon.svg";

self.addEventListener("install", event => {
  event.waitUntil(caches.open(offlineCache).then(cache => cache.addAll([
    new Request(offlinePage, { cache: "reload" }),
    new Request(appIcon, { cache: "reload" })
  ])));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(offlineCachePrefix) && name !== offlineCache).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.search) return;

  if (request.mode === "navigate" && url.pathname === "/") {
    // Auth redirects and account data always use the network. Cache only the public offline page.
    event.respondWith(fetch(request).catch(async () => (await caches.match(offlinePage, { cacheName: offlineCache })) ?? Response.error()));
  } else if (url.pathname === appIcon) {
    event.respondWith((async () => (await caches.match(appIcon, { cacheName: offlineCache })) ?? fetch(request))());
  }
});

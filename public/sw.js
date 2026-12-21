const CACHE = "margem-v2";

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const page = await fetch("./", { cache: "reload" });
    const html = await page.clone().text();
    await cache.put("./", page);
    const assets = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => m[1]);
    await cache.addAll(assets);
    self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// Tenta a internet primeiro (pega atualizações); sem conexão, usa a cópia salva
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const ok = url.origin === location.origin || /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (request.method !== "GET" || !ok) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request);
      if (response.ok || response.type === "opaque") await cache.put(request, response.clone());
      return response;
    } catch (error) {
      const copy = await cache.match(request);
      if (copy) return copy;
      throw error;
    }
  })());
});

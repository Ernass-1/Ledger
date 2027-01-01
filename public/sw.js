const CACHE = "ledger-shell-v4";
const ASSETS = ["./", "./manifest.webmanifest", "./icon.svg"];
const API_PATHS = ["/auth/v1", "/rest/v1", "/storage/v1", "/functions/v1", "/realtime/v1"];
const STATIC_FILE = /\.(?:js|css|mjs|svg|png|jpe?g|webp|gif|ico|woff2?|ttf)$/i;

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith("ledger-shell-") && key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("authorization")) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || API_PATHS.some(path => url.pathname.includes(path))) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok && response.type === "basic") {
          const cache = await caches.open(CACHE);
          event.waitUntil(cache.put("./", response.clone()).catch(() => {}));
        }
        return response;
      } catch {
        const cached = await caches.match("./");
        if (cached) return cached;
        return new Response("Ledger is offline. Reconnect to load the app.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
      }
    })());
    return;
  }

  // Cache only same-origin static files. Never cache arbitrary fetches or API responses.
  if (!STATIC_FILE.test(url.pathname) && !url.pathname.endsWith("/manifest.webmanifest")) return;

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok && response.type === "basic") {
      const cache = await caches.open(CACHE);
      event.waitUntil(cache.put(request, response.clone()).catch(() => {}));
    }
    return response;
  })().catch(async error => {
    const cached = await caches.match(request);
    if (cached) return cached;
    throw error;
  }));
});

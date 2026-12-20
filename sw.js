const CACHE = "g8-shell-v13";
const FILES = ["./", "./index.html", "./styles.css", "./practice.css", "./app.js?v=13", "./practice.js?v=13",
  "./supabase-config.js", "./manifest.webmanifest", "./assets/g8-mark.svg"];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("g8-shell-") && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  const shell = FILES.some(file => new URL(file, self.registration.scope).pathname === url.pathname);
  if (!shell && event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).then(response => {
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then(cache => cache.put(event.request, copy)));
    }
    return response;
  }).catch(async () => (await caches.match(event.request)) ||
    (event.request.mode === "navigate" ? await caches.match("./index.html") : Response.error())));
});

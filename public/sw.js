// Oma's Cookbook service worker: lets the website install as an app (Android "Install app",
// iPhone "Add to Home Screen") and open with no signal. Pages are fetched fresh when online
// and fall back to the last copy offline; Next's hashed files, fonts, icons and pictures are
// cached once. Recipes themselves come from the database and are kept by the app (lib/data.ts).
// Requests to other sites (the database, AI helpers) are never touched.
const CACHE = "oma-v1";
const SHELL = ["/recipes/", "/recipe/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    // Network first, so a new version is seen straight away; the cached page when offline.
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(url.pathname, copy)); }
          return res;
        })
        .catch(() => caches.match(url.pathname).then((hit) => hit || caches.match("/recipes/"))),
    );
    return;
  }

  if (/^\/(_next\/static|fonts|icons|img)\//.test(url.pathname) || /\.(woff2|png|svg|webp|jpg)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      })),
    );
  }
});

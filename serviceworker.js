// Daily Lite's versioned, coherent offline shell.
// BSB chapter JSON is cached by app.js (even on the first online visit).
const SCOPE = new URL(self.registration.scope);
const PREFIX = "dailylite-shell:" + SCOPE.pathname + ":";
const CACHE = PREFIX + "whole-bible-offline-v1";
const SHELL = [
  "index.html", "app.js?v=whole-bible-offline-v1",
  "style.css?v=whole-bible-offline-v1", "install.js?v=compact",
  "manifest.json?v=lite", "icon-192.png?v=flame", "icon.png?v=flame",
  "icon-maskable.png?v=flame", "icon-180.png?v=flame", "favicon-32.png?v=flame",
  "dwelling-with-god.json", "dwelling-with-god-whole-bible.json",
  "meditations.json", "meditations-whole-bible.json", "sample.csv"
].map(path => new URL(path, SCOPE).href);
const shellSet = new Set(SHELL);
const indexUrl = new URL("index.html", SCOPE).href;

self.addEventListener("install", event => {
  // addAll is atomic: a partial release cannot become the offline shell.
  // No skipWaiting: an update will not mix assets in an open older client.
  event.waitUntil(caches.open(CACHE).then(cache =>
    cache.addAll(SHELL.map(url => new Request(url, { cache: "reload" })))));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(PREFIX) && name !== CACHE)
      .map(name => caches.delete(name)));
    // Leave BSB caches and unrelated applications' caches untouched.
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== SCOPE.origin) return;
  const entryNavigation = req.mode === "navigate" &&
    (url.pathname === SCOPE.pathname || url.pathname === new URL("index.html", SCOPE).pathname);
  if (!entryNavigation && !shellSet.has(url.href)) return;
  // All shell assets belong to one release; no per-file network replacement.
  // Bump CACHE and the app.js URL together when changing this release.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(entryNavigation ? indexUrl : url.href);
    return cached || fetch(req);
  })());
});

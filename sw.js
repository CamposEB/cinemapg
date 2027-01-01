/* Cinema PG — service worker: rede primeiro, cache só sem internet. */
const CACHE = "cinemapg-catalogo-v9";
const SHELL = ["./", "index.html", "catalogo.css?v=9", "catalogo.js?v=9", "dados.js?v=9", "manifest.json",
               "assets/perfil/avatar.jpg", "assets/perfil/garu.svg",
               "assets/icones/icon-192.png", "assets/icones/icon-512.png"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || req.headers.has("range")) return;
  if (req.destination === "video" || req.destination === "audio") return;
  if (new URL(req.url).origin !== location.origin) return;
  e.respondWith(fetch(req).then((res) => {
    if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req).then((hit) => hit || caches.match("index.html"))));
});

/* Binder service worker: the app opens from the cache with no connection,
   and a fresh copy is fetched in the background for next launch.
   Bump VERSION whenever any app file changes. Only caches named mtg-*
   are ever cleared, so other apps on the same site keep theirs.
   Fetches skip the browser's HTTP cache (GitHub Pages lets it keep files for
   10 minutes), so an update is picked up on the next launch, not 10 minutes later. */
const PREFIX = "mtg-";
const VERSION = PREFIX + "v1.9.0";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon.svg", "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png", "./apple-touch-icon.png", "./data/seed.json", "./data/cart.json"];
// Game files, the deck library and the swap picks are cached one by one so a file that does not exist yet never blocks the install.
const GAME = ["./game/ai.js", "./game/decks.js", "./game/engine-actions.js", "./game/engine-chars.js", "./game/engine-combat.js", "./game/engine-effects.js", "./game/engine-ext.js", "./game/engine-mana.js", "./game/engine-util.js", "./game/engine.js", "./game/overrides-1.js", "./game/overrides-2.js", "./game/overrides-3.js", "./game/overrides.js", "./game/parser-effects.js", "./game/parser-filters.js", "./game/parser.js", "./game/ui-card.js", "./game/ui-fx.js", "./game/ui-input.js", "./game/ui-match.js", "./game/ui-render.js", "./game/ui-shared.js", "./game/ui-sheets.js", "./game/ui-sound.js", "./game/ui-store.js", "./game/ui.js", "./game/game.css", "./game/library.js", "./game/ai-m1.js", "./game/engine-m1.js", "./game/engine-m2.js", "./game/engine-m3.js", "./game/engine-m4.js", "./game/engine-m5.js", "./game/kw-synth.js", "./game/parser-m1.js", "./game/parser-m3.js", "./game/lib-ov/index.js", "./game/lib-ov/m1.js", "./game/lib-ov/m2.js", "./game/lib-ov/m3.js", "./game/lib-ov/m4.js", "./game/lib-ov/b01.js", "./game/lib-ov/b02.js", "./game/lib-ov/b03.js", "./game/lib-ov/b04.js", "./game/lib-ov/b05.js", "./game/lib-ov/b06.js", "./game/lib-ov/b07.js", "./game/lib-ov/b08.js", "./game/lib-ov/b09.js", "./game/lib-ov/b10.js", "./game/lib-ov/b11.js", "./game/lib-ov/b12.js", "./game/lib-ov/b13.js", "./game/lib-ov/b14.js", "./game/lib-ov/b15.js", "./game/lib-ov/b16.js", "./game/lib-ov/b17.js", "./game/lib-ov/b18.js", "./data/library.json", "./data/swaps.json"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(SHELL.map((u) => new Request(u, { cache: "reload" }))).then(() => Promise.all(GAME.map((u) => cache.add(new Request(u, { cache: "reload" })).catch(() => {}))))));
  self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
// Ask the server whether the file changed (a cheap 304 when it hasn't) and keep the answer.
function refresh(request, cacheKey) {
  const fresh = request.mode === "navigate"
    ? new Request(request.url, { cache: "no-cache", credentials: "same-origin" })
    : new Request(request, { cache: "no-cache" });
  return fetch(fresh).then((response) => {
    if (response && response.ok) {
      const copy = response.clone();
      caches.open(VERSION).then((cache) => cache.put(cacheKey || request, copy));
    }
    return response;
  });
}
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // The published collection and cart are always fetched fresh, so the app gets the latest; the cache is only the offline fallback.
  if (/\/data\/(seed|cart)\.json$/.test(url.pathname)) {
    event.respondWith(refresh(request).catch(() => caches.open(VERSION).then((c) => c.match(request, { ignoreSearch: true }))));
    return;
  }
  // Other pages on the site (wanted.html) aren't the app: leave them to the network, never the cached app shell.
  if (request.mode === "navigate" && !/\/(index\.html)?$/.test(url.pathname)) return;
  if (request.mode === "navigate") {
    event.respondWith(caches.open(VERSION).then((c) => c.match("./index.html")).then((cached) => {
      const network = refresh(request, "./index.html").catch(() => cached);
      return cached || network;
    }));
    return;
  }
  event.respondWith(caches.open(VERSION).then((c) => c.match(request, { ignoreSearch: true })).then((cached) => {
    const network = refresh(request).catch(() => cached);
    return cached || network;
  }));
});

self.addEventListener("message", (event) => { if (event.data === "skipWaiting") self.skipWaiting(); });

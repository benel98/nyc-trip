// Bump CACHE_VERSION on every change to any cached file, so installed phones pick it up.
const CACHE_VERSION = "v11";
const CACHE_NAME = "nyc-trip-" + CACHE_VERSION;
const ASSETS = [
  "./",
  "./index.html",
  "./offline.html",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/favicon-32.png",
  "./fonts/heebo-hebrew.woff2",
  "./fonts/heebo-latin.woff2"
];
const NAV_TIMEOUT_MS = 3000;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS.map((u) => new Request(u, { cache: "reload" })))));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith("nyc-trip-") && k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

function networkFirstWithTimeout(request) {
  return new Promise((resolve) => {
    let settled = false;
    const fromCache = () =>
      caches.match(request, { ignoreSearch: true })
        .then((r) => r || caches.match("./index.html"))
        .then((r) => r || caches.match("./offline.html"));
    const timer = setTimeout(() => {
      if (!settled) fromCache().then((r) => { if (!settled && r) { settled = true; resolve(r); } });
    }, NAV_TIMEOUT_MS);
    fetch(request)
      .then((response) => {
        clearTimeout(timer);
        if (!settled) settled = true; else { /* cache already answered; still refresh below */ }
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((c) => c.put(request, copy));
        }
        resolve(response);
      })
      .catch(() => {
        clearTimeout(timer);
        if (!settled) fromCache().then((r) => { settled = true; resolve(r || Response.error()); });
      });
  });
}

function staleWhileRevalidate(request) {
  return caches.open(CACHE_NAME).then((cache) =>
    cache.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && response.ok) cache.put(request, response.clone());
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // weather / exchange-rate APIs are handled in the page
  if (url.pathname.startsWith("/__/")) return; // Firebase sign-in helper, proxied by Netlify
  if (req.mode === "navigate") {
    event.respondWith(networkFirstWithTimeout(req));
  } else {
    event.respondWith(staleWhileRevalidate(req));
  }
});

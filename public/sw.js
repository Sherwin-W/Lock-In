// Lock In service worker.
//
// Every page here is rendered for one signed-in user (league data, signed photo
// URLs), so responses from the network are NEVER written to a cache. The only
// cached file is the static offline screen. Pages therefore always come from the
// current deployment.
//
// Registered as /sw.js?v=<build id>: each deployment installs a fresh worker,
// which re-downloads the offline screen and drops the previous cache.
const PREFIX = "lock-in-offline-";
const CACHE = PREFIX + (new URL(self.location.href).searchParams.get("v") ?? "0");
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: "reload" })))
      // Safe to take over at once: open pages depend on nothing we cache.
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  // Server actions, RSC data, photos and assets go straight to the browser.
  if (request.mode !== "navigate" || request.method !== "GET") return;
  // Auth callbacks carry one-time codes; stay out of the way entirely.
  const { pathname } = new URL(request.url);
  if (pathname === "/auth" || pathname.startsWith("/auth/")) return;

  event.respondWith(
    fetch(request).catch(async () => (await caches.match(OFFLINE_URL)) ?? Response.error()),
  );
});

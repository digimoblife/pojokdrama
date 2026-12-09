// Service worker PojokDrama: hanya agar situs bisa diinstal dan punya halaman offline.
// Sengaja TIDAK menyimpan video, API, atau halaman akun/admin (data pribadi & berbayar).
const VERSION = "v1";
const CACHE = "pojokdrama-" + VERSION;
const OFFLINE = "/offline";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add(OFFLINE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET" || r.mode !== "navigate") return;
  const u = new URL(r.url);
  if (u.origin !== location.origin) return;
  e.respondWith(fetch(r).catch(() => caches.match(OFFLINE).then((m) => m || Response.error())));
});

// Keeps the app itself on the phone so it opens without signal. Never stores messages or API answers.
const CACHE = 'crew-talk-__VERSION__';
const SHELL = ['/', '/w', '/common.js', '/foreman.js', '/worker.js', '/style.css', '/icon.png', '/manifest.webmanifest'];

self.addEventListener('install', (e) => e.waitUntil(
  caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !SHELL.includes(url.pathname)) return;
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(url.pathname)) || fetch(e.request)));
});

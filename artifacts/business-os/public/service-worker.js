// Network-only: never cache business records, authentication or API responses.
self.addEventListener("install", () => { self.skipWaiting(); });
self.addEventListener("activate", (event) => { event.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(() => new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Business Sutra offline</title><body style="font:16px system-ui;padding:2rem"><h1>Business Sutra is offline</h1><p>Reconnect to the internet and reload. No transactions have been saved by this offline screen.</p><button onclick="location.reload()">Retry</button></body></html>',
    { status:503, headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store"} }
  )));
});

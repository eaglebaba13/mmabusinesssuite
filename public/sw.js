// Minimal network-first Service Worker for MMA_BeSuite PWA installability.
// Does not cache API, auth, or mutable assets so live requests stay fresh.

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  if (url.pathname.startsWith("/downloads/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(
            "<!doctype html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>MMA_BeSuite</title></head><body style='background:#0c0a06;color:#f7f3ea;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center'><div style='padding:24px'><h2 style='color:#e2bd5b;margin:0 0 8px'>MMA_BeSuite</h2><p style='color:#c2b9a7;font-size:14px;margin:0 0 16px'>You appear to be offline. Reconnect to continue.</p><button onclick='location.reload()' style='padding:10px 18px;border:0;border-radius:8px;background:#e2bd5b;color:#0c0a06;font-weight:600;cursor:pointer'>Retry</button></div></body></html>",
            { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
          ),
      ),
    );
  }
});

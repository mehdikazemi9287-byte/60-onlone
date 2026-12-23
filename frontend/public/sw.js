/* 60Online service worker — offline fallback + cache-first for static assets ONLY.
   Never caches API responses or page HTML (pages may be personalised/authenticated). */
const VERSION = "v2";
const STATIC_CACHE = `60online-static-${VERSION}`;
const PRECACHE = ["/brand/60online-app-icon.png", "/icon.svg"];
const STATIC_RE = /^\/(_next\/static\/|brand\/|images\/)|\.(?:css|js|woff2?|png|jpe?g|webp|avif|svg|ico)$/i;

// Self-contained on purpose: a cached copy of /offline lost its styles after every release and came up as bare text.
const OFFLINE_HTML = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>اتصال قطع شد | شصت‌آنلاین</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F6F4EF;color:#0A2735;font-family:Vazirmatn,Tahoma,sans-serif;text-align:center}main{background:#fff;border-radius:24px;padding:36px 28px;margin:16px;max-width:380px;box-shadow:0 12px 40px rgba(10,39,53,.1)}img{height:64px}h1{font-size:20px;margin:18px 0 8px}p{font-size:14px;line-height:2;color:#304A59;margin:0 0 20px}button{border:0;border-radius:99px;background:#FF6D41;color:#0A2735;font:inherit;font-weight:700;font-size:14px;padding:12px 28px;cursor:pointer}</style></head>
<body><main><img src="/brand/60online-app-icon.png" alt="شصت‌آنلاین"><h1>اتصال به سایت قطع شد</h1><p>به‌محض برقراری اینترنت، همین صفحه خودش باز می‌شود.</p><button onclick="location.reload()">تلاش دوباره</button></main>
<script>setInterval(function(){fetch("/robots.txt",{cache:"no-store"}).then(function(r){if(r.ok)location.reload()}).catch(function(){})},3000)</script></body></html>`;
const offline = () => new Response(OFFLINE_HTML, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("60online-") && k !== STATIC_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // network only, never cached

  if (req.mode === "navigate") {
    // HTML: always network. A dropped connection gets one more try before the offline page.
    event.respondWith(fetch(req).catch(() => new Promise((r) => setTimeout(r, 700)).then(() => fetch(req.url, { credentials: "same-origin", redirect: "manual" }))
      .then((res) => (res.type === "opaqueredirect" ? offline() : res)).catch(offline)));
    return;
  }

  if (STATIC_RE.test(url.pathname) && !req.headers.has("authorization")) {
    event.respondWith(
      caches.open(STATIC_CACHE).then((cache) =>
        cache.match(req).then((hit) => hit || fetch(req).then((res) => {
          if (res.ok && res.type === "basic") cache.put(req, res.clone());
          return res;
        })),
      ),
    );
  }
});

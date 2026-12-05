/* عامل الخدمة: بيخزّن التطبيق كله على الجهاز، فبيشتغل من غير إنترنت نهائي.
   ما فيش أي ملف بيتحمّل من سيرفر تاني، لا محرك قراءة ولا غيره. */
const CACHE = 'calc-v17';
const ASSETS = ['./', './index.html', './calc.js', './glyph.js', './app.js', './scan.js', './cert.js', './manifest.json', './icon.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map(function (u) { return new Request(u, { cache: 'reload' }); }))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;   /* مفيش اعتماد على أي سيرفر خارجي */
  e.respondWith(
    fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit ||
      (req.mode === 'navigate' ? caches.match('./index.html') : Response.error())))
  );
});

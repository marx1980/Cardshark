// Cardshark offline cache. Everything is served from the phone's cache, so opening the app downloads nothing
// but this small file, which the browser checks for changes. A new version (a new V below) installs in the
// background: it downloads index.html again and keeps every other file the server says is unchanged (304).
const V = 'cardshark-v140';
const SHELL = ['index.html', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/mark.svg', 'icons/wordmark.png', 'cards/triestine.webp', 'cards/trevisane.webp', 'cards/trevisane2.webp', 'cards/bergamasche.webp', 'cards/spanish.webp', 'cards/hungarian.webp', 'cards/doppeldeutsche.webp', 'cards/english.webp', 'cards/kennard.js'];
const FRESH = ['index.html', 'manifest.webmanifest']; // always downloaded again with a new version

// copy a file from an older version's cache if the server says it has not changed, else download it
async function refresh(c, u) {
  const old = FRESH.includes(u) ? null : await caches.match(u);
  const h = {}, et = old && old.headers.get('ETag'), lm = old && old.headers.get('Last-Modified');
  if (et) h['If-None-Match'] = et; else if (lm) h['If-Modified-Since'] = lm;
  const r = await fetch(u, { cache: 'no-store', headers: h });
  if (r.status === 304 && old) return c.put(u, old);
  if (!r.ok) throw new Error(u + ' ' + r.status);
  return c.put(u, r);
}
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => Promise.all(SHELL.map(u => refresh(c, u)))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });

const scope = new URL(self.registration.scope);
const isPage = url => url.pathname === scope.pathname || url.pathname === scope.pathname + 'index.html';
const keep = (req, res) => { if (res.ok || res.type === 'opaque') { const cp = res.clone(); caches.open(V).then(c => c.put(req, cp)); } return res; };

self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (req.mode === 'navigate' && isPage(url)) {
      // the app page, with or without ?t=table: the cached copy, network only if the cache lost it
      e.respondWith(caches.match('index.html').then(r => r || fetch(req).then(res => keep('index.html', res))));
    } else {
      e.respondWith(caches.match(req, { ignoreSearch: true }).then(r => r || fetch(req).then(res => keep(req, res))));
    }
  } else if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => keep(req, res))));
  }
});

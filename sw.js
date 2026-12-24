// Makes the site installable and lets it open without internet. The newest version always wins when online.
// Student data and answers never pass through this cache: only the site's own files and its fonts do.
const C = 'manthana-3';
const FILES = ['./', 'config.js', 'style.css', 'icon-192.png', 'js/main.js', 'js/api.js', 'js/util.js', 'js/student.js', 'js/qview.js', 'js/player.js', 'js/rooms.js', 'js/teacher.js', 'js/guide.js', 'js/samples.js', 'js/insight.js', 'js/editor.js', 'js/bank.js', 'js/importq.js', 'js/parse.js', 'js/local.js', 'js/live.js', 'js/qrcode.js'];
addEventListener('install', (e) => e.waitUntil(caches.open(C).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())));
addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('manthana-') && x !== C).map((x) => caches.delete(x)))).then(() => clients.claim())));
addEventListener('fetch', (e) => {
  const u = new URL(e.request.url), own = u.origin === location.origin && u.pathname.startsWith(new URL(registration.scope).pathname), font = /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (e.request.method !== 'GET' || !(own || font) || /\.mp4$/.test(u.pathname)) return;
  e.respondWith((async () => { const c = await caches.open(C); try { const r = await fetch(e.request); if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; } catch (err) { const hit = await c.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' && (await c.match('./'))); if (hit) return hit; throw err; } })());
});

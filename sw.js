// Service worker. GitHub Pages rewrites every ETag on every deploy, so revalidation never helps; instead:
//  - sw.js is always fetched by the browser (update check). Navigations are served from this build's CACHE (same build as
//    its JS/CSS: no mixed versions). A deploy installs the next SW in the background; main.js reloads into it while on the menu.
//  - app shell (js/css/fonts/icons) in CACHE, cache-first. Install fetches ONLY index.html (~4 KB gz) so a new worker installs, activates and claims in about one round trip, before the old page
//    has started its heavy work (a worker cannot activate while the old one is still busy serving that page, and a busy page cannot act on controllerchange). Every other SHELL file is cached on its
//    first fetch (a miss goes straight to the network with cache:'reload', so one build never mixes with a stale HTTP-cached file) and the page's WARM message fills the rest once the menu is idle.
//    CACHE is bumped on EVERY deploy.
//  - assets/ (models, KTX2, sfx, ui art) in ASSETS: cache-first and it SURVIVES deploys, so a return visit after a deploy
//    re-downloads only the shell. ASSETS must be bumped whenever a file under assets/ is replaced in place under the same
//    name (or give the new file a new name / ?v= query). Cutscene MP4s: the page prefetches the opening + chosen race clip in full into ASSETS; the SW then answers the video's range requests from that copy (206 slices); anything not cached and every other range request goes to the network.
//  - versioned CDN libraries (three.js@0.170.0, PeerJS): cache-first in ASSETS (immutable URLs)
const CACHE = 'starfall-v64.1';
const ASSETS = 'irondom-assets-v1'; // bump when any assets/ file changes in place
const SHELL = ['./', './index.html', './style.css', './css/hud.css', './css/hud-motion.css', './css/menu.css', './css/pause-menu.css', './css/end-screen.css', './css/starfall_overlay.css', './css/starfall_aaa_ui.css', './css/combat-hud.css', './css/direct_control_hud.css', './css/sandbox-overlays.css', './css/sandbox-ui.css', './manifest.json', './icons/starfall-32.png', './icons/starfall-192.png', './icons/starfall-512.png',
  './assets/fonts/Rajdhani-SemiBold.woff2', './assets/fonts/Rajdhani-Bold.woff2', './assets/fonts/Orbitron-VariableFont_wght.woff2', './assets/fonts/Exo2-VariableFont_wght.woff2', './assets/sfx/manifest.json',
  './js/main.js', './js/T.js', './js/game.js', './js/pause.js', './js/pause-menu.js', './js/camera-feel.js', './js/combat-hud.js', './js/direct_control_hud.js', './js/direct-control.js', './js/space-mode.js', './js/demolition-vfx.js', './js/physics-destruction.js', './js/sandbox-overlays.js', './js/sandbox-systems.js', './js/sandbox-ui.js', './js/vfx-atmosphere.js', './js/vendor/rapier3d-compat.mjs', './js/fog.js', './js/terrain.js', './js/models.js', './js/defs.js', './js/ui.js', './js/fx.js', './js/geom.js',
  './js/textures.js', './js/profile.js', './js/menu.js', './js/menu3d.js', './js/gpupace.js', './js/cutscene.js', './js/audio.js', './js/races.js', './js/glb.js', './js/path.js', './js/defense.js', './js/post.js', './js/anim.js', './js/hud-motion.js', './js/splat.js', './js/fordArt.js', './js/net.js', './js/touch.js', './js/disasters.js', './js/portraits.js',
  './js/ai/brain.js', './js/ai/commander.js', './js/ai/personality.js'];
const SHELL_SET = new Set(SHELL.map(u => new URL(u, self.location).pathname));
const within = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]); // no cache operation may hold a response for more than ms
// one network fetch per shell URL, shared by the page's own request and the background warm-up; always revalidated (cache:'reload') and stored in CACHE
const inflight = new Map();
const shellFetch = href => {
  if (!inflight.has(href)) {
    const p = fetch(href, { cache: 'reload' }).then(res => { if (res.ok && res.status === 200) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(href, cp)).catch(() => {}); } return res; });
    inflight.set(href, p); const done = () => setTimeout(() => inflight.delete(href), 0); p.then(done, done);
  }
  return inflight.get(href).then(res => res.clone());
};
let warming = null;
const warm = () => warming || (warming = (async () => {
  const c = await caches.open(CACHE), todo = SHELL.map(u => new URL(u, self.location).href).filter((h, i, a) => a.indexOf(h) === i);
  let k = 0; // four at a time: the menu is idle, but this must not starve the player's own requests
  await Promise.all([0, 1, 2, 3].map(async () => { while (k < todo.length) { const h = todo[k++]; try { if (!(await c.match(h))) await shellFetch(h); } catch (e) {} } }));
})().catch(() => {}));
const dropOld = () => caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== ASSETS).map(k => caches.delete(k)))).catch(() => {});
let INDEX = null; // in-memory copy of this build's index.html so a reload navigation never waits on the Cache API
caches.open(CACHE).then(c => c.match('./index.html')).then(r => { if (r) INDEX = r; }).catch(() => {});
self.addEventListener('install', e => {
  // skipWaiting at the *end* of this tiny precache (index.html only). Calling it only at the start of a ~50 ms install can lose
  // the race with the still-running old worker, leaving the new one waiting and the page on the old build.
  e.waitUntil(fetch('./index.html', { cache: 'reload' }).then(res => {
    if (!res || !res.ok) return;
    INDEX = res.clone();
    return caches.open(CACHE).then(c => Promise.all([c.put('./index.html', res.clone()), c.put('./', res)]));
  }).catch(() => {}).then(() => {
    self.skipWaiting();
    [0, 100, 250, 500, 1000].forEach(ms => setTimeout(() => self.skipWaiting(), ms));
    const id = setInterval(() => self.skipWaiting(), 200);
    setTimeout(() => clearInterval(id), 15000);
  }));
});
// claim first and let nothing else hold activation: old shell caches are dropped in the background (never awaited before claiming); keep irondom-assets-v1
self.addEventListener('activate', e => { e.waitUntil(self.clients.claim()); setTimeout(dropOld, 2000); }); // defer cache-delete so a claim+reload navigation is not stuck behind dropping the old shell
self.addEventListener('message', e => {
  const t = e.data && (e.data.type || e.data);
  if (t === 'SKIP_WAITING') e.waitUntil(self.skipWaiting());
  if (t === 'WARM') e.waitUntil(warm());
  if (t === 'GET_VERSION') { const msg = { type: 'VERSION', version: CACHE }; if (e.ports && e.ports[0]) e.ports[0].postMessage(msg); else if (e.source) e.source.postMessage(msg); }
});
// cutscene MP4s fully cached in ASSETS (by the page's prefetch); the set is rebuilt whenever the worker starts
const MP4S = new Set(); caches.open(ASSETS).then(c => c.keys()).then(ks => { for (const k of ks) { const p = new URL(k.url).pathname; if (p.endsWith('.mp4')) MP4S.add(p); } }).catch(() => {});
async function mp4Range(req, url) {
  const hit = await (await caches.open(ASSETS)).match(url.pathname); if (!hit) { MP4S.delete(url.pathname); return fetch(req); }
  const range = req.headers.get('range'); if (!range) return hit;
  const buf = await hit.arrayBuffer(), size = buf.byteLength, m = /bytes=(\d*)-(\d*)/.exec(range) || [];
  let s = m[1] ? +m[1] : 0, en = m[2] ? +m[2] : size - 1; if (!m[1] && m[2]) { s = Math.max(0, size - +m[2]); en = size - 1; }
  en = Math.min(en, size - 1); if (s >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  return new Response(buf.slice(s, en + 1), { status: 206, statusText: 'Partial Content', headers: { 'Content-Type': 'video/mp4', 'Content-Range': `bytes ${s}-${en}/${size}`, 'Content-Length': String(en - s + 1), 'Accept-Ranges': 'bytes' } });
}
const put = (req, res, name = CACHE) => { if (res && res.ok && res.status === 200 && res.type !== 'opaque') { const cp = res.clone(); caches.open(name).then(c => c.put(req, cp)); } return res; };
const cacheFirst = (req, name = CACHE) => within(caches.open(name).then(c => c.match(req)), 3000).then(hit => hit || (name === CACHE ? shellFetch(req.url) : fetch(req).then(res => put(req, res, name))));
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin && url.pathname.endsWith('.mp4')) { // cutscenes: range requests are answered from a fully cached copy, else straight to the network
    if (MP4S.has(url.pathname)) { e.respondWith(mp4Range(req, url)); return; }
    if (!req.headers.has('range')) { e.respondWith(fetch(req).then(res => { if (res.ok && res.status === 200) { const cp = res.clone(); e.waitUntil(caches.open(ASSETS).then(c => c.put(url.pathname, cp)).then(() => MP4S.add(url.pathname)).catch(() => {})); } return res; })); } // the page's prefetch (full GET)
    return;
  }
  if (req.headers.has('range')) return; // other range requests go straight to the network
  if (url.hostname === 'cdn.jsdelivr.net') { e.respondWith(cacheFirst(req, ASSETS)); return; }
  if (url.origin !== location.origin) return;
  if (url.pathname.endsWith('/sw-nudge.txt')) { e.respondWith(new Response('ok', { headers: { 'Cache-Control': 'no-store' } })); return; } // v30: the page's activation nudge, answered without network or cache
  if (req.mode === 'navigate') { // the page comes from the SAME cache as its JS/CSS, so one visit never mixes two builds
    // Serve INDEX immediately. Do not dropOld() here: deleting the previous shell on the SW thread was delaying
    // this navigation's response (the unpainted 1.3–1.7 s gap). Old caches go after the new document has painted.
    e.respondWith((INDEX ? Promise.resolve(INDEX.clone()) : within(caches.open(CACHE).then(c => c.match('./index.html')), 200).then(hit => { if (hit) INDEX = hit.clone(); return hit; })).then(hit => hit || fetch(req.url, { cache: 'reload' }).then(res => put(req, res))).catch(() => fetch(req)));
    return;
  }
  if (url.pathname.endsWith('/sw.js') || /\.webm$/.test(url.pathname)) return;
  const asset = url.pathname.includes('/assets/') && !url.pathname.endsWith('/manifest.json');
  if (!asset && !SHELL_SET.has(url.pathname)) { e.respondWith(fetch(req).then(res => put(req, res)).catch(() => caches.match(req))); return; } // anything not in the shell list: network-first
  e.respondWith(cacheFirst(req, asset ? ASSETS : CACHE).catch(() => caches.match(req)));
});

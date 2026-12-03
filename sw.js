// Service worker. GitHub Pages rewrites every ETag on every deploy, so revalidation never helps; instead:
//  - sw.js is always fetched by the browser (update check). Navigations are served from this build's CACHE (same build as
//    its JS/CSS: no mixed versions). A deploy installs the next SW in the background; main.js reloads into it while on the menu.
//  - app shell (js/css/fonts/icons) in CACHE: precached at install, cache-first. CACHE is bumped on EVERY deploy (~200 KB gz re-fetch).
//  - assets/ (models, KTX2, sfx, ui art) in ASSETS: cache-first and it SURVIVES deploys, so a return visit after a deploy
//    re-downloads only the shell. ASSETS must be bumped whenever a file under assets/ is replaced in place under the same
//    name (or give the new file a new name / ?v= query). Video and range requests bypass the SW entirely.
//  - versioned CDN libraries (three.js@0.170.0, PeerJS): cache-first in ASSETS (immutable URLs)
const CACHE = 'starfall-v11';
const ASSETS = 'irondom-assets-v1'; // bump when any assets/ file changes in place
const SHELL = ['./', './index.html', './style.css', './css/hud.css', './css/hud-motion.css', './css/menu.css', './manifest.json', './icons/starfall-32.png', './icons/starfall-192.png', './icons/starfall-512.png',
  './assets/fonts/Rajdhani-SemiBold.woff2', './assets/fonts/Rajdhani-Bold.woff2', './assets/fonts/Orbitron-VariableFont_wght.woff2', './assets/fonts/Exo2-VariableFont_wght.woff2', './assets/sfx/manifest.json',
  './js/main.js', './js/T.js', './js/game.js', './js/fog.js', './js/terrain.js', './js/models.js', './js/defs.js', './js/ui.js', './js/fx.js', './js/geom.js',
  './js/textures.js', './js/profile.js', './js/menu.js', './js/menu3d.js', './js/cutscene.js', './js/audio.js', './js/races.js', './js/glb.js', './js/path.js', './js/defense.js', './js/post.js', './js/anim.js', './js/hud-motion.js', './js/splat.js', './js/fordArt.js', './js/net.js', './js/touch.js', './js/disasters.js', './js/portraits.js',
  './js/ai/brain.js', './js/ai/commander.js', './js/ai/personality.js'];
const SHELL_SET = new Set(SHELL.map(u => new URL(u, self.location).pathname));
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== ASSETS).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
const put = (req, res, name = CACHE) => { if (res && res.ok && res.status === 200 && res.type !== 'opaque') { const cp = res.clone(); caches.open(name).then(c => c.put(req, cp)); } return res; };
const cacheFirst = (req, name = CACHE) => caches.open(name).then(c => c.match(req)).then(hit => hit || fetch(req).then(res => put(req, res, name)));
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET' || req.headers.has('range')) return; // media range requests (cutscene video) go straight to the network
  const url = new URL(req.url);
  if (url.hostname === 'cdn.jsdelivr.net') { e.respondWith(cacheFirst(req, ASSETS)); return; }
  if (url.origin !== location.origin) return;
  if (req.mode === 'navigate') { // the page comes from the SAME cache as its JS/CSS, so one visit never mixes two builds
    e.respondWith(caches.open(CACHE).then(c => c.match('./index.html')).then(hit => hit || fetch(req).then(res => put(req, res))).catch(() => fetch(req)));
    return;
  }
  if (url.pathname.endsWith('/sw.js') || /\.mp4$|\.webm$/.test(url.pathname)) return;
  const asset = url.pathname.includes('/assets/') && !url.pathname.endsWith('/manifest.json');
  if (!asset && !SHELL_SET.has(url.pathname)) { e.respondWith(fetch(req).then(res => put(req, res)).catch(() => caches.match(req))); return; } // anything not in the shell list: network-first
  e.respondWith(cacheFirst(req, asset ? ASSETS : CACHE).catch(() => caches.match(req)));
});

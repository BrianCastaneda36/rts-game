import { setTHREE } from './T.js';
import { profile } from './profile.js';
import { Menu } from './menu.js';
import { audio } from './audio.js';
import { playCutscene, openList, INTRO, CLIPS } from './cutscene.js';
import { RACES } from './races.js';

function bootLog(msg, frac) {
  performance.mark('boot:' + msg);
  console.log('[boot]', (performance.now() / 1000).toFixed(2) + 's', msg);
  for (const id of ['bootProg', 'loadScreen']) {
    const el = document.getElementById(id); if (!el) continue;
    if (frac >= 1) { el.hidden = true; continue; }
    if (id === 'bootProg') el.hidden = false;
    const bar = el.querySelector('.bootProg-bar'), lab = el.querySelector('.bootProg-msg');
    if (bar && frac != null) bar.style.width = Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%';
    if (lab) lab.textContent = msg;
  }
}
const RNAME = { BlueAvian: 'Blue Avian', Reptilian: 'Reptilian', Nordic: 'Nordic', Mantis: 'Mantis' };

async function boot() {
  profile.load();
  let settleGlb; const world = { renderer: null, name: '', menu3d: null, glbReady: new Promise(r => { settleGlb = r; }) };

  const startGame = async (opts) => {
    const ls = document.getElementById('loadScreen'); if (ls) ls.hidden = false;
    bootLog('Starting match…', 0.05);
    const races = [...new Set(opts.slots.map(s => s.race).filter(r => RNAME[r]))];
    world.wantRaces = races; world.ownRace = opts.slots[opts.me || 0].race; if (world.prioritize) world.prioritize(races, true, world.ownRace); // the match's races jump the model queue
    // combat + unit sounds are fetched once the first frame is up (audio.preloadGame below): at 5 Mbps they would compete with the loaders for the first seconds
    world.matchStarted = true; if (world.mp4Prefetch) world.mp4Prefetch.abort(); // an unfinished cutscene prefetch must not compete with the clip's own stream
    for (const href of ['js/game.js', 'js/touch.js']) { const l = document.createElement('link'); l.rel = 'modulepreload'; l.href = href; document.head.appendChild(l); } // fetch the game's module closure while the cutscene plays (no evaluation yet)
    if (opts.mode === 'sp') { // opening cinematic, then the chosen race's intro (each skippable with Skip / Esc / tap)
      await playCutscene(INTRO);
      const R = RACES[opts.slots[opts.me || 0].race], clip = R && CLIPS.find(c => c.file === R.clip); if (clip) await playCutscene(clip);
    }
    if (ls) ls.hidden = false;
    if (!world.renderer) bootLog('Downloading the 3D engine…', 0.2);
    const { renderer, name } = await world.rendererReady;
    if (world.menu3d) { world.menu3d.dispose(); world.menu3d = null; }
    if (!world.glbSettled) bootLog('Loading ' + races.map(r => RNAME[r]).join(' + ') + ' essentials…', 0.45);
    await world.glbReady; if (window.GLB && GLB.ownReady) await Promise.race([GLB.ownReady, new Promise(r => setTimeout(r, 20000))]); // gate on essentials + the player's own race; the AI races' models stream in during the match
    if (world.terrainBake) { bootLog('Loading the battlefield textures…', 0.62); await world.terrainBake; }
    bootLog('Building the battlefield…', 0.7);
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); // paint the stage name before the heavy constructor
    const { Game } = await import('./game.js');
    document.body.classList.add('ingame');
    const game = new Game(renderer, name, opts);
    window.game = game;
    bootLog('Compiling shaders…', 0.9);
    const { Touch } = await import('./touch.js'); game.touch = new Touch(game);
    renderer.setAnimationLoop(() => game.frame());
    const done = () => { if (ls) ls.hidden = true; bootLog('Ready', 1); };
    setTimeout(() => { if (window.GLB && GLB.releaseHold) GLB.releaseHold(); audio.preloadGame(); }, 0); // the first frame is queued: the rest of the match's models and the combat sounds may stream now
    (function wait() { if (!game.pipePending) done(); else setTimeout(wait, 50); })();
    return game;
  };

  // Show the HTML menu immediately. Heavy work (three.js import, renderer.init, KTX2/meshopt, GLBs, the 3D hero
  // terrain) runs afterwards so a cold ?gpuwebgl=1 boot cannot stall the menu behind shader compile or MenuScene.
  window.menu = new Menu(startGame); audio.initUI(); audio.music('menu');
  document.getElementById('btnCutscenes').onclick = () => openList();
  const loadEl = document.getElementById('loading'); if (loadEl) loadEl.remove();
  bootLog('Loading 3D engine…', 0.08);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const hadSW = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then(r => hadSW && r.update()).catch(e => console.warn('SW registration failed', e)); // explicit update check: Chrome's navigation soft-update can lag a whole visit
    // a newer build took control (deploy): reload into it while still on the menu; mid-match it waits for the next visit
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadSW && !window.__sfStarting && !world.matchStarted && !document.body.classList.contains('ingame') && !window.__sfReloading) { window.__sfReloading = true; location.reload(); } });
  }

  world.rendererReady = (async () => {
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    bootLog('Downloading three.js…', 0.12);
    const THREE = await import('three');
    setTHREE(THREE);
    bootLog('Initialising renderer…', 0.28);
    let renderer = null, name = '';
    if (window.__THREE_BUILD === 'webgpu') { // the import map points every "three" specifier at three.webgpu.js
      try {
        renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: /[?&]gpuwebgl=1\b/.test(location.search) }); await renderer.init();
        name = renderer.backend && renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGPURenderer (WebGL2 backend)';
      } catch (e) { // same build, WebGL2 backend (three.webgpu.js has no WebGLRenderer)
        console.warn('WebGPU init failed, using the WebGL2 backend:', e);
        renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: true }); await renderer.init(); name = 'WebGPURenderer (WebGL2 backend)';
      }
    } else {
      renderer = new THREE.WebGLRenderer({ antialias: true });
      name = 'WebGL';
    }
    if (renderer.isWebGPURenderer) { // device loss is unrecoverable for this renderer: report it once, and swallow the async pipeline rejections that follow
      const prev = renderer.onDeviceLost && renderer.onDeviceLost.bind(renderer);
      renderer.onDeviceLost = info => {
        if (window.__gpuLost) return; window.__gpuLost = true; console.warn('[gpu] WebGPU device lost (' + (info && info.message) + '); reload the page to recover');
        renderer.setAnimationLoop(null); // every later GPU call would throw
        const d = document.createElement('div'); d.id = 'gpuLost'; d.style.cssText = 'position:fixed;inset:auto 0 40% 0;margin:auto;width:max-content;z-index:2000;padding:14px 20px;background:#0b1018e6;border:1px solid #5aa9d6;border-radius:8px;color:#e9f2f8;font:600 15px Rajdhani,sans-serif;text-align:center';
        d.innerHTML = 'The graphics device was lost. <button style="margin-left:10px;font:inherit;padding:4px 12px;cursor:pointer">Reload</button>'; d.querySelector('button').onclick = () => location.reload(); document.body.appendChild(d);
      };
      addEventListener('unhandledrejection', e => { if (window.__gpuLost && e.reason && /GPU(Pipeline|Validation)?Error|OperationError/.test(e.reason.name || '')) e.preventDefault(); });
      void prev;
    }
    const coarse = matchMedia('(pointer: coarse)').matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, coarse ? 1.5 : 2));
    document.getElementById('view').appendChild(renderer.domElement);
    bootLog('Renderer ready', 0.45);
    return { renderer, name };
  })();

  const { renderer, name } = await world.rendererReady;
  world.renderer = renderer; world.name = name; window.__rendererName = name;

  bootLog('Loading models…', 0.55);
  const { preloadGLB, GLB, prioritizeRaces, onGLBProgress } = await import('./glb.js');
  window.GLB = GLB;
  world.prioritize = prioritizeRaces;
  const sel = document.getElementById('raceSel'), first = world.wantRaces || (sel && RNAME[sel.value] ? [sel.value] : []);
  onGLBProgress((d, n) => { const ls = document.getElementById('loadScreen'); if (!document.body.classList.contains('ingame') && world.glbSettled && (!ls || ls.hidden)) bootLog(`Streaming models ${d}/${n}`, 0.6 + 0.4 * d / n); });
  // Resolve the same promise startGame already awaits — never replace it with a later one, or an early click can see the stale initial promise and spawn the match before the KTX2 loader exists.
  // glbReady = loaders + essentials only; every other model streams in the background (GLB.allReady).
  world.terrainBake = import('./terrain.js').then(m => m.preloadTerrainBake()).catch(() => null); // pre-baked terrain textures (750 KB) instead of a 1-5 s JS bake at match start
  // no timeout: on a slow link the match waits on the load screen with real progress instead of starting without models
  preloadGLB(renderer, first, !!world.matchStarted, world.ownRace).then(v => { world.glbSettled = true; settleGlb(v); }, () => { world.glbSettled = true; settleGlb(false); });
  world.glbReady.then(() => bootLog('Models streaming', 0.6));
  world.glbReady.then(() => GLB.allReady).then(() => { if (!document.body.classList.contains('ingame')) bootLog('Ready', 1); audio.preloadGame(); });
  // cutscene prefetch: once the models are in and the menu is idle, fetch the opening cinematic and the selected race's intro
  // in full so the service worker keeps them (it then answers the video's range requests from cache: warm visits download
  // nothing). Only with a controlling SW (otherwise it would be a second download), and abandoned the moment a match starts
  // (the clip then streams from the network as before). Existing clips only.
  const mp4Fetch = async files => { // sequential, skips what the SW already holds; stops on abort
    if (!navigator.serviceWorker || !navigator.serviceWorker.controller || world.matchStarted || !window.caches) return;
    const ac = world.mp4Prefetch || (world.mp4Prefetch = new AbortController());
    for (const f of files) {
      if (world.matchStarted || ac.signal.aborted) break; const u = 'assets/cutscenes/' + f;
      try { if (await caches.match(new URL(u, location.href).pathname)) continue; await (await fetch(u, { signal: ac.signal })).arrayBuffer(); } catch (e) { break; }
    }
  };
  const raceClip = () => { const sel = document.getElementById('raceSel'), R = sel && RACES[sel.value]; return R && R.clip ? [R.clip] : []; };
  world.glbReady.then(() => GLB.allReady).then(() => new Promise(r => setTimeout(r, 1500))).then(() => {
    mp4Fetch([INTRO.file, ...raceClip()]);
    const sel = document.getElementById('raceSel'); if (sel) sel.addEventListener('change', () => mp4Fetch(raceClip())); // a newly picked race's intro
  });

  // The 3D menu scene (terrain + props) is a 4-5 s main-thread task: build it only after every model has streamed and the
  // thread is idle, and never once a match has been started (the hero image stays until then).
  if (!/[?&]menu3d=0\b/.test(location.search)) {
    world.glbReady.then(() => GLB.allReady).then(() => new Promise(r => window.requestIdleCallback ? requestIdleCallback(r, { timeout: 3000 }) : setTimeout(r, 200))).then(async () => {
      if (world.matchStarted) return;
      bootLog('Preparing the 3D scene…', 0.99);
      const { MenuScene } = await import('./menu3d.js');
      if (world.matchStarted) return;
      world.menu3d = window.__m3 = new MenuScene(renderer, world.glbReady);
      if (!document.body.classList.contains('ingame')) bootLog('Ready', 1);
    }).catch(e => console.warn('[menu3d] fallback to the hero image:', e));
  }
}
boot().catch(e => { console.error(e); const l = document.getElementById('loading') || document.getElementById('bootProg'); if (l) l.textContent = 'Failed: ' + e.message; });

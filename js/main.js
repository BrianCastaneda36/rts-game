import { setTHREE } from './T.js';
import { profile } from './profile.js';
import { Menu } from './menu.js';
import { audio } from './audio.js';
import { playCutscene, openList, INTRO, CLIPS } from './cutscene.js';
import { RACES } from './races.js';

function bootLog(msg, frac) {
  performance.mark('boot:' + msg);
  console.log('[boot]', (performance.now() / 1000).toFixed(2) + 's', msg);
  const el = document.getElementById('bootProg');
  if (!el) return;
  if (frac >= 1) { el.hidden = true; return; }
  el.hidden = false;
  const bar = el.querySelector('.bootProg-bar'), lab = el.querySelector('.bootProg-msg');
  if (bar && frac != null) bar.style.width = Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%';
  if (lab) lab.textContent = msg;
}

async function boot() {
  profile.load();
  let settleGlb; const world = { renderer: null, name: '', menu3d: null, glbReady: new Promise(r => { settleGlb = r; }) };

  const startGame = async (opts) => {
    const { renderer, name } = await world.rendererReady;
    if (world.menu3d) { world.menu3d.dispose(); world.menu3d = null; }
    if (opts.mode === 'sp') { // opening cinematic, then the chosen race's intro (each skippable with Skip / Esc / tap)
      await playCutscene(INTRO);
      const R = RACES[opts.slots[opts.me || 0].race], clip = R && CLIPS.find(c => c.file === R.clip); if (clip) await playCutscene(clip);
    }
    bootLog('Loading models…', 0.85);
    await world.glbReady;
    const { Game } = await import('./game.js');
    document.body.classList.add('ingame');
    const game = new Game(renderer, name, opts);
    window.game = game;
    const { Touch } = await import('./touch.js'); game.touch = new Touch(game);
    renderer.setAnimationLoop(() => game.frame());
    bootLog('Ready', 1);
    return game;
  };

  // Show the HTML menu immediately. Heavy work (three.js import, renderer.init, KTX2/meshopt, GLBs, the 3D hero
  // terrain) runs afterwards so a cold ?gpuwebgl=1 boot cannot stall the menu behind shader compile or MenuScene.
  window.menu = new Menu(startGame); audio.initUI(); audio.music('menu');
  document.getElementById('btnCutscenes').onclick = () => openList();
  const loadEl = document.getElementById('loading'); if (loadEl) loadEl.remove();
  bootLog('Loading 3D engine…', 0.08);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW registration failed', e));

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
    const coarse = matchMedia('(pointer: coarse)').matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, coarse ? 1.5 : 2));
    document.getElementById('view').appendChild(renderer.domElement);
    bootLog('Renderer ready', 0.45);
    return { renderer, name };
  })();

  const { renderer, name } = await world.rendererReady;
  world.renderer = renderer; world.name = name; window.__rendererName = name;

  bootLog('Loading models…', 0.55);
  const { preloadGLB, GLB } = await import('./glb.js');
  window.GLB = GLB;
  // Resolve the same promise startGame already awaits — never replace it with a later one, or an early click can see the stale initial promise and spawn the match before the KTX2 loader exists.
  Promise.race([preloadGLB(renderer), new Promise(r => setTimeout(r, 20000))]).then(v => settleGlb(v), () => settleGlb(false));
  world.glbReady.then(() => bootLog('Models ready', 0.9));

  if (!/[?&]menu3d=0\b/.test(location.search)) {
    bootLog('Preparing the 3D scene…', 0.65);
    try {
      const { MenuScene } = await import('./menu3d.js');
      world.menu3d = window.__m3 = new MenuScene(renderer, world.glbReady);
    } catch (e) { console.warn('[menu3d] fallback to the hero image:', e); }
  }
  world.glbReady.then(() => bootLog('Ready', 1));
}
boot().catch(e => { console.error(e); const l = document.getElementById('loading') || document.getElementById('bootProg'); if (l) l.textContent = 'Failed: ' + e.message; });

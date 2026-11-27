import { setTHREE } from './T.js';
import { profile } from './profile.js';
import { Menu } from './menu.js';
import { audio } from './audio.js';
import { playCutscene, openList, INTRO, CLIPS } from './cutscene.js';
import { RACES } from './races.js';
import { preloadGLB, GLB } from './glb.js';
import { MenuScene } from './menu3d.js';

async function boot() {
  profile.load();
  let THREE = null, renderer = null, name = '';
  if (window.__THREE_BUILD === 'webgpu') { // the import map points every "three" specifier at three.webgpu.js
    THREE = await import('three');
    try {
      renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: /[?&]gpuwebgl=1\b/.test(location.search) }); await renderer.init();
      name = renderer.backend && renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGPURenderer (WebGL2 backend)';
    } catch (e) { // same build, WebGL2 backend (three.webgpu.js has no WebGLRenderer)
      console.warn('WebGPU init failed, using the WebGL2 backend:', e);
      renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: true }); await renderer.init(); name = 'WebGPURenderer (WebGL2 backend)';
    }
  } else {
    THREE = await import('three');
    renderer = new THREE.WebGLRenderer({ antialias: true });
    name = 'WebGL';
  }
  setTHREE(THREE);
  window.GLB = GLB; const glbReady = Promise.race([preloadGLB(renderer), new Promise(r => setTimeout(r, 20000))]); // models load while the menu is up
  const coarse = matchMedia('(pointer: coarse)').matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, coarse ? 1.5 : 2));
  document.getElementById('view').appendChild(renderer.domElement);
  document.getElementById('loading').remove();
  let menu3d = null; // 6f live hero scene behind the menu (?menu3d=0 keeps the static hero image)
  if (!/[?&]menu3d=0\b/.test(location.search)) try { menu3d = window.__m3 = new MenuScene(renderer, glbReady); } catch (e) { console.warn('[menu3d] fallback to the hero image:', e); }
  const startGame = async (opts) => {
    if (menu3d) { menu3d.dispose(); menu3d = null; }
    if (opts.mode === 'sp') { // opening cinematic, then the chosen race's intro (each skippable with Skip / Esc / tap)
      await playCutscene(INTRO);
      const R = RACES[opts.slots[opts.me || 0].race], clip = R && CLIPS.find(c => c.file === R.clip); if (clip) await playCutscene(clip);
    }
    await glbReady;
    const { Game } = await import('./game.js');
    document.body.classList.add('ingame');
    const game = new Game(renderer, name, opts);
    window.game = game;
    const { Touch } = await import('./touch.js'); game.touch = new Touch(game);
    renderer.setAnimationLoop(() => game.frame());
    return game;
  };
  window.menu = new Menu(startGame); audio.initUI(); audio.music('menu'); // starts once audio is unlocked
  document.getElementById('btnCutscenes').onclick = () => openList();
  // PWA: register the service worker (relative so it works under /rts-game/)
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW registration failed', e));
}
boot().catch(e => { console.error(e); const l = document.getElementById('loading'); if (l) l.textContent = 'Failed: ' + e.message; });

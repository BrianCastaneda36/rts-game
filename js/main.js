import { setTHREE } from './T.js';
import { profile } from './profile.js';
import { Menu } from './menu.js';
import { audio } from './audio.js';
import { playCutscene, openList, INTRO, CLIPS } from './cutscene.js';
import { RACES } from './races.js';

async function boot() {
  profile.load();
  let THREE = null, renderer = null, name = '';
  if (navigator.gpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) {
        THREE = await import('three/webgpu');
        renderer = new THREE.WebGPURenderer({ antialias: true });
        await renderer.init();
        name = renderer.backend && renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGPURenderer (WebGL2 backend)';
      }
    } catch (e) { console.warn('WebGPU unavailable, falling back to WebGL:', e); renderer = null; }
  }
  if (!renderer) {
    THREE = await import('three');
    renderer = new THREE.WebGLRenderer({ antialias: true });
    name = 'WebGL';
  }
  setTHREE(THREE);
  const coarse = matchMedia('(pointer: coarse)').matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, coarse ? 1.5 : 2));
  document.getElementById('view').appendChild(renderer.domElement);
  document.getElementById('loading').remove();
  const startGame = async (opts) => {
    if (opts.mode === 'sp') { // opening cinematic, then the chosen race's intro (each skippable with Skip / Esc / tap)
      await playCutscene(INTRO);
      const R = RACES[opts.slots[opts.me || 0].race], clip = R && CLIPS.find(c => c.file === R.clip); if (clip) await playCutscene(clip);
    }
    const { Game } = await import('./game.js');
    document.body.classList.add('ingame');
    const game = new Game(renderer, name, opts);
    window.game = game;
    if (coarse) game.setQuality('Low');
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

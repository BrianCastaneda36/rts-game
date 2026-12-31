import { createGroundMotesAndBeams } from './vfx-atmosphere.js';
import { THREE, warmShaders, canCompileAsync } from './T.js';
import { Nav, N as NAV_N } from './path.js';
import { Terrain, heightAt, rayGround, BASES, ORE_FIELDS, fordSlow } from './terrain.js';
import { FordArt } from './fordArt.js';
import { BUILD, UNIT, MULT, AGES, LANDMARKS, WONDER_HOLD } from './defs.js';
import { EventBus } from './events.js';
import { AGES_ERAS, AGES_BUILD, AGES_UNIT, AGES_START, AGES_LANDMARKS, AGES_MAX_POP, hasResources, spendResources, refundResources, missingResourceMsg, agesGatherMultiplier } from './ages-defs.js';
import { spawnAgesNodes, nearestNode, assignWorkerToResource, assignWorkerToBuild, updateWorker, updateTradeCarts } from './ages-sim.js';
import { playCutscene, cutscenePlaying, CLIPS } from './cutscene.js';
import { toast, sfNotify } from './menu.js';
import { RACES, VAULT_CUT, randomRace } from './races.js';
import { modsFrom, profile } from './profile.js';
import { Disasters } from './disasters.js';
import { TYPES, HST } from './net.js';
import { makeMesh, makeGhost, setGhostValid, makeOre, geo, mat, setMeshHook, setRaceOf } from './models.js';
import { raceMesh, decorMesh, segEnds, distToSeg, lineSegments, SEG } from './defense.js';
import { FX } from './fx.js';
import { skyEnv } from './textures.js';
import { Commander } from './ai/commander.js';
import { makeTraits, decideUnit } from './ai/personality.js';
import { UI, KIT } from './ui.js';
import { Fog } from './fog.js';
import { UnitAnim, AnimSystem, SND_UNIT } from './anim.js';
import { loadLayers, makeSplatMaterial, PlacementGrid } from './splat.js';
import { makePipeline, defaultTier, FpsMeter, TIERS } from './post.js';
import { audio } from './audio.js';
import { initPause } from './pause.js';
import { DirectControl } from './direct-control.js';
import { SpaceArena } from './space-mode.js';
import { PhysicsDestruction } from './physics-destruction.js';
import { SandboxSystems } from './sandbox-systems.js';
import { SandboxUI } from './sandbox-ui.js';

let NEXT_ID = 1;
// v38: swallowed render / GPU errors are kept here (window.__errs) instead of vanishing
export function sfErr(kind, e) { try { const m = (e && (e.message || e.reason)) || String(e); (window.__errs = window.__errs || []).push({ t: Math.round(performance.now()), kind, msg: String(m).slice(0, 300) }); if (window.__errs.length > 60) window.__errs.shift(); console.warn('[' + kind + ']', m); } catch (x) {} }
// true when the canvas holds a drawn image (sampled in the same task as the draw), false when it is empty, null when it cannot be read
function canvasHasImage(cv) {
  try {
    if (!cv || !cv.width || !cv.height || !cv.isConnected) return false;
    const W = 24, H = 24, c = canvasHasImage.c || (canvasHasImage.c = Object.assign(document.createElement('canvas'), { width: W, height: H }));
    const x = c.getContext('2d', { willReadFrequently: true }); x.clearRect(0, 0, W, H); x.drawImage(cv, 0, 0, W, H);
    const d = x.getImageData(0, 0, W, H).data; let lit = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 8 && d[i] + d[i + 1] + d[i + 2] > 24) lit++;
    return lit > 0;
  } catch (e) { return null; }
}
// v42: cheap blank check. Reads five small 8x8 patches straight from the default framebuffer with gl.readPixels instead of
// copying the whole canvas into a 2D canvas and calling getImageData (that readback stalled 9-25 s on SwiftShader).
// Same test as canvasHasImage: lit when alpha > 8 and r+g+b > 24. Returns null when it cannot read (caller falls back).
// v42: probe patches as fractions of the drawing buffer, GL origin bottom-left. The top-left corner (x < 0.3, y > 0.7) is where
// v41 portraits were drawn, so no patch goes there.
const PROBE_SPOTS = [[0.5, 0.5], [0.3, 0.3], [0.7, 0.3], [0.7, 0.7], [0.5, 0.2]];
function fbHasImage(renderer) {
  try {
    if (!renderer || renderer.isWebGPURenderer) return null;
    const gl = renderer.getContext && renderer.getContext(); if (!gl || !gl.readPixels || (gl.isContextLost && gl.isContextLost())) return null;
    if (renderer.getRenderTarget && renderer.getRenderTarget()) return null;
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight; if (!W || !H) return false;
    const S = 8, px = fbHasImage.px || (fbHasImage.px = new Uint8Array(S * S * 4));
    const spots = PROBE_SPOTS; // v42: all patches stay out of the top-left portrait corner
    for (const [fx, fy] of spots) {
      const x = Math.max(0, Math.min(W - S, Math.floor(W * fx - S / 2))), y = Math.max(0, Math.min(H - S, Math.floor(H * fy - S / 2)));
      gl.readPixels(x, y, S, S, gl.RGBA, gl.UNSIGNED_BYTE, px);
      for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 8 && px[i] + px[i + 1] + px[i + 2] > 24) return true;
    }
    return false;
  } catch (e) { return null; }
}
if (typeof window !== 'undefined') window.__sfGpuFallback = (g, why) => gpuFallback(g, why);
// last step: this GPU path cannot draw the match. Remember it (7 days) so the next load takes the WebGL build, and restart this
// single-player match once on it right away (early in the match only); otherwise ask for a reload.
function gpuFallback(game, why) {
  sfErr('gpu-fallback', why);
  let once = false; try { once = sessionStorage.getItem('sf_gpu_fallback') === '1'; } catch (e) {}
  const onGPU = window.__THREE_BUILD === 'webgpu';
  if (onGPU) try { localStorage.setItem('sf_gpu_bad', String(Date.now())); } catch (e) {}
  // v40: keep the reason, so the page after the auto-restart can still report it in window.__errs
  try { localStorage.setItem('sf_gpu_reason', JSON.stringify({ t: Date.now(), why: String(why).slice(0, 300), build: window.__THREE_BUILD, renderer: (game && game.rendererName) || window.__rendererName || '', errs: (window.__errs || []).slice(-6) })); } catch (e) {}
  if (onGPU && !once && game.mode === 'sp' && game.time < 120 && !game.over) {
    try {
      sessionStorage.setItem('sf_gpu_fallback', '1'); const g = id => document.getElementById(id) || {};
      sessionStorage.setItem('sf_autostart', 'sp'); sessionStorage.setItem('sf_autoopts', JSON.stringify({ race: g('raceSel').value, aiCount: g('aiCount').value, disasters: !!g('disastersOn').checked, name: g('playerName').value }));
    } catch (e) {}
    try { game.renderer.setAnimationLoop(null); } catch (e) {}
    location.reload(); return;
  }
  if (document.getElementById('gpuLost')) return;
  const d = document.createElement('div'); d.id = 'gpuLost'; d.style.cssText = 'position:fixed;inset:auto 0 40% 0;margin:auto;width:max-content;max-width:90vw;z-index:2000;padding:14px 20px;background:#0b1018e6;border:1px solid #5aa9d6;border-radius:8px;color:#e9f2f8;font:600 15px Rajdhani,sans-serif;text-align:center';
  d.innerHTML = 'The 3D view could not be drawn on this graphics card. <button style="margin-left:10px;font:inherit;padding:4px 12px;cursor:pointer">Reload</button>'; d.querySelector('button').onclick = () => location.reload(); document.body.appendChild(d);
}
export const FAST = /[?&]fast=1\b/.test(location.search);
export const DEBUG = /[?&]debug=1\b/.test(location.search); // ?debug=1: Shift+A instant age-up (single player only)
const tmp = new THREE.Vector3();
const PROJ = { bullet: { speed: 70, size: 0.15, color: 0xffee88, boom: 0.6 }, rocket: { speed: 28, size: 0.3, color: 0xff8833, boom: 1.6 }, shell: { speed: 45, size: 0.3, color: 0xffcc55, boom: 1.4 } };
export function setNextId(n) { NEXT_ID = Math.max(NEXT_ID, n); }
export const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export const ORE_REGROW = 3; // credits/s per field at full strength (centre field); near-base fields get 20% (0.6/s). One harvester mines 35/s
const WARM_CHUNK = 1; // v41: one distinct material signature compiled per task in the staged first-render warm-up (was 3)

function makeSkyDome() {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512;
  const ctx = cv.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.00, '#1e467a');
  g.addColorStop(0.24, '#3c71ad');
  g.addColorStop(0.42, '#7ba8d1');
  g.addColorStop(0.50, '#cde0ee');
  g.addColorStop(0.55, '#dce2e6');
  g.addColorStop(0.68, '#7a8a8e');
  g.addColorStop(1.00, '#3a4648');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1024, 512);
  // Warm atmospheric sun-side horizon scattering glow
  const sg = ctx.createRadialGradient(780, 245, 10, 780, 245, 290);
  sg.addColorStop(0.0, 'rgba(255, 244, 214, 0.72)');
  sg.addColorStop(0.35, 'rgba(255, 220, 172, 0.34)');
  sg.addColorStop(1.0, 'rgba(255, 210, 160, 0)');
  ctx.fillStyle = sg; ctx.fillRect(0, 0, 1024, 512);
  // Subtle wispy high-altitude cirrus bands
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  for (let i = 0; i < 18; i++) {
    const cx = (i * 197 + 60) % 1024, cy = 120 + (i * 41) % 105;
    const rx = 55 + (i % 5) * 28, ry = 4 + (i % 3) * 3;
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(560, 24, 16), mat);
  dome.renderOrder = -20;
  return dome;
}
function makeSunHalo() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 4, 128, 128, 126);
  g.addColorStop(0.00, 'rgba(255, 254, 245, 1.0)');
  g.addColorStop(0.14, 'rgba(255, 244, 210, 0.92)');
  g.addColorStop(0.35, 'rgba(255, 216, 152, 0.38)');
  g.addColorStop(0.70, 'rgba(255, 195, 120, 0.10)');
  g.addColorStop(1.00, 'rgba(255, 180, 100, 0.0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
  const sp = new THREE.Sprite(mat); sp.scale.set(115, 115, 1); sp.renderOrder = -15;
  return sp;
}

export class Game {
  constructor(renderer, rendererName, opts = {}) {
    // deferred extras (HDRI, splat layers, ford art): start shortly after the first playable frames, when the main thread is idle
    this._later = []; this.later = f => { this._later.push(f); };
    setTimeout(() => { const run = () => { for (const f of this._later.splice(0)) try { f(); } catch (e) { console.warn('[later]', e); } this.later = f => f(); }; window.requestIdleCallback ? requestIdleCallback(run, { timeout: 1500 }) : run(); }, 600);
    this.renderer = renderer; this.rendererName = rendererName;
    this.mode = opts.mode || 'sp'; this.me = opts.me || 0; this.net = opts.net || null;
    this.difficulty = ['easy', 'normal', 'hard'].includes(opts.difficulty) ? opts.difficulty : 'normal'; // AI difficulty (menu picker)
    this.slots = opts.slots || [{ team: 0, human: true, name: 'You', ups: profile.data.upgrades }, { team: 1, human: false, name: 'AI' }];
    this.fast = FAST && this.mode === 'sp';
    this.isClient = this.mode === 'client'; this.authority = !this.isClient; this.netEvents = [];
    for (const sl of this.slots) if (!RACES[sl.race]) sl.race = randomRace(); // 'random' / missing -> concrete race (host decides, clients receive it)
    setRaceOf(team => KIT[this.slots[team] && this.slots[team].race] || 'avian');
    setMeshHook((type, team) => raceMesh(type, team, (this.slots[team] && this.slots[team].race) || 'BlueAvian')); // GLB models (procedural fallback)
    this.events = new EventBus();
    // isSpaceMode / isAgesMode already initialized above
    this.gameMode = (!this.isSpaceMode && (opts.gameMode === 'ages' || /[?&]mode=ages\b/.test(location.search))) ? 'ages' : 'quick';
    this.isAgesMode = this.gameMode === 'ages';
    this.mods = this.slots.map(sl => modsFrom(sl.human ? sl.ups : {}));
    this.tdefs = this.mods.map((m, i) => this.makeDefs(m, 0, i));
    const scene = this.scene = new THREE.Scene();
    // renderer: ACES tone mapping, sRGB output, soft shadows (works for WebGL and WebGPURenderer)
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = (renderer.isWebGPURenderer && renderer.backend && renderer.backend.isWebGLBackend) ? 1.44 : 1.34;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // v62 T2: horizon-matched exponential fog (FogExp2) + subtle height fog on WebGPU path (WebGL fallback uses FogExp2)
    const fogCol = new THREE.Color(0x9bb2c6);
    scene.background = fogCol; scene.fog = new THREE.FogExp2(fogCol, 0.0029);
    if (renderer.isWebGPURenderer && THREE.fog && THREE.positionWorld && THREE.cameraPosition && THREE.exp && !this.isSpaceMode) {
      const { fog, positionWorld, cameraPosition, color, float, exp, smoothstep } = THREE;
      const fDist = positionWorld.sub(cameraPosition).length();
      const fExp = float(1.0).sub(exp(fDist.mul(fDist).mul(-0.0029 * 0.0029)));
      const fHeight = float(1.0).sub(smoothstep(float(2.0), float(28.0), positionWorld.y).mul(0.55));
      scene.fogNode = fog(color(fogCol), fExp.mul(fHeight).clamp(0.0, 0.85));
    }
    // v48 AAA atmosphere: sky horizon gradient dome + glowing sun corona halo (100% WebGPURenderer safe)
    this.skyDome = makeSkyDome(); scene.add(this.skyDome);
    this.sunHalo = makeSunHalo(); this.sunHalo.position.set(260, 290, 185); scene.add(this.sunHalo);
    // v48: swap in sculpted seamless 2048x1024 equirectangular WebP ground skybox asynchronously
    new THREE.TextureLoader().load('assets/env/alien_day_sky_2048.webp?v=62', tex => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.mapping = THREE.EquirectangularReflectionMapping;
      if (this.skyDome && this.skyDome.material && !this.isSpaceMode) {
        this.skyDome.material.map = tex;
        this.skyDome.material.needsUpdate = true;
      }
      if (!this.isSpaceMode) scene.background = tex;
      this._groundSkyTex = tex;
    }, undefined, () => {});
    // 6b lighting + v48 3-point bounce/rim: CC0 HDRI sky for IBL reflections + warm ground hemisphere lift + cool fill + crisp back-rim
    // v61 G1: high-contrast outdoor rig — one strong warm key sun, cut ambient/fill/rim/env for deep cast shadows
    scene.environment = skyEnv(); if ('environmentIntensity' in scene) scene.environmentIntensity = 0.48;
    this.later(() => import('three/addons/loaders/RGBELoader.js').then(({ RGBELoader }) => new RGBELoader().loadAsync('assets/env/sky_kloofendal_48d_puresky_256.hdr?v=62')) // deferred: the painted sky covers the first seconds
      .then(t => { t.mapping = THREE.EquirectangularReflectionMapping; scene.environment = t; this.envHDR = t; if (this.dc && this.dc.precompile) setTimeout(() => { try { this.dc.precompile(true); } catch (e) {} }, 0); }).catch(e => console.warn('[env] HDRI unavailable, painted sky kept', e.message)));
    this.hemi = new THREE.HemisphereLight(0xd4eaff, 0x524838, 0.46); scene.add(this.hemi);
    this.fill = new THREE.DirectionalLight(0x6e9ef0, 0.24); this.fill.position.set(-75, 45, -60); scene.add(this.fill);
    this.rim = new THREE.DirectionalLight(0xcfe6ff, 0.36); this.rim.position.set(-50, 32, 75); scene.add(this.rim);
    const sun = this.sun = new THREE.DirectionalLight(0xffe8c4, 4.15); sun.position.set(82, 68, 52); this.sunOff = new THREE.Vector3(82, 68, 52);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.00035; sun.shadow.normalBias = 0.028; sun.shadow.radius = 2.5;
    Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 320 }); sun.shadow.camera.updateProjectionMatrix();
    scene.add(sun); scene.add(sun.target);
    this.fx = new FX(scene);
    this.groundAtmo = !this.isSpaceMode ? createGroundMotesAndBeams(scene) : null;
    this.shakeAmt = 0; this.dmgNums = []; this.showDmg = true; this.quality = defaultTier(renderer);
    this.fx.onBoom = (pos, size) => { const d = Math.hypot(pos.x - this.camTarget.x, pos.z - this.camTarget.z); this.addShake(size * 0.55 * Math.max(0, 1 - d / (40 + this.camDist * 0.6))); };
    this.camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.5, 1200);
    this.camTarget = new THREE.Vector3(BASES[this.me].x - Math.sign(BASES[this.me].x) * 12, 0, BASES[this.me].z - Math.sign(BASES[this.me].z) * 12); this.camDist = 52;
    // render pipeline (post-processing) is built before the first frame; nothing renders until it exists (see post.js)
    this.pipe = null; this.pipePending = true; this._probeAt = 12; this._drawn = 0;
    makePipeline(THREE, renderer, scene, this.camera, sun).then(p => { this.pipe = p; this.reprobe('post pipeline attached'); }).catch(e => { sfErr('post', e); console.error('[post]', e); this.pipe = null; })
      .finally(() => { this.pipePending = false; this.setQuality(this.quality, true); });
    this.isSpaceMode = opts.arena === 'space' || /[?&]arena=space\b/.test(location.search);
    const _preTerrain = new Set(scene.children);
    this.terrain = new Terrain(scene, renderer); this.anims = new AnimSystem(this);
    // v61 G3: single InstancedMesh soft contact shadow quads under every ground unit & building
    const csTex = new THREE.TextureLoader().load('assets/fx/contact_shadow_256.png?v=61', t => { t.needsUpdate = true; });
    const csGeo = new THREE.PlaneGeometry(1, 1); csGeo.rotateX(-Math.PI / 2);
    const csMat = new THREE.MeshBasicMaterial({ map: csTex, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.NormalBlending, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    this.contactShadows = new THREE.InstancedMesh(csGeo, csMat, 512);
    this.contactShadows.count = 0; this.contactShadows.frustumCulled = false; this.contactShadows.renderOrder = 1;
    this.contactShadows.raycast = () => {};
    if (!this.isSpaceMode) scene.add(this.contactShadows);
    this._csDummy = new THREE.Object3D();
    if (this.isSpaceMode) { for (const ch of scene.children) if (!_preTerrain.has(ch)) ch.visible = false; }
    this.pgrid = new PlacementGrid(scene, heightAt); this.terrain.bakedMat = this.terrain.mesh.material; // 6c: splat terrain swaps in once its layers load
    if (!(opts.arena === 'space' || /[?&]arena=space\b/.test(location.search))) this.later(() => loadLayers().then(tx => { this.terrain.splatMat = makeSplatMaterial(renderer, this.terrain.bakedMat, tx); this.applyTerrainTier(); }).catch(e => console.warn('[terrain] splat layers unavailable, baked albedo kept', e.message))); // deferred: baked albedo first
    this.nav = new Nav(); // navigation grid (after the terrain, which may add craters)
    if (!(opts.arena === 'space' || /[?&]arena=space\b/.test(location.search))) BASES.slice(0, this.slots.length).forEach(b => { // L1 Planetfall drop beacon: decor behind each start (toward the map corner)
      const m = decorMesh('lm_planetfall'); if (!m) return; const x = b.x + Math.sign(b.x) * 10, z = b.z + Math.sign(b.z) * 10;
      m.position.set(x, heightAt(x, z) - 0.1, z); m.rotation.y = Math.atan2(b.x, b.z); m.scale.setScalar(0.8); this.scene.add(m);
    });
    this.entities = []; this.ore = []; this.projectiles = []; this.effects = [];
    this.teams = this.slots.map((sl, i) => ({
      credits: this.isAgesMode ? 0 : (2500 + this.mods[i].credits),
      res: this.isAgesMode ? { ...AGES_START } : null,
      alive: true, dealt: 0, taken: 0, earned: 0,
      queues: this.isAgesMode ? { tc: [], hut_barracks: [], archery: [], market: [], stable: [], siege_workshop: [], barracks: [], factory: [] } : { barracks: [], factory: [] },
      age: 0,
    }));
    this.time = 0; this.selected = new Set(); this.placing = null; this.ghost = null; this.over = false;
    this.groups = {}; this.amove = false; this.keys = {}; this.mouse = { x: 0, y: 0, inside: false }; this.drag = null;
    this.raycaster = new THREE.Raycaster(); this.last = performance.now(); this.winT = 0;
    if (this.isClient) this.initOre(opts.oreInit || []); else { if (!this.isSpaceMode) { this.spawnOre(); if (this.isAgesMode) spawnAgesNodes(this); } else this.oreFields = []; this.setupBases(); }
    if (this.isSpaceMode) { this.spaceArena = new SpaceArena(this); this.spaceArena.convertEntitiesToSpace(); }
    audio.startGameMusic();
    audio.startAmbient(BASES.slice(0, this.slots.length).map(b => ({ x: b.x, z: b.z })));
    this.commanders = {};
    if (this.authority) for (const sl of this.slots) if (!sl.human) this.commanders[sl.team] = new Commander(this, sl.team);
    this.commander = Object.values(this.commanders)[0] || { thoughtHTML: this.isClient ? 'Multiplayer client: the host runs all AI.' : 'No AI players', brain: { save() {} }, removeFromWave() {} };
    this.disasters = new Disasters(this, opts.disasters !== false);
    this.matchPoints = 0; this.kills = 0; this.unitsBuilt = 0; this.buildingsBuilt = 0;
    this.fog = new Fog(this); // 6f fog of war (local player; computed per client)
    this.fordArt = this.isSpaceMode ? { update() {}, setQuality() {} } : new FordArt(this);
    import('./glb.js').then(({ onGLBModel }) => onGLBModel(k => { if (/^(turret|aa|wall|gate)_/.test(k)) this.swapDefenseModels([k]); else if (!k.startsWith('lm_')) this.swapUnitModels(); })); // models that stream in after the match started
    this.ui = new UI(this);
    this.bindInput(); this.pause = initPause(this); this.dc = new DirectControl(this); setTimeout(() => { if (this.dc && !this.dc.active) this.dc.precompile(); }, 600); this.destruction = new PhysicsDestruction(this);
    if (!this.isAgesMode) { this.sandbox = new SandboxSystems(this); this.sandboxUI = new SandboxUI(this, this.sandbox); }
    window.addEventListener('sf:camera-shake', ev => { if ((!this.dc || !this.dc.active) && ev.detail && ev.detail.trauma > 0) this.shakeAmt = Math.min(1.6, (this.shakeAmt || 0) + ev.detail.trauma * 1.15); });
    window.addEventListener('resize', () => this.resize()); this.resize();
  }

  // ---------- setup ----------
  spawnOre() {
    const g = geo();
    for (const f of ORE_FIELDS) for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * 8;
      const x = f.x + Math.cos(a) * rr, z = f.z + Math.sin(a) * rr;
      const m = makeOre(this.ore.length); m.position.set(x, heightAt(x, z) - 0.05, z);
      m.rotation.set(0, Math.random() * 6.28, 0); this.scene.add(m);
      this.ore.push({ pos: m.position, amount: 500, max: 500, mesh: m, field: ORE_FIELDS.indexOf(f) });
    }
    this.initOreFields();
  }
  // Regrowing ore: each field slowly refills its crystals (also re-seeding mined-out ones). Strongest at the contested
  // centre, weakest next to the bases; every field regrows slower than one harvester mines (35/s while scooping).
  initOreFields() {
    const near = f => Math.min(...BASES.map(b => Math.hypot(f.x - b.x, f.z - b.z)));
    this.oreFields = ORE_FIELDS.map((f, i) => ({ x: f.x, z: f.z, i, rate: ORE_REGROW * Math.max(0.2, Math.min(1, (near(f) - 30) / 50)), growing: false, n: this.ore.filter(o => o.field === i).length }));
    this.oreRegrowT = 0;
  }
  regrowOre(dt) {
    if (!this.oreFields || (this.oreRegrowT += dt) < 1) return; const step = this.oreRegrowT; this.oreRegrowT = 0;
    for (const F of this.oreFields) {
      // grow crystals that still have ore; only when none are left does one mined-out crystal re-seed (concentrated, so harvesters
      // aren't lured into hopping between dozens of near-empty crystals)
      let cr = this.ore.filter(o => o.field === F.i && o.amount > 0 && o.amount < o.max);
      if (!cr.length) { const z = this.ore.find(o => o.field === F.i && o.amount <= 0 && !this.oreBlocked(o)); cr = z ? [z] : []; }
      F.growing = cr.length > 0; if (!cr.length) continue;
      const each = F.rate * step / cr.length;
      for (const o of cr) { const was = o.amount; o.amount = Math.min(o.max, o.amount + each); o.mesh.scale.setScalar(0.4 + 0.6 * o.amount / o.max); if (was <= 0 && o.amount > 0 && !o.mesh.parent) this.scene.add(o.mesh); }
    }
  }
  oreBlocked(o) { for (const e of this.entities) if (e.isBuilding && !e.dead && Math.hypot(e.pos.x - o.pos.x, e.pos.z - o.pos.z) < (e.r || 2) + 1) return true; return false; } // never regrow under a building
  initOre(list) {
    const fieldOf = (x, z) => { let bi = 0, bd = 1e9; ORE_FIELDS.forEach((f, i) => { const d = Math.hypot(x - f.x, z - f.z); if (d < bd) { bd = d; bi = i; } }); return bi; };
    list.forEach(([x, z, amt], i) => { const m = makeOre(i); m.position.set(x, heightAt(x, z) - 0.05, z); m.rotation.y = Math.random() * 6.28; m.scale.setScalar(0.4 + 0.6 * amt / 500); if (amt > 0) this.scene.add(m); this.ore.push({ pos: m.position, amount: amt, max: 500, mesh: m, field: fieldOf(x, z) }); });
    this.initOreFields();
  }
  oreList() { return this.ore.map(o => [+o.pos.x.toFixed(2), +o.pos.z.toFixed(2), Math.round(o.amount)]); }
  raceOf(t) { return RACES[this.slots[t] && this.slots[t].race] || RACES.BlueAvian; }
  agesTable() { return this.isAgesMode ? AGES_ERAS : AGES; }
  buildTable() { return this.isAgesMode ? AGES_BUILD : BUILD; }
  unitTable() { return this.isAgesMode ? AGES_UNIT : UNIT; }
  landmarksTable() { return this.isAgesMode ? AGES_LANDMARKS : LANDMARKS; }
  canAfford(team, cost) {
    const tm = this.teams[team]; if (!tm) return false;
    return this.isAgesMode ? hasResources(tm.res, cost) : tm.credits >= (cost || 0);
  }
  pay(team, cost) {
    const tm = this.teams[team]; if (!tm) return;
    if (this.isAgesMode) { spendResources(tm.res, cost); tm.credits = tm.res.ore || 0; }
    else tm.credits -= (cost || 0);
  }
  refundCost(team, cost, frac = 1) {
    const tm = this.teams[team]; if (!tm) return;
    if (this.isAgesMode) { refundResources(tm.res, cost, frac); tm.credits = tm.res.ore || 0; }
    else tm.credits += Math.round((cost || 0) * frac);
  }
  costWhy(team, cost) {
    const tm = this.teams[team];
    return this.isAgesMode ? missingResourceMsg(tm.res, cost) : `Not enough credits: need ${cost}`;
  }
  popUsed(team) {
    let n = 0;
    for (const e of this.entities) if (!e.dead && !e.isBuilding && e.team === team) n += (e.def.pop || 1);
    const qs = this.teams[team] && this.teams[team].queues;
    if (qs) {
      const ut = this.unitTable();
      for (const q of Object.values(qs)) for (const item of q) n += ((ut[item.type] && ut[item.type].pop) || 1);
    }
    return n;
  }
  popCap(team) {
    let cap = 0;
    for (const e of this.entities) if (!e.dead && e.isBuilding && e.team === team && !e.constructing && e.def.popCap) cap += e.def.popCap;
    return Math.min(AGES_MAX_POP, cap);
  }
  makeDefs(m, age = 0, t = 0) {
    const eras = this.agesTable(), ut = this.unitTable();
    const unit = {}, A = eras[age] || eras[0], R = this.raceOf(t);
    const tier = Math.min(m.tankTier || 0, A.tankTierCap || 0);
    const tHp = [1, 1.25, 1.5][tier], tDmg = [1, 1.15, 1.3][tier], tSpd = tier >= 2 ? 1.1 : 1;
    for (const [k, d] of Object.entries(ut)) {
      const u = unit[k] = { ...d, cost: (d.cost && typeof d.cost === 'object') ? { ...d.cost } : d.cost };
      u.dmg *= m.dmg * A.dmg; u.rof *= m.rof; u.hp = Math.round(u.hp * A.hp); u.range = +(u.range * A.range).toFixed(1);
      if (k === 'tank') { u.hp = Math.round(u.hp * tHp); u.dmg *= tDmg; u.speed *= tSpd; u.name = ['Tank', 'Tank Mk II', 'Tank Mk III'][tier]; u.tier = tier; }
      if (!this.isAgesMode && k === 'rocket' && age < 1) u.cost = Math.round(u.cost * 1.25);
      if (u.armor === 'inf') { u.hp = Math.round(u.hp * m.infHp * (R.infHp || 1)); u.dmg *= m.infDmg; }
      u.hp = Math.round(u.hp * R.hp); u.dmg *= R.dmg; if (!(k === 'harvester' && R.speed > 1.1) && !u.worker) u.speed *= R.speed;
      u.range = +(u.range * R.range).toFixed(1); u.sight = Math.max(u.sight || 0, R.sight || 0); u.time /= R.prod || 1;
    }
    return { unit };
  }
  isHuman(t) { const s = this.slots[t]; return !!(s && s.human); }
  match(team, spec) { return spec >= 0 ? team === spec : team !== ~spec; }
  commanderOf(t) { return this.commanders[t] || this.commander; }
  setupBases() {
    BASES.slice(0, this.slots.length).forEach((b, t) => {
      const dx = -Math.sign(b.x), dz = -Math.sign(b.z);
      if (this.isAgesMode) {
        this.createBuilding(t, 'tc', b.x, b.z, false);
        for (let i = 0; i < 4; i++) {
          const w = this.createUnit(t, 'worker', b.x + dx * 7 + (i - 1.5) * 1.6, b.z + dz * 6.5);
          w.wstate = 'idle';
        }
        this.createUnit(t, 'scout', b.x + dx * 10.5, b.z + dz * 9.5);
        return;
      }
      this.createBuilding(t, 'cy', b.x, b.z, false);
      for (let i = 0; i < 3; i++) this.createUnit(t, 'rifle', b.x + dx * 9 + i * 1.5, b.z + dz * 7);
      for (let i = 0; i < 2; i++) this.createUnit(t, 'tank', b.x + dx * 12 + i * 3, b.z + dz * 11);
      if (this.isHuman(t) && !this.isSpaceMode) { this.createUnit(t, 'demolition', b.x + dx * 10.5, b.z + dz * 9.5); this.createUnit(t, 'harvester', b.x + dx * 7.5, b.z + dz * 11.5); }
    });
  }
  bdef(team, type) {
    const d = this.buildTable()[type] || BUILD[type];
    const n = d && d.defense && this.raceOf(team).defNames;
    return n && n[type] ? { ...d, name: n[type] } : d;
  }
  createBuilding(team, type, x, z, constructing, id, yaw = 0) {
    const def = this.bdef(team, type), mesh = makeMesh(type, team, def.seg ? SEG / 2.6 : def.r);
    if (id) NEXT_ID = Math.max(NEXT_ID, id + 1);
    mesh.position.set(x, heightAt(x, z), z); mesh.rotation.y = yaw; this.scene.add(mesh);
    const e = { id: id || NEXT_ID++, team, type, def, isBuilding: true, pos: mesh.position, hp: constructing ? def.hp * 0.2 : def.hp, maxHp: def.hp, r: def.r, mesh, constructing, progress: constructing ? 0 : 1, _progBucket: 0, dead: false, yaw, cd: 0 };
    if (constructing) mesh.scale.y = 0.1;
    this.entities.push(e);
    if (constructing && this.events) {
      const age = (this.teams[team] && this.teams[team].age) || 0;
      const pos = { x: +x.toFixed(2), y: +mesh.position.y.toFixed(2), z: +z.toFixed(2) };
      this.events.emit('construction:start', { entity: e, type, position: pos, team, age, duration: def.time });
      if (def.landmark) {
        const eras = this.agesTable();
        const toAge = def.landmark;
        this.events.emit('ageup:start', { entity: e, position: pos, team, age, fromAge: age, toAge, eraName: (eras[toAge] && eras[toAge].name) || '', duration: def.time });
      }
    }
    return e;
  }
  createUnit(team, type, x, z, id) {
    const def = this.tdefs[team].unit[type], mesh = makeMesh(type, team, def.r, def.tier || 0);
    if (id) NEXT_ID = Math.max(NEXT_ID, id + 1);
    mesh.position.set(x, heightAt(x, z) + (def.fly || 0), z); this.scene.add(mesh);
    if (mesh.userData.animSrc) { const an = mesh.userData.anim = new UnitAnim(mesh.userData.animSrc, type); an.onEvent = (hook, ev, pos) => this.animEvent(hook, pos); }
    if (type === 'shifter' && team !== this.me) { // what *this* viewer sees while it is disguised: one of their own riflemen
      const dg = makeMesh('rifle', this.me, def.r); dg.remove(dg.userData.ring); mesh.add(dg); mesh.userData.disguise = dg;
      mesh.userData.real = mesh.children.filter(c => c !== dg && c !== mesh.userData.ring);
    }
    const e = { id: id || NEXT_ID++, team, type, def, isBuilding: false, pos: mesh.position, hp: def.hp, maxHp: def.hp, r: def.r, mesh, dead: false,
      target: null, moveTo: null, moveSet: 0, attackMove: false, chase: false, cd: Math.random(), traits: makeTraits(),
      nextThink: this.time + 1 + Math.random() * 2, orderTime: -99, mood: 'idle', cargo: 0, hstate: 'toOre', wave: null, oreTarget: null };
    if (def.shield) { // Orb Glider: regenerating shield (30% of HP), recharges after 5 s out of combat
      e.shieldMax = e.shield = Math.round(def.hp * def.shield);
      const bub = new THREE.Mesh(new THREE.SphereGeometry(def.r * 2.2, 20, 14), new THREE.MeshStandardMaterial({ color: 0x7fd8ff, emissive: 0x3aa8ff, emissiveIntensity: 0.6, transparent: true, opacity: 0.18, depthWrite: false }));
      bub.position.y = 0.9; mesh.add(bub); mesh.userData.shield = bub;
    }
    this.entities.push(e); return e;
  }

  // ---------- queries ----------
  edist(u, t) { return t.def && t.def.seg ? distToSeg(u.pos.x, u.pos.z, t.pos.x, t.pos.z, t.yaw || 0) - 0.8 : d2(u.pos, t.pos) - (t.r || 0); }
  getCY(t) { return this.entities.find(e => !e.dead && e.team === t && (e.type === 'cy' || e.type === 'tc')); }
  basePos(t) { const c = this.getCY(t); return c ? c.pos : new THREE.Vector3(BASES[t].x, 0, BASES[t].z); }
  has(t, type) { return this.entities.some(e => !e.dead && e.team === t && e.type === type && !e.constructing); }
  producer(t, kind) { return this.entities.find(e => !e.dead && e.team === t && e.type === kind && !e.constructing); }
  harvSrc(t) { return this.producer(t, 'factory') || this.producer(t, 'cy') || this.producer(t, 'refinery'); } // economy safety net: the Construction Yard or a Refinery can also build Harvesters (every race)
  units(t) { return this.entities.filter(e => !e.dead && !e.isBuilding && this.match(e.team, t)); }
  buildings(t) { return this.entities.filter(e => !e.dead && e.isBuilding && e.team === t); }
  countType(t, type) { return this.entities.filter(e => !e.dead && e.team === t && e.type === type).length; }
  power(t) { let prod = 0, use = 0; for (const e of this.entities) if (!e.dead && e.isBuilding && e.team === t && !e.constructing) { if (e.def.power > 0) prod += e.def.power; else use -= e.def.power; } return { prod, use }; }
  armyValue(t) { let v = 0; for (const e of this.entities) if (!e.dead && !e.isBuilding && this.match(e.team, t) && e.type !== 'harvester' && !e.def.worker) { const c = typeof e.def.cost === 'number' ? e.def.cost : Object.values(e.def.cost || {}).reduce((a, b) => a + b, 0); v += c * e.hp / e.maxHp; } return v; }
  countNear(p, rad, team, bld = false) { let n = 0; for (const e of this.entities) if (!e.dead && this.match(e.team, team) && (bld || !e.isBuilding) && e.type !== 'harvester' && d2(e.pos, p) < rad) n++; return n; }
  threatNear(t) { return this.countNear(this.basePos(t), 35, ~t); }
  nearestEnemy(u, range) {
    let best = null, bestScore = 1e9;
    for (const e of this.entities) {
      if (e.dead || e.team === u.team) continue;
      const rawD = this.edist(u, e);
      const hgBonus = (!u.isBuilding && (u.pos.y - e.pos.y) > 1.2) ? 1.5 : 0;
      if (rawD > range + hgBonus) continue;
      if (e.disguised && rawD > 4) continue; // Reptilian shapeshifter: passes as a friendly until close
      if (e.def.fly && !(u.def.air > 0)) continue; // can't hit air
      const isThreat = (!e.isBuilding && e.def.dmg > 0) || (e.isBuilding && e.def.turret);
      const score = rawD + (isThreat ? 0 : (e.type === 'harvester' ? 5.5 : 7.5));
      if (score < bestScore) { bestScore = score; best = e; }
    }
    return best;
  }
  nearestOre(p, maxD = 1e9) { let best = null, bd = maxD; for (const o of this.ore) if (o.amount > 0) { const d = d2(o.pos, p); if (d < bd) { bd = d; best = o; } } return best; }
  nearestRefinery(u) { let best = null, bd = 1e9; for (const e of this.entities) if (!e.dead && e.team === u.team && e.type === 'refinery' && !e.constructing) { const d = d2(e.pos, u.pos); if (d < bd) { bd = d; best = e; } } return best; }

  // ---------- economy / production ----------
  reqMet(t, type) { return !this.reqWhy(t, type); }
  reqWhy(t, type) { // '' if buildable (ignoring cost), else the reason
    const bt = this.buildTable(), eras = this.agesTable();
    const d = bt[type]; if (!d) return 'Unavailable';
    const age = this.teams[t].age || 0;
    if (d.age && age < d.age) return `Requires ${eras[d.age].name}`;
    if (d.landmark) {
      if (age >= d.landmark) return 'Already reached';
      if (age < d.landmark - 1) return `Requires ${eras[d.landmark - 1].name}`;
      if (this.entities.some(e => !e.dead && e.team === t && e.type === type)) return 'Under construction';
      if (d.reqEraBuildings) {
        const { era, count } = d.reqEraBuildings;
        const have = this.entities.filter(e => !e.dead && e.isBuilding && e.team === t && !e.constructing && e.def.countsForAge === era).length;
        if (have < count) return `Requires ${count} ${eras[era].short} buildings (${have}/${count})`;
      }
    }
    if (d.req && !this.has(t, d.req)) return `Requires ${(bt[d.req] && bt[d.req].name) || d.req}`;
    if (d.max && this.countType(t, type) >= d.max) return `Max ${d.max}`;
    return '';
  }
  unitWhy(t, type) {
    const ut = this.unitTable(), bt = this.buildTable(), eras = this.agesTable();
    const d = ut[type]; if (!d) return 'Unavailable';
    if (d.race && d.race !== (this.slots[t] && this.slots[t].race)) return `${RACES[d.race].name} only`;
    const q = (this.teams[t].queues[d.from] || []);
    if (d.limit && this.countType(t, type) + q.filter(x => x.type === type).length >= d.limit) return `Limit ${d.limit}`;
    if (d.age && (this.teams[t].age || 0) < d.age) return `Requires ${eras[d.age].name}`;
    if (type === 'harvester' ? (this.isAgesMode ? !this.producer(t, 'factory') && !this.producer(t, 'refinery') : !this.harvSrc(t)) : !this.producer(t, d.from)) {
      return `Requires ${type === 'harvester' ? (this.isAgesMode ? 'War Factory or Refinery' : 'Construction Yard or Refinery') : ((bt[d.from] && bt[d.from].name) || d.from)}`;
    }
    return '';
  }
  nextLandmark(t) { return this.landmarksTable()[this.teams[t].age || 0] || null; }
  ageUp(t, fromNet = false, target) {
    const tm = this.teams[t]; if (!tm) return;
    const eras = this.agesTable(), maxAge = eras.length - 1;
    const fromAge = tm.age || 0, to = target ?? fromAge + 1;
    if (to > maxAge || to <= fromAge) return;
    const A = eras[to], cy = this.getCY(t), pos = cy ? { x: +cy.pos.x.toFixed(2), y: +cy.pos.y.toFixed(2), z: +cy.pos.z.toFixed(2) } : { x: 0, y: 0, z: 0 };
    if (this.events) this.events.emit('ageup:swap', { entity: cy || null, position: pos, team: t, age: to, fromAge, toAge: to, eraName: A.name });
    tm.age = to; this.tdefs[t] = this.makeDefs(this.mods[t], to, t);
    for (const e of this.entities) if (!e.dead && !e.isBuilding && e.team === t) { const nd = this.tdefs[t].unit[e.type]; if (!nd) continue; const f = e.hp / e.maxHp; e.def = nd; e.maxHp = nd.hp; if (!this.isClient) e.hp = nd.hp * f; }
    const name = this.slots[t] ? this.slots[t].name : 'Team ' + t;
    if (t === this.me) {
      toast(`🚀 ${A.name}${this.isAgesMode ? '' : ' Age'} reached!`);
      const clip = !this.isAgesMode && A.clip ? CLIPS.find(c => c.file === A.clip) : null;
      if (clip && this.mode === 'sp') playCutscene(clip).then(r => { if (r !== 'ended') audio.play('ageup', null, { force: true }); });
      else audio.play('ageup', null, { force: true });
      if (this.ui) this.ui.onAge && this.ui.onAge();
    } else { toast(`${name} has advanced to ${A.name}`); audio.play('enemyage'); }
    if (this.events) this.events.emit('ageup:end', { entity: cy || null, position: pos, team: t, age: to, fromAge, toAge: to, eraName: A.name });
  }
  canPlace(team, type, x, z, yaw = 0) {
    const bd = this.bdef(team, type);
    if (!bd) return false;
    if (bd.seg) return this.canPlaceSeg(team, x, z, yaw);
    const r = bd.r;
    if (Math.abs(x) > 84 || Math.abs(z) > 84 || !this.getCY(team)) return false;
    let near = false;
    for (const e of this.entities) {
      if (e.dead) continue;
      const d = Math.hypot(e.pos.x - x, e.pos.z - z);
      if (d < e.r + r + (e.isBuilding ? 1.2 : 0.2)) return false;
      if (e.isBuilding && e.team === team && d - e.r - r < 14) near = true;
    }
    if (!near) return false;
    for (const o of this.ore) if (o.amount > 0 && Math.hypot(o.pos.x - x, o.pos.z - z) < r + 1.5) return false;
    const h0 = heightAt(x, z);
    for (const [ax, az] of [[r, r], [-r, r], [r, -r], [-r, -r]]) if (Math.abs(heightAt(x + ax, z + az) - h0) > 1.8) return false;
    return true;
  }
  canPlaceSeg(team, x, z, yaw, extra = []) { // walls/gates: inside the map, near your base, on walkable ground, not overlapping
    if (Math.abs(x) > 86 || Math.abs(z) > 86 || !this.getCY(team)) return false;
    const dx = Math.cos(yaw), dz = -Math.sin(yaw); let near = false;
    for (let s = -2.6; s <= 2.61; s += 1.3) {
      const px = x + dx * s, pz = z + dz * s;
      if (this.nav.terrain[this.nav.idx(px, pz)]) return false;
      for (const o of this.ore) if (o.amount > 0 && Math.hypot(o.pos.x - px, o.pos.z - pz) < 2) return false;
    }
    for (const e of this.entities) {
      if (e.dead) continue;
      if (e.def.seg) { if (Math.hypot(e.pos.x - x, e.pos.z - z) < SEG - 0.3 && distToSeg(x, z, e.pos.x, e.pos.z, e.yaw || 0) < 1.4) return false; if (e.team === team && Math.hypot(e.pos.x - x, e.pos.z - z) < 20) near = true; continue; }
      const d = distToSeg(e.pos.x, e.pos.z, x, z, yaw);
      if (d < e.r + (e.isBuilding ? 1.0 : 0.3)) return false;
      if (e.isBuilding && e.team === team && Math.hypot(e.pos.x - x, e.pos.z - z) - e.r < 30) near = true;
    }
    for (const p of extra) if (Math.hypot(p.x - x, p.z - z) < SEG - 0.3 && distToSeg(x, z, p.x, p.z, p.yaw) < 1.4) return false;
    return near;
  }
  placeSegs(team, type, segs) { // a dragged wall/gate line: place every valid, affordable segment
    let n = 0; const done = [];
    for (const s of (segs || []).slice(0, 12)) {
      const def = this.bdef(team, type); if (!def || !def.seg || !this.canAfford(team, def.cost) || !this.reqMet(team, type)) break;
      if (!this.canPlaceSeg(team, s.x, s.z, s.yaw, done)) continue;
      this.pay(team, def.cost); this.createBuilding(team, type, s.x, s.z, true, null, s.yaw); done.push(s); n++;
    }
    if (n) audio.play('dustring', { x: done[0].x, y: heightAt(done[0].x, done[0].z), z: done[0].z });
    return n;
  }
  gatefy(team, id) { // swap one of your wall segments for a gate (wall refunded at 50%)
    const w = this.entities.find(e => e.id === id && !e.dead && e.team === team && e.type === 'wall'); if (!w) return false;
    if (this.teams[team].credits < BUILD.gate.cost || !this.reqMet(team, 'gate')) return false;
    this.teams[team].credits -= BUILD.gate.cost - Math.round(BUILD.wall.cost / 2); w.dead = true; this.scene.remove(w.mesh); this.selected.delete(w);
    this.createBuilding(team, 'gate', w.pos.x, w.pos.z, true, null, w.yaw); return true;
  }
  setGate(b, open) {
    if (!!b.gateOpen === open) return; b.gateOpen = open;
    audio.play('gate_' + ((this.slots[b.team] && this.slots[b.team].race) || 'Nordic'), b.pos);
  }
  updateDefense(b, dt) {
    if (b.def.gate) { // opens for friendly ground units nearby (own team only; enemies are blocked by the nav grid)
      let open = false; for (const u of this.entities) if (!u.dead && !u.isBuilding && u.team === b.team && !u.def.fly && Math.abs(u.pos.x - b.pos.x) < 6 && Math.abs(u.pos.z - b.pos.z) < 6 && distToSeg(u.pos.x, u.pos.z, b.pos.x, b.pos.z, b.yaw) < 4) { open = true; break; }
      this.setGate(b, open); return;
    }
    if (!b.def.turret) return;
    b.cd -= dt; b.powered = this.power(b.team).prod >= this.power(b.team).use; // turrets need power
    if (b.target && (b.target.dead || this.edist(b, b.target) > b.def.range || (b.def.aa ? !b.target.def.fly : b.target.def.fly))) b.target = null;
    if (!b.target && (this.tick6 = ((this.tick6 || 0) + 1) % 3) === 0) {
      let best = null, bd = 1e9;
      for (const e of this.entities) {
        if (e.dead || e.team === b.team || e.isBuilding || (b.def.aa ? !e.def.fly : !!e.def.fly) || (e.disguised && d2(e.pos, b.pos) > 4)) continue;
        const d = d2(e.pos, b.pos); if (d < b.def.range && d < bd) { bd = d; best = e; }
      }
      b.target = best;
    }
    if (b.target) {
      const ud = b.mesh.userData; // turn the whole turret model toward the target
      const want = Math.atan2(b.target.pos.x - b.pos.x, b.target.pos.z - b.pos.z); let df = want - b.mesh.rotation.y; while (df > Math.PI) df -= 2 * Math.PI; while (df < -Math.PI) df += 2 * Math.PI; b.mesh.rotation.y += df * Math.min(1, dt * 4);
      if (b.cd <= 0 && b.powered) { this.fire(b, b.target); b.cd = b.def.rof * (0.9 + Math.random() * 0.2); }
    }
  }
  costOf(team, type) {
    const d = this.bdef(team, type);
    if (!d) return 0;
    if (this.isAgesMode) return d.cost;
    return d.landmark && !this.isHuman(team) && this.difficulty !== 'easy' ? Math.round(d.cost * (d.landmark >= 2 ? 0.5 : 0.8)) : d.cost;
  }
  placeBuilding(team, type, x, z) {
    const def = this.bdef(team, type), tm = this.teams[team], cost = this.costOf(team, type);
    if (!def || !this.canAfford(team, cost) || !this.reqMet(team, type) || !this.canPlace(team, type, x, z)) return null;
    this.pay(team, cost); const nb = this.createBuilding(team, type, x, z, true);
    if (this.isAgesMode) {
      let bestW = null, bestD = 1e9;
      for (const u of this.entities) {
        if (u.dead || u.isBuilding || u.team !== team || !u.def.worker) continue;
        if (u.wstate === 'build' || u.wstate === 'toBuild') continue;
        const d = d2(u.pos, nb.pos) + (u.wstate === 'idle' ? 0 : 12);
        if (d < bestD) { bestD = d; bestW = u; }
      }
      if (bestW) assignWorkerToBuild(this, bestW, nb);
    }
    if (def.landmark) audio.play('landmark', team === this.me ? null : nb.pos);
    audio.play('dustring', nb.pos);
    if (team === this.me) { this.buildingsBuilt++; window.dispatchEvent(new CustomEvent('sf:build-queued', { detail: { type, kind: 'building' } })); }
    return nb;
  }
  enqueue(team, type) {
    const ut = this.unitTable(), def = ut[type], tm = this.teams[team];
    if (!def || !tm) return false;
    const cost = (this.tdefs[team] && this.tdefs[team].unit[type] ? this.tdefs[team].unit[type].cost : def.cost);
    const q = tm.queues[def.from] || (tm.queues[def.from] = []);
    if (!this.canAfford(team, cost) || this.unitWhy(team, type) || q.length >= 8) return false;
    if (this.isAgesMode && this.popUsed(team) + (def.pop || 1) > this.popCap(team)) return false;
    this.pay(team, cost); q.push({ type, t: 0, cost });
    if (team === this.me) window.dispatchEvent(new CustomEvent('sf:build-queued', { detail: { type, kind: 'unit' } }));
    return true;
  }
  queueWhy(team, type) {
    const ut = this.unitTable(), def = ut[type], tm = this.teams[team];
    if (!def || !tm) return 'Unavailable';
    const cost = (this.tdefs[team] && this.tdefs[team].unit[type] ? this.tdefs[team].unit[type].cost : def.cost);
    const q = tm.queues[def.from] || [];
    return this.unitWhy(team, type)
      || (this.isAgesMode && this.popUsed(team) + (def.pop || 1) > this.popCap(team) ? 'Need more houses (pop cap reached)' : '')
      || (q.length >= 8 ? 'Queue full (8)' : '')
      || (!this.canAfford(team, cost) ? this.costWhy(team, cost) : '');
  }
  queueUnit(type) { const why = this.queueWhy(this.me, type); if (why) { sfNotify(why, { variant: 'error' }); return false; } return this.command({ c: 'queue', type }); }
  cancel(team, type) {
    const def = this.unitTable()[type]; if (!def) return;
    const q = this.teams[team].queues[def.from]; if (!q) return;
    for (let i = q.length - 1; i >= 0; i--) if (q[i].type === type) { const refund = q[i].cost ?? (this.tdefs[team]?.unit[type]?.cost ?? def.cost); q.splice(i, 1); this.refundCost(team, refund, 1); return; }
  }
  spawnFrom(b, type) {
    let dx = -b.pos.x, dz = -b.pos.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    const sx = b.pos.x + dx * (b.r + 1.6), sz = b.pos.z + dz * (b.r + 1.6);
    const u = this.createUnit(b.team, type, sx, sz);
    if (b.team === this.me) { this.unitsBuilt++; audio.play('ready'); }
    if (type !== 'harvester' && b.rally) { u.moveTo = new THREE.Vector3(b.rally.x + (Math.random() - 0.5) * 4, 0, b.rally.z + (Math.random() - 0.5) * 4); u.moveSet = this.time; u.attackMove = true; } // rally point
    else if (type !== 'harvester') { u.moveTo = new THREE.Vector3(sx + dx * 6 + (Math.random() - 0.5) * 6, 0, sz + dz * 6 + (Math.random() - 0.5) * 6); u.moveSet = this.time; }
    return u;
  }
  updateProduction(dt) {
    for (let t = 0; t < this.teams.length; t++) {
      const pw = this.power(t), mult = pw.prod >= pw.use ? 1 : 0.5;
      if (t === this.me && mult < 1) audio.play('lowpower');
      if (t === this.me && mult < 1) { // v41: small HUD hint while low power slows or stalls production (throttled to once per 30 s)
        try {
          const busy = ['barracks', 'factory'].some(k => (this.teams[t].queues[k] || []).length) || this.entities.some(e => !e.dead && e.team === t && e.isBuilding && e.constructing);
          const hasProd = this.entities.some(e => !e.dead && e.team === t && e.isBuilding && !e.constructing && ['cy', 'barracks', 'factory'].includes(e.type));
          const now = performance.now();
          if ((busy || hasProd) && now - (this._lowPowHintT ?? -1e9) > 30000 && window.sfNotify) { this._lowPowHintT = now; window.sfNotify('Low power: build more Power Plants', { variant: 'warn' }); }
        } catch (e) {}
      }
      for (const k of Object.keys(this.teams[t].queues)) {
        const q = this.teams[t].queues[k]; if (!q.length) continue;
        const bs = this.entities.filter(e => !e.dead && e.team === t && e.type === k && !e.constructing); // every finished Barracks / War Factory works the shared queue in parallel
        if (!bs.length && k === 'factory') { // no War Factory: the CY / a Refinery still builds the first queued Harvester, even behind tanks waiting for a new factory
          const hi = q.findIndex(x => x.type === 'harvester'), h = hi >= 0 ? this.harvSrc(t) : null;
          if (h) { const it = q[hi]; it.t += dt * mult; if (it.t >= this.tdefs[t].unit.harvester.time) { q.splice(hi, 1); this.spawnFrom(h, 'harvester'); } }
          continue;
        }
        if (!bs.length) continue;
        const n = Math.min(bs.length, q.length), done = [];
        for (let i = 0; i < n; i++) { if (!bs[i] || (bs[i].type !== k && q[i].type !== 'harvester')) break; q[i].t += dt * mult; if (q[i].t >= this.tdefs[t].unit[q[i].type].time) done.push(i); }
        for (let j = done.length - 1; j >= 0; j--) { const i = done[j]; this.spawnFrom(bs[i], q.splice(i, 1)[0].type); }
      }
    }
  }

  // ---------- simulation ----------
  updateBuilding(b, dt) {
    if (!b.constructing) { if (b.def.defense && this.authority) this.updateDefense(b, dt); return; }
    let speedMult = 1;
    if (this.isAgesMode) {
      let builders = 0;
      for (const u of this.entities) if (!u.dead && !u.isBuilding && u.team === b.team && u.def.worker && u.wstate === 'build' && u.buildTarget === b) builders++;
      speedMult = builders >= 1 ? 1 / Math.pow(0.75, Math.min(builders, 6) - 1) : 0.25;
    }
    const step = (dt * speedMult) / Math.max(0.5, b.def.time);
    b.progress += step; b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.8 * step);
    b.mesh.scale.y = 0.1 + 0.9 * Math.min(1, b.progress);
    const bucket = Math.floor(Math.min(1, b.progress) * 10);
    if (this.events && bucket > (b._progBucket || 0) && b.progress < 1) {
      b._progBucket = bucket;
      this.events.emit('construction:progress', { entity: b, type: b.type, position: { x: +b.pos.x.toFixed(2), y: +b.pos.y.toFixed(2), z: +b.pos.z.toFixed(2) }, team: b.team, age: (this.teams[b.team] && this.teams[b.team].age) || 0, progress: +Math.min(1, b.progress).toFixed(2) });
    }
    if (b.progress >= 1) {
      b.constructing = false; b.progress = 1; b.mesh.scale.y = 1;
      if (b.team === this.me) audio.play('built');
      if (this.events) this.events.emit('construction:finish', { entity: b, type: b.type, position: { x: +b.pos.x.toFixed(2), y: +b.pos.y.toFixed(2), z: +b.pos.z.toFixed(2) }, team: b.team, age: (this.teams[b.team] && this.teams[b.team].age) || 0 });
      if (b.type === 'refinery') this.spawnFrom(b, 'harvester');
      if (b.def.landmark && this.authority) this.ageUp(b.team, false, b.def.landmark);
      if (b.def.wonder) b.doneT = this.time;
    }
  }
  moveToward(u, p, dt) {
    const w = u.def.fly ? p : this.nav.steer(u, p, this.time); // ground units follow A* paths around water, cliffs and structures
    let dx = w.x - u.pos.x, dz = w.z - u.pos.z; const L = Math.hypot(dx, dz); if (L < 0.01) return; dx /= L; dz /= L;
    const sp = Math.min(L, u.def.speed * dt * this.disasters.slowAt(u.pos) * fordSlow(u.pos.x, u.pos.z));
    let nx = Math.max(-91, Math.min(91, u.pos.x + dx * sp)), nz = Math.max(-91, Math.min(91, u.pos.z + dz * sp));
    if (!u.def.fly) { // never step into a blocked cell (slide along it instead)
      const nav = this.nav, t = u.team;
      if (nav.freeAt(u.pos.x, u.pos.z, t) && !nav.freeAt(nx, nz, t)) {
        if (nav.freeAt(nx, u.pos.z, t)) nz = u.pos.z; else if (nav.freeAt(u.pos.x, nz, t)) nx = u.pos.x; else { nx = u.pos.x; nz = u.pos.z; }
      }
    }
    u.pos.x = nx; u.pos.z = nz;
    this.faceDir(u, dx, dz, dt);
  }
  moveGroupSize(u) { // allies that got the same move (same click time, destinations within a formation)
    let n = 0; const p = u.moveTo, t = u.moveSet;
    for (const e of this.entities) if (!e.dead && !e.isBuilding && e.team === u.team && e.type !== 'harvester' && e.moveTo && Math.abs((e.moveSet || 0) - t) < 0.05 && d2(e.moveTo, p) < 10) n++;
    return n;
  }
  arrived(u, tol) { // reached, or close and the spot is blocked/crowded. Progress = remaining PATH length, so lake/cliff detours that first lead away from the goal are not stalls.
    // tight click radius for a lone unit (0.8); the crowded/blocked shortcut scales with formation size (0.35 / extra unit, cap 4)
    const d = d2(u.pos, u.moveTo); if (d < tol) return true;
    const rem = this.pathLeft(u);
    if (u.progSet !== u.moveSet) { u.progSet = u.moveSet; u.progD = rem; u.progT = this.time; u.repaths = 0; } else if (rem < u.progD - 0.4) { u.progD = rem; u.progT = this.time; u.repaths = 0; }
    const stall = this.time - u.progT;
    const rad = Math.min(4, 0.8 + 0.35 * Math.max(0, this.moveGroupSize(u) - 1));
    if (d < rad && (stall > 1.5 || !this.nav.freeAt(u.moveTo.x, u.moveTo.z, u.team))) return true;
    if (stall > 4) { // real stall: re-path (never counts as arrival); give up only after 4 re-paths without any progress
      u.repaths = (u.repaths || 0) + 1; u.progT = this.time; u.progD = rem; if (u.nav) u.nav.pts = null;
      if (u.repaths > 4) return true; // unreachable after 4 fresh paths (~20 s with zero progress): the caller cancels the order
    }
    return false;
  }
  pathLeft(u) { // remaining distance along the unit's current A* path (straight line when it has none / flies)
    const nv = u.nav, p = u.moveTo; if (u.def.fly || !nv || !nv.pts || !nv.pts.length) return d2(u.pos, p);
    let L = 0, x = u.pos.x, z = u.pos.z; for (let i = nv.i; i < nv.pts.length; i++) { const q = nv.pts[i]; L += Math.hypot(q.x - x, q.z - z); x = q.x; z = q.z; }
    return L + Math.hypot(p.x - x, p.z - z);
  }
  faceDir(u, dx, dz, dt) {
    const want = Math.atan2(dx, dz); let cur = u.mesh.rotation.y, diff = want - cur;
    while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
    u.mesh.rotation.y = cur + diff * Math.min(1, dt * 8);
  }
  updateUnit(u, dt) {
    if (u.dcControlled) return;
    if (u.def.worker) return updateWorker(this, u, dt);
    if (u.def.tradeCart) return;
    if (u.type === 'harvester') return this.updateHarvester(u, dt);
    const d = u.def; u.cd -= dt; if (u.suppressedT > 0) u.suppressedT = Math.max(0, u.suppressedT - dt);
    if (u.target && (u.target.dead || (u.target.def.fly && !(d.air > 0)))) u.target = null;
    if (u.target && u.moveTo && !u.attackMove && !u.chase) u.target = null; // an explicit move order beats auto-acquire/retaliation until it arrives (arrived() is pathLeft-based and re-paths stalls)
    if (!u.target && (!u.moveTo || u.attackMove)) { const e = this.nearestEnemy(u, u.hold ? d.range : d.range + 3 + (d.sight || 0)); if (e) { u.target = e; u.chase = false; } }
    if (u.target) {
      const ed = this.edist(u, u.target);
      if (u.hold && !u.chase && ed > d.range) u.target = null; // hold position: fire at what is in range, never step out
      else if (!u.chase && ed > d.range + 8) u.target = null;
      else if (u.type === 'demolition' && u.target.isBuilding && this.destruction) {
        if (ed > 2.6) {
          this.moveToward(u, u.target.pos, dt);
        } else {
          this.faceDir(u, u.target.pos.x - u.pos.x, u.target.pos.z - u.pos.z, dt);
          if (!this.destruction.hasArmedChargeOn(u.target.id)) {
            this.destruction.plantC4(u, u.target);
            // Back off to a safe blast radius after planting C4
            const dx = u.pos.x - u.target.pos.x, dz = u.pos.z - u.target.pos.z, len = Math.hypot(dx, dz) || 1;
            u.moveTo = new THREE.Vector3(u.pos.x + (dx / len) * 9, 0, u.pos.z + (dz / len) * 9);
            u.target = null; u.chase = false; u.moveSet = this.time;
          }
        }
      }
      else if (ed > d.range) this.moveToward(u, u.target.pos, dt);
      else {
        this.faceDir(u, u.target.pos.x - u.pos.x, u.target.pos.z - u.pos.z, dt);
        const an = u.mesh.userData.anim; if (an && !u.atkCued && u.cd <= 0.3) { if (u.cd < 0.3 - dt) u.cd = 0.3; u.atkCued = true; an.attack(u.pos); } // Attack clip at timeScale 1: hit frame (0.3 s) = damage tick
        if (u.cd <= 0) { u.atkCued = false; this.fire(u, u.target); u.cd = d.rof * (0.85 + Math.random() * 0.3) * (u.type === 'berserker' && u.hp < u.maxHp / 2 ? 0.66 : 1) * (u.suppressedT > 0 ? 1.22 : 1); }
      }
    } else if (u.moveTo) {
      if (this.arrived(u, 0.8)) {
        if (u.waypoints && u.waypoints.length) {
          const wp = u.waypoints.shift();
          u.moveTo = new THREE.Vector3(wp.x, 0, wp.z); u.attackMove = !!wp.am; u.moveSet = this.time; u.nav = null;
        } else { u.moveTo = null; u.attackMove = false; u.nav = null; }
      } else this.moveToward(u, u.moveTo, dt);
    }
  }
  updateHarvester(u, dt) {
    if (u.moveTo) { if (this.arrived(u, 1.5)) { u.moveTo = null; u.nav = null; } else { this.moveToward(u, u.moveTo, dt); return; } }
    const cap = u.def.cap, tm = this.teams[u.team];
    switch (u.hstate) {
      case 'toOre': {
        if (u.cargo >= cap) { u.hstate = 'toRef'; break; }
        let n = u.oreTarget; if (!n || n.amount <= 0) n = u.oreTarget = this.nearestOre(u.pos);
        if (!n) { u.mood = 'no ore left'; if (u.cargo > 0) u.hstate = 'toRef'; return; }
        u.mood = 'to ore';
        if (d2(u.pos, n.pos) > 2.2) this.moveToward(u, n.pos, dt); else u.hstate = 'harvest';
        break;
      }
      case 'harvest': {
        const n = u.oreTarget; u.mood = 'harvesting'; audio.play('harvest', u.pos);
        if (!n || n.amount <= 0) { u.hstate = 'toOre'; break; }
        const take = Math.min(35 * this.mods[u.team].harvest * agesGatherMultiplier(this, u.team) * dt, n.amount, cap - u.cargo); n.amount -= take; u.cargo += take;
        n.mesh.scale.setScalar(0.4 + 0.6 * n.amount / n.max); n.mesh.rotation.y += dt;
        if (n.amount <= 0) this.scene.remove(n.mesh);
        if (u.cargo >= cap - 0.01) u.hstate = 'toRef';
        break;
      }
      case 'toRef': {
        const r = this.nearestRefinery(u); if (!r) { u.mood = 'no refinery'; return; }
        u.mood = 'returning';
        if (this.edist(u, r) > 1.8) this.moveToward(u, r.pos, dt, r); else u.hstate = 'unload';
        break;
      }
      case 'unload': {
        u.mood = 'unloading'; if (u.team === this.me) audio.play('credits', u.pos);
        const a = Math.min(u.cargo, 150 * dt); u.cargo -= a; if (this.isAgesMode && tm.res) { tm.res.ore = (tm.res.ore || 0) + a; tm.credits = tm.res.ore; } else tm.credits += a; tm.earned += a;
        if (u.cargo <= 0.01) { u.cargo = 0; u.hstate = 'toOre'; }
        break;
      }
    }
  }
  separate() { // spatial-hash separation: ground with ground, air with air; never pushes a unit into a blocked cell
    const us = this.entities.filter(e => !e.dead && !e.isBuilding), grid = new Map(), C = 3, nav = this.nav;
    for (const a of us) { const k = Math.floor(a.pos.x / C) * 1000 + Math.floor(a.pos.z / C); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(a); }
    for (const a of us) {
      const ci = Math.floor(a.pos.x / C), cj = Math.floor(a.pos.z / C), fa = !!a.def.fly;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        const l = grid.get((ci + di) * 1000 + cj + dj); if (!l) continue;
        for (const b of l) {
          if (b.id <= a.id || !!b.def.fly !== fa) continue;
          const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, dd = Math.hypot(dx, dz), m = (a.r + b.r) * 1.05;
          if (dd >= m) continue;
          const ux = dd > 0.001 ? dx / dd : Math.cos(a.id), uz = dd > 0.001 ? dz / dd : Math.sin(a.id), p = (m - Math.max(dd, 0.001)) * 0.5;
          const ma = a.moveTo || a.nav ? 0.35 : 0.65, mb = 1 - ma; // the idle one yields more
          const ax = a.pos.x - ux * p * 2 * ma, az = a.pos.z - uz * p * 2 * ma, bx = b.pos.x + ux * p * 2 * mb, bz = b.pos.z + uz * p * 2 * mb;
          if (fa || nav.freeAt(ax, az, a.team)) { a.pos.x = ax; a.pos.z = az; }
          if (fa || nav.freeAt(bx, bz, b.team)) { b.pos.x = bx; b.pos.z = bz; }
        }
      }
    }
    for (const a of us) {
      if (!a.def.fly && !nav.freeAt(a.pos.x, a.pos.z, a.team)) { // spawned/stranded inside a structure: ease out to the nearest free cell
        const k = nav.nearestFree(nav.idx(a.pos.x, a.pos.z), a.team, 6);
        if (k >= 0) { a.pos.x += (nav.wx(k % NAV_N) - a.pos.x) * 0.25; a.pos.z += (nav.wx(Math.floor(k / NAV_N)) - a.pos.z) * 0.25; }
      }
      if (!a.dcControlled) a.pos.y = heightAt(a.pos.x, a.pos.z) + (a.def.fly || 0);
    }
  }
  fire(u, t) {
    const ambush = u.type === 'shifter' && u.disguised; // first shot from disguise: +100% damage
    if (u.type === 'shifter') { u.revealT = this.time + 6; u.disguised = false; }
    const raceSnd = 'race_' + (this.slots[u.team] ? this.slots[u.team].race : 'Nordic'); u.lastFire = this.time;
    if (u.def.melee) { // berserker axe / swarmling bite: no projectile
      u.mesh.userData.recoil = 1; if (u.team === this.me || t.team === this.me) audio.combat();
      const hitSnd = 'uattack_' + SND_UNIT[u.type], hasHit = !!u.mesh.userData.anim && audio.has(hitSnd); // hit sound at the damage tick (anim-event dispatch is LOD-gated)
      if (hasHit) audio.play(hitSnd, u.pos); else audio.play(raceSnd, u.pos);
      audio.play('impact', t.pos, { gain: 0.6, rate: 0.8 });
      if (this.net && this.authority) this.netEvents.push(['f', u.id, t.id]);
      this.fx.impact(new THREE.Vector3(t.pos.x, t.pos.y + 0.6, t.pos.z), 'bullet', t.isBuilding ? 'bld' : t.def.armor);
      if (!t.dead) this.damage(t, u.def.dmg * MULT.bullet[t.isBuilding ? 'bld' : t.def.armor] * 1.6 * (0.8 + Math.random() * 0.4), u, u.team);
      return;
    }
    const P = PROJ[u.def.weapon];
    const m = this.makeProjectile(u.def.weapon);
    const f = u.def.muzzle || 1; m.position.set(u.pos.x, u.pos.y + f, u.pos.z);
    const ud = u.mesh.userData;
    if (ud.muzzle) { u.mesh.updateMatrixWorld(true); ud.muzzle.getWorldPosition(m.position); }
    ud.recoil = 1; this.scene.add(m);
    if (this.net && this.authority) this.netEvents.push(['f', u.id, t.id]);
    const highGround = (!u.isBuilding && (u.pos.y - t.pos.y) > 1.2) ? 1.20 : 1.0;
    let flank = 1.0;
    if (!t.isBuilding && t.mesh) {
      const fx = Math.sin(t.mesh.rotation.y), fz = Math.cos(t.mesh.rotation.y);
      const dx = t.pos.x - u.pos.x, dz = t.pos.z - u.pos.z, dl = Math.hypot(dx, dz) || 1;
      // v61 P2: hits within +/-60 deg (cos 60 = 0.5) of a tank/heavy vehicle rear deal 2x damage
      if ((dx * fx + dz * fz) / dl >= 0.5) flank = (t.type === 'tank' || (t.def && t.def.armor === 'veh')) ? 2.0 : 1.25;
    }
    const vetMult = u.vetLevel >= 2 ? 1.25 : (u.vetLevel === 1 ? 1.12 : 1.0);
    const inCov = (flank === 1.0 && u.def.weapon === 'bullet' && this.inCover(t));
    const coverMult = inCov ? 0.78 : 1.0;
    const totalDmg = u.def.dmg * (ambush ? 2 : 1) * (t.def.fly ? (u.def.air || 0) : 1) * highGround * flank * vetMult * coverMult;
    this.projectiles.push({ mesh: m, target: t, attacker: u, team: u.team, dmg: totalDmg, flank: flank > 1.0, flankMult: flank, highGround: highGround > 1.0, weapon: u.def.weapon, P, aim: t.pos.clone() });
    const dir = new THREE.Vector3(t.pos.x - u.pos.x, 0, t.pos.z - u.pos.z).normalize();
    this.fx.muzzle(m.position, dir, u.def.weapon !== 'bullet');
    if (u.team === this.me || t.team === this.me) audio.combat();
    if (u.isBuilding) { const rc = (this.slots[u.team] && this.slots[u.team].race) || 'Nordic'; audio.play(u.def.aa && audio.has('aaturret_' + rc) ? 'aaturret_' + rc : 'turret_' + rc, u.pos); return; } // per-race turret fire (AA sound when delivered)
    audio.play(u.def.weapon === 'bullet' ? 'rifle' : u.def.weapon === 'rocket' ? 'rocket' : 'cannon', u.pos);
    const an = u.mesh.userData.anim; if (an && this.isClient) an.attack(u.pos); // clients only learn of the shot now
    if (an && SND_UNIT[u.type] && audio.has('uattack_' + SND_UNIT[u.type])) audio.play('uattack_' + SND_UNIT[u.type], u.pos); // hit sound at the damage tick (anim-event dispatch is LOD-gated)
    if (!(an && audio.has('uattack_' + SND_UNIT[u.type])) && Math.random() < ((u.def && u.def.race) ? 0.9 : 0.5)) audio.play(raceSnd, u.pos); // race attack layer (signature units almost always)
    if (u.type === 'rifle') this.fx.casing(new THREE.Vector3(u.pos.x, u.pos.y + 0.9, u.pos.z), dir.x, dir.z);
    if (u.type === 'tank') { this.fx.casing(new THREE.Vector3(u.pos.x, u.pos.y + 1.4, u.pos.z), -dir.x, -dir.z); this.fx.onBoom(u.pos, 0.35); }
  }
  inCover(e) {
    if (!e || e.dead || e.isBuilding || (e.def && (e.def.fly || e.def.armor !== 'inf')) || this.isSpaceMode) return false;
    const pts = this.terrain && this.terrain._coverPts;
    if (pts) {
      for (let i = 0; i < pts.length; i++) {
        const dx = e.pos.x - pts[i][0], dz = e.pos.z - pts[i][1];
        if (dx * dx + dz * dz < 17.64) return true; // 4.2m forest/cover radius
      }
    }
    for (const b of this.entities) {
      if (b.dead || !b.isBuilding || b.team !== e.team) continue;
      const dx = e.pos.x - b.pos.x, dz = e.pos.z - b.pos.z;
      const r = (b.r || 2) + 2.6;
      if (dx * dx + dz * dz < r * r) return true;
    }
    return false;
  }
  updateProjectiles(dt) {
    for (const p of this.projectiles) {
      if (!p.target.dead) p.aim.set(p.target.pos.x, p.target.pos.y + (p.target.isBuilding ? 1.5 : 0.6), p.target.pos.z);
      const pos = p.mesh.position; tmp.subVectors(p.aim, pos); const L = tmp.length(), step = p.P.speed * dt;
      if (p.weapon === 'rocket') p.mesh.position.y += Math.sin(this.time * 30) * 0.05;
      if (L > 0.01) p.mesh.lookAt(p.aim);
      if (p.weapon !== 'bullet') { p.tr = (p.tr || 0) + dt; if (p.tr > 0.025) { p.tr = 0; this.fx.trail(pos, p.weapon === 'rocket'); } }
      if (L <= step) {
        p.done = true; this.scene.remove(p.mesh);
        const arm = p.target.dead ? 'ground' : p.target.isBuilding ? 'bld' : p.target.def.armor;
        this.fx.impact(p.aim, p.weapon, arm);
        if (p.weapon === 'bullet') { if (arm !== 'inf') { audio.play('impact', p.aim); audio.play('spark', p.aim); } } else audio.play('hit', p.aim);
        if (p.weapon !== 'bullet') this.fx.explosion(p.aim, p.P.boom * (p.weapon === 'shell' ? 0.85 : 0.7), { debris: arm === 'veh' || arm === 'bld' ? 4 : 2 });
        if (!p.target.dead) {
          const arm = p.target.isBuilding ? 'bld' : p.target.def.armor;
          const armMult = (p.weapon === 'bullet' && arm === 'veh') ? Math.max(0.55, MULT[p.weapon][arm]) : MULT[p.weapon][arm];
          this.damage(p.target, p.dmg * armMult * (0.82 + Math.random() * 0.36), p.attacker, p.team);
          if (p.flank) {
            this.fx.impact(p.aim, 'bullet', 'veh');
            if (p.team === this.me) window.dispatchEvent(new CustomEvent('sf:combat-callout', { detail: { label: p.flankMult >= 2 ? 'REAR FLANK 2×' : 'REAR FLANK +25%', tone: 'crit' } }));
          } else if (p.highGround && p.team === this.me) {
            window.dispatchEvent(new CustomEvent('sf:combat-callout', { detail: { label: 'HIGH GROUND +20%', tone: 'high' } }));
          }
          if (!p.target.isBuilding && p.target.def && p.target.def.armor === 'inf' && !p.target.dead) {
            const supAdd = p.weapon === 'bullet' ? 0.45 : 1.6;
            p.target.suppressedT = Math.min(2.6, (p.target.suppressedT || 0) + supAdd);
          }
        }
        if (p.weapon === 'shell' || p.weapon === 'rocket') {
          for (const e of this.entities) {
            if (e.dead || e.team === p.team || e === p.target) continue;
            const sd = d2(e.pos, p.aim);
            if (sd < 2.6) {
              const fall = 1 - sd / 2.6;
              const sArm = e.isBuilding ? 'bld' : e.def.armor;
              this.damage(e, p.dmg * 0.35 * fall * MULT[p.weapon][sArm], p.attacker, p.team);
              if (!e.isBuilding && !e.dead) {
                const kx = (e.pos.x - p.aim.x) / (sd || 1), kz = (e.pos.z - p.aim.z) / (sd || 1);
                const push = (e.def && e.def.armor === 'inf' ? 0.95 : 0.45) * fall;
                e.pos.x += kx * push; e.pos.z += kz * push;
                if (e.mesh) { e.mesh.position.x = e.pos.x; e.mesh.position.z = e.pos.z; }
              }
            }
          }
        }
      } else pos.addScaledVector(tmp, step / L);
    }
    this.projectiles = this.projectiles.filter(p => !p.done);
  }
  damage(t, amt, attacker, team) {
    if (t.dead || !this.authority) return;
    if (this.isAgesMode && attacker && attacker.def) {
      if (attacker.def.vsCav && t.def && t.def.cav) amt *= attacker.def.vsCav;
      if (attacker.def.vsBld && t.isBuilding) amt *= attacker.def.vsBld;
      if ((attacker.def.age || 0) < 3 && t.def && t.def.armor === 'veh' && (t.def.age || 0) >= 3) amt *= 0.5;
      if (t.def && t.def.flatArmor) amt = Math.max(1, amt - t.def.flatArmor);
    }
    if (t.isBuilding) amt *= this.mods[t.team].bldArmor;
    if (this.net) this.netEvents.push(['h', t.id, Math.round(amt)]);
    if (t.shield > 0) { const s = Math.min(t.shield, amt); t.shield -= s; audio.play('shield_hit', t.pos); this.teams[team].dealt += s; amt -= s; t.lastHit = this.time; if (amt <= 0) { this.fx.hitFlash(t.mesh); return; } } // Orb Glider shield soaks first
    t.hp -= amt; this.teams[team].dealt += amt; if (this.dc) this.dc.onUnitDamaged(t, amt, attacker);
    if (t.def.seg) audio.play('wall_' + ((this.slots[t.team] && this.slots[t.team].race) || 'Nordic'), t.pos);
    if (attacker && this.raceOf(team).raid && team !== t.team && (t.type === 'refinery' || t.type === 'harvester')) this.raid(team, t, amt, attacker);
    this.fx.hitFlash(t.mesh); if (this.showDmg) { this.dmgNums.push({ x: t.pos.x + (Math.random() - .5), y: t.pos.y + (t.isBuilding ? 4 : 2), z: t.pos.z + (Math.random() - .5), amt: Math.round(amt), t: 0, big: amt >= 30 }); if (this.dmgNums.length > 60) this.dmgNums.shift(); } this.teams[t.team].taken += amt; t.lastHit = this.time;
    if (!t.isBuilding && t.type !== 'harvester' && !t.target && attacker && !attacker.dead && (!this.isHuman(t.team) || this.time - t.orderTime > 3)) { t.target = attacker; t.chase = false; }
    if (this.sandbox && attacker && !attacker.isBuilding) this.sandbox.awardCombatXp(attacker, t.hp <= 0 ? 45 : 10);
    if (t.hp <= 0) this.kill(t, team, attacker);
  }
  // Nordic raids: steal credits from the victim (15% cap per raid event, 60 s cooldown per victim); Vaults reduce it
  raid(team, t, amt, attacker) {
    // one raid event per (raider team, victim team) per 60 s: steals for up to 10 s, capped at 15% of the victim's bank when it began
    const vt = this.teams[t.team], key = team + '>' + t.team; this.raids = this.raids || {};
    let r = this.raids[key]; if (!r || this.time > r.cooldown) r = this.raids[key] = { until: this.time + 10, cooldown: this.time + 60, cap: vt.credits * 0.15, taken: 0 };
    if (this.time > r.until) return;
    const vaults = Math.min(2, this.entities.filter(e => !e.dead && e.team === t.team && e.type === 'vault' && !e.constructing).length);
    const want = amt * (attacker && attacker.type === 'berserker' ? 2 : 0.8) * Math.pow(VAULT_CUT, vaults) /* berserkers plunder 2x the damage dealt */, got = Math.max(0, Math.min(want, r.cap - r.taken, vt.credits));
    if (got <= 0) return; r.taken += got; vt.credits -= got; this.teams[team].credits += got; this.teams[team].stolen = (this.teams[team].stolen || 0) + got;
    if (team === this.me) { this.raidAcc = (this.raidAcc || 0) + got; if (!this.raidMsgT || this.time > this.raidMsgT) { this.raidMsgT = this.time + 4; setTimeout(() => { toast(`🪓 Raid! +$${Math.round(this.raidAcc)} plundered`); this.raidAcc = 0; }, 600); } }
    else if (t.team === this.me && (!this.raidWarnT || this.time > this.raidWarnT)) { this.raidWarnT = this.time + 8; toast(`⚠ Raiders are stealing your credits!${vaults < 2 ? ' Build a Vault.' : ''}`); }
  }
  kill(e, by, killer = null) {
    if (killer && !killer.dead && !killer.isBuilding && killer.team !== e.team) {
      killer.kills = (killer.kills || 0) + 1;
      const nextVet = killer.kills >= 3 ? 2 : (killer.kills >= 1 ? 1 : 0);
      if (nextVet > (killer.vetLevel || 0)) {
        killer.vetLevel = nextVet;
        const hpBoost = nextVet === 2 ? 1.22 : 1.12;
        killer.maxHp = Math.round(killer.def.hp * hpBoost);
        killer.hp = Math.min(killer.maxHp, killer.hp + Math.round(killer.maxHp * 0.25));
        if (killer.team === this.me) {
          if (this.fx) this.fx.impact(new THREE.Vector3(killer.pos.x, killer.pos.y + 1.4, killer.pos.z), 'bullet', 'veh');
          window.dispatchEvent(new CustomEvent('sf:combat-callout', { detail: { label: nextVet === 2 ? 'ELITE PROMOTED' : 'VETERAN PROMOTED', tone: 'vet' } }));
        }
      }
    }
    if (e.dead) return;
    e.dead = true; this.selected.delete(e);
    if (this.net && this.authority) this.netEvents.push(['k', e.id, by ?? -1]);
    if (by === this.me && e.team !== this.me) { this.kills++; this.awardPoints(Math.max(2, Math.round(e.def.cost / 25)), 'kill'); }
    const veh = !e.isBuilding && e.def.armor === 'veh', ud = e.mesh.userData;
    if (ud.orig) { for (const [o, m] of ud.orig) o.material = m; ud.orig = null; }
    if (e.isBuilding) { this.fx.explosion(e.pos, e.r * 0.9, { debris: 14 }); if (this.destruction && !this.isSpaceMode) this.destruction.collapseBuilding(e, e._lastBlastPos || e.pos, e._lastBlastOpts || {}); else this.fx.wreck(e.mesh, 'bld', e); audio.play('collapse', e.pos); audio.play('explode', e.pos, { gain: 0.7 }); }
    else if (this.anims.kill(e)) { if (veh) this.fx.explosion(e.pos, 1.2, { debris: 6 }); } // skinned unit: Death clip, then sinks (anim.js)
    else if (veh) { this.fx.explosion(e.pos, 1.9, { debris: 14 }); this.fx.wreck(e.mesh, 'veh', e); audio.play('explode', e.pos); }
    else { audio.play('impact', e.pos, { rate: 0.7 }); for (let i = 0; i < 4; i++) this.fx.dust(e.pos, 0.4); this.fx.wreck(e.mesh, 'inf', e); }
    if (e.wave) this.commanderOf(e.team).removeFromWave(e);
  }
  makeProjectile(w) {
    if (!this.projGeo) {
      const g = geo();
      this.projGeo = {
        bullet: [new THREE.BoxGeometry(0.06, 0.06, 1.6), new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })],
        shell: [g.sph, new THREE.MeshBasicMaterial({ color: 0xffd27a })],
        rocket: [new THREE.CylinderGeometry(0.07, 0.07, 0.7, 8).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6b6f5a, roughness: 0.5, metalness: 0.5 })],
      };
    }
    const [gg, mm] = this.projGeo[w], m = new THREE.Mesh(gg, mm);
    if (w === 'shell') m.scale.set(0.22, 0.22, 0.6);
    return m;
  }
  effect(p, size, color, life) {
    const m = new THREE.Mesh(geo().ring, mat(color, true, 0.75)); m.rotation.x = -Math.PI / 2; m.position.set(p.x, heightAt(p.x, p.z) + 0.25, p.z); m.scale.setScalar(0.01); this.scene.add(m);
    this.effects.push({ mesh: m, size, life, t: 0 });
  }
  updateEffects(dt) {
    for (const f of this.effects) { f.t += dt; const k = f.t / f.life; f.mesh.scale.setScalar(Math.max(0.01, f.size * (0.3 + 0.7 * k))); if (k >= 1) { f.done = true; this.scene.remove(f.mesh); } }
    this.effects = this.effects.filter(f => !f.done);
  }
  // ---------- Wonder victory: hold a completed Wonder for WONDER_HOLD seconds ----------
  hostWonders() {
    const left = this.teams.map(() => -1);
    for (const e of this.entities) if (!e.dead && e.type === 'wonder' && !e.constructing) { const r = Math.max(0, WONDER_HOLD - (this.time - (e.doneT ?? this.time))); left[e.team] = left[e.team] < 0 ? r : Math.min(left[e.team], r); }
    this.wonderLeft = left;
    const win = left.findIndex(r => r === 0);
    if (win >= 0 && !this.over) { console.info(`[elim] team ${win} held a Wonder for ${WONDER_HOLD}s: all other teams lose`); if (this.net) this.netEvents.push(['end', win]); for (let t = 0; t < this.teams.length; t++) if (t !== win) this.teams[t].alive = false; this.endMatch(win === this.me, win); }
  }
  // runs on every peer (clients get wonderLeft from snapshots): announcements, ticks, countdown HUD
  wonderFx() {
    const left = this.wonderLeft || [], prev = this.wonderPrev || [], el = document.getElementById('wonderBar');
    let html = '';
    left.forEach((r, t) => {
      if (r < 0) { if (prev[t] >= 0 && !this.over) { toast(`🏛 ${t === this.me ? 'Your' : this.teamName(t) + "'s"} Wonder has fallen. Its clock resets.`); } return; }
      if (!(prev[t] >= 0)) { audio.play('wonderbuilt', null, { force: true }); toast(t === this.me ? '🏛 Your Wonder is complete! Hold it for 7:00 to win.' : `🏛 ${this.teamName(t)} completed a Wonder! Destroy it within 7:00.`); }
      const bucket = r > 60 ? Math.ceil(r / 60) : 100 + Math.ceil(r / 10), pb = prev[t] > 60 ? Math.ceil(prev[t] / 60) : 100 + Math.ceil(prev[t] / 10);
      if (prev[t] >= 0 && bucket !== pb && r > 0) audio.play('wondertick', null, { force: true });
      const s = Math.ceil(r), mm = Math.floor(s / 60), ss = String(s % 60).padStart(2, '0');
      html += `<div class="wrow ${t === this.me ? 'mine' : 'enemy'} ${r <= 60 ? 'urgent' : ''}">🏛 ${t === this.me ? 'Your Wonder' : this.teamName(t) + ' Wonder'} <b>${mm}:${ss}</b></div>`;
    });
    this.wonderPrev = left.slice();
    if (el) { el.innerHTML = html; el.style.display = html ? 'block' : 'none'; }
  }
  teamName(t) { return (this.slots[t] && this.slots[t].name) || 'Team ' + t; }
  checkWin() {
    for (let t = 0; t < this.teams.length; t++) {
      if (this.isSpaceMode && this.teams[t].alive && !this.getCY(t)) {
        this.teams[t].alive = false;
        console.info(`[elim] space: team ${t} Orbital Command Station destroyed at ${this.time.toFixed(1)}s`);
        if (this.net) this.netEvents.push(['x', t]);
        continue;
      }
      if (this.teams[t].alive && !this.getCY(t) && !this.entities.some(e => !e.dead && e.team === t && (!e.isBuilding && (e.type !== 'harvester' || this.has(t, 'refinery')) || e.type === 'barracks' || e.type === 'factory'))) { /* harvesters with no refinery left can never earn or act: they don't keep a team alive */ this.teams[t].alive = false; console.info(`[elim] team ${t} eliminated at ${this.time.toFixed(1)}s: no Construction Yard, no units, no Barracks/War Factory (buildings left: ${this.buildings(t).map(b => b.type).join(',') || 'none'})`); if (this.net) this.netEvents.push(['x', t]); }
    }
    const alive = this.teams.map((tm, i) => tm.alive ? i : -1).filter(i => i >= 0);
    if (this.isHuman(this.me) && !this.teams[this.me].alive) return this.endMatch(false, alive.length === 1 ? alive[0] : -1);
    if (alive.length <= 1) { if (this.net) this.netEvents.push(['end', alive[0] ?? -1]); this.endMatch(alive[0] === this.me, alive[0] ?? -1); }
  }
  endMatch(win, winner = -1) {
    if (this.over) return; this.over = true;
    for (const c of Object.values(this.commanders)) c.brain.save();
    if (!this.isHuman(this.me)) { // AI-only match / spectator: not a participant -> no VICTORY/DEFEAT, no points, '<Race> WINS'
      console.info(`[elim] match over: winner team ${winner}`); audio.stopMusic(1.2); this.winner = winner;
      setTimeout(() => this.ui.showEnd(null, 0, winner), 600); return;
    }
    const pts = win ? 500 + this.slots.length * 100 : 100;
    this.awardPoints(pts, win ? 'victory' : 'participation');
    if (win) profile.data.wins++; else profile.data.losses++; profile.data.kills += this.kills; profile.save();
    audio.stopMusic(1.2);
    const clip = CLIPS.find(c => c.file === (win ? 'CUT_Ending_Victory_01.mp4' : 'CUT_Ending_Defeat_01.mp4'));
    setTimeout(() => playCutscene(clip).then(r => { // the ending videos carry their own sting; use the stand-alone sting only if skipped / failed
      if (r !== 'ended') audio.play(win ? 'sting_victory' : 'sting_defeat', null, { force: true });
      this.ui.showEnd(win, this.matchPoints);
    }), 1200);
  }
  envDamage(e, amt) {
    if (e.dead || !this.authority || amt <= 0) return;
    if (e.isBuilding) amt *= this.mods[e.team].bldArmor;
    e.hp -= amt; this.teams[e.team].taken += amt; e.lastHit = this.time; this.fx.hitFlash(e.mesh);
    if (this.net) this.netEvents.push(['h', e.id, Math.round(amt)]);
    if (this.showDmg) this.pushDmg(e, amt);
    if (e.hp <= 0) this.kill(e, -1);
  }
  pushDmg(t, amt) { this.dmgNums.push({ x: t.pos.x + (Math.random() - .5), y: t.pos.y + (t.isBuilding ? 4 : 2), z: t.pos.z + (Math.random() - .5), amt: Math.round(amt), t: 0, big: amt >= 30 }); if (this.dmgNums.length > 60) this.dmgNums.shift(); }
  awardPoints(n, why) { this.matchPoints += n; profile.add(n, why); }
  update(dt) {
    this.regrowOre(dt);
    this.time += dt;
    this.nav.sync(this.entities); this.nav.budget = 6;
    for (const e of this.entities) if (!e.dead) { if (e.hp <= 0) { this.kill(e, e.team === 0 ? 1 : 0, null); continue; } if (e.isBuilding) this.updateBuilding(e, dt); else this.updateUnit(e, dt); }
    this.separate();
    if (this.isAgesMode) updateTradeCarts(this, dt);
    this.updateProduction(dt); this.updateProjectiles(dt); this.updateEffects(dt);
    for (const e of this.entities) if (!e.dead && !e.isBuilding && this.time >= e.nextThink) { decideUnit(this, e); e.nextThink = this.time + 1.5 + Math.random() * 1.5; }
    for (const c of Object.values(this.commanders)) c.update(dt);
    this.disasters.update(dt);
    if (this.sandbox) this.sandbox.update(dt);
    if (this.groundAtmo && !this.isSpaceMode) this.groundAtmo.update(dt);
    const ern = this.teams[this.me].earned, k = Math.floor(ern / 100); if (k > (this.harvPts || 0)) { this.awardPoints((k - (this.harvPts || 0)) * 2, 'harvest'); this.harvPts = k; }
    this.entities = this.entities.filter(e => !e.dead);
    this.hostWonders();
    if ((this.winT += dt) > 1) { this.winT = 0; this.checkWin(); }
  }
  frame() {
    this._frames = (this._frames || 0) + 1;
    if (!this.fps) this.fps = new FpsMeter(this);
    if (!this._warming && (this._drawn || 0) >= 3 && this.ui && this.ui.portraitQ && this.ui.portraitQ.pending.length && this.time > 0.3 && this.portraitTurn()) this.ui.portraitQ.step(1); // v41: after the first real frames, one portrait per frame (same rAF as the game render below: never presents a portrait frame)
    const now = performance.now(), dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    const paused = this.mode === 'sp' && (cutscenePlaying() || this.userPaused); // single player pauses for age cutscenes and the pause menu; multiplayer keeps running
    const reps = FAST && this.mode === 'sp' ? 4 : 1; // ?fast=1 test flag: 4x single-player game speed
    for (let i = 0; i < reps; i++) { if (this.isClient) this.clientUpdate(dt); else if (!this.over && !paused) this.update(dt); else if (!paused) this.updateEffects(dt); }
    if (this.net && this.authority) this.net.tick(dt);
    if (!paused) this.updateRaces(dt);
    this.wonderFx();
    if (this.spaceArena && !paused) this.spaceArena.update(dt);
    if (this.destruction) this.destruction.update(paused ? 0 : dt);
    if (this.dc) this.dc.update(paused ? 0 : dt);
    this.updateCamera(dt); this.updateGhost(); this.updateVisuals(this.userPaused && paused ? 0 : dt); this.anims.update(paused ? 0 : dt * reps);
    // v38: drawFrame() never lets a stuck warm-up / post pipeline / throwing draw keep the 3D view blank, and checks that frames really reach the canvas
    if (this.userPaused && paused && this._pauseDrawn) { /* pause menu: the frozen frame stays on screen, no redraw (keeps the menu responsive) */ }
    else if (this.drawFrame() && !paused) {
      // v40: the blank-view check used to stop for good after its two good probes, so a post pipeline that attached later (or a quality /
      // renderer change) could draw black unnoticed. Re-arm it whenever the render path differs from the one that was checked.
      if (this._probeDone && this._probeSig && this._probeSig !== this.renderSig()) this.reprobe('render path changed');
      if (!this._probeDone && this._drawn >= this._probeAt) this.probeCanvas();
    }
    if (this.isAgesMode && this.userPaused && paused) {
      // Present one additional frame on the tick after the first paused frame or a resize.
      if (!this._pauseDrawn) {
        if (!this._agesPauseExtra) {
          this._agesPauseExtra = true;
          this._pauseDrawn = false;
        } else {
          this._agesPauseExtra = false;
          this._pauseDrawn = true;
        }
      }
    } else {
      this._pauseDrawn = !!(this.userPaused && paused);
      if (this.isAgesMode) this._agesPauseExtra = false;
    }
    this.fps.tick(performance.now() - now, dt);
    { // selection rings: snap 1.25 -> 1.0 in 180 ms, then an idle breathe (opacity 0.85-1.0, scale +-1.5%, 2.4 s sine, random phase per unit; own material per selected ring)
      const now = performance.now(), reduce = window.HudMotion && HudMotion.reduced(), w = now / 1000 * Math.PI * 2 / 2.4;
      for (const e of this.selected) {
        const r = e.mesh.userData.ring, ud = r.userData, t0 = ud.snapT; if (ud.base === undefined) continue; let f = 1;
        if (t0 !== undefined) { const k = Math.min(1, (now - t0) / 180); f = reduce ? 1 : 1.25 - 0.25 * (1 - Math.pow(1 - k, 4)); if (k >= 1) ud.snapT = undefined; }
        const b = reduce ? 1 : Math.sin(w + ud.phase); r.scale.setScalar(ud.base * f * (1 + 0.015 * (reduce ? 0 : b))); if (ud.ownMat) r.material.opacity = 0.925 + 0.075 * b;
      }
    }
    this.fog.update(dt); this.ui.update(dt); if (this.sandboxUI) this.sandboxUI.update(); this.ui.drawOverlay(); if (this.showDmg) this.drawDamageNumbers(dt); else this.dmgNums.length = 0;
  }

  // ---------- race mechanics (regen, hive queen, shapeshifter disguise) ----------
  updateRaces(dt) {
    for (const e of this.entities) {
      if (e.dead) continue;
      if (e.type === 'shifter') { // disguise: hidden until it fires (6 s) or an enemy is within 4
        let near = false; if (this.time > (e.revealT || 0)) for (const o of this.entities) if (!o.dead && o.team !== e.team && !o.isBuilding && d2(o.pos, e.pos) < 4) { near = true; break; }
        e.disguised = this.time > (e.revealT || 0) && !near;
        const ud = e.mesh.userData; if (ud.disguise) { ud.disguise.visible = e.disguised; for (const c of ud.real) c.visible = !e.disguised; }
      }
      { const ud = e.mesh.userData;
        if (ud.shield) { const f = e.shieldMax ? (e.shield || 0) / e.shieldMax : 0; ud.shield.visible = f > 0.02; ud.shield.material.opacity = 0.05 + 0.2 * f; }
        if (ud.door) { const m = ud.door.material, want = e.gateOpen || e.constructing ? 0 : 0.45; m.opacity += (want - m.opacity) * Math.min(1, dt * 6); ud.door.visible = m.opacity > 0.02; } }
      if (!this.authority || this.over) continue;
      const R = this.raceOf(e.team);
      if (e.shieldMax && this.time - Math.max(e.lastHit || -99, e.lastFire || -99) > 5 && e.shield < e.shieldMax) {
        if (!e.regenOn) { e.regenOn = true; audio.play('shield_regen', e.pos); }
        e.shield = Math.min(e.shieldMax, e.shield + e.shieldMax * 0.2 * dt); if (e.shield >= e.shieldMax) { e.regenOn = false; audio.play('shield_up', e.pos); }
      } else if (e.shieldMax) e.regenOn = e.regenOn && e.shield < e.shieldMax && this.time - Math.max(e.lastHit || -99, e.lastFire || -99) > 5;
      if (R.regen && this.time - (e.lastHit || -99) > 4 && e.hp < e.maxHp && !e.constructing) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * R.regen * (e.isBuilding ? 0.33 : 1) * dt);
      if (e.type === 'queen') {
        e.spawnT = (e.spawnT ?? 12) - dt;
        if (e.spawnT <= 0) { e.spawnT = 12; if (this.countType(e.team, 'swarmling') < 24) { const a = Math.random() * 6.28, s = this.createUnit(e.team, 'swarmling', e.pos.x + Math.cos(a) * 2.5, e.pos.z + Math.sin(a) * 2.5); s.moveTo = new THREE.Vector3(e.pos.x + Math.cos(a) * 5, 0, e.pos.z + Math.sin(a) * 5); s.moveSet = this.time; } }
        for (const o of this.entities) if (!o.dead && o.team === e.team && !o.isBuilding && o !== e && o.hp < o.maxHp && d2(o.pos, e.pos) < 8) o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.02 * dt);
      }
    }
  }

  // ---------- multiplayer client ----------
  clientUpdate(dt) {
    this.time += dt;
    for (const e of this.entities) {
      if (e.dead || !e.net) continue; const n = e.net, k = Math.min(1, dt * 12);
      e.pos.x += (n.x - e.pos.x) * k; e.pos.z += (n.z - e.pos.z) * k; e.pos.y = heightAt(e.pos.x, e.pos.z) + (e.def.fly || 0);
      let dr = n.ry - e.mesh.rotation.y; while (dr > Math.PI) dr -= Math.PI * 2; while (dr < -Math.PI) dr += Math.PI * 2; e.mesh.rotation.y += dr * k;
    }
    this.updateProjectiles(dt); this.updateEffects(dt);
    this.entities = this.entities.filter(e => !e.dead);
    const ern = this.teams[this.me].earned, kk = Math.floor(ern / 100); if (kk > (this.harvPts ?? kk)) this.awardPoints((kk - this.harvPts) * 2, 'harvest'); this.harvPts = kk;
  }
  applySnapshot(m) {
    const byId = new Map(this.entities.map(e => [e.id, e])), seen = new Set(); this.snapN = (this.snapN || 0) + 1;
    for (const [id, ti, team, x, z, ry, hp, a, b, s9] of m.e) {
      const type = TYPES[ti]; let e = byId.get(id); seen.add(id);
      if (!e) { e = BUILD[type] ? this.createBuilding(team, type, x, z, a >= 0, id) : this.createUnit(team, type, x, z, id); e.mesh.rotation.y = ry; byId.set(id, e); if (e.isBuilding && a >= 0 && a < 0.2 && this.snapN > 1) audio.play('dustring', e.pos); } // guests hear the dust ring for every new placement (anyone's)
      e.net = { x, z, ry }; e.hp = hp; if (e.isBuilding) { e.yaw = ry; if (e.def.gate) this.setGate(e, !!s9); } else e.shield = s9 || 0;
      if (e.isBuilding) { const c = a >= 0; if (c) { e.progress = a; e.mesh.scale.y = 0.1 + 0.9 * Math.min(1, a); } else if (e.constructing) e.mesh.scale.y = 1; e.constructing = c; }
      else { e.cargo = a; e.hstate = HST[b]; }
    }
    for (const ev of m.ev) {
      const k = ev[0];
      if (k === 'f') { const u = byId.get(ev[1]), t = byId.get(ev[2]); if (u && t && !u.dead) this.fire(u, t); }
      else if (k === 'k') { const e = byId.get(ev[1]); if (e && !e.dead) this.kill(e, ev[2]); }
      else if (k === 'h') { const e = byId.get(ev[1]); if (e && !e.dead) { this.fx.hitFlash(e.mesh); if (this.showDmg) this.pushDmg(e, ev[2]); } }
      else if (k === 'd' || k === 'bolt') this.disasters.onEvent(ev);
      else if (k === 'x') { console.info(`[elim] host reports team ${ev[1]} eliminated`); if (this.teams[ev[1]]) this.teams[ev[1]].alive = false; if (ev[1] === this.me) this.endMatch(false); }
      else if (k === 'end') this.endMatch(ev[1] === this.me, ev[1]);
    }
    for (const e of this.entities) if (!seen.has(e.id) && !e.dead) { e.dead = true; this.scene.remove(e.mesh); this.selected.delete(e); }
    this.wonderLeft = m.teams.map(x => x[5] ?? -1);
    m.teams.forEach(([cr, alive, earned, qs, age], i) => { const t = this.teams[i]; if (!t) return; if ((age || 0) > (t.age || 0)) this.ageUp(i, true, age); t.credits = cr; t.alive = !!alive; t.earned = earned; t.queues.barracks = qs[0].map(([type, tt]) => ({ type, t: tt })); t.queues.factory = qs[1].map(([type, tt]) => ({ type, t: tt })); });
    m.ore.forEach((amt, i) => { const o = this.ore[i]; if (!o) return; const was = o.amount; o.amount = amt; if (amt <= 0) { if (o.mesh.parent) this.scene.remove(o.mesh); } else { o.mesh.scale.setScalar(0.4 + 0.6 * amt / o.max); if (!o.mesh.parent) this.scene.add(o.mesh); } if (this.oreFields && amt > was) { const F = this.oreFields[o.field]; if (F) F.growing = true; } });
    this.time = m.time;
  }
  // host: a client left -> its team is taken over by an AI commander
  takeOverByAI(team) { this.slots[team].human = false; this.slots[team].name += ' (AI)'; this.commanders[team] = new Commander(this, team); }

  // ---------- visuals only (no gameplay state is touched here) ----------
  updateRally(vt) { // rally marker: a flag + ring at the rally point of a selected Barracks / War Factory
    let rb = null; for (const e of this.selected) if (!e.dead && e.isBuilding && e.team === this.me && e.rally) { rb = e; break; }
    if (!rb) { if (this.rallyMk) this.rallyMk.visible = false; return; }
    if (!this.rallyMk) {
      const m = this.rallyMk = new THREE.Group(); m.name = 'sfRallyMarker';
      const mat = new THREE.MeshBasicMaterial({ color: 0xffd84a }), pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.2, 6), mat); pole.position.y = 1.6; m.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.8), new THREE.MeshBasicMaterial({ color: 0xffd84a, side: THREE.DoubleSide })); flag.position.set(0.7, 2.75, 0); m.add(flag);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 28), new THREE.MeshBasicMaterial({ color: 0xffd84a, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.12; m.add(ring); m.userData.ring = ring;
      this.scene.add(m);
    }
    const m = this.rallyMk; m.visible = true; m.position.set(rb.rally.x, heightAt(rb.rally.x, rb.rally.z), rb.rally.z); m.userData.ring.scale.setScalar(1 + 0.15 * Math.sin(vt * 4));
  }
  updateContactShadows() {
    const cs = this.contactShadows; if (!cs) return;
    if (this.isSpaceMode) { cs.visible = false; return; }
    cs.visible = true;
    const d = this._csDummy; let idx = 0;
    for (const e of this.entities) {
      if (e.dead || idx >= 512) continue;
      if (e.mesh && !e.mesh.visible && !e.dcControlled) continue;
      const gy = heightAt(e.pos.x, e.pos.z);
      const alt = Math.max(0, e.pos.y - gy);
      const altFade = Math.max(0.25, 1 - alt * 0.14);
      const diam = (e.r || 1) * 2.0 * 1.3 * altFade;
      d.position.set(e.pos.x, gy + 0.04, e.pos.z);
      d.rotation.set(0, 0, 0);
      d.scale.set(diam, 1, diam);
      d.updateMatrix();
      cs.setMatrixAt(idx++, d.matrix);
    }
    cs.count = idx;
    cs.instanceMatrix.needsUpdate = true;
  }
  updateVisuals(dt) {
    const vt = (this.vt = (this.vt || 0) + dt), fx = this.fx; this.updateRally(vt); this.updateContactShadows();
    for (const e of this.entities) {
      if (e.dead) continue;
      const ud = e.mesh.userData, lp = ud.lp || (ud.lp = e.pos.clone());
      const sp = dt > 0 ? Math.hypot(e.pos.x - lp.x, e.pos.z - lp.z) / dt : 0; lp.copy(e.pos);
      ud.spd = (ud.spd || 0) + (sp - (ud.spd || 0)) * Math.min(1, dt * 10);
      if (ud.animate) ud.animate(dt, { t: vt, speed: ud.spd, e });
      if (ud.flashT > 0) { // hit feedback: sparks + a short warm glow at the impact point (replaces the white flash)
        if (ud.flashT >= 0.07 && this.quality !== 'Low' || ud.flashT >= 0.07 && Math.random() < 0.4) {
          const hp = new THREE.Vector3(e.pos.x + (Math.random() - 0.5) * e.r, e.pos.y + (e.isBuilding ? 1.2 + Math.random() * 1.5 : 0.6 + Math.random() * 0.6), e.pos.z + (Math.random() - 0.5) * e.r);
          fx.spark(hp, 0.35); fx.spawn(true, hp, { vel: new THREE.Vector3(0, 0.4, 0), life: 0.16, s0: 0.9 + e.r * 0.3, s1: 0.2, c0: 0xfff0c0, c1: 0xff7a20 });
        }
        ud.flashT = ud.flashT >= 0.07 ? 0.069 : ud.flashT - dt;
      }
      if (e.hp < e.maxHp * 0.75 && !e.constructing && Math.random() < dt * (e.hp < e.maxHp * 0.4 ? 5 : 1.5)) fx.spark(new THREE.Vector3(e.pos.x, e.pos.y + (e.isBuilding ? 1.5 : 0.5), e.pos.z), e.r * 0.7);
      if (e.isBuilding && e.constructing) { if (Math.random() < dt * 10) fx.dust(e.pos, e.r); if (Math.random() < dt * 8) fx.spark(e.pos, e.r * 0.8); }
      else if (ud.smoke && ud.smoke.length) fx.emit(e.mesh, ud.smoke, dt, e.type === 'harvester' ? 0.4 + Math.min(1, ud.spd / 3) : 1);
      if (!e.isBuilding && e.def.armor === 'veh' && ud.spd > 1 && Math.random() < dt * 6) fx.dust(e.pos, 0.6);
      // damaged things smoke & burn
      if (e.hp < e.maxHp * 0.5 && !e.constructing && Math.random() < dt * (e.isBuilding ? 6 : 3)) {
        const p = new THREE.Vector3(e.pos.x + (Math.random() - .5) * e.r, e.pos.y + (e.isBuilding ? 2.5 : 1), e.pos.z + (Math.random() - .5) * e.r);
        fx.spawn(false, p, { vel: new THREE.Vector3(0.3, 2, 0.2), life: 2.5, s0: 0.6, s1: 2.6, a: 0.6, c0: 0x222222, c1: 0x555555, drag: 0.3 });
        if (e.hp < e.maxHp * 0.25) fx.spawn(true, p, { vel: new THREE.Vector3(0, 1.5, 0), life: 0.5, s0: 0.8, s1: 0.3, c0: 0xffc060, c1: 0xff3000 });
      }
    }
    for (const o of this.ore) o.mesh.children[1] && (o.mesh.children[1].material.opacity = 0.45 + 0.15 * Math.sin(vt * 2));
    this.terrain.update(dt, vt, this.camera); if (this.fordArt) this.fordArt.update(dt, vt); this.disasters.visual(dt);
    fx.update(dt, this.camera);
    // keep the shadow frustum centred on the view
    const dcOn = !!(this.dc && this.dc.active && this.dc.unit);
    const t = dcOn ? this.dc.unit.pos : this.camTarget;
    this.sun.position.set(t.x + this.sunOff.x, this.sunOff.y, t.z + this.sunOff.z); this.sun.target.position.set(t.x, 0, t.z);
    if (this.skyDome && this.skyDome.visible) this.skyDome.position.set(this.camera.position.x, 0, this.camera.position.z);
    const ext = dcOn ? 30 : Math.min(96, 24 + this.camDist * 0.78); const sc = this.sun.shadow.camera;
    if (!(this.pipe && this.pipe.info.csm) && sc.right !== ext) { sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.updateProjectionMatrix(); }
  }

  applyTerrainTier() { const t = this.terrain; if (t && t.splatMat) t.mesh.material = this.quality === 'Low' ? t.bakedMat : t.splatMat; }
  animEvent(hook, pos) { // visual side of animation events (sounds are handled in anim.js)
    if (hook === 'death_impact') for (let i = 0; i < 3; i++) this.fx.dust(pos, 0.5);
    else if (hook === 'foot' && this.quality !== 'Low' && Math.random() < 0.3) this.fx.dust(pos, 0.15);
  }
  // ---------- v38: render guard ----------
  // Brian's v37 report: HUD alive, 3D view solid page-navy (#0b1018 = the html background; scene.background is light blue), i.e. no
  // frame ever reached the canvas on his hardware WebGPU adapter. Our SwiftShader runs never exercise that path (real WebGPU alone gets
  // CSM + High-tier TSL post), and every failure there was silent: warm-up draws swallowed, frame() skipped drawing while _warming /
  // pipePending. Now: warm-up and pending pipeline are capped, draw errors are logged (window.__errs) and degrade, and the canvas is
  // sampled right after a real draw; a blank canvas steps down post -> shadows -> the WebGL build (restarting this match once).
  drawFrame() {
    const t = performance.now();
    if (this._warming && t - (this._warmT0 || t) > 6000) { this._warming = false; this._warmCapped = true; } // v40: logged only if no good frame follows (slow but healthy machines hit the cap)
    if (this._warming) return false; // staged first-render warm-up (behind the load screen)
    if (this.pipePending && !this.pipe) { if (!this._pendT0) this._pendT0 = t; if (t - this._pendT0 < 4000) return false; if (!this._pendLogged) { this._pendLogged = true; sfErr('post', 'post pipeline not ready after 4 s; plain render'); } }
    try {
      if (this.pipe && !this._noPost) this.pipe.render(); else this.renderer.render(this.scene, this.camera);
      this._drawErrs = 0; this._drawn = (this._drawn || 0) + 1; return true;
    } catch (e) {
      sfErr('draw', e); if ((this._drawErrs = (this._drawErrs || 0) + 1) >= 2) { this._drawErrs = 0; this.degrade('draw error: ' + (e && e.message)); }
      return false;
    }
  }
  renderSig() { return [this.renderer === this._sigR ? 'r' : 'r2', this.pipe ? 'post' : 'plain', this.quality, this._noPost ? 'nopost' : '', (this._degrade || 0) >= 2 ? 'noshadow' : ''].join('|'); }
  markProbed() { this._sigR = this.renderer; this._probeSig = this.renderSig(); } // remember the render path that was checked
  reprobe(why) { // v40: check the canvas again a few draws after the render path changed (only once probing had finished)
    if (!this._probeDone || !this._probeSig || (this._degrade || 0) >= 3) return; // the last step (safe mode / banner) is final
    this._probeDone = false; this._probeBase = (this._probes || []).length; this._probeAt = this._drawn + 6; this._reprobeWhy = why;
  }
  asyncRead() { // v42: issue an 8x8 readPixels into a PIXEL_PACK_BUFFER plus a fence; poll the fence with timeout 0 on later frames;
    // only read the buffer once the fence signals, so the main thread never waits for the GPU (sync readbacks stalled 9-60 s on SwiftShader).
    try {
      const R = this.renderer; if (!R || R.isWebGPURenderer) return null;
      const gl = R.getContext && R.getContext(); if (!gl || !gl.fenceSync || !gl.PIXEL_PACK_BUFFER || !gl.getBufferSubData) return null;
      if (gl.isContextLost && gl.isContextLost()) return null;
      const a = this._ar;
      if (!a) {
        const S = 8, N = PROBE_SPOTS.length;
        const buf = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf); gl.bufferData(gl.PIXEL_PACK_BUFFER, S * S * 4 * N, gl.STREAM_READ);
        const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
        PROBE_SPOTS.forEach(([fx, fy], k) => {
          const x = Math.max(0, Math.min(W - S, Math.floor(W * fx - S / 2))), y = Math.max(0, Math.min(H - S, Math.floor(H * fy - S / 2)));
          gl.readPixels(x, y, S, S, gl.RGBA, gl.UNSIGNED_BYTE, k * S * S * 4);
        });
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
        this._ar = { buf, f, drawn: this._drawn }; return undefined;
      }
      const st = gl.clientWaitSync(a.f, 0, 0);
      if (st === gl.TIMEOUT_EXPIRED) return undefined;
      gl.deleteSync(a.f); this._ar = null;
      if (st === gl.WAIT_FAILED) { gl.deleteBuffer(a.buf); return undefined; } // v42: retry async next time instead of a sync readback
      const px = this._arPx || (this._arPx = new Uint8Array(8 * 8 * 4 * PROBE_SPOTS.length));
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, a.buf); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.deleteBuffer(a.buf);
      let lit = 0; for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 8 && px[i] + px[i + 1] + px[i + 2] > 24) lit++;
      this._probeDrawn = a.drawn;
      return lit > 0;
    } catch (e) { this._ar = null; this._arErr = String(e && e.message || e); return undefined; } // v42: never fall back to a sync readback from here (it stalled 20-60 s)
  }
  portraitTurn() { // v42: first draw of some portraits (cy, harvester, lm_colony, orb) blocks 1-5 s, so hold portraits until 45 s after the first
    // drawn frame and draw at most one per 1.5 s. Buttons show their label meanwhile; portraits fill in when ready.
    const now = performance.now(); if (!this._ptT0) this._ptT0 = now;
    const delay = new URLSearchParams(location.search).has('pdelay') ? Math.max(0, +new URLSearchParams(location.search).get('pdelay') || 0) : 45000;
    if (now - this._ptT0 < delay) return false;
    if (this._ptLast && now - this._ptLast < 1500) return false;
    this._ptLast = now; return true;
  }
  probeCanvas() {
    let ok;
    const rd = this.asyncRead(); // v42: non-blocking small readback; undefined = not ready yet, null = unsupported (sync fallback)
    if (rd === undefined) return;
    if (rd !== null) ok = rd; else if (this.renderer && this.renderer.isWebGPURenderer) { ok = canvasHasImage(this.renderer.domElement); } else { this._arFails = (this._arFails || 0) + 1; if (this._arFails < 600) return; ok = fbHasImage(this.renderer); if (ok === null) ok = canvasHasImage(this.renderer.domElement); } // v42: WebGL never does the sync readback unless async stayed unsupported for ~600 checks
    if (ok === null) { this._probeDone = true; this._probeSig = null; return; } // this browser cannot sample the canvas: never guess
    this._probes = (this._probes || []); this._probes.push([this._drawn, ok ? 1 : 0, this._degrade || 0]);
    if (ok) {
      this._warmCapped = false; // a good frame followed the warm-up cap: nothing to report
      const since = this._probes.slice(this._probeBase || 0);
      if (since.filter(p => p[1]).length >= 1) { this._probeDone = true; this.markProbed(); } // v42: one good frame confirms; re-armed only when the render path changes (reprobe)
      else this._probeAt = this._drawn + ((this._probeBase || 0) ? 12 : 90);
      return;
    }
    if (this._warmCapped) { this._warmCapped = false; sfErr('warm', 'staged warm-up still running after 6 s, and no good frame followed'); }
    sfErr('blank', 'nothing reached the 3D canvas after ' + this._drawn + ' draws (' + this.rendererName + ', step ' + (this._degrade || 0) + (this._reprobeWhy ? ', re-check: ' + this._reprobeWhy : '') + ')');
    this.degrade('blank canvas'); this._probeAt = this._drawn + 10;
  }
  degrade(why) {
    const lv = this._degrade = (this._degrade || 0) + 1; console.warn('[render] fallback step ' + lv + ': ' + why);
    if (lv === 1 && this.pipe && !this._noPost) { this._noPost = true; return; } // plain renderer.render (no TSL / composer post)
    if (lv <= 2) { this._noPost = true; this.sun.castShadow = false; if (this.sun.shadow) this.sun.shadow.shadowNode = null; this.scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) if (m) m.needsUpdate = true; }); return; } // no shadows / CSM
    this._probeDone = true; gpuFallback(this, why);
  }
  addShake(a) { this.shakeAmt = Math.min(2.5, this.shakeAmt + a); }
  // v29: the first render of a match compiles every program the scene needs in ONE synchronous task (3.6-8.5 s on SwiftShader,
  // frame 1 and all input stuck behind it). Do the same compiles as a sequence of short tasks instead: one distinct material
  // signature per task (a real pipe.render() so the MRT/post programs are the ones the game will use), yielding between them.
  // Behind the load screen; frame() draws nothing while _warming, exactly as it draws nothing while the pipeline is pending.
  async warmStaged() {
    const sc = this.scene, cam = this.camera, draw = () => (this.pipe ? this.pipe.render() : this.renderer.render(sc, cam));
    this._warming = true; const t0 = this._warmT0 = performance.now(); let stages = 0, longest = 0; const per = []; this._warmInfo = { stages: 0, per, running: true };
    const yieldTask = () => new Promise(r => setTimeout(r, 0));
    try {
      // frame 1 first: wait (1.5 s cap) for the loop's first frame (it draws nothing while _warming), then start compiling
      for (const t = performance.now(); !this._frames && performance.now() - t < 1500;) await new Promise(r => setTimeout(r, 16));
      await yieldTask();
      const sig = c => { const set = new Set(); c.traverse(o => { if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return; for (const m of (Array.isArray(o.material) ? o.material : [o.material])) if (m) set.add([m.type, m.vertexColors ? 1 : 0, m.map ? 1 : 0, m.normalMap ? 1 : 0, m.roughnessMap ? 1 : 0, m.emissiveMap ? 1 : 0, m.alphaMap ? 1 : 0, m.alphaTest > 0 ? 1 : 0, m.transparent ? 1 : 0, m.side, m.depthWrite ? 1 : 0, o.isSkinnedMesh ? 1 : 0, o.isInstancedMesh ? 1 : 0, o.receiveShadow ? 1 : 0, o.castShadow ? 1 : 0, m.flatShading ? 1 : 0, m.fog === false ? 0 : 1, m.customProgramCacheKey ? m.customProgramCacheKey() : ''].join(',')); }); return [...set].sort().join('|'); };
      const groups = new Map();
      for (const c of sc.children) { if (c.isLight || !c.visible) continue; const k = sig(c); if (!k) continue; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); }
      const CH = Math.max(1, +(new URLSearchParams(location.search).get('wchunk')) || WARM_CHUNK), glist = [...groups.values()], chunks = [];
      for (let i = 0; i < glist.length; i += CH) chunks.push(glist.slice(i, i + CH).flat());
      // v41: start every scene program's compile + link first (renderer.compile links without waiting), then let the links finish in
      // the background while polling COMPLETION_STATUS_KHR without blocking. The staged draws below then find programs already linked
      // instead of blocking 1-4 s each inside getProgramParameter.
      const waitLinked = async (budget) => {
        try {
          const tW = performance.now(); let quiet = 0;
          for (;;) {
            const progs = (this.renderer.info && this.renderer.info.programs) || [];
            const pending = progs.filter(pr => { try { return pr.isReady && !pr.isReady(); } catch (e) { return false; } });
            if (!pending.length) { if (++quiet >= 2) break; } else quiet = 0;
            if (performance.now() - tW > budget || (window.game && window.game !== this)) break;
            await new Promise(r => setTimeout(r, 20));
          }
        } catch (e) {}
      };
      const canPoll = (() => { try { const gl = this.renderer.getContext(); return !!(gl && gl.getExtension && gl.getExtension('KHR_parallel_shader_compile')); } catch (e) { return false; } })();
      if (typeof this.renderer.compile === 'function' && !this.renderer.isWebGPURenderer) { // WebGPURenderer.compile throws (isShadowNodeMaterial); WebGPU keeps the v40 staged warm-up
        const t = performance.now();
        try { this.renderer.compile(sc, cam); } catch (e) {}
        try { if (this.ui && this.ui.portraitQ && this.ui.portraitQ.precompile) this.ui.portraitQ.precompile(); } catch (e) {} // v41: portrait programs link during the settle wait too
        per.push('c' + Math.round(performance.now() - t));
        if (canPoll) await waitLinked(8000);
        else { // no KHR_parallel_shader_compile (e.g. SwiftShader): linkProgram returns early and the link finishes off-thread; give it time without querying
          // v42: no fixed wait. Wait at most 4 s, checking every 250 ms, and leave early once a fence placed after the compiles
          // signals (the driver has finished the link work queued before it) or once every program reports ready.
          const budget = Math.max(500, Math.min(6000, +(new URLSearchParams(location.search).get('wsettle')) || 4000)); // early exit on fence; 4 s cap as in v41
          let fence = null, gl2 = null;
          try { gl2 = this.renderer.getContext(); if (gl2 && gl2.fenceSync) { fence = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0); gl2.flush(); } } catch (e) { fence = null; }
          for (const tE = performance.now(); performance.now() - tE < budget && !(window.game && window.game !== this);) {
            await new Promise(r => setTimeout(r, 250));
            let done = false;
            try {
              if (fence) { const st = gl2.clientWaitSync(fence, 0, 0); done = st === gl2.ALREADY_SIGNALED || st === gl2.CONDITION_SATISFIED; }
              if (!done && canPoll) { const progs = (this.renderer.info && this.renderer.info.programs) || []; done = progs.length > 0 && progs.every(pr => !pr.isReady || pr.isReady()); }
            } catch (e) {}
            if (done) { per.push('e' + Math.round(performance.now() - tE)); break; }
          }
          try { if (fence) gl2.deleteSync(fence); } catch (e) {}
        }
        per.push('w' + Math.round(performance.now() - t));
      }
      for (const list of chunks) {
        if (window.game && window.game !== this) break; // match replaced
        const all = sc.children.filter(c => !c.isLight), was = all.map(c => c.visible), show = new Set(list), t = performance.now();
        all.forEach(c => { c.visible = show.has(c); });
        try { draw(); } catch (e) { /* the real frame reports it */ } finally { all.forEach((c, i) => { c.visible = was[i]; }); }
        const d = performance.now() - t; stages++; if (d > longest) longest = d; per.push(Math.round(d));
        await yieldTask();
      }
      if (window.game && window.game !== this) return false;
      const t = performance.now(); try { draw(); } catch (e) {} // everything visible: shadow map, uploads, any leftover variant
      const d = performance.now() - t; stages++; if (d > longest) longest = d; per.push(Math.round(d));
    } finally {
      this._warming = false;
      try { performance.mark('sf:warm-staged-end'); this._warmInfo = { endAt: Math.round(performance.now()), startAt: Math.round(t0), stages, longestMs: Math.round(longest), totalMs: Math.round(performance.now() - t0), per, running: false }; } catch (e) {}
    }
    return true;
  }
  setQuality(q, silent) { // Low: no shadows/grass, half FX, DPR 1 | Med: shadows, bloom, DPR<=1.25 | High: + GTAO, SMAA, DPR<=1.5
    this.quality = q; const lo = q === 'Low', dpr = window.devicePixelRatio || 1;
    this.sun.castShadow = !lo && !(this._degrade >= 2); this.fx.mult = lo ? 0.5 : 1; this.fx.quality = lo ? 0.5 : 1;
    if (this.terrain.grass) this.terrain.grass.visible = (q === 'High'); // 7000 alpha tufts are a High-only cost; Med keeps splat + 1024 shadows
    // Med: 1024 shadow map; High: 2048. Same PCF-soft filter. The 2048 map was the bulk of Med's cost and left Med ≈ High on WebGL (bloom is cheap at 640×360).
    const mapSz = q === 'High' ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== mapSz) { this.sun.shadow.mapSize.set(mapSz, mapSz); if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; } }
    this.renderer.setPixelRatio(lo ? 1 : Math.min(dpr, q === 'High' ? 1.5 : 1.25));
    if (this.pipe) this.pipe.setTier(q);
    this.applyTerrainTier();
    if (this.fordArt) this.fordArt.setQuality(q);
    this.resize();
    // First (silent) call: the animation loop is already running. Compile only what the
    // current view needs with one render, behind the load screen if it is still up. Do not
    // compile every material in the scene (v25's compileAsync did that synchronously on
    // SwiftShader and stalled frame 1 by 7–9 s after a 5 s click). Remaining programs
    // warm in the background only when compileAsync is actually async. A later quality
    // change does the same without blocking. HQ model swap waits until after this.
    const warm = () => {
      try { (this.pipe ? this.pipe.render() : this.renderer.render(this.scene, this.camera)); } catch (e) {}
      if (canCompileAsync(this.renderer)) return warmShaders(this.renderer, this.scene, this.camera);
      return Promise.resolve(false);
    };
    if (silent) this._shaderWarm = this.warmStaged().then(() => canCompileAsync(this.renderer) ? warmShaders(this.renderer, this.scene, this.camera) : false); else void warm();
    const tier = () => import('./glb.js').then(m => m.setGLBTier(q)).then(keys => keys && keys.length && this.swapDefenseModels(keys)).catch(e => console.warn('[glb] tier swap', e));
    if (silent) setTimeout(tier, 0); else tier();
    if (!silent) { try { localStorage.setItem('irondom_quality', q); } catch (e) { /* ignore */ } this.ui.flash && this.ui.flash(`Quality: ${q}`); }
  }
  // a race model streamed in after the match started: units trained before it get the GLB body now (same root object, so
  // e.pos, selection ring, shield bubble and the shifter's disguise stay; procedural children are replaced, a UnitAnim is attached)
  swapUnitModels() { let n = 0;
    for (const e of this.entities) {
      if (e.dead || e.isBuilding || e.mesh.userData.glb) continue;
      const nm = makeMesh(e.type, e.team, e.def.r, e.def.tier || 0); if (!nm.userData.glb) continue;
      const ud = e.mesh.userData, keep = new Set([ud.ring, ud.shield, ud.disguise].filter(Boolean));
      for (const c of [...e.mesh.children]) if (!keep.has(c)) e.mesh.remove(c);
      for (const c of [...nm.children]) if (c !== nm.userData.ring) e.mesh.add(c);
      ud.glb = true; if (nm.userData.animSrc) ud.animSrc = nm.userData.animSrc; if (nm.userData.height) ud.height = nm.userData.height;
      if (ud.disguise) { ud.real = e.mesh.children.filter(c => c !== ud.disguise && c !== ud.ring); for (const c of ud.real) c.visible = !e.disguised; }
      if (ud.animSrc) { const an = ud.anim = new UnitAnim(ud.animSrc, e.type); an.onEvent = (hook, ev, pos) => this.animEvent(hook, pos); }
      n++;
    }
    this.unitSwaps = (this.unitSwaps || 0) + n;
  }
  swapDefenseModels(keys) { // replace the GLB part of standing turrets with the newly loaded tier, keeping its transform
    import('./glb.js').then(({ glbMesh }) => { let n = 0;
      for (const e of this.entities) {
        if (e.dead || !e.isBuilding || !/^(turret|aaturret|wall|gate)$/.test(e.type)) continue; const race = (this.slots[e.team] && this.slots[e.team].race) || 'BlueAvian', key = (e.type === 'aaturret' ? 'aa' : e.type) + '_' + race; if (!keys.includes(key)) continue;
        let old = null; e.mesh.traverse(o => { if (!old && o.userData.model) old = o; }); if (!old || !old.parent) continue;
        const m = glbMesh(key); if (!m) continue; m.userData.model = true; m.position.copy(old.position); m.quaternion.copy(old.quaternion); m.scale.copy(old.scale); m.visible = old.visible;
        old.parent.add(m); old.parent.remove(old); n++;
      }
      this.tierSwaps = (this.tierSwaps || 0) + n; });
  }
  drawDamageNumbers(dt) {
    const c = this.ui.octx; if (!this.dmgNums.length) return;
    c.save(); c.textAlign = 'center'; c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,0.75)';
    for (const d of this.dmgNums) {
      d.t += dt; const p = this.project({ x: d.x, y: d.y + d.t * 2.2, z: d.z }); if (p.z > 1) continue;
      c.globalAlpha = Math.max(0, 1 - d.t / 1.1); c.font = `bold ${d.big ? 18 : 13}px sans-serif`; c.fillStyle = d.big ? '#ffb030' : '#fff2c0';
      c.strokeText(d.amt, p.x, p.y); c.fillText(d.amt, p.x, p.y);
    }
    c.restore(); this.dmgNums = this.dmgNums.filter(d => d.t < 1.1);
  }

  // ---------- camera & input ----------
  updateCamera(dt) {
    if (this.dc && this.dc.active) return;
    let px = 0, pz = 0; const k = this.keys, m = this.mouse;
    if (k.KeyA || k.ArrowLeft) px--; if (k.KeyD || k.ArrowRight) px++; if (k.KeyW || k.ArrowUp) pz--; if (k.KeyS || k.ArrowDown) pz++;
    if (m.inside && !this.drag) { if (m.x < 10) px--; if (m.x > innerWidth - 10) px++; if (m.y < 10) pz--; if (m.y > innerHeight - 10) pz++; }
    if (this.zoomTo != null) { this.camDist += (this.zoomTo - this.camDist) * Math.min(1, dt * 9); if (Math.abs(this.zoomTo - this.camDist) < 0.05) { this.camDist = this.zoomTo; this.zoomTo = null; } }
    const sp = this.camDist * 0.9 * dt, t = this.camTarget;
    t.x = Math.max(-95, Math.min(95, t.x + px * sp)); t.z = Math.max(-95, Math.min(95, t.z + pz * sp));
    audio.setListener(t.x, t.z, this.camDist); audio.tick();
    const pitch = 0.86 + 0.12 * Math.min(1, (this.camDist - 22) / 100); // a little lower and more cinematic when zoomed in
    this.camera.position.set(t.x, 1 + this.camDist * Math.sin(pitch), t.z + this.camDist * Math.cos(pitch));
    this.camera.lookAt(t.x, 1, t.z);
    if (this.shakeAmt > 0.001) { const a = this.shakeAmt * this.shakeAmt * 0.6; this.camera.position.x += (Math.random() - .5) * a; this.camera.position.y += (Math.random() - .5) * a; this.camera.position.z += (Math.random() - .5) * a; this.camera.rotation.z += (Math.random() - .5) * a * 0.01; this.shakeAmt *= Math.max(0, 1 - dt * 6); }
  }
  resize() {
    this.renderer.setSize(innerWidth, innerHeight); if (this.pipe) this.pipe.resize(); this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); this.ui.resize();
    if (this.isAgesMode && this.userPaused) {
      this._pauseDrawn = false;
      this._agesPauseExtra = true; // the next tick draws once and then stops
    }
  }
  groundAt(sx, sy) { this.raycaster.setFromCamera(new THREE.Vector2(sx / innerWidth * 2 - 1, -(sy / innerHeight) * 2 + 1), this.camera); return rayGround(this.raycaster.ray); }
  project(v, yOff = 0) { tmp.set(v.x, v.y + yOff, v.z).project(this.camera); return { x: (tmp.x + 1) / 2 * innerWidth, y: (1 - tmp.y) / 2 * innerHeight, z: tmp.z }; }
  pick(sx, sy) {
    const g = this.groundAt(sx, sy); let best = null, bd = 1e9;
    for (const e of this.entities) {
      if (e.dead || e.fogHidden) continue;
      if (e.isBuilding) { if (g && (e.def.seg ? distToSeg(g.x, g.z, e.pos.x, e.pos.z, e.yaw || 0) < 1.3 : d2(g, e.pos) < e.r) && 10 < bd) { bd = 10; best = e; } }
      else { const p = this.project(e.pos, 0.8), d = Math.hypot(p.x - sx, p.y - sy); if (d < 16 + e.r * 6 && d < bd) { bd = d; best = e; } }
    }
    return best;
  }
  selectSameType(ent, add) { this.setSel(this.units(this.me).filter(u => u.type === ent.type && (() => { const p = this.project(u.pos, 0.5); return p.x >= 0 && p.x <= innerWidth && p.y >= 0 && p.y <= innerHeight; })()), add); }
  setAmove(on) { this.amove = !!on; document.body.classList.toggle('sf-amove', this.amove); }
  setSel(list, add) {
    if (!add) { for (const e of this.selected) e.mesh.userData.ring.visible = false; this.selected.clear(); }
    for (const e of list) { this.selected.add(e); const r = e.mesh.userData.ring; if (!r.visible) { r.visible = true; r.userData.snapT = performance.now(); r.userData.base ??= r.scale.x; if (!r.userData.ownMat) { r.material = r.material.clone(); r.material.transparent = true; r.userData.ownMat = true; r.userData.phase = Math.random() * Math.PI * 2; } } } // ring snap 1.25 -> 1.0 in 180 ms (kit selectRing curve)
    const sp = document.getElementById('selPanel'); if (sp) sp.classList.toggle('is-hidden', this.selected.size === 0);
    if (list.length) audio.play('select');
  }
  startPlacing(type) {
    const me = this.me, bd = this.bdef(me, type);
    const why = !this.getCY(me) ? (this.isAgesMode ? 'Requires Town Center' : 'Requires Construction Yard') : this.reqWhy(me, type) || (!this.canAfford(me, bd.cost) ? this.costWhy(me, bd.cost) : '');
    if (why) { sfNotify(why, { variant: 'error' }); return; }
    this.cancelPlacing(); this.placing = type; this.lineStart = null;
    if (bd.seg) { this.ghost = new THREE.Group(); this.ghost.userData.pieces = []; } else this.ghost = makeGhost(type, me);
    this.scene.add(this.ghost);
  }
  cancelPlacing() { if (this.ghost) this.scene.remove(this.ghost); this.ghost = null; this.placing = null; this.lineStart = null; this.segPlan = null; }
  snapEnd(p) { // snap to the nearest end of one of your walls/gates
    let best = null, bd = 2.6;
    for (const e of this.entities) if (!e.dead && e.def.seg && e.team === this.me) for (const q of segEnds(e)) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; best = q; } }
    return best ? { x: best.x, z: best.z } : { x: Math.round(p.x * 2) / 2, z: Math.round(p.z * 2) / 2 };
  }
  updateGhost() {
    if (!this.ghost) { this.pgrid.update(false); return; }
    const g = this.groundAt(this.mouse.x, this.mouse.y); if (!g) return;
    const bd = this.bdef(this.me, this.placing);
    if (bd.seg) { this.updateSegGhost(g); this.pgrid.update(true, g.x, g.z, this.ghostOk); return; }
    g.x = Math.round(g.x * 2) / 2; g.z = Math.round(g.z * 2) / 2;
    this.ghost.position.set(g.x, heightAt(g.x, g.z), g.z);
    this.ghostOk = this.canPlace(this.me, this.placing, g.x, g.z) && this.canAfford(this.me, bd.cost);
    setGhostValid(this.ghost, this.ghostOk); this.pgrid.update(true, g.x, g.z, this.ghostOk);
    const cell = g.x + ',' + g.z; if (this.ghostOk && cell !== this.ghostCell) audio.play('place_valid'); this.ghostCell = cell; // valid-placement tick (silent slot until the file lands)
  }
  updateSegGhost(g) { // drag-to-line preview: whole 6-unit segments from the (snapped) start point
    const type = this.placing, def = this.bdef(this.me, type), me = this.me; let plan;
    const wall = type === 'gate' && !this.lineStart && this.entities.find(e => !e.dead && e.type === 'wall' && e.team === me && distToSeg(g.x, g.z, e.pos.x, e.pos.z, e.yaw) < 1.6);
    if (wall) plan = [{ x: wall.pos.x, z: wall.pos.z, yaw: wall.yaw, gatefy: wall.id }]; // a gate dropped on a wall replaces that segment
    else {
      const start = this.lineStart || this.snapEnd(g);
      if (this.lineStart) plan = lineSegments(start, g);
      else { // not dragging yet: one segment from the snapped point, pointing away from the wall it snaps to
        let dir = { x: 1, z: 0 }; const near = this.entities.find(e => !e.dead && e.def.seg && e.team === me && segEnds(e).some(q => Math.hypot(q.x - start.x, q.z - start.z) < 0.05));
        if (near) { const q = segEnds(near), o = Math.hypot(q[0].x - start.x, q[0].z - start.z) < 0.05 ? q[1] : q[0]; dir = { x: start.x - o.x, z: start.z - o.z }; }
        plan = lineSegments(start, { x: start.x + dir.x, z: start.z + dir.z });
      }
    }
    const pcs = this.ghost.userData.pieces;
    while (pcs.length < plan.length) { const m = makeGhost(type, me); pcs.push(m); this.ghost.add(m); }
    let credits = this.teams[me].credits, remRes = this.isAgesMode ? { ...this.teams[me].res } : null, ok = 0; const done = [];
    pcs.forEach((m, i) => {
      const s = plan[i]; m.visible = !!s; if (!s) return;
      m.position.set(s.x, heightAt(s.x, s.z), s.z); m.rotation.y = s.yaw;
      const canPay = this.isAgesMode ? hasResources(remRes, def.cost) : (credits >= (s.gatefy ? def.cost - BUILD.wall.cost / 2 : def.cost));
      const v = canPay && (s.gatefy || this.canPlaceSeg(me, s.x, s.z, s.yaw, done));
      if (v) { if (this.isAgesMode) spendResources(remRes, def.cost); else credits -= (s.gatefy ? def.cost - BUILD.wall.cost / 2 : def.cost); ok++; done.push(s); }
      setGhostValid(m, v);
    });
    this.segPlan = plan; this.ghostOk = ok > 0;
  }
  tryPlace() {
    const bd = this.bdef(this.me, this.placing);
    if (bd.seg) {
      if (this.segPlan && this.segPlan[0] && this.segPlan[0].gatefy) { this.command({ c: 'gatefy', id: this.segPlan[0].gatefy }); audio.play('place', this.ghost.children[0].position); this.cancelPlacing(); return; }
      if (!this.lineStart) { const g = this.groundAt(this.mouse.x, this.mouse.y); if (g) { this.lineStart = this.snapEnd(g); this.updateGhost(); } return; }
      return this.commitLine();
    }
    const p = this.ghost.position;
    if (!this.canPlace(this.me, this.placing, p.x, p.z) || !this.canAfford(this.me, bd.cost)) { sfNotify(!this.canAfford(this.me, bd.cost) ? this.costWhy(this.me, bd.cost) : "Can't build there", { variant: 'error' }); this.ui.denyPlace(); return; }
    this.command({ c: 'place', type: this.placing, x: p.x, z: p.z }); audio.play('place', p); this.cancelPlacing();
  }
  commitLine() {
    this.updateGhost(); const plan = this.segPlan, type = this.placing, bd = this.bdef(this.me, type);
    if (plan && this.ghostOk) { this.command({ c: 'segs', type, segs: plan.map(s => ({ x: s.x, z: s.z, yaw: s.yaw })) }); audio.play('place', plan[0]); }
    else if (plan) sfNotify(!this.canAfford(this.me, bd.cost) ? this.costWhy(this.me, bd.cost) : "Can't build there", { variant: 'error' });
    const keep = type; this.cancelPlacing(); if (this.keys.ShiftLeft || this.keys.ShiftRight) this.startPlacing(keep); // Shift: keep building walls
  }
  // All local player actions go through command(): executed locally, or sent to the host in multiplayer.
  command(c) {
    if (this.isClient) { this.net.sendCmd(c); return true; }
    return this.execCommand(this.me, c);
  }
  execCommand(team, c) {
    if (this.over || !this.teams[team] || !this.teams[team].alive) return false;
    switch (c.c) {
      case 'place': return !!this.placeBuilding(team, c.type, c.x, c.z);
      case 'segs': return this.placeSegs(team, c.type, c.segs) > 0;
      case 'gatefy': return this.gatefy(team, c.id);
      case 'queue': return this.enqueue(team, c.type);
      case 'cancel': this.cancel(team, c.type); return true;
      case 'ageup': if (!DEBUG || this.mode !== 'sp' || team !== this.me) return false; this.ageUp(team); return true; // debug (?debug=1, Shift+A); never from guests
      case 'order': {
        const ids = new Set(c.ids), sel = this.entities.filter(e => ids.has(e.id) && !e.dead && !e.isBuilding && e.team === team); if (!sel.length) return false;
        const ent = c.target ? this.entities.find(e => e.id === c.target && !e.dead) : null;
        if (ent && ent.team !== team) {
          for (const u of sel) if (u.type !== 'harvester') { u.target = ent; u.chase = true; u.moveTo = null; u.hold = false; u.orderTime = this.time; u.mood = 'ordered: attack'; }
          return true;
        }
        const g = { x: c.x, z: c.z };
        let movers = sel;
        if (this.isAgesMode) {
          const workers = sel.filter(u => u.def.worker);
          if (workers.length) {
            const friendlyBld = this.entities.find(e => !e.dead && e.isBuilding && e.team === team && (e.constructing || e.hp < e.maxHp - 0.5) && d2(e.pos, g) < e.r + 2.5);
            const node = friendlyBld ? null : nearestNode(this, g, null, team, 4.5);
            if (friendlyBld) {
              for (const w of workers) assignWorkerToBuild(this, w, friendlyBld);
              movers = sel.filter(u => !u.def.worker);
            } else if (node) {
              for (const w of workers) assignWorkerToResource(this, w, node.resource, node);
              movers = sel.filter(u => !u.def.worker);
            } else {
              for (const w of workers) { w.wstate = 'idle'; w.nodeTarget = null; w.buildTarget = null; }
            }
          }
        }
        const ore = this.nearestOre(g, 4);
        if (ore) { movers = movers.filter(u => u.type !== 'harvester'); for (const u of sel) if (u.type === 'harvester') { u.oreTarget = ore; u.hstate = 'toOre'; u.moveTo = null; } }
        const n = movers.length, cols = Math.ceil(Math.sqrt(n));
        movers.forEach((u, i) => {
          const ox = (i % cols - (cols - 1) / 2) * 2.4, oz = (Math.floor(i / cols) - (cols - 1) / 2) * 2.4;
          if (c.q && u.moveTo) {
            (u.waypoints = u.waypoints || []).push({ x: g.x + ox, z: g.z + oz, am: !!c.am });
          } else {
            u.waypoints = [];
            u.moveTo = new THREE.Vector3(g.x + ox, 0, g.z + oz); u.moveSet = this.time; u.target = null; u.attackMove = !!c.am; u.chase = false; u.hold = false;
          }
          u.orderTime = this.time; u.mood = c.am ? 'ordered: attack-move' : 'ordered: move';
        });
        return true;
      }
      case 'stop': case 'hold': { // S = stop, H = hold position
        const ids = new Set(c.ids), sel = this.entities.filter(e => ids.has(e.id) && !e.dead && !e.isBuilding && e.team === team && e.type !== 'harvester'); if (!sel.length) return false;
        for (const u of sel) { u.waypoints = []; u.moveTo = null; u.nav = null; u.target = null; u.chase = false; u.attackMove = false; u.hold = c.c === 'hold'; u.orderTime = this.time; u.mood = c.c === 'hold' ? 'holding position' : 'stopped'; }
        return true;
      }
      case 'rally': { const b = this.entities.find(e => e.id === c.id && !e.dead && e.isBuilding && e.team === team && (e.type === 'barracks' || e.type === 'factory')); if (!b) return false; b.rally = { x: c.x, z: c.z }; return true; }
      case 'repair': {
        const b = this.entities.find(e => e.id === c.id && !e.dead && e.isBuilding && e.team === team && !e.constructing);
        if (!b || b.hp >= b.maxHp - 0.5) return false;
        const tm = this.teams[team], miss = 1 - b.hp / b.maxHp, fullCost = Math.max(10, Math.round(miss * (b.def.cost || 200) * 0.45));
        if (tm.credits < 10) { if (team === this.me) sfNotify('Not enough credits to repair', { variant: 'error' }); return false; }
        const spend = Math.min(tm.credits, fullCost), frac = spend / fullCost;
        tm.credits -= spend; b.hp = Math.min(b.maxHp, b.hp + (b.maxHp - b.hp) * frac);
        if (team === this.me) { audio.play('build'); this.effect(b.pos, 1.4, 0x63e38a, 0.35); }
        return true;
      }
      case 'sell': {
        const b = this.entities.find(e => e.id === c.id && !e.dead && e.isBuilding && e.team === team && e.type !== 'cy');
        if (!b) return false;
        const refund = Math.round((b.def.cost || 0) * 0.5);
        this.teams[team].credits += refund;
        b.dead = true; this.scene.remove(b.mesh); this.selected.delete(b);
        if (team === this.me) { audio.play('build'); this.effect(b.pos, 1.6, 0xffcf3f, 0.4); sfNotify(`Sold ${b.def.name} (+${refund})`, { variant: 'info' }); }
        return true;
      }
    }
    return false;
  }
  myUnitsSel() { return [...this.selected].filter(e => !e.dead && !e.isBuilding && e.team === this.me); }
  orderAt(sx, sy, groundOverride, am, queue = false) {
    const sel = this.myUnitsSel();
    if (!sel.length) { // a Barracks / War Factory selected: right-click on the ground sets its rally point
      const bs = [...this.selected].filter(e => !e.dead && e.isBuilding && e.team === this.me && (e.type === 'barracks' || e.type === 'factory') && !e.constructing), gr = groundOverride || this.groundAt(sx, sy);
      if (!bs.length || !gr) return false;
      for (const b of bs) { this.command({ c: 'rally', id: b.id, x: +gr.x.toFixed(2), z: +gr.z.toFixed(2) }); if (this.isClient) b.rally = { x: gr.x, z: gr.z }; }
      audio.play('move'); this.effect(gr, 1.2, 0xffd84a, 0.4); return true;
    }
    const ent = groundOverride ? null : this.pick(sx, sy), g = groundOverride || this.groundAt(sx, sy);
    if (ent && ent.team !== this.me) { audio.play('attack'); this.command({ c: 'order', ids: sel.map(u => u.id), target: ent.id }); this.effect(ent.pos, 1.5, 0xff2222, 0.3); return true; }
    if (!g) return false;
    audio.play(am ? 'attack' : 'move'); this.command({ c: 'order', ids: sel.map(u => u.id), x: +g.x.toFixed(2), z: +g.z.toFixed(2), am: am ? 1 : 0, q: queue ? 1 : 0 });
    this.effect(g, 1, am ? 0xff5533 : (queue ? 0x38d9ff : 0x33ff66), 0.3); return true;
  }
  bindInput() {
    const c = this.renderer.domElement;
    c.addEventListener('contextmenu', e => e.preventDefault());
    c.addEventListener('mousedown', e => {
      if (this.over) return;
      if (this.amove) { this.setAmove(false); if (e.button === 0) { this.orderAt(e.clientX, e.clientY, null, true, e.shiftKey); return; } if (e.button === 2) return; }
      if (e.button === 0) { if (this.placing) { this.tryPlace(); if (this.lineStart) this.lineDrag = true; return; } this.drag = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, shift: e.shiftKey }; }
      else if (e.button === 2) { if (this.placing) this.cancelPlacing(); else this.orderAt(e.clientX, e.clientY, null, false, e.shiftKey); }
    });
    window.addEventListener('mousemove', e => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.inside = true; if (this.drag) { this.drag.x1 = e.clientX; this.drag.y1 = e.clientY; } });
    document.documentElement.addEventListener('mouseleave', () => { this.mouse.inside = false; });
    window.addEventListener('mouseup', e => {
      if (e.button === 0 && this.lineDrag) { this.lineDrag = false; if (this.placing && this.lineStart) this.commitLine(); return; }
      if (e.button !== 0 || !this.drag) return;
      const d = this.drag; this.drag = null;
      if (Math.abs(d.x1 - d.x0) < 6 && Math.abs(d.y1 - d.y0) < 6) {
        const ent = this.pick(d.x1, d.y1);
        if (ent && ent.team === this.me && !ent.isBuilding && (e.ctrlKey || e.metaKey)) this.selectSameType(ent, d.shift); // Ctrl+click: every on-screen unit of that type
        else this.setSel(ent && ent.team === this.me ? [ent] : [], d.shift);
      } else {
        const x0 = Math.min(d.x0, d.x1), x1 = Math.max(d.x0, d.x1), y0 = Math.min(d.y0, d.y1), y1 = Math.max(d.y0, d.y1);
        let inBox = this.units(this.me).filter(u => { const p = this.project(u.pos, 0.5); return p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1; });
        if (inBox.some(u => u.type !== 'harvester')) inBox = inBox.filter(u => u.type !== 'harvester'); // box select skips harvesters when combat units are in the box (double-click / Ctrl+click a harvester to grab them)
        this.setSel(inBox, d.shift);
      }
    });
    c.addEventListener('dblclick', e => { if (this.over || this.placing) return; const ent = this.pick(e.clientX, e.clientY); if (ent && ent.team === this.me && !ent.isBuilding) this.selectSameType(ent, e.shiftKey); }); // double-click: every on-screen unit of that type
    c.addEventListener('wheel', e => { e.preventDefault(); this.zoomTo = Math.max(22, Math.min(140, (this.zoomTo ?? this.camDist) * (1 + Math.sign(e.deltaY) * 0.12))); }, { passive: false }); // smooth zoom (eased in updateCamera)
    window.addEventListener('keydown', e => {
      const pz = this.pause;
      if (pz && (e.code === 'Escape' || e.code === 'KeyP' || e.code === 'F10') && !cutscenePlaying() && !this.over && !e.repeat) { // Esc first cancels a placement; otherwise Esc/P/F10 open or close the pause menu
        if (e.code === 'F10') e.preventDefault();
        if (e.code === 'Escape' && !pz.isOpen && this.placing) { this.cancelPlacing(); return; }
        if (e.code === 'Escape' && !pz.isOpen && this.amove) { this.setAmove(false); return; }
        if (e.code === 'Escape' && !pz.isOpen && this.selected.size > 0) { this.setSel([], false); return; }
        if (e.code === 'Escape' && pz.isOpen) { pz.toggle(); return; } if (e.code !== 'Escape' && pz.isOpen) { pz.close(); return; }
        pz.open(); return;
      }
      if (pz && pz.isOpen) return; // paused: no game hotkeys
      const mods = e.ctrlKey || e.metaKey || e.altKey;
      if (/^Digit[1-9]$/.test(e.code)) { // control groups: Ctrl(or Alt/Cmd)+1-9 replaces the group with the selection, Shift+1-9 adds the selection to the group (RTS convention; also works when the browser takes Ctrl+digit), 1-9 selects, double-tap centres the camera. Shift+click / Shift+drag add-to-selection are mouse bindings and unaffected.
        const n = +e.code.slice(5); e.preventDefault();
        if (mods || e.shiftKey) { if (e.repeat) return; const sel = this.myUnitsSel().map(u => u.id); let ids = sel; if (!mods) { const keep = (this.groups[n] || []).filter(id => this.entities.some(x => x.id === id && !x.dead)); ids = [...new Set([...keep, ...sel])]; } this.groups[n] = ids; if (sel.length) { audio.play('select'); this.ui && this.ui.alert && this.ui.alert(`Group ${n}: ${ids.length} unit${ids.length > 1 ? 's' : ''}`, 'good'); } return; }
        if (e.repeat) return;
        const list = (this.groups[n] || []).map(id => this.entities.find(x => x.id === id)).filter(x => x && !x.dead); this.groups[n] = list.map(x => x.id);
        if (!list.length) return;
        const now = performance.now(), dbl = this._grpTap && this._grpTap.n === n && now - this._grpTap.t < 400; this._grpTap = { n, t: now };
        this.setSel(list, false);
        if (dbl) { let x = 0, z = 0; for (const u of list) { x += u.pos.x; z += u.pos.z; } this.camTarget.set(x / list.length, 0, z / list.length); }
        return;
      }
      const hasUnits = !mods && !e.shiftKey && this.myUnitsSel().length > 0;
      if (hasUnits && (e.code === 'KeyA' || e.code === 'KeyS' || e.code === 'KeyH')) { // with units selected A/S/H are orders (arrows / edge-scroll still pan)
        if (e.repeat) return;
        if (e.code === 'KeyA') this.setAmove(true);
        else { const ids = this.myUnitsSel().map(u => u.id); this.command({ c: e.code === 'KeyS' ? 'stop' : 'hold', ids }); audio.play('move'); this.setAmove(false); }
        return;
      }
      if (e.code === 'Home') { const b = this.basePos(this.me); this.camTarget.set(b.x, 0, b.z); }
      this.keys[e.code] = true;
      if (e.code.startsWith('Arrow')) e.preventDefault();
      if (e.code === 'Escape') { if (this.amove) { this.setAmove(false); return; } this.cancelPlacing(); this.setSel([], false); }
      if (e.code === 'KeyQ') this.setQuality(TIERS[(TIERS.indexOf(this.quality) + 1) % TIERS.length]);
      if (e.code === 'KeyF' && e.shiftKey && this.fps) this.fps.toggle();
      if (e.code === 'KeyN') { this.showDmg = !this.showDmg; const el = document.getElementById('dmgToggle'); if (el) el.textContent = this.showDmg ? 'on' : 'off'; }
      if (e.code === 'KeyX' && this.authority && DEBUG) this.disasters.trigger(); // random disaster: debug only (?debug=1)
      if (e.code === 'KeyA' && e.shiftKey && DEBUG && this.mode === 'sp') this.command({ c: 'ageup' }); // debug: instant age-up
      if (e.code === 'KeyH') { const b = this.basePos(this.me); this.camTarget.set(b.x, 0, b.z); }
    });
    window.addEventListener('keyup', e => { this.keys[e.code] = false; });
    window.addEventListener('blur', () => { this.keys = {}; });
  }
}

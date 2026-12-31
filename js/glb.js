// GLB models via three's own GLTFLoader (resolved by the import map to the SAME three build as the game).
// Each model is loaded once, its many small meshes are merged per material (few draw calls), it is normalised to a
// footprint size with its base at y=0, and instances are cheap clones that share geometry. Tinted variants share
// geometry and get their own cached materials. If anything fails the game keeps its procedural models.
import { THREE } from './T.js';
import { defaultTier } from './post.js';
let settleKTX2;
export const GLB = { ok: false, error: null, models: {}, singleInstance: null, tris: {}, ktx2: false, meshopt: false, v2: {}, tierSuffix: '_lq', ktx2Ready: new Promise(r => { settleKTX2 = r; }),
  done: 0, total: 0, allLoaded: false, failed: {}, _kp: {}, _listeners: [], _progress: [] };
function doneKTX2() { if (settleKTX2) { const s = settleKTX2; settleKTX2 = null; s(GLB.ktx2Loader || null); } }
const MATS = {}; let SkelUtils = null;

const DEFS = { // key -> file, target footprint (world units, max of x/z extent), extra yaw
  lm_planetfall: { f: 'L1_planetfall_drop_beacon', size: 5.0 },
  lm_colony: { f: 'L2_colony_dome_hub', size: 6.4 },
  lm_interstellar: { f: 'L3_interstellar_orbital_spire', size: 7.0 },
  lm_dominion: { f: 'L4_galactic_dominion_wonder_citadel', size: 8.4 },
  // v50/v51 hero ground units & core base structures (sculpted PBR GLBs with faction_armor/faction_glow + turret_group)
  rifle: { url: 'assets/units/unit_rifleman.glb?v=64', size: 1.45, targetHeight: 2.30, preserveTree: true },
  rocket: { url: 'assets/units/unit_rocketeer.glb?v=64&r=2', size: 1.55, targetHeight: 2.45, preserveTree: true },
  harvester: { url: 'assets/units/unit_harvester.glb?v=55', size: 3.1, preserveTree: true },
  tank: { url: 'assets/units/unit_tank.glb?v=59', size: 3.5, preserveTree: true },
  cy: { url: 'assets/buildings/hq_command.glb?v=59', size: 8.8, preserveTree: true },
  power: { url: 'assets/buildings/bldg_power_plant.glb?v=55', size: 5.4, preserveTree: true },
  barracks: { url: 'assets/buildings/bldg_barracks.glb?v=55', size: 5.6, preserveTree: true },
  factory: { url: 'assets/buildings/bldg_war_factory.glb?v=55', size: 7.2, preserveTree: true },
  turret_bldg: { url: 'assets/buildings/bldg_turret.glb?v=55', size: 3.4, preserveTree: true },
  demolition: { url: 'assets/units/unit_demolition.glb?v=56', size: 1.50, preserveTree: true },
  refinery: { url: 'assets/buildings/bldg_refinery.glb?v=56', size: 7.2, preserveTree: true },
  biofarm: { url: 'assets/buildings/bldg_bio_farm.glb?v=56', size: 5.2, preserveTree: true },
  vault: { url: 'assets/buildings/bldg_vault.glb?v=56', size: 5.6, preserveTree: true },
  aa_turret: { url: 'assets/buildings/bldg_aa_turret.glb?v=56', size: 3.2, preserveTree: true },
  beacon: { url: 'assets/buildings/bldg_colony_beacon.glb?v=56', size: 6.0, preserveTree: true },
  // wave 1 race units (v1 GLBs; drop-in replace the files for v2)
  orb: { f: '13_avian_orb_glider', size: 3.0 }, shifter: { f: '14_reptilian_shapeshifter', size: 1.3, run: [0.65, 0.5] }, berserker: { f: '15_nordic_berserker', size: 1.5 },
  swarmling: { f: '16_mantis_swarmling', size: 1.4, run: [0.35, 0.25] }, queen: { f: '17_mantis_hive_queen', size: 4.2 },
  warlord: { url: 'assets/units/bronze_winged_warlord_static.glb?v=64', lodFarUrl: 'assets/units/bronze_winged_warlord_static_lod_far.glb?v=64', size: 1.6, targetHeight: 2.70, preserveTree: true, lazy: 'Anunnaki' },
  turret_BlueAvian: { f: '05_avian_turret', size: 3.2, v2: '05_avian_turret_v2' }, gate_BlueAvian: { f: '05b_avian_gate', size: 6, axis: true }, wall_BlueAvian: { f: '06_avian_wall', size: 6, axis: true },
  turret_Reptilian: { f: '07_reptilian_turret', size: 3.2, v2: '07_reptilian_turret_v2' }, gate_Reptilian: { f: '07b_reptilian_gate', size: 6, axis: true }, wall_Reptilian: { f: '08_reptilian_wall', size: 6, axis: true },
  turret_Nordic: { f: '09_nordic_turret', size: 3.2, v2: '09_nordic_turret_v2' }, gate_Nordic: { f: '09b_nordic_gate', size: 6, axis: true }, wall_Nordic: { f: '10_nordic_wall', size: 6, axis: true },
  aa_BlueAvian: { f: '18_avian_aa_turret', size: 3.0 }, aa_Reptilian: { f: '19_reptilian_aa_turret', size: 3.0 }, aa_Nordic: { f: '20_nordic_aa_turret', size: 3.0 }, aa_Mantis: { f: '21_mantis_aa_turret', size: 3.0 },
  turret_Mantis: { f: '11_mantis_turret', size: 3.2, v2: '11_mantis_turret_v2' }, gate_Mantis: { f: '11b_mantis_gate', size: 6, axis: true }, wall_Mantis: { f: '12_mantis_wall', size: 6, axis: true },
};

// v2 turrets (aaa_v2, KTX2 + meshopt): _hq on the High tier, _lq on Low/Med (tier at load time); v1 file if v2 fails.
// The 4 v2 ships sit in assets/models/v2/ but are not wired up yet.
// Temporary readability fix for Brian's dark Meshy infantry. Set to false once brightened GLBs replace them.
// Source GLB files and textures are never modified.
export const INFANTRY_MAT_FIX = false;
const INFANTRY_LIFT = { rifle: 3.2, rocket: 2.0 };
function fixInfantryMaterial(m, key) {
  if (!INFANTRY_MAT_FIX || !INFANTRY_LIFT[key] || !m || !m.color) return m;
  if (!m.userData.infantryMatFix) {
    const c = m.clone();
    c.color.multiplyScalar(INFANTRY_LIFT[key]);
    c.metalness = 0.3;
    c.metalnessMap = null; // use an exact metalness; the separate roughness map is kept
    c.roughness = Math.max(c.roughness ?? 1, 0.65);
    c.userData = { ...c.userData, infantryMatFix: true };
    return c;
  }
  return m;
}
function fixInfantryScene(scene, key) {
  if (!INFANTRY_MAT_FIX || !INFANTRY_LIFT[key]) return;
  const cache = new Map();
  const fix = m => { if (!cache.has(m)) cache.set(m, fixInfantryMaterial(m, key)); return cache.get(m); };
  scene.traverse(o => {
    if (!o.isMesh || !o.material) return;
    o.material = Array.isArray(o.material) ? o.material.map(fix) : fix(o.material);
  });
}

async function loadOne(loader, merge, key, d) {
  if (GLB.halted) throw new Error('halted');
  let gltf = null;
  if (d.v2 && GLB.ktx2 && !/[?&]v2=0\b/.test(location.search)) try { gltf = await loader.loadAsync(`assets/models/v2/${d.v2}${GLB.tierSuffix}.glb`); GLB.v2[key] = d.v2 + GLB.tierSuffix; } catch (e) { console.warn('[glb] v2 failed, using v1:', key, e.message); }
  if (!gltf) gltf = await loader.loadAsync(d.url || ('assets/models/' + d.f + '.glb'));
  if (GLB.halted) throw new Error('halted'); // v31: the page is being replaced: no merge/clone/upload work for a loader that outlived halt()
  const scene = gltf.scene;
  if (GLB.singleInstance === null) GLB.singleInstance = scene instanceof THREE.Object3D; // same three instance as the game?
  scene.updateMatrixWorld(true);
  fixInfantryScene(scene, key);
  let skinned = false; scene.traverse(o => { if (o.isSkinnedMesh) skinned = true; });
  if (skinned && gltf.animations.length && SkelUtils) return loadAnimated(key, d, scene, gltf.animations);
  if (d.preserveTree) {
    const TX = new Map(); let tris = 0;
    scene.traverse(o => {
      if (!o.isMesh) return;
      o.material = Array.isArray(o.material) ? o.material.map(m => fixMat(m, TX)) : fixMat(o.material, TX);
      o.castShadow = o.receiveShadow = true;
      tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    });
    const box = new THREE.Box3().setFromObject(scene), sz = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const k = d.scale != null ? d.scale : (d.targetHeight ? d.targetHeight / Math.max(sz.y, 0.001) : d.size / Math.max(sz.x, sz.z, 0.001));
    const offset = new THREE.Vector3(-c.x * k, -box.min.y * k, -c.z * k);
    GLB.models[key] = { tree: true, scene, k, offset, height: sz.y * k, hasClips: gltf.animations.length > 0 };
    GLB.tris[key] = Math.round(tris);
    return;
  }
  const groups = new Map(), TX = new Map(); let tris = 0;
  scene.traverse(o => {
    if (!o.isMesh) return;
    let g = o.geometry.clone();
    for (const k of Object.keys(g.attributes)) { // KHR_mesh_quantization: dequantize to float before baking transforms/merging
      const at = g.attributes[k]; if (at.isInterleavedBufferAttribute || !(at.array instanceof Float32Array)) {
        const n = at.count, sz = at.itemSize, f = new Float32Array(n * sz);
        for (let i = 0; i < n; i++) for (let c = 0; c < sz; c++) f[i * sz + c] = at.getComponent ? at.getComponent(i, c) : [at.getX(i), at.getY(i), at.getZ(i), at.getW(i)][c];
        g.setAttribute(k, new THREE.BufferAttribute(f, sz));
      }
    }
    g.applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (g.index) g = g.toNonIndexed();
    let m = o.material;
    if (m.transmission > 0 && TX.has(m.uuid)) m = TX.get(m.uuid);
    else if (m.transmission > 0) { // KHR_materials_transmission costs an extra render pass: swap for a transparent emissive standard material
      const n = new THREE.MeshStandardMaterial({ color: m.color, roughness: m.roughness ?? 0.2, metalness: m.metalness ?? 0, emissive: 0x2fb8ff, emissiveIntensity: 0.6, transparent: true, opacity: 0.55, depthWrite: false });
      n.name = m.name; TX.set(m.uuid, n); m = n;
    }
    if (m.emissiveIntensity > 1.5) m.emissiveIntensity = 1.5; // Blender-scale emissive strengths (12-28) would blow out the bloom pass
    const k = m.uuid; if (!groups.has(k)) groups.set(k, { m, gs: [] }); groups.get(k).gs.push(g);
    tris += g.attributes.position.count / 3;
  });
  const root = new THREE.Group();
  for (const { m, gs } of groups.values()) { const mesh = new THREE.Mesh(merge(gs), m); mesh.castShadow = true; mesh.receiveShadow = true; root.add(mesh); }
  // normalise: footprint -> d.size, base on the ground, centred
  const box = new THREE.Box3().setFromObject(root), sz = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  if (d.axis && sz.z > sz.x) root.children.forEach(ch => ch.geometry.rotateY(Math.PI / 2)); // walls/gates run along x
  const box2 = new THREE.Box3().setFromObject(root), s2 = box2.getSize(new THREE.Vector3()), c2 = box2.getCenter(new THREE.Vector3());
  const k = d.size / Math.max(s2.x, s2.z);
  for (const ch of root.children) { ch.geometry.translate(-c2.x, -box2.min.y, -c2.z); ch.geometry.scale(k, k, k); ch.geometry.computeBoundingSphere(); }
  root.userData.height = s2.y * k;
  GLB.models[key] = root; GLB.tris[key] = Math.round(tris);
}

// skinned + animated units (wave 1 v3): never merged; each instance is a SkeletonUtils clone driven by an AnimationMixer (anim.js)
function fixMat(m, TX) {
  if (m.transmission > 0) { if (!TX.has(m.uuid)) TX.set(m.uuid, Object.assign(new THREE.MeshStandardMaterial({ color: m.color, roughness: m.roughness ?? 0.2, metalness: m.metalness ?? 0, emissive: 0x2fb8ff, emissiveIntensity: 0.6, transparent: true, opacity: 0.55, depthWrite: false }), { name: m.name })); m = TX.get(m.uuid); }
  if (m.emissiveIntensity > 1.5) m.emissiveIntensity = 1.5; return m;
}
function loadAnimated(key, d, scene, clips) {
  const TX = new Map(); let tris = 0;
  scene.traverse(o => { if (!o.isMesh) return; o.material = Array.isArray(o.material) ? o.material.map(m => fixMat(m, TX)) : fixMat(o.material, TX); o.castShadow = o.receiveShadow = true; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  const box = new THREE.Box3().setFromObject(scene), sz = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const k = d.size / Math.max(sz.x, sz.z), offset = new THREE.Vector3(-c.x * k, -box.min.y * k, -c.z * k);
  const byName = Object.fromEntries(clips.map(cl => [cl.name, cl]));
  const events = {}; for (const cl of clips) { const ev = (cl.userData && cl.userData.events) || (EVENTS[d.f] && EVENTS[d.f].clips[cl.name] && EVENTS[d.f].clips[cl.name].events) || []; events[cl.name] = ev.slice().sort((a, b) => a.time - b.time); }
  const walkSpeed = measureStride(scene, byName.Walk, events.Walk, k);
  // optional Run clip (strides sized to game speed): ground distance per cycle from the clip's userData or anim_events.json, else measured like Walk
  let runSpeed = 0; const run = byName.Run;
  if (run) {
    const meta = Object.assign({}, EVENTS[d.f] && EVENTS[d.f].clips.Run, run.userData), dist = +(meta.unitsPerCycle ?? meta.distance_per_cycle ?? meta.distancePerCycle ?? meta.cycle_distance ?? meta.stride ?? meta.distance ?? 0); // unitsPerCycle: game-scale ground distance per Run cycle (RUN_REPORT.md)
    runSpeed = dist > 0 ? dist / run.duration : measureStride(scene, run, events.Run, k);
  }
  const [runOn, runOff] = d.run || [0.65, 0.5]; // per-unit Run thresholds (fraction of max speed): Run above runOn, Walk below runOff
  GLB.models[key] = { anim: true, scene, clips, k, offset, events, walkSpeed, runSpeed, runOn, runOff, height: sz.y * k };
  GLB.tris[key] = Math.round(tris); GLB.animated = (GLB.animated || 0) + 1;
}
// native ground speed of the Walk clip (world units/s at timeScale 1): how fast a planted foot slides backwards in the
// in-place cycle, measured over the stance phase after each footstep event (no foot sliding when timeScale = speed / this)
function measureStride(scene, clip, ev, k) {
  const feet = [...new Set((ev || []).filter(e => e.type === 'footstep' && e.foot).map(e => e.foot))];
  if (!clip || !feet.length) return 0;
  const mixer = new THREE.AnimationMixer(scene), a = mixer.clipAction(clip); a.play();
  const bone = n => { let b = null; scene.traverse(o => { if (!b && o.name.replace(/[^A-Za-z0-9]/g, '') === n.replace(/[^A-Za-z0-9]/g, '')) b = o; }); return b; };
  const at = (t, b) => { mixer.setTime(t); scene.updateMatrixWorld(true); return b.getWorldPosition(new THREE.Vector3()); };
  const v = [];
  for (const e of ev.filter(e => e.type === 'footstep' && e.foot)) {
    const b = bone(e.foot); if (!b) continue; const t0 = e.time + 0.04, t1 = e.time + 0.04 + clip.duration * 0.25;
    const p0 = at(t0 % clip.duration, b), p1 = at(t1 % clip.duration, b); v.push(Math.hypot(p1.x - p0.x, p1.z - p0.z) / (t1 - t0) * k);
  }
  mixer.setTime(0); a.stop(); mixer.uncacheRoot(scene);
  return v.length ? v.reduce((x, y) => x + y, 0) / v.length : 0;
}
let EVENTS = {};
const BASIS = 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/basis/'; // transcoder from the same three version
// Streaming loader: preloadGLB() sets up the loaders and the essentials (the Planetfall beacon placed at every start), then
// streams every other model in the background, 3 at a time. LQ v2 files first everywhere; setQuality('High') swaps in _hq later.
// startGame() moves the match's races to the front of the queue (prioritizeRaces) instead of waiting for all 25 models.
const ESSENTIAL = ['lm_planetfall', 'rifle', 'rocket', 'demolition', 'harvester', 'tank', 'cy', 'power', 'barracks', 'factory', 'refinery', 'biofarm', 'vault', 'beacon', 'turret_bldg', 'aa_turret'];
const QUEUE = []; let active = 0; const CONC = 3;
GLB.halt = () => { GLB.halted = true; window.__sfNoWorkers = true; QUEUE.length = 0; GLB._loader = null; try { if (GLB.ktx2Loader && GLB.ktx2Loader.dispose) GLB.ktx2Loader.dispose(); } catch (e) {} }; // page replacement: no new fetches, decoder workers terminated
export const RACE_KEYS = r => ({ BlueAvian: ['orb'], Reptilian: ['shifter'], Nordic: ['berserker'], Mantis: ['swarmling', 'queen'], Anunnaki: ['warlord'] }[r] || [])
  .concat(['turret_', 'aa_', 'wall_', 'gate_'].map(p => p + r));
function want(k, front) {
  if (!DEFS[k]) return Promise.resolve(false);
  if (GLB._kp[k]) { if (front) { const i = QUEUE.findIndex(j => j.k === k); if (i > 0) QUEUE.unshift(...QUEUE.splice(i, 1)); } return GLB._kp[k]; }
  let res; const p = GLB._kp[k] = new Promise(r => { res = r; }); const job = { k, res };
  if (front) QUEUE.unshift(job); else QUEUE.push(job); GLB.total++; pump(); return p;
}
function pump() {
  if (window.__sfGate && window.__sfGate.active) { if (!GLB._gw) { GLB._gw = true; window.__sfGate.wait().then(() => { GLB._gw = false; pump(); }); } return; } // v30: no SW-routed model fetch while an update is activating (queued, resumed on release)
  while (active < CONC && QUEUE.length && GLB._loader) {
    const ji = GLB.hold ? QUEUE.findIndex(j => GLB.hold.has(j.k)) : 0; if (ji < 0) break; // in a match: other races' models stay queued
    const j = QUEUE.splice(ji, 1)[0]; active++;
    loadOne(GLB._loader, GLB._merge, j.k, DEFS[j.k])
      .then(() => {
        if (GLB.singleInstance === false) { GLB.ok = false; GLB.error = 'GLTFLoader returned objects from a different three.js instance'; GLB.models = {}; }
        else if (GLB.models[j.k]) for (const f of GLB._listeners) try { f(j.k); } catch (e) { console.warn('[glb] listener', e); }
      }, e => { GLB.failed[j.k] = e.message; if (!GLB.halted) console.warn('[glb] model failed', j.k, e.message); })
      .finally(() => { active--; GLB.done++; for (const f of GLB._progress) try { f(GLB.done, GLB.total, j.k); } catch (e) {} j.res(!!GLB.models[j.k]); pump(); });
  }
}
export function ensureGLB(keys) { return Promise.all(keys.map(k => want(k, true))); }
export function prioritizeRaces(races, matchOnly = false, own = null) {
  const DEF_RE = /^(turret|aa|wall|gate)_/, ks = [...new Set(races.flatMap(RACE_KEYS))], oks = RACE_KEYS(own || races[0]).filter(k => !DEF_RE.test(k)); // gate on the own race's unit bodies only; its defences (built minutes in) stream right after the first frame // the player's own race jumps the queue; the AI races' models stream after it (units made earlier are swapped in when theirs land)
  for (const k of [...oks].reverse()) want(k, true);
  GLB.ownReady = Promise.all(oks.map(k => want(k, true)));
  for (const k of ks) want(k, false);
  if (matchOnly) { // a match started: load only its races (+ shared landmarks); the other races' models are never fetched
    const keep = [...ESSENTIAL, ...oks, ...ks, 'lm_colony', 'lm_interstellar', 'lm_dominion'].filter(k => DEFS[k]);
    GLB.hold = new Set([...ESSENTIAL, ...oks].filter(k => DEFS[k])); // first only what the first frame needs: essentials + the player's own race ...
    GLB.releaseHold = () => { GLB.releaseHold = null; for (const k of keep) GLB.hold.add(k); pump(); }; // ... the AI races' models and the age landmarks start streaming once the match is on screen (units made before then are swapped in)
    GLB.matchReady = Promise.all(keep.map(k => want(k, false))); pump();
  }
  return ks;
}
export function onGLBModel(f) { GLB._listeners.push(f); }
export function onGLBProgress(f) { GLB._progress.push(f); }

export async function preloadGLB(renderer, firstRaces = [], matchOnly = false, own = null) {
  try {
    const [{ GLTFLoader }, { mergeGeometries }] = await Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/utils/BufferGeometryUtils.js')]);
    const loader = new GLTFLoader();
    try { // compressed assets: meshopt geometry + KTX2 (Basis) textures, for v2 GLBs dropped in by path
      const [{ MeshoptDecoder }, { KTX2Loader }] = await Promise.all([import('three/addons/libs/meshopt_decoder.module.js'), import('three/addons/loaders/KTX2Loader.js')]);
      loader.setMeshoptDecoder(MeshoptDecoder);
      const ktx2 = new KTX2Loader().setTranscoderPath(BASIS);
      if (renderer) {
        // detectSupport is enough for WebGLRenderer and for WebGPURenderer's WebGL2 backend; detectSupportAsync is for a real WebGPU backend.
        const gpu = renderer.isWebGPURenderer && renderer.backend && renderer.backend.isWebGPUBackend;
        if (gpu && ktx2.detectSupportAsync) await ktx2.detectSupportAsync(renderer); else ktx2.detectSupport(renderer);
      }
      loader.setKTX2Loader(ktx2); GLB.ktx2 = true; GLB.ktx2Loader = ktx2; GLB.meshopt = true;
    } catch (e) { console.warn('[glb] KTX2/meshopt unavailable:', e.message); }
    finally { doneKTX2(); }
    try { SkelUtils = await import('three/addons/utils/SkeletonUtils.js'); } catch (e) { console.warn('[glb] SkeletonUtils unavailable: animated models fall back to procedural', e.message); }
    GLB.tierSuffix = '_lq'; // LQ first on every tier; the in-match setQuality('High') upgrades the v2 turrets in the background
    try { EVENTS = (await (await fetch('assets/models/anim_events.json')).json()).units || {}; } catch (e) { EVENTS = {}; }
    GLB._merge = mergeGeometries; GLB._loader = loader; GLB.ok = true;
    pump(); // a match may have queued every model before the loader existed (4 races = all 25 keys, so no later want() would pump): start them now
    const ess = ensureGLB(ESSENTIAL);
    if (firstRaces.length || matchOnly) prioritizeRaces(firstRaces, matchOnly, own);
    for (const k of Object.keys(DEFS)) if (!DEFS[k].lazy) want(k, false); // stream the rest; race-only models wait for their race
    GLB.allReady = Promise.all(Object.keys(DEFS).filter(k => GLB._kp[k]).map(k => GLB._kp[k])).then(() => {
      GLB.allLoaded = true; window.__glbAllDone = true;
      const bad = Object.keys(GLB.failed); if (bad.length) console.warn('[glb] some models failed', bad);
      if (!Object.keys(GLB.models).length && GLB.ok) { GLB.ok = false; GLB.error = 'no models loaded'; }
      console.log('[glb]', GLB.ok ? `all ${Object.keys(GLB.models).length} models streamed, single three instance` : 'disabled: ' + GLB.error);
    });
    await ess;
    if (GLB.singleInstance === false) GLB.ok = false;
  } catch (e) { GLB.error = e.message; GLB.ok = false; console.warn('[glb] disabled, using procedural models:', e); doneKTX2(); GLB.allReady = Promise.resolve(); GLB.allLoaded = true; }
  console.log('[glb]', GLB.ok ? 'essentials ready, streaming the rest' : 'disabled: ' + GLB.error);
  return GLB.ok;
}

// quality tier changed mid-match: load (or reuse) the other v2 turret variant; returns the keys whose model changed
export function setGLBTier(tier) { const go = () => Promise.resolve(GLB.hold ? GLB.matchReady : GLB.allReady).then(() => tierSwap(tier)); return (GLB._tierP = (GLB._tierP || Promise.resolve()).then(go, go)); } // HQ only after every LQ model has streamed // serialised: fast toggles never interleave
async function tierSwap(tier) {
  const suf = tier === 'High' ? '_hq' : '_lq', prev = GLB.tierSuffix; if (suf === prev || !GLB._loader || !GLB.ok) return [];
  GLB.tierSuffix = suf; const C = GLB.tierCache ||= {}, changed = [];
  await Promise.all(Object.entries(DEFS).filter(([k, d]) => d.v2 && GLB.v2[k]).map(async ([k, d]) => {
    C[k + prev] = GLB.models[k];
    if (C[k + suf]) { GLB.models[k] = C[k + suf]; GLB.v2[k] = d.v2 + suf; changed.push(k); return; }
    try { await loadOne(GLB._loader, GLB._merge, k, d); C[k + suf] = GLB.models[k]; changed.push(k); } catch (e) { GLB.models[k] = C[k + prev]; console.warn('[glb] tier swap failed', k, e.message); }
  }));
  return changed;
}
// grey-ish materials take the tint (race/team colour); coloured/emissive parts keep their look.
// The tint only ever changes material.color, which three multiplies with the base-colour map: a colour multiply, no shader or texture edits (same for every GLB).

let _ARMOR_BUMP = null;
function getArmorBump() {
  if (_ARMOR_BUMP) return _ARMOR_BUMP;
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, 128, 128);
  // Subtle machined panel seams + rivets + brushed grain
  ctx.strokeStyle = '#525252'; ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, 120, 120);
  ctx.beginPath(); ctx.moveTo(0, 64); ctx.lineTo(128, 64); ctx.moveTo(64, 0); ctx.lineTo(64, 128); ctx.stroke();
  ctx.strokeStyle = '#a4a4a4'; ctx.lineWidth = 1;
  ctx.strokeRect(6, 6, 116, 116);
  ctx.fillStyle = '#606060';
  for (const x of [12, 56, 72, 116]) for (const y of [12, 56, 72, 116]) ctx.fillRect(x, y, 2, 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(2, 2);
  return (_ARMOR_BUMP = tex);
}
function tintMat(m, tint, amt) {
  const key = m.uuid + ':' + tint + ':' + amt; if (MATS[key]) return MATS[key];
  const c = m.clone(), hsl = {}; c.color.getHSL(hsl);
  if (hsl.s < 0.25) c.color.lerp(new THREE.Color(tint), amt);
  return (MATS[key] = c);
}
export function glbMesh(key, tint = null, amt = 0.55) {
  const t = GLB.models[key]; if (!t) return null;
  const g = new THREE.Group();
  if (t.tree) { // v50 hero unit GLB: preserves named hierarchy (e.g. turret_group) + faction_armor/faction_glow tinting
    const c = t.scene.clone(true); c.scale.setScalar(t.k); c.position.copy(t.offset); g.add(c);
    const tintCol = tint != null ? new THREE.Color(tint) : null;
    c.traverse(o => {
      if (!o.isMesh || !o.material) return;
      o.castShadow = o.receiveShadow = true;
      const oname = (o.name || '').toLowerCase();
      const applySlot = m => {
        if (!tintCol) return m;
        const mn = (m.name || '').toLowerCase();
        // v54: mute HQ corner caps & edge trim to heavy military slate-gunmetal (no bright blue corners)
        if (key === 'cy' && (/^bcap_|^btrim_/.test(oname))) {
          const nm = m.clone();
          nm.color.setHex(0x28313c);
          if (nm.emissive) { nm.emissive.setHex(0x000000); nm.emissiveIntensity = 0; }
          nm.metalness = 0.60; nm.roughness = 0.46; nm.envMapIntensity = 0.68;
          return nm;
        }
        if (mn.includes('faction_armor')) {
          const nm = m.clone();
          // v52/v54: military anodized alloy blend (never flat plastic toy saturation)
          nm.color.copy(tintCol).lerp(new THREE.Color(0x161e28), 0.38);
          nm.metalness = Math.max(nm.metalness ?? 0.42, 0.54);
          nm.roughness = Math.min(Math.max(nm.roughness ?? 0.44, 0.36), 0.50);
          nm.envMapIntensity = 0.78;
          if (INFANTRY_MAT_FIX && INFANTRY_LIFT[key]) {
            // Faction tint replaces the base colour for each instance; restore the readable lift.
            nm.color.copy(tintCol).lerp(new THREE.Color(1, 1, 1), 0.40).multiplyScalar(1.6);
            nm.metalness = 0.3; nm.metalnessMap = null; nm.roughness = 0.65;
          }
          if (!nm.normalMap && !nm.bumpMap) { const b = getArmorBump(); if (b) { nm.bumpMap = b; nm.bumpScale = 0.036; } }
          return nm;
        }
        if (mn.includes('faction_glow')) {
          const nm = m.clone(); nm.color.copy(tintCol); if (nm.emissive) { nm.emissive.copy(tintCol); nm.emissiveIntensity = Math.max(nm.emissiveIntensity || 0.9, 1.25); } return nm;
        }
        // v52/v53: NEVER bleed faction tint into dark gunmetal, tracks, rifles, undersuits, or concrete slabs
        return m;
      };
      o.material = Array.isArray(o.material) ? o.material.map(applySlot) : applySlot(o.material);
    });
    const tur = c.getObjectByName('turret_group');
    if (tur) g.userData.turret = tur;
    g.userData.hasClips = !!t.hasClips;
    g.userData.height = t.height; return g;
  }
  if (t.anim) { // skinned: clone with its skeleton; anim.js builds the mixer from g.userData.animSrc
    const c = SkelUtils.clone(t.scene); c.scale.setScalar(t.k); c.position.copy(t.offset); g.add(c);
    c.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (tint != null) o.material = tintMat(o.material, tint, amt); } });
    g.userData.height = t.height; g.userData.animSrc = { root: c, model: t }; return g;
  }
  for (const ch of t.children) { const m = new THREE.Mesh(ch.geometry, tint != null ? tintMat(ch.material, tint, amt) : ch.material); m.castShadow = true; m.receiveShadow = true; g.add(m); }
  g.userData.height = t.userData.height; return g;
}

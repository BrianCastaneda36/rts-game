// Shallow-ford overlay (one baked RGBA plane), decorative stepping stones, and wake ripples.
// Art from assets/ford/ (Game Designer Bot kit). Stones are visual only: they never enter the nav grid or raycasts.
import { THREE } from './T.js';
import { GLB } from './glb.js';
import { FORD, fordAmt, MAP } from './terrain.js';

const SHALLOW_Y = -1.21, RIPPLE_Y = -1.16;
const PLANE_W = 32, PLANE_D = 20;
const RIPPLE_CAP = 24, RIPPLE_FPS = 12, RIPPLE_FRAMES = 16, RIPPLE_PERIOD = 0.4;
const RIPPLE_DUR = RIPPLE_FRAMES / RIPPLE_FPS;
const BASE = 'assets/ford/';

async function tex(loader, file, opts) {
  const t = await loader.loadAsync(BASE + file);
  t.colorSpace = opts.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = opts.wrapS != null ? opts.wrapS : THREE.RepeatWrapping;
  t.wrapT = opts.wrapT != null ? opts.wrapT : THREE.RepeatWrapping;
  if (opts.repeat) t.repeat.set(opts.repeat[0], opts.repeat[1]);
  t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

function overlayMaterial(renderer, baked, normal, fog) {
  // Baked RGBA is 1:1 on the 32x20 plane (clamp, no tile). The normal is tiling-only lighting.
  baked.colorSpace = THREE.SRGBColorSpace;
  baked.wrapS = baked.wrapT = THREE.ClampToEdgeWrapping;
  baked.repeat.set(1, 1); baked.offset.set(0, 0);
  normal.colorSpace = THREE.NoColorSpace;
  normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
  normal.repeat.set(4, 2.5);
  // WebGPU node materials can sample the bake with raw uv() and still use the tiled normal.
  // WebGL MeshStandardMaterial applies the normal's repeat (4, 2.5) to the albedo as well,
  // which retiled this bake's edge foam/alpha (sand showing through in bands). MeshBasicMaterial
  // keeps the authored look (the bake already has caustics, foam and the fade).
  // Fog of war: the plane darkens itself with the same fog texture/colour the terrain overlay uses, sampled at its world XZ
  // (a separate fog rectangle on top double-darkened the transparent margins over the already-fogged sand). The mix is done in
  // gamma space because the terrain's fog layer blends on the sRGB canvas; a linear mix left bright water visibly teal in fog.
  if (renderer.isWebGPURenderer && THREE.MeshStandardNodeMaterial) {
    const { texture, uv } = THREE;
    const m = new THREE.MeshStandardNodeMaterial({
      transparent: true, depthWrite: false, roughness: 0.10, metalness: 0.08,
      envMapIntensity: 1.3, normalScale: new THREE.Vector2(0.28, 0.28), normalMap: normal
    });
    const samp = texture(baked, uv());
    if (fog && fog.tex && THREE.positionWorld && THREE.mix) {
      const { positionWorld, mix, vec2, uniform } = THREE, on = uniform(fog.on ? 1 : 0), col = uniform(fog.mat.color.clone());
      const fuv = vec2(positionWorld.x.add(MAP / 2).div(MAP), positionWorld.z.negate().add(MAP / 2).div(MAP));
      const g = 1 / 2.2; m.colorNode = mix(samp.rgb.pow(g), col.pow(g), texture(fog.tex, fuv).a.mul(on)).pow(2.2); m.userData.fogOn = on;
    } else m.colorNode = samp.rgb;
    m.opacityNode = samp.a;
    return m;
  }
  const m = new THREE.MeshBasicMaterial({
    map: baked, transparent: true, depthWrite: false, toneMapped: true, fog: true
  });
  if (fog && fog.tex) {
    const U = { uFogTex: { value: fog.tex }, uFogCol: { value: fog.mat.color }, uFogOn: { value: fog.on ? 1 : 0 } }; m.userData.fogOn = U.uFogOn;
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFogUv;')
        .replace('#include <project_vertex>', `#include <project_vertex>\n  { vec4 fw = modelMatrix * vec4(transformed, 1.0); vFogUv = vec2((fw.x + ${MAP / 2}.0) / ${MAP}.0, (${MAP / 2}.0 - fw.z) / ${MAP}.0); }`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFogUv; uniform sampler2D uFogTex; uniform vec3 uFogCol; uniform float uFogOn;')
        .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n  { float fa = texture2D(uFogTex, vFogUv).a * uFogOn; vec3 sg = mix(pow(max(gl_FragColor.rgb, 0.0), vec3(0.4545)), pow(uFogCol, vec3(0.4545)), fa); gl_FragColor.rgb = pow(sg, vec3(2.2)); }');
    };
    m.customProgramCacheKey = () => 'fordFog';
  }
  return m;
}

function loadImageTexture(url, opts) {
  return new Promise((resolve, reject) => {
    const loader = new THREE.TextureLoader();
    loader.load(url, t => {
      t.colorSpace = opts.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.wrapS = opts.wrapS != null ? opts.wrapS : THREE.ClampToEdgeWrapping;
      t.wrapT = opts.wrapT != null ? opts.wrapT : THREE.ClampToEdgeWrapping;
      if (opts.repeat) t.repeat.set(opts.repeat[0], opts.repeat[1]);
      t.anisotropy = 8; t.needsUpdate = true;
      t.flipY = true; // PNG via TextureLoader; KTX2 loader leaves flipY false
      resolve(t);
    }, undefined, reject);
  });
}

export class FordArt {
  constructor(g) {
    this.g = g; this.group = new THREE.Group(); this.group.name = 'fordArt';
    this.stones = new THREE.Group(); this.stones.name = 'fordStones'; this.stones.visible = true;
    this.ripples = []; this.nextRipple = new Map(); this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.ready = new Promise(r => (g.later || (fn => fn()))(() => r(this._load()))).catch(e => console.warn('[ford] art unavailable', e && e.message)); // deferred until after the first playable frames
    g.scene.add(this.group); g.scene.add(this.stones);
  }
  async _load() {
    if (GLB.ktx2Ready) await GLB.ktx2Ready;
    const L = GLB.ktx2Loader;
    // Baked overlay is a PNG (copied as-is). The normal stays KTX2 and tiles for lighting only.
    const baked = await loadImageTexture(BASE + 'ford_overlay_baked_v2.png', { srgb: true, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
    if (!L) throw new Error('no KTX2 loader');
    const [normal, ripple] = await Promise.all([
      tex(L, 'ford_shallow_normal.ktx2', { srgb: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, repeat: [4, 2.5] }),
      tex(L, 'ford_ripple_sheet.ktx2', { srgb: true, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping })
    ]);
    this.normalMap = normal; this.rippleTex = ripple; this.bakedMap = baked;
    const geo = new THREE.PlaneGeometry(PLANE_W, PLANE_D, 32, 16);
    const shallow = new THREE.Mesh(geo, overlayMaterial(this.g.renderer, baked, normal, this.g.fog));
    shallow.rotation.x = -Math.PI / 2; shallow.position.set(FORD.x, SHALLOW_Y, FORD.z);
    shallow.receiveShadow = true; shallow.renderOrder = 3; shallow.raycast = () => {};
    this.group.add(shallow); this.shallow = shallow;
    this._makeRipplePool();
    try { await this._loadStones(); } catch (e) { console.warn('[ford] stones unavailable', e && e.message); }
  }
  async _loadStones() {
    const loader = GLB._loader; if (!loader) return;
    const [gltf, scatter] = await Promise.all([
      loader.loadAsync(BASE + 'ford_stepping_stones.glb?v=57'),
      fetch(BASE + 'scatter.json').then(r => r.json())
    ]);
    const byName = {}, list = [];
    gltf.scene.traverse(o => { if (o.isMesh) { if (o.name) byName[o.name] = o; list.push(o); } });
    const noRay = function () {};
    let idx = 0;
    for (const inst of scatter.instances || []) {
      const m = /(\d+)/.exec(inst.mesh || '');
      const src = byName[inst.mesh] || (list.length ? list[(m ? Math.max(0, parseInt(m[1], 10) - 1) : idx) % list.length] : null);
      idx++;
      if (!src) { console.warn('[ford] missing stone mesh', inst.mesh); continue; }
      const mesh = src.clone();
      mesh.position.set(inst.x, inst.y, inst.z);
      mesh.rotation.set(0, inst.rotY, 0);
      mesh.scale.setScalar(inst.scale);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.raycast = noRay;
      mesh.userData.fordDecor = true;
      if (mesh.material) { mesh.material = mesh.material.clone(); mesh.userData.baseColor = mesh.material.color.clone(); } // own material: darkened by fog of war in update()
      this.stones.add(mesh);
    }
  }
  _makeRipplePool() {
    const geo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < RIPPLE_CAP; i++) {
      const map = this.rippleTex.clone(); map.repeat.set(1 / 4, 1 / 4); map.offset.set(0, 1 - 1 / 4);
      const mat = new THREE.MeshBasicMaterial({
        map, color: 0xC8F0F4, transparent: true, opacity: 0.55, depthWrite: false,
        blending: THREE.AdditiveBlending, toneMapped: false, fog: true
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2; mesh.visible = false; mesh.renderOrder = 6; mesh.raycast = () => {};
      this.group.add(mesh);
      this.ripples.push({ mesh, mat, map, t: -1 });
    }
  }
  _spawnRipple(x, z) {
    let slot = this.ripples.find(r => r.t < 0);
    if (!slot) return;
    slot.t = 0;
    slot.mesh.position.set(x, RIPPLE_Y, z);
    slot.mesh.scale.setScalar(0.7);
    slot.mesh.visible = true;
    slot.mat.opacity = 0.55;
    slot.map.offset.set(0, 1 - 1 / 4);
  }
  _frameOffset(i) {
    const col = i % 4, row = (i / 4) | 0;
    return [col / 4, 1 - (row + 1) / 4];
  }
  setQuality(q) { /* stones stay visible on Low; the 512 GLB is small enough */ }
  update(dt, t) {
    if (this.normalMap) { this.normalMap.offset.x = t * 0.018; this.normalMap.offset.y = t * 0.011; }
    const fo = this.shallow && this.shallow.material.userData.fogOn; if (fo && this.g.fog) fo.value = this.g.fog.on ? 1 : 0;
    if (this.g.fog && (this._stoneT = (this._stoneT || 0) - dt) <= 0) { // stepping stones darken like the other terrain props
      this._stoneT = 0.2; const f = this.g.fog;
      for (const m of this.stones.children) { const bc = m.userData.baseColor; if (!bc) continue; const c = f.cellOf(m.position.x, m.position.z), a = f.on && c >= 0 ? f.disp[c] : 0; m.material.color.copy(bc).multiplyScalar(1 - a); } // same rule as the terrain props (fog.tintProps)
    }
    if (this.reduced || !this.ripples.length) return;
    const g = this.g;
    for (const e of g.entities) {
      if (e.dead || e.isBuilding || e.def.fly) continue;
      const on = fordAmt(e.pos.x, e.pos.z) > 0.2;
      if (!on) { this.nextRipple.delete(e.id); continue; }
      if (!g.fog.visibleAt(e.pos)) continue;
      let due = this.nextRipple.get(e.id);
      if (due == null) {
        due = g.time + (e.id % 8) * (RIPPLE_PERIOD / 8);
        this.nextRipple.set(e.id, due);
      }
      if (g.time >= due) {
        this._spawnRipple(e.pos.x, e.pos.z);
        this.nextRipple.set(e.id, due + RIPPLE_PERIOD);
      }
    }
    for (const r of this.ripples) {
      if (r.t < 0) continue;
      r.t += dt;
      const k = Math.min(1, r.t / RIPPLE_DUR);
      if (k >= 1) { r.t = -1; r.mesh.visible = false; continue; }
      const fi = Math.min(RIPPLE_FRAMES - 1, (r.t * RIPPLE_FPS) | 0);
      const off = this._frameOffset(fi);
      r.map.offset.set(off[0], off[1]);
      const s = 0.7 + (2.2 - 0.7) * k;
      r.mesh.scale.setScalar(s);
      r.mat.opacity = 0.55 * (1 - k);
    }
  }
}

// Shallow-ford overlay, foam lips, decorative stepping stones (Med/High), and wake ripples.
// Art from assets/ford/ (Game Designer Bot kit). Stones are visual only: they never enter the nav grid or raycasts.
import { THREE } from './T.js';
import { GLB } from './glb.js';
import { FORD, fordAmt, MAP } from './terrain.js';

const SHALLOW_Y = -1.21, FOAM_Y = -1.185, RIPPLE_Y = -1.16;
const PLANE_W = 32, PLANE_D = 20;
const TILE = 8;
const DEEP = 0x1B4A63, SHALLOW = 0x3A9AAA;
const DEEP_RGB = [0x1b / 255, 0x4a / 255, 0x63 / 255], SHALLOW_RGB = [0x3a / 255, 0x9a / 255, 0xaa / 255];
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

function shallowMaterial(renderer, maps) {
  const { color, normal, rough, edge } = maps;
  color.repeat.set(PLANE_W / TILE, PLANE_D / TILE);
  normal.repeat.set(PLANE_W / TILE, PLANE_D / TILE);
  rough.repeat.set(PLANE_W / TILE, PLANE_D / TILE);
  edge.wrapS = THREE.RepeatWrapping; edge.wrapT = THREE.ClampToEdgeWrapping;
  if (renderer.isWebGPURenderer && THREE.MeshStandardNodeMaterial) {
    const { texture, uv, vec2, vec3, float, mix } = THREE;
    const m = new THREE.MeshStandardNodeMaterial({
      roughness: 0.10, metalness: 0.08, transparent: true, depthWrite: false,
      envMapIntensity: 1.3, normalScale: new THREE.Vector2(0.28, 0.28)
    });
    const mk = texture(edge, uv().mul(vec2(PLANE_W / TILE, 1))).r;
    const tint = mix(vec3(...DEEP_RGB), vec3(...SHALLOW_RGB), mk);
    m.colorNode = texture(color, uv().mul(vec2(PLANE_W / TILE, PLANE_D / TILE))).rgb.mul(tint);
    m.opacityNode = mix(float(0.82), float(0.62), mk);
    m.normalMap = normal; // texture.offset is animated in update(); NodeMaterial respects the map's UV transform
    m.roughnessMap = rough;
    m.customProgramCacheKey = () => 'fordShallowTSL';
    return m;
  }
  const m = new THREE.MeshStandardMaterial({
    color: SHALLOW, map: color, normalMap: normal, roughnessMap: rough,
    roughness: 0.10, metalness: 0.08, transparent: true, opacity: 1,
    depthWrite: false, normalScale: new THREE.Vector2(0.28, 0.28), envMapIntensity: 1.3
  });
  m.onBeforeCompile = sh => {
    sh.uniforms.tEdge = { value: edge };
    sh.vertexShader = 'varying vec2 vFordUv;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vFordUv = uv;');
    sh.fragmentShader = 'uniform sampler2D tEdge; varying vec2 vFordUv;\n' + sh.fragmentShader.replace('#include <map_fragment>',
      `#include <map_fragment>
      {
        float mk = texture2D(tEdge, vec2(vFordUv.x * ${PLANE_W / TILE}.0, vFordUv.y)).r;
        vec3 deepC = vec3(${DEEP_RGB[0]}, ${DEEP_RGB[1]}, ${DEEP_RGB[2]});
        vec3 shallC = vec3(${SHALLOW_RGB[0]}, ${SHALLOW_RGB[1]}, ${SHALLOW_RGB[2]});
        diffuseColor.rgb *= mix(deepC, shallC, mk) / max(shallC, vec3(1e-4));
        diffuseColor.a = mix(0.82, 0.62, mk);
      }`);
  };
  m.customProgramCacheKey = () => 'fordShallow';
  return m;
}

export class FordArt {
  constructor(g) {
    this.g = g; this.group = new THREE.Group(); this.group.name = 'fordArt';
    this.stones = new THREE.Group(); this.stones.name = 'fordStones'; this.stones.visible = true;
    this.ripples = []; this.nextRipple = new Map(); this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.ready = this._load().catch(e => console.warn('[ford] art unavailable', e && e.message));
    g.scene.add(this.group); g.scene.add(this.stones);
  }
  async _load() {
    if (GLB.ktx2Ready) await GLB.ktx2Ready;
    const L = GLB.ktx2Loader; if (!L) throw new Error('no KTX2 loader');
    const [color, normal, rough, foam, edge, ripple] = await Promise.all([
      tex(L, 'ford_shallow_color.ktx2', { srgb: true }),
      tex(L, 'ford_shallow_normal.ktx2', { srgb: false }),
      tex(L, 'ford_shallow_rough.ktx2', { srgb: false }),
      tex(L, 'ford_foam_strip.ktx2', { srgb: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping, repeat: [PLANE_W / TILE, 1] }),
      tex(L, 'ford_edge_mask.ktx2', { srgb: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping }),
      tex(L, 'ford_ripple_sheet.ktx2', { srgb: true, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping })
    ]);
    this.normalMap = normal; this.rippleTex = ripple;
    const geo = new THREE.PlaneGeometry(PLANE_W, PLANE_D, 32, 16);
    const shallow = new THREE.Mesh(geo, shallowMaterial(this.g.renderer, { color, normal, rough, edge }));
    shallow.rotation.x = -Math.PI / 2; shallow.position.set(FORD.x, SHALLOW_Y, FORD.z);
    shallow.receiveShadow = true; shallow.renderOrder = 3; shallow.raycast = () => {};
    this.group.add(shallow); this.shallow = shallow;
    const foamMat = new THREE.MeshBasicMaterial({
      map: foam, color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1, toneMapped: false
    });
    const foamMesh = new THREE.Mesh(geo, foamMat);
    foamMesh.rotation.x = -Math.PI / 2; foamMesh.position.set(FORD.x, FOAM_Y, FORD.z);
    foamMesh.renderOrder = 4; foamMesh.raycast = () => {};
    this.group.add(foamMesh); this.foam = foamMesh;
    if (this.g.fog && this.g.fog.mat) {
      // UVs must sample the world fog map in the same convention as the lake fog plane (uv.y = 0 at +Z), not 0-1 over this 32x20 patch.
      const fg = geo.clone(), pos = fg.attributes.position, uv = fg.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        const wx = FORD.x + pos.getX(i), wz = FORD.z - pos.getY(i);
        uv.setXY(i, (wx + MAP / 2) / MAP, (MAP / 2 - wz) / MAP);
      }
      uv.needsUpdate = true;
      const fm = new THREE.Mesh(fg, this.g.fog.mat);
      fm.position.z = 0.02; fm.renderOrder = 5; fm.visible = this.g.fog.on; fm.raycast = () => {};
      shallow.add(fm); this.fogMesh = fm;
    }
    this._makeRipplePool();
    try { await this._loadStones(); } catch (e) { console.warn('[ford] stones unavailable', e && e.message); }
  }
  async _loadStones() {
    const loader = GLB._loader; if (!loader) return;
    const [gltf, scatter] = await Promise.all([
      loader.loadAsync(BASE + 'ford_stepping_stones.glb'),
      fetch(BASE + 'scatter.json').then(r => r.json())
    ]);
    const byName = {};
    gltf.scene.traverse(o => { if (o.isMesh && o.name) byName[o.name] = o; });
    const noRay = function () {};
    for (const inst of scatter.instances || []) {
      const src = byName[inst.mesh]; if (!src) { console.warn('[ford] missing stone mesh', inst.mesh); continue; }
      const mesh = src.clone();
      mesh.position.set(inst.x, inst.y, inst.z);
      mesh.rotation.set(0, inst.rotY, 0);
      mesh.scale.setScalar(inst.scale);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.raycast = noRay;
      mesh.userData.fordDecor = true;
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
    if (this.fogMesh && this.g.fog) this.fogMesh.visible = this.g.fog.on;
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

// 6c terrain: 4-layer height-blended splat (alien grass / dirt / rock / sand, CC0 Poly Haven scans, assets/terrain/)
// over the baked masks, triplanar rock on slopes, macro AO/variation; GLSL (WebGLRenderer, onBeforeCompile) and TSL
// (WebGPURenderer) versions of the same maths. Low quality keeps the cheaper baked-albedo material.
import { THREE } from './T.js';
import { GLB } from './glb.js';
const LAYERS = ['grass', 'dirt', 'rock', 'sand'], TILE = [0.1, 0.11, 0.085, 0.07]; // ~1 repeat per 9-14 world units

export async function loadLayers() {
  if (!GLB.ktx2Loader && GLB.ktx2Ready) await GLB.ktx2Ready; // boot may start the match before preload finishes; upgrade to splat once detectSupport has run
  const L = GLB.ktx2Loader; if (!L) throw new Error('no KTX2 loader');
  const tx = await Promise.all(LAYERS.map(n => L.loadAsync(`assets/terrain/alien_${n}_color.ktx2`)));
  for (const t of tx) { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; }
  return tx;
}

export function makeSplatMaterial(renderer, base, tx) {
  const { splat, macro } = base.map.userData;
  if (renderer.isWebGPURenderer && THREE.MeshStandardNodeMaterial) return tslSplat(base, tx, splat, macro);
  const m = new THREE.MeshStandardMaterial({ map: macro, normalMap: base.normalMap, normalScale: base.normalScale, roughness: 0.92, metalness: 0, envMapIntensity: 0.5 });
  macro.colorSpace = THREE.NoColorSpace;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { tG: { value: tx[0] }, tD: { value: tx[1] }, tR: { value: tx[2] }, tS: { value: tx[3] }, tSplat: { value: splat } });
    sh.vertexShader = 'varying vec3 vTW; varying vec3 vTN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vTW = (modelMatrix * vec4(transformed, 1.0)).xyz; vTN = normal;');
    sh.fragmentShader = 'uniform sampler2D tG, tD, tR, tS, tSplat; varying vec3 vTW; varying vec3 vTN;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      vec4 sp = texture2D(tSplat, vMapUv); vec2 w = vTW.xz;
      vec3 cg = texture2D(tG, w * ${TILE[0]}).rgb, cd = texture2D(tD, w * ${TILE[1]}).rgb, cs = texture2D(tS, w * ${TILE[3]}).rgb;
      vec3 bn = abs(normalize(vTN)); bn = pow(bn, vec3(4.0)); bn /= (bn.x + bn.y + bn.z);
      vec3 cr = texture2D(tR, vTW.zy * ${TILE[2]}).rgb * bn.x + texture2D(tR, w * ${TILE[2]}).rgb * bn.y + texture2D(tR, vTW.xy * ${TILE[2]}).rgb * bn.z;
      vec4 hgt = vec4(dot(cg, vec3(0.333)), dot(cd, vec3(0.333)), dot(cr, vec3(0.333)), dot(cs, vec3(0.333))) * 2.0;
      vec4 wt = sp + hgt * 0.5 * step(0.02, sp); float mx = max(max(wt.x, wt.y), max(wt.z, wt.w));
      wt = max(wt - (mx - 0.2), 0.0); wt /= max(1e-4, dot(wt, vec4(1.0)));
      vec3 col = cg * wt.x + cd * wt.y + cr * wt.z + cs * wt.w;
      float mac = texture2D(map, vMapUv).r * 2.0;
      diffuseColor.rgb *= col * mac;`);
  };
  m.customProgramCacheKey = () => 'splat4';
  return m;
}

function tslSplat(base, tx, splat, macro) {
  const { texture, uv, positionWorld, normalGeometry, vec3, vec4, float, max, dot, abs, pow, step } = THREE;
  macro.colorSpace = THREE.NoColorSpace;
  const m = new THREE.MeshStandardNodeMaterial({ normalMap: base.normalMap, normalScale: base.normalScale, roughness: 0.92, metalness: 0, envMapIntensity: 0.5 });
  const w = positionWorld.xz, sp = texture(splat, uv());
  const cg = texture(tx[0], w.mul(TILE[0])).rgb, cd = texture(tx[1], w.mul(TILE[1])).rgb, cs = texture(tx[3], w.mul(TILE[3])).rgb;
  let bn = pow(abs(normalGeometry), vec3(4.0)); bn = bn.div(bn.x.add(bn.y).add(bn.z));
  const cr = texture(tx[2], positionWorld.zy.mul(TILE[2])).rgb.mul(bn.x).add(texture(tx[2], w.mul(TILE[2])).rgb.mul(bn.y)).add(texture(tx[2], positionWorld.xy.mul(TILE[2])).rgb.mul(bn.z));
  const third = vec3(0.333);
  const hgt = vec4(dot(cg, third), dot(cd, third), dot(cr, third), dot(cs, third)).mul(2.0);
  let wt = sp.add(hgt.mul(0.5).mul(step(0.02, sp)));
  const mx = max(max(wt.x, wt.y), max(wt.z, wt.w));
  wt = max(wt.sub(mx.sub(0.2)), 0.0); wt = wt.div(max(1e-4, dot(wt, vec4(1.0))));
  const col = cg.mul(wt.x).add(cd.mul(wt.y)).add(cr.mul(wt.z)).add(cs.mul(wt.w));
  m.colorNode = vec4(col.mul(texture(macro, uv()).r.mul(2.0)), float(1));
  return m;
}

// placement grid: a terrain-hugging patch with nav-cell lines (1.5 units) that follows the build ghost
export class PlacementGrid {
  constructor(scene, heightAt, cell = 1.5, lim = 92) {
    this.heightAt = heightAt; this.cell = cell; this.lim = lim; const R = 15, N = 30;
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    x.strokeStyle = 'rgba(160,240,255,0.9)'; x.lineWidth = 3; x.strokeRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2 * R / cell, 2 * R / cell); t.anisotropy = 4;
    const a = document.createElement('canvas'); a.width = a.height = 64; const y = a.getContext('2d'), g = y.createRadialGradient(32, 32, 4, 32, 32, 32);
    g.addColorStop(0, '#fff'); g.addColorStop(0.6, '#888'); g.addColorStop(1, '#000'); y.fillStyle = g; y.fillRect(0, 0, 64, 64);
    this.geo = new THREE.PlaneGeometry(2 * R, 2 * R, N, N); this.geo.rotateX(-Math.PI / 2);
    // alpha falloff baked into vertex colours (works on both renderers)
    const col = new Float32Array(this.geo.attributes.position.count * 3), p = this.geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const f = Math.max(0, 1 - Math.hypot(p.getX(i), p.getZ(i)) / R); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = f * f; }
    this.geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.base = p.array.slice();
    this.mat = new THREE.MeshBasicMaterial({ map: t, vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, fog: false });
    this.mesh = new THREE.Mesh(this.geo, this.mat); this.mesh.renderOrder = 2; this.mesh.visible = false; this.mesh.frustumCulled = false; scene.add(this.mesh);
    this.R = R; this.lastK = '';
  }
  update(on, cx, cz, ok) {
    this.mesh.visible = !!on; if (!on) return;
    const c = this.cell, sx = Math.round((cx + this.lim) / c) * c - this.lim, sz = Math.round((cz + this.lim) / c) * c - this.lim; // snap to nav cells
    this.mat.color.set(ok === false ? 0xff6050 : 0x9fefff);
    const k = sx + ',' + sz; if (k === this.lastK) return; this.lastK = k;
    const p = this.geo.attributes.position, b = this.base;
    for (let i = 0; i < p.count; i++) { const x = b[i * 3] + sx, z = b[i * 3 + 2] + sz; p.setXYZ(i, x, this.heightAt(x, z) + 0.08, z); }
    p.needsUpdate = true;
    const t = this.mat.map; t.offset.set(((sx - this.R + this.lim) / c) % 1, ((sz - this.R + this.lim) / c) % 1);
  }
}

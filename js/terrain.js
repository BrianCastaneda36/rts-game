import { THREE } from './T.js';
import { groundNormal, waterNormal, barkTex, foliageTex, grassBladeTex, hash2, preloadDetailNormals } from './textures.js';
import { merge } from './geom.js';
export const MAP = 200, HALF = 100;
export const BASES = [{ x: -60, z: 60 }, { x: 60, z: -60 }, { x: 60, z: 60 }, { x: -60, z: -60 }];
export const CRATERS = [];
export const ORE_FIELDS = [{ x: -36, z: 36 }, { x: 36, z: -36 }, { x: 0, z: 0 }, { x: -55, z: -30 }, { x: 55, z: 30 }];

export function hash(i, j) { let h = (i * 374761393 + j * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
export function vnoise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function sstep(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

export function heightAt(x, z) {
  let h = 3.5 * Math.sin(x * 0.045 + 0.5) * Math.cos(z * 0.05) + 2 * Math.sin(x * 0.1 + 1.3) * Math.sin(z * 0.085 + 0.7);
  h += (vnoise(x * 0.06, z * 0.06) - 0.5) * 6 + (vnoise(x * 0.17 + 50, z * 0.17) - 0.5) * 1.5;
  const e = Math.max(Math.abs(x), Math.abs(z)); h += sstep(82, 100, e) * 14;
  let flat = 0;
  for (const b of BASES) flat = Math.max(flat, 1 - sstep(25, 36, Math.hypot(x - b.x, z - b.z)));
  for (const o of ORE_FIELDS) flat = Math.max(flat, (1 - sstep(8, 16, Math.hypot(x - o.x, z - o.z))) * 0.75);
  h = h * (1 - flat) + 1 * flat;
  for (const c of CRATERS) { const d = Math.hypot(x - c.x, z - c.z); if (d < c.r * 1.35) { const k = d / c.r; h += k < 1 ? -c.depth * (1 - k * k) : c.depth * 0.35 * Math.sin((k - 1) / 0.35 * Math.PI); } }
  const fk = fordAmt(x, z);
  if (fk > 0 && h < FORD.y) h += (FORD.y - h) * fk;
  return h;
}

// Shallow ford, 6 units wide, across the middle of the south lake (centre 20,-58). Walkable in A* (raised above WATER_Y)
// and 40 units from the nearest start, so routes do not clip the 25-unit clear apron around Construction Yards.
export const FORD = { x: 20, z: -58, halfAlong: 13, halfWide: 3, y: -1.25, ramp: 7 };
export function fordAmt(x, z) {
  const da = Math.max(0, Math.abs(x - FORD.x) - FORD.halfAlong), dw = Math.max(0, Math.abs(z - FORD.z) - FORD.halfWide);
  const d = Math.hypot(da, dw);
  if (d >= FORD.ramp) return 0;
  return 1 - sstep(0, FORD.ramp, d);
}
export function fordSlow(x, z) { return fordAmt(x, z) > 0.2 ? 0.7 : 1; }

export function colorAt(h, x, z) {
  const n = (vnoise(x * 0.3, z * 0.3) - 0.5) * 0.08;
  if (h < -1.5) return [0.72 + n, 0.66 + n, 0.46 + n];
  if (h < 4) return [0.30 + n, 0.48 + n, 0.20 + n];
  if (h < 8) return [0.46 + n, 0.39 + n, 0.26 + n];
  if (h < 12) return [0.52 + n, 0.52 + n, 0.5 + n];
  return [0.9, 0.9, 0.92];
}

export function rayGround(ray) {
  const o = ray.origin, d = ray.direction; let prev = 0;
  for (let t = 0; t < 900; t += 1) {
    if (o.y + d.y * t <= heightAt(o.x + d.x * t, o.z + d.z * t)) {
      let a = prev, b = t;
      for (let k = 0; k < 10; k++) { const m = (a + b) / 2; if (o.y + d.y * m <= heightAt(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; }
      return new THREE.Vector3(o.x + d.x * b, o.y + d.y * b, o.z + d.z * b);
    }
    prev = t;
  }
  return null;
}


const fbm = (x, z, o = 4) => { let t = 0, a = 0.5, f = 1, n = 0; for (let k = 0; k < o; k++) { t += a * vnoise(x * f + k * 17.3, z * f - k * 9.1); n += a; a *= 0.5; f *= 2; } return t / n; };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const nearBase = (x, z) => Math.min(...BASES.map(b => Math.hypot(x - b.x, z - b.z)));
const nearOre = (x, z) => Math.min(...ORE_FIELDS.map(o => Math.hypot(x - o.x, z - o.z)));

// Bake a high-resolution albedo map: grass / dirt / rock-on-slopes / sand near water, with noise breakup.
// The albedo + splat/macro masks are deterministic, so they ship pre-baked (assets/terrain/baked_*; regenerate with
// /workspace/qa/loadspeed/prebake.py after changing heightAt/bakeAlbedo/BASES/ORE_FIELDS). The JS bake (4.6 s on SwiftShader) is the fallback, or ?bake=1.
let PREBAKED = null;
export function preloadTerrainBake() {
  // Cache-only normal-map check (no network). A miss leaves the JS generator in place.
  const normals = preloadDetailNormals().catch(() => false);
  if (PREBAKED) return normals.then(() => PREBAKED);
  if (/[?&]bake=1\b/.test(location.search)) return normals.then(() => null);
  const base = 'assets/terrain/', mask = f => new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).loadAsync(base + f).then(bm => {
    const x = new THREE.Texture(bm); x.flipY = false; x.magFilter = THREE.LinearFilter; x.minFilter = THREE.LinearMipmapLinearFilter; x.generateMipmaps = true; x.needsUpdate = true; return x; });
  return Promise.all([new THREE.TextureLoader().loadAsync(base + 'baked_albedo_2048.webp?v=61'), mask('baked_splat_1024.png?v=61'), mask('baked_macro_1024.png?v=61'), normals]).then(([t, spl, mac]) => {
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.userData.splat = spl; t.userData.macro = mac; return (PREBAKED = t);
  }).catch(e => { console.warn('[terrain] pre-baked albedo unavailable, baking in JS', e && e.message); return null; });
}
export function bakeAlbedo(S = 2048) {
  const G = 512, hg = new Float32Array((G + 1) * (G + 1));
  for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) hg[j * (G + 1) + i] = heightAt(-HALF + i / G * MAP, -HALF + j / G * MAP);
  const H = (gx, gz) => { gx = Math.max(0, Math.min(G - 0.001, gx)); gz = Math.max(0, Math.min(G - 0.001, gz)); const i = gx | 0, j = gz | 0, fx = gx - i, fz = gz - j, k = j * (G + 1) + i;
    return (hg[k] * (1 - fx) + hg[k + 1] * fx) * (1 - fz) + (hg[k + G + 1] * (1 - fx) + hg[k + G + 2] * fx) * fz; };
  const c = document.createElement('canvas'); c.width = c.height = S; const ctx = c.getContext('2d'), img = ctx.createImageData(S, S), d = img.data;
  const SS = 1024, SK = S / SS, spl = new Uint8Array(SS * SS * 4), mac = new Uint8Array(SS * SS * 4); // v60: 1024 splat weights (R grass G dirt B rock A sand) + macro (AO x variation)
  const cell = MAP / G;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = -HALF + (i + 0.5) / S * MAP, z = -HALF + (j + 0.5) / S * MAP, gx = (i + 0.5) / S * G, gz = (j + 0.5) / S * G;
    const h = H(gx, gz), sx = (H(gx + 1, gz) - H(gx - 1, gz)) / (2 * cell), sz = (H(gx, gz + 1) - H(gx, gz - 1)) / (2 * cell), slope = Math.hypot(sx, sz);
    const n1 = fbm(x * 0.05, z * 0.05), n2 = fbm(x * 0.4, z * 0.4, 3), n3 = vnoise(x * 2.2, z * 2.2), px = hash(i, j);
    // v52: broad low-frequency macro biome patches (zero per-pixel speckle noise)
    const n0 = fbm(x * 0.017 + 13, z * 0.017 + 7, 3);
    let col = mix([0.18, 0.30, 0.11], [0.37, 0.40, 0.18], Math.min(1, Math.max(0, (n0 - 0.36) * 2.8)));
    col = mix(col, [0.14, 0.24, 0.09], Math.min(1, Math.max(0, (n1 - 0.52) * 2.6)));
    col = col.map(v => v * (0.90 + n2 * 0.18));
    // dirt patches + packed earth around bases and ore fields
    const dirtT = Math.min(1, Math.max(0, (fbm(x * 0.09 + 40, z * 0.09) - 0.58) * 6) + Math.max(0, 1 - Math.abs(nearBase(x, z) - 30) / 6) * 0.75 * n2 + (nearBase(x, z) < 27 ? 0.35 + 0.3 * n2 : 0));
    const dirt = [0.40 + n3 * 0.08, 0.31 + n3 * 0.06, 0.20 + n3 * 0.04];
    col = mix(col, dirt, Math.min(1, dirtT));
    const oreT = Math.max(0, 1 - nearOre(x, z) / 13) * (0.5 + n2 * 0.6);
    col = mix(col, [0.48, 0.36, 0.16], Math.min(0.85, oreT));
    // rock on slopes and highlands, layered strata
    const strata = 0.5 + 0.5 * Math.sin(h * 3.1 + n2 * 2.5);
    const rock = mix([0.36, 0.34, 0.32], [0.52, 0.5, 0.46], strata * 0.6 + n2 * 0.4).map(v => v * (0.88 + n3 * 0.14));
    const rockT = Math.min(1, Math.max(0, (slope - 0.55 + (n2 - 0.5) * 0.4) * 3.5) + Math.max(0, (h - 9 + n1 * 3) * 0.35));
    col = mix(col, rock, rockT);
    // snow caps on outer peaks
    col = mix(col, [0.88, 0.9, 0.93], Math.min(1, Math.max(0, (h - 13.5 + n2 * 2) * 0.6)) * Math.max(0, 1 - slope * 0.6));
    // v61: warm sand near water, strong wet dark sand/mud band from h=-0.85 to waterline (-2.2), zero grey rim
    const sandT = Math.min(1, Math.max(0, (-0.35 - h + (n2 - 0.5) * 1.0) * 0.9));
    col = mix(col, [0.58 + n3 * 0.05, 0.49 + n3 * 0.04, 0.33 + n3 * 0.03], sandT);
    if (h < -0.85) {
      const wetT = Math.min(1, (-0.85 - h) / 1.35);
      col = mix(col, [0.20 + n3 * 0.02, 0.16 + n3 * 0.02, 0.10 + n3 * 0.015], wetT * 0.92);
    }
    if (h < -2.2) col = mix(col, [0.10, 0.14, 0.13], Math.min(1, (-2.2 - h) * 0.7));
    // cheap baked AO from local concavity
    const lap = (H(gx + 2, gz) + H(gx - 2, gz) + H(gx, gz + 2) + H(gx, gz - 2)) / 4 - h;
    const ao = Math.max(0.58, Math.min(1.10, 1 - lap * 0.85));
    if (i % SK === 0 && j % SK === 0) { // splat sample: same masks as the baked albedo
      const q = ((SS - 1 - j / SK) * SS + i / SK) * 4, wd = Math.min(1, dirtT + Math.min(0.85, oreT)), wr = rockT, ws = Math.max(sandT, h < -1.9 ? 1 : 0);
      let wg = Math.max(0, 1 - wd), w2 = wd * (1 - wr), w3 = wr, w4 = ws; wg *= (1 - wr) * (1 - ws); const wsum = wg + w2 * (1 - ws) + w3 * (1 - ws) + w4 || 1;
      spl[q] = wg / wsum * 255; spl[q + 1] = w2 * (1 - ws) / wsum * 255; spl[q + 2] = w3 * (1 - ws) / wsum * 255; spl[q + 3] = w4 / wsum * 255;
      const wetMac = h < -0.85 ? 1 - Math.min(1, (-0.85 - h) / 1.35) * 0.48 : 1;
      const m = ao * (0.88 + n1 * 0.24) * wetMac; mac[q] = mac[q + 1] = mac[q + 2] = Math.min(255, m * 127.5); mac[q + 3] = 255;
    }
    const k = (j * S + i) * 4;
    d[k] = Math.min(255, col[0] * ao * 255); d[k + 1] = Math.min(255, col[1] * ao * 255); d[k + 2] = Math.min(255, col[2] * ao * 255); d[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  const dt = a => { const x = new THREE.DataTexture(a, SS, SS, THREE.RGBAFormat); x.magFilter = THREE.LinearFilter; x.minFilter = THREE.LinearMipmapLinearFilter; x.generateMipmaps = true; x.flipY = false; x.needsUpdate = true; return x; };
  t.userData.splat = dt(spl); t.userData.macro = dt(mac);
  return t;
}

export const FORD_KEEPOUT = [[5.22,-51.44],[5.55,-50.71],[6.3,-50.4],[32.59,-50.46],[33.24,-51.02],[34.48,-51.29],[35.26,-51.7],[36.3,-52.74],[36.71,-53.52],[37.0,-55.0],[37.0,-61.0],[36.71,-62.48],[36.3,-63.26],[35.22,-64.33],[33.83,-64.91],[32.54,-65.0],[32.19,-65.4],[31.69,-65.59],[6.78,-65.54],[6.1,-64.89],[4.82,-64.35],[4.17,-63.83],[3.33,-62.58],[3.07,-61.73],[3.08,-54.22],[3.7,-52.74],[4.21,-52.14]]; // world XZ, from ford_kit/ford_keepout.json
function canPlant(x, z, minB = 40, minO = 15) {
  if (Math.abs(x) > 97 || Math.abs(z) > 97) return false;
  if (nearBase(x, z) < minB || nearOre(x, z) < minO) return false;
  return heightAt(x, z) > -1.4;
}
function slopeAt(x, z) { return Math.hypot(heightAt(x + 0.5, z) - heightAt(x - 0.5, z), heightAt(x, z + 0.5) - heightAt(x, z - 0.5)); }

export class Terrain {
  constructor(scene, renderer = null) {
    const seg = 160;
    const geo = new THREE.PlaneGeometry(MAP, MAP, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    const gn = groundNormal();
    this.bakedMat = new THREE.MeshStandardMaterial({ map: PREBAKED || bakeAlbedo(), normalMap: gn, normalScale: new THREE.Vector2(0.42, 0.42), roughness: 0.86, metalness: 0.04, envMapIntensity: 0.68 });
    this.mesh = new THREE.Mesh(geo, this.bakedMat);
    this.mesh.receiveShadow = true;
    scene.add(this.mesh);
    // v48: async upgrade terrain with seamless 1024 Sobel normal & roughness PBR maps
    const tl = new THREE.TextureLoader();
    tl.load('assets/env/terrain_normal_1024.webp?v=55', tn => {
      tn.wrapS = tn.wrapT = THREE.RepeatWrapping; tn.repeat.set(6, 6); tn.anisotropy = 8;
      if (this.bakedMat) { this.bakedMat.normalMap = tn; this.bakedMat.normalScale.set(0.38, 0.38); this.bakedMat.needsUpdate = true; }
      if (this.splatMat && !this.splatMat.userData.v62PbrSplat) { this.splatMat.normalMap = tn; this.splatMat.normalScale.set(0.38, 0.38); this.splatMat.needsUpdate = true; }
      if (this.mesh && this.mesh.material && !this.mesh.material.userData.v62PbrSplat) { this.mesh.material.normalMap = tn; if (this.mesh.material.normalScale) this.mesh.material.normalScale.set(0.38, 0.38); this.mesh.material.needsUpdate = true; }
    }, undefined, () => {});
    tl.load('assets/env/terrain_roughness_1024.webp?v=55', tr => {
      tr.wrapS = tr.wrapT = THREE.RepeatWrapping; tr.repeat.set(6, 6); tr.anisotropy = 8;
      if (this.bakedMat) { this.bakedMat.roughnessMap = tr; this.bakedMat.needsUpdate = true; }
      if (this.splatMat && !this.splatMat.userData.v62PbrSplat) { this.splatMat.roughnessMap = tr; this.splatMat.needsUpdate = true; }
      if (this.mesh && this.mesh.material && !this.mesh.material.userData.v62PbrSplat) { this.mesh.material.roughnessMap = tr; this.mesh.material.needsUpdate = true; }
    }, undefined, () => {});
    // v48: async sculpted ground PBR props (base supply crates, glowing crystal rocks, hero alien pines)
    this.v48Props = new THREE.Group();
    scene.add(this.v48Props);
    import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => {
      const loader = new GLTFLoader();
      const buildMergedParts = (src, splitFn) => {
        src.updateMatrixWorld(true);
        const groups = new Map();
        src.traverse(m => {
          if (!m.isMesh || !m.geometry) return;
          const geo = m.geometry.clone(); geo.applyMatrix4(m.matrixWorld);
          const tag = splitFn(m);
          if (!groups.has(tag)) groups.set(tag, { geos: [], mat: m.material ? m.material.clone() : null });
          groups.get(tag).geos.push(geo);
        });
        const out = [];
        for (const [tag, g] of groups) out.push({ tag, geo: merge(g.geos), mat: g.mat });
        return out;
      };
      loader.loadAsync('assets/props/tactical_supply_props.glb?v=54').then(g => {
        const parts = buildMergedParts(g.scene, m => (m.material && m.material.name) || 'crate');
        const mats = [];
        const d = new THREE.Object3D();
        for (const b of BASES) {
          for (const [ox, oz, rot] of [[16, 12, 0.4], [-15, 14, 1.9], [16, -13, -0.8]]) {
            const x = b.x + ox, z = b.z + oz;
            d.position.set(x, heightAt(x, z), z); d.rotation.set(0, rot, 0); d.scale.setScalar(1.05); d.updateMatrix();
            mats.push(d.matrix.clone());
          }
        }
        for (const part of parts) {
          const im = new THREE.InstancedMesh(part.geo, part.mat || new THREE.MeshStandardMaterial({ color: 0x5c6268, roughness: 0.78 }), mats.length);
          for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
          im.instanceMatrix.needsUpdate = true;
          im.castShadow = true; im.receiveShadow = true;
          this.v48Props.add(im);
        }
      }).catch(() => {});

      loader.loadAsync('assets/props/alien_broadleaf_tree.glb?v=55').then(g => {
        const parts = buildMergedParts(g.scene, m => /trunk|bark|stem/i.test((m.name || '') + ' ' + ((m.material && m.material.name) || '')) ? 'trunk' : 'fol');
        for (const part of parts) {
          const isFol = part.tag === 'fol';
          const mat = part.mat || new THREE.MeshStandardMaterial({ color: isFol ? 0x26442c : 0x4b3b2c, roughness: 0.9 });
          mat.roughness = isFol ? 0.92 : 0.90; mat.metalness = 0.0;
          if (mat.emissive) mat.emissiveIntensity = 0;
          if (isFol) { mat.envMapIntensity = 0.36; if (mat.color) mat.color.multiplyScalar(0.80); }
          part.mat = mat; part.isFoliage = isFol;
        }
        if (parts.length && this._broadMatrices && this._broadMatrices.length) {
          const n = this._broadMatrices.length;
          const vis = this._broadFallback ? this._broadFallback.every(im => im.visible) : true;
          for (const part of parts) {
            const im = new THREE.InstancedMesh(part.geo, part.mat, n);
            const cTmp = new THREE.Color();
            for (let i = 0; i < n; i++) {
              im.setMatrixAt(i, this._broadMatrices[i]);
              if (part.isFoliage) {
                cTmp.setHSL(0.30 + hash2(i, 6, 4) * 0.05, 0.38 + hash2(i, 7, 4) * 0.12, 0.28 + hash2(i, 8, 4) * 0.10);
                im.setColorAt(i, cTmp);
              }
            }
            im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
            im.castShadow = true; im.receiveShadow = true; im.visible = vis;
            scene.add(im); (this.instanced = this.instanced || []).push(im);
          }
          if (this._broadFallback) {
            for (const old of this._broadFallback) {
              old.visible = false; scene.remove(old);
              if (this.instanced) { const idx = this.instanced.indexOf(old); if (idx >= 0) this.instanced.splice(idx, 1); }
            }
          }
        }
      }).catch(() => {});
      Promise.all(['alien_crystal_rock', 'scan_rock_02', 'scan_rock_04'].map((name, i) =>
        loader.loadAsync(`assets/props/${name}.glb?v=62`).catch(e => { if (i === 0) throw e; return null; })
      )).then(gs => {
        if (!this._rockMatrices || !this._rockMatrices.length) return;
        // v62: scanned 1 m rocks; evenly thin the scatter to stay below 300k triangles.
        const all = this._rockMatrices;
        const count = Math.min(126, all.length);
        const kept = Array.from({ length: count }, (_, i) => {
          const m = all[Math.floor(i * all.length / count)].clone();
          return m.scale(new THREE.Vector3(2.8, 2.8, 2.8));
        });
        const models = [];
        for (const g of gs) {
          if (!g) continue;
          const parts = buildMergedParts(g.scene, m => /crystal|amber|gold|shard|emiss/i.test((m.name || '') + ' ' + ((m.material && m.material.name) || '')) ? 'crystal' : 'rock');
          for (const part of parts) {
            const isCry = part.tag === 'crystal';
            const mat = part.mat || new THREE.MeshStandardMaterial({ color: isCry ? 0xd99b2a : 0x35393f, roughness: isCry ? 0.3 : 0.92 });
            if (!isCry) { mat.roughness = Math.max(mat.roughness || 0.85, 0.90); mat.metalness = Math.min(mat.metalness || 0.1, 0.12); if (mat.color) mat.color.multiplyScalar(0.9); }
            part.mat = mat;
          }
          if (parts.length) models.push(parts);
        }
        if (!models.length) return;
        const vis = this._rockFallback ? this._rockFallback.every(im => im.visible) : true;
        models.forEach((parts, v) => {
          const mats = kept.filter((_, i) => i % models.length === v);
          if (!mats.length) return;
          for (const part of parts) {
            const im = new THREE.InstancedMesh(part.geo, part.mat, mats.length);
            im.name = 'v62_scanned_rock';
            for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
            im.instanceMatrix.needsUpdate = true;
            im.castShadow = true; im.receiveShadow = true; im.visible = vis;
            scene.add(im); (this.instanced = this.instanced || []).push(im);
          }
        });
        if (this._rockFallback) {
          for (const old of this._rockFallback) {
            old.visible = false; scene.remove(old);
            if (this.instanced) { const idx = this.instanced.indexOf(old); if (idx >= 0) this.instanced.splice(idx, 1); }
          }
        }
      }).catch(() => {});
      loader.loadAsync('assets/props/prop_ore_crystal.glb?v=53').then(g => {
        const parts = buildMergedParts(g.scene, m => (m.material && m.material.name) || 'ore');
        for (const part of parts) if (!part.mat) part.mat = new THREE.MeshStandardMaterial({ color: 0xffc844, roughness: 0.25, metalness: 0.35 });
        if (parts.length && this._oreMatrices && this._oreMatrices.length) {
          const n = this._oreMatrices.length;
          for (const part of parts) {
            const im = new THREE.InstancedMesh(part.geo, part.mat, n);
            for (let i = 0; i < n; i++) im.setMatrixAt(i, this._oreMatrices[i]);
            im.instanceMatrix.needsUpdate = true; im.castShadow = true; im.receiveShadow = true;
            scene.add(im); (this.instanced = this.instanced || []).push(im);
          }
          if (this._oreFallback) {
            for (const old of this._oreFallback) {
              old.visible = false; scene.remove(old);
              if (this.instanced) { const idx = this.instanced.indexOf(old); if (idx >= 0) this.instanced.splice(idx, 1); }
            }
          }
        }
      }).catch(() => {});
      Promise.reject('replaced_by_v52_ore').then(g => {
        const src = g.scene;
        for (const o of ORE_FIELDS) {
          for (let k = 0; k < 4; k++) {
            const a = (k / 4) * Math.PI * 2 + 0.35;
            const x = o.x + Math.cos(a) * 6.5, z = o.z + Math.sin(a) * 6.5;
            const c = src.clone(true);
            c.position.set(x, heightAt(x, z) - 0.1, z);
            c.rotation.y = a * 1.7;
            c.scale.setScalar(1.15 + (k % 2) * 0.35);
            c.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
            this.v48Props.add(c);
          }
        }
      }).catch(() => {});
      loader.loadAsync('assets/props/alien_pine_tree.glb?v=54').then(g => {
        const parts = buildMergedParts(g.scene, m => /trunk|bark|stem/i.test((m.name || '') + ' ' + ((m.material && m.material.name) || '')) ? 'trunk' : 'fol');
        for (const part of parts) {
          const isFol = part.tag === 'fol';
          const mat = part.mat || new THREE.MeshStandardMaterial({ color: isFol ? 0x2a4d32 : 0x453528, roughness: 0.88 });
          mat.roughness = isFol ? 0.92 : 0.88; mat.metalness = 0.0;
          if (mat.emissive) mat.emissiveIntensity = 0;
          if (isFol && mat.color) { mat.envMapIntensity = 0.36; mat.color.multiplyScalar(0.82); }
          part.mat = mat; part.isFoliage = isFol;
        }
        // v56: fold hero base-perimeter pines (filtered off lake & ore fields!) into the SAME 2 merged InstancedMeshes (65+1560 draws -> 2 draws!)
        const allMats = [];
        if (this._pineMatrices) {
          for (let i = 0; i < this._pineMatrices.length; i++) {
            const pm = this._pineMatrices[i].clone(); pm.scale(new THREE.Vector3(1.18, 1.05, 1.18));
            allMats.push(pm);
          }
        }
        const hq = new THREE.Quaternion(), he = new THREE.Euler(), hs = new THREE.Vector3(), hp = new THREE.Vector3();
        for (const b of BASES) {
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2 + 0.2;
            const dist = 30 + (k % 3) * 5;
            const x = b.x + Math.cos(a) * dist, z = b.z + Math.sin(a) * dist;
            if (Math.abs(x) > 92 || Math.abs(z) > 92 || heightAt(x, z) < 0.8 || nearOre(x, z) < 16) continue;
            const sc = 1.15 + (k % 3) * 0.22;
            hp.set(x, heightAt(x, z) - 0.15, z); he.set(0, k * 1.1, 0); hq.setFromEuler(he); hs.set(sc, sc, sc);
            allMats.push(new THREE.Matrix4().compose(hp, hq, hs));
          }
        }
        this._pineGlbMeshes = [];
        const hiddenPines = (this._hiddenTrees && this._hiddenTrees.pine) || new Set();
        const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
        if (parts.length && allMats.length) {
          const n = allMats.length;
          const vis = this._pineFallback ? this._pineFallback.every(im => im.visible) : true;
          for (const part of parts) {
            const im = new THREE.InstancedMesh(part.geo, part.mat, n);
            const cTmp = new THREE.Color();
            for (let i = 0; i < n; i++) {
              im.setMatrixAt(i, hiddenPines.has(i) ? zeroMat : allMats[i]);
              if (part.isFoliage) {
                cTmp.setHSL(0.33 + hash2(i, 6, 3) * 0.04, 0.34 + hash2(i, 7, 3) * 0.10, 0.26 + hash2(i, 8, 3) * 0.10);
                im.setColorAt(i, cTmp);
              }
            }
            im.instanceMatrix.needsUpdate = true;
            if (im.instanceColor) im.instanceColor.needsUpdate = true;
            im.castShadow = true; im.receiveShadow = true; im.visible = vis;
            scene.add(im);
            this._pineGlbMeshes.push(im);
            (this.instanced = this.instanced || []).push(im);
          }
          if (this._pineFallback) {
            for (const old of this._pineFallback) {
              old.visible = false; scene.remove(old);
              if (this.instanced) { const idx = this.instanced.indexOf(old); if (idx >= 0) this.instanced.splice(idx, 1); }
            }
          }
        }
      }).catch(() => {});
    }).catch(() => {});
    // skirt / outer ground so the map edge never shows sky
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(MAP * 6, MAP * 6), new THREE.MeshStandardMaterial({ color: 0x5c6650, roughness: 1 }));
    outer.rotation.x = -Math.PI / 2; outer.position.y = 6; outer.renderOrder = -1;
    const ring = new THREE.RingGeometry(MAP * 0.72, MAP * 3, 64, 1); ring.rotateX(-Math.PI / 2);
    outer.geometry = ring; outer.rotation.x = 0; scene.add(outer); this.outer = outer;
    // v60: 1024x1024 depth-graded lake water + 0-to-1 shore mask (depth < 0.6m) + scrolling RGBA shore_foam_512.webp
    const wn = waterNormal();
    const { wMap, shoreMaskTex } = (() => {
      const S = 1024, MS = 512, W = MAP * 1.44, HW = W * 0.5;
      const c = document.createElement('canvas'); c.width = c.height = S;
      const ctx = c.getContext('2d'), img = ctx.createImageData(S, S), d = img.data;
      const md = new Uint8Array(MS * MS * 4);
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const wx = -HW + (i + 0.5) / S * W, wz = -HW + (j + 0.5) / S * W;
        const h = heightAt(wx, wz), rawDepth = -2.2 - h, depth = Math.max(0, rawDepth);
        const n1 = fbm(wx * 0.14 + 3.1, wz * 0.14 - 2.7, 3);
        const tShallow = Math.exp(-depth * 0.32);
        const r = 0.03 + tShallow * 0.17 + n1 * 0.03;
        const g = 0.19 + tShallow * 0.50 + n1 * 0.05;
        const b = 0.34 + tShallow * 0.44 + n1 * 0.05;
        const k = (j * S + i) * 4;
        d[k] = Math.min(255, r * 255); d[k + 1] = Math.min(255, g * 255); d[k + 2] = Math.min(255, b * 255); d[k + 3] = 255;
        if ((i & 1) === 0 && (j & 1) === 0) {
          // v62: narrow waterline foam ribbon (crisp thin foam right at the dark wet sand edge, < 0.42m depth)
          const sMask = (rawDepth > -0.04 && rawDepth < 0.42)
            ? Math.min(1, (rawDepth + 0.04) / 0.08) * Math.pow(Math.max(0, 1 - Math.max(0, rawDepth) / 0.42), 1.45)
            : 0;
          const mk = ((MS - 1 - (j >> 1)) * MS + (i >> 1)) * 4;
          const mv = Math.round(sMask * 255);
          md[mk] = md[mk + 1] = md[mk + 2] = mv; md[mk + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      const sm = new THREE.DataTexture(md, MS, MS, THREE.RGBAFormat);
      sm.flipY = false; sm.magFilter = THREE.LinearFilter; sm.minFilter = THREE.LinearMipmapLinearFilter; sm.generateMipmaps = true; sm.needsUpdate = true;
      return { wMap: t, shoreMaskTex: sm };
    })();
    const foamTex = new THREE.TextureLoader().load('assets/env/shore_foam_512.webp?v=60', t => { t.needsUpdate = true; });
    foamTex.wrapS = foamTex.wrapT = THREE.RepeatWrapping; foamTex.colorSpace = THREE.SRGBColorSpace; foamTex.anisotropy = 8;
    if (renderer && renderer.isWebGPURenderer && THREE.MeshStandardNodeMaterial) {
      const { texture, uv, positionWorld, vec3, uniform, mix } = THREE;
      const uFoamOff = uniform(new THREE.Vector2(0, 0));
      const m = new THREE.MeshStandardNodeMaterial({
        color: 0xffffff, roughness: 0.16, metalness: 0.12, transparent: true, opacity: 0.93,
        normalMap: wn, normalScale: new THREE.Vector2(0.36, 0.36), envMapIntensity: 1.25
      });
      const baseWater = texture(wMap, uv()).rgb;
      const sMask = texture(shoreMaskTex, uv()).r;
      const fAlpha = texture(foamTex, positionWorld.xz.mul(0.15).add(uFoamOff)).a;
      const foamAmt = fAlpha.max(0.0001).pow(0.80).mul(sMask).mul(0.95).clamp(0, 1);
      m.colorNode = mix(baseWater, vec3(0.95, 0.98, 1.0), foamAmt);
      this.waterMat = m; this._waterFoamOff = uFoamOff;
    } else {
      const uFoamOff = { value: new THREE.Vector2(0, 0) };
      const m = new THREE.MeshStandardMaterial({
        map: wMap, color: 0xffffff, roughness: 0.16, metalness: 0.12, transparent: true, opacity: 0.93,
        normalMap: wn, normalScale: new THREE.Vector2(0.36, 0.36), envMapIntensity: 1.25
      });
      m.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, { uFoamTex: { value: foamTex }, uShoreMask: { value: shoreMaskTex }, uFoamOff });
        sh.vertexShader = 'varying vec3 vWaterW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWaterW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        sh.fragmentShader = 'uniform sampler2D uFoamTex, uShoreMask; uniform vec2 uFoamOff; varying vec3 vWaterW;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
          #include <map_fragment>
          float sMask = texture2D(uShoreMask, vMapUv).r;
          float fAlpha = texture2D(uFoamTex, vWaterW.xz * 0.15 + uFoamOff).a;
          float foamAmt = clamp(pow(max(fAlpha, 0.0001), 0.80) * sMask * 0.95, 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.98, 1.0), foamAmt);`);
      };
      m.customProgramCacheKey = () => 'water_foam_v60';
      this.waterMat = m; this._waterFoamOff = uFoamOff;
    }
    const water = new THREE.Mesh(new THREE.PlaneGeometry(MAP * 1.44, MAP * 1.44), this.waterMat);
    water.rotation.x = -Math.PI / 2; water.position.y = -2.2; water.receiveShadow = true; scene.add(water); this.water = water;
    this.scatter(scene);
  }
  scatter(scene) {
    // ford keep-out (Game Designer kit ford_keepout.json): the wet strip + both entrances stay clear of trees, rocks, bushes and grass.
    // Applied AFTER generation by zero-scaling the instance, so the RNG sequence and every other object's index-hashed look are unchanged.
    const inKeep = (x, z) => { let c = false; for (let i = 0, j = FORD_KEEPOUT.length - 1; i < FORD_KEEPOUT.length; j = i++) { const [xi, zi] = FORD_KEEPOUT[i], [xj, zj] = FORD_KEEPOUT[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
    const zero = new THREE.Matrix4().makeScale(0, 0, 0); this.keepoutRemoved = {};
    let seed = 1;
    const rnd = () => hash2(seed++, 7, 1234);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color();
    const place = (n, minB, minO, accept) => { const out = []; let tries = 0; while (out.length < n && tries++ < n * 30) { const x = (rnd() - 0.5) * MAP, z = (rnd() - 0.5) * MAP; if (canPlant(x, z, minB, minO) && accept(x, z)) out.push([x, z]); } return out; };
    const inst = (geom, material, pts, fn, shadow = true, tag = null) => {
      const im = new THREE.InstancedMesh(geom, material, pts.length);
      let cut = 0; pts.forEach(([x, z], i) => { fn(x, z, i); m4.compose(p, q, s); if (inKeep(x, z)) { im.setMatrixAt(i, zero); cut++; } else im.setMatrixAt(i, m4); if (im.instanceColor !== undefined) im.setColorAt(i, col); });
      if (tag) this.keepoutRemoved[tag] = cut;
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = shadow; im.receiveShadow = true; scene.add(im); (this.instanced = this.instanced || []).push(im); return im;
    };
    const bark = new THREE.MeshStandardMaterial({ map: barkTex(), roughness: 0.95 });
    const fol = new THREE.MeshStandardMaterial({ map: foliageTex(), color: 0x4b6e49, emissive: 0x000000, emissiveIntensity: 0, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.42, flatShading: true });
    // v51 conifers: irregular clustered multi-bough crown (zero stacked cones)
    const pine = merge([
      [0.0, 2.2, 0.0, 1.18, 0.78], [0.58, 1.95, 0.35, 0.86, 0.68], [-0.54, 2.05, 0.38, 0.84, 0.70],
      [0.18, 2.10, -0.58, 0.88, 0.72], [-0.46, 2.65, -0.26, 0.78, 0.76], [0.42, 2.85, 0.22, 0.74, 0.80],
      [-0.12, 3.35, 0.15, 0.68, 0.88], [0.16, 3.85, -0.10, 0.52, 0.96], [0.0, 4.30, 0.0, 0.34, 1.05]
    ].map(([bx, by, bz, br, sy], k) => { const g = new THREE.IcosahedronGeometry(br, 1); g.scale(1.08, sy, 1.02); jitter(g, 0.18, k + 19); g.translate(bx, by, bz); return g; }));
    const trunk = new THREE.CylinderGeometry(0.12, 0.2, 1.6, 6); trunk.translate(0, 0.8, 0);
    const broad = (() => { const g = merge([[0, 2.4, 0, 1.25], [0.6, 2.1, 0.3, 0.9], [-0.5, 2.2, -0.4, 0.95], [0.1, 3.0, -0.1, 0.85]].map(([x, y, z, r], k) => { const b = new THREE.IcosahedronGeometry(r, 1); jitter(b, 0.18, k + 5); b.translate(x, y, z); return b; })); return g; })();
    const forest = (x, z) => fbm(x * 0.03 + 7, z * 0.03) > 0.47 || Math.max(Math.abs(x), Math.abs(z)) > 80;
    const pinePts = place(240, 40, 15, (x, z) => forest(x, z) && heightAt(x, z) > 0.6 && slopeAt(x, z) < 1.6);
    const broadPts = place(130, 40, 15, (x, z) => forest(x, z) && heightAt(x, z) > 0.6 && heightAt(x, z) < 8);
    const sc = [];
    const treeFn = (pts, sMin, sVar) => (x, z, i) => { const k = sMin + hash2(i, 1, pts.length) * sVar; sc[i] = k; p.set(x, heightAt(x, z) - 0.1, z); e.set((hash2(i, 2, 3) - 0.5) * 0.08, hash2(i, 3, 3) * 6.28, (hash2(i, 4, 3) - 0.5) * 0.08); q.setFromEuler(e); s.set(k, k * (0.9 + hash2(i, 5, 3) * 0.3), k); col.setHSL(0.30 + hash2(i, 6, 3) * 0.05, 0.28 + hash2(i, 7, 3) * 0.12, 0.20 + hash2(i, 8, 3) * 0.09); };
    const pineTrIm = inst(trunk, bark, pinePts, treeFn(pinePts, 0.88, 0.65));
    const pineFoIm = inst(pine, fol, pinePts, treeFn(pinePts, 0.88, 0.65), true, 'pine');
    this._pineFallback = [pineTrIm, pineFoIm];
    this._pineMatrices = pinePts.map(([x, z], i) => {
      const mat = new THREE.Matrix4();
      pineFoIm.getMatrixAt(i, mat);
      return mat;
    });
    const bt = trunk.clone(); bt.scale(1.3, 1.25, 1.3);
    const broadTrIm = inst(bt, bark, broadPts, treeFn(broadPts, 0.7, 0.5));
    const broadFoIm = inst(broad, fol, broadPts, treeFn(broadPts, 0.7, 0.5), true, 'broad');
    this._broadFallback = [broadTrIm, broadFoIm];
    this._broadMatrices = broadPts.map(([x, z], i) => { const mat = new THREE.Matrix4(); broadFoIm.getMatrixAt(i, mat); return mat; });
    this._hiddenTrees = { pine: new Set(), broad: new Set() };
    this._treePoints = {
      pine: pinePts.map(([x, z], idx) => ({ x, z, idx, kind: 'pine' })).filter(t => !inKeep(t.x, t.z)),
      broad: broadPts.map(([x, z], idx) => ({ x, z, idx, kind: 'broad' })).filter(t => !inKeep(t.x, t.z)),
    };
    // rocks / boulders (dark volcanic basalt fallback + replaced by merged alien_crystal_rock.glb)
    const rockG = new THREE.DodecahedronGeometry(1, 1); jitter(rockG, 0.25, 77); rockG.scale(1, 0.62, 1);
    const rockM = new THREE.MeshStandardMaterial({ color: 0x3b4047, roughness: 0.92, metalness: 0.08, flatShading: true, normalMap: groundNormal(), normalScale: new THREE.Vector2(1.5, 1.5) });
    const rockPts = place(260, 34, 12, (x, z) => slopeAt(x, z) > 0.35 || hash2(x * 10 | 0, z * 10 | 0, 5) > 0.75);
    const rockIm = inst(rockG, rockM, rockPts, (x, z, i) => { const k = 0.28 + hash2(i, 1, 9) ** 3 * 1.45; p.set(x, heightAt(x, z) - k * 0.15, z); e.set(0, hash2(i, 3, 9) * 6.28, 0); q.setFromEuler(e); s.set(k * (0.8 + hash2(i, 5, 9) * 0.5), k, k * (0.8 + hash2(i, 6, 9) * 0.5)); col.setHSL(0.60, 0.06, 0.22 + hash2(i, 8, 9) * 0.10); }, true, 'rock');
    this._rockFallback = [rockIm];
    this._rockMatrices = rockPts.map(([x, z], i) => { const mat = new THREE.Matrix4(); rockIm.getMatrixAt(i, mat); return mat; });
    // bushes
    const bushG = new THREE.IcosahedronGeometry(0.6, 1); jitter(bushG, 0.15, 33); bushG.scale(1, 0.7, 1);
    const bushPts = place(220, 32, 11, () => true);
    this._coverPts = pinePts.concat(broadPts);
    inst(bushG, fol, bushPts, (x, z, i) => { const k = 0.75 + hash2(i, 1, 13) * 0.9; p.set(x, heightAt(x, z) + 0.15 * k, z); q.identity(); s.set(k, k, k); col.setHSL(0.22 + hash2(i, 2, 13) * 0.1, 0.4, 0.26 + hash2(i, 3, 13) * 0.1); }, true, 'bush');
    // grass tufts (alpha-tested crossed quads; no shadows for speed)
    const blade = new THREE.PlaneGeometry(1.1, 0.75); blade.translate(0, 0.37, 0);
    const b2 = blade.clone(); b2.rotateY(Math.PI / 2); const b3 = blade.clone(); b3.rotateY(Math.PI / 4);
    const tuft = merge([blade, b2, b3]);
    const grassM = new THREE.MeshStandardMaterial({ map: grassBladeTex(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 });
    // v48: glowing mineral crystal veins & subtle ambient ore ground sheen around ORE_FIELDS
    const veinGeo = new THREE.OctahedronGeometry(0.45, 0);
    const veinMat = new THREE.MeshStandardMaterial({ color: 0xffd25a, emissive: 0xff9d1c, emissiveIntensity: 1.45, roughness: 0.2, metalness: 0.35, flatShading: true });
    const veinPts = [];
    for (const o of ORE_FIELDS) {
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2 + hash2(k, o.x, 71) * 0.6;
        const dist = 2.4 + hash2(k, o.z, 91) * 7.8;
        veinPts.push([o.x + Math.cos(a) * dist, o.z + Math.sin(a) * dist]);
      }
    }
    const oreVeinIm = inst(veinGeo, veinMat, veinPts, (x, z, i) => {
      const sc = 0.55 + hash2(i, 3, 51) * 1.15;
      p.set(x, heightAt(x, z) + sc * 0.22, z);
      e.set((hash2(i, 1, 51) - 0.5) * 0.6, hash2(i, 2, 51) * 6.28, (hash2(i, 4, 51) - 0.5) * 0.6);
      q.setFromEuler(e); s.set(sc * 0.7, sc * 1.5, sc * 0.7);
      col.setHex(i % 4 === 0 ? 0x5be8ff : 0xffcb47);
    }, false, 'oreVeins');
    this._oreFallback = [oreVeinIm];
    this._oreMatrices = veinPts.map(([x, z], i) => {
      const mat = new THREE.Matrix4(), sc = 0.7 + hash2(i, 3, 51) * 0.85;
      mat.compose(new THREE.Vector3(x, heightAt(x, z) - 0.08, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, hash2(i, 2, 51) * 6.28, 0)), new THREE.Vector3(sc, sc, sc));
      return mat;
    });
    const gPts = place(550, 6, 7, (x, z) => { const h = heightAt(x, z); return h > -0.4 && h < 8 && slopeAt(x, z) < 0.6 && nearBase(x, z) > 27; });
    this.grass = inst(tuft, grassM, gPts, (x, z, i) => { const k = 0.75 + hash2(i, 1, 17) * 0.95; p.set(x, heightAt(x, z) - 0.05, z); e.set(0, hash2(i, 2, 17) * 6.28, 0); q.setFromEuler(e); s.set(k, k * (0.7 + hash2(i, 3, 17) * 0.7), k); col.setHSL(0.33 + hash2(i, 4, 17) * 0.05, 0.26, 0.22 + hash2(i, 5, 17) * 0.08); }, false, 'grass'); // teal-mint to sit on the alien grass layer
  }
  addCrater(x, z, r, depth) {
    CRATERS.push({ x, z, r, depth });
    const pos = this.mesh.geometry.attributes.position, R = r * 1.4;
    for (let i = 0; i < pos.count; i++) { const px = pos.getX(i), pz = pos.getZ(i); if (Math.abs(px - x) < R && Math.abs(pz - z) < R) pos.setY(i, heightAt(px, pz)); }
    pos.needsUpdate = true; this.mesh.geometry.computeVertexNormals();
    // remove vegetation inside the crater
    const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const im of this.instanced) { let ch = false; for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, m4); v.setFromMatrixPosition(m4); if (Math.hypot(v.x - x, v.z - z) < R) { im.setMatrixAt(i, zero); ch = true; } } if (ch) im.instanceMatrix.needsUpdate = true; }
  }
  update(dt, t, cam) {
    const n = this.waterMat.normalMap; if (n) { n.offset.x = t * 0.012; n.offset.y = t * 0.007; }
    if (this._waterFoamOff) this._waterFoamOff.value.set(t * 0.016, t * 0.010);
    if (this.grass && cam) {
      if (!this.mesh || !this.mesh.visible) { this.grass.visible = false; }
      else {
        this.grass.visible = true;
        this.grass.position.y = cam.position.y < 24 ? 0 : -400;
      }
    }
  }
  hideTree(kind, idx) {
    if (!this._hiddenTrees) this._hiddenTrees = { pine: new Set(), broad: new Set() };
    const set = this._hiddenTrees[kind];
    if (set) set.add(idx);
    const z = new THREE.Matrix4().makeScale(0, 0, 0);
    const list = kind === 'pine'
      ? [...(this._pineFallback || []), ...(this._pineGlbMeshes || [])]
      : [...(this._broadFallback || [])];
    for (const im of list) {
      if (im && idx >= 0 && idx < im.count) {
        im.setMatrixAt(idx, z);
        im.instanceMatrix.needsUpdate = true;
      }
    }
  }
}
function jitter(g, amt, seed) {
  const p = g.attributes.position, map = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!map.has(key)) map.set(key, [(hash2(i, 1, seed) - 0.5) * amt * 2, (hash2(i, 2, seed) - 0.5) * amt * 2, (hash2(i, 3, seed) - 0.5) * amt * 2]);
    const o = map.get(key); p.setXYZ(i, p.getX(i) + o[0], p.getY(i) + o[1], p.getZ(i) + o[2]);
  }
  g.computeVertexNormals();
}

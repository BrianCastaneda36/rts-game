// Particle effects: fire/smoke billboards, debris, tracers, scorch decals. Pooled + shared geometry.
import { THREE } from './T.js';
import { flareTex, scorchTex } from './textures.js';
import { heightAt } from './terrain.js';

function shockRingTex() {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 34, 64, 64, 63);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.60, 'rgba(255,235,190,0)');
  g.addColorStop(0.72, 'rgba(255,190,95,0.30)');
  g.addColorStop(0.82, 'rgba(255,255,255,1)');
  g.addColorStop(0.89, 'rgba(255,170,70,0.75)');
  g.addColorStop(0.95, 'rgba(255,140,40,0.15)');
  g.addColorStop(1, 'rgba(255,140,40,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// v58 Loop 11: cauliflower smoke — overlapping lobes with per-lobe internal shading (lit crown, darker underside)
function billowTex() {
  const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  let seed = 1337; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const lobes = [[64, 64, 34]];
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2 + rnd() * 0.5, d = 20 + rnd() * 12; lobes.push([64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 15 + rnd() * 10]); }
  for (let i = 0; i < 6; i++) { const a = rnd() * 6.28, d = rnd() * 16; lobes.push([64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 12 + rnd() * 8]); }
  for (const [cx, cy, r] of lobes) {
    // body: brighter toward the upper-left (sun side), darker lower-right
    const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.05, cx, cy, r);
    g.addColorStop(0, 'rgba(255,255,255,0.62)');
    g.addColorStop(0.45, 'rgba(205,205,205,0.5)');
    g.addColorStop(0.72, 'rgba(90,90,90,0.42)');
    g.addColorStop(1, 'rgba(50,50,50,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }
  // feather the outer edge so neighbouring billows blend
  ctx.globalCompositeOperation = 'destination-in';
  const m = ctx.createRadialGradient(64, 64, 30, 64, 64, 63);
  m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = m; ctx.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
// v58 Loop 11: turbulent fireball — hot core, ragged flame tongues, no star rays; colour comes from the particle tint
function fireTex() {
  const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  let seed = 4242; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const blobs = [[64, 64, 40]];
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2 + rnd() * 0.4, d = 18 + rnd() * 16; blobs.push([64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 12 + rnd() * 12]); }
  for (const [cx, cy, r] of blobs) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.34)');
    g.addColorStop(0.85, 'rgba(255,255,255,0.1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }
  const core = ctx.createRadialGradient(64, 64, 0, 64, 64, 30);
  core.addColorStop(0, 'rgba(255,255,255,0.95)'); core.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = core; ctx.fillRect(0, 0, S, S);
  ctx.globalCompositeOperation = 'destination-in';
  const m = ctx.createRadialGradient(64, 64, 34, 64, 64, 63);
  m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = m; ctx.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
// v64 Loop 13: procedural 8x4 volumetric fire flipbook. Soft, self-shaded turbulent billows cool from a brief white flash
// through yellow and orange into soot. Only frame 0 contains white-hot fire.
const FB_COLS = 8, FB_ROWS = 4, FB_N = 128, FB_FRAMES = FB_COLS * FB_ROWS;
function fbLattice(period, seed) { let s = seed >>> 0; const g = new Float32Array(period ** 3); for (let i = 0; i < g.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; g[i] = s / 4294967296; } return g; }
const FB_LAT = {};
function fbNoise(x, y, z, per, seed) {
  const g = FB_LAT[seed] || (FB_LAT[seed] = fbLattice(per, seed));
  x *= per; y *= per; z *= per;
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const m = a => ((a % per) + per) % per;
  const G = (i, j, k) => g[(m(xi + i) * per + m(yi + j)) * per + m(zi + k)];
  const c00 = G(0, 0, 0) * (1 - u) + G(1, 0, 0) * u, c10 = G(0, 1, 0) * (1 - u) + G(1, 1, 0) * u;
  const c01 = G(0, 0, 1) * (1 - u) + G(1, 0, 1) * u, c11 = G(0, 1, 1) * (1 - u) + G(1, 1, 1) * u;
  const c0 = c00 * (1 - v) + c10 * v, c1 = c01 * (1 - v) + c11 * v;
  return c0 * (1 - w) + c1 * w;
}
function fbFbm(x, y, z, base, oct, seed) { let s = 0, a = 0.5, n = 0, p = base; for (let o = 0; o < oct; o++) { s += a * fbNoise(x, y, z, p, seed + o * 17); n += a; a *= 0.5; p *= 2; } return s / n; }
const FB_RAMP = [[0, 48, 40, 34], [0.15, 88, 43, 24], [0.30, 158, 57, 17], [0.45, 222, 91, 20], [0.58, 249, 132, 30], [0.70, 255, 164, 43], [0.78, 255, 183, 61], [0.88, 255, 223, 139], [1, 255, 250, 225]];
function fbSmooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
function fbRamp(t, out, o) {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  for (let i = 0; i < FB_RAMP.length - 1; i++) { const A = FB_RAMP[i], B = FB_RAMP[i + 1]; if (t >= A[0] && t <= B[0]) { const f = (t - A[0]) / (B[0] - A[0]); out[o] = A[1] + (B[1] - A[1]) * f; out[o + 1] = A[2] + (B[2] - A[2]) * f; out[o + 2] = A[3] + (B[3] - A[3]) * f; return; } }
}
const FB_LOBES = [[0, 0, 0.57, 0, 0.08]];
for (let i = 0; i < 8; i++) { const a = i * 2.39996; FB_LOBES.push([Math.cos(a) * 0.52, Math.sin(a) * 0.50, 0.36 + 0.08 * Math.sin(i * 1.7) ** 2, (i % 2 ? 0.45 : -0.35), 0.02 + 0.06 * (i % 3)]); }
for (let i = 0; i < 6; i++) { const a = i * 1.0472 + 0.4; FB_LOBES.push([Math.cos(a) * 0.27, Math.sin(a) * 0.27, 0.32 + 0.04 * (i % 3), 0.65, 0.25]); }
function fireFlipbookTex() {
  const N = FB_N, cv = document.createElement('canvas'); cv.width = FB_COLS * N; cv.height = FB_ROWS * N;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(cv.width, cv.height), D = img.data, W = cv.width;
  for (let f = 0; f < FB_FRAMES; f++) {
    const t = f / (FB_FRAMES - 1), z = t * 1.6, ci = f % FB_COLS, ri = (f / FB_COLS) | 0;
    const rad = 0.50 + 0.39 * (1 - (1 - Math.min(1, t / 0.45)) ** 2);
    const e = fbSmooth(0.35, 1, t);
    const cooling = fbSmooth(0.32, 1, t);
    const lobes = FB_LOBES.map(([lx, ly, lr, ls, lz]) => { const c = Math.cos(ls * t), sn = Math.sin(ls * t); return [lx * c - ly * sn, lx * sn + ly * c, lr, lz]; });
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const X = (i + 0.5) / N * 2 - 1, Y = 1 - (j + 0.5) / N * 2, R = Math.hypot(X, Y);
      const o = ((ri * N + j) * W + ci * N + i) * 4;
      if (R > 1) { D[o + 3] = 0; continue; }
      const wx = fbFbm(X * 0.7 + 3, Y * 0.7, z, 3, 2, 11) - 0.5, wy = fbFbm(X * 0.7, Y * 0.7 + 5, z, 3, 2, 29) - 0.5;
      const n = fbFbm(X * 0.8 + wx * 0.5, Y * 0.8 + wy * 0.5 - t * 0.25, z, 3, 4, 3);
      const det = fbFbm(X * 1.5 + wx * 0.5, Y * 1.5 + wy * 0.5 - t * 0.3, z, 3, 3, 71);
      const x = X / rad + wx * 0.45 + (det - 0.5) * 0.18, y = Y / rad + wy * 0.45 + (n - 0.5) * 0.12;
      // union of rounded gas lobes gives the fireball a billowing, softly shaded volume
      let h = 0, nx = 0, ny = 0, nz = 1, sum = 0, sx = 0, sy = 0, sz = 0;
      for (const L of lobes) {
        const dx = (x - L[0]) / L[2], dy = (y - L[1]) / L[2], q = 1 - dx * dx - dy * dy;
        if (q > 0) {
          const dz = Math.sqrt(q), v = dz * L[2] + L[3] * fbSmooth(0, 0.4, q);
          if (v > h) h = v;
          const w = v * v * v * v * v * v;
          sum += w; sx += dx * w; sy += dy * w; sz += dz * w;
        }
      }
      if (sum > 0) { nx = sx / sum; ny = sy / sum; nz = sz / sum; }
      const dens = h * 1.45 + (n - 0.5) * 1.10 + (det - 0.5) * 0.65 - 0.15 * e;
      let a = fbSmooth(0, 0.62 + 0.25 * e, dens) * (1 - fbSmooth(0.85, 1, R));
      if (h === 0) a = 0;
      const light = Math.min(1, Math.max(0, 0.58 - 0.23 * nx + 0.30 * ny + 0.20 * nz + (n - 0.5) * 1.1 + (det - 0.5) * 0.8));
      const inner = 1 - Math.min(1, Math.hypot(x, y));
      let heat = 0.27 + 0.25 * light + 0.17 * inner + 0.15 * nz + (n - 0.5) * 1.45 + (det - 0.5) * 0.90;
      const radial = Math.hypot(x, y) + (n - 0.5) * 0.45 + (det - 0.5) * 0.20;
      const rim = fbSmooth(0.42, 1.08, radial);
      const hotCore = 1 - fbSmooth(0.05, 0.58, radial);
      heat = heat * (1 - 0.30 * rim) + hotCore * 0.29;
      heat = Math.min(0.95 - 0.10 * fbSmooth(0.08, 0.3, t), Math.max(0, heat - cooling * 0.40));
      if (f === 0) {
        const cr = Math.hypot(X + wx * 0.3, Y + wy * 0.3) / (rad * 0.34);
        heat += (1 - heat) * (1 - fbSmooth(0.25, 1, cr));
      } else if (heat > 0.88) {
        // keep later cores yellow-white without returning to the initial white flash
        heat = 0.88;
      }
      fbRamp(heat, D, o);
      const dark = 1 - 0.43 * rim;
      D[o] *= 0.70 + 0.30 * dark; D[o + 1] *= dark * dark; D[o + 2] *= dark * dark;
      const pocket = fbSmooth(0.22, 0.60, t) * (1 - fbSmooth(0.43, 0.54, n * 0.65 + det * 0.35)) * (0.35 + 0.65 * fbSmooth(0.15, 0.8, radial));
      const soot = Math.max(pocket * 0.88, fbSmooth(0.45, 0.90, t) * (1 - 0.40 * fbSmooth(0.35, 0.7, heat)));
      if (soot > 0) {
        const shade = Math.min(1, Math.max(0, light * 0.8 + (n - 0.5) * 1.2 + (det - 0.5) * 0.6 - 0.1));
        D[o] += (12 + 25 * shade - D[o]) * soot;
        D[o + 1] += (11 + 22 * shade - D[o + 1]) * soot;
        D[o + 2] += (10 + 20 * shade - D[o + 2]) * soot;
      }
      D[o + 3] = a * 250 * (1 - 0.08 * e);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.wrapS = tx.wrapT = THREE.ClampToEdgeWrapping;
  tx.generateMipmaps = false; tx.minFilter = THREE.LinearFilter; // no mip bleed across atlas cells
  return tx;
}
// v62: thin stretched spark streak (white-hot head fading along the tail)
function sparkTex() {
  const cv = document.createElement('canvas'); cv.width = 32; cv.height = 128; const ctx = cv.getContext('2d');
  const img = ctx.createImageData(32, 128), D = img.data;
  for (let j = 0; j < 128; j++) for (let i = 0; i < 32; i++) {
    const x = (i + 0.5) / 32 * 2 - 1, y = (j + 0.5) / 128; // y=0 top = head
    const wdt = 0.20 + 0.80 * (1 - y);
    const a = Math.min(1, Math.max(0, 1 - Math.abs(x) / wdt) * 2.2) * (1 - y) ** 0.65 * Math.min(1, y * 12 + 0.2);
    const o = (j * 32 + i) * 4, hot = Math.max(0, 1 - y * 2.2);
    D[o] = 255; D[o + 1] = 170 + 85 * hot; D[o + 2] = 70 + 170 * hot; D[o + 3] = a * 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// dense, irregular soot for the explosion column; uses the existing normal-blended particle shader
function denseSmokeTex() {
  const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(S, S), D = img.data;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = (i + 0.5) / S * 2 - 1, y = 1 - (j + 0.5) / S * 2, o = (j * S + i) * 4;
    const n = fbFbm(x * 0.8 + 1.7, y * 0.8 + 2.3, 0.4, 3, 4, 3);
    const d = Math.hypot(x, y) + (n - 0.5) * 0.65;
    const shade = Math.min(1, Math.max(0, 0.64 + (n - 0.5) * 1.5 - x * 0.14 + y * 0.18));
    D[o] = 255 * shade; D[o + 1] = 250 * shade; D[o + 2] = 245 * shade;
    D[o + 3] = 245 * (1 - fbSmooth(0.30, 0.98, d));
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function explosionScorchTex() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const ctx = cv.getContext('2d'), g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(9,7,5,0.96)');
  g.addColorStop(0.35, 'rgba(12,9,7,0.90)');
  g.addColorStop(0.65, 'rgba(20,14,10,0.62)');
  g.addColorStop(0.85, 'rgba(25,18,12,0.22)');
  g.addColorStop(1, 'rgba(25,18,12,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const MAXP = 1100, MAXD = 220, MAXS = 90, MAXL = 6, MAXR = 24, MAXC = 60;
export class FX {
  constructor(scene) {
    this.scene = scene; this.t = 0;
    this.quad = new THREE.PlaneGeometry(1, 1);
    this.parts = []; this.free = []; this.live = [];
    const soft = billowTex(), flare = flareTex(); // v58: cauliflower billow smoke replaces the plain soft blob
    for (let i = 0; i < MAXP; i++) {
      const add = i < MAXP * 0.4;
      const m = new THREE.MeshBasicMaterial({ map: add ? flare : soft, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, fog: true });
      const me = new THREE.Mesh(this.quad, m); me.visible = false; me.frustumCulled = false; me.renderOrder = add ? 3 : 2; scene.add(me);
      const p = { me, add, pool: add ? 1 : 0, vel: new THREE.Vector3(), life: 1, t: 0, s0: 1, s1: 1, a0: 1, drag: 0, grav: 0, rot: 0, vr: 0, c0: new THREE.Color(), c1: new THREE.Color() };
      this.parts.push(p);
    }
    this.freeAdd = this.parts.filter(p => p.add); this.freeNorm = this.parts.filter(p => !p.add);
    this._softSmoke = soft; this._denseSmoke = denseSmokeTex();
    // v58: separate fire pool (NormalBlending turbulent fireball) so flames read against a bright daylight sky
    const fire = fireFlipbookTex(); this.freeFire = []; this._fireBase = fire; // v62: flipbook fireball replaces the soft fireTex blob
    for (let i = 0; i < 160; i++) {
      const ft = fire.clone(); ft.repeat.set(1 / FB_COLS, 1 / FB_ROWS); ft.needsUpdate = true; // per-particle atlas cell (shares the image)
      const m = new THREE.MeshBasicMaterial({ map: ft, transparent: true, depthWrite: false, blending: THREE.NormalBlending, fog: true });
      const me = new THREE.Mesh(this.quad, m); me.visible = false; me.frustumCulled = false; me.renderOrder = 3; scene.add(me);
      const p = { me, add: false, pool: 2, vel: new THREE.Vector3(), life: 1, t: 0, s0: 1, s1: 1, a0: 1, drag: 0, grav: 0, rot: 0, vr: 0, c0: new THREE.Color(), c1: new THREE.Color(), fb: -1, str: false };
      this.parts.push(p); this.freeFire.push(p);
    }
    this._trailPos = new THREE.Vector3();
    // v62: velocity-stretched spark streaks (additive), own pool so other additive FX keep the flare sprite
    const spk = sparkTex(); this.freeSpark = [];
    for (let i = 0; i < 140; i++) {
      const m = new THREE.MeshBasicMaterial({ map: spk, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true });
      const me = new THREE.Mesh(this.quad, m); me.visible = false; me.frustumCulled = false; me.renderOrder = 3; scene.add(me);
      const p = { me, add: true, pool: 3, vel: new THREE.Vector3(), life: 1, t: 0, s0: 1, s1: 1, a0: 1, drag: 0, grav: 0, rot: 0, vr: 0, c0: new THREE.Color(), c1: new THREE.Color(), fb: -1, str: true };
      this.parts.push(p); this.freeSpark.push(p);
    }
    this._cr = new THREE.Vector3(); this._cu = new THREE.Vector3();
    // debris chunks
    const dg = new THREE.BoxGeometry(1, 1, 1), dm = new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: 0.8, metalness: 0.4 });
    this.debris = []; for (let i = 0; i < MAXD; i++) { const me = new THREE.Mesh(dg, dm); me.visible = false; me.castShadow = true; scene.add(me); this.debris.push({ me, vel: new THREE.Vector3(), spin: new THREE.Vector3(), t: 0, life: 0, on: false }); }
    // scorch decals
    const sg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.scorch = []; this.si = 0;
    for (let i = 0; i < MAXS; i++) { const m = new THREE.MeshBasicMaterial({ map: scorchTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, opacity: 0 }); const me = new THREE.Mesh(sg, m); me.visible = false; me.renderOrder = 1; scene.add(me); this.scorch.push({ me, t: 0 }); }
    // v65: separate explosion scorch pool, recycling the oldest decal after 24
    const burnTex = explosionScorchTex(), burnMat = new THREE.MeshBasicMaterial({ map: burnTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, opacity: 0.9 });
    this.burns = []; this.bi = 0;
    for (let i = 0; i < 24; i++) {
      const me = new THREE.Mesh(sg, i === 0 ? burnMat : burnMat.clone());
      me.visible = false; me.renderOrder = 1; scene.add(me); this.burns.push({ me, t: 0, life: 7 });
    }
    // pooled dynamic point lights (fixed budget so shader permutations never change)
    this.lights = []; for (let i = 0; i < MAXL; i++) { const l = new THREE.PointLight(0xffa050, 0, 30, 2); scene.add(l); this.lights.push({ l, t: 0, life: 1, i0: 0 }); }
    // shockwave rings
    const rg = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), rTex = shockRingTex();
    this.rings = []; for (let i = 0; i < MAXR; i++) { const m = new THREE.MeshBasicMaterial({ map: rTex, color: 0xffe0b0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }); const me = new THREE.Mesh(rg, m); me.visible = false; me.renderOrder = 3; scene.add(me); this.rings.push({ me, t: 0, life: 1, size: 1, on: false }); }
    // brass shell casings
    const cg = new THREE.CylinderGeometry(0.035, 0.035, 0.14, 6).rotateZ(Math.PI / 2), cm = new THREE.MeshStandardMaterial({ color: 0xd8a640, roughness: 0.3, metalness: 1 });
    this.casings = []; for (let i = 0; i < MAXC; i++) { const me = new THREE.Mesh(cg, cm); me.visible = false; scene.add(me); this.casings.push({ me, vel: new THREE.Vector3(), spin: new THREE.Vector3(), t: 0, life: 0, on: false }); }
    this.ci = 0; this.quality = 1; this.mult = 1;
    this.wrecks = []; this.pending = []; this.shake = 0;
    this.charred = new THREE.MeshStandardMaterial({ color: 0x1b1916, roughness: 0.95, metalness: 0.3 });
    this.flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.emitAcc = new WeakMap();
  }
  spawn(add, pos, o) {
    if (this.mult < 1 && Math.random() > this.mult) return null;
    const pool = add === 3 ? this.freeSpark : add === 2 ? this.freeFire : (add ? this.freeAdd : this.freeNorm); const p = pool.pop(); if (!p) return null;
    p.me.renderOrder = o.ro ?? (p.pool === 2 ? 3 : p.add ? 3 : 2); p.fb = o.fb ?? -1; p.fOff = o.fOff ?? 0; p.sx = o.sx ?? 1; p.rise = o.rise ?? 0; p.hold = o.hold ?? 0;
    p.me.position.copy(pos); p.vel.copy(o.vel || ZERO); p.life = o.life; p.t = 0; p.s0 = o.s0; p.s1 = o.s1 ?? o.s0; p.a0 = o.a ?? 1;
    p.drag = o.drag ?? 1; p.grav = o.grav ?? 0; p.rot = Math.random() * 6.28; p.vr = (Math.random() - 0.5) * (o.vr ?? 1);
    if (p.pool === 0) {
      const tex = o.hold > 0 ? this._denseSmoke : this._softSmoke;
      if (p.me.material.map !== tex) p.me.material.map = tex;
    }
    p.mx = o.mx ?? 0; p.mz = o.mz ?? 0; p.lift = o.lift ?? 0;
    p.c0.set(o.c0 ?? 0xffffff); p.c1.set(o.c1 ?? o.c0 ?? 0xffffff); p.me.visible = true; p.me.scale.setScalar(p.s0);
    this.live.push(p); return p;
  }
  muzzle(pos, dir, big) {
    const k = big ? 1 : 0.45;
    this.spawn(true, pos, { life: 0.08, s0: 1.4 * k, s1: 2.0 * k, c0: 0xfff1c0, c1: 0xff8a30 });
    for (let i = 0; i < (big ? 12 : 2); i++) this.spawn(false, pos, { vel: v3(dir.x * 3 + rr(1.5), 1 + rr(0.8), dir.z * 3 + rr(1.5)), life: 1.0 + Math.random(), s0: 0.4 * k, s1: 2.2 * k, a: 0.45, c0: 0xbbbbbb, c1: 0x888888, drag: 2 });
    this.flash(pos, big ? 3 : 1.0, big ? 0.12 : 0.06);
    if (big) this.ring(pos, 2.5, 0.25, 0xfff0d0);
  }
  flash(pos, power, life = 0.15, col = 0xffa050) {
    let L = this.lights.find(l => l.t >= l.life); if (!L) L = this.lights.reduce((a, b) => (a.i0 * (1 - a.t / a.life) < b.i0 * (1 - b.t / b.life) ? a : b));
    if (L.t < L.life && L.i0 * (1 - L.t / L.life) > power * 25) return;
    L.l.position.set(pos.x, pos.y + 1.5, pos.z); L.l.color.set(col); L.l.distance = 8 + power * 6; L.i0 = power * 25; L.t = 0; L.life = life; L.l.intensity = L.i0;
  }
  ring(pos, size, life = 0.5, col = 0xffe0b0, opacity = 0.8) {
    const r = this.rings.find(r => !r.on) || this.rings[0]; r.on = true; r.t = 0; r.life = life; r.size = size; r.opacity = opacity; r.me.visible = true;
    r.me.position.set(pos.x, Math.max(pos.y, heightAt(pos.x, pos.z)) + 0.2, pos.z); r.me.material.color.set(col); r.me.scale.setScalar(0.1);
  }
  casing(pos, dirX, dirZ) {
    const c = this.casings[this.ci = (this.ci + 1) % MAXC]; c.on = true; c.t = 0; c.life = 3; c.me.visible = true; c.me.position.copy(pos);
    c.vel.set(-dirZ * 2.5 + rr(0.5), 2.5 + Math.random() * 1.5, dirX * 2.5 + rr(0.5)); c.spin.set(rr(20), rr(20), rr(20));
  }
  // weapon-specific impact: sparks, dust, small decal, armour-penetration flash on vehicles
  impact(pos, weapon, armor) {
    if (weapon === 'bullet') {
      for (let i = 0; i < 4; i++) this.spawn(true, pos, { vel: v3(rr(5), 1 + Math.random() * 4, rr(5)), life: 0.25, s0: 0.12, s1: 0.03, c0: 0xffffd0, c1: 0xffa040, grav: 15, drag: 0.5 });
      if (armor === 'veh' || armor === 'bld') this.spawn(true, pos, { life: 0.05, s0: 0.6, c0: 0xffffff, c1: 0xffd080 });
      else this.spawn(false, pos, { vel: v3(0, 1, 0), life: 0.6, s0: 0.3, s1: 1, a: 0.4, c0: 0x9a8a70, c1: 0xa89878 });
      if (Math.random() < 0.3) this.decal(pos, 0.5);
      return;
    }
    const big = weapon === 'shell' ? 1 : 0.8;
    if (armor === 'veh' || armor === 'bld') { // penetration flash + spray of white-hot sparks
      this.spawn(true, pos, { life: 0.09, s0: 2.6 * big, s1: 3.5 * big, c0: 0xffffff, c1: 0x9fd0ff });
      for (let i = 0; i < 14; i++) this.spawn(true, pos, { vel: v3(rr(10), 2 + Math.random() * 7, rr(10)), life: 0.4 + Math.random() * 0.4, s0: 0.18, s1: 0.04, c0: 0xffffff, c1: 0xffb040, grav: 18, drag: 0.4 });
      this.flash(pos, 2.5 * big, 0.12, 0xdfe8ff);
      this.ring(pos, 2.2 * big, 0.24, 0xbce6ff);
    }
  }
  // layered explosion: flash, fireball, shockwave ring, smoke column, embers, ground dust, scorch
  explosion(pos, size, opt = {}) {
    const q = this.quality, n = Math.min(40, 8 + size * 8 | 0);
    // v65: layered temperatures, with hot central billows and cooler, older outer cards; no radial streaks.
    const nf = Math.min(9, 5 + size * 1.4 | 0);
    const hero = this.spawn(2, v3(pos.x, pos.y + size * 0.95, pos.z), { vel: v3(0, size * 1.35, 0), life: 1.3, s0: size * 2.2, s1: size * 5.3, a: 0.98, c0: 0xffffff, c1: 0xffbc91, drag: 0.9, grav: -0.8, fb: 1, rise: 0.16, ro: 6, lift: size });
    if (hero) { hero.rot = Math.random() * 6.28; hero.vr = rr(0.65); }
    for (let i = 0; i < nf; i++) {
      const a = Math.random() * 0.9 + i / nf * 6.283;
      const outer = i < Math.ceil(nf * 0.55);
      const temp = outer ? Math.random() * 0.35 : 0.55 + Math.random() * 0.4;
      const d = size * (outer ? 0.50 + Math.random() * 0.35 : 0.18 + Math.random() * 0.30);
      const life = outer ? 0.9 + Math.random() * 0.25 : 1.05 + Math.random() * 0.25;
      const cr = fbColorTmp.setRGB(1, 1, 1);
      // temperature ramp: near-black red -> deep red-orange -> hot yellow-orange
      const tint = temp < 0.35 ? cr.set(0xd27428).lerp(new THREE.Color(0xf5a540), temp / 0.35) : cr.set(0xffd0a0).lerp(new THREE.Color(0xffffff), (temp - 0.55) / 0.45);
      const c0 = tint.getHex();
      const c1 = outer ? (temp < 0.17 ? 0x3a1a08 : 0x9a4410) : 0xec9440;
      const vary = 0.65 + Math.random() * 0.85;
      const upward = 0.55 + Math.random() * 0.65;
      const lp = this.spawn(2, v3(pos.x + Math.cos(a) * d, pos.y + size * (0.45 + upward), pos.z + Math.sin(a) * d), {
        vel: v3(Math.cos(a) * size * (outer ? 2.0 : 0.8), size * (0.8 + upward * 1.3), Math.sin(a) * size * (outer ? 2.0 : 0.8)),
        life, s0: size * (0.9 + Math.random() * 1.2), s1: size * (2.8 + vary * 2.1), a: 0.94,
        c0, c1, drag: 1.5, grav: -0.7, fb: 1, fOff: outer ? 0.10 + Math.random() * 0.12 : 0.01 + Math.random() * 0.06,
        rise: 0.12 + Math.random() * 0.20, ro: outer ? 3 : 5, sx: 0.82 + Math.random() * 0.38,
        mx: Math.cos(a) * size, mz: Math.sin(a) * size, lift: size
      });
      if (lp) { lp.rot = Math.random() * 6.28; lp.vr = (i % 2 ? -1 : 1) * (0.25 + Math.random() * 1.45); }
    }
    // dense, near-black smoke column with a spreading mushroom cap
    const ns = Math.max(6, Math.ceil(n * 0.72));
    for (let i = 0; i < ns; i++) {
      const a = i * 2.39996 + Math.random() * 0.7;
      const layer = i % 4;
      const cap = i % 3 !== 0;
      const frontLayer = (i % 4) === 0;
      const spread = frontLayer ? 0.95 + Math.random() * 0.45 : cap ? 0.30 + Math.random() * 0.75 : 0.10 + Math.random() * 0.25;
      // layers: behind the fire, through the fire, in front of the fire
      const ro = layer === 0 ? 7 : layer === 1 ? 4 : 2;
      const front = ro === 7;
      const sp = this.spawn(false, v3(pos.x + Math.cos(a) * size * spread, pos.y + size * (cap ? 0.75 + Math.random() * 1.0 : 0.15 + Math.random() * 0.65), pos.z + Math.sin(a) * size * spread), {
        vel: v3(Math.cos(a) * size * (cap ? 1.25 : 0.3), size * (cap ? 1.5 + Math.random() * 1.0 : 0.8 + Math.random() * 0.7), Math.sin(a) * size * (cap ? 1.25 : 0.3)),
        life: 2.8 + Math.random() * 2.2 * q,
        s0: size * (front ? 0.65 + Math.random() * 0.5 : 1.3 + Math.random() * 1.0),
        s1: size * (front ? 1.4 + Math.random() * 1.1 : 2.6 + Math.random() * 1.8),
        a: front ? 0.65 + Math.random() * 0.20 : 0.82 + Math.random() * 0.12,
        c0: 0x302016, c1: i % 3 === 0 ? 0x24211e : 0x34302b,
        drag: 0.9, grav: -0.45, vr: 1.8, hold: front ? 2 : 1, ro,
        mx: Math.cos(a) * size * (cap ? 0.8 : 0.12), mz: Math.sin(a) * size * (cap ? 0.8 : 0.12), lift: size
      });
      if (sp) { sp.rot = Math.random() * 6.28; sp.vr = (Math.random() < 0.5 ? -1 : 1) * (0.2 + Math.random() * 1.2); }
    }
    // small round embers glowing inside the dark column as the fire dies down (no streaks)
    for (let i = 0; i < Math.max(3, Math.min(9, Math.round(3 + size * 2))); i++) {
      const a = Math.random() * 6.283, d = size * Math.random() * 0.9;
      const em = this.spawn(2, v3(pos.x + Math.cos(a) * d, pos.y + size * (0.6 + Math.random() * 1.1), pos.z + Math.sin(a) * d), {
        vel: v3(rr(size * 0.45), size * (1.0 + Math.random() * 1.3), rr(size * 0.45)),
        life: 1.25 + Math.random() * 0.55, s0: size * (i % 3 === 0 ? 2.1 + Math.random() * 0.7 : 0.45 + Math.random() * 0.55), s1: size * (i % 3 === 0 ? 1.0 + Math.random() * 0.5 : 0.16 + Math.random() * 0.20),
        a: i % 3 === 0 ? 0.82 : 0.95, c0: 0xffd090, c1: 0xff7626, drag: 0.7, grav: -0.2, fb: 2, ro: i % 3 === 0 ? 6 : 8
      });
      if (em) { em.rot = Math.random() * 6.28; em.vr = rr(1.2); }
    }
    const gy = heightAt(pos.x, pos.z) + 0.3;
    for (let i = 0; i < n * 0.6; i++) { const a = Math.random() * 6.28; this.spawn(false, v3(pos.x, gy, pos.z), { vel: v3(Math.cos(a) * size * 7, 0.4 + Math.random(), Math.sin(a) * size * 7), life: 1.2 + Math.random(), s0: size * 0.6, s1: size * 2.2, a: 0.5, c0: 0x9a8a6c, c1: 0xb8ab90, drag: 3 }); }
    this.ring(pos, size * 3.5, 0.10, 0xd9823e, 0.14);
    if (opt.debris) for (let i = 0; i < opt.debris * q; i++) this.chunk(pos, size, opt.dcol);
    if (opt.scorch !== false) this.burnDecal(pos, size * 3.4);
    this.flash(pos, size * 1.5, 0.3 + size * 0.1); // warm ground light without washing out the fireball
    this.shake = Math.max(this.shake, 0);
    if (this.onBoom) this.onBoom(pos, size);
  }
  // remains: infantry fall over, vehicles burn as wrecks, buildings collapse with secondary blasts
  wreck(mesh, kind, e) {
    mesh.userData.ring.visible = false; mesh.userData.animate = null;
    const w = { mesh, kind, t: 0, y0: mesh.position.y, r: e.r, dir: Math.random() < 0.5 ? 1 : -1, ax: Math.random() < 0.6 ? 'x' : 'z' };
    if (kind === 'veh') { mesh.traverse(o => { if (o.isMesh && o !== mesh.userData.ring) o.material = this.charred; }); const tur = mesh.userData.turret; if (tur) { w.tur = tur; w.tv = v3(rr(2), 9 + Math.random() * 4, rr(2)); w.ts = v3(rr(6), rr(6), rr(6)); } }
    if (kind === 'bld') { for (let i = 0; i < 6; i++) this.pending.push({ t: 0.25 + i * 0.35 + Math.random() * 0.2, pos: v3(mesh.position.x + rr(e.r), mesh.position.y + 1 + Math.random() * 2, mesh.position.z + rr(e.r)), size: 1 + Math.random() * 1.2 }); mesh.traverse(o => { if (o.isMesh && Math.random() < 0.5) o.material = this.charred; }); }
    this.wrecks.push(w); if (this.wrecks.length > 40) this.removeWreck(this.wrecks[0]);
  }
  removeWreck(w) { this.scene.remove(w.mesh); this.wrecks.splice(this.wrecks.indexOf(w), 1); }
  hitFlash(mesh) { mesh.userData.flashT = 0.07; }
  chunk(pos, size, col) {
    const d = this.debris.find(d => !d.on) || this.debris[(this.di = ((this.di || 0) + 1) % MAXD)];
    d.on = true; d.t = 0; d.life = 2 + Math.random() * 2; d.me.visible = true; d.me.position.copy(pos); d.me.position.y += 0.5;
    const s = 0.12 + Math.random() * 0.3 * Math.min(2, size); d.me.scale.set(s, s * (0.4 + Math.random()), s * (0.6 + Math.random()));
    d.vel.set(rr(6), 5 + Math.random() * 8, rr(6)); d.spin.set(rr(12), rr(12), rr(12));
    d.trail = Math.random() < 0.45; // v58: some chunks trail short dark smoke
  }
  decal(pos, size) {
    const s = this.scorch[this.si = (this.si + 1) % MAXS];
    s.me.position.set(pos.x, heightAt(pos.x, pos.z) + 0.06, pos.z); s.me.rotation.y = Math.random() * 6.28; s.me.scale.setScalar(size); s.me.visible = true; s.t = 0; s.me.material.opacity = 0.85;
  }
  burnDecal(pos, size) {
    let b = this.burns.find(b => !b.me.visible);
    if (!b) {
      b = this.burns.reduce((a, c) => c.t > a.t ? c : a, this.burns[0]);
    }
    b.me.position.set(pos.x, heightAt(pos.x, pos.z) + 0.07, pos.z);
    b.me.rotation.y = Math.random() * 6.28; b.me.scale.set(size, 1, size * (0.85 + Math.random() * 0.25));
    b.t = 0; b.life = 6.5 + Math.random(); b.me.visible = true; b.me.material.opacity = 0.92;
  }
  trail(pos, rocket) {
    if (rocket) { this.spawn(true, pos, { life: 0.12, s0: 0.6, s1: 0.2, c0: 0xffd080, c1: 0xff6020 }); this.spawn(false, pos, { vel: v3(rr(0.3), 0.4, rr(0.3)), life: 1.2 + Math.random() * 0.6, s0: 0.35, s1: 1.4, a: 0.5, c0: 0xdddddd, c1: 0x999999, drag: 1 }); }
    else this.spawn(false, pos, { life: 0.5, s0: 0.25, s1: 0.7, a: 0.25, c0: 0xcccccc, c1: 0xaaaaaa });
  }
  // continuous emitters (chimneys, steam, harvester exhaust, construction dust)
  emit(obj, list, dt, mult = 1) {
    let acc = this.emitAcc.get(obj); if (!acc) { acc = list.map(() => Math.random()); this.emitAcc.set(obj, acc); }
    list.forEach((e, i) => {
      acc[i] += dt * e.rate * mult;
      while (acc[i] >= 1) { acc[i] -= 1; const w = obj.localToWorld((TMP_ = TMP_ || new THREE.Vector3()).copy(e.p)); this.spawn(false, w, { vel: v3(rr(0.3) + 0.4, e.up * (0.7 + Math.random() * 0.5), rr(0.3) + 0.2), life: e.life * (0.7 + Math.random() * 0.6), s0: e.size * 0.4, s1: e.size * 2.2, a: 0.55, c0: e.col, c1: e.col, drag: 0.3, vr: 0.6 }); }
    });
  }
  dust(pos, r) { this.spawn(false, v3(pos.x + rr(r), pos.y + 0.3, pos.z + rr(r)), { vel: v3(rr(0.6), 0.8 + Math.random(), rr(0.6)), life: 1.5, s0: 0.6, s1: 2.2, a: 0.4, c0: 0xa89878, c1: 0xb8ab90, drag: 1 }); }
  spark(pos, r) { this.spawn(true, v3(pos.x + rr(r), pos.y + Math.random() * 2, pos.z + rr(r)), { vel: v3(rr(3), 3 + Math.random() * 3, rr(3)), life: 0.4, s0: 0.25, s1: 0.05, c0: 0xffffcc, c1: 0x66aaff, grav: 12, drag: 0.5 }); }
  update(dt, camera) {
    this.t += dt; const q = camera.quaternion;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i]; p.t += dt; const k = p.t / p.life;
      if (k >= 1) { p.me.visible = false; (p.pool === 3 ? this.freeSpark : p.pool === 2 ? this.freeFire : p.pool === 1 ? this.freeAdd : this.freeNorm).push(p); this.live[i] = this.live[this.live.length - 1]; this.live.pop(); continue; }
      p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt)); p.vel.y -= p.grav * dt; p.me.position.addScaledVector(p.vel, dt);
      const m = p.me.material; m.color.copy(p.c0).lerp(p.c1, k);
      if (p.pool === 3) {
        // v62: align the streak's long axis with its screen-space velocity; length grows with speed
        this._cr.set(1, 0, 0).applyQuaternion(q); this._cu.set(0, 1, 0).applyQuaternion(q);
        const vx = p.vel.dot(this._cr), vy = p.vel.dot(this._cu), sp = Math.hypot(vx, vy);
        p.me.quaternion.copy(q); if (sp > 0.05) p.me.rotateZ(Math.atan2(vy, vx) - Math.PI / 2);
        const w = p.s0 + (p.s1 - p.s0) * k;
        p.me.scale.set(w, w * Math.min(12, 3 + sp * 0.65), 1);
        m.opacity = p.a0 * (1 - k * k);
        continue;
      }
      p.me.quaternion.copy(q); p.rot += p.vr * dt; p.me.rotateZ(p.rot);
      if (p.pool === 2 && p.fb > 0) {
        if (p.fb === 2) {
          const sc = p.s0 + (p.s1 - p.s0) * k;
          p.me.scale.setScalar(sc);
          const fr = 3 + ((p.t * 9 + p.life * 7) | 0) % 5;
          m.map.offset.set((fr % FB_COLS) / FB_COLS, 1 - (((fr / FB_COLS) | 0) + 1) / FB_ROWS);
          const flicker = 0.72 + 0.28 * Math.sin(p.t * 23 + p.life * 31);
          m.opacity = p.a0 * fbSmooth(0.58, 0.85, p.t) * (1 - fbSmooth(p.life * 0.72, p.life, p.t)) * flicker;
          continue;
        }
        // v64 flipbook: rapid expansion followed by continued rising and rolling growth
        const u = Math.min(1, p.t / (p.rise || 0.1)), e = 1 - (1 - u) ** 3;
        const sc = p.s0 + (p.s1 - p.s0) * (e * 0.62 + 0.38 * Math.sqrt(k));
        const aspect = 1 + ((p.sx || 1) - 1) * (1 - 0.35 * k);
        p.me.scale.set(sc * aspect, sc / aspect, 1);
        if (p.lift) {
          const spread = fbSmooth(0.12, 0.85, p.t);
          p.me.position.x += p.mx * spread * 0.65 * dt;
          p.me.position.z += p.mz * spread * 0.65 * dt;
          p.me.position.y += p.lift * 0.35 * dt;
        }
        const turn = (p.vr < 0 ? -1 : 1) * 2.2 * dt, ct = Math.cos(turn), st = Math.sin(turn), vx = p.vel.x;
        p.vel.x = vx * ct - p.vel.z * st; p.vel.z = vx * st + p.vel.z * ct;
        // absolute time keeps the white-hot frame to the first 40 ms regardless of card lifetime
        const age = Math.min(1, Math.max(0, (p.t - 0.04) / Math.max(0.001, p.life - 0.04)));
        const fk = Math.min(0.999, age + p.fOff * (1 - age));
        const fr = p.t <= 0.04 ? 0 : Math.min(FB_FRAMES - 1, 1 + (fk * (FB_FRAMES - 1)) | 0);
        const cx = fr % FB_COLS, cy = (fr / FB_COLS) | 0;
        m.map.offset.set(cx / FB_COLS, 1 - (cy + 1) / FB_ROWS);
        m.color.copy(p.c0).lerp(p.c1, fbSmooth(0.25, 0.90, k));
        m.opacity = p.a0 * (1 - fbSmooth(0.52, 1, k));
        continue;
      }
      p.me.scale.setScalar(p.s0 + (p.s1 - p.s0) * k);
      if (p.pool === 0 && p.hold > 0) {
        const fadeIn = p.hold === 2 ? fbSmooth(0.25, 0.65, p.t) : fbSmooth(0.25, 0.75, p.t);
        m.opacity = p.a0 * fadeIn * (1 - fbSmooth(0.30, 1, k));
        m.color.copy(p.c0).lerp(p.c1, fbSmooth(0.30, 0.80, p.t));
        const spread = fbSmooth(0.15, 0.90, p.t);
        p.me.position.x += p.mx * spread * 0.55 * dt;
        p.me.position.z += p.mz * spread * 0.55 * dt;
      } else m.opacity = p.a0 * (p.pool === 2 ? Math.min(1, k * 10) * (1 - k) * (1 - k * 0.35) : p.add ? (1 - k) : Math.min(1, k * 6) * (1 - k));
    }
    for (const d of this.debris) if (d.on) {
      d.t += dt; d.vel.y -= 22 * dt; d.me.position.addScaledVector(d.vel, dt); d.me.rotation.x += d.spin.x * dt; d.me.rotation.y += d.spin.y * dt;
      if (d.trail && d.t < 1.2 && d.vel.lengthSq() > 1 && Math.random() < dt * 22) this.spawn(false, this._trailPos.copy(d.me.position), { vel: v3(rr(0.2), 0.3, rr(0.2)), life: 0.7 + Math.random() * 0.5, s0: 0.25, s1: 0.9, a: 0.55, c0: 0x2a2622, c1: 0x5a554e, drag: 1.5, vr: 1 });
      const g = heightAt(d.me.position.x, d.me.position.z); if (d.me.position.y < g) { d.me.position.y = g; d.vel.multiplyScalar(0.35); d.vel.y = Math.abs(d.vel.y) * 0.4; d.spin.multiplyScalar(0.5); }
      if (d.t > d.life) { d.on = false; d.me.visible = false; }
    }
    for (const s of this.scorch) if (s.me.visible) { s.t += dt; if (s.t > 40) { s.me.material.opacity -= dt * 0.1; if (s.me.material.opacity <= 0) s.me.visible = false; } }
    for (const b of this.burns) if (b.me.visible) {
      b.t += dt;
      b.me.material.opacity = 0.92 * (1 - fbSmooth(1.0, b.life, b.t));
      if (b.t >= b.life) b.me.visible = false;
    }
    for (const L of this.lights) if (L.t < L.life) { L.t += dt; L.l.intensity = L.t >= L.life ? 0 : L.i0 * (1 - L.t / L.life) ** 2; }
    for (const r of this.rings) if (r.on) { r.t += dt; const k = r.t / r.life; if (k >= 1) { r.on = false; r.me.visible = false; continue; } r.me.scale.setScalar(0.1 + r.size * (1 - (1 - k) ** 3)); r.me.material.opacity = (1 - k) * (r.opacity ?? 0.8); }
    for (const c of this.casings) if (c.on) { c.t += dt; if (c.vel.lengthSq() > 0.01) { c.vel.y -= 20 * dt; c.me.position.addScaledVector(c.vel, dt); c.me.rotation.x += c.spin.x * dt; c.me.rotation.y += c.spin.y * dt; const g = heightAt(c.me.position.x, c.me.position.z) + 0.03; if (c.me.position.y < g) { c.me.position.y = g; c.vel.multiplyScalar(0.3); c.vel.y = Math.abs(c.vel.y) * 0.3; if (c.vel.lengthSq() < 0.3) c.vel.set(0, 0, 0); } } if (c.t > c.life) { c.on = false; c.me.visible = false; } }
    for (let i = this.pending.length - 1; i >= 0; i--) { const p = this.pending[i]; p.t -= dt; if (p.t <= 0) { this.explosion(p.pos, p.size, { debris: 5 }); this.pending.splice(i, 1); } }
    for (const w of [...this.wrecks]) {
      w.t += dt; const m = w.mesh;
      if (w.kind === 'inf') { const k = Math.min(1, w.t / 0.45); m.rotation[w.ax] = w.dir * (Math.PI / 2) * (k * k); m.position.y = w.y0 + Math.sin(k * Math.PI) * 0.25 - k * 0.15; if (w.t > 7) m.position.y -= (w.t - 7) * 0.4; if (w.t > 9) this.removeWreck(w); }
      else if (w.kind === 'veh') {
        if (w.tur) { w.tv.y -= 20 * dt; w.tur.position.addScaledVector(w.tv, dt); w.tur.rotation.x += w.ts.x * dt; w.tur.rotation.z += w.ts.z * dt; const wp = w.tur.getWorldPosition(TMPW = TMPW || new THREE.Vector3()); if (wp.y < heightAt(wp.x, wp.z) + 0.3 && w.tv.y < 0) { w.tv.set(0, 0, 0); w.ts.set(0, 0, 0); w.tur = null; } }
        const burn = w.t < 9, p = v3(m.position.x + rr(w.r * 0.5), m.position.y + 1, m.position.z + rr(w.r * 0.5));
        if (burn && Math.random() < dt * 14) this.spawn(true, p, { vel: v3(rr(0.3), 2 + Math.random(), rr(0.3)), life: 0.6, s0: 1.1, s1: 0.4, c0: 0xffd070, c1: 0xff2a00, vr: 2 });
        if (Math.random() < dt * (burn ? 8 : 3)) this.spawn(false, p, { vel: v3(0.4, 2.2, 0.2), life: 3.5, s0: 0.7, s1: burn ? 3.2 : 2, a: burn ? 0.7 : 0.35, c0: 0x161412, c1: 0x5d5850, drag: 0.3 });
        if (burn && Math.random() < dt * 2) this.flash(p, 0.6, 0.3, 0xff7020);
        if (w.t > 20) m.position.y -= dt * 0.5; if (w.t > 23) this.removeWreck(w);
      } else {
        const k = Math.min(1, w.t / 2.5); m.position.y = w.y0 - k * k * 3.2; m.rotation.z = w.dir * k * 0.12; m.rotation.x = k * 0.06;
        if (w.t < 2.5 && Math.random() < dt * 25) this.dust(m.position, w.r);
        if (w.t < 2.5 && Math.random() < dt * 10) this.chunk(v3(m.position.x + rr(w.r), w.y0 + 2, m.position.z + rr(w.r)), 1.5);
        if (Math.random() < dt * 5) this.spawn(false, v3(m.position.x + rr(w.r), w.y0 + 0.5, m.position.z + rr(w.r)), { vel: v3(0.4, 2, 0.2), life: 4, s0: 1, s1: 3.5, a: 0.5, c0: 0x1a1816, c1: 0x5d5850, drag: 0.3 });
        if (w.t > 14) this.removeWreck(w);
      }
    }
  }
}
const fbColorTmp = new THREE.Color();
let TMP_ = null; let TMPW = null; const ZERO = { x: 0, y: 0, z: 0 };
function v3(x, y, z) { return new THREE.Vector3(x, y, z); }
function rr(a) { return (Math.random() - 0.5) * 2 * a; }

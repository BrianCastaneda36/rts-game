// 6f: fog of war for the local player: unexplored (dark), explored (dimmed, last-seen buildings), visible (clear).
// Computed on every client from its own synced entity positions, so it needs no extra network traffic and works for
// hosts and guests alike. Drawn as a terrain-hugging overlay (shares the terrain geometry) with a smoothed alpha
// texture, and on the minimap. Hidden enemies are not drawn, picked or HP-plated. ?fog=0 turns it off.
import { THREE } from './T.js';
import { MAP } from './terrain.js';
const N = 128, CELL = MAP / N;
const A_UNEXP = 0.72, A_EXP = 0.40; // v48: softer atmospheric fog-of-war
export class Fog {
  constructor(g) {
    this.g = g; this.on = !/[?&]fog=0\b/.test(location.search);
    this.vis = new Uint8Array(N * N); this.exp = new Uint8Array(N * N); this.disp = new Float32Array(N * N).fill(A_UNEXP); this.t = 1;
    this.data = new Uint8Array(N * N * 4); for (let o = 0; o < this.data.length; o += 4) { this.data[o] = this.data[o + 1] = this.data[o + 2] = 255; this.data[o + 3] = A_UNEXP * 255; } this.tex = new THREE.DataTexture(this.data, N, N, THREE.RGBAFormat);
    this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter; this.tex.needsUpdate = true;
    this.mat = new THREE.MeshBasicMaterial({ color: 0x162230, transparent: true, map: this.tex, // alpha from the map's A channel (WebGPU ignored a DataTexture alphaMap)
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, toneMapped: false, fog: false });
    this.mesh = new THREE.Mesh(g.terrain.mesh.geometry, this.mat); this.mesh.renderOrder = 1; this.mesh.position.y = 0.06; this.mesh.visible = this.on; g.scene.add(this.mesh); // small lift: WebGPU ignores polygonOffset on equal depth
    if (g.terrain.water) { this.wmesh = new THREE.Mesh(new THREE.PlaneGeometry(MAP, MAP), this.mat); this.wmesh.position.z = 0.04; this.wmesh.renderOrder = 2; this.wmesh.visible = this.on; g.terrain.water.add(this.wmesh); } // lakes: same fog on the water surface (follows floods)
    this.props = []; // trees, rocks, bushes, grass (instanced): tinted by the same smoothed fog value through instanceColor
    for (const im of (g.terrain.instanced || [])) {
      if (!im.instanceColor) continue; const n = im.count, cells = new Int32Array(n), m4 = new THREE.Matrix4(), v = new THREE.Vector3();
      for (let i = 0; i < n; i++) { im.getMatrixAt(i, m4); v.setFromMatrixPosition(m4); cells[i] = this.cellOf(v.x, v.z); }
      this.props.push({ im, cells, base: im.instanceColor.array.slice(), last: new Uint8Array(n).fill(255) });
    }
    this.propT = 0;
    this.mm = document.createElement('canvas'); this.mm.width = this.mm.height = N; this.mmx = this.mm.getContext('2d'); this.mmImg = this.mmx.createImageData(N, N);
  }
  sight(e) { const d = e.def; if (e.isBuilding) return d.turret || d.range ? (d.range || 10) + 4 : Math.max(10, e.r * 3 + 6); return Math.max(10, (d.range || 0) + 5) + (d.fly ? 4 : 0); }
  cellOf(x, z) { const i = Math.floor((x + MAP / 2) / CELL), k = Math.floor((z + MAP / 2) / CELL); return i < 0 || k < 0 || i >= N || k >= N ? -1 : k * N + i; }
  visibleAt(p) { if (!this.on) return true; const c = this.cellOf(p.x, p.z); return c >= 0 && this.vis[c] === 1; }
  exploredAt(p) { if (!this.on) return true; const c = this.cellOf(p.x, p.z); return c >= 0 && this.exp[c] === 1; }
  recompute() {
    const g = this.g, me = g.me, vis = this.vis; vis.fill(0);
    for (const e of g.entities) {
      if (e.dead || e.team !== me || (e.isBuilding && e.constructing && e.progress < 0.05)) continue;
      const r = this.sight(e), ci = (e.pos.x + MAP / 2) / CELL, ck = (e.pos.z + MAP / 2) / CELL, rc = r / CELL, r2 = rc * rc;
      const i0 = Math.max(0, Math.floor(ci - rc)), i1 = Math.min(N - 1, Math.ceil(ci + rc)), k0 = Math.max(0, Math.floor(ck - rc)), k1 = Math.min(N - 1, Math.ceil(ck + rc));
      for (let k = k0; k <= k1; k++) { const dk = k + 0.5 - ck, row = k * N; for (let i = i0; i <= i1; i++) { const di = i + 0.5 - ci; if (di * di + dk * dk <= r2) { vis[row + i] = 1; this.exp[row + i] = 1; } } }
    }
    // enemy visibility: units only while in sight; buildings once explored (last seen)
    for (const e of g.entities) {
      if (e.dead || e.team === me) { if (e.fogHidden) { e.fogHidden = false; e.mesh.visible = true; } continue; }
      const c = this.cellOf(e.pos.x, e.pos.z), seen = c >= 0 && (vis[c] === 1 || (e.isBuilding && (e.seenOnce || false)));
      if (c >= 0 && vis[c] === 1 && e.isBuilding) e.seenOnce = true;
      const hide = this.on && !g.over && !seen; if (hide !== !!e.fogHidden) { e.fogHidden = hide; e.mesh.visible = !hide; if (hide && g.selected.has(e)) { g.selected.delete(e); e.mesh.userData.ring.visible = false; } }
    }
  }
  update(dt) {
    if (!this.on) return; const g = this.g;
    if (!this.mesh.parent) g.scene.add(this.mesh); // the WebGPU boot path drops it once; re-attach
    if (g.over) { this.mesh.visible = false; if (this.wmesh) this.wmesh.visible = false; if (!this.propsReset) { this.propsReset = true; this.tintProps(true); } return; }
    this.t += dt; if (this.t >= 0.2) { this.t = 0; this.recompute(); }
    const k = Math.min(1, dt * 6), d = this.disp, data = this.data, vis = this.vis, exp = this.exp; let ch = false;
    for (let c = 0; c < N * N; c++) {
      const want = vis[c] ? 0 : exp[c] ? A_EXP : A_UNEXP, v = d[c] + (want - d[c]) * k; if (Math.abs(v - d[c]) < 0.002) continue; d[c] = v; ch = true;
      const i = c % N, kk = (c / N) | 0, o = ((N - 1 - kk) * N + i) * 4; data[o + 3] = v * 255; // map alpha; texture rows run opposite to world z
    }
    if (ch) this.tex.needsUpdate = true;
    if ((this.propT -= dt) <= 0) { this.propT = 0.1; this.tintProps(false); }
  }
  // props darken with the overlay: visible 1.0, explored ~0.5, unexplored ~0.14 (1 - overlay alpha)
  tintProps(reset) {
    const d = this.disp;
    for (const P of this.props) {
      const a = P.im.instanceColor.array, b = P.base, cells = P.cells, last = P.last; let ch = false;
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i], f = reset || c < 0 ? 1 : 1 - d[c], q = Math.round(f * 255); if (Math.abs(q - last[i]) < 4 && !(reset && q !== last[i])) continue;
        last[i] = q; const o = i * 3; a[o] = b[o] * f; a[o + 1] = b[o + 1] * f; a[o + 2] = b[o + 2] * f; ch = true;
      }
      if (ch) P.im.instanceColor.needsUpdate = true;
    }
  }
  drawMinimap(ctx, W) { // dims explored, blacks out unexplored
    if (!this.on || this.g.over) return; const px = this.mmImg.data, vis = this.vis, exp = this.exp;
    for (let c = 0; c < N * N; c++) { const o = c * 4; px[o] = 3; px[o + 1] = 6; px[o + 2] = 10; px[o + 3] = vis[c] ? 0 : exp[c] ? 120 : 225; }
    this.mmx.putImageData(this.mmImg, 0, 0); ctx.imageSmoothingEnabled = true; ctx.drawImage(this.mm, 0, 0, W, W);
  }
}

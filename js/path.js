// Grid navigation for ground units: static terrain mask (water, steep slopes, map edge) + dynamic structure layer
// (buildings, walls, gates). Gates are open for their own team and solid for everyone else. A* (8-way, no corner
// cutting) with a per-tick budget, line-of-sight string pulling for smooth paths, and a spatial-hash separation pass.
import { heightAt, CRATERS } from './terrain.js';

export const CELL = 1.5, LIM = 92, N = Math.ceil(LIM * 2 / CELL), WATER_Y = -1.7, MAX_SLOPE = 0.85;
const SQ2 = Math.SQRT2;

export class Nav {
  constructor() {
    this.terrain = new Uint8Array(N * N); // 1 = water/steep/edge
    this.solid = new Int16Array(N * N);   // 0 free, -1 solid structure, team+1 = gate owned by that team
    this.ver = 1; this.sig = ''; this.budget = 0; this.stats = { searches: 0, expanded: 0, fails: 0 };
    this.g = new Float32Array(N * N); this.seen = new Uint32Array(N * N); this.par = new Int32Array(N * N); this.closed = new Uint32Array(N * N); this.stamp = 0;
    this.heap = new Int32Array(N * N * 2); this.hf = new Float32Array(N * N * 2);
    this.buildTerrain();
  }
  cx(x) { return Math.max(0, Math.min(N - 1, Math.floor((x + LIM) / CELL))); }
  wx(i) { return -LIM + (i + 0.5) * CELL; }
  idx(x, z) { return this.cz(z) * N + this.cx(x); }
  cz(z) { return this.cx(z); }
  buildTerrain() {
    const t = this.terrain;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = this.wx(i), z = this.wx(j), h = heightAt(x, z), s = CELL * 0.5;
      let blocked = h < WATER_Y || i === 0 || j === 0 || i === N - 1 || j === N - 1;
      if (!blocked) {
        const hs = [heightAt(x + s, z), heightAt(x - s, z), heightAt(x, z + s), heightAt(x, z - s)];
        const slope = Math.max(Math.abs(hs[0] - hs[1]), Math.abs(hs[2] - hs[3])) / CELL;
        blocked = slope > MAX_SLOPE || Math.min(...hs) < WATER_Y;
      }
      t[j * N + i] = blocked ? 1 : 0;
    }
    this.craters = CRATERS.length;
  }
  // rebuild the structure layer when the set of structures changes (cheap signature check)
  sync(entities) {
    let sig = '', bs = [];
    for (const e of entities) if (e.isBuilding && !e.dead) { bs.push(e); sig += e.id + (e.gateOpen ? 'o' : '') + ','; }
    if (CRATERS.length !== this.craters) { this.buildTerrain(); sig += '!'; }
    if (sig === this.sig) return; this.sig = sig; this.ver++;
    const s = this.solid; s.fill(0);
    for (const b of bs) {
      if (b.def.seg) { this.markSeg(b); continue; }
      const R = Math.max(0.6, b.r - 0.3), i0 = this.cx(b.pos.x - R), i1 = this.cx(b.pos.x + R), j0 = this.cx(b.pos.z - R), j1 = this.cx(b.pos.z + R);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.hypot(this.wx(i) - b.pos.x, this.wx(j) - b.pos.z) <= R) s[j * N + i] = -1;
    }
  }
  // walls & gates: a 6-unit segment along their yaw, ~1.6 units thick
  markSeg(b) {
    const a = b.yaw || 0, ux = Math.cos(a), uz = -Math.sin(a), half = b.def.len / 2 + 0.2, th = (b.def.thick || 1.6) / 2;
    const v = b.def.gate ? b.team + 1 : -1, s = this.solid, R = half + th;
    for (let j = this.cx(b.pos.z - R); j <= this.cx(b.pos.z + R); j++) for (let i = this.cx(b.pos.x - R); i <= this.cx(b.pos.x + R); i++) {
      const dx = this.wx(i) - b.pos.x, dz = this.wx(j) - b.pos.z, along = dx * ux + dz * uz, across = -dx * uz + dz * ux;
      if (Math.abs(along) <= half && Math.abs(across) <= th + CELL * 0.35) { const k = j * N + i; if (s[k] !== -1) s[k] = v; }
    }
  }
  free(k, team) { if (this.terrain[k]) return false; const s = this.solid[k]; return s === 0 || s === team + 1; }
  freeAt(x, z, team) { return this.free(this.idx(x, z), team); }
  nearestFree(k, team, maxR = 12) {
    if (this.free(k, team)) return k; const i0 = k % N, j0 = (k / N) | 0;
    for (let r = 1; r <= maxR; r++) { let best = -1, bd = 1e9;
      for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i++) {
        if (i < 0 || j < 0 || i >= N || j >= N || (Math.abs(i - i0) !== r && Math.abs(j - j0) !== r)) continue;
        const kk = j * N + i; if (this.free(kk, team)) { const d = (i - i0) ** 2 + (j - j0) ** 2; if (d < bd) { bd = d; best = kk; } }
      }
      if (best >= 0) return best; }
    return -1;
  }
  // straight walkable line (supercover-ish sampling every 0.4 cells)
  los(ax, az, bx, bz, team) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / (CELL * 0.4));
    for (let s = 1; s <= n; s++) { const t = s / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      if (!this.freeAt(x, z, team) || !this.freeAt(x + 0.45, z, team) || !this.freeAt(x - 0.45, z, team) || !this.freeAt(x, z + 0.45, team) || !this.freeAt(x, z - 0.45, team)) return false; }
    return true;
  }
  find(sx, sz, gx, gz, team, maxExp = 9000) {
    let s = this.nearestFree(this.idx(sx, sz), team, 4), goal = this.nearestFree(this.idx(gx, gz), team, 14);
    if (s < 0 || goal < 0) return null;
    this.stats.searches++;
    const st = ++this.stamp, g = this.g, seen = this.seen, par = this.par, closed = this.closed, H = this.heap, F = this.hf;
    const gi = goal % N, gj = (goal / N) | 0;
    const hfun = k => { const dx = Math.abs(k % N - gi), dz = Math.abs(((k / N) | 0) - gj); return (dx + dz + (SQ2 - 2) * Math.min(dx, dz)) * 1.001; };
    let n = 0; const push = (k, f) => { let i = n++; while (i > 0) { const p = (i - 1) >> 1; if (F[p] <= f) break; H[i] = H[p]; F[i] = F[p]; i = p; } H[i] = k; F[i] = f; };
    const pop = () => { const top = H[0], lk = H[--n], lf = F[n]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && F[c + 1] < F[c]) c++; if (F[c] >= lf) break; H[i] = H[c]; F[i] = F[c]; i = c; } H[i] = lk; F[i] = lf; return top; };
    g[s] = 0; seen[s] = st; par[s] = -1; push(s, hfun(s));
    let best = s, bestH = hfun(s), exp = 0;
    while (n > 0) {
      const k = pop(); if (closed[k] === st) continue; closed[k] = st;
      if (k === goal) { best = k; break; }
      const hk = hfun(k); if (hk < bestH) { bestH = hk; best = k; }
      if (++exp > maxExp) break;
      const i = k % N, j = (k / N) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
        const nk = nj * N + ni; if (closed[nk] === st || !this.free(nk, team)) continue;
        if (di && dj && (!this.free(j * N + ni, team) || !this.free(nj * N + i, team))) continue; // no corner cutting
        const ng = g[k] + (di && dj ? SQ2 : 1);
        if (seen[nk] !== st || ng < g[nk]) { seen[nk] = st; g[nk] = ng; par[nk] = k; push(nk, ng + hfun(nk)); }
      }
    }
    this.stats.expanded += exp; if (best !== goal) this.stats.fails++;
    const cells = []; for (let k = best; k >= 0; k = par[k]) cells.push(k); cells.reverse();
    // string pulling: keep only the points needed to stay in line of sight
    const pts = cells.map(k => ({ x: this.wx(k % N), z: this.wx((k / N) | 0) }));
    if (best === goal && this.free(this.idx(gx, gz), team)) pts.push({ x: gx, z: gz });
    const out = []; let a = { x: sx, z: sz }, i = 0;
    while (i < pts.length) { let j = pts.length - 1; while (j > i && !this.los(a.x, a.z, pts[j].x, pts[j].z, team)) j--; out.push(pts[j]); a = pts[j]; i = j + 1; }
    return { pts: out, complete: best === goal };
  }
  // next point to head for. Repaths when the goal moves, the grid changes, or the unit stops making progress.
  steer(u, p, time) {
    const team = u.team, dist = Math.hypot(p.x - u.pos.x, p.z - u.pos.z);
    if (dist < 7 && this.los(u.pos.x, u.pos.z, p.x, p.z, team)) { u.nav = null; return p; }
    let nv = u.nav;
    const moved = nv && Math.hypot(nv.gx - p.x, nv.gz - p.z) > Math.max(2.5, dist * 0.2);
    if (nv && nv.pts && (time - nv.lastProg > 2.5)) nv.pts = null; // stuck: try again
    if (!nv || moved || nv.ver !== this.ver || !nv.pts) {
      if (this.budget <= 0) return nv && nv.pts ? nv.pts[nv.i] : p;
      this.budget--; const r = this.find(u.pos.x, u.pos.z, p.x, p.z, team);
      nv = u.nav = { gx: p.x, gz: p.z, ver: this.ver, pts: r ? r.pts : [{ x: p.x, z: p.z }], complete: r ? r.complete : false, i: 0, lastProg: time, bestD: 1e9 };
    }
    const pts = nv.pts;
    while (nv.i < pts.length - 1 && Math.hypot(pts[nv.i].x - u.pos.x, pts[nv.i].z - u.pos.z) < 1.0) { nv.i++; nv.bestD = 1e9; }
    if (nv.i < pts.length - 1 && this.los(u.pos.x, u.pos.z, pts[nv.i + 1].x, pts[nv.i + 1].z, team)) { nv.i++; nv.bestD = 1e9; }
    const last = nv.i >= pts.length - 1, w = last && Math.hypot(pts[nv.i].x - u.pos.x, pts[nv.i].z - u.pos.z) < 1.0 ? p : pts[nv.i];
    const dw = Math.hypot(w.x - u.pos.x, w.z - u.pos.z); if (dw < nv.bestD - 0.3) { nv.bestD = dw; nv.lastProg = time; }
    return w;
  }
}

// Ages mode: construction visuals. Foundation outline -> scaffolding -> rising build reveal with dust -> finished.
// Self-contained: nothing runs until attachConstruction(game) (or new ConstructionFX(game)) is called.
// No ShaderMaterial, no clipping planes (no new shader programs): the reveal uses a Y-scale from the ground + dust ring.
import { THREE } from './T.js';
import { heightAt } from './terrain.js';
import { AGES_EVENTS, emitAges } from './ages-events.js';

const clamp01 = v => Math.max(0, Math.min(1, v));
const easeOut = k => 1 - (1 - k) * (1 - k);
const easeIn = k => k * k;

function accentColor() {
  try { const c = getComputedStyle(document.body).getPropertyValue('--accent').trim(); if (c) return new THREE.Color(c); } catch (e) {}
  return new THREE.Color(0x2fb8ff);
}

// soft dust ring texture (normal blended, tan) drawn once
let ringTex = null;
function dustRingTex() {
  if (ringTex) return ringTex;
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(64, 64, 30, 64, 64, 63);
  g.addColorStop(0, 'rgba(214,196,160,0)'); g.addColorStop(0.62, 'rgba(214,196,160,0.55)');
  g.addColorStop(0.82, 'rgba(236,224,196,0.95)'); g.addColorStop(1, 'rgba(214,196,160,0)');
  c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  ringTex = new THREE.CanvasTexture(cv); ringTex.colorSpace = THREE.SRGBColorSpace; return ringTex;
}

export class ConstructionFX {
  constructor(game, opts = {}) {
    this.game = game; this.scene = opts.scene || game.scene; this.fx = opts.fx || game.fx;
    this.sites = new Map(); this.nextId = 1; this.rings = []; this.drops = [];
    this.accent = opts.accent ? new THREE.Color(opts.accent) : accentColor();
    this.emitAudio = opts.emitAudio !== false; // binder sets false when it forwards the logic's own events to audio
    this.poleGeo = new THREE.CylinderGeometry(0.07, 0.08, 1, 6);
    this.plankGeo = new THREE.BoxGeometry(1, 0.07, 0.28);
    this.wood = new THREE.MeshStandardMaterial({ color: 0x8a6238, roughness: 0.9, metalness: 0 });
    this.woodLight = new THREE.MeshStandardMaterial({ color: 0xb08a55, roughness: 0.88, metalness: 0 });
    this.stakeMat = new THREE.MeshBasicMaterial({ color: 0xd8b27a });
    this.lineMat = new THREE.LineBasicMaterial({ color: 0xe8d2a0, transparent: true, opacity: 0.9 });
    this.ringGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this._hook();
  }

  // Drive updates from the game loop without editing game.js: wrap updateVisuals once.
  _emit(name, detail) { if (this.emitAudio) emitAges(name, detail); }

  _hook() {
    const g = this.game; if (!g || g.__agesConstructionHook) return;
    g.__agesConstructionHook = this;
    const orig = g.updateVisuals.bind(g);
    g.updateVisuals = (dt) => { orig(dt); try { this.update(dt); } catch (e) { console.warn('[construction-fx]', e); } };
  }

  _footprint(fp, mesh) {
    fp = fp || {};
    let w = fp.w ?? fp.width, d = fp.d ?? fp.depth;
    if (fp.r != null && w == null) { w = d = fp.r * 2; }
    if (w == null || d == null) {
      const bb = new THREE.Box3().setFromObject(mesh); const s = bb.getSize(new THREE.Vector3());
      w = w ?? Math.max(2, s.x * 1.15); d = d ?? Math.max(2, s.z * 1.15);
    }
    const c = fp.center || mesh.getWorldPosition(new THREE.Vector3());
    const gy = fp.y ?? heightAt(c.x, c.z);
    return { w, d, x: c.x, z: c.z, y: gy, rot: fp.rot || 0 };
  }

  /**
   * Start a construction site.
   * buildingMesh: the finished building (Object3D). It is hidden/revealed by this system.
   * footprint: {w, d} or {r}, optional center {x,z}, y, rot, builders: [Vector3|{x,z}], accent.
   * buildTime: seconds; if > 0 the site advances on its own and completes at the end (unless opts.auto === false).
   * returns id
   */
  begin(buildingMesh, footprint, buildTime = 0, opts = {}) {
    if (!buildingMesh) return null;
    const f = this._footprint(footprint, buildingMesh);
    const id = this.nextId++;
    const root = new THREE.Group(); root.position.set(f.x, f.y, f.z); root.rotation.y = f.rot; this.scene.add(root);

    // foundation: outline + corner stakes
    const hw = f.w / 2, hd = f.d / 2;
    const pts = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd], [-hw, -hd]].map(([x, z]) => new THREE.Vector3(x, 0.06, z));
    const outline = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), this.lineMat.clone());
    root.add(outline);
    const stakes = new THREE.Group();
    for (const [x, z] of pts.slice(0, 4)) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.7, 0.12), this.stakeMat); s.position.set(x, 0.35, z); stakes.add(s); }
    // foundation slab (packed earth)
    const slab = new THREE.Mesh(new THREE.PlaneGeometry(f.w, f.d).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6b5a42, roughness: 1 }));
    slab.position.y = 0.03; slab.receiveShadow = true; root.add(slab, stakes);

    // scaffolding: instanced poles at corners + mid edges, planks as decks at levels
    const bb = new THREE.Box3().setFromObject(buildingMesh); const size = bb.getSize(new THREE.Vector3());
    const H = Math.max(2.2, (isFinite(size.y) ? size.y : 3) + 0.6);
    const polePos = [];
    const nx = Math.max(1, Math.round(f.w / 3)), nz = Math.max(1, Math.round(f.d / 3));
    for (let i = 0; i <= nx; i++) { const x = -hw + (f.w * i) / nx; polePos.push([x, -hd], [x, hd]); }
    for (let j = 1; j < nz; j++) { const z = -hd + (f.d * j) / nz; polePos.push([-hw, z], [hw, z]); }
    const poles = new THREE.InstancedMesh(this.poleGeo, this.wood, polePos.length);
    poles.castShadow = true; poles.frustumCulled = false; root.add(poles);
    const levels = Math.max(1, Math.min(3, Math.round(H / 2.2)));
    const plankList = [];
    for (let L = 1; L <= levels; L++) {
      const y = (H * L) / (levels + 0.35);
      for (let i = 0; i < nx; i++) { const x = -hw + (f.w * (i + 0.5)) / nx; plankList.push({ x, y, z: -hd - 0.05, ry: 0, len: f.w / nx + 0.2 }); plankList.push({ x, y, z: hd + 0.05, ry: 0, len: f.w / nx + 0.2 }); }
      for (let j = 0; j < nz; j++) { const z = -hd + (f.d * (j + 0.5)) / nz; plankList.push({ x: -hw - 0.05, y, z, ry: Math.PI / 2, len: f.d / nz + 0.2 }); plankList.push({ x: hw + 0.05, y, z, ry: Math.PI / 2, len: f.d / nz + 0.2 }); }
      // cross braces on the long sides
      for (const z of [-hd - 0.12, hd + 0.12]) plankList.push({ x: 0, y: y - 0.9, z, ry: 0, len: Math.hypot(f.w, 1.6), rz: Math.atan2(1.6, f.w) * (L % 2 ? 1 : -1), brace: true });
    }
    const planks = new THREE.InstancedMesh(this.plankGeo, this.woodLight, Math.max(1, plankList.length));
    planks.castShadow = true; planks.frustumCulled = false; planks.count = plankList.length; root.add(planks);

    // building reveal state
    const base = { scale: buildingMesh.scale.clone(), pos: buildingMesh.position.clone(), visible: buildingMesh.visible };
    if (opts.fullScale) base.scale.copy(opts.fullScale); else if (buildingMesh.userData && buildingMesh.userData.agesConstructing) base.scale.y = 1;
    const localMinY = isFinite(bb.min.y) ? bb.min.y - buildingMesh.getWorldPosition(new THREE.Vector3()).y : 0;
    buildingMesh.visible = false;

    const site = {
      id, mesh: buildingMesh, root, f, H, p: 0, buildTime, auto: buildTime > 0 && opts.auto !== false, t: 0,
      outline, stakes, slab, poles, polePos, planks, plankList, levels, base, localMinY,
      builders: ((footprint && footprint.builders) || opts.builders || []).map(b => b.clone ? b.clone() : new THREE.Vector3(b.x, b.y ?? heightAt(b.x, b.z), b.z)),
      hammerT: 0, dustT: 0, stage: 'foundation', done: false, finish: null, accent: opts.accent ? new THREE.Color(opts.accent) : this.accent,
      onStage: opts.onStage || null,
    };
    this.sites.set(id, site);
    this._apply(site);
    // foundation dust
    this._dustRing(f, Math.max(f.w, f.d) * 0.9, 0.9, 0xd8c8a4);
    this._emit(AGES_EVENTS.buildStart, { id, type: opts.type, tier: opts.tier, landmark: opts.landmark, age: opts.age, pos: { x: f.x, y: f.y, z: f.z } });
    return id;
  }

  /** Set 0..1 progress. Stages: foundation <0.12, scaffolding <0.32, reveal <1. */
  progress(id, p) {
    const s = this.sites.get(id); if (!s || s.done) return;
    s.p = clamp01(p); this._apply(s);
    this._emit(AGES_EVENTS.buildProgress, { id, progress: s.p, active: true, pos: { x: s.f.x, y: s.f.y, z: s.f.z } });
    if (s.p >= 1) this.complete(id);
  }

  setBuilders(id, list) { const s = this.sites.get(id); if (s) s.builders = list.map(b => b.clone ? b.clone() : new THREE.Vector3(b.x, b.y ?? heightAt(b.x, b.z), b.z)); }

  /** One hammer hit: small dust puff + 2 chips at a builder position. */
  hammer(pos) {
    const fx = this.fx; if (!fx || !pos) return;
    const y = (pos.y ?? heightAt(pos.x, pos.z));
    for (let i = 0; i < 3; i++) fx.spawn(false, new THREE.Vector3(pos.x + (Math.random() - .5) * .4, y + 0.25 + Math.random() * .3, pos.z + (Math.random() - .5) * .4), { vel: new THREE.Vector3((Math.random() - .5) * 1.2, 0.7 + Math.random() * .6, (Math.random() - .5) * 1.2), life: 0.7 + Math.random() * .4, s0: 0.25, s1: 0.9, a: 0.5, c0: 0xc9b48c, c1: 0xd9cdb2, drag: 2 });
    for (let i = 0; i < 2; i++) fx.spawn(false, new THREE.Vector3(pos.x, y + 0.5, pos.z), { vel: new THREE.Vector3((Math.random() - .5) * 3, 1.5 + Math.random() * 1.5, (Math.random() - .5) * 3), life: 0.5, s0: 0.09, s1: 0.07, a: 1, c0: 0xd9b27a, c1: 0xa67c4a, grav: 12, drag: 0.2, vr: 8 });
  }

  complete(id) {
    const s = this.sites.get(id); if (!s || s.done) return;
    s.done = true; s.p = 1;
    s.mesh.visible = s.base.visible; s.mesh.scale.copy(s.base.scale); s.mesh.position.copy(s.base.pos);
    s.finish = { t: 0 };
    this._emit(AGES_EVENTS.buildComplete, { id, pos: { x: s.f.x, y: s.f.y, z: s.f.z } });
    this._stage(s, 'finished');
    const c = new THREE.Vector3(s.f.x, s.f.y, s.f.z);
    this._dustRing(s.f, Math.max(s.f.w, s.f.d) * 1.5, 1.1, 0xe2d3b0);
    this._flashRing(s.f, Math.max(s.f.w, s.f.d) * 1.3, 0.7, s.accent);
    if (this.fx) { for (let i = 0; i < 10; i++) this.fx.dust(c, Math.max(s.f.w, s.f.d) * 0.5); this.fx.flash(c, 1.2, 0.25, s.accent.getHex()); }
    // scaffolding drops away
    this._dropScaffold(s);
  }

  /** Cancel/remove a site without the completion pop. */
  cancel(id) { const s = this.sites.get(id); if (!s) return; this._emit(AGES_EVENTS.buildStop, { id }); this._restoreMesh(s); this._disposeSite(s); }

  _restoreMesh(s) { s.mesh.visible = s.base.visible; s.mesh.scale.copy(s.base.scale); s.mesh.position.copy(s.base.pos); }

  _stage(s, name) { if (s.stage !== name) { s.stage = name; if (s.onStage) try { s.onStage(name, s.id); } catch (e) {} } }

  _apply(s) {
    const p = s.p;
    // foundation grows in over first 8%
    const fk = 0.55 + 0.45 * clamp01(p / 0.08); // foundation outline is visible from the moment the site begins s.outline.material.opacity = 0.9 * fk; s.stakes.scale.y = Math.max(0.001, fk); s.slab.scale.set(Math.max(0.001, fk), 1, Math.max(0.001, fk));
    // scaffolding rises 8% -> 32%, stays until complete
    const sk = easeOut(clamp01((p - 0.08) / 0.24));
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    s.polePos.forEach(([x, z], i) => {
      const h = Math.max(0.001, s.H * sk); v.set(x, h / 2, z); sc.set(1, h, 1); q.identity(); m.compose(v, q, sc); s.poles.setMatrixAt(i, m);
    });
    s.poles.instanceMatrix.needsUpdate = true; s.poles.visible = sk > 0.01;
    s.plankList.forEach((pl, i) => {
      const lk = clamp01((sk * s.H - pl.y + 0.6) / 0.6); // planks appear as the poles pass their height
      v.set(pl.x, pl.y, pl.z); e.set(0, pl.ry, pl.rz || 0); q.setFromEuler(e); sc.set(pl.len * Math.max(0.001, lk), 1, 1); m.compose(v, q, sc); s.planks.setMatrixAt(i, m);
    });
    s.planks.instanceMatrix.needsUpdate = true; s.planks.visible = sk > 0.05;
    if (p < 0.08) this._stage(s, 'foundation'); else if (p < 0.32) this._stage(s, 'scaffolding'); else this._stage(s, 'building');
    // building reveal 32% -> 100%: Y-scale from the ground
    const rk = clamp01((p - 0.32) / 0.68);
    const mesh = s.mesh;
    if (rk <= 0) { mesh.visible = false; return; }
    mesh.visible = s.base.visible;
    const ky = Math.max(0.001, easeOut(rk));
    mesh.scale.set(s.base.scale.x, s.base.scale.y * ky, s.base.scale.z);
    // keep the bottom planted if the pivot is not at the base
    mesh.position.copy(s.base.pos); mesh.position.y = s.base.pos.y + s.localMinY * s.base.scale.y * (1 - ky);
  }

  _dustRing(f, size, life, col) {
    const m = new THREE.MeshBasicMaterial({ map: dustRingTex(), color: col, transparent: true, depthWrite: false, opacity: 0.9 });
    const me = new THREE.Mesh(this.ringGeo, m); me.position.set(f.x, f.y + 0.12, f.z); me.renderOrder = 2; this.scene.add(me);
    this.rings.push({ me, t: 0, life, size, kind: 'dust' });
  }
  _flashRing(f, size, life, col) {
    if (this.fx && this.fx.ring) { this.fx.ring(new THREE.Vector3(f.x, f.y, f.z), size, life, col.getHex()); return; }
  }

  _dropScaffold(s) {
    // detach poles/planks into world-space falling pieces (simple meshes cloned from instances)
    const pieces = [];
    const collect = (im, n) => { const m = new THREE.Matrix4(), wp = new THREE.Vector3(), wq = new THREE.Quaternion(), ws = new THREE.Vector3(); im.updateWorldMatrix(true, false);
      for (let i = 0; i < n; i++) { im.getMatrixAt(i, m); m.premultiply(im.matrixWorld); m.decompose(wp, wq, ws); if (ws.y < 0.01 && ws.x < 0.01) continue;
        const me = new THREE.Mesh(im.geometry, im.material); me.position.copy(wp); me.quaternion.copy(wq); me.scale.copy(ws); me.castShadow = true; this.scene.add(me);
        const out = new THREE.Vector3(wp.x - s.f.x, 0, wp.z - s.f.z); if (out.lengthSq() < 0.01) out.set(Math.random() - .5, 0, Math.random() - .5); out.normalize();
        pieces.push({ me, vel: out.multiplyScalar(1.2 + Math.random() * 1.6).setY(0.5 + Math.random()), spin: new THREE.Vector3((Math.random() - .5) * 5, (Math.random() - .5) * 3, (Math.random() - .5) * 5), delay: Math.random() * 0.25, t: 0 }); } };
    collect(s.poles, s.polePos.length); collect(s.planks, s.plankList.length);
    s.poles.visible = false; s.planks.visible = false;
    this.drops.push({ pieces, t: 0, site: s });
  }

  _disposeSite(s) {
    this.scene.remove(s.root);
    s.root.traverse(o => { if (o.geometry && o.geometry !== this.poleGeo && o.geometry !== this.plankGeo) o.geometry.dispose(); if (o.material && o.material !== this.wood && o.material !== this.woodLight && o.material !== this.stakeMat) o.material.dispose(); });
    this.sites.delete(s.id);
  }

  update(dt) {
    for (const s of this.sites.values()) {
      if (!s.done) {
        s.t += dt;
        if (s.auto) { s.p = clamp01(s.t / s.buildTime); this._apply(s);
          if (s.t - (s.evT || 0) > 0.5) { s.evT = s.t; this._emit(AGES_EVENTS.buildProgress, { id: s.id, progress: s.p, active: true, pos: { x: s.f.x, y: s.f.y, z: s.f.z } }); }
          if (s.p >= 1) { this.complete(s.id); continue; } }
        // hammer dust at builders while scaffolding/building
        if (s.p > 0.08) {
          s.hammerT -= dt;
          if (s.hammerT <= 0) {
            s.hammerT = 0.28 + Math.random() * 0.25;
            const list = s.builders.length ? s.builders : null;
            if (list) { const b = list[(Math.random() * list.length) | 0]; this.hammer(b); }
            else { const a = Math.random() * 6.283, hw = s.f.w / 2 + 0.5, hd = s.f.d / 2 + 0.5; const x = s.f.x + Math.cos(a) * hw, z = s.f.z + Math.sin(a) * hd; this.hammer(new THREE.Vector3(x, heightAt(x, z), z)); }
          }
        }
        // dust ring rides up with the reveal line
        if (s.stage === 'building') { s.dustT -= dt; if (s.dustT <= 0) { s.dustT = 0.45; const rk = clamp01((s.p - 0.32) / 0.68); const a = Math.random() * 6.283; const x = s.f.x + Math.cos(a) * s.f.w * 0.5, z = s.f.z + Math.sin(a) * s.f.d * 0.5;
            if (this.fx) this.fx.spawn(false, new THREE.Vector3(x, s.f.y + rk * s.H * 0.8, z), { vel: new THREE.Vector3(Math.cos(a) * 0.8, -0.6, Math.sin(a) * 0.8), life: 1.0, s0: 0.4, s1: 1.3, a: 0.4, c0: 0xc4b08a, c1: 0xd8ccb0, drag: 1.2 }); } }
      } else if (s.finish) {
        // completion pop: scale bounce
        const f = s.finish; f.t += dt; const k = Math.min(1, f.t / 0.55);
        const b = 1 + 0.10 * Math.sin(k * Math.PI) * (1 - k * 0.3) + (k < 0.5 ? 0 : 0.03 * Math.sin((k - 0.5) * Math.PI * 4) * (1 - k));
        s.mesh.scale.set(s.base.scale.x * b, s.base.scale.y * (1 + (b - 1) * 0.6), s.base.scale.z * b);
        // fade foundation
        s.outline.material.opacity = Math.max(0, 0.9 * (1 - f.t / 0.6));
        if (f.t > 1.4) { s.mesh.scale.copy(s.base.scale); this._disposeSite(s); }
      }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.t += dt; const k = r.t / r.life;
      if (k >= 1) { this.scene.remove(r.me); r.me.material.dispose(); this.rings.splice(i, 1); continue; }
      r.me.scale.setScalar(0.2 + r.size * easeOut(k)); r.me.material.opacity = 0.9 * (1 - k) * Math.min(1, k * 8);
    }
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]; d.t += dt;
      for (const pc of d.pieces) {
        if (d.t < pc.delay) continue; pc.t += dt;
        pc.vel.y -= 14 * dt; pc.me.position.addScaledVector(pc.vel, dt); pc.me.rotation.x += pc.spin.x * dt; pc.me.rotation.z += pc.spin.z * dt;
        const g = heightAt(pc.me.position.x, pc.me.position.z) + 0.06;
        if (pc.me.position.y < g) { pc.me.position.y = g; pc.vel.set(0, 0, 0); pc.spin.set(0, 0, 0); if (!pc.landed) { pc.landed = true; if (this.fx && Math.random() < 0.35) this.fx.dust(pc.me.position, 0.3); } }
        if (pc.t > 2.2) { const k = Math.min(1, (pc.t - 2.2) / 0.6); pc.me.scale.multiplyScalar(1); pc.me.position.y = g - k * 0.6; }
      }
      if (d.t > 2.9) { for (const pc of d.pieces) this.scene.remove(pc.me); this.drops.splice(i, 1); }
    }
  }
}

let singleton = null;
function ensure(game) { if (!singleton || (game && singleton.game !== game)) singleton = new ConstructionFX(game || window.game); return singleton; }
/** Attach to a game and expose window.Construction. Safe to call more than once. */
export function attachConstruction(game) { const c = ensure(game); window.Construction = api; return c; }
export const Construction = {
  attach: attachConstruction,
  begin: (...a) => ensure().begin(...a),
  progress: (...a) => ensure().progress(...a),
  complete: (...a) => ensure().complete(...a),
  cancel: (...a) => ensure().cancel(...a),
  hammer: (...a) => ensure().hammer(...a),
  setBuilders: (...a) => ensure().setBuilders(...a),
  get instance() { return singleton; },
};
const api = Construction;

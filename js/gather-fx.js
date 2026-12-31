// Ages mode: gathering VFX (wood, berries, deer, farms, stone, ore) + tree fall.
// Reuses the existing FX particle pools in js/fx.js (MAXP 1100) through fx.spawn / fx.ring / fx.dust. No edits to fx.js.
// Nothing runs until attachGatherFX(game) is called.
import { THREE } from './T.js';
import { heightAt } from './terrain.js';
import { AGES_EVENTS, emitAges } from './ages-events.js';

const rr = a => (Math.random() - 0.5) * 2 * a;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function P(pos, yOff = 0) { const x = pos.x, z = pos.z; const y = (pos.y ?? heightAt(x, z)) + yOff; return V(x, y, z); }

export class GatherFXSystem {
  constructor(game, opts = {}) {
    this.game = game; this.fx = opts.fx || game.fx; this.scene = opts.scene || game.scene;
    this.falls = []; this.stumps = [];
    this.quality = opts.quality ?? 1;
    this.emitAudio = opts.emitAudio !== false;
    this._hook();
  }
  _emit(name, detail) { if (this.emitAudio) emitAges(name, detail); }

  _hook() {
    const g = this.game; if (!g || g.__agesGatherHook) return;
    g.__agesGatherHook = this;
    const orig = g.updateVisuals.bind(g);
    g.updateVisuals = (dt) => { orig(dt); try { this.update(dt); } catch (e) { console.warn('[gather-fx]', e); } };
  }
  _n(n) { return Math.max(1, Math.round(n * this.quality * (this.fx && this.fx.mult ? this.fx.mult : 1))); }

  /** Tree chop: wood chips fly out sideways + a few leaves flutter down. Call on each chop swing. */
  chop(pos, dir) {
    const fx = this.fx; if (!fx || !pos) return;
    this._emit(AGES_EVENTS.workerGather, { resource: 'wood', node: 'tree', pos });
    const p = P(pos, 1.1); const dx = dir ? (dir.x ?? 0) : 0, dz = dir ? (dir.z ?? (dir.x != null ? 0 : 1)) : 0;
    const hasDir = !!(dir && (dir.x || dir.z));
    for (let i = 0; i < this._n(7); i++) {
      const a = hasDir ? Math.atan2(dx, dz) + rr(0.9) : Math.random() * 6.283;
      const sp = 2.2 + Math.random() * 2.6;
      fx.spawn(false, V(p.x + rr(0.15), p.y + rr(0.2), p.z + rr(0.15)), { vel: V(Math.sin(a) * sp, 1.6 + Math.random() * 2.2, Math.cos(a) * sp), life: 0.55 + Math.random() * 0.35, s0: 0.10 + Math.random() * 0.08, s1: 0.08, a: 1, c0: Math.random() < 0.5 ? 0xe2c08a : 0xc79a5e, c1: 0x9c7440, grav: 13, drag: 0.3, vr: 14 });
    }
    for (let i = 0; i < this._n(3); i++) fx.spawn(false, V(p.x + rr(0.8), p.y + 2.2 + Math.random() * 1.2, p.z + rr(0.8)), { vel: V(rr(0.8), -0.4 - Math.random() * 0.4, rr(0.8)), life: 1.8 + Math.random(), s0: 0.22, s1: 0.18, a: 0.95, c0: Math.random() < 0.5 ? 0x6f9a3a : 0x8fb34a, c1: 0x5d7f2e, drag: 0.8, vr: 7 });
    fx.spawn(false, V(p.x, p.y, p.z), { vel: V(0, 0.3, 0), life: 0.35, s0: 0.35, s1: 0.8, a: 0.35, c0: 0xd8c49a, c1: 0xc8b890, drag: 2 });
  }

  /** Berry bush forage: small red/purple berries pop + leaf flecks + soft dust. */
  forage(pos) {
    const fx = this.fx; if (!fx || !pos) return;
    this._emit(AGES_EVENTS.workerGather, { resource: 'food', node: 'berry', pos });
    const p = P(pos, 0.6);
    for (let i = 0; i < this._n(5); i++) { const a = Math.random() * 6.283, sp = 0.8 + Math.random() * 1.4; fx.spawn(false, V(p.x + rr(0.3), p.y + rr(0.2), p.z + rr(0.3)), { vel: V(Math.sin(a) * sp, 1.2 + Math.random() * 1.2, Math.cos(a) * sp), life: 0.6 + Math.random() * 0.3, s0: 0.11, s1: 0.09, a: 1, c0: Math.random() < 0.6 ? 0xb0183a : 0x5a2a8a, c1: 0x6a0e26, grav: 11, drag: 0.4, vr: 6 }); }
    for (let i = 0; i < this._n(3); i++) fx.spawn(false, V(p.x + rr(0.5), p.y + 0.3 + Math.random() * 0.4, p.z + rr(0.5)), { vel: V(rr(0.7), 0.4 + Math.random() * 0.5, rr(0.7)), life: 1.2 + Math.random() * 0.6, s0: 0.18, s1: 0.14, a: 0.9, c0: 0x5f8f34, c1: 0x476e26, drag: 1, vr: 6 });
    fx.spawn(false, p, { vel: V(0, 0.4, 0), life: 0.8, s0: 0.4, s1: 1.1, a: 0.25, c0: 0xb8a888, c1: 0xc8bca0, drag: 1.5 });
  }

  /** Deer hunt: short dust kick + a few grass/fur flecks (kept subtle, no gore). */
  hunt(pos) {
    const fx = this.fx; if (!fx || !pos) return;
    this._emit(AGES_EVENTS.workerGather, { resource: 'food', node: 'deer', pos });
    const p = P(pos, 0.3);
    for (let i = 0; i < this._n(4); i++) { const a = Math.random() * 6.283; fx.spawn(false, V(p.x + Math.sin(a) * 0.3, p.y, p.z + Math.cos(a) * 0.3), { vel: V(Math.sin(a) * 1.6, 0.6 + Math.random() * 0.6, Math.cos(a) * 1.6), life: 0.9 + Math.random() * 0.4, s0: 0.4, s1: 1.3, a: 0.4, c0: 0xa89878, c1: 0xbcae92, drag: 2.2 }); }
    for (let i = 0; i < this._n(3); i++) fx.spawn(false, V(p.x + rr(0.3), p.y + 0.6, p.z + rr(0.3)), { vel: V(rr(1.2), 1.2 + Math.random(), rr(1.2)), life: 0.9, s0: 0.12, s1: 0.1, a: 0.9, c0: 0x9a7048, c1: 0x6e4e30, grav: 6, drag: 1.2, vr: 8 });
  }

  /** Farm: wheat flecks tossed up + drifting dust/pollen motes. */
  farm(pos) {
    const fx = this.fx; if (!fx || !pos) return;
    this._emit(AGES_EVENTS.workerGather, { resource: 'food', node: 'farm', pos });
    const p = P(pos, 0.7);
    for (let i = 0; i < this._n(6); i++) fx.spawn(false, V(p.x + rr(0.6), p.y + rr(0.2), p.z + rr(0.6)), { vel: V(rr(1.0), 1.4 + Math.random() * 1.4, rr(1.0)), life: 0.9 + Math.random() * 0.5, s0: 0.13, s1: 0.1, a: 1, c0: Math.random() < 0.5 ? 0xe8c860 : 0xd8b24a, c1: 0xb89038, grav: 5, drag: 1.2, vr: 9 });
    for (let i = 0; i < this._n(5); i++) fx.spawn(true, V(p.x + rr(0.9), p.y + 0.2 + Math.random() * 0.8, p.z + rr(0.9)), { vel: V(rr(0.3) + 0.2, 0.25 + Math.random() * 0.3, rr(0.3)), life: 1.8 + Math.random() * 1.2, s0: 0.06, s1: 0.1, a: 0.7, c0: 0xfff0b0, c1: 0xffe08a, drag: 0.2, vr: 1 });
    fx.spawn(false, p, { vel: V(0.2, 0.5, 0), life: 1.4, s0: 0.5, s1: 1.6, a: 0.28, c0: 0xc8b080, c1: 0xd6c8a4, drag: 1 });
  }

  /** Stone quarry: grey grit chips + occasional pick sparks + dust. */
  quarry(pos) {
    const fx = this.fx; if (!fx || !pos) return;
    this._emit(AGES_EVENTS.workerGather, { resource: 'stone', node: 'stone', pos });
    const p = P(pos, 0.8);
    for (let i = 0; i < this._n(7); i++) { const a = Math.random() * 6.283, sp = 1.8 + Math.random() * 2.4; fx.spawn(false, V(p.x + rr(0.2), p.y + rr(0.2), p.z + rr(0.2)), { vel: V(Math.sin(a) * sp, 1.8 + Math.random() * 2.2, Math.cos(a) * sp), life: 0.5 + Math.random() * 0.3, s0: 0.09 + Math.random() * 0.07, s1: 0.07, a: 1, c0: Math.random() < 0.5 ? 0x9a9a96 : 0x7c7c78, c1: 0x5e5e5a, grav: 15, drag: 0.2, vr: 12 }); }
    for (let i = 0; i < this._n(4); i++) fx.spawn(true, p, { vel: V(rr(4), 1.5 + Math.random() * 3, rr(4)), life: 0.22 + Math.random() * 0.15, s0: 0.12, s1: 0.03, c0: 0xfff6d0, c1: 0xffb050, grav: 14, drag: 0.4 });
    for (let i = 0; i < this._n(2); i++) fx.spawn(false, V(p.x + rr(0.3), p.y, p.z + rr(0.3)), { vel: V(rr(0.5), 0.7, rr(0.5)), life: 1.1, s0: 0.4, s1: 1.4, a: 0.38, c0: 0xa8a49c, c1: 0xbab6ae, drag: 1.4 });
  }

  /** Ore/crystal mine: glints (additive twinkles) + dark ore chips. */
  mine(pos) {
    const fx = this.fx; if (!fx || !pos) return;
    this._emit(AGES_EVENTS.workerGather, { resource: 'ore', node: 'ore', pos });
    const p = P(pos, 0.9);
    for (let i = 0; i < this._n(5); i++) fx.spawn(true, V(p.x + rr(0.6), p.y + rr(0.5), p.z + rr(0.6)), { vel: V(rr(0.4), 0.4 + Math.random() * 0.6, rr(0.4)), life: 0.35 + Math.random() * 0.35, s0: 0.28 + Math.random() * 0.2, s1: 0.02, a: 1, c0: Math.random() < 0.5 ? 0xffe6a0 : 0xbfe8ff, c1: 0xffc860, drag: 1, vr: 3 });
    for (let i = 0; i < this._n(4); i++) { const a = Math.random() * 6.283, sp = 1.5 + Math.random() * 2; fx.spawn(false, p, { vel: V(Math.sin(a) * sp, 1.5 + Math.random() * 1.8, Math.cos(a) * sp), life: 0.55, s0: 0.1, s1: 0.08, a: 1, c0: 0x4a4440, c1: 0x2e2a28, grav: 14, drag: 0.3, vr: 10 }); }
    if (Math.random() < 0.5) for (let i = 0; i < 2; i++) fx.spawn(true, p, { vel: V(rr(3.5), 1.5 + Math.random() * 2.5, rr(3.5)), life: 0.25, s0: 0.1, s1: 0.03, c0: 0xffffff, c1: 0xffc070, grav: 14, drag: 0.4 });
  }

  /**
   * Tree falls when depleted. treeObj: an Object3D whose pivot is at its base (placeholder or Game Designer tree).
   * dir: Vector3 {x,z} or angle in radians (fall direction). opts.onDone(treeObj), opts.remove = true hides it after lying (default true), opts.stump = true leaves a stump.
   */
  treeFall(treeObj, dir, opts = {}) {
    if (!treeObj) return;
    this._emit(AGES_EVENTS.treeFall, { pos: treeObj.getWorldPosition(new THREE.Vector3()) });
    let ang;
    if (typeof dir === 'number') ang = dir;
    else if (dir && (dir.x || dir.z)) ang = Math.atan2(dir.x ?? 0, dir.z ?? 0);
    else ang = Math.random() * 6.283;
    // rotation axis perpendicular to fall direction: rotate around axis (-dz, 0, dx)?? Use quaternion from axis.
    const fx = this.fx;
    const base = treeObj.getWorldPosition(V(0, 0, 0));
    if (fx) { this.chop(base, { x: Math.sin(ang), z: Math.cos(ang) }); for (let i = 0; i < 4; i++) fx.spawn(false, V(base.x + rr(0.3), base.y + 0.3, base.z + rr(0.3)), { vel: V(rr(1), 0.8, rr(1)), life: 0.8, s0: 0.3, s1: 0.9, a: 0.5, c0: 0xc9b48c, c1: 0xd8ccb0, drag: 2 }); }
    this.falls.push({ obj: treeObj, ang, t: 0, q0: treeObj.quaternion.clone(), dur: opts.dur ?? 1.6, impacted: false, opts, base });
    if (opts.stump !== false && !opts.externalStump) {
      const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.5, 8), new THREE.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 0.95 }));
      stump.position.set(base.x, base.y + 0.25, base.z); stump.castShadow = true; this.scene.add(stump);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.02, 8), new THREE.MeshStandardMaterial({ color: 0xd8b98a, roughness: 0.9 }));
      top.position.y = 0.26; stump.add(top); this.stumps.push(stump);
    }
  }

  update(dt) {
    const fx = this.fx;
    for (let i = this.falls.length - 1; i >= 0; i--) {
      const f = this.falls[i]; f.t += dt;
      const k = Math.min(1, f.t / f.dur);
      // tip-over arc: slow start (crack), accelerating fall, small bounce on impact
      let a = (Math.PI / 2) * (k * k * (1.15 - 0.15 * k));
      if (k >= 1) a = Math.PI / 2;
      let bounce = 0;
      if (f.impacted) { const bt = f.t - f.dur; bounce = Math.max(0, Math.sin(bt * 14) * 0.07 * Math.exp(-bt * 4)); }
      const axis = V(Math.cos(f.ang), 0, -Math.sin(f.ang));
      const q = new THREE.Quaternion().setFromAxisAngle(axis, Math.min(Math.PI / 2, a) - bounce);
      f.obj.quaternion.copy(q).multiply(f.q0);
      // leaves shed during the fall
      if (fx && k < 1 && Math.random() < dt * 10) { const h = 3 + Math.random() * 3; const d = Math.sin(a) * h; fx.spawn(false, V(f.base.x + Math.sin(f.ang) * d + rr(1), f.base.y + Math.cos(a) * h, f.base.z + Math.cos(f.ang) * d + rr(1)), { vel: V(rr(0.6), -0.3, rr(0.6)), life: 1.6, s0: 0.2, s1: 0.16, a: 0.9, c0: 0x6f9a3a, c1: 0x557a2c, drag: 0.8, vr: 6 }); }
      if (k >= 1 && !f.impacted) {
        f.impacted = true;
        const h = 5; const ip = V(f.base.x + Math.sin(f.ang) * h * 0.8, f.base.y, f.base.z + Math.cos(f.ang) * h * 0.8); ip.y = heightAt(ip.x, ip.z);
        if (fx) {
          fx.ring(ip, 4.5, 0.7, 0xd8c8a4);
          for (let j = 0; j < this._n(14); j++) { const s = (j / 14 - 0.5) * h * 1.2; const x = ip.x + Math.cos(f.ang) * s, z = ip.z - Math.sin(f.ang) * s; fx.spawn(false, V(x, heightAt(x, z) + 0.3, z), { vel: V(rr(2.2), 0.8 + Math.random() * 1.2, rr(2.2)), life: 1.3 + Math.random() * 0.8, s0: 0.7, s1: 2.6, a: 0.55, c0: 0xa89878, c1: 0xc2b598, drag: 2 }); }
          for (let j = 0; j < this._n(8); j++) fx.spawn(false, V(ip.x + rr(1.5), ip.y + 0.5, ip.z + rr(1.5)), { vel: V(rr(1), 0.6 + Math.random(), rr(1)), life: 2, s0: 0.2, s1: 0.16, a: 0.9, c0: 0x6f9a3a, c1: 0x557a2c, drag: 0.8, vr: 6 });
        }
        if (this.game && this.game.addShake && this.game.camTarget) { const d = Math.hypot(ip.x - this.game.camTarget.x, ip.z - this.game.camTarget.z); this.game.addShake(0.25 * Math.max(0, 1 - d / 60)); }
      }
      if (f.impacted && f.t > f.dur + 2.5) {
        if (f.opts.remove !== false) f.obj.visible = false;
        if (f.opts.onDone) try { f.opts.onDone(f.obj); } catch (e) {}
        this.falls.splice(i, 1);
      }
    }
  }
}

let singleton = null;
function ensure(game) { if (!singleton || (game && singleton.game !== game)) singleton = new GatherFXSystem(game || window.game); return singleton; }
export function attachGatherFX(game) { ensure(game); window.GatherFX = GatherFX; return singleton; }
export const GatherFX = {
  attach: attachGatherFX,
  chop: (...a) => ensure().chop(...a),
  forage: (...a) => ensure().forage(...a),
  hunt: (...a) => ensure().hunt(...a),
  farm: (...a) => ensure().farm(...a),
  quarry: (...a) => ensure().quarry(...a),
  mine: (...a) => ensure().mine(...a),
  treeFall: (...a) => ensure().treeFall(...a),
  get instance() { return singleton; },
};

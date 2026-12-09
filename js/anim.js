// Skeletal animation for the wave 1 race units (step 6d add-on).
// Clips: Idle (2 s loop), Walk (1 s in place), Attack (0.8 s, hit frame at 0.3 s), Death (1.2 s, once + clamp).
//  - Walk timeScale = actual ground speed / the clip's measured native speed (glb.js measureStride): no foot sliding.
//  - A Run clip, when the GLB has one, replaces Walk while moving: timeScale = speed / (distance per cycle / duration); its own foot events (anim_events.json / extras.events) fire the same SFX_<Unit>_Foot_01-04; during a Walk/Run crossfade only the heavier clip dispatches feet.
//  - Attack always plays at timeScale 1 and is cued 0.3 s before the damage tick (game.js), so the hit frame lands on it;
//    units firing faster than the clip (Swarmling 0.6 s) alternate two Attack actions with a 0.1 s crossfade.
//  - Event dispatcher fires named hooks as clip time crosses each event: foot, attack_hit, death_impact (+ raw types).
//  - Sounds (batch 6): windup + death at clip START, attack on the hit event, bodyfall on body_impact, foot on footstep
//    events (one per timestamp: insects plant two legs at once), nearest few walkers only, 5 voices map-wide, ducked by crowd loops.
//  - Missing clips are skipped silently; mixers tick only for on-screen units, far ones at a reduced rate (AnimSystem).
import { THREE } from './T.js';
import { audio } from './audio.js';
export const SND_UNIT = { orb: 'OrbGlider', shifter: 'Shapeshifter', berserker: 'Berserker', swarmling: 'Swarmling', queen: 'HiveQueen' };
const HOOK = { footstep: 'foot', hit: 'attack_hit', body_impact: 'death_impact' };

export class UnitAnim {
  constructor(src, type) {
    const { root, model } = src; this.type = type; this.model = model; this.root = root;
    this.mixer = new THREE.AnimationMixer(root); this.a = {};
    for (const cl of model.clips) this.a[cl.name] = this.mixer.clipAction(cl);
    const atk = model.clips.find(c => c.name === 'Attack'); if (atk) { const c2 = atk.clone(); c2.name = 'Attack#2'; this.a['Attack#2'] = this.mixer.clipAction(c2); }
    for (const n of ['Attack', 'Attack#2', 'Death']) { const x = this.a[n]; if (x) { x.setLoop(THREE.LoopOnce, 1); x.clampWhenFinished = n === 'Death'; } }
    this.cur = null; this.atkFlip = false; this.atkEnd = 0; this.dead = false; this.acc = 0; this.frame = 0;
    this.prevT = new Map(); this.onEvent = null; this.t = 0;
    this.play('Idle', 0);
  }
  has(n) { return !!this.a[n]; }
  play(n, fade = 0.2) {
    const x = this.a[n]; if (!x || this.cur === x) return x;
    x.reset(); x.setEffectiveTimeScale(1); x.setEffectiveWeight(1); x.play();
    if (this.cur && fade > 0) this.cur.crossFadeTo(x, fade, false); else if (this.cur) this.cur.stop();
    this.cur = x; this.prevT.set(x, 0); return x;
  }
  attack(pos) { // cued 0.3 s before the damage tick
    if (this.dead || !this.a.Attack) return;
    const n = this.cur === this.a.Attack ? 'Attack#2' : 'Attack'; // restart through the twin action for a 0.1 s crossfade
    this.play(n, 0.1); this.atkEnd = this.t + this.a.Attack.getClip().duration;
    playSnd('windup_' + SND_UNIT[this.type], pos);
  }
  death(pos) {
    this.dead = true; playSnd('udeath_' + SND_UNIT[this.type], pos);
    this.running = false; if (this.cur && this.cur !== this.a.Death && (this.cur === this.a.Run || this.cur === this.a.Walk)) { this.cur.stop(); this.cur = null; } // dying mid-run: drop the locomotion clip at once
    return this.has('Death') ? (this.play('Death', 0), this.a.Death.getClip().duration) : 0;
  }
  // locomotion state; speed = smoothed world speed of the entity
  locomote(speed, max = 0) {
    if (this.dead || this.t < this.atkEnd) return;
    const ws = this.model.walkSpeed, rs = this.model.runSpeed;
    // Run (when the GLB has it) above runOn x max speed, back to Walk below runOff (hysteresis, per unit in glb.js DEFS:
    // Swarmling 35%/25%, Shapeshifter 65%/50%), 0.18 s crossfade.
    // Run timeScale = speed / unitsPerCycle * cycleDuration (= speed / runSpeed): Shapeshifter ~0.95 at 4.0 u/s, Swarmling ~1.20 at 5.46 u/s
    if (this.a.Run && rs > 0 && max > 0) { const on = this.model.runOn ?? 0.65, off = this.model.runOff ?? 0.5; if (!this.running && speed > max * on) this.running = true; else if (this.running && speed < max * off) this.running = false; } else this.running = false;
    if (speed > 0.35 && this.running) { const x = this.play('Run', 0.18); x.setEffectiveTimeScale(Math.max(0.25, Math.min(4, speed / rs))); this.runTS = x.getEffectiveTimeScale(); }
    else if (speed > 0.35 && this.a.Walk) { const x = this.play('Walk', 0.18); x.setEffectiveTimeScale(ws > 0 ? Math.max(0.4, Math.min(4, speed / ws)) : 1); }
    else { this.running = false; this.play('Idle', 0.25); }
  }
  update(dt, pos, events) {
    this.t += dt; this.mixer.update(dt);
    if (!events) return;
    // footsteps: during a Walk/Run crossfade only the clip with the higher current weight dispatches foot events (steps never double)
    let loco = null, lw = -1; for (const k of ['Walk', 'Run']) { const a = this.a[k]; if (a && a.isRunning()) { const w = a.getEffectiveWeight(); if (w > lw) { lw = w; loco = a; } } }
    for (const [x, pt] of this.prevT) { // event dispatcher (only for on-screen units)
      if (!x.isRunning() && x !== this.cur) { this.prevT.delete(x); continue; }
      const cl = x.getClip(), name = cl.name.replace('#2', ''), ev = this.model.events[name]; const t = x.time; this.prevT.set(x, t);
      if (!ev || !ev.length || x.getEffectiveWeight() < 0.5) continue;
      const wrapped = t < pt, seen = new Set();
      for (const e of ev) if (wrapped ? (e.time > pt || e.time <= t) : (e.time > pt && e.time <= t)) { if (e.type === 'footstep') { if ((x === this.a.Walk || x === this.a.Run) && x !== loco) continue; if (seen.has(e.time)) continue; seen.add(e.time); } this.fire(e, pos); }
    }
  }
  fire(e, pos) {
    const hook = HOOK[e.type] || e.type;
    const U = SND_UNIT[this.type];
    if (hook === 'foot' && this.footOK) foot('foot_' + U, pos, this.footGain);
    // 'attack_hit' sound: played from game.js fire() (the damage tick), NOT here - this dispatcher is LOD-gated (update(dt,pos,events) only runs events for rate<=2) so far/crowded units never reached it
    // 'death_impact' bodyfall: played from AnimSystem's dying loop at the clip's body_impact time (runs for every dying unit, not LOD-gated)
    if (this.onEvent) this.onEvent(hook, e, pos);
  }
}
const FOOT = []; // map-wide footstep voice cap (swarms must not make a wall of footsteps)
function foot(name, pos, g = 1) {
  if (!audio.has(name) || g < 0.05) return; const now = performance.now(); while (FOOT.length && FOOT[0] < now) FOOT.shift();
  if (FOOT.length >= 5) return; const v = audio.play(name, pos, { gain: g }); if (v) FOOT.push(now + Math.min(600, (v.end - audio.ctx.currentTime) * 1000));
}
function playSnd(name, pos) { if (audio.has(name)) audio.play(name, pos); }

// Drives every animated unit: frustum test, distance-based update rate, Orb hover-hum loops (max 3, on-screen only).
export class AnimSystem {
  constructor(game) { this.g = game; this.frustum = new THREE.Frustum(); this.m = new THREE.Matrix4(); this.sphere = new THREE.Sphere(); this.ms = 0; this.ticked = 0; this.hum = new Map(); this.dying = []; }
  update(dt) {
    const t0 = performance.now(), g = this.g, cam = g.camera;
    this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.m);
    let n = 0; const orbs = [];
    const step = (e, an) => {
      this.sphere.center.set(e.pos.x, e.pos.y + 1, e.pos.z); this.sphere.radius = (e.r || 1) * 2.5;
      const vis = this.frustum.intersectsSphere(this.sphere); an.acc += dt;
      if (!vis) return false;
      const d = Math.hypot(e.pos.x - cam.position.x, e.pos.z - cam.position.z, e.pos.y - cam.position.y);
      const rate = (d < 55 ? 1 : d < 85 ? 2 : 3) * (this.crowd ? 2 : 1); // near: every frame, mid: 1/2, far: 1/3 (halved again in big crowds)
      if (rate > 1 && (++an.frame % rate)) return true;
      an.update(an.acc, e.pos, rate <= 2); an.acc = 0; n++; return true;
    };
    // crowd loops + nearest-few footsteps: count units moving on screen
    const L = g.camTarget, walkers = []; let nSw = 0, nInf = 0;
    for (const e of g.entities) {
      if (e.dead || e.isBuilding || e.def.fly || (e.mesh.userData.spd || 0) < 0.35) continue;
      this.sphere.center.copy(e.pos); this.sphere.radius = 1; if (!this.frustum.intersectsSphere(this.sphere)) continue;
      if (e.type === 'swarmling') nSw++; else if (e.def.armor === 'inf') nInf++;
      if (e.mesh.userData.anim) walkers.push(e);
    }
    this.nSw = nSw; this.nInf = nInf;
    walkers.sort((a, b) => Math.hypot(a.pos.x - L.x, a.pos.z - L.z) - Math.hypot(b.pos.x - L.x, b.pos.z - L.z));
    const near = new Set(walkers.slice(0, 4));
    for (const e of g.entities) {
      if (e.dead) continue; const an = e.mesh.userData.anim; if (!an) continue;
      an.footOK = near.has(e); an.footGain = 1 - (e.type === 'swarmling' ? this.duckSw || 0 : this.duckInf || 0);
      an.locomote(e.mesh.userData.spd || 0, e.def.speed || 0);
      if (step(e, an) && e.type === 'orb') orbs.push(e);
    }
    for (let i = this.dying.length - 1; i >= 0; i--) { // death clip, hold, then sink and remove
      const d = this.dying[i]; d.t += dt; step(d.e, d.an);
      if (d.bf != null && d.t >= d.bf) { d.bf = null; const U = SND_UNIT[d.e.type]; if (U) playSnd('bodyfall_' + U, d.e.pos); } // bodyfall at the body_impact time, every death
      if (d.t > d.dur + 1.2) d.mesh.position.y -= dt * 1.2;
      if (d.t > d.dur + 2.4) { g.scene.remove(d.mesh); this.dying.splice(i, 1); }
    }
    this.hover(orbs); this.crowds(dt);
    this.ms += (performance.now() - t0 - this.ms) * 0.1; this.ticked = n; this.crowd = this.crowd ? n > 20 : n > 50; // hysteresis
  }
  kill(e) { // returns true when the death clip took over from the generic wreck
    const an = e.mesh.userData.anim; if (!an) return false;
    const dur = an.death(e.pos); if (!dur) return false;
    if (e.mesh.userData.ring) e.mesh.userData.ring.visible = false;
    const ev = (an.model.events && an.model.events.Death) || [], bi = ev.find(x => x.type === 'body_impact');
    this.dying.push({ e, an, mesh: e.mesh, t: 0, dur, bf: bi ? bi.time : null }); return true;
  }
  crowds(dt) { // Swarmling swarm / infantry march loops fade in by group size (8+ moving on screen); footsteps duck by the same amount
    for (const [key, n, dk] of [['swarm_crowd', this.nSw, 'duckSw'], ['march_crowd', this.nInf, 'duckInf']]) {
      const amt = Math.max(0, Math.min(1, (n - 6) / 10)), want = amt * 0.6; this[dk] = amt;
      let v = this['v_' + key];
      if (want > 0.01 && !v && audio.has(key)) { v = this['v_' + key] = audio.play(key, null, { loop: true, gain: 0 }); this['g_' + key] = 0; }
      if (v) { const gk = 'g_' + key; this[gk] += (want - this[gk]) * Math.min(1, dt * 2); v.gn.gain.value = this[gk];
        if (want <= 0.01 && this[gk] < 0.01) { audio.stopVoice(v, 0, 0.2); this['v_' + key] = null; } }
    }
  }
  hover(orbs) {
    if (!audio.has('orb_hover')) return;
    const L = this.g.camTarget; orbs.sort((a, b) => Math.hypot(a.pos.x - L.x, a.pos.z - L.z) - Math.hypot(b.pos.x - L.x, b.pos.z - L.z));
    const keep = new Set(orbs.slice(0, 3).map(o => o.id));
    for (const [id, v] of this.hum) if (!keep.has(id)) { audio.stopVoice(v, 0, 0.4); this.hum.delete(id); }
    for (const o of orbs.slice(0, 3)) {
      let v = this.hum.get(o.id); if (!v) { v = audio.play('orb_hover', o.pos, { loop: true }); if (v) this.hum.set(o.id, v); }
      if (v && v.gn) v.gn.gain.value = 0.15 * audio.spatial(o.pos).g;
    }
  }
}

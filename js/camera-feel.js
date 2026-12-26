/*!
 * SFCameraFeel — camera feel helpers for Starfall Direct Control.
 * Zero dependencies. Works with Three.js cameras (duck-typed: position{x,y,z},
 * rotation{x,y,z}, fov, updateProjectionMatrix()) or plain objects.
 *
 * Techniques (see /workspace/motion/PROJECT_PLAN_V2.md for sources):
 *  - Trauma-squared camera shake with smooth gradient noise (Squirrel Eiserloh, GDC 2016
 *    "Juicing Your Cameras With Math"; Roystan "Camera Shake" write-up).
 *  - Critically damped springs via Game Programming Gems 4 "critically damped ease"
 *    (exact, unconditionally stable, frame-rate independent) for follow / spring arm.
 *  - Frame-rate independent exponential damping: 1 - exp(-k*dt).
 *  - Quintic smootherstep + FOV punch for the RTS -> 3rd/1st person dive.
 *  - Distance falloff for blasts: trauma *= clamp(1 - d/R, 0, 1)^2.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.SFCameraFeel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var smootherstep = function (t) { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
  var damp = function (cur, target, lambda, dt) { return lerp(cur, target, 1 - Math.exp(-lambda * dt)); };

  /* ---------- Smooth gradient (Perlin-style) noise, seeded ---------- */
  function Noise(seed) {
    this.p = new Uint8Array(512);
    var perm = new Uint8Array(256), i, j, t;
    for (i = 0; i < 256; i++) perm[i] = i;
    var s = (seed >>> 0) || 1337;
    var rnd = function () { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
    for (i = 255; i > 0; i--) { j = (rnd() * (i + 1)) | 0; t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
    for (i = 0; i < 512; i++) this.p[i] = perm[i & 255];
  }
  Noise.prototype.n1 = function (x) {
    var p = this.p, xi = Math.floor(x), xf = x - xi, X = xi & 255;
    var u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    var g = function (h, d) { return (h & 1) ? -d : d; };
    return lerp(g(p[X], xf), g(p[X + 1], xf - 1), u) * 2;
  };
  // Fractal (2 octaves) for a slightly richer, less periodic shake.
  Noise.prototype.fbm = function (x) { return this.n1(x) * 0.7 + this.n1(x * 2.17 + 31.4) * 0.3; };

  /* ---------- Critically damped spring (exact solution) ----------
     state: { x, v }; smoothTime ~ seconds to settle. Returns new x. */
  function springStep(state, target, smoothTime, dt, maxSpeed) {
    var omega = 2 / Math.max(1e-4, smoothTime);
    var x = omega * dt;
    var exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    var change = state.x - target;
    if (maxSpeed) { var maxChange = maxSpeed * smoothTime; change = clamp(change, -maxChange, maxChange); }
    var temp = (state.v + omega * change) * dt;
    state.v = (state.v - omega * temp) * exp;
    var out = target + (change + temp) * exp;
    // Prevent overshoot past target when approaching from rest-ish states is not required
    // for critically damped motion; keep exact result.
    state.x = out;
    return out;
  }
  function Spring(value, smoothTime) {
    this.x = value || 0; this.v = 0; this.target = this.x; this.smoothTime = smoothTime || 0.15;
  }
  Spring.prototype.step = function (dt, target) {
    if (target !== undefined) this.target = target;
    return springStep(this, this.target, this.smoothTime, dt);
  };
  Spring.prototype.reset = function (v) { this.x = v; this.v = 0; this.target = v; };

  /* ---------- Trauma shake ---------- */
  var DEFAULTS = {
    decay: 1.6,           // trauma per second lost
    frequency: 22,        // Hz of the noise sweep
    maxAngle: { pitch: 0.035, yaw: 0.035, roll: 0.06 }, // radians at shake=1
    maxOffset: { x: 0.12, y: 0.12, z: 0.04 },           // world units at shake=1
    seed: 7
  };
  function TraumaShake(opts) {
    opts = opts || {};
    this.trauma = 0;
    this.decay = opts.decay || DEFAULTS.decay;
    this.frequency = opts.frequency || DEFAULTS.frequency;
    this.maxAngle = Object.assign({}, DEFAULTS.maxAngle, opts.maxAngle || {});
    this.maxOffset = Object.assign({}, DEFAULTS.maxOffset, opts.maxOffset || {});
    this.time = 0;
    var seed = opts.seed || DEFAULTS.seed;
    this.n = [new Noise(seed), new Noise(seed * 3 + 1), new Noise(seed * 7 + 2),
              new Noise(seed * 11 + 3), new Noise(seed * 13 + 4), new Noise(seed * 17 + 5)];
    this.out = { shake: 0, offset: { x: 0, y: 0, z: 0 }, rot: { pitch: 0, yaw: 0, roll: 0 } };
    this._saved = null;
  }
  TraumaShake.prototype.add = function (amount) { this.trauma = clamp(this.trauma + amount, 0, 1); return this.trauma; };
  /** Blast at distance d, radius R: trauma += strength * (1 - d/R)^2 (0 beyond R). */
  TraumaShake.prototype.addBlast = function (strength, distance, radius) {
    var f = clamp(1 - distance / Math.max(1e-4, radius), 0, 1);
    return this.add(strength * f * f);
  };
  TraumaShake.prototype.update = function (dt) {
    this.time += dt;
    this.trauma = Math.max(0, this.trauma - this.decay * dt);
    var s = this.trauma * this.trauma;          // trauma squared: small hits barely move, big hits hit hard
    var t = this.time * this.frequency, n = this.n, o = this.out;
    o.shake = s;
    o.rot.pitch = this.maxAngle.pitch * s * n[0].fbm(t);
    o.rot.yaw   = this.maxAngle.yaw   * s * n[1].fbm(t);
    o.rot.roll  = this.maxAngle.roll  * s * n[2].fbm(t);
    o.offset.x  = this.maxOffset.x * s * n[3].fbm(t);
    o.offset.y  = this.maxOffset.y * s * n[4].fbm(t);
    o.offset.z  = this.maxOffset.z * s * n[5].fbm(t);
    return o;
  };
  /** Apply current shake on top of the camera's base transform (call after the rig positions the camera). */
  TraumaShake.prototype.apply = function (camera) {
    var o = this.out;
    camera.position.x += o.offset.x; camera.position.y += o.offset.y; camera.position.z += o.offset.z;
    camera.rotation.x += o.rot.pitch; camera.rotation.y += o.rot.yaw; camera.rotation.z += o.rot.roll;
  };

  /* ---------- FOV / ADS interpolation with optional punch ---------- */
  function FovRig(opts) {
    opts = opts || {};
    this.hip = opts.hip || 75; this.ads = opts.ads || 55;
    this.sprintBoost = opts.sprintBoost == null ? 6 : opts.sprintBoost;
    this.smoothTime = opts.smoothTime || 0.12;
    this.spring = new Spring(this.hip, this.smoothTime);
    this.punch = 0; this.punchDecay = opts.punchDecay || 9;
  }
  FovRig.prototype.kick = function (deg) { this.punch += deg; };
  FovRig.prototype.update = function (dt, state) {
    state = state || {};
    var target = state.ads ? this.ads : this.hip + (state.sprint ? this.sprintBoost : 0);
    this.spring.smoothTime = state.ads ? this.smoothTime * 0.8 : this.smoothTime;
    this.punch = damp(this.punch, 0, this.punchDecay, dt);
    return this.spring.step(dt) + this.punch + target * 0; // target used via spring.target below
  };
  // cleaner: set target explicitly
  FovRig.prototype.step = function (dt, state) {
    state = state || {};
    this.spring.target = state.ads ? this.ads : this.hip + (state.sprint ? this.sprintBoost : 0);
    this.spring.smoothTime = state.ads ? this.smoothTime * 0.8 : this.smoothTime;
    this.punch = damp(this.punch, 0, this.punchDecay, dt);
    return this.spring.step(dt) + this.punch;
  };
  FovRig.prototype.apply = function (camera, fov) {
    if (camera.fov !== fov) { camera.fov = fov; if (camera.updateProjectionMatrix) camera.updateProjectionMatrix(); }
  };

  /* ---------- Recoil kick (camera pitch/yaw impulse, spring recovery) ---------- */
  function Recoil(opts) {
    opts = opts || {};
    this.pitch = new Spring(0, opts.recover || 0.09);
    this.yaw = new Spring(0, opts.recover || 0.09);
    this.kickPitch = opts.kickPitch || 0.012; this.kickYaw = opts.kickYaw || 0.004;
  }
  Recoil.prototype.fire = function (adsScale) {
    var k = adsScale == null ? 1 : adsScale;
    this.pitch.v += this.kickPitch * 60 * k;
    this.yaw.v += (Math.random() * 2 - 1) * this.kickYaw * 60 * k;
  };
  Recoil.prototype.update = function (dt) {
    this.pitch.step(dt, 0); this.yaw.step(dt, 0);
    return { pitch: this.pitch.x, yaw: this.yaw.x };
  };

  /* ---------- RTS <-> Direct Control dive ----------
     Blend along a curved path: position uses smootherstep, height follows an
     arc so the camera swoops rather than slides. Returns {t, pos, fov, done}. */
  function Dive(opts) {
    opts = opts || {};
    this.duration = opts.duration || 0.9;
    this.t = 0; this.active = false; this.dir = 1;
    this.arc = opts.arc == null ? 0.18 : opts.arc;
  }
  Dive.prototype.start = function (direction) {
    this.dir = direction === 'out' ? -1 : 1;
    this.active = true;
    this.t = this.dir > 0 ? 0 : 1;
    var now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    this._startMs = now; this._lastMs = now;
  };
  Dive.prototype.update = function (dt) {
    if (!this.active) return { t: this.t, e: smootherstep(this.t), done: true };
    var now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    var wallDt = (now - (this._lastMs || this._startMs || now)) / 1000;
    this._lastMs = now;
    var wallElapsed = now - (this._startMs || now);
    var wallFrac = Math.min(1, Math.max(0, wallElapsed / Math.max(120, this.duration * 1000)));
    // v53: snap immediately on slow software-WebGL frames using real unclamped wallDt (game.js clamps dt to 0.05s)
    if (wallDt > 0.14 || wallElapsed > 350 && wallDt > 0.07 || wallFrac >= 0.85) { this.t = this.dir > 0 ? 1 : 0; this.active = false; return { t: this.t, e: smootherstep(this.t), done: true }; }
    var simStep = this.dir * dt / this.duration;
    if (this.dir > 0) this.t = Math.max(this.t + simStep, wallFrac);
    else this.t = Math.min(this.t + simStep, 1 - wallFrac);
    if ((this.dir > 0 && this.t >= 1) || (this.dir < 0 && this.t <= 0)) { this.t = clamp(this.t, 0, 1); this.active = false; }
    return { t: this.t, e: smootherstep(this.t), done: !this.active };
  };
  /** Interpolate position a->b with a vertical arc (peaks mid-dive when entering). */
  Dive.prototype.sample = function (a, b, e, out) {
    out = out || { x: 0, y: 0, z: 0 };
    out.x = lerp(a.x, b.x, e); out.z = lerp(a.z, b.z, e);
    var dist = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    out.y = lerp(a.y, b.y, e) + Math.sin(Math.PI * e) * dist * this.arc * 0.25;
    return out;
  };

  /* ---------- Third-person spring arm collision (pure math helper) ----------
     Given desired arm length and the nearest hit distance from a ray/sphere cast,
     pull in instantly, push out with a spring (prevents popping when leaving cover). */
  function SpringArm(length) { this.length = new Spring(length || 4, 0.25); this.desired = length || 4; this.margin = 0.25; }
  SpringArm.prototype.update = function (dt, hitDistance) {
    var target = this.desired;
    if (hitDistance != null && hitDistance < target) target = Math.max(0.3, hitDistance - this.margin);
    if (target < this.length.x) { this.length.reset(target); return target; } // snap in: never clip
    this.length.smoothTime = 0.3;
    return this.length.step(dt, target);                                     // ease out
  };

  return {
    clamp: clamp, lerp: lerp, damp: damp, smootherstep: smootherstep,
    Noise: Noise, Spring: Spring, springStep: springStep,
    TraumaShake: TraumaShake, FovRig: FovRig, Recoil: Recoil, Dive: Dive, SpringArm: SpringArm
  };
});

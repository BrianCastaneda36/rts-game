/**
 * Starfall RTS — v45 Direct Control Web Audio Engine (Ground & Orbital Space)
 * Zero-dependency ES module. Drop-in spatial AudioListener, HRTF/equalpower panning,
 * threat-bus directional ducking, War Tapes vs Default mix presets, and low-health /
 * suppression / concussion low-pass muffle state.
 *
 * Aligned directly to Motion Designer's Direct Control CustomEvents (/workspace/motion/PROJECT_PLAN_V2.md).
 */

const CUE_NAMES = [
  "SFX_DC_Dive_Whoosh_01",
  "SFX_DC_SnapBack_01",
  "SFX_DC_Rifle_Fire_01",
  "SFX_DC_Rifle_Fire_02",
  "SFX_DC_Rifle_Reload_01",
  "SFX_DC_HitMarker_Hit_01",
  "SFX_DC_HitMarker_Crit_01",
  "SFX_DC_HitMarker_Kill_01",
  "SFX_DC_Footstep_01",
  "SFX_DC_Footstep_02",
  "SFX_DC_Footstep_03",
  "SFX_DC_Sprint_Slide_01",
  "SFX_DC_Space_Laser_01",
  "SFX_DC_Space_Thruster_Boost_01",
  "SFX_DC_Shield_Impact_01",
  "SFX_DC_Concussion_Ring_01",
  "SFX_Demo_C4_Plant_01",
  "SFX_Demo_C4_Beep_01",
  "SFX_Demo_C4_Detonate_01",
];

const MIX_PRESETS = {
  default: {
    compThreshold: -14,
    compKnee: 12,
    compRatio: 3,
    compAttack: 0.008,
    compRelease: 0.18,
    combatGain: 1.0,
    threatGain: 1.05,
    ambientGain: 0.85,
    duckDepthDb: -6,
  },
  "war-tapes": {
    compThreshold: -24,
    compKnee: 8,
    compRatio: 7,
    compAttack: 0.003,
    compRelease: 0.12,
    combatGain: 1.25,
    threatGain: 1.32,
    ambientGain: 0.95,
    duckDepthDb: -9,
  },
};

function dbToLin(db) {
  return Math.pow(10, db / 20);
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export class DirectControlAudioEngine {
  /**
   * @param {object} [options]
   * @param {AudioContext} [options.context] - Existing Web Audio AudioContext (optional)
   * @param {string} [options.basePath="./sfx/"] - Base URL/path to .ogg/.m4a SFX assets
   * @param {"default"|"war-tapes"} [options.preset="default"] - Initial mix preset
   * @param {number} [options.hrtfDistance=28] - Distance threshold (world units) for HRTF vs equalpower
   */
  constructor(options = {}) {
    this.basePath = (options.basePath || "./sfx/").replace(/\/+$/, "") + "/";
    this.hrtfDistance = options.hrtfDistance ?? 28;
    this.presetName = options.preset === "war-tapes" ? "war-tapes" : "default";
    this.perspective = "aerial"; // "aerial" | "third" | "first"
    this.mode = "ground"; // "ground" | "space"

    this._externalCtx = options.context || null;
    this.ctx = null;
    this.buffers = new Map();
    this._loading = new Map();
    this._ext = null;
    this._listeners = [];
    this._state = {
      suppression: 0,
      lowHealth: 0,
      concussionUntil: 0,
      wasReloading: false,
      wasBoosting: false,
      wasLocked: false,
      wasSliding: false,
      footstepIdx: 0,
      rifleIdx: 0,
      c4ArmedOnce: false,
      listenerPos: { x: 0, y: 12, z: 0 },
      headingDeg: 0,
    };

    if (this._externalCtx) {
      this._initGraph(this._externalCtx);
    }
  }

  /** Ensure AudioContext exists and is resumed (call inside or after a user gesture). */
  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = this._externalCtx || new AudioCtx({ latencyHint: "interactive" });
      this._initGraph(ctx);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _initGraph(ctx) {
    this.ctx = ctx;

    // Master chain: buses -> muffleFilter -> mixCompressor -> masterGain -> destination
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.92;

    this.mixCompressor = ctx.createDynamicsCompressor();
    this.muffleFilter = ctx.createBiquadFilter();
    this.muffleFilter.type = "lowpass";
    this.muffleFilter.frequency.value = 20000;
    this.muffleFilter.Q.value = 0.7;

    this.threatBus = ctx.createGain();
    this.combatBus = ctx.createGain();
    this.ambientBus = ctx.createGain();
    this.uiBus = ctx.createGain();
    this.duckGain = ctx.createGain();
    this.duckGain.gain.value = 1.0;

    // Threat & combat go through muffleFilter; UI bypasses muffleFilter so HUD cues stay legible
    this.threatBus.connect(this.muffleFilter);
    this.combatBus.connect(this.muffleFilter);
    this.ambientBus.connect(this.duckGain);
    this.duckGain.connect(this.muffleFilter);

    this.muffleFilter.connect(this.mixCompressor);
    this.uiBus.connect(this.mixCompressor);
    this.mixCompressor.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    this.setMixPreset(this.presetName);
  }

  /** Detect best supported format (.ogg preferred on Chromium/Firefox, .m4a on Safari). */
  getPreferredExtension() {
    if (this._ext) return this._ext;
    try {
      if (typeof document !== "undefined") {
        const a = document.createElement("audio");
        if (a && typeof a.canPlayType === "function") {
          const ogg = a.canPlayType('audio/ogg; codecs="vorbis"');
          if (ogg === "probably" || ogg === "maybe") {
            this._ext = "ogg";
            return this._ext;
          }
        }
      }
    } catch (_) {}
    this._ext = "m4a";
    return this._ext;
  }

  /** Load and cache an AudioBuffer by cue name (e.g. "SFX_DC_Rifle_Fire_01"). */
  async loadCue(cueName) {
    if (this.buffers.has(cueName)) return this.buffers.get(cueName);
    if (this._loading.has(cueName)) return this._loading.get(cueName);

    const ctx = this.ensureContext();
    if (!ctx || typeof fetch !== "function") return null;

    const primary = this.getPreferredExtension();
    const fallback = primary === "ogg" ? "m4a" : "ogg";

    const promise = (async () => {
      for (const ext of [primary, fallback]) {
        try {
          const resp = await fetch(this.basePath + cueName + "." + ext);
          if (!resp.ok) continue;
          const arr = await resp.arrayBuffer();
          const buf = await ctx.decodeAudioData(arr);
          this.buffers.set(cueName, buf);
          return buf;
        } catch (_) {
          // Try fallback format
        }
      }
      return null;
    })();

    this._loading.set(cueName, promise);
    const result = await promise;
    this._loading.delete(cueName);
    return result;
  }

  /** Preload a list of cues (defaults to core Direct Control + Demolition cues). */
  async preloadAll(names = CUE_NAMES) {
    await Promise.all(names.map((n) => this.loadCue(n)));
  }

  /** Switch between "default" and "war-tapes" mix presets. */
  setMixPreset(presetName) {
    const key = presetName === "war-tapes" ? "war-tapes" : "default";
    this.presetName = key;
    const p = MIX_PRESETS[key];
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.mixCompressor.threshold.setTargetAtTime(p.compThreshold, now, 0.03);
    this.mixCompressor.knee.setTargetAtTime(p.compKnee, now, 0.03);
    this.mixCompressor.ratio.setTargetAtTime(p.compRatio, now, 0.03);
    this.mixCompressor.attack.setTargetAtTime(p.compAttack, now, 0.03);
    this.mixCompressor.release.setTargetAtTime(p.compRelease, now, 0.03);
    this.combatBus.gain.setTargetAtTime(p.combatGain, now, 0.04);
    this.threatBus.gain.setTargetAtTime(p.threatGain, now, 0.04);
    this.ambientBus.gain.setTargetAtTime(p.ambientGain, now, 0.04);
  }

  /** Switch camera perspective ("aerial" | "third" | "first") and combat mode ("ground" | "space"). */
  setPerspective(perspective, mode) {
    if (perspective === "aerial" || perspective === "third" || perspective === "first") {
      this.perspective = perspective;
    }
    if (mode === "ground" || mode === "space") {
      this.mode = mode;
    }
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const preset = MIX_PRESETS[this.presetName];
    // Slightly pull back ambient bed in 1st-person/space cockpit for tactical focus
    const ambScale = this.perspective === "first" ? 0.72 : this.perspective === "third" ? 0.85 : 1.0;
    this.ambientBus.gain.setTargetAtTime(preset.ambientGain * ambScale, now, 0.08);
  }

  /** Update Web Audio AudioListener position & orientation from Three.js camera/unit transform. */
  updateListener(pos, forward, up = { x: 0, y: 1, z: 0 }) {
    if (pos) {
      this._state.listenerPos = {
        x: Number(pos.x) || 0,
        y: Number(pos.y) || 0,
        z: Number(pos.z) || 0,
      };
    }
    if (!this.ctx) return;
    const L = this.ctx.listener;
    const now = this.ctx.currentTime;
    const p = this._state.listenerPos;

    if (L.positionX) {
      L.positionX.setTargetAtTime(p.x, now, 0.015);
      L.positionY.setTargetAtTime(p.y, now, 0.015);
      L.positionZ.setTargetAtTime(p.z, now, 0.015);
    } else if (typeof L.setPosition === "function") {
      L.setPosition(p.x, p.y, p.z);
    }

    if (forward) {
      const fx = Number(forward.x) || 0;
      const fy = Number(forward.y) || 0;
      const fz = Number(forward.z) || -1;
      const ux = Number(up.x) || 0;
      const uy = Number(up.y) || 1;
      const uz = Number(up.z) || 0;
      if (L.forwardX) {
        L.forwardX.setTargetAtTime(fx, now, 0.015);
        L.forwardY.setTargetAtTime(fy, now, 0.015);
        L.forwardZ.setTargetAtTime(fz, now, 0.015);
        L.upX.setTargetAtTime(ux, now, 0.015);
        L.upY.setTargetAtTime(uy, now, 0.015);
        L.upZ.setTargetAtTime(uz, now, 0.015);
      } else if (typeof L.setOrientation === "function") {
        L.setOrientation(fx, fy, fz, ux, uy, uz);
      }
    }
  }

  /** Update listener yaw from compass heading in degrees (0 = -Z / North, clockwise). */
  setHeading(headingDeg) {
    this._state.headingDeg = Number(headingDeg) || 0;
    const rad = (this._state.headingDeg * Math.PI) / 180;
    this.updateListener(null, { x: Math.sin(rad), y: 0, z: -Math.cos(rad) });
  }

  /** Duck the ambient bus briefly when a high-priority threat/explosion hits. */
  duckAmbient(durationSec = 0.35, depthDb) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const dDb = depthDb ?? MIX_PRESETS[this.presetName].duckDepthDb;
    const target = dbToLin(dDb);
    this.duckGain.gain.cancelScheduledValues(now);
    this.duckGain.gain.setValueAtTime(this.duckGain.gain.value, now);
    this.duckGain.gain.linearRampToValueAtTime(target, now + 0.025);
    this.duckGain.gain.setTargetAtTime(1.0, now + 0.06, Math.max(durationSec * 0.45, 0.08));
  }

  /** Update suppression level (0..1) and recompute muffle low-pass cutoff. */
  setSuppression(level) {
    this._state.suppression = clamp(Number(level) || 0, 0, 1);
    this._applyMuffle();
  }

  /** Update health ratio for automatic low-health low-pass muffle (< 28% HP). */
  setHealthRatio(hp, maxHp = 100) {
    const ratio = maxHp > 0 ? clamp(hp / maxHp, 0, 1) : 1;
    this._state.lowHealth = ratio < 0.28 ? clamp((0.28 - ratio) / 0.28, 0, 1) : 0;
    this._applyMuffle();
  }

  /** Trigger concussion low-pass thump + brief dampened recovery (no tinnitus whine). */
  triggerConcussion(intensity = 1.0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const amt = clamp(intensity, 0.2, 1.0);
    this.playCue("SFX_DC_Concussion_Ring_01", { bus: "threat", gain: 0.75 * amt, duck: true });
    const now = ctx.currentTime;
    this._state.concussionUntil = now + 1.35 * amt;
    this.muffleFilter.frequency.cancelScheduledValues(now);
    this.muffleFilter.frequency.setValueAtTime(this.muffleFilter.frequency.value, now);
    this.muffleFilter.frequency.exponentialRampToValueAtTime(Math.max(480, 900 - 400 * amt), now + 0.04);
    this.muffleFilter.frequency.setTargetAtTime(this._targetMuffleHz(), now + 0.45 * amt, 0.35);
  }

  _targetMuffleHz() {
    const stress = Math.max(this._state.suppression, this._state.lowHealth * 0.85);
    if (stress <= 0.01) return 20000;
    // Exponential map: 0 -> 20 kHz, 1 -> 750 Hz
    return 20000 * Math.pow(750 / 20000, stress);
  }

  _applyMuffle() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now < this._state.concussionUntil) return;
    this.muffleFilter.frequency.setTargetAtTime(this._targetMuffleHz(), now, 0.08);
  }

  /**
   * Play a non-spatialized 2D cue on a chosen bus ("ui" | "combat" | "threat" | "ambient").
   */
  async playCue(cueName, opts = {}) {
    const ctx = this.ensureContext();
    if (!ctx) return null;
    const buf = await this.loadCue(cueName);
    if (!buf) return null;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = clamp(opts.rate ?? 1.0, 0.25, 3.0);
    if (opts.detune) src.detune.value = opts.detune;

    const g = ctx.createGain();
    g.gain.value = clamp(opts.gain ?? 0.9, 0, 2.0);

    let dest = this.combatBus;
    if (opts.bus === "ui") dest = this.uiBus;
    else if (opts.bus === "threat") dest = this.threatBus;
    else if (opts.bus === "ambient") dest = this.ambientBus;

    src.connect(g);
    g.connect(dest);
    if (opts.duck || opts.bus === "threat") {
      this.duckAmbient(opts.duckDuration ?? 0.35);
    }
    src.start(0);
    return src;
  }

  /**
   * Play a 3D spatialized cue. Automatically chooses HRTF for close/threat sources
   * and equalpower for distant sources.
   */
  async playSpatial(cueName, opts = {}) {
    const ctx = this.ensureContext();
    if (!ctx) return null;
    const buf = await this.loadCue(cueName);
    if (!buf) return null;

    const pos = opts.pos || this._state.listenerPos;
    const lp = this._state.listenerPos;
    const dx = (pos.x ?? 0) - lp.x;
    const dy = (pos.y ?? 0) - lp.y;
    const dz = (pos.z ?? 0) - lp.z;
    const dist = opts.distance ?? Math.hypot(dx, dy, dz);

    const useHrtf = Boolean(opts.isThreat) || dist <= this.hrtfDistance;
    const panner = ctx.createPanner();
    panner.panningModel = useHrtf ? "HRTF" : "equalpower";
    panner.distanceModel = "inverse";
    panner.refDistance = opts.refDistance ?? (this.perspective === "aerial" ? 18 : 6);
    panner.maxDistance = opts.maxDistance ?? 220;
    panner.rolloffFactor = opts.rolloff ?? (this.perspective === "aerial" ? 0.75 : 1.15);

    const now = ctx.currentTime;
    if (panner.positionX) {
      panner.positionX.setValueAtTime(pos.x ?? 0, now);
      panner.positionY.setValueAtTime(pos.y ?? 0, now);
      panner.positionZ.setValueAtTime(pos.z ?? 0, now);
    } else if (typeof panner.setPosition === "function") {
      panner.setPosition(pos.x ?? 0, pos.y ?? 0, pos.z ?? 0);
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = clamp(opts.rate ?? 1.0, 0.25, 3.0);
    if (opts.detune) src.detune.value = opts.detune;

    const g = ctx.createGain();
    g.gain.value = clamp(opts.gain ?? 0.9, 0, 2.0);

    const dest = opts.isThreat || opts.bus === "threat" ? this.threatBus : this.combatBus;
    src.connect(g);
    g.connect(panner);
    panner.connect(dest);

    if (opts.isThreat || opts.duck) {
      this.duckAmbient(opts.duckDuration ?? 0.35);
    }
    src.start(0);
    return src;
  }

  /** Play a directional cue around the listener using a relative clock angle (0 deg = ahead). */
  playDirectionalAngle(cueName, angleDeg = 0, opts = {}) {
    const rad = ((Number(angleDeg) || 0) + this._state.headingDeg) * (Math.PI / 180);
    const radius = opts.radius ?? 4.0;
    const lp = this._state.listenerPos;
    return this.playSpatial(cueName, {
      ...opts,
      pos: {
        x: lp.x + Math.sin(rad) * radius,
        y: lp.y,
        z: lp.z - Math.cos(rad) * radius,
      },
      distance: radius,
      isThreat: true,
    });
  }

  /** Trigger a varied ground footstep cue (cycles 01/02/03 with micro pitch variation). */
  triggerFootstep(gain = 0.65) {
    const idx = (this._state.footstepIdx++ % 3) + 1;
    const rate = 0.94 + Math.random() * 0.12;
    return this.playCue("SFX_DC_Footstep_0" + idx, { bus: "combat", gain, rate });
  }

  /**
   * Bind directly to Motion Designer's Direct Control window CustomEvents
   * (plus umbrella sf:direct-control / sf:demolition events).
   */
  attachWindowListeners(target = globalThis.window) {
    if (!target || typeof target.addEventListener !== "function") return () => {};
    this.detachWindowListeners();

    const on = (type, fn) => {
      target.addEventListener(type, fn);
      this._listeners.push({ target, type, fn });
    };

    on("sf:direct-enter", (ev) => {
      const d = ev.detail || {};
      this.setPerspective(d.view || "third", d.mode || "ground");
      if (d.hp != null && d.maxHp) this.setHealthRatio(d.hp, d.maxHp);
      this.setSuppression(0);
      this.playCue("SFX_DC_Dive_Whoosh_01", { bus: "ui", gain: 0.92 });
    });

    on("sf:direct-exit", () => {
      this.setPerspective("aerial", "ground");
      this.setSuppression(0);
      this._state.lowHealth = 0;
      this._applyMuffle();
      this.playCue("SFX_DC_SnapBack_01", { bus: "ui", gain: 0.88 });
    });

    on("sf:direct-view", (ev) => {
      const d = ev.detail || {};
      this.setPerspective(d.view || "third");
    });

    on("sf:direct-mode", (ev) => {
      const d = ev.detail || {};
      this.setPerspective(d.view || this.perspective, d.mode || "ground");
    });

    on("sf:weapon-fire", (ev) => {
      const d = ev.detail || {};
      if (d.ammo === false) return;
      const rate = 0.96 + Math.random() * 0.08;
      if (this.mode === "space" || d.weapon === "laser" || d.weapon === "cannon") {
        this.playCue("SFX_DC_Space_Laser_01", { bus: "combat", gain: 0.92, rate });
      } else {
        const idx = (this._state.rifleIdx++ % 2) + 1;
        this.playCue("SFX_DC_Rifle_Fire_0" + idx, { bus: "combat", gain: 0.92, rate });
      }
    });

    on("sf:weapon-reload", () => {
      this.playCue("SFX_DC_Rifle_Reload_01", { bus: "combat", gain: 0.85 });
    });

    on("sf:weapon-state", (ev) => {
      const d = ev.detail || {};
      if (d.reloading && !this._state.wasReloading) {
        this.playCue("SFX_DC_Rifle_Reload_01", { bus: "combat", gain: 0.85 });
      }
      this._state.wasReloading = Boolean(d.reloading);
    });

    on("sf:aim-state", (ev) => {
      const d = ev.detail || {};
      const sliding = d.stance === "slide";
      if (sliding && !this._state.wasSliding) {
        this.playCue("SFX_DC_Sprint_Slide_01", { bus: "combat", gain: 0.8 });
      }
      this._state.wasSliding = sliding;
    });

    on("sf:hit-confirm", (ev) => {
      const kind = (ev.detail && ev.detail.kind) || "hit";
      if (kind === "kill") {
        this.playCue("SFX_DC_HitMarker_Kill_01", { bus: "ui", gain: 0.95 });
      } else if (kind === "crit") {
        this.playCue("SFX_DC_HitMarker_Crit_01", { bus: "ui", gain: 0.92 });
      } else {
        this.playCue("SFX_DC_HitMarker_Hit_01", { bus: "ui", gain: 0.85 });
      }
    });

    on("sf:damage-taken", (ev) => {
      const d = ev.detail || {};
      const angle = d.angle ?? 0;
      const amt = Number(d.amount) || 0;
      if (d.hp != null && d.maxHp) this.setHealthRatio(d.hp, d.maxHp);
      this.playDirectionalAngle("SFX_DC_Shield_Impact_01", angle, {
        gain: clamp(0.55 + amt / 60, 0.55, 1.05),
      });
      if (amt >= 35) {
        this.triggerConcussion(clamp(amt / 80, 0.4, 1.0));
      }
    });

    on("sf:suppression", (ev) => {
      const d = ev.detail || {};
      this.setSuppression(d.level ?? d.amount ?? 0);
    });

    on("sf:health-changed", (ev) => {
      const d = ev.detail || {};
      if (d.hp != null) this.setHealthRatio(d.hp, d.maxHp ?? 100);
    });

    on("sf:gadget-state", (ev) => {
      const d = ev.detail || {};
      if (d.id === "c4" && d.active) {
        this.playCue("SFX_Demo_C4_Beep_01", { bus: "ui", gain: 0.55, rate: 0.9 });
      }
    });

    on("sf:charge-armed", (ev) => {
      const d = ev.detail || {};
      const rem = d.remaining ?? d.seconds;
      const pos = d.position;
      if (!this._state.c4ArmedOnce || (d.seconds != null && rem === d.seconds)) {
        this._state.c4ArmedOnce = true;
        if (pos) {
          this.playSpatial("SFX_Demo_C4_Plant_01", { pos, isThreat: true, gain: 0.95 });
        } else {
          this.playCue("SFX_Demo_C4_Plant_01", { bus: "combat", gain: 0.95 });
        }
      } else {
        const rate = rem != null && rem <= 3 ? 1.0 + (3 - Math.max(0, rem)) * 0.08 : 1.0;
        if (pos) {
          this.playSpatial("SFX_Demo_C4_Beep_01", { pos, isThreat: true, gain: 0.85, rate });
        } else {
          this.playCue("SFX_Demo_C4_Beep_01", { bus: "combat", gain: 0.85, rate });
        }
      }
    });

    on("sf:blast-detonate", (ev) => {
      const d = ev.detail || {};
      this._state.c4ArmedOnce = false;
      const pos = d.position;
      if (pos) {
        const lp = this._state.listenerPos;
        const dist = Math.hypot((pos.x ?? 0) - lp.x, (pos.y ?? 0) - lp.y, (pos.z ?? 0) - lp.z);
        this.playSpatial("SFX_Demo_C4_Detonate_01", {
          pos,
          distance: dist,
          isThreat: true,
          bus: "threat",
          gain: 1.05,
          duckDuration: 0.65,
        });
        const blastRadius = d.radius ?? 24;
        if (dist <= blastRadius * 1.15 && this.perspective !== "aerial") {
          this.triggerConcussion(clamp(1.0 - dist / (blastRadius * 1.25), 0.35, 1.0));
        }
      } else {
        this.playCue("SFX_Demo_C4_Detonate_01", { bus: "threat", gain: 1.0, duckDuration: 0.65 });
      }
    });

    on("sf:ship-state", (ev) => {
      const d = ev.detail || {};
      const boosting = Boolean(d.boost);
      if (boosting && !this._state.wasBoosting) {
        this.playCue("SFX_DC_Space_Thruster_Boost_01", { bus: "combat", gain: 0.92 });
      }
      this._state.wasBoosting = boosting;
    });

    on("sf:target-lead", (ev) => {
      const d = ev.detail || {};
      const locked = Boolean(d.locked);
      if (locked && !this._state.wasLocked) {
        this.playCue("SFX_DC_HitMarker_Hit_01", { bus: "ui", gain: 0.55, rate: 1.28 });
      }
      this._state.wasLocked = locked;
    });

    on("sf:base-alert", (ev) => {
      const d = ev.detail || {};
      if (d.kind === "danger") {
        this.playCue("SFX_Raid_Extract_Countdown_01", { bus: "ui", gain: 0.72, rate: 1.05 });
      }
    });

    on("sf:heading", (ev) => {
      const d = ev.detail || {};
      if (d.heading != null) this.setHeading(d.heading);
    });

    on("sf:camera-shake", (ev) => {
      const d = ev.detail || {};
      if ((Number(d.trauma) || 0) >= 0.75 && this.perspective !== "aerial") {
        this.triggerConcussion(clamp(d.trauma, 0.5, 1.0));
      }
    });

    // Backwards-compatible umbrella events
    on("sf:direct-control", (ev) => {
      const d = ev.detail || {};
      if (d.active === true) {
        this.setPerspective(d.view || "third", d.mode || "ground");
        this.playCue("SFX_DC_Dive_Whoosh_01", { bus: "ui", gain: 0.9 });
      } else if (d.active === false) {
        this.setPerspective("aerial", "ground");
        this.playCue("SFX_DC_SnapBack_01", { bus: "ui", gain: 0.85 });
      }
    });

    on("sf:demolition", (ev) => {
      const d = ev.detail || {};
      if (d.action === "plant") this.playCue("SFX_Demo_C4_Plant_01", { bus: "combat", gain: 0.9 });
      else if (d.action === "beep") this.playCue("SFX_Demo_C4_Beep_01", { bus: "combat", gain: 0.8 });
      else if (d.action === "detonate") this.playCue("SFX_Demo_C4_Detonate_01", { bus: "threat", gain: 1.0 });
    });

    return () => this.detachWindowListeners();
  }

  detachWindowListeners() {
    for (const { target, type, fn } of this._listeners) {
      target.removeEventListener(type, fn);
    }
    this._listeners = [];
  }

  dispose() {
    this.detachWindowListeners();
    if (this.ctx && !this._externalCtx) {
      this.ctx.close().catch(() => {});
    }
    this.buffers.clear();
  }
}

export function createDirectControlAudioEngine(options) {
  return new DirectControlAudioEngine(options);
}

/**
 * Starfall RTS — v46 Rapier3D Physics Collision-Impulse to Web Audio Bridge
 * Maps material type ("stone" | "metal" | "crystal") + closing velocity/mass impulse
 * to pitch & gain, enforces minimum impulse threshold and a strict global voice cap
 * of 8 concurrent debris voices so chain explosions never clip or distort.
 *
 * Aligned directly to Motion Designer's sf:debris-impact & sf:structure-collapsed events.
 */

const MATERIAL_POOLS = {
  stone: ["SFX_Debris_Stone_01", "SFX_Debris_Stone_02"],
  metal: ["SFX_Debris_Metal_01", "SFX_Debris_Metal_02"],
  crystal: ["SFX_Debris_Crystal_01", "SFX_Debris_Crystal_02"],
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export class PhysicsAudioBridge {
  /**
   * @param {import('./dc_audio_engine.js').DirectControlAudioEngine} audioEngine
   * @param {object} [options]
   * @param {number} [options.maxVoices=8] - Strict global cap on concurrent debris voices
   * @param {number} [options.minImpulse=1.8] - Minimum collision impulse required to trigger audio
   * @param {number} [options.maxImpulse=35.0] - Impulse mapped to full gain
   * @param {number} [options.minIntervalMs=35] - Per-material debounce window in ms
   */
  constructor(audioEngine, options = {}) {
    this.engine = audioEngine;
    this.maxVoices = options.maxVoices ?? 8;
    this.minImpulse = options.minImpulse ?? 1.8;
    this.maxImpulse = options.maxImpulse ?? 35.0;
    this.minIntervalMs = options.minIntervalMs ?? 35;

    this._activeVoices = new Set();
    this._lastMaterialTime = { stone: 0, metal: 0, crystal: 0 };
    this._variantCursor = { stone: 0, metal: 0, crystal: 0 };
    this._listeners = [];
  }

  /** Preload all debris & structural destruction cues. */
  async preloadAll() {
    const names = [
      ...MATERIAL_POOLS.stone,
      ...MATERIAL_POOLS.metal,
      ...MATERIAL_POOLS.crystal,
      "SFX_Destruct_Groan_01",
      "SFX_Destruct_Collapse_01",
    ];
    await this.engine.preloadAll(names);
  }

  /** Current number of live debris voices (always <= maxVoices). */
  get activeVoiceCount() {
    return this._activeVoices.size;
  }

  /**
   * Handle a single Rapier3D debris collision impulse.
   * @param {object} impact
   * @param {"stone"|"metal"|"crystal"} [impact.material="stone"]
   * @param {number} [impact.impulse] - Precomputed impulse magnitude (or computed from velocity * mass)
   * @param {number} [impact.velocity] - Closing velocity (m/s)
   * @param {number} [impact.mass=1] - Chunk mass (kg)
   * @param {number} [impact.size=1] - Relative chunk scale (0.3 = small shard, 2.5 = huge slab)
   * @param {{x:number, y:number, z:number}} [impact.position] - World position
   * @returns {Promise<boolean>} true if a voice was spawned, false if gated/capped
   */
  async onDebrisImpact(impact = {}) {
    const material = MATERIAL_POOLS[impact.material] ? impact.material : "stone";
    const impulse =
      impact.impulse != null
        ? Number(impact.impulse)
        : Math.abs(Number(impact.velocity) || 0) * Math.max(0.25, Number(impact.mass) || 1);

    if (!Number.isFinite(impulse) || impulse < this.minImpulse) {
      return false;
    }

    // Strict global voice cap (8 concurrent debris voices max)
    if (this._activeVoices.size >= this.maxVoices) {
      return false;
    }

    // Per-material micro-debounce so simultaneous contact points don't phase-stack
    const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (nowMs - (this._lastMaterialTime[material] || 0) < this.minIntervalMs) {
      return false;
    }
    this._lastMaterialTime[material] = nowMs;

    const norm = clamp(
      (impulse - this.minImpulse) / Math.max(this.maxImpulse - this.minImpulse, 0.1),
      0,
      1
    );
    // Logarithmic gain curve for natural dynamic scaling
    const gain = clamp(0.18 + Math.pow(norm, 0.65) * 0.78, 0.15, 0.96);

    // Larger chunks pitch down, small shards pitch up, plus subtle organic jitter
    const size = clamp(Number(impact.size) || 1.0, 0.35, 2.5);
    const sizeRate = clamp(1.18 - size * 0.18, 0.72, 1.28);
    const jitter = 0.95 + Math.random() * 0.1;
    const rate = clamp(sizeRate * jitter, 0.68, 1.35);

    const pool = MATERIAL_POOLS[material];
    const cueName = pool[this._variantCursor[material]++ % pool.length];

    // Reserve voice slot immediately before async decode/start to keep cap rock-solid
    const token = { cueName, startedAt: nowMs };
    this._activeVoices.add(token);

    try {
      const src = impact.position
        ? await this.engine.playSpatial(cueName, {
            pos: impact.position,
            gain,
            rate,
            isThreat: false,
            bus: "combat",
          })
        : await this.engine.playCue(cueName, { gain, rate, bus: "combat" });

      if (!src) {
        this._activeVoices.delete(token);
        return false;
      }
      src.onended = () => {
        this._activeVoices.delete(token);
      };
      return true;
    } catch (_) {
      this._activeVoices.delete(token);
      return false;
    }
  }

  /** Trigger structural stress groan prior to collapse. */
  onStructureGroan(position, gain = 0.88) {
    if (position) {
      return this.engine.playSpatial("SFX_Destruct_Groan_01", {
        pos: position,
        gain,
        isThreat: true,
        bus: "combat",
      });
    }
    return this.engine.playCue("SFX_Destruct_Groan_01", { gain, bus: "combat" });
  }

  /** Trigger heavy building collapse rumble + cascading rubble. */
  onStructureCollapse(position, gain = 1.0) {
    if (position) {
      return this.engine.playSpatial("SFX_Destruct_Collapse_01", {
        pos: position,
        gain,
        isThreat: true,
        bus: "threat",
        duckDuration: 0.7,
      });
    }
    return this.engine.playCue("SFX_Destruct_Collapse_01", {
      gain,
      bus: "threat",
      duckDuration: 0.7,
    });
  }

  /**
   * Convenience adapter for Rapier3D EventQueue.drainContactForceEvents.
   * @param {object} event - Rapier ContactForceEvent (has totalForceMagnitude(), collider1(), collider2())
   * @param {(handle:number) => {material?:string, position?:{x,y,z}, size?:number}|null} lookupMeta
   */
  handleRapierContactForce(event, lookupMeta) {
    if (!event || typeof event.totalForceMagnitude !== "function") return false;
    const force = event.totalForceMagnitude();
    // Convert 60 Hz step force to approximate impulse (F * dt)
    const impulse = force * (1 / 60);
    if (impulse < this.minImpulse) return false;
    const meta =
      (lookupMeta && (lookupMeta(event.collider1()) || lookupMeta(event.collider2()))) || {};
    return this.onDebrisImpact({
      material: meta.material || "stone",
      impulse,
      size: meta.size ?? 1.0,
      position: meta.position,
    });
  }

  /** Bind directly to Motion Designer's sf:debris-impact & sf:structure-collapsed window events. */
  attachWindowListeners(target = globalThis.window) {
    if (!target || typeof target.addEventListener !== "function") return () => {};
    this.detachWindowListeners();

    const on = (type, fn) => {
      target.addEventListener(type, fn);
      this._listeners.push({ target, type, fn });
    };

    on("sf:debris-impact", (ev) => {
      const d = ev.detail || {};
      this.onDebrisImpact({
        material: d.material || "stone",
        impulse: d.impulse,
        velocity: d.velocity,
        mass: d.mass,
        size: d.size,
        position: d.position,
      });
    });

    on("sf:structure-collapsed", (ev) => {
      const d = ev.detail || {};
      this.onStructureCollapse(d.position);
    });

    on("sf:structure-groan", (ev) => {
      const d = ev.detail || {};
      this.onStructureGroan(d.position);
    });

    return () => this.detachWindowListeners();
  }

  detachWindowListeners() {
    for (const { target, type, fn } of this._listeners) {
      target.removeEventListener(type, fn);
    }
    this._listeners = [];
  }
}

export function createPhysicsAudioBridge(audioEngine, options) {
  return new PhysicsAudioBridge(audioEngine, options);
}

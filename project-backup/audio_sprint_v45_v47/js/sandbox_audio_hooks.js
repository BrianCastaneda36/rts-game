/**
 * Starfall RTS — v47 Living Faction Sandbox, Science & Evolution Audio Hooks
 * Self-contained ES module binding ALL 26 Game Designer Bot sf:* v47+ CustomEvents
 * (/workspace/design_specs/STARFALL_V47_SYSTEMS_AND_UI_SPEC.md §6 Cross-Team Handoff Table)
 * plus backwards-compatible umbrella events (sf:era, sf:raid, sf:extract, sf:science,
 * sf:fringe, sf:evolve, sf:galaxy-event).
 *
 * Drop-in: Grok Bot never needs to touch ui.js core logic.
 */

const PACK_C_CUES = [
  "SFX_Era_Advance_01",
  "SFX_Trade_Convoy_Deal_01",
  "SFX_Raid_Vault_Breach_01",
  "SFX_Raid_Extract_Countdown_01",
  "SFX_Raid_VIP_Abduct_01",
  "SFX_Sci_Standard_Unlock_01",
  "SFX_Sci_Fringe_LockIn_01",
  "SFX_Evo_Mutation_01",
  "SFX_Event_Starfall_Meteor_01",
  "SFX_Event_IonStorm_01",
];

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export class SandboxAudioHooks {
  /**
   * @param {import('./dc_audio_engine.js').DirectControlAudioEngine} audioEngine
   */
  constructor(audioEngine) {
    this.engine = audioEngine;
    this._listeners = [];
    this._lastFringePulseMs = 0;
  }

  async preloadAll() {
    await this.engine.preloadAll(PACK_C_CUES);
  }

  /**
   * Subscribe to all 26 v47+ sf:* window CustomEvents + umbrella aliases.
   * @param {EventTarget} [target=window]
   * @returns {() => void} unsubscribe function
   */
  attach(target = globalThis.window) {
    if (!target || typeof target.addEventListener !== "function") return () => {};
    this.detach();

    const on = (type, fn) => {
      target.addEventListener(type, fn);
      this._listeners.push({ target, type, fn });
    };

    // 1. sf:era-progress
    on("sf:era-progress", () => {
      this.engine.playCue("SFX_DC_HitMarker_Hit_01", { bus: "ui", gain: 0.52, rate: 1.25 });
    });

    // 2. sf:era-advance { team, era, eraName, legacyName, race, isLocal }
    on("sf:era-advance", (ev) => {
      const d = ev.detail || {};
      if (d.isLocal === false) return;
      const era = Number(d.era) || 1;
      const rate = clamp(0.95 + (era - 1) * 0.035, 0.92, 1.12);
      this.engine.playCue("SFX_Era_Advance_01", { bus: "ui", gain: 0.95, rate, duck: true, duckDuration: 0.8 });
    });

    // 3. sf:biomass-warning { team, biomass, starving }
    on("sf:biomass-warning", () => {
      this.engine.playCue("SFX_Raid_Extract_Countdown_01", { bus: "ui", gain: 0.62, rate: 0.82 });
    });

    // 4. sf:diplo-open / sf:diplo-change { a, b, from, to, cause }
    on("sf:diplo-open", () => {
      this.engine.playCue("SFX_DC_SnapBack_01", { bus: "ui", gain: 0.45, rate: 1.15 });
    });
    on("sf:diplo-change", (ev) => {
      const d = ev.detail || {};
      const to = String(d.to || "").toLowerCase();
      if (to === "war" || to === "hostile") {
        this.engine.playCue("SFX_Raid_VIP_Abduct_01", { bus: "ui", gain: 0.88, duck: true });
      } else {
        this.engine.playCue("SFX_Trade_Convoy_Deal_01", { bus: "ui", gain: 0.82 });
      }
    });

    // 5. sf:convoy-depart / sf:convoy-arrive / sf:convoy-destroyed { convoyId, owner, partner, cargo, pos }
    on("sf:convoy-depart", (ev) => {
      const pos = ev.detail && ev.detail.pos;
      if (pos) {
        this.engine.playSpatial("SFX_DC_Space_Thruster_Boost_01", { pos, gain: 0.42, rate: 0.85 });
      } else {
        this.engine.playCue("SFX_Trade_Convoy_Deal_01", { bus: "ui", gain: 0.5, rate: 0.88 });
      }
    });
    on("sf:convoy-arrive", () => {
      this.engine.playCue("SFX_Trade_Convoy_Deal_01", { bus: "ui", gain: 0.85 });
    });
    on("sf:convoy-destroyed", (ev) => {
      const pos = ev.detail && ev.detail.pos;
      if (pos) {
        this.engine.playSpatial("SFX_Destruct_Collapse_01", { pos, gain: 0.65, isThreat: true });
      } else {
        this.engine.playCue("SFX_Destruct_Collapse_01", { bus: "combat", gain: 0.55 });
      }
    });

    // 6. sf:pillage { team, targetId, targetType, loot }
    on("sf:pillage", () => {
      this.engine.playCue("SFX_Trade_Convoy_Deal_01", { bus: "ui", gain: 0.78, rate: 0.86 });
    });

    // 7. sf:sabotage-planted / sf:sabotage-detonated / sf:sabotage-defused { team, targetId, kind, remaining }
    on("sf:sabotage-planted", () => {
      this.engine.playCue("SFX_Demo_C4_Plant_01", { bus: "combat", gain: 0.88 });
    });
    on("sf:sabotage-detonated", (ev) => {
      const kind = ev.detail && ev.detail.kind;
      if (kind === "shield") {
        this.engine.playCue("SFX_DC_Shield_Impact_01", { bus: "threat", gain: 0.95, rate: 0.75, duck: true });
      } else {
        this.engine.playCue("SFX_Demo_C4_Detonate_01", { bus: "threat", gain: 0.95, duck: true });
      }
    });
    on("sf:sabotage-defused", () => {
      this.engine.playCue("SFX_Sci_Standard_Unlock_01", { bus: "ui", gain: 0.72, rate: 1.08 });
    });

    // 8. sf:blackmarket-open / sf:blackmarket-buy { team, itemId, price }
    on("sf:blackmarket-open", () => {
      this.engine.playCue("SFX_DC_Dive_Whoosh_01", { bus: "ui", gain: 0.52, rate: 0.85 });
    });
    on("sf:blackmarket-buy", () => {
      this.engine.playCue("SFX_Trade_Convoy_Deal_01", { bus: "ui", gain: 0.86, rate: 0.92 });
    });

    // 9. sf:vault-breach { raider, owner, storageId, storageType }
    on("sf:vault-breach", () => {
      this.engine.playCue("SFX_Raid_Vault_Breach_01", { bus: "threat", gain: 0.98, duck: true, duckDuration: 0.65 });
    });

    // 10. sf:loot-grabbed { carrierId, lootId, category, owner }
    on("sf:loot-grabbed", (ev) => {
      const cat = String((ev.detail && ev.detail.category) || "").toLowerCase();
      if (cat === "vip" || cat === "hostage" || cat === "royalty") {
        this.engine.playCue("SFX_Raid_VIP_Abduct_01", { bus: "ui", gain: 0.92, duck: true });
      } else {
        this.engine.playCue("SFX_Trade_Convoy_Deal_01", { bus: "ui", gain: 0.82, rate: 1.06 });
      }
    });

    // 11. sf:extraction-start { beaconId, team, pos, duration, loot[], view }
    on("sf:extraction-start", (ev) => {
      const pos = ev.detail && ev.detail.pos;
      if (pos) {
        this.engine.playSpatial("SFX_Raid_Extract_Countdown_01", { pos, gain: 0.95, isThreat: true });
      } else {
        this.engine.playCue("SFX_Raid_Extract_Countdown_01", { bus: "ui", gain: 0.92 });
      }
    });

    // 12. sf:extraction-tick { beaconId, remaining, loaded }
    on("sf:extraction-tick", (ev) => {
      const rem = Number(ev.detail && ev.detail.remaining);
      const urgent = Number.isFinite(rem) && rem <= 5;
      const rate = urgent ? clamp(1.0 + (5 - Math.max(0, rem)) * 0.055, 1.0, 1.28) : 1.0;
      const gain = urgent ? 0.86 : 0.62;
      this.engine.playCue("SFX_Raid_Extract_Countdown_01", { bus: "ui", gain, rate });
    });

    // 13. sf:extraction-success { beaconId, team, loot[] }
    on("sf:extraction-success", () => {
      this.engine.playCue("SFX_Era_Advance_01", { bus: "ui", gain: 0.9, rate: 1.08, duck: true });
    });

    // 14. sf:extraction-failed { beaconId, team, loot[], reason, dropPos }
    on("sf:extraction-failed", () => {
      this.engine.playCue("SFX_Raid_VIP_Abduct_01", { bus: "ui", gain: 0.9, rate: 0.9, duck: true });
    });

    // 15. sf:hostage-taken { captor, victim, vipType, vipId }
    on("sf:hostage-taken", () => {
      this.engine.playCue("SFX_Raid_VIP_Abduct_01", { bus: "threat", gain: 0.95, duck: true });
    });

    // 16. sf:ransom-offer / sf:ransom-paid / sf:hostage-rescued
    on("sf:ransom-offer", () => {
      this.engine.playCue("SFX_Raid_Extract_Countdown_01", { bus: "ui", gain: 0.72, rate: 0.92 });
    });
    on("sf:ransom-paid", () => {
      this.engine.playCue("SFX_Trade_Convoy_Deal_01", { bus: "ui", gain: 0.88 });
    });
    on("sf:hostage-rescued", () => {
      this.engine.playCue("SFX_Era_Advance_01", { bus: "ui", gain: 0.88, rate: 1.05, duck: true });
    });

    // 17. sf:science-complete { team, nodeId, branch, tier }
    on("sf:science-complete", () => {
      this.engine.playCue("SFX_Sci_Standard_Unlock_01", { bus: "ui", gain: 0.9 });
    });

    // 18. sf:fringe-confirm-open { nodeId, race }
    on("sf:fringe-confirm-open", () => {
      this.engine.playCue("SFX_Destruct_Groan_01", { bus: "ui", gain: 0.48, rate: 0.78 });
    });

    // 19. sf:fringe-hold-progress { nodeId, progress 0..1 }
    on("sf:fringe-hold-progress", (ev) => {
      const progress = clamp(Number(ev.detail && ev.detail.progress) || 0, 0, 1);
      const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
      const interval = 280 - progress * 150;
      if (nowMs - this._lastFringePulseMs >= interval) {
        this._lastFringePulseMs = nowMs;
        this.engine.playCue("SFX_Demo_C4_Beep_01", {
          bus: "ui",
          gain: 0.35 + progress * 0.4,
          rate: 0.78 + progress * 0.48,
        });
      }
    });

    // 20. sf:fringe-cancel { nodeId }
    on("sf:fringe-cancel", () => {
      this.engine.playCue("SFX_DC_SnapBack_01", { bus: "ui", gain: 0.55, rate: 0.9 });
    });

    // 21. sf:fringe-lockin { team, race, nodeId, sacrifices[], grants[] }
    on("sf:fringe-lockin", () => {
      this.engine.playCue("SFX_Sci_Fringe_LockIn_01", {
        bus: "threat",
        gain: 1.0,
        duck: true,
        duckDuration: 0.9,
      });
    });

    // 22. sf:evolution-tier { unitId, team, race, fromTier, toTier, pos, isLocal }
    on("sf:evolution-tier", (ev) => {
      const d = ev.detail || {};
      const tier = Number(d.toTier) || 2;
      const rate = tier >= 3 ? 0.92 : 1.02;
      if (d.pos && d.isLocal === false) {
        this.engine.playSpatial("SFX_Evo_Mutation_01", { pos: d.pos, gain: 0.75, rate });
      } else {
        this.engine.playCue("SFX_Evo_Mutation_01", { bus: "threat", gain: 0.95, rate, duck: true });
      }
    });

    // 23. sf:starfall-warning / sf:starfall-impact { pos, crystals, eta }
    on("sf:starfall-warning", () => {
      this.engine.playCue("SFX_Raid_Extract_Countdown_01", { bus: "ui", gain: 0.75, rate: 0.9 });
    });
    on("sf:starfall-impact", (ev) => {
      const pos = ev.detail && ev.detail.pos;
      if (pos) {
        this.engine.playSpatial("SFX_Event_Starfall_Meteor_01", {
          pos,
          gain: 1.0,
          isThreat: true,
          bus: "threat",
          duckDuration: 0.8,
        });
      } else {
        this.engine.playCue("SFX_Event_Starfall_Meteor_01", {
          bus: "threat",
          gain: 0.98,
          duck: true,
          duckDuration: 0.8,
        });
      }
    });

    // 24. sf:ion-storm-start / sf:ion-storm-end { pos, radius, duration }
    on("sf:ion-storm-start", (ev) => {
      const pos = ev.detail && ev.detail.pos;
      if (pos) {
        this.engine.playSpatial("SFX_Event_IonStorm_01", { pos, gain: 0.92, isThreat: true });
      } else {
        this.engine.playCue("SFX_Event_IonStorm_01", { bus: "threat", gain: 0.92, duck: true });
      }
    });
    on("sf:ion-storm-end", () => {
      this.engine.playCue("SFX_DC_SnapBack_01", { bus: "ui", gain: 0.5, rate: 0.95 });
    });

    // 25. sf:drop-pod { team, pos, payload }
    on("sf:drop-pod", (ev) => {
      const pos = ev.detail && ev.detail.pos;
      if (pos) {
        this.engine.playSpatial("SFX_DC_Dive_Whoosh_01", { pos, gain: 0.82, rate: 0.92 });
        setTimeout(() => {
          this.engine.playSpatial("SFX_Debris_Metal_01", { pos, gain: 0.88, isThreat: true });
        }, 320);
      } else {
        this.engine.playCue("SFX_DC_Dive_Whoosh_01", { bus: "combat", gain: 0.82 });
      }
    });

    // 26. sf:hero-rank-up { heroId, team, rank, rankName }
    on("sf:hero-rank-up", () => {
      this.engine.playCue("SFX_Sci_Standard_Unlock_01", { bus: "ui", gain: 0.88, rate: 0.94 });
    });

    // Backwards-compatible umbrella aliases
    on("sf:era", () => this.engine.playCue("SFX_Era_Advance_01", { bus: "ui", gain: 0.95, duck: true }));
    on("sf:raid", () => this.engine.playCue("SFX_Raid_Vault_Breach_01", { bus: "threat", gain: 0.95, duck: true }));
    on("sf:extract", () => this.engine.playCue("SFX_Raid_Extract_Countdown_01", { bus: "ui", gain: 0.88 }));
    on("sf:science", () => this.engine.playCue("SFX_Sci_Standard_Unlock_01", { bus: "ui", gain: 0.9 }));
    on("sf:fringe", () => this.engine.playCue("SFX_Sci_Fringe_LockIn_01", { bus: "threat", gain: 1.0, duck: true }));
    on("sf:evolve", () => this.engine.playCue("SFX_Evo_Mutation_01", { bus: "threat", gain: 0.95, duck: true }));
    on("sf:galaxy-event", (ev) => {
      const kind = String((ev.detail && ev.detail.kind) || "").toLowerCase();
      if (kind.includes("ion")) {
        this.engine.playCue("SFX_Event_IonStorm_01", { bus: "threat", gain: 0.92, duck: true });
      } else {
        this.engine.playCue("SFX_Event_Starfall_Meteor_01", { bus: "threat", gain: 0.96, duck: true });
      }
    });

    return () => this.detach();
  }

  detach() {
    for (const { target, type, fn } of this._listeners) {
      target.removeEventListener(type, fn);
    }
    this._listeners = [];
  }

  dispose() {
    this.detach();
  }
}

export function installSandboxAudioHooks(audioEngine, target = globalThis.window) {
  const hooks = new SandboxAudioHooks(audioEngine);
  hooks.attach(target);
  return hooks;
}

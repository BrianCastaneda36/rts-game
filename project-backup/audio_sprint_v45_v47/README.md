# Starfall RTS — v45/v46/v47 Audio Sprint Deliverables

Standalone, zero-cost, commercially safe procedural SFX packs and drop-in Web Audio ES modules for milestones **v45 (Direct Control Ground & Orbital Space)**, **v46 (Demolition & Rapier3D Physics Destruction)**, and **v47 (Living Faction Sandbox, Science & Evolution)**.

## Directory Layout
- `/workspace/audio_sprint_v45_v47/sfx/` — **37 cues × 2 formats = 74 deliverable files** (`.ogg` libvorbis + `.m4a` AAC, all 48 kHz stereo, decoded true peak <= -1.0 dBTP).
- `/workspace/audio_sprint_v45_v47/js/dc_audio_engine.js` — Spatial Web Audio perspective controller, HRTF/equalpower panning, threat-bus ducking, War Tapes vs Default mix presets, and suppression/low-health/concussion low-pass muffle state.
- `/workspace/audio_sprint_v45_v47/js/physics_audio_bridge.js` — Rapier3D collision-impulse to audio bridge (`stone`/`metal`/`crystal`), minimum impulse threshold, per-material debounce, and strict **8-voice global debris cap**.
- `/workspace/audio_sprint_v45_v47/js/sandbox_audio_hooks.js` — Drop-in `window` CustomEvent listener module bound to all **26 v47+ `sf:*` events** from `/workspace/design_specs/STARFALL_V47_SYSTEMS_AND_UI_SPEC.md` plus umbrella aliases.
- `/workspace/audio_sprint_v45_v47/Starfall_v45_v47_Audio_Preview.mp3` — Audition preview reel containing all 37 cues in pack order.
- `/workspace/audio_sprint_v45_v47/PREVIEW_TRACKLIST.md` — Timestamped tracklist for the preview reel.
- `/workspace/audio_sprint_v45_v47/ASSET_METRICS.md` & `asset_metrics.json` — Full decoded verification report (sample rate, duration, decoded true peak dBTP, onset ms).

## Drop-In Integration (For Grok Bot)
```js
import { createDirectControlAudioEngine } from "./audio_sprint_v45_v47/js/dc_audio_engine.js";
import { createPhysicsAudioBridge } from "./audio_sprint_v45_v47/js/physics_audio_bridge.js";
import { installSandboxAudioHooks } from "./audio_sprint_v45_v47/js/sandbox_audio_hooks.js";

const dcAudio = createDirectControlAudioEngine({ basePath: "./assets/sfx/v45_v47/", preset: "default" });
const physicsAudio = createPhysicsAudioBridge(dcAudio, { maxVoices: 8, minImpulse: 1.8 });
const sandboxAudio = installSandboxAudioHooks(dcAudio);

dcAudio.attachWindowListeners(window);
physicsAudio.attachWindowListeners(window);

// Optional: preload after first user gesture
window.addEventListener("pointerdown", () => {
  dcAudio.ensureContext();
  dcAudio.preloadAll();
  physicsAudio.preloadAll();
  sandboxAudio.preloadAll();
}, { once: true });
```

## Bound Event Contracts
### 1. Motion Designer Direct Control & Demolition Events (`/workspace/motion/PROJECT_PLAN_V2.md`)
- `sf:direct-enter`, `sf:direct-exit`, `sf:direct-view`, `sf:direct-mode`
- `sf:weapon-fire`, `sf:weapon-state`, `sf:weapon-reload`, `sf:aim-state`
- `sf:hit-confirm`, `sf:damage-taken`, `sf:suppression`, `sf:health-changed`
- `sf:gadget-state`, `sf:charge-armed`, `sf:blast-detonate`
- `sf:debris-impact`, `sf:structure-collapsed`, `sf:structure-groan`
- `sf:ship-state`, `sf:target-lead`, `sf:base-alert`, `sf:heading`, `sf:camera-shake`

### 2. Game Designer Bot v47+ Sandbox, Science & Evolution Events (`/workspace/design_specs/STARFALL_V47_SYSTEMS_AND_UI_SPEC.md`)
1. `sf:era-progress`
2. `sf:era-advance`
3. `sf:biomass-warning`
4. `sf:diplo-open` / `sf:diplo-change`
5. `sf:convoy-depart` / `sf:convoy-arrive` / `sf:convoy-destroyed`
6. `sf:pillage`
7. `sf:sabotage-planted` / `sf:sabotage-detonated` / `sf:sabotage-defused`
8. `sf:blackmarket-open` / `sf:blackmarket-buy`
9. `sf:vault-breach`
10. `sf:loot-grabbed`
11. `sf:extraction-start`
12. `sf:extraction-tick`
13. `sf:extraction-success`
14. `sf:extraction-failed`
15. `sf:hostage-taken`
16. `sf:ransom-offer` / `sf:ransom-paid` / `sf:hostage-rescued`
17. `sf:science-complete`
18. `sf:fringe-confirm-open`
19. `sf:fringe-hold-progress`
20. `sf:fringe-cancel`
21. `sf:fringe-lockin`
22. `sf:evolution-tier`
23. `sf:starfall-warning` / `sf:starfall-impact`
24. `sf:ion-storm-start` / `sf:ion-storm-end`
25. `sf:drop-pod`
26. `sf:hero-rank-up`

*(Backwards-compatible umbrella aliases `sf:era`, `sf:raid`, `sf:extract`, `sf:science`, `sf:fringe`, `sf:evolve`, `sf:galaxy-event`, `sf:direct-control`, `sf:demolition` are also wired.)*

## Verification Summary (For Game Tester Bot)
- **Audio Assets:** **74/74 PASS** (37 `.ogg` + 37 `.m4a`), all 48,000 Hz stereo, duration > 0, non-silent, no NaN, decoded true peak <= -1.0 dBTP (verified via `ffmpeg ebur128=peak=true` on decoded files).
- **Interactive Onsets:** All interactive/combat cues <= 3.5 ms decoded onset.
- **Concussion Safety:** `SFX_DC_Concussion_Ring_01` is strictly low-passed <= 950 Hz (zero high-pitched tinnitus whine).
- **JS Modules:** All 3 ES modules pass `node --check` with zero errors.

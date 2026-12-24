# Starfall RTS — Master Plan (Dec 24, 2026)

Live URL: https://briancastaneda36.github.io/rts-game/
Repo: /workspace/rts-game (BrianCastaneda36/rts-game, main)
Constraint: Hold paid tools (Suno, Meshy) until next week's payday. All current work uses zero-cost local tools (Three.js, Rust/Rapier3D WASM, Blender, local audio foley, Playwright QA).

## Architecture (Researched Best Practices)
- **Rendering:** Keep Three.js 0.170 (WebGPU + WebGL fallback + safety net) so all 41 versions of RTS gameplay, races, maps, and multiplayer stay intact.
- **Physics & Destruction Core:** Rust **Rapier3D WASM** (`@dimforge/rapier3d-compat`, Apache-2.0) stepped at a fixed 60 Hz timestep independent of render FPS:
  - Static heightfield/trimesh for terrain & intact buildings.
  - Kinematic capsule `CharacterController` (autostep, slope limits, ground snap) for 1st/3rd-person infantry; `VehicleController` for tanks/armor.
  - Dynamic cuboid/convex-hull rigid bodies for fractured building chunks, capped with a global debris pool, auto-sleep after settling, and kept off the RTS pathfinding grid.
- **Direct Control (Battlefield 6–Style):**
  - Seamless camera swoop from aerial RTS view into 3rd-person over-the-shoulder (with 1st-person visor toggle) on any selected unit (`V` or HUD button), PointerLock aim, instant snap-back (`V`/`Esc`).
  - Movement & Gunplay: WASD, Shift sprint (FOV pull + sway), C/Ctrl crouch/slide, Space jump, RMB ADS (tighter spread + zoom), LMB fire with projectile tracers/drop, spring recoil + recovery, ammo/reload, hit-markers (hit/crit/kill), directional damage arcs, and combined-arms infantry/vehicle drop-in.
  - Demolition Unit: plant glowing C4 charge on enemy structures -> countdown + blast warning -> swap intact mesh for pre-fractured chunks -> Rapier3D blast impulse + real physics collapse, shockwave, sparks, dust plume, crater, camera shake.
- **AAA UI Architecture:**
  - Readability & contrast first at 1366x768 and 1920x1080 across all 4 races.
  - Clean state hooks (`data-race`, `data-age`, `data-low-power`, `sf:build`, `sf:select`, `sf:direct-control`) so faction chrome, HUD motion, and UI SFX stay cleanly decoupled and stack without conflicts.

## Phased Milestones (Step-by-Step, Push Each)
1. **v42 (In Progress — Grok Bot):** Finish testing and push v42 (async PBO blank check, portrait-corner fix, 30s deferred portraits + dimmed emblem placeholders, early-exit shader wait) + capture baseline UI screenshots at 1920x1080 and 1366x768.
2. **v43–v44 — AAA UI Overhaul Loop (All Bots):**
   - **Grok Bot:** Wire clean state hooks (`data-race`, `data-age`, `data-low-power`, custom events), integrate Game Designer Bot's faction HUD chrome + static icons/portraits and Motion Designer's HUD motion + pause/end-screen kit + Logo v2, verify all 5 modes + upgrade, and push.
   - **Game Designer Bot:** Faction HUD chrome (Avian, Reptilian, Nordic, Mantis), top telemetry bar + power gauge, framed minimap, command card + selection dossier, static icons/portraits for the 9 remaining core units/buildings.
   - **Motion Designer:** HUD motion layer (`hud-motion.css/.js`), upgraded pause/Options/victory/defeat screens, Logo v2, and main menu choreography cleanly layered over faction chrome.
   - **Sound Board Specialist:** AAA UI SFX pass (hover, click, build/cancel, low-power, age-up, minimap ping) wired to the state hooks (music held for Suno next week).
   - **Game Tester Bot:** Screenshot-and-score audit (1–10 per screen at 1366x768 & 1920x1080 across all 4 races) -> concrete fix list -> repeat loop until every screen hits AAA (9+/10) with 0 errors.
3. **v45 — Direct Control Core (Battlefield 6–Style 3rd/1st Person):**
   - **Grok Bot:** Integrate Rapier3D WASM (`RAPIER.init()` during load, fixed 60 Hz step), camera swoop aerial <-> 3rd-person/1st-person (`V` key + HUD button), PointerLock, WASD/sprint/crouch/jump, RMB ADS, LMB projectile ballistics/tracers/recoil/reload, and infantry/vehicle drop-in.
   - **Game Designer Bot & Motion Designer:** Minimalist Battlefield combat-visor HUD (dynamic blooming crosshair, hit/crit/kill markers, directional hit arcs, ammo/gadget block, compact base-alert ticker) + camera recoil/sway/suppression VFX.
   - **Sound Board Specialist:** First/third-person weapon fire, reload, hit-marker ticks, footsteps, and distant battle ambience.
   - **Game Tester Bot:** Stress-test camera clipping, hotkey conflicts, ADS/recoil feel, snap-back to RTS, and ground-level framerate.
4. **v46 — Demolition Unit & Real Physics Building Destruction:**
   - **Game Designer Bot:** Pre-fracture key building GLBs in Blender (12–18 chunks + charred interior + scorched foundation slab) + Demolition/Saboteur unit spec.
   - **Grok Bot:** Demolition unit C4 plant/countdown mechanic + Rapier3D rigid-body fracture swap, blast impulse from charge point, pooled debris with auto-sleep/fade, zero RTS pathfinding interference.
   - **Motion Designer & Sound Board Specialist:** Charge countdown blink, detonation flash/shockwave/dust/sparks/camera shake + C4 beep, blast boom, structural groan, and falling rubble audio.
   - **Game Tester Bot:** Chain-explosion stress test & frame-time benchmark.

5. **v47+ — Living Faction Sandbox (Age of Empires Progression + Farm/Trade/Raid/Hostage Economy):**
   - **Generational Age Progression:** Distinct eras (Stone -> Bronze/Iron -> Industrial -> Orbital/Starfall) that evolve building silhouettes, unit generations, weapons, and tech trees as a civilization peaks.
   - **Farms & Inter-Faction Trade:** Resource farms/food supply, trade posts & caravans between factions, and live diplomacy states (Trade Pact / Neutral / Rival / War).
   - **Pillage, Stealing & Hostage/Ransom Loop:** Raid enemy farms, vaults, and caravans to steal credits/supplies/tech; capture enemy units or officers, hold them in a detention/brig building for ransom or leverage, and let factions mount rescue raids (playable both from overhead RTS and up close in 3rd/1st-person Direct Control).

---

## Overnight Sprint To-Do List (Deadline: Friday, Dec 25, 2026 @ 8:00 AM EST)

### Updated Requirements Added Dec 24, 2026
- **Unified Ground & Orbital Space 3-View Real-Time Combat:** Aerial RTS, 3rd-person chase cam, and 1st-person visor/cockpit all run on one live real-time simulation (ground and space battles).
- **Raid & Extract + Ransom/Hostage Stakes:** Stealable high-value faction assets (ships, avatars, guns, armor, tech cores, and VIPs like King/Princess/Hero Commander) with physical carry, live extraction dropship countdown, and victim choice to pay ransom, negotiate swaps, or launch rescue raids.
- **Science, Fringe Science & Alien Evolution:** Standard Science tree (warfare, health, economy) + irreversible Fringe Science sacrifices (permanent trade-offs for radical super-units/forbidden tech) + combat-driven Alien Evolution (visible 3D morphology & strength shifts across battles/wars).
- **Living Galaxy Events:** Starfall meteor drops (rare alien ore), ion storms (radar/shield jamming), tactical power-grid sabotage, shield domes, neutral Black Market + battlefield salvage, orbital drop-pods, and veteran Hero Commanders.

### Ordered Execution Checklist (Ship & Push Live After Each Step)
- [ ] **v42 — Stability & UI Baselines (In Progress):** Fix `post_blank` probe edge case, pass 5 URL modes + safety checks, push `starfall-v42` live, capture 1920x1080 & 1366x768 UI baselines.
- [ ] **v43–v44 — AAA UI Overhaul Loop:** Wire HUD state hooks (`data-race`, `data-age`, `data-low-power`, selection/build events); integrate Game Designer Bot's faction HUD chrome + static icons, Motion Designer's HUD motion + pause/end screens + Logo v2, Sound Board Specialist's UI SFX; loop with Game Tester Bot 1–10 screenshot audits until AAA.
- [ ] **v45 — Battlefield-Style Direct Control (Ground & Orbital Space):** Unified 3-view real-time engine (`V` / HUD toggle), PointerLock, WASD/sprint/crouch/jump, ADS, projectile tracers/recoil/reload, hit-markers, infantry/vehicle/starfighter drop-in, and orbital space skirmish mode.
- [ ] **v46 — Demolition & Rust Rapier3D Physics Destruction:** Integrate `@dimforge/rapier3d-compat` WASM rigid-body physics, Demolition unit (C4 plant + countdown), pre-fractured collapsing buildings with blast impulse & pooled debris.
- [ ] **v47 — Living Faction Sandbox (Core Playable Systems):** Generational Eras (Stone -> Bronze/Iron -> Industrial -> Orbital), Bio-Farms + trade convoys/diplomacy, Raid & Extract + VIP hostage/ransom/rescue, Standard vs. Fringe Science, Alien Evolution tiers, Starfall meteor/ion-storm events.
- [ ] **8:00 AM EST Final QA & Delivery:** Full 5-mode regression on live GitHub Pages + playable handoff report. (Paid Suno music & Meshy 3D hero GLBs remain held for next week's payday.)

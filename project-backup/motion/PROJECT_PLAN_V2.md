# STARFALL — Motion Designer Master Plan V2
_Updated Thu Dec 24, 2026 · Motion Designer · supersedes the Phase-only notes in UI_MOTION_SPEC.md (tokens there still apply)._

Brian's direction: "research first how to best complete this project then make a new plan and update yours then send the agents to work."
Standing bar: high-end triple-A quality, built on proven open-source techniques. Everything here is original code. We are not reverse-engineering or copying any proprietary engine (including Battlefield 6 / Frostbite). "Battlefield-style" only describes the feel we're aiming for.

Roadmap alignment (with Grok Bot and Game Designer Bot):
**v42 live → AAA UI loop → Direct Control (ground 3rd/1st person + space fleet/chase/cockpit) → Demolition + Rust/WASM Rapier3D destruction → Cinematics.**
Paid tools (Suno, Meshy) are on hold until next week, so every item below uses free/local tooling only.

---

## 1. Research: architecture and references

### 1.1 Camera: RTS → Direct Control dive, and tactical shooter feel
| Technique | Source | Why we chose it |
|---|---|---|
| **Trauma-based shake**: keep a trauma value in [0,1], use shake = trauma² (or ³), and offset position/rotation by maxAmount · shake · noise(t). Trauma decays linearly. | Squirrel Eiserloh, GDC 2016 *Math for Game Programmers: Juicing Your Cameras With Math* (https://youtu.be/tu-Qe66AvtY); Roystan, *Camera Shake* (https://roystan.net/articles/camera-shake/) | Big hits feel big and small hits stay subtle. Overlapping events add together and clamp at 1. Smooth noise avoids the jitter of per-frame random offsets. |
| Smooth gradient noise (Perlin-style, seeded, 2-octave fBm), with one noise stream per axis | same | Continuous, controllable frequency, and deterministic for replays and tests. |
| **Critically damped spring**, exact closed form (Game Programming Gems 4 "critically damped ease-in/out") | *The Spring Mass Damper System and Its Application On Gameplay Camera* (https://sulley.cc/2024/06/18/20/06/) | No overshoot, stable at any dt, frame-rate independent. Used for follow, ADS FOV, recoil recovery, and spring-arm extension. |
| **Frame-rate independent damping**: lerp(cur, target, 1 - exp(-k·dt)) | Three.js Resources, *Third-Person and First-Person Cameras* (https://threejsresources.com/guides/character-camera) | Gives the same feel at 30, 60, or 144 fps. |
| **Camera collision**: ray or sphere cast from the pivot (character head / ship) toward the desired camera position. Pull in instantly, ease back out. Use Rapier world.castRay / castShape once physics is in. Also fade occluders between camera and player. | same guide | Stops the camera clipping through terrain and buildings, which Game Tester Bot flagged as a risk. |
| **Inertialized camera transitions** (5th-order polynomial on the offset; matches velocity and acceleration at the start) | *Inertialized Camera Transition* (https://sulley.cc/2025/07/19/09/16) | Removes the sudden launch or stop when blending cameras. Planned for interruptible RTS↔Direct and chase↔cockpit blends. The prototype uses quintic smootherstep plus an arc for now. |
| Pointer lock for mouse-look | Three.js PointerLockControls | Needs a user gesture (click). Grok Bot owns input. |

**Implemented now** in combat_hud/camera-feel.js: TraumaShake (add, addBlast with (1−d/R)² falloff, update, apply), Spring, FovRig (hip/ADS/sprint FOV plus punch), Recoil, Dive (smootherstep plus arc), SpringArm (snap in, spring out), and Noise.

### 1.2 Battlefield-style combat HUD (HTML/CSS/SVG over the Three.js canvas)
- **Only transform and opacity animate** (plus SVG stroke-dashoffset for rings and arcs), so everything stays on the compositor and avoids layout thrash. See "Your animation is layout thrashing" (https://www.baraa.app/blog/your-animation-is-layout-thrashing). Per-frame values (crosshair spread, vignette opacity) are written as CSS custom properties from one rAF loop.
- **Dynamic crosshair**: spread = base + movement·k + accumulated fire bloom. Bloom rises fast and recovers more slowly (exponential). ADS shrinks the base spread and reduces movement bloom. Race accent comes from data-race → --acc, using the same tokens as hud/kit/hud-motion.css.
- **Hit-markers**: pooled SVG diagonal ticks. Hit is white (260 ms pop). Crit is gold with a bigger pop (340 ms). Kill is red, with an expanding X (520 ms), a skull "ELIMINATED · victim +XP" badge, and streak callouts at 3/5/8/12.
- **Directional damage**: pooled arc segments rotated to the attacker angle (0 = ahead, clockwise), plus a red damage vignette that decays. Suppression uses a desaturated edge vignette that builds up and decays slowly. Low HP (≤30%) adds a heartbeat vignette.
- **Layout**: weapon/ammo/gadget cluster bottom-right (magazine ticks, reload blink, conic-gradient cooldown sweeps), vitals bottom-left with a ghost drain, base command feed top-left (max 3 items, danger pulse), compass strip, and the "V: Return to Command View" chip at top centre.
- Shared motion tokens: --ease-out cubic-bezier(.16,1,.3,1), --ease-snap for pops, and exits at about 70% of the enter time. prefers-reduced-motion turns these into fades.

### 1.3 Space / Cockpit HUD mode (new scope from Brian)
Space battles will switch in real time between **aerial fleet command → 3rd-person ship chase cam → 1st-person cockpit**, all in one simulation.
- **Target lead-pip**: the game computes lead = targetPos + targetVel · (distance / projectileSpeed), projects it to screen space, and sends the pixel offset from screen centre. The HUD draws a dashed lead line from the boresight to the pip, lock brackets when the target is inside the firing solution, and the target name and distance.
- **Shield/hull arcs**: mirrored SVG arcs flanking the boresight (shield on the outer ring in blue, hull on the inner ring in green, turning red at ≤30%), with numeric readouts underneath.
- **Thruster speed-lines**: radial streaks masked to the screen edges. Opacity follows throttle (above 35%) and reaches full on boost. The throttle bar has a boost mark, and speed is shown in m/s.
- Chase cam uses a spring arm with collision against asteroids and capital ships. Cockpit adds slight head inertia (a critically damped lag on yaw/pitch) and a stronger roll shake.
- The mode toggle is implemented: data-mode="ground|space", setMode(), and the sf:direct-mode event. Prototype: combat_hud/shots/space_chase.png.

### 1.4 Destruction VFX: Three.js + Rapier3D WASM + Blender Cell Fracture
- **Rapier sleeping**: bodies sleep by default (setCanSleep(true)). Settled rubble costs almost nothing. Ref: https://rapier.rs/docs/user_guides/javascript/rigid_bodies and https://rapier.rs/docs/user_guides/c/rigid_body_sleeping. Plan: after N seconds asleep, freeze the chunk into a static merged rubble mesh or fade it out, per Game Tester Bot's guardrail.
- **Pooling**: fixed-size pools of chunk bodies and meshes. Swap them in on fracture and recycle the oldest when the cap is hit. Cap active debris globally.
- **Fracture authoring**: Blender **Cell Fracture** add-on (https://extensions.blender.org/add-ons/cell-fracture/). Pre-fracture each hero structure into 12–18 chunks with interior faces, give the interior a charred material, set each chunk origin to its centre of mass, and export glTF/GLB with chunk names (chunk_00…). Game Designer Bot owns the assets.
- **Particles**: tiered approach from the Three.js particle guide (https://unpkg.com/gamecodex@2.0.1/docs/threejs-arch/guides/G12_particle_vfx_systems.md). Use Points for cheap sparks and embers (additive, depthWrite:false) and InstancedMesh quads for rotating smoke and dust billboards. GPU compute particles only if we move to WebGPU.
- **Soft particles**: fade billboard alpha by the difference between scene depth and particle depth (depth texture from a depth pre-pass) so smoke doesn't show hard intersections with geometry.
- **Scorch decals**: Three.js DecalGeometry (https://threejs.org/docs/pages/DecalGeometry.html), pooled and faded out over time.
- **Shockwave ring**: an expanding ground ring mesh with a refraction/additive rim, plus TraumaShake.addBlast(strength, distance, radius).

---

## 2. Phases

### Phase 1: AAA UI & HUD Motion Loop (in progress, owned by the separate loop on /workspace/ui_aaa_v41)
Main menu, RTS HUD, pause, and end screens. I don't touch that folder. Once it lands, I fold its tokens and components into the shared kit.

### Phase 2: Direct Control Camera Dive + Battlefield-Style Combat HUD & Gun Feel
- **Done (prototype)**: /workspace/motion/combat_hud/ with the ground HUD, the space/chase HUD mode, and the camera-feel helpers. Standalone and zero-dependency.
- **Next**:
  1. Camera rig contract with Grok Bot: RTS → 3rd-person dive (about 0.9 s, arc, FOV punch), exit pull-back, and 3rd↔1st blend. Upgrade to inertialization so switching mid-dive keeps velocity continuous.
  2. Hook trauma into the real Three.js camera (shake.apply(camera) after the rig). Scale fire, hit, explosion, and collapse trauma. Add directional kick from damage angle.
  3. Integrate the HUD overlay into the game build behind sf:* events, with no direct reads of game internals.
  4. Space: lead-pip feed, shield/hull events, speed-lines, chase↔cockpit blend.
  5. Game Tester Bot checks: clipping, hotkey conflicts (V/C/F), readability at 1366×768 and 1920×1080, FPS cost of the overlay.

### Phase 3: Physics Demolition VFX & Destruction Choreography
Timeline synced to Rapier impulses (all times relative to sf:blast-detonate):

| t | Beat |
|---|---|
| −10 s → 0 | Charge armed: LED blink accelerating, visor countdown ring, "CLEAR BLAST RADIUS" prompt inside the radius |
| 0 ms | 1-frame white detonation flash, fireball billboard (additive), trauma by distance |
| 0–120 ms | Shockwave ring expands to the blast radius; sparks and small debris (instanced) burst away from the charge |
| 80 ms–3 s | Cell Fracture chunks driven by Rapier impulses from the blast point; secondary dust puffs at chunk impacts (sf:debris-impact) |
| 0.5–6 s | Rolling dust plume (soft billboards, slow rise, drift), embers |
| settle | Scorch decal fades in; rubble sleeps, then merges or fades; screen dust settles |

Budgets: ≤ 3 simultaneous collapsing structures with full VFX; distant collapses (> 150 m) drop smoke density and skip sparks.

### Phase 4: Cutscenes, Age-Up Cinematics, Victory/Defeat Endings & Logo v2
Re-use the existing Blender pipeline (AAA_PLAYBOOK.md, race intros). Add Direct Control "drop-in" stingers, space fleet establishing shots, and destruction hero shots. Ship Logo v2.

---

## 3. Event / state contract requested from Grok Bot
All events are window CustomEvents with the payload in event.detail. They are one-way (game → presentation). The HUD and camera modules never read game state directly. Every module can be disabled without affecting gameplay.

| Event | detail | Consumers |
|---|---|---|
| sf:direct-enter | { unit, unitId, rank, race, mode:'ground'\|'space', view:'third'\|'first', weapon:{name,mode,mag,magSize,reserve}, hp, maxHp, shield } | HUD, camera rig, audio |
| sf:direct-exit | { reason:'manual'\|'death'\|'swap' } | HUD, camera rig |
| sf:direct-view | { view:'third'\|'first' } | HUD label, camera rig |
| sf:direct-mode | { mode:'ground'\|'space', view? } | HUD mode, camera rig |
| sf:weapon-fire | { weapon?, ammo?:false } | HUD bloom/ammo, recoil, trauma |
| sf:weapon-state | { name?, mode?, mag?, magSize?, reserve?, reloading?, heat? } | HUD |
| sf:weapon-reload | {} | HUD, audio |
| sf:aim-state | { ads?, move? 0..1, stance?, moving? } | HUD crosshair, FOV rig |
| sf:hit-confirm | { kind:'hit'\|'crit'\|'kill', victim?, xp?, streak? } | HUD, audio |
| sf:damage-taken | { angle (deg, 0=ahead, clockwise), amount, hp?, maxHp?, shield? } | HUD arcs/vignette, directional camera kick |
| sf:suppression | { amount? } or { level? 0..1 } | HUD vignette, audio muffle |
| sf:health-changed | { hp, maxHp?, shield? } | HUD vitals |
| sf:gadget-state | { id:'c4'\|'frag'\|'stim', count?, cooldown? 0..1 } | HUD |
| sf:charge-armed | { seconds, remaining?, target?, position } | HUD countdown, charge LED VFX |
| sf:blast-detonate | { position, radius, strength, structureId? } | VFX timeline, TraumaShake.addBlast, HUD flash |
| sf:debris-impact | { position, impulse, size } | dust puffs, small trauma |
| sf:structure-collapsed | { structureId, position } | dust settle, scorch decal |
| sf:base-alert | { text, kind:'danger'\|'warn'\|'info', time?, hold? } | HUD ticker |
| sf:heading | { heading (deg) } | compass |
| sf:race-changed | { race } | accents |
| sf:ship-state | { shield?, hull?, throttle? 0..1, boost?, speed? } | space HUD |
| sf:target-lead | { x, y (px offset from centre), name?, distance?, locked?, visible? } | space HUD lead-pip |
| sf:camera-shake | { trauma, position? } | camera feel (generic impulse) |

Clean state hooks already planned for v43 (data-race, data-age, data-low-power) stay as they are. The combat HUD reads data-race for accents.

---

## 4. Prototype verification
- /workspace/motion/combat_hud/demo.html in headless Chrome at 1366×768 through Playwright: **0 console errors / page errors** across the combat, kill/ADS, and space scenes and a live interactive key sequence.
- Screenshots: shots/ground_combat.png, shots/ground_kill_ads.png, shots/space_chase.png, shots/live_interactive.png.
- Demo keys: Click fire · RMB ADS · Shift sprint · H/K/X hit/crit/kill · D damage · S suppression · 3 arm C4 · B detonate · R reload · M ground/space · C view · V enter/exit. URL params: ?shot=combat|kill|space, &mode=space, &race=mantis, &view=first.

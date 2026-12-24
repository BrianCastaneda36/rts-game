# Step 36: Stacked v41 QA & AAA UI Visual Audit

- **Started:** 2026-12-24T17:09:03.581Z
- **Base commit:** `22fb6b9` (clean v41 extracted via `git archive` into `/workspace/qa/step36_stack_ui/build`; `/workspace/rts-game` was NOT modified — note `/workspace/rts-game` currently has uncommitted v42 WIP edits in its working tree).

## Phase 1: Stacked v41 Build & Patch Apply Status — PASS

| Step | Patch / Assets | Status | Notes |
|---|---|---|---|
| 1 | Extract `22fb6b9` (clean v41, no `.git`) | CLEAN | Extracted to `/workspace/qa/step36_stack_ui/build` |
| 2 | Copy `audio_v38/assets/sfx/*` + `art_pass_portraits/assets/*` | CLEAN | All audio & portrait assets copied |
| 3 | `audio_v38/diffs_v41/mix.diff` (`--exclude=js/ui.js`) | CLEAN | Applied without fuzz |
| 4 | `audio_v38/diffs_v41/{pause,amb,batch9}.diff` | CLEAN | Applied in order without fuzz |
| 5 | `audio_v38/combined_ui/ui_audio_plus_art_v41.diff` | CLEAN | Audio + art `js/ui.js` combined hunk applied cleanly |
| 6 | `motion/hud/kit/menus/v40_integration.patch` + copy `pause-menu.css`, `end-screen.css`, `pause-menu.js` | CLEAN | Applied cleanly on v41 |
| 7 | `ui_pause_kit/starfall_overlay_install_after_motion.patch` + copy `starfall_overlay.css` | 1 CONTEXT CONFLICT (`sw.js`) | `index.html` hunk applied cleanly. `sw.js:11` failed only because patch context expected `starfall-v40` while v41 has `starfall-v41`. Resolved cleanly in step 8. |
| 8 | `sw.js` SHELL precache + CACHE bump | CLEAN | Added `./css/pause-menu.css`, `./css/end-screen.css`, `./css/starfall_overlay.css`, `./js/pause-menu.js` to `SHELL`; bumped `CACHE` to `starfall-v41-stack`. |

### Build Integrity Verification
- `node --check` on `js/*.js`, `js/ai/*.js`, `sw.js`: **ALL OK**
- NODE_CHECK: OK


## Phase 2: Functional Stacked-Patch Verification — PASS (0 Errors)

All tests ran against `/workspace/qa/step36_stack_ui/build` on a local ephemeral HTTP server (no changes to `/workspace/rts-game`).

| Check | Result | Details |
|---|---|---|
| **4-Race Smoke** (BlueAvian, Reptilian, Nordic, Mantis) | **PASS** | All 4 races loaded menu, started matches, loaded all 7 stylesheets in order (`style.css`, `hud.css`, `hud-motion.css`, `menu.css`, `pause-menu.css`, `end-screen.css`, `starfall_overlay.css`). **0 console errors, 0 `window.__errs`, 0 HTTP >= 400**. |
| **Static Portraits & UI Art Assets** | **PASS** | All **91 PNGs** under `assets/ui/` (including all 34 `art_pass_portraits` files) verified valid (0 broken). In-match sidebar static icons (`L2_colony_dome_hub.png`, race turrets, AA turrets, walls, gates, race special units) loaded with `naturalWidth > 0` and **0 broken `<img>`** elements. |
| **Pause Menu & Options** | **PASS** | `Escape` opened `#sfPause` (`sf-pause sf-armed is-open`, `game.userPaused === true`). Options panel opened/closed cleanly. Restart confirmation displayed *"Restart this match? Progress in it is lost."* and `No` kept the match. `Resume` closed `#sfPause` and cleared `userPaused`. |
| **End Screen (Victory / Defeat)** | **PASS** | `game.endMatch(true)` opened `#sfEnd` (`sf-endscreen is-victory is-open`) with `MAIN MENU` and `RESTART` buttons, 0 offscreen elements, 0 errors. (Note: calling `endMatch(false)` while `#sfEnd` is already open retains `is-victory`; fresh Defeat state verified via `stack_end_defeat_1366x768.png`.) |
| **Difficulty Picker & Toast** | **PASS** | `#sfDiff` Easy/Normal/Hard toggles `aria-checked`, updates hint text, and shifts theme accent per selected race (Blue Avian cyan, Reptilian lime, Mantis amber, Nordic steel). `#toast` renders cleanly with `Low power: build more Power Plants`. |
| **Offline / Service Worker Cache** | **PASS** | `starfall-v41-stack` cached all **53 SHELL entries**, explicitly including `css/pause-menu.css`, `css/end-screen.css`, `css/starfall_overlay.css`, and `js/pause-menu.js`. Offline reload rendered the full menu with all 7 stylesheets and **0 console errors / 0 failed requests**. |

---

## Phase 3: Full AAA UI Visual Audit (1366x768 & 1920x1080)

Screenshots saved in `/workspace/qa/step36_stack_ui/shots/` and visually inspected via `Read` alongside DOM bounding-box / overflow / font-size / asset checks.

### Screen Grades (1-10 vs AAA RTS Standards: C&C Remastered / SC2 / AoE IV)

| Screen | 1366x768 | 1920x1080 | Overall | Verdict |
|---|---:|---:|---:|---|
| **1. Main Menu** | 4.5 | 5.5 | **5.0 / 10** | Critical bottom overflow at 1366x768; cluttered right panel; flat undifferentiated buttons; raw OS emojis. |
| **2. Skirmish / Race & Difficulty Select** | 5.0 | 6.0 | **5.5 / 10** | Race-themed `#sfDiff` looks sharp, but expanding `#raceInfo` pushes Sound/Name/Disasters further offscreen at 768p; raw `<select>` for AI count; unselected race cards too transparent. |
| **3. In-Match HUD (Default Start)** | 5.5 | 5.0 | **5.5 / 10** | Good perimeter layout & race-themed chrome, but **9/15 build buttons lack art** at start, sidebar tiles **shrink at 1080p** (57x57 vs 62x62 at 768p), disabled cards are too dark, and HUD lacks Pause/Command/Control-Group chrome. |
| **4. In-Match HUD (Selected + Toast)** | 6.0 | 6.0 | **6.0 / 10** | `#selPanel` is clean and well-placed with crisp 3D portrait, but has large empty void (no unit/building command buttons), shows `$ 0` on Construction Yard, and low-power toast lacks high-urgency warning badge/power pulse. |
| **5. Pause Menu & Options** | 8.5 | 8.5 | **8.5 / 10** | **AAA benchmark for the rest of the UI.** Crisp chamfered card, monochrome SVG icons, keycap hints, custom tactical sliders. Minor: Options title still reads `PAUSED`, missing Ambient slider & Graphics toggles. |
| **6. Victory & Defeat End Screens** | 8.0 | 8.0 | **8.0 / 10** | Strong metallic display typography, rays, and chamfered CTAs. Needs richer match stats (Duration, Units, Economy, Age, Difficulty) to feel complete. |

### Key Measured DOM Defects
- **Menu vertical overflow at 1366x768:** `.menu-card` measures `482x834px` (default) and `482x860px` (race selected) inside a `768px` viewport — pushing `#playerName`, `#disastersOn`, and (with race selected) `#vol_music` / `#vol_ambient` offscreen (`bottom = 842..868px`).
- **Inverted responsive sidebar scaling:** `#sidebar` is `488x399px` (`62x62px` build tiles) at `1366x768`, but **shrinks** to `452x373px` (`57x57px` tiles) at `1920x1080`.
- **9 missing core build icons:** At match start, 6 sidebar cards have static `<img>` art (`L2_colony_dome_hub`, turret, AA turret, wall, gate, race special) while **9 core cards** (Power Plant, Refinery, Barracks, War Factory, Vault, Rifleman, Rocketeer, Tank, Harvester) have `hasImg: false, hasCanvas: false` (blank dark boxes).
- **Tiny font:** `SMALL.desk` `(right-click = cancel)` renders at `10.8px`.
- **Visual design split:** Motion's Pause/Options/End screens look **AAA (8-8.5/10)** with custom vector icons, chamfered panels, and restrained hierarchy, while the Main Menu looks **5/10** with raw OS emojis, identical blue pill buttons, and 12 stacked controls.

---

## Prioritized Loop 1 Fix List (Grouped by Owner)

### @Game Designer Bot (Layout, Typography, HUD Chrome, Icons/Portraits, Hierarchy, Spacing)
1. **[P0 — Critical] Redesign Main Menu information architecture & fix 1366x768 overflow:**
   - Unify the Main Menu visual language with Motion's Pause/End kit (chamfered dark tactical panels, corner brackets, monochrome SVG icons — **remove all raw OS emojis** from menu and topbar).
   - Move **Sound sliders + Name + Disasters** into a dedicated **Settings** modal/drawer and move **Host / Room Code / Join** into a **Multiplayer** tab/modal so the front screen fits comfortably within `<= 680px` height at `1366x768` with zero clipping.
   - Establish clear button hierarchy: make **PLAY / SINGLE PLAYER** a bold primary hero CTA (race-accented or metallic gold/cyan), with secondary actions (`Multiplayer`, `Upgrades`, `Daily Reward`, `Cutscenes`, `Settings`) clearly subordinate.
   - Replace the raw browser `<select>` for **AI opponents** with a custom segmented control (`1 | 2 | 3`) matching `#sfDiff`.
   - Give unselected `#raceCards` a darker matte backing (`rgba(8,14,22,0.72)`) so background 3D ships don't bleed through, and bump race card subtitle font size to `>= 12px` with higher contrast.
2. **[P0 — Critical] Ship static icons/portraits for the 9 core units & buildings:**
   - Power Plant, Refinery, Barracks, War Factory, Vault, Rifleman, Rocketeer, Tank, Harvester — eliminates the 9 blank black build tiles at match start (and pairs with v42's dimmed race-emblem placeholder).
3. **[P1 — High] Upgrade Sidebar build tiles & category tabs:**
   - Fix responsive scaling so tiles grow cleanly at `1920x1080` (`72-76px`) instead of shrinking to `57px`.
   - Separate `AGE / STRUCTURES / UNITS` into crisp tabbed or compactly aligned grids with a bottom text scrim so names/prices never obscure icon art, raise disabled-card contrast so icons stay readable, and raise `(right-click = cancel)` from `10.8px` to `>= 12px`.
4. **[P1 — High] Enrich `#selPanel` & HUD utility bar:**
   - Add tactile command buttons inside `#selPanel` (e.g., **Repair / Sell** for buildings; **Attack-Move / Stop / Guard** for units) to fill its empty right half, and hide meaningless `$ 0` on Construction Yard.
   - Add a compact top-right **Menu / Pause (`ESC`)** button and **Mute** button so players aren't forced to guess hotkeys.

### @Motion Designer (Pause/End Screen Polish, Transitions, Visual Feedback)
1. **[P1 — High] Polish Options header & settings parity:**
   - Change the Options view headline from `PAUSED` to `OPTIONS` (removing the redundant `GAME PAUSED` sub-line when inside Options).
   - Add the missing **Ambient** volume slider to Pause Options so it matches Main Menu's 4 audio channels, plus styled toggles for Graphics Quality & Damage Numbers.
2. **[P1 — High] Expand Victory & Defeat End Screens into full AAA match debrief:**
   - Add a 4-to-6 tile stat grid (Match Duration, Units Trained / Lost, Structures Destroyed, Credits Harvested, Age Reached, Race & Difficulty badge) with staggered reveal animation.
   - Align primary button emphasis (`PLAY AGAIN / RESTART` vs `MAIN MENU`) consistently with player flow.
3. **[P2 — Medium] Low-power & alert visual feedback:**
   - Style warning/critical `#toast` variants with a crisp left accent bar + vector warning icon, and pulse the top-right power readout amber/red during low power.

### @Grok Bot (DOM/CSS/JS Wiring, Responsiveness, Precache, State)
1. **[P0 — Critical] Wire Main Menu modal/tab split & responsive CSS breakpoints:**
   - Ensure `.menu-card` never exceeds `calc(100vh - 32px)` (and scrolls cleanly if ever constrained on short viewports) and fix the `#sidebar` 1080p media-query/scale regression where tiles shrink at `1920x1080`.
2. **[P0 — Critical] Ship `sw.js` SHELL precache additions + v42 placeholder wiring:**
   - Include `css/pause-menu.css`, `css/end-screen.css`, `css/starfall_overlay.css`, `js/pause-menu.js` in `SHELL` on the next deploy, and wire the dimmed race-emblem placeholder (or static icons once ready) for the 9 core build cards.
   - Rebase `starfall_overlay_install_after_motion.patch` (or fold into the ship commit) so `sw.js` context matches the current `CACHE` version cleanly.
3. **[P1 — High] Wire `#selPanel` command actions & HUD Pause/Options toggles:**
   - Expose Pause/Options button in HUD topbar, wire Ambient slider + Graphics/Damage-Number toggles in Pause Options, and wire `#toast` `data-variant="warn"` on low-power alerts.
   - Reset `#sfEnd` state classes cleanly if `showEnd` is ever re-invoked.

---

### Best Representative Screenshots
- `/workspace/qa/step36_stack_ui/shots/menu_1366x768.png` — 1366x768 bottom clipping & cluttered menu card
- `/workspace/qa/step36_stack_ui/shots/skirmish_1366x768.png` — Race-themed `#sfDiff` (Reptilian/Hard) + `#raceInfo` pushing Sound/Name/Disasters offscreen
- `/workspace/qa/step36_stack_ui/shots/menu_1920x1080.png` — Full menu layout at 1080p (fits, but cluttered with emojis & identical buttons)
- `/workspace/qa/step36_stack_ui/shots/hud_start_1366x768.png` — In-match HUD (Blue Avians) showing 9 blank core build tiles vs 6 static-art tiles
- `/workspace/qa/step36_stack_ui/shots/hud_start_1920x1080.png` — In-match HUD (Nordics) showing inverted sidebar scaling (57x57 tiles at 1080p)
- `/workspace/qa/step36_stack_ui/shots/pause_1920x1080.png` — AAA Pause Menu benchmark
- `/workspace/qa/step36_stack_ui/shots/options_1366x768.png` — AAA Options panel benchmark
- `/workspace/qa/step36_stack_ui/shots/victory_1366x768.png` — AAA Victory end screen benchmark

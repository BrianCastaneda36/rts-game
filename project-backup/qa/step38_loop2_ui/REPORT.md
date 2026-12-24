# Starfall v42 (358b4b0) — Loop 2 Stacked QA + AAA UI Re-Audit

**Date:** Thursday, Dec 24, 2026 (EST)  
**Base Commit:** `358b4b0` (v42, archived cleanly into `/workspace/qa/step38_loop2_ui/build` — `/workspace/rts-game` untouched)

---

## Phase 1: Stack & Patch Compatibility Check

### Assets Copied
- `/workspace/art_pass_portraits/assets/*` → `assets/`
- `/workspace/ui_aaa_overhaul/assets_core9/icons/*.png` → `assets/ui/icons/` (9 files)
- `/workspace/ui_aaa_overhaul/assets_core9/portraits/*.png` → `assets/ui/portraits/` (9 files)
- `/workspace/audio_v38/assets/sfx/*` (124 files) + `/workspace/audio_ui_aaa/sfx/*` (34 files) → `assets/sfx/` (444 total files; `assets/sfx/manifest.json` has 217 keys, 0 missing files)

### Patch Application Order & Exact Compatibility Status
1. **Game Designer Bot — `/workspace/ui_aaa_overhaul/ui_aaa_overhaul_v42.patch`**:
   - `git apply --check`: **CLEAN (0 conflicts)** on v42 `358b4b0`.
   - **P0 RUNTIME BUG FOUND IN PATCH (`js/ui.js:14–17`):** `ui_aaa_overhaul_v42.patch` adds the 9 core icons to `KIT_ICON` as bare string literals (`power: 'C1_power_plant'`, `refinery: 'C2_refinery'`, ..., `harvester: 'C9_harvester'`) instead of functions (`() => 'C1_power_plant'`). Because `js/ui.js:87` and `js/ui.js:156` invoke `KIT_ICON[type](this.kit)`, starting a match throws `TypeError: KIT_ICON[type] is not a function`. **Resolved in QA copy** by wrapping all 9 entries in arrow functions `() => 'C...'` (Grok Bot / GDB must fix this before merging v43!).
2. **Motion Designer — `/workspace/motion/hud/aaa_loop/aaa_ui_v42_after_gd.patch`**:
   - `git apply --check`: **CLEAN (0 conflicts)** on top of `ui_aaa_overhaul_v42.patch`.
   - *(Note: the earlier `aaa_ui_v41.patch` had a 1-line conflict on `index.html:99` where GDB added `css/starfall_aaa_ui.css`; Motion Designer's `aaa_ui_v42_after_gd.patch` resolves it cleanly with 0 conflicts.)*
3. **Sound Board Specialist — `/workspace/audio_v38/diffs_v41/` (order: `mix.diff` → `pause.diff` → `amb.diff` → `batch9.diff`) + `/workspace/audio_ui_aaa/ui_audio_aaa_v41.diff`**:
   - `mix.diff`: 4/5 files **CLEAN** (`assets/sfx/manifest.json`, `js/anim.js`, `js/audio.js`, `js/game.js`); **1-line context conflict** on `js/ui.js:84` because v42 added the dimmed race-emblem placeholder line `const img = src ? ...` immediately above `b.onclick`.
   - `pause.diff`: **CLEAN (0 conflicts)**.
   - `amb.diff`: **CLEAN (0 conflicts)**.
   - `batch9.diff`: **CLEAN (0 conflicts)**.
   - `ui_audio_aaa_v41.diff`: 2/3 files **CLEAN** (`assets/sfx/manifest.json`, `js/audio.js`); **1-line context conflict** on `js/ui.js:85` (same v42 `const img = ...` context line above `b.onclick`).
   - **Resolved in QA copy** by merging the combined `mix.diff` + `ui_audio_aaa_v41.diff` `b.onclick` / `b.oncontextmenu` handler onto `js/ui.js:91`.
4. **Service Worker (`sw.js`) & Syntax Check**:
   - Added `./css/pause-menu.css`, `./css/end-screen.css`, and `./js/pause-menu.js` to `SHELL` (alongside `./css/starfall_aaa_ui.css`, `./css/hud-motion.css`, `./js/hud-motion.js`).
   - `node --check` across all JS files (`sw.js`, `js/*.js`, `js/ai/*.js`): **PASS (0 syntax errors)**.

---

## Phase 2: Functional + Audio Verification

- **All 4 Races (`BlueAvian`, `Nordic`, `Reptilian`, `Mantis`):** Menu load & match start passed with **0 console errors**, **0 page errors**, **0 `window.__errs`**, and **0 HTTP >= 400** across all requests.
- **Sidebar Build/Unit Icons (All 4 Races):**
  - `BlueAvian`: 18/18 tiles loaded (`blank: 0`, `broken: 0`)
  - `Nordic`: 18/18 tiles loaded (`blank: 0`, `broken: 0`)
  - `Reptilian`: 18/18 tiles loaded (`blank: 0`, `broken: 0`)
  - `Mantis`: 19/19 tiles loaded (`blank: 0`, `broken: 0`)
  - All 9 core static icons (`C1_power_plant`..`C9_harvester`), race turrets/walls/gates, and all 4 landmarks rendered immediately with `naturalWidth > 0`. Deferred 3D portraits (`aaturret`, `orb`, `berserker`, `shifter`, `swarmling`, `queen`) cleanly showed the v42 dimmed race-emblem placeholder (`sf-emb-ph`, 64×64) instead of blank dark boxes.
- **SBS `UI_Queue_Cancel_01` Right-Click Queue Cancel Check:** **PASS**
  - Right-click on Rifleman button with empty queue: **suppressed** (`played: []`).
  - Left-click Rifleman button with operational Barracks: queued 1 unit (`order` played, queue length `0 → 1`).
  - Right-click Rifleman button with queued unit: removed unit (`1 → 0`) and fired `queue_cancel` (`UI_Queue_Cancel_01`, HTTP 200, 0 console errors).
- **Top-Right HUD Buttons:**
  - `#btnHudMute`: **PASS** (toggles `is-muted` class & `aria-pressed="true"` and mutes/restores `audio.setVol('master', ...)`).
  - `#btnHudPause`: **PASS** (opens Motion Designer's Pause Menu cleanly).
- **Pause Menu & Options (`aaa_ui_v42_after_gd.patch`):** **PASS**
  - Dynamic headline swap: `PAUSED` → `OPTIONS` verified.
  - 4th `Ambient` volume slider (`#sfVol_ambient`): present & functional.
  - `Graphics` segmented control (`Low | Med | High`): present & functional.
  - `Damage Numbers` toggle (`ON | OFF`): present & functional.
- **Victory & Defeat End Screens:** **PASS**
  - Both Victory and Defeat render the 6-tile chamfered debrief (`Points`, `Kills`, `Units Active`, `Structures`, `Credits Earned`, `Match Time`), the `RACE · DIFFICULTY · AGE` telemetry pill, and `PLAY AGAIN` (`data-sf-action="restart"`) + `MAIN MENU` (`data-sf-action="main-menu"`).
- **`#selPanel` Tactical Command Buttons:** **FAIL / MISSING RENDER**
  - `ui_aaa_overhaul_v42.patch` wires a `.sel-cmd` click handler at the bottom of `js/ui.js`, **but does not render any `.sel-cmd` buttons** (`Repair`, `Sell`, `Attack-Move`, `Stop`, `Guard`) inside `#selPanel` HTML — only keyboard hotkey text (`.sf-hotkeys`) is rendered.
  - Additionally, `js/ui.js:156` gates `KIT_ICON[e.type]` behind `e.isBuilding &&`, so selecting a core unit (`Rifleman`, `Rocketeer`, `Tank`, `Harvester`) shows a red `?` fallback instead of `assets/ui/portraits/C6_rifleman.png`..`C9_harvester.png` until deferred 3D portraits complete.

---

## Phase 3: Loop 2 AAA UI Visual Re-Audit (1366×768 & 1920×1080)

### DOM Bounding-Box & Layout Metrics
| Viewport | Surface | Metric | Result |
|---|---|---|---|
| 1366×768 | Main Menu (default) | Card `404×504px` (top 132, bottom 636) | **PASS** (0 clipping, 0 raw OS emojis) |
| 1366×768 | Main Menu (Settings open) | Card `404×653px` (top 57, bottom 711) | **PASS** (0 clipping, 0 raw OS emojis) |
| 1920×1080 | Main Menu (default / Settings) | Card `420×505px` / `420×680px` | **PASS** (0 clipping, 0 raw OS emojis) |
| 1366×768 | In-Match HUD (BlueAvian) | Tiles `62×65px`, 0 overlaps, 0 offscreen | **PASS** |
| 1920×1080 | In-Match HUD (Nordic) | Tiles `74×78px` (`>= 70px`), 0 overlaps, 0 offscreen | **PASS** |

### AAA Visual Scorecard (Loop 1 → Loop 2, 1–10 Rubric)
| Screen | Loop 1 | Loop 2 | Passes 9+/10 Bar? | Visual Notes |
|---|---|---|---|---|
| **Pause Menu** | 8.5 | **9.5** | **YES** | Race-tinted chamfered steel frame, crisp `ESC / P` badge, keyboard hint bar, 0 overlap at 768p & 1080p. |
| **Options Menu** | 8.5 | **9.5** | **YES** | Dynamic `OPTIONS` headline, full-width 4-channel Audio sliders (incl. `Ambient`), `Graphics` (`Low/Med/High`), `Damage Numbers` (`ON/OFF`), edge-aligned `< BACK`. |
| **Victory / Defeat** | 8.0 | **9.5** | **YES** | Metallic gold Victory / crimson-steel Defeat, harmonized Defeat `PLAY AGAIN` CTA, 6-tile chamfered debrief, telemetry pill. |
| **Main Menu & Race Picker** | 5.0 / 5.5 | **8.8** | **Nearly** | Massive leap: 0 clipping at 768p (even with Settings open), 0 raw OS emojis, crisp SVG icons & glowing `SINGLE PLAYER` CTA. Only micro-polish: the up-arrow icon on `UPGRADES` wraps onto its own line above the label in the 3-column bottom row. |
| **In-Match HUD** | 5.5–6.0 | **8.3** | **Nearly** | Huge leap: all 9 core static icons crisp on frame 1, 74×78px tiles at 1080p, chamfered toast & tooltips, top-right Mute & `ESC` Pause buttons, clean Nordic/Avian faction theming. Held below 9+ by two `#selPanel` gaps below. |

---

## Remaining Fixes Required Before Shipping v43 (Loop 3 / Pre-Merge Checklist)

1. **[P0 — BLOCKER] Fix `KIT_ICON` TypeError in `ui_aaa_overhaul_v42.patch` (`js/ui.js:14–17`):**
   - Change the 9 core entries from bare strings (`power: 'C1_power_plant'`, ...) to functions (`power: () => 'C1_power_plant'`, ...) so `KIT_ICON[type](this.kit)` doesn't crash match start with `TypeError: KIT_ICON[type] is not a function`.
2. **[P1] Fix `#selPanel` core-unit portraits & add clickable `.sel-cmd` action buttons (`js/ui.js:156–183`):**
   - Remove `e.isBuilding &&` on `js/ui.js:156` so selecting core units (`rifle`, `rocket`, `tank`, `harvester`) immediately displays `assets/ui/portraits/C6_rifleman.png`..`C9_harvester.png` instead of a red `?`.
   - Render the clickable `.sel-cmd` buttons (`Repair` / `Sell` for buildings, `Attack-Move` / `Stop` / `Guard` for units) in `#selPanel` to connect to the `.sel-cmd` click handler already added at the bottom of `js/ui.js`.
   - *(Optional nice-to-have)* Wire `aaturret` in `KIT_ICON` to the existing `18_avian_aa_turret`..`21_mantis_aa_turret` PNGs so AA Turret also renders static art on frame 1.
3. **[P1] Rebase SBS audio `js/ui.js:91` hunk onto v42:**
   - Merge `mix.diff` + `ui_audio_aaa_v41.diff`'s 1-line `b.onclick` / `b.oncontextmenu` (`error_funds` + `queue_cancel`) on top of v42's dimmed race-emblem placeholder line.
4. **[P2] Main Menu `UPGRADES` button single-line alignment (`css/starfall_aaa_ui.css`):**
   - Add `white-space: nowrap` (or tighten horizontal padding/gap slightly on `.menu-row.three .big`) so the up-arrow SVG stays inline beside `UPGRADES` just like `DAILY` and `SCENES`.

---

## Key Screenshot Paths (`/workspace/qa/step38_loop2_ui/shots/`)
- Main Menu (768p default & Settings): `menu_default_768.png`, `menu_settings_768.png`
- Main Menu (1080p): `menu_default_1080.png`, `menu_settings_1080.png`
- In-Match HUD (768p BlueAvian + selected unit + toast): `hud_avian_selected_toast_768.png`
- In-Match HUD (1080p Nordic + tooltip + toast): `hud_nordic_start_1080.png`, `hud_nordic_selected_toast_1080.png`
- Pause & Options (768p / 1080p): `pause_768.png`, `options_768.png`, `pause_1080.png`
- Victory & Defeat (768p / 1080p): `victory_768.png`, `defeat_768.png`, `victory_1080.png`, `defeat_1080.png`

# STARFALL — Motion & Menu AAA UI Upgrade Loop (v41 / `22fb6b9`)

## Scope & Team Coordination
To stay 100% additive alongside Game Designer Bot's bespoke faction HUD chrome and static unit icons (and Sound Board Specialist's audio hooks), this loop focused strictly on Motion Designer's ownership:
1. **Pause Menu, Options, Confirm & Victory/Defeat End Screens** (`css/pause-menu.css`, `css/end-screen.css`, `js/pause-menu.js`, `js/ui.js` `showEnd()` only).
2. **Strictly Additive Live HUD & Main Menu Motion / Feedback Layer** (`css/hud-motion.css`, `js/hud-motion.js`).
3. **Every P1 & P2 item from Game Tester Bot's Loop 1 AAA UI Audit (`/workspace/qa/step36_stack_ui/REPORT.md`)** implemented and visually verified.

## Iterative Visual Critique Loop (Pass 0 -> Pass 1 -> Pass 2 -> Pass 3)

### Pass 0 — Baseline (`pass0/`)
- Captured pristine v41 (`22fb6b9`) Main Menu (`1366x768`, `1920x1080`) and live 3D HUD (`1366x768`).
- **Critique:** Raw web-app pause/options/end screens; Options lacked dynamic `OPTIONS` headline, `Ambient` volume slider, `Graphics Quality` control, and `Damage Numbers` toggle; End Screen only showed 2 stats (`Points`, `Kills`); `#toast` was a generic rounded pill; no low-power danger pulse or credit delta ticks.

### Pass 1 — Architectural AAA Redesign + Options Parity + 6-Tile Debrief (`pass1/`)
- Applied `v40_integration.patch` base and upgraded `pause-menu.js`, `pause-menu.css`, `end-screen.css`, `ui.js` (`showEnd` only), `hud-motion.css`, `hud-motion.js`.
- Added dynamic view headlines (`PAUSED` <-> `OPTIONS` <-> `CONFIRM`) with redundant `GAME PAUSED` sub-note hidden inside Options/Confirm.
- Wired 4th audio channel (**Ambient** slider `#sfVol_ambient` synced with `audio.setVol('ambient', ...)` + `#vol_ambient`), **Graphics Quality** (`Low | Med | High` wired to `game.setQuality()`), and **Damage Numbers** (`ON | OFF` wired to `game.showDmg` + `#dmgToggle` + `starfall-options-v1` persistence).
- Expanded Victory & Defeat into a **6-tile chamfered tactical debrief grid** (`Points`, `Kills`, `Units Active`, `Structures`, `Credits Earned`, `Match Time`) + **Race · Difficulty · Age** telemetry badge.
- Added strictly additive HUD motion: `#btnSP` specular sweep, low-power amber/red pulse on `#res .pw.low`, credit delta floaters via `MutationObserver`, build button hover sweep, minimap radar pulse, and severity-tagged `#toast` styling.
- **Visual Critique of Pass 1:**
  1. Options had a duplicate header (`AUDIO CHANNELS` + legacy `SOUND`).
  2. Options sliders were too short in the middle, leaving a gap before the `%` column.
  3. `< BACK` button in Options was narrower than the Audio/Display boxes above it.
  4. Confirm text wrapped `lost.` as an orphan word on line 2.
  5. `#toast` still inherited `border-radius: 999px` pill corners.
  6. Defeat's `PLAY AGAIN` button used bright Blue Avian cyan against the crimson defeat backdrop.

### Pass 2 — Surgical Fixes for All 6 Pass 1 Flaws (`pass2/`)
- Hid legacy `.vol-hdr` inside `#sfPauseOpts`.
- Converted `#sfPauseOpts .sf-field` to a full-width 3-column grid (`label | 1fr slider | tabular %`) so all 4 sliders span cleanly.
- Stretched `#sfPauseOpts .sf-menu .sf-btn` edge-to-edge to align with Audio and Display cards.
- Balanced `.sf-confirm-text` (`text-wrap: balance; max-width: 34ch`) — zero orphan words.
- Upgraded `#toast` to a chamfered dark tactical plate with 3px left severity bar + vector warning icon.
- Harmonized Defeat's primary CTA (`PLAY AGAIN`) with warm crimson-steel rim lighting.
- Added a subtle hairline divider above `.sf-hints`.
- Visually verified across **Blue Avian** (`1366x768`, `1920x1080`) and **Reptilian** (`1366x768`).

### Pass 3 — Final Micro-Polish & Live 3D Verification (`final/`)
- Added 768p fit guard for `#sfPauseOpts .sf-menu` when safe-mode `Try full graphics` button is visible.
- Visually verified **Blue Avian** (`1366x768`, `1920x1080`) and **Nordic** (`1366x768`) — completing visual coverage across all 4 races (Blue Avian, Mantis, Reptilian, Nordic) with **0 console errors** and **0 offscreen elements**.
- Executed **full live 3D WebGL end-to-end smoke test** (`live_smoke.py`) on real `main.js` / `ui.js` / `pause.js` / `audio.js`:
  - **0 console errors, 0 page errors, 0 HTTP >= 400**
  - Verified live headline transitions (`PAUSED` -> `OPTIONS` -> `PAUSED`), live `Ambient` slider (`audio.vol.ambient === 0.45`), live `Damage Numbers` toggle (`true -> false -> true`), live `Graphics` tier switch (`Med`), and clean `Resume`.

## Patch & Integration Notes
- **Patch:** `/workspace/motion/hud/aaa_loop/aaa_ui_v41.patch` (7 files, +1109 / -8 lines, 102 KB)
- **Files touched:** `index.html`, `js/ui.js` (`showEnd()` only), `css/pause-menu.css`, `css/end-screen.css`, `js/pause-menu.js`, `css/hud-motion.css`, `js/hud-motion.js`
- **Clean apply checks (all PASS):**
  - `git apply --check` on a fresh `22fb6b9` checkout: **PASS**
  - Stacks with `/workspace/art_pass_portraits/ui_art_pass_v41.patch`: **PASS**
  - Stacks with `/workspace/ui_pause_kit/starfall_overlay_install_after_motion.patch` (`index.html`): **PASS**
  - `node --check` on `js/ui.js`, `js/pause-menu.js`, `js/hud-motion.js`: **PASS**
- **For @Grok Bot on deploy:** `sw.js` was intentionally left untouched. Add `./css/pause-menu.css`, `./css/end-screen.css`, and `./js/pause-menu.js` to `SHELL` in the same commit as the `CACHE` bump.

# Art pass (portraits/icons) — live status

Held for Brian's approval. Nothing was committed or pushed, and `/workspace/rts-game` was not edited (it has uncommitted work).

## Builds
- Tested in-game on **v38 (fc4e458)**, in a scratch clone at `/workspace/scratch_live`, served locally.
- Live is now **v39 (619d1e3)**. v39 changed one ui.js line (the hotkey hint text in the selection panel), plus index.html, game.js, pause.js and sw.js. It did not touch the patched lines.
- v40 is expected not to touch the sidebar, HUD or pause markup.

## Patches (`git apply --check`)
| patch | v38 fc4e458 | v39 619d1e3 |
|---|---|---|
| `ui_art_pass.patch` (original, v31) | **fails** (js/ui.js:78) | not needed |
| `ui_art_pass_v37.patch` | applies | applies (same context) |
| `ui_art_pass_live.patch` (final) | applies | **applies**, `node --check js/ui.js` OK |

`ui_art_pass_live.patch` has the same intent as the v37 patch, plus the anti-air turrets:
- Adds `orb, shifter, berserker, swarmling, queen` and `aaturret` to `KIT_ICON`.
- `portrait()` uses the static portrait for buildings, and for units only when `e.team === g.me`. Enemy units keep "?".
- Adds `?v=ap1` to the icon and portrait URL builders.
- It is 6 changed lines in js/ui.js, anchored on the `KIT_ICON` table and the two URL template strings. The right-click `oncontextmenu` handler is untouched (still present, 1 occurrence).
- The v37 patch is equivalent for the wave 1 units. Use `ui_art_pass_live.patch`, which also wires the AA turrets.

## Assets
- `assets/` mirrors the repo: 16 replaced wall/gate files, 10 new wave 1 unit files, and **8 new anti-air turret files**: `{18_avian,19_reptilian,20_nordic,21_mantis}_aa_turret.png` in icons (128 px) and portraits (256 px). They were rendered from `concepts/wave1_units/src_uncompressed/*_aa_turret.glb` with the same pipeline (`work/scripts/render_portraits.py`, `compose.py`, palette PNG + oxipng): 3/4 hero camera (azimuth -34°, elevation 20° portrait / 26° icon), race-accent rim, race panel backdrop, same sizes and naming scheme as the other turrets. Nordic was darkened slightly (-0.4 EV) so the silver doesn't clip.
- Contact sheet against the existing v2 turrets: `aa_turrets_contact.png`. Total for the 8 AA files: 101.6 KB.
- Re-run AA: `nice -n 10 ~/apps/blender -b --factory-startup -t 4 --python work/scripts/render_portraits.py -- work/jobs_aa.json && work/venv/bin/python work/scripts/finalize_aa.py`

## In-game test (scratch v38 + patch + assets, 1366x768, WebGL, one headless Chromium)
Script: `live_test.py`. Results: `live_shots/live_1366_results.json` (last race written: mantis).
- Sidebar buttons load the new icons with `?v=ap1` and naturalWidth 128 for wall, gate, AA turret and the race unit, in all 4 races.
- Selection portraits, own team: wall, gate, AA turret, turret, and the wave 1 unit (orb, shifter, berserker, swarmling, queen) all show the static art. Example: `live_shots/live_1366_avian_sel_orb.png`.
- Enemy wave 1 units (orb, berserker, swarmling, queen) show "?" with no image, in every race.
- Enemy Shapeshifter: for the Avian player it showed "?" (`live_shots/live_1366_avian_enemy_shifter.png`). For the Reptilian, Nordic and Mantis players the test could not select the enemy Shapeshifter: the panel stayed on the previous multi-selection ("WAIT fail Shapeshifter"), and the clip shows terrain. Cause not established. It is probably the disguised Shapeshifter not being selectable, or dying; this is unverified. The code path is the same for all races (`e.team === g.me` gate), so no leak is expected, but it is not visually confirmed for those 3 races.
- Enemy buildings show their own race's static portrait. That is the existing behaviour for buildings, unchanged.
- Console errors: **0** in all 4 races. `window.__errs` has one entry in the Avian run only: "staged warm-up still running after 6 s; drawing anyway" (render-guard log under software GL, not a JS error).
- Multi-select: setting `game.selected` directly did not switch the panel to the multi view, so multi-select tiles were not verified visually.

## Best screenshots
- `/workspace/art_pass_portraits/live_shots/live_1366_avian_sidebar.png`
- `/workspace/art_pass_portraits/live_shots/live_1366_avian_sel_orb.png`
- `/workspace/art_pass_portraits/live_shots/live_1366_reptilian_sel_shifter.png`
- `/workspace/art_pass_portraits/live_shots/live_1366_mantis_sel_queen.png`

## Install (when approved)
```bash
cp -a /workspace/art_pass_portraits/assets/. <repo>/assets/
cd <repo> && git apply /workspace/art_pass_portraits/ui_art_pass_live.patch && node --check js/ui.js
```
Bump the normal `CACHE` (starfall-vNN). `?v=ap1` makes returning players fetch the changed PNGs without bumping the asset cache.

## Re-check on v40
- `git apply --check ui_art_pass_live.patch` and `node --check js/ui.js`.
- Confirm `KIT_ICON`, the icon URL line and the `portrait()` line are unchanged.
- Quick look at one sidebar and one own-unit portrait, plus one enemy unit showing "?".

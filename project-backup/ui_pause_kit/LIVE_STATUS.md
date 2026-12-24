# UI pause kit (difficulty picker, failed-action toasts, 1366 HUD) — live status

Held for Brian's approval. Nothing was committed or pushed, and `/workspace/rts-game` was not edited.

## What changed in the kit
`starfall_overlay.css` is now **v3, CSS only** (6.8 KB, 2.4 KB gzip). The previous v31 kit is backed up in `v2_v31_kit/`.
- **Difficulty picker:** skins the native `#sfDiff` in place (`.sf-diff__lbl/__seg/__opt/__hint`, `[aria-checked]`). Click, arrow keys and storage (`starfall-difficulty-v1`) stay in js/menu.js.
- **Failed-action toasts:** skins the existing `#toast` that `sfNotify()` writes to (`.show`, `.sf-toast--error`, `data-variant`). The icon is a CSS `::before`, so the text node stays the only child. Position, z-index and the 2 s timing are unchanged. Reduced motion gets a fade-only animation.
- **HUD scale:** the old `--u` block is **dropped**. Live already gives 61.9 px buttons, 13 px names and 6 columns at 1366x768, and the kit changes none of it (measured before and after, identical).
- **Pause panel and end screen:** not styled. The kit defines no new class names, only live names plus private `--sfk-*` tokens.
- **Race colours:** in a match they come from `html[data-race]`. On the main menu there is no `data-race` yet, so the picker follows the selected race card via `:has()` (older browsers keep Avian blue).
- `starfall_overlay.js` is **no longer needed** and should not ship.

## Install patch
`starfall_overlay_install.patch` adds `css/starfall_overlay.css` last in the stylesheet list in index.html and to the `SHELL` precache in sw.js. Copy the CSS file itself to `css/`.
| check | v38 fc4e458 | v39 619d1e3 |
|---|---|---|
| `git apply --check starfall_overlay_install.patch` | applies | **applies** |
| with the art patch applied first | applies | applies |
| `node --check sw.js` | OK | OK |

## Live-build install
```bash
cp /workspace/ui_pause_kit/starfall_overlay.css <repo>/css/starfall_overlay.css
cd <repo> && git apply /workspace/ui_pause_kit/starfall_overlay_install.patch && node --check sw.js
```
Or without the patch: copy the CSS to `css/`, and add `'css/starfall_overlay.css'` as the last entry of the `hrefs` array in index.html and to `SHELL` in sw.js. Bump `CACHE`. Do not ship `starfall_overlay.js`.

## In-game test (scratch v38 fc4e458, 1366x768, all 4 races; kit injected as a style tag, equivalent to loading last)
Script `live_test.py`, data `live_shots/live_<race>.json`, sheets `sheets_live/`.
- Picker: skinned in all 4 races with the race accent. Clicking Hard stored `starfall-difficulty-v1 = hard`, and ArrowLeft moved to Normal. Logic and storage unchanged.
- Toasts: error, info and long error render with the kit look. `sfNotify` still sets text, class and `data-variant`; the DOM has 0 child elements.
- HUD at 1366x768: 61.9 px buttons, 13 px names, 12 px costs, 0 truncated names, identical with and without the kit.
- Pause panel: computed styles of `#sfPause` and `#msg` are identical before and after the kit. Differences seen after opening the pause menu are only the hidden-to-visible layout.
- Console errors: **0** in all 4 races. `window.__errs` has the software-GL "staged warm-up still running after 6 s" note in 3 races, which is not a JS error.

## Contrast (`CONTRAST_REPORT_live.md`, from computed colours in the real menu and match)
Enabled text minimum per race, computed opaque colours:

| race | min normal | min protan | min deutan |
|---|---|---|---|
| avian | 8.5 | 9.1 | 7.87 |
| reptilian | 9.29 | 9.44 | 9.19 |
| nordic | 8.3 | 8.44 | 8.21 |
| mantis | 7.76 | 6.43 | 8.6 |
- All real (computed, opaque) text pairs pass: enabled text >= 7.5 normal and >= 6.2 under both red-colourblind simulations. Lowest is Mantis selected option 7.76 / 6.43 protan, and Nordic label/hint 8.30.
- One flagged row: a hypothetical "Nordic label/hint, plate at .95 alpha over pure white" is 7.19. The plates are opaque (`background` computed as `rgb(...)`), so this worst case cannot occur.

## Screenshots
- `/workspace/ui_pause_kit/sheets_live/contact_live_skin.png` (pickers and toasts, all races)
- `/workspace/ui_pause_kit/live_shots/hud_nordic_after.png`
- `/workspace/ui_pause_kit/live_shots/toast_avian_error_after.png`
- `/workspace/ui_pause_kit/sheets_live/picker_all_races.png`

## Gaps
- The full-page menu screenshots have the Daily Reward popup over the menu. The picker crops are clean.
- In `picker_reptilian_focus.png` the Hard option looks filled while Normal has the focus ring. The hover shot is correct. Probably the pointer was still over Hard; not confirmed.
- Only SwiftShader headless Chromium was used. Tested on v38; the patches apply to v39.
- The toast keeps the live 2 s lifetime and single-toast behaviour (no stack), by design.

## Re-check on v40
- `git apply --check starfall_overlay_install.patch`.
- Confirm `#sfDiff`, `#toast`, the `hrefs` list and `SHELL` are unchanged, and that the 1366 HUD rule in hud.css still exists.
- One menu picker shot and one error toast shot.

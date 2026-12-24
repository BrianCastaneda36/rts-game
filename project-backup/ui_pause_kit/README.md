# starfall_overlay kit (difficulty picker, failed-action toasts, 1366 HUD scale)

Scope: only these three things. The pause panel, scrim, menu buttons and end screen are Motion Designer's (`/workspace/motion/hud/kit/menus/`). Nothing in the game repo or `/workspace/motion/` was edited; this kit is staged here only.

| file | raw | gzip | ship? |
|---|---|---|---|
| `starfall_overlay.css` | 7.99 KB | 2.9 KB | yes |
| `starfall_overlay.js` (optional helper: picker + toast) | 3.5 KB | 1.6 KB | yes, or write your own 10 lines |
| `CONTRAST_REPORT.md`, `contrast.py`, `contrast.json` | | | docs |
| `demo.html`, `demo_pause.html`, `demo_assets/`, `sheets/`, `measure/`, `render*.py` | | | demo/evidence only, do not ship (`demo_assets/motion_ref/` is an unmodified copy of Motion Designer's pause-menu css/js for the demo) |

Fonts are the ones `css/hud.css` already loads (Rajdhani, Orbitron; both OFL). No images.

## 1. Load
```html
<link rel="stylesheet" href="css/hud.css"> ... <link rel="stylesheet" href="css/pause-menu.css">
<link rel="stylesheet" href="css/starfall_overlay.css">      <!-- LAST: its HUD-scale block overrides hud.css -->
<script src="js/starfall_overlay.js" defer></script>         <!-- optional -->
```
Add the files to `sw.js` precache and bump the cache name. Race comes from `<html data-race="avian|reptilian|nordic|mantis">` (ui.js already sets it; `BlueAvian` etc. also match, case-insensitive). Setting it on `#sfPause` alone also works.

## 2. Class and state contract (names are fixed)
| class / hook | element | meaning |
|---|---|---|
| `.sf-diff` | wrapper (put it inside Motion Designer's `.sf-slot`) | picker root. Scales with `--sf-u` inside `.sf-pause`, with the HUD `--u` elsewhere |
| `.sf-diff__lbl` | `span` | small caps label, optional |
| `.sf-diff__seg` | `div` | the segmented track |
| `.sf-diff__opt` | `button` | one option |
| `[aria-checked="true"]` (or `.is-selected`) | `.sf-diff__opt` | selected: accent fill, dark ink |
| `:hover`, `:active`, `:focus-visible` | `.sf-diff__opt` | hover = accent border + brighten; focus = 3 px white ring, offset 2 px |
| `:disabled` (or `.is-disabled`) | `.sf-diff__opt` | dashed border, dim text, no hover |
| `.sf-diff__hint` | `p` | one-line description under the track, optional |
| `.sf-toasts` | `div` (one per page, `role=log`) | fixed stack, top-centre under the age bar, `z-index:560`, max 4 visible |
| `.sf-toast` | `div` | one toast; closed look = `opacity:0; visibility:hidden; translateY(-8px)` |
| `.is-open` | `.sf-toast` | open look; the 180 ms slide+fade is the transition between the two |
| `.sf-toast--error` / `.sf-toast--info` | `.sf-toast` | variants (red bar and `!` icon / race-accent bar and `i` icon) |
| `.sf-toast__ic`, `.sf-toast__msg` | `span` | icon (drawn by CSS) and message; `<b>` inside the message is highlighted |
| tokens `--sf-acc --sf-stroke --sf-ink --sf-danger` | | same meaning as pause-menu.css (it re-declares them inside `.sf-pause`, values are identical) |
| own tokens `--sf-acc-ink --sf-plate --sf-plate-hi --sf-line --sf-dim-hi --sf-focus --sf-plate-err --sf-err-ink --sf-t --sf-ease --pu --sf-hud-*` | | the kit's private tokens. `--sf-dim-hi` is deliberately not `--sf-dim` (the pause kit sets that to #9fb0bf inside `.sf-pause`, only 7.2:1 on Nordic) |

Clash check against Motion Designer's CSS: their classes are `.sf-pause .sf-panel .sf-title .sf-eyebrow .sf-slot .sf-menu .sf-btn(__*) .sf-hints .sf-armed .sf-closing .sf-lowfx .sf-end-*`; this kit defines none of them. `pause-menu.js` already skips buttons inside `.sf-slot`, `.sf-diff` and `[role=radio]`, so their arrow-key handling never touches the picker.

## 3. Markup
Difficulty picker (inside their slot):
```html
<div class="sf-slot">
  <div class="sf-diff" role="radiogroup" aria-label="AI difficulty">
    <span class="sf-diff__lbl" aria-hidden="true">AI difficulty</span>
    <div class="sf-diff__seg">
      <button type="button" class="sf-diff__opt" role="radio" aria-checked="false" tabindex="-1" data-diff="easy">Easy</button>
      <button type="button" class="sf-diff__opt" role="radio" aria-checked="true"  tabindex="0"  data-diff="normal">Normal</button>
      <button type="button" class="sf-diff__opt" role="radio" aria-checked="false" tabindex="-1" data-diff="hard">Hard</button>
    </div>
    <p class="sf-diff__hint">Normal: today's AI with a later first raid.</p>
  </div>
</div>
```
Toast:
```html
<div class="sf-toasts" role="log" aria-live="polite">
  <div class="sf-toast sf-toast--error is-open" role="alert"><span class="sf-toast__ic" aria-hidden="true"></span><span class="sf-toast__msg">Not enough credits: need <b>$700</b></span></div>
</div>
```
Lifecycle without the helper: append the `.sf-toast` (closed), force a reflow, add `.is-open`; after ~2.6 s remove `.is-open`; remove the node ~260 ms later.

## 4. JS helper (optional)
```js
const picker = SfOverlay.picker(document.querySelector('#sfPause .sf-slot'), {
  value: game.difficulty || 'normal', hints: {easy:'...', normal:'...', hard:'...'},
  onChange: v => { game.difficulty = v; localStorage.sf_diff = v; } });   // picker.get() / picker.set(v)
SfOverlay.toast('Not enough credits: need $700');                          // error
SfOverlay.toast('Harvester queued at HQ', {variant:'info', ms:2000});      // info; {html:true} to allow <b>
```
Messages are set with `textContent` unless `html:true`. The same message already open only restarts its timer. Arrow keys move and select inside the picker (roving tabindex); Home/End jump. Arrow keys are stopped from bubbling so the pause menu does not also move focus.
Mount the picker once after `#sfPause` exists; if the game re-renders `#sfPause` innerHTML, call `SfOverlay.picker` again.

## 5. Motion
Static states plus light transitions only: picker 120 ms colour/border, toast 180 ms opacity + 8 px slide (`--ease-out` from hud-motion.css, same easing token as the pause kit). `prefers-reduced-motion: reduce`: no slide, 120 ms opacity only, picker transitions off. Motion Designer can replace the transitions by animating `.is-open` / `[aria-checked]`.

## 6. HUD scale (1366x768 and up)
Measured on the live v31 build with my own headless Chromium (Playwright, service worker blocked, a real match), then the kit CSS injected:

| viewport | `--u` before to after | order button | name / cost font | `#sidebar .hdr` | truncated names |
|---|---|---|---|---|---|
| 1366x768 Avian | 0.711 to 0.910 | 40.8 to **63.7 px** (5 cols; 52.2 px if you keep 6) | 11/11 to **13/13 px** | 12 to 13 px | 4 to 0 |
| 1366x768 Mantis | 0.711 to 0.910 | 40.8 to 63.7 px | 10/10 to **12/12 px** (see weaknesses) | 12 to 13 px | 8 to 0 |
| 1920x1080 Avian | 1.000 to 1.000 | 57.3 to 57.4 px (6 cols) | 12 to 13 px (floor) | 13 to 13 px | 0 to 0 |
| 1600x900 Reptilian | 0.833 to 0.948 | 47.8 to 66.4 px | 11 to 13 px | 12 to 13 px | 1 to 1 (`Shapeshifter`) |
| 1280x720 Nordic | 0.667 to 0.853 | 38.2 to 59.7 px | 11 to 13 px | 12 to 13 px | 9 to 0 |

At 1366 the sidebar (390 px tall of 659 px available), selection panel (167 px of 167 px content) and minimap (273 px) do not overlap or scroll; the selection panel's right edge (936) clears the sidebar's left edge (942). Full numbers: `measure/overlay_hud_check.json`, `measure/scale_sweep_1366.json`. Screenshots: `sheets/hud1366_*_before_after.png`.

How it works: `ui.js` sets `--s` = min(h/1080, w/1920*1.12) (0.711 at 1366x768), and `hud.css` derives every size from `--u = calc(1px * var(--s))`. The kit overrides `--u` under `@media (min-width:901px) and (pointer:fine)`:
`--u: clamp(.62px, min(max(100vh/1080, .91px + (100vh - 768px)*.00029), 100vw/1500), 1.4px)`.
That is exactly 1.0 at 1080 high (no change at 1920x1080 and up), 0.91 at 768 high, and capped by width/1500 so 1280-wide windows still fit. No JS change needed; leave `ui.js scale()` as it is (the kit rule simply wins by coming later; the phone/tablet `--s:.62` path is untouched).

Selectors the kit points at the tokens (all inside that media block, `max-width:1600px` for the compact part):
| existing selector | change |
|---|---|
| `:root --fs-xs/-sm/-md/-lg` (used by `#sidebar .hdr`, `.role`, `.selmeta`, `.flavor`, `#tip`, `#selPanel`, `#res`, `#ageBox`, `#alerts`, `.stats`) | floors 13 / 15 / 16 / 20 px (were 12/14/15/18); identical at u=1 except xs, 12 to 13 |
| `.pbtn .name`, `.pbtn .cost` | `font-size:max(13px, 12*u)` (was `max(11px, 12*u)`) |
| `#sidebar .grid` | 5 columns at <=1600 px wide (was 6): a 13 px name does not fit a 52 px button |
| `.pbtn .name` (compact) | padding 12/2/4, tracking -.01em; `.name.long` 12 px |
| `body[data-race=Mantis] #sidebar .pbtn .name/.cost` | 12 px (was 10 px, the `max-width:1500px` block in hud.css) |
Everything else in hud.css (`#crest`, `#res`, `#ageBox`, `#mmPanel`, `#selPanel`, `#sidebar` widths, `.kp-*` frames) already scales through `--u`, so it grows by 0.91/0.711 = 1.28x at 1366 with no edits.
Optional: in `ui.js:83` change `def.name.length > 14` to `> 10` so `Shapeshifter` gets `.long`.

## 7. Contrast (details in `CONTRAST_REPORT.md`)
Solid opaque plates (no translucency), so nothing behind them affects text. The "WORST" rows also check each plate at .95 alpha over pure white. Minimum text ratio per race (normal / red-colourblind protan): Avian 7.80 / 8.63, Reptilian 9.29 / 8.63, Nordic 8.30 / 8.44, Mantis 7.76 / 6.43. All enabled text is >= 7.5 normal and >= 6.2 protan; disabled text >= 4.5; icons and focus ring >= 3.

## 8. Known weaknesses
- Mantis names at 1366 are 12 px, not 13: the Mantis plate rule was already tighter; 13 px would wrap two-line names.
- `Shapeshifter` (12 chars) is still cut at 1600x900 until the `.long` threshold changes.
- Tested in SwiftShader headless Chromium only; real-GPU look unchecked. Needs `color-mix()` and the `translate` property (Chrome 111+, Firefox 113+, Safari 16.4+), same as the pause kit.
- The HUD scale was verified on the Reptilian and Nordic builds only for sizes, not visually inspected like Avian and Mantis.
- The picker only stores the choice (`onChange`); it does nothing to the AI.
- Toasts are at the top centre (84 u below the top). The legacy `#toast` (style.css, z-index 45, top 96 u) is untouched; use `SfOverlay.toast` for failed actions so the two do not stack on top of each other.

## 9. Live-build install (v3 skin, CSS only) — see LIVE_STATUS.md
The kit is now a CSS-only skin of the live #sfDiff picker and #toast (sfNotify). No JS, no HUD --u block. The v31 kit is in v2_v31_kit/. Do not ship starfall_overlay.js.
~~~bash
cp /workspace/ui_pause_kit/starfall_overlay.css <repo>/css/starfall_overlay.css
cd <repo> && git apply /workspace/ui_pause_kit/starfall_overlay_install.patch && node --check sw.js
~~~
The patch adds the stylesheet last in the hrefs list in index.html and to SHELL in sw.js. It applies on v38 (fc4e458) and v39 (619d1e3), also on top of the art patch. Bump CACHE. Pause panel and end screen are not styled.

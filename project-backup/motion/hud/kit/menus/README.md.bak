# STARFALL pause menu + end screen (look + motion)

Drop-in, framework-free, no fonts, no images. Follows `/workspace/motion/UI_MOTION_SPEC.md` and the HUD kit's tokens
(`--ease-out/-in/-snap`, 120/200/320/600 ms, 40 ms stagger, exits ~70%). Everything is CSS transitions on class state, so it
**keeps animating while the game loop is paused** (nothing runs from the game's rAF). Only the end-screen stat count-up uses its own `requestAnimationFrame`.

| file | raw | gzip |
|---|---|---|
| `pause-menu.css` (tokens, panel, `.sf-btn`, motion) | 15.4 KB | 4.4 KB |
| `end-screen.css` (needs `pause-menu.css`) | 13.0 KB | 3.5 KB |
| `pause-menu.js` (pause enhancer + `SfEndScreen`) | 21.1 KB | 6.7 KB |
| `demo.html` + `demo-bg.jpg` | demo only, do not ship (`demo-bg.jpg` is 233 KB) | |

## 1. Load (3 lines, after `css/hud.css`)
```html
<link rel="stylesheet" href="css/pause-menu.css"><link rel="stylesheet" href="css/end-screen.css">
<script src="js/pause-menu.js" defer></script>
```
Add the three files to `sw.js`'s precache list and bump the cache name as usual. Fonts (Orbitron / Rajdhani / Exo 2) are the ones `css/hud.css` already declares.

## 2. Pause menu: hooks onto `#sfPause`, you call nothing
The game keeps owning pause state. The kit watches `#sfPause` and follows whichever of these the game does:

| signal | opens | closes |
|---|---|---|
| event (on `window`, `document` or `#sfPause`; bubbling not needed) | `sf:pause-open` | `sf:pause-close` |
| class | `.is-open` added | `.is-open` removed |
| visibility | `hidden` removed / `aria-hidden` not `"true"` / inline `display` not `none` / its own CSS un-hides it | the reverse |

On close it holds the element visible for ~300 ms (`.sf-closing`, `display:grid!important`) so the exit animation plays even if the game sets `hidden` in the same tick.
If the kit is not loaded nothing changes: the game's own hide/show keeps working, and without the CSS the markup is plain.
If only the CSS is loaded (no JS) the menu is styled but has no motion, and is never hidden by the kit.

**Markup the kit styles** (bare markup is fine; the JS adds the classes/spans below, and never replaces nodes, so your click handlers survive):
```html
<div id="sfPause" hidden>                       <!-- gets .sf-pause, role=dialog, aria-modal, .sf-armed -->
  <h2>Paused</h2>                               <!-- first h1-h4 -> .sf-title (Orbitron) -->
  <div class="sf-slot"></div>                   <!-- DIFFICULTY PICKER GOES HERE (auto-created above the buttons if you omit it) -->
  <button data-sf-action="resume">Resume</button>   <!-- action is guessed from data-action / id / text if data-sf-action is missing -->
  <button data-sf-action="options">Options</button>
  <button data-sf-action="restart">Restart</button>
  <button data-sf-action="quit">Quit to menu</button>
</div>
```
Auto-applied: `.sf-panel` (wraps the content, or reuses the one container that holds the buttons), `.sf-menu` (groups the buttons),
`.sf-btn` + inner `bar/label/chevron/sheen` spans, `.sf-btn--primary` on Resume, `.sf-btn--danger` on Quit/Main menu, an `STARFALL` eyebrow, a keycap hint row.
Opt out: `data-sf-hints="off"` on `#sfPause`; `SfPauseMenu.configure({eyebrow:''})`. Buttons inside `.sf-slot`, `[role=radiogroup]`, `.sf-diff`, `.sf-picker` or `[data-sf-skip]` are never restyled, so the picker's own buttons are left alone.
Class names to write by hand if you prefer static markup: `.sf-pause` (root) > `.sf-panel` > `.sf-title`, `.sf-slot`, `.sf-menu` > `.sf-btn[.sf-btn--primary|--danger]`, `.sf-hints`.

**Keyboard** (kit adds): `↑ ↓` / `Home End` move focus (wraps), mouse hover also moves focus (one highlighted button at a time), `Tab`/`Shift+Tab` trapped inside, focus lands on Resume on open and returns to the previous element on close, `Enter`/`Space` are native clicks. Arrow keys are ignored on `input/select/[role=radio]/[role=slider]` so the picker keeps its own arrows. **Esc/P are left to the game** (the kit never swallows them, so the game's toggle can't double-fire).

**Optional JS API** (`window.SfPauseMenu`): `open() close() toggle() isOpen setRace('mantis') setTitle('Paused','STARFALL') slot configure({confirm:['restart','quit'], confirmMs:3000, hints:true}) refresh()`.
`open/close` just fire the same events + class. `configure({confirm:[...]})` (or `data-sf-confirm` on a button) turns on "press twice": the first click turns the button red, relabels it `CONFIRM RESTART?` with a 3 s countdown bar; Esc or another button cancels. **Off by default**, I recommend it for Restart and Quit.
Selection: listen for clicks on `[data-sf-action]` (the game's own handlers already do); the kit emits nothing for that.
CSS-only extras: `html.sf-lowfx` or `data-fx="low"` on the root drops the backdrop blur (use on weak GPUs). Race: set `data-race="avian|reptilian|nordic|mantis"` (or `BlueAvian`...) on `#sfPause` / `<html>`; otherwise the HUD's `--accent` is inherited (it is copied from `body[data-race]` automatically).
Mantis gets the 1px `#FFC890` inner stroke; Nordic gets the iron fill.

## 3. End screen: one call replaces the `#msg` HTML in `showEnd()`
```js
// js/ui.js showEnd(win, pts, winner): replace the two innerHTML branches with
SfEndScreen.show({
  result: win === null ? 'neutral' : win ? 'victory' : 'defeat',
  title:  win === null ? (R ? R.name : this.g.teamName(winner)) + ' wins' : undefined,   // default VICTORY / DEFEAT
  accent: win === null && winner >= 0 ? TEAM_CSS[winner] : undefined,
  sub:    win === null ? (winner >= 0 ? this.g.teamName(winner) : 'No team left standing') : undefined,
  stats:  win === null ? [] : [{label:'Points', value:pts, prefix:'+'}, {label:'Kills', value:this.g.kills}],
  actions:[{id:'menu', label:'Main menu', primary: win !== false}, {id:'restart', label:'Restart', primary: win === false}],
  onSelect: id => id === 'menu' ? location.reload() : /* restart */ startNewMatch(),
});
```
Drop `Restart` from `actions` if single-player restart is not wired. `SfEndScreen.hide()` removes it. It builds its own `#sfEnd` (z-index 540), so it does not fight `#msg`'s old CSS. Optional: `eyebrow`, `logoHtml` (e.g. the existing `SF_LOGO` string), `race`, `inputDelay` (default 1100 ms).
- Buttons are **locked for ~1.1 s** (`aria-disabled`, dimmed) so key-mashing at the end of a match cannot hit Main menu; then the primary button is focused. Left/Right/Up/Down move between buttons.
- Event `sf:end-select` (`detail.id`) is also dispatched on `#sfEnd`.
- Victory = bevelled gold title + god-rays; defeat = blood-red title, darker desaturated scrim, two short chromatic glitches; neutral = race-accent title.

## 4. Choreography (all CSS, transform/opacity unless noted)
**Pause open** (≈0.55 s total): scrim fade 240 ms (blur 7·u + dim, fades as a whole: the blur radius is never animated) → panel rises 12 px + scale .97→1 over 280 ms `--ease-out` → eyebrow/title/slot/4 buttons stagger 40 ms, 320 ms each, sliding 12 px from the left → title rule draws from the centre + a glint sweeps it → a one-off sheen crosses each button. **Close**: 200 ms ease-in (70%), no stagger.
**Buttons**: hover/focus = border colour to accent, hover fill sweeps in from the left (translate), 4 px accent bar scaleY .2→1 with snap, chevron slides in, lift 1 px + brightness 1.08 (120 ms); press = scale .96 in 80 ms; keyboard focus (`:focus-visible`) = brighter edge. Entrance uses `translate`/`opacity`, hover uses `transform`, so they never fight.
**End screen** (≈1.6 s): scrim 480 ms → rays fade/scale in → eyebrow (140 ms) → title fades, scale 1.05→1 and tracks `0.42em→0.12em` over 600 ms, then a white sheen crosses the letters (victory) / glitch ghosts (defeat) → rule wipes out from the centre (420 ms) → subtitle → stat chips stagger 60 ms with count-up (600 ms ease-out) → buttons 80 ms apart from ~900 ms.
Exceptions to "transform/opacity only" (both documented in the CSS): button border colour (`--sf-bd`, a registered `<color>`, one 54 px button), the title's `letter-spacing` and the text-clipped sheen `background-position` (once, per match end, same exception the age banner gets).

## 5. Scale
`--sf-u = max(1px, min(0.0732vw, 0.1302vh))`: 1 px at 1366×768, 1.41 px at 1080p, 2.81 px at 4K, so proportions are identical at every size.
Button height `max(48px, 54u)`, labels `max(14px, 21u)`, hints/eyebrow/stat labels `max(14px, …)`. Set `--sf-u:var(--u)` on `.sf-pause,.sf-endscreen` to follow the HUD's `--s` scale instead.
Shared token names with `starfall_overlay.css` (`--sf-acc`, `--sf-stroke`, `--sf-ink`, `--sf-dim`, `--sf-danger`) mean the same thing; the kit re-declares them inside `.sf-pause`/`.sf-endscreen`, so the picker dropped into `.sf-slot` inherits the panel's accent.

## 6. Reduced motion
`prefers-reduced-motion: reduce` removes all translate/scale/lift/sheen/glint/rays/glitch/tracking and the count-up; everything becomes a 160-180 ms opacity fade, the end-screen input lock shortens to 150 ms.

## 7. Techniques used (and why)
- Modal semantics from the WAI-ARIA APG *Dialog (Modal)* pattern: `role=dialog` + `aria-modal`, `aria-labelledby`, initial focus on the likely action (Resume / primary), Tab trap, focus return.
- Backdrop: a full-screen pseudo-element with `backdrop-filter` whose **opacity** is animated (animating blur radius re-rasterises every frame).
- Cut-corner frames: stacked `clip-path` layers (edge layer + 1.5 px-inset fill layer) so the border follows the diagonals, with `drop-shadow` on the unclipped parent (filter is applied before clip-path, so a shadow on the clipped element would be cut off).
- `@property --sf-bd` makes the border colour transition (gradients can't).
- Individual transform properties (`translate`, `scale`, `rotate`) so entrance and hover motion are independent.
- `color-mix()` for accent tints (race colours stay single-sourced).

## 8. Demo / tests
Open `demo.html` (standalone; `demo-bg.jpg` is a real match screenshot standing in for the canvas). Keys: Esc/P toggles pause. Buttons at the bottom-left trigger victory/defeat/spectator, race accents, and which signal the mock game uses (`hidden` attribute, events, `.is-open`). URL params: `?state=pause|victory|defeat|neutral&race=mantis&mode=hidden|event|class&clean=1`.
All three signal modes verified in headless Chromium: open/close, ↑↓/Home/End wrap, Tab trap, focus return, Enter on Resume, confirm-twice, end-screen lock + arrow nav; 0 console errors.
Screenshots (`shots/`): `pause_1366x768.png`, `pause_1920x1080.png`, `pause_3840x2160.png`, `victory_*`, `defeat_*`, `neutral_1366x768.png`, `races_1366x768.png`, `pause_hover_options_*`, `pause_press_restart_*`, `pause_reduced_motion_*`, `timeline_pause_open.png`, `timeline_victory.png`, `timeline_defeat.png` (frames made by seeking the Web Animations timeline, so they are exact).

## 9. Known weaknesses
- Headless SwiftShader only; I could not measure `backdrop-filter` cost on a real GPU. Use `html.sf-lowfx` as the escape hatch. It also re-blurs the live WebGL canvas if the game keeps rendering while paused.
- The kit **guesses** when it has to (action names from button text, which button is the panel). Give the buttons `data-sf-action` and the container `.sf-panel` and no guessing happens. If the game re-renders `#sfPause` innerHTML while open, buttons are re-upgraded but the entrance stagger will not replay.
- "Visible via its own CSS class" is detected by computed `display`; a menu that is hidden only by `opacity`/`visibility` or off-screen needs `.is-open` or the events.
- Count-up and the confirm countdown are the only non-CSS bits; the count-up uses the browser's rAF, so it would freeze if the tab is backgrounded and resumes when the tab returns.
- `Options` only emits the click; a real options sub-panel is the game's. No sound hooks (the audio specialist can listen to `sf:menu-shown`, `sf:menu-hidden`, `sf:end-select`, or the clicks).
- The Nordic accent is low-chroma on iron by design; it reads as white/silver rather than "coloured".
- Old browsers: needs `color-mix()`, `@property`, individual transform properties and (`:has` is demo-only) (Chrome/Edge 111+, Safari 16.4+, Firefox 113+; `@property` Firefox 128+, older Firefox just loses the border colour tween).

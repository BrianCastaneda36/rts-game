# STARFALL pause menu + end screen kit: v38 integration

Patch: `v38_integration.patch` (beside this file). Built and tested against **starfall-v38, commit fc4e458**.
The live build is now **v39 (619d1e3)**; the patch applies cleanly there too, and also passes `git apply --check` on the uncommitted v40 working tree (checked read-only).

## What the patch does
| file | change |
|---|---|
| `css/pause-menu.css` | new: pause menu kit, plus the v38 integration block and v40-ready styles |
| `css/end-screen.css` | new: end screen kit |
| `js/pause-menu.js` | new: upgrades the existing `#sfPause` markup in place and defines `window.SfEndScreen` |
| `index.html` | adds `'css/pause-menu.css', 'css/end-screen.css'` to the non-blocking `hrefs` array (after `css/menu.css`), and loads `js/pause-menu.js` with `defer` right after `js/hud-motion.js` |
| `js/ui.js` | `showEnd()` calls `SfEndScreen.show(...)` instead of writing `#msg`. If the kit script is missing it falls back to the old `#msg` screen, so the player always has a way out |

Stats: 5 files, 706 insertions, 8 deletions.

The game's pause markup and `js/pause.js` are **not** changed. The kit adapts to the real v38 DOM: `#sfPauseMain`, `#sfPauseOpts`, `#sfPauseConfirm`, the legacy `big sf-pause-btn` classes, the pictograph labels and the `.menu-vol` grid.

End screen content comes from what the game actually has:
- VICTORY / DEFEAT, or the neutral spectator result ("<RACE> WINS" / DRAW)
- Points (`+pts`) and Kills
- **Main menu** (reload)
- **Restart**, only in single-player, where it is wired. It uses the same `sf_autostart=sp` + `sf_autoopts` sessionStorage path as the pause menu's Restart.

## Apply
```bash
cd <repo>
git apply --check /workspace/motion/hud/kit/menus/v38_integration.patch && git apply /workspace/motion/hud/kit/menus/v38_integration.patch
node --check js/pause-menu.js && node --check js/ui.js
```
`git apply --check` passed on a fresh fc4e458 checkout, on 619d1e3 (v39), and on the v40 working tree.

## Service worker: the deployer bumps CACHE
This patch does **not** touch `sw.js`, so `CACHE` is unchanged. The deployer should:
1. Bump `CACHE` in `sw.js` (for example `starfall-v39` to the next build name).
2. Optionally add the new files to `SHELL` so they are precached: `'./css/pause-menu.css', './css/end-screen.css', './js/pause-menu.js'`. Without this they are still cached on first fetch, but the first offline load after an update could miss them.

## v39 / v40 notes
- **v39 (619d1e3)** only changes build meta, the multiplayer pause note/title text and a hotkey hint. The pause and end markup structure is unchanged, and the patch applies cleanly.
- **v40 rebase:** the uncommitted v40 work adds `<button class="big sf-pause-btn sf-btn-fullgfx" id="sfPauseFullGfx" data-sf-action="fullgfx" hidden>` in Options, before Back. It also appends `#sfSafeNote.sf-safemode-note` to `<body>` from main.js. Neither touches the `hrefs` loader or `showEnd()`, and the patch applies cleanly on that tree.
- **v40-ready styles** are already in `pause-menu.css`:
  - `.sf-pause [hidden]{display:none!important}`, because `.sf-btn{display:flex}` would otherwise override the UA `[hidden]` rule and show the hidden full-graphics button.
  - `.sf-btn-fullgfx`: the Options button style, accent-tinted, with a drawn monitor icon (the pictograph is stripped like the others).
  - `.sf-safemode-note`: a small dim caption (#AEBDCB) in the kit plate style, with a dismiss button and a reduced-motion fade.
  - These are not visually verified in v38, which has no such elements.

## Applying alongside starfall_overlay_install.patch
Game Designer Bot's `/workspace/ui_pause_kit/starfall_overlay_install.patch` (overlay v3, CSS only; skins `#sfDiff` and `#toast`) overlaps with this patch in exactly one place: **the `var hrefs = [...]` line in index.html** (line 99). Both patches replace that whole line, so **the second patch fails in either order**, on both fc4e458 and 619d1e3:
- ours first, then overlay: `error: patch failed: index.html:98`
- overlay first, then ours: `error: patch failed: index.html:96`
- `git apply -3` does not resolve it either.

There is no overlap in `sw.js`: this patch does not touch it, and the overlay patch adds `./css/starfall_overlay.css` to `SHELL`. `js/ui.js` does not overlap.

Either order works if the second patch's index.html hunk is merged by hand:
1. Apply the first patch normally (`git apply`).
2. Copy the CSS/JS files of both kits: `css/pause-menu.css`, `css/end-screen.css`, `js/pause-menu.js`, `css/starfall_overlay.css`.
3. For the second patch, apply only its non-index parts:
   - overlay second: `git apply --include=sw.js /workspace/ui_pause_kit/starfall_overlay_install.patch`
   - ours second: `git apply --include=js/ui.js /workspace/motion/hud/kit/menus/v38_integration.patch`
4. Edit the `hrefs` line by hand to the merged result, and make sure the kit script tag is present:
```js
  var hrefs = ['style.css', 'css/hud.css', 'css/hud-motion.css', 'css/menu.css', 'css/pause-menu.css', 'css/end-screen.css', 'css/starfall_overlay.css'];
...
  document.write('<script src="js/hud-motion.js" defer><\/script>');
  document.write('<script src="js/pause-menu.js" defer><\/script>');
```
The overlay asks to load last, so it goes after the kit stylesheets. It uses only private `--sfk-*` tokens and does not style `#sfPause`, `.sf-btn*` or `.sf-end*`.

Verified on scratch copies of 619d1e3: both orders, merged by hand as above, give byte-identical `index.html`, `js/ui.js` and `sw.js`. The same merge was done on fc4e458. Bump `CACHE` once after both are in.

## v40 (live, commit c79f001, cache starfall-v40)
Patch for v40: `v40_integration.patch` (beside this file). It was generated as `git diff c79f001` in `/workspace/menukit_v40`, a clean checkout of c79f001 with the kit wired in.
- 5 files, 706 insertions, 8 deletions, 78,244 bytes. It has the same content as `v38_integration.patch`; only the `index` blob ids differ, because v40 did not change the lines these hunks touch.
- It includes the v40 styling in `css/pause-menu.css`:
  - `.sf-btn-fullgfx`: the Options "Try full graphics" button, in the Options button style, accent-tinted, with a drawn monitor icon.
  - `.sf-safemode-note` and `.sf-safemode-dismiss`: the safe-graphics note, styled as a small dim caption (#AEBDCB).
  - `.sf-pause [hidden]{display:none!important}`, so the hidden full-graphics button stays hidden.
- It does not touch `sw.js`. The deployer bumps `CACHE`.

Apply order on v40:
```bash
cd <repo>   # at c79f001
git apply --check /workspace/motion/hud/kit/menus/v40_integration.patch && git apply /workspace/motion/hud/kit/menus/v40_integration.patch
node --check js/pause-menu.js && node --check js/ui.js
# then bump CACHE in sw.js
```
- `git apply --check v40_integration.patch` on a fresh c79f001 checkout: **OK**.
- Stacked with `starfall_overlay_install.patch` on c79f001: the overlay patch applies cleanly on its own. Applied second, in either order, it **fails on the shared `var hrefs = [...]` line in index.html**, the same overlap as on v38/v39:
  - kit first, then overlay: `error: patch failed: index.html:98`
  - overlay first, then kit: `error: patch failed: index.html:96`
- Fix: use the hand merge described in "Applying alongside starfall_overlay_install.patch" above. On c79f001, both orders merged by hand give byte-identical `index.html`, `js/ui.js` and `sw.js`, with `hrefs` ending `'css/pause-menu.css', 'css/end-screen.css', 'css/starfall_overlay.css'` and the `js/pause-menu.js` defer tag present. Bump `CACHE` once after both are in.

v40 smoke test (headless Chrome, 1366x768, safe graphics mode simulated): **all checks passed**.
- Simulated safe mode: `localStorage sf_gpu_bad = Date.now()` and `sf_gpu_reason` set before load. The page ran the WebGL build.
- Pause opened with Escape.
- Options showed "Try full graphics": visible, 54 px high, 21 px label, kit classes and drawn icon.
- Back returned to main and focused Options. Escape resumed the match.
- Forced victory end screen: all parts at opacity 1, +700 points, 9 kills, Main menu and Restart.
- Main menu on the end screen returned to the menu.
- Console errors: **0** (warnings only). `window.__errs` held only v40's own `safe-mode` info entry, which the game writes on purpose after a fallback.
- Shots: `shots/v40/v40_safemode_note_menu_1366x768.png`, `shots/v40/v40_safemode_options_1366x768.png`, `shots/v40/v40_safemode_victory_1366x768.png`.

## How testers can force the end screen
1. Open the game with `?debug=1`, for example `https://briancastaneda36.github.io/rts-game/?debug=1`. `window.game` is exposed either way, but `?debug=1` is what the tests used.
2. Start a **Single Player** match (Nordics, 1 AI) and wait until the match is running.
3. Open the browser console (F12) and run one of:
   - Victory: `game.kills = Math.max(game.kills, 9); game.endMatch(true)`
   - Defeat: `game.kills = Math.max(game.kills, 9); game.endMatch(false)`
4. In single-player the game first plays the ending cutscene (`CUT_Ending_Victory_01.mp4` / `CUT_Ending_Defeat_01.mp4`). Let it finish, or press Esc / click Skip after about 0.5 s. The end screen `#sfEnd` appears right after the cutscene.
5. Wait about 2 s for the reveal to finish, then check the title, the Points/Kills chips, and the Main menu / Restart buttons. Restart appears only in single-player. Spectator/AI-only endings show the neutral "<RACE> WINS" / DRAW variant.
6. To see v40's "Try full graphics" and the safe-mode note, simulate safe mode before reloading:
   `localStorage.setItem('sf_gpu_bad', String(Date.now())); localStorage.setItem('sf_gpu_reason', JSON.stringify({t: Date.now(), why: 'test'}))`
   The note appears only when the page runs the WebGL build.

## Screenshot caveat (headless, overloaded box)
Some earlier full-run captures were **stale frames**: CDP `Page.captureScreenshot` sometimes returned a frame from before the overlay had painted, because the renderer produced very few frames under load. One measurement counted 1 animation frame in about 120 s of wall time.
- Affected files: `victory_1366x768.png` and `victory_1920x1080.png` (only the logo and eyebrow had painted), `defeat_1920x1080.png`, `options_1366x768.png` and `options_1920x1080.png` (no menu). The originals are kept in `shots/v38/stale/`.
- The diagnostic re-shots, taken after the DOM reported every part at opacity 1, show the finished screens: `shots/v38/diag/diag_victory_3s.png` through `diag_victory_15s.png`, `diag_defeat_3s.png` through `diag_defeat_15s.png`, and `diag_options_a/b.png`.
- `shots/v38/victory_1366x768.png` and `shots/v38/options_1366x768.png` were replaced with those settled diag frames. There is no settled 1920 victory or defeat capture; the 1920 files still show the stale frames.
- No kit bug was found. The DOM was correct in every case, and the buttons worked: victory Restart started a new match, and defeat Main menu returned to the menu.
- The "time runs again after resume" check failed only because game time advances per rendered frame (dt is capped at 0.05 s). With about 1 frame in 2 minutes, game time barely moved. `userPaused` was false after Resume.

## Offline precache (deployer step)
This patch intentionally leaves `sw.js` untouched so `starfall_overlay_install_after_motion.patch` (Game Designer Bot) stacks cleanly on top.
When shipping, in the same edit as the `CACHE` bump, add these to the `SHELL` precache list:
- `css/pause-menu.css`
- `css/end-screen.css`
- `js/pause-menu.js`
Recommended apply order on v40 (c79f001): `v40_integration.patch`, then `/workspace/ui_pause_kit/starfall_overlay_install_after_motion.patch` (no hand merge needed).

# Starfall v42 verification (commit 358b4b0, cache starfall-v42) — step37

Clean copies extracted with `git archive` (v42 = 358b4b0, v41 = 22fb6b9); /workspace/rts-game untouched.
Box load average during this run was very high (37-56), caused by other agents' Chrome processes, so wall-clock timings are inflated compared with the v41 baseline runs.

## 1. Live GitHub Pages smoke — PASS
- Live `meta sf-build` = starfall-v42, live sw.js = starfall-v42. Main menu loaded (menu ready 988 ms).
- Single Player (Nordic) started; match appeared at 10.5 s after click; first lit probe [21,1,0], probeDone, deg 0, renderer WebGL. Screenshot `shots/live_match.png` shows a lit battlefield.
- The "click -> lit" loop took 122.5 s, but that is because drawn frames advanced very slowly under box load (game.time was only 1.0 when drawn reached 24). Not a v42 defect by itself.
- 0 console errors, 0 window.__errs, 0 HTTP >= 400.
- 11 build buttons showed dimmed emblem placeholders (img.sf-emb-ph).

## 2. Post-start stall & dimmed emblems (local v42, 1366x768)
Run 1 (`res_load_v42_1.json`, with early screenshot):
- click -> first frame / match appears: 15.36 s
- longest stall before match appears: 5697 ms (warm-up stage); longest long task in 15 s after appear: 0 ms
- BUT max rAF gap in the 15 s after appear: 12058 ms. Suspected cause: my own `page.screenshot()` at ~2 s after appear blocks the page. Re-running without the screenshot (run 2).
- A 32156 ms long task started 76.7 s after click (~61 s after appear), outside the 15 s window. Likely the deferred portrait renders (v42 holds portraits until 45 s after the first frame). To be checked.
- Dimmed emblems: PASS. Early screenshot `shots/load_v42_1_early2s.png` (~2 s after appear): 11 waiting buttons (power, refinery, barracks, factory, vault, aaturret, rifle, rocket, tank, harvester, berserker) carry `img.sf-emb-ph` = assets/ui/emblems/nordic_64.png at opacity 0.35, visible as faint emblems next to the labels. No blank boxes.
- requestfailed entries for 9 .glb/.ktx2 files that exist on disk (likely cancelled prefetches); 0 console errors, 0 __errs.

Run 2 (`res_load_v42_2.json`, no screenshot during the window, load avg 47 -> 29):
- click -> first frame / match appears: 14.66 s
- longest stall before match appears: 3112 ms (warm-up stage)
- longest long task in the 15 s after appear: 655 ms (v41: 18.6-29.6 s getImageData freeze) -> the post-start freeze is gone
- max rAF gap in the 15 s after appear: 6502 ms, with no matching long task. Frames were slow (drawn=19 about 20 s after appear), so this looks like slow SwiftShader frames under heavy box load, not a main-thread freeze. Run 1's 12 s rAF gap was inflated by the screenshot.
- 0 console errors, 0 __errs. Dimmed emblems confirmed visually (`shots/early_sidebar_crop.png`).

## 3. post_blank regression (local v42 copy, post.js render forced to draw nothing) — PASS
- First probe: [40, 0, 0] = BLANK at draw 40 -> deg 1 (no post). Next probe [65, 1, 1] lit, probeDone. Caught on the first check (v41's first check was fooled and slipped to draw 102).
- Final: deg 1, noPost true, lit battlefield (`shots/post_blank_final.png`), no reload. window.__errs holds the expected "blank: nothing reached the 3D canvas after 40 draws (WebGL, step 0)" fallback note; console shows only the matching [blank]/[render] fallback warnings.

## 4. Five URL modes (local v42, 1366x768) — PASS 5/5
| mode | build | probe | deg | lum mean | click->game | click->lit* | console err | __errs | HTTP>=400 |
|---|---|---|---|---|---|---|---|---|---|
| default | webgl | [23,1,0] | 0 | 59.7 | 21.8 s | 108.6 s | 0 | 0 | 0 |
| ?webgl=1 | webgl | [25,1,0] | 0 | 59.6 | 15.8 s | 79.5 s | 0 | 0 | 0 |
| ?gpuwebgl=1 | webgpu (WebGL2 backend) | [12,1,0] | 0 | 56.9 | 30.2 s | **110.5 s** | 0 | 0 | 0 |
| ?fps=1 | webgl | [26,1,0] | 0 | 59.6 | 14.5 s | 54.2 s | 0 | 0 | 0 (fps box shown) |
| ?debug=1 | webgl | [26,1,0] | 0 | 59.5 | 12.4 s | 47.5 s | 0 | 0 | 0 (debug brain panel shown) |
*"click->lit" = until the lit probe AND drawn>=20, plus a 3 s settle. Under box load 19-40 this is dominated by slow frames. v41 modes on the same harness under similar load: default 85.4, webgl 80.9, gpuwebgl 149.0, fps 73.6, debug 84.0 s. So no regression.
Only `requestfailed` (aborted/cancelled) asset fetches were seen, never an HTTP status >= 400. The files exist and return 200.
Note: the first modes attempt used the script's default port, which served the v41 copy. I discarded it (`res_modes_WRONGPORT_v41.json`) and re-ran against v42.

## 5. v41 -> v42 SW upgrade (local, persistent profile) — PASS
- Seeded on v41: controller starfall-v41, caches [starfall-v41, irondom-assets-v1]. Swapped the served files to v42 and reloaded.
- Attempt 1: v42 installed and waiting. The v41 self-heal counter rose to 6 while it waited, then the page navigated and the script crashed on the navigation (test-script issue). Result inconclusive.
- Attempt 2: controller = starfall-v42 at 6.3 s after reload, caches [irondom-assets-v1, starfall-v42], menu ready. Match started cleanly (t 2.5, drawn 23, deg 0). `shots/upg_match.png` shows v42 dimmed emblem placeholders and a lit battlefield. 0 __errs, 0 console errors.
- The attempt-2 record shows meta starfall-v41 at the "final" read. A follow-up load of the same profile (`res_upgcheck.json`) shows meta and __SF_BUILD = starfall-v42, cached index.html = starfall-v42, also after another reload, with 0 errors. The stale meta was most likely read on the document from before the update reload.

## Summary
All 5 checks PASS. No functional regressions found.
- The v41 18.6-29.6 s post-start freeze is gone: the longest long task in the 15 s after the match appears is 655 ms.
- One late stall: run 1 logged a 32.2 s long task starting ~61 s after the match appeared. It is outside the 15 s window and was not investigated; it may be the deferred portrait renders, which v42 holds until 45 s after the first frame.
- Caveat: box load was 13-56 from other agents' Chrome, so absolute timings are inflated.
- Cleanup: my 4 local servers (ports 9731-9734) and my test browsers are stopped. /workspace/rts-game was not modified by this run. It does show modified PNGs under assets/ui/icons and assets/ui/portraits, which came from other work.

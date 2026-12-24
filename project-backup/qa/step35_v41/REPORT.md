# Starfall v41 (22fb6b9, starfall-v41) QA — step 35
Started 2026-12-16 01:23 EST. Live = https://briancastaneda36.github.io/rts-game/ (serves starfall-v41).
Local: ./src = clone of /workspace/rts-game at 22fb6b9; ./local40 = v40 c79f001 copy; fault copies ./local41_* = step33 forced faults re-applied to v41. Servers 127.0.0.1:9511-9519, PIDs in serve.pids. /workspace/rts-game untouched.
Env: Playwright headless Chromium, SwiftShader. Another agent's headless Chrome was busy on the box (GPU process ~99-500% CPU), load avg 5-16.

(results appended per item)

## 1. Load timing (local v41 :9511 vs local v40 :9512, interleaved, 1366x768, SwiftShader)
Method (t_load.py + load_init.js): click time from a capture-phase click listener on #btnSP; "first frame" = first rAF where game._drawn >= 1; "match appears" = load screen (#loadScreen) hidden with a draw done (boot mark 'Ready'); freezes = PerformanceObserver longtask. Menu longest = longest long task from navigation until the menu went quiet for 8 s.

| Run | load avg | menu longest task | click -> first frame | click -> match appears | longest freeze before match appears | longest stall from appear until the draw-12 blank check |
|---|---|---|---|---|---|---|
| v41 #1 | 12.0 | 695 ms | 10.33 s | 10.33 s | 844 ms | 25890 ms |
| v41 #2 | 15.4 | 729 ms | 7.85 s | 7.85 s | 747 ms | 18615 ms (starts 11.7 s after appear) |
| v41 #3 | 15.7 | 667 ms | 8.85 s | 8.85 s | 1235 ms | 29573 ms |
| v41 smoke (extra, before) | 5.8 | 1718 ms | 11.35 s | 11.35 s | 2008 ms | 26556 ms |
| v40 #1 | 16.2 | 808 ms | 4.83 s | 4.85 s | 2402 ms | 15149 ms, then ~2 s per frame |
| v40 #2 | 14.3 | 634 ms | 14.49 s | 16.65 s | 8310 ms | 3631 ms, then ~2-3.6 s per frame |
| v40 #3 | 16.2 | 1812 ms | 6.70 s | 6.73 s | 2348 ms | 14429 ms, then ~2 s per frame |

- **Click -> first frame: claim NOT reproduced on this box.** v41 7.85 / 8.85 / 10.33 s (mean 9.0 s; claim ~8.0 s is close), but v40 under the same load was 4.83 / 14.49 / 6.70 s (mean 8.7 s). v41 adds a fixed ~4.1 s shader-link settle wait on SwiftShader (warm-up stages show 'w4110'-'w4129'; the code waits a fixed budget when KHR_parallel_shader_compile is missing), so the first frame is not earlier than v40 here. Variance is large because of box load.
- **Longest freeze before the match appears: improved, claim roughly met.** v41 0.84 / 0.75 / 1.24 s vs v40 2.40 / 8.31 / 2.35 s. 2 of 3 runs under 1 s; run 3 is 1.24 s.
- **Stall after the match appears: still there and bigger per stall on v41.** v41 has one stall of 18.6-29.6 s that begins on the frame that completes draw 12 (the blank-view check). A CPU/op profile run (t_prof.py, res_prof_v41.json) shows that stall is a single 2D `getImageData` call taking 62.0 s in that run (load avg ~25 with other tests running), i.e. the canvas readback in canvasHasImage(). v40 spreads cost over many ~2 s frames (portrait PNG encodes) with occasional 14-15 s stalls. Matches the "moving to v42" note, but on this box the single stall is 19-30 s.
- **Main menu longest freeze: claim under 0.7 s met in 2 of 3 runs.** v41 695 / 729 / 667 ms (extra smoke 1718 ms at lower load); v40 808 / 634 / 1812 ms.
- 0 errors, __errs empty in all timing runs. Screens: no portrait left in the top-left canvas corner (corner pixels identical v40 vs v41).
- Shots: shots/load_v41_{1,2,3}_match.png, shots/load_v40_{1,2,3}_match.png, *_menu.png.

## 5. Alt+2 and Shift/Ctrl+number control groups — PASS (res_grp.json)
Real key sequences via Playwright keyboard (modifier held first, then digit) and chords (Control+Digit3, Shift+Digit3, Alt+Digit4, Shift+Digit4, Control+Digit5), plus raw CDP key events for Alt+6, Shift+6, Control+7, Shift+7.
- Held first: Ctrl then 1 set group 1 = rifles 7,8; Shift then 1 added tanks 10,11 -> [7,8,10,11]; Alt then 2 set group 2 = [9]; Alt then 2 replaced group 2 = [10]; Shift then 2 added rifles -> [10,7,8,9]. Recall 1 and 2 selected the right units.
- Chords: Ctrl+3 set [7,8,9]; Shift+3 added tanks -> [7,8,9,10,11]; Alt+4 set [10,11]; Alt+4 replaced with [7]; Shift+4 added -> [7,8,9]; Ctrl+5 set [7,8].
- CDP raw: Alt+6 set [10]; Shift+6 added rifles; Ctrl+7 set [7]; Shift+7 added tanks; recall 6 and 7 correct.
- 0 errors. The earlier "synthetic chords did nothing" note does not reproduce on v41. Shot: shots/grp_end.png.

## 2. Low-power hint — first attempt INVALID (harness started with 0 AI, match ended at once with "+600 victory"); rerun with 1 AI in progress.
Observation from the invalid run: the hint did fire once ("Low power: build more Power Plants", warn variant) 0.5 s after power went to 30/140.

## 2. Low-power hint — PASS with notes (res_lowpow.json, rerun with 1 AI)
Setup: Nordic vs 1 AI. Start power 30/0 (CY only), no hint in 8 s baseline. Added 2 Refineries, War Factory, Barracks -> 30/140 (HUD -110).
- Hint appears: yes. "Low power: build more Power Plants" (warn variant) fired on the next production update after the drop.
- Spam: throttled, not spammed. While low, it repeated at performance.now 109.1 s, 145.3 s, 177.9 s, 217.4 s, 251.1 s: gaps of 36.2, 32.7, 39.4, 33.7 s, i.e. about once per 30 s as coded. Each toast shows ~2 s then fades.
- Goes away after restore: yes. Added 2 Power Plants -> 230/140 (HUD +90). No further hint in the 45 s after restore.
- Note (design, low): the hint is gated on having a CY/Barracks/Factory or something queued/constructing, so it shows even when nothing is being produced. Here it showed with idle queues.
- Note (harness): the match advanced only ~4 game-seconds in ~4 wall-minutes because of the post-start stall and heavy load (avg 23-37), so the "low again" phase (power plants killed at game t 4.9) ran only a few game seconds and is inconclusive.
- 0 errors. Shots: shots/lowpow_low_power.png, shots/lowpow_restored.png (taken in the invalid first run).

## 3. Try full graphics confirmation + safe-mode reason — PARTIAL (res_safe_confirm.json)
Safe mode seeded (sf_gpu_bad + sf_gpu_reason why="blank canvas").
- Safe-mode note in plain words: PASS. Note text: "Safe graphics mode: using the WebGL renderer for stability, because the 3D view stayed blank on the previous graphics setting. You can try full graphics again in Options."
- Confirmation: PASS. Pause -> Options -> "Try full graphics" shows confirm "Try full graphics? The page reloads and this match is lost."
- No: PASS. Confirm closes, back to pause main, no reload (0 navigations), sf_gpu_bad kept, match continues (t 1.1 -> 1.3, drawn 28 -> 33).
- Yes: click on Yes was done, but Playwright's click waited for the navigation and hit its 30 s timeout under load avg ~28; the script stopped there before recording the result. Rerun pending.
- Shots: shots/safe_confirm_confirm.png, shots/safe_confirm_after_no.png, shots/safe_confirm_match.png.

## 4. Safety net (in progress)
- healthy default (local v41, WebGL): PASS, no false trigger. deg 0, probes [[12,1,0],[102,1,0]], probeDone, __errs empty. (requestfailed entries for ktx2/hdr/glb are aborted preloads, not HTTP errors.)
- healthy WebGPU-on-WebGL2 (sf_gpu_adapter=1): PASS, no false trigger. build webgpu, deg 0, probes [[12,1,0],[102,1,0]], __errs empty, no note.
- post throws (local41_post_throw): PASS. 2 forced throws -> deg 1 (no post) by wall 8.2 s; probes [[12,lit,step1],[102,lit,step1]], probeDone; __errs = 2x "draw: FORCED post throw".
- post draws nothing (local41_post_blank): PASS (recovered), with a timing change. Probe at draw 12 was LIT [12,1,0] even though the post pass draws nothing; blank detected at draw 102 [102,0,0] -> deg 1 (no post) -> lit at 112, probeDone. v40 detected this at draw 12. Likely cause: v41 draws each portrait into the top-left corner of the game canvas (viewport+scissor) in the same rAF just before the game render; if the post pass then draws nothing, the portrait pixels stay in the corner and the 24x24 downsampled blank check sees them as "lit". Being checked further (see below).
- warm-up never finishes (local41_warm_stall): PASS. Warming released by wall 10.9 s (drawn 1); probes [[12,lit],[102,lit]], deg 0; __errs empty.

## 3 (cont.) Try full graphics
- Yes (rerun, res_safe_confirm.json): PASS. Yes -> 1 navigation -> main menu, sf_gpu_bad and sf_gpu_reason cleared, no note; new match started on the default build (WebGL here), probes [[12,lit],[102,lit]], deg 0, 0 extra navigations in 60 s, 0 console errors.
- Recovered GPU (res_safe_recovered.json): PASS. Same flow: confirm shown, Yes -> menu, flags cleared, new match lit, no loop.
- Shot: shots/safe_confirm_after_yes.png.
- late pipe (local41_late_pipe): PASS. Plain render probed lit at 12 and 102; late blank pipe attached at draw 125 (wall 300 s); re-check blank at draw 131 -> deg 1 (no post) -> lit at 141 and 153, probeDone. Final deg 1, 10 units / 3 buildings. Same as v40.
- GPU still bad (local41_gpublank, safe mode seeded, res_safe_stillbad.json): PASS, no loop. Confirm shown; Yes -> nav 1, main menu on the WebGPU build with flags cleared; started a match -> WebGPU drew blank -> probes blank at draws 12, 22, 32 (not masked, because the WebGPU path keeps the old portrait resize path) -> fallback -> nav 2, auto-restart on WebGL, safe-mode note with plain reason back, sf_gpu_bad set again; 0 extra navigations in the next 60 s; 0 console errors. Shots: shots/safe_stillbad_confirm.png, shots/safe_stillbad_match_after.png.

### post_blank follow-up: portrait corner masks the first blank check (LOW/MEDIUM regression)
Instrumented the game's own blank check (hooked the 24x24 getImageData it uses; res_corner_post_blank.json). In the post-draws-nothing case, the check at draw 12 saw 7 lit sample pixels, 6 of them inside the top-left 5x5 cells (the portrait corner), 1 elsewhere, while 17 portraits were still queued. So it reported "lit" and the blank was only caught at draw 102 (90 draws later). v40 caught it at draw 12. The fallback still works, just later. Only the WebGL path draws portraits into the canvas corner.

## 7. Upgrade v40 -> v41 — PASS (res_upg.json)
Local server :9519, persistent profile, service workers allowed. Profile loaded v40 twice: controller starfall-v40, caches [starfall-v40, irondom-assets-v1]. Deployed v41 files and reloaded: by the first successful poll (15.7 s, upper bound under load avg ~35) the controller was starfall-v41, caches [irondom-assets-v1, starfall-v41], page meta starfall-v41, menu ready, 2 navigations (reload + update takeover reload), 0 errors, 0 console errors. Match started afterwards: drawn 12, probe lit, deg 0. Shot: shots/upg_final.png, shots/upg_match.png.
- everything blank, WebGPU build (local v41, sf_gpu_adapter=1, blank injected at game t 0.3): PASS. Blank at draw 12 -> steps 1-3 -> fallback, reload at wall ~61 s; new page WebGL, match auto-restarted, probes lit at 12 and 102, safe-mode note with plain reason, __errs has the safe-mode entry. (This run also logged "warm: staged warm-up still running after 6 s, and no good frame followed", which is correct here because no good frame followed on the blank GPU path.)
- everything blank, WebGL build (local v41): PASS. Blank at draws 12, 22, 32 -> banner "The 3D view could not be drawn on this graphics card. Reload"; sf_gpu_bad not set (nothing lower to fall back to).
- blank after 120 s, WebGPU build: PASS. Injected at game t 126.4; blank at draws 102, 112, 122 -> banner, sf_gpu_bad set, no auto-restart (by design).
- pipe_reject (makePipeline fails): see below.

Safety-net summary: all 7 step33 cases recover on v41, and both healthy runs show no false trigger. One regression: in post_blank the first check (draw 12) was fooled by portrait pixels in the canvas corner, so detection slipped to draw 102.

## 6. URL modes (local v41 :9511, 1366x768) — PASS 5/5 (res_modes_v41.json)
| Mode | Build | Menu ready | Click -> game | Click -> lit probe | Probe | deg | Luminance mean / frac>20 | Console errors | HTTP >=400 | __errs |
|---|---|---|---|---|---|---|---|---|---|---|
| default | WebGL | 679 ms | 21.3 s | 85.4 s | [12 lit] | 0 | 58.9 / 0.707 | 0 | 0 | empty |
| ?webgl=1 | WebGL | 666 ms | 17.6 s | 80.9 s | [12 lit] | 0 | 59.5 / 0.707 | 0 | 0 | empty |
| ?gpuwebgl=1 | WebGPURenderer (WebGL2 backend) | 635 ms | 35.4 s | 149.0 s | [12 lit] | 0 | 56.6 / 0.719 | 0 | 0 | empty |
| ?fps=1 | WebGL | 587 ms | 15.3 s | 73.6 s | [12 lit] | 0 | 59.5 / 0.706 | 0 | 0 | empty |
| ?debug=1 | WebGL | 670 ms | 22.2 s | 84.0 s | [12 lit] | 0 | 60.1 / 0.720 | 0 | 0 | empty |
- All 5 modes drew the battlefield lit (luminance well above blank), deg 0, 0 console errors, __errs empty.
- ?gpuwebgl=1 carefully: no shader-precompile error, 0 console errors/warnings, 0 failed requests, probe lit, no fallback. Its warm-up keeps the v40 staged path (first stage 7792 ms) and it is slower to the lit probe (149 s vs ~80 s), but that is performance, not an error.
- "FAILED" request entries are aborted speculative preloads (ktx2/glb cancelled when the match starts), not HTTP errors; no response >= 400 in any mode.
- ?fps=1 shows the fps box ("28 fps · 320.9 ms · Med · WebGL" under load avg ~32).
- Shots: shots/v41_mode_{default,webgl1,gpuwebgl1,fps1,debug1}_match.png.
- pipe_reject (local41_pipe_reject, makePipeline throws "FORCED makePipeline failure"): PASS. __errs = ["post: FORCED makePipeline failure"] from the start; game drew with plain render (pipe false), probes [[12,lit],[102,lit]], deg 0, 10 units / 4 buildings, no reload. Diagnostics intact.

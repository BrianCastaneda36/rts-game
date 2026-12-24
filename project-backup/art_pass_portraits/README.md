# Starfall sidebar / command-card art pass: walls, gates and wave 1 units

Staged here only. **rts-game was not edited, committed or pushed** (checked against HEAD 9d5d4dd and again against v31 fd7ee3d: clean tree, js/ui.js and assets/ui unchanged between them).
Everything under `assets/` mirrors the repo path and drops straight in.

## 1. Audit: what the sidebar and command card actually load

Source: `js/ui.js` (`KIT_ICON`, `makeButtons()`, `portrait()`), `js/portraits.js`, `css/hud.css`.

- **Command-card button** (`.pbtn img`, about 47 CSS px at 1080p, 6 columns): if `KIT_ICON[type]` exists it uses `assets/ui/icons/<id>.png` (128 px). Otherwise it uses a **runtime portrait**: a 160 px WebGL data URL from `portraitQueue()`, rendered from `makeMesh` a few per frame after the match starts. It has a generic blue-grey backdrop with a team-colour wash, not the race accent.
- **Selection portrait** (`.pf img`, 130 CSS px; multi-select tiles 56 px): for **buildings** with `KIT_ICON` it uses `assets/ui/portraits/<id>.png` (256 px). Otherwise it uses the runtime portrait, but only for your own team. Enemies get a "?".
- `KIT_ICON` covers turret, gate and wall per race, plus landmarks and the wonder (shared). Nothing else has static art.

| Race | Static files used | Runtime-only |
|---|---|---|
| Avian | 05_avian_turret_v2, **05b_avian_gate**, **06_avian_wall** | **orb (wave 1)**, aaturret, power, refinery, barracks, factory, vault, rifle, rocket, tank, harvester |
| Reptilian | 07_reptilian_turret_v2, **07b_reptilian_gate**, **08_reptilian_wall** | **shifter (wave 1)** + the same shared list |
| Nordic | 09_nordic_turret_v2, **09b_nordic_gate**, **10_nordic_wall** | **berserker (wave 1)** + the same |
| Mantis | 11_mantis_turret_v2, **11b_mantis_gate**, **12_mantis_wall** | **swarmling, queen (wave 1)** + the same |
| Shared | L1-L4 landmark/wonder icons and portraits | |

Flags (see `audit_contact_sheet.png`):
- **Pale / washed out:** all walls and gates except 05b. 06_avian_wall has 47% of pixels above 0.85 luminance (the shield panel is blown out). The Reptilian and Mantis rock, scales and chitin export from the v1 .glb as **white** (their procedural node colours never reached the glTF). Nordic silver is clipping. The walls are also cropped at both ends.
- **Inconsistent:** 05b_avian_gate has no accent rim, a small subject and different framing.
- **Missing:** the wave 1 units (orb, shifter, berserker, swarmling, queen) have no static art. They get a runtime 160 px render, and the buttons stay blank until the portrait queue finishes (visible in the qa/protan Mantis screenshot).
- **OK, not replaced:** the 4 v2 turrets, and L1-L4 (neutral grey plate by design, since landmarks are tinted per race in 3D).
- **Dead bytes, FYI:** `01_avian_orbship_v2`, `02_reptilian_hive_v2`, `03_nordic_longship_v2` and `04_mantis_queen_v2` (icons and portraits, 357 KB) aren't referenced by any code.
- **Next-pass candidates (not done):** aaturret has GLBs 18-21 but still uses a runtime portrait. power, refinery, barracks, factory, vault, rifle, rocket, tank and harvester are procedural meshes with no GLB.

## 2. Re-render

- Sources (our own models, no third-party meshes): walls and gates from `/workspace/concepts/wave1_defenses/*.glb`. The shipped copies are meshopt-compressed, which Blender 4.2's importer can't read; the geometry is the same. Wave 1 units come from `/workspace/concepts/wave1_units/animated/raw/*.glb`, the uncompressed builds of the shipped animated GLBs, posed at 30% of their Idle clip. The importer's bone-display Icosphere was removed.
- Rendering: Blender 4.2.3, Cycles CPU, `nice -n 10`, one Blender process rendering jobs strictly one after another, so only one Cycles render runs at a time. Portraits are 512 px at 64 spp, downscaled to 256. Icons are 256 px at 32 spp, downscaled to 128. Both use the denoiser, AgX "Medium High Contrast", and a transparent film with a shadow catcher.
- Camera: a consistent 3/4 hero view (azimuth -34°, elevation 20°; units 10-18°; the orb uses azimuth 120° so its core faces the camera). Framing is fitted to the projected silhouette.
- Lighting is three-point: a warm key (front-left, high), a cool fill (front-right, low), and **two rim lights in the race accent** (#2FB8FF, #C6FF00, #E8E2D8, #FF8A2A), with a dim CC0 HDRI for reflections.
- Pale fix:
  - Restored the concept-source base colours plus noise and bump detail for rock, scales, chitin and green (from `wave1_defenses/*.py`).
  - Avian shield: a deep-blue, low-alpha glass panel, with no transmission and emission at 0.15×.
  - Nordic silver: darker and rougher, with -0.6 EV exposure.
  - A gentle S-curve on the subject.
- Backdrop: each race's panel glass gradient from `/workspace/ui_kit/palette.json` (Mantis #1D130B to #080504, Avian #0E1B29 to #05090F, Reptilian #121A0B to #050805, Nordic #2B2D31 to #121316), with a soft accent halo, kit scanlines and a vignette. Portraits keep the kit's 4 px accent baseline. Icons keep the kit's rounded plate and 2 px accent outline, so they sit with the untouched turret and landmark files.
- Format: the same names, the same dimensions (256×256 portraits, 128×128 icons) and the same container (PNG). The encoding is now **palette PNG with alpha** (libimagequant at 256 colours with dithering, then oxipng). It decodes to RGBA in every browser and measures 43-49 dB PSNR against the truecolour composite, which is visually lossless. No WebP: the code only loads .png for these.

## 3. Readability and bytes

Before and after at in-game size (button 47 px, disabled grayscale at 60%, multi-select 56 px, portrait 130 px):
`readability_avian.png`, `readability_reptilian.png`, `readability_nordic.png`, `readability_mantis.png`.

| File | Status | Before (bytes) | After (bytes) |
|---|---|---:|---:|
| `assets/ui/portraits/05b_avian_gate.png` | replaced | 48,853 | 18,117 |
| `assets/ui/icons/05b_avian_gate.png` | replaced | 17,953 | 7,667 |
| `assets/ui/portraits/06_avian_wall.png` | replaced | 47,556 | 20,065 |
| `assets/ui/icons/06_avian_wall.png` | replaced | 15,384 | 7,640 |
| `assets/ui/portraits/07b_reptilian_gate.png` | replaced | 45,775 | 15,930 |
| `assets/ui/icons/07b_reptilian_gate.png` | replaced | 16,872 | 6,811 |
| `assets/ui/portraits/08_reptilian_wall.png` | replaced | 55,009 | 19,873 |
| `assets/ui/icons/08_reptilian_wall.png` | replaced | 18,220 | 7,189 |
| `assets/ui/portraits/09b_nordic_gate.png` | replaced | 49,894 | 17,083 |
| `assets/ui/icons/09b_nordic_gate.png` | replaced | 18,662 | 6,617 |
| `assets/ui/portraits/10_nordic_wall.png` | replaced | 75,503 | 19,959 |
| `assets/ui/icons/10_nordic_wall.png` | replaced | 21,790 | 7,776 |
| `assets/ui/portraits/11b_mantis_gate.png` | replaced | 52,682 | 20,467 |
| `assets/ui/icons/11b_mantis_gate.png` | replaced | 17,934 | 7,961 |
| `assets/ui/portraits/12_mantis_wall.png` | replaced | 51,992 | 19,424 |
| `assets/ui/icons/12_mantis_wall.png` | replaced | 17,158 | 7,619 |
| `assets/ui/portraits/13_avian_orb_glider.png` | NEW (wave 1 unit) | 0 | 15,390 |
| `assets/ui/icons/13_avian_orb_glider.png` | NEW (wave 1 unit) | 0 | 6,718 |
| `assets/ui/portraits/14_reptilian_shapeshifter.png` | NEW (wave 1 unit) | 0 | 17,611 |
| `assets/ui/icons/14_reptilian_shapeshifter.png` | NEW (wave 1 unit) | 0 | 6,961 |
| `assets/ui/portraits/15_nordic_berserker.png` | NEW (wave 1 unit) | 0 | 19,248 |
| `assets/ui/icons/15_nordic_berserker.png` | NEW (wave 1 unit) | 0 | 7,472 |
| `assets/ui/portraits/16_mantis_swarmling.png` | NEW (wave 1 unit) | 0 | 18,668 |
| `assets/ui/icons/16_mantis_swarmling.png` | NEW (wave 1 unit) | 0 | 7,283 |
| `assets/ui/portraits/17_mantis_hive_queen.png` | NEW (wave 1 unit) | 0 | 16,769 |
| `assets/ui/icons/17_mantis_hive_queen.png` | NEW (wave 1 unit) | 0 | 7,210 |
| **replaced (16 files)** | | **571,237** | **210,198** |
| **new (10 files)** | | 0 | **123,330** |
| **all 26 staged files** | | **571,237** | **333,528** |

Totals: the 16 replaced files go from 571,237 to 210,198 bytes (-63%). Even with the 10 new wave 1 files, all 26 come to 333,528 bytes, which is 42% below the original 16.

## 4. Install

```bash
# images (16 replaced + 10 new)
rsync -av /workspace/art_pass_portraits/assets/ /workspace/rts-game/assets/
# code: wave-1 static art + cache-busting query for these images
cd /workspace/rts-game && git apply /workspace/art_pass_portraits/ui_art_pass.patch
```

### Code change: needed (one small patch, `ui_art_pass.patch`, js/ui.js only, 3 lines)
- The walls and gates alone would need **no code change**: the files replace the old ones in place.
- The **wave 1 unit art needs a patch**. Today nothing references a static unit file. The patch adds `orb/shifter/berserker/swarmling/queen` to `KIT_ICON` and lets `portrait()` use the static portrait for **your own** race units. Enemy units still show "?", so a disguised Shapeshifter gives nothing extra away.
- The patch applies cleanly to 9d5d4dd and to v31 (fd7ee3d) and passes a JS syntax check. It has **not been tested in a browser**.
- Optional follow-up for speed (not in the patch): `portraitQueue` still renders runtime portraits for turret, wall, gate and the 5 wave 1 units, which are no longer shown. Dropping them from `types` in `js/portraits.js` saves 8 WebGL portrait renders after match start.

### Service-worker cache (`ASSETS = 'irondom-assets-v1'`, cache-first, survives deploys)
Players who already visited have the old PNGs cached under the same URLs, so replacing the files in place does nothing for them until the cache key changes. There are two options:
1. **Bump `ASSETS` to `irondom-assets-v2`:** simple, but every returning player re-downloads *all* assets: models, KTX2, sfx and the prefetched cutscene MP4s. That undoes the return-visit wins from the v26-v30 work.
2. **Recommended: version just these URLs.** The patch appends `?v=ap1` to the two template strings that build `assets/ui/icons/…png` and `assets/ui/portraits/…png`. `cacheFirst` matches on the full request URL, query included, so the new URLs miss the old entries and are fetched once, then cached. The old entries are a few hundred KB of dead weight in ASSETS, and nothing else gets re-downloaded. Note: the sw.js MP4 path and the KTX2 prefetch key by pathname, but these PNGs go through `cacheFirst(req)`, so the query does work here. Next time any of these images change, bump `ap1` to `ap2`. Ship it with the normal `CACHE` (starfall-vNN) bump that comes with the ui.js change.

## Files
- `assets/ui/icons/*.png`, `assets/ui/portraits/*.png`: drop-in outputs (26 files)
- `audit_contact_sheet.png`: step-1 audit
- `readability_<race>.png`: before/after at shipped size
- `ui_art_pass.patch`: js/ui.js patch
- `work/scripts/`: `render_portraits.py` (Blender), `compose.py`, `finalize.py` (encode and byte report), `readability.py`, `audit_sheet.py`; `work/jobs.json` has the exact render settings; `work/raw/` has the transparent 512/256 renders
- Re-run: `nice -n 10 ~/apps/blender -b --factory-startup -t 4 --python work/scripts/render_portraits.py -- work/jobs.json && MODE=pal work/venv/bin/python work/scripts/finalize.py`

# Alien terrain set: 4 tileable PBR layers for a splat shader

All four layers are 1024², seamless (tileable) and **CC0**. Each comes from a Poly Haven scan and was graded per pixel toward an alien palette, so it still tiles.
The PNG files are the source of truth, and `ktx2/` holds GPU-compressed copies with mipmaps. Rebuild with `python3 src/make_terrain.py && src/ktx.sh`.

| Layer | Source (CC0, polyhaven.com) | Grade: dark → light | Use |
|---|---|---|---|
| `alien_grass` | [sparse_grass](https://polyhaven.com/a/sparse_grass) | indigo `#141B33` → teal-mint `#5EC09E` | Base layer / meadows |
| `alien_dirt` | [dirt](https://polyhaven.com/a/dirt) | plum `#26161F` → rose clay `#9C6B5E` | Paths, around buildings, tracks |
| `alien_rock` | [rocky_terrain_02](https://polyhaven.com/a/rocky_terrain_02) | slate `#16171F` → lavender-grey `#7D8296` | Cliffs and slopes (> 35°, triplanar) |
| `alien_sand` | [aerial_sand](https://polyhaven.com/a/aerial_sand) | `#3E2F33` → pale peach `#D9B79C` | Shores and dunes |

Each grade blends 50-82% toward the palette and cuts saturation by 15%, so the ground reads calmer than the old bright "toy" green and lets the units pop. Albedo is clamped to the PBR-safe sRGB range of 30-235.

## Files per layer

| File | Channels | Colour space | KTX2 copy |
|---|---|---|---|
| `<layer>_color.png` | RGB albedo | sRGB | `ktx2/<layer>_color.ktx2`: ETC1S, mips |
| `<layer>_colorH.png` | RGB albedo + **A = height** (packed for height blending) | sRGB (alpha is linear) | `ktx2/<layer>_colorH.ktx2`: UASTC, mips |
| `<layer>_normal.png` | RGB tangent normal, **OpenGL +Y** (three.js convention) | linear | `ktx2/<layer>_normal.ktx2`: UASTC, normal mode, mips |
| `<layer>_rough.png` | grey roughness | linear | `ktx2/<layer>_rough.ktx2`: ETC1S, mips |
| `<layer>_height.png` | grey height, normalised 0-1 | linear | — (already in colorH alpha) |

`terrain.json` lists the source and grade for each layer. `preview_tiles.png` shows each layer tiled 2×2 and lit by its normal map.

## Splat shader notes (three.js TSL or onBeforeCompile)

- Use one RGBA splat map: R = grass, G = dirt, B = rock, A = sand. Paint the race "corruption" layers later as a second splat.
- **Height blend.** `w_i = splat_i + height_i * 0.5`, then keep weights within 0.2 of the maximum and renormalise. This gives crisp, natural transitions: rocks poke through sand instead of a mushy cross-fade.
- **Tiling.** About 1 repeat per 8-12 world units. Add a low-frequency macro noise (±10% value) to hide repetition. Sand has large ripples, so tile it a little larger.
- **Triplanar** rock on slopes above 35° to avoid stretching.
- **Load with** `KTX2Loader` and set `colorSpace = SRGBColorSpace` on color and colorH only. Normal and rough stay `NoColorSpace`.
- **Low tier.** Use just `color` and `rough`, plus a single shared normal, or skip normals entirely.

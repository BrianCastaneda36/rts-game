# STARFALL brand kit (Motion Designer)

All art is rendered in Blender 4.2.3 with Cycles on the CPU, then finished in Python (bloom, meteor glint, crop).

| File | What it is |
|---|---|
| `starfall_logo_4096.png` / `starfall_logo_2048.png` | Hero wordmark, transparent PNG (4096x833 / 2048x416) |
| `starfall_logo_preview_dark.png` | The wordmark on a deep-space backdrop, for review |
| `starfall_icon_1024/512/192/32.png` | App icon: the monogram 'S' cut by the meteor, on a dark rounded plate |
| `starfall_icon_transparent_1024.png` | The same 'S' with no plate, for overlays |
| `starfall_logo_reveal.webm` | 4 s reveal: VP9 with alpha, 1920x1080, 30 fps |
| `starfall_logo_reveal.mp4` | The same reveal on black (H.264) |
| `starfall_logo.py` | Blender source: `blender -b -P starfall_logo.py -- --mode word\|icon --res N --samples N --out X.png [--blend X.blend]` |
| `starfall_post.py` | Post: bloom, glint, crop (`--plate` for the icon, `--bloom 0.35` to tone it down) |
| `starfall_reveal.py` | Builds the reveal frames from the still |
| `starfall_logo.blend`, `starfall_icon.blend` | The scenes, saved before rendering |

Build the PNGs again (shared CPU, so use nice and 4 threads):
```
B=~/apps/blender; D=/workspace/branding/starfall
nice -n 15 $B -b -P $D/starfall_logo.py -- --mode word --res 4400 --samples 96 --out $D/work/word_raw.png
python3 $D/starfall_post.py $D/work/word_raw.png $D/starfall_logo_4096.png --width 4096
```

## Loading screen: PNG + CSS sweep (lighter than the video)

`starfall_logo_2048.png` is about 0.35 MB. The webm is bigger and costs a video decode, so on the loading screen the PNG with a CSS light sweep is the better choice. The sweep is a masked gradient that moves across the logo, clipped to the logo's own alpha with `mask-image`.

```html
<div class="sf-logo" role="img" aria-label="STARFALL">
  <img src="assets/branding/starfall_logo_2048.png" alt="" width="2048" height="416">
  <span class="sf-sweep" aria-hidden="true"></span>
</div>
```

```css
.sf-logo { position: relative; width: min(78vw, 1100px); aspect-ratio: 2048 / 416;
           animation: sf-settle 3s cubic-bezier(.2,.7,.2,1) both; }
.sf-logo img { width: 100%; height: 100%; display: block;
               filter: drop-shadow(0 0 18px rgba(255,170,70,.25)); }
.sf-sweep { position: absolute; inset: 0; pointer-events: none; mix-blend-mode: screen;
  background: linear-gradient(105deg, transparent 40%, rgba(255,240,210,.0) 44%,
              rgba(255,240,210,.85) 50%, rgba(255,240,210,0) 56%, transparent 60%);
  background-size: 250% 100%; background-repeat: no-repeat;
  -webkit-mask: url(assets/branding/starfall_logo_2048.png) center / 100% 100% no-repeat;
          mask: url(assets/branding/starfall_logo_2048.png) center / 100% 100% no-repeat;
  animation: sf-sweep 1.2s ease-in-out .6s both, sf-sweep 1.2s ease-in-out 4.6s infinite; }
@keyframes sf-settle { from { transform: scale(1.06); opacity: 0; } 30% { opacity: 1; } to { transform: scale(1); } }
@keyframes sf-sweep  { from { background-position: 130% 0; } to { background-position: -30% 0; } }
@media (prefers-reduced-motion: reduce) { .sf-logo, .sf-sweep { animation: none; } }
```

To sweep on demand (for example when loading finishes):
```js
const s = document.querySelector('.sf-sweep');
function sweepLogo(){ s.style.animation = 'none'; s.offsetWidth; s.style.animation = 'sf-sweep 1.2s ease-in-out both'; }
```

## Using the video instead
```html
<video class="sf-reveal" autoplay muted playsinline preload="auto">
  <source src="assets/branding/starfall_logo_reveal.webm" type="video/webm"> <!-- alpha: Chrome, Edge, Firefox -->
  <source src="assets/branding/starfall_logo_reveal.mp4"  type="video/mp4">  <!-- Safari fallback, on black -->
</video>
```
Safari does not play VP9 alpha, so it falls back to the mp4 on black. Place it on a black loading screen, or show the PNG on Safari.

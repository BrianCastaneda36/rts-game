# hud-motion kit (v1) — for the in-game DOM HUD

Framework-free motion for the RTS HUD. No GSAP, only CSS custom properties and the Web Animations API.
It follows `/workspace/motion/UI_MOTION_SPEC.md` exactly, so the shipped HUD moves like `UI_HUD_MotionPreview_01.mp4`.

## Drop-in
```html
<link rel="stylesheet" href="kit/hud-motion.css">
<script src="kit/hud-motion.js"></script>   <!-- exposes window.HudMotion -->
<html data-race="mantis">                    <!-- sets --acc for the whole HUD -->
```

## Tokens (hud-motion.css)
| token | value |
|---|---|
| `--ease-out` | `cubic-bezier(0.16,1,0.3,1)` enter / settle |
| `--ease-in` | `cubic-bezier(0.7,0,0.84,0)` exit, at ~70% of the enter duration |
| `--ease-snap` | `cubic-bezier(0.34,1.56,0.64,1)` buttons and alerts only |
| `--t-micro / --t-fast / --t-base / --t-slow` | 120 / 200 / 320 / 600 ms |
| `--t-stagger` | 40 ms, max 8 steps |
| `--acc-avian / -reptilian / -nordic / -mantis` | `#2fb8ff` / `#c6ff00` / `#e8e2d8` (on iron `#3a3f46`) / `#FF8A2A` (+1px inner stroke `--acc-mantis-stroke: #FFC890` on `.hm-frame`) |
| `--ink`, `--ink-dim`, `--c-health`, `--c-shield`, `--c-warn`, `--c-danger` | the kit's neutral colours |

Pure-CSS classes: `.hm-btn` (hover +8% / lift 1px, press 0.96 in 80 ms), `.hm-glow` inside a button (glow on hover),
`.hm-tip` + `.is-open` (250 ms delay, 4px rise), `.hm-ring` (2 s breathe), `.hm-plate > .hm-ghost + .hm-fill`,
`.hm-cooldown` (set `--cd-angle`), `.hm-sheen` (sweep strip inside an `overflow:hidden` frame), `.hm-banner`.

## Helpers (`HudMotion.*`)
| call | what it does |
|---|---|
| `hudBoot(rootEl)` | Children with `[data-hm-boot]` (optional `data-hm-from="top|bottom|left|right"`) slide 12px + scale 0.97→1 with a 40 ms stagger. `.hm-glow` ramps up, `.hm-sheen` sweeps. Returns a Promise. |
| `slideUpCommandCard(el, {buttons:'.hm-btn', cols:5})` | Call on every selection change: the card rises 12px, and the buttons stagger in a diagonal wave. |
| `countUp(el, from, to, {duration:400, delta:true})` | Number counts up with ease-out and floats a `+250` / `−150` delta for 600 ms. |
| `denyShake(el)` | "Credits short": shake 4px ×3 in 240 ms and tint red. |
| `pingMinimap(x, y, container)` | Ring scales 1→2.5 and fades over 800 ms, three times (attack alerts). |
| `alert(el, {hold:2500})` | Slides in from the right 24px with snap, holds 2.5 s, then exits with ease-in. |
| `selectRing(el)` | Snaps 1.25→1.0 in 180 ms, then the idle breathe starts (HTML or SVG). |
| `ghostDrain(plateEl, from, to)` | Fill jumps to the new value, and the white ghost drains to it over 400 ms after 150 ms. |
| `rimPulse(el)` | 0→1→0 over 120 ms, for an overlay. In three.js, drive the emissive material with the same curve. |
| `cooldown(overlay, seconds)` | Radial sweep plus a 1-frame ready flash. |
| `ageBanner(text, race, {sub, hold:1800})` | Full-width banner. The title tracks 0.4em→0.08em over 600 ms, holds 1.8 s, then wipes out. |
| `swapPortrait(oldImg, newImg)` | 120 ms crossfade. |
| `decode(el, text)` | Short-label decode (titles and age names only, never body text). |

Example:
```js
HudMotion.hudBoot(document.getElementById('hud'));
onSelectionChanged(() => HudMotion.slideUpCommandCard(cmdEl));
onCredits((a, b) => HudMotion.countUp(creditsEl, a, b));
onUnitDamaged((u, a, b) => HudMotion.ghostDrain(u.plateEl, a, b));
onBaseAttacked(p => { HudMotion.alert(alertEl); HudMotion.pingMinimap(p.mx, p.my, minimapEl); });
onAgeUp(age => HudMotion.ageBanner(age.name.toUpperCase() + ' AGE', player.race, {sub: age.unlocks}));
```

## Reduced motion
With `prefers-reduced-motion: reduce`, every helper switches to opacity-only fades (200 ms or less). The CSS removes lifts, scales, breathe and sheen, and count-ups jump straight to the final value.

## Rules
Animate only `transform` and `opacity`. The exceptions are the banner's letter-spacing and wipe, which the spec asks for, and they run once per age.
No linear motion tweens. Let input interrupt: every helper cancels or overrides cleanly when it's called again.

`kit/demo.html` exercises every helper. The full choreography reference is `../index.html` + `../scene.js`, using GSAP and deterministic rendering for the preview video only.

# UI Motion Spec (v1) — Motion Designer

Use these tokens everywhere so the whole game moves with one consistent style. Use CSS transitions or GSAP. Animate only transform and opacity (keeps it smooth on the GPU, even on mobile).

## Tokens
| token | value |
|---|---|
| --ease-out (enter, settle) | cubic-bezier(0.16, 1, 0.3, 1) |
| --ease-in (exit) | cubic-bezier(0.7, 0, 0.84, 0) |
| --ease-snap (buttons, alerts) | cubic-bezier(0.34, 1.56, 0.64, 1) (small overshoot, use sparingly) |
| --t-micro | 120ms (hover, press) |
| --t-fast | 200ms (tooltips, ring pulse) |
| --t-base | 320ms (panels, cards) |
| --t-slow | 600ms (menu hero, age banner) |
| stagger | 40ms per item, max 8 items |
Exits run at about 70% of the enter duration. Honor prefers-reduced-motion: switch to fades only.

## HUD
- **Bottom command card:** on selection change, slide up 12px and fade in over --t-base with --ease-out. Portrait swap is a 120ms crossfade. Order buttons stagger in at 40ms each.
- **Top resource strip:** when credits change, the number counts up over 400ms and the delta floats up ("+250", fading out over 600ms). Credits short: shake the cost 4px x3 in 240ms and tint it red.
- **Tooltips:** after a 250ms hover delay, fade in and move 4px over --t-fast.
- **Buttons:** hover brightens 8% and lifts 1px (--t-micro). Press scales to 0.96 over 80ms. A cooldown runs as a radial sweep on the icon, with a 1-frame flash when ready.
- **Alerts** ("Unit ready", "Base under attack"): slide in from the right 24px with --ease-snap, hold 2.5s, then exit. Attack alerts also pulse the minimap ping (a ring that scales from 1 to 2.5x and fades over 800ms, repeating 3 times).

## In-world feedback
- **Selection ring:** team-colored. On select it scales from 1.25 to 1.0 in 180ms with --ease-out, then gets a slow 2s idle glow breathe (opacity 0.7 to 1). Hover rings are dashed at 50% opacity.
- **HP plates:** 6px tall on a dark 60% backing. Damage shows as a white "ghost" segment that drains to the real value over 400ms after a 150ms delay. Hidden at full HP unless the unit is selected or hovered.
- **Hit feedback** (replaces the full-white flash): emissive rim pulse in the team color, 0 to 1 to 0 over 120ms, plus spark particles at the hit point, plus a 2-frame 0.97 scale squash on vehicles only.
- **Move/attack order:** ground marker that scales 0.6 to 1.0 and fades out in 500ms (green for move, red for attack).
- **Build ghost:** grid cells under the footprint, green or red at 40% opacity. On placement the building rises from -0.3 to 0 height over 300ms with a dust ring.
- **Age-up in match** (no cutscene): a full-width banner slides in, holds 1.8s, and wipes out. The age name tracks in from wide letter-spacing (0.4em to 0.08em) over --t-slow.

## Main menu
- 3D hero scene behind the menu with a slow 0.5°/s orbit.
- **Race cards:** stagger in at 60ms. Hover lifts 6px and scales 1.03, and the race accent glow fades in. On select, the other cards dim to 40% and the chosen card expands into the race intro cutscene.
- **Screen transitions:** 320ms crossfade plus an 8px directional slide. No hard cuts.

## Fonts and colors
Orbitron for titles only. Rajdhani 600 for HUD text (minimum 14px). Exo 2 for body text. Race accents (colorblind-tuned by Grok Bot): Blue Avian #2fb8ff, Reptilian #c6ff00, Nordic bone-white #e8e2d8 on iron, Mantis amber #FF8A2A (frames get a 1px inner stroke #FFC890). Each race also gets a distinct emblem shape on rings, banners, and minimap icons so red-green colorblind players can tell them apart: Blue Avian = circle/orb, Reptilian = diamond, Nordic = shield/chevron, Mantis = hexagon.

# Starfall Demolition VFX Choreography Module

Files: `demolition-vfx.js` (UMD/global `SFDemolitionVFX`, works with Three.js r170, no bundler), `demo.html`, `vendor/` (local Three.js so it runs offline), `capture.py`, `shots/`.

Pooled VFX with no per-frame allocation:
- C4 beacon whose blink speeds up as the countdown nears 0
- 2-frame detonation flash light plus fireball sprite
- expanding additive ground shockwave ring
- instanced sparks and embers with gravity and drag
- soft smoke and dust plumes that grow on debris impacts
- scorch decal placement hook

## Events (window CustomEvents)
Inbound: `sf:charge-armed`, `sf:blast-detonate`, `sf:debris-impact`, `sf:structure-collapsed`
Outbound: `sf:camera-shake {trauma, position, source:'demolition', distance}`, where trauma = strength × (1 − d/R)². This plugs into `combat_hud/camera-feel.js` TraumaShake. Also `sf:scorch-placed {position, radius, id}`.

Verify: `node --check demolition-vfx.js`; open `demo.html`; `nice -n 15 python3 capture.py`.

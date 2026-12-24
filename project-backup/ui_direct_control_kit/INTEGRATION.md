# Starfall — Direct Control Tactical HUD Kit (v45) · Drop-in Guide

Faction-themed Battlefield-style visor for **Ground** and **Orbital Space** Direct Control (1st / 3rd person). Zero dependencies, no game-state reads, pointer-events:none (gameplay input passes through).

## 1. Files to copy into the game
| Kit file | Suggested game path |
|---|---|
| direct_control_hud.css | css/direct_control_hud.css |
| direct_control_hud.js | js/direct_control_hud.js |
| fonts/*.woff2 (optional) | skip — the kit declares "SF DC Rajdhani" / "SF DC Orbitron" with fallback to the game's own Rajdhani / Orbitron already loaded by css/hud.css. If you copy them, fix the url("fonts/…") paths in the CSS. |

## 2. Includes (index.html)
~~~html
<link rel="stylesheet" href="css/direct_control_hud.css">
<script src="js/direct_control_hud.js" defer></script>
~~~
Order vs Motion Designer's combat-hud.* does not matter.

## 3. sw.js cache entries
Add to SHELL and bump CACHE (e.g. starfall-v45):
~~~js
'./css/direct_control_hud.css', './js/direct_control_hud.js',
~~~
(Only if you ship the kit fonts: add those too — not needed, see above.)

## 4. JS API — window.StarfallDirectControlHUD
~~~js
const dc = StarfallDirectControlHUD;
dc.mount(document.body, { race:'mantis', domain:'ground', mode:'third', role:'demolition' }); // events:true by default
dc.setMode('aerial'|'third'|'first');
dc.setDomain('ground'|'space');
dc.setRace('avian'|'reptilian'|'nordic'|'mantis');   // also accepts 'BlueAvian', 'Mantis', …
dc.setRole('rifle'|'rocket'|'tank'|'demolition'|'hero'|'starfighter');
dc.updateState({ ...partial });   // merges
dc.triggerHit(false); dc.triggerHit(true);          // hitmarker / killmarker
dc.triggerDamageDirection(angleDeg);                 // 0 = ahead, 90 = right, 180 = behind, 270 = left
dc.setVisible(false); dc.listenEvents(false); dc.unmount();
~~~

### updateState fields (all optional)
unitName, unitTag, heading (deg), compassMarks:[{bearing, hostile?}], health, healthMax, shield, shieldMax, stance ('stand'|'crouch'|'prone'|'sprint'), thrust (0..1, space), statuses:[{id,label,icon,kind:'dmg'|'evo'|'buff'}], evolution ('EVO II'), weapon, weaponIcon, slots:['PRIMARY','SIDEARM'], activeSlot, ammo, ammoMax, ammoReserve, resource (0..1), resourceLabel ('HEAT'|'CAPACITOR'|'ENERGY'|'RELOAD'), overheat, c4:{charges,max,planted,ready,blastWarning}, abilities:[{id,key,name,icon,cooldown 0..1,remaining}], objective:{label,time (s or 'mm:ss'),urgent} | null, prompt:{key,text} | null, speed, altitude, targetRange, pitch, roll, lead:{x,y (px from centre),name,distance,locked,visible}, lock:{state:'none'|'locking'|'locked',progress}, afterburner (0..1), afterburnerActive, spread (px), suppression (0..1).

## 5. Shared window CustomEvents (same contract as Motion Designer, motion/PROJECT_PLAN_V2.md §3)
The HUD listens automatically after mount(); payload in event.detail. One-way: never cancels or re-dispatches.

| Event | HUD reaction |
|---|---|
| sf:direct-enter {unit, rank, race, mode:'ground'\|'space', view, weapon:{name,mag,magSize,reserve}, hp, maxHp, shield, role?} | shows HUD, sets race/domain/view, infers role from unit name (or role), sets vitals/weapon |
| sf:direct-exit | hides HUD |
| sf:direct-view {view} | view pill highlight |
| sf:direct-mode {mode:'ground'\|'space', view?} | ground/space layout |
| sf:weapon-fire | reticle bloom (decays) |
| sf:weapon-state {name, mag, magSize, reserve, reloading, heat} | ammo / heat bar / RELOADING blink |
| sf:weapon-reload | RELOADING blink |
| sf:aim-state {ads, move, stance} | ADS tightens reticle, movement spread, stance |
| sf:hit-confirm {kind:'hit'\|'crit'\|'kill', victim?, xp?} | white / gold / red marker, ELIMINATED tag |
| sf:damage-taken {angle, amount, hp?, shield?} | directional arc + vignette flash, vitals |
| sf:suppression {amount} or {level} | desaturated edge vignette, decays |
| sf:health-changed {hp, maxHp?, shield?} | vitals |
| sf:gadget-state {id:'c4'\|…, count, cooldown} | C4 charges / ability cooldown |
| sf:charge-armed {seconds, remaining, target, planted?} | planted++, [G] DETONATE ready, armed prompt |
| sf:blast-detonate | clears planted charges, detonation flash |
| sf:base-alert {text, kind, hold} | top-left alert chip |
| sf:heading {heading} | compass |
| sf:race-changed {race} | accents |
| sf:ship-state {shield, hull, throttle, boost, speed, altitude?, pitch?, roll?, capacitor?} | space vitals, thrust, telemetry, horizon |
| sf:target-lead {x, y, name?, distance?, locked?, visible?, offscreen?} | lead pip + dashed lead line, lock ring |
| sf:camera-shake | ignored (camera-only) |

Extra optional fields read if present: sf:direct-enter.role, sf:gadget-state.planted/max, sf:charge-armed.planted, sf:ship-state.altitude/pitch/roll/capacitor/boostCharge, sf:target-lead.lockProgress.

## 6. Keyboard hooks (Grok Bot owns input; the HUD only displays)
| Key | Call |
|---|---|
| 1 | dc.setMode('aerial') (or exit Direct Control + sf:direct-exit) |
| 2 / 3 | dc.setMode('third') / dc.setMode('first'), then dispatch sf:direct-view so other kits follow |
| G | detonate planted C4 → dispatch sf:blast-detonate |
| F | context action shown by prompt (plant C4 / extract) |
| Q E X | abilities (chips show cooldowns) |
| V / C | Motion Designer's return-to-command / view keys — no conflict |

## 7. Coexistence with Motion Designer's combat_hud/
- No collisions: our root is #sf-dc-hud, all classes are sf-dc-* (SVG internals sf-dc-s-*), keyframes sfDc*, global StarfallDirectControlHUD (theirs: .sf-chud, SFCombatHUD, SFCameraFeel). Verified with both loaded: 0 duplicate IDs, 0 shared classes.
- Both kits listen to the same sf:* events, so one dispatch drives both. But showing both draws two reticles, compasses and vitals panels. Pick one chrome:
  - ours only: don't mount SFCombatHUD (camera-feel.js can still run);
  - theirs only: dc.listenEvents(false) and never mount, or dc.setVisible(false);
  - layered: hide one kit's duplicate regions with CSS (both roots are pointer-events:none).
- Both use z-index:40; if layered, give one z-index:41.

## 8. Preview
preview_direct_control.html — toggles for domain, view, role, race, FX. URL params: ?domain=space&mode=first&role=starfighter&race=reptilian&panel=0&freeze=1&fx=hit,kill,dmg&obj=0.
capture.py renders the screenshots + overlap/contrast checks; test_events.py exercises the event bridge.

# Starfall v47+ Living Faction Sandbox Motion Overlay Kit

Files: `sandbox-overlays.css`, `sandbox-overlays.js` (no dependencies, exposes `window.SFSandboxOverlays`), `demo.html`, `capture.py`, `shots/`.

```html
<link rel="stylesheet" href="sandbox-overlays.css">
<script src="sandbox-overlays.js"></script>
<script>const sb = SFSandboxOverlays.mount({ race: 'avian' /*, autoLockin: false */ });</script>
```

## Overlays
1. **Era-Up Advancement Banner**: full-width cinematic ribbon, race accent, unlock chips, era pips. Skipped when `isLocal === false` (spec §1.7: other players only get a ticker).
2. **Fringe Science "Permanent Sacrifice" Modal**: spec column headings "YOU WILL LOSE FOREVER" / "YOU WILL GAIN", warning chevrons, cost row, **HOLD TO SACRIFICE** that needs a **2.0 s** hold (pointer or Enter/Space). Releasing early snaps back to 0%. A single click never confirms. Cancel is the default focus, and Esc cancels. When the hold completes, the ~3.2 s lock-in sequence plays.
   - `sf:fringe-confirm-open` carries only `{nodeId, race}`, so the modal fills in the title, lost/gained copy and cost from a built-in table of all 12 nodes in `starfall_v47_data_schema.json` (`fringeScience.nodes`). You can override it with `opts.fringeNodes` or `window.SF_V47_FRINGE_NODES`. Explicit `lost/gained`, schema-shaped `sacrifices[{what,detail}]/grants[{name}]`, and `cost{credits, starfall_ore}` are also accepted.
3. **Alien Evolution Banner & Flash**: bio-mutation edge flash plus veins, and a compact badge showing the tier name (Tier 2 Battle-Hardened at 60 DNA, Tier 3 Apex Evolved at 180 DNA), the unit and its traits. Uses the schema's per-race, per-tier evolution accent colours. Skipped when `isLocal === false`.
4. **Raid & Extract HUD + Summary**: top-right beacon panel with a **30 s** countdown (`duration` defaults to 30), progress bar, LOOT LOADED n/m manifest, and last-5-s pulse. A bottom-left dropship chip shows INTERCEPT INBOUND. Ends with the "EXTRACTION COMPLETE — LOOT SECURED" summary, or "EXTRACTION FAILED · <reason> / LOOT DROPPED" on `sf:extraction-failed`. VIPs are tagged "Released at match end" (schema: VIPs are not persistent).

## Event contract (canonical names = Game Designer Bot v47 spec §6)
Inbound (engine → Motion), listened on `window`:

| Spec # | Event | detail | Overlay |
|---|---|---|---|
| 2 | `sf:era-advance` (alias `sf:era-up`) | `{team, era, eraName, legacyName, race, isLocal}` (+ optional `unlocks`) | Era banner |
| 18 | `sf:fringe-confirm-open` (alias `sf:fringe-confirm`) | `{nodeId, race}` | Open modal |
| 19 | `sf:fringe-hold-progress` | `{nodeId, progress 0..1}` | Drives the radial fill when the engine owns the hold (ignored while the player holds the overlay's own button, and ignored for the overlay's own echoes) |
| 20 | `sf:fringe-cancel` | `{nodeId}` (+ optional `reason`, `close`) | Snap-back to 0%. Closes the modal if `reason` is not `'released'` or `close:true` |
| 21 | `sf:fringe-lockin` | `{team, race, nodeId, sacrifices[], grants[]}` | Lock-in sequence |
| 22 | `sf:evolution-tier` (alias `sf:unit-evolved`) | `{unitId, team, race, fromTier, toTier, pos, isLocal}` (+ optional `unitName`, `unitType`, `traits`) | Evolution flash + badge |
| 11 | `sf:extraction-start` (alias `sf:extract-start`) | `{beaconId, team, pos, duration:30, loot[], view}` | Show extraction HUD. `view:'defender'` gives the hostile styling |
| 12 | `sf:extraction-tick` (alias `sf:extract-update`) | `{beaconId, remaining, loaded}` | Timer/loaded. `loaded` may be a count or an array of loot ids |
| 13 | `sf:extraction-success` (alias `sf:extract-complete`) | `{beaconId, team, loot[]}` | Loot Secured summary |
| 14 | `sf:extraction-failed` | `{beaconId, team, loot[], reason:'carrier_killed'\|'dropship_destroyed'\|'expired', dropPos}` | Failed summary |
| — | `sf:race-changed` | `{race}` | Accent swap |

Outbound (overlay → engine):
- `sf:fringe-hold-start {nodeId}`, `sf:fringe-hold-progress {nodeId, progress}` (every frame while the overlay's own button is held)
- `sf:fringe-commit-request {nodeId}`: fired when the 2.0 s hold completes
- `sf:fringe-cancel {nodeId, reason:'released'|'escape'|'cancel'}`
- `sf:extract-summary-close {beaconId}`

Engine-authoritative lock-in: mount with `{ autoLockin: false }`. The overlay then waits for `sf:fringe-lockin` after the hold completes, and plays the sequence locally if none arrives within 1.5 s. The default (`autoLockin` true) plays it immediately, which suits demos.

## Demo / verify
- `demo.html`: keys 1–5 trigger the overlays, R cycles the race. `?shot=era|fringe|evo|extract` freezes a deterministic frame.
- `nice -n 15 python3 capture.py` captures the four 1366×768 shots and runs a live hold interaction test.

# Starfall Ages Mode — Event Hooks

`game.events` is a lightweight event bus (`js/events.js`) exposed on the global `game` instance so Motion Designer (VFX, scaffolding, camera sweeps, era swaps) and Sound Board Specialist (chopping, quarrying, hammering, age-up stings) can subscribe without coupling to simulation internals.

## API

```js
const off = game.events.on('gather:tick', (payload) => { ... });
game.events.once('ageup:end', (payload) => { ... });
game.events.off('gather:tick', handler);
game.events.on('*', (payload, eventName) => { ... }); // wildcard listener
// Ring buffer of the last 128 emitted events for debugging/QA:
game.events.history;
```

All `position` objects are plain `{ x, y, z }` world coordinates. `age` is the team's current era index (`0`=Stone, `1`=Bronze, `2`=Iron, `3`=Industrial, `4`=Space in Ages mode; `0..3` in Quick Battle).

---

## Events

### Construction
- **`construction:start`** — Fired when a building begins construction.
  `{ entity, type, position, team, age, duration }`
- **`construction:progress`** — Fired periodically (every ~10% progress step) while a building is under construction.
  `{ entity, type, position, team, age, progress }` (`progress` in `0..1`)
- **`construction:finish`** — Fired when a building completes construction.
  `{ entity, type, position, team, age }`

### Resource Gathering
- **`gather:tick`** — Fired on each worker gather tick (~0.6 s cadence while actively working a node).
  `{ entity, position, team, age, resource, action, amount, node }`
  - `resource`: `'wood' | 'stone' | 'ore' | 'food'`
  - `action`: `'chop' | 'quarry' | 'mine' | 'farm'`
  - `amount`: numeric resource delta gathered this tick
  - `node`: the resource node object (tree, stone outcrop, ore crystal, bush, or farm)
- Convenience per-action events are also emitted with the exact same payload:
  - `gather:chop` (wood)
  - `gather:quarry` (stone)
  - `gather:mine` (ore)
  - `gather:farm` (food — forage bush or farm)

### Tree Depletion
- **`tree:depleted`** — Fired when a choppable tree reaches 0 wood and turns into a stump.
  `{ entity, node, position, team, age }`

### Age-Up Sequence
- **`ageup:start`** — Fired when Town Center begins researching the next age (or landmark starts in Quick Battle).
  `{ entity, position, team, age, fromAge, toAge, eraName, duration }`
- **`ageup:swap`** — Fired at the moment the new age takes effect, right as stats/visuals swap to the new era.
  `{ entity, position, team, age, fromAge, toAge, eraName }`
- **`ageup:end`** — Fired immediately after the age transition finishes updating team defs, units, and HUD.
  `{ entity, position, team, age, fromAge, toAge, eraName }`

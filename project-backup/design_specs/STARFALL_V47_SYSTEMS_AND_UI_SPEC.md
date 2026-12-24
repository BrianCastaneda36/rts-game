# Starfall — v47+ Game Design, Data Schema & UI Spec Pack

**Owner of spec:** Game Designer Bot (Systems & UI) · **For:** Grok Bot (engine), Motion Designer (motion), Sound Board Specialist (audio), Game Tester Bot (QA)
**Target:** v47 "Living Faction Sandbox" and later · **Deadline:** Fri Dec 25, 2026, 8:00 AM EST
**Companion data:** \`/workspace/design_specs/starfall_v47_data_schema.json\` (machine-readable mirror of every number in this document; if the two ever disagree, the JSON wins for values and this doc wins for behaviour).

---

## 0. Ground truth: how this spec plugs into the current build (v41 working tree, read-only inspection)

Everything below reuses the existing IDs and hooks so nothing in v41–v46 has to be renamed.

| Existing thing | Where | How v47 uses it |
|---|---|---|
| Race keys \`BlueAvian\`, \`Reptilian\`, \`Nordic\`, \`Mantis\` | \`js/races.js\` \`RACE_KEYS\` | Used verbatim as keys in every per-race table. |
| Currency = **credits** (\`team.credits\`, shown in \`#credits\`) | \`js/game.js\` | Stays the main currency. v47 adds two secondary resources: **Biomass** (food) and **Starfall Ore** (rare). |
| Ore fields (\`game.ore\`, \`ORE_REGROW\`), Harvester \`cap: 300\` | \`js/game.js\` | Starfall meteor ore uses the same ore-crystal entity with \`kind: 'starfall'\`. |
| Ages \`AGES[0..3]\` = Planetfall → Colony → Interstellar → Galactic Dominion, \`team.age\` 0–3, \`ageUp(t, fromNet, target)\` | \`js/defs.js\`, \`js/game.js\` | **Era index = existing \`team.age\`.** v47 only changes the display names and adds extra advance requirements. No new age counter, no save/MP break. |
| Landmarks \`lm_colony\` (1500), \`lm_interstellar\` (3000), \`lm_dominion\` (5000), \`LANDMARKS\`, \`BUILD[x].landmark\` | \`js/defs.js\` | Stay the era-advance buildings; their display names change per era theme (IDs unchanged). |
| Age HUD \`#ageBox\`, \`#ageName\`, \`#ageProg\`, \`#ageHint\`, \`#ageBtns\` | \`index.html\`, \`js/ui.js\` \`onAge()\` | Becomes the **Era Advance tracker** (§1.5). |
| \`HudMotion.ageBanner(text, raceAccent, {sub})\` | \`js/hud-motion.js\` | Reused for Era Advance; Motion Designer adds sibling banner functions with the same signature style. |
| Audio \`ageup\` (\`UI_Alert_AgeUp_01\`), \`enemyage\`, \`age_slam\`, \`age_wipe\` | \`js/audio.js\`, \`js/ui.js\` | Era 1→3 advance keeps these; new eras reuse them as a base layer. |
| Vault \`vault\` (cost 600, max 2, \`VAULT_CUT = 0.6\`) | \`js/defs.js\`, \`js/races.js\` | Becomes the **Protected Core Stash** (§3.1). Not raidable for loot. |
| Nordic raid perk \`raid()\` (15% bank cap per raid, 60 s cooldown, vaults cut it) | \`js/game.js\`, \`js/races.js\` | Unchanged; **Pillage** (§2.4) is a separate, building-targeted action open to all races, and it respects the same vault cut. |
| Disasters \`DISASTERS = ['earthquake','storm','flood','meteor']\`, host-authoritative, MP replays from \`netEvents\` | \`js/disasters.js\` | Galaxy events (§5) use the same authority + \`netEvents\` pattern. The existing \`meteor\` disaster stays; the Starfall meteor drop is a new, non-damaging type \`starfall_drop\`. |
| Net: host-authoritative, snapshots ~10 Hz, \`net.TYPES\` list of entity type strings | \`js/net.js\` | Every new building/unit ID in this spec must be appended to \`net.TYPES\`. New team fields go in the snapshot \`teams\` tuple as extra trailing entries. |
| Profile \`irondom.profile.v1\`, \`UPGRADES\`, \`modsFrom()\` | \`js/profile.js\` | Persistent loot (extracted assets, hostages kept after a match) is stored in a new key \`starfall.vault.v1\` so the old profile is never migrated destructively. |
| Team colours \`TEAM_COLORS/TEAM_CSS\` | \`js/defs.js\` | All new markers (convoys, beacons, loot) use team colour for ownership and the fixed semantic colours in §7 for state. |
| Planned hooks \`data-race\`, \`data-age\`, \`data-low-power\`, \`sf:build\`, \`sf:select\`, \`sf:direct-control\` | \`qa/STARFALL_MASTER_PLAN.md\` | v47 adds \`data-era\`, \`data-evo-tier\`, \`data-diplo\`, \`data-extraction\` and the \`sf:*\` events in §6. |

**Conventions used everywhere**
- Times are seconds of match time (\`game.time\`). Costs are credits unless a resource is named.
- "Aerial" = overhead RTS camera; "3P" = third-person Direct Control; "1P" = first-person visor/cockpit. All three views read the same simulation state.
- New DOM events are dispatched on \`window\` as \`new CustomEvent('sf:<name>', { detail })\`. Motion and audio subscribe; the engine never calls them directly. This keeps the three layers decoupled.
- Distances are world units (map is ~200 units across, coordinates −100..100 as in \`disasters.js\`).

---

## 1. Generational Eras (Age of Empires style)

### 1.1 Era table

| Era index (\`team.age\`) | Era name (display) | Legacy name (kept as subtitle) | Landmark that advances into it (ID unchanged) | Landmark display name |
|---|---|---|---|---|
| 0 | **Stone / Primal Age** | Planetfall | — (start) | — |
| 1 | **Bronze / Iron Age** | Colony | \`lm_colony\` | Bronze Forge Beacon |
| 2 | **Industrial Age** | Interstellar | \`lm_interstellar\` | Industrial Foundry Spire |
| 3 | **Orbital / Galactic Age** | Galactic Dominion | \`lm_dominion\` | Orbital Ascension Citadel |

Subtitle rule: \`#ageName\` shows the new era name; the legacy name appears only in the era tooltip ("formerly Colony Age") for one release so returning players aren't lost.

### 1.2 Era stat bonuses
Keep the existing cumulative \`AGES\` multipliers exactly as they are (they are already balanced):

| Era | hp | dmg | range | harvest | tankTierCap |
|---|---|---|---|---|---|
| 0 | 1.00 | 1.00 | 1.00 | 1.00 | 0 |
| 1 | 1.05 | 1.05 | 1.00 | 1.10 | 0 |
| 2 | 1.12 | 1.10 | 1.00 | 1.20 | 1 |
| 3 | 1.20 | 1.20 | 1.10 | 1.30 | 2 |

### 1.3 Advance requirements (all must be true before the landmark can be placed)

The landmark keeps its current credit cost and build time. v47 adds gates that are checked in \`reqWhy()\` and shown as a checklist in the tracker.

| Advance | Landmark cost / time | Resource gate | Key buildings gate | Generation / population gate | Research gate |
|---|---|---|---|---|---|
| 0 → 1 Primal → Bronze/Iron | 1500 cr · 25 s (existing) | 300 Biomass in stock (spent on completion) | Refinery (existing \`req\`) + **1 Bio-Farm** completed | Population ≥ 12 · Generation 2 reached | — |
| 1 → 2 Bronze/Iron → Industrial | 3000 cr · 35 s (existing) | 800 Biomass + 150 Starfall Ore (spent on completion) | War Factory (existing \`req\`) + **Trade Post** + **Science Lab** | Population ≥ 24 · Generation 3 reached | 2 Standard Science nodes researched |
| 2 → 3 Industrial → Orbital/Galactic | 5000 cr · 45 s (existing) | 1500 Biomass + 400 Starfall Ore (spent on completion) | **Starport** + **Shield Dome Generator** + Science Lab | Population ≥ 40 · Generation 4 reached | 5 Standard Science nodes researched |

Rules:
- Gates are checked at placement time **and** again when construction completes. If a gate is lost mid-construction (e.g., the Bio-Farm is destroyed), construction pauses at 99% and the tracker shows the missing item; it never refunds or cancels.
- Resources are deducted when construction **completes**, not when it starts, so a raid on your stockpile can't strand a half-paid landmark.
- Starfall Ore gate: if no Starfall meteor has dropped by the time the player reaches the era (possible in short matches), the ore gate can be bought from the **Black Market** at 4 credits per ore (§2.5). This prevents a hard lock.
- Destroying an opponent's landmark under construction cancels their advance (existing behaviour). Destroying a completed landmark does **not** revert the era.
- Debug: \`?debug=1\` Shift+A instant age-up keeps working and bypasses all gates (single player only, as today).

**Population and Generation definitions** (§2.1 has the loop):
- **Population** = living units owned + civilians housed (civilians are a counter, not entities).
- **Generation** = a colony-wide counter that ticks when cumulative Biomass consumed by population growth crosses a threshold: Gen 1 at start, Gen 2 at 600 lifetime Biomass consumed, Gen 3 at 2,000, Gen 4 at 5,000. Generation never goes down.

### 1.4 What unlocks per era

| Era | Buildings unlocked | Units unlocked | Systems unlocked |
|---|---|---|---|
| 0 Primal | cy, power, refinery, barracks, **Bio-Farm**, turret/walls (after barracks) | rifle, shifter, berserker, swarmling, harvester | Pillage, Battlefield Salvage |
| 1 Bronze/Iron | factory, vault, refinery-tier, **Trade Post**, **Science Lab**, **Detention Brig** | rocket, orb | Standard Science tier 1, Diplomacy panel, Trade Convoys, Vault Burglary |
| 2 Industrial | **Starport**, **Shield Dome Generator**, **Trophy Armory**, **Black Market Relay** | tank Mk II, queen, **Demolition** (v46), **Raider/Infiltrator**, starfighter (basic) | Standard Science tier 2, Fringe Science, Power-Grid Sabotage, Ransom, Hero Commander recruitment |
| 3 Orbital/Galactic | wonder (Galactic Wonder, hold 7:00 to win) | tank Mk III, capital ship, orbital drop-pod call-in | Standard Science tier 3, Fringe Science tier 2 nodes, Orbital Drop-Pods, Evolution Tier 3 cap lifted |

Existing \`BUILD[x].age\` / \`UNIT[x].age\` gates stay: factory and rocket/orb are era 1, queen era 2, wonder era 3.

### 1.5 Visual upgrade per era (units and buildings)

Each building/unit gets an era skin. Implementation: era skins are material/attachment swaps on the same GLB where possible (emissive colour, trim mesh toggled by era), full mesh swap only where the silhouette changes. Set \`document.body.dataset.era = team.age\` for the local player and \`mesh.userData.era\` per entity.

| Era | Buildings | Infantry | Vehicles / air | Palette / emissive accent shift |
|---|---|---|---|---|
| 0 Primal | Hide, bone, lashed crystal and stone; open fires | Bone/hide armour, spears-to-rifles hybrid (existing rifle model with primitive trim) | None (no factory) | Warm ochre accents, low emissive (0.2) |
| 1 Bronze/Iron | Bronze/iron plating, rivets, braziers, banners | Bronze helms, iron plate, round shields | Wheeled iron war machines (tank Mk I with riveted plates) | Bronze/copper accent, emissive 0.35 |
| 2 Industrial | Steel frames, smokestacks, pipes, electric lamps | Powered plate, gas-mask visors | Tracked armour, early aircraft (Orb Glider gets metal cowlings) | Steel grey + electric amber, emissive 0.6, smoke FX |
| 3 Orbital/Galactic | Alloy and energy architecture, hovering parts, light bridges | Energy-shielded exo-suits | Hover armour, starfighters, drop-pod bays | Faction signature emissive at full (1.0), holographic trims |

Era transition visual: on advance, owned buildings play a 1.2 s "rebuild shimmer" (faction-accent sweep from base to roof) staggered by distance from the landmark (0.04 s per world unit), then swap skin. Units swap on their next idle frame so attacks don't pop mid-animation.

### 1.6 Era Advance HUD tracker

Anchor: existing \`#ageBox\` (top bar). Structure:

\`\`\`
#ageBox[data-era="0..3"]
 ├─ #ageName          "BRONZE / IRON AGE"  (era icon left)
 ├─ #eraTracker       NEW: 4 pips ●●○○ + 3 requirement chips
 │    ├─ .era-req[data-req="resources"]   "Biomass 212/300"
 │    ├─ .era-req[data-req="buildings"]   "Bio-Farm ✓"
 │    └─ .era-req[data-req="generation"]  "Gen 2 ✓ · Pop 14/12"
 ├─ #ageBtns          next landmark button (existing)
 ├─ #ageProg          landmark build % (existing)
 └─ #ageHint          "2/4 · build Bronze Forge Beacon to reach Industrial Age"
\`\`\`

- Chip states: \`data-state="met"\` (green check), \`"unmet"\` (neutral), \`"lost"\` (amber, was met and got destroyed).
- Clicking \`#ageBox\` opens the **Era Ledger** side panel (\`#eraLedger\`): full requirement list, unlocks preview for the next era, and the landmark button.
- Landmark button disabled state shows the first unmet requirement as its tooltip (via existing \`reqWhy()\` string, e.g. "Requires 1 Bio-Farm").
- 1366×768: chips collapse to icons with counts; full text in tooltip. Minimum 13 px labels (v37 rule).

### 1.7 Era Advance banner hook
- Event \`sf:era-advance\` \`detail: { team, era, eraName, legacyName, race, isLocal }\`.
- Local player: Motion Designer calls \`HudMotion.ageBanner(eraName.toUpperCase() + ' AGE', raceAccent, { sub: unlockSummary })\` (existing), plus the era skin shimmer (§1.5). Single player still plays the legacy age cutscene clip if present; the banner shows after the clip.
- Other players: small ticker in \`#alerts\`: "{name} has advanced to the {era} Age" (existing behaviour), no full banner.
- Audio: keep \`ageup\` / \`age_slam\` / \`age_wipe\`; Sound Board adds an era-flavoured sting layer per era (\`era_sting_1..3\`).

---

## 2. Living Faction Sandbox

### 2.1 Bio-Farms and the food / population loop

**New building \`biofarm\`** — Bio-Farm. Cost 250 cr · HP 500 · power −10 · build 8 s · \`req: 'power'\` · max 6 per team · radius 2.5.

| Field | Value |
|---|---|
| Biomass output | 6 Biomass/s while powered; 3/s at low power |
| Era bonus | ×1.15 in era 2, ×1.30 in era 3 |
| Race flavour | BlueAvian **Sky Gardens** (floating terraces) · Reptilian **Spawning Pools** · Nordic **Star-Barley Fields** · Mantis **Brood Nurseries** |
| Pillage value | 40% of the Biomass produced in the last 60 s, dropped as a salvage crate (see §2.4) |

**Loop**
1. Bio-Farms add Biomass to \`team.biomass\` (cap 5,000).
2. Population grows while \`biomass > 0\`: growth = 0.25 pop/s per 10 population housed, capped by housing.
3. Growth consumes Biomass: 1.0 Biomass per population-point grown, plus upkeep of 0.05 Biomass/s per population.
4. **Housing** (population cap) = 10 (Construction Yard) + 8 per Bio-Farm + 5 per era.
5. Each military unit takes population slots: infantry 1, vehicles 2, air 2, harvester 1, Hive Queen 4, Hero Commander 3. Units cannot be queued when slots are full ("Not enough housing: build Bio-Farms").
6. **Starvation** (\`biomass == 0\` for > 10 s): population growth stops, unit production speed −25%, and the top bar shows a Biomass warning. No unit death from starvation (keeps matches recoverable).
7. Civilians are a counter shown in the panel; they are not selectable entities (keeps unit counts and pathfinding cheap).

**Top bar additions** (inside \`#res\`, after \`#power\`): \`#biomass\` "🌾 312 (+6/s)" and \`#population\` "👥 18/26". Starfall Ore appears only after the first ore is collected: \`#starOre\` "☄ 40".

### 2.2 Diplomacy & Trade panel

Open with **\`F4\`** or the top-bar button \`#btnDiplomacy\` (icon: two clasped hands). Panel root \`#diploPanel\`, 720×520 at 1920, 92vw at 1366, modal-less (game keeps running).

Layout: left column = faction list (one row per other team: race emblem, team colour tab, current stance chip, relation score). Right = selected faction detail: stance, active treaties, trade route status, action buttons, message log.

**Relation score** −100..+100 per pair, starts at 0.

| Stance (\`data-diplo\`) | How entered | Effects | Relation range |
|---|---|---|---|
| \`alliance\` | Both accept Alliance proposal | Shared vision around each other's bases (radius 30), convoys immune to partner, can garrison partner buildings, +10% convoy income | ≥ +60 |
| \`trade_pact\` | Both accept Trade Pact | Trade route opens; convoys run; +8% income both sides | ≥ +20 |
| \`non_aggression\` | Both accept NAP, 5:00 timer | Neither may attack the other; breaking it = −40 relation and "Oathbreaker" tag for 3:00 (Black Market prices +25%) | any |
| \`cold_war\` | **Default** at match start | No treaties; attacks allowed without penalty; trade only via Black Market | −19..+19 |
| \`total_war\` | Declared by either side, or auto when a VIP is abducted or a vault is burgled | +10% damage against that faction for both, no treaties possible for 3:00, convoys between them cancelled | ≤ −20 or declared |
| \`tribute\` | One side offers/pays Tribute or Bribe | Tribute = paying a stronger rival for peace (acts as NAP for 4:00). Bribe = paying a third faction to attack or break a pact with a rival | n/a (modifier on top of stance) |

State transitions are proposals: proposer sends → receiver gets a toast with **Accept / Reject / Counter** (30 s expiry). AI acceptance logic (for \`ai/commander.js\`): accept Trade Pact if relation ≥ 0 and own army value ≤ 1.3× proposer's; accept Alliance if relation ≥ 50; accept Tribute if offered ≥ 500 cr and own army is stronger; reject otherwise.

Tribute/Bribe amounts: Tribute 500–3000 cr (slider). Bribe 800 cr minimum; bribed AI attacks the target within 60 s with its next wave.

**Trade Convoys**
- Requires both sides to own a completed **Trade Post** (\`tradepost\`, 500 cr, HP 800, era 1).
- A convoy (\`convoy\` unit, unarmed, HP 600, speed 3.2, cargo capacity 400) departs every 45 s from the owner's Trade Post and travels to the partner's Trade Post along the pathfinding grid.
- On arrival each side receives **150 cr + 40 Biomass**, plus +10% per era above 1. Alliance adds +10%.
- Convoys are visible on the minimap as a diamond in team colour with a cargo pip.
- **Escort:** select units → right-click convoy = escort (follow within 8 units). Escorted convoys gain +15% speed.
- **Raid:** destroying an enemy convoy drops a **cargo crate** holding 70% of its cargo; any team can collect it with a harvester or infantry (3 s channel). Raiding a convoy of a Trade Pact / Alliance partner breaks the treaty and sets Total War.
- Convoy destroyed → owner alert "Trade convoy lost" + minimap ping at the wreck.
- Nordic perk interaction: Nordic hits on convoys plunder like refinery hits (existing \`raid()\` path), capped the same way.


### 2.4 Dirty warfare

| Action | Who | Target | How | Reward | Risk / counter |
|---|---|---|---|---|---|
| **Pillage** | Any combat unit; Nordic gets 1.5× | Enemy Bio-Farm, Trade Post, Refinery | Select unit → command card **Pillage** (\`G\`) → right-click target. Unit channels 6 s while adjacent; target takes no damage but is "pillaged" | Bio-Farm: Biomass crate (§2.1). Trade Post: 200 cr. Refinery: uses existing plunder rules | Target disabled (no output) for 45 s. Owner gets alert + ping. Vaults cut credit pillage by \`VAULT_CUT\` per vault |
| **Vault Burglary** | **Infiltrator** (\`infiltrator\`, era 2, 400 cr, HP 110, speed 4.2, from barracks) or Direct-Control infantry | Enemy **Raidable Vault** or **Hangar** (§3.1) | Approach within 2 units → hold **Breach** 8 s (progress ring). In 3P/1P: interact key \`E\` | Opens the vault for Raid & Extract (§3) | Detected if within 12 units of an enemy turret/unit with line of sight (detection meter). Caught = alarm, vault locks 60 s |
| **Power-Grid Sabotage** | Infiltrator or Demolition (v46) | Enemy Power Plant | Plant **Saboteur Charge** (not C4; disables, doesn't destroy), 5 s plant, 3 s fuse | Target Power Plant offline 40 s → owner's power drops → turrets/Shield Dome offline if power goes negative | Charge visible as blinking device; owner can defuse (infantry adjacent 4 s) |
| **Shield-Dome Sabotage** | Same | Enemy Shield Dome Generator | Same charge | Dome collapses for 60 s; dome cannot recharge during that time | Same defuse; dome generator has 900 HP if attacked directly instead |
| **Battlefield Salvage** | Harvester, infantry, or any unit in 3P/1P | Wrecks (destroyed vehicles/buildings), meteor fragments, convoy crates, dropped loot | Move onto wreck → 3 s channel (automatic for harvesters) | 15–30% of the wreck's build cost in credits; meteor fragments give Starfall Ore; wrecks despawn after 90 s | Exposed while channelling |
| **Black Market** | Any team | Neutral Black Market (map structure, 1–2 per map, centre-ish) | Build **Black Market Relay** (era 2, 700 cr) OR send a unit to the market (within 6 units) to open \`#blackMarketPanel\` | See below | Market is neutral: units of any team can use it; attacking it closes it to the attacker for 3:00 |

**Neutral Black Market stock** (restocks every 120 s; prices in credits, some require Starfall Ore):

| Item | Price | Effect |
|---|---|---|
| Smuggled Weapons Cache | 600 cr | +10% damage for 3:00 |
| Starfall Ore Bundle (50) | 200 cr (4 cr/ore) | Era gate fallback (§1.3), Fringe Science fuel |
| Mercenary Squad: 4 Riflemen | 500 cr | Spawn at your rally; mercenaries desert after 4:00 |
| Mercenary Ace Pilot (starfighter) | 900 cr + 50 ore | Era 2+, stays 5:00 |
| Shield Cell | 450 cr | Instantly restore one Shield Dome to full |
| Forged Transit Codes | 700 cr | Your next Vault Burglary breach is 50% faster and silent |
| Hostage Intel | 350 cr | Reveals which Detention Brig holds your VIP for 60 s |

### 2.5 New buildings summary (IDs to append to \`net.TYPES\`)

| ID | Name | Era | Cost | HP | Power | Notes |
|---|---|---|---|---|---|---|
| \`biofarm\` | Bio-Farm | 0 | 250 | 500 | −10 | max 6 |
| \`tradepost\` | Trade Post | 1 | 500 | 800 | −15 | max 2 |
| \`sciencelab\` | Science Lab | 1 | 800 | 1000 | −30 | opens Science panel |
| \`brig\` | Detention Brig | 1 | 600 | 1400 | −15 | max 1; holds up to 3 VIPs |
| \`starport\` | Starport | 2 | 1200 | 1200 | −40 | starfighters, drop-pods, extraction pad |
| \`shielddome\` | Shield Dome Generator | 2 | 900 | 900 | −60 | dome radius 22, 2500 shield HP, regen 40/s after 8 s |
| \`armory\` | Trophy Armory | 2 | 700 | 1200 | −10 | max 1; displays stolen assets |
| \`bmrelay\` | Black Market Relay | 2 | 700 | 600 | −10 | remote Black Market access |
| \`raidvault\` | Raidable Vault | 1 | 500 | 1500 | −10 | max 1; holds stealable assets |
| \`hangar\` | Hangar | 2 | 800 | 1300 | −20 | max 1; holds stealable ships |

New units: \`convoy\`, \`infiltrator\`, \`hero\`, \`starfighter\`, \`dropship\` (extraction), plus VIP entities \`vip_king\`, \`vip_princess\` (non-combat, HP 300, speed 2.6, spawn beside the Construction Yard at match start).

---

## 3. High-Stakes Raid & Extract + VIP Hostages

### 3.1 What is stealable vs. protected

Each team has two storage classes.

**Protected Core Stash** = the existing \`vault\` building (max 2) plus the Construction Yard's reserve.
- Holds a protected share of credits: **40% of banked credits + 10% per Vault** (max 60%). Protected credits cannot be stolen by Pillage, Nordic raids, burglary, or extraction.
- Guarantees rebuild: after losing everything stealable, a player always keeps the protected share, the Construction Yard (or its rebuild cost refunded to the stash if destroyed: 0, since CY is free), and all Standard Science already researched.
- Cannot be breached for loot. Destroying a Vault only removes its protection share.

**Raidable storage** = \`raidvault\` (Raidable Vault) and \`hangar\` (Hangar), plus the Detention Brig for re-stolen hostages.

| Loot category (\`lootCategory\`) | Stored in | Carry form | Persistent? |
|---|---|---|---|
| \`custom_ship\` | Hangar | Towed by carrier / loaded into dropship (carrier −30% speed) | Yes, if extracted |
| \`avatar\` (cosmetic suit/skin) | Raidable Vault | Carried item (carrier −10% speed) | Yes |
| \`gun\` | Raidable Vault / Trophy Armory | Carried item | Yes |
| \`armor\` | Raidable Vault / Trophy Armory | Carried item | Yes |
| \`tech_core\` | Raidable Vault | Carried item; also grants +1 free Standard Science tier progress to the extractor | Yes |
| \`vip\` (King, Princess, Hero Commander) | Beside CY / on battlefield / Detention Brig if already captured | **Escorted** (VIP follows carrier) or **carried** (3P/1P: carrier holds VIP, −40% speed, cannot fire heavy weapons) | Until match end (hostages are released at end screen) |
| \`credits_cache\` | Raidable Vault | Carried crate; up to the unprotected share | No (match only) |

Source of stealable assets: at match start each team gets a starting "collection" (1 avatar, 1 gun, 1 armor, 1 ship if era ≥ 2 reachable later, 1 tech core) — placeholders until paid Meshy assets arrive; they render as faction-coloured crates with category icons. Assets extracted by a player are added to their persistent collection \`starfall.vault.v1\` at match end **only if still held in their Trophy Armory when the match ends**. Single player: persistent. Multiplayer: persistent only in unranked/custom matches (ranked persistence is a later decision; default off).

### 3.2 Live Extraction loop

States of a raid: \`idle → breached → carrying → beacon_active → extracted | intercepted | aborted\`.

1. **Breach.** Infiltrator/infantry breaches the Raidable Vault/Hangar/Brig (§2.4, 8 s). Breach opens the storage for **90 s**; contents glow and become selectable. Owner alert: "Vault breached!" + minimap ping + alarm.
2. **Grab / Abduct.** Aerial: right-click a loot item with a unit selected = pick up (1.5 s). 3P/1P: look at item, hold \`E\` 1.5 s. A unit carries **one** item (VIPs count as one). Carrier gets a floating loot icon above it in all views.
3. **Call Extraction.** Carrier (or owner in Aerial) triggers **Call Extraction** (\`X\` or command card). Requires era ≥ 2 **Starport** or a paid **Black Market extraction** (600 cr, dropship arrives from map edge).
4. **Extraction Beacon.** A beacon lands at the chosen point (default: nearest open ground ≥ 15 units from enemy buildings, within 40 units of the carrier). Dropship arrives after **8 s** and the **extraction countdown is 30 s** from touchdown. The carrier must bring the loot inside the 6-unit beacon radius and stay 3 s to load it.
5. **Countdown visibility (both sides, all views):**
   - Aerial: vertical light column on the beacon (attacker colour), ground ring radius 6, world-space timer label "EXTRACT 0:23", minimap pulsing ring, top-centre banner \`#extractBanner\` "EXTRACTION IN 0:23 — {loot}".
   - 3P: same world column + HUD top-centre timer + off-screen arrow to beacon.
   - 1P: visor objective marker with distance + timer bar at top of visor; edge vignette pulse in last 5 s.
   - Defender sees the same markers in hostile colour styling with text "ENEMY EXTRACTION 0:23".
6. **Extracted.** Countdown ends with the loot loaded → dropship departs (4 s) → loot transfers permanently to the attacker's Trophy Armory (items) or Detention Brig (VIPs). Persistent flag set for match-end save.
7. **Intercepted.** If the carrier is killed, or the loaded dropship is destroyed before departure, the loot **drops on the field** as a glowing crate (or the VIP is freed, stunned 3 s). Anyone can pick it up: the owner returns it to storage by carrying it into their own base radius (15 units of CY); a third party can steal it. Dropped loot despawns back to the owner after 120 s.
8. **Aborted.** Attacker cancels, or beacon timer expires with nothing loaded (45 s max beacon lifetime) → dropship leaves empty.

Limits: max 2 active extraction beacons per team; beacon cannot be placed inside enemy Shield Dome.

### 3.3 Detention Brig & Trophy Armory panels

**Detention Brig panel** \`#brigPanel\` (select Brig → command card "Open Brig", or top-bar icon when holding hostages).
- 3 cells in a row. Each cell: VIP portrait, name/title ("King of the Reptilians"), owning faction emblem, capture time, health bar, status chip \`held | ransom_demanded | rescue_underway | released\`.
- Actions per cell: **Demand Ransom**, **Propose Swap**, **Release** (goodwill: +25 relation), **Execute** — *not included*: no execution; hostages can only be held, ransomed, swapped or rescued (keeps tone and avoids dead-end states).
- Empty state: "No hostages. Abduct a rival King, Princess or Hero Commander."

**Trophy Armory panel** \`#armoryPanel\`.
- Grid of stolen assets grouped by category tabs (Ships, Avatars, Guns, Armor, Tech Cores). Each card: icon/thumbnail, category, original owner emblem, "Extracted at 12:41", persistence badge \`KEEPS AT MATCH END\` / \`MATCH ONLY\`.
- Own collection tab shows your assets currently stored at home vs. stolen by others (\`STOLEN BY {faction}\` with a "Plan Raid" button that pings the thief's vault).
- Equipping stolen guns/armor/avatars on your units is cosmetic + small bonus (+3% per item, capped +9%).

### 3.4 Ransom vs. Rescue resolution

When a VIP is captured, the victim gets a modal \`#hostageModal\` with three choices (non-blocking, 60 s to respond, default = nothing):

| Choice | Cost / action | Result |
|---|---|---|
| **Pay Ransom** | Captor sets demand: 800–4000 cr and/or 1 stolen asset returned. Victim accepts/counters | VIP returns to victim base by neutral shuttle (10 s). Captor gets payment. Relation −10 |
| **Negotiate Swap** | Offer one of your captives or a stolen asset | Both exchanged at map midpoint via shuttles; either side can betray by attacking the shuttle (then Total War, swap fails) |
| **Launch Rescue Raid** | No payment | Marks captor's Brig on the victim's map. Rescue = breach Brig (§3.2) and extract or escort the VIP home. Success: VIP freed, captor loses hostage, rescuer +15 relation with victim if third party |
| Ignore | — | VIP stays held. After 6:00 held, captor gains "Leverage": victim's units deal −5% damage vs captor (morale), shown in diplomacy panel |

Hero Commander captured: also loses its aura for its owner while held.
King captured: victim cannot advance an era while the King is held (royal seal required) — strong leverage, so Kings are guarded: King has 2 Royal Guards (riflemen) that respawn every 90 s.

---

## 4. Standard Science vs. Irreversible Fringe Science & Alien Evolution

Open the **Science panel** \`#sciencePanel\` with \`F3\` or by selecting the Science Lab. Two tabs: **STANDARD SCIENCE** and **FRINGE SCIENCE** (Fringe tab locked until era 2, styled with hazard striping).

### 4.1 Standard Science (additive, safe)

- Paid in credits (+ Starfall Ore for tier 3). Research time 20/35/50 s by tier. One research at a time per lab.
- Never removes anything. Refundable at 50% only in skirmish sandbox (not in ranked).
- Four branches × three tiers. Tier N requires era ≥ N−1... precisely: tier 1 = era 1, tier 2 = era 2, tier 3 = era 3, and tier N requires tier N−1 in the same branch.

| Branch | Tier 1 | Tier 2 | Tier 3 |
|---|---|---|---|
| **Warfare** | \`sci_war_1\` Targeting Optics: +8% damage (400 cr) | \`sci_war_2\` Composite Munitions: +8% damage, +5% range (900 cr) | \`sci_war_3\` Plasma Weaponry: +12% damage, attacks ignore 10% armour (1800 cr + 100 ore) |
| **Hull / Health** | \`sci_hull_1\` Reinforced Plating: +10% unit HP (400 cr) | \`sci_hull_2\` Shield Lattice: vehicles/air gain 10% HP shield (900 cr) | \`sci_hull_3\` Nano-Repair: all units regen 0.5% HP/s out of combat (1700 cr + 100 ore) |
| **Economy / Farming** | \`sci_eco_1\` Irrigation: Bio-Farms +20% Biomass (350 cr) | \`sci_eco_2\` Automated Harvesting: +15% harvesting, convoys +10% income (800 cr) | \`sci_eco_3\` Orbital Logistics: Trade Post income +20%, housing +5 per Bio-Farm (1500 cr + 80 ore) |
| **Space Flight** | \`sci_space_1\` Ion Thrusters: air units +10% speed (450 cr) | \`sci_space_2\` Starfighter Doctrine: unlock starfighter Mk II, +10% air HP (1000 cr) | \`sci_space_3\` Drop-Pod Guidance: drop-pods land 30% faster, extraction countdown −5 s (1800 cr + 120 ore) |

Existing profile upgrades (\`tankTier\`, \`infantry\`, \`weapons\`, \`harvest\`, \`armor\`) stay as meta-progression and multiply with Standard Science; cap combined bonus at +60% per stat.

### 4.2 Fringe Science (irreversible permanent sacrifices)

Rules:
- Unlocked at era 2 with a Science Lab. Each node costs credits + Starfall Ore and takes 30 s to research, but **the sacrifice applies the moment the player confirms**.
- \`irreversible: true\` on every node. Once confirmed, it cannot be undone for the rest of the match (and for persistent collections, forever).
- Each race has **3 nodes**: two tier-1 (era 2) and one tier-2 (era 3). A race may take at most **2** Fringe nodes per match.
- Sacrifices are checked for feasibility: if the thing to sacrifice no longer exists (e.g., the production line was already removed by another node), the node is locked with reason.
- AI may take Fringe nodes only on Hard difficulty, max 1 per match.

#### Fringe nodes per race

| Race | Node ID | Sacrifice (permanent) | Grants |
|---|---|---|---|
| BlueAvian | \`fringe_avian_severed_sky\` | **Orb Gliders lose shield regeneration forever** (shield becomes one-time ablative plating) | **Sky Reavers**: Orb Gliders gain dive-bomb strike, +35% damage, +15% speed |
| BlueAvian | \`fringe_avian_blind_choir\` | **Lose the race +4 sight bonus forever** | **Choir of Echoes**: periodic pulse every 20 s reveals all enemy units on the minimap for 4 s; +10% range |
| BlueAvian | \`fringe_avian_fallen_wings\` (tier 2) | **Orb Gliders can no longer fly** (become ground hover units, lose air status) | **Gravity Choir**: a super-unit "Seraph Engine" that pins enemies in a 10-unit gravity well (speed −60%) and pulls aircraft to the ground |
| Reptilian | \`fringe_rept_cold_blood\` | **Lose unit regeneration forever** (1.5% HP/s perk) | **Acid Brood**: attacks apply acid, 6 damage/s for 4 s, melts building armour (−15% bld armour on target) |
| Reptilian | \`fringe_rept_true_face\` | **Shapeshifters lose disguise/ambush forever** | **Trueform Tyrants**: Shapeshifters become heavy brutes, +80% HP, +40% damage, melee cleave |
| Reptilian | \`fringe_rept_molted_stone\` (tier 2) | **Buildings lose regeneration forever** | **World Serpent**: mobile burrowing siege beast, emerges under enemy bases, 1200 HP |
| Nordic | \`fringe_nordic_forsaken_plunder\` | **Lose the Nordic raid credit-stealing perk forever** | **Rune Cannons**: siege artillery unit, range 22, splash, +50% vs buildings |
| Nordic | \`fringe_nordic_blood_oath\` | **Berserkers lose +15% infantry HP bonus forever** | **Oathsworn Einherjar**: Berserkers gain lifesteal 25% and +30% attack speed |
| Nordic | \`fringe_nordic_burned_fleet\` (tier 2) | **Cannot build starfighters or Trade Posts for the rest of the match** | **Starfall Longship**: orbital bombardment call-in every 150 s, 18-unit radius strike |
| Mantis | \`fringe_mantis_culled_swarm\` | **Swarmling production line closed forever** (can no longer train Swarmlings) | **Praetorian Mantises**: elite heavy infantry, +120% HP vs Swarmling, ranged spine volley |
| Mantis | \`fringe_mantis_silent_queen\` | **Hive Queen can no longer birth or heal the swarm** | **Psionic Queen**: Queen gains mind-lance (range 14, chain to 3 targets) and hive-wide +10% damage aura |
| Mantis | \`fringe_mantis_stilled_hive\` (tier 2) | **Lose the 15% faster production perk forever** | **Chrysalis Titan**: one colossal unit (limit 1) with 4000 HP that spawns Praetorians when damaged |

Costs: tier-1 nodes 1200 cr + 150 Starfall Ore; tier-2 nodes 2200 cr + 350 Starfall Ore.

#### "Permanent Sacrifice" confirmation modal spec

Root \`#fringeModal\`, \`role="alertdialog"\`, \`aria-modal="true"\`, 640×520 (max 92vw × 88vh). Background: dimmed game (60% black) + desaturated; game does **not** pause in multiplayer, pauses in single player.

Layout top to bottom:
1. Hazard header bar (black/amber diagonal stripes, 28 px) with label **"FRINGE SCIENCE — IRREVERSIBLE"**.
2. Node title + race emblem.
3. Two columns:
   - Left, **"YOU WILL LOSE FOREVER"** (red #ff4d4d border, strike-through icon of the sacrificed ability/unit).
   - Right, **"YOU WILL GAIN"** (race accent border, preview of granted unit/weapon).
4. Warning line: "This choice is permanent for the rest of this match. It cannot be undone."
5. Cost row: credits + Starfall Ore.
6. **Hold-to-confirm** button \`#fringeHoldBtn\` "HOLD TO SACRIFICE" — must be held **2.0 s**; a radial fill shows progress; releasing early resets with a snap-back. Keyboard: hold \`Enter\`/\`Space\` for 2.0 s.
7. **Cancel** button (default focus), \`Esc\` cancels. Clicking the backdrop does **not** close.

Events: \`sf:fringe-confirm-open\` on open, \`sf:fringe-hold-progress\` \`detail:{nodeId, progress 0..1}\` every frame while held (Motion drives the radial fill and rising tension), \`sf:fringe-cancel\` on cancel, \`sf:fringe-lockin\` \`detail:{team, race, nodeId, sacrifices[], grants[]}\` at the instant the hold completes.

Lock-in sequence (Motion Designer, ~3.2 s total): 0.0 s modal slams shut into a white-hot seal → 0.3 s screen fracture lines across the sacrificed icon which burns away → 1.2 s granted unit silhouette assembles from particles in race accent → 2.2 s banner "FORBIDDEN KNOWLEDGE UNLOCKED — {node name}" → 3.2 s end. Reduced motion: crossfade only, 1.2 s.

#### Fringe visual identity
Units/buildings affected by a sacrifice get a permanent "scar" treatment: the sacrificed trait's visual is removed (e.g., Orb Glider shield shimmer gone) and the granted form gets forbidden accents: deep violet #8b3dff + sickly green #9dff3d emissive veins, regardless of race, so enemies can read "this faction went Fringe".

### 4.3 Alien Evolution (combat-driven)

**Scope:** every biological combat unit carries **War DNA**. Mechanical units (Tank, Harvester, starfighters, buildings) do not evolve; Nordic and BlueAvian get faction-flavoured equivalents applied to their biological warriors and their bonded craft (see table).

**DNA gain (per unit)**

| Source | DNA |
|---|---|
| Deal killing blow | +12 |
| Assist (damaged target within 5 s before death) | +4 |
| Survive damage equal to 25% of max HP | +3 |
| Win an engagement (survived a fight where ≥ 3 enemies died within 20 units) | +8 |
| Veteran survival: each 60 s alive in combat zones | +2 |
| Hero Commander kill | +20 |

Team-level **War Legacy** = sum of DNA earned by the team this match; it raises the starting DNA of newly produced units: new units start with min(40, 5% of War Legacy). In persistent single-player campaigns (later), War Legacy carries between matches at 10%.

**Tier thresholds**

| Tier | Name | DNA required | Earliest era |
|---|---|---|---|
| 1 | Base | 0 | 0 |
| 2 | Battle-Hardened | 60 | 1 |
| 3 | Apex Evolved | 180 | 3 (in era 2 units cap at Tier 2; banked DNA applies when era 3 is reached) |

Evolution triggers when the unit is out of combat for 2 s after crossing a threshold (so it never morphs mid-swing). Duration 1.6 s; unit is controllable but cannot attack during the morph.

**Per-race mutation tiers**

| Race | Tier 2 Battle-Hardened | Tier 3 Apex Evolved |
|---|---|---|
| **Reptilian** | Thicker dorsal scales, small horn ridge, tail thickens; scale colour darkens; emissive eyes amber. +10% HP, regen +0.3%/s | Full crest/frill, twin back spines, +12% scale, clawed forearms enlarged; emissive magma-orange cracks between scales. +20% HP, +15% damage, regen +0.6%/s |
| **Mantis** | Carapace plates thicken, forelimb scythes lengthen 20%, antennae swept back; emissive lime veins. +8% damage, +8% speed | Serrated double-scythes, wing-case opens (short hops), +10% scale, crown spikes; emissive acid-green + ultraviolet edge. +18% damage, +12% speed, cleave hits 2 targets |
| **BlueAvian** (flavour: plumage ascension) | Plumage brightens, crest feathers lengthen, faint wing-light halo; emissive sky-blue. +10% range, +5% speed | Luminous six-feather crest, radiant wing-mantle, +8% scale; emissive white-blue with gold tips. +15% range, +10% HP, halo reveals stealthed units within 8 |
| **Nordic** (flavour: rune-forged ascension) | Runes etch into armour and glow, braided war-paint, fur mantle; emissive ice-blue runes. +8% HP, +8% damage | Full rune-plate with floating rune shards orbiting shoulders, horned helm grows, +10% scale; emissive gold-white runes. +18% HP, +15% damage, fear pulse on kill (nearby enemies −10% speed 3 s) |

**Visual channels (all races):** silhouette (appendages/crest), emissive accent colour/intensity, scale and appendages, portrait swap in selection dossier. Set \`entity.evoTier\` and, for the selected unit, \`#selPanel[data-evo-tier="1|2|3"]\`. Small tier chevrons (▲ / ▲▲) on the HP plate.

**Evolution of a race overall:** the faction's "Evolution Level" shown in the Science panel = average tier of living biological units, plus War Legacy bar.

**Live hooks**
- \`sf:evolution-tier\` \`detail:{ unitId, team, race, fromTier, toTier, pos:{x,z}, isLocal }\` at morph start.
- Local, on-screen: unit flash (emissive burst 0.25 s in tier accent) + morph; if the unit is selected or is a Hero, a small banner "EVOLVED — BATTLE-HARDENED" near the unit (not full screen).
- Off-screen or enemy unit: no banner; minimap pip flash only for own units.
- Audio: \`evo_tier2\`, \`evo_tier3\` (tier 3 bigger), 3D positioned.

---

## 5. Living Galaxy Events & Hero Commanders

All events are host-authoritative and replicated through \`netEvents\` like \`disasters.js\`. Galaxy events are separate from the disasters toggle but respect it: if disasters are off, galaxy events still run unless the new lobby option "Galaxy Events" is off.

| Event | Timing | Warning | Effect | Counterplay / reward |
|---|---|---|---|---|
| **Starfall Meteor Drop** (\`starfall_drop\`) | First at 4:00–5:00, then every 4:00–6:00 | 12 s sky streak + ground target ring + alert "☄ STARFALL INBOUND" | 3–6 Starfall Ore crystals land in a 14-unit hotspot (away from bases by ≥ 25). Each crystal holds 150 ore; harvesters mine ore at 20/s | Contested hotspot; ore needed for era gates, tier-3 science, Fringe. Fragments around crater are salvageable for +25 ore each |
| **Ion Storm** (\`ion_storm\`) | Every 6:00–8:00 after 6:00, lasts 35 s | 10 s, sky tint shift | Inside storm region (radius 45): radar/minimap enemy blips hidden, sight −30%, shields (Orb Glider, Shield Lattice, Shield Dome) regen disabled, Direct Control HUD flickers | Move shielded units out; storm edge shown on minimap |
| **Orbital Drop-Pods** (\`drop_pod\`) | Player call-in, era 3 (or Black Market mercenary pods era 2) | 3 s target marker for enemies | 4 infantry or 1 vehicle land at target within vision or explored area; 2 s stun on landing; cooldown 180 s | Shoot pods? Pods are invulnerable while falling; units vulnerable after landing |
| **Battlefield Salvage** | Continuous | — | See §2.4 | — |
| **Neutral Black Market** | Always present | — | See §2.4 | — |

### 5.1 Hero Commanders

- One **Hero Commander** per team, recruitable at the Science Lab from era 2, cost 1200 cr, limit 1, respawn 120 s after death at 50% cost.
- Race heroes: BlueAvian **Sky Marshal Aeral**, Reptilian **Warlord Ssarvek**, Nordic **Jarl Eirik Starbreaker**, Mantis **Brood-Marshal "The Scythe Primus"**.
- **Aura:** friendly units within 12 units gain +10% damage (rank bonuses add more).
- **Veterancy ranks** (hero XP uses same sources as DNA ×1.0, plus +25 per VIP rescue):

| Rank | XP | Bonus |
|---|---|---|
| 1 Recruit | 0 | Aura +10% damage |
| 2 Veteran | 150 | +10% HP, aura radius 14 |
| 3 Elite | 400 | Active ability 1 (race): Avian **Solar Flare** (blind, 6 s) · Reptilian **Acid Nova** · Nordic **Rally Cry** (+25% speed/damage 8 s) · Mantis **Summon Swarm** (6 Swarmlings, unless culled by Fringe → 2 Praetorians) |
| 4 Legendary | 800 | +15% damage, aura +15%, active ability cooldown −25% |
| 5 Ascendant | 1400 | Hero evolves to Tier 3 visuals regardless of era, second active ability: **Orbital Strike Beacon** (era 3) |

- Heroes are VIPs for abduction (§3): a downed hero (HP to 0) becomes **capturable** for 15 s instead of dying, if an enemy Infiltrator/infantry reaches it; otherwise it dies and respawns as normal.
- Hero HUD: portrait frame at left of command card with rank chevrons and XP ring; ability buttons with cooldown sweep (existing \`HudMotion.cooldown\`).

---

## 6. Cross-Team Handoff Table

All events are \`CustomEvent\`s on \`window\`. \`detail\` fields listed. Engine dispatches; Motion/Audio only listen.

| # | Event name | detail | Dispatcher (Grok Bot) | UI anchor | Motion Designer | Sound Board Specialist |
|---|---|---|---|---|---|---|
| 1 | \`sf:era-progress\` | \`{team, era, reqs:{resources,buildings,generation}}\` | On requirement change | \`#eraTracker .era-req\` | Chip flips to ✓ (micro pop) | \`era_req_met\` tick |
| 2 | \`sf:era-advance\` | \`{team, era, eraName, legacyName, race, isLocal}\` | End of \`ageUp()\` | \`#ageBox\`, \`body[data-era]\` | \`HudMotion.ageBanner\` + building shimmer sweep | \`ageup\`+\`age_slam\`/\`age_wipe\` + \`era_sting_{era}\` |
| 3 | \`sf:biomass-warning\` | \`{team, biomass, starving}\` | Biomass hits 0 for 10 s | \`#biomass\` | Warning pulse | \`biomass_low\` |
| 4 | \`sf:diplo-open\` / \`sf:diplo-change\` | \`{a, b, from, to, cause}\` | F4 / stance change | \`#diploPanel\`, \`[data-diplo]\` | Stance chip morph, colour wipe | \`diplo_open\`, \`treaty_signed\`, \`war_declared\` |
| 5 | \`sf:convoy-depart\` / \`sf:convoy-arrive\` / \`sf:convoy-destroyed\` | \`{convoyId, owner, partner, cargo, pos}\` | Convoy sim | minimap diamond | Arrival coin shimmer | \`convoy_horn\`, \`convoy_cash\`, \`convoy_wreck\` |
| 6 | \`sf:pillage\` | \`{team, targetId, targetType, loot}\` | Pillage channel completes | target building | Loot crate pop | \`pillage_grab\` |
| 7 | \`sf:sabotage-planted\` / \`sf:sabotage-detonated\` / \`sf:sabotage-defused\` | \`{team, targetId, kind:'power'|'shield', remaining}\` | Saboteur charge | target building, power gauge | Blink + blackout flicker; dome collapse | \`sabotage_arm\`, \`grid_blackout\`, \`dome_collapse\` |
| 8 | \`sf:blackmarket-open\` / \`sf:blackmarket-buy\` | \`{team, itemId, price}\` | Panel open / purchase | \`#blackMarketPanel\` | Shady panel reveal | \`bm_open\`, \`bm_buy\` |
| 9 | \`sf:vault-breach\` | \`{raider, owner, storageId, storageType}\` | Breach completes | vault, \`#alerts\` | Vault door breach flash, alarm strobe | \`vault_breach\`, \`alarm_loop\` |
| 10 | \`sf:loot-grabbed\` | \`{carrierId, lootId, category, owner}\` | Pickup completes | carrier icon | Loot icon attach pop | \`loot_grab\` / \`vip_abduct\` |
| 11 | \`sf:extraction-start\` | \`{beaconId, team, pos, duration:30, loot[], view}\` | Beacon touchdown | \`#extractBanner\`, beacon column | Beacon column rise + ring draw | \`extract_beacon_land\`, \`extract_countdown_loop\` |
| 12 | \`sf:extraction-tick\` | \`{beaconId, remaining, loaded}\` | Each second | \`#extractBanner\` timer | Last-5-s pulse, vignette in 1P | \`extract_tick\` (pitch rises in last 5 s) |
| 13 | \`sf:extraction-success\` | \`{beaconId, team, loot[]}\` | Dropship departs with loot | Trophy Armory / Brig | Departure streak + "EXTRACTED" stamp | \`extract_success\` |
| 14 | \`sf:extraction-failed\` | \`{beaconId, team, loot[], reason:'carrier_killed'|'dropship_destroyed'|'expired', dropPos}\` | Intercept / expiry | drop crate | Loot drop burst + "INTERCEPTED" stamp | \`extract_fail\`, \`loot_drop\` |
| 15 | \`sf:hostage-taken\` | \`{captor, victim, vipType, vipId}\` | VIP secured in Brig | \`#hostageModal\`, \`#brigPanel\` | Cell lock slam | \`brig_lock\`, \`hostage_alert\` |
| 16 | \`sf:ransom-offer\` / \`sf:ransom-paid\` / \`sf:hostage-rescued\` | \`{captor, victim, vipId, amount}\` | Diplomacy actions | \`#brigPanel\`, \`#hostageModal\` | Shuttle exchange | \`ransom_offer\`, \`ransom_paid\`, \`rescue_fanfare\` |
| 17 | \`sf:science-complete\` | \`{team, nodeId, branch, tier}\` | Research completes | \`#sciencePanel\` | Node lights up | \`science_done\` |
| 18 | \`sf:fringe-confirm-open\` | \`{nodeId, race}\` | Player clicks Fringe node | \`#fringeModal\` | Hazard header crawl | \`fringe_modal_open\` (low drone) |
| 19 | \`sf:fringe-hold-progress\` | \`{nodeId, progress}\` | While hold button pressed | \`#fringeHoldBtn\` | Radial fill + tension rise + shake at >0.8 | \`fringe_hold_rise\` (loop, pitch by progress) |
| 20 | \`sf:fringe-cancel\` | \`{nodeId}\` | Cancel / release | \`#fringeModal\` | Snap-back | \`fringe_cancel\` |
| 21 | \`sf:fringe-lockin\` | \`{team, race, nodeId, sacrifices[], grants[]}\` | Hold completes (2.0 s) | \`#fringeModal\` → banner | **Permanent Sacrifice lock-in sequence** (§4.2) | \`fringe_lockin_seal\`, \`fringe_sacrifice_burn\`, \`fringe_reveal\` |
| 22 | \`sf:evolution-tier\` | \`{unitId, team, race, fromTier, toTier, pos, isLocal}\` | Morph start | unit, \`#selPanel[data-evo-tier]\` | **Evolution flash** + morph + small banner | \`evo_tier2\` / \`evo_tier3\` |
| 23 | \`sf:starfall-warning\` / \`sf:starfall-impact\` | \`{pos, crystals, eta}\` | Galaxy event scheduler | minimap ring, \`#alert\` | Sky streak, impact dust, ore glow | \`starfall_whistle\`, \`starfall_impact\` |
| 24 | \`sf:ion-storm-start\` / \`sf:ion-storm-end\` | \`{pos, radius, duration}\` | Scheduler | minimap region, visor HUD | Static/flicker overlay, shield sputter | \`ion_storm_loop\` |
| 25 | \`sf:drop-pod\` | \`{team, pos, payload}\` | Call-in | target marker | Pod trail + landing shockwave | \`drop_pod_fall\`, \`drop_pod_land\` |
| 26 | \`sf:hero-rank-up\` | \`{heroId, team, rank, rankName}\` | XP threshold | hero portrait frame | Rank chevron stamp | \`hero_rank_up\` |

Suggested build order for Grok Bot: eras + Bio-Farms → Science (Standard) → Diplomacy/Trade → Raid & Extract + Brig/Armory → Fringe → Evolution → Galaxy events/Heroes. Each step behind a feature flag \`SF_V47.<feature>\` so v47 can ship partially without regressions.

---

## 7. UI rules shared by all new panels

- Panels reuse faction HUD chrome from v43–v44 (\`data-race\`) and the \`kit\` tokens in \`assets/ui/kit\`.
- Semantic colours (state, not ownership): success #4ade80, warning #fbbf24, danger/irreversible #ff4d4d, hostile extraction #ff6a4c-like team colour of the enemy, Fringe accent #8b3dff, Starfall Ore #7df9ff, Biomass #9bd15a.
- Contrast ≥ 4.5:1 for text; hit targets ≥ 52 px at 1366×768 (v37 rule); labels ≥ 13 px.
- Every panel closable with \`Esc\` and a visible close button; only one full panel open at a time (opening one closes the other), modals stack above panels.
- Hotkeys: \`F3\` Science, \`F4\` Diplomacy, \`X\` Call Extraction, \`G\` Pillage, \`E\` interact (3P/1P). Check against v45 Direct Control bindings before wiring; if \`X\` or \`G\` collide, fall back to command-card buttons only.
- Reduced motion: all banners/sequences fall back to fades (\`HudMotion.reduced()\`).
- New panels must produce zero console errors and keep \`window.__errs\` clean in QA.

## 8. Acceptance checklist for Game Tester Bot

1. Era advance blocked with correct tooltip when any gate is unmet; passes when all met; resources deducted only on completion.
2. Legacy \`team.age\` values, cutscenes, \`?debug=1\` Shift+A, MP age sync unchanged.
3. Biomass/population loop: starvation warning, housing blocks queue with message.
4. Each diplomacy stance reachable; treaty break sets Total War; convoy raid drops crate.
5. Protected Core Stash share never stolen; raidable loot extracted persists only if held at match end.
6. Extraction visible and identical in timing across Aerial/3P/1P; interception drops loot.
7. Fringe modal cannot be confirmed by a click; requires 2.0 s hold; sacrifice persists after save/reload within match; max 2 nodes per race.
8. Evolution thresholds, era cap on Tier 3, morph only out of combat.
9. Galaxy events replicate in MP; ion storm hides minimap blips.
10. 0 console errors at 1366×768 and 1920×1080 across all 4 races.

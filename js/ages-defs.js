// Single data-driven definition table for Starfall Ages Mode (per AGES_MODE_SPEC.md v1).
// Game Designer Bot & Motion Designer can tune costs, timings, stats, and swap model/art keys here.

export const AGES_RESOURCES = ['food', 'wood', 'stone', 'ore'];

export const AGES_START = {
  food: 200,
  wood: 200,
  stone: 100,
  ore: 0,
};

export const AGES_MAX_POP = 200;

// Ages-mode AI economy only. Hard keeps the previous Normal/standard gathering pace.
export const AGES_AI_DIFFICULTY = {
  easy:   { gather: 0.65, firstAgeUpDelay: 20, minArmy: 3, firstAttack: 4 },
  normal: { gather: 0.82, firstAgeUpDelay: 25, minArmy: 5, firstAttack: 6 },
  hard:   { gather: 1.00, firstAgeUpDelay: 0,  minArmy: 8, firstAttack: 8 },
};
export function agesAIDifficulty(difficulty) {
  return AGES_AI_DIFFICULTY[difficulty] || AGES_AI_DIFFICULTY.normal;
}
export function agesGatherMultiplier(game, team) {
  if (!game.isAgesMode || game.isHuman(team)) return 1;
  return agesAIDifficulty(game.difficulty).gather;
}

// Global gather speed multiplier over raw spec base rates so Stone->Bronze hits the spec's 3:30 target.
export const AGES_GATHER_SCALE = 2.35;

// Gather rates (units/s per worker before age harvest multiplier) and node amounts
export const AGES_NODES = {
  tree:  { resource: 'wood',  action: 'chop',   amount: 100,      rate: 0.40, dropoff: ['tc', 'lumber_camp'] },
  berry: { resource: 'food',  action: 'farm',   amount: 125,      rate: 0.38, perStart: 8, dropoff: ['tc', 'mill'] },
  deer:  { resource: 'food',  action: 'farm',   amount: 100,      rate: 0.60, dropoff: ['tc', 'mill'] },
  farm:  { resource: 'food',  action: 'farm',   amount: Infinity, rate: 0.34, dropoff: ['tc', 'mill'] },
  stone: { resource: 'stone', action: 'quarry', amount: 350,      rate: 0.30, dropoff: ['tc', 'mining_camp'] },
  ore:   { resource: 'ore',   action: 'mine',   amount: 800,      rate: 0.28, dropoff: ['tc', 'mining_camp', 'refinery'] },
};

// 5 eras for Ages mode (index 0..4). Age-up is landmark-based (AoE4 style).
export const AGES_ERAS = [
  { id: 'stone',      name: 'Stone Age',      short: 'Stone',      hp: 1.00, dmg: 1.00, range: 1.00, harvest: 1.00, tankTierCap: 0, clip: null },
  { id: 'bronze',     name: 'Bronze Age',     short: 'Bronze',     hp: 1.05, dmg: 1.05, range: 1.00, harvest: 1.10, tankTierCap: 0, clip: null },
  { id: 'iron',       name: 'Iron Age',       short: 'Iron',       hp: 1.10, dmg: 1.10, range: 1.00, harvest: 1.18, tankTierCap: 0, clip: null },
  { id: 'industrial', name: 'Industrial Age', short: 'Industrial', hp: 1.16, dmg: 1.15, range: 1.00, harvest: 1.25, tankTierCap: 1, clip: null },
  { id: 'space',      name: 'Space Age',      short: 'Space',      hp: 1.28, dmg: 1.25, range: 1.10, harvest: 1.35, tankTierCap: 2, clip: null },
];

export const AGES_LANDMARKS = ['lm_bronze', 'lm_iron', 'lm_industrial', 'lm_space'];

// Buildings in Ages mode. All multi-resource costs live here.
export const AGES_BUILD = {
  // Stone Age (0)
  tc:             { name: 'Town Center',     cost: { wood: 300, stone: 200 },            hp: 2400, r: 4.2, power: 0,   time: 120, age: 0, popCap: 5,  dropoff: ['food', 'wood', 'stone', 'ore'], isTC: true, model: 'tc' },
  house:          { name: 'House',           cost: { wood: 30 },                         hp: 350,  r: 1.8, power: 0,   time: 18,  age: 0, popCap: 5,  isHouse: true, model: 'house' },
  lumber_camp:    { name: 'Lumber Camp',     cost: { wood: 100 },                        hp: 450,  r: 2.0, power: 0,   time: 20,  age: 0, dropoff: ['wood'], countsForAge: 0, model: 'lumber_camp' },
  mill:           { name: 'Mill',            cost: { wood: 100 },                        hp: 450,  r: 2.0, power: 0,   time: 20,  age: 0, dropoff: ['food'], countsForAge: 0, model: 'mill' },
  mining_camp:    { name: 'Mining Camp',     cost: { wood: 60 },                        hp: 500,  r: 2.0, power: 0,   time: 20,  age: 0, dropoff: ['stone', 'ore'], countsForAge: 0, model: 'mining_camp' },
  hut_barracks:   { name: 'Hut Barracks',    cost: { wood: 100 },                        hp: 650,  r: 2.6, power: 0,   time: 30,  age: 0, countsForAge: 0, model: 'hut_barracks' },
  palisade:       { name: 'Palisade Wall',   cost: { wood: 3 },                          hp: 300,  r: 1.0, power: 0,   time: 4,   age: 0, defense: true, seg: true, len: 6, thick: 1.2, model: 'palisade' },

  // Bronze Age (1)
  farm:           { name: 'Farm',            cost: { wood: 60 },                         hp: 300,  r: 2.2, power: 0,   time: 10,  age: 1, isFarm: true, countsForAge: 1, model: 'farm' },
  market:         { name: 'Market',          cost: { wood: 175 },                        hp: 650,  r: 2.6, power: 0,   time: 40,  age: 1, trade: true, countsForAge: 1, model: 'market' },
  archery:        { name: 'Archery Range',   cost: { wood: 175 },                        hp: 700,  r: 2.7, power: 0,   time: 35,  age: 1, countsForAge: 1, model: 'archery' },
  wall:           { name: 'Stone Wall',      cost: { stone: 8 },                         hp: 1500, r: 1.0, power: 0,   time: 5,   age: 1, defense: true, seg: true, len: 6, thick: 1.6, model: 'wall' },
  gate:           { name: 'Gate',            cost: { wood: 15, stone: 20 },              hp: 1500, r: 1.0, power: 0,   time: 6,   age: 1, defense: true, seg: true, gate: true, len: 6, thick: 1.6, model: 'gate' },
  watch_tower:    { name: 'Watch Tower',     cost: { wood: 50, stone: 125 },             hp: 750,  r: 1.7, power: 0,   time: 25,  age: 1, defense: true, turret: true, range: 12, dmg: 14, rof: 1.4, weapon: 'bullet', air: 0.6, muzzle: 2.2, armor: 'bld', countsForAge: 1, model: 'watch_tower' },
  dock:           { name: 'Dock',            cost: { wood: 150 },                        hp: 600,  r: 2.4, power: 0,   time: 30,  age: 1, countsForAge: 1, model: 'dock' },

  // Iron Age (2)
  forge:          { name: 'Forge',           cost: { wood: 150, stone: 100 },            hp: 850,  r: 2.8, power: 0,   time: 30,  age: 2, countsForAge: 2, model: 'forge' },
  stable:         { name: 'Stable',          cost: { wood: 175 },                        hp: 800,  r: 2.8, power: 0,   time: 35,  age: 2, countsForAge: 2, model: 'stable' },
  siege_workshop: { name: 'Siege Workshop',  cost: { wood: 200, stone: 100 },            hp: 900,  r: 3.0, power: 0,   time: 40,  age: 2, countsForAge: 2, model: 'siege_workshop' },
  castle:         { name: 'Castle',          cost: { stone: 650 },                       hp: 3200, r: 3.8, power: 0,   time: 160, age: 2, defense: true, turret: true, range: 15, dmg: 26, rof: 1.2, weapon: 'shell', air: 0.6, muzzle: 3.0, armor: 'bld', countsForAge: 2, model: 'castle' },

  // Industrial Age (3) — existing sci-fi/modern buildings re-priced per spec
  power:          { name: 'Power Plant',     cost: { wood: 150, stone: 150 },            hp: 600,  r: 2.7, power: 100, time: 12,  age: 3, model: 'power' },
  refinery:       { name: 'Refinery',        cost: { wood: 300, stone: 300, ore: 300 },  hp: 900,  r: 3.3, power: -40, time: 20,  age: 3, req: 'power', dropoff: ['ore', 'stone'], model: 'refinery' },
  barracks:       { name: 'Modern Barracks', cost: { stone: 200, ore: 200 },             hp: 700,  r: 2.7, power: -20, time: 18,  age: 3, req: 'power', model: 'barracks' },
  factory:        { name: 'War Factory',     cost: { stone: 300, ore: 700 },             hp: 1100, r: 3.6, power: -40, time: 24,  age: 3, req: 'refinery', model: 'factory' },
  turret:         { name: 'Defense Turret',  cost: { stone: 150, ore: 250 },             hp: 900,  r: 1.7, power: -15, time: 15,  age: 3, req: 'barracks', defense: true, turret: true, range: 13, dmg: 30, rof: 1.4, weapon: 'shell', air: 0, muzzle: 2.0, armor: 'bld', model: 'turret' },

  // Space Age (4)
  aaturret:       { name: 'Anti-Air Turret', cost: { stone: 150, ore: 300 },             hp: 700,  r: 1.6, power: -15, time: 14,  age: 4, req: 'barracks', defense: true, turret: true, aa: true, range: 16, dmg: 34, rof: 1.1, weapon: 'rocket', air: 1, muzzle: 2.2, armor: 'bld', model: 'aaturret' },
  biofarm:        { name: 'Bio-Farm',        cost: { wood: 150, ore: 200 },              hp: 650,  r: 2.5, power: -10, time: 12,  age: 4, req: 'power', bio: 14, model: 'biofarm' },
  vault:          { name: 'Vault',           cost: { stone: 200, ore: 400 },             hp: 1200, r: 2.4, power: -10, time: 15,  age: 4, req: 'refinery', max: 2, model: 'vault' },
  wonder:         { name: 'Galactic Wonder', cost: { stone: 3000, ore: 5000 },           hp: 6000, r: 4.6, power: -60, time: 60,  age: 4, max: 1, wonder: true, model: 'wonder' },

  // Age-up Landmarks (AoE4 style)
  lm_bronze:      { name: 'Bronze Foundry',  cost: { food: 300, wood: 150 },             hp: 1200, r: 3.0, power: 0,   time: 30,  landmark: 1, reqEraBuildings: { era: 0, count: 2 }, model: 'lm_bronze' },
  lm_iron:        { name: 'Iron Keep',       cost: { food: 900, stone: 350, ore: 250 },  hp: 1600, r: 3.2, power: 0,   time: 60,  landmark: 2, reqEraBuildings: { era: 1, count: 2 }, model: 'lm_iron' },
  lm_industrial:  { name: 'Industrial Spire',cost: { food: 1250, stone: 500, ore: 750 }, hp: 2000, r: 3.4, power: 0,   time: 110,  landmark: 3, reqEraBuildings: { era: 2, count: 2 }, model: 'lm_industrial' },
  lm_space:       { name: 'Starfall Gate',   cost: { food: 1430, stone: 715, ore: 1210 },hp: 2600, r: 4.0, power: 0,   time: 125,  landmark: 4, req: 'factory', model: 'lm_space' },
};

// Units in Ages mode (exact spec values)
export const AGES_UNIT = {
  // Stone Age (0)
  worker:       { name: 'Worker',       cost: { food: 50 },               hp: 25,   speed: 3.4, range: 1.5, dmg: 2,  rof: 1.2, weapon: 'bullet', armor: 'inf', r: 0.46, from: 'tc',             time: 17, pop: 1, melee: true, worker: true, cap: 10, age: 0, model: 'worker' },
  scout:        { name: 'Scout',        cost: { food: 80 },               hp: 60,   speed: 6.5, range: 1.8, dmg: 3,  rof: 1.0, weapon: 'bullet', armor: 'inf', r: 0.50, from: 'tc',             time: 14, pop: 1, melee: true, sight: 16, age: 0, model: 'scout' },
  clubman:      { name: 'Clubman',      cost: { food: 50 },               hp: 45,   speed: 3.6, range: 1.8, dmg: 4,  rof: 1.0, weapon: 'bullet', armor: 'inf', r: 0.48, from: 'hut_barracks',   time: 10, pop: 1, melee: true, age: 0, model: 'clubman' },
  spearman:     { name: 'Spearman',     cost: { food: 35, wood: 25 },     hp: 50,   speed: 3.6, range: 2.0, dmg: 5,  rof: 1.0, weapon: 'bullet', armor: 'inf', r: 0.50, from: 'hut_barracks',   time: 11, pop: 1, melee: true, vsCav: 3, age: 0, model: 'spearman' },
  slinger:      { name: 'Slinger',      cost: { food: 30, stone: 20 },    hp: 25,   speed: 3.5, range: 6.0, dmg: 3,  rof: 1.1, weapon: 'bullet', armor: 'inf', r: 0.46, from: 'hut_barracks',   time: 10, pop: 1, muzzle: 0.8, air: 0.4, age: 0, model: 'slinger' },

  // Bronze Age (1)
  archer:       { name: 'Archer',       cost: { wood: 25, ore: 30 },      hp: 30,   speed: 3.6, range: 9.0, dmg: 4,  rof: 1.1, weapon: 'bullet', armor: 'inf', r: 0.48, from: 'archery',        time: 11, pop: 1, muzzle: 0.85, air: 0.6, age: 1, model: 'archer' },
  swordsman:    { name: 'Swordsman',    cost: { food: 60, ore: 20 },      hp: 70,   speed: 3.6, range: 1.9, dmg: 8,  rof: 1.0, weapon: 'bullet', armor: 'inf', r: 0.52, from: 'hut_barracks',   time: 12, pop: 1, melee: true, age: 1, model: 'swordsman' },
  chariot:      { name: 'Chariot',      cost: { wood: 60, ore: 60 },      hp: 120,  speed: 5.4, range: 5.0, dmg: 6,  rof: 1.1, weapon: 'bullet', armor: 'inf', r: 0.85, from: 'archery',        time: 15, pop: 1, cav: true, muzzle: 0.9, age: 1, model: 'chariot' },
  trade_cart:   { name: 'Trade Cart',   cost: { wood: 100, food: 50 },    hp: 60,   speed: 4.2, range: 0,   dmg: 0,  rof: 1.0, weapon: null,     armor: 'inf', r: 0.70, from: 'market',         time: 14, pop: 1, tradeCart: true, age: 1, model: 'trade_cart' },

  // Iron Age (2)
  legionary:    { name: 'Legionary',    cost: { food: 60, ore: 30 },      hp: 110,  speed: 3.5, range: 2.0, dmg: 10, rof: 0.95, weapon: 'bullet', armor: 'inf', r: 0.54, from: 'hut_barracks',  time: 14, pop: 1, melee: true, flatArmor: 2, age: 2, model: 'armored' },
  horse_archer: { name: 'Horse Archer', cost: { wood: 40, ore: 70 },      hp: 70,   speed: 5.6, range: 9.0, dmg: 6,  rof: 1.1, weapon: 'bullet', armor: 'inf', r: 0.75, from: 'stable',         time: 14, pop: 1, cav: true, muzzle: 1.0, air: 0.6, age: 2, model: 'horse_archer' },
  knight:       { name: 'Knight',       cost: { food: 60, ore: 75 },      hp: 160,  speed: 5.8, range: 2.1, dmg: 12, rof: 0.95, weapon: 'bullet', armor: 'inf', r: 0.80, from: 'stable',        time: 16, pop: 1, melee: true, cav: true, age: 2, model: 'knight' },
  catapult:     { name: 'Catapult',     cost: { wood: 200, ore: 150 },    hp: 140,  speed: 2.4, range: 14,  dmg: 60, rof: 3.2, weapon: 'shell',  armor: 'veh', r: 1.10, from: 'siege_workshop', time: 22, pop: 2, siege: true, vsBld: 3, muzzle: 1.2, age: 2, model: 'catapult' },

  // Industrial Age (3) — ore IS credits
  rifle:        { name: 'Rifleman',     cost: { ore: 100 },               hp: 100,  speed: 3.6, range: 9,   dmg: 9,  rof: 0.9, weapon: 'bullet', armor: 'inf', r: 0.50, from: 'barracks',       time: 4,  pop: 1, muzzle: 0.8, air: 0.6, age: 3, model: 'rifle' },
  rocket:       { name: 'Rocketeer',    cost: { ore: 250 },               hp: 90,   speed: 3.1, range: 11,  dmg: 32, rof: 2.2, weapon: 'rocket', armor: 'inf', r: 0.50, from: 'barracks',       time: 6,  pop: 1, muzzle: 1.0, air: 1,   age: 3, model: 'rocket' },
  demolition:   { name: 'Demolition',   cost: { ore: 350 },               hp: 135,  speed: 3.9, range: 7.5, dmg: 14, rof: 1.0, weapon: 'bullet', armor: 'inf', r: 0.52, from: 'barracks',       time: 6,  pop: 1, muzzle: 0.85, air: 0.4, c4: true, age: 3, model: 'demolition' },
  tank:         { name: 'Tank',         cost: { ore: 700 },               hp: 450,  speed: 5.0, range: 12,  dmg: 40, rof: 2.0, weapon: 'shell',  armor: 'veh', r: 1.30, from: 'factory',        time: 10, pop: 2, muzzle: 1.1, age: 3, model: 'tank' },
  harvester:    { name: 'Harvester',    cost: { ore: 700 },               hp: 750,  speed: 4.2, range: 0,   dmg: 0,  rof: 1.0, weapon: null,     armor: 'veh', r: 1.40, from: 'factory',        time: 12, pop: 1, cap: 300, age: 3, model: 'harvester' },

  // Space Age (4) — race signature units
  orb:          { name: 'Orb Glider',   cost: { ore: 510 },               hp: 220,  speed: 6.5, range: 11,  dmg: 26, rof: 1.4, weapon: 'rocket', armor: 'veh', r: 1.0,  from: 'factory',        time: 8,  pop: 2, muzzle: 0.2, fly: 3.6, shield: 0.3, race: 'BlueAvian', age: 4, air: 1, model: 'orb' },
  shifter:      { name: 'Shapeshifter', cost: { ore: 175 },               hp: 120,  speed: 4.0, range: 8,   dmg: 16, rof: 1.0, weapon: 'bullet', armor: 'inf', r: 0.5,  from: 'barracks',       time: 6,  pop: 1, muzzle: 0.8, race: 'Reptilian', age: 4, air: 0.5, model: 'shifter' },
  berserker:    { name: 'Berserker',    cost: { ore: 180 },               hp: 175,  speed: 4.4, range: 1.8, dmg: 22, rof: 0.8, weapon: 'bullet', armor: 'inf', r: 0.55, from: 'barracks',       time: 5,  pop: 1, melee: true, race: 'Nordic', age: 4, model: 'berserker' },
  swarmling:    { name: 'Swarmling',    cost: { ore: 100 },               hp: 80,   speed: 5.2, range: 1.5, dmg: 8,  rof: 0.6, weapon: 'bullet', armor: 'inf', r: 0.45, from: 'barracks',       time: 2.2,pop: 1, melee: true, race: 'Mantis', age: 4, model: 'swarmling' },
  queen:        { name: 'Hive Queen',   cost: { ore: 1500 },              hp: 1400, speed: 2.4, range: 7,   dmg: 45, rof: 2.2, weapon: 'shell',  armor: 'veh', r: 1.6,  from: 'factory',        time: 18, pop: 3, muzzle: 2.2, race: 'Mantis', age: 4, limit: 1, model: 'queen' },
};

export const RES_LABEL = { food: 'Food', wood: 'Wood', stone: 'Stone', ore: 'Ore' };
export const RES_SHORT = { food: 'F', wood: 'W', stone: 'S', ore: 'O' };

export function formatCost(cost) {
  if (!cost) return '';
  if (typeof cost === 'number') return '$' + cost;
  return AGES_RESOURCES.filter(r => cost[r] > 0).map(r => `${cost[r]}${RES_SHORT[r]}`).join(' ');
}

export function hasResources(res, cost) {
  if (!cost) return true;
  if (typeof cost === 'number') return (res.ore || 0) >= cost - 1e-6;
  for (const r of AGES_RESOURCES) {
    if ((cost[r] || 0) > (res[r] || 0) + 1e-6) return false;
  }
  return true;
}

export function spendResources(res, cost) {
  if (!cost) return;
  if (typeof cost === 'number') { res.ore = Math.max(0, (res.ore || 0) - cost); return; }
  for (const r of AGES_RESOURCES) {
    if (cost[r] > 0) res[r] = Math.max(0, (res[r] || 0) - cost[r]);
  }
}

export function refundResources(res, cost, frac = 1) {
  if (!cost) return;
  if (typeof cost === 'number') { res.ore = (res.ore || 0) + Math.round(cost * frac); return; }
  for (const r of AGES_RESOURCES) {
    if (cost[r] > 0) res[r] = (res[r] || 0) + Math.round(cost[r] * frac);
  }
}

export function missingResourceMsg(res, cost) {
  if (!cost) return '';
  if (typeof cost === 'number') return (res.ore || 0) < cost ? `Need ${Math.ceil(cost - (res.ore || 0))} Ore` : '';
  const miss = [];
  for (const r of AGES_RESOURCES) {
    const need = cost[r] || 0;
    if (need > (res[r] || 0) + 1e-6) miss.push(`${Math.ceil(need - (res[r] || 0))} ${RES_LABEL[r]}`);
  }
  return miss.length ? `Need ${miss.join(', ')}` : '';
}

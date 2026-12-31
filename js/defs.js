// Team (player slot) colours: the ONLY place they live. TEAM_COLORS = in-world (units, rings, markers, gate barriers); TEAM_CSS = the same
// slots for HUD/minimap/HP-plate tabs/portraits/end screen (brighter for dark UI). Change both together; nothing else hardcodes slot colours.
export const TEAM_COLORS = [0x2f6fe0, 0xe5482c, 0x23d0c0, 0xf5d040]; // colourblind-safe: blue, vermilion, teal, gold (Game Designer Bot)
export const TEAM_NAMES = ['Blue', 'Vermilion', 'Teal', 'Gold'];
export const TEAM_CSS = ['#5b93ff', '#ff6a4c', '#3fe3d4', '#ffdc5c']; // same slots, lifted for the dark HUD
export const BUILD = {
  cy:       { name: 'Construction Yard', cost: 0,    hp: 2000, r: 4.2, power: 30,  time: 1 },
  power:    { name: 'Power Plant',       cost: 300,  hp: 600,  r: 2.7, power: 100, time: 6 },
  refinery: { name: 'Refinery',          cost: 1000, hp: 900,  r: 3.3, power: -40, time: 10, req: 'power' },
  barracks: { name: 'Barracks',          cost: 300,  hp: 700,  r: 2.7, power: -20, time: 7,  req: 'power' },
  factory:  { name: 'War Factory',       cost: 1000, hp: 1100, r: 3.6, power: -40, time: 12, req: 'refinery' },
  biofarm:  { name: 'Bio-Farm',          cost: 350,  hp: 650,  r: 2.5, power: -10, time: 6,  req: 'power', bio: 14 }, // v47 Bio-Food hydroponic dome
  vault:    { name: 'Vault',             cost: 600,  hp: 1200, r: 2.4, power: -10, time: 8,  req: 'refinery', max: 2 }, // anti-raid stockpile, every race
  wonder:   { name: 'Galactic Wonder',   cost: 8000, hp: 6000, r: 4.6, power: -60, time: 60, age: 3, max: 1, wonder: true }, // hold 7:00 to win
  // defenses (per-race visuals). Turrets need power to fire; walls/gates are 6-unit segments placed by dragging a line.
  turret:   { name: 'Defense Turret',  cost: 500, hp: 900,  r: 1.7, power: -15, time: 10, req: 'barracks', defense: true, turret: true, range: 13, dmg: 30, rof: 1.4, weapon: 'shell', air: 0, muzzle: 2.0, armor: 'bld' },
  aaturret: { name: 'Anti-Air Turret', cost: 450, hp: 700,  r: 1.6, power: -15, time: 9,  req: 'barracks', defense: true, turret: true, aa: true, range: 16, dmg: 34, rof: 1.1, weapon: 'rocket', air: 1, muzzle: 2.2, armor: 'bld' },
  wall:     { name: 'Wall',            cost: 60,  hp: 900,  r: 1.0, power: 0,   time: 3,  req: 'barracks', defense: true, seg: true, len: 6, thick: 1.6 },
  gate:     { name: 'Gate',            cost: 150, hp: 1100, r: 1.0, power: 0,   time: 5,  req: 'barracks', defense: true, seg: true, gate: true, len: 6, thick: 1.6 },
  // landmarks: building one advances its owner to the age in `landmark` (cost = age-up price)
  lm_colony:       { name: 'Colony Beacon',     cost: 1500, hp: 1400, r: 3.0, power: 0,   time: 25, req: 'refinery', landmark: 1 },
  lm_interstellar: { name: 'Stargate Spire',    cost: 3000, hp: 1800, r: 3.4, power: -30, time: 35, req: 'factory',  landmark: 2 },
  lm_dominion:     { name: 'Dominion Citadel',  cost: 5000, hp: 2600, r: 4.0, power: -50, time: 45, req: 'factory',  landmark: 3 },
};
export const UNIT = {
  rifle:     { name: 'Rifleman',  cost: 100, hp: 100, speed: 3.6, range: 9,  dmg: 9,  rof: 0.9, weapon: 'bullet', armor: 'inf', r: 0.5, from: 'barracks', time: 4,  muzzle: 0.8, air: 0.6 },
  rocket:    { name: 'Rocketeer', cost: 250, hp: 90,  speed: 3.1, range: 11, dmg: 32, rof: 2.2, weapon: 'rocket', armor: 'inf', r: 0.5, from: 'barracks', time: 6,  muzzle: 1.0, air: 1 },
  demolition:{ name: 'Demolition Specialist', cost: 350, hp: 135, speed: 3.9, range: 7.5, dmg: 14, rof: 1.0, weapon: 'bullet', armor: 'inf', r: 0.52, from: 'barracks', time: 6, muzzle: 0.85, air: 0.4, c4: true },
  tank:      { name: 'Tank',      cost: 700, hp: 450, speed: 5.0, range: 12, dmg: 40, rof: 2.0, weapon: 'shell',  armor: 'veh', r: 1.3, from: 'factory',  time: 10, muzzle: 1.1 },
  // race units (only buildable by that race)
  orb:       { name: 'Orb Glider', cost: 510, shield: 0.3, hp: 220, speed: 6.5, range: 11, dmg: 26, rof: 1.4, weapon: 'rocket', armor: 'veh', r: 1.0, from: 'factory', time: 8, muzzle: 0.2, fly: 3.6, race: 'BlueAvian', age: 1, air: 1 },
  shifter:   { name: 'Shapeshifter', cost: 175, hp: 120, speed: 4.0, range: 8, dmg: 16, rof: 1.0, weapon: 'bullet', armor: 'inf', r: 0.5, from: 'barracks', time: 6, muzzle: 0.8, race: 'Reptilian', air: 0.5 },
  berserker: { name: 'Berserker', cost: 180, hp: 175, speed: 4.4, range: 1.8, dmg: 22, rof: 0.8, weapon: 'bullet', armor: 'inf', r: 0.55, from: 'barracks', time: 5, melee: true, race: 'Nordic' },
  swarmling: { name: 'Swarmling', cost: 100, hp: 80, speed: 5.2, range: 1.5, dmg: 8, rof: 0.6, weapon: 'bullet', armor: 'inf', r: 0.45, from: 'barracks', time: 2.2, melee: true, race: 'Mantis' },
  queen:     { name: 'Hive Queen', cost: 1500, hp: 1400, speed: 2.4, range: 7, dmg: 45, rof: 2.2, weapon: 'shell', armor: 'veh', r: 1.6, from: 'factory', time: 18, muzzle: 2.2, race: 'Mantis', age: 2, limit: 1 },
  warlord:   { name: 'Winged Warlord', cost: 650, hp: 620, speed: 4.2, range: 9.5, dmg: 36, rof: 1.3, weapon: 'bullet', armor: 'inf', r: 0.75, from: 'barracks', time: 10, muzzle: 1.2, air: 0.8, race: 'Anunnaki', limit: 2 },
  harvester: { name: 'Harvester', cost: 700, hp: 750, speed: 4.2, range: 0,  dmg: 0,  rof: 1,   weapon: null,     armor: 'veh', r: 1.4, from: 'factory',  time: 12, cap: 300 },
};
export const MULT = {
  bullet: { inf: 1.0, veh: 0.66, bld: 0.3 },
  rocket: { inf: 0.5, veh: 1.5, bld: 1.2 },
  shell:  { inf: 0.6, veh: 1.0, bld: 1.0 },
};
// Ages: everyone starts in Planetfall. Bonuses are cumulative multipliers applied to unit stats / harvesting.
export const AGES = [
  { name: 'Planetfall',        clip: null,                                          hp: 1.00, dmg: 1.00, range: 1.00, harvest: 1.00, tankTierCap: 0 },
  { name: 'Bronze Forge',      clip: 'CUT_AgeTransition_Colony_01.mp4',            hp: 1.08, dmg: 1.08, range: 1.00, harvest: 1.12, tankTierCap: 0 },
  { name: 'Industrial Steel',  clip: 'CUT_AgeTransition_Interstellar_01.mp4',      hp: 1.16, dmg: 1.15, range: 1.00, harvest: 1.22, tankTierCap: 1 },
  { name: 'Starfall Singularity', clip: 'CUT_AgeTransition_GalacticDominion_01.mp4', hp: 1.28, dmg: 1.25, range: 1.10, harvest: 1.35, tankTierCap: 2 },
];
export const LANDMARKS = ['lm_colony', 'lm_interstellar', 'lm_dominion'];
export const WONDER_HOLD = 420; // seconds a completed Wonder must survive

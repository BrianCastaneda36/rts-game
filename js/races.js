// Wave 1 races, drawn from real-world UFO / contact lore. Each race modifies base stats and adds unique units.
export const RACE_KEYS = ['BlueAvian', 'Reptilian', 'Nordic', 'Mantis', 'Anunnaki'];
export const RACES = {
  BlueAvian: {
    name: 'Blue Avians', icon: '🪶', clip: 'CUT_RaceIntro_BlueAvian_01.mp4',
    lore: 'Tall, blue-feathered beings of the "Sphere Being Alliance" contact lore, said to travel in luminous orbs.',
    perk: 'Swift and far-sighted: +15% unit speed (not harvesters), +10% weapon range, +4 sight (auto-target radius). Orb Gliders carry a regenerating shield.',
    speed: 1.15, range: 1.10, sight: 4, hp: 1.0, dmg: 1.0, defNames: { turret: 'Light-Lance Turret', aaturret: 'Twin Lance AA', wall: 'Crystal Wall', gate: 'Crystal Gate' }, units: ['orb'],
  },
  Reptilian: {
    name: 'Reptilians', icon: '🦎', clip: 'CUT_RaceIntro_Reptilian_01.mp4',
    lore: 'Shape-shifting reptoids of conspiracy lore, said to hide among us wearing borrowed faces.',
    perk: 'Regeneration: units heal 1.5% HP/s (buildings 0.5%) after 4 s without damage.',
    speed: 1.0, range: 1.0, sight: 0, hp: 1.05, dmg: 1.0, regen: 0.015, defNames: { turret: 'Acid Bulb Turret', aaturret: 'Spore Flak', wall: 'Scale Wall', gate: 'Scale Gate' }, units: ['shifter'],
  },
  Nordic: {
    name: 'Nordics', icon: '🪓', clip: 'CUT_RaceIntro_Nordic_01.mp4',
    lore: 'Tall, fair "Nordic aliens" of 1950s contactee accounts, cast here as star-faring raiders in Viking style.',
    perk: 'Raiders: hits on enemy refineries / harvesters steal credits (max 15% of the victim\'s bank per raid, one raid per enemy per minute; Berserkers plunder 2x the damage they deal). +15% infantry HP.',
    speed: 1.0, range: 1.0, sight: 0, hp: 1.0, infHp: 1.15, dmg: 1.0, raid: true, defNames: { turret: 'Rune Ballista', aaturret: 'Rune Flak', wall: 'Runestone Wall', gate: 'Longhall Gate' }, units: ['berserker'],
  },
  Mantis: {
    name: 'Mantis Beings', icon: '🦗', clip: 'CUT_RaceIntro_Mantis_01.mp4',
    lore: 'Insectoid "mantis" entities from abduction testimony, described as a cold, hive-minded intelligence.',
    perk: 'Hive: 15% faster production, +5% unit speed, +5% damage, cheap Swarmlings, and a Hive Queen that births and heals the swarm. -10% HP.',
    speed: 1.05, range: 1.0, sight: 0, hp: 0.9, dmg: 1.05, prod: 1.15, defNames: { turret: 'Claw-Spine Launcher', aaturret: 'Spine Array', wall: 'Chitin Wall', gate: 'Chitin Gate' }, units: ['swarmling', 'queen'],
  },
  Anunnaki: {
    name: 'Anunnaki', icon: '🦅', clip: null,
    lore: 'Ancient winged star-lords of Mesopotamian myth, descending in gilded bronze armour.',
    perk: 'Solar Dominion: +10% unit HP, +8% damage, +2 sight, and the Bronze Winged Warlord hero unit.',
    speed: 1.0, range: 1.0, sight: 2, hp: 1.10, dmg: 1.08, defNames: { turret: 'Solar Obelisk', aaturret: 'Sun-Lance AA', wall: 'Ziggurat Wall', gate: 'Ziggurat Gate' }, units: ['warlord'],
  },
};
export const randomRace = () => RACE_KEYS[Math.floor(Math.random() * RACE_KEYS.length)];
export const VAULT_CUT = 0.6; // each completed Vault multiplies stolen credits by 0.6 (max 2 vaults -> 36%)

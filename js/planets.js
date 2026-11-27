// Planet definitions for the space venture: terrain style, palette, sky, resource, disasters, faction.
export const RES = {
  credits: { name: 'Credits', icon: '💲', color: '#ffd76a' },
  ice: { name: 'Ice crystals', icon: '❄', color: '#9fe8ff' },
  plasma: { name: 'Plasma gas', icon: '⚛', color: '#ff7bff' },
  metals: { name: 'Rare metals', icon: '⛓', color: '#d8dde8' },
};
const CORNERS = [{ x: -60, z: 60 }, { x: 60, z: -60 }, { x: 60, z: 60 }, { x: -60, z: -60 }];
const OFF_ORE = [{ x: -30, z: 30 }, { x: 30, z: -30 }, { x: 30, z: 30 }, { x: -30, z: -30 }, { x: 0, z: 55 }, { x: 0, z: -55 }];
export const PLANETS = [
  {
    name: 'Terra Prime', desc: 'Temperate home world. Rich ore, forests and lakes.', res: 'credits', style: 'home', gx: 0.2, gy: 0.62, size: 34,
    flats: CORNERS, ore: [{ x: -36, z: 36 }, { x: 36, z: -36 }, { x: 0, z: 0 }, { x: -55, z: -30 }, { x: 55, z: 30 }],
    pal: { grass: [0.20, 0.33, 0.11], dry: [0.38, 0.42, 0.18], dark: [0.15, 0.26, 0.09], dirt: [0.40, 0.31, 0.20], rock: [0.36, 0.34, 0.32], rock2: [0.52, 0.5, 0.46], snow: [0.88, 0.9, 0.93], sand: [0.74, 0.66, 0.47], wet: [0.45, 0.42, 0.33], deep: [0.22, 0.27, 0.25], oreSoil: [0.48, 0.36, 0.16] },
    water: { color: 0x1b4a63, emissive: 0x000000, rough: 0.06, opacity: 0.82, level: -2.2 }, liquid: 'water',
    sky: { top: '#2f62a0', mid: '#8fbbe3', hor: '#d9e6ee', ground: '#5d6852', clouds: 0.7, stars: 0, sun: '#fff6dc', moon: false, ring: false },
    fog: 0xb7cde0, sun: 0xfff1dc, sunI: 3.0, hemi: [0xcfe4ff, 0x5a5a40, 0.9], veg: 'forest', oreC: { color: 0xffc23a, em: 0xff9a10 },
    disasters: ['earthquake', 'storm', 'flood', 'meteor'], grade: { sat: 1.08, contrast: 1.05, tint: [1.0, 1.0, 1.0] }, ui: '#6fb7ff',
  },
  {
    name: 'Glacius', desc: 'Frozen moon. Ice crystal fields, frozen seas, brutal ice quakes.', res: 'ice', style: 'ridges', gx: 0.48, gy: 0.25, size: 26,
    faction: 'Frost Collective', flats: [...CORNERS, { x: 0, z: 0 }], ore: OFF_ORE,
    pal: { grass: [0.80, 0.86, 0.92], dry: [0.70, 0.78, 0.86], dark: [0.62, 0.70, 0.80], dirt: [0.55, 0.60, 0.68], rock: [0.32, 0.36, 0.44], rock2: [0.48, 0.54, 0.64], snow: [0.96, 0.98, 1.0], sand: [0.78, 0.86, 0.94], wet: [0.58, 0.70, 0.82], deep: [0.30, 0.45, 0.58], oreSoil: [0.55, 0.78, 0.92] },
    water: { color: 0x9cc8e0, emissive: 0x0a1a2a, rough: 0.25, opacity: 0.93, level: -2.2 }, liquid: 'ice',
    sky: { top: '#0b2140', mid: '#3d7aa8', hor: '#bfe3f2', ground: '#8aa0b4', clouds: 0.35, stars: 0.5, sun: '#e8f6ff', moon: true, ring: false, aurora: true },
    fog: 0xc6dceb, sun: 0xe6f2ff, sunI: 2.4, hemi: [0xd6ecff, 0x6a7a8a, 1.1], veg: 'ice', oreC: { color: 0x8fefff, em: 0x30c8ff },
    disasters: ['icequake', 'storm', 'asteroids'], grade: { sat: 0.92, contrast: 1.08, tint: [0.92, 0.98, 1.08] }, ui: '#9fe8ff',
  },
  {
    name: 'Vulcara', desc: 'Volcanic world of basalt and lava rivers. Plasma vents, toxic gas storms.', res: 'plasma', style: 'crags', gx: 0.78, gy: 0.5, size: 30,
    faction: 'Ember Syndicate', flats: [...CORNERS, { x: 0, z: 0 }], ore: OFF_ORE,
    pal: { grass: [0.16, 0.13, 0.12], dry: [0.24, 0.18, 0.15], dark: [0.10, 0.08, 0.08], dirt: [0.30, 0.20, 0.14], rock: [0.20, 0.18, 0.18], rock2: [0.34, 0.28, 0.26], snow: [0.42, 0.38, 0.36], sand: [0.45, 0.22, 0.10], wet: [0.6, 0.25, 0.06], deep: [0.9, 0.35, 0.05], oreSoil: [0.45, 0.16, 0.40] },
    water: { color: 0xff5a10, emissive: 0xff3a00, rough: 0.6, opacity: 1.0, level: -2.0 }, liquid: 'lava',
    sky: { top: '#12060a', mid: '#4a1410', hor: '#c2501c', ground: '#2a1410', clouds: 0.5, stars: 0.7, sun: '#ffb070', moon: false, ring: true, ash: true },
    fog: 0x6a3020, sun: 0xffb27a, sunI: 2.2, hemi: [0xff9a70, 0x301010, 0.8], veg: 'vents', oreC: { color: 0xff50ff, em: 0xd020ff },
    disasters: ['gasstorm', 'asteroids', 'earthquake'], grade: { sat: 1.15, contrast: 1.12, tint: [1.1, 0.95, 0.88] }, ui: '#ff7bff',
  },
  {
    name: 'Ferros', desc: 'Rust-red mesas over acid lakes. Rare metal deposits, radiation zones.', res: 'metals', style: 'mesas', gx: 0.56, gy: 0.8, size: 28,
    faction: 'Iron Remnant', flats: [...CORNERS, { x: 0, z: 0 }], ore: OFF_ORE,
    pal: { grass: [0.52, 0.30, 0.18], dry: [0.62, 0.40, 0.24], dark: [0.42, 0.24, 0.15], dirt: [0.45, 0.30, 0.22], rock: [0.38, 0.24, 0.18], rock2: [0.58, 0.38, 0.28], snow: [0.75, 0.6, 0.5], sand: [0.70, 0.52, 0.34], wet: [0.40, 0.42, 0.20], deep: [0.25, 0.40, 0.18], oreSoil: [0.55, 0.56, 0.60] },
    water: { color: 0x58c040, emissive: 0x153a05, rough: 0.12, opacity: 0.85, level: -2.2 }, liquid: 'acid',
    sky: { top: '#2a1838', mid: '#8a5a6a', hor: '#e8b090', ground: '#5a3828', clouds: 0.4, stars: 0.3, sun: '#fff0c0', moon: true, ring: false },
    fog: 0xcf9c80, sun: 0xffe2b0, sunI: 2.8, hemi: [0xffd8c0, 0x503020, 0.9], veg: 'spires', oreC: { color: 0xd8e0f0, em: 0x6080a0 },
    disasters: ['radiation', 'asteroids', 'storm'], grade: { sat: 1.0, contrast: 1.1, tint: [1.08, 0.98, 0.9] }, ui: '#e8b090',
  },
];
for (const p of PLANETS) p.craters = [];
export const HOME = 0;

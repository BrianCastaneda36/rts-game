import { makeHoloRingTexture, makeMoltenCraterTexture } from './vfx-atmosphere.js';
// Starfall v47 — Living Faction Sandbox Systems Engine
// Generational Eras, Bio-Farms, Diplomacy & Trade Convoys, Raid & Extract / VIP Brig,
// Standard vs Irreversible Fringe Science, 3-Tier Alien Evolution, Dynamic Starfall Galaxy Events.
import { THREE } from './T.js';
import { AGES, TEAM_COLORS, TEAM_NAMES } from './defs.js';
import { AGES_ERAS } from './ages-defs.js';
import { heightAt } from './terrain.js';

export const V47_ERAS = [
  {
    index: 0, id: 'primal', name: 'Planetfall', subtitle: 'Stone / Primal Age',
    cost: null,
    bonuses: { hp: 1.0, dmg: 1.0, harvest: 1.0 },
    unlocks: [['BLD', 'Bio-Farm'], ['SYS', 'Pillage'], ['SYS', 'Evolution Tier 1']]
  },
  {
    index: 1, id: 'bronze_iron', name: 'Bronze Forge', subtitle: 'Bronze / Iron Age',
    cost: { credits: 1200, bioFood: 200, science: 60 },
    bonuses: { hp: 1.08, dmg: 1.08, harvest: 1.12 },
    unlocks: [['BLD', 'Trade Convoys'], ['BLD', 'Science Lab'], ['BLD', 'Detention Brig'], ['SYS', 'Diplomacy']]
  },
  {
    index: 2, id: 'industrial', name: 'Industrial Steel', subtitle: 'Industrial Age',
    cost: { credits: 2400, bioFood: 450, science: 150 },
    bonuses: { hp: 1.16, dmg: 1.15, harvest: 1.22 },
    unlocks: [['SYS', 'Fringe Science'], ['SYS', 'Raid & Extract'], ['UNIT', 'Evolution Tier 2'], ['UNIT', 'Tank Mk II']]
  },
  {
    index: 3, id: 'orbital_galactic', name: 'Starfall Singularity', subtitle: 'Orbital / Galactic Age',
    cost: { credits: 4000, bioFood: 800, science: 280 },
    bonuses: { hp: 1.28, dmg: 1.25, harvest: 1.35 },
    unlocks: [['BLD', 'Galactic Wonder'], ['UNIT', 'Evolution Tier 3'], ['UNIT', 'Tank Mk III'], ['SYS', 'Orbital Drops']]
  }
];

export const STANDARD_SCIENCE = [
  { id: 'sci_war_1', name: 'Targeting Optics', branch: 'Warfare', cost: { credits: 350, science: 40 }, desc: '+10% weapon damage across all combat units.', effects: { dmg: 1.10 } },
  { id: 'sci_hull_1', name: 'Reinforced Armor', branch: 'Hull', cost: { credits: 350, science: 40 }, desc: '+12% max HP on infantry, vehicles, and starships.', effects: { hp: 1.12 } },
  { id: 'sci_eco_1', name: 'Bio-Hydroponics', branch: 'Economy', cost: { credits: 300, science: 35 }, desc: '+30% Bio-Farm yield and +15% harvester intake.', effects: { bioYield: 1.30, harvest: 1.15 } },
  { id: 'sci_hull_2', name: 'Orbital Shields', branch: 'Hull', cost: { credits: 650, science: 75 }, desc: '+20% shield capacity and passive out-of-combat repair.', effects: { shield: 1.20, regen: 0.01 } },
  { id: 'sci_war_2', name: 'Plasma Optics', branch: 'Warfare', cost: { credits: 750, science: 90 }, desc: '+12% weapon damage and +10% firing range.', effects: { dmg: 1.12, range: 1.10 } },
  { id: 'sci_eco_2', name: 'Convoy Logistics', branch: 'Economy', cost: { credits: 600, science: 70 }, desc: '+35% Trade Convoy payouts and faster convoy transit.', effects: { convoyBonus: 1.35 } }
];

export const FRINGE_NODES_BY_RACE = {
  avian: [
    {
      id: 'fringe_avian_severed_sky', name: 'Severed Sky', cost: { credits: 900, science: 80 },
      gain: 'Sky Reavers: +65% weapon DMG & +25% move speed',
      loss: 'PERMANENT: Disables shield regeneration on all units',
      sacrifices: [{ what: 'Shield regeneration disabled forever' }],
      grants: [{ name: 'Sky Reavers (+65% DMG, +25% SPD)' }],
      mod: { dmg: 1.65, speed: 1.25, noShieldRegen: true }
    },
    {
      id: 'fringe_avian_blind_choir', name: 'Blind Choir', cost: { credits: 900, science: 80 },
      gain: 'Choir of Echoes: +45% squad fire-rate aura & +35% HP',
      loss: 'PERMANENT: -35% Bio-Farm yield & locks Trade Pacts',
      sacrifices: [{ what: 'Bio-Farm yield -35% & Trade Pacts locked' }],
      grants: [{ name: 'Choir of Echoes (+45% ROF, +35% HP)' }],
      mod: { hp: 1.35, rof: 1.45, bioPenalty: 0.65, lockTrade: true }
    },
    {
      id: 'fringe_avian_fallen_wings', name: 'Fallen Wings', cost: { credits: 1400, science: 120 },
      gain: 'Seraph Engine: +80% armor HP & explosive plasma salvos',
      loss: 'PERMANENT: Sacrifices aerial stealth & cloak bonuses',
      sacrifices: [{ what: 'Aerial stealth & cloak permanently sacrificed' }],
      grants: [{ name: 'Seraph Engine (+80% HP, Plasma Salvos)' }],
      mod: { hp: 1.80, dmg: 1.35, noStealth: true }
    }
  ],
  reptilian: [
    {
      id: 'fringe_rept_cold_blood', name: 'Cold Blood', cost: { credits: 900, science: 80 },
      gain: 'Acid Brood: +65% combat power & corrosive armor melt',
      loss: 'PERMANENT: Sacrifices 1.5%/s unit regeneration',
      sacrifices: [{ what: 'Unit regeneration 1.5% HP/s lost forever' }],
      grants: [{ name: 'Acid Brood (+65% DMG, Corrosive)' }],
      mod: { dmg: 1.65, noRegen: true }
    },
    {
      id: 'fringe_rept_true_face', name: 'True Face', cost: { credits: 900, science: 80 },
      gain: 'Trueform Tyrants: +55% HP & +40% melee/weapon fury',
      loss: 'PERMANENT: Sacrifices Stealth/Disguise & Bio-Farm yield',
      sacrifices: [{ what: 'Disguise & stealth permanently sacrificed' }],
      grants: [{ name: 'Trueform Tyrants (+55% HP, +40% DMG)' }],
      mod: { hp: 1.55, dmg: 1.40, noStealth: true }
    },
    {
      id: 'fringe_rept_molted_stone', name: 'Molted Stone', cost: { credits: 1400, science: 120 },
      gain: 'World Serpent: +75% armor HP & seismic shockwaves',
      loss: 'PERMANENT: Building auto-regeneration permanently lost',
      sacrifices: [{ what: 'Building regeneration lost forever' }],
      grants: [{ name: 'World Serpent (+75% HP, Seismic)' }],
      mod: { hp: 1.75, dmg: 1.25 }
    }
  ],
  nordic: [
    {
      id: 'fringe_nordic_forsaken_plunder', name: 'Forsaken Plunder', cost: { credits: 900, science: 80 },
      gain: 'Rune Cannon: +65% weapon DMG & long-range rail salvo',
      loss: 'PERMANENT: Sacrifices raid credit-stealing perk',
      sacrifices: [{ what: 'Raid credit-stealing perk lost forever' }],
      grants: [{ name: 'Rune Cannon (+65% DMG, Rail Salvo)' }],
      mod: { dmg: 1.65, range: 1.15 }
    },
    {
      id: 'fringe_nordic_blood_oath', name: 'Blood Oath', cost: { credits: 900, science: 80 },
      gain: 'Oathsworn Einherjar: +50% fire rate & berserk speed',
      loss: 'PERMANENT: Disables shields on infantry units',
      sacrifices: [{ what: 'Infantry shields permanently disabled' }],
      grants: [{ name: 'Oathsworn Einherjar (+50% ROF & SPD)' }],
      mod: { dmg: 1.50, speed: 1.25, noShieldRegen: true }
    },
    {
      id: 'fringe_nordic_burned_fleet', name: 'Burned Fleet', cost: { credits: 1400, science: 120 },
      gain: 'Starfall Longship: +75% unit HP & +45% siege power',
      loss: 'PERMANENT: Locks out Trade Diplomacy permanently',
      sacrifices: [{ what: 'Trade Diplomacy permanently locked' }],
      grants: [{ name: 'Starfall Longship (+75% HP, +45% Siege)' }],
      mod: { hp: 1.75, dmg: 1.45, lockTrade: true }
    }
  ],
  mantis: [
    {
      id: 'fringe_mantis_culled_swarm', name: 'Culled Swarm', cost: { credits: 900, science: 80 },
      gain: 'Praetorian Mantis: +70% combat power & heavy chitin',
      loss: 'PERMANENT: Sacrifices Bio-Farm yield (-40%)',
      sacrifices: [{ what: 'Swarm Bio-Farm yield permanently reduced' }],
      grants: [{ name: 'Praetorian Mantis (+70% DMG, Heavy Chitin)' }],
      mod: { dmg: 1.70, hp: 1.35, bioPenalty: 0.60 }
    },
    {
      id: 'fringe_mantis_silent_queen', name: 'Silent Queen', cost: { credits: 900, science: 80 },
      gain: 'Psionic Queen: +45% squad damage aura & range',
      loss: 'PERMANENT: Locks out Trade Diplomacy permanently',
      sacrifices: [{ what: 'Hive healing & Trade Diplomacy locked' }],
      grants: [{ name: 'Psionic Queen (+45% Squad Aura)' }],
      mod: { dmg: 1.45, range: 1.15, lockTrade: true }
    },
    {
      id: 'fringe_mantis_stilled_hive', name: 'Stilled Hive', cost: { credits: 1400, science: 120 },
      gain: 'Chrysalis Titan: +80% HP & apex carapace',
      loss: 'PERMANENT: Sacrifices 15% faster production perk',
      sacrifices: [{ what: '15% faster production perk lost forever' }],
      grants: [{ name: 'Chrysalis Titan (+80% HP, Apex Carapace)' }],
      mod: { hp: 1.80, dmg: 1.30 }
    }
  ]
};

const VIP_NAMES = ['Archon Valerius', 'Warlord Krax', 'Jarl Fenris', 'Prime Broodlord'];
const RELIC_NAMES = [
  { id: 'relic_plasma', name: 'Solaris Plasma Core', bonus: '+12% Weapon DMG', stat: 'dmg', mult: 1.12 },
  { id: 'relic_aegis', name: 'Aegis Void Plate', bonus: '+15% Armor HP', stat: 'hp', mult: 1.15 },
  { id: 'relic_drive', name: 'Singularity Slipdrive', bonus: '+12% Unit Speed', stat: 'speed', mult: 1.12 },
  { id: 'relic_optics', name: 'Starfall Targeting Matrix', bonus: '+10% Firing Range', stat: 'range', mult: 1.10 }
];
const EVO_COLOR = { avian: 0x38bdf8, reptilian: 0xa3e635, nordic: 0xf8fafc, mantis: 0xfb923c };
const EVO_TRAITS = {
  avian: { 2: ['+15% HP', '+12% Range', 'Wing-Light Halo'], 3: ['+32% HP', '+25% DMG', 'Solar Crest Aura'] },
  reptilian: { 2: ['+18% HP', 'Regen +1%/s', 'Dorsal Horn Ridge'], 3: ['+36% HP', '+28% DMG', 'Magma-Crack Scales'] },
  nordic: { 2: ['+16% HP', '+15% DMG', 'Cyber-Rune Mantle'], 3: ['+34% HP', '+30% DMG', 'Valkyrie Overdrive'] },
  mantis: { 2: ['+14% DMG', '+12% SPD', 'Lengthened Scythes'], 3: ['+30% DMG', '+20% SPD', 'Apex Bio-Cleave'] }
};

function raceKey(raceStr) {
  const s = String(raceStr || 'BlueAvian').toLowerCase();
  if (s.includes('rept')) return 'reptilian';
  if (s.includes('nord')) return 'nordic';
  if (s.includes('mant')) return 'mantis';
  return 'avian';
}
function emit(name, detail) {
  try { window.dispatchEvent(new CustomEvent(name, { detail })); } catch (e) {}
}

export class SandboxSystems {
  constructor(game) {
    this.g = game;
    this.race = raceKey(game.slots[game.me] && game.slots[game.me].race);
    this.overlays = null;

    for (let i = 0; i < game.teams.length; i++) {
      const tm = game.teams[i];
      tm.bioFood = 300;
      tm.science = 120;
      tm.starfallOre = 150;
      tm.standardTechs = [];
      tm.fringeTechs = [];
      tm.tradeLocked = false;
      tm.statMult = { hp: 1, dmg: 1, speed: 1, range: 1, bioYield: 1, convoyBonus: 1 };
    }

    this.diplomacy = {};
    for (let i = 0; i < game.slots.length; i++) {
      if (i === game.me) continue;
      this.diplomacy[i] = {
        team: i,
        name: game.slots[i].name || TEAM_NAMES[i],
        race: raceKey(game.slots[i].race),
        stance: 'neutral',
        relation: 10,
        convoysCompleted: 0
      };
    }

    this.convoys = [];
    this.vips = [];
    this.vaultRelics = [];
    this.capturedVips = [];
    this.trophies = [];
    this.activeExtractions = [];
    this.eventCraters = [];
    this.activeEvent = null;
    this._nextEventAt = 95;
    this._econAccum = 0;
    this._evolvedCount = 0;

    if (window.SFSandboxOverlays) {
      this.overlays = window.SFSandboxOverlays.mount({ race: this.race, autoLockin: false });
    }

    this._onFringeCommit = ev => {
      const nodeId = ev.detail && ev.detail.nodeId;
      if (nodeId) this.commitFringeTech(nodeId, true);
    };
    window.addEventListener('sf:fringe-commit-request', this._onFringeCommit);

    this._onKeyDown = ev => {
      if (ev.code === 'KeyE' && this.g.dc && this.g.dc.active && this.g.dc.unit) {
        this._tryDirectControlExtract(this.g.dc.unit);
      }
    };
    window.addEventListener('keydown', this._onKeyDown);

    this._spawnVipsAndRelics();
    this._exposeQAHooks();
  }

  _spawnVipsAndRelics() {
    const g = this.g;
    for (let t = 0; t < g.slots.length; t++) {
      const cy = g.getCY(t);
      if (!cy) continue;
      const rk = raceKey(g.slots[t].race);
      const col = TEAM_COLORS[t] || 0x38bdf8;
      const vx = cy.pos.x + (t === 0 ? 6.5 : -6.5);
      const vz = cy.pos.z + (t === 0 ? 5.5 : -5.5);
      const vy = g.isSpaceMode ? (cy.pos.y || 0) : heightAt(vx, vz);

      const vipGrp = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.65, 2.2, 8),
        new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.35, metalness: 0.5, roughness: 0.3 })
      );
      body.position.y = 1.1;
      const crown = new THREE.Mesh(
        new THREE.TorusGeometry(0.95, 0.1, 8, 24),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      crown.rotation.x = Math.PI / 2;
      crown.position.y = 2.6;
      const halo = new THREE.Mesh(
        new THREE.RingGeometry(1.1, 1.4, 24),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.08;
      vipGrp.add(body, crown, halo);
      vipGrp.position.set(vx, vy, vz);
      g.scene.add(vipGrp);

      this.vips.push({
        id: 'vip_' + t,
        name: VIP_NAMES[t % VIP_NAMES.length],
        team: t, race: rk, pos: vipGrp.position, mesh: vipGrp, crown,
        captured: false, ransomStatus: 'free'
      });

      const relicDef = RELIC_NAMES[t % RELIC_NAMES.length];
      const relGrp = new THREE.Group();
      const ped = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.85, 0),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.7, metalness: 0.6, roughness: 0.2 })
      );
      ped.position.y = 1.4;
      relGrp.add(ped);
      const rx = cy.pos.x + (t === 0 ? -6.5 : 6.5);
      const rz = cy.pos.z + (t === 0 ? 4.5 : -4.5);
      const ry = g.isSpaceMode ? (cy.pos.y || 0) : heightAt(rx, rz);
      relGrp.position.set(rx, ry, rz);
      g.scene.add(relGrp);

      this.vaultRelics.push({ ...relicDef, team: t, pos: relGrp.position, mesh: relGrp, crystal: ped, looted: false });
    }
  }

  getRaceFringeNodes() {
    return FRINGE_NODES_BY_RACE[this.race] || FRINGE_NODES_BY_RACE.avian;
  }

  canAdvanceEra(teamIdx = this.g.me) {
    if (this.g.isAgesMode) return { ok: false, reason: 'Build a landmark to advance' };
    const tm = this.g.teams[teamIdx];
    const nextAge = (tm.age || 0) + 1;
    if (nextAge >= V47_ERAS.length) return { ok: false, reason: 'Max Era Reached' };
    const era = V47_ERAS[nextAge];
    const c = era.cost;
    if (tm.credits < c.credits) return { ok: false, reason: 'Needs $' + c.credits };
    if (tm.bioFood < c.bioFood) return { ok: false, reason: 'Needs ' + c.bioFood + ' Bio' };
    if (tm.science < c.science) return { ok: false, reason: 'Needs ' + c.science + ' Sci' };
    return { ok: true, era };
  }

  advanceEra(teamIdx = this.g.me, free = false) {
    if (this.g.isAgesMode) return false; // Ages mode advances through landmarks.
    const tm = this.g.teams[teamIdx];
    const nextAge = (tm.age || 0) + 1;
    if (nextAge >= V47_ERAS.length) return false;
    const era = V47_ERAS[nextAge];
    if (!free) {
      const chk = this.canAdvanceEra(teamIdx);
      if (!chk.ok) return false;
      tm.credits -= era.cost.credits;
      tm.bioFood -= era.cost.bioFood;
      tm.science -= era.cost.science;
    }
    tm.age = nextAge;
    this.g.tdefs[teamIdx] = this.g.makeDefs(this.g.mods[teamIdx], nextAge, teamIdx);
    for (const e of this.g.entities) {
      if (e.dead || e.team !== teamIdx) continue;
      if (!e.isBuilding) {
        e.maxHp = Math.round(e.maxHp * 1.08);
        e.hp = Math.min(e.maxHp, e.hp + Math.round(e.maxHp * 0.15));
      } else if (e.type === 'cy' && e.mesh) {
        this._addHqEraAccent(e, nextAge);
      }
    }
    const legacyName = (AGES[nextAge] && AGES[nextAge].name) || era.name;
    emit('sf:era-advance', {
      team: teamIdx, era: nextAge, eraName: era.name, legacyName,
      race: this.race, isLocal: teamIdx === this.g.me, unlocks: era.unlocks
    });
    if (this.g.ui) this.g.ui.alert('ERA ' + (nextAge + 1) + ': ' + era.name.toUpperCase(), 'good');
    return true;
  }

  _addHqEraAccent(cy, age) {
    if (!cy.mesh) return;
    const colors = [0x60a5fa, 0xf59e0b, 0x38bdf8, 0xe879f9];
    const col = colors[age] || 0x38bdf8;
    const r = 4.6 + age * 0.55;
    const grp = new THREE.Group();
    grp.name = 'sfEraRing';
    const outer = new THREE.Mesh(
      new THREE.RingGeometry(r * 0.86, r * 1.04, 48),
      new THREE.MeshBasicMaterial({ map: makeHoloRingTexture(), color: col, transparent: true, opacity: 0.82, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = 0.28 + age * 0.22;
    const inner = new THREE.Mesh(
      new THREE.RingGeometry(r * 0.68, r * 0.80, 36),
      new THREE.MeshBasicMaterial({ map: makeHoloRingTexture(), color: 0xffffff, transparent: true, opacity: 0.42, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = 0.34 + age * 0.22;
    grp.add(outer, inner);
    grp.userData = { outer, inner };
    cy.mesh.add(grp);
    if (!this._eraRings) this._eraRings = [];
    this._eraRings.push(grp);
  }

  setDiplomacyStance(targetTeam, stance) {
    const d = this.diplomacy[targetTeam];
    if (!d) return false;
    const tm = this.g.teams[this.g.me];
    if ((stance === 'trade' || stance === 'allied') && tm.tradeLocked) {
      if (this.g.ui) this.g.ui.alert('Trade Diplomacy permanently locked by Fringe Science', 'bad');
      return false;
    }
    const prev = d.stance;
    d.stance = stance;
    if (stance === 'trade') d.relation = Math.max(d.relation, 45);
    if (stance === 'allied') d.relation = Math.max(d.relation, 80);
    if (stance === 'hostile') d.relation = Math.min(d.relation, -60);
    emit('sf:diplomacy-stance-changed', { team: this.g.me, targetTeam, from: prev, to: stance });
    if (this.g.ui) this.g.ui.alert('Diplomacy: ' + d.name + ' -> ' + stance.toUpperCase(), stance === 'hostile' ? 'bad' : 'good');
    return true;
  }

  dispatchConvoy(targetTeam) {
    const tm = this.g.teams[this.g.me];
    if (tm.tradeLocked) {
      if (this.g.ui) this.g.ui.alert('Trade Convoys disabled by Fringe Science', 'bad');
      return false;
    }
    const keys = Object.keys(this.diplomacy).map(Number);
    const dstTeam = targetTeam !== undefined ? targetTeam : (keys.length ? keys[0] : 1);
    const d = this.diplomacy[dstTeam];
    if (d && d.stance === 'hostile') d.stance = 'trade';
    const srcCy = this.g.getCY(this.g.me);
    const dstCy = this.g.getCY(dstTeam);
    if (!srcCy || !dstCy) return false;

    const grp = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.75, 2.8),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.45, metalness: 0.5, roughness: 0.3 })
    );
    hull.position.y = 1.6;
    const pod = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.5, 1.4),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    pod.position.set(0, 2.1, -0.2);
    grp.add(hull, pod);
    grp.position.copy(srcCy.pos);
    this.g.scene.add(grp);

    const convoy = {
      id: 'convoy_' + (this.convoys.length + 1),
      fromTeam: this.g.me, toTeam: dstTeam,
      start: srcCy.pos.clone(), end: dstCy.pos.clone(),
      progress: 0, returning: false,
      speed: 0.12 * (tm.statMult.convoyBonus || 1),
      mesh: grp
    };
    this.convoys.push(convoy);
    emit('sf:convoy-dispatched', { id: convoy.id, fromTeam: this.g.me, toTeam: dstTeam });
    if (this.g.ui) this.g.ui.alert('Trade Convoy dispatched to ' + (d ? d.name : 'Partner'), 'good');
    return true;
  }

  _tryDirectControlExtract(unit) {
    for (const v of this.vips) {
      if (v.team !== this.g.me && !v.captured && v.pos.distanceTo(unit.pos) < 12) {
        this.captureEnemyVip(v.team);
        return true;
      }
    }
    for (const r of this.vaultRelics) {
      if (r.team !== this.g.me && !r.looted && r.pos.distanceTo(unit.pos) < 12) {
        this.lootVaultRelic(r.team);
        return true;
      }
    }
    return false;
  }

  captureEnemyVip(targetTeam) {
    const vip = this.vips.find(v => v.team !== this.g.me && !v.captured && (targetTeam === undefined || v.team === targetTeam));
    if (!vip) return false;
    vip.captured = true;
    vip.ransomStatus = 'held';
    if (vip.mesh) vip.mesh.visible = false;

    const relic = this.vaultRelics.find(r => r.team === vip.team && !r.looted);
    const lootList = [{ name: vip.name + ' (VIP)', isVip: true, category: 'VIP Hostage' }];
    if (relic) {
      relic.looted = true;
      if (relic.mesh) relic.mesh.visible = false;
      this.trophies.push(relic);
      this._applyStatBonus(this.g.me, relic.stat, relic.mult);
      lootList.push({ name: relic.name, isVip: false, category: relic.bonus });
    }

    this.capturedVips.push({
      id: vip.id, name: vip.name, team: vip.team, race: vip.race, status: 'held', ransomValue: 900
    });

    const beaconId = 'ext_' + vip.id;
    emit('sf:extraction-start', {
      beaconId, team: this.g.me, pos: { x: vip.pos.x, z: vip.pos.z },
      duration: 6, loot: lootList, view: 'attacker'
    });
    this.activeExtractions.push({ beaconId, remaining: 6, loot: lootList, done: false });
    if (this.g.ui) this.g.ui.alert('VIP Captured: ' + vip.name + ' bagged for Brig!', 'good');
    return true;
  }

  lootVaultRelic(targetTeam) {
    const relic = this.vaultRelics.find(r => r.team !== this.g.me && !r.looted && (targetTeam === undefined || r.team === targetTeam));
    if (!relic) return false;
    relic.looted = true;
    if (relic.mesh) relic.mesh.visible = false;
    this.trophies.push(relic);
    this._applyStatBonus(this.g.me, relic.stat, relic.mult);
    if (this.g.ui) this.g.ui.alert('Relic Extracted: ' + relic.name + ' (' + relic.bonus + ')', 'good');
    return true;
  }

  demandRansom(vipId) {
    const held = this.capturedVips.find(v => v.status === 'held' && (!vipId || v.id === vipId));
    if (!held) return { ok: false, outcome: 'none' };
    const tm = this.g.teams[this.g.me];
    const enemyAlive = this.g.teams[held.team] && this.g.teams[held.team].alive;
    const pays = !enemyAlive || Math.random() < 0.75;
    if (pays) {
      tm.credits += held.ransomValue;
      held.status = 'ransomed';
      emit('sf:ransom-resolved', { vipId: held.id, outcome: 'paid', credits: held.ransomValue });
      if (this.g.ui) this.g.ui.alert('Ransom Paid: +$' + held.ransomValue + ' for ' + held.name, 'good');
      return { ok: true, outcome: 'paid', credits: held.ransomValue };
    } else {
      held.status = 'rescue_inbound';
      const myCy = this.g.getCY(this.g.me);
      if (myCy) {
        for (const e of this.g.entities) {
          if (!e.dead && !e.isBuilding && e.team === held.team && e.type !== 'harvester') {
            e.cmd = { type: 'amove', x: myCy.pos.x, z: myCy.pos.z };
          }
        }
      }
      emit('sf:ransom-resolved', { vipId: held.id, outcome: 'rescue_squad' });
      if (this.g.ui) this.g.ui.alert(held.name + ' faction refused ransom — RESCUE SQUAD INBOUND!', 'bad');
      return { ok: true, outcome: 'rescue_squad' };
    }
  }

  researchStandard(techId, free = false) {
    const tm = this.g.teams[this.g.me];
    if (tm.standardTechs.includes(techId)) return false;
    const node = STANDARD_SCIENCE.find(n => n.id === techId);
    if (!node) return false;
    if (!free) {
      if (tm.credits < node.cost.credits || tm.science < node.cost.science) return false;
      tm.credits -= node.cost.credits;
      tm.science -= node.cost.science;
    }
    tm.standardTechs.push(techId);
    for (const [k, v] of Object.entries(node.effects)) this._applyStatBonus(this.g.me, k, v);
    emit('sf:science-completed', { team: this.g.me, techId, name: node.name });
    if (this.g.ui) this.g.ui.alert('Science Complete: ' + node.name, 'good');
    return true;
  }

  openFringeConfirm(nodeId) {
    const nodes = this.getRaceFringeNodes();
    const node = nodes.find(n => n.id === nodeId) || nodes[0];
    if (!node) return false;
    emit('sf:fringe-confirm-open', {
      nodeId: node.id, race: this.race, title: node.name,
      sacrifices: node.sacrifices, grants: node.grants,
      cost: { credits: node.cost.credits, starfall_ore: node.cost.science }
    });
    return true;
  }

  commitFringeTech(nodeId, free = false) {
    const tm = this.g.teams[this.g.me];
    const nodes = this.getRaceFringeNodes();
    const node = nodes.find(n => n.id === nodeId) || nodes[0];
    if (!node || tm.fringeTechs.includes(node.id)) return false;
    if (!free) {
      if (tm.credits < node.cost.credits) return false;
      tm.credits -= node.cost.credits;
      tm.science = Math.max(0, tm.science - node.cost.science);
    }
    tm.fringeTechs.push(node.id);
    if (node.mod.dmg) this._applyStatBonus(this.g.me, 'dmg', node.mod.dmg);
    if (node.mod.hp) this._applyStatBonus(this.g.me, 'hp', node.mod.hp);
    if (node.mod.speed) this._applyStatBonus(this.g.me, 'speed', node.mod.speed);
    if (node.mod.range) this._applyStatBonus(this.g.me, 'range', node.mod.range);
    if (node.mod.bioPenalty) tm.statMult.bioYield *= node.mod.bioPenalty;
    if (node.mod.lockTrade) tm.tradeLocked = true;

    emit('sf:fringe-lockin', {
      team: this.g.me, race: this.race, nodeId: node.id,
      sacrifices: node.sacrifices, grants: node.grants
    });
    if (this.g.ui) this.g.ui.alert('FRINGE LOCK-IN: ' + node.name + ' (Permanent)', 'bad');
    return true;
  }

  _applyStatBonus(teamIdx, stat, mult) {
    const tm = this.g.teams[teamIdx];
    if (!tm || !mult) return;
    if (tm.statMult[stat] !== undefined) tm.statMult[stat] *= mult;
    for (const e of this.g.entities) {
      if (e.dead || e.isBuilding || e.team !== teamIdx) continue;
      if (stat === 'hp') {
        e.maxHp = Math.round(e.maxHp * mult);
        e.hp = Math.min(e.maxHp, Math.round(e.hp * mult));
      } else if (stat === 'dmg' && e.def && e.def.dmg) {
        e.def = { ...e.def, dmg: Math.round(e.def.dmg * mult) };
      } else if (stat === 'speed' && e.def && e.def.speed) {
        e.def = { ...e.def, speed: +(e.def.speed * mult).toFixed(2) };
      } else if (stat === 'range' && e.def && e.def.range) {
        e.def = { ...e.def, range: +(e.def.range * mult).toFixed(1) };
      }
    }
  }

  awardCombatXp(unit, xp) {
    if (!unit || unit.dead || unit.isBuilding) return;
    unit.evoXp = (unit.evoXp || 0) + xp;
    const curTier = unit.evoTier || 1;
    if (curTier === 1 && unit.evoXp >= 60) this._evolveUnit(unit, 2);
    else if (curTier === 2 && unit.evoXp >= 180) this._evolveUnit(unit, 3);
  }

  evolveNearestUnit(targetTier) {
    const myUnits = this.g.entities.filter(e => !e.dead && !e.isBuilding && e.team === this.g.me && e.type !== 'harvester');
    if (!myUnits.length) return null;
    let u = myUnits.find(e => this.g.selected.has(e));
    if (!u) {
      myUnits.sort((a, b) => a.pos.distanceToSquared(this.g.camTarget) - b.pos.distanceToSquared(this.g.camTarget));
      u = myUnits[0];
    }
    const cur = u.evoTier || 1;
    const next = targetTier || Math.min(3, cur + 1);
    u.evoXp = next >= 3 ? 180 : 60;
    this._evolveUnit(u, next);
    return u;
  }

  _evolveUnit(u, toTier) {
    const fromTier = u.evoTier || 1;
    if (toTier <= fromTier && fromTier >= 3) return;
    u.evoTier = toTier;
    this._evolvedCount++;
    const rk = raceKey(this.g.slots[u.team] && this.g.slots[u.team].race);
    const accent = EVO_COLOR[rk] || 0x38bdf8;

    const hpBoost = toTier === 3 ? 1.32 : 1.18;
    const dmgBoost = toTier === 3 ? 1.28 : 1.15;
    u.maxHp = Math.round(u.maxHp * hpBoost);
    u.hp = u.maxHp;
    if (u.def && u.def.dmg) u.def = { ...u.def, dmg: Math.round(u.def.dmg * dmgBoost) };

    if (u.mesh) {
      const baseScale = u.mesh.userData._baseEvoScale || u.mesh.scale.x || 1;
      u.mesh.userData._baseEvoScale = baseScale;
      u.mesh.scale.setScalar(baseScale * (toTier === 3 ? 1.42 : 1.22));
      if (!u.mesh.userData._evoAura) {
        const aura = new THREE.Mesh(
          new THREE.RingGeometry(0.85, 1.25, 20),
          new THREE.MeshBasicMaterial({ color: accent, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
        );
        aura.rotation.x = -Math.PI / 2;
        aura.position.y = 0.14;
        u.mesh.add(aura);
        u.mesh.userData._evoAura = aura;
      }
      const crest = new THREE.Mesh(
        new THREE.ConeGeometry(toTier === 3 ? 0.36 : 0.24, toTier === 3 ? 1.1 : 0.7, 5),
        new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: toTier === 3 ? 1.1 : 0.65 })
      );
      crest.position.set(0, toTier === 3 ? 2.1 : 1.65, -0.15);
      u.mesh.add(crest);
    }

    const traits = (EVO_TRAITS[rk] && EVO_TRAITS[rk][toTier]) || ['+20% HP', '+18% DMG', 'Apex Morph'];
    emit('sf:evolution-tier', {
      unitId: u.id, team: u.team, race: rk, fromTier, toTier,
      pos: { x: u.pos.x, z: u.pos.z }, isLocal: u.team === this.g.me,
      unitName: u.def ? u.def.name : u.type, unitType: u.type, traits
    });
  }

  triggerStarfallEvent(kind = 'meteor') {
    const g = this.g;
    if (kind === 'ion') {
      this.activeEvent = {
        id: 'ion', title: 'ION STORM ACTIVE',
        desc: 'Orbital ion surges disrupt enemy shields and charge Starfall capacitors (+40 Science).',
        endsAt: g.time + 22
      };
      g.teams[g.me].science += 40;
      for (const e of g.entities) {
        if (!e.dead && e.team !== g.me && e.shield) e.shield = Math.max(0, e.shield * 0.35);
      }
      emit('sf:galaxy-event-active', { id: 'ion', title: this.activeEvent.title });
    } else if (kind === 'supply') {
      this.activeEvent = {
        id: 'supply', title: 'ORBITAL SUPPLY DROP',
        desc: 'Emergency drop pod landed near command (+350 Credits, +120 Bio-Food, +45 Science).',
        endsAt: g.time + 16
      };
      g.teams[g.me].credits += 350;
      g.teams[g.me].bioFood += 120;
      g.teams[g.me].science += 45;
      emit('sf:galaxy-event-active', { id: 'supply', title: this.activeEvent.title });
    } else {
      this.activeEvent = {
        id: 'meteor', title: 'STARFALL METEOR SHOWER',
        desc: 'High-value Star-Ore meteors struck the sector! (+180 Star-Ore & harvestable craters)',
        endsAt: g.time + 24
      };
      g.teams[g.me].starfallOre += 180;
      g.teams[g.me].credits += 250;
      const cx = g.camTarget ? g.camTarget.x : 0;
      const cz = g.camTarget ? g.camTarget.z : 0;
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2 + 0.4;
        const r = 6 + i * 2.5;
        const mx = Math.max(-75, Math.min(75, cx + Math.cos(ang) * r));
        const mz = Math.max(-75, Math.min(75, cz + Math.sin(ang) * r));
        const my = g.isSpaceMode ? 0 : heightAt(mx, mz);
        const crater = new THREE.Group();
        const ring = new THREE.Mesh(
          new THREE.CircleGeometry(3.4, 28),
          new THREE.MeshBasicMaterial({ map: makeMoltenCraterTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.10;
        const ore = new THREE.Group();
        const shardMat = new THREE.MeshStandardMaterial({ color: 0xffe8c2, emissive: 0xff7a1a, emissiveIntensity: 1.45, metalness: 0.35, roughness: 0.22 });
        for (let s = 0; s < 3; s++) {
          const sh = new THREE.Mesh(new THREE.ConeGeometry(0.30 - s * 0.04, 1.35 - s * 0.22, 5), shardMat);
          const a = s * 2.1 + 0.35;
          sh.position.set(Math.cos(a) * 0.42, 0.56 - s * 0.08, Math.sin(a) * 0.42);
          sh.rotation.set((s - 1) * 0.22, a, (s - 1) * 0.16);
          ore.add(sh);
        }
        crater.add(ring, ore);
        crater.position.set(mx, my, mz);
        g.scene.add(crater);
        this.eventCraters.push({ mesh: crater, ore, expiresAt: g.time + 90 });
        if (g.fx && g.fx.explosion) g.fx.explosion(crater.position, 1.35, { debris: 6 });
      }
      emit('sf:galaxy-event-active', { id: 'meteor', title: this.activeEvent.title });
    }
    return this.activeEvent;
  }

  update(dt) {
    if (this._eraRings) {
      for (const grp of this._eraRings) {
        if (!grp.parent) continue;
        if (grp.userData.outer) grp.userData.outer.rotation.z += dt * 0.35;
        if (grp.userData.inner) grp.userData.inner.rotation.z -= dt * 0.58;
      }
    }
    const g = this.g;
    this._econAccum += dt;
    if (this._econAccum >= 1.0) {
      const step = this._econAccum;
      this._econAccum = 0;
      for (let t = 0; t < g.teams.length; t++) {
        const tm = g.teams[t];
        if (!tm.alive) continue;
        let farms = 0, labs = 0;
        for (const e of g.entities) {
          if (e.dead || !e.isBuilding || e.constructing || e.team !== t) continue;
          if (e.type === 'biofarm') farms++;
          if (e.type === 'cy' || e.type === 'factory') labs++;
        }
        tm.bioFood += (4 + farms * 14) * (tm.statMult.bioYield || 1) * step;
        tm.science += (2.5 + labs * 1.5) * step;
      }
    }

    for (let i = this.convoys.length - 1; i >= 0; i--) {
      const cv = this.convoys[i];
      cv.progress += cv.speed * dt;
      const tNorm = Math.min(1, cv.progress);
      const a = cv.returning ? cv.end : cv.start;
      const b = cv.returning ? cv.start : cv.end;
      const x = a.x + (b.x - a.x) * tNorm;
      const z = a.z + (b.z - a.z) * tNorm;
      const y = g.isSpaceMode ? 2 : heightAt(x, z) + 0.5;
      cv.mesh.position.set(x, y, z);
      cv.mesh.lookAt(b.x, y, b.z);
      if (cv.progress >= 1) {
        if (!cv.returning) { cv.returning = true; cv.progress = 0; }
        else {
          const tm = g.teams[cv.fromTeam];
          const bonus = tm.statMult.convoyBonus || 1;
          const cr = Math.round(220 * bonus);
          const bio = Math.round(90 * bonus);
          tm.credits += cr;
          tm.bioFood += bio;
          if (this.diplomacy[cv.toTeam]) {
            this.diplomacy[cv.toTeam].convoysCompleted++;
            this.diplomacy[cv.toTeam].relation = Math.min(100, this.diplomacy[cv.toTeam].relation + 10);
          }
          g.scene.remove(cv.mesh);
          this.convoys.splice(i, 1);
          emit('sf:convoy-arrived', { id: cv.id, credits: cr, bioFood: bio });
          if (cv.fromTeam === g.me && g.ui) g.ui.alert('Trade Convoy returned: +$' + cr + ' · +' + bio + ' Bio-Food', 'good');
        }
      }
    }

    const spin = dt * 1.8;
    for (const v of this.vips) if (!v.captured && v.crown) v.crown.rotation.z += spin;
    for (const r of this.vaultRelics) if (!r.looted && r.crystal) r.crystal.rotation.y += spin;
    for (const c of this.eventCraters) if (c.ore) c.ore.rotation.y += spin * 0.8;

    for (let i = this.activeExtractions.length - 1; i >= 0; i--) {
      const ex = this.activeExtractions[i];
      ex.remaining = Math.max(0, ex.remaining - dt);
      emit('sf:extraction-tick', { beaconId: ex.beaconId, remaining: ex.remaining, loaded: ex.loot.length });
      if (ex.remaining <= 0) {
        emit('sf:extraction-success', { beaconId: ex.beaconId, team: g.me, loot: ex.loot });
        this.activeExtractions.splice(i, 1);
      }
    }

    if (this.activeEvent && g.time >= this.activeEvent.endsAt) this.activeEvent = null;
    if (g.time >= this._nextEventAt) {
      this._nextEventAt = g.time + 110;
      const kinds = ['meteor', 'ion', 'supply'];
      this.triggerStarfallEvent(kinds[Math.floor(Math.random() * kinds.length)]);
    }
  }

  getState() {
    const tm = this.g.teams[this.g.me];
    return {
      era: tm.age || 0,
      eraName: this.g.isAgesMode ? (AGES_ERAS[tm.age || 0] || AGES_ERAS[0]).name : ((V47_ERAS[tm.age || 0] && V47_ERAS[tm.age || 0].name) || 'Planetfall'),
      credits: Math.floor(tm.credits),
      bioFood: Math.floor(tm.bioFood),
      science: Math.floor(tm.science),
      starfallOre: Math.floor(tm.starfallOre),
      race: this.race,
      standardTechs: [...tm.standardTechs],
      fringeTechs: [...tm.fringeTechs],
      tradeLocked: !!tm.tradeLocked,
      diplomacy: Object.values(this.diplomacy),
      activeConvoys: this.convoys.length,
      capturedVips: [...this.capturedVips],
      trophies: this.trophies.map(t => ({ id: t.id, name: t.name, bonus: t.bonus })),
      evolvedCount: this._evolvedCount,
      activeEvent: this.activeEvent ? { ...this.activeEvent } : null,
      craters: this.eventCraters.length
    };
  }

  _exposeQAHooks() {
    const self = this;
    window.__SF_SANDBOX = {
      getState: () => self.getState(),
      advanceEra: (free = true) => self.advanceEra(self.g.me, free),
      dispatchConvoy: (targetTeam) => self.dispatchConvoy(targetTeam),
      openPanel: (tab = 'science') => self.ui && self.ui.open(tab),
      closePanel: () => self.ui && self.ui.close(),
      triggerFringeTech: (id, openModalOnly = true) => {
        const nodes = self.getRaceFringeNodes();
        const nid = id || (nodes[0] && nodes[0].id);
        if (openModalOnly) return self.openFringeConfirm(nid);
        return self.commitFringeTech(nid, true);
      },
      commitFringeTech: (id) => self.commitFringeTech(id, true),
      evolveNearestUnit: (tier) => {
        const u = self.evolveNearestUnit(tier);
        return u ? { id: u.id, type: u.type, evoTier: u.evoTier, hp: u.hp, maxHp: u.maxHp } : null;
      },
      captureEnemyVip: (team) => self.captureEnemyVip(team),
      demandRansom: (vipId) => self.demandRansom(vipId),
      triggerStarfallEvent: (kind = 'meteor') => self.triggerStarfallEvent(kind)
    };
  }
}

import { THREE } from './T.js';
import { Terrain, heightAt, heightOn, setPlanet, rayGround, BASES } from './terrain.js';
import { PLANETS, RES } from './planets.js';
import { PostFX } from './postfx.js';
import { FactionAI } from './faction.js';
import { Galaxy } from './galaxy.js';
import { BUILD, UNIT, MULT } from './defs.js';
import { modsFrom, profile } from './profile.js';
import { Disasters } from './disasters.js';
import { TYPES, HST } from './net.js';
import { makeMesh, makeGhost, setGhostValid, makeOre, geo, mat } from './models.js';
import { FX } from './fx.js';
import { planetSky } from './textures.js';
import { Commander } from './ai/commander.js';
import { makeTraits, decideUnit } from './ai/personality.js';
import { UI } from './ui.js';

let NEXT_ID = 1;
const tmp = new THREE.Vector3();
const PROJ = { bullet: { speed: 70, size: 0.15, color: 0xffee88, boom: 0.6 }, rocket: { speed: 28, size: 0.3, color: 0xff8833, boom: 1.6 }, shell: { speed: 45, size: 0.3, color: 0xffcc55, boom: 1.4 }, cryo: { speed: 50, size: 0.2, color: 0x9ff0ff, boom: 0.7 }, plasma: { speed: 36, size: 0.35, color: 0xff60ff, boom: 1.9 } };
export const NOFX = new Proxy({}, { get: () => () => null });
export const LANDS = [{ x: -60, z: 60 }, { x: 60, z: -60 }, { x: 60, z: 60 }, { x: -60, z: -60 }];
const RKEYS = ['ice', 'plasma', 'metals'];
export const DOMINION_T = 90;
export function setNextId(n) { NEXT_ID = Math.max(NEXT_ID, n); }
export const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Game {
  constructor(renderer, rendererName, opts = {}) {
    this.renderer = renderer; this.rendererName = rendererName;
    this.mode = opts.mode || 'sp'; this.me = opts.me || 0; this.net = opts.net || null;
    this.slots = opts.slots || [{ team: 0, human: true, name: 'You', ups: profile.data.upgrades }, { team: 1, human: false, name: 'AI' }];
    // planet-holding AI factions occupy the team slots after the players (same ids on host and clients)
    if (!this.slots.some(s => s.faction)) for (let k = 1; k < PLANETS.length; k++) this.slots.push({ team: this.slots.length, human: false, faction: true, pl: k, name: PLANETS[k].faction });
    this.nPlayers = this.slots.filter(s => !s.faction).length; this.allies = {}; this.dom = this.slots.map(() => 0); this.transits = [];
    this.isClient = this.mode === 'client'; this.authority = !this.isClient; this.netEvents = [];
    this.mods = this.slots.map(sl => modsFrom(sl.human ? sl.ups : {}));
    this.tdefs = this.mods.map(m => this.makeDefs(m));
    const scene = this.scene = new THREE.Scene();
    // renderer: ACES tone mapping, sRGB output, soft shadows (works for WebGL and WebGPURenderer)
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    scene.fog = new THREE.Fog(new THREE.Color(0xb7cde0), 160, 420);
    if ('environmentIntensity' in scene) scene.environmentIntensity = 0.45;
    this.hemi = new THREE.HemisphereLight(0xcfe4ff, 0x5a5a40, 0.9); scene.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xfff1dc, 3.0); sun.position.set(60, 110, 40);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04;
    Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 320 }); sun.shadow.camera.updateProjectionMatrix();
    scene.add(sun); scene.add(sun.target);
    this.fx = new FX(scene);
    this.shakeAmt = 0; this.dmgNums = []; this.showDmg = true; this.quality = 'High';
    this.fx.onBoom = (pos, size) => { const d = Math.hypot(pos.x - this.camTarget.x, pos.z - this.camTarget.z); this.addShake(size * 0.55 * Math.max(0, 1 - d / (40 + this.camDist * 0.6))); };
    this.camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.5, 1600);
    this.camTarget = new THREE.Vector3(BASES[this.me].x - Math.sign(BASES[this.me].x) * 12, 0, BASES[this.me].z - Math.sign(BASES[this.me].z) * 12); this.camDist = 65;
    this.pgroups = PLANETS.map((P, i) => { const gr = new THREE.Group(); gr.name = P.name; gr.visible = i === 0; scene.add(gr); return gr; });
    this.terrains = []; this.viewPl = 0; this.ensureTerrain(0);
    this.post = new PostFX(renderer, scene, this.camera, !!renderer.isWebGPURenderer);
    this.entities = []; this.ore = []; this.projectiles = []; this.effects = [];
    this.teams = this.slots.map((sl, i) => ({ credits: (sl.faction ? 1500 : 2500) + this.mods[i].credits, alive: true, dealt: 0, taken: 0, earned: 0, res: { ice: 0, plasma: 0, metals: 0 }, queues: { barracks: [], factory: [], spaceport: [] } }));
    this.time = 0; this.selected = new Set(); this.placing = null; this.ghost = null; this.over = false;
    this.keys = {}; this.mouse = { x: 0, y: 0, inside: false }; this.drag = null;
    this.raycaster = new THREE.Raycaster(); this.last = performance.now(); this.winT = 0;
    if (this.isClient) this.initOre(opts.oreInit || []); else { this.spawnOre(); this.setupBases(); }
    this.commanders = {};
    if (this.authority) for (const sl of this.slots) if (!sl.human) this.commanders[sl.team] = sl.faction ? new FactionAI(this, sl.team, sl.pl) : new Commander(this, sl.team);
    this.commander = Object.values(this.commanders).find(c => !c.pl) || { thoughtHTML: this.isClient ? 'Multiplayer client: the host runs all AI.' : 'No AI players', brain: { save() {} }, removeFromWave() {} };
    this.disasters = new Disasters(this, opts.disasters !== false);
    this.matchPoints = 0; this.kills = 0;
    this.ui = new UI(this); this.galaxy = new Galaxy(this);
    this.setView(0, false); this.setQuality(this.quality, true);
    this.bindInput();
    window.addEventListener('resize', () => this.resize()); this.resize();
  }

  // ---------- setup ----------
  spawnOre() {
    PLANETS.forEach((P, pl) => {
      for (const f of P.ore) for (let i = 0; i < (pl ? 9 : 14); i++) {
        const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * 8;
        this.addOre(f.x + Math.cos(a) * rr, f.z + Math.sin(a) * rr, 500, pl);
      }
    });
  }
  addOre(x, z, amt, pl) {
    const m = makeOre(this.ore.length, PLANETS[pl].oreC); m.position.set(x, heightOn(pl, x, z) - 0.05, z);
    m.rotation.set(0, Math.random() * 6.28, 0); m.scale.setScalar(0.4 + 0.6 * amt / 500); this.pgroups[pl].add(m);
    this.ore.push({ pos: m.position, amount: amt, max: 500, mesh: m, pl });
  }
  initOre(list) { list.forEach(([x, z, amt, pl]) => this.addOre(x, z, amt, pl || 0)); }
  oreList() { return this.ore.map(o => [+o.pos.x.toFixed(2), +o.pos.z.toFixed(2), Math.round(o.amount), o.pl]); }
  // ---------- planets ----------
  ensureTerrain(pl) {
    if (!this.terrains[pl]) {
      this.terrains[pl] = new Terrain(this.pgroups[pl], pl); setPlanet(this.viewPl);
      if (this.terrains[pl].grass) this.terrains[pl].grass.visible = this.quality !== 'Low';
    }
    return this.terrains[pl];
  }
  get terrain() { return this.terrains[this.viewPl] || this.terrains[0]; }
  fxAt(pl) { return pl === this.viewPl ? this.fx : NOFX; }
  addCrater(pl, x, z, r, depth) {
    if (this.terrains[pl]) this.terrains[pl].addCrater(x, z, r, depth); else PLANETS[pl].craters.push({ x, z, r, depth });
    for (const e of this.entities) if (e.pl === pl) e.pos.y = heightOn(pl, e.pos.x, e.pos.z);
    for (const o of this.ore) if (o.pl === pl) o.pos.y = heightOn(pl, o.pos.x, o.pos.z) - 0.05;
  }
  setView(pl, focus = true) {
    const prev = this.viewPl; this.viewPl = pl; this.ensureTerrain(pl); setPlanet(pl);
    this.pgroups.forEach((gr, i) => { gr.visible = i === pl; });
    const P = PLANETS[pl], sc = this.scene, sky = planetSky(pl, P);
    sc.background = sky; sc.environment = sky; sc.fog.color.setHex(P.fog);
    this.sun.color.setHex(P.sun); this.sun.intensity = P.sunI; this.hemi.color.setHex(P.hemi[0]); this.hemi.groundColor.setHex(P.hemi[1]); this.hemi.intensity = P.hemi[2];
    this.post.setGrade(P.grade);
    for (const e of this.entities) if (e.pl === pl) e.pos.y = heightAt(e.pos.x, e.pos.z);
    if (this.disasters) this.disasters.rebase();
    if (prev !== pl) { this.cancelPlacing(); this.setSel([], false); }
    if (focus) { const mine = this.entities.find(e => !e.dead && e.team === this.me && e.pl === pl && (e.isBuilding || e.type === 'ship')) || this.entities.find(e => !e.dead && e.team === this.me && e.pl === pl); const p = mine ? mine.pos : (pl === 0 ? this.basePos(this.me) : LANDS[this.me % 4]); this.camTarget.set(p.x, 0, p.z); }
    if (this.ui) this.ui.planetChanged();
  }
  cidx(t) { const s = this.slots[t]; return s && s.faction ? 3 + s.pl : t; }
  homePl(t) { const s = this.slots[t]; return (s && s.pl) || 0; }
  isFaction(t) { const s = this.slots[t]; return !!(s && s.faction); }
  factionOf(pl) { return this.slots.findIndex(s => s.faction && s.pl === pl); }
  hostile(a, b) { return a !== b && this.allies[a] !== b && this.allies[b] !== a; }
  allyOf(f) { return this.allies[f] ?? null; }
  planetOwner(pl) {
    if (!pl) return null;
    const f = this.factionOf(pl);
    if (f >= 0 && this.entities.some(e => !e.dead && e.team === f && e.isBuilding && e.pl === pl)) return this.allies[f] ?? f;
    const own = new Set(this.entities.filter(e => !e.dead && e.pl === pl && e.type === 'outpost' && !e.constructing).map(e => e.team));
    return own.size === 1 ? [...own][0] : null;
  }
  controlled(t) { let n = 0; for (let pl = 1; pl < PLANETS.length; pl++) if (this.planetOwner(pl) === t) n++; return n; }
  costOf(t, type) {
    const def = BUILD[type] || UNIT[type], res = { ...(def.res || {}) };
    if (type === 'ship' && this.countType(t, 'ship') + this.teams[t].queues.spaceport.length >= 1) { res.ice = (res.ice || 0) + 100; res.metals = (res.metals || 0) + 100; }
    return { cr: def.cost, res };
  }
  canAfford(t, type, c = this.costOf(t, type)) { const tm = this.teams[t]; return tm.credits >= c.cr && Object.entries(c.res).every(([k, v]) => (tm.res[k] || 0) >= v); }
  pay(t, c, sign = 1) { const tm = this.teams[t]; tm.credits -= c.cr * sign; for (const [k, v] of Object.entries(c.res)) tm.res[k] -= v * sign; }
  costLabel(c) { return `$${c.cr}` + Object.entries(c.res).map(([k, v]) => ` ${RES[k].icon}${v}`).join(''); }
  makeDefs(m) {
    const unit = {};
    for (const [k, d] of Object.entries(UNIT)) {
      const u = unit[k] = { ...d };
      u.dmg *= m.dmg; u.rof *= m.rof;
      if (k === 'tank') { u.hp = Math.round(u.hp * m.tankHp); u.dmg *= m.tankDmg; u.speed *= m.tankSpeed; u.name = ['Tank', 'Tank Mk II', 'Tank Mk III'][m.tankTier]; u.tier = m.tankTier; }
      if (u.armor === 'inf') { u.hp = Math.round(u.hp * m.infHp); u.dmg *= m.infDmg; }
    }
    return { unit };
  }
  isHuman(t) { const s = this.slots[t]; return !!(s && s.human); }
  match(team, spec) { return spec >= 0 ? team === spec : team !== ~spec; }
  commanderOf(t) { return this.commanders[t] || this.commander; }
  setupBases() {
    BASES.slice(0, this.nPlayers).forEach((b, t) => {
      this.createBuilding(t, 'cy', b.x, b.z, false);
      const dx = -Math.sign(b.x), dz = -Math.sign(b.z);
      for (let i = 0; i < 3; i++) this.createUnit(t, 'rifle', b.x + dx * 9 + i * 1.5, b.z + dz * 7);
      for (let i = 0; i < 2; i++) this.createUnit(t, 'tank', b.x + dx * 12 + i * 3, b.z + dz * 11);
    });
    // factions: a fortified stronghold in the middle of each off-world planet
    for (const sl of this.slots) if (sl.faction) {
      const t = sl.team, pl = sl.pl, spec = pl === 1 ? 'cryo' : pl === 2 ? 'ptank' : 'tank';
      this.createBuilding(t, 'cy', 0, 0, false, undefined, pl);
      this.createBuilding(t, 'barracks', -9, 7, false, undefined, pl); this.createBuilding(t, 'power', 9, 7, false, undefined, pl);
      for (const [x, z] of [[-11, -9], [11, -9], [0, 13]]) this.createBuilding(t, 'turret', x, z, false, undefined, pl);
      for (let i = 0; i < 4; i++) this.createUnit(t, 'rifle', -6 + i * 3, -16, undefined, pl);
      for (let i = 0; i < 2; i++) this.createUnit(t, 'rocket', 16, -4 + i * 3, undefined, pl);
      for (let i = 0; i < 2; i++) this.createUnit(t, spec, -16, -2 + i * 4, undefined, pl);
    }
  }
  createBuilding(team, type, x, z, constructing, id, pl = 0) {
    const def = BUILD[type], mesh = makeMesh(type, this.cidx(team), def.r);
    if (id) NEXT_ID = Math.max(NEXT_ID, id + 1);
    mesh.position.set(x, heightOn(pl, x, z), z); if (pl >= 0) this.pgroups[pl].add(mesh);
    const e = { id: id || NEXT_ID++, team, type, def, pl, isBuilding: true, pos: mesh.position, hp: constructing ? def.hp * 0.2 : def.hp, maxHp: def.hp, r: def.r, mesh, constructing, progress: constructing ? 0 : 1, dead: false, cd: 0 };
    if (constructing) mesh.scale.y = 0.1;
    this.entities.push(e); return e;
  }
  createUnit(team, type, x, z, id, pl = 0) {
    const def = this.tdefs[team].unit[type], mesh = makeMesh(type, this.cidx(team), def.r, def.tier || 0);
    if (id) NEXT_ID = Math.max(NEXT_ID, id + 1);
    mesh.position.set(x, heightOn(pl, x, z), z); if (pl >= 0) this.pgroups[pl].add(mesh);
    const e = { id: id || NEXT_ID++, team, type, def, pl, isBuilding: false, pos: mesh.position, hp: def.hp, maxHp: def.hp, r: def.r, mesh, dead: false,
      target: null, moveTo: null, moveSet: 0, attackMove: false, chase: false, cd: Math.random(), traits: makeTraits(),
      nextThink: this.time + 1 + Math.random() * 2, orderTime: -99, mood: 'idle', cargo: 0, hstate: 'toOre', wave: null, oreTarget: null };
    this.entities.push(e); return e;
  }

  // ---------- queries ----------
  edist(u, t) { return d2(u.pos, t.pos) - (t.r || 0); }
  getCY(t) { return this.entities.find(e => !e.dead && e.team === t && e.type === 'cy'); }
  basePos(t) { const c = this.getCY(t); return c ? c.pos : this.isFaction(t) ? new THREE.Vector3(0, 0, 0) : new THREE.Vector3(BASES[t % 4].x, 0, BASES[t % 4].z); }
  basePosOn(t, pl) {
    if (pl === this.homePl(t)) return this.basePos(t);
    const o = this.entities.find(e => !e.dead && e.team === t && e.pl === pl && e.type === 'outpost'); if (o) return o.pos;
    const L = LANDS[t % 4]; return new THREE.Vector3(L.x, 0, L.z);
  }
  has(t, type) { return this.entities.some(e => !e.dead && e.team === t && e.type === type && !e.constructing); }
  producer(t, kind) { return this.entities.find(e => !e.dead && e.team === t && e.type === kind && !e.constructing); }
  units(t) { return this.entities.filter(e => !e.dead && !e.isBuilding && this.match(e.team, t)); }
  buildings(t) { return this.entities.filter(e => !e.dead && e.isBuilding && e.team === t); }
  countType(t, type) { return this.entities.filter(e => !e.dead && e.team === t && e.type === type).length; }
  power(t) { let prod = 0, use = 0; for (const e of this.entities) if (!e.dead && e.isBuilding && e.team === t && !e.constructing) { if (e.def.power > 0) prod += e.def.power; else use -= e.def.power; } return { prod, use }; }
  armyValue(t) { let v = 0; for (const e of this.entities) if (!e.dead && !e.isBuilding && this.match(e.team, t) && e.type !== 'harvester') v += e.def.cost * e.hp / e.maxHp; return v; }
  countNear(p, rad, team, bld = false, pl) { let n = 0; for (const e of this.entities) if (!e.dead && (pl === undefined || e.pl === pl) && this.match(e.team, team) && (bld || !e.isBuilding) && e.type !== 'harvester' && d2(e.pos, p) < rad) n++; return n; }
  threatNear(t) { return this.countNear(this.basePos(t), 35, ~t, false, this.homePl(t)); }
  nearestEnemy(u, range) {
    let best = null, bd = 1e9;
    for (const e of this.entities) {
      if (e.dead || e.pl !== u.pl || !this.hostile(u.team, e.team)) continue;
      const d = this.edist(u, e) + (e.isBuilding ? 4 : 0);
      if (d < range + (e.isBuilding ? 4 : 0) && d < bd) { bd = d; best = e; }
    }
    return best;
  }
  nearestOre(p, maxD = 1e9, pl = 0) { let best = null, bd = maxD; for (const o of this.ore) if (o.amount > 0 && o.pl === pl) { const d = d2(o.pos, p); if (d < bd) { bd = d; best = o; } } return best; }
  nearestRefinery(u) { let best = null, bd = 1e9; for (const e of this.entities) if (!e.dead && e.team === u.team && e.pl === u.pl && (e.type === 'refinery' || e.type === 'outpost') && !e.constructing) { const d = d2(e.pos, u.pos); if (d < bd) { bd = d; best = e; } } return best; }

  // ---------- economy / production ----------
  reqMet(t, type) { const r = BUILD[type].req; return !r || this.has(t, r); }
  // where a structure may go: home needs a Construction Yard; colony worlds only take outposts and turrets
  placeRule(team, type, pl) {
    const def = BUILD[type];
    if (pl === 0) { if (def.colony) return 'Only on colony worlds'; if (!this.getCY(team)) return 'No Construction Yard'; }
    else { if (!def.colony && !def.anywhere) return 'Home world only'; if (type === 'turret' && !this.entities.some(e => !e.dead && e.team === team && e.pl === pl && e.type === 'outpost')) return 'Needs an outpost here'; if (def.colony && this.isFaction(this.factionOf(pl)) && this.allies[this.factionOf(pl)] === team) return null; }
    return null;
  }
  canPlace(team, type, x, z, pl = 0) {
    const def = BUILD[type], r = def.r;
    if (Math.abs(x) > 84 || Math.abs(z) > 84 || this.placeRule(team, type, pl)) return false;
    let near = false;
    for (const e of this.entities) {
      if (e.dead || e.pl !== pl) continue;
      const d = Math.hypot(e.pos.x - x, e.pos.z - z);
      if (d < e.r + r + (e.isBuilding ? 1.2 : 0.2)) return false;
      if (e.team === team && e.isBuilding && d - e.r - r < 14) near = true;
      if (e.team === team && def.colony && !e.isBuilding && d < 24) near = true; // colonists found the outpost next to their ship/troops
    }
    if (!near) return false;
    for (const o of this.ore) if (o.pl === pl && o.amount > 0 && Math.hypot(o.pos.x - x, o.pos.z - z) < r + 1.5) return false;
    const h0 = heightOn(pl, x, z);
    for (const [ax, az] of [[r, r], [-r, r], [r, -r], [-r, -r]]) if (Math.abs(heightOn(pl, x + ax, z + az) - h0) > 1.8) return false;
    return true;
  }
  placeBuilding(team, type, x, z, pl = 0) {
    const c = this.costOf(team, type);
    if (!BUILD[type] || !this.canAfford(team, type, c) || !this.reqMet(team, type) || !this.canPlace(team, type, x, z, pl)) return null;
    this.pay(team, c); return this.createBuilding(team, type, x, z, true, undefined, pl);
  }
  enqueue(team, type) {
    const def = UNIT[type], tm = this.teams[team]; if (!def) return false;
    const c = this.costOf(team, type);
    if (!this.canAfford(team, type, c) || !this.producer(team, def.from) || tm.queues[def.from].length >= 8) return false;
    this.pay(team, c); tm.queues[def.from].push({ type, t: 0, c }); return true;
  }
  cancel(team, type) {
    if (!UNIT[type]) return;
    const q = this.teams[team].queues[UNIT[type].from];
    for (let i = q.length - 1; i >= 0; i--) if (q[i].type === type) { const it = q.splice(i, 1)[0]; this.pay(team, it.c || { cr: UNIT[type].cost, res: {} }, -1); return; }
  }
  spawnFrom(b, type) {
    let dx = -b.pos.x, dz = -b.pos.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    const sx = b.pos.x + dx * (b.r + 1.6), sz = b.pos.z + dz * (b.r + 1.6);
    const u = this.createUnit(b.team, type, sx, sz, undefined, b.pl);
    if (type !== 'harvester') { u.moveTo = new THREE.Vector3(sx + dx * 6 + (Math.random() - 0.5) * 6, 0, sz + dz * 6 + (Math.random() - 0.5) * 6); u.moveSet = this.time; }
    return u;
  }
  updateProduction(dt) {
    for (let t = 0; t < this.teams.length; t++) {
      const pw = this.power(t), mult = pw.prod >= pw.use ? 1 : 0.5;
      for (const k of ['barracks', 'factory', 'spaceport']) {
        const q = this.teams[t].queues[k]; if (!q.length) continue;
        const b = this.producer(t, k); if (!b) continue;
        q[0].t += dt * mult;
        if (q[0].t >= UNIT[q[0].type].time) this.spawnFrom(b, q.shift().type);
      }
    }
  }

  // ---------- simulation ----------
  updateBuilding(b, dt) {
    if (!b.constructing) {
      if (b.type === 'outpost') { const tm = this.teams[b.team]; tm.credits += dt * 2; tm.earned += dt * 2; } // trade income shipped home
      if (b.def.weapon) {
        b.cd -= dt; if (b.target && (b.target.dead || this.edist(b, b.target) > b.def.range + 1)) b.target = null;
        if (!b.target) b.target = this.nearestEnemy(b, b.def.range);
        const tur = b.mesh.userData.turret;
        if (b.target) {
          const want = Math.atan2(b.target.pos.x - b.pos.x, b.target.pos.z - b.pos.z) - b.mesh.rotation.y;
          if (tur) { let df = want - tur.rotation.y; while (df > Math.PI) df -= Math.PI * 2; while (df < -Math.PI) df += Math.PI * 2; tur.rotation.y += df * Math.min(1, dt * 6); }
          if (b.cd <= 0) { this.fire(b, b.target); b.cd = b.def.rof; }
        }
      }
      return;
    }
    b.progress += dt / b.def.time; b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.8 * dt / b.def.time);
    b.mesh.scale.y = 0.1 + 0.9 * Math.min(1, b.progress);
    if (b.progress >= 1) { b.constructing = false; b.mesh.scale.y = 1; if (b.type === 'refinery' || b.type === 'outpost') this.spawnFrom(b, 'harvester'); if (b.type === 'outpost' && b.team === this.me) this.ui.toast(`Colony founded on ${PLANETS[b.pl].name}!`); }
  }
  moveToward(u, p, dt, ignore) {
    let dx = p.x - u.pos.x, dz = p.z - u.pos.z; let L = Math.hypot(dx, dz); if (L < 0.01) return; dx /= L; dz /= L;
    for (const b of this.entities) {
      if (!b.isBuilding || b.dead || b.pl !== u.pl || b === ignore || b === u.target) continue;
      const bx = b.pos.x - u.pos.x, bz = b.pos.z - u.pos.z, bd = Math.hypot(bx, bz), R = b.r + u.r + 2;
      if (bd < R && bd > 0.01 && (bx * dx + bz * dz) / bd > 0.2) {
        let px = -bz / bd, pz = bx / bd; if (px * dx + pz * dz < 0) { px = -px; pz = -pz; }
        const w = 2 * (R - bd) / R + 0.5; dx += px * w; dz += pz * w;
      }
    }
    L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    const sp = u.def.speed * dt * this.disasters.slowAt(u);
    u.pos.x = Math.max(-92, Math.min(92, u.pos.x + dx * sp)); u.pos.z = Math.max(-92, Math.min(92, u.pos.z + dz * sp));
    this.faceDir(u, dx, dz, dt);
  }
  faceDir(u, dx, dz, dt) {
    const want = Math.atan2(dx, dz); let cur = u.mesh.rotation.y, diff = want - cur;
    while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
    u.mesh.rotation.y = cur + diff * Math.min(1, dt * 8);
  }
  updateUnit(u, dt) {
    if (u.type === 'harvester') return this.updateHarvester(u, dt);
    const d = u.def; u.cd -= dt;
    if (u.target && u.target.dead) u.target = null;
    if (!u.target && (!u.moveTo || u.attackMove)) { const e = this.nearestEnemy(u, d.range + 3); if (e) { u.target = e; u.chase = false; } }
    if (u.target) {
      const ed = this.edist(u, u.target);
      if (!u.chase && ed > d.range + 8) u.target = null;
      else if (ed > d.range) this.moveToward(u, u.target.pos, dt);
      else {
        this.faceDir(u, u.target.pos.x - u.pos.x, u.target.pos.z - u.pos.z, dt);
        if (u.cd <= 0) { this.fire(u, u.target); u.cd = d.rof * (0.85 + Math.random() * 0.3); }
      }
    } else if (u.moveTo) {
      if (d2(u.pos, u.moveTo) < 1.2 || this.time - u.moveSet > 40) { u.moveTo = null; u.attackMove = false; }
      else this.moveToward(u, u.moveTo, dt);
    }
  }
  updateHarvester(u, dt) {
    if (u.moveTo) { if (d2(u.pos, u.moveTo) < 1.5 || this.time - u.moveSet > 40) u.moveTo = null; else { this.moveToward(u, u.moveTo, dt); return; } }
    const cap = u.def.cap, tm = this.teams[u.team];
    switch (u.hstate) {
      case 'toOre': {
        if (u.cargo >= cap) { u.hstate = 'toRef'; break; }
        let n = u.oreTarget; if (!n || n.amount <= 0) n = u.oreTarget = this.nearestOre(u.pos, 1e9, u.pl);
        if (!n) { u.mood = 'no ore left'; if (u.cargo > 0) u.hstate = 'toRef'; return; }
        u.mood = 'to ore';
        if (d2(u.pos, n.pos) > 2.2) this.moveToward(u, n.pos, dt); else u.hstate = 'harvest';
        break;
      }
      case 'harvest': {
        const n = u.oreTarget; u.mood = 'harvesting';
        if (!n || n.amount <= 0) { u.hstate = 'toOre'; break; }
        const take = Math.min(35 * this.mods[u.team].harvest * dt, n.amount, cap - u.cargo); n.amount -= take; u.cargo += take;
        n.mesh.scale.setScalar(0.4 + 0.6 * n.amount / n.max); n.mesh.rotation.y += dt;
        if (n.amount <= 0) n.mesh.removeFromParent();
        if (u.cargo >= cap - 0.01) u.hstate = 'toRef';
        break;
      }
      case 'toRef': {
        const r = this.nearestRefinery(u); if (!r) { u.mood = 'no refinery'; return; }
        u.mood = 'returning';
        if (this.edist(u, r) > 1.8) this.moveToward(u, r.pos, dt, r); else u.hstate = 'unload';
        break;
      }
      case 'unload': {
        u.mood = 'unloading';
        const a = Math.min(u.cargo, 150 * dt), rk = PLANETS[u.pl] ? PLANETS[u.pl].res : 'credits'; u.cargo -= a;
        if (rk === 'credits') { tm.credits += a; tm.earned += a; } else { tm.res[rk] += a * 0.5; tm.earned += a * 0.25; }
        if (u.cargo <= 0.01) { u.cargo = 0; u.hstate = 'toOre'; }
        break;
      }
    }
  }
  separate() {
    const us = this.entities.filter(e => !e.dead && !e.isBuilding), bs = this.entities.filter(e => !e.dead && e.isBuilding);
    for (let i = 0; i < us.length; i++) {
      const a = us[i];
      if (a.pl < 0) continue;
      for (let j = i + 1; j < us.length; j++) {
        if (us[j].pl !== a.pl) continue;
        const b = us[j], dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, dd = Math.hypot(dx, dz), m = a.r + b.r;
        if (dd < m && dd > 0.001) { const p = (m - dd) / dd * 0.5; a.pos.x -= dx * p; a.pos.z -= dz * p; b.pos.x += dx * p; b.pos.z += dz * p; }
      }
      for (const b of bs) {
        if (b.pl !== a.pl) continue;
        const dx = a.pos.x - b.pos.x, dz = a.pos.z - b.pos.z, dd = Math.hypot(dx, dz), m = a.r + b.r;
        if (dd < m && dd > 0.001) { a.pos.x = b.pos.x + dx / dd * m; a.pos.z = b.pos.z + dz / dd * m; }
      }
      a.pos.y = heightOn(a.pl, a.pos.x, a.pos.z);
    }
  }
  fire(u, t) {
    const P = PROJ[u.def.weapon];
    const m = this.makeProjectile(u.def.weapon);
    const f = u.def.muzzle || 1; m.position.set(u.pos.x, u.pos.y + f, u.pos.z);
    const ud = u.mesh.userData;
    if (ud.muzzle) { u.mesh.updateMatrixWorld(true); ud.muzzle.getWorldPosition(m.position); }
    ud.recoil = 1; if (u.pl >= 0) this.pgroups[u.pl].add(m);
    if (this.net && this.authority) this.netEvents.push(['f', u.id, t.id]);
    this.projectiles.push({ mesh: m, target: t, attacker: u, team: u.team, dmg: u.def.dmg, weapon: u.def.weapon, P, aim: t.pos.clone(), pl: u.pl });
    const dir = new THREE.Vector3(t.pos.x - u.pos.x, 0, t.pos.z - u.pos.z).normalize(), fx = this.fxAt(u.pl);
    fx.muzzle(m.position, dir, u.def.weapon !== 'bullet');
    if (u.type === 'rifle') fx.casing(new THREE.Vector3(u.pos.x, u.pos.y + 0.9, u.pos.z), dir.x, dir.z);
    if (u.type === 'tank' || u.type === 'turret') { fx.casing(new THREE.Vector3(u.pos.x, u.pos.y + 1.4, u.pos.z), -dir.x, -dir.z); fx.onBoom(u.pos, 0.35); }
  }
  updateProjectiles(dt) {
    for (const p of this.projectiles) {
      if (!p.target.dead) p.aim.set(p.target.pos.x, p.target.pos.y + (p.target.isBuilding ? 1.5 : 0.6), p.target.pos.z);
      const pos = p.mesh.position; tmp.subVectors(p.aim, pos); const L = tmp.length(), step = p.P.speed * dt;
      if (p.weapon === 'rocket') p.mesh.position.y += Math.sin(this.time * 30) * 0.05;
      if (L > 0.01) p.mesh.lookAt(p.aim);
      const fx = this.fxAt(p.pl);
      if (p.weapon !== 'bullet' && p.weapon !== 'cryo') { p.tr = (p.tr || 0) + dt; if (p.tr > 0.025) { p.tr = 0; fx.trail(pos, p.weapon === 'rocket'); } }
      if (L <= step) {
        p.done = true; p.mesh.removeFromParent();
        const arm = p.target.dead ? 'ground' : p.target.isBuilding ? 'bld' : p.target.def.armor;
        fx.impact(p.aim, p.weapon, arm);
        if (p.weapon !== 'bullet' && p.weapon !== 'cryo') fx.explosion(p.aim, p.P.boom * (p.weapon === 'shell' ? 0.85 : 0.7), { debris: arm === 'veh' || arm === 'bld' ? 4 : 2 });
        if (!p.target.dead) {
          const arm = p.target.isBuilding ? 'bld' : p.target.def.armor;
          this.damage(p.target, p.dmg * MULT[p.weapon][arm] * (0.8 + Math.random() * 0.4), p.attacker, p.team);
        }
      } else pos.addScaledVector(tmp, step / L);
    }
    this.projectiles = this.projectiles.filter(p => !p.done);
  }
  damage(t, amt, attacker, team) {
    if (t.dead || !this.authority) return;
    if (t.isBuilding) amt *= this.mods[t.team].bldArmor;
    if (this.net) this.netEvents.push(['h', t.id, Math.round(amt)]);
    t.hp -= amt; this.teams[team].dealt += amt;
    this.fx.hitFlash(t.mesh); if (this.showDmg && t.pl === this.viewPl) { this.dmgNums.push({ x: t.pos.x + (Math.random() - .5), y: t.pos.y + (t.isBuilding ? 4 : 2), z: t.pos.z + (Math.random() - .5), amt: Math.round(amt), t: 0, big: amt >= 30 }); if (this.dmgNums.length > 60) this.dmgNums.shift(); } this.teams[t.team].taken += amt; t.lastHit = this.time;
    if (!t.isBuilding && t.type !== 'harvester' && !t.target && attacker && !attacker.dead && (!this.isHuman(t.team) || this.time - t.orderTime > 3)) { t.target = attacker; t.chase = false; }
    if (t.hp <= 0) this.kill(t, team);
  }
  kill(e, by) {
    if (e.dead) return;
    e.dead = true; this.selected.delete(e);
    if (this.net && this.authority) this.netEvents.push(['k', e.id, by ?? -1]);
    if (by === this.me && e.team !== this.me) { this.kills++; this.awardPoints(Math.max(2, Math.round(e.def.cost / 25)), 'kill'); }
    const veh = !e.isBuilding && e.def.armor === 'veh', ud = e.mesh.userData;
    if (ud.orig) { for (const [o, m] of ud.orig) o.material = m; ud.orig = null; }
    if (e.pl !== this.viewPl) e.mesh.removeFromParent();
    else if (e.isBuilding) { this.fx.explosion(e.pos, e.r * 0.9, { debris: 30 }); this.fx.wreck(e.mesh, 'bld', e); }
    else if (veh) { this.fx.explosion(e.pos, 1.9, { debris: 14 }); this.fx.wreck(e.mesh, 'veh', e); }
    else { for (let i = 0; i < 4; i++) this.fx.dust(e.pos, 0.4); this.fx.wreck(e.mesh, 'inf', e); }
    if (e.wave) this.commanderOf(e.team).removeFromWave(e);
  }
  makeProjectile(w) {
    if (!this.projGeo) {
      const g = geo();
      this.projGeo = {
        bullet: [new THREE.BoxGeometry(0.06, 0.06, 1.6), new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })],
        shell: [g.sph, new THREE.MeshBasicMaterial({ color: 0xffd27a })],
        rocket: [new THREE.CylinderGeometry(0.07, 0.07, 0.7, 8).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6b6f5a, roughness: 0.5, metalness: 0.5 })],
        cryo: [new THREE.BoxGeometry(0.1, 0.1, 1.2), new THREE.MeshBasicMaterial({ color: 0xa8f4ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })],
        plasma: [g.sph, new THREE.MeshBasicMaterial({ color: 0xff70ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })],
      };
    }
    const [gg, mm] = this.projGeo[w], m = new THREE.Mesh(gg, mm);
    if (w === 'shell') m.scale.set(0.22, 0.22, 0.6); if (w === 'plasma') m.scale.set(0.55, 0.55, 0.9);
    return m;
  }
  effect(p, size, color, life) {
    const m = new THREE.Mesh(geo().ring, mat(color, true, 0.75)); m.rotation.x = -Math.PI / 2; m.position.set(p.x, heightAt(p.x, p.z) + 0.25, p.z); m.scale.setScalar(0.01); this.scene.add(m);
    this.effects.push({ mesh: m, size, life, t: 0 });
  }
  updateEffects(dt) {
    for (const f of this.effects) { f.t += dt; const k = f.t / f.life; f.mesh.scale.setScalar(Math.max(0.01, f.size * (0.3 + 0.7 * k))); if (k >= 1) { f.done = true; f.mesh.removeFromParent(); } }
    this.effects = this.effects.filter(f => !f.done);
  }
  checkWin() {
    for (let t = 0; t < this.nPlayers; t++) {
      if (this.teams[t].alive && !this.getCY(t) && !this.entities.some(e => !e.dead && e.team === t && (!e.isBuilding || e.type === 'outpost'))) { this.teams[t].alive = false; if (this.net) this.netEvents.push(['x', t]); }
    }
    for (let t = this.nPlayers; t < this.teams.length; t++) if (this.teams[t].alive && !this.entities.some(e => !e.dead && e.team === t && e.isBuilding)) {
      this.teams[t].alive = false; delete this.allies[t];
      this.ui.toast(`${this.slots[t].name} has fallen - ${PLANETS[this.slots[t].pl].name} is open for colonisation`);
    }
    // Dominion victory: hold 2+ off-world planets (colonies or allied factions) for DOMINION_T seconds
    for (let t = 0; t < this.nPlayers; t++) {
      if (this.teams[t].alive && this.controlled(t) >= 2) this.dom[t] += 1; else this.dom[t] = 0;
      if (this.dom[t] >= DOMINION_T) { if (this.net) this.netEvents.push(['end', t]); this.winBy = 'dominion'; return this.endMatch(t === this.me); }
    }
    const alive = []; for (let t = 0; t < this.nPlayers; t++) if (this.teams[t].alive) alive.push(t);
    if (!this.teams[this.me].alive) return this.endMatch(false);
    if (alive.length <= 1) { if (this.net) this.netEvents.push(['end', alive[0] ?? -1]); this.endMatch(alive[0] === this.me); }
  }
  endMatch(win) {
    if (this.over) return; this.over = true;
    for (const c of Object.values(this.commanders)) c.brain.save();
    const pts = win ? 500 + this.nPlayers * 100 + this.controlled(this.me) * 150 : 100;
    this.awardPoints(pts, win ? 'victory' : 'participation');
    if (win) profile.data.wins++; else profile.data.losses++; profile.data.kills += this.kills; profile.save();
    this.ui.showEnd(win, this.matchPoints);
  }
  envDamage(e, amt) {
    if (e.dead || !this.authority || amt <= 0) return;
    if (e.isBuilding) amt *= this.mods[e.team].bldArmor;
    e.hp -= amt; this.teams[e.team].taken += amt; e.lastHit = this.time; this.fx.hitFlash(e.mesh);
    if (this.net) this.netEvents.push(['h', e.id, Math.round(amt)]);
    if (this.showDmg && e.pl === this.viewPl) this.pushDmg(e, amt);
    if (e.hp <= 0) this.kill(e, -1);
  }
  pushDmg(t, amt) { this.dmgNums.push({ x: t.pos.x + (Math.random() - .5), y: t.pos.y + (t.isBuilding ? 4 : 2), z: t.pos.z + (Math.random() - .5), amt: Math.round(amt), t: 0, big: amt >= 30 }); if (this.dmgNums.length > 60) this.dmgNums.shift(); }
  awardPoints(n, why) { this.matchPoints += n; profile.add(n, why); }
  update(dt) {
    this.time += dt;
    for (const e of this.entities) if (!e.dead && e.pl >= 0) { if (e.isBuilding) this.updateBuilding(e, dt); else this.updateUnit(e, dt); }
    this.separate(); this.updateTransits(dt);
    this.updateProduction(dt); this.updateProjectiles(dt); this.updateEffects(dt);
    for (const e of this.entities) if (!e.dead && !e.isBuilding && e.pl >= 0 && e.type !== 'ship' && this.time >= e.nextThink) { decideUnit(this, e); e.nextThink = this.time + 1.5 + Math.random() * 1.5; }
    for (const c of Object.values(this.commanders)) c.update(dt);
    this.disasters.update(dt);
    const ern = this.teams[this.me].earned, k = Math.floor(ern / 100); if (k > (this.harvPts || 0)) { this.awardPoints((k - (this.harvPts || 0)) * 2, 'harvest'); this.harvPts = k; }
    this.entities = this.entities.filter(e => !e.dead);
    if ((this.winT += dt) > 1) { this.winT = 0; this.checkWin(); }
  }
  frame() {
    const now = performance.now(), dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    if (this.isClient) this.clientUpdate(dt); else if (!this.over) this.update(dt); else this.updateEffects(dt);
    if (this.net && this.authority) this.net.tick(dt);
    this.updateCamera(dt); this.updateGhost(); this.updateVisuals(dt);
    this.post.render();
    this.ui.update(dt); if (this.galaxy.open) this.galaxy.update(dt); this.ui.drawOverlay(); if (this.showDmg) this.drawDamageNumbers(dt); else this.dmgNums.length = 0;
  }

  // ---------- multiplayer client ----------
  clientUpdate(dt) {
    this.time += dt;
    for (const e of this.entities) {
      if (e.dead || !e.net) continue; const n = e.net, k = Math.min(1, dt * 12);
      e.pos.x += (n.x - e.pos.x) * k; e.pos.z += (n.z - e.pos.z) * k; e.pos.y = heightOn(e.pl, e.pos.x, e.pos.z);
      let dr = n.ry - e.mesh.rotation.y; while (dr > Math.PI) dr -= Math.PI * 2; while (dr < -Math.PI) dr += Math.PI * 2; e.mesh.rotation.y += dr * k;
    }
    this.updateProjectiles(dt); this.updateEffects(dt);
    this.entities = this.entities.filter(e => !e.dead);
    const ern = this.teams[this.me].earned, kk = Math.floor(ern / 100); if (kk > (this.harvPts ?? kk)) this.awardPoints((kk - this.harvPts) * 2, 'harvest'); this.harvPts = kk;
  }
  applySnapshot(m) {
    const byId = new Map(this.entities.map(e => [e.id, e])), seen = new Set();
    for (const [id, ti, team, x, z, ry, hp, a, b, pl = 0] of m.e) {
      const type = TYPES[ti]; let e = byId.get(id); seen.add(id);
      if (!e) { e = BUILD[type] ? this.createBuilding(team, type, x, z, a >= 0, id, pl) : this.createUnit(team, type, x, z, id, pl); e.mesh.rotation.y = ry; byId.set(id, e); }
      if (e.pl !== pl) { const was = e.pl; this.moveToPlanet(e, pl, x, z); if (e.team === this.me && e.type === 'ship' && was === -1 && pl >= 0) { this.ui.toast(`Fleet landed on ${PLANETS[pl].name}`); this.setView(pl); } }
      e.net = { x, z, ry }; e.hp = hp;
      if (e.isBuilding) { const c = a >= 0; if (c) { e.progress = a; e.mesh.scale.y = 0.1 + 0.9 * Math.min(1, a); } else if (e.constructing) e.mesh.scale.y = 1; e.constructing = c; }
      else { e.cargo = a; e.hstate = HST[b]; }
    }
    for (const ev of m.ev) {
      const k = ev[0];
      if (k === 'f') { const u = byId.get(ev[1]), t = byId.get(ev[2]); if (u && t && !u.dead) this.fire(u, t); }
      else if (k === 'k') { const e = byId.get(ev[1]); if (e && !e.dead) this.kill(e, ev[2]); }
      else if (k === 'h') { const e = byId.get(ev[1]); if (e && !e.dead) { this.fx.hitFlash(e.mesh); if (this.showDmg) this.pushDmg(e, ev[2]); } }
      else if (k === 'd' || k === 'bolt') this.disasters.onEvent(ev);
      else if (k === 'x') { if (this.teams[ev[1]]) this.teams[ev[1]].alive = false; if (ev[1] === this.me) this.endMatch(false); }
      else if (k === 'end') this.endMatch(ev[1] === this.me);
    }
    for (const e of this.entities) if (!seen.has(e.id) && !e.dead) { e.dead = true; e.mesh.removeFromParent(); this.selected.delete(e); }
    m.teams.forEach(([cr, alive, earned, qs, rs], i) => { const t = this.teams[i]; if (!t) return; t.credits = cr; t.alive = !!alive; t.earned = earned; ['barracks', 'factory', 'spaceport'].forEach((k, j) => { t.queues[k] = (qs[j] || []).map(([type, tt]) => ({ type, t: tt })); }); if (rs) RKEYS.forEach((k, j) => { t.res[k] = rs[j]; }); });
    if (m.allies) { this.allies = {}; for (const [f, p] of m.allies) this.allies[f] = p; }
    if (m.dom) this.dom = m.dom;
    m.ore.forEach((amt, i) => { const o = this.ore[i]; if (!o) return; o.amount = amt; if (amt <= 0) { o.mesh.removeFromParent(); } else o.mesh.scale.setScalar(0.4 + 0.6 * amt / o.max); });
    this.time = m.time;
  }
  // host: a client left -> its team is taken over by an AI commander
  // ---------- space travel ----------
  moveToPlanet(e, pl, x, z) {
    e.mesh.removeFromParent(); e.pl = pl; if (e.mesh.userData.lp) e.mesh.userData.lp = null;
    if (pl >= 0) { e.pos.set(x, heightOn(pl, x, z), z); this.pgroups[pl].add(e.mesh); }
  }
  launch(team, ship, to) {
    if (!ship || ship.dead || ship.team !== team || ship.type !== 'ship' || ship.pl < 0 || ship.pl === to || !PLANETS[to]) return false;
    const crew = this.entities.filter(e => !e.dead && e.team === team && !e.isBuilding && e.pl === ship.pl && e !== ship && e.type !== 'ship' && e.type !== 'harvester' && d2(e.pos, ship.pos) < 16).slice(0, 10);
    const all = [ship, ...crew], from = ship.pl;
    for (const e of all) { if (e.wave) this.commanderOf(e.team).removeFromWave(e); e.target = null; e.moveTo = null; this.selected.delete(e); if (e.mesh.userData.ring) e.mesh.userData.ring.visible = false; this.moveToPlanet(e, -1); }
    this.transits.push({ team, from, to, ids: all.map(e => e.id), t: 0, dur: 8 });
    if (from === this.viewPl) { this.fx.explosion(ship.pos, 1.2, { debris: 0 }); this.fx.ring(ship.pos, 14, 0.8, 0x80e0ff); }
    if (team === this.me) { this.ui.toast(`🚀 Launching to ${PLANETS[to].name} with ${crew.length} troops - ETA 8s`); this.awardPoints(10, 'launch'); }
    return true;
  }
  updateTransits(dt) {
    for (const tr of this.transits) {
      tr.t += dt; if (tr.t < tr.dur) continue; tr.done = true;
      const L = LANDS[tr.team % 4], ents = tr.ids.map(id => this.entities.find(e => e.id === id && !e.dead)).filter(Boolean);
      ents.forEach((e, i) => { const a = i / Math.max(1, ents.length) * Math.PI * 2, r = i ? 5 + (i % 3) * 1.6 : 0; this.moveToPlanet(e, tr.to, L.x - Math.sign(L.x) * 6 + Math.cos(a) * r, L.z - Math.sign(L.z) * 6 + Math.sin(a) * r); e.nextThink = this.time + 6; e.orderTime = this.time; });
      if (tr.team === this.me) { this.ui.toast(`Fleet landed on ${PLANETS[tr.to].name}. Build a Colony Outpost near your ship!`); this.setView(tr.to); }
      else if (tr.to === this.viewPl) this.ui.toast(`⚠ ${this.slots[tr.team].name} fleet landed on ${PLANETS[tr.to].name}`);
    }
    this.transits = this.transits.filter(t => !t.done);
  }
  ally(team, f) {
    if (!this.isFaction(f) || !this.teams[f].alive || this.allies[f] != null || this.isFaction(team) || this.teams[team].credits < 2500) return false;
    this.teams[team].credits -= 2500; this.allies[f] = team;
    for (const e of this.entities) if (!e.dead && ((e.team === f && e.target && e.target.team === team) || (e.team === team && e.target && e.target.team === f))) { e.target = null; e.chase = false; e.moveTo = null; }
    if (team === this.me) { this.ui.toast(`🤝 Alliance signed with ${this.slots[f].name}`); this.awardPoints(40, 'alliance'); }
    return true;
  }
  takeOverByAI(team) { this.slots[team].human = false; this.slots[team].name += ' (AI)'; this.commanders[team] = new Commander(this, team); }

  // ---------- visuals only (no gameplay state is touched here) ----------
  updateVisuals(dt) {
    const vt = (this.vt = (this.vt || 0) + dt), fx = this.fx;
    for (const e of this.entities) {
      if (e.dead || e.pl !== this.viewPl) continue;
      const ud = e.mesh.userData, lp = ud.lp || (ud.lp = e.pos.clone());
      const sp = dt > 0 ? Math.hypot(e.pos.x - lp.x, e.pos.z - lp.z) / dt : 0; lp.copy(e.pos);
      ud.spd = (ud.spd || 0) + (sp - (ud.spd || 0)) * Math.min(1, dt * 10);
      if (ud.animate) ud.animate(dt, { t: vt, speed: ud.spd, e });
      if (ud.flashT > 0) {
        if (!ud.orig) { ud.orig = []; e.mesh.traverse(o => { if (o.isMesh && o !== ud.ring) { ud.orig.push([o, o.material]); o.material = fx.flashMat; } }); }
        ud.flashT -= dt; if (ud.flashT <= 0) { for (const [o, m] of ud.orig) o.material = m; ud.orig = null; }
      }
      if (e.hp < e.maxHp * 0.75 && !e.constructing && Math.random() < dt * (e.hp < e.maxHp * 0.4 ? 5 : 1.5)) fx.spark(new THREE.Vector3(e.pos.x, e.pos.y + (e.isBuilding ? 1.5 : 0.5), e.pos.z), e.r * 0.7);
      if (e.isBuilding && e.constructing) { if (Math.random() < dt * 10) fx.dust(e.pos, e.r); if (Math.random() < dt * 8) fx.spark(e.pos, e.r * 0.8); }
      else if (ud.smoke && ud.smoke.length) fx.emit(e.mesh, ud.smoke, dt, e.type === 'harvester' ? 0.4 + Math.min(1, ud.spd / 3) : 1);
      if (!e.isBuilding && e.def.armor === 'veh' && ud.spd > 1 && Math.random() < dt * 6) fx.dust(e.pos, 0.6);
      // damaged things smoke & burn
      if (e.hp < e.maxHp * 0.5 && !e.constructing && Math.random() < dt * (e.isBuilding ? 6 : 3)) {
        const p = new THREE.Vector3(e.pos.x + (Math.random() - .5) * e.r, e.pos.y + (e.isBuilding ? 2.5 : 1), e.pos.z + (Math.random() - .5) * e.r);
        fx.spawn(false, p, { vel: new THREE.Vector3(0.3, 2, 0.2), life: 2.5, s0: 0.6, s1: 2.6, a: 0.6, c0: 0x222222, c1: 0x555555, drag: 0.3 });
        if (e.hp < e.maxHp * 0.25) fx.spawn(true, p, { vel: new THREE.Vector3(0, 1.5, 0), life: 0.5, s0: 0.8, s1: 0.3, c0: 0xffc060, c1: 0xff3000 });
      }
    }
    for (const o of this.ore) if (o.pl === this.viewPl) o.mesh.children[1] && (o.mesh.children[1].material.opacity = 0.45 + 0.15 * Math.sin(vt * 2));
    this.terrain.update(dt, vt); this.disasters.visual(dt);
    fx.update(dt, this.camera);
    // keep the shadow frustum centred on the view
    const t = this.camTarget; this.sun.position.set(t.x + 60, 110, t.z + 40); this.sun.target.position.set(t.x, 0, t.z);
    const ext = Math.min(110, 30 + this.camDist * 0.9); const sc = this.sun.shadow.camera;
    if (sc.right !== ext) { sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.updateProjectionMatrix(); }
  }

  addShake(a) { this.shakeAmt = Math.min(2.5, this.shakeAmt + a); }
  // Low: no shadows/post/grass. High: 2048 shadows + bloom + grading. Ultra: 4096 shadows, stronger bloom, more particles.
  setQuality(q, silent) {
    this.quality = q; const hi = q !== 'Low', ultra = q === 'Ultra';
    this.sun.castShadow = hi; this.fx.mult = hi ? 1 : 0.5; this.fx.quality = ultra ? 1.25 : hi ? 1 : 0.5;
    const ms = ultra ? 4096 : 2048; if (this.sun.shadow.mapSize.x !== ms) { this.sun.shadow.mapSize.set(ms, ms); if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; } }
    this.sun.shadow.radius = ultra ? 3 : 1;
    for (const t of this.terrains) if (t && t.grass) t.grass.visible = hi;
    if ('environmentIntensity' in this.scene) this.scene.environmentIntensity = ultra ? 0.55 : 0.45;
    this.renderer.setPixelRatio(ultra ? Math.min(window.devicePixelRatio, 2) : hi ? Math.min(window.devicePixelRatio, 1.5) : 1);
    this.post.setLevel(q); this.resize();
    if (!silent) this.ui.flash && this.ui.flash(`Quality: ${q}`);
    const el = document.getElementById('qualityLbl'); if (el) el.textContent = q;
  }
  drawDamageNumbers(dt) {
    const c = this.ui.octx; if (!this.dmgNums.length) return;
    c.save(); c.textAlign = 'center'; c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,0.75)';
    for (const d of this.dmgNums) {
      d.t += dt; const p = this.project({ x: d.x, y: d.y + d.t * 2.2, z: d.z }); if (p.z > 1) continue;
      c.globalAlpha = Math.max(0, 1 - d.t / 1.1); c.font = `bold ${d.big ? 18 : 13}px sans-serif`; c.fillStyle = d.big ? '#ffb030' : '#fff2c0';
      c.strokeText(d.amt, p.x, p.y); c.fillText(d.amt, p.x, p.y);
    }
    c.restore(); this.dmgNums = this.dmgNums.filter(d => d.t < 1.1);
  }

  // ---------- camera & input ----------
  updateCamera(dt) {
    let px = 0, pz = 0; const k = this.keys, m = this.mouse;
    if (k.KeyA || k.ArrowLeft) px--; if (k.KeyD || k.ArrowRight) px++; if (k.KeyW || k.ArrowUp) pz--; if (k.KeyS || k.ArrowDown) pz++;
    if (m.inside && !this.drag) { if (m.x < 10) px--; if (m.x > innerWidth - 10) px++; if (m.y < 10) pz--; if (m.y > innerHeight - 10) pz++; }
    const sp = this.camDist * 0.9 * dt, t = this.camTarget;
    t.x = Math.max(-95, Math.min(95, t.x + px * sp)); t.z = Math.max(-95, Math.min(95, t.z + pz * sp));
    const pitch = 0.98 - Math.min(1, Math.max(0, (this.camDist - 55) / 105)) * 0.5; this.camera.position.set(t.x, 1 + this.camDist * Math.sin(pitch), t.z + this.camDist * Math.cos(pitch));
    this.camera.lookAt(t.x, 1, t.z);
    if (this.shakeAmt > 0.001) { const a = this.shakeAmt * this.shakeAmt * 0.6; this.camera.position.x += (Math.random() - .5) * a; this.camera.position.y += (Math.random() - .5) * a; this.camera.position.z += (Math.random() - .5) * a; this.camera.rotation.z += (Math.random() - .5) * a * 0.01; this.shakeAmt *= Math.max(0, 1 - dt * 6); }
  }
  resize() { this.renderer.setSize(innerWidth, innerHeight); this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); if (this.post) this.post.resize(innerWidth, innerHeight); if (this.ui) this.ui.resize(); }
  groundAt(sx, sy) { this.raycaster.setFromCamera(new THREE.Vector2(sx / innerWidth * 2 - 1, -(sy / innerHeight) * 2 + 1), this.camera); return rayGround(this.raycaster.ray); }
  project(v, yOff = 0) { tmp.set(v.x, v.y + yOff, v.z).project(this.camera); return { x: (tmp.x + 1) / 2 * innerWidth, y: (1 - tmp.y) / 2 * innerHeight, z: tmp.z }; }
  pick(sx, sy) {
    const g = this.groundAt(sx, sy); let best = null, bd = 1e9;
    for (const e of this.entities) {
      if (e.dead || e.pl !== this.viewPl) continue;
      if (e.isBuilding) { if (g && d2(g, e.pos) < e.r && 10 < bd) { bd = 10; best = e; } }
      else { const p = this.project(e.pos, 0.8), d = Math.hypot(p.x - sx, p.y - sy); if (d < 16 + e.r * 6 && d < bd) { bd = d; best = e; } }
    }
    return best;
  }
  setSel(list, add) {
    if (!add) { for (const e of this.selected) e.mesh.userData.ring.visible = false; this.selected.clear(); }
    for (const e of list) { this.selected.add(e); e.mesh.userData.ring.visible = true; }
  }
  startPlacing(type) {
    const me = this.me;
    if (!this.canAfford(me, type) || !this.reqMet(me, type) || this.placeRule(me, type, this.viewPl)) return;
    this.cancelPlacing(); this.placing = type; this.ghost = makeGhost(type); this.scene.add(this.ghost);
  }
  cancelPlacing() { if (this.ghost) this.scene.remove(this.ghost); this.ghost = null; this.placing = null; }
  updateGhost() {
    if (!this.ghost) return;
    const g = this.groundAt(this.mouse.x, this.mouse.y); if (!g) return;
    g.x = Math.round(g.x * 2) / 2; g.z = Math.round(g.z * 2) / 2;
    this.ghost.position.set(g.x, heightAt(g.x, g.z), g.z);
    this.ghostOk = this.canPlace(this.me, this.placing, g.x, g.z, this.viewPl) && this.canAfford(this.me, this.placing);
    setGhostValid(this.ghost, this.ghostOk);
  }
  tryPlace() {
    const p = this.ghost.position;
    if (!this.canPlace(this.me, this.placing, p.x, p.z, this.viewPl) || !this.canAfford(this.me, this.placing)) return;
    this.command({ c: 'place', type: this.placing, x: p.x, z: p.z, pl: this.viewPl }); this.cancelPlacing();
  }
  // All local player actions go through command(): executed locally, or sent to the host in multiplayer.
  command(c) {
    if (this.isClient) { this.net.sendCmd(c); return true; }
    return this.execCommand(this.me, c);
  }
  execCommand(team, c) {
    if (this.over || !this.teams[team] || !this.teams[team].alive) return false;
    switch (c.c) {
      case 'place': return !!this.placeBuilding(team, c.type, c.x, c.z, c.pl | 0);
      case 'launch': return this.launch(team, this.entities.find(e => e.id === c.ship), c.to | 0);
      case 'ally': return this.ally(team, c.f | 0);
      case 'queue': return this.enqueue(team, c.type);
      case 'cancel': this.cancel(team, c.type); return true;
      case 'order': {
        const ids = new Set(c.ids), sel = this.entities.filter(e => ids.has(e.id) && !e.dead && !e.isBuilding && e.team === team); if (!sel.length) return false;
        const ent = c.target ? this.entities.find(e => e.id === c.target && !e.dead) : null;
        if (ent && ent.team !== team) {
          for (const u of sel) if (u.type !== 'harvester' && u.type !== 'ship' && u.pl === ent.pl) { u.target = ent; u.chase = true; u.moveTo = null; u.orderTime = this.time; u.mood = 'ordered: attack'; }
          return true;
        }
        const g = { x: c.x, z: c.z };
        const ore = this.nearestOre(g, 4, sel[0].pl); let movers = sel;
        if (ore) { movers = sel.filter(u => u.type !== 'harvester'); for (const u of sel) if (u.type === 'harvester') { u.oreTarget = ore; u.hstate = 'toOre'; u.moveTo = null; } }
        const n = movers.length, cols = Math.ceil(Math.sqrt(n));
        movers.forEach((u, i) => {
          const ox = (i % cols - (cols - 1) / 2) * 2.4, oz = (Math.floor(i / cols) - (cols - 1) / 2) * 2.4;
          u.moveTo = new THREE.Vector3(g.x + ox, 0, g.z + oz); u.moveSet = this.time; u.target = null; u.attackMove = false; u.chase = false;
          u.orderTime = this.time; u.mood = 'ordered: move';
        });
        return true;
      }
    }
    return false;
  }
  orderAt(sx, sy, groundOverride) {
    const sel = [...this.selected].filter(e => !e.dead && !e.isBuilding && e.team === this.me); if (!sel.length) return false;
    const ent = groundOverride ? null : this.pick(sx, sy), g = groundOverride || this.groundAt(sx, sy);
    if (ent && ent.team !== this.me) { this.command({ c: 'order', ids: sel.map(u => u.id), target: ent.id }); this.effect(ent.pos, 1.5, 0xff2222, 0.3); return true; }
    if (!g) return false;
    this.command({ c: 'order', ids: sel.map(u => u.id), x: +g.x.toFixed(2), z: +g.z.toFixed(2) });
    this.effect(g, 1, 0x33ff66, 0.3); return true;
  }
  bindInput() {
    const c = this.renderer.domElement;
    c.addEventListener('contextmenu', e => e.preventDefault());
    c.addEventListener('mousedown', e => {
      if (this.over) return;
      if (e.button === 0) { if (this.placing) { this.tryPlace(); return; } this.drag = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, shift: e.shiftKey }; }
      else if (e.button === 2) { if (this.placing) this.cancelPlacing(); else this.orderAt(e.clientX, e.clientY); }
    });
    window.addEventListener('mousemove', e => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.inside = true; if (this.drag) { this.drag.x1 = e.clientX; this.drag.y1 = e.clientY; } });
    document.documentElement.addEventListener('mouseleave', () => { this.mouse.inside = false; });
    window.addEventListener('mouseup', e => {
      if (e.button !== 0 || !this.drag) return;
      const d = this.drag; this.drag = null;
      if (Math.abs(d.x1 - d.x0) < 6 && Math.abs(d.y1 - d.y0) < 6) {
        const ent = this.pick(d.x1, d.y1);
        this.setSel(ent && ent.team === this.me ? [ent] : [], d.shift);
      } else {
        const x0 = Math.min(d.x0, d.x1), x1 = Math.max(d.x0, d.x1), y0 = Math.min(d.y0, d.y1), y1 = Math.max(d.y0, d.y1);
        this.setSel(this.units(this.me).filter(u => { if (u.pl !== this.viewPl) return false; const p = this.project(u.pos, 0.5); return p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1; }), d.shift);
      }
    });
    c.addEventListener('wheel', e => { e.preventDefault(); this.camDist = Math.max(22, Math.min(165, this.camDist * (1 + Math.sign(e.deltaY) * 0.1))); }, { passive: false });
    window.addEventListener('keydown', e => {
      this.keys[e.code] = true;
      if (e.code.startsWith('Arrow')) e.preventDefault();
      if (e.code === 'Escape') { this.cancelPlacing(); this.setSel([], false); }
      if (e.code === 'KeyQ') this.setQuality({ Low: 'High', High: 'Ultra', Ultra: 'Low' }[this.quality]);
      if (e.code === 'KeyG') this.galaxy.toggle();
      if (e.code === 'Tab' || e.code === 'Escape') { if (this.galaxy.open) { e.preventDefault(); this.galaxy.toggle(false); } }
      if (e.code === 'KeyN') { this.showDmg = !this.showDmg; const el = document.getElementById('dmgToggle'); if (el) el.textContent = this.showDmg ? 'on' : 'off'; }
      if (e.code === 'KeyX' && this.authority) this.disasters.trigger(null, null, this.viewPl);
      if (e.code === 'KeyH') { if (this.viewPl !== 0) this.setView(0); const b = this.basePos(this.me); this.camTarget.set(b.x, 0, b.z); }
    });
    window.addEventListener('keyup', e => { this.keys[e.code] = false; });
    window.addEventListener('blur', () => { this.keys = {}; });
  }
}

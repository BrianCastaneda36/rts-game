// Enemy commander: builds a base, manages production via the neural Brain, and launches varied attack waves.
import { THREE } from '../T.js';
import { Brain, STRATEGIES, PRODUCTS, FEATURES, sample } from './brain.js';
import { BUILD, UNIT } from '../defs.js';
import { assignWorkerToResource, assignWorkerToBuild, nearestNode } from '../ages-sim.js';
import { AGES_NODES, AGES_ERAS, AGES_GATHER_SCALE, AGES_LANDMARKS, agesAIDifficulty, agesGatherMultiplier } from '../ages-defs.js';
import { lineSegments, SEG } from '../defense.js';
// Save for the next landmark once its prerequisites are met. Optional buildings are
// allowed only when the reserve remains intact or the landmark would be delayed <= 15 s.
export const AGES_LANDMARK_DELAY_LIMIT = 15;
export function agesLandmarkPurchaseAllowed(stock, cost, landmarkCost, rates) {
  if (!cost || !landmarkCost) return true;
  const wait = after => {
    let longest = 0;
    for (const [k, need] of Object.entries(landmarkCost)) {
      const have = (stock[k] || 0) - (after ? (cost[k] || 0) : 0);
      if (have >= need) continue;
      const rate = rates[k] || 0;
      longest = Math.max(longest, rate > 0 ? (need - have) / rate : Infinity);
    }
    return longest;
  };
  for (const [k, need] of Object.entries(landmarkCost)) {
    const spent = cost[k] || 0;
    if (spent > 0 && (stock[k] || 0) - spent < need && !(rates[k] > 0)) return false;
  }
  const before = wait(false), after = wait(true);
  if (before === after) return true;
  return after - before <= AGES_LANDMARK_DELAY_LIMIT;
}

const clamp01 = v => Math.max(0, Math.min(1, v));
const BUILD_ORDER = ['power', 'refinery', 'barracks', 'power', 'refinery', 'factory', 'power', 'barracks', 'factory', 'power'];

export class Commander {
  constructor(g, team) {
    this.g = g; this.team = team; this.brain = new Brain(); this.brain.load();
    const r = () => Math.random();
    this.traits = { aggression: 0.3 + r() * 0.6, caution: 0.2 + r() * 0.6, greed: 0.2 + r() * 0.6, chaos: r() };
    this.thinkT = 1.5; this.buildT = 1; this.waveT = 0; this.nextWave = 70 + r() * 50; this.waves = []; this.waveCount = 0;
    // difficulty: Hard = the original AI; Normal = same AI, nothing hostile before ~4:00; Easy = slower build-up, first (small, passive) raid after ~6:00, pushes after 8:00
    const D = this.diff = g.difficulty || 'normal';
    this.attackFrom = D === 'hard' ? 0 : D === 'normal' ? 240 : 360; this.pushFrom = D === 'easy' ? 480 : this.attackFrom; this.pace = D === 'easy' ? 1.7 : 1;
    if (D !== 'hard') this.nextWave = this.attackFrom + r() * 40;
    this.strategy = 'economy'; this.boIndex = 0; this.prev = { dealt: 0, taken: 0, earned: 0 }; this.thoughtHTML = ''; this.log = [];
  }
  // focus = nearest surviving opposing team (free-for-all with 2-4 players)
  get enemy() { return this.focus ?? ~this.team; }
  // focus = the weakest opposing team, weighted by distance (army + defences + base HP); free-for-all with 2-4 players
  pickFocus() {
    const g = this.g, me = g.basePos(this.team); let best = null, bd = 1e9;
    for (let t = 0; t < g.teams.length; t++) {
      if (t === this.team || !g.teams[t].alive) continue; const b = g.basePos(t), dist = Math.hypot(b.x - me.x, b.z - me.z);
      const str = g.armyValue(t) + g.buildings(t).reduce((a, e) => a + (e.def.turret ? e.def.cost : 0) + e.hp * 0.15, 0) + 300;
      const d = str * (0.6 + dist / 220) * (0.85 + Math.random() * 0.3); if (d < bd) { bd = d; best = t; }
    }
    this.focus = best;
  }
  // decisive pushes: once the army clearly out-values the focus (or the game runs long), gather everything at a rally
  // point, then attack production -> Construction Yard -> everything else as one wave; waves grow each time;
  // reinforcements gather in groups before joining instead of trickling in
  // Decisive push (closing out a won game). Only after the opening (7 min; 3 with ?fast=1), so early pressure on a human is
  // unchanged: when this AI's army has clearly out-valued the focus team's army + turrets for ~15 s, it commits everything
  // (flyers too) to one push that never retreats, keeps the same focus until that team is eliminated, and walks the target
  // list production -> Construction Yard -> every other structure -> every last unit. Late in the game the bar drops.
  decisiveTick() {
    const g = this.g, t = this.team;
    if (g.time < (g.fast ? 160 : 360)) return;
    if (this.decisive && (this.decisive.focus !== this.focus || !g.teams[this.decisive.focus]?.alive)) { this.decisive = null; this.advT = 0; }
    if (this.focus == null || !g.teams[this.focus]?.alive) this.pickFocus(); const o = this.focus; if (o == null) return;
    const mine = g.armyValue(t), army = g.armyValue(o), def = g.buildings(o).reduce((a, e) => a + (e.def.turret && !e.constructing ? e.def.cost * e.hp / e.maxHp : 0), 0), theirs = army + def * 0.35;
    const late = g.time > (g.fast ? 380 : 660), vlate = g.time > (g.fast ? 480 : 780), bar = late ? (vlate ? 1.2 : 1.25) : 1.8, strong = mine >= (vlate ? 150 : late ? 300 : 500) && mine >= bar * theirs + (vlate ? 80 : 150) || // after 13 min every economy is starved: a small edge has to finish it
      army < 80 && mine >= 300 + def * 0.25; // an army-less focus only has its turrets
    this.advT = strong ? (this.advT || 0) + 1 : Math.max(0, (this.advT || 0) - 2); // called once a second
    if (!this.decisive && this.advT >= 15) { this.decisive = { focus: o, since: g.time }; this.gather = null; this.log && this.log.push(`[${Math.round(g.time)}s] decisive push on team ${o}`); }
    else if (this.decisive && mine < 0.8 * theirs && mine < 400) { this.decisive = null; this.advT = 0; } // the push was broken: back to normal play
  }
  pushTick() {
    const g = this.g, t = this.team;
    if (g.isAgesMode && !g.isSpaceMode && !this.waveCount && !this.agesFirstAttackReady(this.idleArmy())) {
      this.gather = null;
      return;
    }
    this.decisiveTick(); if (this.focus == null || !g.teams[this.focus]?.alive) this.pickFocus(); if (this.focus == null) return;
    if (this.decisive) { // all in: every unit not already in the push (raiders, assault waves, flyers, stragglers) joins it
      let push = this.waves.find(w => w.kind === 'push');
      for (const w of this.waves) if (w !== push && w.kind !== 'wonder') this.disband(w);
      const all = g.units(t).filter(u => u.type !== 'harvester' && !u.wave);
      if (!push) { const tg = this.pushTarget(); if (tg && all.length) { this.startWave(all, tg, false, 'push'); this.pushes = (this.pushes || 0) + 1; } return; }
      if (all.length) { for (const u of all) { u.wave = push; push.units.push(u); push.groups[0].units.push(u); } push.startN = Math.max(push.startN, push.units.length); this.issue(push); }
      if (push.state === 'regroup') { push.state = 'march'; for (const grp of push.groups) grp.wp = null; this.issue(push); }
      if (g.time > (this.retargetT || 0)) { this.retargetT = g.time + 6; const c = centroid(push.units), nt = this.pushTarget(c); for (const grp of push.groups) grp.wp = null; // straight at the target (flank waypoints can sit somewhere unreachable)
        if (nt && nt !== push.target && (push.target.team !== this.focus || prio(nt) < prio(push.target))) push.target = nt; this.issue(push); } // re-issue: moving targets, stuck units
      return;
    }
    if (g.time < this.pushFrom) return; // difficulty: no gathered pushes before this time
    const idle = this.idleArmy().filter(u => !u.def.fly || u.type === 'orb'), push = this.waves.find(w => w.kind === 'push');
    const total = g.units(t).filter(u => u.type !== 'harvester').length, size = Math.min(30, 5 + 3 * (this.pushes || 0), Math.max(4, Math.ceil(total * 0.8))), mine = g.armyValue(t), theirs = g.armyValue(this.focus) + 1, late = g.time > (g.fast ? 300 : 600);
    const adv = mine / (theirs + 250);
    if (push) { // reinforce in groups of 4+
      if (idle.length >= 4 && push.state !== 'regroup') { const c = centroid(push.units); for (const u of idle) { u.wave = push; push.units.push(u); push.groups[0].units.push(u); u.moveTo = new THREE.Vector3(c.x + (Math.random() - .5) * 8, 0, c.z + (Math.random() - .5) * 8); u.moveSet = g.time; u.attackMove = true; } }
      return;
    }
    if (this.gather) {
      const G = this.gather, near = idle.filter(u => d2(u.pos, G.pt) < 14).length;
      if (g.time > G.until || near >= idle.length * 0.75) { this.gather = null; if (idle.length >= 3) { const tg = this.pushTarget(); if (tg) { this.startWave(idle, tg, false, 'push'); this.pushes = (this.pushes || 0) + 1; this.nextWave = g.time + 40; } } }
      else if (g.time > G.sent + 4) { G.sent = g.time; for (const u of idle) if (d2(u.pos, G.pt) > 10) { u.moveTo = new THREE.Vector3(G.pt.x + (Math.random() - .5) * 10, 0, G.pt.z + (Math.random() - .5) * 10); u.moveSet = g.time; u.attackMove = true; } }
      return;
    }
    const ready = idle.length >= size && (adv >= 1.0 || late) || idle.length >= size * 1.5 || late && idle.length >= 3 && adv >= 0.6 || theirs < 60 && idle.length >= 2; // a defenceless focus gets finished off
    if (!ready) return;
    const base = g.basePos(t), fb = g.basePos(this.focus), pt = new THREE.Vector3().lerpVectors(base, fb, 0.33);
    this.gather = { pt, until: g.time + 22, sent: -99 };
  }
  pushTarget(from) { // production first (it rebuilds the army), then the Construction Yard, then anything of the focus team, then anyone
    const g = this.g, o = this.focus, c = from || g.basePos(this.team), live = g.entities.filter(e => !e.dead && e.team === o);
    const near = arr => arr.reduce((b, e) => !b || d2(e.pos, c) < d2(b.pos, c) ? e : b, null);
    return near(live.filter(e => e.type === 'factory' || e.type === 'barracks')) || near(live.filter(e => e.type === 'cy')) || near(live.filter(e => e.isBuilding && !e.def.seg)) || near(live.filter(e => !e.isBuilding)) || near(live) || near(g.entities.filter(e => !e.dead && e.team !== this.team));
  }
  features() {
    const g = this.g, t = this.team, mine = g.armyValue(t), theirs = g.armyValue(this.enemy), ratio = (mine + 100) / (theirs + 100), pw = g.power(t);
    return [clamp01(g.teams[t].credits / 3000), ratio / (ratio + 1), clamp01(g.threatNear(t) / 8), clamp01(g.countType(t, 'harvester') / 5), clamp01((pw.prod - pw.use + 100) / 200), clamp01(g.time / 900)];
  }
  update(dt) {
    if (this.g.isAgesMode) { this.updateAges(dt); return; }
    if ((this.thinkT -= dt) <= 0) { this.think(); this.thinkT = (3 + Math.random() * 2.5) * (this.diff === 'easy' ? 1.4 : 1); }
    if ((this.buildT -= dt) <= 0) { this.buildTick(); this.buildT = (2 + Math.random()) * this.pace; }
    if ((this.waveT -= dt) <= 0) { this.waveTick(); this.waveT = 1; }
  }
  think() {
    const g = this.g, tm = g.teams[this.team];
    if (this.focus == null || !g.teams[this.focus].alive || (!this.decisive && Math.random() < 0.1)) this.pickFocus();
    const reward = Math.max(-3, Math.min(3, ((tm.dealt - this.prev.dealt) - (tm.taken - this.prev.taken)) / 400 + (tm.earned - this.prev.earned) / 1000));
    this.prev = { dealt: tm.dealt, taken: tm.taken, earned: tm.earned };
    const adv = this.brain.learn(reward);
    const f = this.features(), T = this.traits;
    const biasS = [(T.greed - 0.5), 0, (T.aggression - 0.5) * 1.2, (T.caution - 0.5), (T.aggression - 0.5) * 0.5];
    const biasP = [0, 0, (T.aggression - 0.5) * 0.5, (T.greed - 0.5) * 0.5];
    const temp = 0.6 + T.chaos * 0.8;
    const d = this.brain.decide(f, biasS, biasP, temp);
    this.decision = d; this.strategy = STRATEGIES[d.s];
    this.act(d);
    if (tm.credits > 1400 && !this.saveFor && !this.queenSave) this.produce(d, 2);
    { const h = g.countType(this.team, 'harvester'), want = Math.min(4, g.countType(this.team, 'refinery') * 2); if (h < want && (g.producer(this.team, 'factory') || (h < g.countType(this.team, 'refinery') && !g.unitWhy(this.team, 'harvester'))) && tm.queues.factory.filter(q => q.type === 'harvester').length < 1 && tm.credits >= UNIT.harvester.cost) g.enqueue(this.team, 'harvester'); } // harvester floor: raids must not starve the economy into a stalemate // spend surplus on army instead of banking it
    const top = (names, p) => names.map((n, i) => [n, p[i]]).sort((a, b) => b[1] - a[1]);
    const bars = (names, p, k) => top(names, p).slice(0, k).map(([n, v]) => `${n} ${(v * 100).toFixed(0)}%<span class="bar" style="width:${Math.round(v * 80)}px"></span>`).join('<br>');
    this.thoughtHTML = `<b>Thinking: ${this.strategy.toUpperCase()}</b> (T=${temp.toFixed(2)})<br>${bars(STRATEGIES, d.ps, 3)}<br>` +
      `<i>Production:</i> ${top(PRODUCTS, d.pp).map(([n, v]) => `${n} ${(v * 100).toFixed(0)}%`).join(', ')}<br>` +
      `<i>Inputs:</i> ${FEATURES.map((n, i) => `${n.split('_')[0]} ${f[i].toFixed(2)}`).join(' ')}<br>` +
      `reward ${reward.toFixed(2)} adv ${adv.toFixed(2)} · updates ${this.brain.updates}${this.brain.loaded ? ' (resumed)' : ''}<br>` +
      `waves sent ${this.waveCount}, active ${this.waves.length}, next in ${Math.max(0, this.nextWave - g.time).toFixed(0)}s · agg ${T.aggression.toFixed(2)} cau ${T.caution.toFixed(2)}`;
    this.log.push(`${g.time.toFixed(0)}s ${this.strategy}`); if (this.log.length > 50) this.log.shift();
  }
  harvNet() { const g = this.g, t = this.team; return !g.unitWhy(t, 'harvester') && g.countType(t, 'harvester') + g.teams[t].queues.factory.filter(q => q.type === 'harvester').length < g.countType(t, 'refinery'); } // no War Factory: CY/Refinery only replaces lost harvesters (one per refinery)
  idleArmy() { return this.g.units(this.team).filter(u => u.type !== 'harvester' && !u.wave); }
  produce(d, n) {
    const g = this.g, t = this.team;
    const minArmy = 3 + 2 * (g.teams[t].age || 0);
    if (this.saveFor && !this.decisive && (g.threatNear(t) <= 0 || g.units(t).filter(u => u.type !== 'harvester').length >= minArmy) && g.teams[t].credits < g.costOf(t, this.saveFor) + 400) return; // saving up; only spend when the base is threatened and the guard is thin
    const race = g.slots[t] && g.slots[t].race;
    if (race === 'Mantis') return this.produceMantis(n); // swarm doctrine: ~70%+ Swarmlings, 4 anti-air, a Hive Queen once unlocked
    if (race === 'BlueAvian' && g.producer(t, 'factory') && !g.unitWhy(t, 'orb') && Math.random() < 0.15 && g.teams[t].queues.factory.length < 3 && g.enqueue(t, 'orb')) n--; // more Orb Gliders
    for (let i = 0; i < n; i++) {
      let k = sample(d.pp), type = PRODUCTS[k];
      const harv = g.countType(t, 'harvester'), refs = g.countType(t, 'refinery');
      if (type === 'harvester' && harv >= refs * 2) { type = 'tank'; k = 2; }
      if (type === 'harvester' && !g.producer(t, 'factory') && this.harvNet()) { /* safety net: replace lost harvesters from the CY / Refinery */ }
      else if (!g.producer(t, UNIT[type].from)) { type = UNIT[type].from === 'factory' ? 'rifle' : 'tank'; k = PRODUCTS.indexOf(type); }
      if (g.teams[t].queues[UNIT[type].from].length >= 3) continue;
      const sub = this.raceSub(type); if (sub && g.enqueue(t, sub)) { this.brain.noteProduction(d, k); continue; } // race signature units
      if (g.enqueue(t, type)) this.brain.noteProduction(d, k);
    }
  }
  produceMantis(n) {
    const g = this.g, t = this.team, tm = g.teams[t], Q = tm.queues, age = tm.age || 0;
    // Hive Queen once Interstellar is reached: save for it (limit 1 alive -> 1-2 over a match); only a threatened base with a thin guard breaks the saving
    const queenUp = g.producer(t, 'factory') && !g.unitWhy(t, 'queen');
    this.queenSave = false; if (!queenUp || tm.credits >= UNIT.queen.cost) this.queenSaveT = null; // the save window restarts once she is bought
    if (queenUp) {
      if (tm.credits >= UNIT.queen.cost) { if (g.enqueue(t, 'queen')) n--; }
      else if (this.decisive || this.thinOre() || g.time - (this.queenSaveT ??= g.time) > (g.fast ? 40 : 90)) { /* committed push, mined-out map, or saving too long: keep producing and buy her when affordable */ }
      else { this.queenSave = true; const guard = g.units(t).filter(u => u.type !== 'harvester').length; n = g.threatNear(t) > 0 && guard < 8 ? Math.min(n, 1) : 0; }
    }
    // anti-air floor: up to 4 living Rocketeers (no Riflemen); queued ones count so one tick cannot overshoot, losses are replaced only while the enemy fields air
    if (n > 0 && !g.unitWhy(t, 'rocket')) {
      const live = g.units(t).filter(u => u.type === 'rocket').length, queued = Q.barracks.filter(q => q.type === 'rocket').length;
      const enemyAir = g.units(this.enemy).some(u => u.def.fly);
      this.aaBuilt ??= 0;
      if (live + queued < 4 && (this.aaBuilt < 4 || enemyAir) && g.enqueue(t, 'rocket')) { this.aaBuilt++; n--; }
    }
    for (let i = 0; i < n; i++) {
      if (g.countType(t, 'harvester') < Math.min(6, g.countType(t, 'refinery') * 2) && g.producer(t, 'factory') && Q.factory.length < 2 && !this.thinOre() && Math.random() < 0.5) { g.enqueue(t, 'harvester'); continue; }
      if (!g.producer(t, 'barracks') || Q.barracks.length >= 4) continue;
      g.enqueue(t, 'swarmling'); if (Math.random() < 0.6) g.enqueue(t, 'swarmling'); // everything beyond the AA floor is Swarmlings, queued in pairs
    }
  }
  thinOre() { const g = this.g, left = g.ore.reduce((a, o) => a + Math.max(0, o.amount), 0); return left < (this.oreMax ??= Math.max(left, 1)) * 0.35; }
  enemyAir() { const g = this.g; for (let i = 0; i < g.slots.length; i++) if (i !== this.team && g.units(i).some(u => u.def.fly)) return true; return false; }
  raceSub(type) { // swap generic picks for this race's own units
    const g = this.g, race = g.slots[this.team] && g.slots[this.team].race, r = Math.random();
    if (race === 'Nordic' && type === 'rifle' && r < 0.6 && !this.enemyAir()) return 'berserker'; // melee Berserkers cannot hit flyers: plain Riflemen once anyone fields air
    if (race === 'Reptilian' && type === 'rifle' && r < 0.4) return 'shifter';
    if (race === 'Mantis' && (type === 'rifle' || type === 'rocket')) return 'swarmling'; // any generic infantry pick becomes a Swarmling
    if (race === 'Mantis' && type === 'tank' && !g.unitWhy(this.team, 'queen') && r < 0.5) return 'queen';
    if (race === 'BlueAvian' && type === 'tank' && r < 0.45) return 'orb';
    if (race === 'BlueAvian' && type === 'rocket' && r < 0.3 && !g.unitWhy(this.team, 'orb')) return 'orb';
    return null;
  }
  act(d) {
    const g = this.g, t = this.team, credits = g.teams[t].credits, army = this.idleArmy();
    const minWave = Math.min(14, 3 + Math.floor(g.time / 90));
    switch (this.strategy) {
      case 'economy':
        { const h = g.countType(t, 'harvester'), rf = g.countType(t, 'refinery'); if (h < rf * 2 && (g.producer(t, 'factory') || this.harvNet()) && g.enqueue(t, 'harvester')) this.brain.noteProduction(d, 3); }
        if (credits > 1500) this.produce(d, 1);
        break;
      case 'build_army': this.produce(d, 1 + (Math.random() < 0.5 ? 1 : 0)); break;
      case 'attack':
        if (!this.pushes && !this.gather && g.time >= this.attackFrom && (this.diff !== 'easy' || g.time >= this.nextWave) && g.time < (this.diff === 'hard' ? (g.fast ? 120 : 240) : this.attackFrom + 120) && army.length >= Math.ceil(minWave * 0.6)) this.launchWave(army, minWave); else this.produce(d, 2);
        break;
      case 'defend': {
        const threat = g.threatNear(t), base = g.basePos(t);
        if (threat > 0) {
          if (this.decisive && threat < 6) { this.produce(d, 1); break; } // committed push: turrets and new units hold the base
          for (const w of this.waves) if ((w.kind !== 'push' || threat > w.units.length * 0.6) && Math.random() < 0.5) this.disband(w);
          if (this.gather && threat > 4) this.gather = null;
          for (const u of this.idleArmy()) { u.moveTo = new THREE.Vector3(base.x + (Math.random() - .5) * 20, 0, base.z + (Math.random() - .5) * 20); u.moveSet = g.time; u.attackMove = true; }
        }
        this.produce(d, 1);
        break;
      }
      case 'harass': {
        const raiders = army.filter(u => u.type === 'tank' || Math.random() < 0.3).slice(0, 2 + Math.floor(Math.random() * 2));
        const targets = g.units(this.enemy).filter(u => u.type === 'harvester');
        if (raiders.length >= 2 && targets.length && g.time >= this.attackFrom && g.time < (g.fast ? 300 : 600) && !this.waves.some(w => w.kind === 'harass')) this.startWave(raiders, targets[Math.floor(Math.random() * targets.length)], false, 'harass');
        else this.produce(d, 1);
        break;
      }
    }
  }
  chooseTarget(soft) { // soft (Easy, early): outlying targets only, never the Construction Yard
    const g = this.g, o = this.enemy, all = g.entities.filter(e => !e.dead && g.match(e.team, o) && !(soft && e.type === 'cy'));
    const r = Math.random(), pick = arr => arr.length ? arr[Math.floor(Math.random() * arr.length)] : null;
    let t = null;
    if (r < 0.3) t = pick(all.filter(e => e.type === 'cy'));
    else if (r < 0.55) t = pick(all.filter(e => e.type === 'refinery'));
    else if (r < 0.75) t = pick(all.filter(e => e.type === 'harvester'));
    else if (r < 0.9) t = pick(all.filter(e => e.type === 'power'));
    return t || pick(all.filter(e => e.isBuilding)) || pick(all);
  }
  launchWave(army, minWave) {
    if (!army.length) return;
    if (this.g.isAgesMode && !this.g.isSpaceMode && !this.waveCount) {
      const combat = army.filter(u => !u.dead && u.def && !u.def.worker && !u.def.tradeCart && u.type !== 'harvester' && u.type !== 'scout');
      if (!this.agesFirstAttackReady(combat)) return;
      const target = this.chooseTarget(this.diff === 'easy');
      if (target) {
        this.startWave(combat, target, false, 'assault');
        this.nextWave = this.g.time + (60 + Math.random() * 70) * Math.max(0.45, 1 - this.g.time / 1500);
      }
      return;
    }
    army.sort(() => Math.random() - 0.5);
    const easyEarly = this.diff === 'easy' && this.g.time < 480;
    const n = Math.min(army.length, easyEarly ? Math.min(4, 2 + this.waveCount) : minWave + Math.floor(Math.random() * 4));
    const target = this.chooseTarget(easyEarly); if (!target) return;
    this.startWave(army.slice(0, n), target, n >= 4 && Math.random() < 0.35, 'assault');
    this.nextWave = this.g.time + (60 + Math.random() * 70) * Math.max(0.45, 1 - this.g.time / 1500);
  }
  agesFirstAttackReady(units) {
    const g = this.g;
    if (!g.isAgesMode || g.isSpaceMode) return true;
    const size = agesAIDifficulty(g.difficulty || this.diff).firstAttack;
    return units.filter(u => !u.dead && u.def && !u.def.worker && !u.def.tradeCart &&
      u.type !== 'harvester' && u.type !== 'scout').length >= size;
  }
  startWave(units, target, split, kind) {
    const g = this.g, base = g.basePos(this.team);
    if (g.isAgesMode && !g.isSpaceMode && !this.waveCount) {
      if (!this.agesFirstAttackReady(units)) return false;
      const combat = units.filter(u => !u.dead && u.def && !u.def.worker && !u.def.tradeCart &&
        u.type !== 'harvester' && u.type !== 'scout');
      units = combat.slice(0, agesAIDifficulty(g.difficulty || this.diff).firstAttack);
      split = false;
    }
    const mid = new THREE.Vector3().lerpVectors(base, target.pos, 0.55);
    let px = -(target.pos.z - base.z), pz = target.pos.x - base.x; const L = Math.hypot(px, pz) || 1; px /= L; pz /= L;
    const wp = s => new THREE.Vector3(Math.max(-85, Math.min(85, mid.x + px * 30 * s)), 0, Math.max(-85, Math.min(85, mid.z + pz * 30 * s)));
    const w = { kind, target, units: units.slice(), startN: units.length, state: 'march', groups: [], id: ++this.waveCount, t0: g.time };
    if (split) { const h = Math.ceil(units.length / 2); w.groups.push({ units: units.slice(0, h), wp: wp(1) }, { units: units.slice(h), wp: wp(-1) }); w.split = true; }
    else w.groups.push({ units: units.slice(), wp: Math.random() < 0.25 ? wp(Math.random() < 0.5 ? 1 : -1) : null });
    for (const u of units) u.wave = w;
    this.waves.push(w);
    this.issue(w);
  }
  issue(w) {
    const g = this.g;
    for (const grp of w.groups) for (const u of grp.units) {
      if (u.dead) continue;
      const dest = grp.wp || w.target.pos;
      u.moveTo = new THREE.Vector3(dest.x + (Math.random() - .5) * 6, 0, dest.z + (Math.random() - .5) * 6); u.moveSet = g.time; u.attackMove = true;
      if (!grp.wp && d2(u.pos, w.target.pos) < 18) { u.target = w.target; u.chase = true; }
    }
  }
  removeFromWave(u) { const w = u.wave; if (!w) return; u.wave = null; w.units = w.units.filter(x => x !== u); for (const g of w.groups) g.units = g.units.filter(x => x !== u); }
  disband(w) { for (const u of w.units) { u.wave = null; } w.units = []; }
  waveTick() {
    const g = this.g;
    // enemy Wonder standing: everything goes after it
    if (g.time > (this.wonderT || 0)) {
      this.wonderT = g.time + 5;
      const w = g.entities.find(e => !e.dead && e.type === 'wonder' && e.team !== this.team && !e.constructing);
      if (w) { for (const wv of this.waves) wv.target = w; const army = this.idleArmy(); if (army.length >= 2 && (this.waveCount || this.agesFirstAttackReady(army))) this.startWave(army, w, false, 'wonder'); }
    }
    this.pushTick(); // early skirmish waves only (below); later everything goes into pushes
    if (g.time >= this.nextWave && g.time >= this.attackFrom && !this.gather && !this.pushes && g.time < (this.diff === 'hard' ? (g.fast ? 120 : 240) : this.attackFrom + 120)) { const army = this.idleArmy(); if (army.length >= 3) this.launchWave(army, this.diff === 'easy' ? 3 : Math.min(14, 3 + Math.floor(g.time / 90))); else this.nextWave = g.time + 15; }
    for (const w of this.waves) {
      w.units = w.units.filter(u => !u.dead); for (const grp of w.groups) grp.units = grp.units.filter(u => !u.dead);
      if (!w.units.length) continue;
      const c = w.units.reduce((a, u) => (a.x += u.pos.x / w.units.length, a.z += u.pos.z / w.units.length, a), { x: 0, z: 0 });
      if (w.target.dead && w.kind === 'harass') { this.disband(w); continue; }
      if (this.diff === 'easy' && w.kind !== 'push' && w.kind !== 'wonder' && g.time < 480 && w.units.length <= w.startN / 2) { const b = g.basePos(this.team); for (const u of w.units) { u.target = null; u.chase = false; u.attackMove = false; u.moveTo = new THREE.Vector3(b.x + (Math.random() - .5) * 16, 0, b.z + (Math.random() - .5) * 16); u.moveSet = g.time; } this.disband(w); continue; } // Easy: early raids fall back after losing half // raiders come home and join the next push
      if (w.target.dead && w.kind === 'push') { if (!g.teams[this.focus]?.alive) this.pickFocus(); const nt = this.pushTarget(c); if (!nt) { this.disband(w); continue; } w.target = nt; this.issue(w); }
      if (w.target.dead) {
        let best = null, bd = 1e9;
        for (const e of g.entities) if (!e.dead && e.team !== this.team) { const d = d2(e.pos, c) + (e.isBuilding ? 0 : 15); if (d < bd) { bd = d; best = e; } }
        if (!best) { this.disband(w); continue; }
        w.target = best; this.issue(w);
      }
      if (w.state === 'regroup') {
        if (g.time > w.regroupUntil) { w.state = 'march'; w.target = this.chooseTarget() || w.target; for (const grp of w.groups) grp.wp = null; this.issue(w); }
        continue;
      }
      // waypoint progress
      let reissue = false;
      for (const grp of w.groups) if (grp.wp && (grp.units.filter(u => d2(u.pos, grp.wp) < 12).length >= grp.units.length * 0.5 || g.time - (w.t0 || 0) > 45 || grp.units.filter(u => u.nav && u.nav.complete === false).length > grp.units.length * 0.5)) { grp.wp = null; reissue = true; } // reached, too slow, or unreachable: head for the target
      // pull back to regroup when losing badly
      const alive = w.units.length / w.startN, local = g.countNear(c, 20, this.enemy, false) + 1;
      if (w.kind === 'push' && this.decisive) { /* committed: no regroup */ } else if (w.kind === 'push' ? alive < 0.25 && w.units.length / local < 0.5 : (alive < 0.45 || w.units.length / local < 0.5) && Math.random() < 0.3 * (0.5 + this.traits.caution)) {
        const base = g.basePos(this.team), rally = new THREE.Vector3().lerpVectors(base, c, 0.35);
        w.state = 'regroup'; w.regroupUntil = g.time + 12 + Math.random() * 10;
        for (const u of w.units) { u.target = null; u.moveTo = new THREE.Vector3(rally.x + (Math.random() - .5) * 8, 0, rally.z + (Math.random() - .5) * 8); u.moveSet = g.time; u.attackMove = false; }
        // reinforce the regrouping wave with idle units
        for (const u of this.idleArmy().slice(0, 4)) { u.wave = w; w.units.push(u); w.groups[0].units.push(u); u.moveTo = w.units[0].moveTo.clone(); u.moveSet = g.time; }
        continue;
      }
      if (reissue || Math.random() < 0.3) this.issue(w);
    }
    this.waves = this.waves.filter(w => w.units.length);
  }
  buildTick() {
    const g = this.g, t = this.team, cy = g.getCY(t); if (!cy) return;
    if (g.buildings(t).some(b => b.constructing && !b.def.landmark && !b.def.seg)) return;
    const pw = g.power(t), tm = g.teams[t];
    let type = this.boIndex < BUILD_ORDER.length ? BUILD_ORDER[this.boIndex] : null;
    if (pw.prod - pw.use < 0) type = 'power';
    if (this.queenSave && type !== 'power' && g.threatNear(t) <= 0 && tm.credits < UNIT.queen.cost + 150) return; // Mantis: construction waits while saving for the Hive Queen
    // ages: Colony early, Interstellar ~4 min, Dominion ~7 min (sooner with ?fast=1); save credits once a landmark is due
    const lm0 = g.nextLandmark(t), age = tm.age || 0;
    // finite ore: once the map is mostly mined out, stop sinking credits into Dominion/Wonder unless already affordable - the army closes the game
    const oreLeft = g.ore.reduce((a, o) => a + Math.max(0, o.amount), 0), oreMax = (this.oreMax ??= Math.max(oreLeft, 1)), thin = oreLeft < oreMax * 0.35;
    const lm = lm0 && thin && age >= 2 && tm.credits < g.costOf(t, lm0) ? null : lm0;
    this.saveFor = null;
    const mantisQueen = age === 2 && g.slots[t] && g.slots[t].race === 'Mantis' && g.producer(t, 'factory') && !g.unitWhy(t, 'queen'); // Mantis: the Hive Queen comes before saving for Dominion
    if (age >= 1 && g.countType(t, 'factory') < 1 && type !== 'power') type = 'factory'; // the War Factory unlocks at Colony: always get one
    else if (lm && !g.reqWhy(t, lm) && !mantisQueen) {
      const locked = type && BUILD[type].age && age < BUILD[type].age;
      const due = age > 0 && g.time > (g.fast ? [20, 60, 110][age] : [0, (g.slots[t] && g.slots[t].race) === 'Mantis' ? 120 : 170, 400][age]) + (this.ageDelay ??= Math.random() * (g.fast ? 8 : 30));
      if (locked || (due && pw.prod - pw.use >= -BUILD[lm].power) || (!type && Math.random() < 0.35)) { type = lm; if (tm.credits < g.costOf(t, lm)) this.saveFor = lm; }
    } else if (lm && age >= 1 && g.reqWhy(t, lm) && g.countType(t, 'factory') < 1) type = 'factory';
    if (age >= 3 && !g.reqWhy(t, 'wonder') && (!thin || tm.credits >= BUILD.wonder.cost)) { type = 'wonder'; if (tm.credits < BUILD.wonder.cost) this.saveFor = 'wonder'; } // race for the Wonder
    if (type && BUILD[type].age && age < BUILD[type].age) return; // wait until the age is reached
    if (this.decisive && type !== 'power' && !(type === 'wonder' && tm.credits >= BUILD.wonder.cost)) return; // committed: credits go to units
    if (!thin && this.fortify()) return;
    const econ = type === 'factory' || (type && BUILD[type].landmark) || type === 'wonder' || BUILD[this.saveFor || 'power'].landmark; // tech/aging comes first unless the base is under attack
    { const dt = this.defenseType(); if (dt && type !== 'power' && (!econ || g.threatNear(t) > 0) && (dt === 'aaturret' || !this.saveFor && (!type || type === BUILD_ORDER[this.boIndex] || g.countType(t, 'turret') < 1) || this.saveFor && tm.credits > BUILD[this.saveFor].cost + BUILD[dt].cost)) type = dt; }
    if (!type) {
      if (pw.prod - pw.use < 30) type = 'power';
      else if (Math.random() < 0.15 && g.countType(t, 'refinery') < 3) type = 'refinery';
      else if (Math.random() < 0.1 && g.countType(t, 'factory') < 3) type = 'factory';
      else if (Math.random() < 0.08 && g.countType(t, 'vault') < 1 && g.has(t, 'refinery')) type = 'vault';
      else return;
    }
    if (thin && g.threatNear(t) <= 0 && (BUILD[type].turret || type === 'vault' || type === 'refinery')) return; // mined-out map: credits go to the army, not more static defence or refineries
    const reserve = this.strategy === 'build_army' && !BUILD[type].landmark ? 300 : 0;
    if (tm.credits < g.costOf(t, type) + reserve) { if (['factory', 'refinery', 'wonder', 'aaturret'].includes(type) || BUILD[type].landmark) this.saveFor = type; return; } // stop spending on units until it is affordable
    if (!g.reqMet(t, type)) return;
    const toward = Math.atan2(-cy.pos.z, -cy.pos.x); // defenses face the middle of the map
    for (let i = 0; i < 40; i++) {
      const def = BUILD[type].turret, a = def ? toward + (Math.random() - 0.5) * 1.6 : Math.random() * Math.PI * 2, r = def ? 12 + Math.random() * 8 : 9 + Math.random() * 16;
      const x = cy.pos.x + Math.cos(a) * r, z = cy.pos.z + Math.sin(a) * r;
      if (g.placeBuilding(t, type, Math.round(x), Math.round(z))) { if (type === BUILD_ORDER[this.boIndex]) this.boIndex++; return; }
    }
  }
  defenseType() { // a few turrets once established; anti-air turrets when enemy air has been seen
    const g = this.g, t = this.team, age = g.teams[t].age || 0;
    if (!g.has(t, 'barracks') || g.power(t).prod - g.power(t).use < 15) return null;
    const air = g.entities.filter(e => !e.dead && e.team !== t && e.def.fly).length; if (air) this.sawAir = Math.max(this.sawAir || 0, air);
    const aa = g.countType(t, 'aaturret'), tur = g.countType(t, 'turret');
    if (this.sawAir && aa < Math.min(3, 1 + Math.floor(this.sawAir / 3))) return 'aaturret';
    if (g.time > (g.fast ? 50 : 160) && tur < Math.min(4, 1 + age) && Math.random() < 0.5) return 'turret';
    return null;
  }
  fortify() { // once: a wall line with a gate in the middle across the approach to the base
    const g = this.g, t = this.team, cy = g.getCY(t); if (this.walled || !cy || g.time < (g.fast ? 70 : 200) || (g.teams[t].age || 0) < 1 || g.countType(t, 'factory') < 1 || g.teams[t].credits < 700 + (this.saveFor ? BUILD[this.saveFor].cost : 0)) return false;
    this.walled = true;
    const a = Math.atan2(-cy.pos.z, -cy.pos.x), px = -Math.sin(a), pz = Math.cos(a);
    for (const R of [24, 21, 27, 18, 30]) {
      const cx = cy.pos.x + Math.cos(a) * R, cz = cy.pos.z + Math.sin(a) * R, half = SEG * 2.5;
      const segs = lineSegments({ x: cx - px * half, z: cz - pz * half }, { x: cx + px * half, z: cz + pz * half });
      if (segs.length !== 5 || !segs.every((s, i) => g.canPlaceSeg(t, s.x, s.z, s.yaw, segs.slice(0, i)))) continue;
      g.placeSegs(t, 'wall', [segs[0], segs[1], segs[3], segs[4]]); g.placeSegs(t, 'gate', [segs[2]]);
      return true;
    }
    return false;
  }
  rebalanceAgesWorkers(workers, desiredWorkers, moveExisting) {
    const g = this.g, t = this.team, tm = g.teams[t], age = tm.age || 0, res = tm.res;
    if (!workers.length) return;
    const idle = w => !w.wstate || w.wstate === 'idle';
    if (!moveExisting && !workers.some(idle)) return;

    const R = ['food', 'wood', 'stone', 'ore'];
    const zero = () => ({ food: 0, wood: 0, stone: 0, ore: 0 });
    const demand = zero();
    const immediate = zero();
    const add = (cost, weight = 1) => {
      if (!cost || typeof cost !== 'object') return;
      for (const r of R) demand[r] += (cost[r] || 0) * weight;
    };
    const have = type => g.countType(t, type) > 0;
    const builds = [
      ['lumber_camp', 'mill', 'hut_barracks', 'mining_camp'],
      ['farm', 'farm', 'archery'],
      ['forge', 'stable'],
      ['power', 'refinery', 'factory', 'barracks'],
    ];
    const landmark = g.nextLandmark(t);
    const landmarkStarted = !!landmark && have(landmark);
    const lmCost = landmark && !landmarkStarted ? g.costOf(t, landmark) : null;
    add(lmCost);

    // Prerequisite buildings come first; optional buildings are a smaller demand.
    const seen = {};
    let prereqs = g.entities.filter(e => !e.dead && e.isBuilding && e.team === t && e.def.countsForAge === age).length;
    for (const type of (builds[age] || [])) {
      seen[type] = (seen[type] || 0) + 1;
      if (g.countType(t, type) >= seen[type]) continue;
      const d = g.bdef(t, type); if (!d) continue;
      let required = false;
      if (d.countsForAge === age && prereqs < 2 && !landmarkStarted && landmark) { required = true; prereqs++; }
      if (age === 3 && ['power', 'refinery', 'factory'].includes(type) && !landmarkStarted) required = true;
      add(d.cost, required ? 1.5 : 0.25);
      if (required) for (const r of R) immediate[r] += d.cost[r] || 0;
    }
    if (g.popUsed(t) >= g.popCap(t) - 2) add(g.bdef(t, 'house').cost);
    if (age >= 1) demand.wood += 60;

    // Units are paid for when queued. Reserve ongoing worker training and the next unit
    // for each production building, including resources needed to refill empty queues.
    const ut = g.unitTable();
    const remainingWorkers = Math.max(0, desiredWorkers - workers.length - (tm.queues.tc || []).length);
    if (remainingWorkers > 0) add(ut.worker.cost, Math.min(2, remainingWorkers) * 0.75);
    const military = [
      ['hut_barracks', age >= 2 ? 'legionary' : 'spearman'],
      ['archery', 'archer'], ['stable', 'knight'], ['barracks', 'rifle'], ['factory', 'tank'],
    ];
    const saving = !!lmCost && !g.reqWhy(t, landmark);
    for (const [building, unit] of military) {
      if (!g.has(t, building) || !ut[unit]) continue;
      const q = tm.queues[building] || [];
      if (q.length < 2) add(ut[unit].cost, saving ? 0.3 : 0.6);
    }

    if (g.isAgesMode !== false && !g.isSpaceMode && age === 0 && !have('hut_barracks')) {
      // Gather the wood for the Hut Barracks alongside the Bronze landmark reserve.
      if (have('lumber_camp') && have('mill')) demand.wood += g.costOf(t, 'hut_barracks').wood * 0.35;
    }

    // While the current landmark is being built, start preparing for the following age.
    if (landmarkStarted) {
      const following = AGES_LANDMARKS[age + 1];
      if (following) add(g.costOf(t, following), 0.35);
    }

    const tc = g.getCY(t);
    const available = {}, nodes = {}, rates = zero();
    for (const r of R) {
      nodes[r] = nearestNode(g, tc.pos, r, t);
      available[r] = !!nodes[r];
      const n = nodes[r];
      rates[r] = n && AGES_NODES[n.kind] ? AGES_NODES[n.kind].rate
        : AGES_NODES[r === 'wood' ? 'tree' : r === 'food' ? 'berry' : r].rate;
    }
    if (age === 4) {
      for (const r of R) demand[r] += r === 'food' ? 500 : r === 'wood' ? 300 : r === 'stone' ? 250 : 500;
    }

    // After reaching Bronze, start from 40/20/20/20. Missing landmark stone and ore
    // receive their mineral workers first; other resources then follow current demand.
    const carried = zero();
    for (const w of workers) if (w.cargo > 0 && w.carryType in carried) carried[w.carryType] += w.cargo;
    const shortfall = zero();
    for (const r of R) {
      if (!available[r]) continue;
      shortfall[r] = Math.max(0, demand[r] - (res[r] || 0) - carried[r]) / Math.max(0.1, rates[r]);
    }
    const totalDynamic = R.reduce((sum, r) => sum + shortfall[r], 0);
    const base = age === 0 ? { food: 0.58, wood: 0.42, stone: 0, ore: 0 }
      : { food: 0.40, wood: 0.20, stone: 0.20, ore: 0.20 };
    const mineralMissing = r => age >= 1 && !!lmCost && (r === 'stone' || r === 'ore') &&
      available[r] && (lmCost[r] || 0) > (res[r] || 0);

    const shares = zero();
    for (const r of R) {
      if (!available[r]) continue;
      const dynamic = totalDynamic > 0 ? shortfall[r] / totalDynamic : base[r];
      if (age === 0) {
        shares[r] = 0.55 * base[r] + 0.45 * dynamic;
        // Once one resource has a clear surplus, move most of its workers to the other.
        if (totalDynamic > 0 && demand[r] > 0 && shortfall[r] <= 0) shares[r] *= 0.35;
      } else {
        shares[r] = 0.65 * base[r] + 0.35 * dynamic;
        if (totalDynamic > 0 && shortfall[r] <= 0 && !mineralMissing(r)) shares[r] *= 0.4;
      }
    }

    if (age >= 1 && lmCost) {
      // Keep wood coming while prerequisite buildings are still waiting for it.
      if (available.wood) {
        let urgentWood = Math.max(0, immediate.wood - (res.wood || 0));
        if (urgentWood > 0 && shares.wood < 0.24) {
          const extra = Math.min(0.24 - shares.wood, Math.max(0, shares.food - 0.36));
          shares.food -= extra; shares.wood += extra;
        }
      }
      const minerals = ['stone', 'ore'].filter(mineralMissing)
        .sort((x, y) => ((lmCost[y] - res[y]) / lmCost[y]) - ((lmCost[x] - res[x]) / lmCost[x]));
      for (const r of minerals) {
        const fraction = Math.max(0, ((lmCost[r] || 0) - (res[r] || 0)) / Math.max(1, lmCost[r] || 1));
        // Start mineral gathering at the base share or higher. Ease back toward the
        // base split as the mineral reserve fills.
        const wanted = 0.20 + 0.05 * fraction;
        if (shares[r] >= wanted) continue;
        let transfer = wanted - shares[r];
        const donors = R.filter(k => k !== r && !mineralMissing(k) && shares[k] > 0)
          .sort((x, y) => shortfall[x] - shortfall[y]);
        for (const k of donors) {
          const floor = k === 'food' ? (shortfall.food > 0 ? 0.38 : 0.20)
            : k === 'wood' ? (immediate.wood > (res.wood || 0) ? 0.20 : 0.12) : 0.02;
          const amount = Math.min(transfer, Math.max(0, shares[k] - floor));
          shares[k] -= amount; shares[r] += amount; transfer -= amount;
          if (transfer <= 1e-9) break;
        }
      }
    }

    if (moveExisting) {
      const prev = this._agesShares;
      if (prev && this._agesBalanceAge === age) {
        for (const r of R) shares[r] = 0.4 * prev[r] + 0.6 * shares[r];
      }
      this._agesShares = { ...shares };
    }
    for (const r of R) if (!available[r]) shares[r] = 0;

    let sum = R.reduce((x, r) => x + shares[r], 0);
    if (sum <= 0) {
      for (const r of R) shares[r] = base[r];
      sum = R.reduce((x, r) => x + shares[r], 0);
    }
    const target = zero();
    const exact = zero();
    const priority = r => mineralMissing(r)
      ? 1 + ((lmCost[r] || 0) - (res[r] || 0)) / Math.max(1, lmCost[r] || 1) : 0;
    for (const r of R) exact[r] = workers.length * shares[r] / sum;

    // Allocate mineral workers before distributing the remaining workforce.
    let left = workers.length;
    const allocationOrder = [...R].sort((x, y) => priority(y) - priority(x));
    for (const r of allocationOrder) {
      target[r] = Math.floor(exact[r]);
      left -= target[r];
    }
    if (workers.length >= 4) {
      for (const r of allocationOrder.filter(mineralMissing)) {
        if (target[r] > 0) continue;
        if (left > 0) { target[r]++; left--; continue; }
        const donor = ['food', 'wood'].sort((x, y) => target[y] - target[x])[0];
        if (target[donor] > 1) { target[donor]--; target[r]++; }
      }
    }
    const order = [...R].sort((x, y) => (exact[y] - target[y]) - (exact[x] - target[x]));
    for (let i = 0; i < left; i++) target[order[i % R.length]]++;
    this._agesWorkerTargets = target;

    const counts = zero();
    for (const w of workers) {
      if (!idle(w) && R.includes(w.gatherRes)) counts[w.gatherRes]++;
    }
    const dist = (w, r) => {
      const n = nodes[r];
      return n ? Math.hypot(w.pos.x - n.pos.x, w.pos.z - n.pos.z) : 0;
    };
    const send = (w, r) => {
      if (!idle(w) && (w.wstate === 'toBuild' || w.wstate === 'build')) {
        // Finish the current building, then gather the newly assigned resource.
        w.gatherRes = r;
      } else {
        if (!assignWorkerToResource(g, w, r)) return false;
      }
      return true;
    };

    const mineralPriority = r => age >= 1 && lmCost && (r === 'stone' || r === 'ore') &&
      (lmCost[r] || 0) > (res[r] || 0);
    const nextNeed = () => R.filter(r => available[r] && counts[r] < target[r])
      .sort((x, y) => (Number(mineralPriority(y)) - Number(mineralPriority(x))) ||
        ((target[y] - counts[y]) - (target[x] - counts[x])))[0];

    for (const w of workers.filter(idle)) {
      let pick = nextNeed();
      if (!pick) pick = [...R].filter(r => available[r]).sort((x, y) => shares[y] - shares[x])[0] || 'food';
      if (assignWorkerToResource(g, w, pick) || assignWorkerToResource(g, w, 'wood') || assignWorkerToResource(g, w, 'food')) {
        if (R.includes(w.gatherRes)) counts[w.gatherRes]++;
      }
    }
    if (!moveExisting) return;

    const moved = new Set();
    let guard = workers.length;
    while (guard-- > 0) {
      const pick = nextNeed();
      if (!pick) break;
      const candidates = workers.filter(w => !moved.has(w) && !idle(w) && R.includes(w.gatherRes) && counts[w.gatherRes] > target[w.gatherRes]);
      if (!candidates.length) break;
      // Prefer workers that are not building and are closest to the needed resource.
      const building = w => w.wstate === 'toBuild' || w.wstate === 'build';
      candidates.sort((x, y) => (Number(building(x)) - Number(building(y))) ||
        ((y.gatherRes && counts[y.gatherRes] - target[y.gatherRes]) - (x.gatherRes && counts[x.gatherRes] - target[x.gatherRes])) * 8 +
        ((x.cargo || 0) - (y.cargo || 0)) * 1.5 +
        dist(x, pick) - dist(y, pick));
      const w = candidates[0], old = w.gatherRes;
      moved.add(w);
      if (send(w, pick)) { counts[old]--; counts[w.gatherRes]++; }
    }
  }
  updateAges(dt) {
    const g = this.g, t = this.team, tm = g.teams[t];
    if (!tm || !tm.alive || !tm.res) return;
    const agedUp = this._agesBalanceAge != null && this._agesBalanceAge !== (tm.age || 0);
    if ((this._agesT = (this._agesT || 0) - dt) > 0 && !agedUp) return;
    this._agesT = 1.5 * this.pace;
    const tc = g.getCY(t); if (!tc) return;
    const age = tm.age || 0, res = tm.res;
    const workers = g.entities.filter(e => !e.dead && !e.isBuilding && e.team === t && e.def.worker);
    const desiredWorkers = Math.min(20, age === 0 ? 10 : age === 1 ? (!g.isSpaceMode && g.isAgesMode !== false ? 16 : 14) : 18);

    // 1. Rebalance workers toward the next landmark and upcoming production every 10 s,
    // and immediately after an age-up. New idle workers also use the current allocation.
    const ageChanged = this._agesBalanceAge !== age;
    const due = ageChanged || this._agesBalanceAt == null || g.time - this._agesBalanceAt >= 10;
    this.rebalanceAgesWorkers(workers, desiredWorkers, due);
    if (due) { this._agesBalanceAge = age; this._agesBalanceAt = g.time; }

    // Helper to place an Ages building near TC or near a resource
    const militaryEnabled = g.isAgesMode !== false && !g.isSpaceMode;
    const tryBuild = (type, nearPos = null) => {
      if (g.reqWhy(t, type) || !g.canAfford(t, g.costOf(t, type))) return false;
      // Easy waits after it can first afford its first landmark; resources stay reserved meanwhile.
      const delay = agesAIDifficulty(g.difficulty || this.diff).firstAgeUpDelay;
      if (delay > 0 && age === 0 && type === 'lm_bronze') {
        if (this._agesFirstReady == null) this._agesFirstReady = g.time;
        if (g.time - this._agesFirstReady < delay) return false;
      }
      if (militaryEnabled && !AGES_LANDMARKS.includes(type)) {
        const c = g.costOf(t, type);
        if ((age > 0 || g.countType(t, 'lm_bronze') > 0) && !preservesLandmark(c)) return false;
        if (type !== 'house' || g.popUsed(t) < g.popCap(t)) {
          if (!leavesReplacement(c) && !(type === 'hut_barracks' && (age > 0 || g.countType(t, 'lm_bronze') > 0))) return false;
        }
      }
      const origin = nearPos || tc.pos;
      for (let i = 0; i < 24; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = nearPos ? (4 + Math.random() * 6) : (8 + Math.random() * 14);
        const x = Math.max(-82, Math.min(82, origin.x + Math.cos(a) * r));
        const z = Math.max(-82, Math.min(82, origin.z + Math.sin(a) * r));
        if (g.canPlace(t, type, x, z)) {
          const placed = !!g.placeBuilding(t, type, x, z);
          // The landmark has been paid for and has its own builders; start the barracks now.
          if (placed && militaryEnabled && type === 'lm_bronze' && !g.countType(t, 'hut_barracks')) tryBuild('hut_barracks');
          return placed;
        }
      }
      return false;
    };

    const constructing = type => g.entities.some(e => !e.dead && e.isBuilding && e.team === t && e.type === type && e.constructing);
    const haveOrBuilding = type => g.countType(t, type) > 0;

    // Stand up and restore the minimum army before spending on the economy.
    const military = agesAIDifficulty(g.difficulty || this.diff);
    const minArmy = military.minArmy, attackSize = military.firstAttack;
    const isCombat = type => {
      const d = g.unitTable()[type];
      return !!d && !d.worker && !d.tradeCart && type !== 'harvester' && type !== 'scout';
    };
    const unitCost = type => (g.tdefs && g.tdefs[t] && g.tdefs[t].unit && g.tdefs[t].unit[type]?.cost) || g.unitTable()[type]?.cost;
    const standingArmy = () => g.entities.filter(e => !e.dead && !e.isBuilding && e.team === t && isCombat(e.type)).length;
    const pendingArmy = () => Object.values(tm.queues || {}).reduce((n, q) => n + (q || []).filter(x => isCombat(x.type)).length, 0);
    const preservesLandmark = cost => {
      const lm = g.nextLandmark(t);
      // A started landmark has already been paid for. Until then, an affordable one is fully reserved.
      if (!lm || haveOrBuilding(lm) || !cost || typeof cost !== 'object') return true;
      const lc = g.costOf(t, lm);
      if (!g.canAfford(t, lc)) return true;
      return Object.entries(lc).every(([k, v]) => !(cost[k] > 0) || (res[k] || 0) - cost[k] >= v);
    };
    const combatCandidates = () => {
      const types = [
        ...(age >= 2 ? ['rifle', 'legionary'] : []),
        'archer', 'clubman', 'slinger', 'spearman',
        ...(age >= 2 ? ['knight'] : []),
      ];
      const lm = g.nextLandmark(t);
      const lc = lm && !haveOrBuilding(lm) ? g.costOf(t, lm) : {};
      const score = type => {
        const c = unitCost(type) || {};
        let total = 0;
        for (const [k, v] of Object.entries(c)) {
          const need = lc[k] || 0;
          // Prefer units paid for with resources the next landmark does not need.
          const pressure = need > 0 ? ((res[k] || 0) - v >= need && (res[k] || 0) >= need ? 0.2 : 2.5) : 0.15;
          total += v * pressure;
        }
        if (!militaryAffordable(type)) total += 10;
        return total;
      };
      const militaryAffordable = type => preservesLandmark(unitCost(type)) && g.canAfford(t, unitCost(type));
      return types.filter(type => {
        const d = g.unitTable()[type];
        if (!d || !g.has(t, d.from) || (d.age || 0) > age) return false;
        if ((tm.queues[d.from] || []).length >= 2) return false;
        if (g.unitWhy && g.unitWhy(t, type)) return false;
        return true;
      }).sort((a, b) => score(a) - score(b));
    };

    let replacementReserve = null;
    const leavesReplacement = cost => {
      if (!replacementReserve || !cost || typeof cost !== 'object') return true;
      return Object.entries(replacementReserve).every(([k, v]) =>
        !(cost[k] > 0) || (res[k] || 0) - cost[k] >= v);
    };

    if (militaryEnabled) {
      const current = new Set(g.entities.filter(e => !e.dead && !e.isBuilding && e.team === t && isCombat(e.type)));
      const standing = current.size;
      if (this._agesArmyUnits) {
        for (const u of this._agesArmyUnits) if (!current.has(u)) { this._agesRebuildingArmy = true; break; }
      }
      this._agesArmyUnits = current;
      if (standing >= minArmy) this._agesRebuildingArmy = false;

      const bronzeStarted = age > 0 || haveOrBuilding('lm_bronze');
      if (bronzeStarted) {
        // Secure an affordable landmark before training or rebuilding units.
        const lm = g.nextLandmark(t);
        if (lm && !haveOrBuilding(lm) && !g.reqWhy(t, lm) && g.canAfford(t, g.costOf(t, lm))) tryBuild(lm);

        if (!haveOrBuilding('hut_barracks')) {
          const bc = g.costOf(t, 'hut_barracks');
          if (preservesLandmark(bc)) tryBuild('hut_barracks');
        }

        // Build the minimum army, plus the extra unit needed for the first attack.
        const target = this.waveCount ? minArmy : Math.max(minArmy, attackSize);
        // Queue one priority unit per decision to keep food flowing to workers and landmarks.
        for (let n = 0; n < 1; n++) {
          const total = standingArmy() + pendingArmy();
          if (total >= target) break;
          const rebuilding = !!this._agesRebuildingArmy && standingArmy() < minArmy;
          // Pace the initial build-up so that workers and prerequisite farms keep coming.
          if (!rebuilding && this._agesLastMilitary != null && g.time - this._agesLastMilitary < 8) break;
          const choice = combatCandidates().find(type => {
            const c = unitCost(type);
            if (!preservesLandmark(c) || !g.canAfford(t, c)) return false;
            if (!rebuilding) {
              const ws = workers.length + (tm.queues.tc || []).length;
              if (age >= 1 && ws < desiredWorkers && (c.food || 0) > 0 &&
                  (res.food || 0) - c.food < (unitCost('worker').food || 0) && !(tm.queues.tc || []).length) return false;
              if (age <= 1 && g.countType(t, 'farm') < 2) {
                const farmWood = g.costOf(t, 'farm').wood;
                // Preserve wood for the next prerequisite farm while building the initial army.
                if ((c.wood || 0) > 0 && (res.wood || 0) - c.wood < farmWood) return false;
              }
            }
            const next = g.nextLandmark(t);
            if (next && !haveOrBuilding(next)) {
              const lc = g.costOf(t, next);
              // Don't drain food or minerals close to the next landmark.
              for (const [k, v] of Object.entries(c)) {
                if (!lc[k]) continue;
                const have = res[k] || 0;
                if (have >= lc[k] && have - v < lc[k] && this._agesLastMilitary != null &&
                    g.time - this._agesLastMilitary < 12) return false;
              }
            }
            return true;
          });
          if (choice && g.enqueue(t, choice)) this._agesLastMilitary = g.time;
        }

        if (this._agesRebuildingArmy && standingArmy() + pendingArmy() < minArmy) {
          const candidates = combatCandidates();
          const lm2 = g.nextLandmark(t);
          const lc2 = lm2 && !haveOrBuilding(lm2) && g.canAfford(t, g.costOf(t, lm2)) ? g.costOf(t, lm2) : null;
          if (candidates.length && !lc2) replacementReserve = unitCost(candidates[0]);
        }
      }
    }

    // 2. Pop cap management: build House whenever pop is within 1 of cap (and no house already building)
    const pu = g.popUsed(t), pc = g.popCap(t);

    // In Bronze and later ages, place prerequisite buildings before spending on other things.
    const preferredPrereq = age === 1 ? 'farm' : age === 2 ? (g.countType(t, 'forge') > 0 ? 'stable' : 'forge') : null;
    const pendingPrereqs = () => {
      if (!preferredPrereq) return 0;
      const placed = g.entities.filter(e => !e.dead && e.isBuilding && e.team === t && e.def.countsForAge === age).length;
      return Math.max(0, 2 - placed);
    };
    if (pendingPrereqs() > 0 && pu < pc) tryBuild(preferredPrereq);
    const leavesPrereqs = cost => {
      const missing = pendingPrereqs();
      if (!missing || !cost) return true;
      // Reserve one prerequisite building at a time; build it as soon as affordable.
      const pcst = g.costOf(t, preferredPrereq);
      return Object.entries(pcst).every(([k, v]) => (res[k] || 0) - (cost[k] || 0) >= v);
    };
    if (pu >= pc - 1 && pc < 200 && !constructing('house')) {
      // A house is still urgent when the AI is actually at its population cap.
      if (pu >= pc || leavesPrereqs(g.costOf(t, 'house'))) tryBuild('house');
    }

    // 3. Queue workers from TC up to desiredWorkers
    const tcQ = tm.queues.tc || [];
    if (workers.length + tcQ.filter(x => x.type === 'worker').length < desiredWorkers && tcQ.length < 2) {
      const wc = unitCost('worker');
      const protect = militaryEnabled && (age > 0 || haveOrBuilding('lm_bronze'));
      if (!protect || (preservesLandmark(wc) && leavesReplacement(wc))) g.enqueue(t, 'worker');
    }

    // Send extra workers to landmarks. Construction supports multiple builders.
    for (const b of g.entities) {
      if (b.dead || !b.isBuilding || b.team !== t || !b.constructing || !b.def.landmark) continue;
      const wanted = age === 0 || g.isSpaceMode || g.isAgesMode === false
        ? Math.min(age === 0 ? 3 : 4, Math.max(1, Math.floor(workers.length / 3)))
        : Math.min(6, Math.max(1, Math.floor(workers.length / 2)));
      let builders = workers.filter(w => w.buildTarget === b && (w.wstate === 'build' || w.wstate === 'toBuild')).length;
      if (builders >= wanted) continue;
      const free = workers.filter(w => w.wstate !== 'build' && w.wstate !== 'toBuild')
        .sort((x, y) => (d2(x.pos, b.pos) + (x.cargo || 0)) - (d2(y.pos, b.pos) + (y.cargo || 0)));
      for (const w of free) {
        if (builders >= wanted) break;
        if (assignWorkerToBuild(g, w, b)) builders++;
      }
    }

    // 4. Era build order + landmark age-ups
    const landmark = g.nextLandmark(t);
    const savingForLandmark = !!landmark && !haveOrBuilding(landmark) && !g.reqWhy(t, landmark);
    if (savingForLandmark && g.canAfford(t, g.costOf(t, landmark))) tryBuild(landmark);

    let gatherRates = null;
    const currentGatherRates = () => {
      if (gatherRates) return gatherRates;
      gatherRates = { food: 0, wood: 0, stone: 0, ore: 0 };
      const econ = agesGatherMultiplier(g, t);
      const mult = ((AGES_ERAS[age] || AGES_ERAS[0]).harvest || 1) * econ * AGES_GATHER_SCALE;
      for (const w of workers) {
        if (!w.wstate || w.wstate === 'idle' || w.wstate === 'build' || w.wstate === 'toBuild') continue;
        const r = w.gatherRes;
        if (!(r in gatherRates)) continue;
        const n = w.nodeTarget;
        const base = n && n.kind && AGES_NODES[n.kind] && AGES_NODES[n.kind].resource === r
          ? AGES_NODES[n.kind].rate
          : (AGES_NODES[r === 'wood' ? 'tree' : r === 'food' ? 'berry' : r].rate);
        const camp = (r === 'wood' ? ['lumber_camp'] : r === 'food' ? ['mill'] : ['mining_camp']).some(c => g.has(t, c));
        gatherRates[r] += base * mult * (camp ? 0.88 : 0.72);
      }
      if (g.has(t, 'refinery')) {
        gatherRates.ore += 18 * econ * g.entities.filter(e => !e.dead && e.team === t && e.type === 'harvester').length;
      }
      return gatherRates;
    };
    const optionalBuild = (type, nearPos = null) => {
      if (g.reqWhy(t, type) || !g.canAfford(t, g.costOf(t, type))) return false;
      // Defer extra Stone Age buildings while saving for Bronze, unless the full
      // landmark reserve remains or the base is under attack.
      if (age === 0 && (type === 'hut_barracks' || type === 'mining_camp') && landmark &&
          !haveOrBuilding(landmark) && !(g.threatNear(t) > 0)) {
        const c = g.costOf(t, type), lc = g.costOf(t, landmark);
        if (!Object.entries(lc).every(([k, v]) => (res[k] || 0) - (c[k] || 0) >= v)) return false;
      }
      const d = g.bdef(t, type);
      if (pendingPrereqs() > 0 && d && d.countsForAge !== age && !leavesPrereqs(g.costOf(t, type))) return false;
      if (savingForLandmark && !haveOrBuilding(landmark)) {
        if (!agesLandmarkPurchaseAllowed(res, g.costOf(t, type), g.costOf(t, landmark), currentGatherRates())) return false;
      }
      return tryBuild(type, nearPos);
    };
    const nearResource = r => {
      const n = nearestNode(g, tc.pos, r, t);
      return n ? n.pos : null;
    };
    const optionalNear = type => optionalBuild(type,
      type === 'lumber_camp' ? nearResource('wood') :
      type === 'mill' ? nearResource('food') :
      type === 'mining_camp' ? nearResource('stone') : null);

    if (age === 0) {
      if (!haveOrBuilding('lumber_camp') && g.time >= 5) {
        optionalNear('lumber_camp');
      } else if (!haveOrBuilding('mill') && g.time >= 20) {
        optionalNear('mill');
      } else {
        if (militaryEnabled) {
          // Keep enough wood aside to start the Hut Barracks together with the Bronze landmark.
          // The Mining Camp is retried in later ages after the Bronze prerequisites are placed.
          if (haveOrBuilding('lm_bronze') && haveOrBuilding('hut_barracks') &&
              !haveOrBuilding('mining_camp') && (res.wood || 0) >= g.costOf(t, 'mining_camp').wood + g.costOf(t, 'farm').wood * 2) {
            optionalNear('mining_camp');
          }
        } else if (!haveOrBuilding('hut_barracks') && g.time >= 100 && !optionalBuild('hut_barracks')) {
          if (!haveOrBuilding('mining_camp') && g.time >= 115) optionalNear('mining_camp');
        } else if (haveOrBuilding('hut_barracks') && !haveOrBuilding('mining_camp') && g.time >= 115) {
          optionalNear('mining_camp');
        }
      }
    } else if (age === 1) {
      if (g.countType(t, 'farm') < 2) optionalBuild('farm');
      if (!haveOrBuilding('archery')) optionalBuild('archery');
      if (!haveOrBuilding('market')) optionalBuild('market');
    } else if (age === 2) {
      if (!haveOrBuilding('forge')) optionalBuild('forge');
      if (!haveOrBuilding('stable')) optionalBuild('stable');
    } else if (age === 3) {
      if (!haveOrBuilding('power')) optionalBuild('power');
      else if (!haveOrBuilding('refinery')) optionalBuild('refinery');
      else {
        if (!haveOrBuilding('barracks')) optionalBuild('barracks');
        if (!haveOrBuilding('factory')) optionalBuild('factory');
      }
    }

    if (landmark && !haveOrBuilding(landmark) && !g.reqWhy(t, landmark)) tryBuild(landmark);

    // Retry earlier-age buildings that were deferred or destroyed, without starving the next landmark.
    // Wait until the current age has its prerequisite buildings placed, unless there is no next landmark.
    if (age > 0) {
      const ld = landmark ? g.bdef(t, landmark) : null;
      let currentPlaced = !landmark || haveOrBuilding(landmark) || !g.reqWhy(t, landmark);
      if (!currentPlaced && ld) {
        if (ld.reqEraBuildings) {
          const { era, count } = ld.reqEraBuildings;
          currentPlaced = g.entities.filter(e => !e.dead && e.isBuilding && e.team === t && e.def.countsForAge === era).length >= count;
        } else if (ld.req) currentPlaced = haveOrBuilding(ld.req);
      }
      if (currentPlaced) {
        const earlier = [
          ['mining_camp', 0], ['hut_barracks', 0], ['lumber_camp', 0], ['mill', 0],
          ['farm', 1], ['archery', 1], ['market', 1],
          ['forge', 2], ['stable', 2],
          ['power', 3], ['refinery', 3], ['barracks', 3], ['factory', 3],
        ];
        for (const [type, era] of earlier) {
          if (era >= age) continue;
          const target = type === 'farm' ? 2 : 1;
          if (g.countType(t, type) < target) {
            // One retry per decision, to avoid pulling many workers off gathering at once.
            if (optionalNear(type)) break;
          }
        }
      }
    }

    // 5. Train combat units (respecting landmark saving when close)
    const nextLm = g.nextLandmark(t);
    const savingLm = nextLm && !haveOrBuilding(nextLm) && !g.reqWhy(t, nextLm);
    if (!savingLm || g.threatNear(t) > 0) {
      const threatened = g.threatNear(t) > 0;
      const train = unit => {
        const cost = militaryEnabled ? unitCost(unit) : g.unitTable()[unit]?.cost;
        if (militaryEnabled) {
          if (!preservesLandmark(cost)) return false;
          // Keep additional production moderate while saving for the next landmark.
          const target = this.waveCount ? minArmy : Math.max(minArmy, attackSize);
          const total = standingArmy() + pendingArmy();
          if (!threatened && (total >= Math.max(target, age === 0 ? attackSize : 12))) return false;
          if (!threatened && (age > 0 || haveOrBuilding('lm_bronze'))) {
            const deficit = total < target;
            if (deficit) return false; // priority training above uses the least costly resources
            const nextCost = nextLm && !haveOrBuilding(nextLm) ? g.costOf(t, nextLm) : null;
            // Extra units must leave the next landmark's resources intact.
            if (nextCost && cost && !Object.entries(cost).every(([k, v]) =>
              !nextCost[k] || (res[k] || 0) - v >= nextCost[k])) return false;
          }
        }
        if (!threatened && cost) {
          if (!leavesPrereqs(cost)) return false;
          // Keep a small defense while advancing through Bronze and later ages.
          if (age >= 1 && nextLm && !haveOrBuilding(nextLm)) {
            const army = g.entities.filter(e => !e.dead && !e.isBuilding && e.team === t && !e.def.worker && e.type !== 'scout' && e.type !== 'harvester' && !e.def.tradeCart).length;
            if (army >= 6) {
              const lc = g.costOf(t, nextLm);
              const spare = Object.entries(cost).every(([k, v]) => !lc[k] || (res[k] || 0) - v >= lc[k]);
              if (!spare && this._agesLastMilitary != null && g.time - this._agesLastMilitary < 30) return false;
            }
          }
        }
        const ok = g.enqueue(t, unit);
        if (ok) this._agesLastMilitary = g.time;
        return ok;
      };
      if (g.has(t, 'factory') && (tm.queues.factory || []).length < 2) train('tank');
      if (g.has(t, 'barracks') && (tm.queues.barracks || []).length < 2) train('rifle');
      if (g.has(t, 'stable') && (tm.queues.stable || []).length < 2) train('knight');
      if (g.has(t, 'archery') && (tm.queues.archery || []).length < 2) train('archer');
      if (g.has(t, 'hut_barracks') && (tm.queues.hut_barracks || []).length < 2) {
        train(age >= 2 ? 'legionary' : (Math.random() < 0.65 ? 'spearman' : 'slinger'));
      }
    }

    // 6. Launch raids (first raid ~5:00 with ~6 units on Normal; earlier on Hard)
    const firstRaidT = this.diff === 'hard' ? 210 : (this.diff === 'easy' ? 390 : 290);
    const army = g.units(t).filter(u => !u.def.worker && !u.def.tradeCart && u.type !== 'harvester' && u.type !== 'scout' && !u.wave);
    const waveSize = militaryEnabled ? (this.waveCount ? Math.min(attackSize, 6) : attackSize) : 6;
    if (g.time >= firstRaidT && army.length >= waveSize && g.time >= (this._nextAgesWave || 0)) {
      const target = this.chooseTarget(false);
      if (target) {
        const send = militaryEnabled && !this.waveCount ? attackSize : Math.min(army.length, 8);
        this.startWave(army.slice(0, send), target, false, 'assault');
        this._nextAgesWave = g.time + 75;
      }
    }
    this.waveTick();
  }

}
function d2(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
function prio(e) { return !e || e.dead ? 9 : e.type === 'factory' || e.type === 'barracks' ? 0 : e.type === 'cy' ? 1 : e.isBuilding && !e.def.seg ? 2 : !e.isBuilding ? 3 : 4; }
function centroid(us) { const c = { x: 0, z: 0 }; for (const u of us) { c.x += u.pos.x / us.length; c.z += u.pos.z / us.length; } return c; }

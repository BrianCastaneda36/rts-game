// Ages mode motion binder: connects Grok Bot's Ages logic events (game.events, see AGES_HOOKS.md on feature/ages-mode)
// to the motion modules: Construction, GatherFX, AgeUp and the resource HUD.
// Loaded by index.html. Does nothing at all unless the match is Ages mode (game.isAgesMode), so Quick Battle is untouched.
//
// Logic events consumed (game.events):
//   construction:start / construction:progress / construction:finish
//   gather:chop / gather:quarry / gather:mine / gather:farm   (gather:farm covers berry, deer and farm; node.kind decides)
//   tree:depleted
//   ageup:start (landmark placed = research begins) / ageup:swap (new age takes effect) / ageup:end
//
// Audio: forwards each logic event once to Sound Board Specialist's window CustomEvents (sf:...), and the motion
// modules are attached with emitAudio:false so nothing is fired twice.
import { THREE } from './T.js';
import { heightAt } from './terrain.js';
import { AGES_EVENTS, emitAges } from './ages-events.js';
import { attachConstruction, Construction } from './construction-fx.js';
import { attachGatherFX, GatherFX } from './gather-fx.js';
import { attachAgeUp, AgeUp } from './ageup.js';
import { attachAgesHUD, AgesHUD } from './ages-hud.js';

// The age-up camera sweep and its cinematic wait for Brian's approval.
export const AGES_MOTION_FLAGS = { ageUpCameraSweep: false };

const AGE_KEYS = ['stone', 'bronze', 'iron', 'industrial', 'space'];

function makeFallingTree(kind) {
  const g = new THREE.Group();
  const pine = kind === 'pine';
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, pine ? 3.4 : 2.8, 7), new THREE.MeshStandardMaterial({ color: 0x5a3e26, roughness: 0.95 }));
  trunk.position.y = pine ? 1.7 : 1.4; trunk.castShadow = true; g.add(trunk);
  const fol = new THREE.MeshStandardMaterial({ color: pine ? 0x2f5526 : 0x3f6b2a, roughness: 0.9 });
  if (pine) {
    for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(1.7 - i * 0.4, 2.0, 8), fol); c.position.y = 2.6 + i * 1.2; c.castShadow = true; g.add(c); }
  } else {
    const a = new THREE.Mesh(new THREE.IcosahedronGeometry(1.8, 1), fol); a.position.y = 3.9; a.castShadow = true; g.add(a);
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(1.2, 1), fol); b.position.set(0.7, 4.9, 0.2); g.add(b);
  }
  return g;
}

export function bindAgesMotion(game) {
  if (!game || !game.isAgesMode || !game.events || game.__agesMotionBound) return game && game.__agesMotionBound;
  const cf = attachConstruction(game); cf.emitAudio = false;
  const gf = attachGatherFX(game); gf.emitAudio = false;
  const af = attachAgeUp(game); af.emitAudio = false;
  const hud = attachAgesHUD({ game }); hud.emitAudio = false;
  document.body.classList.add('sf-ages');

  const sites = new Map(); // entity -> construction id
  const B = { game, sites, counts: {}, cinematic: null, pendingAge: null };
  game.__agesMotionBound = B;
  window.AgesMotionBind = B;
  const count = (n) => { B.counts[n] = (B.counts[n] || 0) + 1; };
  const local = (p) => p && (p.team == null || p.team === game.me || p.team < 0);
  const posOf = (p) => p ? { x: p.x, y: p.y, z: p.z } : undefined;

  // ---------- construction ----------
  game.events.on('construction:start', (p) => {
    count('construction:start');
    const e = p.entity; if (!e || !e.mesh) return;
    const r = (e.def && e.def.r) || 3;
    const builders = [];
    const id = Construction.begin(e.mesh, { r: r * 1.05, center: e.pos, rot: e.mesh.rotation.y, builders }, 0, { type: p.type, age: p.age, landmark: !!(e.def && e.def.landmark), fullScale: new THREE.Vector3(e.mesh.scale.x, 1, e.mesh.scale.z) });
    sites.set(e, id);
    if (local(p)) emitAges(AGES_EVENTS.buildStart, { id: e.id, type: p.type, age: p.age, landmark: !!(e.def && e.def.landmark), pos: posOf(p.position) });
  });
  game.events.on('construction:progress', (p) => {
    count('construction:progress');
    const id = sites.get(p.entity); if (id == null) return;
    Construction.progress(id, Math.min(0.999, p.progress));
    if (local(p)) emitAges(AGES_EVENTS.buildProgress, { id: p.entity.id, type: p.type, progress: p.progress, active: true, pos: posOf(p.position) });
  });
  game.events.on('construction:finish', (p) => {
    count('construction:finish');
    const e = p.entity; const id = sites.get(e);
    if (id != null) { Construction.complete(id); sites.delete(e); }
    if (local(p)) emitAges(AGES_EVENTS.buildComplete, { id: e && e.id, type: p.type, landmark: !!(e && e.def && e.def.landmark), age: p.age, pos: posOf(p.position) });
  });
  // builders' hammer dust: track workers building each site
  const vis = game.updateVisuals.bind(game);
  let bt = 0;
  game.updateVisuals = (dt) => {
    vis(dt);
    bt += dt; if (bt < 0.5 || !sites.size) return; bt = 0;
    for (const [e, id] of sites) {
      if (e.dead) { Construction.cancel(id); sites.delete(e); continue; }
      if (!e.constructing && sites.has(e)) { /* finish event handles completion */ }
      const list = [];
      for (const u of game.entities) if (!u.dead && !u.isBuilding && u.team === e.team && u.def && u.def.worker && u.buildTarget === e && u.wstate === 'build') list.push(u.pos);
      Construction.setBuilders(id, list);
    }
  };

  // ---------- gathering ----------
  const nodeKind = (p) => (p.node && (p.node.kind || (p.node.oreCrystal ? 'ore' : null))) || null;
  const gatherPos = (p) => (p.node && p.node.pos) ? p.node.pos : p.position;
  const onGather = (p, fn, node) => {
    count('gather');
    const pos = gatherPos(p); if (!pos) return;
    fn(pos);
    if (local(p)) emitAges(AGES_EVENTS.workerGather, { resource: p.resource, node, action: p.action, pos: posOf(pos) });
  };
  game.events.on('gather:chop', (p) => onGather(p, (pos) => GatherFX.chop(pos, p.entity && p.entity.pos ? { x: p.entity.pos.x - pos.x, z: p.entity.pos.z - pos.z } : undefined), 'tree'));
  game.events.on('gather:quarry', (p) => onGather(p, (pos) => GatherFX.quarry(pos), 'stone'));
  game.events.on('gather:mine', (p) => onGather(p, (pos) => GatherFX.mine(pos), 'ore'));
  game.events.on('gather:farm', (p) => {
    const k = nodeKind(p);
    if (k === 'berry') onGather(p, (pos) => GatherFX.forage(pos), 'berry');
    else if (k === 'deer') onGather(p, (pos) => GatherFX.hunt(pos), 'deer');
    else onGather(p, (pos) => GatherFX.farm(pos), 'farm');
  });
  game.events.on('tree:depleted', (p) => {
    count('tree:depleted');
    const n = p.node; const pos = (n && n.pos) || p.position; if (!pos) return;
    const tree = makeFallingTree(n && n.treeKind);
    tree.position.set(pos.x, heightAt(pos.x, pos.z), pos.z);
    game.scene.add(tree);
    let dir;
    if (p.entity && p.entity.pos) dir = { x: pos.x - p.entity.pos.x, z: pos.z - p.entity.pos.z }; // fall away from the worker
    GatherFX.treeFall(tree, dir, { externalStump: true, remove: true, onDone: (o) => game.scene.remove(o) });
    emitAges(AGES_EVENTS.treeFall, { pos: posOf(pos) });
  });

  // ---------- drop-off: +N float when a worker's cargo lands in the stockpile ----------
  const carry = new Map();
  const scanDropoff = () => {
    if (!hud.native) return;
    for (const u of game.entities) {
      if (u.dead || u.isBuilding || !u.def || !u.def.worker) continue;
      const prev = carry.get(u);
      const cur = u.cargo || 0;
      if (prev && prev.cargo > 0.5 && cur < 0.05 && u.team === game.me) {
        const kind = prev.type;
        if (kind) { hud.deposit(kind, Math.round(prev.cargo), u.pos); emitAges(AGES_EVENTS.resourceDropoff, { resource: kind, amount: Math.round(prev.cargo), pos: posOf(u.pos) }); count('dropoff'); }
      }
      carry.set(u, { cargo: cur, type: u.carryType || u.gatherRes || (prev && prev.type) });
    }
  };
  const upd = game.updateVisuals;
  game.updateVisuals = (dt) => { upd(dt); try { scanDropoff(); } catch (e) {} };

  // ---------- age-up ----------
  // ageup:start = landmark placed, research begins (audio: research start). The cinematic plays when the new age
  // actually takes effect (ageup:swap), so the banner "THE X AGE BEGINS" matches the era change.
  game.events.on('ageup:start', (p) => {
    count('ageup:start');
    if (p.team !== game.me) return;
    B.pendingAge = p.toAge;
    emitAges(AGES_EVENTS.ageUpStart, { age: AGE_KEYS[p.toAge] ?? p.toAge, ageIndex: p.toAge, fromAge: p.fromAge, duration: p.duration });
  });
  game.events.on('ageup:swap', (p) => {
    count('ageup:swap');
    if (p.team !== game.me || !game.isAgesMode) return;
    const to = p.toAge ?? p.age;
    if (!AGES_MOTION_FLAGS.ageUpCameraSweep) {
      // Keep forwarding the age-up sound events without starting the cinematic.
      emitAges(AGES_EVENTS.ageUpSwap, { age: AGE_KEYS[to] ?? to, ageIndex: to, fromAge: p.fromAge }); count('sf:age-up-swap');
      emitAges(AGES_EVENTS.ageUpEnd, { age: AGE_KEYS[to] ?? to, ageIndex: to, skipped: false }); count('sf:age-up-end');
      return;
    }
    B.cinematic = AgeUp.play(to, {
      center: p.position,
      onSwap: () => { emitAges(AGES_EVENTS.ageUpSwap, { age: AGE_KEYS[to] ?? to, ageIndex: to, fromAge: p.fromAge }); count('sf:age-up-swap'); },
      onDone: (i, info) => { emitAges(AGES_EVENTS.ageUpEnd, { age: AGE_KEYS[to] ?? to, ageIndex: to, skipped: info.skipped }); count('sf:age-up-end'); B.cinematic = null; },
    });
  });
  game.events.on('ageup:end', (p) => { count('ageup:end'); B.pendingAge = null; });

  return B;
}

async function boot() {
  for (let i = 0; i < 2400; i++) {
    const g = window.game;
    if (g && g.events && g.time > 0) { if (g.isAgesMode) bindAgesMotion(g); return; }
    await new Promise(r => setTimeout(r, 250));
  }
}
if (typeof window !== 'undefined' && !/[?&]agesdemo=1\b/.test(location.search)) boot();

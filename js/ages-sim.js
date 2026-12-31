// Ages Mode simulation: resource nodes, worker gather/build state machine, and trade carts.
import { THREE } from './T.js';
import { heightAt, BASES } from './terrain.js';
import { makeStump, makeBerryBush, makeStoneOutcrop, makeDeer, makeOre, geo, pbr } from './models.js';
import { AGES_NODES, AGES_ERAS, AGES_GATHER_SCALE } from './ages-defs.js';

const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const posObj = p => ({ x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) });

function makeStandalonePine() {
  const g = geo(), o = new THREE.Group();
  const tr = new THREE.Mesh(g.cyl8, pbr('woodDark'));
  tr.scale.set(0.32, 1.8, 0.32); tr.position.y = 0.9; tr.castShadow = true; o.add(tr);
  const f1 = new THREE.Mesh(g.cone, pbr('foliage'));
  f1.scale.set(1.6, 2.2, 1.6); f1.position.y = 2.4; f1.castShadow = true; o.add(f1);
  const f2 = new THREE.Mesh(g.cone, pbr('foliage'));
  f2.scale.set(1.2, 1.8, 1.2); f2.position.y = 3.5; f2.castShadow = true; o.add(f2);
  return o;
}

export function spawnAgesNodes(game) {
  game.agesNodes = [];
  let nid = 1;
  const addNode = (kind, x, z, mesh, extra = {}) => {
    const spec = AGES_NODES[kind];
    const y = heightAt(x, z);
    if (mesh) { mesh.position.set(x, y, z); game.scene.add(mesh); }
    const node = {
      id: nid++,
      kind,
      resource: spec.resource,
      action: spec.action,
      rate: spec.rate,
      amount: spec.amount,
      max: spec.amount,
      pos: mesh ? mesh.position : new THREE.Vector3(x, y, z),
      mesh: mesh || null,
      depleted: false,
      ...extra,
    };
    game.agesNodes.push(node);
    return node;
  };

  // 1. Register existing terrain trees as choppable wood nodes
  const tp = game.terrain && game.terrain._treePoints;
  if (tp) {
    for (const kind of ['pine', 'broad']) {
      for (const pt of (tp[kind] || [])) {
        addNode('tree', pt.x, pt.z, null, { treeKind: kind, treeIdx: pt.idx });
      }
    }
  }

  const safeSpot = (bx, bz, ang, dist) => {
    for (let tries = 0; tries < 12; tries++) {
      const a = ang + tries * 0.25;
      const x = Math.max(-86, Math.min(86, bx + Math.cos(a) * dist));
      const z = Math.max(-86, Math.min(86, bz + Math.sin(a) * dist));
      if (heightAt(x, z) > 0.35) return [x, z];
    }
    return [Math.max(-86, Math.min(86, bx + Math.cos(ang) * dist)), Math.max(-86, Math.min(86, bz + Math.sin(ang) * dist))];
  };

  const stoneNodes = [];
  const starts = BASES.slice(0, game.slots.length);
  starts.forEach((b, bi) => {
    const inward = Math.atan2(-b.z, -b.x);

    const nearbyTrees = game.agesNodes.filter(n => n.kind === 'tree' && d2(n.pos, b) < 30).length;
    if (nearbyTrees < 24) {
      for (let c = 0; c < 2; c++) {
        const ca = inward + (c === 0 ? 1.15 : -1.15);
        const [cx, cz] = safeSpot(b.x, b.z, ca, 21);
        const count = 16;
        for (let k = 0; k < count; k++) {
          const a = (k / count) * Math.PI * 2 + c;
          const r = 1.8 + (k % 4) * 1.45;
          const x = Math.max(-88, Math.min(88, cx + Math.cos(a) * r));
          const z = Math.max(-88, Math.min(88, cz + Math.sin(a) * r));
          if (heightAt(x, z) <= 0.3) continue;
          addNode('tree', x, z, makeStandalonePine());
        }
      }
    }

    const [bbx, bbz] = safeSpot(b.x, b.z, inward + 0.55, 15.5);
    for (let k = 0; k < AGES_NODES.berry.perStart; k++) {
      const a = (k / AGES_NODES.berry.perStart) * Math.PI * 2;
      addNode('berry', bbx + Math.cos(a) * 2.4, bbz + Math.sin(a) * 2.4, makeBerryBush(bi * AGES_NODES.berry.perStart + k));
    }

    const [dx0, dz0] = safeSpot(b.x, b.z, inward - 0.55, 19);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.3;
      addNode('deer', dx0 + Math.cos(a) * 2.5, dz0 + Math.sin(a) * 2.5, makeDeer(bi * 4 + k));
    }

    for (let s = 0; s < 2; s++) {
      const [sx, sz] = safeSpot(b.x, b.z, inward + (s === 0 ? 2.1 : -2.1), 19 + s * 3);
      stoneNodes.push(addNode('stone', sx, sz, makeStoneOutcrop(bi * 2 + s)));
    }

    const [ox, oz] = safeSpot(b.x, b.z, inward + 0.05, 22);
    const om = makeOre(bi + 1);
    om.scale.setScalar(1.15);
    addNode('ore', ox, oz, om);
  });

  const centerSpots = [
    ['stone', -18, 12], ['stone', 18, -12], ['stone', -12, -22], ['stone', 12, 22],
    ['berry', -24, 0], ['berry', 24, 0],
    ['ore', -15, -8], ['ore', 15, 8],
  ];
  centerSpots.forEach(([kind, x, z], i) => {
    if (heightAt(x, z) <= 0.3) return;
    const mesh = kind === 'stone' ? makeStoneOutcrop(10 + i) : kind === 'berry' ? makeBerryBush(20 + i) : makeOre(20 + i);
    const n = addNode(kind, x, z, mesh);
    if (kind === 'stone') stoneNodes.push(n);
  });

  if (stoneNodes.length && game.later) {
    game.later(() => {
      import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => {
        const loader = new GLTFLoader();
        loader.loadAsync('assets/props/scan_rock_02.glb?v=62').then(gltf => {
          const tpl = gltf.scene;
          tpl.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
          for (let i = 0; i < stoneNodes.length; i++) {
            const n = stoneNodes[i];
            if (n.depleted) continue;
            const clone = tpl.clone(true);
            clone.position.copy(n.pos);
            clone.rotation.y = (i * 1.37) % (Math.PI * 2);
            const frac = 0.45 + 0.55 * (n.amount / n.max);
            clone.scale.setScalar(2.4 * frac);
            if (n.mesh && n.mesh.parent) game.scene.remove(n.mesh);
            n.mesh = clone;
            n._baseScale = 2.4;
            game.scene.add(clone);
          }
        }).catch(() => {});
      }).catch(() => {});
    });
  }
}

export function nearestDropoff(game, pos, team, resource) {
  let best = null, bd = 1e9;
  for (const e of game.entities) {
    if (e.dead || !e.isBuilding || e.team !== team || e.constructing) continue;
    const drops = e.def && e.def.dropoff;
    if (!drops || !drops.includes(resource)) continue;
    const d = d2(e.pos, pos);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

export function nearestNode(game, pos, resource, team = 0, maxD = 1e9) {
  let best = null, bd = maxD;
  for (const n of (game.agesNodes || [])) {
    if (n.depleted || n.amount <= 0) continue;
    if (resource && n.resource !== resource) continue;
    const d = d2(n.pos, pos);
    const score = d - (n.kind === 'deer' ? 2.5 : 0);
    if (score < bd) { bd = score; best = n; }
  }
  if (!resource || resource === 'food') {
    for (const e of game.entities) {
      if (e.dead || !e.isBuilding || e.team !== team || e.constructing || !e.def.isFarm) continue;
      const d = d2(e.pos, pos);
      if (d < bd) {
        bd = d;
        best = { id: 'farm_' + e.id, kind: 'farm', resource: 'food', action: 'farm', rate: AGES_NODES.farm.rate, amount: Infinity, max: Infinity, pos: e.pos, entity: e, depleted: false };
      }
    }
  }
  if (!resource || resource === 'ore') {
    for (const o of (game.ore || [])) {
      if (o.amount <= 0) continue;
      const d = d2(o.pos, pos);
      if (d < bd) {
        bd = d;
        best = { id: 'orefield_' + o.field + '_' + Math.round(o.pos.x), kind: 'ore', resource: 'ore', action: 'mine', rate: AGES_NODES.ore.rate, amount: o.amount, max: o.max, pos: o.pos, oreCrystal: o, depleted: false };
      }
    }
  }
  return best;
}

export function depleteNode(game, node, worker) {
  if (node.depleted) return;
  node.depleted = true;
  node.amount = 0;
  const age = (game.teams[worker ? worker.team : 0] && game.teams[worker ? worker.team : 0].age) || 0;
  if (node.kind === 'tree') {
    if (node.treeKind != null && node.treeIdx != null && game.terrain && game.terrain.hideTree) {
      game.terrain.hideTree(node.treeKind, node.treeIdx);
    } else if (node.mesh && node.mesh.parent) {
      game.scene.remove(node.mesh);
    }
    const stump = makeStump();
    stump.position.set(node.pos.x, heightAt(node.pos.x, node.pos.z), node.pos.z);
    game.scene.add(stump);
    node.stumpMesh = stump;
    if (game.events) {
      game.events.emit('tree:depleted', { entity: worker || null, node, position: posObj(node.pos), team: worker ? worker.team : -1, age });
    }
  } else if (node.oreCrystal) {
    node.oreCrystal.amount = 0;
    if (node.oreCrystal.mesh && node.oreCrystal.mesh.parent) game.scene.remove(node.oreCrystal.mesh);
  } else if (node.mesh && node.mesh.parent) {
    game.scene.remove(node.mesh);
  }
}

export function assignWorkerToResource(game, u, resource, node = null) {
  const n = node || nearestNode(game, u.pos, resource, u.team);
  if (!n) return false;
  u.gatherRes = n.resource;
  u.nodeTarget = n;
  u.buildTarget = null;
  u.wstate = (u.carryType && u.carryType !== n.resource && u.cargo > 0) ? 'toDropoff' : 'toNode';
  u.moveTo = null;
  u.target = null;
  return true;
}

export function assignWorkerToBuild(game, u, bld) {
  if (!bld || bld.dead) return false;
  u.buildTarget = bld;
  u.nodeTarget = null;
  u.wstate = 'toBuild';
  u.moveTo = null;
  u.target = null;
  return true;
}

export function updateWorker(game, u, dt) {
  const tm = game.teams[u.team];
  if (!tm || !tm.res) return;
  const age = tm.age || 0;
  const era = AGES_ERAS[age] || AGES_ERAS[0];
  const cap = u.def.cap || 10;
  const econMult = game.isHuman(u.team) ? 1.0 : (game.difficulty === 'easy' ? 0.7 : game.difficulty === 'hard' ? 1.25 : 1.0);
  const harvestMult = (era.harvest || 1.0) * econMult * AGES_GATHER_SCALE;

  if (u.moveTo && u.wstate === 'idle') {
    game.moveToward(u, u.moveTo, dt);
    if (game.arrived(u, 1.2)) u.moveTo = null;
    u.mood = 'moving';
    return;
  }

  switch (u.wstate || 'idle') {
    case 'toBuild': {
      const b = u.buildTarget;
      if (!b || b.dead || (!b.constructing && b.hp >= b.maxHp - 0.5)) {
        u.buildTarget = null;
        u.wstate = u.gatherRes ? 'toNode' : 'idle';
        break;
      }
      u.mood = 'to build ' + b.def.name;
      if (game.edist(u, b) > 2.2) game.moveToward(u, b.pos, dt);
      else u.wstate = 'build';
      break;
    }
    case 'build': {
      const b = u.buildTarget;
      if (!b || b.dead) { u.buildTarget = null; u.wstate = u.gatherRes ? 'toNode' : 'idle'; break; }
      if (game.edist(u, b) > 3.2) { u.wstate = 'toBuild'; break; }
      if (b.constructing) {
        u.mood = 'building ' + b.def.name;
      } else if (b.hp < b.maxHp - 0.5) {
        u.mood = 'repairing ' + b.def.name;
        b.hp = Math.min(b.maxHp, b.hp + (b.maxHp / Math.max(8, b.def.time || 15)) * dt);
      } else {
        u.buildTarget = null;
        if (b.def.isFarm) assignWorkerToResource(game, u, 'food');
        else if (u.gatherRes) u.wstate = 'toNode';
        else u.wstate = 'idle';
      }
      break;
    }
    case 'toNode': {
      if (u.cargo >= cap - 0.01) { u.wstate = 'toDropoff'; break; }
      let n = u.nodeTarget;
      if (!n || n.depleted || (n.entity && n.entity.dead) || (n.oreCrystal ? n.oreCrystal.amount <= 0 : n.amount <= 0)) {
        n = u.nodeTarget = nearestNode(game, u.pos, u.gatherRes || 'wood', u.team);
      }
      if (!n) {
        u.mood = 'no ' + (u.gatherRes || 'resource');
        u.wstate = u.cargo > 0 ? 'toDropoff' : 'idle';
        break;
      }
      u.gatherRes = n.resource;
      u.mood = 'to ' + n.resource;
      const reach = n.entity ? (n.entity.r + 1.4) : 2.1;
      if (d2(u.pos, n.pos) > reach) game.moveToward(u, n.pos, dt);
      else { u.wstate = 'gather'; u._gatherTickT = 0; }
      break;
    }
    case 'gather': {
      const n = u.nodeTarget;
      if (!n || n.depleted || (n.entity && n.entity.dead) || (n.oreCrystal ? n.oreCrystal.amount <= 0 : n.amount <= 0)) {
        u.nodeTarget = null;
        u.wstate = u.cargo > 0 ? 'toDropoff' : 'toNode';
        break;
      }
      u.carryType = n.resource;
      u.mood = n.action + 'ing ' + n.resource;
      const avail = n.oreCrystal ? n.oreCrystal.amount : n.amount;
      const take = Math.min(n.rate * harvestMult * dt, avail, cap - u.cargo);
      if (n.oreCrystal) {
        n.oreCrystal.amount -= take;
        n.amount = n.oreCrystal.amount;
        if (n.oreCrystal.mesh) n.oreCrystal.mesh.scale.setScalar(0.4 + 0.6 * Math.max(0, n.oreCrystal.amount) / n.oreCrystal.max);
      } else if (Number.isFinite(n.amount)) {
        n.amount -= take;
        if (n.mesh && n.kind !== 'tree') {
          const base = n._baseScale || 1;
          n.mesh.scale.setScalar(base * (0.45 + 0.55 * Math.max(0, n.amount) / n.max));
        }
      }
      u.cargo += take;
      u._gatherAcc = (u._gatherAcc || 0) + take;
      u._gatherTickT = (u._gatherTickT || 0) + dt;
      if (u._gatherTickT >= 0.6) {
        const amt = u._gatherAcc;
        u._gatherTickT = 0; u._gatherAcc = 0;
        if (game.events) {
          const payload = { entity: u, position: posObj(u.pos), team: u.team, age, resource: n.resource, action: n.action, amount: +amt.toFixed(3), node: n };
          game.events.emit('gather:tick', payload);
          game.events.emit('gather:' + n.action, payload);
        }
      }
      if (Number.isFinite(n.amount) && n.amount <= 0.01) {
        depleteNode(game, n, u);
        u.nodeTarget = null;
        u.wstate = u.cargo >= cap * 0.5 ? 'toDropoff' : 'toNode';
        break;
      }
      if (u.cargo >= cap - 0.01) u.wstate = 'toDropoff';
      break;
    }
    case 'toDropoff': {
      const res = u.carryType || u.gatherRes || 'wood';
      const drop = nearestDropoff(game, u.pos, u.team, res);
      if (!drop) { u.mood = 'no drop-off'; return; }
      u.mood = 'returning ' + res;
      if (game.edist(u, drop) > 1.8) game.moveToward(u, drop.pos, dt);
      else u.wstate = 'unload';
      break;
    }
    case 'unload': {
      const res = u.carryType || u.gatherRes || 'wood';
      const amt = u.cargo;
      if (amt > 0) {
        tm.res[res] = (tm.res[res] || 0) + amt;
        if (res === 'ore') tm.credits = tm.res.ore;
        tm.earned += amt;
      }
      u.cargo = 0;
      u.wstate = 'toNode';
      break;
    }
    default: {
      u.mood = 'idle';
      break;
    }
  }
}

export function updateTradeCarts(game, dt) {
  for (const u of game.entities) {
    if (u.dead || u.isBuilding || !u.def.tradeCart) continue;
    const tm = game.teams[u.team];
    const mk = game.entities.find(e => !e.dead && e.isBuilding && e.team === u.team && e.type === 'market' && !e.constructing);
    const tc = game.getCY(u.team);
    if (!mk || !tc) continue;
    if (!u._tradeDir) u._tradeDir = 'toTC';
    const dest = u._tradeDir === 'toTC' ? tc : mk;
    if (game.edist(u, dest) > 2.2) {
      game.moveToward(u, dest.pos, dt);
      u.mood = 'trading';
    } else {
      if (u._tradeDir === 'toTC') {
        const gain = Math.max(8, Math.round(d2(mk.pos, tc.pos) * 0.6));
        tm.res.ore = (tm.res.ore || 0) + gain;
        tm.credits = tm.res.ore;
        tm.earned += gain;
      }
      u._tradeDir = u._tradeDir === 'toTC' ? 'toMarket' : 'toTC';
    }
  }
}

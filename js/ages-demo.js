// Ages mode motion demo (?agesdemo=1). Runs construction, gathering, age-up and HUD in turn on the existing map.
// Loaded only by the ?agesdemo=1 hook in index.html. Placeholder meshes stand in for Game Designer's era art.
import { THREE } from './T.js';
import { heightAt } from './terrain.js';
import { attachConstruction, Construction } from './construction-fx.js';
import { attachGatherFX, GatherFX } from './gather-fx.js';
import { attachAgeUp, AgeUp } from './ageup.js';
import { attachAgesHUD, AgesHUD } from './ages-hud.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.info('[agesdemo]', ...a);

function label(text) {
  let el = document.getElementById('agesDemoLabel');
  if (!el) { el = document.createElement('div'); el.id = 'agesDemoLabel'; el.style.cssText = 'position:fixed;left:50%;bottom:22%;transform:translateX(-50%);z-index:8000;padding:6px 18px;background:rgba(4,8,12,.7);border:1px solid rgba(255,255,255,.25);color:#f4efe2;font:700 20px Rajdhani,sans-serif;letter-spacing:.18em;text-transform:uppercase;pointer-events:none'; document.body.appendChild(el); }
  el.textContent = text; el.style.display = text ? '' : 'none';
}

// ---------- placeholders ----------
function mat(c, r = 0.9) { return new THREE.MeshStandardMaterial({ color: c, roughness: r }); }
function placeholderBuilding(era = 'stone') {
  const g = new THREE.Group();
  const style = {
    stone: { wall: 0x9a8462, roof: 0x6e5432, h: 2.6 },
    bronze: { wall: 0xb59a6a, roof: 0x8a5a2a, h: 3.0 },
    iron: { wall: 0x8d8a84, roof: 0x5a3a2a, h: 3.4 },
    industrial: { wall: 0x7a7468, roof: 0x3e4448, h: 3.8 },
    space: { wall: 0x9fb4c4, roof: 0x2a6a8a, h: 4.2 },
  }[era];
  const body = new THREE.Mesh(new THREE.BoxGeometry(4.2, style.h, 3.6), mat(style.wall)); body.position.y = style.h / 2; body.castShadow = body.receiveShadow = true;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.4, 1.8, 4), mat(style.roof)); roof.position.y = style.h + 0.9; roof.rotation.y = Math.PI / 4; roof.castShadow = true;
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.6, 0.1), mat(0x3a2818)); door.position.set(0, 0.8, 1.82);
  g.add(body, roof, door); g.userData.era = era;
  return g;
}
function placeholderTree() {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 3.2, 7), mat(0x5a3e26)); trunk.position.y = 1.6; trunk.castShadow = true;
  const f1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.9, 1), mat(0x3f6b2a)); f1.position.y = 4.2; f1.castShadow = true;
  const f2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.3, 1), mat(0x4d7d30)); f2.position.set(0.6, 5.4, 0.2); f2.castShadow = true;
  g.add(trunk, f1, f2); return g;
}
function place(obj, x, z) { obj.position.set(x, heightAt(x, z), z); return obj; }

async function waitGame() {
  for (let i = 0; i < 1200; i++) { if (window.game && window.game.time > 0.5 && window.game.fx) return window.game; await sleep(250); }
  throw new Error('agesdemo: game never started');
}

async function run() {
  const g = await waitGame();
  attachConstruction(g); attachGatherFX(g); attachAgeUp(g); attachAgesHUD({ game: g });
  AgesHUD.show();
  document.body.classList.add('sf-ages');
  const res = { food: 200, wood: 200, stone: 100, ore: 0 };
  AgesHUD.set({ ...res, pop: 5, popCap: 5 });
  const D = window.AgesDemo = { phase: 'start', log: [], marks: {} };
  const mark = (n) => { D.phase = n; D.log.push([n, +g.time.toFixed(2)]); log(n); label(n); };

  // stage near the player's base, offset toward map centre
  const b = g.basePos(g.me).clone();
  const sx = Math.sign(b.x || 1), sz = Math.sign(b.z || 1);
  const cx = b.x - sx * 14, cz = b.z - sz * 10;
  const focus = (x, z, dist) => { g.camTarget.set(x, 0, z); if (dist) { g.camDist = dist; g.zoomTo = null; } };
  const events = [];
  for (const n of ['sf:age-up-start', 'sf:age-up-swap', 'sf:age-up-end', 'sf:build-start', 'sf:build-complete', 'sf:worker-gather', 'sf:tree-fall', 'sf:resource-dropoff']) window.addEventListener(n, e => events.push([n, e.detail && (e.detail.age ?? e.detail.resource ?? e.detail.node ?? e.detail.id ?? true)]));
  D.events = events;

  await sleep(1500);

  // 1. construction
  mark('construction: foundation');
  focus(cx, cz + 2, 30);
  let bld = place(placeholderBuilding('stone'), cx, cz); g.scene.add(bld);
  const builders = [new THREE.Vector3(cx - 3, 0, cz + 2.4), new THREE.Vector3(cx + 3.1, 0, cz + 2.2)];
  builders.forEach(p => p.y = heightAt(p.x, p.z));
  const id = Construction.begin(bld, { w: 5.4, d: 4.8, builders }, 0);
  // Step progress by a fixed increment per tick (not wall clock) so every stage is shown even if the
  // page stalls under load; each tick lasts at least ~0.35 s of rendered time.
  const STEPS = 36;
  let lastStage = '';
  for (let i = 1; i < STEPS; i++) {
    const p = i / STEPS;
    await sleep(320);
    Construction.progress(id, p * 0.999);
    const st = p < 0.08 ? 'construction: foundation' : p < 0.32 ? 'construction: scaffolding' : 'construction: building rises';
    if (st !== lastStage) { lastStage = st; mark(st); }
    await sleep(60);
  }
  Construction.complete(id);
  mark('construction: complete');
  await sleep(3200);

  // 2. gathering
  const gx = cx + 9;
  const tree = place(placeholderTree(), gx, cz - 1); g.scene.add(tree);
  focus(cx + 4, cz, 30);
  mark('gather: chop wood');
  for (let i = 0; i < 6; i++) { GatherFX.chop(new THREE.Vector3(gx, tree.position.y, cz - 1), { x: -1, z: 0 }); res.wood += 4; AgesHUD.deposit('wood', 4, tree.position); await sleep(650); }
  mark('gather: tree falls');
  GatherFX.treeFall(tree, { x: -1, z: 0.35 });
  await sleep(4200);
  const qx = cx - 9, qz = cz - 4;
  const quarry = place(new THREE.Mesh(new THREE.DodecahedronGeometry(1.6, 0), mat(0x8a8a86)), qx, qz); quarry.scale.y = 0.7; g.scene.add(quarry);
  mark('gather: stone quarry');
  for (let i = 0; i < 5; i++) { GatherFX.quarry(quarry.position); res.stone += 3; AgesHUD.deposit('stone', 3, quarry.position); await sleep(600); }
  const ox = cx - 6, oz = cz + 7;
  const ore = place(new THREE.Mesh(new THREE.OctahedronGeometry(1.1, 0), new THREE.MeshStandardMaterial({ color: 0x3a3430, roughness: 0.5, metalness: 0.6, emissive: 0x3a2a08 })), ox, oz); g.scene.add(ore);
  mark('gather: ore mine');
  for (let i = 0; i < 5; i++) { GatherFX.mine(ore.position); res.ore += 3; AgesHUD.deposit('ore', 3, ore.position); await sleep(600); }
  const fx0 = cx + 4, fz = cz + 8;
  const farm = place(new THREE.Mesh(new THREE.BoxGeometry(5, 0.25, 3.5), mat(0x9a7a32)), fx0, fz); farm.position.y += 0.12; g.scene.add(farm);
  mark('gather: farm');
  for (let i = 0; i < 4; i++) { GatherFX.farm(new THREE.Vector3(fx0 + (Math.random() - .5) * 3, farm.position.y, fz + (Math.random() - .5) * 2)); res.food += 4; AgesHUD.deposit('food', 4, farm.position); await sleep(650); }
  const bx = cx + 11, bz = cz + 5;
  const bush = place(new THREE.Mesh(new THREE.IcosahedronGeometry(0.8, 1), mat(0x3d6a2c)), bx, bz); bush.position.y += 0.6; g.scene.add(bush);
  mark('gather: berry forage + deer hunt');
  for (let i = 0; i < 3; i++) { GatherFX.forage(bush.position); res.food += 3; AgesHUD.deposit('food', 3, bush.position); await sleep(600); }
  const deer = new THREE.Vector3(bx + 2, 0, bz - 3); deer.y = heightAt(deer.x, deer.z);
  for (let i = 0; i < 3; i++) { GatherFX.hunt(deer); res.food += 5; AgesHUD.deposit('food', 5, deer); await sleep(600); }
  AgesHUD.set({ pop: 5, popCap: 5 }); AgesHUD.flashPop();
  await sleep(1500);

  // 3. age-ups
  const tc = g.getCY ? g.getCY(g.me) : null;
  const center = tc ? tc.pos.clone() : b.clone();
  for (const idx of [1, 3]) {
    focus(cx, cz + 2, 52);
    await sleep(800);
    mark('age-up: ' + AgeUp.AGES[idx].name);
    const before = { target: g.camTarget.clone(), dist: g.camDist, pos: g.camera.position.clone(), quat: g.camera.quaternion.clone() };
    await AgeUp.play(idx, {
      center,
      onSwap: (i, age) => {
        // placeholder era swap: recolour the demo building
        const nb = placeholderBuilding(age.key); nb.position.copy(bld.position); nb.rotation.copy(bld.rotation); g.scene.remove(bld); g.scene.add(nb); bld = nb; D.swappedTo = age.key; D.bld = nb;
      },
      onDone: (i, info) => {
        const dp = g.camera.position.distanceTo(before.pos), dq = Math.abs(g.camera.quaternion.dot(before.quat));
        D.marks['restore_' + idx] = { posErr: +dp.toFixed(4), quatDot: +dq.toFixed(6), targetErr: +g.camTarget.distanceTo(before.target).toFixed(4), distErr: +Math.abs(g.camDist - before.dist).toFixed(4), skipped: info.skipped };
      },
    });
    mark('age-up done: ' + AgeUp.AGES[idx].name);
    await sleep(1800);
  }
  label('');
  D.phase = 'done';
  log('done', JSON.stringify(D.marks), JSON.stringify(events));
}

run().catch(e => console.error('[agesdemo]', e));

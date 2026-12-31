// Per-race defenses: turret, anti-air turret, wall and gate. Visuals come from the race GLBs (assets/models) with a
// procedural fallback; every piece gets a team-colour marker. Walls/gates are 6-unit segments that snap end to end.
import { THREE } from './T.js';
import { glbMesh } from './glb.js';
import { TEAM_COLORS, BUILD } from './defs.js';

export const SEG = 6;
const mats = {};
const M = (c, o = {}) => mats[c + JSON.stringify(o)] || (mats[c + JSON.stringify(o)] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.4, ...o }));
const RACE_COL = { BlueAvian: 0x6fb6ff, Reptilian: 0x6fbf4a, Nordic: 0xcdb98a, Mantis: 0x8fcf5a, Anunnaki: 0xe8b547 };

function procedural(type, race) {
  const g = new THREE.Group(), c = RACE_COL[race] || 0x999999, base = M(0x5a5f66), acc = M(c, { emissive: c, emissiveIntensity: 0.25 });
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  if (type === 'aa') {
    const m = glbMesh('aa_turret', tc);
    if (m) {
      const root = new THREE.Group(); root.add(m);
      const tg = m.getObjectByName('turret_group'); if (tg) root.userData.turret = tg;
      return root;
    }
  }
  if (type === 'turret') { add(new THREE.CylinderGeometry(1.4, 1.7, 1.2, 10), base, 0, 0.6, 0); add(new THREE.BoxGeometry(1.4, 0.9, 1.6), acc, 0, 1.65, 0); add(new THREE.CylinderGeometry(0.16, 0.16, 2, 8).rotateX(Math.PI / 2), base, 0, 1.7, 1.4); }
  else if (type === 'aaturret') { add(new THREE.CylinderGeometry(1.3, 1.6, 1.0, 10), base, 0, 0.5, 0); for (const s of [-0.45, 0.45]) add(new THREE.CylinderGeometry(0.2, 0.2, 2.2, 8).rotateX(-0.9), acc, s, 1.9, 0.3); }
  else if (type === 'wall') { add(new THREE.BoxGeometry(SEG, 2.4, 1.3), base, 0, 1.2, 0); add(new THREE.BoxGeometry(SEG, 0.3, 1.45), acc, 0, 2.3, 0); }
  else if (type === 'gate') { for (const s of [-2.6, 2.6]) add(new THREE.BoxGeometry(0.8, 3.2, 1.6), base, s, 1.6, 0); add(new THREE.BoxGeometry(SEG, 0.5, 1.4), acc, 0, 3.0, 0); }
  return g;
}

export function defenseMesh(type, team, race) {
  const root = new THREE.Group(), tc = TEAM_COLORS[team % TEAM_COLORS.length];
  const key = (type === 'aaturret' ? 'aa' : type) + '_' + race;
  const m = (type === 'turret' && glbMesh('turret_bldg', tc)) || glbMesh(key) || procedural(type, race); m.userData.model = true; root.add(m); if (m.userData && m.userData.turret) root.userData.turret = m.userData.turret;
  const marker = M(tc, { emissive: tc, emissiveIntensity: 0.6 });
  if (BUILD[type].seg) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(SEG * 0.92, 0.12, 0.12), marker); strip.position.set(0, 0.15, 0.75); root.add(strip);
    const strip2 = strip.clone(); strip2.position.z = -0.75; root.add(strip2);
    if (type === 'gate') { // energy barrier in the doorway: visible while closed, fades when a friendly unit passes
      const door = new THREE.Mesh(new THREE.PlaneGeometry(SEG * 0.68, 2.6), new THREE.MeshStandardMaterial({ color: tc, emissive: tc, emissiveIntensity: 0.9, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
      door.position.y = 1.35; root.add(door); root.userData.door = door;
    }
  } else {
    const disc = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.85, 24).rotateX(-Math.PI / 2), marker); disc.position.y = 0.08; root.add(disc);
  }
  return root;
}

// GLB visuals for other pieces: landmarks (neutral grey, tinted per race), Orb Glider and Hive Queen. null -> procedural.

let _AO_TEX = null;
function aoContactShadow(radius, opacity = 0.70) {
  if (!_AO_TEX && typeof document !== 'undefined') {
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
    const ctx = cv.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, 'rgba(6,10,14,0.92)');
    g.addColorStop(0.55, 'rgba(8,12,18,0.52)');
    g.addColorStop(1, 'rgba(8,12,18,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    _AO_TEX = new THREE.CanvasTexture(cv);
  }
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ map: _AO_TEX, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.05;
  mesh.renderOrder = 1;
  return mesh;
}
const LM_TINT = { BlueAvian: 0x4f9dff, Reptilian: 0x4fbf5a, Nordic: 0xd9b26a, Mantis: 0xff8a2a };
const UNIT_GLB = {
  warlord: { key: 'warlord', yaw: 0, ring: 0.7 },
  rifle: { key: 'rifle', yaw: 0, ring: 0.52, tint: true },
  rocket: { key: 'rocket', yaw: 0, ring: 0.56, tint: true },
  demolition: { key: 'demolition', yaw: 0, ring: 0.58, tint: true },
  harvester: { key: 'harvester', yaw: 0, ring: 1.48, tint: true },
  tank: { key: 'tank', yaw: 0, ring: 1.45, tint: true },
  orb: { key: 'orb', yaw: 0, ring: 1.2 }, queen: { key: 'queen', yaw: 0, ring: 1.6 }, shifter: { key: 'shifter', yaw: 0, ring: 0.6 }, berserker: { key: 'berserker', yaw: 0, ring: 0.65 }, swarmling: { key: 'swarmling', yaw: 0, ring: 0.55 }
}; // data-driven: key -> glb.js DEFS entry
export function raceMesh(type, team, race) {
  if (BUILD[type] && BUILD[type].defense) return defenseMesh(type, team, race);
  const tc = TEAM_COLORS[team % TEAM_COLORS.length];
  if (type.startsWith('lm_')) {
    const m = glbMesh(type, LM_TINT[race] || 0x999999, 0.5); if (!m) return null;
    const root = new THREE.Group(); root.add(m);
    const disc = new THREE.Mesh(new THREE.RingGeometry(BUILD[type].r * 0.95, BUILD[type].r * 1.08, 32).rotateX(-Math.PI / 2), M(tc, { emissive: tc, emissiveIntensity: 0.6 })); disc.position.y = 0.06; root.add(disc);
    return root;
  }
  if (type === 'cy' || type === 'power' || type === 'barracks' || type === 'factory' || type === 'refinery' || type === 'biofarm' || type === 'vault' || type === 'beacon') {
    const m = glbMesh(type, tc); if (!m) return null;
    const root = new THREE.Group(); root.add(m);
    const br = (BUILD[type] && BUILD[type].r) ? BUILD[type].r * 1.35 : 4.2;
    root.add(aoContactShadow(br, 0.74));
    return root;
  }
  if (type === 'wonder') { // Galactic Wonder: the L4 citadel (neutral metal) tinted per race, scaled up
    const m = glbMesh('lm_dominion', LM_TINT[race] || 0x999999, 0.5); if (!m) return null; m.scale.setScalar(BUILD.wonder.r / BUILD.lm_dominion.r);
    const root = new THREE.Group(); root.add(m);
    const disc = new THREE.Mesh(new THREE.RingGeometry(BUILD.wonder.r * 0.95, BUILD.wonder.r * 1.08, 40).rotateX(-Math.PI / 2), M(tc, { emissive: tc, emissiveIntensity: 0.6 })); disc.position.y = 0.06; root.add(disc);
    return root;
  }
  const u = UNIT_GLB[type];
  if (u) {
    const m = glbMesh(u.key, u.tint ? tc : null); if (!m) return null; m.rotation.y = u.yaw;
    if (u.scale) m.scale.setScalar(u.scale);
    const root = new THREE.Group(); root.add(m);
    if (m.userData.animSrc) root.userData.animSrc = m.userData.animSrc; // skinned GLB: game.js attaches a UnitAnim
    // v64: procedural motion for unrigged Meshy infantry. Only the body moves; selection rings stay on the ground.
    if ((type === 'rifle' || type === 'rocket' || type === 'warlord') && !m.userData.animSrc && !m.userData.hasClips) {
      const baseY = m.position.y, baseZ = m.position.z, baseScale = m.scale.clone();
      const ph0 = Math.random() * Math.PI * 2;
      let phase = ph0, move = 0, kick = 0, seenFire;
      root.userData.animate = (dt, st) => {
        if (root.userData.animSrc || m.userData.hasClips) {
          m.position.y = baseY; m.position.z = baseZ; m.rotation.x = 0; m.rotation.z = 0; m.scale.copy(baseScale);
          root.userData.animate = null; return;
        }
        if (!(dt > 0)) return;
        const e = st.e, speed = st.speed || 0;
        const target = e && e.dead ? 0 : Math.min(1, speed / 2.2);
        move += (target - move) * Math.min(1, dt * 10);
        // One full stride per ~1.9 m travelled: cadence follows actual ground speed.
        phase += dt * speed * (Math.PI * 2 / 1.9);
        const lf = e ? (e.lastFire ?? -1) + ':' + (e.dcShots || 0) : '';
        if (seenFire === undefined) seenFire = lf;
        else if (lf !== seenFire) { seenFire = lf; kick = 1; }
        kick *= Math.exp(-dt * 11);
        const breath = Math.sin(st.t * 2.0 + ph0), idle = 1 - move;
        const step = Math.sin(phase);
        m.position.y = baseY + move * Math.abs(step) * 0.075;
        m.position.z = baseZ - kick * 0.08;
        m.rotation.x = 0.10 * move + idle * 0.008 * breath - kick * 0.075;
        m.rotation.z = move * 0.045 * step + idle * 0.018 * Math.sin(st.t * 1.25 + ph0);
        m.scale.set(baseScale.x, baseScale.y * (1 + idle * 0.009 * breath), baseScale.z);
      };
    }
    if (m.userData.turret) root.userData.turret = m.userData.turret;
    const disc = new THREE.Mesh(new THREE.RingGeometry(u.ring, u.ring * 1.18, 24).rotateX(-Math.PI / 2), M(tc, { emissive: tc, emissiveIntensity: 0.8 })); disc.position.y = type === 'orb' ? -3.4 : 0.17; root.add(disc); // team marker (orb hovers 3.6 up)
    const uao = aoContactShadow(u.ring * (type === 'orb' ? 1.15 : 1.36), type === 'orb' ? 0.45 : 0.82); uao.position.y = type === 'orb' ? -3.45 : 0.04; root.add(uao);
    return root;
  }
  return null;
}
export function decorMesh(key) { return glbMesh(key); }

// ---- segment geometry helpers (walls & gates run along their local x axis; yaw = mesh.rotation.y) ----
export const segDir = yaw => ({ x: Math.cos(yaw), z: -Math.sin(yaw) });
export const yawOf = (dx, dz) => Math.atan2(-dz, dx);
export function segEnds(e) { const d = segDir(e.yaw || 0), h = SEG / 2; return [{ x: e.pos.x - d.x * h, z: e.pos.z - d.z * h }, { x: e.pos.x + d.x * h, z: e.pos.z + d.z * h }]; }
export function distToSeg(px, pz, cx, cz, yaw) {
  const d = segDir(yaw), dx = px - cx, dz = pz - cz, along = Math.max(-SEG / 2, Math.min(SEG / 2, dx * d.x + dz * d.z));
  return Math.hypot(dx - d.x * along, dz - d.z * along);
}
// drag-to-line: start (snapped to a nearby own wall end), direction snapped to 15°, whole 6-unit segments
export function lineSegments(start, end) {
  let dx = end.x - start.x, dz = end.z - start.z; const L = Math.hypot(dx, dz);
  let a = L > 0.5 ? Math.atan2(dz, dx) : 0; a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12); dx = Math.cos(a); dz = Math.sin(a);
  const n = Math.max(1, Math.min(12, Math.round(L / SEG))), yaw = yawOf(dx, dz), out = [];
  for (let i = 0; i < n; i++) out.push({ x: +(start.x + dx * (SEG * i + SEG / 2)).toFixed(2), z: +(start.z + dz * (SEG * i + SEG / 2)).toFixed(2), yaw: +yaw.toFixed(4) });
  return out;
}

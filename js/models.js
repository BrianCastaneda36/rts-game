import { THREE } from './T.js';
import { TEAM_COLORS } from './defs.js';
import { metalTex, concreteTex, corrugTex, windowTex, hazardTex, camoTex, flareTex } from './textures.js';
import { merge } from './geom.js';
let G = null; const M = {}, P = {};
export function geo() {
  if (G) return G;
  G = {
    box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 16), cyl8: new THREE.CylinderGeometry(0.5, 0.5, 1, 8), cone: new THREE.ConeGeometry(0.7, 1, 4),
    sph: new THREE.SphereGeometry(0.5, 14, 10), hemi: new THREE.SphereGeometry(0.5, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), ring: new THREE.RingGeometry(0.85, 1, 32), oct: new THREE.OctahedronGeometry(0.7),
    torus: new THREE.TorusGeometry(0.5, 0.08, 6, 20), wheel: new THREE.CylinderGeometry(0.5, 0.5, 1, 14).rotateZ(Math.PI / 2),
    prism: new THREE.CylinderGeometry(0.5, 0.5, 1, 3, 1).rotateZ(Math.PI / 2).rotateX(Math.PI / 2),
    cooling: (() => { const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector2(0.5 - 0.17 * Math.sin(t * Math.PI * 0.9) + (t > 0.85 ? (t - 0.85) * 0.5 : 0), t)); } return new THREE.LatheGeometry(pts, 24); })(),
    dish: new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.32),
    track: (() => { const s = new THREE.Shape(); const L = 1.35, R = 0.3; s.absarc(L, 0, R, -Math.PI / 2, Math.PI / 2); s.absarc(-L, 0, R, Math.PI / 2, Math.PI * 1.5); const g = new THREE.ExtrudeGeometry(s, { depth: 0.38, bevelEnabled: false, curveSegments: 8 }); g.translate(0, 0, -0.19); g.rotateY(Math.PI / 2); return g; })(),
    crystal: [0, 1, 2, 3, 4, 5].map(v => crystalCluster(v)),
  };
  return G;
}
function crystalCluster(v) {
  const parts = []; const n = 4 + (v % 3);
  for (let i = 0; i < n; i++) {
    const r = 0.13 + ((i * 37 + v * 11) % 10) / 70, h = 0.5 + ((i * 53 + v * 7) % 10) / 9;
    const c = new THREE.CylinderGeometry(0, r, h * 0.3, 6); c.translate(0, h * 0.85, 0);
    const b = new THREE.CylinderGeometry(r, r * 0.8, h * 0.7, 6); b.translate(0, h * 0.35, 0);
    const g = merge([b, c]); const a = i / n * Math.PI * 2 + v, tilt = i === 0 ? 0 : 0.35 + ((i * 13) % 5) / 12;
    g.rotateZ(tilt); g.rotateY(a); g.translate(Math.cos(a) * (i ? 0.22 : 0), 0, Math.sin(a) * (i ? 0.22 : 0)); parts.push(g);
  }
  return merge(parts);
}
// legacy flat material (used for selection rings, ghosts, markers)
export function mat(c, basic = false, opacity = 1) {
  const k = c + ':' + basic + ':' + opacity;
  if (!M[k]) {
    const o = { color: c }; if (opacity < 1) { o.transparent = true; o.opacity = opacity; o.depthWrite = false; }
    if (basic) o.side = THREE.DoubleSide;
    M[k] = basic ? new THREE.MeshBasicMaterial(o) : new THREE.MeshLambertMaterial(o);
  }
  return M[k];
}
// shared PBR materials
export function pbr(key) {
  if (P[key]) return P[key];
  const mt = metalTex(), cc = concreteTex(), co = corrugTex(), w = windowTex();
  const S = (o) => new THREE.MeshStandardMaterial(o);
  const team = /^team(\d)(c?)$/.exec(key);
  const nScale = new THREE.Vector2(0.85, 0.85);
  if (team) {
    const t = +team[1];
    return (P[key] = S({ color: TEAM_COLORS[t], map: team[2] ? camoTex() : mt.map, normalMap: mt.normal, normalScale: nScale, roughnessMap: mt.roughness, roughness: 0.78, metalness: 0.62, emissive: TEAM_COLORS[t], emissiveIntensity: 0.05 }));
  }
  const defs = {
    steel: { color: 0x8c949e, map: mt.map, normalMap: mt.normal, normalScale: nScale, roughnessMap: mt.roughness, roughness: 0.72, metalness: 0.86 },
    dark: { color: 0x2c323a, map: mt.map, normalMap: mt.normal, normalScale: nScale, roughnessMap: mt.roughness, roughness: 0.82, metalness: 0.74 },
    rubber: { color: 0x1c1d1f, roughness: 0.92, metalness: 0 },
    gun: { color: 0x262a30, roughness: 0.28, metalness: 0.92 },
    concrete: { color: 0xc4bfb4, map: cc.map, normalMap: cc.normal, roughness: 0.86, metalness: 0.04 },
    concreteD: { color: 0x85817a, map: cc.map, normalMap: cc.normal, roughness: 0.90, metalness: 0.04 },
    roof: { color: 0x959ca4, map: co.map, normalMap: co.normal, roughness: 0.44, metalness: 0.74 },
    window: { map: w.map, emissiveMap: w.emissive, emissive: 0xdff4ff, emissiveIntensity: 1.15, roughness: 0.12, metalness: 0.5 },
    glass: { color: 0x1a2a35, roughness: 0.05, metalness: 0.9 },
    hazard: { map: hazardTex(), roughness: 0.6, metalness: 0.2 },
    skin: { color: 0xd9a782, roughness: 0.7 },
    fatigue: { color: 0x59603f, roughness: 0.9 },
    boot: { color: 0x2a221c, roughness: 0.8 },
    gold: { color: 0xd4a32a, roughness: 0.35, metalness: 1 },
    yellow: { color: 0xd8a51d, map: mt.map, normalMap: mt.normal, roughness: 0.5, metalness: 0.4 },
    copper: { color: 0xb5713d, roughness: 0.4, metalness: 1 },
    red: { color: 0xff2a10, emissive: 0xff2010, emissiveIntensity: 2, roughness: 0.4 },
    greenL: { color: 0x30ff60, emissive: 0x30ff60, emissiveIntensity: 2, roughness: 0.4 },
    sand: { color: 0xa89466, roughness: 1 },
    wood: { color: 0x8b6239, roughness: 0.9, metalness: 0.02 },
    woodDark: { color: 0x52371e, roughness: 0.94, metalness: 0.02 },
    thatch: { color: 0xc29e52, roughness: 0.96, metalness: 0.0 },
    stone: { color: 0x7b7f82, roughness: 0.92, metalness: 0.04 },
    crop: { color: 0xcfa938, roughness: 0.92, metalness: 0.0 },
    soil: { color: 0x4e3b26, roughness: 0.98, metalness: 0.0 },
    foliage: { color: 0x3b6e35, roughness: 0.9, metalness: 0.0 },
    berry: { color: 0xd93848, emissive: 0x4a0c12, emissiveIntensity: 0.25, roughness: 0.5, metalness: 0.05 },
    iron: { color: 0x6f7782, roughness: 0.45, metalness: 0.82 },
    ore: { color: 0xffc23a, emissive: 0xff9a10, emissiveIntensity: 0.9, roughness: 0.15, metalness: 0.3, flatShading: true },
  };
  if (key === 'glow') return (P[key] = new THREE.MeshBasicMaterial({ map: flareTex(), color: 0xffb030, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }));
  return (P[key] = S(defs[key]));
}
function part(g, m, sx, sy, sz, x, y, z, parent, rx = 0, ry = 0, rz = 0) {
  const me = new THREE.Mesh(g, m); me.scale.set(sx, sy, sz); me.position.set(x, y, z); me.rotation.set(rx, ry, rz); me.castShadow = true; me.receiveShadow = true; parent.add(me); return me;
}
function grp(parent, x = 0, y = 0, z = 0) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }

// ---------- units ----------
function tank(g, root, T, tier = 0) {
  const D = pbr('dark'), S = pbr('steel'), R = pbr('rubber'), K = pbr('gun');
  const body = grp(root); root.userData.body = body;
  const wheels = [];
  for (const sx of [-1, 1]) {
    part(g.track, R, 1, 1, 1, sx * 0.92, 0.36, 0, body);
    for (let i = 0; i < 5; i++) wheels.push(part(g.wheel, S, 0.42, 0.5, 0.5, sx * 0.92, 0.32, -1.08 + i * 0.54, body));
    part(g.box, T, 0.5, 0.06, 2.9, sx * 0.92, 0.7, 0, body);
    part(g.box, D, 0.06, 0.28, 2.7, sx * 1.16, 0.55, 0, body);
  }
  part(g.box, T, 1.5, 0.5, 2.5, 0, 0.72, -0.05, body);
  part(g.box, T, 1.5, 0.12, 0.9, 0, 0.9, 1.25, body, -0.45);
  part(g.box, D, 1.2, 0.08, 0.8, 0, 0.99, -0.9, body);
  for (let i = 0; i < 4; i++) part(g.box, K, 1.1, 0.04, 0.06, 0, 1.04, -1.2 + i * 0.18, body);
  for (const sx of [-0.55, 0.55]) { part(g.sph, pbr('window'), 0.16, 0.12, 0.08, sx, 0.8, 1.62, body); part(g.cyl8, D, 0.14, 0.4, 0.14, sx * 0.9, 0.95, -1.3, body, Math.PI / 2); }
  const tur = grp(body, 0, 1.0, -0.1); root.userData.turret = tur;
  part(g.cyl8, T, 1.3, 0.42, 1.5, 0, 0.21, 0, tur);
  part(g.box, T, 1.0, 0.36, 0.7, 0, 0.2, -0.75, tur);
  part(g.box, D, 0.5, 0.34, 0.3, 0, 0.21, 0.72, tur);
  part(g.cyl, D, 0.36, 0.14, 0.36, -0.32, 0.48, -0.15, tur);
  part(g.cyl, K, 0.4, 0.05, 0.4, -0.32, 0.56, -0.15, tur);
  part(g.cyl8, K, 0.02, 1.0, 0.02, 0.45, 0.9, -0.85, tur);
  part(g.box, D, 0.18, 0.12, 0.3, 0.42, 0.48, 0.1, tur);
  // v48: glowing turret optic sensor + rear reactor vent accents
  const optMat = new THREE.MeshStandardMaterial({ color: 0x7ef2ff, emissive: 0x38d9ff, emissiveIntensity: 2.0, roughness: 0.15 });
  part(g.box, optMat, 0.14, 0.07, 0.05, 0.42, 0.48, 0.26, tur);
  part(g.box, optMat, 0.52, 0.06, 0.06, 0, 0.88, -1.32, body);
  for (const sx of [-0.7, 0.7]) part(g.box, K, 0.12, 0.14, 0.3, sx, 0.25, 0.35, tur);
  const barrel = grp(tur, 0, 0.23, 0.8); root.userData.barrel = barrel;
  part(g.cyl, K, 0.16, 1.7, 0.16, 0, 0, 0.85, barrel, Math.PI / 2);
  part(g.cyl, K, 0.24, 0.35, 0.24, 0, 0, 0.75, barrel, Math.PI / 2);
  part(g.cyl8, D, 0.24, 0.22, 0.24, 0, 0, 1.75, barrel, Math.PI / 2);
  root.userData.muzzle = grp(barrel, 0, 0, 1.95);
  if (tier >= 1) { // Mk II: reactive armour blocks on turret and skirts, side bins
    for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) part(g.box, D, 0.1, 0.22, 0.3, sx * 0.68, 0.24, 0.45 - i * 0.32, tur, 0, sx * 0.25);
    for (let i = 0; i < 6; i++) for (const sx of [-1, 1]) part(g.box, T, 0.08, 0.24, 0.42, sx * 1.22, 0.58, -1.1 + i * 0.44, body);
    part(g.box, D, 0.9, 0.3, 0.35, 0, 0.22, -1.2, tur);
  }
  if (tier >= 2) { // Mk III: heavier gun, roof machine gun, bigger stance
    barrel.children[0].scale.set(0.21, 2.0, 0.21); barrel.children[0].position.z = 1.0; barrel.children[2].position.z = 2.05; root.userData.muzzle.position.z = 2.25;
    const mg = grp(tur, -0.32, 0.62, -0.15); part(g.box, K, 0.08, 0.1, 0.55, 0, 0.05, 0.25, mg); part(g.box, D, 0.2, 0.16, 0.06, 0, 0.06, 0.05, mg);
    part(g.box, pbr('red'), 0.06, 0.06, 0.06, 0.45, 1.4, -0.85, tur);
    body.scale.setScalar(1.1);
  }
  root.userData.animate = (dt, st) => {
    for (const w of wheels) w.rotation.x += st.speed * dt * 2.2;
    const ud = root.userData; ud.recoil = Math.max(0, (ud.recoil || 0) - dt * 3);
    barrel.position.z = 0.8 - Math.sin(Math.min(1, ud.recoil) * Math.PI * 0.5) * 0.4;
    body.rotation.x = -ud.recoil * 0.06 + Math.sin(st.t * 18) * 0.008 * st.speed;
  };
}
function soldier(g, root, T, rocket, demo) {
  const F = pbr('fatigue'), Sk = pbr('skin'), B = pbr('boot'), K = pbr('gun'), D = pbr('dark');
  const body = grp(root);
  const legs = [], knees = [];
  for (const sx of [-0.13, 0.13]) {
    const hip = grp(body, sx, 0.62, 0); legs.push(hip);
    part(g.box, F, 0.16, 0.34, 0.18, 0, -0.17, 0, hip);
    const knee = grp(hip, 0, -0.34, 0); knees.push(knee); part(g.box, F, 0.14, 0.3, 0.16, 0, -0.14, 0, knee); part(g.box, B, 0.15, 0.1, 0.24, 0, -0.29, 0.04, knee);
  }
  part(g.box, F, 0.42, 0.42, 0.24, 0, 0.84, 0, body);
  part(g.box, T, 0.44, 0.24, 0.27, 0, 0.88, 0.01, body);
  part(g.box, D, 0.3, 0.32, 0.14, 0, 0.86, -0.19, body);
  if (demo) {
    const H = pbr('gold'), E = new THREE.MeshStandardMaterial({ color: 0xff3b1f, emissive: 0xff2200, emissiveIntensity: 2.2, roughness: 0.25 });
    part(g.box, H, 0.34, 0.12, 0.16, 0, 0.94, -0.22, body);
    part(g.box, D, 0.24, 0.16, 0.12, 0, 0.78, -0.25, body);
    part(g.sph, E, 0.055, 0.055, 0.055, 0.11, 0.98, -0.28, body);
    part(g.box, H, 0.22, 0.06, 0.07, 0, 1.22, 0.13, body);
  }
  part(g.box, B, 0.44, 0.06, 0.26, 0, 0.64, 0, body);
  part(g.cyl8, Sk, 0.1, 0.08, 0.1, 0, 1.08, 0, body);
  part(g.sph, Sk, 0.22, 0.25, 0.23, 0, 1.2, 0.01, body);
  part(g.hemi, T, 0.29, 0.26, 0.31, 0, 1.24, 0, body);
  const visorM = new THREE.MeshStandardMaterial({ color: 0x88f4ff, emissive: 0x38d9ff, emissiveIntensity: 1.8, roughness: 0.15 });
  part(g.box, visorM, 0.18, 0.045, 0.045, 0, 1.21, 0.125, body);
  const arms = [];
  for (const sx of [-0.27, 0.27]) {
    const sh = grp(body, sx, 1.0, 0); arms.push(sh);
    part(g.box, F, 0.12, 0.38, 0.13, 0, -0.17, 0, sh); part(g.sph, Sk, 0.1, 0.1, 0.1, 0, -0.37, 0, sh);
  }
  arms[0].rotation.x = -0.9; arms[1].rotation.x = -1.2; arms[1].rotation.z = 0.35;
  let muzzle;
  if (rocket) {
    const tube = grp(body, 0.22, 1.15, -0.05);
    part(g.cyl, F, 0.16, 1.1, 0.16, 0, 0, 0.1, tube, Math.PI / 2); part(g.cyl, D, 0.2, 0.12, 0.2, 0, 0, 0.62, tube, Math.PI / 2);
    part(g.box, D, 0.06, 0.12, 0.08, 0, -0.1, 0.25, tube); part(g.box, K, 0.1, 0.06, 0.12, -0.08, 0.08, 0.3, tube);
    muzzle = grp(tube, 0, 0, 0.7);
  } else {
    const gun = grp(body, 0.08, 0.86, 0.26);
    part(g.box, K, 0.05, 0.08, 0.62, 0, 0, 0.05, gun); part(g.box, B, 0.05, 0.12, 0.16, 0, -0.04, -0.26, gun); part(g.box, K, 0.04, 0.14, 0.05, 0, -0.08, 0.08, gun);
    muzzle = grp(gun, 0, 0.01, 0.38);
  }
  root.userData.muzzle = muzzle;
  root.userData.animate = (dt, st) => {
    const ud = root.userData, w = st.speed > 0.2 ? 1 : 0; ud.phase = (ud.phase ?? Math.random() * 6) + dt * st.speed * 3.2;
    const ph = ud.phase, sw = Math.sin(ph) * 0.65 * w;
    legs[0].rotation.x = sw; legs[1].rotation.x = -sw;
    knees[0].rotation.x = Math.max(0, -Math.cos(ph)) * 0.9 * w; knees[1].rotation.x = Math.max(0, Math.cos(ph)) * 0.9 * w;
    body.position.y = Math.abs(Math.cos(ph)) * 0.05 * w;
    ud.recoil = Math.max(0, (ud.recoil || 0) - dt * 6);
    body.rotation.x = 0.08 * w - ud.recoil * 0.12;
  };
}
// ---------- wave 1 race units ----------
const RM = {};
const rmat = (k, o) => RM[k] || (RM[k] = new THREE.MeshStandardMaterial(o));
function recolor(root, map) { root.traverse(c => { if (c.isMesh && map.has(c.material)) c.material = map.get(c.material); }); }
function shifter(g, root, T) { // Reptilian: scaled skin, slit-eyed head, crest
  soldier(g, root, T, false);
  const scale = rmat('scale', { color: 0x3f6b35, roughness: 0.55, metalness: 0.1 }), hide = rmat('hide', { color: 0x6f8f3a, roughness: 0.6 });
  recolor(root, new Map([[pbr('skin'), hide], [pbr('fatigue'), scale]]));
  const body = root.children[0];
  for (let i = 0; i < 4; i++) part(g.cone, T, 0.06, 0.16, 0.06, 0, 1.38 - i * 0.07, -0.12 - i * 0.05, body, -0.6);
  for (const sx of [-0.07, 0.07]) part(g.sph, rmat('eyeY', { color: 0xffe14a, emissive: 0xffc800, emissiveIntensity: 1.2 }), 0.06, 0.03, 0.03, sx, 1.22, 0.12, body);
  part(g.cone, scale, 0.1, 0.5, 0.1, 0, 0.5, -0.25, body, -2.4); // tail
}
function berserker(g, root, T) { // Nordic: fur, horned helm, round shield, great axe (melee)
  soldier(g, root, T, false);
  const fur = rmat('fur', { color: 0x6b4a2f, roughness: 1 }), skin = rmat('nskin', { color: 0xf0c9a8, roughness: 0.7 }), iron = pbr('steel'), wood = rmat('wood', { color: 0x7a5432, roughness: 0.85 });
  recolor(root, new Map([[pbr('fatigue'), fur], [pbr('skin'), skin]]));
  const body = root.children[0], mz = root.userData.muzzle; mz.parent.visible = false;
  for (const sx of [-1, 1]) part(g.cone, rmat('horn', { color: 0xe8dcc0, roughness: 0.5 }), 0.07, 0.3, 0.07, sx * 0.17, 1.38, 0, body, 0, 0, -sx * 0.7);
  part(g.box, rmat('beard', { color: 0xd8a24a, roughness: 1 }), 0.18, 0.16, 0.06, 0, 1.08, 0.13, body);
  const shield = part(g.cyl, T, 0.5, 0.05, 0.5, -0.3, 0.9, 0.05, body, 0, 0, Math.PI / 2); part(g.sph, iron, 0.12, 0.12, 0.06, -0.33, 0.9, 0.05, body);
  const axe = grp(body, 0.3, 0.95, 0.15); part(g.cyl8, wood, 0.04, 1.1, 0.04, 0, 0.2, 0, axe); part(g.box, iron, 0.04, 0.28, 0.32, 0, 0.7, 0.1, axe);
  root.userData.muzzle = grp(axe, 0, 0.7, 0.2); root.userData.axe = axe;
  const anim = root.userData.animate;
  root.userData.animate = (dt, st) => { anim(dt, st); const r = root.userData.recoil || 0; axe.rotation.x = -0.4 + r * 2.2; };
}
function swarmling(g, root, T) { // Mantis: small six-legged insect with mandibles
  const ch = rmat('chitin', { color: 0x4f6a2a, roughness: 0.35, metalness: 0.3 }), dk = rmat('chitinD', { color: 0x2c3a18, roughness: 0.4, metalness: 0.3 });
  const body = grp(root, 0, 0.35, 0);
  part(g.sph, ch, 0.42, 0.3, 0.55, 0, 0.05, -0.2, body); part(g.sph, T, 0.36, 0.26, 0.4, 0, 0.08, 0.2, body);
  part(g.sph, dk, 0.26, 0.22, 0.26, 0, 0.12, 0.48, body);
  for (const sx of [-1, 1]) { part(g.sph, rmat('eyeR', { color: 0xff3b2a, emissive: 0xaa1000, emissiveIntensity: 1 }), 0.08, 0.08, 0.08, sx * 0.1, 0.2, 0.58, body); part(g.cone, dk, 0.05, 0.2, 0.05, sx * 0.07, 0.04, 0.64, body, Math.PI / 2, 0, -sx * 0.4); }
  const legs = [];
  for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) { const l = grp(body, sx * 0.18, 0, 0.25 - i * 0.22); part(g.cyl8, dk, 0.04, 0.5, 0.04, sx * 0.2, -0.12, 0, l, 0, 0, sx * 1.0); legs.push(l); }
  root.userData.muzzle = grp(body, 0, 0.1, 0.7);
  root.userData.animate = (dt, st) => { const ud = root.userData; ud.ph = (ud.ph ?? Math.random() * 6) + dt * (2 + st.speed * 5); legs.forEach((l, i) => l.rotation.y = Math.sin(ud.ph + i * 1.7) * 0.4); body.position.y = 0.35 + Math.abs(Math.sin(ud.ph * 2)) * 0.03; ud.recoil = Math.max(0, (ud.recoil || 0) - dt * 6); body.rotation.x = -ud.recoil * 0.3; };
}
function queen(g, root, T) { // Mantis Hive Queen: towering mantis with raptorial arms, swollen abdomen, glowing crown
  const ch = rmat('qchitin', { color: 0x5d7a2e, roughness: 0.3, metalness: 0.35 }), dk = rmat('chitinD', { color: 0x2c3a18, roughness: 0.4, metalness: 0.3 }), glow = rmat('qglow', { color: 0xb6ff5a, emissive: 0x7dff2a, emissiveIntensity: 1.4 });
  const body = grp(root, 0, 0, 0);
  part(g.sph, ch, 1.5, 1.2, 2.4, 0, 1.2, -1.2, body, 0.25); for (let i = 0; i < 4; i++) part(g.torus, T, 1.4 - i * 0.18, 1.4 - i * 0.18, 1.5, 0, 1.25 + i * 0.05, -0.6 - i * 0.5, body);
  part(g.sph, glow, 0.7, 0.5, 0.9, 0, 1.0, -2.1, body);
  const thorax = grp(body, 0, 1.6, 0.4); part(g.cyl8, ch, 0.6, 1.8, 0.6, 0, 0.7, 0, thorax, 0.35);
  const head = grp(thorax, 0, 1.75, 0.45); part(g.cone, ch, 0.9, 0.8, 0.6, 0, 0, 0, head, Math.PI);
  for (const sx of [-1, 1]) { part(g.sph, rmat('eyeR', { color: 0xff3b2a, emissive: 0xaa1000, emissiveIntensity: 1 }), 0.32, 0.4, 0.3, sx * 0.35, 0.05, 0.15, head); part(g.cone, glow, 0.08, 0.6, 0.08, sx * 0.25, 0.55, -0.1, head, -0.3, 0, sx * 0.35); }
  const arms = [];
  for (const sx of [-1, 1]) { const a = grp(thorax, sx * 0.45, 1.2, 0.3); part(g.box, dk, 0.16, 0.16, 1.1, 0, 0, 0.5, a); const f = grp(a, 0, 0, 1.0); part(g.box, ch, 0.12, 0.12, 0.9, 0, -0.3, 0.1, f, 0.9); for (let i = 0; i < 4; i++) part(g.cone, glow, 0.04, 0.12, 0.04, 0, -0.1 - i * 0.15, 0.3 + i * 0.03, f, Math.PI); arms.push(a); }
  for (let i = 0; i < 2; i++) for (const sx of [-1, 1]) part(g.cyl8, dk, 0.1, 2.0, 0.1, sx * 1.1, 0.75, -0.2 - i * 1.0, body, 0, 0, sx * 0.9);
  root.userData.muzzle = grp(head, 0, 0, 0.6);
  root.userData.animate = (dt, st) => { const ud = root.userData; ud.ph = (ud.ph || 0) + dt; ud.recoil = Math.max(0, (ud.recoil || 0) - dt * 3); arms.forEach((a, i) => a.rotation.x = -0.6 + Math.sin(ud.ph * 1.5 + i) * 0.1 - ud.recoil * 0.9); thorax.rotation.x = Math.sin(ud.ph) * 0.04; };
}
function orb(g, root, T) { // Blue Avian orb-glider: luminous sphere in a swept wing ring, hovers
  const shell = rmat('orbShell', { color: 0x9fd8ff, roughness: 0.08, metalness: 0.9 }), core = rmat('orbCore', { color: 0x6fc8ff, emissive: 0x3aa8ff, emissiveIntensity: 1.8, transparent: true, opacity: 0.85 });
  const body = grp(root, 0, 0, 0); root.userData.body = body;
  part(g.sph, core, 1.1, 1.1, 1.1, 0, 0, 0, body); part(g.torus, shell, 2.1, 2.1, 1.6, 0, 0, 0, body, Math.PI / 2); part(g.torus, T, 1.6, 1.6, 1.2, 0, 0, 0, body, Math.PI / 2);
  for (const sx of [-1, 1]) { part(g.box, shell, 1.5, 0.05, 0.6, sx * 1.4, 0, -0.15, body, 0, sx * 0.35, sx * 0.08); part(g.box, T, 0.6, 0.06, 0.25, sx * 1.9, 0.01, -0.35, body, 0, sx * 0.35, 0); }
  part(g.cone, shell, 0.2, 0.5, 0.2, 0, 0, 0.75, body, Math.PI / 2);
  const glowG = grp(body, 0, -0.3, 0); part(g.sph, rmat('orbGlow', { color: 0xbfe8ff, emissive: 0x8fd0ff, emissiveIntensity: 2, transparent: true, opacity: 0.35, depthWrite: false }), 1.6, 0.2, 1.6, 0, 0, 0, glowG);
  root.userData.muzzle = grp(body, 0, 0, 1.0);
  root.userData.animate = (dt, st) => { const ud = root.userData; ud.ph = (ud.ph || Math.random() * 6) + dt; body.position.y = Math.sin(ud.ph * 2.2) * 0.2; body.rotation.z = Math.sin(ud.ph * 1.3) * 0.08; };
}
function harvester(g, root, T) {
  const Y = pbr('yellow'), D = pbr('dark'), R = pbr('rubber'), S = pbr('steel'), K = pbr('gun');
  const body = grp(root);
  const wheels = [];
  for (const sx of [-1.02, 1.02]) for (const z of [-1.0, 0, 1.0]) { wheels.push(part(g.wheel, R, 0.42, 0.78, 0.78, sx, 0.4, z, body)); wheels.push(part(g.wheel, S, 0.44, 0.4, 0.4, sx, 0.4, z, body)); }
  part(g.box, D, 1.7, 0.35, 3.2, 0, 0.62, 0, body);
  part(g.box, Y, 2.0, 0.08, 3.25, 0, 0.84, 0, body);
  part(g.box, T, 1.85, 1.0, 1.9, 0, 1.38, -0.55, body);
  for (let i = 0; i < 4; i++) part(g.box, D, 1.9, 0.07, 0.07, 0, 1.0 + i * 0.25, 0.42, body);
  part(g.box, pbr('hazard'), 1.86, 0.12, 0.05, 0, 0.95, -1.51, body);
  const load = part(g.box, pbr('ore'), 1.6, 0.3, 1.6, 0, 1.75, -0.55, body);
  part(g.box, Y, 1.1, 0.75, 0.85, -0.38, 1.25, 0.95, body);
  part(g.box, pbr('glass'), 1.12, 0.32, 0.6, -0.38, 1.38, 1.0, body);
  part(g.box, pbr('glass'), 0.9, 0.32, 0.05, -0.38, 1.38, 1.39, body);
  part(g.box, D, 1.15, 0.06, 0.9, -0.38, 1.65, 0.95, body);
  part(g.cyl8, D, 0.12, 0.9, 0.12, 0.55, 1.6, 0.75, body);
  part(g.cyl8, K, 0.14, 0.08, 0.14, 0.55, 2.06, 0.75, body);
  part(g.box, pbr('red'), 0.1, 0.06, 0.1, -0.38, 1.72, 0.95, body);
  for (const sx of [-0.7, 0.4]) part(g.box, pbr('window'), 0.2, 0.1, 0.04, sx, 0.85, 1.62, body);
  const scoop = grp(body, 0, 0.45, 1.7);
  part(g.box, S, 2.0, 0.08, 0.6, 0, -0.2, 0.15, scoop, 0.25);
  part(g.box, S, 0.08, 0.5, 0.6, -0.98, 0, 0.1, scoop); part(g.box, S, 0.08, 0.5, 0.6, 0.98, 0, 0.1, scoop);
  for (let i = 0; i < 7; i++) part(g.cone, K, 0.08, 0.2, 0.08, -0.84 + i * 0.28, -0.3, 0.48, scoop, Math.PI / 2);
  const drum = grp(scoop, 0, 0.05, 0.1); part(g.wheel, D, 1.8, 0.38, 0.38, 0, 0, 0, drum);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; part(g.box, S, 1.7, 0.05, 0.12, 0, Math.sin(a) * 0.2, Math.cos(a) * 0.2, drum, a); }
  root.userData.smoke = [{ p: new THREE.Vector3(0.55, 2.15, 0.75), rate: 3, col: 0x333333, size: 0.5, life: 1.6, up: 1.5 }];
  root.userData.animate = (dt, st) => {
    for (const w of wheels) w.rotation.x += st.speed * dt * 2.6;
    const e = st.e, digging = e && e.hstate === 'harvest';
    drum.rotation.x += dt * (digging ? 12 : 0.5);
    scoop.rotation.x += ((digging ? 0.25 : -0.1) - scoop.rotation.x) * Math.min(1, dt * 4);
    if (e) { const f = e.cargo / e.def.cap; load.visible = f > 0.02; load.scale.y = 0.3 * Math.max(0.05, f); load.position.y = 1.62 + 0.15 * f; }
  };
}

// ---------- buildings ----------
function windows(g, parent, w, h, x, y, z, ry = 0) { return part(g.box, pbr('window'), w, h, 0.04, x, y, z, parent, 0, ry); }
function pipe(g, parent, x, y, z, len, rx = 0, rz = 0, r = 0.14) { return part(g.cyl, pbr('steel'), r, len, r, x, y, z, parent, rx, 0, rz); }
function pad(g, parent, w, d) {
  part(g.box, pbr('concreteD'), w + 0.6, 0.5, d + 0.6, 0, -0.05, 0, parent);
  part(g.box, pbr('concrete'), w, 0.3, d, 0, 0.3, 0, parent);
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) part(g.cyl8, pbr('hazard'), 0.2, 0.6, 0.2, sx * w / 2, 0.5, sz * d / 2, parent);
}
function building(type, g, root, T) {
  const D = pbr('dark'), S = pbr('steel'), C = pbr('concrete'), RF = pbr('roof');
  const ud = root.userData; ud.spin = []; ud.smoke = []; ud.blink = [];
  switch (type) {
    case 'cy': {
      pad(g, root, 8, 8);
      part(g.box, C, 5.6, 2.6, 4.4, -0.6, 1.75, -1.2, root);
      part(g.box, T, 5.7, 0.4, 4.5, -0.6, 2.9, -1.2, root);
      part(g.box, RF, 5.8, 0.15, 4.6, -0.6, 3.15, -1.2, root);
      windows(g, root, 4.6, 0.55, -0.6, 2.2, 1.03); windows(g, root, 3.4, 0.55, -0.6, 2.2, -3.43);
      part(g.box, D, 2.0, 1.7, 0.1, 1.0, 1.3, 1.04, root); part(g.box, pbr('hazard'), 2.1, 0.18, 0.12, 1.0, 2.2, 1.05, root);
      part(g.box, C, 1.6, 2.4, 1.6, 2.7, 2.6, -2.6, root); part(g.box, pbr('glass'), 1.7, 0.6, 1.7, 2.7, 4.0, -2.6, root); part(g.box, T, 1.8, 0.15, 1.8, 2.7, 4.35, -2.6, root);
      const radar = grp(root, 2.7, 4.5, -2.6); part(g.cyl8, S, 0.12, 0.6, 0.12, 0, 0.3, 0, radar);
      const dishG = grp(radar, 0, 0.7, 0); part(g.dish, S, 0.75, 0.75, 0.75, 0, 0, 0.1, dishG, -Math.PI / 2 + 0.4).material = new THREE.MeshStandardMaterial({ color: 0xc8ccd0, roughness: 0.3, metalness: 0.7, side: THREE.DoubleSide });
      part(g.cyl8, D, 0.04, 0.6, 0.04, 0, 0, 0.35, dishG, Math.PI / 2 - 0.4);
      ud.spin.push({ o: radar, ax: 'y', s: 1.2 });
      const crane = grp(root, -3.2, 0.4, 2.7);
      for (let i = 0; i < 6; i++) part(g.box, pbr('yellow'), 0.4, 0.8, 0.4, 0, 0.4 + i * 0.8, 0, crane);
      for (let i = 0; i < 6; i++) part(g.box, D, 0.42, 0.06, 0.42, 0, 0.8 + i * 0.8, 0, crane);
      const jib = grp(crane, 0, 5.0, 0); part(g.box, pbr('yellow'), 0.3, 0.3, 5.2, 0, 0, 1.4, jib); part(g.box, D, 0.6, 0.5, 0.8, 0, 0, -1.1, jib);
      part(g.cyl8, D, 0.03, 1.6, 0.03, 0, -0.8, 3.6, jib); part(g.box, S, 0.3, 0.2, 0.3, 0, -1.6, 3.6, jib);
      ud.spin.push({ o: jib, ax: 'y', s: 0.25 });
      pipe(g, root, -3.6, 1.2, -1.2, 4, Math.PI / 2); pipe(g, root, -3.6, 1.6, -1.2, 4, Math.PI / 2, 0, 0.1);
      part(g.cyl8, D, 0.05, 2.2, 0.05, -2.8, 4.3, -2.8, root); ud.blink.push(part(g.sph, pbr('red'), 0.14, 0.14, 0.14, -2.8, 5.45, -2.8, root));
      break; }
    case 'power': {
      pad(g, root, 5, 5);
      part(g.box, C, 2.4, 1.8, 4.2, -1.1, 1.35, 0, root); part(g.box, T, 2.5, 0.3, 4.3, -1.1, 2.3, 0, root); part(g.box, RF, 2.5, 0.1, 4.3, -1.1, 2.5, 0, root);
      windows(g, root, 1.9, 0.4, -1.1, 1.6, 2.12);
      for (const z of [-1.2, 1.2]) {
        part(g.cooling, C, 1.7, 2.8, 1.7, 1.2, 0.45, z, root);
        part(g.torus, T, 1.4, 1.4, 1.0, 1.2, 1.0, z, root, Math.PI / 2);
        ud.smoke.push({ p: new THREE.Vector3(1.2, 3.3, z), rate: 6, col: 0xeeeeee, size: 1.8, life: 3.5, up: 2.2 });
      }
      pipe(g, root, 0.15, 1.1, -1.2, 0.7, 0, Math.PI / 2); pipe(g, root, 0.15, 1.1, 1.2, 0.7, 0, Math.PI / 2);
      part(g.box, D, 0.8, 0.9, 0.8, -1.6, 2.9, -1.3, root); for (let i = 0; i < 3; i++) part(g.cyl8, pbr('copper'), 0.12, 0.6, 0.12, -1.85 + i * 0.25, 3.6, -1.3, root);
      const fan = grp(root, -0.8, 2.6, 1.2); part(g.cyl, D, 0.9, 0.1, 0.9, 0, 0, 0, fan); const bl = grp(fan, 0, 0.08, 0);
      for (let i = 0; i < 2; i++) part(g.box, S, 0.8, 0.02, 0.14, 0, 0, 0, bl, 0, i * Math.PI / 2, 0.3);
      ud.spin.push({ o: bl, ax: 'y', s: 9 });
      ud.blink.push(part(g.sph, pbr('greenL'), 0.12, 0.12, 0.12, -2.3, 2.6, 2.1, root));
      break; }
    case 'refinery': {
      pad(g, root, 6.5, 6);
      part(g.box, C, 3.6, 2.4, 3.0, -1.2, 1.6, -1.2, root); part(g.box, T, 3.7, 0.35, 3.1, -1.2, 2.9, -1.2, root);
      part(g.prism, RF, 3.0, 1.0, 3.7, -1.2, 3.35, -1.2, root, 0, Math.PI / 2);
      windows(g, root, 2.8, 0.45, -1.2, 2.0, 0.32);
      for (const [x, z, r] of [[1.9, -1.6, 0.9], [1.9, 0.3, 0.7]]) {
        part(g.cyl, S, r * 2, 3.2, r * 2, x, 2.0, z, root); part(g.hemi, S, r * 2, r, r * 2, x, 3.6, z, root);
        for (let i = 0; i < 3; i++) part(g.torus, D, r * 2.05, r * 2.05, 1, x, 0.9 + i * 0.9, z, root, Math.PI / 2);
      }
      part(g.box, pbr('gold'), 2.6, 0.12, 2.0, 1.4, 0.5, 2.0, root); part(g.box, pbr('hazard'), 2.8, 0.15, 0.15, 1.4, 0.5, 3.0, root);
      for (const sx of [0.1, 2.7]) part(g.box, D, 0.12, 1.2, 0.12, sx, 1.0, 2.0, root);
      part(g.box, D, 2.8, 0.15, 0.3, 1.4, 1.6, 2.0, root);
      pipe(g, root, 0.6, 2.6, -0.65, 1.8, 0, Math.PI / 2); pipe(g, root, 1.9, 2.2, -0.65, 1.0, Math.PI / 2, 0, 0.12);
      part(g.cyl8, D, 0.4, 2.6, 0.4, -2.6, 4.0, -2.3, root); part(g.torus, T, 0.5, 0.5, 1, -2.6, 5.0, -2.3, root, Math.PI / 2);
      ud.smoke.push({ p: new THREE.Vector3(-2.6, 5.4, -2.3), rate: 4, col: 0x555555, size: 1.1, life: 3, up: 2.5 });
      break; }
    case 'barracks': {
      pad(g, root, 5, 5);
      part(g.box, pbr('concreteD'), 3.8, 1.6, 3.4, 0, 1.25, -0.3, root);
      part(g.box, T, 3.85, 0.25, 3.45, 0, 1.95, -0.3, root);
      part(g.prism, RF, 3.6, 1.3, 4.0, 0, 2.6, -0.3, root, 0, Math.PI / 2);
      part(g.box, D, 0.9, 1.2, 0.1, 0, 1.05, 1.42, root); part(g.box, T, 1.3, 0.12, 0.4, 0, 1.75, 1.6, root);
      windows(g, root, 0.7, 0.4, -1.2, 1.3, 1.42); windows(g, root, 0.7, 0.4, 1.2, 1.3, 1.42);
      for (let i = 0; i < 5; i++) part(g.sph, pbr('sand'), 0.55, 0.3, 0.35, -2.1 + i * 0.5, 0.6, 2.25, root);
      for (let i = 0; i < 4; i++) part(g.sph, pbr('sand'), 0.55, 0.3, 0.35, -1.85 + i * 0.5, 0.85, 2.25, root);
      part(g.cyl8, S, 0.06, 3.6, 0.06, 2.1, 2.2, 1.9, root);
      const flag = grp(root, 2.1, 3.7, 1.9); part(g.box, T, 0.02, 0.5, 0.9, 0, 0, 0.45, flag); ud.flag = flag;
      part(g.cyl8, D, 0.04, 1.4, 0.04, -1.4, 3.4, -1.4, root); ud.blink.push(part(g.sph, pbr('red'), 0.12, 0.12, 0.12, -1.4, 4.1, -1.4, root));
      part(g.cyl8, D, 0.3, 0.8, 0.3, 1.0, 3.2, -1.2, root);
      ud.smoke.push({ p: new THREE.Vector3(1.0, 3.7, -1.2), rate: 1.5, col: 0x777777, size: 0.6, life: 2.5, up: 1.5 });
      break; }
    case 'factory': {
      pad(g, root, 7, 6.5);
      part(g.box, C, 6.2, 2.8, 5.0, 0, 1.85, -0.2, root);
      part(g.box, T, 6.3, 0.5, 5.1, 0, 3.0, -0.2, root);
      for (let i = 0; i < 3; i++) part(g.prism, RF, 1.6, 0.8, 5.0, -2.1 + i * 2.1, 3.65, -0.2, root);
      part(g.box, D, 3.0, 2.0, 0.08, 0, 1.4, 2.32, root); for (let i = 0; i < 8; i++) part(g.box, S, 3.0, 0.03, 0.1, 0, 0.6 + i * 0.24, 2.36, root);
      part(g.box, pbr('hazard'), 3.3, 0.22, 0.12, 0, 2.5, 2.36, root);
      for (const sx of [-1, 1]) { part(g.box, pbr('hazard'), 0.18, 2.2, 0.12, sx * 1.6, 1.4, 2.36, root); windows(g, root, 1.0, 0.5, sx * 2.45, 2.0, 2.33); }
      for (const [x, z] of [[2.4, -2.0], [1.6, -2.0]]) { part(g.cyl8, D, 0.45, 2.4, 0.45, x, 4.4, z, root); ud.smoke.push({ p: new THREE.Vector3(x, 5.6, z), rate: 3, col: 0x444444, size: 1.0, life: 3, up: 2.5 }); }
      for (const x of [-2.2, -0.6]) { const f = grp(root, x, 4.15, -1.5); part(g.cyl, D, 0.8, 0.25, 0.8, 0, 0, 0, f); const b = grp(f, 0, 0.14, 0); for (let i = 0; i < 2; i++) part(g.box, S, 0.7, 0.02, 0.12, 0, 0, 0, b, 0, i * Math.PI / 2, 0.3); ud.spin.push({ o: b, ax: 'y', s: 8 }); }
      pipe(g, root, -3.25, 1.5, -0.2, 4.5, Math.PI / 2); pipe(g, root, -3.25, 2.0, -0.2, 4.5, Math.PI / 2, 0, 0.1);
      part(g.box, D, 0.9, 1.3, 1.2, 3.5, 0.95, -1.5, root);
      ud.blink.push(part(g.sph, pbr('red'), 0.12, 0.12, 0.12, 3.1, 3.4, 2.2, root));
      break; }
    case 'wonder': { // Galactic Wonder: tiered round plinth, golden spire, counter-rotating rings, floating star
      const Gd = pbr('gold');
      pad(g, root, 8.6, 8.6);
      for (let i = 0; i < 3; i++) { part(g.cyl, i === 1 ? T : C, 8 - i * 2, 0.8, 8 - i * 2, 0, 0.8 + i * 0.8, 0, root); part(g.torus, Gd, (8 - i * 2) * 1.0, (8 - i * 2) * 1.0, 1.2, 0, 1.2 + i * 0.8, 0, root, Math.PI / 2); }
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; part(g.cyl8, C, 0.35, 3.0, 0.35, Math.cos(a) * 3.4, 2.4, Math.sin(a) * 3.4, root); part(g.sph, glowMat(0xffe08a), 0.35, 0.35, 0.35, Math.cos(a) * 3.4, 4.05, Math.sin(a) * 3.4, root); }
      part(g.cyl8, Gd, 1.2, 7.0, 1.2, 0, 6.0, 0, root); part(g.cone, Gd, 1.0, 2.2, 1.0, 0, 10.6, 0, root, 0, Math.PI / 4);
      const r1 = grp(root, 0, 8.0, 0), r2 = grp(root, 0, 8.0, 0);
      part(g.torus, Gd, 5.0, 5.0, 3.0, 0, 0, 0, r1, Math.PI / 2 - 0.3); part(g.torus, glowMat(0x9fe8ff), 4.0, 4.0, 2.4, 0, 0, 0, r2, Math.PI / 2 + 0.4);
      ud.spin.push({ o: r1, ax: 'y', s: 0.5 }, { o: r2, ax: 'y', s: -0.8 });
      const star = grp(root, 0, 12.6, 0); part(g.oct, glowMat(0xfff2b0), 1.4, 1.8, 1.4, 0, 0, 0, star); ud.spin.push({ o: star, ax: 'y', s: 1.5 });
      ud.blink.push(part(g.sph, pbr('red'), 0.16, 0.16, 0.16, 0, 11.8, 0.8, root));
      break; }
    case 'tc': { // Ages Town Center: timber & stone hall with pitched roof and team banner
      const W = pbr('wood'), WD = pbr('woodDark'), ST = pbr('stone'), TH = pbr('thatch');
      pad(g, root, 6.8, 6.8);
      part(g.box, ST, 5.4, 0.9, 5.0, 0, 0.65, 0, root);
      part(g.box, W, 4.6, 1.8, 4.2, 0, 1.9, 0, root);
      part(g.cone, TH, 4.4, 2.0, 4.4, 0, 3.8, 0, root, 0, Math.PI / 4);
      part(g.box, WD, 1.2, 1.4, 0.3, 0, 1.1, 2.15, root);
      part(g.cyl8, WD, 0.14, 3.6, 0.14, 2.2, 2.2, 2.0, root);
      part(g.box, T, 1.1, 0.7, 0.08, 2.75, 3.6, 2.0, root);
      break; }
    case 'house': { // Stone/Bronze timber hut with pitched thatch roof
      const W = pbr('wood'), WD = pbr('woodDark'), TH = pbr('thatch');
      part(g.box, W, 2.4, 1.35, 2.2, 0, 0.68, 0, root);
      part(g.cone, TH, 2.35, 1.3, 2.35, 0, 1.95, 0, root, 0, Math.PI / 4);
      part(g.box, WD, 0.55, 0.85, 0.14, 0, 0.45, 1.12, root);
      part(g.box, T, 2.48, 0.16, 2.28, 0, 1.32, 0, root);
      break; }
    case 'lumber_camp': { // Timber shed + stacked logs
      const W = pbr('wood'), WD = pbr('woodDark'), TH = pbr('thatch');
      part(g.box, W, 2.8, 1.2, 2.0, -0.2, 0.6, -0.3, root);
      part(g.box, TH, 3.1, 0.25, 2.4, -0.2, 1.32, -0.3, root, 0.14);
      for (let i = 0; i < 3; i++) part(g.cyl8, WD, 0.32, 1.8, 0.32, -0.4 + i * 0.38, 0.24, 1.1, root, 0, 0, Math.PI / 2);
      part(g.box, T, 0.9, 0.45, 0.08, 1.1, 1.5, -0.8, root);
      break; }
    case 'mining_camp': { // Stone shelter + ore cart
      const W = pbr('wood'), ST = pbr('stone'), WD = pbr('woodDark');
      part(g.box, ST, 2.8, 1.2, 2.2, 0, 0.6, -0.2, root);
      part(g.box, W, 3.0, 0.24, 2.4, 0, 1.3, -0.2, root, -0.1);
      part(g.box, WD, 1.0, 0.55, 0.8, 0.6, 0.35, 1.2, root);
      part(g.oct, pbr('ore'), 0.45, 0.4, 0.45, 0.6, 0.7, 1.2, root);
      part(g.box, T, 2.86, 0.18, 2.26, 0, 1.12, -0.2, root);
      break; }
    case 'mill': { // Wooden mill with spinning sails
      const W = pbr('wood'), WD = pbr('woodDark'), TH = pbr('thatch');
      part(g.cyl8, W, 2.2, 2.4, 2.2, 0, 1.2, 0, root);
      part(g.cone, TH, 2.0, 1.3, 2.0, 0, 2.95, 0, root);
      const sails = grp(root, 0, 1.85, 1.15);
      for (let i = 0; i < 4; i++) part(g.box, i % 2 ? T : WD, 0.28, 1.5, 0.06, 0, 0, 0, sails, 0, 0, i * Math.PI / 2);
      ud.spin.push({ o: sails, ax: 'z', s: 0.9 });
      break; }
    case 'farm': { // Plowed earth patch with golden wheat rows
      const SO = pbr('soil'), CR = pbr('crop'), W = pbr('wood');
      part(g.box, SO, 3.8, 0.14, 3.8, 0, 0.07, 0, root);
      for (let i = -1.2; i <= 1.25; i += 0.6) part(g.box, CR, 3.2, 0.38, 0.32, 0, 0.3, i, root);
      part(g.box, W, 3.9, 0.18, 0.12, 0, 0.2, 1.9, root);
      part(g.box, W, 3.9, 0.18, 0.12, 0, 0.2, -1.9, root);
      break; }
    case 'market': { // Trade Post canopy & cargo
      const W = pbr('wood'), ST = pbr('stone'), WD = pbr('woodDark');
      pad(g, root, 4.4, 4.4);
      part(g.box, ST, 3.8, 0.5, 3.6, 0, 0.35, 0, root);
      for (const [x, z] of [[-1.5, -1.4], [1.5, -1.4], [-1.5, 1.4], [1.5, 1.4]]) part(g.cyl8, WD, 0.18, 2.0, 0.18, x, 1.4, z, root);
      part(g.box, T, 3.8, 0.22, 3.4, 0, 2.45, 0, root);
      part(g.box, W, 0.8, 0.7, 0.8, -0.7, 0.95, 0.3, root);
      part(g.box, pbr('gold'), 0.6, 0.5, 0.6, 0.7, 0.85, -0.2, root);
      break; }
    case 'forge': { // Iron Forge with stone hearth & glowing chimney
      const ST = pbr('stone'), I = pbr('iron'), W = pbr('woodDark');
      pad(g, root, 4.6, 4.6);
      part(g.box, ST, 3.6, 1.7, 3.2, -0.2, 1.0, 0, root);
      part(g.box, ST, 1.1, 3.2, 1.1, 1.3, 1.8, -0.9, root);
      part(g.box, I, 1.0, 0.55, 0.6, 0.9, 0.5, 1.1, root); // anvil
      part(g.sph, glowMat(0xff6a1a, 0.9), 0.75, 0.55, 0.75, -0.2, 1.1, 1.55, root);
      part(g.box, T, 3.7, 0.2, 3.3, -0.2, 1.92, 0, root);
      part(g.box, W, 3.4, 0.25, 3.0, -0.2, 2.1, 0, root);
      break; }
        case 'hut_barracks': case 'archery': case 'stable': case 'siege_workshop': case 'dock': {
      const W = pbr('wood'), WD = pbr('woodDark'), ST = pbr('stone'), TH = pbr('thatch');
      pad(g, root, 4.8, 4.8);
      part(g.box, type === 'siege_workshop' ? ST : W, 3.8, 1.5, 3.2, 0, 0.9, 0, root);
      part(g.cone, type === 'archery' ? T : TH, 3.4, 1.4, 3.4, 0, 2.35, 0, root, 0, Math.PI / 4);
      part(g.box, T, 3.9, 0.22, 3.3, 0, 1.65, 0, root);
      part(g.box, WD, 0.9, 1.1, 0.2, 0, 0.7, 1.65, root);
      break; }
    case 'palisade': {
      const W = pbr('wood'), WD = pbr('woodDark');
      for (let i = -2.4; i <= 2.41; i += 0.6) part(g.cyl8, i % 1.2 === 0 ? W : WD, 0.42, 2.1, 0.42, i, 1.05, 0, root);
      part(g.box, T, 5.6, 0.16, 0.5, 0, 1.4, 0, root);
      break; }
    case 'watch_tower': {
      const W = pbr('wood'), ST = pbr('stone'), TH = pbr('thatch');
      part(g.box, ST, 2.0, 2.4, 2.0, 0, 1.2, 0, root);
      part(g.box, W, 2.4, 0.9, 2.4, 0, 2.8, 0, root);
      part(g.cone, TH, 2.1, 1.2, 2.1, 0, 3.8, 0, root, 0, Math.PI / 4);
      part(g.box, T, 2.45, 0.18, 2.45, 0, 2.4, 0, root);
      break; }
    case 'castle': {
      const ST = pbr('stone'), WD = pbr('woodDark');
      pad(g, root, 6.8, 6.8);
      part(g.box, ST, 5.2, 2.8, 5.2, 0, 1.6, 0, root);
      for (const [x, z] of [[-2.4, -2.4], [2.4, -2.4], [-2.4, 2.4], [2.4, 2.4]]) {
        part(g.cyl8, ST, 1.3, 4.0, 1.3, x, 2.2, z, root);
        part(g.cone, T, 1.1, 1.2, 1.1, x, 4.8, z, root);
      }
      part(g.box, WD, 1.4, 1.6, 0.3, 0, 1.0, 2.65, root);
      break; }
    case 'lm_bronze': case 'lm_iron': case 'lm_industrial': case 'lm_space': {
      const ST = pbr('stone'), Gd = pbr('gold'), I = pbr('iron');
      const mainMat = type === 'lm_bronze' ? pbr('copper') : type === 'lm_iron' ? I : type === 'lm_industrial' ? ST : Gd;
      pad(g, root, 6.0, 6.0);
      part(g.cyl8, ST, 4.6, 1.0, 4.6, 0, 0.7, 0, root);
      part(g.cyl8, mainMat, 3.2, 2.6, 3.2, 0, 2.4, 0, root);
      part(g.cone, T, 2.8, 2.2, 2.8, 0, 4.8, 0, root);
      const crown = grp(root, 0, 6.2, 0);
      part(g.torus, Gd, 2.0, 2.0, 1.6, 0, 0, 0, crown, Math.PI / 2);
      ud.spin.push({ o: crown, ax: 'y', s: 0.8 });
      break; }
        case 'biofarm': { // v47 Bio-Farm hydroponic dome
      pad(g, root, 4.4, 4.4);
      part(g.cyl8, C, 3.8, 0.7, 3.8, 0, 0.7, 0, root);
      part(g.sph, glowMat(0x34d399, 0.65), 2.9, 1.9, 2.9, 0, 1.45, 0, root);
      part(g.torus, T, 3.3, 3.3, 1.4, 0, 1.15, 0, root, Math.PI / 2);
      ud.blink.push(part(g.sph, glowMat(0x6ee7b7), 0.16, 0.16, 0.16, 0, 2.55, 0, root));
      break; }
    case 'vault': { // armoured stockpile bunker with a round vault door
      pad(g, root, 4.2, 4.2);
      part(g.box, C, 3.6, 1.6, 3.4, 0, 1.25, 0, root); part(g.box, T, 3.7, 0.25, 3.5, 0, 2.15, 0, root); part(g.box, RF, 3.0, 0.3, 2.8, 0, 2.4, 0, root);
      part(g.cyl, S, 1.3, 0.2, 1.3, 0, 1.15, 1.72, root, Math.PI / 2); part(g.cyl, D, 0.9, 0.24, 0.9, 0, 1.15, 1.75, root, Math.PI / 2);
      const wheel = grp(root, 0, 1.15, 1.9); for (let i = 0; i < 3; i++) part(g.box, pbr('gold'), 0.9, 0.08, 0.08, 0, 0, 0, wheel, 0, 0, i * Math.PI / 3);
      ud.spin.push({ o: wheel, ax: 'z', s: 0.6 });
      for (const sx of [-1, 1]) part(g.box, pbr('hazard'), 0.2, 1.4, 0.1, sx * 1.1, 1.15, 1.72, root);
      ud.blink.push(part(g.sph, pbr('red'), 0.12, 0.12, 0.12, 1.4, 2.7, 1.2, root));
      break; }
    case 'lm_colony': { // Colony Beacon: hex plinth, lattice mast, spinning signal rings, glowing orb
      pad(g, root, 5.6, 5.6);
      part(g.cyl8, C, 4.2, 1.0, 4.2, 0, 0.95, 0, root); part(g.cyl8, T, 4.3, 0.2, 4.3, 0, 1.5, 0, root);
      part(g.cyl8, D, 2.6, 0.8, 2.6, 0, 2.0, 0, root);
      for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; part(g.box, S, 0.18, 6.2, 0.18, Math.cos(a) * 0.55, 5.4, Math.sin(a) * 0.55, root, Math.sin(a) * 0.06, 0, -Math.cos(a) * 0.06); }
      for (let i = 0; i < 6; i++) part(g.torus, S, 1.3 - i * 0.12, 1.3 - i * 0.12, 1.0, 0, 3.0 + i * 0.95, 0, root, Math.PI / 2);
      const rings = grp(root, 0, 8.4, 0);
      part(g.torus, T, 2.6, 2.6, 2.6, 0, 0, 0, rings, Math.PI / 2); part(g.torus, glowMat(0x7fe8ff), 2.0, 2.0, 2.0, 0, 0, 0, rings, 0.4);
      ud.spin.push({ o: rings, ax: 'y', s: 0.9 });
      part(g.sph, glowMat(0x9ff4ff), 0.9, 0.9, 0.9, 0, 8.6, 0, root);
      ud.blink.push(part(g.sph, pbr('red'), 0.16, 0.16, 0.16, 0, 9.3, 0, root));
      for (const [x, z] of [[1.9, 1.9], [-1.9, 1.9], [1.9, -1.9], [-1.9, -1.9]]) part(g.box, D, 0.5, 1.2, 0.5, x, 1.0, z, root);
      break; }
    case 'lm_interstellar': { // Stargate Spire: twin pylons holding a vertical ring gate with an energy membrane
      pad(g, root, 6.4, 6.4);
      part(g.box, C, 5.4, 0.8, 3.0, 0, 0.85, 0, root); part(g.box, T, 5.5, 0.2, 3.1, 0, 1.3, 0, root);
      for (const sx of [-1, 1]) { part(g.box, D, 0.9, 5.6, 1.2, sx * 2.6, 4.0, 0, root); part(g.box, T, 1.0, 0.3, 1.3, sx * 2.6, 6.9, 0, root); part(g.cone, S, 0.8, 1.4, 0.8, sx * 2.6, 7.6, 0, root); ud.blink.push(part(g.sph, pbr('red'), 0.15, 0.15, 0.15, sx * 2.6, 8.4, 0, root)); }
      const gate = grp(root, 0, 4.4, 0);
      part(g.torus, S, 5.0, 5.0, 3.0, 0, 0, 0, gate); part(g.torus, T, 4.6, 4.6, 2.0, 0, 0, 0, gate);
      const mem = part(g.cyl, glowMat(0x6fb8ff, 0.55), 2.1, 0.06, 2.1, 0, 0, 0, gate, Math.PI / 2);
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; part(g.box, glowMat(0xbfe6ff), 0.25, 0.25, 0.35, Math.cos(a) * 2.45, Math.sin(a) * 2.45, 0, gate, 0, 0, a); }
      ud.spin.push({ o: mem, ax: 'y', s: 2.5 });
      break; }
    case 'lm_dominion': { // Dominion Citadel: stepped ziggurat, corner spires, floating crystal over an obelisk
      pad(g, root, 7.6, 7.6);
      for (let i = 0; i < 4; i++) { const w = 7 - i * 1.5; part(g.box, i % 2 ? T : C, w, 0.9, w, 0, 0.75 + i * 0.9, 0, root); }
      part(g.box, D, 1.0, 4.5, 1.0, 0, 6.0, 0, root); part(g.cone, T, 1.1, 1.2, 1.1, 0, 8.8, 0, root, 0, Math.PI / 4);
      for (const [x, z] of [[3.1, 3.1], [-3.1, 3.1], [3.1, -3.1], [-3.1, -3.1]]) { part(g.cyl8, S, 0.5, 4.0, 0.5, x, 2.5, z, root); part(g.cone, T, 0.5, 1.0, 0.5, x, 5.0, z, root); part(g.sph, glowMat(0xffd27a), 0.3, 0.3, 0.3, x, 5.6, z, root); }
      const cr = grp(root, 0, 10.6, 0); part(g.oct, glowMat(0xd08cff), 1.3, 2.0, 1.3, 0, 0, 0, cr);
      part(g.torus, glowMat(0xffd27a), 2.2, 2.2, 2.2, 0, -0.4, 0, cr, Math.PI / 2);
      ud.spin.push({ o: cr, ax: 'y', s: 0.7 });
      ud.blink.push(part(g.sph, pbr('red'), 0.15, 0.15, 0.15, 0, 9.5, 0.6, root));
      break; }
  }
  ud.animate = (dt, st) => {
    const e = st.e, on = !e || !e.constructing;
    if (on) for (const s of ud.spin) s.o.rotation[s.ax] += s.s * dt;
    for (const b of ud.blink) b.visible = on && Math.sin(st.t * 4 + b.position.x) > 0;
    if (ud.flag) ud.flag.rotation.y = Math.sin(st.t * 3) * 0.35;
  };
}

const GM = {};
function glowMat(c, op = 1) { const k = c + ':' + op; return GM[k] || (GM[k] = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.6, roughness: 0.3, transparent: op < 1, opacity: op, depthWrite: op >= 1 })); }
let HOOK = null; export function setMeshHook(f) { HOOK = f; }
// selection ring + a small race emblem marker on it (circle/diamond/shield/hexagon, white PNG tinted by material.color)
let RACE_OF = () => 'avian'; export function setRaceOf(f) { RACE_OF = f; }
const EMB_TEX = {}, EMB_MAT = {};
function embMat(kit, col) { const k = kit + col; if (EMB_MAT[k]) return EMB_MAT[k]; const tex = EMB_TEX[kit] || (EMB_TEX[kit] = new THREE.TextureLoader().load(`assets/ui/emblems/${kit}_white_32.png`, t => { t.colorSpace = THREE.SRGBColorSpace; }));
  return (EMB_MAT[k] = new THREE.MeshBasicMaterial({ map: tex, color: col, transparent: true, depthWrite: false, toneMapped: false })); }
let EMB_GEO = null;
function makeRing(team, r) {
  const g = geo(), col = TEAM_COLORS[team % TEAM_COLORS.length], ring = new THREE.Mesh(g.ring, mat(col, true));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.2; ring.scale.setScalar(r * 1.3); ring.visible = false;
  const m = new THREE.Mesh(EMB_GEO || (EMB_GEO = new THREE.PlaneGeometry(0.34, 0.34)), embMat(RACE_OF(team), col)); m.position.set(0, -0.93, 0.01); m.renderOrder = 2; ring.add(m);
  return ring;
} // game-provided builder for race-specific pieces (defenses)
let CS_GEO = null, CS_MAT = null;
function makeContactShadow(r) {
  if (!CS_GEO) CS_GEO = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  if (!CS_MAT) {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
    const ctx = cv.getContext('2d');
    const gr = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0.0, 'rgba(2, 5, 10, 0.94)');
    gr.addColorStop(0.45, 'rgba(3, 6, 12, 0.72)');
    gr.addColorStop(0.75, 'rgba(4, 8, 14, 0.32)');
    gr.addColorStop(1.0, 'rgba(4, 8, 14, 0.0)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(cv);
    CS_MAT = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, depthWrite: false, opacity: 0.96,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
  }
  const m = new THREE.Mesh(CS_GEO, CS_MAT);
  m.scale.setScalar(r < 1.0 ? Math.max(1.44, r * 2.25) : (r >= 2.2 ? r * 1.92 : Math.max(1.85, r * 1.82)));
  m.position.y = 0.14;
  m.renderOrder = 1;
  m.userData.isContactShadow = true;
  return m;
}

function agesUnit(type, g, root, T) {
  const S = pbr('skin'), B = pbr('boot'), W = pbr('wood'), WD = pbr('woodDark'), I = pbr('iron'), F = pbr('fatigue');
  const body = grp(root); root.userData.body = body;
  const legL = part(g.box, B, 0.14, 0.38, 0.16, -0.11, 0.2, 0, body);
  const legR = part(g.box, B, 0.14, 0.38, 0.16,  0.11, 0.2, 0, body);
  const torsoMat = type === 'armored' ? I : (type === 'worker' ? F : T);
  part(g.box, torsoMat, type === 'armored' ? 0.52 : 0.4, 0.48, type === 'armored' ? 0.34 : 0.26, 0, 0.62, 0, body);
  part(g.sph, S, 0.26, 0.26, 0.26, 0, 1.0, 0, body);
  if (type === 'worker') {
    part(g.cyl8, pbr('thatch'), 0.36, 0.1, 0.36, 0, 1.13, 0, body); // straw/work cap
    part(g.box, T, 0.42, 0.16, 0.28, 0, 0.78, 0, body); // team shoulder sash
    part(g.cyl8, W, 0.05, 0.72, 0.05, 0.28, 0.66, 0.18, body, 0.4); // tool handle
    part(g.box, I, 0.18, 0.12, 0.08, 0.28, 0.96, 0.32, body); // axe/pick head
  } else if (type === 'scout') {
    part(g.cone, T, 0.34, 0.26, 0.34, 0, 1.12, 0, body); // scout hood
    part(g.box, T, 0.34, 0.44, 0.08, 0, 0.64, -0.18, body, 0.15); // cloak
  } else if (type === 'spearman') {
    part(g.cyl8, WD, 0.28, 0.14, 0.28, 0, 1.12, 0, body); // helm
    part(g.cyl8, W, 0.045, 1.55, 0.045, 0.28, 0.85, 0.24, body, 0.35); // spear shaft
    part(g.cone, I, 0.09, 0.24, 0.09, 0.28, 1.52, 0.50, body, 0.35); // spear tip
    part(g.cyl8, T, 0.42, 0.08, 0.42, -0.26, 0.65, 0.16, body, Math.PI / 2); // round shield
  } else if (type === 'archer') {
    part(g.cone, T, 0.3, 0.2, 0.3, 0, 1.13, 0, body); // archer cap
    part(g.torus, W, 0.46, 0.46, 0.46, 0.24, 0.72, 0.26, body, 0, Math.PI / 2); // bow
    part(g.cyl8, WD, 0.12, 0.42, 0.12, -0.12, 0.72, -0.18, body, 0.2); // quiver
  } else if (type === 'armored') {
    part(g.box, I, 0.32, 0.28, 0.32, 0, 1.04, 0, body); // iron helmet
    part(g.box, T, 0.16, 0.18, 0.36, 0, 1.2, -0.02, body); // plume
    part(g.box, T, 0.12, 0.56, 0.42, -0.32, 0.64, 0.14, body); // kite shield
    part(g.box, I, 0.07, 0.82, 0.1, 0.34, 0.78, 0.26, body, 0.45); // broadsword
  }
  root.userData.animate = (t, moving) => {
    const a = moving ? Math.sin(t * 10) * 0.45 : 0;
    legL.rotation.x = a; legR.rotation.x = -a;
    body.position.y = moving ? Math.abs(Math.sin(t * 10)) * 0.05 : 0;
  };
}

export function makeMesh(type, team, r = 1, tier = 0) {
  const g = geo(); let root = HOOK && HOOK(type, team);
  if (root) { const ring = makeRing(team, r); root.add(ring); root.userData.ring = ring; root.userData.glb = true; const cs = makeContactShadow(r); root.add(cs); root.userData.contactShadow = cs; return root; }
  root = new THREE.Group();
  const T = pbr('team' + team + (type === 'tank' || type === 'cy' || type === 'factory' || type.startsWith('lm_') ? 'c' : ''));
  switch (type) {
    case 'tank': tank(g, root, T, tier); break;
    case 'rifle': case 'rocket': case 'demolition': soldier(g, root, pbr('team' + team), type === 'rocket', type === 'demolition'); break;
    case 'harvester': harvester(g, root, pbr('team' + team)); break;
    case 'shifter': shifter(g, root, pbr('team' + team)); break;
    case 'berserker': berserker(g, root, pbr('team' + team)); break;
    case 'swarmling': swarmling(g, root, pbr('team' + team)); break;
    case 'queen': queen(g, root, pbr('team' + team)); break;
    case 'orb': orb(g, root, pbr('team' + team)); break;
    case 'worker': case 'scout': case 'clubman': case 'spearman': case 'slinger': case 'archer': case 'swordsman': case 'chariot': case 'trade_cart': case 'legionary': case 'armored': case 'horse_archer': case 'knight': case 'catapult': agesUnit(type, g, root, pbr('team' + team)); break;
    default: building(type, g, root, T);
  }
  const ring = makeRing(team, r); // team-coloured selection ring + race emblem marker
  root.add(ring); root.userData.ring = ring;
  const cs = makeContactShadow(r);
  root.add(cs); root.userData.contactShadow = cs;
  return root;
}
let GLOWG = null;
export function makeOre(i) {
  const g = geo(), o = new THREE.Group();
  const m = new THREE.Mesh(g.crystal[i % g.crystal.length], pbr('ore')); m.castShadow = true; m.scale.setScalar(0.9 + (i % 5) * 0.12); o.add(m);
  GLOWG = GLOWG || new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2);
  const glow = new THREE.Mesh(GLOWG, pbr('glow')); glow.position.y = 0.08; o.add(glow);
  return o;
}
export function makeGhost(type, team = 0) {
  const o = makeMesh(type, team);
  o.userData.ring.visible = false; if (o.userData.contactShadow) o.userData.contactShadow.visible = false; o.userData.animate = null;
  o.traverse(c => { if (c.isMesh) { c.material = mat(0x33ff33, true, 0.45); c.castShadow = false; } });
  return o;
}
export function setGhostValid(o, ok) { const m = mat(ok ? 0x33ff33 : 0xff3333, true, 0.45); o.traverse(c => { if (c.isMesh) c.material = m; }); }

export function makeStump() {
  const g = geo(), o = new THREE.Group();
  const s = new THREE.Mesh(g.cyl8, pbr('woodDark')); s.scale.set(0.65, 0.42, 0.65); s.position.y = 0.21; s.castShadow = true; s.receiveShadow = true; o.add(s);
  const top = new THREE.Mesh(g.cyl8, pbr('wood')); top.scale.set(0.56, 0.05, 0.56); top.position.y = 0.43; o.add(top);
  return o;
}
export function makeBerryBush(i = 0) {
  const g = geo(), o = new THREE.Group();
  const F = pbr('foliage'), B = pbr('berry');
  const main = new THREE.Mesh(g.sph, F); main.scale.set(1.5, 1.0, 1.45); main.position.y = 0.45; main.castShadow = true; main.receiveShadow = true; o.add(main);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + i * 0.7;
    const b = new THREE.Mesh(g.sph, B); b.scale.setScalar(0.18);
    b.position.set(Math.cos(a) * 0.58, 0.58 + (k % 2) * 0.16, Math.sin(a) * 0.58);
    o.add(b);
  }
  return o;
}
export function makeStoneOutcrop(i = 0) {
  const g = geo(), o = new THREE.Group();
  const ST = pbr('stone');
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + i;
    const m = new THREE.Mesh(g.oct, ST);
    const sc = k === 0 ? 1.55 : 1.05;
    m.scale.set(sc * 1.15, sc * 0.72, sc);
    m.position.set(k ? Math.cos(a) * 0.85 : 0, sc * 0.35, k ? Math.sin(a) * 0.85 : 0);
    m.rotation.set(0.2 * k, a, 0.15 * k);
    m.castShadow = true; m.receiveShadow = true;
    o.add(m);
  }
  return o;
}

export function makeDeer(i = 0) {
  const g = geo(), o = new THREE.Group();
  const W = pbr('wood'), WD = pbr('woodDark');
  const body = new THREE.Mesh(g.box, W); body.scale.set(0.55, 0.48, 1.05); body.position.set(0, 0.78, 0); body.castShadow = true; o.add(body);
  const head = new THREE.Mesh(g.box, W); head.scale.set(0.28, 0.3, 0.42); head.position.set(0, 1.18, 0.56); o.add(head);
  for (const [lx, lz] of [[-0.18, 0.35], [0.18, 0.35], [-0.18, -0.35], [0.18, -0.35]]) {
    const leg = new THREE.Mesh(g.cyl8, WD); leg.scale.set(0.1, 0.56, 0.1); leg.position.set(lx, 0.28, lz); o.add(leg);
  }
  o.rotation.y = (i * 1.7) % (Math.PI * 2);
  return o;
}

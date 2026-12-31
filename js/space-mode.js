// Orbital Space Skirmish Arena & Starfighter/Corvette 3D Squadron Engine (v45).
// Uses the exact same real-time Game entity/combat simulation as Ground mode:
// Aerial RTS, 3rd-Person Chase, and 1st-Person Cockpit all share one live battlefield.
import { THREE } from './T.js';
import { RACES } from './races.js';

const TEAM_COLORS = [0x38d9ff, 0xff5a45, 0x52e06b, 0xffc845];

const SPACE_GLB_CACHE = {};
let _spaceGltfPromise = null;
function loadSpaceGLB(path) {
  if (SPACE_GLB_CACHE[path]) return SPACE_GLB_CACHE[path];
  if (!_spaceGltfPromise) {
    _spaceGltfPromise = import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => new GLTFLoader()).catch(() => null);
  }
  SPACE_GLB_CACHE[path] = _spaceGltfPromise.then(loader => loader ? loader.loadAsync(path).then(g => g.scene).catch(() => null) : null);
  return SPACE_GLB_CACHE[path];
}

function tintFactionGlow(root, hexColor) {
  root.traverse(o => {
    if (!o.isMesh || !o.material) return;
    if (o.material.name === 'faction_glow') {
      o.material = o.material.clone();
      o.material.color.setHex(hexColor);
      if (o.material.emissive) {
        o.material.emissive.setHex(hexColor);
        o.material.emissiveIntensity = 1.8;
      }
    }
  });
}

let _starSpriteTex = null;
function makeStarSpriteTexture() {
  if (_starSpriteTex) return _starSpriteTex;
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.28, 'rgba(235,246,255,0.88)');
  g.addColorStop(0.62, 'rgba(160,210,255,0.28)');
  g.addColorStop(1.0, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  _starSpriteTex = new THREE.CanvasTexture(cv);
  _starSpriteTex.colorSpace = THREE.SRGBColorSpace;
  return _starSpriteTex;
}

function makeSpaceBackdropTexture() {
  const cv = document.createElement('canvas');
  cv.width = 2048; cv.height = 1024;
  const ctx = cv.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, 0, 1024);
  bg.addColorStop(0, '#020510');
  bg.addColorStop(0.38, '#08142c');
  bg.addColorStop(0.54, '#101835');
  bg.addColorStop(0.72, '#070e22');
  bg.addColorStop(1, '#020309');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 2048, 1024);

  const clouds = [
    [460, 400, 480, 'rgba(28, 165, 240, 0.34)'],
    [1380, 360, 520, 'rgba(155, 62, 235, 0.32)'],
    [980, 540, 580, 'rgba(24, 210, 215, 0.22)'],
    [1640, 600, 420, 'rgba(255, 132, 62, 0.26)'],
    [320, 620, 390, 'rgba(85, 110, 250, 0.25)'],
    [1120, 420, 340, 'rgba(235, 72, 168, 0.22)'],
    [760, 480, 280, 'rgba(255, 210, 120, 0.14)'],
  ];
  for (const [x, y, r, col] of clouds) {
    const g = ctx.createRadialGradient(x, y, r * 0.05, x, y, r);
    g.addColorStop(0, col);
    g.addColorStop(0.55, col.replace(/0\.\d+\)/, '0.08)'));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  let seed = 13379;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 3200; i++) {
    const x = rand() * 2048, y = rand() * 1024;
    const r0 = rand();
    const sz = r0 < 0.80 ? 1.2 : (r0 < 0.94 ? 2.2 : 3.4);
    const tint = rand();
    ctx.fillStyle = tint < 0.58 ? '#eef6ff' : tint < 0.78 ? '#8fd4ff' : tint < 0.91 ? '#ffe0aa' : '#ffaad0';
    ctx.globalAlpha = 0.35 + rand() * 0.65;
    ctx.beginPath(); ctx.arc(x, y, sz * 0.52, 0, Math.PI * 2); ctx.fill();
    if (r0 > 0.985) {
      const fg = ctx.createRadialGradient(x + 1.5, y + 1.5, 0.5, x + 1.5, y + 1.5, 11);
      fg.addColorStop(0, 'rgba(255,255,255,0.85)');
      fg.addColorStop(1, 'rgba(140,210,255,0)');
      ctx.fillStyle = fg;
      ctx.fillRect(x - 10, y - 10, 23, 23);
    }
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}

function makeGasGiantTexture() {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
  const ctx = cv.getContext('2d');
  const bands = [
    [0.00, '#13274a'], [0.14, '#1f457a'], [0.26, '#3973a8'], [0.36, '#84b7db'],
    [0.45, '#2b598c'], [0.54, '#c2d8e8'], [0.64, '#4277ab'], [0.76, '#1f4370'],
    [0.88, '#2f5f94'], [1.00, '#10213d'],
  ];
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  for (const [stop, col] of bands) g.addColorStop(stop, col);
  ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = 'rgba(235, 245, 255, 0.16)';
  for (let i = 0; i < 24; i++) ctx.fillRect(0, (i * 11) % 256, 512, 2 + (i % 3));
  const st = ctx.createRadialGradient(290, 148, 4, 290, 148, 34);
  st.addColorStop(0, 'rgba(255, 214, 165, 0.72)');
  st.addColorStop(0.55, 'rgba(218, 134, 88, 0.35)');
  st.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = st; ctx.beginPath(); ctx.ellipse(290, 148, 38, 18, 0, 0, Math.PI * 2); ctx.fill();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeAtmosphereHaloTexture() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 74, 128, 128, 126);
  g.addColorStop(0.00, 'rgba(80, 195, 255, 0.0)');
  g.addColorStop(0.42, 'rgba(110, 215, 255, 0.65)');
  g.addColorStop(0.68, 'rgba(72, 168, 255, 0.34)');
  g.addColorStop(1.00, 'rgba(30, 95, 210, 0.0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRingTexture() {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 512;
  const ctx = cv.getContext('2d');
  const cx = 256, cy = 256;
  // Concentric Cassini rings matching RingGeometry's planar [0..1] UVs (inner r ~ 0.647, outer r = 1.0)
  for (let r = 162; r < 254; r++) {
    const t = (r - 162) / (254 - 162);
    const gap = (t > 0.52 && t < 0.59) || (t > 0.82 && t < 0.855) || (t > 0.24 && t < 0.265);
    const fine = 0.5 + 0.5 * Math.sin(t * 54 + Math.cos(t * 17) * 1.4);
    const band = (0.28 + 0.62 * fine) * Math.sin(t * Math.PI);
    const edgeFade = Math.min(1, t * 7) * Math.min(1, (1 - t) * 5.5);
    const a = gap ? 0.015 : Math.min(0.95, (0.34 + 0.64 * fine) * edgeFade);
    // High-contrast Cassini banding: warm ochre/gold B-ring -> bright cream mid -> cool icy-slate outer A-ring
    const warm = Math.max(0, 1 - t * 1.55);
    const cream = Math.exp(-Math.pow((t - 0.40) / 0.16, 2));
    const ice = Math.max(0, (t - 0.54) * 2.1);
    const R = Math.min(255, Math.round(168 + warm * 78 + cream * 52 - ice * 38 + fine * 18));
    const G = Math.min(255, Math.round(152 + warm * 44 + cream * 50 + ice * 24 + fine * 16));
    const B = Math.min(255, Math.round(126 - warm * 32 + cream * 36 + ice * 98 + fine * 14));
    ctx.strokeStyle = 'rgba(' + R + ',' + G + ',' + B + ',' + a.toFixed(3) + ')';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}


function makePlanetCloudTexture() {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, 512, 256);
  let sd = 91823;
  const r = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
  // Swirling trade-wind cloud bands + soft cyclone wisps
  for (let i = 0; i < 160; i++) {
    const x = r() * 512, y = 22 + r() * 212;
    const rx = 24 + r() * 78, ry = 5 + r() * 14;
    const a = 0.08 + r() * 0.22;
    const g = ctx.createRadialGradient(x, y, 2, x, y, rx);
    g.addColorStop(0, `rgba(240,248,255,${a.toFixed(3)})`);
    g.addColorStop(0.55, `rgba(215,234,250,${(a * 0.55).toFixed(3)})`);
    g.addColorStop(1, 'rgba(200,225,250,0)');
    ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx); ctx.translate(-x, -y);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rx, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

let _PLUME_TEX = null;
function getPlumeTex() {
  if (_PLUME_TEX) return _PLUME_TEX;
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128;
  const ctx = cv.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0.0, 'rgba(80,190,255,0.0)');
  g.addColorStop(0.45, 'rgba(95,205,255,0.28)');
  g.addColorStop(0.82, 'rgba(160,235,255,0.68)');
  g.addColorStop(1.0, 'rgba(220,248,255,0.0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 128);
  ctx.globalCompositeOperation = 'destination-in';
  const rx = ctx.createLinearGradient(0, 0, 64, 0);
  rx.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  rx.addColorStop(0.5, 'rgba(255,255,255,1.0)');
  rx.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = rx; ctx.fillRect(0, 0, 64, 128);
  ctx.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  return (_PLUME_TEX = tex);
}

function makeShipMesh(kind, team, raceKey) {
  const g = new THREE.Group();
  const race = RACES[raceKey] || {};
  const accentHex = race.color ? parseInt(String(race.color).replace('#', ''), 16) : (TEAM_COLORS[team % TEAM_COLORS.length] || 0x38d9ff);
  const hullMat = new THREE.MeshStandardMaterial({
    color: team === 0 ? 0xd0dce8 : 0x4b515c,
    metalness: 0.68, roughness: 0.3,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: accentHex, metalness: 0.45, roughness: 0.32,
    emissive: accentHex, emissiveIntensity: 0.35,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0c2238, metalness: 0.9, roughness: 0.12,
    emissive: 0x165588, emissiveIntensity: 0.4,
  });
  const glowMat = new THREE.MeshBasicMaterial({ color: accentHex });

  const isCorvette = kind === 'corvette';
  const scale = isCorvette ? 1.55 : 1.05;

  // Forward fuselage (points along +Z to match game.js unit yaw convention)
  const nose = new THREE.Mesh(new THREE.ConeGeometry(isCorvette ? 0.68 : 0.46, isCorvette ? 3.2 : 2.5, 6), hullMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = isCorvette ? 0.6 : 0.45;
  g.add(nose);

  const body = new THREE.Mesh(new THREE.BoxGeometry(isCorvette ? 1.35 : 0.85, isCorvette ? 0.55 : 0.36, isCorvette ? 2.4 : 1.65), hullMat);
  body.position.z = -0.35;
  g.add(body);

  // Swept delta wings
  const wingGeo = new THREE.BoxGeometry(isCorvette ? 4.4 : 3.2, 0.11, isCorvette ? 1.35 : 0.95);
  const wings = new THREE.Mesh(wingGeo, hullMat);
  wings.position.set(0, -0.04, -0.35);
  g.add(wings);

  // Wingtip faction strips
  for (const s of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.14, isCorvette ? 0.62 : 0.45, isCorvette ? 1.4 : 1.05), trimMat);
    fin.position.set(s * (isCorvette ? 2.15 : 1.58), 0.12, -0.5);
    g.add(fin);

    // Twin wing cannons
    const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.0, 6), trimMat);
    gun.rotation.x = Math.PI / 2;
    gun.position.set(s * (isCorvette ? 1.05 : 0.78), -0.08, 0.65);
    g.add(gun);

    // Thruster nozzle + dual-layer additive plasma exhaust plume
    const thr = new THREE.Mesh(new THREE.CylinderGeometry(isCorvette ? 0.14 : 0.09, isCorvette ? 0.12 : 0.08, 0.42, 8), new THREE.MeshBasicMaterial({ color: accentHex, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false }));
    thr.rotation.x = Math.PI / 2;
    thr.position.set(s * (isCorvette ? 0.42 : 0.28), 0, isCorvette ? -1.65 : -1.25);
    g.add(thr);
    const pTex = getPlumeTex();
    const plumeOuter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, isCorvette ? 0.26 : 0.17, isCorvette ? 2.1 : 1.5, 8, 1, true),
      new THREE.MeshBasicMaterial({ map: pTex, color: accentHex, transparent: true, opacity: 0.44, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    plumeOuter.rotation.x = -Math.PI / 2;
    plumeOuter.position.set(s * (isCorvette ? 0.42 : 0.28), 0, isCorvette ? -2.85 : -2.15);
    g.add(plumeOuter);
    const plumeCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, isCorvette ? 0.12 : 0.08, isCorvette ? 1.15 : 0.82, 8, 1, true),
      new THREE.MeshBasicMaterial({ map: pTex, color: 0xd8f8ff, transparent: true, opacity: 0.52, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    plumeCore.rotation.x = -Math.PI / 2;
    plumeCore.position.set(s * (isCorvette ? 0.42 : 0.28), 0, isCorvette ? -2.38 : -1.82);
    g.add(plumeCore);
    if (!g.userData.plumes) g.userData.plumes = [];
    g.userData.plumes.push(plumeOuter, plumeCore);
  }

  // Canopy dome
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(isCorvette ? 0.44 : 0.3, 10, 8), glassMat);
  canopy.scale.set(0.85, 0.55, 1.6);
  canopy.position.set(0, isCorvette ? 0.34 : 0.22, 0.18);
  g.add(canopy);

  // Selection ring (required by game.js setSel & loop)
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(isCorvette ? 2.1 : 1.45, isCorvette ? 2.45 : 1.7, 24),
    new THREE.MeshBasicMaterial({ color: accentHex, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -0.35;
  ring.visible = false;
  g.add(ring);

  // Muzzle anchor
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, isCorvette ? 2.2 : 1.75);
  g.add(muzzle);

  g.scale.setScalar(scale);
  g.userData.ring = ring;
  g.userData.muzzle = muzzle;
  g.userData.isSpaceShip = true;

  const glbPath = isCorvette ? 'assets/space/space_corvette.glb?v=57' : 'assets/space/space_interceptor.glb?v=57';
  loadSpaceGLB(glbPath).then(src => {
    if (!src) return;
    const model = src.clone(true);
    tintFactionGlow(model, accentHex);
    const keep = new Set([ring, muzzle, ...(g.userData.plumes || [])]);
    for (const ch of [...g.children]) { if (!keep.has(ch)) g.remove(ch); }
    g.add(model);
    const ma = model.getObjectByName('muzzle_anchor');
    if (ma) g.userData.muzzle = ma;
  });
  return g;
}

function makeOrbitalStationMesh(team, raceKey) {
  const g = new THREE.Group();
  const race = RACES[raceKey] || {};
  const accentHex = race.color ? parseInt(String(race.color).replace('#', ''), 16) : (TEAM_COLORS[team % TEAM_COLORS.length] || 0x38d9ff);
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x3a4352, metalness: 0.72, roughness: 0.32 });
  const trimMat = new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 0.45, metalness: 0.4, roughness: 0.3 });

  const core = new THREE.Mesh(new THREE.OctahedronGeometry(3.2, 1), hullMat);
  g.add(core);
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.3, 9.5, 8), hullMat);
  g.add(spire);
  const habRing = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.55, 10, 32), hullMat);
  habRing.rotation.x = Math.PI / 2;
  g.add(habRing);
  const glowRing = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.16, 8, 32), trimMat);
  glowRing.rotation.x = Math.PI / 2;
  glowRing.position.y = 0.48;
  g.add(glowRing);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.45, 0.7), hullMat);
    arm.position.set(Math.cos(a) * 2.8, 0, Math.sin(a) * 2.8);
    arm.rotation.y = -a;
    g.add(arm);
  }

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(6.4, 7.0, 32),
    new THREE.MeshBasicMaterial({ color: accentHex, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -2.2;
  ring.visible = false;
  g.add(ring);

  const beacons = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const bMat = new THREE.MeshBasicMaterial({ color: accentHex, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), bMat);
    b.position.set(Math.cos(a) * 5.6, 0.75, Math.sin(a) * 5.6);
    g.add(b);
    beacons.push(b);
  }
  g.userData.ring = ring;
  g.userData.habRing = habRing;
  g.userData.beacons = beacons;

  loadSpaceGLB('assets/space/space_station.glb?v=57').then(src => {
    if (!src) return;
    const model = src.clone(true);
    tintFactionGlow(model, accentHex);
    const keep = new Set([ring, ...beacons]);
    for (const ch of [...g.children]) { if (!keep.has(ch)) g.remove(ch); }
    g.add(model);
    const hr = model.getObjectByName('hab_ring_group');
    if (hr) { g.userData.habRing = hr; g.userData.habRingAxis = 'y'; }
  });
  return g;
}

export class SpaceArena {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'sf-space-arena';
    this.asteroids = [];
    this.stations = [];
    this.starPoints = null;
    this.planet = null;
    this.planetRing = null;
    this._t = 0;
    this.build();
  }

  build() {
    const g = this.game, sc = g.scene;
    // Deep-space background (instant procedural fallback + async 2048x1024 seamless WebP nebula)
    sc.background = makeSpaceBackdropTexture();
    new THREE.TextureLoader().load('assets/env/orbital_nebula_4096.webp?v=57', tex => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.mapping = THREE.EquirectangularReflectionMapping;
      sc.background = tex;
    }, undefined, () => {});
    sc.fog = new THREE.FogExp2(0x040814, 0.0022);
    if ('fogNode' in sc) sc.fogNode = null;
    if (g.skyDome) g.skyDome.visible = false;
    if (g.sunHalo) g.sunHalo.visible = false;
    if (g.terrain && g.terrain.mesh) g.terrain.mesh.visible = false;
    if (g.terrain && g.terrain.water) g.terrain.water.visible = false;
    if (g.terrain && g.terrain.props) g.terrain.props.visible = false;
    if (g.terrain && g.terrain.outer) g.terrain.outer.visible = false;
    if (g.terrain && g.terrain.v48Props) g.terrain.v48Props.visible = false;
    if (g.terrain && g.terrain.instanced) for (const im of g.terrain.instanced) im.visible = false;
    if (g.fog && g.fog.mesh) g.fog.mesh.visible = false;
    if (g.fog && g.fog.wmesh) g.fog.wmesh.visible = false;
    if (g.pgrid && g.pgrid.mesh) g.pgrid.mesh.visible = false;
    const gm = sc.getObjectByName('sfGroundMotesAndBeams'); if (gm) gm.visible = false;

    // Dramatic orbital lighting
    if (g.hemi) { g.hemi.color.setHex(0x6daeff); g.hemi.groundColor.setHex(0x13192d); g.hemi.intensity = 0.7; }
    if (g.sun) { g.sun.color.setHex(0xfff0d6); g.sun.intensity = 3.6; g.sun.castShadow = false; }
    if (g.fill) { g.fill.color.setHex(0x4b7fff); g.fill.intensity = 1.05; }

    // 3D Parallax starfield points
    const starCount = 1800;
    const pos = new Float32Array(starCount * 3);
    const col = new Float32Array(starCount * 3);
    let seed = 42421;
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = 0; i < starCount; i++) {
      const r = 170 + rand() * 340;
      const th = rand() * Math.PI * 2;
      const ph = Math.acos(2 * rand() - 1);
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      pos[i * 3 + 1] = r * Math.cos(ph);
      pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
      const t = rand();
      col[i * 3] = t < 0.7 ? 0.85 : 1.0;
      col[i * 3 + 1] = t < 0.35 ? 0.92 : 0.88;
      col[i * 3 + 2] = t < 0.7 ? 1.0 : 0.75;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.starPoints = new THREE.Points(starGeo, new THREE.PointsMaterial({
      size: 1.15, map: makeStarSpriteTexture(), vertexColors: true, transparent: true,
      alphaTest: 0.004, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.92,
    }));
    this.group.add(this.starPoints);

    // Distant ringed gas giant planet with banded storm clouds + Fresnel atmospheric rim halo + Cassini ring
    const planetMat = new THREE.MeshStandardMaterial({ map: makeGasGiantTexture(), roughness: 0.78, metalness: 0.05, emissive: 0x061226, emissiveIntensity: 0.14 });
    new THREE.TextureLoader().load('assets/env/planet_albedo_1024.webp?v=54', tex => {
      tex.colorSpace = THREE.SRGBColorSpace;
      planetMat.map = tex;
      planetMat.needsUpdate = true;
    }, undefined, () => {});
    this.planet = new THREE.Mesh(new THREE.SphereGeometry(56, 36, 26), planetMat);
    this.planet.position.set(-44, -86, -52);
    this.group.add(this.planet);
    const cloudMat = new THREE.MeshStandardMaterial({ map: makePlanetCloudTexture(), transparent: true, opacity: 0.72, roughness: 0.9, metalness: 0.0, depthWrite: false });
    this.planetClouds = new THREE.Mesh(new THREE.SphereGeometry(56.75, 36, 26), cloudMat);
    this.planetClouds.position.copy(this.planet.position);
    this.group.add(this.planetClouds);

    const atmoHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeAtmosphereHaloTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    }));
    atmoHalo.position.copy(this.planet.position);
    atmoHalo.scale.set(174, 174, 1);
    this.group.add(atmoHalo);

    const ringMat = new THREE.MeshBasicMaterial({ map: makeRingTexture(), side: THREE.DoubleSide, transparent: true, opacity: 0.88, depthWrite: false });
    new THREE.TextureLoader().load('assets/sky/planet_rings_1024.webp?v=54', tex => {
      tex.colorSpace = THREE.SRGBColorSpace;
      ringMat.map = tex;
      ringMat.needsUpdate = true;
    }, undefined, () => {});
    this.planetRing = new THREE.Mesh(new THREE.RingGeometry(66, 102, 64), ringMat);
    this.planetRing.position.copy(this.planet.position);
    this.planetRing.rotation.set(1.28, 0.22, -0.32);
    this.group.add(this.planetRing);

    // v49: secondary distant ringed gas giant on the NE horizon for Space 3P/1P forward vista
    const farPlanet = new THREE.Mesh(new THREE.SphereGeometry(42, 32, 22), planetMat);
    farPlanet.position.set(105, 16, -145);
    this.group.add(farPlanet);
    const farHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeAtmosphereHaloTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.72,
    }));
    farHalo.position.copy(farPlanet.position);
    farHalo.scale.set(124, 124, 1);
    this.group.add(farHalo);
    const farRing = new THREE.Mesh(new THREE.RingGeometry(50, 78, 64), ringMat);
    farRing.position.copy(farPlanet.position);
    farRing.rotation.set(1.24, -0.28, 0.34);
    this.group.add(farRing);

    // v51: removed flat GridHelper plane so zero grid lines ever cross the sunlit planet

    // 26 sculpted rocky asteroids floating in the skirmish belt
    const astMat = new THREE.MeshStandardMaterial({ color: 0x565d68, roughness: 0.92, metalness: 0.14 });
    const crystalMat = new THREE.MeshStandardMaterial({ color: 0x35d6ff, emissive: 0x1990d0, emissiveIntensity: 0.75, roughness: 0.25, metalness: 0.3 });
    for (let i = 0; i < 26; i++) {
      const ang = (i / 26) * Math.PI * 2 + (rand() - 0.5) * 0.35;
      const dist = 16 + rand() * 58;
      const r = 1.6 + rand() * 3.4;
      const ast = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), astMat);
      ast.scale.set(0.85 + rand() * 0.5, 0.7 + rand() * 0.45, 0.85 + rand() * 0.5);
      ast.position.set(Math.cos(ang) * dist, (rand() - 0.35) * 18 + 6, Math.sin(ang) * dist);
      ast.rotation.set(rand() * 6, rand() * 6, rand() * 6);
      // Optional glowing mineral vein on every 3rd asteroid
      if (i % 3 === 0) {
        const vein = new THREE.Mesh(new THREE.OctahedronGeometry(r * 0.42, 0), crystalMat);
        vein.position.set(r * 0.55, r * 0.25, 0);
        ast.add(vein);
      }
      this.group.add(ast);
      this.asteroids.push({ mesh: ast, r, rx: (rand() - 0.5) * 0.18, ry: (rand() - 0.5) * 0.24 });
    }

    loadSpaceGLB('assets/space/space_asteroid_ore.glb?v=55').then(src => {
      if (!src) return;
      for (let i = 0; i < this.asteroids.length; i++) {
        const a = this.asteroids[i];
        const m = src.clone(true);
        tintFactionGlow(m, i % 3 === 0 ? 0x38d9ff : 0xffb838);
        m.position.copy(a.mesh.position);
        m.rotation.copy(a.mesh.rotation);
        m.scale.setScalar(a.r * 0.65);
        this.group.remove(a.mesh);
        this.group.add(m);
        a.mesh = m;
      }
    });

    sc.add(this.group);
    // v61 P3: hide ground build panel in space and show objective line at top
    const sb = document.getElementById('sidebar');
    if (sb) sb.style.display = 'none';
    let obj = document.getElementById('spaceObjective');
    if (!obj) {
      obj = document.createElement('div');
      obj.id = 'spaceObjective';
      obj.style.cssText = 'position:fixed;top:90px;left:50%;transform:translateX(-50%);z-index:120;padding:5px 16px;background:rgba(8,16,30,0.82);border:1px solid rgba(56,217,255,0.55);border-radius:6px;color:#dff6ff;font:600 13px/1.3 Rajdhani,sans-serif;letter-spacing:0.08em;text-transform:uppercase;pointer-events:none;box-shadow:0 2px 12px rgba(0,0,0,0.45)';
      document.body.appendChild(obj);
    }
    obj.textContent = 'Destroy the enemy station';
    obj.style.display = '';
  }

  // Convert spawned bases & starting units into Orbital Stations & Starfighter/Corvette squadrons
  convertEntitiesToSpace() {
    const g = this.game;
    const bases = [];
    for (const e of g.entities) {
      if (e.dead) continue;
      const raceKey = (g.slots[e.team] && g.slots[e.team].race) || 'BlueAvian';
      if (e.isBuilding && e.type === 'cy') {
        g.scene.remove(e.mesh);
        const st = makeOrbitalStationMesh(e.team, raceKey);
        st.position.set(e.pos.x, 8, e.pos.z);
        g.scene.add(st);
        e.mesh = st;
        e.pos = st.position;
        e.def = { ...e.def, name: 'Orbital Command Station', r: 6.2 };
        e.r = 6.2;
        this.stations.push(st);
        bases.push({ team: e.team, x: e.pos.x, z: e.pos.z });
      } else if (!e.isBuilding) {
        this.upgradeUnitToShip(e, e.type === 'tank' ? 'corvette' : 'starfighter', raceKey);
      }
    }
    // v49: fan starting ships into clean open space (22-32m clear of their Orbital Station) so 3P chase cam never clips station hull
    const perTeam = {};
    for (const e of g.entities) {
      if (e.dead || !e.isSpaceShip) continue;
      const b = bases.find(x => x.team === e.team);
      if (!b) continue;
      const dist = Math.hypot(e.pos.x - b.x, e.pos.z - b.z);
      if (dist < 20) {
        const idx = (perTeam[e.team] = (perTeam[e.team] || 0) + 1);
        const dx = -Math.sign(b.x || 1), dz = -Math.sign(b.z || 1);
        const spread = (idx - 2.5) * 4.5;
        e.pos.set(b.x + dx * (22 + (idx % 2) * 5) - dz * spread, 7 + (idx % 3) * 2.5, b.z + dz * (22 + (idx % 2) * 5) + dx * spread);
        e.baseAlt = e.pos.y;
      }
    }
    // Spawn an extra contested squadron near the orbital center so Space Skirmish has immediate live dogfights!
    for (const b of bases) {
      const dx = -Math.sign(b.x || 1), dz = -Math.sign(b.z || 1);
      const raceKey = (g.slots[b.team] && g.slots[b.team].race) || 'BlueAvian';
      for (let i = 0; i < 3; i++) {
        const u = g.createUnit(b.team, i === 0 ? 'tank' : 'rifle', b.x + dx * (22 + i * 5), b.z + dz * (18 + i * 4));
        if (u) {
          this.upgradeUnitToShip(u, i === 0 ? 'corvette' : 'starfighter', raceKey);
          u.pos.y = 7 + (i % 3) * 3.2;
          // Send vanguard toward center for immediate live space combat
          u.moveTo = new THREE.Vector3(dx * 8 + (i - 1) * 9, u.pos.y, dz * 8 + (i - 1) * 7);
          u.amove = true;
        }
      }
    }
  }

  upgradeUnitToShip(e, kind, raceKey) {
    const g = this.game;
    if (!e || e.isSpaceShip) return;
    g.scene.remove(e.mesh);
    const mesh = makeShipMesh(kind, e.team, raceKey);
    const alt = 5 + ((e.id * 3.7) % 10);
    mesh.position.set(e.pos.x, alt, e.pos.z);
    g.scene.add(mesh);
    e.mesh = mesh;
    e.pos = mesh.position;
    e.isSpaceShip = true;
    e.shipKind = kind;
    e.baseAlt = alt;
    e.def = {
      ...e.def,
      name: kind === 'corvette' ? 'Orbital Corvette' : 'Starfighter',
      fly: true,
      air: 1,
      speed: kind === 'corvette' ? 11.5 : 16.5,
      range: kind === 'corvette' ? 28 : 22,
      dmg: kind === 'corvette' ? 32 : 18,
      rate: kind === 'corvette' ? 0.85 : 0.42,
      weapon: kind === 'corvette' ? 'shell' : 'bullet',
      muzzle: 0,
    };
    e.r = kind === 'corvette' ? 2.1 : 1.35;
  }

  update(dt) {
    this._t += dt;
    for (const a of this.asteroids) {
      a.mesh.rotation.x += a.rx * dt;
      a.mesh.rotation.y += a.ry * dt;
    }
    for (const st of this.stations) {
      if (st.userData.habRing) {
        if (st.userData.habRingAxis === 'y') st.userData.habRing.rotation.y += dt * 0.18;
        else st.userData.habRing.rotation.z += dt * 0.14;
      }
      if (st.userData.beacons) {
        const pulse = 0.55 + 0.45 * Math.sin(this._t * 4.2);
        for (const b of st.userData.beacons) { b.scale.setScalar(0.85 + pulse * 0.45); b.material.opacity = 0.45 + pulse * 0.55; }
      }
    }
    for (const e of this.game.entities) {
      if (!e.dead && e.isSpaceShip && e.mesh && e.mesh.userData.plumes) {
        const p = 0.85 + 0.25 * Math.sin(this._t * 22 + e.id * 1.7);
        for (const pl of e.mesh.userData.plumes) pl.scale.set(1, p, 1);
      }
    }
    if (this.planet) this.planet.rotation.y += dt * 0.015;
    if (this.planetClouds) this.planetClouds.rotation.y += dt * 0.026;

    // Gentle orbital bob + banking for AI/non-possessed ships
    const g = this.game;
    const enemyShips = [];
    const playerTargets = [];
    for (const e of g.entities) {
      if (e.dead) continue;
      if (e.isSpaceShip && !e.dcControlled) {
        const targetAlt = (e.baseAlt || 8) + Math.sin(this._t * 1.4 + e.id) * 1.25;
        e.pos.y += (targetAlt - e.pos.y) * Math.min(1, dt * 3);
        e.mesh.rotation.z = Math.sin(this._t * 1.1 + e.id * 0.7) * 0.18;
        e.mesh.rotation.x = 0;
      }
      if (!e.isBuilding && e.team !== g.me) enemyShips.push(e);
      if (e.team === g.me) playerTargets.push(e);
    }
    // v61 P3: when the enemy has 3 ships or fewer, they turn aggressive and hunt the player
    if (enemyShips.length > 0 && enemyShips.length <= 3 && playerTargets.length > 0) {
      for (const es of enemyShips) {
        if (es.target && !es.target.dead) continue;
        let best = playerTargets[0], bd = Infinity;
        for (const pt of playerTargets) {
          const d = Math.hypot(pt.pos.x - es.pos.x, pt.pos.z - es.pos.z);
          if (d < bd) { bd = d; best = pt; }
        }
        es.target = best;
        es.chase = true;
        es.attackMove = true;
      }
    }
  }
}

// Orbital Space Skirmish Arena & Starfighter/Corvette 3D Squadron Engine (v45).
// Uses the exact same real-time Game entity/combat simulation as Ground mode:
// Aerial RTS, 3rd-Person Chase, and 1st-Person Cockpit all share one live battlefield.
import { THREE } from './T.js';
import { RACES } from './races.js';

const TEAM_COLORS = [0x38d9ff, 0xff5a45, 0x52e06b, 0xffc845];

function makeSpaceBackdropTexture() {
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 512;
  const ctx = cv.getContext('2d');
  // Deep void gradient
  const bg = ctx.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, '#030611');
  bg.addColorStop(0.45, '#071126');
  bg.addColorStop(0.6, '#0b1429');
  bg.addColorStop(1, '#02040a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 512);

  // Soft nebula clouds (cyan, violet, amber rim)
  const clouds = [
    [260, 210, 230, 'rgba(34, 140, 220, 0.24)'],
    [710, 190, 260, 'rgba(130, 58, 210, 0.22)'],
    [520, 280, 290, 'rgba(20, 180, 190, 0.14)'],
    [820, 310, 190, 'rgba(235, 118, 52, 0.16)'],
    [180, 310, 180, 'rgba(70, 95, 230, 0.16)'],
  ];
  for (const [x, y, r, col] of clouds) {
    const g = ctx.createRadialGradient(x, y, r * 0.08, x, y, r);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Crisp starfield dots
  let seed = 13379;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 1400; i++) {
    const x = rand() * 1024, y = rand() * 512;
    const sz = rand() < 0.85 ? 1 : (rand() < 0.9 ? 1.8 : 2.6);
    const tint = rand();
    ctx.fillStyle = tint < 0.65 ? '#e8f3ff' : tint < 0.82 ? '#9cd8ff' : tint < 0.94 ? '#ffdca8' : '#ffb8d4';
    ctx.globalAlpha = 0.35 + rand() * 0.65;
    ctx.fillRect(x, y, sz, sz);
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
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

    // Thruster nozzle + glow
    const thr = new THREE.Mesh(new THREE.CylinderGeometry(isCorvette ? 0.24 : 0.15, isCorvette ? 0.2 : 0.12, 0.55, 8), glowMat);
    thr.rotation.x = Math.PI / 2;
    thr.position.set(s * (isCorvette ? 0.42 : 0.28), 0, isCorvette ? -1.65 : -1.25);
    g.add(thr);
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

  g.userData.ring = ring;
  g.userData.habRing = habRing;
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
    // Deep-space background & remove daytime ground fog/terrain
    sc.background = makeSpaceBackdropTexture();
    sc.fog = new THREE.FogExp2(0x040814, 0.0022);
    if (g.terrain && g.terrain.mesh) g.terrain.mesh.visible = false;
    if (g.terrain && g.terrain.water) g.terrain.water.visible = false;
    if (g.terrain && g.terrain.props) g.terrain.props.visible = false;
    if (g.pgrid && g.pgrid.mesh) g.pgrid.mesh.visible = false;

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
    this.starPoints = new THREE.Points(starGeo, new THREE.PointsMaterial({ size: 1.45, vertexColors: true, transparent: true, opacity: 0.92 }));
    this.group.add(this.starPoints);

    // Distant ringed gas giant planet for epic orbital scale
    const planetMat = new THREE.MeshStandardMaterial({ color: 0x2a548a, roughness: 0.75, metalness: 0.1, emissive: 0x0b1c36, emissiveIntensity: 0.5 });
    this.planet = new THREE.Mesh(new THREE.SphereGeometry(52, 28, 20), planetMat);
    this.planet.position.set(-145, -35, -210);
    this.group.add(this.planet);

    const ringMat = new THREE.MeshBasicMaterial({ color: 0x7cb8e8, side: THREE.DoubleSide, transparent: true, opacity: 0.32 });
    this.planetRing = new THREE.Mesh(new THREE.RingGeometry(66, 98, 48), ringMat);
    this.planetRing.position.copy(this.planet.position);
    this.planetRing.rotation.set(1.18, 0.25, 0.35);
    this.group.add(this.planetRing);

    // Subtle tactical orbital grid plane at y = 0 for Aerial RTS depth reference
    const grid = new THREE.GridHelper(180, 24, 0x1e4d7a, 0x0d243b);
    grid.position.y = -0.5;
    if (grid.material) { grid.material.transparent = true; grid.material.opacity = 0.28; }
    this.group.add(grid);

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

    sc.add(this.group);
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
      if (st.userData.habRing) st.userData.habRing.rotation.z += dt * 0.14;
    }
    if (this.planet) this.planet.rotation.y += dt * 0.015;

    // Gentle orbital bob + banking for AI/non-possessed ships
    for (const e of this.game.entities) {
      if (e.dead || !e.isSpaceShip || e.dcControlled) continue;
      const targetAlt = (e.baseAlt || 8) + Math.sin(this._t * 1.4 + e.id) * 1.25;
      e.pos.y += (targetAlt - e.pos.y) * Math.min(1, dt * 3);
      e.mesh.rotation.z = Math.sin(this._t * 1.1 + e.id * 0.7) * 0.18;
      e.mesh.rotation.x = 0;
    }
  }
}

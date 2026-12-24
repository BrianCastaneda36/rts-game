// Starfall v46 — Rust Rapier3D WASM Physics Destruction & C4 Demolition Engine.
// Lazy-loads vendored @dimforge/rapier3d-compat (inlined WASM) so frame-1 never stalls,
// swaps demolished structures to pre-fractured *_ruin.glb footprints + *_chunks.glb rigid bodies,
// and drives Motion Designer's SFDemolitionVFX choreography via sf:* CustomEvents.
import { THREE } from './T.js';
import { heightAt } from './terrain.js';
import { audio } from './audio.js';

function emit(name, detail) {
  try { window.dispatchEvent(new CustomEvent(name, { detail })); } catch (e) {}
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

const DEFAULT_CFG = {
  linear_damping: 0.35,
  angular_damping: 0.45,
  restitution: 0.18,
  friction: 0.78,
  blast_falloff_radius: 6.5,
  rubble_sleep_after_sec: 15.0,
  rubble_sink_duration_sec: 2.0,
  max_active_chunks_global: 64,
};

const TEAM_CHUNK_COLORS = [0x4c688a, 0x8a4e42, 0x3b7a78, 0x8a7942];
const MAT_COLORS = { crystal: 0x5ab8d6, stone: 0x7b776e, metal: 0x676f78 };

export class PhysicsDestruction {
  constructor(game) {
    this.game = game;
    this.engine = 'loading'; // 'rapier3d-wasm' | 'fallback-rb' | 'loading'
    this.RAPIER = null;
    this.world = null;
    this.groundCollider = null;
    this.cfg = { ...DEFAULT_CFG };
    this.manifest = null;
    this.byDefKey = new Map(); // game_def_key -> manifest building entry
    this.glbCache = new Map(); // url -> Promise<THREE.Group | null>
    this._loaderPromise = null;

    this.chunks = [];   // active dynamic rigid-body chunks
    this.ruins = [];    // placed *_ruin.glb rubble footprints
    this.charges = [];  // armed C4 charges
    this._nextChargeId = 1;
    this.totalCollapses = 0;
    this._impactThrottle = 0;
    this._accum = 0;

    // Motion Designer's pooled demolition VFX (js/demolition-vfx.js -> window.SFDemolitionVFX)
    this.vfx = null;
    this._ensureVFX();

    // Start async Rapier3D WASM + manifest init without blocking frame-1
    this._readyPromise = this._initAsync();
    this._exposeHook();
  }

  _ensureVFX() {
    if (this.vfx || this.game.isSpaceMode) return this.vfx;
    const API = typeof window !== 'undefined' && window.SFDemolitionVFX;
    if (API && typeof API.create === 'function') {
      try {
        this.vfx = API.create({
          THREE,
          scene: this.game.scene,
          camera: this.game.camera,
          groundY: 0,
        });
      } catch (e) {
        console.warn('[v46-destruction] SFDemolitionVFX init failed:', e);
      }
    }
    return this.vfx;
  }

  async _initAsync() {
    // 1. Load destruction manifest in parallel with Rapier3D WASM
    const manifestTask = fetch('./assets/destruction/destruction_manifest.json')
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (!data) return;
        this.manifest = data;
        if (data.rapier3d_defaults) this.cfg = { ...DEFAULT_CFG, ...data.rapier3d_defaults };
        for (const [key, entry] of Object.entries(data.buildings || {})) {
          const defKey = entry.game_def_key || key;
          this.byDefKey.set(defKey, { key, ...entry });
          this.byDefKey.set(key, { key, ...entry });
        }
      })
      .catch(e => console.warn('[v46-destruction] manifest fetch failed:', e && e.message));

    const rapierTask = import('./vendor/rapier3d-compat.mjs')
      .then(async mod => {
        const R = mod.default || mod;
        await R.init();
        this.RAPIER = R;
        this.world = new R.World({ x: 0, y: -15.5, z: 0 });
        this.world.timestep = 1 / 60;
        const groundDesc = R.ColliderDesc.cuboid(320, 1.0, 320)
          .setTranslation(0, -1.0, 0)
          .setRestitution(0.15)
          .setFriction(0.85);
        this.groundCollider = this.world.createCollider(groundDesc);
        this.engine = 'rapier3d-wasm';
      })
      .catch(err => {
        console.warn('[v46-destruction] Rapier3D WASM unavailable, using deterministic fallback solver:', err && err.message);
        this.engine = 'fallback-rb';
      });

    await Promise.all([manifestTask, rapierTask]);

    // Pre-warm C4 charge and hero destruction GLBs lazily in background
    if (!this.game.isSpaceMode) {
      this._prewarmAssets();
    }
    return this.engine;
  }

  _getGLTFLoader() {
    if (!this._loaderPromise) {
      this._loaderPromise = import('three/addons/loaders/GLTFLoader.js')
        .then(({ GLTFLoader }) => new GLTFLoader())
        .catch(e => {
          console.warn('[v46-destruction] GLTFLoader unavailable:', e && e.message);
          return null;
        });
    }
    return this._loaderPromise;
  }

  _loadGLB(filename) {
    if (!filename) return Promise.resolve(null);
    const url = './assets/destruction/' + filename;
    if (this.glbCache.has(url)) return this.glbCache.get(url);
    const p = this._getGLTFLoader().then(loader => {
      if (!loader) return null;
      return new Promise(resolve => {
        loader.load(
          url,
          gltf => {
            const scene = gltf.scene || (gltf.scenes && gltf.scenes[0]) || null;
            if (scene) {
              scene.traverse(o => {
                if (o.isMesh) {
                  o.castShadow = true;
                  o.receiveShadow = true;
                }
              });
            }
            resolve(scene);
          },
          undefined,
          () => resolve(null)
        );
      });
    });
    this.glbCache.set(url, p);
    return p;
  }

  _prewarmAssets() {
    const files = ['c4_charge.glb'];
    for (const entry of new Set(this.byDefKey.values())) {
      if (entry.ruin_glb) files.push(entry.ruin_glb);
      if (entry.chunks_glb) files.push(entry.chunks_glb);
    }
    // Stagger background preloads so startup frames stay silky smooth
    let i = 0;
    const next = () => {
      if (i >= files.length) return;
      this._loadGLB(files[i++]).finally(() => setTimeout(next, 120));
    };
    setTimeout(next, 350);
  }

  // ---------- C4 Satchel Charge Gameplay ----------
  findNearestDestructibleBuilding(pos, maxRange = 10.0, allowFriendly = false) {
    const g = this.game;
    let best = null, bestEdge = maxRange;
    for (const e of g.entities) {
      if (e.dead || !e.isBuilding) continue;
      if (!allowFriendly && e.team === g.me) continue;
      const d = Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z) - (e.r || 2.5);
      if (d < bestEdge) { bestEdge = d; best = e; }
    }
    // If no enemy building in range and allowFriendly wasn't set, allow any non-CY building only if explicitly requested
    return best;
  }

  hasArmedChargeOn(buildingId) {
    return this.charges.some(c => !c.detonated && c.building && c.building.id === buildingId);
  }

  plantC4(unit, building, opts = {}) {
    if (!building || building.dead || !building.isBuilding) return null;
    if (this.hasArmedChargeOn(building.id)) {
      return this.charges.find(c => !c.detonated && c.building.id === building.id) || null;
    }

    this._ensureVFX();
    const countdown = opts.countdown != null ? opts.countdown : 3.0;
    const id = 'c4_' + (this._nextChargeId++);

    // Compute exterior wall mount point facing the sapper
    const bx = building.pos.x, bz = building.pos.z;
    let dx = unit ? (unit.pos.x - bx) : 1;
    let dz = unit ? (unit.pos.z - bz) : 1;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    const wallR = Math.max(1.2, (building.r || 2.5) * 0.78);
    const px = bx + dx * wallR;
    const pz = bz + dz * wallR;
    const gy = heightAt(px, pz);
    const py = gy + 1.35;

    const group = new THREE.Group();
    group.position.set(px, py, pz);
    group.rotation.y = Math.atan2(dx, dz);
    this.game.scene.add(group);

    const charge = {
      id,
      team: unit ? unit.team : this.game.me,
      unit,
      building,
      pos: new THREE.Vector3(px, py, pz),
      mesh: group,
      ledMat: null,
      seconds: countdown,
      remaining: countdown,
      lastWholeSec: Math.ceil(countdown),
      blinkPhase: 0,
      detonated: false,
    };

    // Build sleek immediate procedural C4 placeholder, replaced seamlessly if c4_charge.glb is ready
    const fallbackGroup = this._makeProceduralC4();
    group.add(fallbackGroup);
    charge.ledMat = fallbackGroup.userData.ledMat || null;

    this._loadGLB('c4_charge.glb').then(tpl => {
      if (!tpl || charge.detonated) return;
      group.remove(fallbackGroup);
      const clone = tpl.clone(true);
      clone.scale.setScalar(1.45);
      // Orient C4 flat against the building wall
      clone.rotation.x = Math.PI * 0.5;
      let ledMat = null;
      clone.traverse(o => {
        if (o.isMesh) {
          o.material = o.material.clone();
          if (o.name === 'c4_led' || /led/i.test(o.name)) {
            o.material.emissive = new THREE.Color(0xff2a1a);
            o.material.emissiveIntensity = 4.0;
            ledMat = o.material;
          }
        }
      });
      group.add(clone);
      if (ledMat) charge.ledMat = ledMat;
    });

    this.charges.push(charge);

    if (this.vfx) this.vfx.groundY = gy;
    const payload = {
      position: { x: px, y: py, z: pz },
      seconds: countdown,
      remaining: countdown,
      chargeId: id,
      target: building.id,
      buildingType: building.type,
    };
    emit('sf:charge-armed', payload);
    emit('sf:c4-planted', payload);

    try { audio.play('click', charge.pos, { gain: 0.7, rate: 1.4 }); } catch (e) {}
    return charge;
  }

  _makeProceduralC4() {
    const g = new THREE.Group();
    const pack = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.32, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x3a4035, roughness: 0.65, metalness: 0.25 })
    );
    const strap = new THREE.Mesh(
      new THREE.BoxGeometry(0.58, 0.08, 0.24),
      new THREE.MeshStandardMaterial({ color: 0xd88a1e, roughness: 0.5, metalness: 0.3 })
    );
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xff3b20,
      emissive: 0xff2200,
      emissiveIntensity: 4.5,
      roughness: 0.2,
    });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), ledMat);
    led.position.set(0.14, 0.06, 0.13);
    g.add(pack, strap, led);
    g.userData.ledMat = ledMat;
    return g;
  }

  detonateCharge(charge) {
    if (!charge || charge.detonated) return false;
    charge.detonated = true;
    if (charge.mesh && charge.mesh.parent) charge.mesh.parent.remove(charge.mesh);

    const b = charge.building;
    const pos = charge.pos.clone();
    const gy = heightAt(pos.x, pos.z);
    const blastRadius = b && !b.dead ? clamp((b.r || 3) * 2.15, 5.5, 7.8) : 6.8;

    if (this.vfx) this.vfx.groundY = gy;

    // Emit detonation VFX events (fireball, shockwave, sparks, embers, dust, camera shake)
    const detPayload = {
      position: { x: pos.x, y: gy + 1.1, z: pos.z },
      radius: blastRadius,
      strength: 1.08,
      structureId: b ? b.id : null,
      chargeId: charge.id,
    };
    emit('sf:blast-detonate', detPayload);
    emit('sf:c4-detonated', detPayload);

    // Splash damage to nearby units/structures within blast radius
    const g = this.game;
    for (const e of g.entities) {
      if (e.dead || e === b) continue;
      const dist = Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z);
      if (dist < blastRadius * 0.85) {
        const falloff = 1 - dist / (blastRadius * 0.85);
        const dmg = Math.round((e.isBuilding ? 240 : 120) * falloff * falloff);
        if (dmg > 4) {
          e.hp -= dmg;
          if (g.showDmg) g.pushDmg(e, dmg);
          if (e.hp <= 0) g.kill(e, charge.team);
        }
      }
    }

    // Demolish the target structure with full Rapier3D physics collapse
    if (b && !b.dead) {
      b._lastBlastPos = pos;
      b._lastBlastOpts = { strength: 1.4, radius: blastRadius, chargeId: charge.id, skipBlastEvent: true };
      b.hp = 0;
      g.kill(b, charge.team);
    }

    return true;
  }

  detonateAll() {
    let count = 0;
    for (const c of [...this.charges]) {
      if (!c.detonated && this.detonateCharge(c)) count++;
    }
    this.charges = this.charges.filter(c => !c.detonated);
    return count;
  }

  // ---------- Building Collapse -> Ruin GLB + Rapier3D Chunks ----------
  collapseBuilding(building, blastOrigin = null, opts = {}) {
    if (!building || building._collapsed) return false;
    building._collapsed = true;
    this.totalCollapses++;
    this._ensureVFX();

    const g = this.game;
    const bx = building.pos.x;
    const bz = building.pos.z;
    const by = heightAt(bx, bz);
    const yaw = building.yaw || 0;
    const radius = opts.radius || Math.max(7.0, (building.r || 2.8) * 2.6);
    const strength = opts.strength || 1.15;
    const origin = blastOrigin
      ? new THREE.Vector3(blastOrigin.x, blastOrigin.y || (by + 1.0), blastOrigin.z)
      : new THREE.Vector3(bx, by + 1.0, bz);

    // Cancel any other armed C4 charges still attached to this building
    for (const c of this.charges) {
      if (!c.detonated && c.building === building) {
        c.detonated = true;
        if (c.mesh && c.mesh.parent) c.mesh.parent.remove(c.mesh);
        emit('sf:charge-defused', { chargeId: c.id });
      }
    }

    // Hide & remove intact building mesh immediately so ruin + flying chunks take over cleanly
    if (building.mesh) {
      building.mesh.visible = false;
      if (building.mesh.parent) building.mesh.parent.remove(building.mesh);
    }

    const entry = this.byDefKey.get(building.type) || null;
    const materialType = entry ? entry.material_type : 'metal';

    if (this.vfx) this.vfx.groundY = by;

    if (!opts.skipBlastEvent) {
      emit('sf:blast-detonate', {
        position: { x: bx, y: by + 1.2, z: bz },
        radius,
        strength,
        structureId: building.id,
        chargeId: opts.chargeId || null,
      });
    }

    const colPayload = {
      structureId: building.id,
      type: building.type,
      materialType,
      position: { x: bx, y: by, z: bz },
      radius: building.r || 3.0,
    };
    emit('sf:structure-collapsed', colPayload);
    emit('sf:building-collapsed', colPayload);

    // Spawn ruin footprint + dynamic fractured chunks
    if (entry) {
      const fpX = (entry.footprint_xz && entry.footprint_xz[0]) || 5.0;
      const targetScale = clamp(((building.r || 2.7) * 1.95) / fpX, 0.72, 1.55);

      this._loadGLB(entry.ruin_glb).then(ruinTpl => {
        if (ruinTpl) this._placeRuin(ruinTpl.clone(true), bx, by, bz, yaw, targetScale);
        else this._placeProceduralRuin(bx, by, bz, building.r || 2.7);
      });

      this._loadGLB(entry.chunks_glb).then(chunksTpl => {
        if (chunksTpl) {
          this._spawnGLBChunks(chunksTpl, entry, bx, by, bz, yaw, targetScale, origin, strength, materialType, building.team);
        } else {
          this._spawnProceduralChunks(bx, by, bz, building.r || 2.7, origin, strength, materialType, building.team);
        }
      });
    } else {
      this._placeProceduralRuin(bx, by, bz, building.r || 2.7);
      this._spawnProceduralChunks(bx, by, bz, building.r || 2.7, origin, strength, materialType, building.team);
    }

    return true;
  }

  _placeRuin(mesh, x, y, z, yaw, scale) {
    mesh.position.set(x, y + 0.02, z);
    mesh.rotation.y = yaw;
    mesh.scale.setScalar(scale);
    this.game.scene.add(mesh);
    this.ruins.push({ mesh, age: 0 });
    // Cap persistent ruins so long matches stay lean
    while (this.ruins.length > 24) {
      const old = this.ruins.shift();
      if (old.mesh && old.mesh.parent) old.mesh.parent.remove(old.mesh);
    }
  }

  _placeProceduralRuin(x, y, z, r) {
    const grp = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.92, r * 1.05, 0.22, 10),
      new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: 0.95, metalness: 0.1 })
    );
    base.position.y = 0.08;
    grp.add(base);
    const rubbleMat = new THREE.MeshStandardMaterial({ color: 0x4b4844, roughness: 0.9, metalness: 0.2 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const rr = r * (0.25 + (i % 3) * 0.2);
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.35 + (i % 3) * 0.18, 0), rubbleMat);
      m.position.set(Math.cos(a) * rr, 0.22 + (i % 2) * 0.15, Math.sin(a) * rr);
      m.scale.set(1.2, 0.6, 0.9);
      m.rotation.set(i * 0.4, a, i * 0.2);
      grp.add(m);
    }
    this._placeRuin(grp, x, y, z, 0, 1);
  }

  _spawnGLBChunks(chunksTpl, entry, bx, by, bz, yaw, scale, origin, strength, materialType, team) {
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const metaByName = new Map();
    for (const c of (entry.chunks || [])) metaByName.set(c.name, c);

    // Collect top-level chunk_XX nodes so each fractured chunk is 1 solid Rapier3D rigid body (14-15 chunks)
    const nodes = [];
    for (const ch of chunksTpl.children) {
      if (metaByName.has(ch.name) || /^chunk_/i.test(ch.name) || ch.isMesh || ch.children.length) {
        nodes.push(ch);
      }
    }
    if (!nodes.length) {
      this._spawnProceduralChunks(bx, by, bz, 2.8, origin, strength, materialType, team);
      return;
    }

    for (let i = 0; i < nodes.length; i++) {
      const src = nodes[i];
      const meta = metaByName.get(src.name) || (entry.chunks && entry.chunks[i]) || null;
      const com = meta && meta.com_offset ? meta.com_offset : [src.position.x, Math.max(0.5, src.position.y), src.position.z];
      const he = meta && meta.half_extents ? meta.half_extents : [0.55, 0.55, 0.55];

      const lx = com[0] * scale, ly = Math.max(0.45, com[1] * scale), lz = com[2] * scale;
      const wx = bx + lx * cosY - lz * sinY;
      const wz = bz + lx * sinY + lz * cosY;
      const wy = by + ly;

      const mesh = src.clone(true);
      mesh.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      mesh.scale.setScalar(scale);
      mesh.position.set(wx, wy, wz);
      mesh.rotation.y = yaw;
      this.game.scene.add(mesh);

      const hx = clamp(he[0] * scale * 0.72, 0.18, 1.4);
      const hy = clamp(he[1] * scale * 0.72, 0.18, 1.4);
      const hz = clamp(he[2] * scale * 0.72, 0.18, 1.4);

      this._registerDynamicChunk(mesh, wx, wy, wz, hx, hy, hz, origin, strength, materialType, team, meta ? meta.mass_weight : 0.07);
    }
  }

  _spawnProceduralChunks(bx, by, bz, r, origin, strength, materialType, team) {
    const col = TEAM_CHUNK_COLORS[team] || MAT_COLORS[materialType] || 0x676f78;
    const matA = new THREE.MeshStandardMaterial({ color: col, roughness: 0.72, metalness: 0.35 });
    const matB = new THREE.MeshStandardMaterial({ color: 0x3b3d40, roughness: 0.85, metalness: 0.25 });
    const count = 12;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const dist = r * (0.25 + Math.random() * 0.55);
      const wx = bx + Math.cos(a) * dist;
      const wz = bz + Math.sin(a) * dist;
      const wy = by + 0.6 + Math.random() * 2.4;
      const hx = 0.28 + Math.random() * 0.36;
      const hy = 0.22 + Math.random() * 0.34;
      const hz = 0.28 + Math.random() * 0.36;
      const geo = (i % 3 === 0)
        ? new THREE.DodecahedronGeometry((hx + hy + hz) * 0.45, 0)
        : new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2);
      const mesh = new THREE.Mesh(geo, i % 2 === 0 ? matA : matB);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.position.set(wx, wy, wz);
      this.game.scene.add(mesh);
      this._registerDynamicChunk(mesh, wx, wy, wz, hx, hy, hz, origin, strength, materialType, team, 0.08);
    }
  }

  _registerDynamicChunk(mesh, wx, wy, wz, hx, hy, hz, origin, strength, materialType, team, massWeight) {
    // Enforce global active chunk cap for locked 60 FPS
    const maxChunks = this.cfg.max_active_chunks_global || 64;
    while (this.chunks.length >= maxChunks) {
      this._removeChunk(this.chunks.shift());
    }

    // Radial blast vector + dramatic upward lift + spin
    let rx = wx - origin.x;
    let ry = (wy - origin.y) + 0.9;
    let rz = wz - origin.z;
    const dist = Math.hypot(rx, ry, rz) || 0.5;
    rx /= dist; ry /= dist; rz /= dist;

    const falloff = clamp(1 - dist / ((this.cfg.blast_falloff_radius || 6.5) * 1.9), 0.28, 1.0);
    const speed = (9.5 + Math.random() * 8.5) * falloff * strength;
    const vx = rx * speed + (Math.random() - 0.5) * 3.0;
    const vy = Math.max(4.5, ry * speed * 0.85 + 3.2 + Math.random() * 4.5);
    const vz = rz * speed + (Math.random() - 0.5) * 3.0;

    const ax = (Math.random() - 0.5) * 9.0;
    const ay = (Math.random() - 0.5) * 9.0;
    const az = (Math.random() - 0.5) * 9.0;

    let body = null;
    if (this.world && this.RAPIER) {
      const R = this.RAPIER;
      const bodyDesc = R.RigidBodyDesc.dynamic()
        .setTranslation(wx, wy, wz)
        .setLinearDamping(this.cfg.linear_damping)
        .setAngularDamping(this.cfg.angular_damping);
      body = this.world.createRigidBody(bodyDesc);

      const colDesc = R.ColliderDesc.cuboid(hx, hy, hz)
        .setRestitution(this.cfg.restitution)
        .setFriction(this.cfg.friction)
        .setDensity(Math.max(0.5, (massWeight || 0.07) * 18));
      this.world.createCollider(colDesc, body);

      body.setLinvel({ x: vx, y: vy, z: vz }, true);
      body.setAngvel({ x: ax, y: ay, z: az }, true);
    }

    this.chunks.push({
      mesh,
      body,
      hx, hy, hz,
      // Fallback velocity/angular velocity if Rapier wasn't active
      vel: new THREE.Vector3(vx, vy, vz),
      ang: new THREE.Vector3(ax, ay, az),
      age: 0,
      sleepAfter: this.cfg.rubble_sleep_after_sec || 15.0,
      sinkDur: this.cfg.rubble_sink_duration_sec || 2.0,
      impacts: 0,
      splashDealt: false,
      materialType,
      team,
    });
  }

  _removeChunk(c) {
    if (!c) return;
    if (c.mesh && c.mesh.parent) c.mesh.parent.remove(c.mesh);
    if (c.body && this.world) {
      try { this.world.removeRigidBody(c.body); } catch (e) {}
    }
    c.body = null;
  }

  _handleChunkImpact(c, px, gy, pz, impactSpeed) {
    c.impacts++;
    if (this._impactThrottle <= 0) {
      this._impactThrottle = 0.06;
      if (this.vfx) this.vfx.groundY = gy;
      emit('sf:debris-impact', {
        position: { x: px, y: gy + 0.05, z: pz },
        impulse: clamp(impactSpeed * 1.4, 2, 24),
        size: clamp((c.hx + c.hy + c.hz) * 0.5, 0.35, 1.5),
        materialType: c.materialType,
      });
    }

    // Falling debris deals splash damage to nearby units/structures once per high-energy impact
    if (!c.splashDealt && impactSpeed > 4.2) {
      c.splashDealt = true;
      const g = this.game;
      const dmg = Math.round(clamp(impactSpeed * 1.35, 6, 18));
      for (const e of g.entities) {
        if (e.dead) continue;
        const d = Math.hypot(e.pos.x - px, e.pos.z - pz);
        if (d < 2.6 + (e.r || 0.5)) {
          e.hp -= dmg;
          if (g.showDmg) g.pushDmg(e, dmg);
          if (e.hp <= 0) g.kill(e, -1);
        }
      }
    }
  }

  // ---------- Per-frame Update ----------
  update(dt) {
    if (!dt || dt <= 0) {
      if (this.vfx) this.vfx.update(0);
      return;
    }
    this._ensureVFX();
    this._impactThrottle = Math.max(0, this._impactThrottle - dt);

    // 1. Update armed C4 charges (blinking LED + countdown)
    for (const c of [...this.charges]) {
      if (c.detonated) continue;
      if (c.building && c.building.dead) {
        c.detonated = true;
        if (c.mesh && c.mesh.parent) c.mesh.parent.remove(c.mesh);
        emit('sf:charge-defused', { chargeId: c.id });
        continue;
      }
      c.remaining -= dt;
      const frac = clamp(c.remaining / Math.max(0.1, c.seconds), 0, 1);
      const blinkHz = 2.5 + (1 - frac) * 14.0;
      c.blinkPhase += dt * blinkHz * Math.PI * 2;
      if (c.ledMat) {
        const pulse = 0.5 + 0.5 * Math.sin(c.blinkPhase);
        c.ledMat.emissiveIntensity = 0.2 + pulse * 7.8;
      }
      const whole = Math.ceil(c.remaining);
      if (whole < c.lastWholeSec && whole > 0) {
        c.lastWholeSec = whole;
        emit('sf:c4-tick', {
          chargeId: c.id,
          remaining: c.remaining,
          seconds: c.seconds,
          position: { x: c.pos.x, y: c.pos.y, z: c.pos.z },
        });
      }
      if (c.remaining <= 0) {
        this.detonateCharge(c);
      }
    }
    if (this.charges.length) {
      this.charges = this.charges.filter(c => !c.detonated);
    }

    // 2. Step Rapier3D WASM world (or deterministic fallback)
    if (this.chunks.length) {
      if (this.world) {
        this._accum = Math.min(0.08, this._accum + dt);
        const stepDt = 1 / 60;
        let steps = 0;
        while (this._accum >= stepDt && steps < 3) {
          this.world.step();
          this._accum -= stepDt;
          steps++;
        }
      }

      const alive = [];
      for (const c of this.chunks) {
        c.age += dt;
        const sinkStart = c.sleepAfter;
        const removeAt = sinkStart + c.sinkDur;

        if (c.age >= removeAt) {
          this._removeChunk(c);
          continue;
        }

        if (c.age >= sinkStart) {
          // Graceful rubble sink after resting
          const k = (c.age - sinkStart) / c.sinkDur;
          c.mesh.position.y -= dt * 0.7;
          c.mesh.scale.multiplyScalar(Math.max(0.92, 1 - dt * 0.35 * k));
          alive.push(c);
          continue;
        }

        if (c.body && this.world) {
          const p = c.body.translation();
          const q = c.body.rotation();
          const v = c.body.linvel();
          const gy = heightAt(p.x, p.z);
          const floorY = gy + c.hy * 0.65;

          // Terrain-aware floor contact (handles uneven hills/valleys above/below y=0)
          if (p.y < floorY) {
            const impactSpeed = -v.y;
            c.body.setTranslation({ x: p.x, y: floorY, z: p.z }, true);
            if (impactSpeed > 1.8) {
              c.body.setLinvel({ x: v.x * 0.62, y: impactSpeed * this.cfg.restitution, z: v.z * 0.62 }, true);
              const av = c.body.angvel();
              c.body.setAngvel({ x: av.x * 0.68, y: av.y * 0.68, z: av.z * 0.68 }, true);
              if (impactSpeed > 2.4 && c.impacts < 3) this._handleChunkImpact(c, p.x, gy, p.z, impactSpeed);
            } else {
              c.body.setLinvel({ x: v.x * 0.5, y: 0, z: v.z * 0.5 }, true);
            }
          }

          const p2 = c.body.translation();
          c.mesh.position.set(p2.x, p2.y, p2.z);
          c.mesh.quaternion.set(q.x, q.y, q.z, q.w);
        } else {
          // Deterministic fallback solver (only if WASM failed)
          c.vel.y -= 15.5 * dt;
          c.mesh.position.addScaledVector(c.vel, dt);
          c.mesh.rotation.x += c.ang.x * dt;
          c.mesh.rotation.y += c.ang.y * dt;
          c.mesh.rotation.z += c.ang.z * dt;
          const gy = heightAt(c.mesh.position.x, c.mesh.position.z);
          const floorY = gy + c.hy * 0.65;
          if (c.mesh.position.y < floorY) {
            const impactSpeed = -c.vel.y;
            c.mesh.position.y = floorY;
            if (impactSpeed > 2.2) {
              c.vel.y = impactSpeed * this.cfg.restitution;
              c.vel.x *= 0.65; c.vel.z *= 0.65;
              c.ang.multiplyScalar(0.65);
              if (c.impacts < 3) this._handleChunkImpact(c, c.mesh.position.x, gy, c.mesh.position.z, impactSpeed);
            } else {
              c.vel.set(c.vel.x * 0.5, 0, c.vel.z * 0.5);
              c.ang.multiplyScalar(0.5);
            }
          }
        }
        alive.push(c);
      }
      this.chunks = alive;
    }

    // 3. Step Motion Designer's pooled Demolition VFX
    if (this.vfx) {
      this.vfx.update(dt);
    }
  }

  _exposeHook() {
    const self = this;
    window.__SF_DEMO = {
      getEngine: () => self.engine,
      ready: () => self._readyPromise,
      getState: () => ({
        engine: self.engine,
        rapierLoaded: !!(self.RAPIER && self.world),
        rapierVersion: self.RAPIER && self.RAPIER.version ? self.RAPIER.version() : null,
        activeChunks: self.chunks.length,
        activeRuins: self.ruins.length,
        armedCharges: self.charges.filter(c => !c.detonated).length,
        totalCollapses: self.totalCollapses,
        vfxActive: !!self.vfx,
        manifestBuildings: [...new Set([...self.byDefKey.values()].map(v => v.game_def_key))],
      }),
      getArmedCharges: () => self.charges.filter(c => !c.detonated).map(c => ({
        id: c.id,
        buildingId: c.building ? c.building.id : null,
        buildingType: c.building ? c.building.type : null,
        remaining: +c.remaining.toFixed(2),
      })),
      spawnDemolitionNearEnemy: (btype = 'refinery') => {
        const g = self.game;
        const enemyTeam = g.slots.length > 1 ? (g.me === 0 ? 1 : 0) : 1;
        // Find existing enemy building of requested type, or spawn one cleanly in open ground near enemy base
        let b = g.entities.find(e => !e.dead && e.isBuilding && e.team === enemyTeam && e.type === btype);
        if (!b) {
          const ref = g.entities.find(e => !e.dead && e.isBuilding && e.team === enemyTeam) || g.entities.find(e => !e.dead && e.isBuilding);
          const bx = ref ? ref.pos.x + (ref.pos.x > 0 ? -12 : 12) : 0;
          const bz = ref ? ref.pos.z + (ref.pos.z > 0 ? -10 : 10) : 0;
          b = g.createBuilding(enemyTeam, btype, bx, bz, false);
        }
        const ux = b.pos.x + (b.r || 3) + 2.4;
        const uz = b.pos.z + (b.r || 3) + 1.8;
        const u = g.createUnit(g.me, 'demolition', ux, uz);
        // Face the building
        u.mesh.rotation.y = Math.atan2(b.pos.x - ux, b.pos.z - uz);
        g.setSel([u], false);
        g.camTarget.set(b.pos.x, heightAt(b.pos.x, b.pos.z), b.pos.z);
        return {
          unit: { id: u.id, type: u.type, x: u.pos.x, z: u.pos.z },
          building: { id: b.id, type: b.type, x: b.pos.x, z: b.pos.z, hp: b.hp },
        };
      },
      plantC4OnNearest: (opts = {}) => {
        const g = self.game;
        const u = (g.dc && g.dc.active && g.dc.unit && !g.dc.unit.dead)
          ? g.dc.unit
          : ([...g.selected].find(e => !e.dead && !e.isBuilding) || g.entities.find(e => !e.dead && e.team === g.me && e.type === 'demolition'));
        if (!u) return null;
        const b = self.findNearestDestructibleBuilding(u.pos, opts.maxRange || 14.0, !!opts.allowFriendly);
        if (!b) return null;
        const c = self.plantC4(u, b, opts);
        return c ? { chargeId: c.id, buildingId: b.id, buildingType: b.type, countdown: c.seconds } : null;
      },
      detonateNow: () => self.detonateAll(),
      collapseBuilding: (target, opts = {}) => {
        const g = self.game;
        let b = null;
        if (target && target.isBuilding) b = target;
        else if (typeof target === 'number') b = g.entities.find(e => !e.dead && e.isBuilding && e.id === target);
        else if (typeof target === 'string') b = g.entities.find(e => !e.dead && e.isBuilding && e.type === target);
        else b = g.entities.find(e => !e.dead && e.isBuilding && e.team !== g.me);
        if (!b) return false;
        b._lastBlastOpts = opts;
        b.hp = 0;
        g.kill(b, g.me);
        return { id: b.id, type: b.type, engine: self.engine };
      },
    };
  }
}

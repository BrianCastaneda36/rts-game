// Starfall v45 — Unified Real-Time 3-View Direct Control Engine (Ground & Orbital Space).
// Seamless Aerial RTS <-> 3rd-Person Chase <-> 1st-Person Visor / Cockpit on one live simulation.
import { THREE, canCompileAsync } from './T.js';
import { TEAM_COLORS } from './defs.js';
import { GLB, glbMesh } from './glb.js';
import { heightAt } from './terrain.js';
import { RACES } from './races.js';
import { audio } from './audio.js';

const KIT_MAP = { BlueAvian: 'avian', Reptilian: 'reptilian', Nordic: 'nordic', Mantis: 'mantis' };

function emit(name, detail) {
  try { window.dispatchEvent(new CustomEvent(name, { detail })); } catch (e) {}
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

function weaponProfileFor(unit, isSpace) {
  if (isSpace) {
    const heavy = unit.shipKind === 'corvette';
    return {
      name: heavy ? 'CORVETTE PULSE CANNONS' : 'STARFIGHTER PLASMA TWIN',
      role: 'starfighter',
      magSize: heavy ? 40 : 60,
      reserve: 999,
      fireRate: heavy ? 0.24 : 0.13,
      reloadTime: 1.5,
      dmg: heavy ? 34 : 20,
      range: 135,
      speed: 140,
      spread: 0.01,
      adsSpread: 0.004,
      recoilPitch: 0.024,
      color: heavy ? 0xffaa38 : 0x38e8ff,
    };
  }
  const t = unit.type;
  if (t === 'tank' || t === 'mech' || t === 'siege') {
    return {
      name: t === 'tank' ? '120MM RAIL CANNON' : 'HEAVY AUTOCANNON',
      role: 'tank',
      magSize: 8,
      reserve: 48,
      fireRate: 0.72,
      reloadTime: 1.9,
      dmg: Math.max(42, (unit.def.dmg || 35) * 1.35),
      range: 92,
      speed: 105,
      spread: 0.012,
      adsSpread: 0.003,
      recoilPitch: 0.045,
      color: 0xffb347,
    };
  }
  if (t === 'demolition') {
    return {
      name: 'SAPPER CARBINE + C4',
      role: 'infantry',
      magSize: 24,
      reserve: 120,
      fireRate: 0.14,
      reloadTime: 1.25,
      dmg: Math.max(16, (unit.def.dmg || 14) * 1.4),
      range: 62,
      speed: 98,
      spread: 0.016,
      adsSpread: 0.005,
      recoilPitch: 0.036,
      color: 0xffa638,
    };
  }
  if (t === 'rocket' || t === 'sniper') {
    return {
      name: t === 'rocket' ? 'AT-4 LANCER LAUNCHER' : 'LONGSHOT PULSE RIFLE',
      role: 'rocket',
      magSize: 6,
      reserve: 30,
      fireRate: 0.65,
      reloadTime: 1.85,
      dmg: Math.max(38, (unit.def.dmg || 28) * 1.35),
      range: 96,
      speed: 95,
      spread: 0.014,
      adsSpread: 0.003,
      recoilPitch: 0.038,
      color: 0xff7040,
    };
  }
  return {
    name: 'M41 PULSE CARBINE',
    role: 'rifle',
    magSize: 30,
    reserve: 180,
    fireRate: 0.125,
    reloadTime: 1.45,
    dmg: Math.max(18, (unit.def.dmg || 14) * 1.45),
    range: 76,
    speed: 115,
    spread: 0.018,
    adsSpread: 0.0045,
    recoilPitch: 0.042,
    color: 0x58e6ff,
  };
}

export class DirectControl {
  constructor(game) {
    this.game = game;
    this.mode = 'aerial'; // 'aerial' | 'tps' | 'fps'
    this.unit = null;
    this.yaw = 0;
    this.pitch = -0.16;
    this.roll = 0;
    this.vy = 0;
    this.grounded = true;
    this.crouching = false;
    this.sprinting = false;
    this.ads = false;
    this.firing = false;
    this.fireCd = 0;
    this.missileCd = 0;
    this.reloading = false;
    this.reloadT = 0;
    this.weapon = null;
    this.ammo = 30;
    this.reserve = 180;
    this.boost = 1.0;
    this.speed = 0;
    this.lockedTarget = null;
    this.lockProgress = 0;
    this.pointerLocked = false;
    this.mouseDragging = false;
    this.lastMouse = { x: 0, y: 0 };
    this.bobT = 0;
    this.kickZ = 0;
    this.tracers = [];
    this.missiles = [];
    this._savedCam = null;
    this._hudMounted = false;
    this._hudSyncT = 0;
    this._lastHp = null;

    // Camera feel helpers from Motion Designer's SFCameraFeel (with graceful fallback)
    const CF = window.SFCameraFeel;
    this.shake = CF ? new CF.TraumaShake({ maxOffset: { x: 0.28, y: 0.28, z: 0.18 }, maxAngle: { pitch: 0.025, yaw: 0.02, roll: 0.03 }, decay: 1.9 }) : null;
    this.fovRig = CF ? new CF.FovRig({ hip: 68, ads: 46, sprintBoost: 8 }) : null;
    this.recoil = CF ? new CF.Recoil({ recover: 0.09, kickPitch: 0.014, kickYaw: 0.005 }) : null;
    this.dive = CF ? new CF.Dive({ duration: 0.45, arc: 0.22 }) : null;
    this.springArm = CF ? new CF.SpringArm(6.5) : null;
    this._diveFrom = new THREE.Vector3();

    // First-person 3D weapon / cockpit rig attached to camera
    this.fpRig = new THREE.Group();
    this.fpRig.visible = false;
    this.fpWeaponGroup = null;
    this.fpCockpitGroup = null;
    this.fpMuzzleFlash = null;
    this._muzzleT = 0;
    this._buildFirstPersonRigs();
    this.game.camera.add(this.fpRig);
    this.game.scene.add(this.game.camera);

    this._bindEvents();
    this._syncButton();
    window.addEventListener('sf:camera-shake', ev => {
      if (this.active && this.shake && ev.detail && ev.detail.trauma > 0) {
        this.shake.add(clamp(ev.detail.trauma, 0.08, 1.0));
      }
    });
    this._exposeHook();
  }

  get active() { return this.mode !== 'aerial'; }
  get isSpace() { return !!this.game.isSpaceMode; }

  _raceKit() {
    const r = (this.game.slots[this.game.me] && this.game.slots[this.game.me].race) || 'BlueAvian';
    return KIT_MAP[r] || 'avian';
  }

  _raceColorHex() {
    const r = (this.game.slots[this.game.me] && this.game.slots[this.game.me].race) || 'BlueAvian';
    const rc = RACES[r];
    return rc && rc.color ? parseInt(String(rc.color).replace('#', ''), 16) : 0x38d9ff;
  }

  _ensureHud() {
    if (this._hudMounted) return;
    if (window.StarfallDirectControlHUD) {
      try {
        window.StarfallDirectControlHUD.mount(document.body, {
          race: this._raceKit(),
          domain: this.isSpace ? 'space' : 'ground',
          mode: 'aerial',
          role: this.isSpace ? 'starfighter' : 'rifle',
          events: true,
        });
        window.StarfallDirectControlHUD.setVisible(false);
        this._hudMounted = true;
      } catch (e) { console.warn('[dc] HUD mount error:', e); }
    }
  }

  _buildFirstPersonRigs() {
    const accent = this._raceColorHex();
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x202733, metalness: 0.78, roughness: 0.3 });
    const midMat = new THREE.MeshStandardMaterial({ color: 0x3c4759, metalness: 0.65, roughness: 0.38 });
    const glowMat = new THREE.MeshBasicMaterial({ color: accent });

    // Ground 1st-person pulse rifle / carbine viewmodel
    const wg = new THREE.Group();
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.62), darkMat);
    receiver.position.set(0, 0, -0.18);
    wg.add(receiver);
    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.08, 0.42), midMat);
    shroud.position.set(0, 0.05, -0.26);
    wg.add(shroud);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.42, 8), darkMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.04, -0.58);
    wg.add(barrel);
    // Glowing faction energy rail along top
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.016, 0.48), glowMat);
    rail.position.set(0, 0.095, -0.24);
    wg.add(rail);
    // Holo sight housing
    const sightL = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.055, 0.08), darkMat);
    sightL.position.set(-0.04, 0.12, -0.14);
    wg.add(sightL);
    const sightR = sightL.clone();
    sightR.position.x = 0.04;
    wg.add(sightR);
    const sightTop = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.012, 0.08), darkMat);
    sightTop.position.set(0, 0.148, -0.14);
    wg.add(sightTop);

    // v48 AAA rifle detail: cooling vents, angled foregrip, glowing energy mag cell, holo lens, muzzle brake
    const metalHi = new THREE.MeshStandardMaterial({ color: 0x627084, metalness: 0.85, roughness: 0.24 });
    const holoGlass = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false });
    const foregrip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.11, 0.06), darkMat);
    foregrip.position.set(0, -0.09, -0.36); foregrip.rotation.x = 0.22; wg.add(foregrip);
    const magCell = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.085, 0.09), new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 1.6, roughness: 0.25, metalness: 0.4 }));
    magCell.position.set(0, -0.085, -0.14); magCell.rotation.x = -0.18; wg.add(magCell);
    const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.09, 8), metalHi);
    brake.rotation.x = Math.PI / 2; brake.position.set(0, 0.04, -0.79); wg.add(brake);
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.068, 0.042), holoGlass);
    lens.position.set(0, 0.122, -0.14); wg.add(lens);
    for (let v = 0; v < 4; v++) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.136, 0.014, 0.032), metalHi);
      vent.position.set(0, 0.055, -0.16 - v * 0.068); wg.add(vent);
    }

    // v48 Pass 2: soft radial additive star-burst muzzle flash Sprite (zero hard polygon edges)
    const fcv = document.createElement('canvas'); fcv.width = 128; fcv.height = 128;
    const fctx = fcv.getContext('2d');
    const fg = fctx.createRadialGradient(64, 64, 2, 64, 64, 60);
    fg.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    fg.addColorStop(0.22, 'rgba(180,248,255,0.92)');
    fg.addColorStop(0.55, 'rgba(56,217,255,0.35)');
    fg.addColorStop(1.0, 'rgba(0,120,255,0.0)');
    fctx.fillStyle = fg; fctx.fillRect(0, 0, 128, 128);
    // Subtle 4-point lens star spikes
    fctx.fillStyle = 'rgba(255,245,220,0.62)';
    fctx.beginPath(); fctx.ellipse(64, 64, 42, 2.5, 0, 0, Math.PI * 2); fctx.fill();
    fctx.beginPath(); fctx.ellipse(64, 64, 2.5, 42, 0, 0, Math.PI * 2); fctx.fill();
    const fTex = new THREE.CanvasTexture(fcv); fTex.colorSpace = THREE.SRGBColorSpace;
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({
      map: fTex, transparent: true, opacity: 0.86, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    }));
    flash.scale.set(0.18, 0.18, 1);
    flash.position.set(0, 0.04, -0.88);
    flash.visible = false;
    wg.add(flash);
    this.fpMuzzleFlash = flash;

    const mLight = new THREE.PointLight(0x88f0ff, 0, 14, 2);
    mLight.position.set(0.18, -0.14, -1.1);
    (this.game && this.game.camera ? this.game.camera : this.fpRig).add(mLight);
    this.fpMuzzleLight = mLight;

    wg.scale.setScalar(0.58);
    wg.position.set(0.155, -0.088, -0.33);
    wg.rotation.y = 0.04;
    this.fpWeaponGroup = wg;
    this.fpRig.add(wg);

    // v48: async upgrade 1st-person rifle/carbine/launcher/cockpit to sculpted PBR GLBs
    this._fpGlbModels = {};
    import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => {
      const loader = new GLTFLoader();
      const tint = (root, hex) => root.traverse(o => {
        if (!o.isMesh || !o.material) return;
        o.material = o.material.clone();
        if (o.material.name === 'faction_glow') {
          o.material.color.setHex(hex);
          if (o.material.emissive) { o.material.emissive.setHex(hex); o.material.emissiveIntensity = 1.85; }
          return;
        }
        const n = ((o.name || '') + ' ' + (o.material.name || '')).toLowerCase();
        if (/glove|hand|palm|grip|finger|fng|thumb|knuckle|kevlar/.test(n)) {
          o.material.metalness = 0.06;
          o.material.roughness = 0.88;
          if (o.material.color) o.material.color.setHex(0x111419);
          o.material.envMapIntensity = 0.22;
        } else if (/arm|forearm|sleeve|cuff|bracer|strap|plate/.test(n)) {
          o.material.metalness = 0.16;
          o.material.roughness = 0.74;
          if (o.material.color) o.material.color.setHex(0x1c222a);
          o.material.envMapIntensity = 0.30;
        } else {
          // v50: preserve dark matte anodized gunmetal (never reflect skybox like bright chrome camo)
          o.material.metalness = Math.min(o.material.metalness ?? 0.42, 0.44);
          o.material.roughness = Math.max(o.material.roughness ?? 0.58, 0.56);
          if (o.material.color) o.material.color.multiplyScalar(0.76);
        }
        o.material.envMapIntensity = 0.52;
        o.material.needsUpdate = true;
      });
      const specs = [
        ['rifle', 'assets/weapons/fp_pulse_rifle.glb?v=54', [0.24, -0.165, -0.28]],
        ['demolition', 'assets/weapons/fp_sapper_carbine.glb?v=55', [0.24, -0.165, -0.28]],
        ['rocket', 'assets/weapons/fp_rocket_launcher.glb?v=55', [0.26, -0.18, -0.26]],
        ['cockpit', 'assets/weapons/fp_space_cockpit.glb?v=61', [0, 0, 0]],
      ];
      for (const [key, path, off] of specs) {
        loader.loadAsync(path).then(gltf => {
          const sc = gltf.scene;
          tint(sc, accent);
          this._fpGlbModels[key] = sc;
          if (key === 'cockpit' && this.fpCockpitGroup) {
            sc.traverse(o => {
              if (!o.isMesh || !o.material) return;
              const mats = Array.isArray(o.material) ? o.material : [o.material];
              for (const m of mats) { m.envMapIntensity = 0.20; m.needsUpdate = true; }
            });
            for (const ch of [...this.fpCockpitGroup.children]) this.fpCockpitGroup.remove(ch);
            sc.position.set(off[0], off[1], off[2]);
            this.fpCockpitGroup.add(sc);
          } else if (key === 'rifle' && this.fpWeaponGroup) {
            for (const ch of [...this.fpWeaponGroup.children]) { if (ch !== this.fpMuzzleFlash) this.fpWeaponGroup.remove(ch); }
            this.fpWeaponGroup.add(sc);
            const ma = sc.getObjectByName('muzzle_anchor');
            if (ma && this.fpMuzzleFlash) this.fpMuzzleFlash.position.copy(ma.position);
          }
          this.precompile(true);
        }).catch(() => {});
      }
    }).catch(() => {});

    // v48: 1st-person Tank / Armored Vehicle heavy 120mm rail-cannon barrel & coils
    const tg = new THREE.Group();
    const cannonTube = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.068, 1.15, 10), darkMat);
    cannonTube.rotation.x = Math.PI / 2; cannonTube.position.set(0.34, -0.26, -0.82); tg.add(cannonTube);
    const cannonMantlet = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.36), midMat);
    cannonMantlet.position.set(0.34, -0.26, -0.34); tg.add(cannonMantlet);
    for (let c = 0; c < 3; c++) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.012, 6, 12), new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 1.9, roughness: 0.2 }));
      coil.position.set(0.34, -0.26, -0.58 - c * 0.22); tg.add(coil);
    }
    const tFlash = new THREE.Sprite(new THREE.SpriteMaterial({
      map: fTex, color: 0xffc86b, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    }));
    tFlash.scale.set(0.38, 0.38, 1); tFlash.position.set(0.34, -0.26, -1.46); tFlash.visible = false; tg.add(tFlash);
    this.fpTankFlash = tFlash;
    tg.visible = false;
    this.fpTankGroup = tg;
    this.fpRig.add(tg);

    // Space 1st-person starfighter cockpit canopy struts + lower console + wing nose cannons
    const cg = new THREE.Group();
    const strutMat = new THREE.MeshStandardMaterial({ color: 0x18202c, metalness: 0.82, roughness: 0.28 });
    for (const s of [-1, 1]) {
      // Angled side canopy struts framing edges without blocking center reticle
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.15, 0.06), strutMat);
      strut.position.set(s * 0.72, 0.05, -0.78);
      strut.rotation.z = s * 0.28;
      cg.add(strut);

      // Subtle glowing inner canopy trim
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.9, 0.02), glowMat);
      trim.position.set(s * 0.69, 0.05, -0.76);
      trim.rotation.z = s * 0.28;
      cg.add(trim);

      // Visible twin nose cannon barrels on lower-left and lower-right
      const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.045, 0.9, 8), midMat);
      cannon.rotation.x = Math.PI / 2;
      cannon.position.set(s * 0.54, -0.38, -1.15);
      cg.add(cannon);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.14, 8), glowMat);
      tip.rotation.x = Math.PI / 2;
      tip.position.set(s * 0.54, -0.38, -1.62);
      cg.add(tip);
    }
    // Lower dashboard brow
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.12, 0.35), strutMat);
    dash.position.set(0, -0.44, -0.78);
    dash.rotation.x = 0.22;
    cg.add(dash);
    const dashLine = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.012, 0.02), glowMat);
    dashLine.position.set(0, -0.375, -0.68);
    cg.add(dashLine);

    this.fpCockpitGroup = cg;
    this.fpRig.add(cg);
  }

  _bindEvents() {
    const c = this.game.renderer.domElement;

    // HUD View Mode button
    const btn = document.getElementById('hudViewBtn');
    if (btn) {
      btn.onclick = () => this.cycleMode();
    }

    // PointerLock tracking
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === c;
    });

    // Mouse aim & fire while in Direct Control (capture phase so RTS box-select doesn't interfere)
    c.addEventListener('mousedown', e => {
      if (!this.active || this.game.over || (this.game.pause && this.game.pause.isOpen)) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      // Request PointerLock on canvas click if not locked (safe no-op in headless/unsupported browsers)
      if (!this.pointerLocked && c.requestPointerLock) {
        try { const p = c.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (err) {}
      }
      if (e.button === 0) {
        this.firing = true;
        this.tryFire();
      } else if (e.button === 2) {
        if (this.isSpace) {
          this.fireMissile();
        } else {
          this.ads = true;
          this._emitAimState();
        }
      } else if (e.button === 1) {
        this.mouseDragging = true;
        this.lastMouse = { x: e.clientX, y: e.clientY };
      }
    }, true);

    window.addEventListener('mouseup', e => {
      if (!this.active) return;
      if (e.button === 0) this.firing = false;
      if (e.button === 2 && !this.isSpace) { this.ads = false; this._emitAimState(); }
      if (e.button === 1) this.mouseDragging = false;
    }, true);

    window.addEventListener('mousemove', e => {
      if (!this.active || (this.game.pause && this.game.pause.isOpen)) return;
      const sens = this.ads ? 0.0014 : 0.0024;
      if (this.pointerLocked) {
        this.yaw -= (e.movementX || 0) * sens;
        this.pitch = clamp(this.pitch - (e.movementY || 0) * sens, -1.22, 1.22);
      } else if (this.mouseDragging || (e.buttons & 1)) {
        const dx = e.clientX - this.lastMouse.x;
        const dy = e.clientY - this.lastMouse.y;
        if (Math.abs(dx) < 120 && Math.abs(dy) < 120) {
          this.yaw -= dx * sens * 1.1;
          this.pitch = clamp(this.pitch - dy * sens * 1.1, -1.22, 1.22);
        }
      }
      this.lastMouse = { x: e.clientX, y: e.clientY };
    }, true);

    // Keyboard hotkeys (capture phase so V and Esc in DC take clean priority)
    window.addEventListener('keydown', e => {
      if (this.game.over || !document.body.classList.contains('ingame')) return;
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      const pz = this.game.pause;
      if (pz && pz.isOpen) return;

      if (e.code === 'KeyV' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.cycleMode();
        return;
      }

      if (!this.active) return;

      if (e.code === 'Escape' && !e.repeat) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.setMode('aerial');
        return;
      }

      if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.code === 'Digit1') { e.preventDefault(); e.stopImmediatePropagation(); this.setMode('aerial'); return; }
        if (e.code === 'Digit2') { e.preventDefault(); e.stopImmediatePropagation(); this.setMode('tps'); return; }
        if (e.code === 'Digit3') { e.preventDefault(); e.stopImmediatePropagation(); this.setMode('fps'); return; }
        if (e.code === 'KeyR') { e.preventDefault(); e.stopImmediatePropagation(); this.startReload(); return; }
        if (e.code === 'KeyE' && !this.isSpace && this.unit && !this.unit.dead && this.game.destruction) {
          const b = this.game.destruction.findNearestDestructibleBuilding(this.unit.pos, 10.5, false);
          if (b) {
            e.preventDefault(); e.stopImmediatePropagation();
            this.game.destruction.plantC4(this.unit, b);
            this._showC4Banner('C4 ARMED — 8.0s · PRESS [G] TO DETONATE');
            return;
          }
        }
        if ((e.code === 'KeyG' || e.code === 'KeyX') && !this.isSpace && this.game.destruction) {
          const n = this.game.destruction.detonateAll();
          if (n > 0) {
            e.preventDefault(); e.stopImmediatePropagation();
            this._showC4Banner('C4 DETONATED');
            return;
          }
        }
        if (e.code === 'KeyC' && !this.isSpace) { this.crouching = !this.crouching; this._emitAimState(); }
        if (e.code === 'KeyQ' && !this.isSpace) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.cycleOwnedUnit();
          return;
        }
        if (e.code === 'Space' && !this.isSpace && this.grounded) {
          e.preventDefault();
          this.vy = 6.6;
          this.grounded = false;
        }
        if (e.code === 'Tab' && this.isSpace) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.cycleSpaceTarget();
        }
      }
      // Prevent Q/N/H/A/S/W/D RTS hotkeys from firing while driving a unit
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyC', 'KeyH', 'Space'].includes(e.code)) {
        this.game.keys[e.code] = true;
        if (e.code === 'Space') e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);
  }

  pickUnit() {
    const g = this.game;
    const sel = g.myUnitsSel();
    const combatSel = sel.filter(u => u.type !== 'harvester');
    if (combatSel.length) return combatSel[0];
    if (sel.length) return sel[0];

    const mine = g.units(g.me);
    if (!mine.length) return null;
    const combat = mine.filter(u => u.type !== 'harvester');
    const pool = combat.length ? combat : mine;
    const ref = g.camTarget;
    let best = pool[0], bd = Infinity;
    for (const u of pool) {
      const d = Math.hypot(u.pos.x - ref.x, u.pos.z - ref.z);
      if (d < bd) { bd = d; best = u; }
    }
    g.setSel([best], false);
    return best;
  }

  _findNearestSameClass(unitType, refPos) {
    const g = this.game;
    const pool = g.entities.filter(e => !e.dead && !e.isBuilding && e.team === g.me && e.type === unitType);
    if (!pool.length) return null;
    const ref = refPos || g.camTarget;
    let best = pool[0], bd = Infinity;
    for (const u of pool) {
      const d = Math.hypot(u.pos.x - ref.x, u.pos.z - ref.z);
      if (d < bd) { bd = d; best = u; }
    }
    return best;
  }

  _possessUnit(next) {
    if (!next || next.dead) return;
    if (this.unit && this.unit !== next) {
      this.unit.dcControlled = false;
      if (this.unit.mesh) this.unit.mesh.visible = true;
    }
    this.unit = next;
    this.unit.dcControlled = true;
    this.weapon = weaponProfileFor(next, this.isSpace);
    this.ammo = this.weapon.magSize;
    this.reserve = this.weapon.reserve;
    this.reloading = false;
    this.reloadT = 0;
    this.vy = 0;
    this.grounded = true;
    this.game.setSel([next], false);
    const isVehicle = !!(next.type === 'tank' || next.type === 'harvester' || next.type === 'queen' || next.type === 'orb' || (next.def && next.def.armor === 'veh'));
    if (this.unit.mesh) this.unit.mesh.visible = this.mode !== 'fps';
    if (this.fpWeaponGroup) this.fpWeaponGroup.visible = this.mode === 'fps' && !this.isSpace && !isVehicle;
    if (this.fpTankGroup) this.fpTankGroup.visible = this.mode === 'fps' && !this.isSpace && isVehicle;
    if (this.mode === 'fps' && !this.isSpace && !isVehicle && this._swapFpWeaponModel) this._swapFpWeaponModel(next.type);
    this._emitWeaponState();
    emit('sf:direct-control-changed', {
      mode: this.mode,
      active: this.active,
      unit: next.def ? next.def.name : next.type,
      role: this.weapon.role,
      weapon: { name: this.weapon.name, mag: this.ammo, magSize: this.weapon.magSize, reserve: this.reserve },
    });
  }

  cycleOwnedUnit() {
    if (!this.active || this._deathCamT > 0) return;
    const g = this.game;
    const mine = g.entities.filter(e => !e.dead && !e.isBuilding && e.team === g.me);
    const combat = mine.filter(u => u.type !== 'harvester');
    const pool = combat.length ? combat : mine;
    if (pool.length <= 1) return;
    const idx = pool.indexOf(this.unit);
    const next = pool[(idx + 1) % pool.length];
    this._possessUnit(next);
  }

  cycleMode() {
    const next = this.mode === 'aerial' ? 'tps' : (this.mode === 'tps' ? 'fps' : 'aerial');
    this.setMode(next);
  }

  // Temporary objects used only while warming: infantry not yet on the map and every detached 1P weapon.
  _directWarmBegin() {
    const g = this.game, undo = [];
    const show = o => { if (o && !o.visible) { o.visible = true; undo.push(() => { o.visible = false; }); } };
    const warm = new THREE.Group(); warm.name = 'dc_shader_warm';
    const me = g.me || 0, teams = [...new Set([me, ...((g.slots || []).map((_, i) => i))])];
    for (const key of ['rifle', 'rocket', 'demolition', 'warlord']) {
      if (!GLB.models[key]) continue;
      for (const team of (key === 'warlord' ? [me] : teams.slice(0, 2))) {
        const m = glbMesh(key, key === 'warlord' ? null : TEAM_COLORS[team % TEAM_COLORS.length]);
        if (m) warm.add(m);
      }
    }
    for (const key of ['rifle', 'rocket', 'demolition', 'cockpit']) {
      const m = this._fpGlbModels && this._fpGlbModels[key];
      if (m && !m.parent) warm.add(m);
      else if (m) show(m);
    }
    // Keep effect materials alive so their programs are not released between warm-up and first use.
    if (!this._warmFx) {
      const geo = new THREE.CylinderGeometry(0.01, 0.01, 0.02, 3);
      const tracer = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.98, blending: THREE.AdditiveBlending, depthWrite: false }));
      const ribbon = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x22d8ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
      const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.fpMuzzleFlash ? this.fpMuzzleFlash.material.map : null, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
      this._warmFx = [tracer, ribbon, spark];
    }
    for (const o of this._warmFx) warm.add(o);
    warm.traverse(o => { o.frustumCulled = false; o.visible = true; });
    g.scene.add(warm);

    for (const o of [this.fpRig, this.fpWeaponGroup, this.fpTankGroup, this.fpCockpitGroup, g.skyDome, this.fpMuzzleFlash, this.fpTankFlash]) show(o);
    if (this.fpRig) this.fpRig.traverse(o => { if (!o.isLight && o !== this.fpRig) show(o); });
    const grass = g.terrain && g.terrain.grass;
    if (grass) {
      const y = grass.position.y; show(grass); grass.position.y = 0;
      undo.push(() => { grass.position.y = y; });
    }
    // Friendly infantry that is hidden (selection, disguise) still needs its programs.
    for (const e of g.entities || []) {
      if (!e.dead && !e.isBuilding && e.team === me && e.mesh && ['rifle', 'rocket', 'demolition', 'warlord'].includes(e.type)) show(e.mesh);
    }
    // Include enemy and fog-hidden units/buildings: a low camera may see objects or cast shadows from them.
    // Keep lighting unchanged so the warmed shader variants match the live scene.
    const reveal = o => {
      let hasLight = false;
      o.traverse(c => { if (c.isLight) hasLight = true; });
      if (hasLight) return;
      o.traverse(c => { if (!c.isLight) show(c); });
    };
    const dead = new Set();
    for (const e of g.entities || []) {
      if (!e.mesh) continue;
      if (e.dead) dead.add(e.mesh); else reveal(e.mesh);
    }
    for (const c of g.scene.children) {
      if (!c.visible && !c.isLight && !dead.has(c)) reveal(c);
    }
    let ended = false;
    return () => {
      if (ended) return; ended = true;
      g.scene.remove(warm);
      for (const c of [...warm.children]) warm.remove(c);
      for (let i = undo.length - 1; i >= 0; i--) undo[i]();
    };
  }

  _compile(obj) {
    const g = this.game, r = g.renderer;
    if (canCompileAsync(r)) {
      const job = Promise.resolve(r.compileAsync(obj, g.camera, g.scene)).catch(() => {});
      this._precompilePromise = job;
      return job;
    }
    r.compile(obj, g.camera, g.scene);
    return Promise.resolve();
  }

  precompile(force = false) {
    if (this._precompiled && !force) return;
    const g = this.game;
    if (!g || !g.renderer || !g.scene || !g.camera) return;
    this._precompiled = true;
    if (this.mode !== 'aerial') return; // already in DC
    // Coalesce the many load callbacks into one warm-up.
    this.scheduleDirectWarm();
  }

  _warmMaterialKeys() {
    const keys = new Set();
    this.game.scene.traverse(o => {
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.material) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m) continue;
        keys.add([m.type, o.type, m.name || '', m.uuid && !m.name ? '' : '', !!m.map, !!m.normalMap, !!m.metalnessMap,
          !!m.vertexColors, !!m.transparent, m.side, m.blending, !!o.castShadow, !!o.receiveShadow, m.fog === false].join(','));
      }
    });
    return keys;
  }

  // Deferred terrain, props and effects can arrive without a GLB notification. Watch for new material variants
  // during the opening part of the match and warm them before the player enters Direct Control.
  _startWarmMonitor() {
    if (this._warmMonitor) return;
    let checks = 0;
    this._warmMonitor = setInterval(() => {
      const g = this.game;
      if (++checks > 40 || !g || (window.game && window.game !== g)) {
        clearInterval(this._warmMonitor); return;
      }
      if (this.mode !== 'aerial' || g._warming || g.pipePending || this._directWarmTimer) return;
      const known = this._warmKnown || new Set();
      for (const k of this._warmMaterialKeys()) {
        if (!known.has(k)) {
          this._directWarmSig = null;
          this.scheduleDirectWarm();
          break;
        }
      }
    }, 3000);
  }

  scheduleDirectWarm() {
    if (this._directWarmTimer) return;
    this._directWarmTimer = setTimeout(() => {
      this._directWarmTimer = null;
      const g = this.game;
      if (!g || (window.game && window.game !== g)) return;
      if (g._warming || g.pipePending) { this._directWarmRetries = (this._directWarmRetries || 0) + 1; if (this._directWarmRetries < 40) this.scheduleDirectWarm(); return; }
      this._directWarmRetries = 0;
      this.warmDirectControl();
    }, 1000);
  }

  // Draw through the same pipeline as the game, with frustum culling off, so objects first seen
  // from the low third-person or first-person camera (and their shadows) are compiled during load.
  warmDirectControl() {
    if (this._directWarmTimer) { clearTimeout(this._directWarmTimer); this._directWarmTimer = null; }
    const g = this.game;
    if (!g || !g.renderer || !g.scene || !g.camera || this.mode !== 'aerial') return false;
    const sig = [g.quality, g.renderSig ? g.renderSig() : '', ...['rifle','rocket','demolition','warlord'].map(k => GLB.models[k] ? GLB.models[k].height : 0),
      ...Object.keys(this._fpGlbModels || {}), g.fordArt && g.fordArt.shallow ? 1 : 0, g.terrain && g.terrain.splatMat ? 1 : 0, g.envHDR ? 1 : 0, Object.keys(GLB.models).length].join('|');
    if (this._directWarmSig === sig && this.directWarmInfo) return true;
    let end = null; const culled = []; const t0 = performance.now();
    try {
      end = this._directWarmBegin();
      this._warmAtBegin = this._warmMaterialKeys();
      if (!g.renderer.isWebGPURenderer && typeof g.renderer.compile === 'function') {
        const r = g.renderer, prevRt = r.getRenderTarget();
        try {
          // Compile for the output the game actually draws to.
          if (g.pipe && !g._noPost && g.quality === 'High') {
            const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
            try { r.setRenderTarget(rt); this._compile(g.scene); }
            finally { r.setRenderTarget(prevRt); rt.dispose(); }
          } else {
            r.setRenderTarget(null);
            this._compile(g.scene);
          }
        } finally { r.setRenderTarget(prevRt); }
      }
      try {
        g.scene.traverse(o => {
          if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.frustumCulled) { o.frustumCulled = false; culled.push(o); }
        });
        const cam = g.camera, pos = cam.position.clone(), quat = cam.quaternion.clone(), near = cam.near;
        try {
          const u = (g.entities || []).find(e => !e.dead && !e.isBuilding && e.team === g.me);
          if (u && !g.isSpaceMode) {
            cam.position.set(u.pos.x, u.pos.y + 3.2, u.pos.z + 6);
            cam.lookAt(u.pos.x, u.pos.y + 1.2, u.pos.z);
            cam.near = 0.35; cam.updateProjectionMatrix();
          }
          cam.updateMatrixWorld(true);
          if (g.pipe && !g._noPost) g.pipe.render(); else g.renderer.render(g.scene, cam);
        } finally {
          cam.position.copy(pos); cam.quaternion.copy(quat); cam.near = near;
          cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
        }
      } finally {
        // Visibility of existing scene objects is restored by end().
      }
      // Restore the normal image so the warm frame is not presented.
      for (const o of culled) o.frustumCulled = true;
      culled.length = 0;
      if (end) end();
      if (g.pipe && !g._noPost) g.pipe.render(); else g.renderer.render(g.scene, g.camera);
      this._directWarmSig = sig;
      this._warmKnown = this._warmMaterialKeys();
      for (const k of this._warmAtBegin || []) this._warmKnown.add(k);
      this._startWarmMonitor();
      console.log('[boot] direct-control warm-up', Math.round(performance.now() - t0) + ' ms');
      this.directWarmInfo = { ms: Math.round(performance.now() - t0), at: Math.round(performance.now()), runs: ((this.directWarmInfo && this.directWarmInfo.runs) || 0) + 1 };
      return true;
    } catch (e) {
      console.warn('[dc] warm-up', e && e.message);
      return false;
    } finally {
      for (const o of culled) o.frustumCulled = true;
      if (end) end();
    }
  }

  setMode(nextMode) {
    const mode = nextMode === 'third' ? 'tps' : nextMode === 'first' ? 'fps' : nextMode;
    if (mode !== 'aerial' && mode !== 'tps' && mode !== 'fps') return false;
    if (mode === this.mode && (mode === 'aerial' || (this.unit && !this.unit.dead))) return true;

    const prevMode = this.mode;
    this._ensureHud();

    if (mode === 'aerial') {
      if (this.game && this.game.rim) this.game.rim.visible = true;
      this._exitToAerial();
      return true;
    }

    // Acquire or keep a live friendly unit
    let u = this.unit && !this.unit.dead ? this.unit : this.pickUnit();
    if (!u) {
      if (this.game.ui && this.game.ui.alert) this.game.ui.alert('No friendly units available for Direct Control', 'warn');
      return false;
    }

    if (this.unit && this.unit !== u) {
      this.unit.dcControlled = false;
      if (this.unit.mesh) this.unit.mesh.visible = true;
    }

    this.unit = u;
    this.unit.dcControlled = true;
    this.unit.moveTo = null;
    this.unit.path = null;
    this.unit.target = null;

    if (prevMode === 'aerial') {
      this._savedCam = { x: this.game.camTarget.x, z: this.game.camTarget.z, dist: this.game.camDist };
      this._diveFrom.copy(this.game.camera.position);
      if (this.dive) { this.dive.duration = 0.25; this.dive.start('in'); }
      this.yaw = u.mesh ? (u.mesh.rotation.y - Math.PI) : 0;
      this.pitch = this.isSpace ? -0.08 : -0.12;
      if (this.unit) {
        if (this.isSpace) {
          // Aim out toward the opposing sector instead of into our own Orbital Station hull
          const foe = this.game.entities.find(e => !e.dead && e.team !== this.unit.team);
          if (foe) {
            this.yaw = Math.atan2(-(foe.pos.x - this.unit.pos.x), -(foe.pos.z - this.unit.pos.z));
            if (this.unit.mesh) this.unit.mesh.rotation.y = this.yaw + Math.PI;
          }
        } else if (this.unit.mesh && Math.abs(this.unit.mesh.rotation.y) < 0.05) {
          // Default spawned units face +Z (off-map at SW base); orient toward battlefield center (0,0)
          this.yaw = Math.atan2(this.unit.pos.x, this.unit.pos.z);
          this.unit.mesh.rotation.y = this.yaw + Math.PI;
        }
      }
      this.roll = 0;
      this.vy = 0;
      this.grounded = true;
      this.crouching = false;
      this.ads = false;
      this.firing = false;
      this.reloading = false;
      this.weapon = weaponProfileFor(u, this.isSpace);
      this.ammo = this.weapon.magSize;
      this.reserve = this.weapon.reserve;
      this._lastHp = u.hp;
      this.game.cancelPlacing();
      this.game.setAmove(false);
    }

    this.mode = mode;
    document.body.classList.add('sf-dc-active');
    document.body.dataset.dcMode = mode;

    // 1st-person hides the possessed unit's own mesh so it NEVER clips the camera
    const isFps = mode === 'fps';
    if (this.unit.mesh) this.unit.mesh.visible = !isFps;
    this.fpRig.visible = isFps;
    const isVehicle = !!(this.unit && (this.unit.type === 'tank' || this.unit.type === 'harvester' || this.unit.type === 'queen' || this.unit.type === 'orb' || (this.unit.def && this.unit.def.armor === 'veh') || (this.weapon && this.weapon.role === 'ARMOR')));
    if (this.fpWeaponGroup) {
      this.fpWeaponGroup.visible = isFps && !this.isSpace && !isVehicle;
      if (this.fpWeaponGroup.visible && this._fpGlbModels) {
        const wKey = this.unit.type === 'demolition' ? 'demolition' : (this.unit.type === 'rocket' ? 'rocket' : 'rifle');
        const mdl = this._fpGlbModels[wKey] || this._fpGlbModels.rifle;
        if (mdl && !this.fpWeaponGroup.children.includes(mdl)) {
          for (const ch of [...this.fpWeaponGroup.children]) { if (ch !== this.fpMuzzleFlash) this.fpWeaponGroup.remove(ch); }
          this.fpWeaponGroup.add(mdl);
          const ma = mdl.getObjectByName('muzzle_anchor');
          if (ma && this.fpMuzzleFlash) this.fpMuzzleFlash.position.copy(ma.position);
        }
      }
    }
    if (this.fpTankGroup) this.fpTankGroup.visible = isFps && !this.isSpace && isVehicle;
    const showCockpit = isFps && this.isSpace;
    if (this.fpCockpitGroup) this.fpCockpitGroup.visible = showCockpit;
    if (this.game && this.game.rim) this.game.rim.visible = !showCockpit;

    // Near plane 0.1 in 1st-person so weapon/cockpit rig never clips; 0.35 in 3rd-person
    this.game.camera.near = isFps ? 0.08 : 0.35;
    this.game.camera.fov = isFps ? (this.isSpace ? 76 : 72) : (this.isSpace ? 68 : 62);
    this.game.camera.updateProjectionMatrix();
    if (this.fovRig) { this.fovRig.hip = this.game.camera.fov; this.fovRig.ads = isFps ? 48 : 44; this.fovRig.spring.reset(this.game.camera.fov); }

    const hudView = isFps ? 'first' : 'third';
    const domain = this.isSpace ? 'space' : 'ground';
    const race = this._raceKit();

    if (prevMode === 'aerial') {
      emit('sf:direct-enter', {
        unit: u.def.name || u.type,
        rank: 'VETERAN',
        race,
        mode: domain,
        view: hudView,
        role: this.weapon.role,
        weapon: { name: this.weapon.name, mag: this.ammo, magSize: this.weapon.magSize, reserve: this.reserve },
        hp: Math.round(u.hp),
        maxHp: Math.round(u.maxHp),
        shield: this.isSpace ? Math.round(u.hp) : 0,
      });
      emit('sf:unit-possessed', { id: u.id, type: u.type, name: u.def.name, mode: this.mode, domain });
    } else {
      emit('sf:direct-view', { view: hudView });
    }
    emit('sf:camera-mode', { mode: this.mode, view: hudView, domain });
    emit('sf:direct-mode', { mode: domain, view: hudView });
    this._emitWeaponState();
    this._syncButton();
    return true;
  }

  _exitToAerial() {
    if (this.pointerLocked && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch (e) {}
    }
    if (this.unit) {
      this.unit.dcControlled = false;
      if (this.unit.mesh) this.unit.mesh.visible = true;
      // Snap RTS camTarget cleanly onto the player fleet (in Space) or the unit we were controlling
      if (this.isSpace) {
        const fleet = this.game.entities.filter(e => !e.dead && !e.isBuilding && e.team === this.game.me);
        if (fleet.length) {
          let sx = 0, sz = 0;
          for (const f of fleet) { sx += f.pos.x; sz += f.pos.z; }
          this.game.camTarget.set(sx / fleet.length, 0, sz / fleet.length);
        } else {
          this.game.camTarget.set(this.unit.pos.x, 0, this.unit.pos.z);
        }
      } else {
        this.game.camTarget.set(this.unit.pos.x, 0, this.unit.pos.z);
      }
    } else if (this._savedCam) {
      this.game.camTarget.set(this._savedCam.x, 0, this._savedCam.z);
    }
    this.unit = null;
    this.mode = 'aerial';
    this.firing = false;
    this.ads = false;
    this.crouching = false;
    this.fpRig.visible = false;
    document.body.classList.remove('sf-dc-active');
    delete document.body.dataset.dcMode;

    this.game.camera.near = 0.5;
    this.game.camera.fov = 50;
    this.game.camera.updateProjectionMatrix();

    emit('sf:direct-exit', { mode: 'aerial' });
    emit('sf:camera-mode', { mode: 'aerial', view: 'aerial', domain: this.isSpace ? 'space' : 'ground' });
    this._syncButton();
  }

  _syncButton() {
    const btn = document.getElementById('hudViewBtn');
    if (!btn) return;
    const lbl = btn.querySelector('.hud-view-lbl');
    if (lbl) lbl.textContent = this.mode === 'aerial' ? 'RTS' : (this.mode === 'tps' ? '3RD' : '1ST');
    btn.classList.toggle('is-active', this.active);
    btn.setAttribute('aria-pressed', this.active ? 'true' : 'false');
  }

  _emitWeaponState() {
    if (!this.weapon) return;
    const payload = {
      name: this.weapon.name,
      mag: this.ammo,
      magSize: this.weapon.magSize,
      reserve: this.reserve,
      reloading: this.reloading,
      heat: this.isSpace ? clamp(1 - this.ammo / this.weapon.magSize, 0, 1) : 0,
    };
    emit('sf:weapon-state', payload);
    emit('sf:ammo-changed', payload);
  }

  _emitAimState() {
    emit('sf:aim-state', {
      ads: this.ads,
      move: this.sprinting ? 1 : 0.25,
      stance: this.crouching ? 'crouch' : (this.sprinting ? 'sprint' : 'stand'),
    });
  }

  startReload() {
    if (!this.weapon || this.reloading || this.ammo >= this.weapon.magSize || this.reserve <= 0) return;
    this.reloading = true;
    this.reloadT = this.weapon.reloadTime;
    emit('sf:weapon-reload', { duration: this.weapon.reloadTime, name: this.weapon.name });
    this._emitWeaponState();
  }

  tryFire() {
    if (!this.active || !this.unit || this.unit.dead || !this.weapon) return false;
    if (this.reloading || this.fireCd > 0) return false;
    if (this.ammo <= 0) { this.startReload(); return false; }

    const w = this.weapon;
    this.ammo--;
    this.fireCd = w.fireRate;
    this.kickZ = 0.085;
    this._muzzleT = 0.11;
    this.unit.dcShots = (this.unit.dcShots || 0) + 1;
    if (this.fpMuzzleFlash && this.fpWeaponGroup && this.fpWeaponGroup.visible) {
      this.fpMuzzleFlash.visible = true;
      if (this.fpMuzzleFlash.material) this.fpMuzzleFlash.material.rotation = Math.random() * 6.28;
      // v52: frame-driven (sim-time) 3D cyan-white tracer beam + 3 expanding muzzle smoke puffs (never expires on slow frames)
      try {
        if (!this._fpVfx) this._fpVfx = [];
        this.game.camera.updateMatrixWorld(true);
        this.game.camera.matrixWorldInverse.copy(this.game.camera.matrixWorld).invert();
        const mPos = new THREE.Vector3(); this.fpMuzzleFlash.getWorldPosition(mPos);
        this._fpMuzzleW = mPos.clone(); // v60: bolt is spawned after the hit point is known (muzzle -> crosshair hit, diagonal streak)
        if (!this._fpSmokeTex) {
          const scv = document.createElement('canvas'); scv.width = 64; scv.height = 64;
          const sctx = scv.getContext('2d');
          for (const [cx, cy, r] of [[32, 32, 22], [24, 29, 15], [40, 34, 14], [31, 24, 13]]) {
            const sg = sctx.createRadialGradient(cx, cy, 2, cx, cy, r);
            sg.addColorStop(0, 'rgba(150,156,162,0.85)');
            sg.addColorStop(0.58, 'rgba(112,118,126,0.55)');
            sg.addColorStop(1, 'rgba(90,94,100,0)');
            sctx.fillStyle = sg; sctx.beginPath(); sctx.arc(cx, cy, r, 0, Math.PI * 2); sctx.fill();
          }
          this._fpSmokeTex = new THREE.CanvasTexture(scv);
        }
        // v60: three separate muzzle-smoke puffs, spawned 70 ms apart and drifting up and to the right.
        const cam = this.game.camera;
        const localMuzzle = mPos.clone().applyMatrix4(cam.matrixWorldInverse);
        const px = 2 * Math.tan((cam.fov || 70) * Math.PI / 360); // vertical view size per metre of depth
        const depth = 1.0;
        const puffs = [[30, 28, 38], [112, 72, 58], [205, 122, 80]]; // x/y offsets and diameter, as fractions of 720 px
        for (let k = 0; k < 3; k++) {
          const [ox, oy, size] = puffs[k];
          const op0 = 0.9 - k * 0.07;
          const smMat = new THREE.SpriteMaterial({ map: this._fpSmokeTex, color: k === 0 ? 0xffffff : 0xe0e4e8, transparent: true, opacity: k === 0 ? op0 : 0, depthWrite: false });
          const sm = new THREE.Sprite(smMat);
          const u = px / 720;
          const local = new THREE.Vector3(localMuzzle.x / Math.max(0.2, -localMuzzle.z) * depth + ox * u * depth,
                                         localMuzzle.y / Math.max(0.2, -localMuzzle.z) * depth + oy * u * depth, -depth);
          const s0 = size * u * depth;
          sm.position.copy(local).applyMatrix4(cam.matrixWorld);
          sm.scale.set(s0, s0, 1); sm.renderOrder = 10;
          sm.visible = k === 0;
          cam.attach(sm); // first-person smoke stays with the viewmodel while the camera kicks
          sm.position.copy(local);
          this._fpVfx.push({ kind: 'smoke', mesh: sm, mat: smMat, age: 0, life: 0.85, s0, op0, delay: k * 0.07, vy: (42 + k * 12) * u, drift: new THREE.Vector3((35 + k * 18) * u, 0, 0), localSmoke: true });
        }
      } catch (e) {}
    }
    if (this.fpTankFlash && this.fpTankGroup && this.fpTankGroup.visible) { this.fpTankFlash.visible = true; this.fpTankFlash.rotation.z = Math.random() * 6.28; }
    if (this.fpMuzzleLight) { this.fpMuzzleLight.color.setHex(w.color || 0x88f0ff); this.fpMuzzleLight.intensity = 3.6; }
    const groundFp = !this.isSpace && this.mode === 'fps';
    if (this.recoil && !groundFp) { this.recoil.kickPitch = w.recoilPitch; this.recoil.fire(this.ads ? 0.55 : 1.0); }
    // v60 Loop 14: visible FPS camera kick — spring impulse sized so the critically damped peak is ~0.034 rad
    // (rifle, hip), small random yaw, ~180 ms return; plus viewmodel kickback. No new materials or lights.
    if (!this.isSpace && this.mode === 'fps') {
      const heavy = w.role === 'rifle' ? 1.0 : 1.5;
      const adsK = this.ads ? 0.72 : 1.0;
      const peak = Math.min(0.04, 0.034 * (heavy > 1 ? 1.15 : 1) * (this.ads ? 0.9 : 1));
      // Bound automatic-fire accumulation so the visible kick stays within the intended range.
      this._rkP = Math.min(this._rkP || 0, 0.012);
      this._rkPV = peak * 23 * Math.E * (1 - this._rkP / 0.04);
      this._rkYV = (Math.random() - 0.5) * 0.7 * adsK;
      this._vmKV = 2.4 * heavy;
    }
    if (this.shake) this.shake.add(this.isSpace ? 0.14 : 0.18);

    // Compute world ray from center of camera crosshair
    const cam = this.game.camera;
    const origin = new THREE.Vector3();
    cam.getWorldPosition(origin);
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).normalize();
    const sp = this.ads ? w.adsSpread : w.spread;
    if (sp > 0) {
      dir.x += (Math.random() - 0.5) * sp;
      dir.y += (Math.random() - 0.5) * sp;
      dir.z += (Math.random() - 0.5) * sp;
      dir.normalize();
    }

    // Muzzle start point for visible 3D tracer
    const start = origin.clone().addScaledVector(dir, 0.9);
    if (this.mode === 'tps' && this.unit.mesh) {
      start.copy(this.unit.pos).add(new THREE.Vector3(0, this.isSpace ? 0 : 1.15, 0)).addScaledVector(dir, 1.1);
    } else if (this.mode === 'fps') {
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
      start.copy(origin).addScaledVector(dir, 0.95).addScaledVector(right, this.ads ? 0 : 0.18).addScaledVector(up, -0.12);
    }

    // Ray-sphere hit check against all live enemy entities (fast, accurate, zero GLB raycast stall)
    let hitEnt = null, hitDist = w.range;
    for (const e of this.game.entities) {
      if (e.dead || e.team === this.unit.team) continue;
      const centerY = e.isSpaceShip ? e.pos.y : (e.pos.y + (e.isBuilding ? 1.8 : 0.9));
      const toE = new THREE.Vector3(e.pos.x - origin.x, centerY - origin.y, e.pos.z - origin.z);
      const proj = toE.dot(dir);
      if (proj < 0.8 || proj > hitDist) continue;
      const perpSq = toE.lengthSq() - proj * proj;
      const rad = (e.r || 1.1) + (this.isSpace ? 1.8 : 0.65);
      if (perpSq <= rad * rad) {
        hitDist = proj;
        hitEnt = e;
      }
    }

    const end = origin.clone().addScaledVector(dir, hitDist);
    // v60 Loop 14: Ground 1P bolt flies from the real muzzle (low-right of the eye) to the crosshair hit point,
    // so it crosses the screen diagonally as a streak instead of projecting as a blob along the view axis.
    if (!this.isSpace && this.mode === 'fps' && this._fpMuzzleW && this.fpWeaponGroup && this.fpWeaponGroup.visible) {
      try { this._spawnFpBolt(this._fpMuzzleW, end, hitEnt); } catch (e) {}
      this._fpMuzzleW = null;
    }
    const tracerStart = start;
    if (this.isSpace) {
      // v56: alternating twin wing-cannon plasma bolts — short 5.2m crisp cyan bolts in Space 1P (no 134m wedges)
      this._wingSide = (this._wingSide || 1) * -1;
      const rightV = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
      const upV = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
      if (this.mode === 'fps') {
        if (!this._fpVfx) this._fpVfx = [];
        const wOrigin = origin.clone()
          .addScaledVector(rightV, this._wingSide * 0.85)
          .addScaledVector(upV, -0.28)
          .addScaledVector(dir, 3.2);
        const boltDir = end.clone().sub(wOrigin).normalize();
        const bLen = 5.2;
        const bGeo = new THREE.CylinderGeometry(0.022, 0.022, bLen, 6, 1, false);
        const bMat = new THREE.MeshBasicMaterial({ color: 0x18ecff, transparent: true, opacity: 0.98, depthWrite: false });
        const bolt = new THREE.Mesh(bGeo, bMat);
        bolt.position.copy(wOrigin).addScaledVector(boltDir, bLen * 0.5);
        bolt.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), boltDir);
        this.game.scene.add(bolt);
        this._fpVfx.push({ kind: 'beam', mesh: bolt, geo: bGeo, mat: bMat, dir: boltDir.clone(), speed: 68, age: 0, life: 0.24, op0: 0.98 });
        const hGeo = new THREE.CylinderGeometry(0.048, 0.048, bLen * 1.04, 6, 1, true);
        const hMat = new THREE.MeshBasicMaterial({ color: 0x26d8ff, transparent: true, opacity: 0.48, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
        const halo = new THREE.Mesh(hGeo, hMat);
        halo.position.copy(bolt.position); halo.quaternion.copy(bolt.quaternion);
        this.game.scene.add(halo);
        this._fpVfx.push({ kind: 'beam', mesh: halo, geo: hGeo, mat: hMat, dir: boltDir.clone(), speed: 68, age: 0, life: 0.24, op0: 0.48 });
      } else {
        // v61 (c): clamp Space 3P plasma bolt streak to <= 7.5m (like 1P's 5.2m bolt), never a 124m rod
        const wStart = this.unit.pos.clone()
          .addScaledVector(rightV, this._wingSide * 1.15)
          .addScaledVector(upV, -0.10)
          .addScaledVector(dir, 1.2);
        const boltDir = end.clone().sub(wStart).normalize();
        const segLen = Math.min(wStart.distanceTo(end), 7.5);
        const wEnd = wStart.clone().addScaledVector(boltDir, segLen);
        this._spawnTracer(wStart, wEnd, w.color || 0x26e8ff, 0.11);
        if (this.game.fx) this.game.fx.muzzle(wStart, dir, false);
      }
    } else if (this.mode !== 'fps') {
      this._spawnTracer(tracerStart, end, w.color, 0.065);
      if (this.game.fx) {
        this.game.fx.muzzle(start, dir, w.role !== 'rifle');
        if (this.game.fx.dust) this.game.fx.dust(tracerStart, 0.18);
      }
    }
    try { audio.play(this.isSpace ? 'cannon' : (w.role === 'rifle' ? 'rifle' : 'cannon'), this.unit.pos); } catch (e) {}

    emit('sf:weapon-fire', { weapon: w.name, mag: this.ammo, magSize: w.magSize });
    emit('sf:weapon-fired', { weapon: w.name, mag: this.ammo, magSize: w.magSize });
    this._emitWeaponState();

    const kickPitch = (this.ads ? 0.008 : 0.015) * (w.role === 'rifle' ? 1.0 : 1.8);
    this.pitch = Math.min(1.2, this.pitch + kickPitch);
    this._recoilRecover = (this._recoilRecover || 0) + kickPitch;

    if (hitEnt) {
      const wasAlive = !hitEnt.dead;
      let isCrit = false, critTag = '';
      if (!hitEnt.isBuilding && !hitEnt.isSpaceShip) {
        if (hitEnt.def && hitEnt.def.armor === 'inf' && end.y > hitEnt.pos.y + 1.12) { isCrit = true; critTag = 'HEADSHOT CRIT'; }
        else if (hitEnt.mesh) {
          const fx = Math.sin(hitEnt.mesh.rotation.y), fz = Math.cos(hitEnt.mesh.rotation.y);
          const dx = hitEnt.pos.x - this.unit.pos.x, dz = hitEnt.pos.z - this.unit.pos.z, dl = Math.hypot(dx, dz) || 1;
          if ((dx * fx + dz * fz) / dl >= 0.5) {
            isCrit = true;
            critTag = (hitEnt.type === 'tank' || (hitEnt.def && hitEnt.def.armor === 'veh')) ? 'REAR FLANK 2×' : 'REAR FLANK +25%';
          }
        }
      }
      if (!critTag && !this.isSpace && (this.unit.pos.y - hitEnt.pos.y) > 1.2) critTag = 'HIGH GROUND +20%';
      if (critTag) emit('sf:combat-callout', { label: critTag, tone: isCrit ? 'crit' : 'tactical' });
      if (!isCrit) isCrit = Math.random() < (this.ads ? 0.28 : 0.14);
      const isVehTarget = !hitEnt.isBuilding && hitEnt.def && hitEnt.def.armor === 'veh';
      const armorScale = (!this.isSpace && w.role === 'rifle' && isVehTarget) ? 0.35 * 0.89 : 1.0;
      const rearMult = (critTag === 'REAR FLANK 2×') ? 2.0 : (isCrit ? 1.6 : 1.0);
      const dmg = w.dmg * armorScale * rearMult;
      this.game.damage(hitEnt, dmg, this.unit, this.unit.team);
      if (this.game.fx) {
        this.game.fx.impact(end, w.role === 'rifle' ? 'bullet' : 'cannon', hitEnt.isBuilding ? 'bld' : (hitEnt.def.armor || 'light'));
        if (w.role !== 'rifle' && !this.isSpace) this.game.fx.explosion(end, 1.35, { debris: 5 });
      }
      if (w.role !== 'rifle' && !this.isSpace) {
        for (const e of this.game.entities) {
          if (e.dead || e.team === this.unit.team || e === hitEnt) continue;
          const sd = Math.hypot(e.pos.x - end.x, e.pos.z - end.z);
          if (sd < 3.2) this.game.damage(e, w.dmg * 0.45 * (1 - sd / 3.2), this.unit, this.unit.team);
        }
      }
      const killed = wasAlive && hitEnt.dead;
      if (this.shake) this.shake.add(killed ? 0.26 : (isCrit ? 0.13 : 0.05));
      emit('sf:hit-confirm', {
        kind: killed ? 'kill' : (isCrit ? 'crit' : 'hit'),
        victim: hitEnt.def ? hitEnt.def.name : hitEnt.type,
        xp: killed ? 100 : (isCrit ? 25 : 10),
      });
    }

    if (this.ammo <= 0) this.startReload();
    return true;
  }

  fireMissile() {
    if (!this.active || !this.isSpace || !this.unit || this.unit.dead || this.missileCd > 0) return false;
    this.missileCd = 1.6;
    const cam = this.game.camera;
    const origin = new THREE.Vector3();
    cam.getWorldPosition(origin);
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).normalize();
    const target = (this.lockedTarget && !this.lockedTarget.dead) ? this.lockedTarget : this._findBestSpaceTarget();

    const mesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.9, 6),
      new THREE.MeshBasicMaterial({ color: 0xff6b38 })
    );
    mesh.position.copy(this.unit.pos).addScaledVector(dir, 2.0);
    this.game.scene.add(mesh);
    emit('sf:combat-callout', { label: 'MISSILE AWAY', tone: 'crit' });
    this.missiles.push({ mesh, pos: mesh.position, vel: dir.clone().multiplyScalar(52), target, life: 4.5, dmg: 65 });
    if (this.shake) this.shake.add(0.25);
    try { audio.play('rocket', this.unit.pos); } catch (e) {}
    emit('sf:weapon-fire', { weapon: 'LOCK-ON MISSILE', missile: true });
    return true;
  }

  // v60: build the ribbon in projected screen space so its width stays consistent at every depth.
  _ribbonGeo(a, b, wA, wB, cam, g = null) {
    const la = a.clone().applyMatrix4(cam.matrixWorldInverse), lb = b.clone().applyMatrix4(cam.matrixWorldInverse);
    const da = Math.max(0.2, -la.z), db = Math.max(0.2, -lb.z);
    const ax = la.x / da, ay = la.y / da, bx = lb.x / db, by = lb.y / db;
    let dx = bx - ax, dy = by - ay;
    const l = Math.hypot(dx, dy);
    if (l < 1e-6) { dx = 1; dy = 0; } else { dx /= l; dy /= l; }
    const k = 2 * Math.tan((cam.fov || 70) * Math.PI / 360) / (innerHeight || 720);
    const vert = (x, y, d, w) => new THREE.Vector3((x - dy * w * k) * d, (y + dx * w * k) * d, -d).applyMatrix4(cam.matrixWorld).toArray();
    const arr = [].concat(vert(ax, ay, da, wA), vert(ax, ay, da, -wA), vert(bx, by, db, wB), vert(bx, by, db, -wB));
    if (g) {
      g.attributes.position.array.set(arr);
      g.attributes.position.needsUpdate = true;
      return g;
    }
    g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    return g;
  }

  _updateFpStreak(v) {
    const cam = this.game.camera;
    cam.updateMatrixWorld(true); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    const muzzle = this.fpMuzzleFlash ? this.fpMuzzleFlash.getWorldPosition(new THREE.Vector3()) : v.from;
    const M = muzzle.clone().applyMatrix4(cam.matrixWorldInverse);
    const T = v.target.clone().applyMatrix4(cam.matrixWorldInverse);
    const visible = M.z < -0.1 && T.z < -0.1;
    v.mesh.visible = visible; v.halo.me.visible = visible;
    if (!visible) return;
    const md = -M.z, td = -T.z;
    const point = (f) => {
      const d = 1 / ((1 - f) / md + f / td);
      const x = (1 - f) * M.x / md + f * T.x / td;
      const y = (1 - f) * M.y / md + f * T.y / td;
      return new THREE.Vector3(x * d, y * d, -d).applyMatrix4(cam.matrixWorld);
    };
    // Progress in screen space: a linear world-space bolt reaches the crosshair almost immediately.
    const t = Math.min(1, v.age / v.flight);
    const head = Math.min(1, 0.35 + t / 0.65 * 0.65);
    const tail = t <= 0.55 ? 0 : Math.min(0.88, (t - 0.55) / 0.45 * 0.88);
    const A = point(tail), B = point(head);
    this._ribbonGeo(A, B, tail > 0 ? 1.5 : 2.8, 4.2, cam, v.geo);
    this._ribbonGeo(A, B, tail > 0 ? 5 : 8, 12, cam, v.halo.geo);
    const fade = v.age <= v.flight ? 1 : Math.max(0, 1 - (v.age - v.flight) / (v.life - v.flight));
    v.mat.opacity = fade; v.halo.mat.opacity = 0.55 * fade;
  }

  _spawnFpBolt(muzzle, hitPoint, hitEnt) {
    if (!this._fpVfx) this._fpVfx = [];
    const cam = this.game.camera;
    const fwd = new THREE.Vector3(); cam.getWorldDirection(fwd).normalize();
    const m = muzzle.clone();
    let target = hitPoint.clone();
    if (target.distanceTo(m) < 6) target = cam.getWorldPosition(new THREE.Vector3()).addScaledVector(fwd, 40);
    const bdir = target.clone().sub(m).normalize();
    const dist = m.distanceTo(target);
    const flight = 0.28, life = 0.36;
    cam.updateMatrixWorld(true); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    const mk = (color, op, order) => {
      const geo = this._ribbonGeo(m, m.clone().lerp(target, 0.02), 1, 1, cam);
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
      const me = new THREE.Mesh(geo, mat); me.frustumCulled = false; me.renderOrder = order;
      this.game.scene.add(me);
      return { geo, mat, me };
    };
    const halo = mk(0x22d8ff, 0.55, 11);
    const core = mk(0xf4ffff, 1.0, 12);
    const v = { kind: 'streak', mesh: core.me, geo: core.geo, mat: core.mat, halo, from: m, target, dir: bdir, dist, speed: dist / flight, flight, age: 0, life, op0: 1.0 };
    this._fpVfx.push(v);
    this._updateFpStreak(v);
    if (hitEnt || dist < 89) {
      const sMat = new THREE.SpriteMaterial({ map: this.fpMuzzleFlash && this.fpMuzzleFlash.material ? this.fpMuzzleFlash.material.map : null, color: hitEnt ? 0xffd28a : 0xb8f6ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
      const sp = new THREE.Sprite(sMat);
      sp.position.copy(target);
      const size = Math.max(0.9, Math.min(3.5, dist * 0.035));
      sp.scale.set(size, size, 1); sp.visible = false; sp.renderOrder = 12;
      this.game.scene.add(sp);
      this._fpVfx.push({ kind: 'smoke', mesh: sp, mat: sMat, age: 0, life: 0.22, s0: size, op0: 0.95, delay: flight, vy: 0, spark: true });
    }
  }

  _spawnTracer(start, end, colorHex, thickness) {
    const dist = start.distanceTo(end);
    if (dist < 0.2) return;
    const geo = new THREE.CylinderGeometry(thickness * 0.36, thickness * 0.36, dist, 6);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.98, blending: THREE.AdditiveBlending, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat);
    const haloGeo = new THREE.CylinderGeometry(thickness * 1.18, thickness * 1.18, dist, 6);
    haloGeo.rotateX(Math.PI / 2);
    const haloMat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    mesh.add(halo);
    mesh.position.copy(start).lerp(end, 0.5);
    mesh.lookAt(end);
    this.game.scene.add(mesh);
    this.tracers.push({ mesh, mat, geo, haloMat, haloGeo, life: 0.16, maxLife: 0.16 });
  }

  _findBestSpaceTarget() {
    if (!this.unit) return null;
    const cam = this.game.camera;
    const origin = new THREE.Vector3();
    cam.getWorldPosition(origin);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).normalize();
    let best = null, bestScore = Infinity;
    for (const e of this.game.entities) {
      if (e.dead || e.team === this.unit.team) continue;
      const to = new THREE.Vector3().subVectors(e.pos, origin);
      const d = to.length();
      if (d > 170 || d < 2) continue;
      const dot = to.normalize().dot(fwd);
      if (dot < 0.65) continue;
      const score = (1 - dot) * 140 + d * 0.35;
      if (score < bestScore) { bestScore = score; best = e; }
    }
    return best;
  }

  cycleSpaceTarget() {
    if (!this.unit) return;
    const enemies = this.game.entities.filter(e => !e.dead && e.team !== this.unit.team);
    if (!enemies.length) { this.lockedTarget = null; return; }
    const idx = enemies.indexOf(this.lockedTarget);
    this.lockedTarget = enemies[(idx + 1) % enemies.length];
    this.lockProgress = 0.5;
  }

  onUnitDamaged(ent, amount, attacker) {
    if (!this.active || ent !== this.unit) return;
    let angle = 0;
    if (attacker && attacker.pos) {
      const dx = attacker.pos.x - ent.pos.x;
      const dz = attacker.pos.z - ent.pos.z;
      const worldAng = Math.atan2(dx, dz);
      angle = ((worldAng - this.yaw) * 180 / Math.PI + 360) % 360;
    }
    if (this.shake) this.shake.add(clamp(amount / 45, 0.2, 0.75));
    emit('sf:damage-taken', { angle, amount: Math.round(amount), hp: Math.round(ent.hp), shield: this.isSpace ? Math.round(ent.hp) : 0 });
    emit('sf:health-changed', { hp: Math.round(ent.hp), maxHp: Math.round(ent.maxHp), shield: this.isSpace ? Math.round(ent.hp) : 0 });
  }

  update(dt) {
    // Update live tracers & homing missiles even if player just switched back to Aerial
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      const alpha = Math.max(0, t.life / t.maxLife);
      t.mat.opacity = alpha;
      if (t.haloMat) t.haloMat.opacity = alpha * 0.38;
      if (t.life <= 0) {
        this.game.scene.remove(t.mesh);
        t.geo.dispose();
        t.mat.dispose();
        if (t.haloGeo) t.haloGeo.dispose();
        if (t.haloMat) t.haloMat.dispose();
        this.tracers.splice(i, 1);
      }
    }
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.life -= dt;
      if (m.target && !m.target.dead) {
        const desired = new THREE.Vector3().subVectors(m.target.pos, m.pos).normalize().multiplyScalar(58);
        m.vel.lerp(desired, Math.min(1, dt * 6));
      }
      m.pos.addScaledVector(m.vel, dt);
      m.mesh.lookAt(m.pos.clone().add(m.vel));
      let hit = false;
      if (m.target && !m.target.dead && m.pos.distanceTo(m.target.pos) < (m.target.r || 1.5) + 2.2) {
        this.game.damage(m.target, m.dmg, this.unit, this.game.me);
        if (this.game.fx) this.game.fx.impact(m.pos, 'rocket', 'heavy');
        emit('sf:hit-confirm', { kind: m.target.dead ? 'kill' : 'crit', victim: m.target.def ? m.target.def.name : m.target.type, xp: m.target.dead ? 120 : 35 });
        hit = true;
      }
      if (hit || m.life <= 0) {
        this.game.scene.remove(m.mesh);
        this.missiles.splice(i, 1);
      }
    }

    if (!this.active) return;

    // v61 P4: 2.5s death cam on possessed unit death, then take over nearest same-class unit or return to RTS
    if (this._deathCamT > 0) {
      this._deathCamT -= dt;
      const cam = this.game.camera;
      if (cam && this._deadPos) {
        const p = 1 - Math.max(0, this._deathCamT) / 2.5;
        const ang = this.yaw + p * 0.9;
        const dist = 5.5 + p * 5.0;
        cam.position.set(this._deadPos.x + Math.sin(ang) * dist, this._deadPos.y + 3.2 + p * 4.5, this._deadPos.z + Math.cos(ang) * dist);
        cam.lookAt(this._deadPos.x, this._deadPos.y + 0.8, this._deadPos.z);
      }
      if (this._deathCamT <= 0) {
        this._deathCamT = 0;
        const next = this._findNearestSameClass(this._deadType, this._deadPos);
        if (next) this._possessUnit(next);
        else this._exitToAerial();
      }
      return;
    }
    if (!this.unit || this.unit.dead) {
      if (this.unit && this.unit.dead) {
        this._deathCamT = 2.5;
        this._deadPos = this.unit.pos ? this.unit.pos.clone() : this.game.camTarget.clone();
        this._deadType = this.unit.type;
        this.firing = false;
        this.ads = false;
        this.reloading = false;
        this.unit.dcControlled = false;
        if (this.fpWeaponGroup) this.fpWeaponGroup.visible = false;
        if (this.fpTankGroup) this.fpTankGroup.visible = false;
        return;
      }
      this._exitToAerial();
      return;
    }

    const k = this.game.keys;
    const u = this.unit;

    // Arrow-key aim fallback (always works even without PointerLock)
    const turnSpeed = 1.9;
    if (k.ArrowLeft) this.yaw += turnSpeed * dt;
    if (k.ArrowRight) this.yaw -= turnSpeed * dt;
    if (k.ArrowUp) this.pitch = clamp(this.pitch + 1.4 * dt, -1.2, 1.2);
    if (k.ArrowDown) this.pitch = clamp(this.pitch - 1.4 * dt, -1.2, 1.2);

    // Cooldowns & reload
    if (this.fireCd > 0) this.fireCd -= dt;
    if (this.missileCd > 0) this.missileCd -= dt;
    if (this._muzzleT > 0) {
      this._muzzleT -= dt;
      if (this.fpMuzzleLight) this.fpMuzzleLight.intensity = Math.max(0, (this._muzzleT / 0.085) * 3.8);
      if (this._muzzleT <= 0) {
        if (this.fpMuzzleFlash) this.fpMuzzleFlash.visible = false;
        if (this.fpTankFlash) this.fpTankFlash.visible = false;
        if (this.fpMuzzleLight) this.fpMuzzleLight.intensity = 0;
      }
    }
    if (this.reloading) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        this.reloading = false;
        const need = this.weapon.magSize - this.ammo;
        const take = Math.min(need, this.reserve);
        this.ammo += take;
        this.reserve = Math.max(0, this.reserve - take);
        this._emitWeaponState();
      }
    }
    if (this.firing && !this.reloading && this.fireCd <= 0) {
      this.tryFire();
    }

    // Movement: Ground vs Space 6-DOF
    if (this.isSpace) {
      this._updateSpaceFlight(dt, k, u);
    } else {
      this._updateGroundMove(dt, k, u);
    }

    // Camera placement & feel
    this._updateCamera(dt, u);

    // Periodic HUD telemetry sync (~20 Hz)
    this._hudSyncT += dt;
    if (this._hudSyncT >= 0.05) {
      this._hudSyncT = 0;
      const heading = ((-this.yaw * 180 / Math.PI) % 360 + 360) % 360;
      emit('sf:heading', { heading });
      if (this._lastHp !== u.hp) {
        this._lastHp = u.hp;
        emit('sf:health-changed', { hp: Math.round(u.hp), maxHp: Math.round(u.maxHp), shield: this.isSpace ? Math.round(u.hp) : 0 });
      }
      if (this.isSpace) {
        this._emitSpaceTelemetry(u);
      }
    }
  }

  _updateGroundMove(dt, k, u) {
    const fwdIn = (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0);
    const strIn = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0);
    const sprintNow = !!(k.ShiftLeft || k.ShiftRight) && fwdIn > 0 && !this.crouching && !this.ads;
    if (sprintNow !== this.sprinting) { this.sprinting = sprintNow; this._emitAimState(); }

    const baseSpd = Math.max(8.5, (u.def.speed || 7) * 1.45);
    const spd = baseSpd * (this.sprinting ? 1.55 : this.crouching ? 0.55 : this.ads ? 0.68 : 1.0);

    // Forward vector from yaw (in Three.js camera looks down -Z when yaw = 0)
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    let vx = fx * fwdIn + rx * strIn;
    let vz = fz * fwdIn + rz * strIn;
    const mag = Math.hypot(vx, vz);
    if (mag > 0.001) {
      vx = (vx / mag) * spd;
      vz = (vz / mag) * spd;
      this.bobT += dt * (this.sprinting ? 12 : 8.5);
    }
    this.speed = mag > 0.001 ? spd : 0;

    const nx = clamp(u.pos.x + vx * dt, -88, 88);
    const nz = clamp(u.pos.z + vz * dt, -88, 88);
    const groundY = heightAt(nx, nz);

    if (!this.grounded) {
      this.vy -= 19.5 * dt;
      u.pos.y += this.vy * dt;
      if (u.pos.y <= groundY) {
        u.pos.y = groundY;
        this.vy = 0;
        this.grounded = true;
      }
    } else {
      u.pos.y = groundY;
    }
    u.pos.x = nx;
    u.pos.z = nz;

    // Face unit along aim yaw (models face +Z, camera looks -Z)
    if (u.mesh) u.mesh.rotation.y = this.yaw + Math.PI;
    this.game.camTarget.set(u.pos.x, 0, u.pos.z);
  }

  _updateSpaceFlight(dt, k, u) {
    const fwdIn = (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0);
    const strIn = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0);
    const upIn = (k.Space ? 1 : 0) - (k.KeyC ? 1 : 0);
    const rollIn = (k.KeyQ ? 1 : 0) - (k.KeyE ? 1 : 0);

    const yawVel = this._prevSpaceYaw !== undefined ? (this.yaw - this._prevSpaceYaw) / Math.max(0.016, dt) : 0;
    this._prevSpaceYaw = this.yaw;
    if (rollIn !== 0) {
      this.roll = clamp(this.roll + rollIn * 1.9 * dt, -1.15, 1.15);
    } else {
      const targetBank = clamp(-strIn * 0.38 + clamp(yawVel * 0.22, -0.35, 0.35), -0.58, 0.58);
      this.roll += (targetBank - this.roll) * Math.min(1, dt * 5.2);
    }

    const boosting = !!(k.ShiftLeft || k.ShiftRight) && this.boost > 0.05;
    if (boosting) this.boost = Math.max(0, this.boost - dt * 0.38);
    else this.boost = Math.min(1, this.boost + dt * 0.22);
    this.sprinting = boosting;

    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, this.yaw, this.roll, 'YXZ'));
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);

    const baseCruise = 11;
    const thrust = (baseCruise + fwdIn * 16) * (boosting ? 1.85 : 1.0);
    const vel = new THREE.Vector3()
      .addScaledVector(fwd, thrust)
      .addScaledVector(right, strIn * 14)
      .addScaledVector(up, upIn * 12);

    u.pos.x = clamp(u.pos.x + vel.x * dt, -92, 92);
    u.pos.y = clamp(u.pos.y + vel.y * dt, -16, 48);
    u.pos.z = clamp(u.pos.z + vel.z * dt, -92, 92);
    this.speed = vel.length();

    if (u.mesh) {
      // Ship meshes point along +Z, so rotate 180 deg around Y from camera quat
      const shipQ = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
      u.mesh.quaternion.copy(shipQ);
    }
    this.game.camTarget.set(u.pos.x, 0, u.pos.z);

    // Auto target acquisition in forward cone
    const best = this._findBestSpaceTarget();
    if (best) {
      if (this.lockedTarget !== best) { this.lockedTarget = best; this.lockProgress = 0.2; }
      this.lockProgress = Math.min(1, this.lockProgress + dt * 0.9);
    } else if (this.lockedTarget && this.lockedTarget.dead) {
      this.lockedTarget = null;
      this.lockProgress = 0;
    }
  }

  _updateCamera(dt, u) {
    const cam = this.game.camera;
    const rec = this.recoil ? this.recoil.update(dt) : { pitch: 0, yaw: 0 };
    const shRaw = this.shake ? this.shake.update(dt) : null;
    const sh = shRaw ? { x: shRaw.offset.x, y: shRaw.offset.y, z: shRaw.offset.z, roll: shRaw.rot.roll } : { x: 0, y: 0, z: 0, roll: 0 };

    if (this._rkPV || this._rkP || this._rkYV || this._rkY) {
      const w0 = 23, e = Math.exp(-w0 * dt); // peak at 1/w0 ~43 ms, ~5% left at 180 ms
      let b = this._rkPV + w0 * (this._rkP || 0); this._rkP = ((this._rkP || 0) + b * dt) * e; this._rkPV = (this._rkPV - w0 * b * dt) * e;
      b = this._rkYV + w0 * (this._rkY || 0); this._rkY = ((this._rkY || 0) + b * dt) * e; this._rkYV = (this._rkYV - w0 * b * dt) * e;
      if (Math.abs(this._rkP) < 1e-5 && Math.abs(this._rkPV) < 1e-4) { this._rkP = 0; this._rkPV = 0; }
      if (Math.abs(this._rkY) < 1e-5 && Math.abs(this._rkYV) < 1e-4) { this._rkY = 0; this._rkYV = 0; }
    }
    const effYaw = this.yaw + rec.yaw + (this._rkY || 0);
    // Keep the existing aim recoil, but replace its visible Ground 1P camera motion with the new spring.
    const effPitch = clamp(this.pitch + rec.pitch + (this._rkP || 0) - ((!this.isSpace && this.mode === 'fps') ? (this._recoilRecover || 0) : 0), -1.25, 1.25);
    const effRoll = (this.isSpace ? this.roll : 0) + sh.roll;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(effPitch, effYaw, effRoll, 'YXZ'));

    // Dynamic FOV
    if (this.fovRig) {
      const fov = this.fovRig.step(dt, { ads: this.ads, sprint: this.sprinting });
      if (Number.isFinite(fov) && Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
    }

    const desiredPos = new THREE.Vector3();
    if (this.mode === 'fps') {
      const eyeH = this.isSpace ? 0.35 : (this.crouching ? 1.05 : 1.62);
      desiredPos.set(u.pos.x, u.pos.y + eyeH, u.pos.z);
    } else {
      // v49 Loop 2: AAA 3rd-person chase camera framing (soldier & starfighter centered cleanly)
      const armDist = this.isSpace ? 9.8 : (this.ads ? 3.4 : 5.0);
      const back = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
      // Anchor pivot at unit chest/hull so positive/negative pitch orbits the unit instead of pushing it off-screen
      const pivotY = this.isSpace ? 0.85 : 1.35;
      const shoulder = this.isSpace ? 0 : (this.ads ? 0.62 : 0.78);
      desiredPos.set(u.pos.x, u.pos.y + pivotY, u.pos.z)
        .addScaledVector(back, armDist)
        .addScaledVector(right, shoulder);
      if (this.isSpace) {
        desiredPos.y += 0.45;
        // Keep chase camera cleanly clear of Orbital Station / large ship hulls
        for (const e of this.game.entities) {
          if (e.dead || e === u || !e.isBuilding) continue;
          const dx = desiredPos.x - e.pos.x, dy = desiredPos.y - e.pos.y, dz = desiredPos.z - e.pos.z;
          const minClear = Math.max(20, (e.r || 6.5) + 14.0);
          const d = Math.hypot(dx, dy, dz);
          if (d < minClear && d > 0.01) {
            const push = (minClear - d) / d;
            desiredPos.x += dx * push;
            desiredPos.y += dy * push + 2.5;
            desiredPos.z += dz * push;
          }
        }
      } else {
        desiredPos.y += 0.35;
        const minH = heightAt(desiredPos.x, desiredPos.z) + 0.85;
        if (desiredPos.y < minH) desiredPos.y = minH;
      }
    }

    // Smooth entry dive interpolation
    if (this.dive && this.dive.active) {
      const d = this.dive.update(dt);
      const out = { x: 0, y: 0, z: 0 };
      this.dive.sample(this._diveFrom, desiredPos, d.e, out);
      cam.position.set(out.x + sh.x, out.y + sh.y, out.z + sh.z);
    } else {
      cam.position.set(desiredPos.x + sh.x, desiredPos.y + sh.y, desiredPos.z + sh.z);
    }
    cam.quaternion.copy(q);

    if (this._recoilRecover > 0.0002) {
      const rec = Math.min(this._recoilRecover, dt * 0.095);
      this.pitch = Math.max(-1.2, this.pitch - rec);
      this._recoilRecover -= rec;
    }
    // Animate 1st-person weapon bob, ADS centering, recoil kickback, reload dip
    if (this.mode === 'fps' && this.fpTankGroup && this.fpTankGroup.visible && !this.isSpace) {
      this.kickZ *= Math.max(0, 1 - dt * 12);
      this.fpTankGroup.position.z = this.kickZ * 1.6;
    }
    if (this.mode === 'fps' && this.fpWeaponGroup && this.fpWeaponGroup.visible && !this.isSpace) {
      this.kickZ *= Math.max(0, 1 - dt * 16);
      const bobX = Math.cos(this.bobT) * (this.ads ? 0.004 : 0.014);
      const bobY = Math.abs(Math.sin(this.bobT)) * (this.ads ? 0.004 : 0.016);
      const targetX = this.ads ? 0.0 : 0.155;
      const targetY = this.reloading ? -0.36 : (this.ads ? -0.085 : -0.088);
      const targetZ = (this.ads ? -0.25 : -0.33) + this.kickZ;
      const prevVk = this._vmApplied || 0;
      this.fpWeaponGroup.position.z -= prevVk;
      this.fpWeaponGroup.position.y -= prevVk * 0.3;
      this.fpWeaponGroup.position.x += (targetX + bobX - this.fpWeaponGroup.position.x) * Math.min(1, dt * 14);
      this.fpWeaponGroup.position.y += (targetY - bobY - this.fpWeaponGroup.position.y) * Math.min(1, dt * 14);
      this.fpWeaponGroup.position.z += (targetZ - this.fpWeaponGroup.position.z) * Math.min(1, dt * 18);
      if (this._vmKV || this._vmK) {
        const w1 = 22, e1 = Math.exp(-w1 * dt);
        const bb = (this._vmKV || 0) + w1 * (this._vmK || 0);
        this._vmK = ((this._vmK || 0) + bb * dt) * e1; this._vmKV = ((this._vmKV || 0) - w1 * bb * dt) * e1;
        if (Math.abs(this._vmK) < 1e-5 && Math.abs(this._vmKV) < 1e-4) { this._vmK = 0; this._vmKV = 0; }
      }
      const vk = Math.max(0, this._vmK || 0);
      this._vmApplied = vk;
      this.fpWeaponGroup.position.z += vk;
      this.fpWeaponGroup.position.y += vk * 0.3;
      this.fpWeaponGroup.rotation.x = this.reloading ? -0.55 : (this.kickZ * 1.4 + vk * 2.4);
      this.fpWeaponGroup.rotation.z = vk * 0.8;
    }

    // v52: advance sim-time 1P tracer beams & muzzle smoke puffs
    if (this._fpVfx && this._fpVfx.length) {
      const sdt = Math.min(dt, 0.05);
      for (let i = this._fpVfx.length - 1; i >= 0; i--) {
        const v = this._fpVfx[i]; v.age += sdt;
        if (v.delay && v.age < v.delay) continue;
        if (v.delay && !v.mesh.visible) { v.mesh.visible = true; }
        const f = v.delay ? (v.age - v.delay) / v.life : v.age / v.life;
        if (f >= 1) {
          if (v.halo) { this.game.scene.remove(v.halo.me); v.halo.geo.dispose(); v.halo.mat.dispose(); }
          this.game.scene.remove(v.mesh);
          if (v.geo) v.geo.dispose();
          if (v.mat) v.mat.dispose();
          if (v.extraGeo) v.extraGeo.dispose();
          if (v.extraMat) v.extraMat.dispose();
          this._fpVfx.splice(i, 1);
          continue;
        }
        if (v.kind === 'streak') {
          this._updateFpStreak(v);
        } else if (v.kind === 'smoke') {
          v.mesh.position.y += v.vy * sdt;
          if (v.drift) v.mesh.position.addScaledVector(v.drift, sdt);
          const sc = v.spark ? v.s0 * (1 + f * 1.2) : v.s0 * (1 + f * 0.9);
          v.mesh.scale.set(sc, sc, 1);
          v.mat.opacity = v.op0 * (1 - f);
        } else {
          if (v.dir && v.speed) v.mesh.position.addScaledVector(v.dir, v.speed * sdt);
          v.mat.opacity = v.op0 * (1 - f);
        }
      }
    }

    // v52: hide squadmates within 5.2m of 1P camera so arms/shoulders never clip the rifle view
    if (!this._fpCulled) this._fpCulled = new Set();
    if (this.mode === 'fps' && !this.isSpace && this.game && this.game.entities) {
      const cp = this.game.camera.position;
      for (const e of this.game.entities) {
        if (!e || !e.mesh || e === this.unit || e.isBuilding) continue;
        const d2 = (e.pos.x - cp.x) ** 2 + (e.pos.z - cp.z) ** 2;
        if (d2 < 27.04) {
          if (e.mesh.visible) { e.mesh.visible = false; this._fpCulled.add(e); }
        } else if (this._fpCulled.has(e)) {
          e.mesh.visible = true; this._fpCulled.delete(e);
        }
      }
    } else if (this._fpCulled.size) {
      for (const e of this._fpCulled) { if (e && e.mesh) e.mesh.visible = true; }
      this._fpCulled.clear();
    }
    audio.setListener(u.pos.x, u.pos.z, this.mode === 'fps' ? 8 : 16);
    audio.tick();
  }

  _emitSpaceTelemetry(u) {
    const hpPct = clamp(u.hp / Math.max(1, u.maxHp), 0, 1);
    const shipPayload = {
      shield: hpPct,
      hull: hpPct,
      throttle: clamp(this.speed / 35, 0, 1),
      boost: this.boost,
      boostCharge: this.boost,
      speed: Math.round(this.speed * 14),
      altitude: Math.round((u.pos.y + 20) * 18),
      pitch: Math.round(this.pitch * 57.3),
      roll: Math.round(this.roll * 57.3),
      capacitor: clamp(this.ammo / (this.weapon ? this.weapon.magSize : 60), 0, 1),
    };
    emit('sf:ship-state', shipPayload);
    emit('sf:space-telemetry', shipPayload);

    if (this.lockedTarget && !this.lockedTarget.dead) {
      const p = this.game.project(this.lockedTarget.pos, 0);
      const onScreen = p.z < 1 && p.x >= 0 && p.x <= innerWidth && p.y >= 0 && p.y <= innerHeight;
      const dist = Math.round(u.pos.distanceTo(this.lockedTarget.pos) * 12);
      const leadPayload = {
        x: Math.round(p.x - innerWidth * 0.5),
        y: Math.round(p.y - innerHeight * 0.5),
        name: this.lockedTarget.def ? this.lockedTarget.def.name : 'HOSTILE',
        distance: dist,
        locked: this.lockProgress >= 0.95,
        lockProgress: this.lockProgress,
        visible: onScreen,
        offscreen: !onScreen,
      };
      emit('sf:target-lead', leadPayload);
      emit('sf:target-lock', leadPayload);
    } else {
      emit('sf:target-lead', { visible: false, locked: false, lockProgress: 0 });
    }
  }

  _showC4Banner(text) {
    let el = document.getElementById('sfC4Prompt');
    if (!el) {
      el = document.createElement('div');
      el.id = 'sfC4Prompt';
      el.style.cssText = 'position:fixed;left:50%;bottom:138px;transform:translateX(-50%);z-index:26;pointer-events:none;padding:6px 14px;border-radius:4px;background:rgba(12,18,28,0.82);border:1px solid rgba(245,158,11,0.75);color:#fde68a;font:600 12px/1.2 Rajdhani,Orbitron,sans-serif;letter-spacing:0.12em;text-transform:uppercase;box-shadow:0 4px 16px rgba(0,0,0,0.45);transition:opacity .18s ease;';
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.style.opacity = '1';
    clearTimeout(this._c4PromptTimer);
    this._c4PromptTimer = setTimeout(() => { if (el) el.style.opacity = '0'; }, 2200);
  }

  _exposeHook() {
    window.__SF_DC = {
      setMode: m => this.setMode(m),
      getMode: () => this.mode,
      isSpaceMode: () => this.isSpace,
      possessNearest: () => {
        const u = this.pickUnit();
        return u ? { id: u.id, type: u.type, name: u.def.name } : null;
      },
      fireOnce: () => this.tryFire(),
      aimAt: (x, z, pitch = -0.06) => {
        if (!this.unit) return false;
        const dx = x - this.unit.pos.x, dz = z - this.unit.pos.z;
        this.yaw = Math.atan2(-dx, -dz);
        this.pitch = pitch;
        if (this.unit.mesh) this.unit.mesh.rotation.y = this.yaw + Math.PI;
        return true;
      },
      getState: () => ({
        mode: this.mode,
        space: this.isSpace,
        unitId: this.unit ? this.unit.id : null,
        unitType: this.unit ? this.unit.type : null,
        ammo: this.ammo,
        magSize: this.weapon ? this.weapon.magSize : 0,
        hp: this.unit ? Math.round(this.unit.hp) : 0,
        maxHp: this.unit ? Math.round(this.unit.maxHp) : 0,
      }),
    };
  }
}

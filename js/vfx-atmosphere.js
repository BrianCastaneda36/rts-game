// vfx-atmosphere.js — AAA Battlefield Sky Dome, Volumetric Sunbeams, Atmospheric Motes,
// Holographic Era Rings, Molten Starfall Craters, and Space Nebula/Starfield/Gas-Giant VFX.
// 100% WebGLRenderer + WebGPURenderer safe (standard Three.js materials + procedural CanvasTextures, zero raw ShaderMaterial).
import { THREE } from './T.js';

function seededRand(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

/** Crisp radial soft-glow dot texture (replaces square WebGL points). */
export function makeGlowDotTexture(size = 64, coreStop = 0.22, crossGlint = false) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(coreStop, 'rgba(255,255,255,0.88)');
  g.addColorStop(0.55, 'rgba(210,235,255,0.28)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  if (crossGlint) {
    ctx.save();
    ctx.translate(c, c);
    for (let a = 0; a < 2; a++) {
      const lg = ctx.createLinearGradient(-c, 0, c, 0);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.45, 'rgba(255,255,255,0.55)');
      lg.addColorStop(0.5, 'rgba(255,255,255,0.95)');
      lg.addColorStop(0.55, 'rgba(255,255,255,0.55)');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(-c, -1.2, size, 2.4);
      ctx.rotate(Math.PI / 2);
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Procedural 2048x1024 AAA alien-world golden-dusk sky dome with clouds, solar corona, distant ringed moon & mountain horizon. */
function makeGroundSkyTexture() {
  const W = 2048, H = 1024;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  const rand = seededRand(90210);

  // Smooth zenith -> golden-dusk horizon -> atmospheric lower mist (no hard equator seam)
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0.00, '#071326');
  sky.addColorStop(0.18, '#0f2746');
  sky.addColorStop(0.33, '#214872');
  sky.addColorStop(0.43, '#4d7aa3');
  sky.addColorStop(0.478, '#a8b7c4');
  sky.addColorStop(0.502, '#ebd2ae');
  sky.addColorStop(0.530, '#a8b6c2');
  sky.addColorStop(0.590, '#5a7086');
  sky.addColorStop(0.750, '#223244');
  sky.addColorStop(1.00, '#0e1620');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // High-altitude zenith stars
  for (let i = 0; i < 320; i++) {
    const x = rand() * W, y = rand() * H * 0.28;
    const a = (1 - y / (H * 0.28)) * (0.28 + rand() * 0.45);
    const r = 0.6 + rand() * 1.1;
    ctx.fillStyle = `rgba(220,238,255,${a.toFixed(3)})`;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }

  // Distant ringed alien moon
  const mx = W * 0.24, my = H * 0.24, mr = 50;
  ctx.save();
  const mHalo = ctx.createRadialGradient(mx, my, mr * 0.7, mx, my, mr * 2.2);
  mHalo.addColorStop(0, 'rgba(130,190,255,0.22)');
  mHalo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = mHalo;
  ctx.beginPath(); ctx.arc(mx, my, mr * 2.2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.clip();
  const mGrad = ctx.createLinearGradient(mx - mr, my - mr, mx + mr, my + mr);
  mGrad.addColorStop(0, 'rgba(195,222,248,0.62)');
  mGrad.addColorStop(0.55, 'rgba(72,108,152,0.42)');
  mGrad.addColorStop(1, 'rgba(18,32,56,0.16)');
  ctx.fillStyle = mGrad;
  ctx.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
  ctx.restore();
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(-0.32);
  ctx.strokeStyle = 'rgba(196,224,250,0.32)';
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.ellipse(0, 0, mr * 2.15, mr * 0.40, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,225,185,0.18)';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.ellipse(0, 0, mr * 2.52, mr * 0.46, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();

  // Solar corona aligned with sun direction
  const sx = W * 0.62, sy = H * 0.37;
  const corona = ctx.createRadialGradient(sx, sy, 10, sx, sy, 420);
  corona.addColorStop(0.00, 'rgba(255,252,238,0.98)');
  corona.addColorStop(0.06, 'rgba(255,232,188,0.78)');
  corona.addColorStop(0.20, 'rgba(255,196,132,0.34)');
  corona.addColorStop(0.48, 'rgba(230,152,98,0.12)');
  corona.addColorStop(1.00, 'rgba(0,0,0,0)');
  ctx.fillStyle = corona;
  ctx.fillRect(sx - 420, sy - 420, 840, 840);

  // Smooth multi-puff volumetric cloud banks (zero horizontal banding)
  const drawCloud = (cx, cy, span, thick, nearSun) => {
    const puffs = 12;
    for (let i = 0; i < puffs; i++) {
      const t = (i / (puffs - 1)) - 0.5;
      const px = cx + t * span;
      const py = cy + Math.sin(i * 2.1) * thick * 0.25;
      const r = thick * (0.65 + (1 - Math.abs(t) * 1.4) * 0.7);
      if (r <= 4) continue;
      const sg = ctx.createRadialGradient(px, py + r * 0.22, 0, px, py + r * 0.22, r * 1.4);
      sg.addColorStop(0, `rgba(62,86,118,${(0.07 + (1 - nearSun) * 0.08).toFixed(3)})`);
      sg.addColorStop(1, 'rgba(62,86,118,0)');
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.arc(px, py + r * 0.22, r * 1.4, 0, Math.PI * 2); ctx.fill();

      const lg = ctx.createRadialGradient(px - r * 0.14, py - r * 0.16, 0, px, py, r * 1.3);
      lg.addColorStop(0, `rgba(255,${Math.round(218 + nearSun * 28)},${Math.round(182 + nearSun * 30)},${(0.10 + nearSun * 0.18).toFixed(3)})`);
      lg.addColorStop(0.55, `rgba(218,205,196,${(0.05 + nearSun * 0.08).toFixed(3)})`);
      lg.addColorStop(1, 'rgba(218,205,196,0)');
      ctx.fillStyle = lg;
      ctx.beginPath(); ctx.arc(px, py, r * 1.3, 0, Math.PI * 2); ctx.fill();
    }
  };
  for (let i = 0; i < 20; i++) {
    const cx = rand() * W;
    const cy = H * (0.29 + rand() * 0.16);
    const span = 180 + rand() * 340;
    const thick = 22 + rand() * 34;
    const nearSun = Math.max(0, 1 - Math.abs(cx - sx) / 560);
    drawCloud(cx, cy, span, thick, nearSun);
    if (cx < span) drawCloud(cx + W, cy, span, thick, nearSun);
    if (cx > W - span) drawCloud(cx - W, cy, span, thick, nearSun);
  }

  // Crisp multi-ridge mountain silhouettes seated smoothly at the horizon
  const drawRidge = (baseY, amp, freqA, freqB, phase, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, baseY + 70);
    for (let x = 0; x <= W; x += 4) {
      const a = (x / W) * Math.PI * 2;
      const ridge = Math.sin(a * freqA + phase) * 0.48
        + Math.sin(a * freqB + phase * 1.6) * 0.30
        + Math.abs(Math.sin(a * (freqB * 1.5) + phase * 0.7)) * 0.22;
      ctx.lineTo(x, baseY - Math.max(0, ridge + 0.52) * amp);
    }
    ctx.lineTo(W, baseY + 70);
    ctx.closePath();
    ctx.fill();
  };
  drawRidge(H * 0.514, 38, 3, 7, 0.4, 'rgba(70,92,118,0.40)');
  drawRidge(H * 0.518, 22, 5, 11, 2.1, 'rgba(40,56,76,0.56)');

  // Soft horizon atmospheric veil blending mountain bases into mist
  const veil = ctx.createLinearGradient(0, H * 0.490, 0, H * 0.560);
  veil.addColorStop(0, 'rgba(235,210,174,0)');
  veil.addColorStop(0.42, 'rgba(204,196,184,0.34)');
  veil.addColorStop(1, 'rgba(116,138,158,0)');
  ctx.fillStyle = veil;
  ctx.fillRect(0, H * 0.490, W, H * 0.070);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  return tex;
}

/** Procedural soft-edged volumetric sunbeam gradient texture. */
function makeSunbeamTexture() {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 256;
  const ctx = cv.getContext('2d');
  const gx = ctx.createLinearGradient(0, 0, 128, 0);
  gx.addColorStop(0, 'rgba(255,226,178,0)');
  gx.addColorStop(0.5, 'rgba(255,232,190,1)');
  gx.addColorStop(1, 'rgba(255,226,178,0)');
  ctx.fillStyle = gx;
  ctx.fillRect(0, 0, 128, 256);
  ctx.globalCompositeOperation = 'destination-in';
  const gy = ctx.createLinearGradient(0, 0, 0, 256);
  gy.addColorStop(0, 'rgba(255,255,255,0)');
  gy.addColorStop(0.25, 'rgba(255,255,255,0.85)');
  gy.addColorStop(0.75, 'rgba(255,255,255,0.45)');
  gy.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gy;
  ctx.fillRect(0, 0, 128, 256);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Procedural segmented holographic tech-ring texture for HQ Era accents. */
let _holoRingTex = null;
export function makeHoloRingTexture() {
  if (_holoRingTex) return _holoRingTex;
  const S = 512, c = S / 2;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');

  // Outer soft glow ring
  const rg = ctx.createRadialGradient(c, c, c * 0.68, c, c, c * 0.98);
  rg.addColorStop(0, 'rgba(255,255,255,0)');
  rg.addColorStop(0.45, 'rgba(255,255,255,0.22)');
  rg.addColorStop(0.65, 'rgba(255,255,255,0.58)');
  rg.addColorStop(0.82, 'rgba(255,255,255,0.16)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, S, S);

  // Crisp segmented arc dashes
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 6;
  for (let i = 0; i < 12; i++) {
    const a0 = (i / 12) * Math.PI * 2 + 0.04;
    const a1 = ((i + 0.72) / 12) * Math.PI * 2;
    ctx.beginPath(); ctx.arc(c, c, c * 0.84, a0, a1); ctx.stroke();
  }
  // Fine inner tick ring
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * c * 0.74, c + Math.sin(a) * c * 0.74);
    ctx.lineTo(c + Math.cos(a) * c * 0.78, c + Math.sin(a) * c * 0.78);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  _holoRingTex = tex;
  return tex;
}

/** Procedural 256x256 molten Starfall meteor crater decal (charred blast + glowing lava cracks). */
let _craterTex = null;
export function makeMoltenCraterTexture() {
  if (_craterTex) return _craterTex;
  const S = 256, c = S / 2;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const rand = seededRand(7741);

  // Charred dark blast rim
  const scorch = ctx.createRadialGradient(c, c, c * 0.12, c, c, c * 0.98);
  scorch.addColorStop(0.00, 'rgba(30, 12, 4, 0.95)');
  scorch.addColorStop(0.45, 'rgba(18, 12, 10, 0.88)');
  scorch.addColorStop(0.75, 'rgba(14, 12, 12, 0.52)');
  scorch.addColorStop(1.00, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = scorch;
  ctx.fillRect(0, 0, S, S);

  // Glowing molten core
  const core = ctx.createRadialGradient(c, c, 2, c, c, c * 0.56);
  core.addColorStop(0.00, 'rgba(255, 245, 200, 0.95)');
  core.addColorStop(0.28, 'rgba(255, 145, 32, 0.82)');
  core.addColorStop(0.62, 'rgba(215, 58, 12, 0.36)');
  core.addColorStop(1.00, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, S, S);

  // Radial magma fissures
  ctx.lineCap = 'round';
  for (let i = 0; i < 14; i++) {
    let ang = (i / 14) * Math.PI * 2 + (rand() - 0.5) * 0.35;
    let r0 = c * (0.14 + rand() * 0.08);
    const rMax = c * (0.62 + rand() * 0.28);
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(ang) * r0, c + Math.sin(ang) * r0);
    while (r0 < rMax) {
      r0 += 10 + rand() * 12;
      ang += (rand() - 0.5) * 0.26;
      ctx.lineTo(c + Math.cos(ang) * r0, c + Math.sin(ang) * r0);
    }
    ctx.strokeStyle = 'rgba(255, 110, 20, 0.65)';
    ctx.lineWidth = 4.2;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 232, 160, 0.9)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  _craterTex = tex;
  return tex;
}

/** Procedural 1024x512 banded alien gas-giant planet texture for Orbital Space mode. */
export function makeGasGiantTexture() {
  const W = 1024, H = 512;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  const rand = seededRand(5150);

  const bands = [
    [0.00, '#102442'], [0.10, '#1e4270'], [0.18, '#386ea0'], [0.25, '#89b4d4'],
    [0.32, '#2b5986'], [0.40, '#1a3860'], [0.47, '#d9b896'], [0.53, '#e8d4bc'],
    [0.60, '#5084b2'], [0.68, '#234a78'], [0.78, '#3d749c'], [0.88, '#173258'], [1.00, '#0c1c34']
  ];
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  for (const [stop, col] of bands) bg.addColorStop(stop, col);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Turbulent zonal wind streaks
  for (let i = 0; i < 160; i++) {
    const y = rand() * H;
    const h = 2 + rand() * 9;
    const x = rand() * W;
    const w = 80 + rand() * 340;
    ctx.fillStyle = rand() < 0.5 ? `rgba(235,245,255,${0.04 + rand() * 0.08})` : `rgba(12,24,48,${0.05 + rand() * 0.1})`;
    ctx.fillRect(x, y, w, h);
  }
  // Great Cyan-Amber Storm Oval
  const sx = W * 0.36, sy = H * 0.56;
  const st = ctx.createRadialGradient(sx, sy, 4, sx, sy, 46);
  st.addColorStop(0, 'rgba(255,220,175,0.75)');
  st.addColorStop(0.5, 'rgba(210,130,85,0.45)');
  st.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(1.8, 0.72);
  ctx.fillStyle = st;
  ctx.beginPath(); ctx.arc(0, 0, 46, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Procedural multi-band planetary ring texture (Cassini divisions). */
export function makePlanetRingTexture() {
  const W = 512, H = 16;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  for (let x = 0; x < W; x++) {
    const u = x / W;
    const env = Math.sin(u * Math.PI);
    const gap1 = Math.abs(u - 0.58) < 0.045 ? 0.08 : 1;
    const gap2 = Math.abs(u - 0.31) < 0.022 ? 0.25 : 1;
    const ripples = 0.65 + 0.35 * Math.sin(u * 95) * Math.cos(u * 37);
    const a = Math.max(0, Math.min(1, env * gap1 * gap2 * ripples * 0.72));
    const r = Math.round(145 + u * 65), g = Math.round(190 + u * 35), b = Math.round(230 + (1 - u) * 20);
    ctx.fillStyle = `rgba(${r},${g},${b},${a.toFixed(3)})`;
    ctx.fillRect(x, 0, 1, H);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** AAA Ground Battlefield Atmosphere Manager: Sky Dome, Drifting Motes, Volumetric Sunbeams. */
export class AtmosphereVFX {
  constructor(game) {
    this.g = game;
    this.t = 0;
    this.group = new THREE.Group();
    this.group.name = 'sfAtmosphereVFX';
    this.motes = null;
    this.moteBase = null;
    this.beams = [];
    this.skyDome = null;

    if (!game.isSpaceMode) {
      this._buildGroundAtmosphere();
      game.scene.add(this.group);
    }
  }

  _buildGroundAtmosphere() {
    const g = this.g;
    // 1. High-res procedural sky dome (visible in 3rd/1st person and low-angle RTS)
    const skyTex = makeGroundSkyTexture();
    const skyMat = new THREE.MeshBasicMaterial({
      map: skyTex, side: THREE.BackSide, depthWrite: false, fog: false
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(520, 32, 20), skyMat);
    this.skyDome.renderOrder = -10;
    this.group.add(this.skyDome);

    // v62 T2: sync FogExp2 to sky horizon colour (density-based, with linear fallback)
    if (g.scene.fog) {
      g.scene.fog.color.setHex(0x9bb2c6);
      if (g.scene.fog.isFogExp2) g.scene.fog.density = 0.0029;
      else { g.scene.fog.near = 130; g.scene.fog.far = 360; }
    }

    // 2. Drifting sunlit dust motes & subtle alien spores around the active battlefield
    const count = 260;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    this.moteBase = new Float32Array(count * 4); // xOff, yOff, zOff, phase
    const rand = seededRand(4848);
    for (let i = 0; i < count; i++) {
      const x = (rand() - 0.5) * 95;
      const y = 1.2 + rand() * 20;
      const z = (rand() - 0.5) * 95;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      this.moteBase[i * 4] = x;
      this.moteBase[i * 4 + 1] = y;
      this.moteBase[i * 4 + 2] = z;
      this.moteBase[i * 4 + 3] = rand() * Math.PI * 2;
      const warm = rand() < 0.72;
      col[i * 3] = warm ? 1.0 : 0.45;
      col[i * 3 + 1] = warm ? 0.88 : 0.92;
      col[i * 3 + 2] = warm ? 0.66 : 1.0;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    moteGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const moteMat = new THREE.PointsMaterial({
      size: 0.52,
      map: makeGlowDotTexture(64, 0.25),
      vertexColors: true,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.motes = new THREE.Points(moteGeo, moteMat);
    this.motes.frustumCulled = false;
    this.motes.renderOrder = 4;
    this.group.add(this.motes);

    // 3. Subtle volumetric sunbeam light shafts angled along sun vector
    const beamTex = makeSunbeamTexture();
    const beamGeo = new THREE.PlaneGeometry(18, 68);
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: beamTex,
        color: 0xffe0b2,
        transparent: true,
        opacity: 0.115,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending
      });
      const m = new THREE.Mesh(beamGeo, mat);
      const ang = (i / 5) * Math.PI * 2 + 0.5;
      const rad = 14 + i * 7;
      m.position.set(Math.cos(ang) * rad, 24, Math.sin(ang) * rad);
      m.rotation.set(0.32, ang * 0.4, -0.44);
      m.userData.baseX = m.position.x;
      m.userData.baseZ = m.position.z;
      m.userData.phase = i * 1.35;
      m.renderOrder = 3;
      this.group.add(m);
      this.beams.push(m);
    }
  }

  update(dt) {
    if (this.g.isSpaceMode || !this.skyDome) return;
    this.t += dt;
    const cam = this.g.camera;
    const tgt = this.g.camTarget || cam.position;

    // Sky dome follows camera XZ with ultra-slow cloud drift
    this.skyDome.position.set(cam.position.x, 0, cam.position.z);
    this.skyDome.rotation.y = this.t * 0.0025;

    // Animate drifting atmospheric motes centered around camera target
    if (this.motes && this.moteBase) {
      const arr = this.motes.geometry.attributes.position.array;
      const count = arr.length / 3;
      const cx = tgt.x, cz = tgt.z, t = this.t;
      for (let i = 0; i < count; i++) {
        const bx = this.moteBase[i * 4];
        const by = this.moteBase[i * 4 + 1];
        const bz = this.moteBase[i * 4 + 2];
        const ph = this.moteBase[i * 4 + 3];
        arr[i * 3] = cx + bx + Math.sin(t * 0.35 + ph) * 2.4;
        arr[i * 3 + 1] = by + Math.sin(t * 0.55 + ph * 1.7) * 0.9;
        arr[i * 3 + 2] = cz + bz + Math.cos(t * 0.30 + ph * 1.3) * 2.4;
      }
      this.motes.geometry.attributes.position.needsUpdate = true;
    }

    // Sunbeams breathe gently and shine strongest in 3rd/1st-person low-angle views
    const isLowCam = cam.position.y < 22;
    const targetOp = isLowCam ? 0.095 : 0.032;
    for (const b of this.beams) {
      b.position.x = tgt.x + b.userData.baseX;
      b.position.z = tgt.z + b.userData.baseZ;
      b.material.opacity = targetOp * (0.78 + 0.22 * Math.sin(this.t * 0.65 + b.userData.phase));
    }
  }
}

function makeCumulusCloudTexture() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128;
  const ctx = cv.getContext('2d');
  // Cool shadowed underside puffs
  const under = [[72, 82, 42, 24], [128, 86, 56, 26], [184, 82, 40, 22], [100, 74, 38, 22], [156, 75, 42, 22]];
  for (const [cx, cy, rx, ry] of under) {
    ctx.save(); ctx.translate(cx, cy); ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
    g.addColorStop(0.0, 'rgba(116,138,166,0.52)');
    g.addColorStop(0.58, 'rgba(128,150,178,0.28)');
    g.addColorStop(1.0, 'rgba(128,150,178,0.0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // Sunlit warm cream cumulus tops
  const tops = [[66, 68, 36, 24], [102, 52, 44, 30], [136, 46, 48, 32], [168, 56, 40, 26], [194, 70, 32, 20]];
  for (const [cx, cy, rx, ry] of tops) {
    ctx.save(); ctx.translate(cx, cy); ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(-rx * 0.12, -rx * 0.18, rx * 0.08, 0, 0, rx);
    g.addColorStop(0.0, 'rgba(255,246,232,0.88)');
    g.addColorStop(0.48, 'rgba(226,234,244,0.56)');
    g.addColorStop(1.0, 'rgba(205,220,236,0.0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHorizonMistTexture() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(128, 36, 8, 128, 36, 122);
  g.addColorStop(0.0, 'rgba(226,214,196,0.34)');
  g.addColorStop(0.45, 'rgba(182,202,222,0.18)');
  g.addColorStop(1.0, 'rgba(155,180,206,0.0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 64);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** AAA Ground environment atmosphere: drifting sunlit cumulus cloud deck, golden horizon mist & wind-driven dust motes. */
export function createGroundMotesAndBeams(scene) {
  const group = new THREE.Group();
  group.name = 'sfGroundMotesAndBeams';
  const rand = seededRand(51007);

  // 1. 280 wind-driven warm sunlit dust & golden pollen motes (low altitude, never crossing the sky planet)
  const count = 280;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const vel = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (rand() - 0.5) * 145;
    pos[i * 3 + 1] = 0.9 + rand() * 8.8;
    pos[i * 3 + 2] = (rand() - 0.5) * 145;
    vel[i * 3] = 0.35 + (rand() - 0.3) * 0.55;
    vel[i * 3 + 1] = 0.06 + rand() * 0.18;
    vel[i * 3 + 2] = -0.18 + (rand() - 0.5) * 0.45;
    const warm = rand() < 0.78;
    col[i * 3] = warm ? 1.0 : 0.80;
    col[i * 3 + 1] = warm ? 0.89 : 0.93;
    col[i * 3 + 2] = warm ? 0.64 : 1.0;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const motes = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.60,
    map: makeGlowDotTexture(64, 0.22, false),
    vertexColors: true,
    transparent: true,
    opacity: 0.76,
    alphaTest: 0.01,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  group.add(motes);

  // 2. Sculpted drifting sunlit cumulus cloud deck around the perimeter sky (framing the sky planet)
  const cloudGroup = new THREE.Group();
  const cloudTex = makeCumulusCloudTexture();
  const cloudMats = [];
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 2 + (rand() - 0.5) * 0.22;
    const dist = 168 + rand() * 58;
    const y = 30 + rand() * 26;
    const w = 52 + rand() * 44;
    const h = w * (0.42 + rand() * 0.14);
    const mat = new THREE.SpriteMaterial({
      map: cloudTex,
      color: i % 3 === 0 ? 0xfff0dc : 0xe4eef8,
      transparent: true,
      opacity: 0.46 + rand() * 0.22,
      depthWrite: false,
      fog: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.set(Math.cos(ang) * dist, y, Math.sin(ang) * dist);
    sp.scale.set(w, h, 1);
    cloudGroup.add(sp);
    cloudMats.push(mat);
  }
  group.add(cloudGroup);

  // 3. Soft warm-slate horizon mist ring along the distant valley perimeter for AAA aerial perspective
  const mistTex = makeHorizonMistTexture();
  const mistMats = [];
  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * Math.PI * 2 + 0.15;
    const dist = 136 + (i % 2) * 18;
    const mat = new THREE.SpriteMaterial({
      map: mistTex,
      color: 0xdce6f0,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      fog: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.set(Math.cos(ang) * dist, 5.5 + (i % 3) * 2.2, Math.sin(ang) * dist);
    sp.scale.set(115, 24, 1);
    group.add(sp);
    mistMats.push(mat);
  }

  scene.add(group);
  let t = 0;
  return {
    group,
    update(dt) {
      t += dt;
      const p = geo.attributes.position.array;
      for (let i = 0; i < count; i++) {
        p[i * 3] += vel[i * 3] * dt;
        p[i * 3 + 1] += vel[i * 3 + 1] * dt;
        p[i * 3 + 2] += vel[i * 3 + 2] * dt;
        if (p[i * 3] > 74) p[i * 3] = -74;
        if (p[i * 3 + 1] > 10.2) p[i * 3 + 1] = 0.9;
      }
      geo.attributes.position.needsUpdate = true;
      cloudGroup.rotation.y = t * 0.0045;
    },
    dispose() {
      scene.remove(group);
      geo.dispose();
      motes.material.dispose();
      cloudTex.dispose();
      mistTex.dispose();
      for (const m of cloudMats) m.dispose();
      for (const m of mistMats) m.dispose();
    },
  };
}

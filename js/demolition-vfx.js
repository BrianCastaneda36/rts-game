/*!
 * SFDemolitionVFX — Starfall demolition / destruction VFX choreography (v2.0 AAA upgrade).
 * Three.js r170 compatible, no bundler. Works as:
 *   - ES module:      import { createDemolitionVFX } from './demolition-vfx.js'
 *   - Classic script: <script src="./demolition-vfx.js"><\/script>  -> window.SFDemolitionVFX
 * Pass the THREE namespace in: createDemolitionVFX({ THREE, scene, camera, ... }).
 *
 * One-way contract (window CustomEvents, payload in event.detail) — unchanged from v1.0:
 *   in : sf:charge-armed        { position:{x,y,z}, seconds?, remaining?, chargeId?, target? }
 *        sf:blast-detonate      { position:{x,y,z}, radius?, strength?, structureId?, chargeId? }
 *        sf:debris-impact       { position:{x,y,z}, impulse?, size? }
 *        sf:structure-collapsed { structureId?, position:{x,y,z}, radius? }
 *        sf:charge-defused      { chargeId? }                       (optional: removes beacon)
 *   out: sf:camera-shake        { trauma, position, source:'demolition', distance }
 *        sf:scorch-placed       { position, radius, id }           (hook for decal systems)
 *
 * Detonation choreography (t relative to sf:blast-detonate):
 *   0.00–0.08 s  blinding warm-white core flash: peak PointLight + additive radial core sprite
 *                + camera-facing starburst + expanding incandescent ring shockwave (+ air dome)
 *   0.05–0.45 s  billowing bright white/gold/orange fireball lobes (additive, radial-noise texture)
 *                turning into dark-grey / warm-lit smoke plumes (normal blending) rising above
 *   0.02–0.90 s  high-velocity incandescent spark streaks (velocity-aligned stretched quads)
 *                + glowing ember drift
 *   0.20–2.50 s  dense base dust skirt rolling outward along the ground + scorch crater decal
 *                with a glowing hot inner rim that cools over time
 *
 * Pools are allocated once; per-frame updates write into typed arrays / instance buffers only.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.SFDemolitionVFX = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var smooth = function (a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  /* ---------------- procedural textures (canvas, offline) ---------------- */
  function canvas(size) { var c = document.createElement('canvas'); c.width = c.height = size; return c; }
  function lcg(seed) { var s = seed >>> 0; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  function texSoftDisc(THREE, size) {
    var c = canvas(size || 128), g = c.getContext('2d'), h = c.width / 2;
    var grd = g.createRadialGradient(h, h, 0, h, h, h);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.35, 'rgba(255,255,255,.55)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, c.width, c.width);
    var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  // Incandescent core flash: tight white-hot centre, warm halo.
  function texCore(THREE) {
    var c = canvas(256), g = c.getContext('2d'), h = 128;
    var grd = g.createRadialGradient(h, h, 0, h, h, h);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.08, 'rgba(255,252,240,1)');
    grd.addColorStop(0.2, 'rgba(255,232,180,.85)'); grd.addColorStop(0.42, 'rgba(255,170,80,.35)');
    grd.addColorStop(0.7, 'rgba(255,110,30,.08)'); grd.addColorStop(1, 'rgba(255,80,10,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
    var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  // Starburst: radial spikes + horizontal anamorphic streak.
  function texStar(THREE) {
    var c = canvas(256), g = c.getContext('2d'), h = 128, rnd = lcg(91);
    g.globalCompositeOperation = 'lighter';
    for (var i = 0; i < 22; i++) {
      var a = rnd() * 6.283, len = 50 + rnd() * 76, w = 1.5 + rnd() * 3.5;
      g.save(); g.translate(h, h); g.rotate(a);
      var lg = g.createLinearGradient(0, 0, len, 0);
      lg.addColorStop(0, 'rgba(255,250,230,.9)'); lg.addColorStop(0.4, 'rgba(255,200,120,.35)'); lg.addColorStop(1, 'rgba(255,140,40,0)');
      g.fillStyle = lg; g.beginPath(); g.moveTo(0, -w); g.lineTo(len, 0); g.lineTo(0, w); g.closePath(); g.fill();
      g.restore();
    }
    var hg = g.createLinearGradient(0, h, 256, h);
    hg.addColorStop(0, 'rgba(255,220,160,0)'); hg.addColorStop(0.5, 'rgba(255,250,235,.95)'); hg.addColorStop(1, 'rgba(255,220,160,0)');
    g.fillStyle = hg; g.fillRect(0, h - 2.5, 256, 5);
    var rg = g.createRadialGradient(h, h, 0, h, h, 46);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(1, 'rgba(255,220,150,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 256, 256);
    var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  // Spark streak: vertical capsule, hot white centre line, soft glow.
  function texStreak(THREE) {
    var W = 64, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d');
    var img = g.createImageData(W, H), d = img.data;
    for (var y = 0; y < H; y++) {
      var v = y / (H - 1);                       // 0 tail .. 1 head
      var along = Math.pow(v, 1.6) * smooth(0, 0.08, v) * (1 - smooth(0.94, 1, v));
      for (var x = 0; x < W; x++) {
        var u = Math.abs(x / (W - 1) - 0.5) * 2;  // 0 centre .. 1 edge
        var core = Math.exp(-u * u * 26), glow = Math.exp(-u * u * 4) * 0.45;
        var a = clamp((core + glow) * along, 0, 1);
        var hot = Math.exp(-u * u * 60);
        var k = (y * W + x) * 4;
        d[k] = 255; d[k + 1] = Math.round(170 + 85 * hot); d[k + 2] = Math.round(70 + 185 * hot); d[k + 3] = Math.round(a * 255);
      }
    }
    g.putImageData(img, 0, 0);
    var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  // Lumpy smoke puff: several offset soft blobs, deterministic; alpha carries the shape.
  function texSmoke(THREE, size, seed) {
    var c = canvas(size || 256), g = c.getContext('2d'), S = c.width, h = S / 2;
    var rnd = lcg(seed || 7);
    g.clearRect(0, 0, S, S);
    for (var i = 0; i < 34; i++) {
      var a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * S * 0.26;
      var x = h + Math.cos(a) * r, y = h + Math.sin(a) * r, rr = S * (0.09 + rnd() * 0.15);
      var grd = g.createRadialGradient(x, y, 0, x, y, rr);
      grd.addColorStop(0, 'rgba(255,255,255,' + (0.22 + rnd() * 0.16) + ')'); grd.addColorStop(0.6, 'rgba(255,255,255,' + (0.08 + rnd() * 0.06) + ')'); grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill();
    }
    // edge falloff
    g.globalCompositeOperation = 'destination-in';
    var m = g.createRadialGradient(h, h, S * 0.12, h, h, h * 0.98);
    m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(0.75, 'rgba(0,0,0,.85)'); m.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = m; g.fillRect(0, 0, S, S);
    var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  // Fireball lobe: radial noise billows, white-hot core -> gold -> orange -> deep red rim.
  // RGB carries colour; alpha carries density (used by additive AND lit-smoke variants).
  function texFireball(THREE, seed) {
    var S = 256, c = canvas(S), g = c.getContext('2d'), h = S / 2, rnd = lcg(seed || 3);
    // value-noise lattice
    var N = 16, lat = [];
    for (var i = 0; i <= N; i++) { lat[i] = []; for (var j = 0; j <= N; j++) lat[i][j] = rnd(); }
    function noise(x, y) {
      x = ((x % N) + N) % N; y = ((y % N) + N) % N;
      var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
      var sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
      var a = lat[xi][yi], b = lat[xi + 1][yi], cc = lat[xi][yi + 1], d2 = lat[xi + 1][yi + 1];
      return (a + (b - a) * sx) * (1 - sy) + (cc + (d2 - cc) * sx) * sy;
    }
    function fbm(x, y) { return noise(x, y) * 0.55 + noise(x * 2.1 + 3.7, y * 2.1 + 1.3) * 0.3 + noise(x * 4.3 + 9.1, y * 4.3 + 5.9) * 0.15; }
    var img = g.createImageData(S, S), d = img.data;
    for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
      var dx = (x - h) / h, dy = (y - h) / h, r = Math.sqrt(dx * dx + dy * dy);
      var n = fbm(x / S * 6, y / S * 6);
      var rr = r + (n - 0.5) * 0.42;                      // billowy silhouette
      var dens = 1 - smooth(0.25, 0.98, rr);
      dens *= 0.35 + 0.65 * n;
      dens = clamp(dens * 1.35, 0, 1);
      var heat = clamp((1 - rr * 1.05) * (0.45 + 0.9 * n), 0, 1);
      var R, G, B;
      if (heat > 0.86) { var k = (heat - 0.86) / 0.14; R = 255; G = 215 + 40 * k; B = 110 + 130 * k; }
      else if (heat > 0.5) { var k2 = (heat - 0.5) / 0.36; R = 255; G = 140 + 75 * k2; B = 25 + 85 * k2; }
      else if (heat > 0.22) { var k3 = (heat - 0.22) / 0.28; R = 215 + 40 * k3; G = 60 + 90 * k3; B = 12 + 28 * k3; }
      else { var k4 = heat / 0.22; R = 90 + 125 * k4; G = 25 + 35 * k4; B = 10 + 2 * k4; }
      var p = (y * S + x) * 4;
      d[p] = R; d[p + 1] = G; d[p + 2] = B; d[p + 3] = Math.round(dens * 255);
    }
    g.putImageData(img, 0, 0);
    var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  /* ---------------- instanced billboard particles ---------------- */
  var BB_VERT = [
    'attribute vec3 iPos; attribute vec4 iData; attribute vec4 iColor;', // iData: size, rot, alpha, _
    'varying vec2 vUv; varying vec4 vColor; varying float vAlpha; varying float vViewZ; varying vec3 vWorld;',
    'void main(){',
    '  vUv = uv; vColor = iColor; vAlpha = iData.z;',
    '  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);',
    '  float c = cos(iData.y), s = sin(iData.y);',
    '  vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * iData.x;',
    '  mv.xy += p;',
    '  vViewZ = -mv.z; vWorld = iPos;',
    '  gl_Position = projectionMatrix * mv;',
    '}'
  ].join('\n');
  var BB_FRAG = [
    'uniform sampler2D uMap; uniform sampler2D uDepth; uniform vec2 uRes; uniform float uNear; uniform float uFar; uniform float uSoftDist; uniform float uHasDepth;',
    'uniform float uLit; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uSkyColor; uniform vec3 uGroundColor;',
    'uniform vec3 uLightPos; uniform vec3 uLightColor; uniform float uLightInt; uniform float uLightRange;',
    'varying vec2 vUv; varying vec4 vColor; varying float vAlpha; varying float vViewZ; varying vec3 vWorld;',
    'float linDepth(float d){ float z = d * 2.0 - 1.0; return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear)); }',
    'void main(){',
    '  vec4 t = texture2D(uMap, vUv);',
    '  float a = t.a * vAlpha;',
    '  if (uHasDepth > 0.5) {',
    '    float sd = linDepth(texture2D(uDepth, gl_FragCoord.xy / uRes).x);',
    '    a *= clamp((sd - vViewZ) / uSoftDist, 0.0, 1.0);',
    '  }',
    '  if (a < 0.003) discard;',
    '  vec3 col = vColor.rgb;',
    '  if (uLit > 0.5) {',
    // fake volumetric lighting: puff normal from sprite UV, lit by sun + sky/ground hemisphere + blast light
    '    vec2 q = vUv * 2.0 - 1.0; float z = sqrt(max(0.0, 1.0 - dot(q, q)));',
    '    vec3 n = normalize(vec3(q, z * 0.8 + 0.2));',
    '    float ndl = dot(n, uSunDir) * 0.5 + 0.5;',
    '    vec3 light = uSkyColor * (0.5 + 0.5 * n.y) + uGroundColor * (0.5 - 0.5 * n.y) + uSunColor * ndl * ndl;',
    '    vec3 toL = uLightPos - vWorld; float dist = length(toL);',
    '    float att = uLightInt / (1.0 + dist * dist * 0.08) * clamp(1.0 - dist / uLightRange, 0.0, 1.0);',
    '    float nl = dot(n, toL / max(dist, 0.001)) * 0.5 + 0.5;',
    '    light += uLightColor * att * (0.35 + 0.65 * nl);',
    '    float thick = t.a;',
    '    light += uSunColor * 0.25 * (1.0 - thick);',  // thin edges scatter more sunlight
    '    col *= light;',
    '    col = mix(col, col * t.rgb * 1.6 + t.rgb * 0.0, 0.0);',
    '  } else { col *= t.rgb; }',
    '  gl_FragColor = vec4(col, a * vColor.a);',
    '}'
  ].join('\n');


  /* v47.1: WebGPURenderer (incl. its WebGL2 backend, ?gpuwebgl=1) rejects raw THREE.ShaderMaterial
     ("NodeMaterial: Material \"ShaderMaterial\" is not compatible"). On that renderer the demolition VFX
     uses built-in materials (PointsMaterial / MeshBasicMaterial) instead; standard WebGLRenderer keeps the GLSL. */
  function usesWebGPURenderer(opts) {
    opts = opts || {};
    var cands = [opts.renderer, typeof window !== 'undefined' && window.__SF_RENDERER,
      typeof window !== 'undefined' && window.game && window.game.renderer];
    for (var i = 0; i < cands.length; i++) if (cands[i] && cands[i].isWebGPURenderer) return true;
    if (typeof window !== 'undefined' && window.__THREE_BUILD === 'webgpu') return true;
    try { if (typeof location !== 'undefined' && /[?&](gpuwebgl|webgpu)=1/.test(location.search)) return true; } catch (e) {}
    return false;
  }
  var BASIC = false; // set per DemolitionVFX instance construction (pools are built inside the constructor)
  function vec3Like() { return { x: 0, y: 0, z: 0, set: function (x, y, z) { this.x = x; this.y = y; this.z = z; return this; },
    copy: function (v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }, normalize: function () { return this; } }; }
  /* uniform-shaped stand-ins so the per-frame uniform writes keep working unchanged on fallback materials */
  function bbUniforms(map) {
    return { uMap: { value: map }, uDepth: { value: null }, uRes: { value: { set: function () {} } },
      uNear: { value: 0.1 }, uFar: { value: 1000 }, uSoftDist: { value: 2.5 }, uHasDepth: { value: 0 },
      uLit: { value: 0 }, uSunDir: { value: vec3Like() }, uLightPos: { value: vec3Like() }, uLightInt: { value: 0 } };
  }

  function BillboardPool(THREE, count, map, additive, lit) {
    var base = new THREE.PlaneGeometry(1, 1);
    var geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index; geo.attributes.position = base.attributes.position; geo.attributes.uv = base.attributes.uv;
    this.count = count;
    this.pos = new Float32Array(count * 3);
    this.data = new Float32Array(count * 4);
    this.col = new Float32Array(count * 4);
    geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('iData', new THREE.InstancedBufferAttribute(this.data, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('iColor', new THREE.InstancedBufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.instanceCount = count;
    this.geo = geo;
    if (BASIC) { this._basicInit(THREE, count, map, additive); return; }
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: map }, uDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) },
        uNear: { value: 0.1 }, uFar: { value: 1000 }, uSoftDist: { value: 2.5 }, uHasDepth: { value: 0 },
        uLit: { value: lit ? 1 : 0 }, uSunDir: { value: new THREE.Vector3(-0.45, 0.62, 0.64).normalize() },
        uSunColor: { value: new THREE.Color(1.0, 0.86, 0.66).multiplyScalar(0.95) },
        uSkyColor: { value: new THREE.Color(0.46, 0.56, 0.74).multiplyScalar(0.75) },
        uGroundColor: { value: new THREE.Color(0.42, 0.34, 0.26).multiplyScalar(0.6) },
        uLightPos: { value: new THREE.Vector3(0, -999, 0) }, uLightColor: { value: new THREE.Color(1.0, 0.55, 0.22) },
        uLightInt: { value: 0 }, uLightRange: { value: 40 } },
      vertexShader: BB_VERT, fragmentShader: BB_FRAG,
      transparent: true, depthWrite: false, depthTest: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 12 : 11;
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count);
    this.size0 = new Float32Array(count);
    this.size1 = new Float32Array(count);
    this.rot = new Float32Array(count);
    this.spin = new Float32Array(count);
    this.alpha0 = new Float32Array(count);
    this.drag = new Float32Array(count);
    this.grav = new Float32Array(count);
    this.kind = new Float32Array(count);   // fire: delay-free phase marker / smoke: tint blend
    this.cursor = 0;
  }
  /* WebGPU fallback: one THREE.Points cloud with PointsMaterial; dead/invisible particles are parked far below the map. */
  function basicPointsInit(pool, THREE, count, map, additive) {
    pool.basic = true;
    var g = new THREE.BufferGeometry();
    var pos = new Float32Array(count * 3), col = new Float32Array(count * 3);
    for (var i = 0; i < count; i++) pos[i * 3 + 1] = -9999;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    pool.pts = g;
    pool.mat = new THREE.PointsMaterial({ map: map, size: additive ? 1.6 : 3.2, sizeAttenuation: true, vertexColors: true,
      transparent: true, depthWrite: false, depthTest: true, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    pool.mat.uniforms = bbUniforms(map);
    pool.mesh = new THREE.Points(g, pool.mat);
    pool.mesh.frustumCulled = false;
    pool.mesh.renderOrder = additive ? 12 : 11;
  }
  function basicPointsFlush(pool) {
    var pos = pool.pts.attributes.position.array, col = pool.pts.attributes.color.array;
    for (var i = 0; i < pool.count; i++) {
      var i3 = i * 3, i4 = i * 4;
      if (pool.data[i4 + 2] > 0.003 && pool.col[i4 + 3] > 0.003) {
        pos[i3] = pool.pos[i3]; pos[i3 + 1] = pool.pos[i3 + 1]; pos[i3 + 2] = pool.pos[i3 + 2];
      } else { pos[i3] = 0; pos[i3 + 1] = -9999; pos[i3 + 2] = 0; }
      col[i3] = pool.col[i4]; col[i3 + 1] = pool.col[i4 + 1]; col[i3 + 2] = pool.col[i4 + 2];
    }
    pool.pts.attributes.position.needsUpdate = true;
    pool.pts.attributes.color.needsUpdate = true;
  }
  BillboardPool.prototype._basicInit = function (THREE, count, map, additive) {
    basicPointsInit(this, THREE, count, map, additive);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count);
    this.size0 = new Float32Array(count);
    this.size1 = new Float32Array(count);
    this.rot = new Float32Array(count);
    this.spin = new Float32Array(count);
    this.alpha0 = new Float32Array(count);
    this.drag = new Float32Array(count);
    this.grav = new Float32Array(count);
    this.kind = new Float32Array(count);
    this.cursor = 0;
  };

  BillboardPool.prototype.spawn = function () {
    var i = this.cursor; this.cursor = (this.cursor + 1) % this.count; return i;
  };
  BillboardPool.prototype.flush = function () {
    if (this.basic) { basicPointsFlush(this); return; }
    this.geo.attributes.iPos.needsUpdate = true;
    this.geo.attributes.iData.needsUpdate = true;
    this.geo.attributes.iColor.needsUpdate = true;
  };
  BillboardPool.prototype.setDepth = function (depthTex, w, h, near, far, softDist) {
    var u = this.mat.uniforms;
    u.uDepth.value = depthTex || null; u.uHasDepth.value = depthTex ? 1 : 0;
    u.uRes.value.set(w, h); u.uNear.value = near; u.uFar.value = far;
    if (softDist) u.uSoftDist.value = softDist;
  };

  /* ---------------- sparks: velocity-aligned stretched streak quads ---------------- */
  var SP_VERT = [
    'attribute vec3 iPos; attribute vec3 iVel; attribute vec4 iData; attribute vec4 iColor;', // iData: width, length, alpha, _
    'uniform float uDt;',
    'varying vec2 vUv; varying vec4 vColor; varying float vAlpha;',
    'void main(){',
    '  vUv = uv; vColor = iColor; vAlpha = iData.z;',
    '  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);',
    '  vec3 vv = mat3(modelViewMatrix) * iVel;',
    '  vec2 dir = vv.xy; float dl = length(dir);',
    '  dir = dl > 1e-4 ? dir / dl : vec2(0.0, 1.0);',
    '  vec2 side = vec2(-dir.y, dir.x);',
    // streak spans backwards from the head along the screen-space velocity
    '  float along = (position.y - 0.5) * iData.y - uDt * dl * 0.5;',
    '  mv.xy += dir * along + side * position.x * iData.x;',
    '  gl_Position = projectionMatrix * mv;',
    '}'
  ].join('\n');
  var SP_FRAG = [
    'uniform sampler2D uMap;',
    'varying vec2 vUv; varying vec4 vColor; varying float vAlpha;',
    'void main(){',
    '  vec4 t = texture2D(uMap, vUv);',
    '  float a = t.a * vAlpha; if (a < 0.003) discard;',
    '  gl_FragColor = vec4(vColor.rgb * t.rgb * 1.4, a * vColor.a);',
    '}'
  ].join('\n');

  function StreakPool(THREE, count, map) {
    var base = new THREE.PlaneGeometry(1, 1);
    var geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index; geo.attributes.position = base.attributes.position; geo.attributes.uv = base.attributes.uv;
    this.count = count;
    this.pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.data = new Float32Array(count * 4);
    this.col = new Float32Array(count * 4);
    geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('iVel', new THREE.InstancedBufferAttribute(this.vel, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('iData', new THREE.InstancedBufferAttribute(this.data, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('iColor', new THREE.InstancedBufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.instanceCount = count;
    this.geo = geo;
    if (BASIC) { this._basicInit(THREE, count, map, true); return; }
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: map }, uDt: { value: 1 / 60 } },
      vertexShader: SP_VERT, fragmentShader: SP_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 14;
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count);
    this.size0 = new Float32Array(count);
    this.stretch = new Float32Array(count);
    this.cursor = 0;
  }
  StreakPool.prototype.spawn = BillboardPool.prototype.spawn;
  StreakPool.prototype._basicInit = function (THREE, count, map) {
    basicPointsInit(this, THREE, count, map, true);
    this.mat.uniforms.uDt = { value: 1 / 60 };
    this.mat.size = 0.7;
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count);
    this.size0 = new Float32Array(count);
    this.stretch = new Float32Array(count);
    this.cursor = 0;
  };
  StreakPool.prototype.flush = function () {
    if (this.basic) { basicPointsFlush(this); return; }
    this.geo.attributes.iPos.needsUpdate = true;
    this.geo.attributes.iVel.needsUpdate = true;
    this.geo.attributes.iData.needsUpdate = true;
    this.geo.attributes.iColor.needsUpdate = true;
  };

  /* ====================================================================== */
  function DemolitionVFX(opts) {
    opts = opts || {};
    var THREE = this.THREE = opts.THREE || (typeof window !== 'undefined' && window.THREE);
    this.basicMaterials = BASIC = usesWebGPURenderer(opts); // v47.1: WebGPURenderer-safe fallback materials
    if (!THREE) throw new Error('SFDemolitionVFX: pass opts.THREE');
    this.scene = opts.scene;
    this.camera = opts.camera || null;
    this.listenTarget = opts.listenTarget || window;
    this.emitTarget = opts.emitTarget || window;
    this.groundY = opts.groundY == null ? 0 : opts.groundY;
    this.shakeRadiusMul = opts.shakeRadiusMul || 6.0;
    this.quality = opts.quality || 'high';
    this.time = 0;
    this.reducedMotion = !!opts.reducedMotion;
    this._rndState = 12345;
    this._v = new THREE.Vector3();
    this.showBeaconBody = opts.showBeaconBody !== false;
    this.sunDirection = opts.sunDirection || null;

    var q = this.quality === 'low' ? 0.4 : 1;
    this.tex = {
      disc: texSoftDisc(THREE, 64),
      core: texCore(THREE),
      star: texStar(THREE),
      streak: texStreak(THREE),
      smoke: [texSmoke(THREE, 256, 5), texSmoke(THREE, 256, 9), texSmoke(THREE, 256, 21)],
      fire: texFireball(THREE, 3),
      fire2: texFireball(THREE, 17)
    };

    this.smoke = new BillboardPool(THREE, Math.round(220 * q), this.tex.smoke[0], false, true);
    this.dust = new BillboardPool(THREE, Math.round(200 * q), this.tex.smoke[1], false, true);
    this.fire = new BillboardPool(THREE, Math.round(90 * q), this.tex.fire, true, false);
    this.sparks = new StreakPool(THREE, Math.round(700 * q), this.tex.streak);
    this.embers = new BillboardPool(THREE, Math.round(300 * q), this.tex.disc, true, false);
    this.scene.add(this.smoke.mesh, this.dust.mesh, this.fire.mesh, this.sparks.mesh, this.embers.mesh);
    if (this.sunDirection) {
      var sd = this.sunDirection;
      [this.smoke, this.dust].forEach(function (P) { P.mat.uniforms.uSunDir.value.set(sd.x, sd.y, sd.z).normalize(); });
    }

    this._buildFlashes(opts.maxBlasts || 6);
    this._buildRings(opts.maxBlasts || 6);
    this._buildFireballs(opts.maxBlasts || 6);
    this._buildScorches(opts.maxScorches || 8);
    this._buildBeacons(opts.maxCharges || 6);
    this._blastLight = { pos: new THREE.Vector3(0, -999, 0), intensity: 0 };

    this.events = [];
    if (opts.listen !== false) this.listen();
  }

  DemolitionVFX.prototype.rand = function () { var s = this._rndState; s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; this._rndState = s; return s / 4294967296; };
  DemolitionVFX.prototype.rr = function (a, b) { return a + (b - a) * this.rand(); };

  /* ---------- flashes: pooled point lights + core sprites + starburst ---------- */
  DemolitionVFX.prototype._buildFlashes = function (n) {
    var THREE = this.THREE; this.flashes = [];
    for (var i = 0; i < n; i++) {
      var l = new THREE.PointLight(0xffd2a0, 0, 60, 1.6);
      l.visible = false; this.scene.add(l);
      var core = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.core, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, toneMapped: false }));
      core.visible = false; core.renderOrder = 15; this.scene.add(core);
      var star = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.star, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, toneMapped: false }));
      star.visible = false; star.renderOrder = 16; this.scene.add(star);
      this.flashes.push({ light: l, core: core, star: star, t: 0, peak: 0, active: false, radius: 8, strength: 1 });
    }
    this._flashIdx = 0;
  };
  DemolitionVFX.prototype._flash = function (p, strength, radius) {
    var f = this.flashes[this._flashIdx = (this._flashIdx + 1) % this.flashes.length];
    f.light.position.set(p.x, p.y + 2.0, p.z);
    f.light.distance = radius * 7;
    f.peak = 1500 * strength; f.t = 0; f.active = true; f.radius = radius; f.strength = strength;
    f.light.intensity = f.peak; f.light.visible = true;
    f.core.position.set(p.x, p.y + 1.2, p.z); f.core.visible = true;
    f.star.position.set(p.x, p.y + 1.4, p.z); f.star.visible = true;
    f.star.material.rotation = this.rand() * 6.283;
    this._blastLight.pos.set(p.x, p.y + 1.5, p.z);
  };

  /* ---------- fireball core sprites (hero lobes) ---------- */
  DemolitionVFX.prototype._buildFireballs = function (n) {
    var THREE = this.THREE; this.fireballs = [];
    for (var i = 0; i < n * 4; i++) {
      var m = new THREE.SpriteMaterial({ map: i % 2 ? this.tex.fire2 : this.tex.fire, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, toneMapped: false });
      var s = new THREE.Sprite(m); s.visible = false; s.renderOrder = 13; this.scene.add(s);
      this.fireballs.push({ s: s, t: 0, dur: 0.55, size: 1, rise: 0, x: 0, z: 0 });
    }
    this._fbIdx = 0;
  };
  DemolitionVFX.prototype._fireball = function (p, radius, strength) {
    for (var k = 0; k < 3; k++) {
      var f = this.fireballs[this._fbIdx = (this._fbIdx + 1) % this.fireballs.length];
      f.t = -0.03 - k * 0.045; f.dur = 0.42 + k * 0.1; f.size = radius * (0.46 + k * 0.14) * strength;
      var a = this.rand() * 6.283, rr = k * 0.45;
      f.s.position.set(p.x + Math.cos(a) * rr, p.y + 0.9 + k * 0.75, p.z + Math.sin(a) * rr);
      f.rise = 1.8 + k * 0.8; f.s.visible = true; f.s.material.rotation = this.rand() * 6.283;
    }
  };

  /* ---------- shockwave rings (ground) + air dome ---------- */
  DemolitionVFX.prototype._buildRings = function (n) {
    var THREE = this.THREE; this.rings = [];
    var geo = new THREE.RingGeometry(0.86, 1.0, 128, 1);
    for (var i = 0; i < n * 2; i++) {
      var mat;
      if (this.basicMaterials) {
        mat = new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffa050 : 0xffd9a0, transparent: true, opacity: 0, depthWrite: false,
          blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
        mat.uniforms = { uT: { value: 0 }, uColor: { value: mat.color }, uHot: { value: i % 2 ? 0 : 1 },
          uAlpha: { get value() { return mat.opacity; }, set value(v) { mat.opacity = v; } } };
      } else mat = new THREE.ShaderMaterial({
        uniforms: { uT: { value: 0 }, uColor: { value: new THREE.Color(i % 2 ? 0xffa050 : 0xffd9a0) }, uAlpha: { value: 0 }, uHot: { value: i % 2 ? 0 : 1 } },
        vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: [
          'uniform float uT; uniform vec3 uColor; uniform float uAlpha; uniform float uHot; varying vec2 vP;',
          'void main(){',
          '  float r = length(vP);',
          '  float edge = smoothstep(0.90, 0.975, r) * (1.0 - smoothstep(0.99, 1.0, r));',
          '  float wake = smoothstep(0.90, 0.97, r) * 0.12;',
          '  float ang = atan(vP.y, vP.x);',
          '  float n = 0.75 + 0.25 * sin(ang * 9.0 + uT * 4.0) * sin(ang * 17.0 - uT * 3.0);',
          '  vec3 c = mix(uColor, vec3(1.0, 0.95, 0.85), edge * uHot * 0.6);',
          '  gl_FragColor = vec4(c * (1.2 + 1.2 * edge * uHot), (edge + wake) * n * uAlpha);',
          '}'
        ].join('\n'),
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false
      });
      var m = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 10;
      this.scene.add(m);
      this.rings.push({ m: m, t: 0, dur: 0.9, r0: 0.5, r1: 10 });
    }
    this._ringIdx = 0;
    // hemispherical air-blast dome (fresnel), very short lived
    this.domes = [];
    var dg = new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2);
    for (var k = 0; k < n; k++) {
      var dm;
      if (this.basicMaterials) {
        dm = new THREE.MeshBasicMaterial({ color: 0xffebd0, transparent: true, opacity: 0, depthWrite: false,
          blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
        dm.uniforms = { uAlpha: { get value() { return dm.opacity; }, set value(v) { dm.opacity = v; } } };
      } else dm = new THREE.ShaderMaterial({
        uniforms: { uAlpha: { value: 0 } },
        vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform float uAlpha; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2); gl_FragColor = vec4(vec3(1.0, 0.92, 0.78) * (0.8 + f), f * uAlpha); }',
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false
      });
      var d = new THREE.Mesh(dg, dm); d.visible = false; d.renderOrder = 10; this.scene.add(d);
      this.domes.push({ m: d, t: 0, dur: 0.32, r1: 8 });
    }
    this._domeIdx = 0;
  };
  DemolitionVFX.prototype._ring = function (p, radius, strength, delay, wide) {
    var r = this.rings[this._ringIdx = (this._ringIdx + 1) % this.rings.length];
    r.m.position.set(p.x, this.groundY + 0.08 + (wide ? 0.02 : 0), p.z);
    r.t = -(delay || 0); r.dur = wide ? 1.1 : 0.6; r.r0 = radius * 0.12; r.r1 = radius * (wide ? 1.9 : 1.3) * strength;
    r.m.visible = false;
  };

  /* ---------- scorch decals with cooling hot rim (shader) ---------- */
  var SCORCH_FRAG = [
    'uniform float uT; uniform float uOpacity; uniform float uSeed; varying vec2 vUv;',
    'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }',
    'float fbm(vec2 p){ return noise(p) * 0.55 + noise(p * 2.3) * 0.3 + noise(p * 5.1) * 0.15; }',
    'void main(){',
    '  vec2 p = vUv * 2.0 - 1.0; float ang = atan(p.y, p.x);',
    '  float r = length(p) + (fbm(vec2(ang * 1.6 + uSeed, 0.5)) - 0.5) * 0.22;',
    '  float n = fbm(p * 3.0 + uSeed);',
    '  float body = 1.0 - smoothstep(0.42, 0.98, r);',
    '  float core = 1.0 - smoothstep(0.0, 0.55, r);',
    '  float soot = body * (0.55 + 0.45 * n);',
    '  vec3 col = mix(vec3(0.10, 0.085, 0.07), vec3(0.025, 0.02, 0.018), core);',
    // cracks
    '  float cr = abs(sin(ang * 7.0 + n * 5.0 + uSeed));',
    '  float crack = (1.0 - smoothstep(0.0, 0.06, cr)) * (1.0 - smoothstep(0.1, 0.7, r)) * smoothstep(0.02, 0.1, r);',
    '  float cool = exp(-uT / 1.6);',                       // hot -> cold over ~2.5 s
    '  float flicker = 0.85 + 0.15 * sin(uT * 23.0 + n * 20.0);',
    '  vec3 hot = mix(vec3(1.0, 0.22, 0.03), vec3(1.0, 0.78, 0.35), smoothstep(0.2, 1.0, cool));',
    '  float rimGlow = (1.0 - smoothstep(0.0, 0.12, abs(r - 0.5 - (n - 0.5) * 0.1)));',
    '  vec3 emis = hot * cool * flicker * (crack * 2.2 + core * 0.55 * n + rimGlow * 0.35);',
    '  float a = soot * uOpacity;',
    '  col += emis;',
    '  a = max(a, clamp(length(emis), 0.0, 1.0) * uOpacity);',
    '  if (a < 0.004) discard;',
    '  gl_FragColor = vec4(col, a);',
    '}'
  ].join('\n');
  DemolitionVFX.prototype._buildScorches = function (n) {
    var THREE = this.THREE; this.scorches = [];
    var geo = new THREE.PlaneGeometry(1, 1);
    for (var i = 0; i < n; i++) {
      var mat;
      if (this.basicMaterials) {
        mat = new THREE.MeshBasicMaterial({ map: this.tex.smoke[2] || this.tex.disc, color: 0x141210, transparent: true, opacity: 0,
          depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
        mat.uniforms = { uT: { value: 0 }, uSeed: { value: 0 },
          uOpacity: { get value() { return mat.opacity; }, set value(v) { mat.opacity = v; } } };
      } else mat = new THREE.ShaderMaterial({
        uniforms: { uT: { value: 0 }, uOpacity: { value: 0 }, uSeed: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: SCORCH_FRAG,
        transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2
      });
      var m = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 2;
      this.scene.add(m);
      this.scorches.push({ m: m, t: 0, life: 45, fadeIn: 0.12 });
    }
    this._scorchIdx = 0; this._scorchId = 0;
  };
  /** Place a scorch mark. ground: optional {y, normal} from a raycast; defaults to groundY plane. */
  DemolitionVFX.prototype.placeScorch = function (p, radius, ground) {
    var s = this.scorches[this._scorchIdx = (this._scorchIdx + 1) % this.scorches.length];
    var y = ground && ground.y != null ? ground.y : (p.y != null ? Math.min(p.y, this.groundY) : this.groundY);
    s.m.position.set(p.x, y + 0.03, p.z);
    s.m.rotation.set(-Math.PI / 2, 0, this.rand() * 6.283);
    s.m.scale.set(radius * 2.2, radius * 2.2, 1);
    s.t = 0; s.m.visible = true; s.m.material.uniforms.uOpacity.value = 0;
    s.m.material.uniforms.uSeed.value = this.rand() * 10;
    var id = ++this._scorchId;
    this._emit('sf:scorch-placed', { position: { x: p.x, y: y, z: p.z }, radius: radius, id: id });
    return s.m;
  };

  /* ---------- C4 beacons (placeholder body; hide via showBeaconBody:false when a c4_charge.glb is used) ---------- */
  DemolitionVFX.prototype._buildBeacons = function (n) {
    var THREE = this.THREE; this.beacons = [];
    var bodyGeo = new THREE.BoxGeometry(0.55, 0.22, 0.38);
    var bodyMat = new THREE.MeshStandardMaterial({ color: 0x3d3a2c, roughness: 0.7, metalness: 0.1 });
    for (var i = 0; i < n; i++) {
      var g = new THREE.Group();
      var body = new THREE.Mesh(bodyGeo, bodyMat); body.visible = this.showBeaconBody;
      var ledMat = new THREE.MeshBasicMaterial({ color: 0xff2030 });
      var led = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), ledMat); led.visible = this.showBeaconBody;
      var haloMat = new THREE.SpriteMaterial({ map: this.tex.disc, color: 0xff3040, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 });
      var halo = new THREE.Sprite(haloMat); halo.position.set(0, 0.17, 0); halo.scale.set(1.2, 1.2, 1);
      var light = new THREE.PointLight(0xff2a3a, 0, 6, 2);
      light.position.set(0, 0.3, 0);
      g.add(body, led, halo, light); g.visible = false;
      this.scene.add(g);
      this.beacons.push({ g: g, body: body, led: led, halo: halo, light: light, id: null, total: 10, left: 0, active: false, phase: 0, blink: 0 });
    }
  };
  DemolitionVFX.prototype.armCharge = function (d) {
    d = d || {};
    var b = null, i;
    if (d.chargeId != null) for (i = 0; i < this.beacons.length; i++) if (this.beacons[i].id === d.chargeId && this.beacons[i].active) b = this.beacons[i];
    if (!b) for (i = 0; i < this.beacons.length; i++) if (!this.beacons[i].active) { b = this.beacons[i]; break; }
    if (!b) b = this.beacons[0];
    var p = d.position || { x: 0, y: this.groundY, z: 0 };
    b.g.position.set(p.x, (p.y != null ? p.y : this.groundY) + 0.12, p.z);
    b.id = d.chargeId != null ? d.chargeId : null;
    b.total = d.seconds || 10; b.left = d.remaining != null ? d.remaining : b.total;
    b.active = true; b.phase = 0; b.g.visible = true;
    return b;
  };
  DemolitionVFX.prototype._disarm = function (chargeId, nearPos) {
    for (var i = 0; i < this.beacons.length; i++) {
      var b = this.beacons[i]; if (!b.active) continue;
      var match = chargeId != null ? b.id === chargeId : (nearPos ? b.g.position.distanceTo(this._v.set(nearPos.x, b.g.position.y, nearPos.z)) < 3 : true);
      if (match) { b.active = false; b.g.visible = false; }
    }
  };
  /** Read-only helper: current LED blink state (0..1) of an armed beacon, for driving an external c4_led material. */
  DemolitionVFX.prototype.getBeaconBlink = function (chargeId) {
    for (var i = 0; i < this.beacons.length; i++) { var b = this.beacons[i]; if (b.active && (chargeId == null || b.id === chargeId)) return b.blink; }
    return 0;
  };

  /* ---------- particle spawners ---------- */
  DemolitionVFX.prototype._spawnSparks = function (p, n, speed, up) {
    var P = this.sparks;
    for (var k = 0; k < n; k++) {
      var i = P.spawn(), i3 = i * 3;
      var a = this.rand() * 6.283, e = this.rr(-0.05, 1.2), sp = speed * this.rr(0.35, 1.25);
      P.pos[i3] = p.x + this.rr(-0.2, 0.2); P.pos[i3 + 1] = p.y + this.rr(0.15, 0.6); P.pos[i3 + 2] = p.z + this.rr(-0.2, 0.2);
      P.vel[i3] = Math.cos(a) * Math.cos(e) * sp; P.vel[i3 + 1] = Math.sin(e) * sp * (up || 1) + sp * 0.15; P.vel[i3 + 2] = Math.sin(a) * Math.cos(e) * sp;
      P.maxLife[i] = P.life[i] = this.rr(0.35, 0.95);
      P.size0[i] = this.rr(0.11, 0.22);
      P.stretch[i] = this.rr(0.05, 0.09);
      var hot = this.rand();
      P.col[i * 4] = 1; P.col[i * 4 + 1] = 0.72 + hot * 0.28; P.col[i * 4 + 2] = 0.35 + hot * 0.6; P.col[i * 4 + 3] = 1;
    }
  };
  DemolitionVFX.prototype._spawnEmbers = function (p, n, radius) {
    var P = this.embers;
    for (var k = 0; k < n; k++) {
      var i = P.spawn(), i3 = i * 3;
      P.pos[i3] = p.x + this.rr(-radius, radius) * 0.5; P.pos[i3 + 1] = p.y + this.rr(0.2, 2); P.pos[i3 + 2] = p.z + this.rr(-radius, radius) * 0.5;
      P.vel[i3] = this.rr(-0.8, 0.8); P.vel[i3 + 1] = this.rr(1.0, 3.0); P.vel[i3 + 2] = this.rr(-0.8, 0.8);
      P.maxLife[i] = P.life[i] = this.rr(2.0, 4.5);
      P.size0[i] = this.rr(0.07, 0.16); P.rot[i] = 0; P.spin[i] = 0;
      P.col[i * 4] = 1; P.col[i * 4 + 1] = this.rr(0.4, 0.65); P.col[i * 4 + 2] = 0.12; P.col[i * 4 + 3] = 1;
    }
  };
  DemolitionVFX.prototype._spawnSmoke = function (pool, p, n, o) {
    o = o || {};
    for (var k = 0; k < n; k++) {
      var i = pool.spawn(), i3 = i * 3;
      var a = this.rand() * 6.283, r = (o.spread || 1) * Math.sqrt(this.rand());
      pool.pos[i3] = p.x + Math.cos(a) * r; pool.pos[i3 + 1] = p.y + this.rr(0.2, o.height || 1.5); pool.pos[i3 + 2] = p.z + Math.sin(a) * r;
      var out = o.outward || 0;
      pool.vel[i3] = Math.cos(a) * out * this.rr(0.4, 1.2) + this.rr(-0.3, 0.3);
      pool.vel[i3 + 1] = this.rr(o.rise0 || 0.6, o.rise1 || 2.2);
      pool.vel[i3 + 2] = Math.sin(a) * out * this.rr(0.4, 1.2) + this.rr(-0.3, 0.3);
      pool.maxLife[i] = pool.life[i] = this.rr(o.life0 || 3.5, o.life1 || 7);
      pool.size0[i] = this.rr(o.s0a || 1.5, o.s0b || 3); pool.size1[i] = pool.size0[i] * this.rr(o.grow0 || 2.2, o.grow1 || 3.4);
      pool.rot[i] = this.rand() * 6.283; pool.spin[i] = this.rr(-0.5, 0.5);
      pool.alpha0[i] = this.rr(o.a0 || 0.45, o.a1 || 0.75);
      pool.drag[i] = o.drag || 0.6; pool.grav[i] = 0;
      var c = o.color || [0.32, 0.29, 0.27];
      var v = this.rr(0.85, 1.15);
      pool.col[i * 4] = c[0] * v; pool.col[i * 4 + 1] = c[1] * v; pool.col[i * 4 + 2] = c[2] * v; pool.col[i * 4 + 3] = 1;
    }
  };
  // Fire lobes: additive billowing fireball puffs. kind = 0 fire, 1 = fire that cools to smoke tint (still additive glow fading out)
  DemolitionVFX.prototype._spawnFire = function (p, n, o) {
    o = o || {};
    var P = this.fire;
    for (var k = 0; k < n; k++) {
      var i = P.spawn(), i3 = i * 3;
      var a = this.rand() * 6.283, r = (o.spread || 1) * Math.sqrt(this.rand());
      P.pos[i3] = p.x + Math.cos(a) * r; P.pos[i3 + 1] = p.y + this.rr(0.3, o.height || 1.6); P.pos[i3 + 2] = p.z + Math.sin(a) * r;
      var out = o.outward || 0;
      P.vel[i3] = Math.cos(a) * out * this.rr(0.5, 1.2); P.vel[i3 + 1] = this.rr(o.rise0 || 1.5, o.rise1 || 4); P.vel[i3 + 2] = Math.sin(a) * out * this.rr(0.5, 1.2);
      P.maxLife[i] = P.life[i] = this.rr(o.life0 || 0.35, o.life1 || 0.6);
      P.size0[i] = this.rr(o.s0a || 2, o.s0b || 3.5); P.size1[i] = P.size0[i] * this.rr(1.8, 2.6);
      P.rot[i] = this.rand() * 6.283; P.spin[i] = this.rr(-1.2, 1.2);
      P.alpha0[i] = this.rr(0.5, 0.7); P.drag[i] = o.drag || 1.6;
      P.kind[i] = o.delay ? this.rr(0, o.delay) : 0;   // spawn delay
      P.col[i * 4] = 1; P.col[i * 4 + 1] = 1; P.col[i * 4 + 2] = 1; P.col[i * 4 + 3] = 1;
    }
  };

  /* ---------- choreography ---------- */
  DemolitionVFX.prototype.detonate = function (d) {
    d = d || {};
    var p = d.position || { x: 0, y: this.groundY, z: 0 };
    var radius = d.radius || 8, strength = d.strength == null ? 1 : d.strength;
    var q = this.quality === 'low' ? 0.4 : 1;
    this._disarm(d.chargeId, p);
    // 0.00–0.08 s: blinding core flash light + core sprite + starburst
    this._flash(p, strength, radius);
    this._fireball(p, radius, strength);
    // incandescent ring shockwave + wider pressure ring + air dome
    this._ring(p, radius, strength, 0, false);
    this._ring(p, radius, strength, 0.06, true);
    var dm = this.domes[this._domeIdx = (this._domeIdx + 1) % this.domes.length];
    dm.t = 0; dm.r1 = radius * 1.1 * strength; dm.m.position.set(p.x, this.groundY + 0.02, p.z); dm.m.visible = true;
    // 0.05–0.45 s: billowing fireball lobes
    this._spawnFire(p, Math.round(26 * q), { spread: radius * 0.22, height: 2.2, rise0: 2.5, rise1: 6.5, outward: radius * 0.55, s0a: radius * 0.32, s0b: radius * 0.55, life0: 0.32, life1: 0.58 });
    this._spawnFire({ x: p.x, y: p.y + 0.6, z: p.z }, Math.round(16 * q), { spread: radius * 0.12, height: 2.0, rise0: 5, rise1: 9, outward: radius * 0.2, s0a: radius * 0.26, s0b: radius * 0.42, life0: 0.4, life1: 0.7, delay: 0.06 });
    // 0.02–0.90 s: spark streaks + ember drift
    this._spawnSparks(p, Math.round(260 * strength * q), 24 * strength, 1.0);
    this._spawnEmbers(p, Math.round(70 * q), radius * 0.6);
    // fire -> smoke transition: warm-lit dark smoke rising above the fireball, staggered
    this._spawnSmoke(this.smoke, { x: p.x, y: p.y + 1.0, z: p.z }, Math.round(30 * q), { spread: radius * 0.32, height: 3.2, rise0: 2.6, rise1: 5.5, outward: 1.4, s0a: radius * 0.3, s0b: radius * 0.5, grow0: 2.0, grow1: 3.0, life0: 4.5, life1: 8, a0: 0.55, a1: 0.85, color: [0.2, 0.19, 0.185] });
    // 0.20–2.50 s: dense base dust skirt rolling outward
    this._spawnSmoke(this.dust, { x: p.x, y: this.groundY, z: p.z }, Math.round(46 * q), { spread: radius * 0.45, height: 0.9, rise0: 0.3, rise1: 1.1, outward: radius * 0.75, s0a: radius * 0.32, s0b: radius * 0.55, grow0: 2.0, grow1: 2.8, life0: 2.4, life1: 4.2, a0: 0.55, a1: 0.8, drag: 0.9, color: [0.62, 0.55, 0.46] });
    // scorch with hot rim
    this.placeScorch(p, radius * 0.8);
    // camera shake, distance attenuated
    this._shake(p, radius, strength);
  };

  DemolitionVFX.prototype.debrisImpact = function (d) {
    d = d || {};
    var p = d.position || { x: 0, y: this.groundY, z: 0 };
    var size = d.size || 1, imp = d.impulse == null ? 1 : clamp(d.impulse / 10, 0.3, 2.5);
    var q = this.quality === 'low' ? 0.4 : 1;
    var n = Math.round((4 + size * 3) * imp * q);
    this._spawnSmoke(this.dust, { x: p.x, y: this.groundY, z: p.z }, n, { spread: size * 0.8, height: 0.5, rise0: 0.4, rise1: 1.6, outward: 1.2 + size, s0a: size * 1.0, s0b: size * 1.8, life0: 3, life1: 6, a0: 0.4, a1: 0.65, color: [0.62, 0.55, 0.46] });
    this._spawnSparks(p, Math.round(5 * imp * q), 7, 0.8);
  };

  DemolitionVFX.prototype.structureCollapsed = function (d) {
    d = d || {};
    var p = d.position || { x: 0, y: this.groundY, z: 0 };
    var radius = d.radius || 10, q = this.quality === 'low' ? 0.4 : 1;
    this._spawnSmoke(this.dust, { x: p.x, y: this.groundY, z: p.z }, Math.round(34 * q), { spread: radius * 0.7, height: 1.2, rise0: 0.5, rise1: 1.8, outward: radius * 0.35, s0a: radius * 0.32, s0b: radius * 0.55, grow0: 1.8, grow1: 2.6, life0: 4, life1: 7, a0: 0.28, a1: 0.45, drag: 0.35, color: [0.66, 0.59, 0.5] });
    this._spawnSmoke(this.smoke, p, Math.round(18 * q), { spread: radius * 0.5, height: 3, rise0: 1, rise1: 3, s0a: radius * 0.35, s0b: radius * 0.6, life0: 6, life1: 10, a0: 0.45, a1: 0.7, color: [0.24, 0.23, 0.22] });
    this._spawnEmbers(p, Math.round(36 * q), radius * 0.6);
    this._shake(p, radius * 1.2, 0.45);
  };

  DemolitionVFX.prototype._shake = function (p, radius, strength) {
    var dist = 0;
    if (this.camera) dist = this.camera.position.distanceTo(this._v.set(p.x, p.y, p.z));
    var R = Math.max(1e-3, radius * this.shakeRadiusMul);
    var f = clamp(1 - dist / R, 0, 1);
    var trauma = clamp(strength, 0, 1.5) * f * f;
    if (trauma > 0.001) this._emit('sf:camera-shake', { trauma: trauma, position: { x: p.x, y: p.y, z: p.z }, source: 'demolition', distance: dist });
    return trauma;
  };

  DemolitionVFX.prototype._emit = function (name, detail) {
    this.emitTarget.dispatchEvent(new CustomEvent(name, { detail: detail }));
  };

  /* ---------- events ---------- */
  DemolitionVFX.prototype.listen = function () {
    var self = this, t = this.listenTarget;
    var on = function (name, fn) { var h = function (e) { fn(e.detail || {}); }; t.addEventListener(name, h); self.events.push([name, h]); };
    on('sf:charge-armed', function (d) { self.armCharge(d); });
    on('sf:charge-defused', function (d) { self._disarm(d.chargeId, null); });
    on('sf:blast-detonate', function (d) { self.detonate(d); });
    on('sf:debris-impact', function (d) { self.debrisImpact(d); });
    on('sf:structure-collapsed', function (d) { self.structureCollapsed(d); });
  };
  DemolitionVFX.prototype.dispose = function () {
    for (var i = 0; i < this.events.length; i++) this.listenTarget.removeEventListener(this.events[i][0], this.events[i][1]);
    this.events.length = 0;
  };

  /** Optional: feed a depth texture for soft particles. */
  DemolitionVFX.prototype.setDepthTexture = function (depthTex, w, h, near, far, softDist) {
    this.smoke.setDepth(depthTex, w, h, near, far, softDist);
    this.dust.setDepth(depthTex, w, h, near, far, softDist);
  };

  /* ---------- per-frame ---------- */
  DemolitionVFX.prototype.update = function (dt) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    var i;

    // beacons: blink rate accelerates as countdown nears 0 (1.2 Hz -> 14 Hz)
    for (i = 0; i < this.beacons.length; i++) {
      var b = this.beacons[i]; if (!b.active) continue;
      b.left = Math.max(0, b.left - dt);
      var prog = 1 - b.left / Math.max(0.01, b.total);
      var hz = 1.2 + Math.pow(prog, 2.2) * 12.8;
      b.phase += dt * hz;
      var on = (b.phase % 1) < 0.35 ? 1 : 0;
      if (b.left <= 0.6) on = 1;
      b.blink = on * (0.35 + 0.65 * prog) + (1 - on) * 0.05;
      b.led.material.color.setRGB(0.25 + 0.75 * on, 0.08 * on, 0.1 * on);
      b.halo.material.opacity = 0.15 + 0.85 * on;
      var hs = 0.9 + on * (0.5 + prog * 0.6); b.halo.scale.set(hs, hs, 1);
      b.light.intensity = on * (2 + prog * 4);
    }

    // flashes: peak through 0.08 s, warm afterglow to ~0.6 s; core sprite + starburst
    var blastInt = 0;
    for (i = 0; i < this.flashes.length; i++) {
      var f = this.flashes[i]; if (!f.active) continue;
      f.t += dt;
      var t = f.t, R = f.radius;
      var li;
      if (t <= 0.08) li = f.peak;
      else li = f.peak * (0.55 * Math.exp(-(t - 0.08) * 7) + 0.12 * Math.exp(-(t - 0.08) * 2.2));
      f.light.intensity = li;
      blastInt = Math.max(blastInt, li / 900);
      if (t > 0.7) { f.light.visible = false; f.light.intensity = 0; }
      // core: blinding for 0–0.08, fades by ~0.22
      var cu = t / 0.22;
      if (cu < 1) {
        var cs = R * (0.42 + 0.6 * smooth(0, 1, cu)) * f.strength;
        f.core.scale.set(cs, cs, 1);
        f.core.material.opacity = t < 0.05 ? 1 : Math.pow(1 - (t - 0.05) / 0.17, 1.3);
        f.core.visible = true;
      } else { f.core.visible = false; f.core.material.opacity = 0; }
      var su = t / 0.16;
      if (su < 1) {
        var ss = R * (0.8 + 1.1 * smooth(0, 1, su)) * f.strength;
        f.star.scale.set(ss, ss * 0.8, 1);
        f.star.material.opacity = Math.pow(1 - su, 1.2);
        f.star.visible = true;
      } else { f.star.visible = false; f.star.material.opacity = 0; }
      if (t > 0.7 && !f.core.visible) f.active = false;
    }
    this._blastLight.intensity = blastInt;
    var bl = this._blastLight;
    [this.smoke, this.dust].forEach(function (P) {
      P.mat.uniforms.uLightPos.value.copy(bl.pos); P.mat.uniforms.uLightInt.value = bl.intensity * 2.2;
    });

    // fireball hero sprites
    for (i = 0; i < this.fireballs.length; i++) {
      var fb = this.fireballs[i]; if (!fb.s.visible) continue;
      fb.t += dt;
      if (fb.t < 0) { fb.s.material.opacity = 0; continue; }
      var u = fb.t / fb.dur;
      if (u >= 1) { fb.s.visible = false; fb.s.material.opacity = 0; continue; }
      var sc = fb.size * (0.45 + 0.85 * (1 - Math.pow(1 - u, 3)));
      fb.s.scale.set(sc, sc, 1);
      fb.s.material.opacity = (u < 0.08 ? u / 0.08 : Math.pow(1 - (u - 0.08) / 0.92, 1.5)) * 0.5;
      fb.s.position.y += fb.rise * dt * (1 - u);
      fb.s.material.rotation += dt * 0.5;
    }

    // fire lobes (additive)
    this._stepFire(dt);

    // rings
    for (i = 0; i < this.rings.length; i++) {
      var r = this.rings[i];
      if (r.t >= r.dur) { r.m.visible = false; continue; }
      r.t += dt;
      if (r.t < 0) { r.m.visible = false; continue; }
      var ru = r.t / r.dur, e = 1 - Math.pow(1 - ru, 3);
      var rad = r.r0 + (r.r1 - r.r0) * e;
      r.m.visible = true; r.m.scale.set(rad, rad, 1);
      r.m.material.uniforms.uT.value = this.time;
      r.m.material.uniforms.uAlpha.value = Math.pow(1 - ru, 1.3) * 0.26;
      if (ru >= 1) r.m.visible = false;
    }
    for (i = 0; i < this.domes.length; i++) {
      var d = this.domes[i]; if (!d.m.visible) continue;
      d.t += dt;
      var du = d.t / d.dur;
      if (du >= 1) { d.m.visible = false; continue; }
      var dr = 0.5 + (d.r1 - 0.5) * (1 - Math.pow(1 - du, 3));
      d.m.scale.set(dr, dr * 0.8, dr);
      d.m.material.uniforms.uAlpha.value = Math.pow(1 - du, 1.5) * 0.3;
    }

    // scorches: fade in, hold, long fade out; hot rim cools with uT
    for (i = 0; i < this.scorches.length; i++) {
      var s = this.scorches[i]; if (!s.m.visible) continue;
      s.t += dt;
      var op = s.t < s.fadeIn ? s.t / s.fadeIn : 1 - clamp((s.t - s.life * 0.6) / (s.life * 0.4), 0, 1);
      s.m.material.uniforms.uOpacity.value = op * 0.95;
      s.m.material.uniforms.uT.value = s.t;
      if (s.t >= s.life) s.m.visible = false;
    }

    this._stepStreaks(dt);
    this._stepEmbers(dt);
    this._stepSmoke(this.smoke, dt, false);
    this._stepSmoke(this.dust, dt, true);
  };

  DemolitionVFX.prototype._stepFire = function (dt) {
    var P = this.fire;
    for (var i = 0; i < P.count; i++) {
      var i4 = i * 4;
      if (P.life[i] <= 0) { if (P.data[i4 + 2] !== 0) P.data[i4 + 2] = 0; continue; }
      if (P.kind[i] > 0) { P.kind[i] -= dt; P.data[i4 + 2] = 0; continue; }
      var i3 = i * 3;
      P.life[i] -= dt;
      var dr = Math.exp(-P.drag[i] * dt);
      P.vel[i3] *= dr; P.vel[i3 + 2] *= dr; P.vel[i3 + 1] *= Math.exp(-0.8 * dt);
      P.pos[i3] += P.vel[i3] * dt; P.pos[i3 + 1] += P.vel[i3 + 1] * dt; P.pos[i3 + 2] += P.vel[i3 + 2] * dt;
      var age = 1 - clamp(P.life[i] / P.maxLife[i], 0, 1);
      P.rot[i] += P.spin[i] * dt;
      var fadeIn = clamp(age / 0.1, 0, 1);
      var fadeOut = 1 - smooth(0.55, 1, age);
      P.data[i4] = P.size0[i] + (P.size1[i] - P.size0[i]) * (1 - Math.pow(1 - age, 2));
      P.data[i4 + 1] = P.rot[i];
      P.data[i4 + 2] = P.life[i] > 0 ? P.alpha0[i] * fadeIn * fadeOut : 0;
      // cooling tint: white-gold -> orange -> deep red
      var cool = smooth(0.25, 1, age);
      P.col[i4] = 1; P.col[i4 + 1] = 1 - 0.45 * cool; P.col[i4 + 2] = 1 - 0.75 * cool;
    }
    P.flush();
  };

  DemolitionVFX.prototype._stepStreaks = function (dt) {
    var P = this.sparks, gy = this.groundY;
    P.mat.uniforms.uDt.value = dt;
    for (var i = 0; i < P.count; i++) {
      var i4 = i * 4;
      if (P.life[i] <= 0) { if (P.data[i4 + 2] !== 0) P.data[i4 + 2] = 0; continue; }
      var i3 = i * 3;
      P.life[i] -= dt;
      var dr = Math.exp(-1.1 * dt);
      P.vel[i3] *= dr; P.vel[i3 + 2] *= dr; P.vel[i3 + 1] = P.vel[i3 + 1] * dr - 16 * dt;
      P.pos[i3] += P.vel[i3] * dt; P.pos[i3 + 1] += P.vel[i3 + 1] * dt; P.pos[i3 + 2] += P.vel[i3 + 2] * dt;
      if (P.pos[i3 + 1] < gy + 0.03) { P.pos[i3 + 1] = gy + 0.03; P.vel[i3 + 1] *= -0.4; P.vel[i3] *= 0.65; P.vel[i3 + 2] *= 0.65; }
      var u = clamp(P.life[i] / P.maxLife[i], 0, 1);
      var sp = Math.sqrt(P.vel[i3] * P.vel[i3] + P.vel[i3 + 1] * P.vel[i3 + 1] + P.vel[i3 + 2] * P.vel[i3 + 2]);
      P.data[i4] = P.size0[i] * (0.5 + 0.5 * u);
      P.data[i4 + 1] = Math.max(P.size0[i] * 2, sp * P.stretch[i]) * (0.4 + 0.6 * u);
      P.data[i4 + 2] = P.life[i] > 0 ? Math.min(1, u * 2.2) : 0;
      // cooling: white-hot -> orange -> red
      var c = 1 - u;
      P.col[i4 + 1] = Math.max(0.25, P.col[i4 + 1] - 0); P.col[i4 + 1] *= 1;
      P.col[i4] = 1; P.col[i4 + 2] = Math.max(0.08, P.col[i4 + 2] * (1 - 0.6 * c * dt * 0));
    }
    P.flush();
  };

  DemolitionVFX.prototype._stepEmbers = function (dt) {
    var P = this.embers;
    for (var i = 0; i < P.count; i++) {
      var i4 = i * 4;
      if (P.life[i] <= 0) { if (P.data[i4 + 2] !== 0) P.data[i4 + 2] = 0; continue; }
      var i3 = i * 3;
      P.life[i] -= dt;
      var dr = Math.exp(-0.25 * dt);
      P.vel[i3] *= dr; P.vel[i3 + 2] *= dr; P.vel[i3 + 1] *= Math.exp(-0.6 * dt);
      P.pos[i3] += (P.vel[i3] + Math.sin(this.time * 2 + i) * 0.35) * dt; P.pos[i3 + 1] += P.vel[i3 + 1] * dt; P.pos[i3 + 2] += (P.vel[i3 + 2] + Math.cos(this.time * 1.7 + i) * 0.3) * dt;
      var u = clamp(P.life[i] / P.maxLife[i], 0, 1);
      var flick = 0.55 + 0.45 * Math.sin(this.time * 17 + i * 1.3);
      P.data[i4] = P.size0[i] * (0.4 + 0.6 * u); P.data[i4 + 1] = 0; P.data[i4 + 2] = P.life[i] > 0 ? Math.min(1, u * 1.6) * flick : 0;
    }
    P.flush();
  };

  DemolitionVFX.prototype._stepSmoke = function (P, dt, dust) {
    for (var i = 0; i < P.count; i++) {
      var i4 = i * 4;
      if (P.life[i] <= 0) { if (P.data[i4 + 2] !== 0) P.data[i4 + 2] = 0; continue; }
      var i3 = i * 3;
      P.life[i] -= dt;
      var dr = Math.exp(-(P.drag[i] || 0.5) * dt);
      P.vel[i3] *= dr; P.vel[i3 + 2] *= dr; P.vel[i3 + 1] *= Math.exp(-0.35 * dt);
      if (dust) { var c = Math.sin(this.time * 0.9 + i * 1.7) * 0.25; P.vel[i3] += c * dt; P.vel[i3 + 2] += Math.cos(this.time * 0.7 + i) * 0.25 * dt; }
      else { P.vel[i3 + 1] += 0.35 * dt; }   // buoyant smoke column
      P.pos[i3] += P.vel[i3] * dt; P.pos[i3 + 1] += P.vel[i3 + 1] * dt; P.pos[i3 + 2] += P.vel[i3 + 2] * dt;
      var age = 1 - clamp(P.life[i] / P.maxLife[i], 0, 1);
      var ease = 1 - Math.pow(1 - age, 2);
      P.rot[i] += P.spin[i] * dt;
      var fadeIn = clamp(age / (dust ? 0.06 : 0.1), 0, 1);
      var fadeOut = Math.pow(1 - age, dust ? 1.3 : 1.5);
      // smoke stays hidden while the fireball is bright, then billows in (fire -> smoke handoff)
      if (!dust) fadeIn *= smooth(0.0, 0.12, age);
      P.data[i4] = P.size0[i] + (P.size1[i] - P.size0[i]) * ease;
      P.data[i4 + 1] = P.rot[i];
      P.data[i4 + 2] = P.life[i] > 0 ? P.alpha0[i] * fadeIn * fadeOut : 0;
    }
    P.flush();
  };

  return {
    create: function (opts) { return new DemolitionVFX(opts); },
    createDemolitionVFX: function (opts) { return new DemolitionVFX(opts); },
    DemolitionVFX: DemolitionVFX,
    version: '2.0.0'
  };
});

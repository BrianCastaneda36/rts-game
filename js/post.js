// Render pipeline + quality tiers (step 6a).
//  WebGPURenderer (WebGPU or its WebGL2 backend): TSL PostProcessing - GTAO (MRT normals) + bloom + HDR grade + SMAA/FXAA,
//    CSM on the real WebGPU backend at High. The scene pass always writes MRT normals so tiers can switch at runtime
//    without the 0.170 WebGL2 "missing fragment outputs" bug (the pipeline is built before the first frame).
//  WebGLRenderer (?webgl=1 / no adapter): reduced look - EffectComposer bloom on High, CSS grade + vignette on every tier.
// Tiers: Low (grade + FXAA, no shadows, DPR 1), Med (+ bloom, shadows, DPR <= 1.25), High (+ GTAO, SMAA, DPR <= 1.5).
// Overrides: ?q=low|med|high, ?ao=0 ?bloom=0 ?grade=0 ?aa=0 ?csm=1 (force CSM on the WebGL2 backend).
export const TIERS = ['Low', 'Med', 'High'];
const Q = new URLSearchParams(location.search), off = k => Q.get(k) === '0';

export function defaultTier(renderer) {
  const qs = (Q.get('q') || '').toLowerCase(); const fromQ = TIERS.find(t => t.toLowerCase() === qs); if (fromQ) return fromQ;
  try { const s = localStorage.getItem('irondom_quality'); if (TIERS.includes(s)) return s; } catch (e) { /* private mode */ }
  if (matchMedia('(pointer: coarse)').matches) return 'Low';
  return renderer.isWebGPURenderer && renderer.backend && renderer.backend.isWebGPUBackend ? 'High' : 'Med';
}

function lensAmount(g, tier) {
  if (tier !== 'High' || !g || g.isSpaceMode || (g.dc && g.dc.active) || off('dof')) return 0;
  const zoom = Math.max(0, Math.min(1, (52 - g.camDist) / 30));
  return 0.65 + 0.35 * zoom;
}

export async function makePipeline(THREE, renderer, scene, camera, sun) {
  return renderer.isWebGPURenderer && THREE.PostProcessing ? makeTSL(THREE, renderer, scene, camera, sun) : makeGL(THREE, renderer, scene, camera);
}

async function makeTSL(THREE, renderer, scene, camera, sun) {
  const { pass, mrt, output, transformedNormalView, vec3, vec4, float, uniform, screenUV, luminance, mix, smoothstep, saturation, renderOutput, If, time, rand, fract, Fn, convertToTexture, screenSize, vec2 } = THREE;
  const info = { kind: 'tsl', csm: null };
  const realGPU = renderer.backend && renderer.backend.isWebGPUBackend;
  if (!off('csm') && (realGPU || Q.get('csm') === '1')) {
    try {
      const { CSMShadowNode } = await import('three/addons/csm/CSMShadowNode.js');
      sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03;
      const csm = new CSMShadowNode(sun, { cascades: 3, maxFar: 260, mode: 'practical', lightMargin: 120 });
      csm.fade = true; sun.shadow.shadowNode = csm; info.csm = csm;
    } catch (e) { console.warn('[post] CSM unavailable', e); }
  }
  const scenePass = pass(scene, camera);
  scenePass.setMRT(mrt({ output, normal: transformedNormalView }));
  const base = scenePass.getTextureNode('output');
  // v61 G2: GTAO denoised (DenoiseNode if available in r170, else gaussianBlur) and weighted to indirect/shadowed light
  let aoRaw = null;
  if (!off('ao')) {
    const { ao } = await import('three/addons/tsl/display/GTAONode.js');
    const depthN = scenePass.getTextureNode('depth'), normN = scenePass.getTextureNode('normal');
    const aoN = ao(depthN, normN, camera);
    aoN.resolutionScale = 0.5; aoN.radius.value = 1.85; aoN.thickness.value = 2.6; aoN.distanceExponent.value = 1.35; aoN.scale.value = 1.35;
    let denoised = null;
    try {
      const { denoise } = await import('three/addons/tsl/display/DenoiseNode.js');
      if (typeof denoise === 'function') {
        denoised = denoise(aoN.getTextureNode(), depthN, normN, camera).r;
        info.aoDenoise = 'DenoiseNode';
      }
    } catch (e) {}
    if (!denoised) {
      const { gaussianBlur } = await import('three/addons/tsl/display/GaussianBlurNode.js');
      denoised = gaussianBlur(aoN.getTextureNode(), null, 2).r;
      info.aoDenoise = 'gaussianBlur';
    }
    aoRaw = denoised;
  }
  const { bloom } = await import('three/addons/tsl/display/BloomNode.js');
  const { fxaa } = await import('three/addons/tsl/display/FXAANode.js');
  const { smaa } = await import('three/addons/tsl/display/SMAANode.js');
  // v63 filmic grade on top of the existing tone mapping (tone mapping and exposure are untouched).
  // S-curve preserves overall midtone brightness; the scanned-ground albedo is handled separately.
  const contrast = uniform(0.22), sat = uniform(0.97), vigAmt = uniform(0.28);
  const grade = c => {
    if (off('grade')) return c;
    let g = c.rgb.max(0.0);
    const l0 = luminance(g).toVar();
    const p = l0.clamp(0.0, 1.0).pow(float(1.0 / 2.2)).toVar();
    const protect = float(1.0).sub(smoothstep(0.68, 1.0, p));
    const bend = p.mul(2.0).sub(1.0).mul(p).mul(float(1.0).sub(p)).mul(2.0);
    const curved = p.add(bend.mul(contrast).mul(protect));
    const ratio = curved.max(0.00001).pow(2.2).div(l0.max(0.00001));
    // Preserve HDR highlights above 1 and avoid changing pure black.
    const applied = THREE.select(l0.greaterThan(0.00001).and(l0.lessThan(1.0)), ratio, float(1.0));
    g = g.mul(applied);
    // Luminance-neutral teal shadows and warm highlights; protect the brightest highlights.
    let tint = mix(vec3(0.8528, 1.0407, 1.0305), vec3(1.0362, 0.9966, 0.9272), smoothstep(0.025, 0.45, luminance(g)));
    tint = mix(tint, vec3(1.0), smoothstep(0.7, 1.8, l0));
    g = g.mul(tint);
    // Gently restrained overall saturation, with terrain saturation restored in the terrain material.
    g = saturation(g, sat).max(0.0);
    const d = screenUV.sub(0.5).length();
    return g.mul(float(1.0).sub(smoothstep(0.32, 0.70, d).mul(vigAmt)));
  };
  // High-tier lens effect: depth of field combined with a sharp central tilt-shift band.
  // Uniforms switch it off immediately in Direct Control without changing shader programs.
  const dofAmt = uniform(0), dofFocus = uniform(50);
  const grainAmt = uniform(0.025), caAmt = uniform(0.0005);
  const viewZ = scenePass.getViewZNode('depth');
  const tiltShift = (col) => {
    const tex = convertToTexture(col);
    return Fn(() => {
      const sharp = tex.rgb;
      const outv = vec4(sharp, 1.0).toVar();
      If(dofAmt.greaterThan(0.001), () => {
        const band = smoothstep(0.15, 0.48, screenUV.y.sub(0.5).abs());
        const depth = viewZ.negate().sub(dofFocus).abs().div(dofFocus.max(1.0));
        const defocus = smoothstep(0.15, 0.80, depth);
        const radius = THREE.max(band.mul(0.0065), defocus.mul(band.mul(0.0035).add(0.0015))).mul(dofAmt).toVar();
        const st = vec2(screenSize.y.div(screenSize.x.max(1.0)), 1.0).mul(radius).toVar();
        let acc = vec3(sharp);
        const taps = [[1,0],[-1,0],[0,1],[0,-1],[0.7,0.7],[-0.7,0.7],[0.7,-0.7],[-0.7,-0.7],[0.45,0],[-0.45,0],[0,0.45],[0,-0.45]];
        for (const [x,y] of taps) acc = acc.add(tex.uv(screenUV.add(st.mul(vec2(x,y)))).rgb);
        outv.assign(vec4(acc.div(13.0), 1.0));
      });
      return outv;
    })();
  };
  const filmFinish = (col) => {
    const tex = convertToTexture(col);
    const fin = Fn(() => {
      const uvN = tex.uvNode || screenUV;
      // chromatic aberration: radial, grows toward the edges
      const c = uvN.sub(0.5), r2 = c.dot(c);
      const off2 = c.mul(r2).mul(caAmt.mul(4.0));
      const cr = tex.uv(uvN.add(off2)), cg = tex.uv(uvN), cb = tex.uv(uvN.sub(off2));
      let rgb = vec3(cr.r, cg.g, cb.b);
      // film grain: animated, stronger in the midtones, weaker in blacks and whites
      const n = rand(fract(uvN.mul(screenSize).add(fract(time.mul(7.0)).mul(311.7)))).sub(0.5);
      const l = luminance(rgb);
      const gw = smoothstep(0.0, 0.25, l).mul(smoothstep(1.0, 0.7, l)).mul(0.7).add(0.3);
      rgb = rgb.add(n.mul(grainAmt).mul(gw));
      return vec4(rgb, 1.0);
    });
    return fin();
  };
  const outputs = {};
  for (const tier of TIERS) {
    let col = base;
    if (tier === 'High' && aoRaw) {
      // Indirect-light-weighted AO: strong in crevices/shadows, preserves direct sunlight
      const indirectW = float(1.0).sub(smoothstep(0.18, 0.58, luminance(col)).mul(0.75));
      col = col.mul(mix(float(1.0), aoRaw, indirectW.mul(0.62)));
    }
    if (tier === 'High' && !off('dof')) col = tiltShift(col); // DOF on linear HDR, before bloom so bokeh keeps bright highlights
    if (tier !== 'Low' && !off('bloom')) col = col.add(bloom(col, tier === 'High' ? 0.36 : 0.22, 0.35, 1.35));
    col = grade(col);
    const aa = !off('aa');
    let o = aa ? renderOutput(col) : col;
    if (tier === 'High' && !off('film')) o = filmFinish(o);
    outputs[tier] = aa ? (tier === 'High' ? smaa : fxaa)(o) : o;
  }
  const post = new THREE.PostProcessing(renderer);
  let cur = null;
  return {
    info, contrast, sat,
    setTier(t) { if (t === cur) return; cur = t; const aa = !off('aa'); post.outputColorTransform = !aa; post.outputNode = outputs[t]; post.needsUpdate = true; },
    render() {
      const g = window.game;
      const want = lensAmount(g, cur);
      if (want === 0) dofAmt.value = 0; // Direct Control / lower tiers: disable immediately
      else dofAmt.value += (want - dofAmt.value) * 0.2;
      if (want > 0) dofFocus.value = g.camDist;
      post.render();
    },
    cine: { dofAmt, dofFocus, grainAmt, caAmt },
    resize() {},
  };
}

async function makeGL(THREE, renderer, scene, camera) {
  const info = { kind: 'gl' };
  const cv = renderer.domElement;
  const vig = document.getElementById('vignette') || Object.assign(document.createElement('div'), { id: 'vignette' });
  if (!vig.parentNode) document.getElementById('view').appendChild(vig);
  let composer = null, bloomPass = null;
  if (!off('bloom')) {
    try {
      const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
        import('three/addons/postprocessing/EffectComposer.js'), import('three/addons/postprocessing/RenderPass.js'),
        import('three/addons/postprocessing/UnrealBloomPass.js'), import('three/addons/postprocessing/OutputPass.js')]);
      const sz = renderer.getDrawingBufferSize(new THREE.Vector2());
      const rt = new THREE.WebGLRenderTarget(sz.x, sz.y, { type: THREE.HalfFloatType, samples: 4 }); // keep MSAA through the composer
      composer = new EffectComposer(renderer, rt);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(new THREE.Vector2(sz.x / 2, sz.y / 2), 0.34, 0.42, 1.05); composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    } catch (e) { console.warn('[post] composer unavailable', e); composer = null; }
  }
  // v63 WebGL filmic grade: baked split-tone curve, restrained saturation and CSS vignette.
  // Two filter primitives; no additional GL programs on Low or Med.
  if (!off('grade') && !document.getElementById('sfCineGrade')) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.id = 'sfCineGrade'; svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.style.position = 'absolute';
    svg.innerHTML = '<filter id="sfCineGradeF" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">'
      + '<feColorMatrix type="saturate" values="0.97"/>'
      + '<feComponentTransfer><feFuncR type="table" tableValues="0 0.0085 0.0175 0.0272 0.0374 0.0481 0.0593 0.071 0.0831 0.0958 0.1089 0.1226 0.1366 0.1512 0.1662 0.1817 0.1976 0.214 0.2308 0.2481 0.2658 0.2839 0.3024 0.3213 0.3405 0.3601 0.38 0.4001 0.4205 0.4411 0.4618 0.4826 0.5034 0.5243 0.545 0.5657 0.5861 0.6063 0.6262 0.6457 0.6647 0.6834 0.702 0.7203 0.7384 0.7557 0.7723 0.7877 0.8021 0.8155 0.8282 0.8401 0.8516 0.8627 0.8736 0.8844 0.8954 0.9065 0.9181 0.9301 0.9427 0.956 0.97 0.9847 1"/><feFuncG type="table" tableValues="0 0.0093 0.0193 0.0299 0.0411 0.0529 0.0652 0.0781 0.0915 0.1053 0.1197 0.1344 0.1496 0.1652 0.1811 0.1973 0.2139 0.2307 0.2478 0.2651 0.2826 0.3003 0.3181 0.3361 0.3542 0.3724 0.3907 0.409 0.4274 0.4459 0.4644 0.4829 0.5014 0.5199 0.5384 0.5569 0.5754 0.5939 0.6123 0.6308 0.6492 0.6674 0.6856 0.7035 0.7211 0.738 0.7542 0.7696 0.7843 0.7984 0.8118 0.8248 0.8373 0.8496 0.8618 0.8739 0.8863 0.8989 0.9119 0.9254 0.9394 0.9539 0.969 0.9844 1"/><feFuncB type="table" tableValues="0 0.0093 0.0192 0.0297 0.0408 0.0525 0.0648 0.0776 0.0909 0.1047 0.1189 0.1335 0.1485 0.1639 0.1795 0.1955 0.2116 0.228 0.2446 0.2613 0.2782 0.2951 0.3122 0.3293 0.3464 0.3636 0.3808 0.398 0.4152 0.4323 0.4495 0.4667 0.4839 0.5011 0.5183 0.5355 0.5528 0.5701 0.5875 0.605 0.6226 0.6401 0.6575 0.6746 0.6916 0.7078 0.7234 0.7388 0.754 0.7691 0.7839 0.7985 0.8129 0.8272 0.8416 0.856 0.8708 0.8859 0.9014 0.9174 0.9338 0.9505 0.9673 0.9839 1"/></feComponentTransfer>'
      + '</filter>'
      + '<filter id="sfCineGrainF"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>';
    document.body.appendChild(svg);
  }
  const grain = document.getElementById('sfCineGrain') || Object.assign(document.createElement('div'), { id: 'sfCineGrain' });
  if (!grain.parentNode) {
    grain.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:1;opacity:0.03;mix-blend-mode:overlay;filter:url(#sfCineGrainF);display:none';
    (document.getElementById('view') || document.body).appendChild(grain);
  }
  // High-tier DOF + tilt-shift. Load only when High is selected so Med startup does no extra work.
  let bokeh = null, bokehLoading = null;
  function loadLens() {
    if (!composer || off('dof') || bokeh || bokehLoading) return bokehLoading;
    bokehLoading = import('three/addons/postprocessing/BokehPass.js').then(({ BokehPass }) => {
      const lens = new BokehPass(scene, camera, { focus: 50, aperture: 0.00006, maxblur: 0.0065 });
      // Combine depth-based blur with a screen-space tilt-shift band in the same shader.
      const mat = lens.materialBokeh;
      mat.uniforms.sfAmount = { value: 0 };
      mat.fragmentShader = 'uniform float sfAmount;' + String.fromCharCode(10) + mat.fragmentShader
        .replace('vec2 dofblur = vec2 ( clamp( factor * aperture, -maxblur, maxblur ) );',
          'float sfBand = smoothstep(0.15, 0.48, abs(vUv.y - 0.5)); float sfDepth = smoothstep(0.15, 0.80, abs(factor) / max(focus, 1.0)); vec2 dofblur = vec2(max(sfBand * maxblur, sfDepth * (sfBand * 0.0035 + 0.0015)) * sfAmount);');
      mat.needsUpdate = true;
      lens.enabled = false;
      composer.insertPass(lens, 1); // linear HDR, after the scene and before bloom
      bokeh = lens;
    }).catch(e => { console.warn('[post] DOF unavailable', e); });
    return bokehLoading;
  }
  if (defaultTier(renderer) === 'High') await loadLens();
  let cur = null;
  const cine = { lens: false };
  return {
    info, cine,
    setTier(t) {
      cur = t; info.bloom = !!composer && t === 'High';
      if (bloomPass) { bloomPass.strength = 0.34; bloomPass.threshold = 1.1; }
      if (!off('grade')) { cv.style.filter = 'url(#sfCineGradeF)'; vig.style.display = ''; }
      grain.style.display = (t === 'High' && !off('film')) ? '' : 'none';
      if (t === 'High') void loadLens();
      else { if (bokeh) bokeh.enabled = false; cine.lens = false; }
    },
    render() {
      if (composer && cur === 'High') {
        const amount = lensAmount(window.game, cur);
        if (bokeh) {
          bokeh.enabled = amount > 0;
          if (bokeh.enabled) {
            bokeh.uniforms.focus.value = window.game.camDist;
            bokeh.materialBokeh.uniforms.sfAmount.value = amount;
          }
        }
        cine.lens = !!(bokeh && bokeh.enabled);
        composer.render();
      } else {
        if (bokeh) bokeh.enabled = false;
        cine.lens = false;
        renderer.render(scene, camera);
      }
    },
    resize() { if (composer) { const sz = renderer.getDrawingBufferSize(new THREE.Vector2()); composer.setPixelRatio(1); composer.setSize(sz.x, sz.y); } },
  };
}

// ?fps=1 / Shift+F overlay: fps (EMA), frame ms, tier, renderer, draw calls
export class FpsMeter {
  constructor(game) {
    this.g = game; this.el = document.createElement('div'); this.el.id = 'fpsBox'; document.body.appendChild(this.el);
    this.on = /[?&]fps=1\b/.test(location.search); this.el.style.display = this.on ? '' : 'none';
    this.fps = 60; this.ms = 16; this.t = 0; this.frames = 0; this.acc = 0; window.__fps = 0;
  }
  toggle() { this.on = !this.on; this.el.style.display = this.on ? '' : 'none'; }
  tick(frameMs, dt) {
    this.ms += (frameMs - this.ms) * 0.1; this.frames++; this.acc += dt;
    if (this.acc >= 0.5) { this.fps = this.frames / this.acc; window.__fps = this.fps; this.frames = 0; this.acc = 0;
      if (this.on) { const r = this.g.renderer.info, calls = (r.render && (r.render.drawCalls ?? r.render.calls)) || 0;
        this.el.textContent = `${this.fps.toFixed(0)} fps · ${this.ms.toFixed(1)} ms · ${this.g.quality} · ${this.g.rendererName}${this.g.pipe ? ' · ' + this.g.pipe.info.kind : ''} · ${calls} draws`; } }
  }
}

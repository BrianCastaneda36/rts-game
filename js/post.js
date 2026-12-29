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

export async function makePipeline(THREE, renderer, scene, camera, sun) {
  return renderer.isWebGPURenderer && THREE.PostProcessing ? makeTSL(THREE, renderer, scene, camera, sun) : makeGL(THREE, renderer, scene, camera);
}

async function makeTSL(THREE, renderer, scene, camera, sun) {
  const { pass, mrt, output, transformedNormalView, vec3, float, uniform, screenUV, luminance, mix, smoothstep, saturation, renderOutput } = THREE;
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
  const contrast = uniform(1.12), sat = uniform(1.14), vigAmt = uniform(0.20);
  const grade = c => { // linear HDR: contrast around mid-grey, cool shadows / warm highlights, vibrance, vignette
    if (off('grade')) return c;
    const mid = float(0.18); let g = c.rgb.max(0.0).div(mid).pow(contrast).mul(mid);
    g = g.mul(mix(vec3(0.93, 0.98, 1.08), vec3(1.05, 1.0, 0.93), smoothstep(0.05, 0.6, luminance(g))));
    g = saturation(g, sat);
    const d = screenUV.sub(0.5).length(); return g.mul(smoothstep(0.85, 0.35, d).mul(vigAmt).add(float(1).sub(vigAmt)));
  };
  const outputs = {};
  for (const tier of TIERS) {
    let col = base;
    if (tier === 'High' && aoRaw) {
      // Indirect-light-weighted AO: strong in crevices/shadows, preserves direct sunlight
      const indirectW = float(1.0).sub(smoothstep(0.18, 0.58, luminance(col)).mul(0.75));
      col = col.mul(mix(float(1.0), aoRaw, indirectW.mul(0.62)));
    }
    if (tier !== 'Low' && !off('bloom')) col = col.add(bloom(col, tier === 'High' ? 0.36 : 0.22, 0.35, 1.35));
    col = grade(col);
    outputs[tier] = off('aa') ? null : (tier === 'High' ? smaa : fxaa)(renderOutput(col));
    if (!outputs[tier]) outputs[tier] = col;
  }
  const post = new THREE.PostProcessing(renderer);
  let cur = null;
  return {
    info, contrast, sat,
    setTier(t) { if (t === cur) return; cur = t; const aa = !off('aa'); post.outputColorTransform = !aa; post.outputNode = outputs[t]; post.needsUpdate = true; },
    render() { post.render(); },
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
  let cur = null;
  return {
    info,
    setTier(t) {
      cur = t; info.bloom = !!composer && t === 'High';
      if (bloomPass) { bloomPass.strength = 0.42; bloomPass.threshold = 1.05; }
      if (!off('grade')) { cv.style.filter = t === 'Low' ? 'contrast(1.06) saturate(1.1)' : 'contrast(1.08) saturate(1.14) brightness(1.02)'; vig.style.display = ''; }
    },
    render() { if (composer && cur === 'High') composer.render(); else renderer.render(scene, camera); },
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

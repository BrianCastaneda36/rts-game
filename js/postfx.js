// Post-processing, gated per renderer and quality tier.
//  WebGL:  EffectComposer -> RenderPass -> UnrealBloomPass -> OutputPass (tone map + sRGB) -> colour grade/vignette.
//  WebGPU: TSL PostProcessing with colour grade + vignette (bloom addons are WebGL-only at r170).
//  Low quality: no post at all (direct render).
import { THREE } from './T.js';

const GRADE = {
  uniforms: { tDiffuse: { value: null }, sat: { value: 1 }, contrast: { value: 1 }, tint: { value: new THREE.Vector3(1, 1, 1) }, vig: { value: 0.35 }, lift: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float sat, contrast, vig, lift; uniform vec3 tint; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv); vec3 col = c.rgb * tint;
      float l = dot(col, vec3(0.2126,0.7152,0.0722)); col = mix(vec3(l), col, sat);
      col = (col - 0.5) * contrast + 0.5 + lift;
      vec2 d = vUv - 0.5; col *= 1.0 - vig * smoothstep(0.25, 0.85, dot(d,d) * 2.2);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a); }`,
};

export class PostFX {
  constructor(renderer, scene, camera, isWebGPU) {
    this.r = renderer; this.scene = scene; this.camera = camera; this.webgpu = isWebGPU; this.enabled = false; this.ready = false; this.failed = false;
    this.grade = { sat: 1.05, contrast: 1.05, tint: [1, 1, 1] }; this.level = 'High';
    this.init().catch(e => { console.warn('Post-processing unavailable:', e); this.failed = true; });
  }
  async init() {
    if (this.webgpu) {
      if (!THREE.PostProcessing || !THREE.pass) throw new Error('no TSL post');
      const { pass, uniform, vec3, vec4, float, uv, mix, luminance, smoothstep, dot } = THREE;
      const sp = pass(this.scene, this.camera), col = sp.getTextureNode('output');
      this.u = { sat: uniform(1.05), contrast: uniform(1.05), tint: uniform(new THREE.Vector3(1, 1, 1)), vig: uniform(0.35) };
      let c = col.rgb.mul(this.u.tint); const l = luminance(c);
      c = mix(vec3(l), c, this.u.sat); c = c.sub(0.5).mul(this.u.contrast).add(0.5);
      const d = uv().sub(0.5); c = c.mul(float(1).sub(this.u.vig.mul(smoothstep(0.25, 0.85, dot(d, d).mul(2.2)))));
      this.pp = new THREE.PostProcessing(this.r); this.pp.outputNode = vec4(c, col.a);
    } else {
      const base = 'three/addons/postprocessing/';
      const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, { ShaderPass }] = await Promise.all(
        ['EffectComposer', 'RenderPass', 'UnrealBloomPass', 'OutputPass', 'ShaderPass'].map(n => import(base + n + '.js')));
      const sz = new THREE.Vector2(); this.r.getSize(sz);
      const rt = new THREE.WebGLRenderTarget(sz.x, sz.y, { type: THREE.HalfFloatType, samples: 4 });
      const comp = this.composer = new EffectComposer(this.r, rt);
      comp.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(sz.x, sz.y), 0.35, 0.5, 0.9); comp.addPass(this.bloom);
      comp.addPass(new OutputPass());
      this.gradePass = new ShaderPass(GRADE); comp.addPass(this.gradePass);
      this.u = this.gradePass.uniforms;
      comp.setPixelRatio(this.r.getPixelRatio()); comp.setSize(sz.x, sz.y);
    }
    this.ready = true; this.apply();
  }
  setLevel(q) { this.level = q; this.enabled = q !== 'Low'; this.apply(); }
  setGrade(g) { this.grade = g; this.apply(); }
  apply() {
    if (!this.ready) return;
    const ultra = this.level === 'Ultra', g = this.grade, set = (k, v) => { if (this.webgpu) this.u[k].value = v; else this.u[k].value = v; };
    set('sat', g.sat * (ultra ? 1.04 : 1)); set('contrast', g.contrast * (ultra ? 1.03 : 1)); this.u.tint.value.set(...g.tint); set('vig', ultra ? 0.45 : 0.32);
    if (this.bloom) { this.bloom.strength = ultra ? 0.55 : 0.35; this.bloom.radius = ultra ? 0.65 : 0.45; this.bloom.threshold = ultra ? 0.75 : 0.9; }
  }
  resize(w, h) { if (this.composer) { this.composer.setPixelRatio(this.r.getPixelRatio()); this.composer.setSize(w, h); } }
  get active() { return this.enabled && this.ready && !this.failed; }
  render() {
    if (!this.active) return this.r.render(this.scene, this.camera);
    try { if (this.composer) this.composer.render(); else this.pp.render(); }
    catch (e) { console.warn('Post-processing failed, disabling:', e); this.failed = true; this.r.render(this.scene, this.camera); }
  }
}

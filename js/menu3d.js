// 6f: live 3D hero scene behind the main menu (the game's own terrain + landmark/race GLBs), slow 0.5°/s orbit.
// The kit's menu_background.png sits under it as the fallback and only fades out once a frame has rendered.
// Reduced motion: the camera holds still. Stopped and disposed when a match starts.
import { THREE, warmShaders, canCompileAsync } from './T.js';
const yieldTask = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
import { Terrain, heightAt } from './terrain.js';
import { skyEnv } from './textures.js';
import { GLB, glbMesh } from './glb.js';
import { gpuPacer } from './gpupace.js';
const ORBIT = 0.5 * Math.PI / 180; // rad/s (spec: 0.5°/s)
export class MenuScene {
  constructor(renderer, glbReady) {
    this.r = renderer; this.alive = true; this.t = 0; this.last = performance.now(); this.frames = 0;
    this.reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const s = this.scene = new THREE.Scene(); s.background = new THREE.Color(0x8fa6bd); s.fog = new THREE.Fog(0x8fa6bd, 60, 170);
    s.add(new THREE.HemisphereLight(0xcfe3ff, 0x3a3020, 0.9));
    const sun = new THREE.DirectionalLight(0xffe2b8, 2.2); sun.position.set(-40, 60, 25); s.add(sun);
    // v40: sky env, terrain and props are built in separate tasks (_warm), so a click or an update never waits behind one multi-second build
    this.cam = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.5, 400);
    this.C = new THREE.Vector3(-46, 0, 46); this.C.y = heightAt(this.C.x, this.C.z); // a base clearing near the map corner
    this.onResize = () => { this.cam.aspect = innerWidth / innerHeight; this.r.setSize(innerWidth, innerHeight); this.frameT = 0; };
    addEventListener('resize', this.onResize); this.onResize();
    // Build the scene and start the loop immediately; first frame compiles what it needs.
    // Remaining shaders warm in the background without delaying that frame (and only when
    // compileAsync is actually async). The HTML menu has already painted.
    this.ready = this._warm(glbReady);
  }
  async _warm(glbReady) {
    const gone = () => !this.alive || window.__sfReloading || window.__sfStarting;
    const t0 = performance.now(); this.parts = []; this.pending = [];
    const part = async (name, fn) => { await yieldTask(); if (gone()) throw 0; const a = performance.now(); fn(); this.parts.push([name, Math.round(performance.now() - a)]); };
    try {
      await part('sky', () => { this.scene.environment = skyEnv(); if ('environmentIntensity' in this.scene) this.scene.environmentIntensity = 0.6; });
      await part('terrain', () => { this.terrain = new Terrain(this.scene, this.r); });
      await glbReady;
      if (GLB && GLB.allReady) await GLB.allReady;
      if (GLB.ok) for (const fn of this.populateParts()) await part('props', fn);
    } catch (e) { if (gone()) return; /* first frames compile instead */ }
    if (gone()) return;
    this.buildMs = Math.round(performance.now() - t0);
    // async-capable renderers compile every prop off the main thread first (capped 4 s), then show them all; otherwise reveal two props per frame
    if (this.pending.length && canCompileAsync(this.r)) { for (const m of this.pending) this.scene.add(m); this.pending = []; try { await warmShaders(this.r, this.scene, this.cam); } catch (e) {} if (gone()) return; }
    this.r.setAnimationLoop(() => this.frame());
    try {
      performance.mark('sf:menu-warm-start');
      const t0 = performance.now();
      const p = warmShaders(this.r, this.scene, this.cam);
      p.then(() => {
        try { performance.mark('sf:menu-warm-end'); performance.measure('sf:menu-warm', 'sf:menu-warm-start', 'sf:menu-warm-end'); } catch (e) {}
        this.warmMs = performance.now() - t0;
      }).catch(() => {});
    } catch (e) {}
  }
  place(key, x, z, yaw = 0, tint = null) {
    const m = GLB.ok && glbMesh(key, tint); if (!m) return null;
    const px = this.C.x + x, pz = this.C.z + z; m.position.set(px, heightAt(px, pz), pz); m.rotation.y = yaw; if (this.pending) this.pending.push(m); else this.scene.add(m);
    const src = m.userData.animSrc; if (src && src.model.clips) { // idle loop for the animated race units
      const mx = new THREE.AnimationMixer(src.root), cl = src.model.clips.find(c => c.name === 'Idle') || src.model.clips[0];
      if (cl) { const a = mx.clipAction(cl); a.time = Math.random() * cl.duration; a.play(); (this.mixers ||= []).push(mx); }
    }
    return m;
  }
  populateParts() { // one task per landmark / race cluster (v40)
    const P = [() => this.place('lm_dominion', 0, 0, 0.4), () => this.place('lm_colony', -13, 6, 1.2), () => this.place('lm_interstellar', 12, -8, -0.6)];
    // one cluster per race: hero unit + turret, so every race's silhouette shows during the orbit
    const R = [['BlueAvian', 'orb', 0x2fb8ff], ['Reptilian', 'shifter', 0xc6ff00], ['Nordic', 'berserker', 0xe8e2d8], ['Mantis', 'swarmling', 0xff8a2a]];
    R.forEach(([race, unit, tint], i) => P.push(() => {
      const a = i * Math.PI / 2 + Math.PI / 4, d = 15; const x = Math.cos(a) * d, z = Math.sin(a) * d;
      this.place('turret_' + race, x, z, -a + Math.PI / 2);
      for (let k = 0; k < 3; k++) { const u = this.place(unit, x + Math.cos(a + 1.6) * (2.2 + k * 1.6), z + Math.sin(a + 1.6) * (2.2 + k * 1.6), -a - Math.PI / 2, tint); if (u && unit === 'orb') u.position.y += 2.5; }
    }));
    P.push(() => this.place('queen', -6, 13, 2.4, 0xff8a2a));
    return P;
  }
  // keep the centrepiece in the free band above the race cards (never behind the cards or the panel): a view offset moves
  // the orbit centre to the middle of that band; the camera pulls back when the band is short
  framing() {
    const W = innerWidth, H = innerHeight, rc = document.getElementById('raceCards');
    let px = W / 2, py = H / 2, band = H;
    if (rc && rc.offsetParent !== null) {
      const r = rc.getBoundingClientRect();
      px = Math.max(0, Math.min(W, (r.left + r.right) / 2)); // over the cards' column (the panel sits to the right in landscape)
      band = Math.max(80, r.top); py = band / 2;
    }
    this.cam.setViewOffset(W, H, W / 2 - px, H / 2 - py, W, H); this.cam.updateProjectionMatrix();
    this.dist = 46 * Math.min(2.2, Math.max(1, 0.45 * H / band)); this.lookY = 3;
    this.fp = [Math.round(px), Math.round(py), Math.round(band)];
  }
  frame() {
    if (!this.alive) return;
    if ((this.frameT = (this.frameT || 0) - 1) <= 0) { this.framing(); this.frameT = 30; } // layout can shift (fonts, modal, rotation)
    const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000); this.last = now; if (!this.reduce) this.t += dt;
    if (this.mixers && !this.reduce) for (const m of this.mixers) m.update(dt);
    const a = 0.9 + this.t * ORBIT, R = this.dist || 46, c = this.C;
    this.cam.position.set(c.x + Math.cos(a) * R, c.y + R * 0.43, c.z + Math.sin(a) * R); this.cam.lookAt(c.x, c.y + 3, c.z);
    if (!this.pace) this.pace = gpuPacer(this.r);
    if (this.frames >= 2 && !this.pace.ready()) return; // v30: GPU still behind; skip instead of queueing (keeps quiet/loseContext and a click's first match frame cheap)
    if (this.pending && this.pending.length && this.frames >= 1) { for (const m of this.pending.splice(0, 2)) this.scene.add(m); } // v40: each frame compiles at most two new props
    this.r.render(this.scene, this.cam); this.pace.mark(); ++this.frames;
    if (!this.live && this.frames >= 2 && !(this.pending && this.pending.length)) { this.live = true; document.body.classList.add('menu3d-live'); } // hero image fallback fades out once the whole scene has rendered
  }
  dispose() {
    if (!this.alive) return; this.alive = false; this.r.setAnimationLoop(null); removeEventListener('resize', this.onResize);
    document.body.classList.remove('menu3d-live');
    if (this.pace) this.pace.drop();
    if (this.terrain) this.terrain.mesh.geometry.dispose(); this.scene.clear();
  }
}

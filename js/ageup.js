// Ages mode: age-up moment (~4 s, skippable). Camera orbit sweep over the player's Town Center, full-width banner,
// staggered building shimmer/dust transition with an onSwap callback, screen-flash grade pulse.
// Not a cutscene: no video, the match keeps running. Nothing happens until attachAgeUp(game) / AgeUp.play().
// Camera: wraps game.updateCamera and only overrides the camera while a sweep is active, then restores the saved view exactly.
// Does not change camera defaults in game.js / post.js. Screen pulse is a DOM overlay (no post pipeline changes).
import { THREE } from './T.js';
import { AGES_EVENTS, emitAges } from './ages-events.js';
import { AGES_ERAS } from './ages-defs.js';

export const AGES_MODE_AGES = [
  { key: 'stone', name: AGES_ERAS[0].name, font: 'cinzel', tint: '#d8c49a' },
  { key: 'bronze', name: AGES_ERAS[1].name, font: 'cinzel', tint: '#e0a050' },
  { key: 'iron', name: AGES_ERAS[2].name, font: 'cinzel', tint: '#c8d0d8' },
  { key: 'industrial', name: AGES_ERAS[3].name, font: 'orbitron', tint: '#f0b040' },
  { key: 'space', name: AGES_ERAS[4].name, font: 'orbitron', tint: '#7fd8ff' },
];

const DUR = 4.0;
const ease = k => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
const clamp01 = v => Math.max(0, Math.min(1, v));

function ensureCss() {
  if (document.getElementById('sfAgeUpCss')) return;
  const l = document.createElement('link'); l.id = 'sfAgeUpCss'; l.rel = 'stylesheet'; l.href = new URL('../css/ages-hud.css', import.meta.url).href;
  document.head.appendChild(l);
}

export class AgeUpFX {
  constructor(game, opts = {}) {
    this.game = game; this.active = null; this.opts = opts;
    this.trans = []; // building transitions
    this.emitAudio = opts.emitAudio !== false;
    ensureCss();
    this._buildDom();
    this._hook();
  }

  _buildDom() {
    const root = document.createElement('div'); root.id = 'sfAgeUp'; root.setAttribute('aria-live', 'polite'); root.hidden = true;
    root.innerHTML = '<div class="au-bars au-top"></div><div class="au-bars au-bot"></div>' +
      '<div class="au-banner"><div class="au-rule au-rule-t"></div><div class="au-kicker"></div><div class="au-name"></div><div class="au-sub"></div><div class="au-rule au-rule-b"></div><div class="au-sweep"></div></div>' +
      '<div class="au-skip">Press any key to skip</div>';
    document.body.appendChild(root);
    const flash = document.createElement('div'); flash.id = 'sfAgeFlash'; document.body.appendChild(flash);
    const grade = document.createElement('div'); grade.id = 'sfAgeGrade'; document.body.appendChild(grade);
    this.dom = { root, flash, grade, banner: root.querySelector('.au-banner'), name: root.querySelector('.au-name'), sub: root.querySelector('.au-sub'), kicker: root.querySelector('.au-kicker') };
  }

  _emit(name, detail) { if (this.emitAudio) emitAges(name, detail); }

  _hook() {
    const g = this.game; if (!g) return;
    if (!g.__agesAgeUpCamHook) {
      g.__agesAgeUpCamHook = this;
      const oc = g.updateCamera.bind(g);
      g.updateCamera = (dt) => {
        const a = this.active;
        if (a && !(g.dc && g.dc.active)) {
          // hold the player's target/zoom so edge-scroll / keys don't drift the saved view
          g.camTarget.copy(a.saved.target); g.camDist = a.saved.dist; g.zoomTo = a.saved.zoomTo;
        }
        oc(dt);
        if (a) { try { this._camera(a); } catch (e) { console.warn('[ageup] camera', e); } }
      };
    }
    if (!g.__agesAgeUpVisHook) {
      g.__agesAgeUpVisHook = this;
      const ov = g.updateVisuals.bind(g);
      g.updateVisuals = (dt) => { ov(dt); try { this.update(dt); } catch (e) { console.warn('[ageup]', e); } };
    }
  }

  _townCenter(opt) {
    const g = this.game;
    if (opt && opt.center) return new THREE.Vector3(opt.center.x, opt.center.y ?? 0, opt.center.z);
    if (g.agesTownCenter) { const c = typeof g.agesTownCenter === 'function' ? g.agesTownCenter() : g.agesTownCenter; if (c) return c.clone ? c.clone() : new THREE.Vector3(c.x, 0, c.z); }
    if (g.basePos) { const b = g.basePos(g.me); if (b) return b.clone(); }
    return g.camTarget.clone();
  }

  /**
   * Play the age-up moment for ageIndex (0 Stone, 1 Bronze, 2 Iron, 3 Industrial, 4 Space).
   * opts: { onSwap(ageIndex, age), onDone(ageIndex, info), center, buildings: [Object3D] | () => [Object3D], duration, swapAt }
   * Resolves when finished (or skipped).
   */
  play(ageIndex, opts = {}) {
    if (this.active) this._finish(true);
    const g = this.game;
    const age = AGES_MODE_AGES[Math.max(0, Math.min(AGES_MODE_AGES.length - 1, ageIndex | 0))];
    const cam = g.camera;
    const a = {
      ageIndex, age, opts, t: 0, dur: opts.duration ?? DUR, swapped: false, swapAt: opts.swapAt ?? 1.9, skipped: false,
      center: this._townCenter(opts),
      saved: {
        target: g.camTarget.clone(), dist: g.camDist, zoomTo: g.zoomTo ?? null,
        pos: cam.position.clone(), quat: cam.quaternion.clone(), fov: cam.fov,
      },
      resolve: null,
    };
    // orbit start angle = current camera azimuth around the town center (fallback: camera azimuth around its target)
    const src = cam.position;
    let dx = src.x - a.center.x, dz = src.z - a.center.z;
    if (Math.hypot(dx, dz) < 1) { dx = src.x - g.camTarget.x; dz = src.z - g.camTarget.z; }
    a.az0 = Math.atan2(dx, dz);
    a.startPos = src.clone(); a.startQuat = cam.quaternion.clone();
    this.active = a;
    this._showBanner(a);
    this._listen(true);
    this._emit(AGES_EVENTS.ageUpStart, { ageIndex, age: age.key, ageName: age.name });
    return new Promise(res => { a.resolve = res; });
  }

  skip() { if (this.active) { this.active.skipped = true; this._finish(true); } }

  _listen(on) {
    if (on && !this._onKey) {
      this._onKey = (e) => { if (this.active && this.active.t > 0.25 && !e.repeat) { e.stopPropagation(); this.skip(); } };
      this._onPtr = () => { if (this.active && this.active.t > 0.25) this.skip(); };
      window.addEventListener('keydown', this._onKey, true);
      window.addEventListener('pointerdown', this._onPtr, true);
    } else if (!on && this._onKey) {
      window.removeEventListener('keydown', this._onKey, true);
      window.removeEventListener('pointerdown', this._onPtr, true);
      this._onKey = this._onPtr = null;
    }
  }

  _showBanner(a) {
    const d = this.dom; d.root.hidden = false;
    d.root.classList.remove('au-out'); d.root.classList.add('au-in');
    d.root.dataset.font = a.age.font;
    d.root.style.setProperty('--au-tint', a.age.tint);
    d.name.textContent = a.age.name.toUpperCase();
    d.sub.textContent = 'THE ' + a.age.name.toUpperCase() + ' BEGINS';
    d.kicker.textContent = a.ageIndex === 0 ? 'STARFALL · AGES' : 'AGE ' + (a.ageIndex + 1) + ' OF 5';
    // animations are driven from the cinematic clock in _banner() (CSS wall-clock timing drifts when frames are slow)
    d.root.classList.add('au-js');
    for (const el of d.root.querySelectorAll('*')) el.style.animation = 'none';
    this._banner(a, 0);
  }

  _banner(a, t) {
    // Direct style driving from the cinematic clock (no CSS animation timing), keyframes authored on a 4 s timeline.
    const d = this.dom; const T = Math.max(0, Math.min(4, t / a.dur * 4));
    const seg = (x0, x1, easeFn) => { const k = clamp01((T - x0) / (x1 - x0)); return easeFn ? easeFn(k) : k; };
    const bars = T < 0.48 ? seg(0, 0.48) : T < 3.44 ? 1 : 1 - seg(3.44, 4);
    for (const el of d.root.querySelectorAll('.au-bars')) el.style.transform = 'scaleY(' + bars.toFixed(3) + ')';
    const bn = d.banner;
    let op, clip = 0;
    if (T < 0.56) { op = 0; clip = 50; }
    else if (T < 1.04) { const k = ease(seg(0.56, 1.04)); op = k; clip = 50 * (1 - k); }
    else if (T < 3.44) { op = 1; }
    else { op = 1 - seg(3.44, 4); }
    bn.style.opacity = op.toFixed(3); bn.style.clipPath = 'inset(0 ' + clip.toFixed(2) + '% 0 ' + clip.toFixed(2) + '%)';
    const nk = T < 0.64 ? 0 : ease(seg(0.64, 1.28));
    d.name.style.opacity = nk.toFixed(3); d.name.style.transform = 'scale(' + (1.18 - 0.18 * nk).toFixed(3) + ')';
    d.name.style.letterSpacing = ((d.root.dataset.font === 'cinzel' ? 0.16 : 0.10) + 0.18 * (1 - nk)).toFixed(3) + 'em';
    const sk = T < 1.04 ? 0 : seg(1.04, 1.52);
    d.sub.style.opacity = sk.toFixed(3); d.sub.style.transform = 'translateY(' + (10 * (1 - sk)).toFixed(1) + 'px)';
    d.kicker.style.opacity = (0.9 * nk).toFixed(3);
    const sw = d.root.querySelector('.au-sweep');
    if (sw) { const q = T < 1.2 ? 0 : seg(1.2, 2.48); sw.style.left = (-30 + 140 * q).toFixed(2) + '%'; }
  }

  _camera(a) {
    const g = this.game, cam = g.camera;
    const t = a.t, dur = a.dur;
    // phases: 0-0.9 fly to sweep start, 0.9-3.1 orbit, 3.1-4.0 return
    const c = a.center;
    const R = 30, H = 13; // lower, closer, dramatic sweep
    const sweep = 1.9; // radians of orbit (~110 degrees)
    const orbitPose = (ang, out) => {
      out.pos.set(c.x + Math.sin(ang) * R, c.y + H, c.z + Math.cos(ang) * R);
      out.look.set(c.x, c.y + 3.0, c.z);
    };
    const pose = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    const tIn = 0.9, tOut = dur - 0.9;
    if (t < tIn) {
      const k = ease(clamp01(t / tIn));
      orbitPose(a.az0, pose);
      cam.position.lerpVectors(a.startPos, pose.pos, k);
      m.lookAt(pose.pos, pose.look, cam.up); q.setFromRotationMatrix(m);
      cam.quaternion.copy(a.startQuat).slerp(q, k);
    } else if (t < tOut) {
      const k = ease(clamp01((t - tIn) / (tOut - tIn)));
      orbitPose(a.az0 + sweep * k, pose);
      cam.position.copy(pose.pos);
      cam.lookAt(pose.look);
    } else {
      const k = ease(clamp01((t - tOut) / (dur - tOut)));
      orbitPose(a.az0 + sweep, pose);
      cam.position.lerpVectors(pose.pos, a.saved.pos, k);
      m.lookAt(pose.pos, pose.look, cam.up); q.setFromRotationMatrix(m);
      cam.quaternion.copy(q).slerp(a.saved.quat, k);
    }
  }

  _restore(a) {
    const g = this.game, cam = g.camera;
    g.camTarget.copy(a.saved.target); g.camDist = a.saved.dist; g.zoomTo = a.saved.zoomTo;
    cam.position.copy(a.saved.pos); cam.quaternion.copy(a.saved.quat);
    if (cam.fov !== a.saved.fov) { cam.fov = a.saved.fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(true);
  }

  _buildings(a) {
    const g = this.game; let list = a.opts.buildings;
    if (typeof list === 'function') { try { list = list(a.ageIndex); } catch (e) { list = null; } }
    if (!list && g.buildings) { try { list = g.buildings(g.me).map(b => b.mesh).filter(Boolean); } catch (e) { list = null; } }
    return list || [];
  }

  _swap(a) {
    a.swapped = true;
    const list = this._buildings(a);
    // callback first so the game logic / art can swap meshes, then shimmer the (new) meshes
    if (a.opts.onSwap) { try { a.opts.onSwap(a.ageIndex, a.age); } catch (e) { console.warn('[ageup] onSwap', e); } }
    this._emit(AGES_EVENTS.ageUpSwap, { ageIndex: a.ageIndex, age: a.age.key, ageName: a.age.name });
    const after = this._buildings(a);
    const targets = after.length ? after : list;
    const c = a.center;
    targets.map(o => ({ o, d: o.getWorldPosition(new THREE.Vector3()).distanceTo(c) })).sort((x, y) => x.d - y.d)
      .forEach((it, i) => this.trans.push({ obj: it.o, delay: i * 0.12, t: 0, dur: 0.9, base: it.o.scale.clone(), tint: a.age.tint, fx: this.game.fx }));
    this._pulse(a);
  }

  _pulse(a) {
    const f = this.dom.flash, gr = this.dom.grade;
    f.style.setProperty('--au-tint', a.age.tint);
    for (const el of [f, gr]) { el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }
  }

  update(dt) {
    // building transitions run even after the moment ends
    for (let i = this.trans.length - 1; i >= 0; i--) {
      const tr = this.trans[i]; tr.t += dt; const lt = tr.t - tr.delay;
      if (lt < 0) continue;
      const k = Math.min(1, lt / tr.dur);
      if (!tr.started) { tr.started = true; const fx = tr.fx; if (fx) { const p = tr.obj.getWorldPosition(new THREE.Vector3()); for (let j = 0; j < 6; j++) fx.dust(p, 2.2); fx.ring(p, 5, 0.6, new THREE.Color(tr.tint).getHex()); } this._shimmer(tr); }
      const s = 1 + 0.06 * Math.sin(k * Math.PI);
      tr.obj.scale.set(tr.base.x * s, tr.base.y * (1 + 0.03 * Math.sin(k * Math.PI)), tr.base.z * s);
      if (tr.shell) { const bb = tr.bb; const h = bb.max.y - bb.min.y; tr.shell.position.y = bb.min.y + h * k; tr.shell.material.opacity = 0.55 * Math.sin(k * Math.PI); }
      if (k >= 1) { tr.obj.scale.copy(tr.base); if (tr.shell) { tr.shell.parent && tr.shell.parent.remove(tr.shell); tr.shell.material.dispose(); } this.trans.splice(i, 1); }
    }
    const a = this.active; if (!a) return;
    a.t += dt;
    this._banner(a, a.t);
    if (!a.swapped && a.t >= a.swapAt) this._swap(a);
    const d = this.dom;
    if (a.t >= a.dur) this._finish(false);
  }

  _shimmer(tr) {
    // horizontal light band that rises through the building (basic material, additive)
    const bb = new THREE.Box3().setFromObject(tr.obj); if (!isFinite(bb.min.x)) return;
    const size = bb.getSize(new THREE.Vector3());
    const geo = new THREE.CylinderGeometry(Math.max(size.x, size.z) * 0.62 + 0.3, Math.max(size.x, size.z) * 0.62 + 0.3, Math.max(0.25, size.y * 0.08), 20, 1, true);
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(tr.tint), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const me = new THREE.Mesh(geo, mat);
    const c = bb.getCenter(new THREE.Vector3());
    tr.obj.parent ? tr.obj.parent.add(me) : this.game.scene.add(me);
    // place in parent space
    const parent = me.parent; const lp = parent.worldToLocal(c.clone());
    me.position.set(lp.x, parent.worldToLocal(bb.min.clone()).y, lp.z);
    tr.shell = me; tr.bb = { min: { y: me.position.y }, max: { y: me.position.y + size.y } };
  }

  _finish(skipped) {
    const a = this.active; if (!a) return;
    this.active = null;
    if (!a.swapped) this._swap(a); // a skip still applies the era change
    this._restore(a);
    this._listen(false);
    const d = this.dom; d.root.classList.remove('au-in'); d.root.classList.add('au-out');
    setTimeout(() => { if (!this.active) { d.root.hidden = true; d.root.classList.remove('au-out'); } }, skipped ? 250 : 450);
    const info = { ageIndex: a.ageIndex, age: a.age.key, ageName: a.age.name, skipped };
    this._emit(AGES_EVENTS.ageUpEnd, info);
    if (a.opts.onDone) { try { a.opts.onDone(a.ageIndex, info); } catch (e) { console.warn('[ageup] onDone', e); } }
    if (a.resolve) a.resolve(info);
  }
}

let singleton = null;
function ensure(game) { if (!singleton || (game && singleton.game !== game)) singleton = new AgeUpFX(game || window.game); return singleton; }
export function attachAgeUp(game) { ensure(game); window.AgeUp = AgeUp; return singleton; }
export const AgeUp = {
  attach: attachAgeUp,
  play: (i, o) => ensure().play(i, o),
  skip: () => singleton && singleton.skip(),
  AGES: AGES_MODE_AGES,
  get instance() { return singleton; },
  get playing() { return !!(singleton && singleton.active); },
};

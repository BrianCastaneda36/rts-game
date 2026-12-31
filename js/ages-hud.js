// Ages mode HUD: resource counters (food, wood, stone, ore) + population. Hidden unless Ages mode is active
// (window.StarfallAges?.active or body.sf-ages, or ?mode=ages). Nothing is created until attachAgesHUD() is called.
// API: AgesHUD.set({food, wood, stone, ore, pop, popCap}), AgesHUD.deposit(kind, amount, worldPos?), AgesHUD.spend(kind, amount),
//      AgesHUD.flashPop(), AgesHUD.show()/hide(), AgesHUD.setActive(bool)

import { AGES_EVENTS, emitAges } from './ages-events.js';
export const AGES_RESOURCES = ['food', 'wood', 'stone', 'ore'];

const ICONS = {
  food: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2c1.2 2.2 1 4.2.2 5.8 1.6-.6 3-1.9 3.6-3.6 1.8 2.6 2.2 5.6 1.2 8.2A6 6 0 0112 22a6 6 0 01-5-9.6C8.4 10.4 9 8.6 8.6 6.6 10.4 7.4 11.4 5 12 2z"/></svg>',
  wood: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 15.5L14.5 5l4.5 4.5L8.5 20H4z"/><ellipse cx="16.8" cy="7.2" rx="2.6" ry="3.2" transform="rotate(-45 16.8 7.2)" fill="none" stroke="currentColor" stroke-width="1.4"/><path stroke="#0008" stroke-width="1" d="M7 14l3 3M9.5 11.5l3 3"/></svg>',
  stone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 17l3-8 6-4 7 3 2 7-4 4H6z"/><path fill="#0006" d="M6 9l6 3 7-4-1 2-6 3.4L5.4 11z"/></svg>',
  ore: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2l7 6-7 14L5 8z"/><path fill="#fff7" d="M12 2l7 6h-7z"/><path fill="#0005" d="M12 8h7l-7 14z"/></svg>',
  pop: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.4" fill="currentColor"/><path fill="currentColor" d="M2.5 20c.4-4 3-6 6.5-6s6.1 2 6.5 6z"/><circle cx="17" cy="9" r="2.6" fill="currentColor" opacity=".75"/><path fill="currentColor" opacity=".75" d="M15.5 14.3c3 .2 5.4 2.1 6 5.7h-4.2c-.2-2.3-1-4.2-1.8-5.7z"/></svg>',
};
const LABEL = { food: 'Food', wood: 'Wood', stone: 'Stone', ore: 'Ore', pop: 'Population' };

function ensureCss() {
  if (document.getElementById('sfAgesHudCss')) return;
  const l = document.createElement('link'); l.id = 'sfAgesHudCss'; l.rel = 'stylesheet'; l.href = new URL('../css/ages-hud.css', import.meta.url).href;
  document.head.appendChild(l);
}

export class AgesHUDSystem {
  constructor(opts = {}) {
    this.game = opts.game || null;
    this.values = { food: 0, wood: 0, stone: 0, ore: 0, pop: 0, popCap: 5 };
    this.shown = { food: 0, wood: 0, stone: 0, ore: 0 };
    this.forced = null;
    this.emitAudio = opts.emitAudio !== false;
    this.game = opts.game || null;
    ensureCss();
    this._build();
    this._watch();
    this._last = performance.now();
    const tick = (now) => { this._raf = requestAnimationFrame(tick); this._update(Math.min(0.1, (now - this._last) / 1000)); this._last = now; };
    this._raf = requestAnimationFrame(tick);
  }

  _emit(name, detail) { if (this.emitAudio) emitAges(name, detail); }

  _build() {
    const existing = (this.game && this.game.isAgesMode) ? document.getElementById('resAges') : null;
    if (existing) {
      // The Ages branch already ships resource counters (#resAges in the top bar). Enhance them in place
      // (tick-up, +N floats, bump) instead of adding a second bar.
      this.native = true; this.el = existing; this.cells = {};
      for (const k of AGES_RESOURCES) {
        const c = existing.querySelector('.ares-' + k); if (!c) continue;
        c.classList.add('ar', 'ar-' + k); if (!c.querySelector('.ar-floats')) { const f = document.createElement('em'); f.className = 'ar-floats'; c.appendChild(f); }
        const b = c.querySelector('b'); if (b) b.classList.add('ar-val');
        this.cells[k] = c;
      }
      const pc = existing.querySelector('.ares-pop'); if (pc) { pc.classList.add('ar', 'ar-pop'); this.cells.pop = pc; }
      return;
    }
    const el = document.createElement('div'); el.id = 'sfAgesRes'; el.className = 'kp kp-bar hm-frame'; el.hidden = true;
    el.setAttribute('role', 'status'); el.setAttribute('aria-label', 'Ages mode resources');
    el.innerHTML = AGES_RESOURCES.map(k => '<span class="ar ar-' + k + '" title="' + LABEL[k] + '"><i class="ar-ico">' + ICONS[k] + '</i><b class="ar-val">0</b><em class="ar-floats"></em></span>').join('') +
      '<span class="ar ar-pop" title="Population"><i class="ar-ico">' + ICONS.pop + '</i><b class="ar-val"><span class="ar-pop-n">0</span><small>/5</small></b></span>';
    document.body.appendChild(el); // on body: #hud can be hidden/!important-styled outside Ages mode (demo runs inside Quick Battle)
    this.el = el; this.cells = {};
    for (const k of [...AGES_RESOURCES, 'pop']) this.cells[k] = el.querySelector('.ar-' + k);
  }

  isActive() {
    if (this.native) { const h = document.getElementById('hud'); return !!(this.game && this.game.isAgesMode) || !!(h && h.dataset.mode === 'ages'); }
    if (this.forced != null) return this.forced;
    if (window.StarfallAges && window.StarfallAges.active) return true;
    if (document.body.classList.contains('sf-ages')) return true;
    try { if (new URLSearchParams(location.search).get('mode') === 'ages') return true; } catch (e) {}
    return false;
  }

  _watch() {
    this._mo = new MutationObserver(() => this._sync());
    this._mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    this._sync();
  }
  _sync() {
    const on = this.isActive();
    if (!this.native) this.el.hidden = !on;
    document.body.classList.toggle('sf-ages-hud', on);
  }

  setActive(v) { this.forced = v == null ? null : !!v; if (v) document.body.classList.add('sf-ages'); else if (v === false) document.body.classList.remove('sf-ages'); this._sync(); }
  show() { this.setActive(true); }
  hide() { this.setActive(false); }

  /** Set absolute values. Numbers tick up/down smoothly. */
  set(v = {}) {
    for (const k of AGES_RESOURCES) if (v[k] != null && isFinite(v[k])) this.values[k] = Math.max(0, v[k]);
    if (v.pop != null) this.values.pop = v.pop;
    if (v.popCap != null) this.values.popCap = v.popCap;
    this._renderPop();
    this._sync();
  }

  /** Resource deposited: adds amount, tick-up, and a +N float (optionally rising from a world position projected to screen). */
  deposit(kind, amount, worldPos) {
    if (!AGES_RESOURCES.includes(kind) || !this.cells[kind]) return;
    if (!this.native) this.values[kind] += amount; // native mode: the game already added it; just animate
    this._emit(AGES_EVENTS.resourceDropoff, { resource: kind, amount, pos: worldPos });
    this._float(kind, amount, worldPos);
    const c = this.cells[kind]; c.classList.remove('ar-bump'); void c.offsetWidth; c.classList.add('ar-bump');
  }
  spend(kind, amount) { if (AGES_RESOURCES.includes(kind)) this.values[kind] = Math.max(0, this.values[kind] - amount); }

  flashPop() { this._emit(AGES_EVENTS.popCapFull, {}); const c = this.cells.pop; c.classList.remove('ar-warn'); void c.offsetWidth; c.classList.add('ar-warn'); }

  _renderPop() {
    if (this.native) return; // ui.js owns the native pop text
    const v = this.values; this.cells.pop.querySelector('.ar-pop-n').textContent = String(v.pop);
    this.cells.pop.querySelector('small').textContent = '/' + v.popCap;
    this.cells.pop.classList.toggle('ar-full', v.pop >= v.popCap);
  }

  _float(kind, amount, worldPos) {
    const host = this.cells[kind].querySelector('.ar-floats');
    const f = document.createElement('i'); f.className = 'ar-float' + (amount < 0 ? ' neg' : '');
    f.textContent = (amount >= 0 ? '+' : '') + Math.round(amount);
    if (worldPos && this.game && this.game.project) {
      try {
        const s = this.game.project(worldPos, 2);
        const r = this.cells[kind].getBoundingClientRect();
        const w = document.createElement('i'); w.className = f.className + ' ar-world'; w.textContent = f.textContent;
        w.style.left = s.x + 'px'; w.style.top = s.y + 'px'; document.body.appendChild(w);
        // fly toward the counter
        requestAnimationFrame(() => { w.style.transform = 'translate(' + (r.left + r.width / 2 - s.x) + 'px,' + (r.top + r.height / 2 - s.y) + 'px) scale(.7)'; w.style.opacity = '0'; });
        setTimeout(() => w.remove(), 950);
      } catch (e) {}
    }
    host.appendChild(f);
    while (host.children.length > 4) host.firstChild.remove();
    setTimeout(() => f.remove(), 1400);
  }

  /** Native mode: read the live team resources from the game each frame. */
  syncFromGame() {
    const g = this.game; if (!this.native || !g || !g.isAgesMode) return;
    const tm = g.teams[g.me]; if (!tm || !tm.res) return;
    for (const k of AGES_RESOURCES) {
      const v = Math.floor(tm.res[k] || 0);
      if (this.values[k] !== v) {
        const prev = this.values[k];
        this.values[k] = v;
        if (v > prev && this._seen) { const c = this.cells[k]; if (c) { c.classList.remove('ar-bump'); void c.offsetWidth; c.classList.add('ar-bump'); } }
      }
    }
    this._seen = true;
    if (g.popUsed && g.popCap && this.cells.pop) {
      const pu = g.popUsed(g.me), pc = g.popCap(g.me);
      if (pu >= pc && this._lastPop != null && this._lastPop < pc && pu >= pc) this.flashPop();
      this._lastPop = pu;
    }
  }

  _update(dt) {
    if (this.native) {
      this.syncFromGame();
      for (const k of AGES_RESOURCES) {
        const c = this.cells[k]; if (!c) continue; const b = c.querySelector('b'); if (!b) continue;
        const target = this.values[k]; let sh = this.shown[k];
        if (sh !== target) {
          const diff = target - sh; const step = Math.max(Math.abs(diff) * Math.min(1, dt * 7), dt * 12);
          sh = Math.abs(diff) <= step ? target : sh + Math.sign(diff) * step; this.shown[k] = sh;
        }
        const txt = String(Math.round(sh)); if (b.textContent !== txt) b.textContent = txt;
      }
      return;
    }
    if (this.el.hidden) { this._sync(); if (this.el.hidden) return; }
    for (const k of AGES_RESOURCES) {
      const target = this.values[k]; let s = this.shown[k];
      if (s !== target) {
        const diff = target - s;
        const step = Math.max(Math.abs(diff) * Math.min(1, dt * 7), dt * 12);
        s = Math.abs(diff) <= step ? target : s + Math.sign(diff) * step;
        this.shown[k] = s;
        this.cells[k].querySelector('.ar-val').textContent = String(Math.round(s));
      }
    }
  }
}

let singleton = null;
export function attachAgesHUD(opts = {}) { if (!singleton) singleton = new AgesHUDSystem(opts); window.AgesHUD = AgesHUD; return singleton; }
export const AgesHUD = {
  attach: attachAgesHUD,
  set: (v) => attachAgesHUD().set(v),
  deposit: (k, n, p) => attachAgesHUD().deposit(k, n, p),
  spend: (k, n) => attachAgesHUD().spend(k, n),
  flashPop: () => attachAgesHUD().flashPop(),
  show: () => attachAgesHUD().show(),
  hide: () => attachAgesHUD().hide(),
  setActive: (v) => attachAgesHUD().setActive(v),
  isActive: () => attachAgesHUD().isActive(),
  get instance() { return singleton; },
};

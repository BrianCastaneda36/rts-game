/*!
 * SFCombatHUD — Battlefield-style Direct Control combat HUD overlay.
 * Zero dependencies. HTML/CSS/SVG over the Three.js canvas.
 * Driven by window CustomEvents (see CONTRACT at bottom) or the imperative API.
 *
 *   const hud = SFCombatHUD.mount(document.body, { race: 'avian', listen: true });
 *   hud.enter({ unit: 'Orb Glider', weapon: { name: 'Pulse Carbine', mag: 30, reserve: 120 } });
 *   hud.fire(); hud.hit('hit'|'crit'|'kill'); hud.damage({ angle: 120, amount: 20 });
 */
(function (root) {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };

  var ICONS = {
    skull: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#FF3B4A" d="M12 2C6.9 2 3.5 5.5 3.5 10.2c0 2.6 1.2 4.6 3 5.8V19c0 .6.4 1 1 1H9v1.2c0 .4.3.8.8.8h4.4c.4 0 .8-.4.8-.8V20h1.5c.6 0 1-.4 1-1v-3c1.8-1.2 3-3.2 3-5.8C20.5 5.5 17.1 2 12 2z"/><circle cx="8.4" cy="10.6" r="2.3" fill="#0a0f14"/><circle cx="15.6" cy="10.6" r="2.3" fill="#0a0f14"/><path d="M12 13.4l-1.2 2.4h2.4z" fill="#0a0f14"/><path d="M10.6 18v3M13.4 18v3" stroke="#0a0f14" stroke-width="1"/></svg>',
    c4: '<svg class="gi" viewBox="0 0 32 32" aria-hidden="true"><rect x="5" y="10" width="22" height="14" rx="1.5" fill="#3b3a2e" stroke="#b9b08a" stroke-width="1.2"/><rect x="8" y="13" width="16" height="3" fill="#6b6648"/><rect x="13" y="6" width="6" height="4" fill="#222"/><circle cx="16" cy="5" r="1.6" fill="#FF2A3A"/><path d="M19 7c4-1 6 2 8 0" stroke="#d8c26a" stroke-width="1.2" fill="none"/><text x="16" y="22.5" font-family="Rajdhani,sans-serif" font-weight="700" font-size="6" fill="#e8e2c8" text-anchor="middle">C4</text></svg>',
    frag: '<svg class="gi" viewBox="0 0 32 32" aria-hidden="true"><path d="M16 9c-5 0-8 3.6-8 8.5S11.5 27 16 27s8-4.6 8-9.5S21 9 16 9z" fill="#4b5a3a" stroke="#9fb37a" stroke-width="1.1"/><path d="M8.5 16h15M9.5 21h13M10 12.5h12M12 9.5v17M16 9v18M20 9.5v17" stroke="#2a3322" stroke-width=".9"/><rect x="13.5" y="4.5" width="5" height="4.5" fill="#8a8f96"/><path d="M18.5 5.5h5l-1 3" stroke="#c9ced4" stroke-width="1.2" fill="none"/></svg>',
    stim: '<svg class="gi" viewBox="0 0 32 32" aria-hidden="true"><rect x="12" y="6" width="8" height="20" rx="2" fill="#1d2a33" stroke="#9fd8ff" stroke-width="1.1"/><rect x="13.5" y="14" width="5" height="10.5" rx="1" fill="#63E38A"/><rect x="14" y="3.5" width="4" height="3" fill="#9fd8ff"/><path d="M16 9v4M14 11h4" stroke="#fff" stroke-width="1.3"/></svg>',
    crest: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l8 5v10l-8 5-8-5V7z" fill="none" stroke="var(--acc)" stroke-width="1.6"/><path d="M12 6.5l4.5 8h-9z" fill="var(--acc)"/></svg>',
    alert: '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5l6.8 12H1.2z" fill="#FF4D5E"/><rect x="7.2" y="6" width="1.6" height="4" fill="#1a0508"/><rect x="7.2" y="10.8" width="1.6" height="1.5" fill="#1a0508"/></svg>',
    ok: '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="var(--acc)" stroke-width="1.5"/><path d="M5 8.2l2.1 2.1L11.2 6" fill="none" stroke="var(--acc)" stroke-width="1.7"/></svg>',
    warn: '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" transform="rotate(45 8 8)" fill="none" stroke="#FFCF3F" stroke-width="1.5"/><rect x="7.2" y="4.8" width="1.6" height="4.2" fill="#FFCF3F"/><rect x="7.2" y="9.8" width="1.6" height="1.5" fill="#FFCF3F"/></svg>'
  };

  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function svgEl(tag, attrs) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function restart(node, cls) { node.classList.remove(cls); void node.getBoundingClientRect(); node.classList.add(cls); }

  function CombatHUD(container, opts) {
    opts = opts || {};
    this.opts = opts;
    this.mode = opts.mode === 'space' ? 'space' : 'ground';
    this.reduced = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.state = {
      active: false, ads: false, spread: 6, spreadTarget: 6, move: 0, fireBloom: 0,
      baseSpread: 6, moveSpread: 14, fireSpread: 5, adsSpread: 1.5, maxSpread: 34,
      mag: 30, magSize: 30, reserve: 120, hp: 100, maxHp: 100, ghost: 100, shield: 0,
      suppression: 0, suppressionTarget: 0, dmgFlash: 0, heading: 0, kills: 0,
      charge: null, reloading: false
    };
    this._build(container);
    this.setRace(opts.race || 'avian');
    this.setView(this.state.view || 'third');
    if (opts.listen !== false) this.listen(root);
    this._last = performance.now();
    var self = this;
    this._raf = requestAnimationFrame(function loop(t) { self._frame(t); self._raf = requestAnimationFrame(loop); });
  }

  CombatHUD.prototype._build = function (container) {
    var r = this.root = el('div', 'sf-chud');
    r.setAttribute('aria-hidden', 'true');
    r.innerHTML =
      '<div class="ch-vig ch-vig-supp"></div><div class="ch-vig ch-vig-dmg"></div><div class="ch-lowhp"></div><div class="ch-glass"></div><div class="ch-flash"></div>' +
      '<div class="ch-top">' +
        '<div class="ch-mode"><span class="dotlive"></span>DIRECT CONTROL · <b class="ch-viewlbl">3RD PERSON</b></div>' +
        '<div class="ch-return"><span class="ch-key">V</span> Return to Command View <span style="opacity:.5">·</span> <span class="ch-key">C</span> <span class="ch-viewhint">C 1st / 3rd</span></div>' +
      '</div>' +
      '<div class="ch-compass"><div class="tape"></div><div class="caret"></div></div>' +
      '<div class="ch-left">' +
        '<div class="ch-unittag"><div class="crest">' + ICONS.crest + '</div><div><div class="nm">RIFLEMAN</div><div class="rk">VETERAN · ★★☆</div></div></div>' +
        '<div class="ch-ticker"><div class="tk-head"><span>Base Command Feed</span><span class="tk-count"></span></div><ul></ul></div>' +
      '</div>' +
      '<div class="ch-center">' +
        '<div class="ch-dmg"></div>' +
        '<div class="ch-reticle">' +
          '<div class="ch-trim"><i></i><i></i><i></i><i></i><b></b><b></b><b></b><b></b></div>' +
          '<div class="arm t"></div><div class="arm b"></div><div class="arm l"></div><div class="arm r"></div><div class="dot"></div>' +
        '</div>' +
        '<div class="ch-killbadge">' + ICONS.skull + '<span class="kb-txt">ELIMINATED</span><span class="kb-xp">+100</span></div>' +
      '</div>' +
      '<div class="ch-streak"><div class="st-main"></div><div class="st-sub"></div></div>' +
      '<div class="ch-charge"><div class="cg-dial"><svg viewBox="0 0 112 112">' +
          '<circle class="cg-track" cx="56" cy="56" r="48"/>' +
          '<g class="cg-ticks"><circle cx="56" cy="56" r="41"/></g>' +
          '<circle class="cg-prog" cx="56" cy="56" r="48"/>' +
        '</svg><div class="cg-led"></div><div class="cg-time">10.0</div></div>' +
        '<div class="cg-label">Charge Armed</div><div class="cg-target"></div></div>' +
      '<div class="ch-vitals">' +
        '<div class="vt-row"><div class="hp-num">100<small>HP</small></div>' +
          '<div class="bars"><div class="ch-bar hp"><i class="ghost"></i><i class="fill"></i><div class="seg"></div></div>' +
          '<div class="ch-bar shield"><i class="fill" style="transform:scaleX(.0)"></i></div></div></div>' +
        '<div class="ch-stance"><span>STANCE <b class="st-stance">STAND</b></span><span class="st-move">WALK</span><span class="st-ads"></span></div>' +
      '</div>' +
      '<div class="ch-weapon"><div class="wp-panel">' +
          '<div class="wp-name"><span class="wp-mode">AUTO</span><b class="wp-nm">PULSE CARBINE</b></div>' +
          '<div class="wp-ammo"><span class="wp-reload">RELOADING</span><span class="mag">30</span><span class="sep">/</span><span class="res">120</span></div>' +
          '<div class="wp-mags"></div>' +
          '<div class="wp-heat"><i style="transform:scaleX(0)"></i></div>' +
        '</div>' +
        '<div class="ch-gadgets">' +
          '<div class="ch-gadget" data-g="stim">' + ICONS.stim + '<span class="gk">4</span><span class="cd"></span><span class="cnt">1</span></div>' +
          '<div class="ch-gadget" data-g="frag">' + ICONS.frag + '<span class="gk">G</span><span class="cd"></span><span class="cnt">2</span></div>' +
          '<div class="ch-gadget primary" data-g="c4">' + ICONS.c4 + '<span class="gk">3</span><span class="cd"></span><span class="cnt">3</span></div>' +
        '</div>' +
      '</div>';
    r.setAttribute('data-mode', this.opts.mode === 'space' ? 'space' : 'ground');
    r.insertAdjacentHTML('beforeend',
      '<div class="ch-space">' +
        '<div class="sp-speed"></div>' +
        '<svg class="sp-bore" viewBox="-60 -60 120 120"><circle class="outer" cx="0" cy="0" r="46"/><circle class="ring" cx="0" cy="0" r="26"/>' +
          '<line x1="-36" y1="0" x2="-28" y2="0"/><line x1="28" y1="0" x2="36" y2="0"/><line x1="0" y1="-36" x2="0" y2="-28"/><line x1="0" y1="28" x2="0" y2="36"/><circle class="pip" cx="0" cy="0" r="1.8"/></svg>' +
        '<svg class="sp-arcs" viewBox="-180 -180 360 360">' +
          '<path class="track" d="M-84.9 -84.9 A120 120 0 0 0 -84.9 84.9"/><path class="track" d="M84.9 -84.9 A120 120 0 0 1 84.9 84.9"/>' +
          '<path class="shield" id="spShieldL" d="M-84.9 -84.9 A120 120 0 0 0 -84.9 84.9"/><path class="shield" id="spShieldR" d="M84.9 -84.9 A120 120 0 0 1 84.9 84.9"/>' +
          '<path class="track" d="M-100.4 -100.4 A142 142 0 0 0 -100.4 100.4" style="stroke-width:4"/><path class="track" d="M100.4 -100.4 A142 142 0 0 1 100.4 100.4" style="stroke-width:4"/>' +
          '<path class="hull" id="spHullL" d="M-100.4 -100.4 A142 142 0 0 0 -100.4 100.4"/><path class="hull" id="spHullR" d="M100.4 -100.4 A142 142 0 0 1 100.4 100.4"/>' +
        '</svg>' +
        '<div class="sp-tag l">Shield<b class="sp-shv">100</b></div><div class="sp-tag r">Hull<b class="sp-huv">100</b></div>' +
        '<div class="sp-lead"><div class="lead-line"></div><div class="brk"><i></i><i></i><i></i><i></i></div>' +
          '<svg class="pip" viewBox="-17 -17 34 34"><circle cx="0" cy="0" r="11"/><path d="M0 -16v5M0 11v5M-16 0h5M11 0h5"/></svg>' +
          '<div class="lbl"><span class="ld-name">TARGET</span><b class="ld-dist"></b></div></div>' +
        '<div class="sp-throttle"><div class="spd"><span class="sp-vel">0</span><small>M/S</small></div>' +
          '<div class="bar"><i style="transform:scaleX(0)"></i><div class="boostmark"></div></div>' +
          '<div class="lbl">THROTTLE <b class="sp-thr">0%</b> · <span class="sp-bst"></span></div></div>' +
      '</div>');
    (container || document.body).appendChild(r);
    var q = this.q = {};
    ['.ch-reticle', '.ch-vig-supp', '.ch-vig-dmg', '.ch-lowhp', '.ch-flash', '.ch-dmg', '.ch-hit-slot', '.ch-killbadge', '.ch-streak',
     '.ch-charge', '.cg-prog', '.cg-time', '.cg-target', '.mag', '.res', '.wp-nm', '.wp-mode', '.wp-mags', '.wp-heat i', '.ch-weapon',
     '.hp-num', '.ch-bar.hp', '.ch-bar.hp .ghost', '.ch-bar.hp .fill', '.ch-bar.shield .fill', '.ch-ticker ul', '.tk-count',
     '.ch-unittag .nm', '.ch-unittag .rk', '.ch-viewlbl', '.ch-compass .tape', '.st-stance', '.st-move', '.st-ads'
    , '.sp-speed', '.sp-lead', '.lead-line', '.ld-name', '.ld-dist', '.sp-shv', '.sp-huv', '#spShieldL', '#spShieldR', '#spHullL', '#spHullR',
      '.sp-vel', '.sp-throttle .bar i', '.sp-thr', '.sp-bst', '.sp-throttle'
    ].forEach(function (s) { q[s] = r.querySelector(s); });
    // speed-line streaks radiating from centre
    var spd = q['.sp-speed'];
    for (var si = 0; si < 56; si++) {
      var ang = (si / 56) * 360 + ((si * 37) % 11) - 5, len = 0.42 + ((si * 53) % 17) / 30;
      var st = el('i');
      st.style.transform = 'rotate(' + ang + 'deg) translateY(' + (Math.min(innerWidth, innerHeight) * len * 0.55).toFixed(0) + 'px)';
      st.style.opacity = (0.35 + ((si * 29) % 10) / 15).toFixed(2);
      spd.appendChild(st);
    }
    var arcLen = Math.PI * 120 * 0.5, hullLen = Math.PI * 142 * 0.5;
    [['#spShieldL', arcLen], ['#spShieldR', arcLen], ['#spHullL', hullLen], ['#spHullR', hullLen]].forEach(function (p) {
      q[p[0]].style.strokeDasharray = p[1]; q[p[0]]._len = p[1];
    });
    this.space = { shield: 1, hull: 1, throttle: 0, boost: false, lead: null, throttleShown: 0 };

    // damage arc defs + pool
    var svg = svgEl('svg', { viewBox: '-170 -170 340 340', width: 340, height: 340 });
    svg.style.position = 'absolute'; svg.style.inset = '0';
    var defs = svgEl('defs');
    defs.innerHTML = '<linearGradient id="chDmgGrad" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#FF4D5E" stop-opacity="0"/><stop offset=".5" stop-color="#FF2A3A"/><stop offset="1" stop-color="#FF4D5E" stop-opacity="0"/></linearGradient>';
    svg.appendChild(defs); q['.ch-dmg'].appendChild(svg);
    this.arcs = [];
    for (var i = 0; i < 6; i++) {
      var a = el('div', 'arc');
      var s2 = svgEl('svg', { viewBox: '-170 -170 340 340', width: 340, height: 340 });
      // arc centred on top (screen "ahead"), radius 128, 64° span
      var R = 128, half = 32 * Math.PI / 180;
      var x1 = -R * Math.sin(half), y1 = -R * Math.cos(half), x2 = R * Math.sin(half);
      s2.appendChild(svgEl('path', { d: 'M' + x1.toFixed(2) + ' ' + y1.toFixed(2) + ' A' + R + ' ' + R + ' 0 0 1 ' + x2.toFixed(2) + ' ' + y1.toFixed(2) }));
      a.appendChild(s2); q['.ch-dmg'].appendChild(a); this.arcs.push(a);
    }
    this._arcIdx = 0;

    // hit marker pool
    this.hits = [];
    for (var h = 0; h < 4; h++) {
      var hm = svgEl('svg', { viewBox: '-40 -40 80 80', width: 80, height: 80 });
      hm.setAttribute('class', 'ch-hit');
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (d) {
        hm.appendChild(svgEl('line', { x1: d[0] * 9, y1: d[1] * 9, x2: d[0] * 19, y2: d[1] * 19 }));
      });
      r.querySelector('.ch-center').appendChild(hm); this.hits.push(hm);
    }
    this._hitIdx = 0;

    // compass tape: labels every 15°, ticks every 5°, repeated 3x for wrap
    var tape = q['.ch-compass .tape'], PPD = 420 / 120; // 120° visible across 420px
    this._ppd = PPD;
    var names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    for (var rep = 0; rep < 3; rep++) for (var d = 0; d < 360; d += 5) {
      var x = (rep * 360 + d) * PPD;
      var tk = el('i', d % 15 === 0 ? 'maj' : ''); tk.style.left = x + 'px'; tape.appendChild(tk);
      if (d % 15 === 0) { var lb = el('span', '', names[d] || String(d)); lb.style.left = x + 'px'; tape.appendChild(lb); }
    }
    this.setHeading(0);
    this.setWeapon({ mag: 30, magSize: 30, reserve: 120 });
  };

  /* ---------------- state / lifecycle ---------------- */
  /* ---------------- ground / space mode ---------------- */
  CombatHUD.prototype.setMode = function (mode) {
    mode = mode === 'space' ? 'space' : 'ground';
    this.mode = mode;
    this.root.setAttribute('data-mode', mode);
    if (mode === 'space' && this.state.view !== 'first' && this.state.view !== 'third') this.state.view = 'third';
  };
  CombatHUD.prototype.setView = function (v) {
    this.state.view = v;
    var vh = this.root.querySelector('.ch-viewhint'); if (vh) vh.textContent = this.mode === 'space' ? 'Chase / Cockpit' : '1st / 3rd';
    this.q['.ch-viewlbl'].textContent = this.mode === 'space'
      ? (v === 'first' ? 'COCKPIT' : 'CHASE CAM')
      : (v === 'first' ? '1ST PERSON' : '3RD PERSON');
  };
  /** shield/hull: 0..1 */
  CombatHUD.prototype.setShip = function (d) {
    d = d || {}; var sp = this.space;
    if (d.shield != null) sp.shield = clamp(d.shield > 1 ? d.shield / 100 : d.shield, 0, 1);
    if (d.hull != null) sp.hull = clamp(d.hull > 1 ? d.hull / 100 : d.hull, 0, 1);
    var self = this;
    [['#spShieldL', sp.shield], ['#spShieldR', sp.shield], ['#spHullL', sp.hull], ['#spHullR', sp.hull]].forEach(function (p) {
      var e = self.q[p[0]]; e.style.strokeDashoffset = e._len * (1 - p[1]);
    });
    this.q['#spHullL'].classList.toggle('low', sp.hull <= 0.3); this.q['#spHullR'].classList.toggle('low', sp.hull <= 0.3);
    this.q['.sp-shv'].textContent = Math.round(sp.shield * 100);
    this.q['.sp-huv'].textContent = Math.round(sp.hull * 100);
  };
  /** throttle 0..1, boost bool, speed m/s */
  CombatHUD.prototype.setThrottle = function (d) {
    d = d || {}; var sp = this.space;
    if (d.throttle != null) sp.throttle = clamp(d.throttle, 0, 1);
    if (d.boost != null) sp.boost = !!d.boost;
    if (d.speed != null) this.q['.sp-vel'].textContent = Math.round(d.speed);
    this.q['.sp-thr'].textContent = Math.round(sp.throttle * 100) + '%';
    this.q['.sp-bst'].textContent = sp.boost ? 'BOOST' : (sp.throttle > 0.05 ? 'CRUISE' : 'IDLE');
    this.q['.sp-throttle'].classList.toggle('boost', sp.boost);
    this.q['.sp-speed'].classList.toggle('boost', sp.boost);
  };
  /** Lead pip: screen offset (px) from screen centre to the predicted intercept point.
   *  Game computes lead = targetPos + targetVel * (dist / projectileSpeed), projects to screen.
   *  Pass null to hide. locked: target within firing solution. */
  CombatHUD.prototype.setLead = function (d) {
    var lead = this.q['.sp-lead'];
    if (!d || d.visible === false) { lead.style.opacity = '0'; this.space.lead = null; return; }
    lead.style.opacity = '1';
    var x = d.x || 0, y = d.y || 0;
    lead.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
    var dist = Math.hypot(x, y);
    var line = this.q['.lead-line'];
    line.style.width = dist.toFixed(1) + 'px';
    line.style.transform = 'rotate(' + (Math.atan2(y, x) * 180 / Math.PI).toFixed(2) + 'deg)';
    lead.classList.toggle('locked', !!d.locked);
    lead.classList.toggle('off', !!d.offscreen);
    this.q['.ld-name'].textContent = String(d.name || 'TARGET').toUpperCase() + (d.locked ? ' · LOCK' : '');
    this.q['.ld-dist'].textContent = d.distance != null ? Math.round(d.distance) + ' M' : '';
  };

  CombatHUD.prototype.setRace = function (race) { this.root.setAttribute('data-race', race || 'avian'); };
  CombatHUD.prototype.enter = function (d) {
    d = d || {};
    if (d.race) this.setRace(d.race);
    if (d.mode) this.setMode(d.mode);
    if (d.mode === 'space' || this.mode === 'space') { this.setShip({ shield: d.shield != null && d.shield > 1 ? d.shield : (d.shield != null ? d.shield * 100 : 100), hull: d.hp != null ? d.hp : 100 }); }
    if (d.unit) this.q['.ch-unittag .nm'].textContent = String(d.unit).toUpperCase();
    if (d.rank) this.q['.ch-unittag .rk'].textContent = String(d.rank).toUpperCase();
    if (d.weapon) this.setWeapon(d.weapon);
    if (d.hp != null) this.setHealth(d.hp, d.maxHp, d.shield);
    this.setView(d.view || 'third');
    this.state.active = true; this.root.classList.add('is-active');
  };
  CombatHUD.prototype.exit = function () { this.state.active = false; this.root.classList.remove('is-active', 'is-ads'); this.state.ads = false; };

  /* ---------------- crosshair ---------------- */
  CombatHUD.prototype.setAim = function (d) {
    d = d || {};
    var s = this.state;
    if (d.ads != null) { s.ads = !!d.ads; this.root.classList.toggle('is-ads', s.ads); this.q['.st-ads'].textContent = s.ads ? 'ADS' : ''; this.q['.st-ads'].className = 'st-ads on'; }
    if (d.move != null) s.move = clamp(d.move, 0, 1);           // 0 still .. 1 sprint
    if (d.stance) this.q['.st-stance'].textContent = String(d.stance).toUpperCase();
    if (d.moving != null) this.q['.st-move'].textContent = String(d.moving).toUpperCase();
  };
  CombatHUD.prototype.fire = function (d) {
    d = d || {};
    var s = this.state;
    s.fireBloom = Math.min(s.fireBloom + (s.ads ? 2.2 : 4.2), 18);
    if (d.ammo !== false && s.mag > 0) { s.mag--; this._renderAmmo(true); }
  };
  CombatHUD.prototype._spreadTarget = function () {
    var s = this.state;
    var base = s.ads ? s.adsSpread : s.baseSpread;
    var mv = s.move * (s.ads ? s.moveSpread * 0.35 : s.moveSpread);
    return Math.min(s.maxSpread, base + mv + s.fireBloom);
  };

  /* ---------------- hit feedback ---------------- */
  CombatHUD.prototype.hit = function (kind, d) {
    d = d || {};
    kind = kind || 'hit';
    var hm = this.hits[this._hitIdx = (this._hitIdx + 1) % this.hits.length];
    hm.setAttribute('class', 'ch-hit ' + (kind === 'hit' ? '' : kind));
    restart(hm, 'show');
    if (kind === 'kill') {
      var s = this.state; s.kills = d.streak != null ? d.streak : s.kills + 1;
      var kb = this.q['.ch-killbadge'];
      kb.querySelector('.kb-txt').textContent = (d.label || 'ELIMINATED') + (d.victim ? ' · ' + String(d.victim).toUpperCase() : '');
      kb.querySelector('.kb-xp').textContent = '+' + (d.xp != null ? d.xp : 100);
      restart(kb, 'show');
      if (s.kills === 3 || s.kills === 5 || s.kills === 8 || s.kills === 12) this.streak(s.kills);
    }
  };
  CombatHUD.prototype.streak = function (n) {
    var names = { 3: 'KILLING SPREE', 5: 'RAMPAGE', 8: 'UNSTOPPABLE', 12: 'STARFALL ACE' };
    var st = this.q['.ch-streak'];
    st.querySelector('.st-main').textContent = names[n] || (n + ' KILL STREAK');
    st.querySelector('.st-sub').textContent = n + ' KILLS · COMMANDER FOCUS';
    restart(st, 'show');
  };

  /* ---------------- damage / suppression ---------------- */
  /** angle: degrees, 0 = directly ahead, 90 = right, 180 = behind, 270 = left (clockwise). */
  CombatHUD.prototype.damage = function (d) {
    d = d || {};
    var a = this.arcs[this._arcIdx = (this._arcIdx + 1) % this.arcs.length];
    a.style.transform = 'rotate(' + (d.angle || 0) + 'deg)';
    a.classList.toggle('heavy', (d.amount || 0) >= 25);
    restart(a, 'show');
    this.state.dmgFlash = Math.min(1, this.state.dmgFlash + clamp((d.amount || 15) / 40, 0.3, 1));
    if (d.hp != null) this.setHealth(d.hp, d.maxHp, d.shield);
  };
  CombatHUD.prototype.suppress = function (amount) { this.state.suppressionTarget = clamp(this.state.suppressionTarget + (amount == null ? 0.35 : amount), 0, 1); };
  CombatHUD.prototype.setSuppression = function (v) { this.state.suppressionTarget = clamp(v, 0, 1); };

  CombatHUD.prototype.setHealth = function (hp, maxHp, shield) {
    var s = this.state;
    if (maxHp) s.maxHp = maxHp;
    s.hp = clamp(hp, 0, s.maxHp);
    var f = s.hp / s.maxHp;
    this.q['.hp-num'].innerHTML = Math.ceil(s.hp) + '<small>HP</small>';
    this.q['.ch-bar.hp .fill'].style.transform = 'scaleX(' + f + ')';
    this.q['.ch-bar.hp'].classList.toggle('low', f <= 0.3);
    this.q['.ch-lowhp'].classList.toggle('is-on', f <= 0.3 && f > 0);
    var self = this;
    clearTimeout(this._ghostT);
    this._ghostT = setTimeout(function () { self.q['.ch-bar.hp .ghost'].style.transition = 'transform 400ms cubic-bezier(.16,1,.3,1)'; self.q['.ch-bar.hp .ghost'].style.transform = 'scaleX(' + f + ')'; }, 150);
    if (f > (parseFloat(this.q['.ch-bar.hp .ghost'].dataset.f) || 0)) { this.q['.ch-bar.hp .ghost'].style.transform = 'scaleX(' + f + ')'; }
    this.q['.ch-bar.hp .ghost'].dataset.f = f;
    if (shield != null) { s.shield = shield; this.q['.ch-bar.shield .fill'].style.transform = 'scaleX(' + clamp(shield, 0, 1) + ')'; }
  };

  /* ---------------- weapon ---------------- */
  CombatHUD.prototype.setWeapon = function (w) {
    w = w || {}; var s = this.state;
    if (w.name) this.q['.wp-nm'].textContent = String(w.name).toUpperCase();
    if (w.mode) this.q['.wp-mode'].textContent = String(w.mode).toUpperCase();
    if (w.magSize) s.magSize = w.magSize;
    if (w.mag != null) s.mag = w.mag;
    if (w.reserve != null) s.reserve = w.reserve;
    if (w.reloading != null) { s.reloading = w.reloading; this.q['.ch-weapon'].classList.toggle('is-reloading', !!w.reloading); }
    if (w.heat != null) this.q['.wp-heat i'].style.transform = 'scaleX(' + clamp(w.heat, 0, 1) + ')';
    this._renderAmmo(false);
  };
  CombatHUD.prototype._renderAmmo = function (tick) {
    var s = this.state, m = this.q['.mag'];
    m.textContent = s.mag < 10 ? '0' + s.mag : String(s.mag);
    m.classList.toggle('low', s.mag <= Math.ceil(s.magSize * 0.3) && s.mag > 0);
    m.classList.toggle('empty', s.mag === 0);
    if (tick) restart(m, 'tick');
    this.q['.res'].textContent = String(s.reserve);
    var box = this.q['.wp-mags'], total = s.magSize, html = '';
    if (box.childElementCount !== total) { for (var i = 0; i < total; i++) box.appendChild(el('i')); }
    for (var j = 0; j < total; j++) box.children[j].className = (total - 1 - j) < s.mag ? '' : 'spent';
  };
  CombatHUD.prototype.reload = function () {
    var s = this.state; if (s.reloading) return;
    this.setWeapon({ reloading: true });
    var self = this;
    setTimeout(function () {
      var need = s.magSize - s.mag, take = Math.min(need, s.reserve);
      self.setWeapon({ mag: s.mag + take, reserve: s.reserve - take, reloading: false });
    }, this.opts.reloadMs || 1800);
  };
  CombatHUD.prototype.setGadget = function (id, d) {
    var g = this.root.querySelector('.ch-gadget[data-g="' + id + '"]'); if (!g) return;
    if (d.count != null) { g.querySelector('.cnt').textContent = d.count; g.classList.toggle('empty', d.count <= 0); }
    if (d.cooldown != null) g.style.setProperty('--cd', (clamp(d.cooldown, 0, 1) * 360) + 'deg');
  };

  /* ---------------- demolition charge ---------------- */
  CombatHUD.prototype.armCharge = function (d) {
    d = d || {};
    var total = d.seconds || 10;
    this.state.charge = { total: total, left: d.remaining != null ? d.remaining : total, done: false };
    var c = this.q['.ch-charge'];
    c.classList.remove('boom', 'urgent'); c.classList.add('is-on');
    this.q['.cg-target'].textContent = d.target ? 'TARGET · ' + String(d.target).toUpperCase() : '';
    var circ = 2 * Math.PI * 48; this.q['.cg-prog'].style.strokeDasharray = circ;
    this._renderCharge();
  };
  CombatHUD.prototype._renderCharge = function () {
    var ch = this.state.charge; if (!ch) return;
    var circ = 2 * Math.PI * 48, f = clamp(ch.left / ch.total, 0, 1);
    this.q['.cg-prog'].style.strokeDashoffset = circ * (1 - f);
    this.q['.cg-time'].textContent = ch.left.toFixed(1);
    this.q['.ch-charge'].classList.toggle('urgent', ch.left <= 3 && ch.left > 0);
  };
  CombatHUD.prototype.detonate = function () {
    var c = this.q['.ch-charge'];
    if (this.state.charge) { this.state.charge.left = 0; this._renderCharge(); }
    c.classList.add('boom');
    restart(this.q['.ch-flash'], 'show');
    var self = this;
    setTimeout(function () { c.classList.remove('is-on', 'boom'); self.state.charge = null; }, 650);
  };

  /* ---------------- base-alert ticker ---------------- */
  CombatHUD.prototype.alert = function (a) {
    a = typeof a === 'string' ? { text: a } : (a || {});
    var ul = this.q['.ch-ticker ul'], kind = a.kind || 'info';
    var li = el('li', kind, (kind === 'danger' ? ICONS.alert : kind === 'warn' ? ICONS.warn : ICONS.ok) +
      '<span>' + String(a.text || '').toUpperCase().replace(/[<>&]/g, '') + '</span><span class="tm">' + (a.time || 'NOW') + '</span>');
    ul.insertBefore(li, ul.firstChild);
    while (ul.children.length > 3) ul.removeChild(ul.lastChild);
    var self = this;
    setTimeout(function () { li.classList.add('out'); setTimeout(function () { if (li.parentNode) li.parentNode.removeChild(li); self._countAlerts(); }, 220); }, a.hold || 7000);
    this._countAlerts();
  };
  CombatHUD.prototype._countAlerts = function () {
    var d = this.root.querySelectorAll('.ch-ticker li.danger').length;
    this.q['.tk-count'].textContent = d ? d + ' THREAT' + (d > 1 ? 'S' : '') : 'ALL CLEAR';
  };

  CombatHUD.prototype.setHeading = function (deg) {
    this.state.heading = deg;
    var h = ((deg % 360) + 360) % 360;
    // centre of viewport is at 210px; tape index: middle copy starts at 360*ppd
    var x = 210 - (360 + h) * this._ppd;
    this.q['.ch-compass .tape'].style.transform = 'translate3d(' + x.toFixed(2) + 'px,0,0)';
  };

  /* ---------------- per-frame smoothing ---------------- */
  CombatHUD.prototype._frame = function (t) {
    var dt = Math.min(0.05, (t - this._last) / 1000); this._last = t;
    var s = this.state;
    s.fireBloom *= Math.exp(-6.5 * dt);
    var target = this._spreadTarget();
    var k = target > s.spread ? 22 : 9;           // bloom fast, recover slower
    s.spread += (target - s.spread) * (1 - Math.exp(-k * dt));
    this.root.style.setProperty('--spread', s.spread.toFixed(2) + 'px');
    s.suppressionTarget *= Math.exp(-0.55 * dt);
    s.suppression += (s.suppressionTarget - s.suppression) * (1 - Math.exp(-5 * dt));
    this.q['.ch-vig-supp'].style.opacity = (this.reduced ? s.suppression * 0.6 : s.suppression).toFixed(3);
    s.dmgFlash *= Math.exp(-3.2 * dt);
    this.q['.ch-vig-dmg'].style.opacity = s.dmgFlash.toFixed(3);
    if (this.mode === 'space') {
      var sp = this.space, goal = sp.boost ? 1 : Math.max(0, (sp.throttle - 0.35) / 0.65) * 0.7;
      sp.throttleShown += (goal - sp.throttleShown) * (1 - Math.exp(-4 * dt));
      this.q['.sp-speed'].style.opacity = sp.throttleShown.toFixed(3);
      this.q['.sp-throttle .bar i'].style.transform = 'scaleX(' + sp.throttle.toFixed(3) + ')';
    }
    if (s.charge && s.charge.left > 0 && !this.paused) { s.charge.left = Math.max(0, s.charge.left - dt); this._renderCharge(); }
  };

  /* ---------------- event contract ---------------- */
  CombatHUD.prototype.listen = function (target) {
    var self = this, on = function (name, fn) { target.addEventListener(name, function (e) { fn(e.detail || {}); }); };
    on('sf:direct-enter', function (d) { self.enter(d); });
    on('sf:direct-exit', function () { self.exit(); });
    on('sf:direct-view', function (d) { self.setView(d.view); });
    on('sf:weapon-fire', function (d) { self.fire(d); });
    on('sf:weapon-state', function (d) { self.setWeapon(d); });
    on('sf:weapon-reload', function () { self.reload(); });
    on('sf:aim-state', function (d) { self.setAim(d); });
    on('sf:hit-confirm', function (d) { self.hit(d.kind || (d.kill ? 'kill' : d.crit ? 'crit' : 'hit'), d); });
    on('sf:damage-taken', function (d) { self.damage(d); });
    on('sf:suppression', function (d) { if (d.level != null) self.setSuppression(d.level); else self.suppress(d.amount); });
    on('sf:health-changed', function (d) { self.setHealth(d.hp, d.maxHp, d.shield); });
    on('sf:gadget-state', function (d) { self.setGadget(d.id, d); });
    on('sf:charge-armed', function (d) { self.armCharge(d); });
    on('sf:blast-detonate', function () { self.detonate(); });
    on('sf:base-alert', function (d) { self.alert(d); });
    on('sf:heading', function (d) { self.setHeading(d.heading || 0); });
    on('sf:race-changed', function (d) { self.setRace(d.race); });
    on('sf:direct-mode', function (d) { self.setMode(d.mode); self.setView(d.view || self.state.view || 'third'); });
    on('sf:ship-state', function (d) { self.setShip(d); self.setThrottle(d); });
    on('sf:target-lead', function (d) { self.setLead(d); });
  };

  root.SFCombatHUD = { mount: function (c, o) { return new CombatHUD(c, o); }, CombatHUD: CombatHUD };

  /* CONTRACT (window CustomEvent, payload in event.detail)
   * sf:direct-enter   { unit, rank, race, view:'third'|'first', weapon:{name,mode,mag,magSize,reserve}, hp, maxHp, shield }
   * sf:direct-exit    {}
   * sf:direct-view    { view:'third'|'first' }
   * sf:weapon-fire    { weapon?, ammo?:false to skip decrement }
   * sf:weapon-state   { name?, mode?, mag?, magSize?, reserve?, reloading?, heat? 0..1 }
   * sf:weapon-reload  {}
   * sf:aim-state      { ads?, move? 0..1, stance?, moving? }
   * sf:hit-confirm    { kind:'hit'|'crit'|'kill', kill?, crit?, victim?, xp?, streak?, label? }
   * sf:damage-taken   { angle (deg, 0=ahead, clockwise), amount, hp?, maxHp?, shield? }
   * sf:suppression    { amount? } | { level? 0..1 }
   * sf:health-changed { hp, maxHp?, shield? }
   * sf:gadget-state   { id:'c4'|'frag'|'stim', count?, cooldown? 0..1 }
   * sf:charge-armed   { seconds, remaining?, target? }
   * sf:blast-detonate { position?, radius?, strength? }  (HUD shows flash + clears countdown)
   * sf:base-alert     { text, kind:'danger'|'warn'|'info', time?, hold? }
   * sf:heading        { heading (deg) }
   * sf:race-changed   { race:'avian'|'reptilian'|'nordic'|'mantis' }
   * --- space / cockpit mode ---
   * sf:direct-enter   also accepts { mode:'ground'|'space' }
   * sf:direct-mode    { mode:'ground'|'space', view?:'third'|'first' }  (third = chase cam, first = cockpit)
   * sf:ship-state     { shield? 0..1 or 0..100, hull? 0..1 or 0..100, throttle? 0..1, boost?, speed? m/s }
   * sf:target-lead    { x, y (px offset from screen centre to lead point), name?, distance?, locked?, offscreen?, visible? }
   *   sf:hit-confirm / sf:damage-taken / sf:weapon-* are shared between ground and space.
   */
})(window);

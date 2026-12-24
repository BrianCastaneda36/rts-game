/*!
 * STARFALL — Direct Control Tactical HUD Kit (v45)
 * window.StarfallDirectControlHUD — zero-dependency controller.
 *
 *   const hud = StarfallDirectControlHUD;
 *   hud.mount(document.body);
 *   hud.setRace('mantis'); hud.setDomain('ground'); hud.setMode('first'); hud.setRole('demolition');
 *   hud.updateState({ health: 72, healthMax: 100, shield: 30, shieldMax: 50, heading: 214, ... });
 *   hud.triggerHit(false); hud.triggerDamageDirection(135);
 *   hud.unmount();
 */
(function (global) {
  'use strict';

  var MODES = { aerial: 1, third: 1, first: 1 };
  var DOMAINS = { ground: 1, space: 1 };
  var RACES = { avian: 1, reptilian: 1, nordic: 1, mantis: 1 };
  var ROLES = { rifle: 1, rocket: 1, tank: 1, demolition: 1, hero: 1, starfighter: 1 };
  var RACE_LABEL = { avian: 'BLUE AVIAN', reptilian: 'REPTILIAN', nordic: 'NORDIC', mantis: 'MANTIS' };
  var MODE_LABEL = { aerial: 'AERIAL', third: '3RD PERSON', first: '1ST PERSON' };
  var SVGNS = 'http://www.w3.org/2000/svg';

  var root = null, host = null, el = {}, state = {}, cfg = { mode: 'first', domain: 'ground', race: 'avian', role: 'rifle' };
  var dmgPool = [], rafCompass = 0;

  /* ---------------- icon library (inline SVG, currentColor) ---------------- */
  var ICON = {
    rifle: '<svg viewBox="0 0 64 40"><path fill="currentColor" d="M2 22h8l3-4h22l3-3h12l2 3h10v4H50l-3 3H36l-2 6h-6l1-6H17l-3 5H9l2-5H2z"/><path fill="currentColor" d="M30 15v-3h8v3z"/></svg>',
    rocket: '<svg viewBox="0 0 64 40"><path fill="currentColor" d="M6 16h40l10 4-10 4H6z"/><path fill="currentColor" d="M14 16l-6-6h6l6 6zm0 8l-6 6h6l6-6z"/><circle cx="30" cy="20" r="2.2" fill="#000" opacity=".5"/></svg>',
    tank: '<svg viewBox="0 0 64 40"><rect x="6" y="24" width="52" height="10" rx="5" fill="currentColor"/><path fill="currentColor" d="M12 23l4-8h26l5 8z"/><rect x="44" y="17" width="18" height="3" fill="currentColor"/><circle cx="14" cy="29" r="2.5" fill="#000" opacity=".5"/><circle cx="32" cy="29" r="2.5" fill="#000" opacity=".5"/><circle cx="50" cy="29" r="2.5" fill="#000" opacity=".5"/></svg>',
    demolition: '<svg viewBox="0 0 64 40"><rect x="14" y="12" width="26" height="20" rx="1.5" fill="#d9c37a"/><rect x="14" y="20" width="26" height="4" fill="#2a2f36"/><path d="M40 16c8-2 12-8 20-6" stroke="#e9f2f8" stroke-width="1.6" fill="none"/><circle cx="60" cy="10" r="2" fill="#FF4D5E"/></svg>',
    hero: '<svg viewBox="0 0 64 40"><path fill="currentColor" d="M32 3l6 11 12 2-9 8 2 12-11-6-11 6 2-12-9-8 12-2z"/></svg>',
    starfighter: '<svg viewBox="0 0 64 40"><path fill="currentColor" d="M32 2l5 14 22 12v4l-22-5-2 9 5 3v1H24v-1l5-3-2-9L5 32v-4l22-12z"/></svg>',
    stand: '<svg viewBox="0 0 24 24"><circle cx="12" cy="4.5" r="2.5" fill="currentColor"/><path d="M12 8v8m0-6l-4 3m4-3l4 3m-4 3l-3 6m3-6l3 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
    crouch: '<svg viewBox="0 0 24 24"><circle cx="11" cy="6" r="2.4" fill="currentColor"/><path d="M11 9l-1 5h5l3 6M10 14l-3 6h4" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
    prone: '<svg viewBox="0 0 24 24"><circle cx="5" cy="14" r="2.2" fill="currentColor"/><path d="M8 16h8l5-2M16 16l4 3" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
    sprint: '<svg viewBox="0 0 24 24"><circle cx="14" cy="4.5" r="2.3" fill="currentColor"/><path d="M13 8l-3 5 4 2 1 6M10 13l-5 2m8-6l4 2 3-1M10 15l-3 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
    thruster: '<svg viewBox="0 0 24 24"><path d="M12 2c3 4 4 7 4 10a4 4 0 0 1-8 0c0-3 1-6 4-10z" fill="currentColor"/><path d="M9 17l-2 5 5-3 5 3-2-5" fill="currentColor" opacity=".7"/></svg>',
    burn: '<svg viewBox="0 0 24 24"><path d="M12 2c1 5 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 2 3 1 4-5z" fill="currentColor"/></svg>',
    emp: '<svg viewBox="0 0 24 24"><path d="M13 2L5 13h6l-1 9 8-12h-6z" fill="currentColor"/></svg>',
    hull: '<svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7l1 4 3 1-3 1-1 4-1-4-3-1 3-1z" fill="currentColor"/></svg>',
    evo: '<svg viewBox="0 0 24 24"><path d="M7 3c0 6 10 12 10 18M17 3C17 9 7 15 7 21M8 7h8M8 17h8" stroke="currentColor" stroke-width="2" fill="none"/></svg>',
    shield: '<svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z" fill="currentColor"/></svg>',
    dash: '<svg viewBox="0 0 24 24"><path d="M3 12h12m-4-5l5 5-5 5m6-10l4 5-4 5" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
    scan: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="2" fill="none"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M12 12l6-5" stroke="currentColor" stroke-width="2"/></svg>',
    missile: '<svg viewBox="0 0 24 24"><path d="M12 2c3 3 4 7 4 11l-2 5h-4l-2-5c0-4 1-8 4-11z" fill="currentColor"/><path d="M8 14l-3 5 4-1m7-4l3 5-4-1" fill="currentColor" opacity=".75"/></svg>',
    heal: '<svg viewBox="0 0 24 24"><path d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z" fill="currentColor"/></svg>',
    cloak: '<svg viewBox="0 0 24 24"><path d="M12 5c5 0 9 4 10 7-1 3-5 7-10 7S3 15 2 12c1-3 5-7 10-7z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>'
  };

  function iconFor(name, fallback) { return ICON[name] || ICON[fallback] || ''; }

  /* ---------------- reticle SVG ---------------- */
  function reticleSVG() {
    var C = 120; // center of 240 viewBox
    function g(cls, inner) { return '<g class="' + cls + '">' + inner + '</g>'; }
    var ground =
      // rifle: classic 4-tick cross + center dot, dynamic spread
      g('sf-dc-ret-role rifle', '<circle class="sf-dc-s-dot" cx="120" cy="120" r="1.6"/>' +
        '<g class="sf-dc-spread sf-dc-s-sp-n"><path class="sf-dc-s-r" d="M120 104v10"/></g><g class="sf-dc-spread sf-dc-s-sp-s"><path class="sf-dc-s-r" d="M120 126v10"/></g>' +
        '<g class="sf-dc-spread sf-dc-s-sp-w"><path class="sf-dc-s-r" d="M104 120h10"/></g><g class="sf-dc-spread sf-dc-s-sp-e"><path class="sf-dc-s-r" d="M126 120h10"/></g>') +
      // rocket: open circle with corner brackets + center dot
      g('sf-dc-ret-role rocket', '<circle class="sf-dc-s-dot" cx="120" cy="120" r="1.6"/><circle class="sf-dc-s-r sf-dc-s-thin" cx="120" cy="120" r="22"/>' +
        '<path class="sf-dc-s-a" d="M92 100v-8h8M140 92h8v8M148 140v8h-8M100 148h-8v-8"/>') +
      // tank: gunner sight — rangefinder ticks + stadia lines
      g('sf-dc-ret-role tank', '<circle class="sf-dc-s-dot" cx="120" cy="120" r="1.8"/><path class="sf-dc-s-r" d="M120 108v8M120 124v8"/>' +
        '<path class="sf-dc-s-r" d="M60 120h48M132 120h48"/><path class="sf-dc-s-r sf-dc-s-thin" d="M74 116v8M88 117v6M102 118v4M138 118v4M152 117v6M166 116v8"/>' +
        '<path class="sf-dc-s-a" d="M112 132h16l-8 7z" fill="none"/>') +
      // demolition: chevron + bracket, charge placement marker
      g('sf-dc-ret-role demolition', '<circle class="sf-dc-s-dot" cx="120" cy="120" r="1.6"/>' +
        '<path class="sf-dc-s-r" d="M110 114l10-7 10 7"/><path class="sf-dc-s-r" d="M110 126l10 7 10-7"/>' +
        '<g class="sf-dc-spread sf-dc-s-sp-w"><path class="sf-dc-s-a" d="M98 110v20"/></g><g class="sf-dc-spread sf-dc-s-sp-e"><path class="sf-dc-s-a" d="M142 110v20"/></g>') +
      // hero: diamond ring + ticks
      g('sf-dc-ret-role hero', '<circle class="sf-dc-s-dot" cx="120" cy="120" r="1.6"/><path class="sf-dc-s-a" d="M120 100l20 20-20 20-20-20z"/>' +
        '<path class="sf-dc-s-r" d="M120 90v6M120 144v6M90 120h6M144 120h6"/>');
    var space =
      g('sf-dc-ret-role starfighter', '<circle class="sf-dc-s-dot" cx="120" cy="120" r="1.8"/><circle class="sf-dc-s-r" cx="120" cy="120" r="14"/>' +
        '<path class="sf-dc-s-r" d="M120 98v8M120 134v8M98 120h8M134 120h8"/><path class="sf-dc-s-a" d="M104 104l-6-6M136 104l6-6M104 136l-6 6M136 136l6 6"/>' +
        '<path class="sf-dc-s-r sf-dc-s-thin" d="M84 120h-14M170 120h-14" />') +
      // generic space fallback for non-starfighter roles in orbit (e.g. boarding pods): gun ring
      g('sf-dc-ret-role rifle', '<circle class="sf-dc-s-dot" cx="120" cy="120" r="1.6"/><path class="sf-dc-s-r" d="M120 100a20 20 0 0 1 20 20M120 140a20 20 0 0 1-20-20"/><path class="sf-dc-s-a" d="M120 92v6M120 142v6M92 120h6M142 120h6"/>') +
      g('sf-dc-ret-role rocket', '<circle class="sf-dc-s-dot" cx="120" cy="120" r="1.6"/><circle class="sf-dc-s-r sf-dc-s-thin" cx="120" cy="120" r="24"/><path class="sf-dc-s-a" d="M92 100v-8h8M140 92h8v8M148 140v8h-8M100 148h-8v-8"/>') +
      g('sf-dc-ret-role tank', '<circle class="sf-dc-s-dot" cx="120" cy="120" r="1.8"/><path class="sf-dc-s-r" d="M64 120h44M132 120h44"/><path class="sf-dc-s-a" d="M112 132h16l-8 7z"/>') +
      g('sf-dc-ret-role demolition', '<circle class="sf-dc-s-dot" cx="120" cy="120" r="1.6"/><path class="sf-dc-s-r" d="M110 114l10-7 10 7M110 126l10 7 10-7"/><path class="sf-dc-s-a" d="M98 110v20M142 110v20"/>') +
      g('sf-dc-ret-role hero', '<circle class="sf-dc-s-dot" cx="120" cy="120" r="1.6"/><path class="sf-dc-s-a" d="M120 100l20 20-20 20-20-20z"/><path class="sf-dc-s-r" d="M120 90v6M120 144v6M90 120h6M144 120h6"/>');
    return '<svg class="sf-dc-ret" viewBox="0 0 240 240" aria-hidden="true"><g class="sf-dc-ret-ground">' + ground + '</g><g class="sf-dc-ret-space">' + space + '</g></svg>';
  }

  function horizonSVG() {
    // pitch ladder + roll arc; roll group rotates with roll, ladder translates with pitch
    var s = '<svg class="sf-dc-horizon" viewBox="-260 -260 520 520" aria-hidden="true"><g class="sf-dc-hz-roll">';
    s += '<path class="sf-dc-s-h" d="M-118 -196 A229 229 0 0 1 118 -196"/>';
    for (var a = -60; a <= 60; a += 10) {
      var rad = (a - 90) * Math.PI / 180, r1 = 229, r2 = a % 30 === 0 ? 243 : 236;
      s += '<path class="sf-dc-s-' + (a % 30 === 0 ? 'hm' : 'h') + '" d="M' + (Math.cos(rad) * r1).toFixed(1) + ' ' + (Math.sin(rad) * r1).toFixed(1) + 'L' + (Math.cos(rad) * r2).toFixed(1) + ' ' + (Math.sin(rad) * r2).toFixed(1) + '"/>';
    }
    s += '<path class="sf-dc-s-ha" d="M0 -226l-5 9h10z"/>';           // fixed roll index (top)
    s += '<path class="sf-dc-s-hf sf-dc-roll-ptr" d="M0 -212l-6 -9h12z"/>'; // aircraft roll pointer
    s += '<g class="sf-dc-hz-pitch">';
    // boresight wings (aircraft reference)
    s += '<path class="sf-dc-s-hb" d="M-118 0h44l10 9M118 0H74l-10 9"/>';
    for (var p = -30; p <= 30; p += 10) {
      if (p === 0) continue;
      var y = -p * 4.6, w = 52, x0 = 78, dash = p < 0 ? ' stroke-dasharray="9 7"' : '';
      var hook = p > 0 ? 8 : -8;
      s += '<path class="sf-dc-s-h"' + dash + ' d="M' + (-x0 - w) + ' ' + y + 'h' + w + 'v' + hook + 'M' + x0 + ' ' + y + 'h' + w + 'v' + hook + '"/>';
      if (Math.abs(p) >= 20) {
        s += '<text x="' + (-x0 - w - 14) + '" y="' + (y + 4) + '">' + Math.abs(p) + '</text>';
        s += '<text x="' + (x0 + w + 14) + '" y="' + (y + 4) + '">' + Math.abs(p) + '</text>';
      }
    }
    s += '</g></g></svg>';
    return s;
  }

  function burnSVG() {
    // afterburner arc along the lower-left of the reticle
    return '<svg class="sf-dc-burn" viewBox="-150 -150 300 300" aria-hidden="true">' +
      '<path class="sf-dc-s-track" d="M-118 62 A133 133 0 0 0 -62 118"/>' +
      '<path class="sf-dc-s-val sf-dc-burn-val" d="M-118 62 A133 133 0 0 0 -62 118" pathLength="100" stroke-dasharray="100 100"/>' +
      '<text x="-146" y="118" transform="rotate(-90 -146 118)">BOOST</text></svg>';
  }

  /* ---------------- markup ---------------- */
  function markup() {
    return '' +
      '<div class="sf-dc-vignette"></div><div class="sf-dc-hitflash"></div><div class="sf-dc-supp"></div><div class="sf-dc-boom"></div>' +
      '<div class="sf-dc-cockpit" aria-hidden="true"><i class="sf-dc-s-c-tl"></i><i class="sf-dc-s-c-tr"></i><i class="sf-dc-s-c-bl"></i><i class="sf-dc-s-c-br"></i><i class="sf-dc-s-c-edge"></i></div>' +

      '<div class="sf-dc-top">' +
        '<div class="sf-dc-compass" role="img" aria-label="Compass">' +
          '<div class="sf-dc-compass-strip"><div class="sf-dc-compass-track"></div></div>' +
          '<div class="sf-dc-compass-caret"></div><div class="sf-dc-bearing">000</div>' +
        '</div>' +
        '<div class="sf-dc-pills">' +
          '<div class="sf-dc-pill sf-dc-modes">' +
            '<span class="sf-dc-domain-tag">GROUND</span>' +
            '<span class="sf-dc-view" data-m="aerial"><span class="sf-dc-k">1</span>AERIAL</span>' +
            '<span class="sf-dc-view" data-m="third"><span class="sf-dc-k">2</span>3RD PERSON</span>' +
            '<span class="sf-dc-view" data-m="first"><span class="sf-dc-k">3</span>1ST PERSON</span>' +
          '</div>' +
        '</div>' +
        '<div class="sf-dc-objective" hidden><span class="sf-dc-obj-ico"></span><span class="sf-dc-obj-label">EXTRACTION</span><span class="sf-dc-obj-time">00:00</span></div>' +
      '</div>' +

      horizonSVG() +

      '<div class="sf-dc-center">' +
        reticleSVG() +
        burnSVG() +
        '<svg class="sf-dc-lock" viewBox="0 0 140 140" aria-hidden="true"><circle class="sf-dc-s-track" cx="70" cy="70" r="60"/><circle class="sf-dc-s-prog" cx="70" cy="70" r="60" pathLength="100"/></svg>' +
        '<div class="sf-dc-locktxt" hidden>LOCKING</div>' +
        '<svg class="sf-dc-leadline" aria-hidden="true"><line x1="0" y1="0" x2="0" y2="0"/></svg>' +
        '<svg class="sf-dc-lead" aria-hidden="true" viewBox="0 0 22 22"><circle cx="11" cy="11" r="6"/><path d="M11 1v4M11 17v4M1 11h4M17 11h4"/></svg>' +
        '<div class="sf-dc-leadtag" hidden></div>' +
        '<svg class="sf-dc-hit" viewBox="0 0 80 80" aria-hidden="true"><line x1="28" y1="28" x2="35" y2="35"/><line x1="52" y1="28" x2="45" y2="35"/><line x1="28" y1="52" x2="35" y2="45"/><line x1="52" y1="52" x2="45" y2="45"/></svg>' +
        '<div class="sf-dc-killtxt">ELIMINATED</div>' +
        '<div class="sf-dc-dmgdirs"></div>' +
      '</div>' +
      '<div class="sf-dc-chase">CHASE CAM</div>' +
      '<div class="sf-dc-prompt" hidden><span class="sf-dc-k">F</span><span class="sf-dc-prompt-t"></span></div>' +

      '<div class="sf-dc-alert" hidden><span class="sf-dc-alert-ico"></span><span class="sf-dc-alert-t"></span></div>' +
      '<div class="sf-dc-flight sf-dc-space-only">' +
        '<div><span class="sf-dc-lbl">SPD</span><b class="sf-dc-spd">0</b></div>' +
        '<div><span class="sf-dc-lbl">VEC</span><b class="sf-dc-alt">0</b></div>' +
        '<div><span class="sf-dc-lbl">TGT</span><b class="sf-dc-tgt">—</b></div>' +
      '</div>' +

      '<div class="sf-dc-bl sf-dc-plate">' +
        '<div class="sf-dc-id">' +
          '<div class="sf-dc-badge"></div>' +
          '<div class="sf-dc-id-txt"><div class="sf-dc-name">RIFLEMAN</div>' +
            '<div class="sf-dc-sub"><span class="sf-dc-race-name">BLUE AVIAN</span><span class="sf-dc-unit-tag"></span></div></div>' +
          '<div class="sf-dc-evo" hidden></div>' +
        '</div>' +
        '<div class="sf-dc-bar-row sf-dc-shield"><span class="sf-dc-lbl">SHIELD</span><div class="sf-dc-segs"></div><span class="sf-dc-val"></span></div>' +
        '<div class="sf-dc-bar-row sf-dc-health"><span class="sf-dc-lbl sf-dc-hp-lbl">HEALTH</span><div class="sf-dc-segs"></div><span class="sf-dc-val"></span></div>' +
        '<div class="sf-dc-foot">' +
          '<div class="sf-dc-stance"></div>' +
          '<div class="sf-dc-thrust sf-dc-space-only"><div class="sf-dc-tbar"><i></i></div></div>' +
          '<div class="sf-dc-status"></div>' +
        '</div>' +
      '</div>' +

      '<div class="sf-dc-br sf-dc-plate">' +
        '<div class="sf-dc-wpn">' +
          '<div class="sf-dc-wpn-ico"></div>' +
          '<div class="sf-dc-wpn-txt"><div class="sf-dc-wpn-name">PULSE RIFLE</div><div class="sf-dc-slots"></div></div>' +
          '<div class="sf-dc-ammo"><b>30</b><span>/ 120</span></div>' +
        '</div>' +
        '<div class="sf-dc-res"><div class="sf-dc-res-head"><span class="sf-dc-res-lbl">HEAT</span><b class="sf-dc-res-val">0%</b></div><div class="sf-dc-resbar"><i></i></div></div>' +
        '<div class="sf-dc-c4">' +
          '<span class="sf-dc-lbl">C4</span>' +
          '<div class="sf-dc-c4-charges"></div>' +
          '<div style="display:flex;flex-direction:column;align-items:flex-end;gap:3px">' +
            '<div class="sf-dc-det"><span class="sf-dc-led"></span><span class="sf-dc-k">G</span><span class="sf-dc-det-t">NO CHARGES PLANTED</span></div>' +
            '<div class="sf-dc-blast" hidden><i></i><span>IN BLAST RADIUS</span></div>' +
          '</div>' +
        '</div>' +
        '<div class="sf-dc-abil"></div>' +
      '</div>' +
      '<div class="sf-dc-sr" aria-live="polite"></div>';
  }

  function q(sel) { return root.querySelector(sel); }
  function cache() {
    ['compass-track', 'bearing', 'domain-tag', 'objective', 'obj-label', 'obj-time', 'badge', 'name', 'race-name', 'unit-tag', 'evo', 'stance', 'status',
     'wpn-ico', 'wpn-name', 'slots', 'ammo', 'res', 'res-lbl', 'res-val', 'c4-charges', 'det', 'det-t', 'blast', 'abil', 'hit', 'killtxt', 'dmgdirs', 'hitflash',
     'lead', 'leadline', 'leadtag', 'boom', 'lock', 'locktxt', 'spd', 'alt', 'tgt', 'prompt', 'prompt-t', 'chase', 'sr', 'center'
    ].forEach(function (k) { el[k] = q('.sf-dc-' + k); });
    el.healthRow = q('.sf-dc-health'); el.shieldRow = q('.sf-dc-shield');
    el.healthSegs = q('.sf-dc-health .sf-dc-segs'); el.shieldSegs = q('.sf-dc-shield .sf-dc-segs');
    el.healthVal = q('.sf-dc-health .sf-dc-val'); el.shieldVal = q('.sf-dc-shield .sf-dc-val');
    el.hpLbl = q('.sf-dc-hp-lbl');
    el.resFill = q('.sf-dc-resbar i'); el.tbar = q('.sf-dc-tbar i');
    el.hzRoll = q('.sf-dc-hz-roll'); el.hzPitch = q('.sf-dc-hz-pitch'); el.rollPtr = q('.sf-dc-roll-ptr');
    el.burn = q('.sf-dc-burn'); el.burnVal = q('.sf-dc-burn-val');
    el.views = root.querySelectorAll('.sf-dc-view');
  }

  /* ---------------- compass ---------------- */
  var PX_PER_DEG = 4.2;
  function buildCompass() {
    var t = el['compass-track'], html = '', cards = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    // draw three copies so wrap-around is seamless
    for (var rep = -1; rep <= 1; rep++) {
      for (var d = 0; d < 360; d += 5) {
        var x = (d + rep * 360) * PX_PER_DEG, major = d % 15 === 0, card = cards[d] != null;
        html += '<div class="sf-dc-tick' + (major ? ' major' : '') + (card ? ' card' : '') + '" style="left:' + x + 'px"><i></i>' +
          (major ? '<b>' + (card ? cards[d] : d) + '</b>' : '') + '</div>';
      }
    }
    t.innerHTML = html;
    t._marks = [];
  }
  function renderCompass(heading, marks) {
    var strip = el['compass-track'].parentNode, w = strip.clientWidth || 480;
    var h = ((heading % 360) + 360) % 360;
    var track = el['compass-track'];
    track.style.transform = 'translateX(' + (w / 2 - h * PX_PER_DEG) + 'px)';
    el.bearing.textContent = ('00' + Math.round(h) % 360).slice(-3);
    // objective markers
    var old = track.querySelectorAll('.sf-dc-objmark'); for (var i = 0; i < old.length; i++) old[i].remove();
    (marks || []).forEach(function (m) {
      var md = ((m.bearing % 360) + 360) % 360, diff = ((md - h + 540) % 360) - 180;
      if (Math.abs(diff) > (w / 2) / PX_PER_DEG) return;
      var d = document.createElement('div'); d.className = 'sf-dc-objmark' + (m.hostile ? ' hostile' : '');
      d.style.left = (md * PX_PER_DEG) + 'px'; d.innerHTML = '<i></i>'; track.appendChild(d);
    });
  }

  /* ---------------- helpers ---------------- */
  function segs(container, n) {
    if (container.children.length === n) return;
    var h = ''; for (var i = 0; i < n; i++) h += '<i></i>'; container.innerHTML = h;
  }
  function fillSegs(container, frac) {
    var n = container.children.length, on = Math.round(Math.max(0, Math.min(1, frac)) * n);
    if (frac > 0 && on === 0) on = 1;
    for (var i = 0; i < n; i++) container.children[i].classList.toggle('on', i < on);
  }
  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }
  function fmtTime(s) {
    if (typeof s === 'string') return s;
    s = Math.max(0, Math.floor(num(s, 0)));
    return ('0' + Math.floor(s / 60)).slice(-2) + ':' + ('0' + (s % 60)).slice(-2);
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function restart(node, cls) { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); }

  var DEFAULTS = {
    unitName: null, unitTag: '', heading: 0, compassMarks: [],
    health: 100, healthMax: 100, shield: 50, shieldMax: 50,
    stance: 'stand', thrust: 1,
    statuses: [], evolution: null,
    weapon: null, slots: null, activeSlot: 0, ammo: 30, ammoReserve: 120, ammoLabel: null,
    resource: null, resourceLabel: null, overheat: false,
    c4: null, abilities: [],
    objective: null, prompt: null,
    speed: 0, altitude: null, targetRange: null,
    pitch: 0, roll: 0, lead: null, lock: null, afterburner: 1, afterburnerActive: false,
    spread: 0, suppression: 0
  };

  var ROLE_DEFAULT_NAME = { rifle: 'RIFLEMAN', rocket: 'ROCKET TROOPER', tank: 'HEAVY TANK', demolition: 'DEMOLITIONIST', hero: 'HERO COMMANDER', starfighter: 'STARFIGHTER' };
  var ROLE_DEFAULT_WPN = { rifle: 'PULSE RIFLE', rocket: 'SEEKER LAUNCHER', tank: 'MASS DRIVER CANNON', demolition: 'BREACH CARBINE', hero: 'SIGNATURE WEAPON', starfighter: 'TWIN PLASMA CANNONS' };

  function render() {
    if (!root) return;
    var s = state, space = cfg.domain === 'space';

    // identity
    el.badge.innerHTML = iconFor(space && cfg.role === 'starfighter' ? 'starfighter' : cfg.role, 'rifle');
    el.name.textContent = s.unitName || ROLE_DEFAULT_NAME[cfg.role];
    el['race-name'].textContent = RACE_LABEL[cfg.race];
    el['unit-tag'].textContent = s.unitTag ? '· ' + s.unitTag : '';
    if (s.evolution) { el.evo.hidden = false; el.evo.innerHTML = ICON.evo.replace('<svg', '<svg style="width:12px;height:12px"') + '<span>' + esc(typeof s.evolution === 'string' ? s.evolution : 'EVO ' + s.evolution) + '</span>'; }
    else el.evo.hidden = true;

    // vitals
    var hpF = num(s.health, 0) / Math.max(1, num(s.healthMax, 100)), shF = num(s.shield, 0) / Math.max(1, num(s.shieldMax, 1));
    segs(el.healthSegs, 10); segs(el.shieldSegs, 10);
    fillSegs(el.healthSegs, hpF); fillSegs(el.shieldSegs, shF);
    el.healthVal.innerHTML = Math.ceil(num(s.health, 0)) + ' <small>/ ' + Math.ceil(num(s.healthMax, 100)) + '</small>';
    el.shieldVal.innerHTML = Math.ceil(num(s.shield, 0)) + ' <small>/ ' + Math.ceil(num(s.shieldMax, 0)) + '</small>';
    el.shieldRow.hidden = !(num(s.shieldMax, 0) > 0);
    el.hpLbl.textContent = space ? 'HULL' : 'HEALTH';
    var low = hpF <= 0.25; el.healthRow.classList.toggle('low', low); root.classList.toggle('sf-dc-lowhp', low && hpF > 0);

    // stance / thruster
    var st = String(s.stance || 'stand').toLowerCase();
    if (space) {
      el.stance.innerHTML = ICON.thruster + '<span>THRUST ' + Math.round(num(s.thrust, 1) * 100) + '%</span>';
      el.tbar.style.width = (Math.max(0, Math.min(1, num(s.thrust, 1))) * 100) + '%';
    } else {
      el.stance.innerHTML = iconFor(st, 'stand') + '<span>' + esc(st.toUpperCase()) + '</span>';
    }

    // status icons
    el.status.innerHTML = (s.statuses || []).map(function (x) {
      var o = typeof x === 'string' ? { id: x, label: x } : x;
      var kind = o.kind || (/evo|mut/i.test(o.id) ? 'evo' : /buff|regen|boost/i.test(o.id) ? 'buff' : 'dmg');
      return '<span class="sf-dc-st ' + esc(kind) + '" title="' + esc(o.label || o.id) + '">' + iconFor(o.icon || o.id, kind === 'evo' ? 'evo' : 'hull') + '<span>' + esc(o.label || o.id).toUpperCase() + '</span></span>';
    }).join('');

    // weapon
    el['wpn-ico'].innerHTML = iconFor(s.weaponIcon || (space ? 'starfighter' : cfg.role), 'rifle');
    el['wpn-name'].textContent = s.weapon || (space && cfg.role === 'starfighter' ? ROLE_DEFAULT_WPN.starfighter : ROLE_DEFAULT_WPN[cfg.role]);
    var slots = s.slots || [];
    el.slots.innerHTML = slots.map(function (sl, i) { return '<span class="sf-dc-slot' + (i === (s.activeSlot || 0) ? ' on' : '') + '">' + (i + 1) + ' · ' + esc(sl) + '</span>'; }).join('');
    el.slots.hidden = !slots.length;
    var ammoEl = el.ammo;
    if (s.ammoLabel) ammoEl.innerHTML = '<b>' + esc(s.ammoLabel) + '</b>';
    else ammoEl.innerHTML = '<b>' + esc(num(s.ammo, 0)) + '</b>' + (s.ammoReserve != null ? '<span>/ ' + esc(s.ammoReserve) + '</span>' : '');
    ammoEl.classList.toggle('low', typeof s.ammo === 'number' && s.ammoMax ? s.ammo / s.ammoMax <= 0.25 : (typeof s.ammo === 'number' && s.ammo <= 5));

    // resource bar: heat (ground energy weapons), capacitor (space), ammo-fed otherwise
    var res = s.resource;
    var resRow = el.res;
    if (res == null) { resRow.hidden = true; }
    else {
      resRow.hidden = false;
      var label = s.resourceLabel || (space ? 'CAPACITOR' : 'HEAT');
      var isHeat = /heat/i.test(label);
      var v = Math.max(0, Math.min(1, num(res, 0)));
      el['res-lbl'].textContent = label;
      el['res-val'].textContent = s.overheat ? 'OVERHEAT' : Math.round(v * 100) + '%';
      // heat fills up as bad; capacitor drains
      el.resFill.style.width = (v * 100) + '%';
      resRow.classList.toggle('hot', isHeat && v >= 0.75);
      resRow.classList.toggle('overheat', !!s.overheat);
    }

    // C4
    if (cfg.role === 'demolition') {
      var c4 = s.c4 || { charges: 0, max: 4, planted: 0 };
      var max = num(c4.max, 4), h = '';
      for (var i = 0; i < max; i++) h += '<i class="' + (i < num(c4.charges, 0) ? 'on' : '') + '"></i>';
      el['c4-charges'].innerHTML = h;
      var planted = num(c4.planted, 0), ready = planted > 0 && c4.ready !== false;
      el.det.classList.toggle('ready', ready);
      el['det-t'].textContent = planted > 0 ? 'DETONATE • ' + planted + ' PLANTED' : 'NO CHARGES PLANTED';
      el.blast.hidden = !c4.blastWarning;
    }

    // abilities
    el.abil.innerHTML = (s.abilities || []).slice(0, 4).map(function (a) {
      var cd = Math.max(0, Math.min(1, num(a.cooldown, 0)));
      return '<div class="sf-dc-ab' + (cd > 0 ? ' cooling' : '') + '" title="' + esc(a.name || '') + '">' +
        '<span class="sf-dc-ab-key">' + esc(a.key || '') + '</span>' + iconFor(a.icon, 'dash') +
        '<span class="sf-dc-ab-name">' + esc((a.name || '').toUpperCase()) + '</span>' +
        (cd > 0 ? '<span class="sf-dc-cd" style="height:' + (cd * 100) + '%"></span><span class="sf-dc-cd-t">' + (a.remaining != null ? esc(Math.ceil(a.remaining)) : '') + '</span>' : '') +
        '</div>';
    }).join('');
    el.abil.hidden = !(s.abilities || []).length;

    // top
    el['domain-tag'].textContent = space ? 'ORBIT' : 'GROUND';
    for (var k = 0; k < el.views.length; k++) el.views[k].classList.toggle('on', el.views[k].getAttribute('data-m') === cfg.mode);
    renderCompass(num(s.heading, 0), s.compassMarks);

    var ob = s.objective;
    if (ob && ob.active !== false) {
      el.objective.hidden = false;
      el['obj-label'].textContent = String(ob.label || 'EXTRACTION').toUpperCase();
      el['obj-time'].textContent = fmtTime(ob.time);
      var secs = typeof ob.time === 'number' ? ob.time : null;
      el.objective.classList.toggle('urgent', !!ob.urgent || (secs != null && secs <= 10));
    } else el.objective.hidden = true;

    // prompt
    if (s.prompt) { el.prompt.hidden = false; el.prompt.querySelector('.sf-dc-k').textContent = s.prompt.key || 'F'; el['prompt-t'].textContent = String(s.prompt.text || '').toUpperCase(); }
    else el.prompt.hidden = true;
    el.chase.textContent = space ? 'CHASE CAM' : '3RD PERSON';

    root.style.setProperty('--supp', Math.max(0, Math.min(1, num(s.suppression, 0))).toFixed(3));

    // reticle spread
    root.style.setProperty('--spread', Math.max(0, num(s.spread, 0)) + 'px');

    // space
    if (space) {
      el.spd.textContent = Math.round(num(s.speed, 0));
      el.alt.textContent = s.altitude != null ? Math.round(s.altitude) : '—';
      el.tgt.textContent = s.targetRange != null ? Math.round(s.targetRange) + 'm' : '—';
      var roll = num(s.roll, 0), pitch = Math.max(-40, Math.min(40, num(s.pitch, 0)));
      el.hzRoll.setAttribute('transform', 'rotate(' + (-roll).toFixed(2) + ')');
      el.hzPitch.setAttribute('transform', 'translate(0 ' + (pitch * 4.2).toFixed(2) + ')');
      var ab = Math.max(0, Math.min(1, num(s.afterburner, 1)));
      el.burnVal.setAttribute('stroke-dasharray', (ab * 100).toFixed(1) + ' 100');
      el.burn.classList.toggle('active', !!s.afterburnerActive);
      var ld = s.lead, line = el.leadline.querySelector('line');
      if (ld && ld.visible !== false) {
        var lx = num(ld.x, 0), ly = num(ld.y, 0), len = Math.sqrt(lx * lx + ly * ly) || 1;
        el.lead.classList.add('on');
        el.lead.classList.toggle('locked', !!ld.locked);
        el.lead.style.left = lx + 'px'; el.lead.style.top = ly + 'px';
        // dashed lead line from boresight edge to pip edge
        var k0 = Math.min(1, 26 / len), k1 = Math.max(k0, (len - 12) / len);
        line.setAttribute('x1', (lx * k0).toFixed(1)); line.setAttribute('y1', (ly * k0).toFixed(1));
        line.setAttribute('x2', (lx * k1).toFixed(1)); line.setAttribute('y2', (ly * k1).toFixed(1));
        el.leadline.style.opacity = len > 44 ? '1' : '0';
        if (ld.name || ld.distance != null) {
          el.leadtag.hidden = false;
          el.leadtag.textContent = (ld.name ? String(ld.name).toUpperCase() : '') + (ld.distance != null ? (ld.name ? ' · ' : '') + Math.round(ld.distance) + 'm' : '');
          el.leadtag.style.left = lx + 'px'; el.leadtag.style.top = (ly + 16) + 'px';
        } else el.leadtag.hidden = true;
      } else { el.lead.classList.remove('on', 'locked'); el.leadline.style.opacity = '0'; el.leadtag.hidden = true; }
      if (s.lock && s.lock.state && s.lock.state !== 'none') {
        var lp = Math.max(0, Math.min(1, num(s.lock.progress, s.lock.state === 'locked' ? 1 : 0)));
        el.lock.classList.add('on');
        el.lock.querySelector('.sf-dc-s-prog').style.strokeDasharray = (lp * 100).toFixed(1) + ' 100';
        var locked = s.lock.state === 'locked';
        el.lock.classList.toggle('locked', locked);
        el.locktxt.hidden = false; el.locktxt.classList.toggle('locked', locked);
        el.locktxt.textContent = locked ? '◆ MISSILE LOCK ◆' : 'LOCKING ' + Math.round(lp * 100) + '%';
      } else { el.lock.classList.remove('on', 'locked'); el.locktxt.hidden = true; }
    }
  }

  function applyCfg() {
    if (!root) return;
    root.setAttribute('data-mode', cfg.mode); root.setAttribute('data-domain', cfg.domain);
    root.setAttribute('data-race', cfg.race); root.setAttribute('data-role', cfg.role);
  }


  /* ---------------- shared event contract (see /workspace/motion/PROJECT_PLAN_V2.md §3) ---------------- */
  var bound = [], listening = false, bloom = 0, alertTimer = 0, armedTimer = 0, ads = false, moveAmt = 0;
  function normRace(r) {
    r = String(r || '').toLowerCase().replace(/[\s_-]/g, '');
    if (r === 'blueavian' || r === 'avian' || r === 'blue') return 'avian';
    return RACES[r] ? r : null;
  }
  function roleFromUnit(u) {
    u = String(u || '').toLowerCase();
    if (/demo|sapper|breach|explos/.test(u)) return 'demolition';
    if (/rocket|launcher|flak|anti/.test(u)) return 'rocket';
    if (/tank|crawler|siege|armou?r|vehicle/.test(u)) return 'tank';
    if (/hero|commander/.test(u)) return 'hero';
    if (/fighter|ship|talon|interceptor|bomber|craft/.test(u)) return 'starfighter';
    return null;
  }
  function pct01(v) { return v > 1 ? v / 100 : v; } // accept 0..1 or 0..100
  function updateSpread() {
    var base = ads ? 1 : 4;
    api.updateState({ spread: Math.min(22, base + moveAmt * 7 + bloom) });
  }
  function applyVitals(d) {
    var o = {};
    if (d.hp != null) o.health = d.hp;
    if (d.maxHp != null) o.healthMax = d.maxHp;
    if (d.shield != null) o.shield = d.shield;
    if (d.maxShield != null) o.shieldMax = d.maxShield;
    if (d.hull != null && d.hp == null) o.health = d.hull;
    api.updateState(o);
  }
  var HANDLERS = {
    'sf:direct-enter': function (d) {
      var o = {};
      if (d.race && normRace(d.race)) api.setRace(normRace(d.race));
      if (d.mode && DOMAINS[d.mode]) api.setDomain(d.mode);
      if (d.view && MODES[d.view]) api.setMode(d.view);
      var role = d.role && ROLES[d.role] ? d.role : roleFromUnit(d.unit);
      if (!role && d.mode === 'space') role = 'starfighter';
      if (role) api.setRole(role);
      if (d.unit) o.unitName = d.unit;
      if (d.rank) o.unitTag = d.rank;
      if (d.weapon) {
        if (d.weapon.name) o.weapon = d.weapon.name;
        if (d.weapon.mag != null) o.ammo = d.weapon.mag;
        if (d.weapon.magSize != null) o.ammoMax = d.weapon.magSize;
        if (d.weapon.reserve != null) o.ammoReserve = d.weapon.reserve;
      }
      api.updateState(o); applyVitals(d);
      bloom = 0; ads = false; moveAmt = 0;
      root.style.display = '';
      root.classList.remove('sf-dc-exit'); restart(root, 'sf-dc-enter');
    },
    'sf:direct-exit': function () { root.classList.remove('sf-dc-enter'); root.classList.add('sf-dc-exit'); root.style.display = 'none'; },
    'sf:direct-view': function (d) { if (d.view) api.setMode(d.view); },
    'sf:direct-mode': function (d) {
      if (d.mode && MODES[d.mode] && !DOMAINS[d.mode]) api.setMode(d.mode); // tolerate view passed as mode
      else if (d.mode) api.setDomain(d.mode);
      if (d.view) api.setMode(d.view);
    },
    'sf:weapon-fire': function (d) {
      bloom = Math.min(16, bloom + (d && d.ammo === false ? 1 : 3));
      updateSpread();
      clearTimeout(HANDLERS._bt);
      (function decay() { HANDLERS._bt = setTimeout(function () { bloom *= 0.72; if (bloom < 0.3) bloom = 0; updateSpread(); if (bloom > 0) decay(); }, 60); })();
      if (d && typeof d.mag === 'number') api.updateState({ ammo: d.mag });
    },
    'sf:weapon-state': function (d) {
      var o = {};
      if (d.name) o.weapon = d.name;
      if (d.mag != null) o.ammo = d.mag;
      if (d.magSize != null) o.ammoMax = d.magSize;
      if (d.reserve != null) o.ammoReserve = d.reserve;
      if (d.heat != null) { o.resource = pct01(d.heat); o.resourceLabel = 'HEAT'; o.overheat = pct01(d.heat) >= 0.999; }
      if (d.reloading != null) o.reloading = !!d.reloading;
      api.updateState(o);
      if (d.reloading) el.ammo.classList.add('reloading'); else if (d.reloading === false) el.ammo.classList.remove('reloading');
    },
    'sf:weapon-reload': function () { el.ammo.classList.add('reloading'); setTimeout(function () { if (root) el.ammo.classList.remove('reloading'); }, 1400); },
    'sf:aim-state': function (d) {
      if (d.ads != null) { ads = !!d.ads; root.classList.toggle('sf-dc-ads', ads); }
      if (d.move != null) moveAmt = Math.max(0, Math.min(1, num(d.move, 0)));
      else if (d.moving != null) moveAmt = d.moving ? 0.6 : 0;
      if (d.stance) api.updateState({ stance: d.stance });
      updateSpread();
    },
    'sf:hit-confirm': function (d) {
      var kind = d.kind || (d.kill ? 'kill' : d.crit ? 'crit' : 'hit');
      api.triggerHit(kind === 'kill', kind);
      if (kind === 'kill' && (d.victim || d.xp != null)) {
        el.killtxt.textContent = 'ELIMINATED' + (d.victim ? ' · ' + String(d.victim).toUpperCase() : '') + (d.xp != null ? ' +' + d.xp + ' XP' : '');
      } else if (kind === 'kill') el.killtxt.textContent = 'ELIMINATED';
    },
    'sf:damage-taken': function (d) {
      api.triggerDamageDirection(num(d.angle, 0));
      applyVitals(d);
    },
    'sf:suppression': function (d) {
      var v = d.level != null ? pct01(d.level) : Math.min(1, num(state.suppression, 0) + (d.amount != null ? pct01(d.amount) : 0.35));
      api.updateState({ suppression: v });
      clearTimeout(HANDLERS._st);
      (function dec() { HANDLERS._st = setTimeout(function () { var n = Math.max(0, num(state.suppression, 0) - 0.06); api.updateState({ suppression: n }); if (n > 0) dec(); }, 90); })();
    },
    'sf:health-changed': function (d) { applyVitals(d); },
    'sf:gadget-state': function (d) {
      if (d.id === 'c4') {
        var c4 = Object.assign({ charges: 0, max: 4, planted: 0 }, state.c4 || {});
        if (d.count != null) c4.charges = d.count;
        if (d.max != null) c4.max = d.max;
        if (d.planted != null) c4.planted = d.planted;
        api.setRole('demolition');
        api.updateState({ c4: c4 });
      }
      if (d.cooldown != null || d.id) {
        var abs = (state.abilities || []).slice();
        var idx = -1; for (var i = 0; i < abs.length; i++) if (String(abs[i].id || abs[i].name || '').toLowerCase() === String(d.id).toLowerCase()) idx = i;
        if (idx >= 0) { abs[idx] = Object.assign({}, abs[idx], { cooldown: d.cooldown != null ? pct01(d.cooldown) : abs[idx].cooldown }); if (d.count != null) abs[idx].count = d.count; api.updateState({ abilities: abs }); }
      }
    },
    'sf:charge-armed': function (d) {
      var c4 = Object.assign({ charges: 0, max: 4, planted: 0 }, state.c4 || {});
      c4.planted = d.planted != null ? d.planted : Math.max(1, num(c4.planted, 0) + 1);
      c4.ready = true;
      api.updateState({ c4: c4 });
      var secs = d.remaining != null ? d.remaining : d.seconds;
      if (secs != null) api.updateState({ prompt: { key: 'G', text: 'Charge armed · ' + Math.ceil(secs) + 's' + (d.target ? ' · ' + d.target : '') } });
    },
    'sf:blast-detonate': function () {
      var c4 = state.c4; if (c4) api.updateState({ c4: Object.assign({}, c4, { planted: 0, ready: false, blastWarning: false }) });
      if (state.prompt && /charge armed/i.test(state.prompt.text || '')) api.updateState({ prompt: null });
      restart(el.boom, 'flash');
    },
    'sf:base-alert': function (d) {
      var a = q('.sf-dc-alert'); if (!a) return;
      a.hidden = !d.text;
      a.className = 'sf-dc-alert ' + (d.kind || 'info');
      q('.sf-dc-alert-t').textContent = String(d.text || '').toUpperCase();
      restart(a, 'pop');
      clearTimeout(alertTimer);
      var hold = d.hold != null ? d.hold : 4500;
      if (hold > 0) alertTimer = setTimeout(function () { if (a) a.hidden = true; }, hold);
    },
    'sf:heading': function (d) { if (d.heading != null) api.updateState({ heading: d.heading }); },
    'sf:race-changed': function (d) { if (d.race && normRace(d.race)) api.setRace(normRace(d.race)); },
    'sf:ship-state': function (d) {
      var o = {};
      if (d.shield != null) { o.shield = pct01(d.shield) * (d.shield > 1 ? 1 : 100); if (d.shield <= 1) o.shieldMax = 100; }
      if (d.hull != null) { o.health = pct01(d.hull) * (d.hull > 1 ? 1 : 100); if (d.hull <= 1) o.healthMax = 100; }
      if (d.throttle != null) o.thrust = pct01(d.throttle);
      if (d.boost != null) { o.afterburnerActive = !!d.boost; if (d.boostCharge != null) o.afterburner = pct01(d.boostCharge); }
      if (d.speed != null) o.speed = d.speed;
      if (d.altitude != null) o.altitude = d.altitude;
      if (d.pitch != null) o.pitch = d.pitch;
      if (d.roll != null) o.roll = d.roll;
      if (d.capacitor != null) { o.resource = pct01(d.capacitor); o.resourceLabel = 'CAPACITOR'; }
      api.updateState(o);
    },
    'sf:target-lead': function (d) {
      var o = { lead: { x: num(d.x, 0), y: num(d.y, 0), visible: d.visible !== false && !d.offscreen, locked: !!d.locked, name: d.name, distance: d.distance } };
      if (d.distance != null) o.targetRange = d.distance;
      if (d.locked != null) o.lock = d.locked ? { state: 'locked', progress: 1 } : (d.lockProgress != null ? { state: 'locking', progress: d.lockProgress } : (state.lock && state.lock.state === 'locked' ? { state: 'none' } : state.lock));
      api.updateState(o);
    },
    'sf:camera-shake': function () { /* camera-only: handled by Motion Designer's camera-feel; HUD ignores */ }
  };
  /* ---------------- public API ---------------- */
  var api = {
    /**
     * mount(container, { events: true|false, race, domain, mode, role })
     * By default also listens to the shared window CustomEvent contract (sf:*) used by
     * Motion Designer's combat-hud / camera-feel kit. Pass { events:false } to opt out.
     */
    mount: function (container, opts) {
      opts = opts || {};
      container = container || document.body;
      if (root) api.unmount();
      host = container;
      root = document.createElement('div');
      root.id = 'sf-dc-hud';
      root.setAttribute('aria-hidden', 'false');
      root.innerHTML = markup();
      container.appendChild(root);
      cache(); buildCompass();
      state = Object.assign({}, DEFAULTS);
      bloom = 0;
      if (opts.race) api.setRace(opts.race);
      if (opts.domain) api.setDomain(opts.domain);
      if (opts.mode) api.setMode(opts.mode);
      if (opts.role) api.setRole(opts.role);
      applyCfg(); render();
      api.listenEvents(opts.events !== false);
      return root;
    },
    unmount: function () {
      api.listenEvents(false);
      clearTimeout(alertTimer); clearTimeout(armedTimer);
      if (root && root.parentNode) root.parentNode.removeChild(root);
      root = null; host = null; el = {}; dmgPool = [];
    },
    isMounted: function () { return !!root; },
    setMode: function (m) { if (MODES[m]) { cfg.mode = m; applyCfg(); render(); } return api; },
    setDomain: function (d) { if (DOMAINS[d]) { cfg.domain = d; applyCfg(); render(); } return api; },
    setRace: function (r) {
      r = normRace(r);
      if (RACES[r]) { cfg.race = r; applyCfg(); render(); }
      return api;
    },
    setRole: function (r) { if (ROLES[r]) { cfg.role = r; applyCfg(); render(); } return api; },
    getConfig: function () { return Object.assign({}, cfg); },
    /** Merge partial state and re-render. Pass {objective:null} to hide the timer pill. */
    updateState: function (obj) {
      if (!obj) return api;
      for (var k in obj) if (Object.prototype.hasOwnProperty.call(obj, k)) state[k] = obj[k];
      render();
      return api;
    },
    getState: function () { return Object.assign({}, state); },
    /** Hitmarker flash; isKill=true shows the red killmarker + ELIMINATED tag. */
    triggerHit: function (isKill, kind) {
      if (root && isKill && !/ELIMINATED/.test(el.killtxt.textContent)) el.killtxt.textContent = 'ELIMINATED';
      if (!root) return api;
      var h = el.hit;
      h.classList.toggle('kill', !!isKill);
      h.classList.toggle('crit', kind === 'crit');
      restart(h, 'flash');
      if (isKill) restart(el.killtxt, 'flash');
      return api;
    },
    /**
     * Directional incoming-fire arc. angleDeg: 0 = ahead/top of screen, 90 = right, 180 = behind, 270 = left.
     */
    triggerDamageDirection: function (angleDeg) {
      if (!root) return api;
      var node = dmgPool.find(function (n) { return !n._busy; });
      if (!node) {
        node = document.createElementNS(SVGNS, 'svg');
        node.setAttribute('class', 'sf-dc-dmgdir'); node.setAttribute('viewBox', '-170 -170 340 340');
        var p = document.createElementNS(SVGNS, 'path');
        // arc spanning ~40deg centered on top
        var r = 150, a0 = (-90 - 20) * Math.PI / 180, a1 = (-90 + 20) * Math.PI / 180;
        p.setAttribute('d', 'M' + (Math.cos(a0) * r).toFixed(1) + ' ' + (Math.sin(a0) * r).toFixed(1) + ' A' + r + ' ' + r + ' 0 0 1 ' + (Math.cos(a1) * r).toFixed(1) + ' ' + (Math.sin(a1) * r).toFixed(1));
        node.appendChild(p);
        el.dmgdirs.appendChild(node); dmgPool.push(node);
      }
      node.style.transform = 'rotate(' + num(angleDeg, 0) + 'deg)';
      node._busy = true;
      restart(node, 'show');
      clearTimeout(node._t); node._t = setTimeout(function () { node._busy = false; node.classList.remove('show'); }, 1150);
      restart(el.hitflash, 'flash');
      return api;
    },

    /* ---------------- shared window CustomEvent bridge (sf:*) ---------------- */
    listenEvents: function (on) {
      bound.forEach(function (b) { global.removeEventListener(b[0], b[1]); });
      bound = [];
      listening = false;
      if (!on) return api;
      Object.keys(HANDLERS).filter(function (n) { return n.indexOf('sf:') === 0; }).forEach(function (name) {
        var fn = function (e) { if (!root) return; try { HANDLERS[name]((e && e.detail) || {}); } catch (err) { if (global.console) console.warn('[StarfallDirectControlHUD] ' + name, err); } };
        global.addEventListener(name, fn); bound.push([name, fn]);
      });
      listening = true;
      return api;
    },
    isListening: function () { return listening; },
    events: null,
    /** Show the HUD without unmounting. */
    setVisible: function (v) { if (root) root.style.display = v ? '' : 'none'; return api; }
  };

  api.events = Object.keys(HANDLERS).filter(function (n) { return n.indexOf('sf:') === 0; });
  global.StarfallDirectControlHUD = api;
})(typeof window !== 'undefined' ? window : this);

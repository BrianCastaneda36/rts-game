/*!
 * SFSandboxOverlays — Starfall v47+ Living Faction Sandbox overlay kit (Motion Designer).
 * Zero dependencies. Event-driven via window CustomEvents (payload in event.detail).
 *
 * Canonical events follow Game Designer Bot's v47 spec (§6):
 *   sf:era-advance, sf:fringe-confirm-open, sf:fringe-hold-progress, sf:fringe-cancel, sf:fringe-lockin,
 *   sf:evolution-tier, sf:extraction-start, sf:extraction-tick, sf:extraction-success, sf:extraction-failed
 * Aliases from the overnight brief are also accepted:
 *   sf:era-up, sf:fringe-confirm, sf:unit-evolved, sf:extract-start, sf:extract-update, sf:extract-complete
 * Outbound (UI -> engine), same one-way CustomEvent style:
 *   sf:fringe-hold-start {nodeId}, sf:fringe-hold-progress {nodeId, progress}, sf:fringe-cancel {nodeId, reason},
 *   sf:fringe-commit-request {nodeId}  (fired when the 2.0 s hold completes; engine validates then emits sf:fringe-lockin)
 *   sf:extract-summary-close {beaconId}
 */
(function (root) {
  'use strict';
  var HOLD_MS = 2000;           // spec: hold 2.0 s
  var LOCKIN_MS = 3200;         // spec: lock-in sequence ~3.2 s
  var EXTRACT_DEFAULT = 30;     // spec: 30 s extraction countdown

  var RACE_NAMES = { avian: 'Blue Avian', blueavian: 'Blue Avian', reptilian: 'Reptilian', nordic: 'Nordic', mantis: 'Mantis' };
  function raceKey(r) { r = String(r || 'avian').toLowerCase(); return r === 'blueavian' ? 'avian' : r; }

  var ERA_DEFAULTS = {
    0: { name: 'Primal Age', unlocks: [['BLD', 'Bio-Farm'], ['SYS', 'Pillage'], ['SYS', 'Battlefield Salvage']] },
    1: { name: 'Bronze / Iron Age', unlocks: [['BLD', 'Trade Post'], ['BLD', 'Science Lab'], ['BLD', 'Detention Brig'], ['UNIT', 'Orb Glider'], ['SYS', 'Diplomacy']] },
    2: { name: 'Industrial Age', unlocks: [['BLD', 'Starport'], ['BLD', 'Shield Dome'], ['BLD', 'Black Market'], ['UNIT', 'Demolition'], ['UNIT', 'Raider'], ['SYS', 'Fringe Science']] },
    3: { name: 'Orbital / Galactic Age', unlocks: [['BLD', 'Galactic Wonder'], ['UNIT', 'Tank Mk III'], ['UNIT', 'Capital Ship'], ['SYS', 'Drop-Pods'], ['SYS', 'Evolution Tier 3']] }
  };
  var EVO_TIERS = {
    2: { name: 'Battle-Hardened', dna: 60 },
    3: { name: 'Apex Evolved', dna: 180 }
  };
  var EVO_TRAITS = {
    reptilian: { 2: ['+10% HP', 'Regen +0.3%/s', 'Dorsal Horn Ridge'], 3: ['+20% HP', '+15% Damage', 'Magma-Crack Scales'] },
    mantis: { 2: ['+8% Damage', '+8% Speed', 'Lengthened Scythes'], 3: ['+18% Damage', '+12% Speed', 'Cleave · 2 Targets'] },
    avian: { 2: ['+10% Range', '+5% Speed', 'Wing-Light Halo'], 3: ['+15% Range', '+10% HP', 'Reveals Stealth'] },
    nordic: { 2: ['+8% HP', '+8% Damage', 'Glowing Runes'], 3: ['+18% HP', '+15% Damage', 'Fear Pulse on Kill'] }
  };

  var IC = {
    bld: '<svg class="ic" viewBox="0 0 24 24"><path d="M3 21V9l5-3v3l5-3v3l5-3v15z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M7 13h2v3H7zm5 0h2v3h-2zm5 0h2v3h-2z" fill="currentColor"/></svg>',
    unit: '<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="6" r="3.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5 21c0-4.5 3-7.5 7-7.5s7 3 7 7.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
    sys: '<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.2 5.2l2.1 2.1M16.7 16.7l2.1 2.1M5.2 18.8l2.1-2.1M16.7 7.3l2.1-2.1" stroke="currentColor" stroke-width="1.8"/></svg>',
    emblem: '<svg viewBox="0 0 100 100"><path d="M50 4l40 23v46L50 96 10 73V27z" fill="none" stroke="var(--acc)" stroke-width="3"/><path d="M50 14l31 18v36L50 86 19 68V32z" fill="color-mix(in srgb,var(--acc) 12%,transparent)" stroke="var(--acc)" stroke-opacity=".45" stroke-width="1.5"/><path d="M50 26l17 30H33z" fill="var(--acc)"/><path d="M50 40l8 14h-16z" fill="#0a0f14"/><path d="M30 64h40" stroke="var(--acc)" stroke-width="3"/></svg>',
    fringe: '<svg viewBox="0 0 32 32"><path d="M16 3l11 6v13l-11 7-11-7V9z" fill="none" stroke="#c9a6ff" stroke-width="1.6"/><circle cx="16" cy="16" r="5" fill="none" stroke="#9dff3d" stroke-width="1.6"/><path d="M16 6v5M16 21v5M7 16h4M21 16h4" stroke="#9dff3d" stroke-width="1.4"/></svg>',
    wing: '<svg class="main" viewBox="0 0 72 72"><path d="M36 60C30 44 14 40 6 22c10 4 18 4 24 0-4 8-2 14 2 18C30 28 34 18 40 10c0 12 4 18 10 22 6-4 10-10 14-16-2 14-8 26-18 34-4 4-7 7-10 10z" fill="#9cc7e8" stroke="#e6f4ff" stroke-width="1.5"/></svg>',
    unit2: '<svg class="main" viewBox="0 0 72 72"><path d="M36 6l22 10v20c0 14-9 24-22 30C23 60 14 50 14 36V16z" fill="color-mix(in srgb,var(--acc) 35%,#0a0f14)" stroke="var(--acc)" stroke-width="2"/><circle cx="36" cy="28" r="8" fill="var(--acc)"/><path d="M22 54c2-9 7-13 14-13s12 4 14 13" fill="var(--acc)"/></svg>',
    dna: '<svg viewBox="0 0 32 32"><path d="M10 3c0 8 12 10 12 13s-12 5-12 13M22 3c0 8-12 10-12 13s12 5 12 13" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 8h8M11 12h10M11 20h10M12 24h8" stroke="currentColor" stroke-width="1.4"/></svg>',
    dropship: '<svg viewBox="0 0 32 32"><path d="M16 3l5 9 8 5-8 2-2 8h-6l-2-8-8-2 8-5z" fill="currentColor" opacity=".9"/><path d="M16 12v12" stroke="#0a0f14" stroke-width="1.4"/></svg>',
    warn: '<svg viewBox="0 0 16 16"><path d="M8 1.5l6.8 12H1.2z" fill="#ff4d4d"/><rect x="7.2" y="6" width="1.6" height="4" fill="#1a0508"/><rect x="7.2" y="10.8" width="1.6" height="1.5" fill="#1a0508"/></svg>',
    check: '<svg viewBox="0 0 48 48"><path d="M12 25l9 9 16-19" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    cross: '<svg viewBox="0 0 48 48"><path d="M14 14l20 20M34 14L14 34" stroke="#fff" stroke-width="5" stroke-linecap="round"/></svg>',
    core: '<svg viewBox="0 0 32 32"><path d="M16 3l11 7v12l-11 7-11-7V10z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 9l6 4v6l-6 4-6-4v-6z" fill="currentColor" opacity=".8"/></svg>',
    vip: '<svg viewBox="0 0 32 32"><path d="M6 12l5 4 5-8 5 8 5-4-2 12H8z" fill="currentColor"/><rect x="8" y="25" width="16" height="2.5" fill="currentColor"/></svg>',
    rifle: '<svg viewBox="0 0 32 32"><path d="M3 17h20l6-3v3h-3l-2 3h-5l-1 5h-4l1-5H9l-2 4H4l1-5H3z" fill="currentColor"/></svg>',
    crate: '<svg viewBox="0 0 32 32"><path d="M5 9l11-5 11 5v14l-11 5-11-5z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 9l11 5 11-5M16 14v14" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>'
  };
  function lootIcon(item) {
    var c = String((item && (item.category || item.type)) || item || '').toLowerCase();
    var n = String((item && item.name) || item || '').toLowerCase();
    if (/vip|hostage|princess|king|queen|hero/.test(c + n)) return IC.vip;
    if (/core|tech/.test(c + n)) return IC.core;
    if (/gun|rifle|weapon/.test(c + n)) return IC.rifle;
    return IC.crate;
  }
  /* Fringe nodes mirrored from starfall_v47_data_schema.json -> fringeScience.nodes.
     sf:fringe-confirm-open only carries {nodeId, race}, so the modal resolves its copy from here
     (override with opts.fringeNodes or window.SF_V47_FRINGE_NODES). */
  var FRINGE_NODES = {
    fringe_avian_severed_sky: { name: 'Severed Sky', race: 'BlueAvian', cost: [1200, 150], lost: ['Shield Regeneration', ['Orb Gliders lose shield regeneration forever', 'Orb Glider shield becomes one-time ablative plating']], gain: ['Sky Reavers', ['Orb Gliders gain a dive-bomb strike', '+35% damage, +15% speed']] },
    fringe_avian_blind_choir: { name: 'Blind Choir', race: 'BlueAvian', cost: [1200, 150], lost: ['+4 Sight Bonus', ['Lose the race +4 sight bonus forever']], gain: ['Choir of Echoes', ['Pulse every 20 s reveals all enemy units on the minimap for 4 s', '+10% range']] },
    fringe_avian_fallen_wings: { name: 'Fallen Wings', race: 'BlueAvian', cost: [2200, 350], lost: ['Flight', ['Orb Gliders can no longer fly', 'Orb Gliders become ground hover units', 'Lose air status permanently']], gain: ['Gravity Choir · Seraph Engine', ['Super-unit: Seraph Engine', 'Pins enemies in a 10-unit gravity well (speed −60%)', 'Pulls enemy aircraft to the ground']] },
    fringe_rept_cold_blood: { name: 'Cold Blood', race: 'Reptilian', cost: [1200, 150], lost: ['Unit Regeneration', ['Lose unit regeneration forever (1.5% HP/s perk)']], gain: ['Acid Brood', ['Attacks apply acid: 6 damage/s for 4 s', 'Melts building armour (−15%)']] },
    fringe_rept_true_face: { name: 'True Face', race: 'Reptilian', cost: [1200, 150], lost: ['Disguise & Ambush', ['Shapeshifters lose disguise and ambush forever']], gain: ['Trueform Tyrants', ['Shapeshifters become heavy brutes', '+80% HP, +40% damage, melee cleave']] },
    fringe_rept_molted_stone: { name: 'Molted Stone', race: 'Reptilian', cost: [2200, 350], lost: ['Building Regeneration', ['Lose building regeneration forever (0.5% HP/s)']], gain: ['World Serpent', ['Super-unit: World Serpent (1,200 HP)', 'Burrows and emerges under enemy bases']] },
    fringe_nordic_forsaken_plunder: { name: 'Forsaken Plunder', race: 'Nordic', cost: [1200, 150], lost: ['Raid Plunder', ['Lose the raid credit-stealing perk forever']], gain: ['Rune Cannon', ['New unit: Rune Cannon', 'Range 22, splash damage, +50% damage vs buildings']] },
    fringe_nordic_blood_oath: { name: 'Blood Oath', race: 'Nordic', cost: [1200, 150], lost: ['Infantry Vitality', ['Lose the +15% infantry HP bonus (Berserkers) forever']], gain: ['Oathsworn Einherjar', ['Berserkers gain 25% lifesteal', '+30% attack speed']] },
    fringe_nordic_burned_fleet: { name: 'Burned Fleet', race: 'Nordic', cost: [2200, 350], lost: ['Fleet & Trade', ['Cannot build Starfighters', 'Cannot build Trade Posts']], gain: ['Starfall Longship', ['Orbital bombardment call-in, radius 18', '150 s cooldown']] },
    fringe_mantis_culled_swarm: { name: 'Culled Swarm', race: 'Mantis', cost: [1200, 150], lost: ['Swarmling Brood', ['Swarmling production line closed forever']], gain: ['Praetorian Mantis', ['New unit: Praetorian Mantis', '2.2× Swarmling HP, ranged spine volley']] },
    fringe_mantis_silent_queen: { name: 'Silent Queen', race: 'Mantis', cost: [1200, 150], lost: ["Queen's Brood", ['Queen can no longer birth or heal the swarm']], gain: ['Psionic Queen', ['Mind Lance, range 14, chains to 3 targets', 'Hive damage aura +10%']] },
    fringe_mantis_stilled_hive: { name: 'Stilled Hive', race: 'Mantis', cost: [2200, 350], lost: ['Hive Tempo', ['Lose the 15% faster production perk forever']], gain: ['Chrysalis Titan', ['Super-unit: Chrysalis Titan (4,000 HP, limit 1)', 'Spawns Praetorians when damaged']] }
  };
  var EVO_ACCENT = {
    avian: { 2: '#6fb6ff', 3: '#eaf6ff' }, reptilian: { 2: '#ffb347', 3: '#ff6a1a' },
    nordic: { 2: '#9fd8ff', 3: '#ffe9a8' }, mantis: { 2: '#b6ff4a', 3: '#9dff3d' }
  };
  var UNIT_NAMES = { orb: 'Orb Glider', shifter: 'Shapeshifter', berserker: 'Berserker', swarmling: 'Swarmling', queen: 'Mantis Queen', rifle: 'Rifleman' };
  function fmtNum(n) { return typeof n === 'number' ? n.toLocaleString('en-US') : n; }
  function cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function fmtTime(s) { s = Math.max(0, Math.ceil(s)); var m = Math.floor(s / 60); var r = s % 60; return m + ':' + (r < 10 ? '0' : '') + r; }
  var emitDepth = 0;
  function emit(name, detail) { emitDepth++; try { root.dispatchEvent(new CustomEvent(name, { detail: detail || {} })); } finally { emitDepth--; } }
  function restart(node, cls) { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); }

  function SandboxOverlays(opts) {
    opts = opts || {};
    this.opts = opts;
    this.race = raceKey(opts.race || document.body.getAttribute('data-race') || 'avian');
    this.reduced = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.holdMs = opts.holdMs || HOLD_MS;
    this.fringeNodes = Object.assign({}, FRINGE_NODES, root.SF_V47_FRINGE_NODES || {}, opts.fringeNodes || {});
    this._build(opts.container || document.body);
    this.setRace(this.race);
    if (opts.listen !== false) this.listen();
  }

  SandboxOverlays.prototype._build = function (container) {
    var r = this.root = el('div', 'sf-sbx');
    if (this.reduced) r.classList.add('reduced');
    r.innerHTML =
      /* era */
      '<div class="sb-era" aria-live="polite"><div class="era-scrim"></div><div class="era-ribbon"></div><div class="era-sheen"></div><i class="era-line top"></i><i class="era-line bot"></i>' +
        '<div class="era-body">' +
          '<div class="era-side"><div class="era-emblem">' + IC.emblem + '</div><div class="lbl era-race"></div></div>' +
          '<div class="era-center"><div class="era-kicker">Era Advancement</div><h2 class="era-title"></h2><div class="era-legacy"></div><div class="era-unlocks"></div></div>' +
          '<div class="era-side"><div class="lbl">Era Progress</div><div class="era-pips"><i></i><i></i><i></i><i></i></div><div class="lbl era-step"></div></div>' +
        '</div></div>' +
      /* fringe modal */
      '<div class="sb-fringe" role="alertdialog" aria-modal="true" aria-labelledby="sbFrTitle"><div class="fr-scrim"></div>' +
        '<div class="fr-modal sf-plate"><div class="fr-inner">' +
          '<div class="fr-hazard"><span>Fringe Science — Irreversible</span><i></i></div>' +
          '<div class="fr-head"><div class="fr-sigil">' + IC.fringe + '</div><div><div class="fr-eyebrow">Permanent Sacrifice Protocol</div><h2 class="fr-title" id="sbFrTitle"></h2></div>' +
            '<div class="fr-race"><span class="fr-race-k">Faction</span><b class="fr-race-n"></b></div></div>' +
          '<div class="fr-cols">' +
            '<div class="fr-col lose"><h3><svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M5.5 5.5l5 5M10.5 5.5l-5 5" stroke="currentColor" stroke-width="1.8"/></svg>You Will Lose Forever</h3>' +
              '<div class="fr-icon lose-ic">' + IC.wing + '</div><span class="nm lose-nm"></span><ul class="lose-list"></ul></div>' +
            '<div class="fr-mid"><span>FOR</span></div>' +
            '<div class="fr-col gain"><h3><svg viewBox="0 0 16 16"><path d="M8 1.5l2 4.3 4.7.6-3.5 3.2.9 4.7L8 12l-4.1 2.3.9-4.7L1.3 6.4 6 5.8z" fill="currentColor"/></svg>You Will Gain</h3>' +
              '<div class="fr-icon gain-ic">' + IC.unit2 + '</div><span class="nm gain-nm"></span><ul class="gain-list"></ul></div>' +
          '</div>' +
          '<div class="fr-warn"><span class="fr-chev l"><i></i><i></i><i></i></span><span>This choice is permanent for the rest of this match. It cannot be undone.</span><span class="fr-chev r"><i></i><i></i><i></i></span></div>' +
          '<div class="fr-cost"></div>' +
          '<div class="fr-actions"><button type="button" class="fr-cancel">Cancel <span style="opacity:.55;font-size:.75em">ESC</span></button>' +
            '<button type="button" class="fr-hold"><span class="fill"></span><span class="lbl"><svg class="ring" viewBox="0 0 30 30"><circle class="trk" cx="15" cy="15" r="12"/><circle class="prg" cx="15" cy="15" r="12"/></svg>Hold to Sacrifice<span class="pct">0%</span><span class="key">HOLD 2.0s · ENTER</span></span></button></div>' +
          '<div class="fr-hint">A single click will not confirm · release early to abort</div>' +
        '</div></div></div>' +
      /* lock-in sequence */
      '<div class="sb-lock"><div class="lk-flash"></div>' +
        '<svg class="lk-fracture" viewBox="0 0 1366 768" preserveAspectRatio="none"><g stroke="rgba(220,200,255,.85)" stroke-width="1.4" fill="none">' +
          '<path d="M683 384L520 300 410 330 250 210 120 240"/><path d="M683 384L820 290 900 320 1100 190 1260 220"/><path d="M683 384L600 520 640 620 520 760"/><path d="M683 384L790 500 760 640 900 768"/>' +
          '<path d="M683 384L470 400 330 470 140 450"/><path d="M683 384L900 410 1040 380 1240 440"/><path d="M683 384L700 250 660 140 720 0"/><path d="M520 300l-30-80M900 320l60-50M600 520l-90 20M790 500l80 30"/>' +
        '</g><g stroke="rgba(157,255,61,.55)" stroke-width="1"><path d="M683 384L560 360M683 384L800 370M683 384L690 470" fill="none"/></g></svg>' +
        '<div class="lk-burn">' + IC.wing + '</div>' +
        '<div class="lk-assemble">' + IC.unit2 + '</div>' +
        '<div class="lk-banner"><div class="k">Forbidden Knowledge Unlocked</div><div class="t"></div></div></div>' +
      /* evolution */
      '<div class="sb-evo"><div class="ev-edge"></div>' +
        '<svg class="ev-veins" viewBox="0 0 1366 768" preserveAspectRatio="none"><g fill="none" stroke="var(--evo,var(--acc))" stroke-width="2" stroke-linecap="round" opacity=".9">' +
          '<path d="M0 120l90 30 40 70 80 20 30 60"/><path d="M0 600l110-40 50-70 70-10"/><path d="M1366 160l-100 20-50 60-70 30-20 70"/><path d="M1366 640l-120-30-40-60-90-20"/>' +
          '<path d="M90 150l30-50M130 220l50 10M110 560l-20 60M160 490l30-40M1266 180l-20-60M1216 240l-60-10M1246 610l30 50M1206 550l-40-30"/></g></svg>' +
        '<div class="ev-badge"><div class="ev-plate sf-plate"><div class="ev-dna" style="color:var(--evo,var(--acc))">' + IC.dna + '</div>' +
          '<div class="ev-txt"><div class="ev-k"><span>Unit Evolved</span><span class="tier"></span></div><div class="ev-name"></div><div class="ev-unit"></div><div class="ev-traits"></div></div>' +
          '<div class="ev-chev"></div></div></div></div>' +
      /* extraction HUD */
      '<div class="sb-ext sf-plate-wrap"><div class="ex-plate sf-plate"><div class="ex-top"><div class="ex-ico" style="color:var(--plate-acc,var(--acc))">' + IC.dropship + '</div>' +
          '<div><div class="ex-k">Extraction Beacon</div><div class="ex-title">Dropship Inbound</div></div><div class="ex-timer">0:30</div></div>' +
        '<div class="ex-bar"><i style="transform:scaleX(1)"></i></div>' +
        '<div class="ex-status"><span class="ex-loaded">Loot loaded <b>0/0</b></span><span class="ex-zone">Hold the zone</span></div>' +
        '<div class="ex-threat">' + IC.warn + '<span>Intercept Inbound</span></div>' +
        '<ul class="ex-manifest"></ul></div></div>' +
      '<div class="sb-extbl sf-plate"><div class="bl-ring"><svg viewBox="0 0 44 44"><circle class="trk" cx="22" cy="22" r="18"/><circle class="prg" cx="22" cy="22" r="18"/></svg><b>30</b></div>' +
        '<div><div class="bl-k">Dropship Extraction</div><div class="bl-t">Defend the Beacon</div></div></div>' +
      /* summary */
      '<div class="sb-sum"><div class="su-scrim"></div><div class="su-card sf-plate"><div class="su-rays"></div>' +
        '<div class="su-stamp">' + IC.check + '</div><div class="su-k">Extraction Complete</div><h2 class="su-title">Loot Secured</h2>' +
        '<div class="su-rule"></div><div class="su-sub"><span>Recovered Manifest</span><span class="su-count"></span></div><ul class="su-list"></ul>' +
        '<div class="su-stats"><div><b class="st-items">0</b><span>Assets</span></div><div><b class="st-vip">0</b><span>VIPs</span></div><div><b class="st-time">0:30</b><span>Held</span></div></div>' +
        '<div class="su-actions"><button type="button" class="su-close">Continue</button></div></div></div>';
    container.appendChild(r);
    var q = this.q = {};
    ['.sb-era', '.era-title', '.era-legacy', '.era-unlocks', '.era-race', '.era-pips', '.era-step', '.era-kicker',
     '.sb-fringe', '.fr-title', '.fr-race-n', '.lose-nm', '.lose-list', '.gain-nm', '.gain-list', '.fr-cost', '.fr-hold', '.fr-hold .pct', '.fr-cancel', '.lose-ic', '.gain-ic',
     '.sb-lock', '.lk-banner .t', '.sb-evo', '.ev-badge', '.ev-name', '.ev-unit', '.ev-traits', '.ev-chev', '.ev-k .tier',
     '.sb-ext', '.ex-timer', '.ex-bar i', '.ex-loaded b', '.ex-manifest', '.ex-title', '.ex-k', '.sb-extbl', '.bl-ring', '.bl-ring b', '.bl-t', '.bl-k',
     '.sb-sum', '.su-list', '.su-title', '.su-k', '.su-count', '.st-items', '.st-vip', '.st-time', '.su-stamp', '.su-close'
    ].forEach(function (s) { q[s] = r.querySelector(s); });

    var self = this;
    q['.fr-cancel'].addEventListener('click', function () { self.cancelFringe('cancel_button'); });
    var hold = q['.fr-hold'];
    hold.addEventListener('pointerdown', function (e) { e.preventDefault(); hold.setPointerCapture && hold.setPointerCapture(e.pointerId); self.startHold(); });
    hold.addEventListener('pointerup', function () { self.releaseHold(); });
    hold.addEventListener('pointercancel', function () { self.releaseHold(); });
    hold.addEventListener('pointerleave', function (e) { if (self.holding && e.buttons === 0) self.releaseHold(); });
    hold.addEventListener('click', function (e) { e.preventDefault(); /* click alone never confirms */ });
    q['.su-close'].addEventListener('click', function () { self.closeSummary(); });
    this._keys = function (e) { self._onKey(e); };
    this._keysUp = function (e) { if ((e.key === 'Enter' || e.key === ' ') && self.holding && self.keyHold) { self.keyHold = false; self.releaseHold(); } };
    root.addEventListener('keydown', this._keys, true); // capture: runs before the game's bubble-phase Esc -> pause handler
    root.addEventListener('keyup', this._keysUp);
    this.hold = { p: 0, raf: 0 };
    this.extract = null;
  };

  SandboxOverlays.prototype.setRace = function (race) {
    this.race = raceKey(race);
    this.root.setAttribute('data-race', this.race);
  };

  SandboxOverlays.prototype._onKey = function (e) {
    if (e.key === 'Escape') {
      if (this.q['.sb-fringe'].classList.contains('is-on') && !this.locking) {
        this.cancelFringe('escape'); e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
        return; // v47.1: Esc cancels the Fringe modal only; #sfPause must not open behind it
      }
      else if (this.q['.sb-sum'].classList.contains('is-on')) { this.closeSummary(); }
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && this.q['.sb-fringe'].classList.contains('is-on') && !this.locking) {
      if (document.activeElement === this.q['.fr-cancel'] && e.key === 'Enter') return;
      e.preventDefault();
      if (!e.repeat) { this.keyHold = true; this.startHold(); }
    }
  };

  /* ---------------- Era-Up ---------------- */
  SandboxOverlays.prototype.eraAdvance = function (d) {
    d = d || {};
    // Ages mode shows its own age banner, using the Ages era names.
    if (window.game && window.game.isAgesMode) return;
    if (d.isLocal === false) return; // spec: other players only get a ticker
    if (d.race) this.setRace(d.race);
    var era = d.era != null ? +d.era : 1;
    var def = ERA_DEFAULTS[era] || {};
    var name = d.eraName || def.name || ('Era ' + era);
    var box = this.q['.sb-era'];
    box.setAttribute('data-era', era);
    this.q['.era-title'].textContent = /age$/i.test(name) ? name : name + ' Age';
    this.q['.era-kicker'].textContent = d.kicker || 'Era Advancement';
    this.q['.era-legacy'].textContent = d.legacyName ? 'Formerly ' + d.legacyName : (d.sub || 'New generation of warfare unlocked');
    this.q['.era-race'].textContent = RACE_NAMES[this.race] || this.race;
    this.q['.era-step'].textContent = 'Era ' + (era + 1) + ' / 4';
    var pips = this.q['.era-pips'].children;
    for (var i = 0; i < pips.length; i++) { pips[i].className = i <= era ? 'on' : ''; if (i === era) pips[i].classList.add('cur'); }
    var unlocks = d.unlocks || def.unlocks || [];
    var html = '';
    unlocks.slice(0, 6).forEach(function (u, idx) {
      var kind = Array.isArray(u) ? u[0] : (u.kind || 'SYS'), label = Array.isArray(u) ? u[1] : (u.name || u);
      var k = String(kind).toUpperCase();
      html += '<div class="era-chip" style="--i:' + idx + '">' + (k.indexOf('BLD') === 0 ? IC.bld : k.indexOf('UNIT') === 0 ? IC.unit : IC.sys) +
        '<span class="k">' + esc(k.indexOf('BLD') === 0 ? 'Bldg' : k.indexOf('UNIT') === 0 ? 'Unit' : 'System') + '</span>' + esc(label) + '</div>';
    });
    this.q['.era-unlocks'].innerHTML = html;
    restart(box, 'is-on');
    clearTimeout(this._eraT);
    var self = this;
    this._eraT = setTimeout(function () { box.classList.remove('is-on'); }, d.duration || 5300);
  };

  /* ---------------- Fringe sacrifice ---------------- */
  SandboxOverlays.prototype.openFringe = function (d) {
    d = d || {};
    var node = (d.nodeId && this.fringeNodes[d.nodeId]) || null;
    if (!d.race && node) d = Object.assign({ race: node.race }, d);
    if (d.race) this.setRace(d.race);
    this.fringe = d;
    this.locking = false;
    clearTimeout(this._commitT);
    this.awaitingLockin = false;
    // accept UI-shaped copy (lost/gained) or schema-shaped arrays (sacrifices[{what,detail}], grants[{name}])
    var lost = d.lost || (d.sacrifices && d.sacrifices.length ? d.sacrifices.map(function (s) {
      return typeof s === 'string' ? s : { name: s.name, text: cap(s.what || s.text || s.name) + (s.detail ? ' — ' + s.detail : '') };
    }) : null) || (node ? node.lost[1] : []);
    var gained = d.gained || (d.grants && d.grants.length ? d.grants.map(function (g) {
      return typeof g === 'string' ? g : { name: g.name, text: g.text || g.name };
    }) : null) || (node ? node.gain[1] : []);
    var norm = function (x) { return typeof x === 'string' ? { text: x } : (x || {}); };
    lost = lost.map(norm); gained = gained.map(norm);
    var firstLost = d.sacrifices && d.sacrifices[0];
    if (!d.lostTitle && !node && firstLost && typeof firstLost === 'object' && firstLost.what) d = Object.assign({ lostTitle: cap(firstLost.what) }, d);
    this.q['.fr-title'].textContent = d.nodeName || d.name || (node && node.name) || 'Fringe Node';
    this.q['.fr-race-n'].textContent = RACE_NAMES[this.race] || this.race;
    this.q['.lose-nm'].textContent = d.lostTitle || (node && node.lost[0]) || (lost[0] && lost[0].name) || 'Sacrificed Trait';
    this.q['.gain-nm'].textContent = d.gainTitle || (node && node.gain[0]) || (gained[0] && gained[0].name) || 'Forbidden Reward';
    this.q['.lose-list'].innerHTML = lost.map(function (x) { return '<li>' + esc(x.text || x.name) + '</li>'; }).join('');
    this.q['.gain-list'].innerHTML = gained.map(function (x) { return '<li>' + esc(x.text || x.name) + '</li>'; }).join('');
    if (d.lostIcon) this.q['.lose-ic'].innerHTML = d.lostIcon;
    var cost = '';
    var cCost = d.cost && typeof d.cost === 'object' ? d.cost.credits : null, cOre = d.cost && typeof d.cost === 'object' ? d.cost.starfall_ore : null;
    var credits = d.costCredits != null ? d.costCredits : cCost != null ? cCost : node ? node.cost[0] : null;
    var ore = d.costOre != null ? d.costOre : cOre != null ? cOre : node ? node.cost[1] : null;
    if (credits != null) cost += '<span>Cost <b>' + esc(fmtNum(credits)) + ' Credits</b></span>';
    if (ore != null) cost += '<span class="ore">+ <b>' + esc(fmtNum(ore)) + ' Starfall Ore</b></span>';
    this.q['.fr-cost'].innerHTML = cost;
    this.q['.sb-fringe'].classList.remove('is-locking', 'is-holding', 'is-tense');
    this.q['.sb-fringe'].classList.add('is-on');
    this.setHold(0);
    var self = this;
    setTimeout(function () { self.q['.fr-cancel'].focus({ preventScroll: true }); }, 50);
  };
  SandboxOverlays.prototype.setHold = function (p) {
    p = Math.max(0, Math.min(1, p));
    this.hold.p = p;
    this.q['.fr-hold'].style.setProperty('--hold', p.toFixed(4));
    this.q['.fr-hold .pct'].textContent = Math.round(p * 100) + '%';
    this.q['.sb-fringe'].classList.toggle('is-tense', p > 0.8 && this.holding);
  };
  SandboxOverlays.prototype.startHold = function () {
    if (this.holding || this.locking || !this.q['.sb-fringe'].classList.contains('is-on')) return;
    this.holding = true;
    this.q['.sb-fringe'].classList.add('is-holding');
    this.q['.fr-hold'].classList.remove('snap');
    var self = this, start = performance.now() - this.hold.p * this.holdMs;
    var nodeId = this.fringe && this.fringe.nodeId;
    if (!this.opts.externalHold) emit('sf:fringe-hold-start', { nodeId: nodeId });
    var tick = function (now) {
      if (!self.holding) return;
      var p = (now - start) / self.holdMs;
      self.setHold(p);
      if (!self.opts.externalHold) emit('sf:fringe-hold-progress', { nodeId: nodeId, progress: Math.min(1, p) });
      if (p >= 1) { self.holding = false; self.completeHold(); return; }
      self.hold.raf = requestAnimationFrame(tick);
    };
    this.hold.raf = requestAnimationFrame(tick);
  };
  SandboxOverlays.prototype.releaseHold = function () {
    if (!this.holding) return;
    this.holding = false;
    cancelAnimationFrame(this.hold.raf);
    this.q['.sb-fringe'].classList.remove('is-holding', 'is-tense');
    var btn = this.q['.fr-hold'];
    btn.classList.add('snap');
    this.setHold(0);
    setTimeout(function () { btn.classList.remove('snap'); }, 240);
    emit('sf:fringe-cancel', { nodeId: this.fringe && this.fringe.nodeId, reason: 'released' });
  };
  SandboxOverlays.prototype.completeHold = function () {
    this.q['.sb-fringe'].classList.remove('is-holding', 'is-tense');
    // Engine validates and answers with sf:fringe-lockin. If no engine is attached (demo), play locally.
    emit('sf:fringe-commit-request', { nodeId: this.fringe && this.fringe.nodeId });
    if (this.opts.autoLockin !== false) { this.lockIn(this.fringe || {}); return; }
    // Engine validates and answers with sf:fringe-lockin; fall back locally if it never answers.
    this.awaitingLockin = true;
    var self = this;
    clearTimeout(this._commitT);
    this._commitT = setTimeout(function () { if (self.awaitingLockin && !self.locking) self.lockIn(self.fringe || {}); }, this.opts.lockinTimeoutMs || 1500);
  };
  SandboxOverlays.prototype.cancelFringe = function (reason) {
    if (this.locking) return;
    this.holding = false;
    cancelAnimationFrame(this.hold.raf);
    this.setHold(0);
    this.q['.sb-fringe'].classList.remove('is-on', 'is-holding', 'is-tense');
    emit('sf:fringe-cancel', { nodeId: this.fringe && this.fringe.nodeId, reason: reason || 'cancel' });
  };
  SandboxOverlays.prototype.lockIn = function (d) {
    d = d || {};
    if (d.race) this.setRace(d.race);
    this.locking = true;
    this.holding = false;
    this.awaitingLockin = false;
    clearTimeout(this._commitT);
    cancelAnimationFrame(this.hold.raf);
    var fr = this.q['.sb-fringe'];
    if (!fr.classList.contains('is-on')) fr.classList.add('is-on');
    fr.classList.add('is-locking');
    var nid = d.nodeId || (this.fringe && this.fringe.nodeId);
    var name = d.nodeName || d.name || (this.fringe && (this.fringe.nodeName || this.fringe.name)) || (nid && this.fringeNodes[nid] && this.fringeNodes[nid].name) ||
      this.q['.fr-title'].textContent || 'Fringe Node';
    this.q['.lk-banner .t'].textContent = name;
    var lk = this.q['.sb-lock'];
    var self = this;
    setTimeout(function () { restart(lk, 'is-on'); fr.classList.remove('is-on'); }, 260);
    clearTimeout(this._lockT);
    this._lockT = setTimeout(function () { lk.classList.remove('is-on'); fr.classList.remove('is-locking'); self.locking = false; self.setHold(0); }, LOCKIN_MS + 260);
  };

  /* ---------------- Evolution ---------------- */
  SandboxOverlays.prototype.evolve = function (d) {
    d = d || {};
    if (d.isLocal === false) return;
    if (d.race) this.setRace(d.race);
    var tier = +(d.toTier || d.tier || 2);
    var info = EVO_TIERS[tier] || { name: 'Tier ' + tier };
    var box = this.q['.sb-evo'];
    box.classList.toggle('tier3', tier >= 3);
    var acc = EVO_ACCENT[this.race] || {};
    var evoColor = d.color || acc[tier >= 3 ? 3 : 2];
    if (evoColor) box.style.setProperty('--evo', evoColor); else box.style.removeProperty('--evo');
    this.q['.ev-name'].textContent = d.tierName || info.name;
    this.q['.ev-k .tier'].textContent = 'Tier ' + tier + (info.dna ? ' · ' + (d.dna || info.dna) + ' DNA' : '');
    var typeName = d.unitType && (UNIT_NAMES[d.unitType] || cap(d.unitType));
    this.q['.ev-unit'].textContent = d.unitName ? d.unitName : typeName ? typeName + (d.unitId != null ? ' · #' + d.unitId : '') : (d.unitId != null ? 'Unit #' + d.unitId : 'Biological Unit');
    var traits = d.traits || (EVO_TRAITS[this.race] && EVO_TRAITS[this.race][tier]) || [];
    this.q['.ev-traits'].innerHTML = traits.map(function (t, i) { return '<span style="--i:' + i + '">' + esc(t) + '</span>'; }).join('');
    this.q['.ev-chev'].innerHTML = new Array(Math.max(1, tier - 1) + 1).join('<i></i>');
    restart(box, 'is-on');
    clearTimeout(this._evoT);
    this._evoT = setTimeout(function () { box.classList.remove('is-on'); }, d.duration || 4400);
  };

  /* ---------------- Extraction ---------------- */
  SandboxOverlays.prototype.extractStart = function (d) {
    d = d || {};
    if (d.race) this.setRace(d.race);
    var dur = d.duration || EXTRACT_DEFAULT;
    this.extract = { id: d.beaconId, duration: dur, remaining: d.remaining != null ? d.remaining : dur, loot: d.loot || [], hostile: !!d.hostile || /^(defender|enemy|hostile)$/i.test(String(d.view || '')), threat: !!d.threat, elapsed: 0 };
    var x = this.q['.sb-ext'], bl = this.q['.sb-extbl'];
    x.classList.toggle('hostile', this.extract.hostile); bl.classList.toggle('hostile', this.extract.hostile);
    x.classList.remove('threat', 'last5'); bl.classList.remove('threat');
    this.q['.ex-k'].textContent = this.extract.hostile ? 'Hostile Extraction' : 'Extraction Beacon';
    this.q['.ex-title'].textContent = this.extract.hostile ? 'Enemy Extraction' : 'Dropship Landed';
    this.q['.bl-k'].textContent = this.extract.hostile ? 'Enemy Dropship' : 'Dropship Extraction';
    this.renderManifest();
    x.classList.add('is-on'); bl.classList.add('is-on');
    this.q['.sb-sum'].classList.remove('is-on');
    this.renderExtract();
    if (this.extract.threat) this.setThreat(true);
  };
  SandboxOverlays.prototype.renderManifest = function () {
    var ex = this.extract; if (!ex) return;
    this.q['.ex-manifest'].innerHTML = ex.loot.map(function (it) {
      var o = typeof it === 'string' ? { name: it } : it;
      var st = o.state || (o.loaded ? 'loaded' : 'inbound');
      return '<li class="' + esc(st) + '"><span class="mi">' + lootIcon(o) + '</span><span>' + esc(o.name) + '</span><span class="st">' + esc(st === 'loaded' ? 'Loaded' : st === 'carried' ? 'Carried' : 'Pending') + '</span></li>';
    }).join('');
  };
  SandboxOverlays.prototype.extractUpdate = function (d) {
    d = d || {};
    if (!this.extract) this.extractStart(d);
    var ex = this.extract;
    if (d.remaining != null) ex.remaining = d.remaining;
    if (d.loot) { ex.loot = d.loot; this.renderManifest(); }
    if (d.loaded != null) {
      if (Array.isArray(d.loaded)) {
        ex.loaded = d.loaded.length;
        var ids = d.loaded.map(function (x) { return typeof x === 'object' ? (x.lootId != null ? x.lootId : x.id) : x; });
        ex.loot.forEach(function (it, i) {
          if (!it || typeof it !== 'object') return;
          var key = it.lootId != null ? it.lootId : it.id;
          if (ids.indexOf(key) >= 0 || ids.indexOf(it.name) >= 0 || (key == null && ids.indexOf(i) >= 0)) { it.loaded = true; it.state = 'loaded'; }
        });
        this.renderManifest();
      } else ex.loaded = +d.loaded;
    }
    if (d.threat != null || d.intercept != null) this.setThreat(!!(d.threat || d.intercept));
    this.renderExtract();
  };
  SandboxOverlays.prototype.setThreat = function (on) {
    if (this.extract) this.extract.threat = on;
    this.q['.sb-ext'].classList.toggle('threat', on);
    this.q['.sb-extbl'].classList.toggle('threat', on);
    this.q['.bl-t'].textContent = on ? 'Intercept Inbound' : (this.extract && this.extract.hostile ? 'Stop the Dropship' : 'Defend the Beacon');
  };
  SandboxOverlays.prototype.renderExtract = function () {
    var ex = this.extract; if (!ex) return;
    var frac = Math.max(0, Math.min(1, ex.remaining / ex.duration));
    this.q['.ex-timer'].textContent = fmtTime(ex.remaining);
    this.q['.ex-bar i'].style.transform = 'scaleX(' + frac.toFixed(3) + ')';
    this.q['.bl-ring b'].textContent = Math.max(0, Math.ceil(ex.remaining));
    this.q['.bl-ring'].style.setProperty('--prog', (1 - frac).toFixed(3));
    var loaded = ex.loaded != null ? ex.loaded : ex.loot.filter(function (i) { return i && (i.loaded || i.state === 'loaded'); }).length;
    this.q['.ex-loaded b'].textContent = loaded + '/' + ex.loot.length;
    this.q['.sb-ext'].classList.toggle('last5', ex.remaining <= 5 && ex.remaining > 0);
  };
  SandboxOverlays.prototype.extractComplete = function (d, failed) {
    d = d || {};
    var ex = this.extract || { duration: EXTRACT_DEFAULT, remaining: 0, loot: [] };
    var loot = d.loot || ex.loot || [];
    this.q['.sb-ext'].classList.remove('is-on');
    this.q['.sb-extbl'].classList.remove('is-on');
    var sum = this.q['.sb-sum'];
    sum.classList.toggle('failed', !!failed);
    this.q['.su-stamp'].innerHTML = failed ? IC.cross : IC.check;
    var reason = { carrier_killed: 'Carrier Killed', dropship_destroyed: 'Dropship Destroyed', expired: 'Beacon Expired' }[d.reason] || 'Intercepted';
    this.q['.su-k'].textContent = failed ? 'Extraction Failed · ' + reason : 'Extraction Complete';
    this.q['.su-title'].textContent = failed ? 'Loot Dropped' : 'Loot Secured';
    var vips = 0;
    this.q['.su-list'].innerHTML = loot.map(function (it, i) {
      var o = typeof it === 'string' ? { name: it } : it;
      var vip = /vip|hostage|princess|king|queen|hero/i.test((o.category || '') + ' ' + (o.name || ''));
      if (vip) vips++;
      var cat = String(o.category || '').toLowerCase();
      var matchOnly = o.persist === false || o.persistent === false || vip || /credits/.test(cat + ' ' + (o.name || ''));
      var persist = matchOnly ? 'match' : 'keep';
      return '<li style="--i:' + i + '"><span class="li-ic">' + lootIcon(o) + '</span><div><div class="li-nm">' + esc(o.name) + '</div><div class="li-cat">' +
        esc(o.category || (vip ? 'Captured VIP' : 'Trophy Armory')) + (o.owner ? ' · from ' + esc(o.owner) : '') + '</div></div>' +
        '<span class="li-tag ' + persist + '">' + (failed ? 'Dropped on field' : persist === 'keep' ? 'Kept at match end' : vip ? 'Released at match end' : 'Match only') + '</span></li>';
    }).join('');
    this.q['.su-count'].textContent = loot.length + (loot.length === 1 ? ' Item' : ' Items');
    this.q['.st-items'].textContent = loot.length - vips;
    this.q['.st-vip'].textContent = vips;
    var held = d.held != null ? d.held : (ex.duration - ex.remaining);
    this.q['.st-time'].textContent = fmtTime(held);
    sum.classList.add('is-on');
    this.summaryId = d.beaconId;
  };
  SandboxOverlays.prototype.closeSummary = function () {
    this.q['.sb-sum'].classList.remove('is-on');
    emit('sf:extract-summary-close', { beaconId: this.summaryId });
  };

  /* ---------------- event wiring ---------------- */
  SandboxOverlays.prototype.listen = function () {
    var self = this, t = root;
    // Handlers receive (detail, eventName, isEcho) — isEcho is true when this module dispatched the event itself.
    var on = function (names, fn) {
      names.split(' ').forEach(function (n) {
        t.addEventListener(n, function (e) { fn(e.detail || {}, n, emitDepth > 0); });
      });
    };
    var fringeOpen = function () { return self.q['.sb-fringe'].classList.contains('is-on'); };
    on('sf:era-advance sf:era-up', function (d) { self.eraAdvance(d); });
    on('sf:fringe-confirm-open sf:fringe-confirm', function (d) { self.openFringe(d); });
    // Engine-driven hold (spec §6 #19): drive the radial fill from progress unless the player is holding our own button.
    on('sf:fringe-hold-progress', function (d, n, echo) {
      if (echo || d.progress == null || !fringeOpen() || self.locking) return;
      if (self.holding && !self.externalDriving) return;
      var p = +d.progress;
      self.externalDriving = p > 0 && p < 1;
      self.holding = self.externalDriving;
      self.q['.sb-fringe'].classList.toggle('is-holding', self.externalDriving);
      self.setHold(p);
      if (p >= 1 && self.opts.autoLockin === false && !self.awaitingLockin) { self.awaitingLockin = true; }
    });
    // Spec §6 #20: engine cancel / release -> snap back (release) — closing is decided by the engine's reason.
    on('sf:fringe-cancel', function (d, n, echo) {
      if (echo || self.locking) return;
      self.holding = false; self.externalDriving = false;
      cancelAnimationFrame(self.hold.raf);
      var btn = self.q['.fr-hold'];
      btn.classList.add('snap'); self.setHold(0);
      self.q['.sb-fringe'].classList.remove('is-holding', 'is-tense');
      setTimeout(function () { btn.classList.remove('snap'); }, 240);
      if (d.reason && d.reason !== 'released' && d.close !== false) self.q['.sb-fringe'].classList.remove('is-on');
      if (d.close === true) self.q['.sb-fringe'].classList.remove('is-on');
    });
    // Spec §6 #21: lock-in at the instant the 2.0 s hold completes.
    on('sf:fringe-lockin', function (d) {
      self.externalDriving = false;
      if (!self.locking) self.lockIn(d);
      else { var nm = d.nodeName || (d.nodeId && self.fringeNodes[d.nodeId] && self.fringeNodes[d.nodeId].name); if (nm) self.q['.lk-banner .t'].textContent = nm; }
    });
    on('sf:evolution-tier sf:unit-evolved', function (d) { self.evolve(d); });
    on('sf:extraction-start sf:extract-start', function (d) { self.extractStart(d); });
    on('sf:extraction-tick sf:extract-update', function (d) { self.extractUpdate(d); });
    on('sf:extraction-success sf:extract-complete', function (d) { self.extractComplete(d, false); });
    on('sf:extraction-failed', function (d) { self.extractComplete(d, true); });
    on('sf:race-changed', function (d) { self.setRace(d.race); });
  };

  root.SFSandboxOverlays = { mount: function (o) { return new SandboxOverlays(o); }, SandboxOverlays: SandboxOverlays, HOLD_MS: HOLD_MS };
})(window);

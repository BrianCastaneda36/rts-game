// Web Audio sound manager: master / sfx / music / ambient buses, volume sliders saved to localStorage,
// unlock on first user gesture (mobile), per-sound voice limits + cooldowns, camera-relative distance
// attenuation + stereo pan, ducking while cutscenes play. Samples are .ogg (Vorbis) with .m4a fallback
// (Safari). Music: menu / calm / battle 43 s seamless loops, crossfaded on the music bus.
const BASE = 'assets/sfx/';
const KEY = 'irondom-audio';
const R3 = n => [1, 2, 3].slice(0, n).map(i => '_0' + i);
// name -> { files, bus, max voices, cd (min seconds between plays), gain, rate jitter }
const DEFS = {
  click:     { files: R3(3).map(s => 'UI_Button_Click' + s), bus: 'sfx', max: 3, cd: 0.03, gain: 0.5, ui: true },
  built:     { files: ['UI_Alert_ConstructionComplete_01'], bus: 'sfx', max: 1, cd: 3, gain: 0.9, ui: true },
  ready:     { files: ['UI_Alert_UnitReady_01'], bus: 'sfx', max: 1, cd: 3, gain: 0.9, ui: true },
  lowpower:  { files: ['UI_Alert_LowPower_01'], bus: 'sfx', max: 1, cd: 10, gain: 0.9, ui: true },
  cannon:    { files: R3(3).map(s => 'SFX_Tank_Cannon_Fire' + s), bus: 'sfx', max: 6, cd: 0.04, gain: 0.8 },
  rifle:     { files: R3(3).map(s => 'SFX_Rifle_Fire' + s), bus: 'sfx', max: 6, cd: 0.03, gain: 0.55 },
  rocket:    { files: R3(2).map(s => 'SFX_Rocket_Launch' + s), bus: 'sfx', max: 4, cd: 0.05, gain: 0.7 },
  impact:    { files: R3(3).map(s => 'SFX_Impact_Bullet' + s), bus: 'sfx', max: 5, cd: 0.03, gain: 0.45 },
  hit:       { files: R3(3).map(s => 'SFX_Explosion_Large' + s), bus: 'sfx', max: 4, cd: 0.05, gain: 0.35, rate: [1.35, 1.7] }, // shell/rocket hit
  explode:   { files: R3(3).map(s => 'SFX_Explosion_Large' + s), bus: 'sfx', max: 4, cd: 0.06, gain: 1.0 },
  collapse:  { files: ['SFX_Building_Collapse_01'], bus: 'sfx', max: 2, cd: 0.2, gain: 1.0 },
  // RACE_* attack layers, mapped to unit types until real races land
  race_Nordic:     { files: R3(3).map(s => 'RACE_Nordic_Attack' + s), bus: 'sfx', max: 6, cd: 0.05, gain: 0.35 },
  race_BlueAvian:  { files: R3(3).map(s => 'RACE_BlueAvian_Attack' + s), bus: 'sfx', max: 6, cd: 0.05, gain: 0.4 },
  race_Reptilian:  { files: R3(3).map(s => 'RACE_Reptilian_Attack' + s), bus: 'sfx', max: 6, cd: 0.05, gain: 0.4 },
  race_Mantis:     { files: R3(3).map(s => 'RACE_Mantis_Attack' + s), bus: 'sfx', max: 6, cd: 0.05, gain: 0.4 },
  // batch 2: recorded replacements for the old procedural cues
  select:  { files: R3(3).map(s => 'UI_Unit_Select' + s), bus: 'sfx', max: 1, cd: 0.08, gain: 0.6, ui: true },
  move:    { files: R3(3).map(s => 'UI_Unit_Move' + s), bus: 'sfx', max: 1, cd: 0.1, gain: 0.6, ui: true },
  attack:  { files: R3(3).map(s => 'UI_Unit_Attack' + s), bus: 'sfx', max: 1, cd: 0.1, gain: 0.6, ui: true },
  place:   { files: ['SFX_Building_Place_01'], bus: 'sfx', max: 2, cd: 0.1, gain: 0.9 },
  // optional hooks (opt: only loaded/played if listed in assets/sfx/manifest.json, so missing files stay silent)
  shield_up:    { files: ['SFX_Orb_Shield_Up_01'], bus: 'sfx', max: 2, cd: 0.5, gain: 0.7, opt: true },
  shield_hit:   { files: ['SFX_Orb_Shield_Hit_01'], bus: 'sfx', max: 3, cd: 0.12, gain: 0.6, opt: true },
  shield_regen: { files: ['SFX_Orb_Shield_Regen_01'], bus: 'sfx', max: 2, cd: 1, gain: 0.5, opt: true },
  spark:        { files: ['SFX_Impact_Spark_01', 'SFX_Impact_Spark_02', 'SFX_Impact_Spark_03'], bus: 'sfx', max: 4, cd: 0.05, gain: 0.45, opt: true },
  // batch 4: per-race defenses
  ...Object.fromEntries(['BlueAvian', 'Reptilian', 'Nordic', 'Mantis'].flatMap(r => [
    ['turret_' + r, { files: ['SFX_Turret_' + r + '_Fire_01', 'SFX_Turret_' + r + '_Fire_02'], bus: 'sfx', max: 4, cd: 0.08, gain: 0.7 }],
    ['wall_' + r, { files: ['SFX_Wall_' + r + '_Hit_01'], bus: 'sfx', max: 3, cd: 0.15, gain: 0.6 }],
    ['gate_' + r, { files: ['SFX_Gate_' + r + '_Open_01'], bus: 'sfx', max: 2, cd: 0.4, gain: 0.8 }],
    ['aaturret_' + r, { files: ['SFX_AATurret_' + r + '_Fire_01', 'SFX_AATurret_' + r + '_Fire_02'], bus: 'sfx', ...(r === 'Nordic' || r === 'Reptilian' ? { max: 3, cd: 0.25 } : { max: 4, cd: 0.08 }), gain: 0.7, opt: true }], // Nordic/Reptilian ring ~1.1 s: fewer voices
  ])),
  // batch 6: wave 1 unit animation sounds (opt). Per-unit gains from Sound Board Specialist: foot / windup / attack / death / bodyfall.
  // windup + death at clip start, attack on the hit event, bodyfall on body_impact, foot on footstep events (anim.js)
  ...Object.fromEntries(Object.entries({ OrbGlider: [0, 0.40, 0.55, 0.70, 0.85], Shapeshifter: [0.20, 0.40, 0.55, 0.65, 0.55], Berserker: [0.24, 0.50, 0.70, 0.75, 0.80], Swarmling: [0.12, 0.30, 0.40, 0.45, 0.35], HiveQueen: [0.35, 0.60, 0.85, 0.90, 0.95] }).flatMap(([u, G]) => [
    ['foot_' + u, { files: G[0] ? [1, 2, 3, 4].map(i => `SFX_${u}_Foot_0${i}`) : [], bus: 'sfx', max: 5, cd: 0.03, gain: G[0], opt: true }],
    ['windup_' + u, { files: [`SFX_${u}_Windup_01`], bus: 'sfx', max: 4, cd: 0.06, gain: G[1], opt: true }],
    ['uattack_' + u, { files: [`SFX_${u}_Attack_01`, `SFX_${u}_Attack_02`], bus: 'sfx', max: 5, cd: 0.04, gain: G[2], opt: true }],
    ['udeath_' + u, { files: [`SFX_${u}_Death_01`], bus: 'sfx', max: 3, cd: 0.1, gain: G[3], opt: true }],
    ['bodyfall_' + u, { files: [`SFX_${u}_BodyFall_01`], bus: 'sfx', max: 3, cd: 0.08, gain: G[4], opt: true }],
  ])),
  orb_hover:   { files: [], bus: 'sfx', max: 3, cd: 0, gain: 0.15, rate: [0.97, 1.03], opt: true }, // v38: muted. SFX_OrbGlider_Hover_Loop_01 is a 403/605 Hz test tone (peaks > 0 dBFS) that droned near Orb Gliders; silent until a real loop is approved
  swarm_crowd: { files: ['SFX_Swarmling_Swarm_Loop_01'], bus: 'sfx', max: 1, cd: 1, gain: 1, ui: true, rate: [1, 1], opt: true }, // gain driven per frame
  march_crowd: { files: ['SFX_Infantry_March_Loop_01'], bus: 'sfx', max: 1, cd: 1, gain: 1, ui: true, rate: [1, 1], opt: true },
  // batch 5: HUD motion sounds (optional until listed in manifest.json)
  card: { files: ['UI_Card_SlideUp_01'], bus: 'sfx', max: 1, cd: 0.1, gain: 0.45, ui: true, opt: true },
  order: { files: ['UI_Order_Button_01', 'UI_Order_Button_02', 'UI_Order_Button_03'], bus: 'sfx', max: 2, cd: 0.04, gain: 0.5, ui: true, opt: true },
  tooltip: { files: ['UI_Tooltip_Hover_01'], bus: 'sfx', max: 1, cd: 0.08, gain: 0.25, ui: true, opt: true },
  alert_in: { files: ['UI_Alert_SlideIn_01'], bus: 'sfx', max: 1, cd: 0.5, gain: 0.6, ui: true, opt: true },
  // 6e HUD motion hook slots (Sound Board Specialist's files land later; empty lists = silent until the names are dropped in)
  hud_boot: { files: [], bus: 'sfx', max: 1, cd: 1, gain: 0.5, ui: true, opt: true },
  minimap_scan: { files: [], bus: 'sfx', max: 1, cd: 2, gain: 0.3, ui: true, opt: true },
  minimap_ping: { files: [], bus: 'sfx', max: 1, cd: 0.5, gain: 0.5, ui: true, opt: true },
  place_deny: { files: [], bus: 'sfx', max: 1, cd: 0.15, gain: 0.5, ui: true, opt: true },
  place_valid: { files: [], bus: 'sfx', max: 1, cd: 0.08, gain: 0.3, ui: true, opt: true },
  harvest_chime: { files: [], bus: 'sfx', max: 1, cd: 1.5, gain: 0.35, ui: true, opt: true },
  cooldown_ready: { files: [], bus: 'sfx', max: 1, cd: 0.2, gain: 0.4, ui: true, opt: true },
  age_slam: { files: [], bus: 'sfx', max: 1, cd: 1, gain: 0.7, ui: true, opt: true },
  age_wipe: { files: [], bus: 'sfx', max: 1, cd: 1, gain: 0.5, ui: true, opt: true },
  dustring: { files: ['UI_Building_DustRing_01'], bus: 'sfx', max: 2, cd: 0.15, gain: 0.8, opt: true },
  harvest: { files: ['SFX_Harvest_Ore_01'], bus: 'sfx', max: 2, cd: 0.25, gain: 0.45 },
  credits: { files: ['UI_Credits_Tick_01'], bus: 'sfx', max: 1, cd: 0.6, gain: 0.4 },
  rumble:  { files: ['DIS_Earthquake_Rumble_01'], bus: 'sfx', max: 1, cd: 1, gain: 1.0, ui: true },
  thunder: { files: R3(3).map(s => 'DIS_Thunder' + s), bus: 'sfx', max: 3, cd: 0.15, gain: 0.9 },
  whistle: { files: ['DIS_Meteor_Whistle_01'], bus: 'sfx', max: 1, cd: 1, gain: 1.0, ui: true, rate: [1, 1] }, // impact baked in at 2.6 s
  rain:    { files: ['AMB_Rain_Loop_01'], bus: 'ambient', max: 1, cd: 1, gain: 0.7, ui: true, rate: [1, 1] },
  flood:   { files: ['AMB_Flood_Loop_01'], bus: 'ambient', max: 1, cd: 1, gain: 0.7, ui: true, rate: [1, 1] },
  // batch 3
  ageup:       { files: ['UI_Alert_AgeUp_01'], bus: 'sfx', max: 1, cd: 1, gain: 1.0, ui: true, rate: [1, 1] },
  enemyage:    { files: ['UI_Alert_EnemyAgeUp_01'], bus: 'sfx', max: 1, cd: 1, gain: 0.9, ui: true, rate: [1, 1] },
  landmark:    { files: ['SFX_Landmark_Construct_01'], bus: 'sfx', max: 2, cd: 0.5, gain: 1.0, rate: [1, 1] },
  wonderbuilt: { files: ['UI_Alert_WonderBuilt_01'], bus: 'sfx', max: 1, cd: 1, gain: 1.0, ui: true, rate: [1, 1] },
  wondertick:  { files: ['UI_Alert_WonderTick_01'], bus: 'sfx', max: 1, cd: 1, gain: 0.9, ui: true, rate: [1, 1] },
  sting_victory: { files: [], /* unset: add e.g. 'MUS_Sting_Victory_02' */ bus: 'music', max: 1, cd: 1, gain: 1.0, ui: true, rate: [1, 1] },
  sting_defeat:  { files: [], /* unset */ bus: 'music', max: 1, cd: 1, gain: 1.0, ui: true, rate: [1, 1] },
};
export const RACE_FOR_UNIT = { rifle: 'Nordic', rocket: 'BlueAvian', tank: 'Reptilian' }; // Mantis: harvester/none for now
// Music tracks are intentionally unset for now (new tracks pending). Drop a file into assets/sfx/ as .ogg + .m4a and put its
// base name here, e.g. menu: 'MUS_Menu_Loop_02'. Loops play gaplessly and calm<->battle crossfades automatically.
const MUSIC = { menu: null, calm: null, battle: null };
const AMB_OFF = true; // v38: base ambience loops disabled (see startAmbient)
const AMB = ['BlueAvian', 'Reptilian', 'Nordic', 'Mantis'].map(r => `AMB_${r}_Base_Loop_01`);

const isUI = d => d.files.length > 0 && d.files.every(f => f.startsWith('UI_'));
const isLazy = d => d.files.some(f => f.startsWith('DIS_') || f.startsWith('AMB_'));
class AudioManager {
  constructor() {
    this.vol = { master: 0.8, sfx: 0.9, music: 0.8, ambient: 0.6 };
    try { Object.assign(this.vol, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
    try { const o = JSON.parse(localStorage.getItem('starfall-options-v1') || '{}'); if (o.vol) Object.assign(this.vol, o.vol); } catch (e) {} // pause-menu options (new key)
    this.ctx = null; this.buf = {}; this.loading = {}; this.voices = {}; this.last = {}; this.stats = {}; this.loops = [];
    this.lis = { x: 0, z: 0, dist: 65 }; this.ducked = false;
    const a = document.createElement('audio');
    this.ext = a.canPlayType('audio/ogg; codecs="vorbis"') ? '.ogg' : '.m4a';
    this.avail = null; this.availP = fetch(BASE + 'manifest.json').then(r => r.ok ? r.json() : []).then(l => { this.avail = new Set(l); }).catch(() => { this.avail = new Set(); });
    const unlock = () => { this.unlock(); };
    for (const ev of ['pointerdown', 'touchend', 'keydown', 'click']) window.addEventListener(ev, unlock, { capture: true, passive: true });
    // UI click sound for any button
    document.addEventListener('click', e => { const t = e.target.closest && e.target.closest('button, .btn, select'); if (!t) return; if (t.closest('.order') && this.has('order')) this.play('order'); else this.play('click'); }, true); // order buttons get their own sound (no double click)
    window.addEventListener('cutscene', e => this.duck(e.detail === 'start'));
  }
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const c = this.ctx = new AC();
      this.comp = c.createDynamicsCompressor(); // final limiter so big battles don't clip
      this.comp.threshold.value = -10; this.comp.knee.value = 8; this.comp.ratio.value = 12; this.comp.attack.value = 0.003; this.comp.release.value = 0.2;
      this.master = c.createGain(); this.duckG = c.createGain();
      this.bus = { sfx: c.createGain(), music: c.createGain(), ambient: c.createGain() };
      this.bus.sfx.connect(this.duckG); this.bus.ambient.connect(this.duckG); this.duckG.connect(this.master);
      this.mduck = c.createGain(); this.bus.music.connect(this.mduck); this.mduck.connect(this.master); this.master.connect(this.comp); this.comp.connect(c.destination);
      this.applyVol(); this.preload();
      console.log('[audio] context created, format', this.ext);
    }
    if (this.ctx.state === 'suspended' && !(window.game && window.game.userPaused)) this.ctx.resume(); // the pause menu keeps game audio suspended
  }
  get started() { return !!this.ctx && this.ctx.state === 'running'; }
  setVol(k, v) { this.vol[k] = v; localStorage.setItem(KEY, JSON.stringify(this.vol)); this.applyVol(); }
  applyVol() {
    const vids = document.querySelectorAll('#cutscene video'); vids.forEach(v => v.volume = Math.min(1, this.vol.master * this.vol.music));
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.vol.master, t, 0.02);
    for (const k in this.bus) this.bus[k].gain.setTargetAtTime(this.vol[k], t, 0.02);
  }
  duck(on) {
    this.ducked = on; this.applyVol();
    if (this.ctx) { this.duckG.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, on ? 0.05 : 0.4); this.mduck.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, on ? 0.08 : 0.6); }
  }
  // ---------- loading ----------
  // Staged loading (Sound Board Specialist's audit): first click = the UI_* set only (~27 files, ~240 KB);
  // combat + unit sounds when the models are ready or a match starts (preloadGame); base ambience in startAmbient();
  // disasters / weather (DIS_*, AMB_*) the first time each plays; music streams through an <audio> element.
  preload() { for (const n in DEFS) if (isUI(DEFS[n])) this.load(n); if (this.wantGame) this.preloadGame(); if (this.wantMusic) this.music(this.wantMusic); }
  preloadGame() {
    this.wantGame = true; if (!this.ctx || this.gameLoaded) return; this.gameLoaded = true;
    for (const n in DEFS) { const d = DEFS[n]; if (!isUI(d) && !isLazy(d)) this.load(n); }
  }
  // ---------- music: gapless looping buffers, crossfaded ----------
  async music(name, fade = 2.5) {
    this.wantMusic = name; if (!this.ctx) return;
    if (window.__sfGate && window.__sfGate.active) { await window.__sfGate.wait(); if (this.wantMusic !== name) return; } // v30: the music stream is a SW-routed fetch
    if (this.cur && this.cur.name === name) return;
    const old = this.cur; this.cur = { name };
    if (old && old.src) this.fadeOut(old, fade);
    if (!name || !MUSIC[name]) return; // track not assigned yet: silent
    // streamed, not decoded: a 3-5 min track would be ~50 MB of PCM and would wait for the whole file
    const el = new Audio(); el.src = BASE + MUSIC[name] + this.ext; el.loop = true; el.preload = 'auto'; el.crossOrigin = 'anonymous';
    const src = this.ctx.createMediaElementSource(el);
    const gn = this.ctx.createGain(), t = this.ctx.currentTime; gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(0.7, t + fade);
    src.connect(gn); gn.connect(this.bus.music); Object.assign(this.cur, { src, gn, el });
    el.play().catch(e => console.warn('[audio] music', name, e.message));
    this.stats['music_' + name] = (this.stats['music_' + name] || 0) + 1;
  }
  fadeOut(v, fade = 1.5) { try { const t = this.ctx.currentTime; v.gn.gain.cancelScheduledValues(t); v.gn.gain.setValueAtTime(v.gn.gain.value, t); v.gn.gain.linearRampToValueAtTime(0, t + fade); if (v.el) setTimeout(() => { v.el.pause(); v.el.removeAttribute('src'); v.el.load(); }, (fade + 0.05) * 1000); else v.src.stop(t + fade + 0.05); } catch (e) {} }
  quiet() { // the page is about to be replaced: end the music stream and close the audio graph now, not during the unload
    try { this.wantMusic = null; const v = this.cur; this.cur = null; if (v && v.el) { v.el.pause(); v.el.removeAttribute('src'); v.el.load(); } } catch (e) {}
    try { if (this.ctx && this.ctx.state !== 'closed') this.ctx.close(); } catch (e) {}
  }
  stopMusic(fade = 1.5) { this.wantMusic = null; if (this.cur && this.cur.src && this.ctx) this.fadeOut(this.cur, fade); this.cur = null; this.inGame = false; }
  combat() { this.lastCombat = performance.now(); }
  startGameMusic() { this.inGame = true; this.lastCombat = -1e9; this.music('calm'); }
  async loadFile(f) {
    if (this.buf[f]) return this.buf[f];
    if (!this.loading[f]) this.loading[f] = (window.__sfGate ? window.__sfGate.wait() : Promise.resolve()).then(() => fetch(BASE + f + this.ext)).then(r => { if (!r.ok) throw new Error(r.status + ' ' + f); return r.arrayBuffer(); })
      .then(ab => new Promise((res, rej) => this.ctx.decodeAudioData(ab, res, rej))).then(b => (this.buf[f] = b))
      .catch(e => { console.warn('[audio] load failed', f, e); });
    return this.loading[f];
  }
  has(name) { const d = DEFS[name]; return !!d && d.files.length > 0 && (!d.opt || (!!this.avail && d.files.some(f => this.avail.has(f)))); }
  load(name) { const d = DEFS[name]; if (d && d.opt) { this.availP.then(() => d.files.forEach(f => this.avail.has(f) && this.loadFile(f))); return; } if (d) d.files.forEach(f => this.loadFile(f)); }
  // ---------- playback ----------
  setListener(x, z, dist) { this.lis.x = x; this.lis.z = z; this.lis.dist = dist; }
  spatial(pos) { // gain falloff + pan relative to camera focus (camera looks along -z, so screen-right = +x)
    if (!pos) return { g: 1, pan: 0 };
    const ref = 18 + this.lis.dist * 0.5, dx = pos.x - this.lis.x, dz = pos.z - this.lis.z, d = Math.hypot(dx, dz);
    const g = 1 / (1 + Math.pow(d / ref, 2) * 1.5);
    return { g: g < 0.03 ? 0 : g, pan: Math.max(-0.9, Math.min(0.9, dx / (ref * 1.4))) };
  }
  play(name, pos, opt = {}) {
    const d = DEFS[name]; if (!d || !d.files.length || !this.ctx || this.ctx.state !== 'running') return null;
    if (this.ducked && !opt.force) return null;
    const now = this.ctx.currentTime;
    if (now - (this.last[name] ?? -9) < d.cd) return null;
    const v = this.voices[name] || (this.voices[name] = []);
    for (let i = v.length - 1; i >= 0; i--) if (v[i].end <= now) v.splice(i, 1);
    if (v.length >= d.max) return null;
    const { g, pan } = d.ui && !pos ? { g: 1, pan: 0 } : this.spatial(pos); if (g <= 0) return null;
    let b;
    const fl = d.opt ? d.files.filter(x => this.avail && this.avail.has(x)) : d.files; if (!fl.length) return null;
    const f = fl[Math.floor(Math.random() * fl.length)]; b = this.buf[f]; if (!b) { const t0 = now; this.loadFile(f).then(x => { if (x && !opt._late && this.ctx.currentTime - t0 < 1.5) this.play(name, pos, { ...opt, _late: true }); }); return null; } // first use of a lazy sound: play it once decoded
    const src = this.ctx.createBufferSource(); src.buffer = b;
    const rate = opt.rate || (d.rate ? d.rate[0] + Math.random() * (d.rate[1] - d.rate[0]) : 0.94 + Math.random() * 0.12);
    src.playbackRate.value = rate; src.loop = !!opt.loop;
    const gn = this.ctx.createGain(); gn.gain.value = d.gain * g * (opt.gain ?? 1);
    let node = src.connect(gn);
    if (this.ctx.createStereoPanner && pan) { const p = this.ctx.createStereoPanner(); p.pan.value = pan; node = gn.connect(p); }
    node.connect(this.bus[d.bus]);
    src.start(now);
    const end = opt.loop ? Infinity : now + b.duration / rate;
    const voice = { src, gn, end }; v.push(voice); this.last[name] = now;
    this.stats[name] = (this.stats[name] || 0) + 1;
    if (opt.dur) this.stopVoice(voice, opt.dur);
    return voice;
  }
  stopVoice(voice, after = 0, fade = 0.8) {
    if (!voice || !this.ctx) return; const t = this.ctx.currentTime + after;
    try { voice.gn.gain.setTargetAtTime(0, t, fade / 3); voice.src.stop(t + fade * 2); } catch (e) {}
    voice.end = t + fade * 2;
  }
  // ---------- base ambience: one loop per team base, attenuated by camera distance ----------
  startAmbient(bases) {
    this.stopAmbient(); this.ambBases = bases;
    if (AMB_OFF) return; // v38: the AMB_*_Base_Loop_01 files are pure test tones (440/660/990 Hz, 41 Hz, 55 Hz, 220 Hz sines): the constant in-match hum. No base ambience until real loops are approved.
    const go = async () => {
      if (!this.ctx) return;
      for (let i = 0; i < bases.length; i++) {
        const f = AMB[i % AMB.length], b = await this.loadFile(f); if (!b || this.ambBases !== bases) continue;
        const src = this.ctx.createBufferSource(); src.buffer = b; src.loop = true;
        const gn = this.ctx.createGain(); gn.gain.value = 0; const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
        src.connect(gn); (p ? (gn.connect(p), p) : gn).connect(this.bus.ambient); src.start(this.ctx.currentTime + Math.random() * 0.5);
        this.loops.push({ src, gn, p, pos: bases[i], k: i === 0 ? 0.9 : 0.6 }); this.stats.ambient = (this.stats.ambient || 0) + 1;
      }
    };
    if (this.ctx) go(); else this.pendingAmb = go;
  }
  stopAmbient() { for (const l of this.loops) try { l.src.stop(); } catch (e) {} this.loops = []; }
  tick() { // called each frame: update ambient loop gains/pans, kick pending ambience after unlock
    if (this.pendingAmb && this.ctx) { const f = this.pendingAmb; this.pendingAmb = null; f(); }
    if (!this.ctx) return; const t = this.ctx.currentTime;
    if (this.inGame) this.music(performance.now() - this.lastCombat < 10000 ? 'battle' : 'calm', 3);
    for (const l of this.loops) { const s = this.spatial(l.pos); l.gn.gain.setTargetAtTime(s.g * l.k, t, 0.15); if (l.p) l.p.pan.setTargetAtTime(s.pan, t, 0.15); }
  }
  initUI() {
    for (const k of ['master', 'sfx', 'music', 'ambient']) {
      const el = document.getElementById('vol_' + k); if (!el) continue;
      el.value = Math.round(this.vol[k] * 100);
      el.oninput = () => this.setVol(k, el.value / 100);
      el.onchange = () => { if (k === 'sfx' || k === 'master') this.play('select'); };
    }
  }
}

export const audio = new AudioManager();
window.audio = audio;

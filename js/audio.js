// Web Audio sound manager: master / sfx / music / ambient buses, volume sliders saved to localStorage,
// unlock on first user gesture (mobile), per-sound voice limits + cooldowns, camera-relative distance
// attenuation + stereo pan, ducking while cutscenes play. Samples are .ogg (Vorbis) with .m4a fallback
// (Safari); a few cues with no recorded asset yet are synthesised procedurally.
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
  // synthesised cues
  select:  { synth: 'select', bus: 'sfx', max: 1, cd: 0.08, gain: 0.35, ui: true },
  move:    { synth: 'move', bus: 'sfx', max: 1, cd: 0.1, gain: 0.35, ui: true },
  attack:  { synth: 'attack', bus: 'sfx', max: 1, cd: 0.1, gain: 0.35, ui: true },
  place:   { synth: 'place', bus: 'sfx', max: 2, cd: 0.1, gain: 0.9 },
  harvest: { synth: 'harvest', bus: 'sfx', max: 2, cd: 0.25, gain: 0.35 },
  credits: { synth: 'credits', bus: 'sfx', max: 1, cd: 0.6, gain: 0.25 },
  rumble:  { synth: 'rumble', bus: 'sfx', max: 1, cd: 1, gain: 1.0, ui: true },
  thunder: { synth: 'thunder', bus: 'sfx', max: 3, cd: 0.15, gain: 0.9 },
  whistle: { synth: 'whistle', bus: 'sfx', max: 1, cd: 1, gain: 0.6, ui: true },
  rain:    { synth: 'rain', bus: 'ambient', max: 1, cd: 1, gain: 0.5, ui: true },
  flood:   { synth: 'flood', bus: 'ambient', max: 1, cd: 1, gain: 0.5, ui: true },
};
export const RACE_FOR_UNIT = { rifle: 'Nordic', rocket: 'BlueAvian', tank: 'Reptilian' }; // Mantis: harvester/none for now
const AMB = ['BlueAvian', 'Reptilian', 'Nordic', 'Mantis'].map(r => `AMB_${r}_Base_Loop_01`);

class AudioManager {
  constructor() {
    this.vol = { master: 0.8, sfx: 0.9, music: 0.8, ambient: 0.6 };
    try { Object.assign(this.vol, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
    this.ctx = null; this.buf = {}; this.loading = {}; this.voices = {}; this.last = {}; this.stats = {}; this.loops = [];
    this.lis = { x: 0, z: 0, dist: 65 }; this.ducked = false;
    const a = document.createElement('audio');
    this.ext = a.canPlayType('audio/ogg; codecs="vorbis"') ? '.ogg' : '.m4a';
    const unlock = () => { this.unlock(); };
    for (const ev of ['pointerdown', 'touchend', 'keydown', 'click']) window.addEventListener(ev, unlock, { capture: true, passive: true });
    // UI click sound for any button
    document.addEventListener('click', e => { if (e.target.closest && e.target.closest('button, .btn, select')) this.play('click'); }, true);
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
      this.bus.music.connect(this.master); this.master.connect(this.comp); this.comp.connect(c.destination);
      this.applyVol(); this.preload();
      console.log('[audio] context created, format', this.ext);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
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
    if (this.ctx) this.duckG.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, on ? 0.05 : 0.4);
  }
  // ---------- loading ----------
  preload() { for (const n in DEFS) this.load(n); for (const f of AMB) this.loadFile(f); }
  async loadFile(f) {
    if (this.buf[f]) return this.buf[f];
    if (!this.loading[f]) this.loading[f] = fetch(BASE + f + this.ext).then(r => { if (!r.ok) throw new Error(r.status + ' ' + f); return r.arrayBuffer(); })
      .then(ab => new Promise((res, rej) => this.ctx.decodeAudioData(ab, res, rej))).then(b => (this.buf[f] = b))
      .catch(e => { console.warn('[audio] load failed', f, e); });
    return this.loading[f];
  }
  load(name) { const d = DEFS[name]; if (!d) return; if (d.synth) { if (!this.buf['~' + d.synth]) this.buf['~' + d.synth] = SYN[d.synth](this.ctx); } else d.files.forEach(f => this.loadFile(f)); }
  // ---------- playback ----------
  setListener(x, z, dist) { this.lis.x = x; this.lis.z = z; this.lis.dist = dist; }
  spatial(pos) { // gain falloff + pan relative to camera focus (camera looks along -z, so screen-right = +x)
    if (!pos) return { g: 1, pan: 0 };
    const ref = 18 + this.lis.dist * 0.5, dx = pos.x - this.lis.x, dz = pos.z - this.lis.z, d = Math.hypot(dx, dz);
    const g = 1 / (1 + Math.pow(d / ref, 2) * 1.5);
    return { g: g < 0.03 ? 0 : g, pan: Math.max(-0.9, Math.min(0.9, dx / (ref * 1.4))) };
  }
  play(name, pos, opt = {}) {
    const d = DEFS[name]; if (!d || !this.ctx || this.ctx.state !== 'running') return null;
    if (this.ducked && d.bus !== 'music' && !opt.force) return null;
    const now = this.ctx.currentTime;
    if (now - (this.last[name] ?? -9) < d.cd) return null;
    const v = this.voices[name] || (this.voices[name] = []);
    for (let i = v.length - 1; i >= 0; i--) if (v[i].end <= now) v.splice(i, 1);
    if (v.length >= d.max) return null;
    const { g, pan } = d.ui && !pos ? { g: 1, pan: 0 } : this.spatial(pos); if (g <= 0) return null;
    let b;
    if (d.synth) { this.load(name); b = this.buf['~' + d.synth]; }
    else { const f = d.files[Math.floor(Math.random() * d.files.length)]; b = this.buf[f]; if (!b) { this.loadFile(f); return null; } }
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

// ---------- procedural cues (rendered once into AudioBuffers) ----------
function mk(ctx, dur, fn) {
  const sr = ctx.sampleRate, n = Math.floor(sr * dur), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
  let st = { b: 0, p: 0 }; for (let i = 0; i < n; i++) d[i] = fn(i / sr, st, i / n);
  let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(d[i])); if (pk > 0) for (let i = 0; i < n; i++) d[i] *= 0.9 / pk;
  return b;
}
const TAU = Math.PI * 2, nz = () => Math.random() * 2 - 1;
const blip = (t, t0, len, f) => (t >= t0 && t < t0 + len) ? Math.sin(TAU * f * (t - t0)) * Math.sin(Math.PI * (t - t0) / len) : 0;
const brown = st => (st.b = (st.b + 0.02 * nz()) / 1.02, st.b * 3.5);
const SYN = {
  select: c => mk(c, 0.14, t => blip(t, 0, 0.06, 880) + blip(t, 0.065, 0.07, 1320)),
  move: c => mk(c, 0.18, t => { const s = blip(t, 0, 0.07, 660) + blip(t, 0.09, 0.08, 990); return Math.sign(s) * Math.min(1, Math.abs(s) * 2) * 0.6; }),
  attack: c => mk(c, 0.2, t => { const s = blip(t, 0, 0.08, 520) + blip(t, 0.1, 0.09, 390); return Math.sign(s) * Math.min(1, Math.abs(s) * 3) * 0.7; }),
  place: c => mk(c, 0.45, (t, st) => { const f = 50 + 90 * Math.exp(-t * 18); st.p += TAU * f / c.sampleRate; return Math.sin(st.p) * Math.exp(-t * 7) + brown(st) * Math.exp(-t * 14) * 0.6 + (t > 0.12 && t < 0.16 ? nz() * 0.3 * (0.16 - t) * 25 : 0); }),
  harvest: c => mk(c, 0.5, (t, st, u) => { const g = (Math.sin(TAU * 13 * t) > 0.3 ? 1 : 0.2); return (nz() * 0.5 + brown(st)) * g * Math.sin(Math.PI * u); }),
  credits: c => mk(c, 0.35, t => (Math.sin(TAU * 1800 * t) + 0.7 * Math.sin(TAU * 2400 * t)) * Math.exp(-t * 12) * (t > 0.08 ? 1 : 0.6)),
  rumble: c => mk(c, 7, (t, st, u) => brown(st) * (0.6 + 0.4 * Math.sin(TAU * 3.1 * t) * Math.sin(TAU * 0.7 * t)) * Math.min(1, t * 2, (1 - u) * 6)),
  thunder: c => mk(c, 2.8, (t, st) => (nz() * Math.exp(-t * 25) * 1.4 + brown(st) * Math.exp(-t * 1.3) * (1 + 0.5 * Math.sin(TAU * 4 * t)))),
  whistle: c => mk(c, 4.5, (t, st, u) => { const f = 2200 * Math.pow(0.12, u); st.p += TAU * f / c.sampleRate; return (Math.sin(st.p) * 0.4 + nz() * 0.25) * u * u; }),
  rain: c => mk(c, 4, (t, st, u) => { st.l = (st.l || 0) * 0.6 + nz() * 0.4; return (st.l * 0.8 + (Math.random() < 0.002 ? nz() : 0)) * Math.min(1, u * 60, (1 - u) * 60); }),
  flood: c => mk(c, 4, (t, st, u) => (brown(st) * (0.7 + 0.3 * Math.sin(TAU * 0.5 * t)) + nz() * 0.08) * Math.min(1, u * 60, (1 - u) * 60)),
};

export const audio = new AudioManager();
window.audio = audio;

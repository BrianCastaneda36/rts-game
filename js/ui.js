import { BUILD, UNIT, TEAM_CSS, TEAM_NAMES, AGES, LANDMARKS } from './defs.js';
import { AGES_ERAS, AGES_BUILD, AGES_UNIT, AGES_LANDMARKS, formatCost } from './ages-defs.js';
import { audio } from './audio.js';
import { profile } from './profile.js';
import { portraitQueue, BIO } from './portraits.js';
// v41: portraits are 160px canvases (no PNG encode). Same look as <img>: the CSS rules for img are mirrored for canvas.sf-pt.
const sfPT = (src, extra = '') => !src ? '' : typeof src === 'string' ? `<img src="${src}" alt=""${extra}>` : `<canvas class="sf-pt" data-pt="${src.__pt || ''}" width="${src.width}" height="${src.height}"${extra}></canvas>`;
const sfPTpaint = (root, get) => { for (const c of (root || document).querySelectorAll('canvas.sf-pt[data-pt]')) { const src = get(c.dataset.pt); if (src && typeof src !== 'string' && c.__src !== src) { c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); c.__src = src; } } };
import { RACES } from './races.js';
import { MAP, heightAt, colorAt } from './terrain.js';
// Motion Designer's HUD motion kit (js/hud-motion.js, classic script -> window.HudMotion); no-ops if it failed to load
const HMK = () => window.HudMotion || null;
// 6e HUD: race kit (assets/ui), emblem per race (circle/diamond/shield/hexagon) on frames, minimap markers and rings
export const KIT = { BlueAvian: 'avian', Reptilian: 'reptilian', Nordic: 'nordic', Mantis: 'mantis' };
const BIOFARM_SVG_ICON = 'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2064%2064%22%3E%3Crect%20width%3D%2264%22%20height%3D%2264%22%20rx%3D%2210%22%20fill%3D%22%230c1c18%22%2F%3E%3Cpath%20d%3D%22M12%2044a20%2020%200%200%201%2040%200z%22%20fill%3D%22%2310b981%22%20fill-opacity%3D%220.28%22%20stroke%3D%22%2334d399%22%20stroke-width%3D%222.5%22%2F%3E%3Cpath%20d%3D%22M32%2020v24M24%2034c4-4%2012-4%2016%200%22%20stroke%3D%22%236ee7b7%22%20stroke-width%3D%222.5%22%20fill%3D%22none%22%20stroke-linecap%3D%22round%22%2F%3E%3Crect%20x%3D%2210%22%20y%3D%2244%22%20width%3D%2244%22%20height%3D%228%22%20rx%3D%223%22%20fill%3D%22%231f2937%22%20stroke%3D%22%2334d399%22%20stroke-width%3D%221.6%22%2F%3E%3C%2Fsvg%3E';
const STARSHIP_SVG_ICON = 'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2064%2064%22%3E%3Crect%20width%3D%2264%22%20height%3D%2264%22%20rx%3D%2210%22%20fill%3D%22%23091322%22%2F%3E%3Cpolygon%20points%3D%2232%2C8%2044%2C38%2056%2C48%2038%2C46%2032%2C56%2026%2C46%208%2C48%2020%2C38%22%20fill%3D%22%231d4ed8%22%20fill-opacity%3D%220.42%22%20stroke%3D%22%2338bdf8%22%20stroke-width%3D%222.2%22%20stroke-linejoin%3D%22round%22%2F%3E%3Ccircle%20cx%3D%2232%22%20cy%3D%2228%22%20r%3D%224.5%22%20fill%3D%22%23bae6fd%22%2F%3E%3C%2Fsvg%3E';
const DEMO_SVG_ICON = 'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2064%2064%22%3E%3Crect%20width%3D%2264%22%20height%3D%2264%22%20rx%3D%2210%22%20fill%3D%22%23101824%22%2F%3E%3Crect%20x%3D%2214%22%20y%3D%2222%22%20width%3D%2236%22%20height%3D%2224%22%20rx%3D%224%22%20fill%3D%22%232c3746%22%20stroke%3D%22%23f59e0b%22%20stroke-width%3D%222.5%22%2F%3E%3Crect%20x%3D%2220%22%20y%3D%2222%22%20width%3D%226%22%20height%3D%2224%22%20fill%3D%22%23f59e0b%22%2F%3E%3Crect%20x%3D%2238%22%20y%3D%2222%22%20width%3D%226%22%20height%3D%2224%22%20fill%3D%22%23f59e0b%22%2F%3E%3Ccircle%20cx%3D%2232%22%20cy%3D%2234%22%20r%3D%224.5%22%20fill%3D%22%23ff3b20%22%2F%3E%3Cpath%20d%3D%22M32%2010%20L36%2018%20L28%2018%20Z%22%20fill%3D%22%23f59e0b%22%2F%3E%3Cpath%20d%3D%22M22%2014%20L26%2020%20M42%2014%20L38%2020%22%20stroke%3D%22%23fbbf24%22%20stroke-width%3D%222.2%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fsvg%3E';
const KIT_ICON = {
  power: () => 'C1_power_plant', refinery: () => 'C2_refinery', barracks: () => 'C3_barracks', factory: () => 'C4_war_factory', vault: () => 'C5_vault',
  rifle: () => 'C6_rifleman', rocket: () => 'C7_rocketeer', tank: () => 'C8_tank', harvester: () => 'C9_harvester',
  orb: () => '13_avian_orb_glider', shifter: () => '14_reptilian_shapeshifter', berserker: () => '15_nordic_berserker', swarmling: () => '16_mantis_swarmling', queen: () => '17_mantis_hive_queen',
  aaturret: r => ({ avian: '18_avian_aa_turret', reptilian: '19_reptilian_aa_turret', nordic: '20_nordic_aa_turret', mantis: '21_mantis_aa_turret' })[r],
  turret: r => ({ avian: '05_avian_turret_v2', reptilian: '07_reptilian_turret_v2', nordic: '09_nordic_turret_v2', mantis: '11_mantis_turret_v2' })[r],
  gate: r => ({ avian: '05b_avian_gate', reptilian: '07b_reptilian_gate', nordic: '09b_nordic_gate', mantis: '11b_mantis_gate' })[r],
  wall: r => ({ avian: '06_avian_wall', reptilian: '08_reptilian_wall', nordic: '10_nordic_wall', mantis: '12_mantis_wall' })[r],
  lm_planetfall: () => 'L1_planetfall_drop_beacon', lm_colony: () => 'L2_colony_dome_hub', lm_interstellar: () => 'L3_interstellar_orbital_spire', lm_dominion: () => 'L4_galactic_dominion_wonder_citadel', wonder: () => 'L4_galactic_dominion_wonder_citadel'
};
const EMB = {}; // tinted minimap emblem sprites per team
function emblemSprite(kit, css, px) {
  const k = kit + css + px; if (EMB[k] !== undefined) return EMB[k]; EMB[k] = null;
  const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = px; const x = c.getContext('2d');
    x.drawImage(img, 0, 0, px, px); x.globalCompositeOperation = 'multiply'; x.fillStyle = css; x.fillRect(0, 0, px, px); x.globalCompositeOperation = 'destination-in'; x.drawImage(img, 0, 0, px, px); EMB[k] = c; };
  img.src = `assets/ui/emblems/${kit}_white_32.png`; return null;
}
const $ = id => document.getElementById(id);

export class UI {
  constructor(g) {
    this.g = g; this.ov = $('overlay'); this.octx = this.ov.getContext('2d');
    this.mm = $('minimap'); this.mctx = this.mm.getContext('2d'); this.t = 0; this.mmT = 0;
    $('renderer').textContent = g.rendererName; window.__rendererName = g.rendererName;
    this.race = (g.slots[g.me] && g.slots[g.me].race) || 'BlueAvian'; this.kit = KIT[this.race] || 'avian';
    const hud = $('hud');
    document.body.dataset.race = this.race; document.documentElement.dataset.race = this.kit;
    if (hud) { hud.dataset.race = this.race; hud.dataset.age = '0'; hud.dataset.lowPower = 'false'; hud.dataset.mode = this.g.gameMode || 'quick'; }
    const ra = $('resAges'); if (ra) ra.hidden = !this.g.isAgesMode;
    document.body.dataset.age = '0'; document.body.dataset.lowPower = 'false';
    this._lastAge = 0; this._lastLowPow = null;
    if (this.g.isAgesMode) $('ageName').textContent = AGES_ERAS[this.g.teams[this.g.me].age || 0].name;
    window.dispatchEvent(new CustomEvent('sf:race-changed', { detail: { race: this.race, kit: this.kit } }));
    const pb = $('hudPauseBtn'); if (pb) pb.onclick = () => { if (window.sfPause) window.sfPause.toggle(); };
    const mb = $('hudMuteBtn');
    if (mb) {
      let savedMaster = audio.vol.master > 0 ? audio.vol.master : 0.8;
      const syncMute = () => { const muted = (audio.vol.master || 0) <= 0.001; mb.setAttribute('aria-pressed', muted ? 'true' : 'false'); mb.classList.toggle('is-muted', muted); };
      syncMute();
      mb.onclick = () => {
        const muted = (audio.vol.master || 0) <= 0.001;
        if (muted) { audio.setVol('master', savedMaster || 0.8); } else { savedMaster = audio.vol.master || 0.8; audio.setVol('master', 0); }
        const mv = $('vol_master'), pv = $('sfVol_master'), pct = Math.round((audio.vol.master || 0) * 100);
        if (mv) mv.value = pct; if (pv) pv.value = pct;
        syncMute();
      };
    }
    const spEl = $('selPanel');
    if (spEl) spEl.addEventListener('click', ev => {
      const btn = ev.target.closest && ev.target.closest('.sel-cmd-btn'); if (!btn || btn.disabled) return;
      const act = btn.dataset.cmd, id = +btn.dataset.id;
      const myU = g.myUnitsSel();
      if (act === 'repair' && id) { g.command({ c: 'repair', id }); this.selKey = ''; }
      else if (act === 'sell' && id) { g.command({ c: 'sell', id }); this.selKey = ''; }
      else if (act === 'amove' && myU.length) { g.setAmove(true); }
      else if (act === 'stop' && myU.length) { g.command({ c: 'stop', ids: myU.map(u => u.id) }); audio.play('move'); }
      else if (act === 'guard' && myU.length) { g.command({ c: 'hold', ids: myU.map(u => u.id) }); audio.play('move'); }
    });
    { const R = g.raceOf(g.me); $('raceName').textContent = R.name; $('emblem').src = `assets/ui/emblems/${this.kit}_64.png`; }
    this.scale(); addEventListener('resize', () => this.scale());
    this.bindTips(); this.hpSeen = new WeakMap(); this.atkT = -99; this.selKey = '';
    this.portraitQ = portraitQueue(g.renderer, g.me, t => t === 'tank' ? (g.tdefs[g.me].unit.tank.tier || 0) : 0); this.portraits = this.portraitQ.out; // filled a few per frame by Game.frame()
    this.portraitQ.onDone = () => { for (const b of document.querySelectorAll('.pbtn[data-type]')) if (!b.querySelector('img:not(.sf-emb-ph), canvas.sf-pt') && this.portraits[b.dataset.type]) { b.querySelectorAll('img.sf-emb-ph').forEach(e => e.remove()); b.insertAdjacentHTML('afterbegin', sfPT(this.portraits[b.dataset.type], ' draggable="false"')); sfPTpaint(b, t => this.portraits[t]); } this.selKey = ''; };
    this.makeBase(); this.makeButtons(); this.bindMinimap(); this.drawMinimap();
    { const K = HMK(); if (K) { K.hudBoot($('hud')).then(() => K.slideUpCommandCard($('sidebar'), { buttons: '.pbtn', cols: 6 })); } audio.play('hud_boot'); setTimeout(() => audio.play('minimap_scan'), 400); } // draw once now: slow first frames (WebGL2 backend warm-up) left it blank
  }
  resize() { this.ov.width = innerWidth; this.ov.height = innerHeight; }
  scale() { if (matchMedia('(max-width: 900px), (pointer: coarse)').matches) { document.documentElement.style.removeProperty('--s'); return; } document.documentElement.style.setProperty('--s', Math.max(0.62, Math.min(1.4, Math.min(innerHeight / 1080, innerWidth / 1920 * 1.12))).toFixed(3)); }
  alert(text, kind = '', pos = null) { // HUD alert (kit: slides in from the right with snap, holds 2.5 s) + alert_in sound; attack alerts ping the minimap
    const st = $('alerts'), a = document.createElement('div'); a.className = 'alert ' + kind; a.innerHTML = `<i class="ai"></i><span>${text}</span>`; st.prepend(a);
    while (st.children.length > 4) st.lastChild.remove();
    const K = HMK(); if (K) K.alert(a, { hold: 2500, remove: true }); else setTimeout(() => a.remove(), 3000);
    audio.play('alert_in');
    if (pos) { const box = $('mmPings'), W = box.clientWidth, H = box.clientHeight; if (K) K.pingMinimap((pos.x + MAP / 2) / MAP * W, (pos.z + MAP / 2) / MAP * H, box); audio.play('minimap_ping'); }
  }
  denyPlace() { const K = HMK(), b = this.btns[this.g.placing]; if (K && b) K.denyShake(b.querySelector('.cost') || b); audio.play('place_deny'); }
  tipHTML(type) {
    const g = this.g, me = g.me, ut = g.unitTable(), isU = !!ut[type], d = isU ? g.tdefs[me].unit[type] : g.bdef(me, type), bio = BIO[type] || {};
    const why = isU ? g.unitWhy(me, type) : g.reqWhy(me, type), short = g.teams[me].credits < d.cost;
    const st = isU ? [d.hp && `HP ${d.hp}`, d.dmg && `DMG ${Math.round(d.dmg)}`, d.range && `RNG ${d.range}`, d.speed && `SPD ${d.speed.toFixed(1)}`] : [d.hp && `HP ${d.hp}`, d.power && `Power ${d.power > 0 ? '+' : ''}${d.power}`, d.dmg && `DMG ${d.dmg}`];
    return `<h3><span>${d.name}</span><span class="c">$${d.cost}</span></h3><div class="r">${bio.role || (isU ? 'Unit' : 'Structure')}${d.time ? ` · ${(+d.time).toFixed(d.time < 10 ? 1 : 0)}s` : ''}</div><p>${st.filter(Boolean).join(' · ')}</p>${bio.text ? `<p>${bio.text}</p>` : ''}${why ? `<div class="why">${why}</div>` : short ? `<div class="why">Needs $${d.cost}</div>` : ''}${isU ? '<div class="sf-hotkeys"><b>Click</b> queue · <b>Right-click</b> cancel · <b>Right-click</b> ground with the building selected: rally</div>' : ''}`;
  }
  bindTips() { // 250 ms hover delay (motion token), tooltip sound, credits only
    const tip = $('tip'); let tmr = 0, cur = null;
    const hide = () => { clearTimeout(tmr); cur = null; tip.classList.remove('is-open'); };
    document.addEventListener('pointerover', e => {
      const b = e.target.closest && e.target.closest('.pbtn'); if (e.pointerType === 'touch') return;
      if (!b) { if (cur) hide(); return; } if (b === cur) return; hide(); cur = b;
      if (!b.dataset.type) return; tip.innerHTML = this.tipHTML(b.dataset.type); const r = b.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
      tip.style.left = Math.max(8, Math.min(innerWidth - tw - 8, r.left + r.width / 2 - tw / 2)) + 'px'; tip.style.top = Math.max(8, r.top - th - 8) + 'px';
      tip.classList.add('is-open'); // kit: .hm-tip.is-open fades in after its own 250 ms delay
      tmr = setTimeout(() => { if (cur === b) audio.play('tooltip'); }, 250);
    });
    document.addEventListener('pointerdown', hide, true);
  }
  makeBase() {
    const c = document.createElement('canvas'); c.width = c.height = 200; const x = c.getContext('2d'), img = x.createImageData(200, 200);
    for (let j = 0; j < 200; j++) for (let i = 0; i < 200; i++) {
      const wx = i / 200 * MAP - MAP / 2, wz = j / 200 * MAP - MAP / 2, h = heightAt(wx, wz), col = h < -2.2 ? [0.16, 0.36, 0.54] : colorAt(h, wx, wz), k = (j * 200 + i) * 4;
      img.data[k] = col[0] * 255; img.data[k + 1] = col[1] * 255; img.data[k + 2] = col[2] * 255; img.data[k + 3] = 255;
    }
    x.putImageData(img, 0, 0); this.base = c;
  }
  makeButtons() {
    this.btns = {};
    const g = this.g, R = g.raceOf(g.me), ut = g.unitTable(), bt = g.buildTable(), lms = g.landmarksTable();
    if (g.isAgesMode) {
      this.bldTypes = ['house', 'lumber_camp', 'mill', 'mining_camp', 'hut_barracks', 'palisade', 'farm', 'market', 'archery', 'wall', 'gate', 'watch_tower', 'dock', 'forge', 'stable', 'siege_workshop', 'castle', 'power', 'refinery', 'barracks', 'factory', 'turret', 'aaturret', 'biofarm', 'vault', 'tc'];
      this.unitTypes = ['worker', 'scout', 'clubman', 'spearman', 'slinger', 'archer', 'swordsman', 'chariot', 'trade_cart', 'legionary', 'horse_archer', 'knight', 'catapult', 'rifle', 'rocket', 'demolition', 'tank', 'harvester', ...R.units.filter(u => ut[u])];
    } else {
      this.unitTypes = ['rifle', 'rocket', 'demolition', 'tank', 'harvester', ...R.units];
      this.bldTypes = ['power', 'refinery', 'biofarm', 'barracks', 'factory', 'vault', 'turret', 'aaturret', 'wall', 'gate'];
    }
    const mk = (parent, type, def, onClick, onRight) => {
      const b = document.createElement('div'); b.className = 'btn pbtn order';
      const ki = KIT_ICON[type] && KIT_ICON[type](this.kit), src = type === 'demolition' ? DEMO_SVG_ICON : (ki ? `assets/ui/icons/${ki}.png` : this.portraits[type]);
      const img = src ? sfPT(src, ' draggable="false"') : (ki ? '' : `<img class="sf-emb-ph" src="assets/ui/emblems/${this.kit}_64.png" alt="" draggable="false" style="opacity:.35;object-fit:contain">`); b.dataset.type = type; b.classList.add('hm-btn');
      const costStr = g.isAgesMode ? formatCost(def.cost) : ('$' + def.cost);
      b.innerHTML = `${img}<div class="clock"></div><div class="hm-cooldown"></div><span class="name${def.name.length > 10 ? ' long' : ''}">${def.name.replace(/^Shapeshifter$/, 'Shape\u00ADshifter')}</span><span class="cost${g.isAgesMode ? ' multi' : ''}">${costStr}</span><span class="q"></span><div class="prog"></div>`;
      b.onclick = () => { const cost = (ut[type] ? g.tdefs[g.me].unit[type] : g.bdef(g.me, type)).cost; if (!g.canAfford(g.me, cost)) { const K = HMK(); if (K) K.denyShake(b.querySelector('.cost')); audio.play('place_deny'); } onClick(); }; if (onRight) b.oncontextmenu = e => { e.preventDefault(); onRight(); };
      if (ut[type] && ut[type].race) b.classList.add('race');
      $(parent).appendChild(b); sfPTpaint(b, t => this.portraits[t]); this.btns[type] = b;
    };
    for (const t of [...lms, 'wonder']) mk('ageBtns', t, bt[t], () => g.startPlacing(t));
    for (const t of this.bldTypes) mk('buildBtns', t, g.bdef(g.me, t), () => g.startPlacing(t));
    for (const t of this.unitTypes) mk('unitBtns', t, { ...ut[t], name: g.tdefs[g.me].unit[t].name, cost: g.tdefs[g.me].unit[t].cost }, () => g.queueUnit(t), () => g.command({ c: 'cancel', type: t }));
    if (g.isSpaceMode) { const sb = $('sidebar'); if (sb) sb.style.display = 'none'; }
  }
  onAge() { const eras = this.g.agesTable(), a = eras[this.g.teams[this.g.me].age || 0], K = HMK();
    if (this.g.isAgesMode) $('ageName').textContent = a.name;
    if (K) { K.ageBanner(this.g.isAgesMode ? a.name.toUpperCase() : `${a.name.toUpperCase()} AGE`, this.kit, { sub: 'New units and structures unlocked' }); K.slideUpCommandCard($('sidebar'), { buttons: '.pbtn', cols: 6 }); }
    audio.play('age_slam'); setTimeout(() => audio.play('age_wipe'), 80 + 600 + 1800);
    this.alert(`${a.name}${this.g.isAgesMode ? '' : ' Age'} reached`, 'good'); const n = this.btns.tank && this.btns.tank.querySelector('.name'); if (n && this.g.tdefs[this.g.me].unit.tank) n.textContent = this.g.tdefs[this.g.me].unit.tank.name;
    for (const t of this.unitTypes) { const c = this.btns[t] && this.btns[t].querySelector('.cost'); if (c && this.g.tdefs[this.g.me].unit[t]) c.textContent = this.g.isAgesMode ? formatCost(this.g.tdefs[this.g.me].unit[t].cost) : ('$' + this.g.tdefs[this.g.me].unit[t].cost); } }
  bindMinimap() {
    const toWorld = e => { const r = this.mm.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * MAP - MAP / 2, z: (e.clientY - r.top) / r.height * MAP - MAP / 2 }; };
    let down = false;
    this.mm.addEventListener('contextmenu', e => e.preventDefault());
    this.mm.addEventListener('mousedown', e => {
      const p = toWorld(e);
      if (e.button === 0) { down = true; this.g.camTarget.set(p.x, 0, p.z); }
      else if (e.button === 2) this.g.orderAt(0, 0, { x: p.x, y: heightAt(p.x, p.z), z: p.z });
    });
    this.mm.addEventListener('mousemove', e => { if (down) { const p = toWorld(e); this.g.camTarget.set(p.x, 0, p.z); } });
    window.addEventListener('mouseup', () => { down = false; });
  }
  update(dt) {
    const g = this.g; this.t += dt; this.mmT += dt;
    if (this.mmT > 0.25) { this.mmT = 0; this.drawMinimap(); }
    if (this.t < 0.15) return; this.t = 0;
    const me = g.me, tm = g.teams[me], pw = g.power(me);
    $('points').textContent = profile.data.points; $('mpts').textContent = g.matchPoints ? `(+${g.matchPoints})` : '';
    { // credits: kit countUp (400 ms, ease-out) + floating delta, batched every 0.6 s so harvester income doesn't spam
      const cr = Math.floor(tm.credits), el = $('credits'); if (this.crShown === undefined) { this.crShown = cr; el.textContent = cr; }
      this.crT = (this.crT || 0) + 0.15;
      if (cr !== this.crShown && this.crT > 0.6) { this.crT = 0; const K = HMK(), d = cr - this.crShown; if (K) K.countUp(el, this.crShown, cr, { delta: Math.abs(d) >= 25, format: n => String(Math.round(n)) }); else el.textContent = cr; if (d >= 25 && d < 400) audio.play('harvest_chime'); this.crShown = cr; } }
    const lowPow = pw.prod < pw.use;
    $('power').textContent = `${pw.prod - pw.use} (${pw.prod}/${pw.use})`; $('power').style.color = lowPow ? '#f66' : '#7f7';
    if (lowPow !== this._lastLowPow) {
      this._lastLowPow = lowPow;
      const hud = $('hud'); if (hud) hud.dataset.lowPower = lowPow ? 'true' : 'false';
      document.body.dataset.lowPower = lowPow ? 'true' : 'false';
      window.dispatchEvent(new CustomEvent('sf:power-changed', { detail: { prod: pw.prod, use: pw.use, surplus: pw.prod - pw.use, lowPower: lowPow } }));
    }
    const s = Math.floor(g.time); $('clock').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (g.isAgesMode && tm.res) {
      const rw = $('resWood'), rf = $('resFood'), rs = $('resStone'), ro = $('resOre'), rp = $('resPop'), rpw = $('resPopWrap');
      if (rw) rw.textContent = String(Math.floor(tm.res.wood || 0));
      if (rf) rf.textContent = String(Math.floor(tm.res.food || 0));
      if (rs) rs.textContent = String(Math.floor(tm.res.stone || 0));
      if (ro) ro.textContent = String(Math.floor(tm.res.ore || 0));
      const pu = g.popUsed(me), pc = g.popCap(me);
      if (rp) rp.textContent = `${pu}/${pc}`;
      if (rpw) rpw.classList.toggle('is-capped', pu >= pc);
    }
    const cy = !!g.getCY(me), eras = g.agesTable(), bt = g.buildTable(), lms = g.landmarksTable(), age = tm.age || 0;
    for (const t of [...this.bldTypes, ...lms, 'wonder']) {
      const b = this.btns[t], bd = bt[t]; if (!b || !bd) continue;
      if (g.isAgesMode && !bd.landmark && t !== 'wonder') b.style.display = (bd.age || 0) <= age ? '' : 'none';
      const why = g.reqWhy(me, t), ok = cy && g.canAfford(me, bd.cost) && !why;
      b.classList.toggle('dis', !ok); b.classList.toggle('active', g.placing === t);
      b.classList.toggle('locked', why.startsWith('Requires') && why.includes('Age'));
    }
    const next = lms[age], lm = next && g.entities.find(e => !e.dead && e.team === me && e.type === next);
    $('ageName').textContent = g.isAgesMode ? AGES_ERAS[age].name : g.isSpaceMode ? 'ORBITAL SECTOR' : eras[age].name;
    if (age !== this._lastAge) {
      this._lastAge = age;
      const hud = $('hud'); if (hud) hud.dataset.age = String(age);
      document.body.dataset.age = String(age);
      window.dispatchEvent(new CustomEvent('sf:age-changed', { detail: { age, name: eras[age].name } }));
    }
    for (const t of lms) if (this.btns[t]) this.btns[t].style.display = t === next ? '' : 'none';
    if (this.btns.wonder) this.btns.wonder.style.display = age >= (eras.length - 1) ? '' : 'none';
    let prog = '';
    if (lm) { const f = Math.min(1, lm.progress); prog = `→ ${Math.floor(f * 100)}%`; this.btns[next].querySelector('.prog').style.width = f * 100 + '%'; this.btns[next].classList.toggle('building', true); }
    else if (next && this.btns[next]) { this.btns[next].querySelector('.prog').style.width = '0'; this.btns[next].classList.toggle('building', false); }
    $('ageProg').textContent = prog;
    $('ageHint').textContent = next ? `${age + 1}/${eras.length} · build ${bt[next].name} to reach ${eras[age + 1].name}` : `${eras.length}/${eras.length} · build the Wonder and hold it 7:00 to win`;
    for (const t of this.unitTypes) {
      const def = g.tdefs[me].unit[t], b = this.btns[t], q = tm.queues[def.from] || [];
      if (g.isAgesMode) b.style.display = (def.age || 0) <= age ? '' : 'none';
      const why = g.queueWhy(me, t); b.classList.toggle('dis', !!why); b.classList.toggle('locked', why.includes('Age'));
      const n = q.filter(i => i.type === t).length; b.querySelector('.q').textContent = n ? n : '';
      const f = q.length && q[0].type === t ? Math.min(1, q[0].t / def.time) : 0; b.querySelector('.prog').style.width = f * 100 + '%'; b.querySelector('.hm-cooldown').style.setProperty('--cd-angle', (f * 360) + 'deg');
      if (b._f > 0.8 && (f < b._f - 0.5 || !f)) { b.querySelector('.hm-cooldown').animate([{ boxShadow: 'inset 0 0 0 40px var(--acc)', opacity: .9 }, { opacity: 0 }], { duration: 34 }); audio.play('cooldown_ready'); }
      b._f = f; b.classList.toggle('building', !!f);
    }
    // base under attack: any of my buildings lost HP (works on guests too: HP arrives in snapshots)
    for (const b of g.entities) { if (b.dead || b.team !== me || !b.isBuilding) continue; const was = this.hpSeen.get(b); this.hpSeen.set(b, b.hp);
      if (was !== undefined && b.hp < was - 0.5 && g.time - this.atkT > 20 && !b.constructing) { this.atkT = g.time; this.alert('Base under attack', 'bad', b.pos); } }
    const sel = [...g.selected].filter(e => !e.dead), sp = $('selPanel');
    const portrait = e => { if (g.isSpaceMode && !e.isBuilding) return STARSHIP_SVG_ICON; if (e.type === 'demolition') return DEMO_SVG_ICON; if (e.type === 'biofarm') return BIOFARM_SVG_ICON; const ki = KIT_ICON[e.type] && KIT_ICON[e.type](KIT[(g.slots[e.team] && g.slots[e.team].race)] || this.kit); return ki ? `assets/ui/portraits/${ki}.png` : (e.team === g.me ? this.portraits[e.type] : null); };
    const unitCmdsHTML = () => `<div class="sel-cmds" aria-label="Unit commands"><div class="sel-cmds-hdr">Orders</div><button type="button" class="sel-cmd-btn${g.amove ? ' is-active' : ''}" data-cmd="amove" title="Attack-Move (A)"><span class="cmd-k">A</span><span>Attack-Move</span></button><button type="button" class="sel-cmd-btn" data-cmd="stop" title="Stop (S)"><span class="cmd-k">S</span><span>Stop</span></button><button type="button" class="sel-cmd-btn" data-cmd="guard" title="Guard / Hold Position (H)"><span class="cmd-k">H</span><span>Guard</span></button></div>`;
    const bldCmdsHTML = e => {
      const damaged = !e.constructing && e.hp < e.maxHp - 0.5;
      const repCost = damaged ? Math.max(10, Math.round((1 - e.hp / e.maxHp) * (e.def.cost || 200) * 0.45)) : 0;
      const canSell = e.type !== 'cy' && (e.def.cost || 0) > 0;
      const refund = Math.round((e.def.cost || 0) * 0.5);
      return `<div class="sel-cmds" aria-label="Structure commands"><div class="sel-cmds-hdr">Structure</div><button type="button" class="sel-cmd-btn" data-cmd="repair" data-id="${e.id}" ${damaged ? '' : 'disabled'} title="Repair structure"><span>Repair</span><span class="cmd-val">${damaged ? '$' + repCost : 'Full'}</span></button>${canSell ? `<button type="button" class="sel-cmd-btn sel-cmd-danger" data-cmd="sell" data-id="${e.id}" title="Sell structure for 50% refund"><span>Sell</span><span class="cmd-val">+$${refund}</span></button>` : '<div class="sel-cmd-note">Core Command</div>'}</div>`;
    };
    let html = '';
    if (sel.length === 1) {
      const e = sel[0];
      const bio = BIO[e.type] || {}, d = e.def, src = portrait(e), pimg = src ? sfPT(src, ' class="hm-xfade"') : `<div class="enemy" style="color:${TEAM_CSS[e.team]}">?</div>`;
      const hpF = Math.max(0, e.hp / e.maxHp), S = (k, v) => `<span>${k} <b>${v}</b></span>`;
      const stats = [S('HP', `${Math.ceil(e.hp)}/${e.maxHp}`)];
      if (e.isBuilding) { if (d.turret) stats.push(S('DMG', d.dmg), S('RNG', d.range), `<span>${d.aa ? 'air only' : 'ground only'}</span>`); if (e.powered === false) stats.push('<span style="color:var(--bad)">NO POWER</span>'); if (d.power) stats.push(S('Power', (d.power > 0 ? '+' : '') + d.power)); if (d.cost > 0) stats.push(S('$', d.cost)); }
      else { if (e.shieldMax) stats.push(S('Shield', `${Math.ceil(e.shield)}/${e.shieldMax}`)); if (d.dmg) stats.push(S('DMG', Math.round(d.dmg)), S('RNG', d.range)); stats.push(S('SPD', d.speed.toFixed(1))); if (d.cost > 0) stats.push(S('$', d.cost)); }
      const meta = e.isBuilding ? (e.constructing ? `Building ${Math.floor(e.progress * 100)}%` : 'Operational') : `Mood: ${e.mood} · agg ${e.traits.aggression.toFixed(2)} / cau ${e.traits.caution.toFixed(2)} / greed ${e.traits.greed.toFixed(2)}` + (e.type === 'harvester' ? ` · Cargo ${Math.floor(e.cargo)}/${e.def.cap}` : '');
      const cmds = e.team === me ? (e.isBuilding ? bldCmdsHTML(e) : (e.type !== 'harvester' ? unitCmdsHTML() : '')) : '';
      const dispName = (g.isSpaceMode && !e.isBuilding) ? (e.type === 'tank' ? 'Assault Corvette' : 'Starfighter') : d.name;
      const dispRole = (g.isSpaceMode && !e.isBuilding) ? (e.type === 'tank' ? 'CORVETTE' : 'ORBITAL INTERCEPTOR') : (bio.role || '') + (e.evoTier > 1 ? ` · TIER ${e.evoTier} EVOLVED` : '');
      html = `<div class="selcard"><div class="pf">${pimg}</div><div class="selmain"><h2 style="color:${e.team === g.me ? 'var(--text)' : TEAM_CSS[e.team]}">${dispName}</h2><div class="role">${dispRole}</div><div class="hpbar"><i style="width:${hpF * 100}%;background:${hpF > 0.6 ? 'var(--good)' : hpF > 0.3 ? 'var(--warn)' : 'var(--bad)'}"></i></div>${e.shieldMax ? `<div class="hpbar sh"><i style="width:${(e.shield || 0) / e.shieldMax * 100}%"></i></div>` : ''}<div class="stats">${stats.join('')}</div><div class="selmeta">${meta}</div><div class="flavor">${bio.text || ''}</div></div>${cmds}</div>`;
    } else if (sel.length > 1) {
      const c = {}; sel.forEach(e => { const k = e.type; (c[k] = c[k] || { n: 0, e }).n++; });
      const hasMyCombat = sel.some(e => e.team === me && !e.isBuilding && e.type !== 'harvester');
      html = `<div class="selcard selcard-multi"><div class="selmain"><h2>${sel.length} selected</h2><div class="multi">` + Object.values(c).map(({ n, e }) => { const src = portrait(e); return `<div class="mu" title="${e.def.name}">${src ? sfPT(src) : ''}<b>${n}</b></div>`; }).join('') + `</div></div>${hasMyCombat ? unitCmdsHTML() : ''}</div>`;
    }
    const key = sel.map(e => e.id).join(',');
    if (sp) { sp.classList.toggle('is-hidden', !sel.length); if (sel.length) { sp.style.opacity = ''; sp.style.visibility = ''; } }
    if (key !== this.selKey) { // selection change: card sound + slide up 12px / fade (hud-motion)
      if (sel.length) { audio.play('card'); const K = HMK(); if (K) K.slideUpCommandCard(sp, { buttons: '.mu', cols: 8 }); }
      this.selKey = key;
      window.dispatchEvent(new CustomEvent('sf:selection-changed', { detail: { count: sel.length, ids: sel.map(e => e.id), types: [...new Set(sel.map(e => e.type))] } }));
    }
    if (html && sel.some(e => e.team === me)) { // hotkey hints for what is selected
      const mine = sel.filter(e => e.team === me), units = mine.some(e => !e.isBuilding && e.type !== 'harvester'), prod = mine.some(e => e.isBuilding && (e.type === 'barracks' || e.type === 'factory'));
      const hk = units ? '<b>A</b>+click attack-move · <b>S</b> stop · <b>H</b> hold · <b>Ctrl+1–9</b> set group · <b>Shift+1–9</b> add to group · <b>1–9</b> select (2× centre)' : prod ? '<b>Right-click</b> ground: set rally point' + (mine[0].rally ? ' (set)' : '') : mine.some(e => e.type === 'harvester') ? '<b>Double-click</b> / <b>Ctrl+click</b>: select all harvesters on screen' : '';
      if (hk) html += `<div class="sf-hotkeys">${hk}</div>`;
    }
    if (html) { $('selinfo').innerHTML = html; sfPTpaint($('selinfo'), t => this.portraits[t]); }
    const thought = (g.slots.length > 2 ? g.slots.map((s, i) => `<span style="color:${TEAM_CSS[i]}">■ ${s.name}${g.teams[i].alive ? '' : ' ✖'}</span>`).join(' ') + '<br>' : '') + (g.commander.thoughtHTML || '');
    $('thoughtBody').innerHTML = thought; window.__thoughtHTML = thought;
  }
  drawMinimap() {
    const g = this.g, c = this.mctx, W = 200, s = W / MAP, P = v => [(v.x + MAP / 2) * s, (v.z + MAP / 2) * s];
    c.drawImage(this.base, 0, 0);
    c.fillStyle = '#ffd23a'; for (const o of g.ore) { if (o.amount <= 0) continue; const [x, y] = P(o.pos); c.fillRect(x - 1, y - 1, 2, 2); }
    if (g.oreFields) { // regrowing fields: a pulsing ring, brighter and wider where regrowth is stronger (centre)
      const ph = 0.5 + 0.5 * Math.sin(performance.now() / 420);
      for (const F of g.oreFields) { if (!F.growing) continue; const [x, y] = P(F), k = F.rate / Math.max(...g.oreFields.map(f => f.rate)); c.strokeStyle = `rgba(120,255,200,${(0.45 + 0.5 * k) * (0.55 + 0.45 * ph)})`; c.lineWidth = 1 + k; c.beginPath(); c.arc(x, y, 9 * s * (1.05 + 0.12 * ph) + 1, 0, Math.PI * 2); c.stroke(); }
    }
    if (g.fog) g.fog.drawMinimap(c, W);
    for (const e of g.entities) { // race emblem shapes (circle/diamond/shield/hexagon) in the team colour, not plain dots
      if (e.dead || e.fogHidden) continue; const [x, y] = P(e.pos), col = g.selected.has(e) ? '#ffffff' : TEAM_CSS[e.team], kit = KIT[g.slots[e.team] && g.slots[e.team].race] || 'avian';
      if (e.isBuilding) { const r = Math.max(2.5, e.r * s); c.fillStyle = 'rgba(0,0,0,.7)'; c.fillRect(x - r - 1, y - r - 1, r * 2 + 2, r * 2 + 2); c.fillStyle = col; c.fillRect(x - r, y - r, r * 2, r * 2); const sp = r >= 4 && emblemSprite(kit, '#000000', 16); if (sp) c.drawImage(sp, x - r * .7, y - r * .7, r * 1.4, r * 1.4); continue; }
      const sp = emblemSprite(kit, col, 16); if (sp) c.drawImage(sp, x - 4, y - 4, 8, 8); else { c.fillStyle = col; c.fillRect(x - 1.5, y - 1.5, 3, 3); }
    }
    const t = g.camTarget, hw = g.camDist * 0.75 * s, hh = g.camDist * 0.45 * s, [cx, cy] = P(t);
    c.strokeStyle = '#fff'; c.strokeRect(cx - hw, cy - hh * 1.4, hw * 2, hh * 2);
  }
  drawOverlay() {
    const g = this.g, c = this.octx; c.clearRect(0, 0, this.ov.width, this.ov.height);
    const now = performance.now(), reduce = window.HudMotion && HudMotion.reduced();
    for (const e of g.entities) {
      if (e.dead || e.fogHidden || (!g.selected.has(e) && e.hp >= e.maxHp)) continue;
      const p = g.project(e.pos, e.isBuilding ? 4.5 : 2.2); if (p.z > 1 || p.x < 0 || p.x > innerWidth || p.y < 0 || p.y > innerHeight) continue;
      // HP plate: dark backing, team-colour tab, segmented fill (one tick per 100 HP), shield strip for Orbs
      const w = e.isBuilding ? 64 : 38, h = e.isBuilding ? 6 : 5, f = Math.max(0, e.hp / e.maxHp), x0 = Math.round(p.x - w / 2), y0 = Math.round(p.y);
      c.fillStyle = 'rgba(6,10,16,0.82)'; c.fillRect(x0 - 2, y0 - 2, w + 4, h + 4);
      c.fillStyle = TEAM_CSS[e.team]; c.fillRect(x0 - 2, y0 - 2, 3, h + 4);
      // damage ghost: the bar drops at once; a white 70% segment holds the old value 150 ms, then drains over 400 ms (ease-out cubic);
      // a hit during the drain restarts the drain from the white bar's current value
      const G = e._ghost || (e._ghost = { from: 1, to: 1, t0: -1e9, last: 1 }); let gv = ghostAt(G, now); // units start at full HP
      if (f < G.last - 1e-4) { const draining = now - G.t0 > 150 && gv > G.to + 1e-4; G.from = gv > f ? gv : G.last; G.to = f; G.t0 = draining ? now - 150 : (now - G.t0 < 150 ? G.t0 : now); gv = ghostAt(G, now); }
      else if (f > G.last + 1e-4) { G.from = G.to = gv = f; }
      G.last = f;
      if (!reduce && gv > f + 1e-3) { c.fillStyle = 'rgba(255,255,255,0.7)'; c.fillRect(x0 + 2 + (w - 2) * f, y0, (w - 2) * (gv - f), h); }
      c.fillStyle = f > 0.6 ? '#46e85a' : f > 0.3 ? '#f0c23a' : '#f0483a'; c.fillRect(x0 + 2, y0, (w - 2) * f, h);
      c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(x0 + 2, y0, (w - 2) * f, 1);
      if (e.maxHp <= 2000) { c.fillStyle = 'rgba(6,10,16,0.55)'; for (let k = 100; k < e.maxHp; k += 100) c.fillRect(x0 + 2 + Math.round((w - 2) * k / e.maxHp), y0, 1, h); }
      if (e.shieldMax) { c.fillStyle = '#5cc8ff'; c.fillRect(x0 + 2, y0 - 4, (w - 2) * (e.shield || 0) / e.shieldMax, 2); }
      if (e.type === 'harvester' && e.cargo > 0) { c.fillStyle = '#fd3'; c.fillRect(x0 + 2, y0 + h + 1, (w - 2) * e.cargo / e.def.cap, 2); }
    }
    if (g.drag) { const d = g.drag; c.strokeStyle = '#6f6'; c.lineWidth = 1; c.strokeRect(d.x0, d.y0, d.x1 - d.x0, d.y1 - d.y0); }
  }
  showEnd(win, pts = 0, winner = -1) {
    const g = this.g, neutral = win === null, sl = g.slots[winner], R = sl && RACES[sl.race];
    const restart = () => { const f = id => document.getElementById(id) || {}; try { sessionStorage.setItem('sf_autostart', 'sp'); sessionStorage.setItem('sf_autoopts', JSON.stringify({ race: f('raceSel').value, aiCount: f('aiCount').value, disasters: !!f('disastersOn').checked, name: f('playerName').value })); } catch (e) {} location.reload(); };
    const canRestart = g.mode === 'sp' && !!document.getElementById('raceSel');
    if (!window.SfEndScreen) {
      const m = $('msg'); m.style.display = 'block'; m.style.color = neutral ? '#ddd' : win ? '#7f7' : '#f66';
      m.innerHTML = SF_LOGO + (neutral ? (winner >= 0 ? `${(R ? R.name : g.teamName(winner)).toUpperCase()} WINS` : 'DRAW') : win ? 'VICTORY' : 'DEFEAT') + '<button class="big sf-end-btn" id="sfEndMenu" data-sf-action="main-menu" onclick="location.reload()">&#9664; Main menu</button>';
      return;
    }
    const tm = g.teams[g.me] || {}, secs = Math.floor(g.time || 0), dur = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    const bldStanding = g.entities.filter(e => !e.dead && e.isBuilding && e.team === g.me).length;
    const bldTotal = Math.max(g.buildingsBuilt || 0, bldStanding);
    const creditsStat = Math.floor(tm.earned || tm.credits || 0);
    const stats = neutral ? [] : [
      { label: 'Match Time', value: dur },
      { label: 'Kills', value: g.kills || 0 },
      { label: 'Units Built', value: g.unitsBuilt || 0 },
      { label: 'Buildings', value: bldTotal },
      { label: 'Credits', value: creditsStat, prefix: '$' },
      { label: 'Score', value: pts || 0, prefix: '+' },
    ];
    window.SfEndScreen.show({
      result: neutral ? 'neutral' : win ? 'victory' : 'defeat',
      title: neutral ? (winner >= 0 ? (R ? R.name : g.teamName(winner)) + ' wins' : 'Draw') : undefined,
      accent: neutral && winner >= 0 ? TEAM_CSS[winner] : undefined,
      sub: neutral ? (winner >= 0 ? g.teamName(winner) : 'No team left standing') : (win ? 'Enemy command neutralized' : 'Command nexus lost'),
      badge: neutral ? undefined : `${g.raceOf(g.me).name} · ${String(g.difficulty || "normal").toUpperCase()} · ${g.agesTable()[tm.age || 0].name}${g.isAgesMode ? '' : ' Age'}`,
      stats,
      logoHtml: SF_LOGO,
      actions: [{ id: 'restart', label: 'Play Again', primary: true }, { id: 'menu', label: 'Main Menu' }].filter(a => a.id !== 'restart' || canRestart),
      onSelect: id => id === 'restart' ? restart() : location.reload(),
    });
  }

}
const SF_LOGO = '<div class="sf-logo sf-end" role="img" aria-label="STARFALL"><div class="sf-in"><picture><source srcset="assets/branding/starfall_logo.webp" type="image/webp"><img src="assets/branding/starfall_logo_2048.png" alt="" width="1600" height="325" decoding="async"></picture><span class="sf-sweep" aria-hidden="true"></span></div></div>';
function ghostAt(G, now) { const dt = now - G.t0; if (dt < 150) return G.from; const k = Math.min(1, (dt - 150) / 400); return G.from + (G.to - G.from) * (1 - Math.pow(1 - k, 3)); }

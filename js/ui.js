import { BUILD, UNIT, TEAM_CSS, TEAM_NAMES } from './defs.js';
import { profile } from './profile.js';
import { renderPortraits, BIO } from './portraits.js';
import { MAP, heightAt, colorAt } from './terrain.js';
import { PLANETS, RES } from './planets.js';
const BLD = ['power', 'refinery', 'barracks', 'factory', 'spaceport', 'turret', 'outpost'], UNT = ['rifle', 'rocket', 'tank', 'harvester', 'cryo', 'ptank', 'ship'];
const $ = id => document.getElementById(id);

export class UI {
  constructor(g) {
    this.g = g; this.ov = $('overlay'); this.octx = this.ov.getContext('2d');
    this.mm = $('minimap'); this.mctx = this.mm.getContext('2d'); this.t = 0; this.mmT = 0;
    $('renderer').textContent = g.rendererName;
    this.portraits = renderPortraits(g.renderer, g.me, t => t === 'tank' ? (g.tdefs[g.me].unit.tank.tier || 0) : 0);
    this.bases = {}; this.makeBase(); this.makeButtons(); this.bindMinimap();
  }
  resize() { this.ov.width = innerWidth; this.ov.height = innerHeight; }
  toast(t) { const el = $('toast'); if (!el) return; el.textContent = t; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); }
  flash(t) { this.toast(t); }
  planetChanged() {
    const pl = this.g.viewPl, P = PLANETS[pl]; this.makeBase();
    const el = $('planetName'); if (el) { el.textContent = P.name; el.style.color = P.ui; }
  }
  makeBase() {
    const pl = this.g.viewPl || 0; if (this.bases[pl]) { this.base = this.bases[pl]; return; }
    const wl = PLANETS[pl].water, wc = [(wl.color >> 16 & 255) / 255, (wl.color >> 8 & 255) / 255, (wl.color & 255) / 255];
    const c = document.createElement('canvas'); c.width = c.height = 200; const x = c.getContext('2d'), img = x.createImageData(200, 200);
    for (let j = 0; j < 200; j++) for (let i = 0; i < 200; i++) {
      const wx = i / 200 * MAP - MAP / 2, wz = j / 200 * MAP - MAP / 2, h = heightAt(wx, wz), col = h < wl.level ? wc : colorAt(h, wx, wz), k = (j * 200 + i) * 4;
      img.data[k] = col[0] * 255; img.data[k + 1] = col[1] * 255; img.data[k + 2] = col[2] * 255; img.data[k + 3] = 255;
    }
    x.putImageData(img, 0, 0); this.base = this.bases[pl] = c;
  }
  makeButtons() {
    this.btns = {};
    const mk = (parent, type, def, onClick, onRight) => {
      const b = document.createElement('div'); b.className = 'btn pbtn';
      const img = this.portraits[type] ? `<img src="${this.portraits[type]}" alt="">` : '';
      const rc = Object.entries(def.res || {}).map(([k, v]) => `<span class="rc">${RES[k].icon}${v}</span>`).join('');
      b.innerHTML = `${img}<div class="clock"></div><span class="name">${def.name}</span><span class="cost">$${def.cost}${rc}</span><span class="q"></span><div class="prog"></div>`;
      b.onclick = onClick; if (onRight) b.oncontextmenu = e => { e.preventDefault(); onRight(); };
      $(parent).appendChild(b); this.btns[type] = b;
    };
    for (const t of BLD) mk('buildBtns', t, BUILD[t], () => this.g.startPlacing(t));
    for (const t of UNT) mk('unitBtns', t, { ...UNIT[t], name: this.g.tdefs[this.g.me].unit[t].name }, () => this.g.command({ c: 'queue', type: t }), () => this.g.command({ c: 'cancel', type: t }));
  }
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
    $('credits').textContent = Math.floor(tm.credits);
    for (const k of ['ice', 'plasma', 'metals']) { const el = $('r_' + k); if (el) el.textContent = Math.floor(tm.res[k]); }
    const dm = $('dom'); if (dm) { const n = g.controlled(me); dm.textContent = `${n}/2` + (g.dom[me] ? ` ${Math.max(0, 90 - g.dom[me])}s` : ''); }
    $('power').textContent = `${pw.prod - pw.use} (${pw.prod}/${pw.use})`; $('power').style.color = pw.prod >= pw.use ? '#7f7' : '#f66';
    const s = Math.floor(g.time); $('clock').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    const cy = !!g.getCY(me);
    for (const t of BLD) {
      const b = this.btns[t], rule = g.placeRule(me, t, g.viewPl), ok = !rule && g.canAfford(me, t) && g.reqMet(me, t);
      b.classList.toggle('dis', !ok); b.classList.toggle('active', g.placing === t);
      b.title = rule || (BUILD[t].req && !g.reqMet(me, t) ? `Requires ${BUILD[BUILD[t].req].name}` : (!g.canAfford(me, t) ? 'Cannot afford: ' + g.costLabel(g.costOf(me, t)) : ''));
    }
    for (const t of UNT) {
      const def = UNIT[t], b = this.btns[t], q = tm.queues[def.from];
      b.classList.toggle('dis', !g.producer(me, def.from) || !g.canAfford(me, t));
      if (t === 'ship') b.querySelector('.cost').innerHTML = g.costLabel(g.costOf(me, 'ship')).replace(/ (\S+)/g, ' <span class="rc">$1</span>');
      const n = q.filter(i => i.type === t).length; b.querySelector('.q').textContent = n ? n : '';
      const f = q.length && q[0].type === t ? Math.min(1, q[0].t / def.time) : 0; b.querySelector('.prog').style.width = f * 100 + '%'; b.querySelector('.clock').style.height = f ? (100 - f * 100) + '%' : '0'; b.classList.toggle('building', !!f);
      b.title = g.producer(me, def.from) ? (g.canAfford(me, t) ? '' : 'Cannot afford: ' + g.costLabel(g.costOf(me, t))) : `Requires ${BUILD[def.from].name}`;
    }
    const sel = [...g.selected].filter(e => !e.dead);
    let html = 'Nothing selected';
    if (sel.length === 1) {
      const e = sel[0];
      const bio = BIO[e.type] || {}, d = e.def, pimg = this.portraits[e.type] && (e.team === g.me || !g.hostile(g.me, e.team) || g.isFaction(e.team)) ? `<img class="sel-portrait" src="${this.portraits[e.type]}" alt="">` : `<div class="sel-portrait enemy" style="border-color:${TEAM_CSS[g.cidx(e.team)]}">?</div>`;
      const hpF = Math.max(0, e.hp / e.maxHp);
      const cl = g.costLabel({ cr: d.cost, res: d.res || {} });
      const stats = e.isBuilding ? `HP ${Math.ceil(e.hp)}/${e.maxHp} · Power ${d.power > 0 ? '+' : ''}${d.power} · ${d.dmg ? `DMG ${d.dmg} · RNG ${d.range} · ` : ''}${cl}` : `HP ${Math.ceil(e.hp)}/${e.maxHp} · ${d.dmg ? `DMG ${Math.round(d.dmg)} · RNG ${d.range} · ` : ''}SPD ${d.speed.toFixed(1)} · ${cl}`;
      html = `<div class="selcard">${pimg}<div><b style="color:${TEAM_CSS[g.cidx(e.team)]}">${d.name}</b>${e.team !== g.me ? ` <small>(${g.slots[e.team].name})</small>` : ''}<div class="role">${bio.role || ''}</div><div class="hpbar"><i style="width:${hpF * 100}%;background:${hpF > 0.6 ? '#3e3' : hpF > 0.3 ? '#ec3' : '#e33'}"></i></div></div></div><div class="stats">${stats}</div><div class="flavor">${bio.text || ''}</div>`;
      if (e.isBuilding) html += e.constructing ? `Building ${Math.floor(e.progress * 100)}%` : 'Operational';
      else if (e.type === 'ship') html += e.team === g.me ? `<button class="shipbtn" onclick="game.galaxy.toggle(true)">🌌 Open star map to launch</button><br>Carries up to 10 nearby troops.` : 'Spaceship';
      else html += `Mood: ${e.mood}<br>Traits: agg ${e.traits.aggression.toFixed(2)} / cau ${e.traits.caution.toFixed(2)} / greed ${e.traits.greed.toFixed(2)}` + (e.type === 'harvester' ? `<br>Cargo ${Math.floor(e.cargo)}/${e.def.cap}` : '');
    } else if (sel.length > 1) {
      const c = {}; sel.forEach(e => c[e.def.name] = (c[e.def.name] || 0) + 1);
      html = `${sel.length} selected<br>` + Object.entries(c).map(([k, v]) => `${v}× ${k}`).join('<br>');
    }
    $('selinfo').innerHTML = html;
    $('thoughtBody').innerHTML = g.slots.map((s, i) => `<span style="color:${TEAM_CSS[g.cidx(i)]}">■ ${s.name}${g.teams[i].alive ? '' : ' ✖'}${g.allies[i] === g.me ? ' 🤝' : ''}</span>`).join(' ') + '<br>' + (g.commander.thoughtHTML || '') + Object.values(g.commanders).filter(c => c.pl).map(c => '<br>' + c.thoughtHTML).join('');
  }
  drawMinimap() {
    const g = this.g, c = this.mctx, W = 200, s = W / MAP, P = v => [(v.x + MAP / 2) * s, (v.z + MAP / 2) * s];
    c.drawImage(this.base, 0, 0);
    c.fillStyle = RES[PLANETS[g.viewPl].res].color; for (const o of g.ore) { if (o.amount <= 0 || o.pl !== g.viewPl) continue; const [x, y] = P(o.pos); c.fillRect(x - 1, y - 1, 2, 2); }
    for (const e of g.entities) {
      if (e.dead || e.pl !== g.viewPl) continue; const [x, y] = P(e.pos);
      c.fillStyle = g.selected.has(e) ? '#fff' : TEAM_CSS[g.cidx(e.team)];
      const r = e.isBuilding ? e.r * s : 1.5; c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const t = g.camTarget, hw = g.camDist * 0.75 * s, hh = g.camDist * 0.45 * s, [cx, cy] = P(t);
    c.strokeStyle = '#fff'; c.strokeRect(cx - hw, cy - hh * 1.4, hw * 2, hh * 2);
  }
  drawOverlay() {
    const g = this.g, c = this.octx; c.clearRect(0, 0, this.ov.width, this.ov.height);
    for (const e of g.entities) {
      if (e.dead || e.pl !== g.viewPl || (!g.selected.has(e) && e.hp >= e.maxHp)) continue;
      const p = g.project(e.pos, e.isBuilding ? 4.5 : 2.2); if (p.z > 1 || p.x < 0 || p.x > innerWidth || p.y < 0 || p.y > innerHeight) continue;
      const w = e.isBuilding ? 44 : 24, f = Math.max(0, e.hp / e.maxHp);
      c.fillStyle = '#000'; c.fillRect(p.x - w / 2 - 1, p.y - 1, w + 2, 5);
      c.fillStyle = f > 0.6 ? '#3e3' : f > 0.3 ? '#ec3' : '#e33'; c.fillRect(p.x - w / 2, p.y, w * f, 3);
      if (e.type === 'harvester' && e.cargo > 0) { c.fillStyle = '#fd3'; c.fillRect(p.x - w / 2, p.y + 4, w * e.cargo / e.def.cap, 2); }
    }
    if (g.drag) { const d = g.drag; c.strokeStyle = '#6f6'; c.lineWidth = 1; c.strokeRect(d.x0, d.y0, d.x1 - d.x0, d.y1 - d.y0); }
  }
  showEnd(win, pts = 0) {
    const m = $('msg'); m.style.display = 'block'; m.style.color = win ? '#7f7' : '#f66';
    m.innerHTML = (win ? (this.g.winBy === 'dominion' ? 'DOMINION VICTORY' : 'VICTORY') : 'DEFEAT') + `<div class="endpts">+${pts} points earned · ${this.g.kills} kills</div><button onclick="location.reload()">Main menu</button>`;
  }
}

// Galaxy / star map: planets, ownership, fleets in transit, and the launch / view / ally actions.
import { PLANETS, RES } from './planets.js';
import { TEAM_CSS } from './defs.js';
import { DOMINION_T } from './game.js';

export class Galaxy {
  constructor(g) {
    this.g = g; this.open = false; this.sel = 1; this.t = 0;
    const el = this.el = document.createElement('div'); el.id = 'galaxy';
    el.innerHTML = `<canvas></canvas><div class="gtitle">STAR MAP · KEPLER REACH</div><button class="gclose">✕</button><div class="gpanel"></div><div class="ghelp">Click a planet. Build a Spaceport and a Spaceship at home, gather troops around the ship, then launch. Found a Colony Outpost on arrival, conquer or ally the local faction. Control 2 off-world planets for ${DOMINION_T}s for a Dominion victory.</div>`;
    document.body.appendChild(el);
    this.cv = el.querySelector('canvas'); this.ctx = this.cv.getContext('2d'); this.panel = el.querySelector('.gpanel');
    el.querySelector('.gclose').onclick = () => this.toggle(false);
    this.cv.addEventListener('pointerdown', e => {
      const p = this.hit(e.clientX, e.clientY); if (p >= 0) { this.sel = p; this.renderPanel(); this.draw(); }
    });
    const b = document.getElementById('galaxyBtn'); if (b) b.onclick = () => this.toggle();
    this.stars = Array.from({ length: 420 }, () => [Math.random(), Math.random(), Math.random()]);
  }
  toggle(v = !this.open) {
    this.open = v; this.el.classList.toggle('open', v);
    if (v) { this.sel = this.g.viewPl || 1; this.resize(); this.renderPanel(); this.draw(); }
  }
  resize() { this.cv.width = innerWidth; this.cv.height = innerHeight; }
  pos(P) { const W = this.cv.width, H = this.cv.height, w = Math.min(W - (W > 900 ? 340 : 0), W); return [P.gx * w * 0.9 + w * 0.05, P.gy * H * 0.8 + H * 0.08]; }
  hit(x, y) { for (let i = 0; i < PLANETS.length; i++) { const [px, py] = this.pos(PLANETS[i]); if (Math.hypot(px - x, py - y) < PLANETS[i].size + 16) return i; } return -1; }
  update(dt) { this.t += dt; this.acc = (this.acc || 0) + dt; this.draw(); if (this.acc > 0.5) { this.acc = 0; this.renderPanel(); } }
  ownerName(o) { return o == null ? 'Unclaimed' : this.g.slots[o].name; }
  draw() {
    const g = this.g, c = this.ctx, W = this.cv.width, H = this.cv.height, t = this.t;
    c.clearRect(0, 0, W, H);
    for (const [x, y, b] of this.stars) { c.globalAlpha = 0.3 + 0.7 * b * (0.7 + 0.3 * Math.sin(t * 2 + b * 30)); c.fillStyle = '#fff'; c.fillRect(x * W, y * H, b > 0.9 ? 2 : 1, b > 0.9 ? 2 : 1); }
    c.globalAlpha = 1;
    // hyperspace lanes from home
    const [hx, hy] = this.pos(PLANETS[0]);
    c.setLineDash([6, 8]); c.strokeStyle = 'rgba(120,180,255,0.35)'; c.lineWidth = 1.5;
    for (let i = 1; i < PLANETS.length; i++) { const [x, y] = this.pos(PLANETS[i]); c.beginPath(); c.moveTo(hx, hy); c.lineTo(x, y); c.stroke(); for (let j = i + 1; j < PLANETS.length; j++) { const [x2, y2] = this.pos(PLANETS[j]); c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y2); c.stroke(); } }
    c.setLineDash([]);
    PLANETS.forEach((P, i) => {
      const [x, y] = this.pos(P), r = P.size, sky = P.sky;
      const gr = c.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r);
      const col = (a) => `rgb(${a.map(v => Math.round(Math.min(1, v) * 255)).join(',')})`;
      gr.addColorStop(0, col(P.pal.snow)); gr.addColorStop(0.35, col(P.pal.grass)); gr.addColorStop(0.75, col(P.pal.rock)); gr.addColorStop(1, '#05070c');
      c.fillStyle = 'rgba(160,210,255,0.08)'; c.beginPath(); c.arc(x, y, r * 1.35, 0, 7); c.fill();
      c.fillStyle = gr; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
      if (P.sky.ring) { c.strokeStyle = 'rgba(255,200,150,0.6)'; c.lineWidth = 2; c.beginPath(); c.ellipse(x, y, r * 1.7, r * 0.4, -0.3, 0, 7); c.stroke(); }
      const own = i === 0 ? null : g.planetOwner(i), oc = own == null ? '#667' : TEAM_CSS[g.cidx(own)];
      c.strokeStyle = i === this.sel ? '#fff' : oc; c.lineWidth = i === this.sel ? 3 : 2; c.beginPath(); c.arc(x, y, r + 6 + (i === this.sel ? Math.sin(t * 4) * 2 : 0), 0, 7); c.stroke();
      c.fillStyle = '#e8f0ff'; c.font = 'bold 15px sans-serif'; c.textAlign = 'center'; c.fillText(P.name, x, y + r + 24);
      c.font = '12px sans-serif'; c.fillStyle = RES[P.res].color; c.fillText(`${RES[P.res].icon} ${RES[P.res].name}`, x, y + r + 40);
      if (i) { c.fillStyle = oc; c.fillText(this.ownerName(own), x, y + r + 55); }
      const mine = g.entities.filter(e => !e.dead && e.team === g.me && e.pl === i).length; if (mine) { c.fillStyle = TEAM_CSS[g.me]; c.fillText(`▲ ${mine} yours`, x, y - r - 12); }
      if (i === g.viewPl) { c.fillStyle = '#9f9'; c.fillText('◉ viewing', x, y - r - (mine ? 26 : 12)); }
    });
    // fleets in transit (authority knows exact progress; clients see a generic marker)
    for (const tr of g.transits) {
      const [x0, y0] = this.pos(PLANETS[tr.from]), [x1, y1] = this.pos(PLANETS[tr.to]), k = Math.min(1, tr.t / tr.dur);
      const x = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k; c.fillStyle = TEAM_CSS[g.cidx(tr.team)];
      c.beginPath(); c.moveTo(x + (x1 - x0) / 60, y + (y1 - y0) / 60); c.arc(x, y, 5, 0, 7); c.fill(); c.fillStyle = '#fff'; c.font = '11px sans-serif'; c.fillText('🚀', x, y - 9);
    }
  }
  renderPanel() {
    const g = this.g, i = this.sel, P = PLANETS[i], me = g.me, R = RES[P.res];
    const own = i === 0 ? null : g.planetOwner(i), f = g.factionOf(i);
    const ships = g.entities.filter(e => !e.dead && e.team === me && e.type === 'ship' && e.pl >= 0 && e.pl !== i);
    const mine = g.entities.filter(e => !e.dead && e.team === me && e.pl === i);
    const fac = f >= 0 ? g.slots[f] : null, facAlive = fac && g.teams[f].alive;
    let h = `<h2 style="color:${P.ui}">${P.name}</h2><div class="desc">${P.desc}</div>`;
    h += `<div>Resource: <b style="color:${R.color}">${R.icon} ${R.name}</b></div>`;
    h += `<div>Hazards: ${P.disasters.join(', ')}</div>`;
    if (i) h += `<div>Controlled by: <b style="color:${own == null ? '#aaa' : TEAM_CSS[g.cidx(own)]}">${this.ownerName(own)}</b></div>`;
    if (fac) h += `<div>Faction: <b style="color:${TEAM_CSS[g.cidx(f)]}">${fac.name}</b> ${facAlive ? (g.allies[f] != null ? `(allied with ${g.slots[g.allies[f]].name})` : '(hostile)') : '(destroyed)'}</div>`;
    h += `<div>Your forces here: ${mine.filter(e => !e.isBuilding).length} units, ${mine.filter(e => e.isBuilding).length} structures</div>`;
    h += `<div>Dominion: you control ${g.controlled(me)}/2 off-world planets${g.dom[me] ? ` · ${Math.max(0, DOMINION_T - g.dom[me])}s to victory` : ''}</div>`;
    h += `<button data-a="view">👁 View ${P.name}</button>`;
    if (i !== 0 || true) h += `<button data-a="launch" ${ships.length ? '' : 'disabled'}>🚀 Launch spaceship here${ships.length ? ` (${ships.length} available)` : ' (need a Spaceship elsewhere)'}</button>`;
    if (facAlive && g.allies[f] == null) h += `<button data-a="ally" ${g.teams[me].credits >= 2500 ? '' : 'disabled'}>🤝 Offer alliance ($2500, they pay ${R.icon} tribute)</button>`;
    this.panel.innerHTML = h;
    this.panel.querySelectorAll('button').forEach(b => b.onclick = () => {
      const a = b.dataset.a;
      if (a === 'view') { g.setView(i); this.toggle(false); }
      else if (a === 'launch' && ships.length) { const s = ships.find(s => s.pl === g.viewPl) || ships[0]; g.command({ c: 'launch', ship: s.id, to: i }); this.renderPanel(); }
      else if (a === 'ally') { g.command({ c: 'ally', f }); setTimeout(() => this.renderPanel(), 300); }
    });
  }
}

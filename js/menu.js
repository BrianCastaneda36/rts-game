// Main menu, daily rewards popup, upgrade shop, multiplayer lobby.
import { profile, UPGRADES } from './profile.js';
import { Net } from './net.js';
import { RACES, randomRace } from './races.js';
const $ = id => document.getElementById(id);
export const DIFF_KEY = 'starfall-difficulty-v1';
export const ARENA_KEY = 'starfall-arena-v1';
export const MODE_KEY = 'starfall-mode-v1'; // AI difficulty (easy / normal / hard); a new key, the irondom* keys are untouched
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class Menu {
  constructor(startGame) {
    this.startGame = startGame; this.net = null;
    const d = profile.data;
    $('playerName').value = d.name;
    $('playerName').onchange = e => { d.name = e.target.value.slice(0, 16) || 'Commander'; profile.save(); };
    const rs = $('raceSel'); rs.value = d.race || 'random';
    const KIT_MAP = { BlueAvian: 'avian', Reptilian: 'reptilian', Nordic: 'nordic', Mantis: 'mantis' };
    const info = () => { const R = RACES[rs.value]; $('raceInfo').innerHTML = R ? `<b>${esc(R.name)}</b> — ${esc(R.perk)}<br><i>${esc(R.lore)}</i>` : 'A random faction each match.'; const kit = KIT_MAP[rs.value] || 'avian'; document.body.dataset.race = R ? rs.value : 'BlueAvian'; document.documentElement.dataset.race = kit; window.dispatchEvent(new CustomEvent('sf:race-changed', { detail: { race: rs.value, kit } })); };
    // 6f race cards (ui_kit/menu art as-is); the hidden <select> stays the single source of truth
    const CARDS = [['BlueAvian', 'avian'], ['Reptilian', 'reptilian'], ['Nordic', 'nordic'], ['Mantis', 'mantis']], rc = $('raceCards');
    rc.innerHTML = CARDS.map(([v, k], i) => `<button class="race-card" role="radio" data-race="${v}" data-kit="${k}" style="--i:${i}" aria-label="${esc(RACES[v] ? RACES[v].name : v)}"><img src="assets/ui/menu/card_${k}.webp" alt="" draggable="false"><span class="rc-glow"></span></button>`).join('')
      + `<button class="race-card rc-random" role="radio" data-race="random" style="--i:4" aria-label="Random race"><span>RANDOM</span></button>`;
    const mark = () => { for (const b of rc.children) { const on = b.dataset.race === rs.value; b.classList.toggle('is-selected', on); b.setAttribute('aria-checked', on); } rc.classList.toggle('has-pick', rs.value !== 'random'); };
    rc.onclick = e => { const b = e.target.closest('.race-card'); if (!b) return; rs.value = b.dataset.race; rs.dispatchEvent(new Event('change')); };
    rs.onchange = () => { d.race = rs.value; profile.save(); info(); mark(); }; info(); mark();
    requestAnimationFrame(() => rc.classList.add('is-in'));
    // a match is being started from the moment of the click (the race-card launch animation runs first): main.js must not
    // reload into a freshly installed build now, or the click is lost
    const starting = () => { window.__sfStarting = true; };
    const stashAutostart = kind => { // set this first, before anything else: whichever reload wins can resume the match
      const opts = { race: ($('raceSel') || {}).value, aiCount: ($('aiCount') || {}).value, disasters: !!($('disastersOn') || {}).checked, name: ($('playerName') || {}).value, arena: this.arena || 'ground', gameMode: this.gameMode || 'quick' };
      sessionStorage.setItem('sf_autostart', kind || 'sp'); sessionStorage.setItem('sf_autoopts', JSON.stringify(opts));
      window.__sfStarting = true; // from the click on: no 3D menu scene build / daily popup, whichever reload wins
      window.__sfIgnoreSkipUntil = performance.now() + 800; // the click (and its pointerup / keyup) must never skip a cutscene
    };
    const go = async (kind, fn) => { stashAutostart(kind); try { if (window.__sfEnsureFresh && await window.__sfEnsureFresh(kind)) return; } catch (e) { console.warn('[sw] freshness check failed; starting on this build', e); } starting(); fn(); };
    $('btnSP').onclick = () => { go('sp', () => this.single()); };
    { // Ages vs Quick Battle mode selector, persisted like Arena
      const qm = /[?&]mode=(ages|quick)\b/.exec(location.search);
      this.gameMode = qm ? qm[1] : (localStorage.getItem(MODE_KEY) === 'ages' ? 'ages' : 'quick');
      const md = $('sfMode');
      if (md) {
        const setMode = v => {
          this.gameMode = v === 'ages' ? 'ages' : 'quick';
          try { localStorage.setItem(MODE_KEY, this.gameMode); } catch (e) {}
          for (const b of md.querySelectorAll('.sf-diff__opt')) {
            const on = b.dataset.mode === this.gameMode;
            b.classList.toggle('is-active', on);
            b.classList.toggle('is-selected', on);
            b.setAttribute('aria-checked', on ? 'true' : 'false');
          }
        };
        md.onclick = e => { const b = e.target.closest('.sf-diff__opt'); if (b && b.dataset.mode) setMode(b.dataset.mode); };
        setMode(this.gameMode);
      }
    }
        { // v45: Arena selector (Ground Battle vs Orbital Space Skirmish)
      this.arena = /[?&]arena=space\b/.test(location.search) ? 'space' : (localStorage.getItem(ARENA_KEY) === 'space' ? 'space' : 'ground');
      const ar = $('sfArena');
      if (ar) {
        const setArena = v => {
          this.arena = v === 'space' ? 'space' : 'ground';
          try { localStorage.setItem(ARENA_KEY, this.arena); } catch (e) {}
          for (const b of ar.querySelectorAll('.sf-diff__opt')) {
            const on = b.dataset.arena === this.arena;
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-checked', on ? 'true' : 'false');
          }
        };
        ar.onclick = e => { const b = e.target.closest('.sf-diff__opt'); if (b && b.dataset.arena) setArena(b.dataset.arena); };
        setArena(this.arena);
      }
      const spBtn = $('btnSpaceSP');
      if (spBtn) spBtn.onclick = () => { this.arena = 'space'; try { localStorage.setItem(ARENA_KEY, 'space'); } catch (e) {} go('sp', () => this.single('space')); };
    }
    { // AI difficulty picker (Easy / Normal / Hard), remembered under its own key
      const HINT = { easy: 'Easy: slower build-up, a small first raid after ~6:00, no landmark discount.', normal: 'Normal: the full AI, first raid no earlier than ~4:00.', hard: 'Hard: the full AI, early raids from the first minutes.' };
      const set = v => { if (!HINT[v]) v = 'normal'; this.difficulty = v; try { localStorage.setItem(DIFF_KEY, v); } catch (e) {} for (const b of document.querySelectorAll('#sfDiff .sf-diff__opt')) { const on = b.dataset.diff === v; b.setAttribute('aria-checked', on); b.classList.toggle('is-selected', on); b.tabIndex = on ? 0 : -1; } const h = $('sfDiffHint'); if (h) h.textContent = HINT[v]; };
      let v0 = 'normal'; try { v0 = localStorage.getItem(DIFF_KEY) || 'normal'; } catch (e) {} set(v0);
      const el = $('sfDiff'); if (el) { el.onclick = e => { const b = e.target.closest('.sf-diff__opt'); if (b) set(b.dataset.diff); };
        el.onkeydown = e => { const o = ['easy', 'normal', 'hard'], i = o.indexOf(this.difficulty); if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); set(o[(i + (e.key === 'ArrowRight' ? 1 : 2)) % 3]); el.querySelector('[aria-checked="true"]').focus(); } }; }
    }
    { // AI opponent count segmented control synced with hidden #aiCount
      const aiSel = $('aiCount'), aiGrp = $('sfAiCount');
      const setAi = v => { const val = ['1', '2', '3'].includes(String(v)) ? String(v) : '1'; if (aiSel) aiSel.value = val; if (!aiGrp) return; for (const b of aiGrp.querySelectorAll('.sf-diff__opt')) { const on = b.dataset.ai === val; b.setAttribute('aria-checked', on); b.classList.toggle('is-selected', on); b.tabIndex = on ? 0 : -1; } };
      if (aiGrp) { setAi(aiSel ? aiSel.value : '1'); aiGrp.onclick = e => { const b = e.target.closest('.sf-diff__opt'); if (b) setAi(b.dataset.ai); }; }
    }
    const wireModal = (openId, modalId, closeId) => {
      const m = $(modalId), o = $(openId), c = $(closeId);
      if (!m) return { open() {}, close() {} };
      const close = () => { m.hidden = true; m.classList.remove('is-open'); };
      const open = () => { m.hidden = false; void m.offsetWidth; m.classList.add('is-open'); };
      if (o) o.onclick = open;
      if (c) c.onclick = close;
      m.onclick = e => { if (e.target === m) close(); };
      addEventListener('keydown', e => { if (e.key === 'Escape' && !m.hidden) close(); });
      return { open, close };
    };
    const mpMod = wireModal('btnMpOpen', 'sfMpModal', 'sfMpClose');
    wireModal('btnSettingsOpen', 'sfSettingsModal', 'sfSettingsClose');
    $('btnHost').onclick = () => { mpMod.close(); go('host', () => this.host()); };
    $('btnJoin').onclick = () => { mpMod.close(); go('join', () => this.join()); };
    $('joinCode').oninput = e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };
    $('btnShop').onclick = () => this.shop();
    $('btnDaily').onclick = () => this.daily();
    $('modalClose').onclick = () => this.closeModal();
    let acc = 0, why = '', tmr = null;
    profile.listeners.push((n, reason) => { acc += n; why = reason; clearTimeout(tmr); tmr = setTimeout(() => { toast(`+${acc} ★ ${why}`); acc = 0; }, 350); this.refresh(); });
    $('menu').classList.remove('hidden'); this.refresh();
    requestAnimationFrame(() => { try { if (window.__sfDismissBoot) window.__sfDismissBoot(); } catch (e) {} try { import('./textures.js').then(m => m.prefetchDetailNormals && m.prefetchDetailNormals()).catch(() => {}); } catch (e) {} });
    // daily reward: the modal only opens once the menu has sat untouched for 3 s, so it never swallows a quick Single Player
    // click (it used to pop up 400 ms after the menu appeared, right under the player's first click); the 🎁 dot shows it meanwhile
    // v38: the 3 s rule still lost clicks (step27: the popup opened between hover and click). Now any input (pointer moves too)
    // restarts a 5 s idle window, it never opens within 1.2 s of a press, while a press is held, or while a start is stashed/pending.
    if (profile.daily().available) {
      const EV = ['pointerdown', 'pointerup', 'pointermove', 'keydown', 'wheel', 'touchstart'];
      let quiet = performance.now(), press = 0, held = false;
      const poke = e => { quiet = performance.now(); if (e && (e.type === 'pointerdown' || e.type === 'keydown' || e.type === 'touchstart')) { press = quiet; held = e.type === 'pointerdown'; } if (e && e.type === 'pointerup') held = false; };
      for (const k of EV) addEventListener(k, poke, { capture: true, passive: true });
      const done = () => { clearTimeout(this.dailyT); this.dailyT = null; for (const k of EV) removeEventListener(k, poke, { capture: true }); };
      const pending = () => { try { return !!sessionStorage.getItem('sf_autostart'); } catch (e) { return false; } };
      const tick = () => { this.dailyT = setTimeout(() => {
        if ($('menu').classList.contains('hidden') || window.__sfStarting || window.__sfReloading || document.body.classList.contains('ingame') || pending()) return done();
        const now = performance.now();
        if (!held && !document.hidden && now - quiet >= 5000 && now - press >= 1200 && $('modal').classList.contains('hidden')) { done(); this.daily(); } else tick();
      }, 400); };
      tick();
    }
  }
  refresh() {
    const d = profile.data, dl = profile.daily();
    $('menuPoints').textContent = d.points; $('menuStreak').textContent = d.streak + (dl.available ? '' : ' ✓');
    $('menuRecord').textContent = `W ${d.wins} / L ${d.losses}`;
    $('dailyDot').className = dl.available ? 'dot' : '';
  }
  msg(t, err) { const m = $('menuMsg'); m.textContent = t; m.style.color = err ? '#f77' : '#9fd'; }
  hideMenu() { clearTimeout(this.dailyT); this.dailyT = null; $('menu').classList.add('hidden'); this.closeModal(); } // a match is starting: the pending daily popup must not reopen over it
  async single(arenaOverride, modeOverride) {
    const n = +$('aiCount').value, race = RACES[$('raceSel').value] ? $('raceSel').value : randomRace();
    const slots = [{ team: 0, human: true, name: profile.data.name, ups: profile.data.upgrades, race }];
    for (let i = 1; i <= n; i++) slots.push({ team: i, human: false, name: 'AI ' + i, race: randomRace() });
    const card = document.querySelector('#raceCards .race-card.is-selected'); // spec: the chosen card expands into the race intro
    if (card) { $('menu').classList.add('is-launching'); card.classList.add('is-launch'); await new Promise(r => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? 220 : 600)); }
    $('menu').classList.remove('is-launching'); if (card) card.classList.remove('is-launch');
    this.hideMenu(); await this.startGame({ mode: 'sp', slots, me: 0, disasters: $('disastersOn').checked, difficulty: this.difficulty || 'normal', arena: arenaOverride || this.arena || 'ground', gameMode: modeOverride || this.gameMode || 'quick' });
  }
  // ---------- multiplayer ----------
  async host() {
    this.msg('Contacting PeerJS signalling server…');
    const net = this.net = new Net();
    try { await net.host(); } catch (e) { this.msg('Hosting failed: ' + (e.message || e.type || e), true); return; }
    this.msg('');
    const render = () => {
      const players = [`<li>👑 ${esc(profile.data.name)} (you)</li>`, ...net.clients.map(c => `<li>🎮 ${esc(c.name)}</li>`)];
      $('lobbyList').innerHTML = players.join('');
    };
    this.modal(`<h2>Multiplayer lobby</h2><p>Share this room code:</p><div class="code">${net.code}</div>
      <p class="small">Players join from the main menu with this code. Up to 4 players; empty slots are filled by AI.</p>
      <ul id="lobbyList" class="lobby"></ul>
      <label>Total players (with AI) <select id="lobbyTotal"><option>2</option><option>3</option><option selected>4</option></select></label>
      <button class="big" id="lobbyStart">Start match</button>`, () => { if (!net.starting) { net.peer.destroy(); this.net = null; } });
    render(); net.on.lobby = render;
    $('lobbyStart').onclick = async () => {
      const total = Math.max(+$('lobbyTotal').value, net.clients.length + 1);
      const slots = net.buildSlots(total, profile.data.upgrades); slots[0].name = profile.data.name; slots[0].race = $('raceSel').value;
      net.starting = true; this.hideMenu();
      const game = await this.startGame({ mode: 'host', net, slots, me: 0, disasters: $('disastersOn').checked, difficulty: this.difficulty || 'normal' });
      net.startClients(game);
      net.on.drop = cl => { game.takeOverByAI(cl.team); toast(`${cl.name} left, AI takes over`); };
    };
  }
  async join() {
    const code = $('joinCode').value.trim(); if (code.length < 4) { this.msg('Enter the 5-character room code', true); return; }
    this.msg('Connecting to room ' + code + '…');
    const net = this.net = new Net();
    net.on.error = e => this.msg(e.message, true);
    net.on.lobby = names => { this.modal(`<h2>Joined room ${esc(code)}</h2><p>Waiting for the host to start…</p><ul class="lobby">${names.map(n => `<li>🎮 ${esc(n)}</li>`).join('')}</ul>`); };
    net.on.start = async m => { this.hideMenu(); const g = await this.startGame({ mode: 'client', net, me: m.me, slots: m.slots, oreInit: m.ore }); net.game = g; };
    net.on.hostLost = () => { toast('Connection to host lost'); const mm = $('msg'); if (!net.game || !net.game.over) { mm.style.display = 'block'; mm.style.color = '#fc6'; mm.innerHTML = 'HOST DISCONNECTED<br><button onclick="location.reload()">Main menu</button>'; } };
    try { await net.join(code, { name: profile.data.name, ups: profile.data.upgrades, race: $('raceSel').value }); this.msg('Connected! Waiting for host…'); }
    catch (e) { this.msg('Join failed: ' + (e.message || e.type || e), true); }
  }
  // ---------- modals ----------
  modal(html, onClose) { $('modalBody').innerHTML = html; $('modal').classList.remove('hidden'); this.onClose = onClose; }
  closeModal() { $('modal').classList.add('hidden'); if (this.onClose) { const f = this.onClose; this.onClose = null; f(); } }
  daily() {
    const d = profile.daily();
    const days = d.rewards.map((r, i) => {
      const n = i + 1, done = d.available ? n < d.day : n <= d.day, cur = d.available && n === d.day;
      return `<div class="day ${done ? 'done' : ''} ${cur ? 'cur' : ''}"><small>Day ${n}</small><b>★${r}</b>${done ? '✓' : ''}</div>`;
    }).join('');
    this.modal(`<h2><svg class="sf-daily-ico" viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="6" width="12" height="8" rx="1" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M1.5 4h13v2.4h-13z" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 4v10M8 4C6.5 1.2 3.6 1.6 4.2 3.2 4.6 4.2 6.6 4.2 8 4zm0 0c1.5-2.8 4.4-2.4 3.8-.8C11.4 4.2 9.4 4.2 8 4z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>Daily login reward</h2>
      <p>${d.available ? (d.broken ? 'Your streak was reset - welcome back!' : `Day ${d.day} of your streak!`) : 'Already claimed today. Come back tomorrow!'}</p>
      <div class="days">${days}</div>
      <p class="small">Streak: <b>${d.streak}</b> day${d.streak === 1 ? '' : 's'} · rewards escalate for 7 days, then repeat with +100 bonus per week.</p>
      ${d.available ? `<button class="big glow" id="claim">Claim ★${d.reward}</button>` : ''}`);
    if (d.available) $('claim').onclick = () => {
      const r = profile.claimDaily(); if (!r) return;
      $('claim').outerHTML = `<div class="claimed">+${r.reward} ★</div>`; burst(); this.refresh(); setTimeout(() => this.daily(), 1400);
    };
  }
  shop() {
    const d = profile.data;
    const cards = Object.entries(UPGRADES).map(([k, u]) => {
      const l = d.upgrades[k], maxed = l >= u.max, cost = maxed ? 0 : u.cost[l];
      const segs = Array.from({ length: u.max }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('');
      return `<div class="card" data-k="${k}"><div class="ic">${u.icon}</div><div class="info"><b>${u.name}</b> <small>Lv ${l}/${u.max}</small>
        <div class="segs">${segs}</div><div class="small">Now: ${u.desc(l)}</div>${maxed ? '' : `<div class="small next">Next: ${u.desc(l + 1)}</div>`}</div>
        <button class="buy" ${maxed || d.points < cost ? 'disabled' : ''}>${maxed ? 'MAX' : '★' + cost}</button></div>`;
    }).join('');
    this.modal(`<h2>⚙ Evolution & upgrades</h2><p>Points: <b class="gold">★${d.points}</b> · upgrades are permanent and apply at the start of every match.</p><div class="shop">${cards}</div>`);
    for (const el of document.querySelectorAll('.shop .card')) el.querySelector('.buy').onclick = () => {
      if (profile.buy(el.dataset.k)) { this.refresh(); this.shop(); const c = document.querySelector(`.shop .card[data-k="${el.dataset.k}"]`); c.classList.add('pop'); burst(); }
    };
  }
}
export function toast(t) { const el = $('toast'); el.textContent = t; el.classList.remove('show', 'sf-toast--error'); delete el.dataset.variant; void el.offsetWidth; el.classList.add('show'); }
// sfNotify: the ONE entry point for short on-screen messages about failed actions (invalid placement, can't afford, queue full, requires X).
// Uses the existing #toast today; a styled toast kit can replace this function body later without touching the call sites.
let lastNote = { msg: '', t: 0 };
export function sfNotify(msg, { variant = 'info' } = {}) {
  const now = performance.now(); if (msg === lastNote.msg && now - lastNote.t < 1200) return; lastNote = { msg, t: now }; // no spam on repeated clicks
  const el = $('toast'); if (!el) return; el.textContent = msg; el.classList.remove('show'); el.dataset.variant = variant; el.classList.toggle('sf-toast--error', variant === 'error'); void el.offsetWidth; el.classList.add('show');
  window.dispatchEvent(new CustomEvent('sf:notify', { detail: { msg, variant } }));
}
window.sfNotify = sfNotify;
function burst() {
  const b = document.createElement('div'); b.className = 'burst';
  for (let i = 0; i < 24; i++) { const s = document.createElement('span'); s.textContent = '★'; const a = i / 24 * Math.PI * 2, r = 80 + Math.random() * 80; s.style.setProperty('--x', Math.cos(a) * r + 'px'); s.style.setProperty('--y', Math.sin(a) * r + 'px'); b.appendChild(s); }
  document.body.appendChild(b); setTimeout(() => b.remove(), 1200);
}

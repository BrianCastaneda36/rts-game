// In-game pause menu (Esc / P / F10). Markup: #sfPause (index.html), styled with pause-menu.css + starfall_overlay.css.
// API: window.sfPause.open() / close() / toggle() / isOpen, and 'sf-pause-open' / 'sf-pause-close' / 'sf:pause-changed' window events.
import { audio } from './audio.js';
export const OPTS_KEY = 'starfall-options-v1'; // new key (the existing irondom-audio key is left as is)
const $ = id => document.getElementById(id);
export function initPause(game) {
  try { const o = JSON.parse(localStorage.getItem(OPTS_KEY) || '{}'); if (typeof o.showDmg === 'boolean') { game.showDmg = o.showDmg; const d = $('dmgToggle'); if (d) d.textContent = o.showDmg ? 'on' : 'off'; } } catch (e) {} // v44: restore Damage Numbers
  const root = $('sfPause'); if (!root) return null;
  const syncTitle = v => {
    const t = $('sfPauseTitle'), n = $('sfPauseNote');
    if (v === 'opts') {
      if (t) t.textContent = 'OPTIONS';
      if (n) n.textContent = 'Audio & display settings';
    } else if (v === 'confirm') {
      if (t) t.textContent = 'CONFIRM';
      if (n) n.textContent = '';
    } else {
      if (t) t.textContent = game.mode === 'sp' ? 'PAUSED' : 'MENU';
      if (n) n.textContent = game.mode === 'sp' ? 'Game paused' : 'Match continues — multiplayer';
    }
  };
  const syncOptsUI = () => {
    for (const k of ['master', 'sfx', 'music', 'ambient']) {
      const el = $('sfVol_' + k);
      if (el) el.value = Math.round((audio.vol[k] ?? 0.8) * 100);
    }
    const qGrp = $('sfOptQuality');
    if (qGrp) for (const b of qGrp.querySelectorAll('.sf-seg-btn')) {
      const on = b.dataset.q === game.quality;
      b.classList.toggle('is-active', on); b.setAttribute('aria-checked', on);
    }
    const dGrp = $('sfOptDmg');
    if (dGrp) for (const b of dGrp.querySelectorAll('.sf-seg-btn')) {
      const on = (b.dataset.dmg === '1') === !!game.showDmg;
      b.classList.toggle('is-active', on); b.setAttribute('aria-checked', on);
    }
  };
  const view = v => {
    for (const [id, k] of [['sfPauseMain', 'main'], ['sfPauseOpts', 'opts'], ['sfPauseConfirm', 'confirm']]) $(id).hidden = v !== k;
    syncTitle(v);
    if (v === 'opts') syncOptsUI();
  };
  let confirmFn = null;
  const P = {
    get isOpen() { return !root.hidden; },
    open() {
      if (!root.hidden || game.over || !document.body.classList.contains('ingame')) return;
      root.hidden = false; root.classList.add('is-open'); view('main'); game.keys = {}; game.drag = null;
      if (game.mode === 'sp') { game.userPaused = true; try { if (audio.ctx && audio.ctx.state === 'running') audio.ctx.suspend(); } catch (e) {} }
      root.classList.toggle('is-mp', game.mode !== 'sp');
      $('sfPauseRestart').hidden = game.mode !== 'sp';
      const tip = $('tip'); if (tip) tip.classList.remove('show', 'is-open');
      window.dispatchEvent(new Event('sf-pause-open')); window.dispatchEvent(new Event('sf:pause-open'));
      window.dispatchEvent(new CustomEvent('sf:pause-changed', { detail: { paused: true, mode: game.mode } }));
      $('sfPauseResume').focus();
    },
    close() {
      if (root.hidden) return; root.hidden = true; root.classList.remove('is-open'); game.userPaused = false; game.last = performance.now(); // no catch-up step after the pause
      try { if (audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume(); } catch (e) {}
      window.dispatchEvent(new Event('sf-pause-close')); window.dispatchEvent(new Event('sf:pause-close'));
      window.dispatchEvent(new CustomEvent('sf:pause-changed', { detail: { paused: false, mode: game.mode } }));
    },
    toggle() { if (P.isOpen) { if (!$('sfPauseMain').hidden) P.close(); else view('main'); } else P.open(); },
  };
  const ask = (text, fn) => { $('sfPauseConfirmText').textContent = text; confirmFn = fn; view('confirm'); $('sfPauseNo').focus(); };
  $('sfPauseResume').onclick = () => P.close();
  $('sfPauseOptions').onclick = () => view('opts');
  for (const k of ['master', 'sfx', 'music', 'ambient']) {
    const el = $('sfVol_' + k); if (!el) continue;
    el.oninput = e => {
      audio.setVol(k, e.target.value / 100);
      try { const o = JSON.parse(localStorage.getItem(OPTS_KEY) || '{}'); o.vol = Object.assign(o.vol || {}, { [k]: e.target.value / 100 }); localStorage.setItem(OPTS_KEY, JSON.stringify(o)); } catch (err) {}
      const m = $('vol_' + k); if (m) m.value = e.target.value;
    };
  }
  const qGrp = $('sfOptQuality');
  if (qGrp) qGrp.onclick = e => {
    const b = e.target.closest('.sf-seg-btn'); if (!b || !b.dataset.q) return;
    if (game.setQuality) game.setQuality(b.dataset.q);
    syncOptsUI();
  };
  const dGrp = $('sfOptDmg');
  if (dGrp) dGrp.onclick = e => {
    const b = e.target.closest('.sf-seg-btn'); if (!b) return;
    game.showDmg = b.dataset.dmg === '1';
    try { const o = JSON.parse(localStorage.getItem(OPTS_KEY) || '{}'); o.showDmg = game.showDmg; localStorage.setItem(OPTS_KEY, JSON.stringify(o)); } catch (err) {} // v44: remember the Damage Numbers choice
    const el = $('dmgToggle'); if (el) el.textContent = game.showDmg ? 'on' : 'off';
    syncOptsUI();
  };
  $('sfPauseBack').onclick = () => view('main');
  { // v40: way out of safe graphics mode (WebGL remembered after a WebGPU fallback): forget it and reload on the normal renderer choice
    const fb = $('sfPauseFullGfx');
    if (fb) {
      let bad = 0; try { bad = +localStorage.getItem('sf_gpu_bad'); } catch (e) {}
      fb.hidden = !(bad > 0 && Date.now() - bad < 7 * 864e5);
      fb.onclick = () => ask('Try full graphics? The page reloads and this match is lost.', () => { try { localStorage.removeItem('sf_gpu_bad'); localStorage.removeItem('sf_gpu_reason'); sessionStorage.removeItem('sf_gpu_fallback'); } catch (e) {} location.reload(); }); // v41: same confirmation as Restart / Quit
    }
  }
  $('sfPauseRestart').onclick = () => ask('Restart this match? Progress in it is lost.', () => {
    const g = id => document.getElementById(id) || {};
    try { sessionStorage.setItem('sf_autostart', 'sp'); sessionStorage.setItem('sf_autoopts', JSON.stringify({ race: g('raceSel').value, aiCount: g('aiCount').value, disasters: !!g('disastersOn').checked, name: g('playerName').value })); } catch (e) {}
    location.reload();
  });
  $('sfPauseQuit').onclick = () => ask('Quit to the main menu? This match is lost.', () => { try { sessionStorage.removeItem('sf_autostart'); } catch (e) {} location.reload(); }); // a clean reload: the match owns window listeners and GPU state
  $('sfPauseYes').onclick = () => { const f = confirmFn; confirmFn = null; if (f) f(); };
  $('sfPauseNo').onclick = () => view('main');
  window.sfPause = P;
  return P;
}

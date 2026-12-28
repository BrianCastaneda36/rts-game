/* hud-motion.js — framework-free HUD motion helpers (Web Animations API). No GSAP needed.
   Tokens are read from CSS custom properties in hud-motion.css so the game and the CSS never drift.
   Every helper returns the Animation (or a Promise) and honors prefers-reduced-motion (fades only). */
(function(global){
  'use strict';
  const root = document.documentElement;
  const css = (name, el) => getComputedStyle(el || root).getPropertyValue(name).trim();
  const ms = name => parseFloat(css(name)) || 0;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const E = { out:()=>css('--ease-out'), in:()=>css('--ease-in'), snap:()=>css('--ease-snap') };
  const D = { micro:()=>ms('--t-micro'), fast:()=>ms('--t-fast'), base:()=>ms('--t-base'), slow:()=>ms('--t-slow'), stagger:()=>ms('--t-stagger') };
  const exitDur = d => Math.round(d * 0.7);
  const fadeOnly = (el, from, to, duration, delay=0) => el.animate([{opacity:from},{opacity:to}], {duration:Math.min(duration,200), delay, easing:'linear', fill:'both'});
  const accentOf = race => race && race.startsWith('#') ? race : css('--acc-' + (race || 'avian')) || css('--acc');
  const stagger = i => Math.min(i, 7) * D.stagger();   // max 8 items in a wave
  const fmt = n => Math.round(n).toLocaleString('en-US');

  /** HUD boot: frames scale/slide in with 40ms stagger, glow ramps, then a sheen sweep.
   *  Marks children with [data-hm-boot] (order = DOM order); optional data-hm-from="top|bottom|left|right". */
  function hudBoot(rootEl){
    const items = [...rootEl.querySelectorAll('[data-hm-boot]')];
    return Promise.all(items.map((el, i) => {
      const delay = stagger(i);
      if (reduced()) return fadeOnly(el, 0, 1, D.fast(), delay).finished;
      const from = el.dataset.hmFrom || 'top', o = 12;
      const t = {top:`0,-${o}px`, bottom:`0,${o}px`, left:`-${o}px,0`, right:`${o}px,0`}[from];
      const a = el.animate([{opacity:0, transform:`translate(${t}) scale(.97)`},{opacity:1, transform:'none'}], {duration:D.base(), delay, easing:E.out(), fill:'both'});
      const glow = el.querySelector('.hm-glow');
      if (glow) glow.animate([{opacity:0, filter:'brightness(2.2)'},{opacity:1, filter:'brightness(1)'}], {duration:D.slow()+200, delay:delay+50, easing:E.out(), fill:'both'});
      const sheen = el.querySelector('.hm-sheen');
      if (sheen) sheen.animate([{transform:'translateX(-110%)'},{transform:'translateX(380%)'}], {duration:700, delay:900+i*70, easing:'cubic-bezier(.45,0,.55,1)', fill:'both'});
      return a.finished;
    }));
  }

  /** Command card on selection change: card slides up 12px + fades (t-base), buttons stagger 40ms (diagonal wave for grids). */
  function slideUpCommandCard(el, {buttons = '.hm-btn', cols = 5} = {}){
    const btns = [...el.querySelectorAll(buttons)];
    // v44: #selPanel never fades from opacity 0. Its entrance animations can sit pending (currentTime 0) while the
    // renderer is busy, which left the panel invisible (1080p Rifleman / Power Plant selections). Slide only.
    const noFade = el && el.id === 'selPanel';
    if (reduced()){ btns.forEach(b=>fadeOnly(b,0,1,D.fast())); return noFade ? null : fadeOnly(el,0,1,D.fast()); }
    btns.forEach((b, i) => b.animate([{opacity:0, transform:'translateY(10px) scale(.92)'},{opacity:1, transform:'none'}],
      {duration:D.base(), delay:20 + stagger(Math.floor(i/cols) + i%cols), easing:E.out(), fill:'backwards'}));
    if (noFade) return el.animate([{transform:'translateY(12px)'},{transform:'none'}], {duration:D.base(), easing:E.out(), fill:'backwards'});
    return el.animate([{opacity:0, transform:'translateY(12px)'},{opacity:1, transform:'none'}], {duration:D.base(), easing:E.out(), fill:'backwards'});
  }

  /** Count a number from -> to over 400ms (ease-out) and float a delta ("+250") that fades over 600ms. */
  function countUp(el, from, to, {duration = 400, delta = true, format = fmt} = {}){
    const start = performance.now(), bez = t => 1 - Math.pow(1 - t, 4);   // close numeric match to --ease-out
    if (delta && to !== from){
      const d = document.createElement('span'); d.className = 'hm-delta' + (to < from ? ' is-neg' : '');
      d.textContent = (to > from ? '+' : '−') + fmt(Math.abs(to - from));
      const r = el.getBoundingClientRect(); Object.assign(d.style, {position:'fixed', left:(r.right + 8)+'px', top:r.top+'px'});
      document.body.appendChild(d);
      const a = reduced() ? fadeOnly(d,1,0,600) : d.animate([{opacity:1, transform:'none'},{opacity:0, transform:'translateY(-18px)'}], {duration:600, easing:E.out(), fill:'forwards'});
      a.finished.then(()=>d.remove());
    }
    if (reduced()){ el.textContent = format(to); return Promise.resolve(); }
    return new Promise(res => { (function tick(now){ const p = Math.min(1, (now - start)/duration); el.textContent = format(from + (to - from)*bez(p)); p < 1 ? requestAnimationFrame(tick) : res(); })(start); });
  }

  /** "Credits short": shake the cost 4px x3 in 240ms and tint it red. */
  function denyShake(el){
    el.animate([{color:css('--c-danger')},{color:css('--c-danger'), offset:.8},{color:''}], {duration:600});
    if (reduced()) return;
    return el.animate([0,4,-4,4,-4,4,0].map(x=>({transform:`translateX(${x}px)`})), {duration:240, easing:'linear'});
  }

  /** Minimap ping at (x, y) px inside container: ring scales 1 -> 2.5 and fades over 800ms, 3 times. */
  function pingMinimap(x, y, container, {repeats = 3} = {}){
    container = container || document.querySelector('#minimap');
    const p = document.createElement('div'); p.className = 'hm-ping'; Object.assign(p.style, {left:x+'px', top:y+'px'}); container.appendChild(p);
    const kf = reduced() ? [{opacity:1},{opacity:0}] : [{opacity:1, transform:'scale(1)'},{opacity:0, transform:'scale(2.5)'}];
    const a = p.animate(kf, {duration:800, iterations:repeats, easing:E.out()}); a.finished.then(()=>p.remove()); return a;
  }

  /** Alert toast: slide in from the right 24px (snap), hold 2.5s, exit (ease-in, 70%). */
  async function alert(el, {hold = 2500, remove = false} = {}){
    const d = D.base();
    if (reduced()) await fadeOnly(el,0,1,d).finished;
    else await el.animate([{opacity:0, transform:'translateX(24px)'},{opacity:1, transform:'none'}], {duration:d, easing:E.snap(), fill:'both'}).finished;
    await new Promise(r=>setTimeout(r, hold));
    const out = reduced() ? fadeOnly(el,1,0,d) : el.animate([{opacity:1, transform:'none'},{opacity:0, transform:'translateX(-12px)'}], {duration:exitDur(d), easing:E.in(), fill:'forwards'});
    await out.finished; if (remove) el.remove();
  }

  /** Selection ring: snap 1.25 -> 1.0 in 180ms (ease-out), then the CSS idle breathe takes over. Works on HTML or SVG. */
  function selectRing(el, {delay = 0} = {}){
    el.style.transformBox = 'fill-box'; el.style.transformOrigin = 'center';
    el.classList.remove('hm-ring');
    const a = reduced() ? fadeOnly(el,0,1,180,delay) : el.animate([{opacity:0, transform:'scale(1.25)'},{opacity:1, transform:'scale(1)'}], {duration:180, delay, easing:E.out(), fill:'backwards'});
    a.finished.then(()=>el.classList.add('hm-ring')); return a;
  }

  /** HP plate damage: fill jumps to `to`, the white ghost drains from `from` to `to` over 400ms after 150ms. Values 0..1.
   *  bar = .hm-plate element (with .hm-ghost and .hm-fill children) */
  function ghostDrain(bar, from, to){
    const fill = bar.querySelector('.hm-fill'), ghost = bar.querySelector('.hm-ghost');
    fill.style.transform = `scaleX(${to})`;
    ghost.getAnimations().forEach(a=>a.cancel());
    const a = ghost.animate([{transform:`scaleX(${from})`},{transform:`scaleX(${to})`}], {duration:reduced()?0:400, delay:150, easing:E.out(), fill:'both'});
    a.finished.then(()=>{ ghost.style.transform = `scaleX(${to})`; a.cancel(); }); return a;
  }

  /** Emissive rim pulse in team colour (0 -> 1 -> 0 over 120ms) — for DOM/SVG overlays; the 3D build drives its material the same way. */
  function rimPulse(el){ return el.animate([{opacity:0},{opacity:1},{opacity:0}], {duration:120, easing:'linear'}); }

  /** Cooldown radial sweep on a button's .hm-cooldown overlay, with a 1-frame flash when ready. */
  function cooldown(overlay, seconds){
    const start = performance.now(), dur = seconds*1000;
    return new Promise(res => { (function tick(now){ const p = Math.min(1,(now-start)/dur); overlay.style.setProperty('--cd-angle', (p*360)+'deg');
      if (p < 1) requestAnimationFrame(tick); else { overlay.style.setProperty('--cd-angle','360deg'); overlay.animate([{boxShadow:'inset 0 0 0 40px var(--acc)', opacity:.9},{opacity:0}], {duration:34}); res(); } })(start); });
  }

  /** Full-width age-up banner: slides in (t-base), title tracks 0.4em -> 0.08em over t-slow, holds 1.8s, wipes out. */
  async function ageBanner(text, raceAccent = 'avian', {sub = '', hold = 1800, parent = document.body} = {}){
    const b = document.createElement('div'); b.className = 'hm-banner'; b.style.setProperty('--acc', accentOf(raceAccent));
    b.innerHTML = `<h2></h2><p></p>`; b.querySelector('h2').textContent = text; b.querySelector('p').textContent = sub; parent.appendChild(b);
    const h = b.querySelector('h2');
    if (reduced()){ await fadeOnly(b,0,1,D.fast()).finished; await new Promise(r=>setTimeout(r,hold)); await fadeOnly(b,1,0,D.fast()).finished; b.remove(); return; }
    b.animate([{opacity:0, transform:'translateX(-80px)'},{opacity:1, transform:'none'}], {duration:D.base(), easing:E.out(), fill:'both'});
    await h.animate([{opacity:0, letterSpacing:'.4em'},{opacity:1, letterSpacing:'.08em'}], {duration:D.slow(), delay:80, easing:E.out(), fill:'both'}).finished;
    await new Promise(r=>setTimeout(r, hold));
    await b.animate([{clipPath:'inset(0 0 0 0)'},{clipPath:'inset(0 0 0 100%)'}], {duration:420, easing:E.in(), fill:'forwards'}).finished;
    b.remove();
  }

  /** Portrait swap: 120ms crossfade between two stacked <img>. */
  function swapPortrait(oldImg, newImg){
    oldImg.animate([{opacity:1},{opacity:0}], {duration:D.micro(), fill:'forwards'});
    return newImg.animate([{opacity:0},{opacity:1}], {duration:D.micro(), fill:'forwards'});
  }

  /** Text decode for short labels only (never body copy). Deterministic glyph cycle. */
  function decode(el, final, {duration = 600} = {}){
    if (reduced()){ el.textContent = final; return Promise.resolve(); }
    const G = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#/<>+', start = performance.now(); el.setAttribute('aria-label', final);
    return new Promise(res => { (function tick(now){ const p = Math.min(1,(now-start)/duration), rev = Math.floor(p*final.length*1.05), s = Math.floor(p*40);
      el.textContent = [...final].map((c,i)=> i<rev||c===' ' ? c : G[(i*7+s*13+i*s)%G.length]).join(''); p<1 ? requestAnimationFrame(tick) : (el.textContent = final, res()); })(start); });
  }

  global.HudMotion = { hudBoot, slideUpCommandCard, countUp, denyShake, pingMinimap, alert, selectRing, ghostDrain, rimPulse, cooldown, ageBanner, swapPortrait, decode, reduced };
  /* v44 (Motion Designer Loop 2): credit delta floaters under the credits readout + selection-card entrance */
  function initLiveHudHooks(){
    let lastCr = null, lastDeltaAt = 0;
    const crEl = document.getElementById('credits');
    if (crEl) {
      const readCr = () => parseInt((crEl.textContent || '').replace(/[^0-9-]/g, ''), 10);
      lastCr = readCr();
      new MutationObserver(() => {
        if (!document.body.classList.contains('ingame')) { lastCr = readCr(); return; }
        const cur = readCr(), now = performance.now();
        if (Number.isFinite(cur) && Number.isFinite(lastCr) && Math.abs(cur - lastCr) >= 25 && now - lastDeltaAt > 420) {
          const diff = cur - lastCr;
          lastDeltaAt = now;
          const d = document.createElement('span');
          d.className = 'hm-delta' + (diff < 0 ? ' is-neg' : '');
          d.textContent = (diff > 0 ? '+' : '\u2212') + '$' + fmt(Math.abs(diff));
          const r = crEl.getBoundingClientRect();
          if (r.width > 0) {
            Object.assign(d.style, { position: 'fixed', left: Math.round(r.left) + 'px', top: Math.round(r.bottom + 6) + 'px', pointerEvents: 'none' });
            document.body.appendChild(d);
            const a = reduced() ? fadeOnly(d, 1, 0, 500) : d.animate([{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(14px)' }], { duration: 680, easing: E.out(), fill: 'forwards' });
            a.finished.then(() => d.remove(), () => d.remove());
          }
        }
        lastCr = cur;
      }).observe(crEl, { childList: true, characterData: true, subtree: true });
    }
    window.addEventListener('sf:selection-changed', ev => {
      const sp = document.getElementById('selPanel');
      if (!sp || !(ev.detail && ev.detail.count)) return;
      sp.classList.remove('hm-sel-in'); void sp.offsetWidth; sp.classList.add('hm-sel-in');
    });
    /* Settings modal: live % read-outs beside the audio sliders */
    const modal = document.getElementById('sfSettingsModal');
    if (modal) {
      modal.querySelectorAll('.menu-vol input[type=range]').forEach(inp => {
        if (inp.nextElementSibling && inp.nextElementSibling.classList.contains('sf-vol-val')) return;
        const v = document.createElement('span'); v.className = 'sf-vol-val'; v.setAttribute('aria-hidden', 'true');
        const sync = () => { v.textContent = Math.round(Number(inp.value) || 0) + '%'; };
        inp.insertAdjacentElement('afterend', v); sync();
        inp.addEventListener('input', sync);
      });
      const open = document.getElementById('btnSettingsOpen');
      if (open) open.addEventListener('click', () => setTimeout(() => modal.querySelectorAll('.menu-vol input[type=range]').forEach(inp => { inp.dispatchEvent(new Event('input', { bubbles: false })); }), 0));
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initLiveHudHooks, { once: true });
  else initLiveHudHooks();

})(window);

// v56: AAA Fighting-Engine tactical callout badges (High Ground, Rear Flank, Headshot, Veteran/Elite)
(function initCombatCallouts() {
  if (typeof window === 'undefined' || window.__sfCalloutsInit) return;
  window.__sfCalloutsInit = true;
  let host = null, lastMs = 0, lastLabel = '';
  function ensureHost() {
    if (host && host.isConnected) return host;
    host = document.createElement('div');
    host.id = 'sf-combat-callouts';
    host.style.cssText = 'position:fixed;top:92px;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:5px;pointer-events:none;z-index:260;';
    document.body.appendChild(host);
    return host;
  }
  window.addEventListener('sf:combat-callout', (ev) => {
    const d = (ev && ev.detail) || {};
    const label = String(d.label || '').trim();
    if (!label) return;
    const now = performance.now();
    if (label === lastLabel && now - lastMs < 950) return;
    lastMs = now; lastLabel = label;
    const h = ensureHost();
    while (h.children.length >= 3) h.firstChild.remove();
    const tone = d.tone === 'vet' ? ['#ffd45c', 'rgba(38,28,8,0.84)'] : (d.tone === 'crit' ? ['#ff7050', 'rgba(42,14,12,0.84)'] : ['#42e8ff', 'rgba(10,28,42,0.84)']);
    const el = document.createElement('div');
    el.textContent = label;
    el.style.cssText = `font:700 11px/1 Orbitron,Rajdhani,sans-serif;letter-spacing:1.4px;padding:5px 12px;border-radius:4px;color:${tone[0]};background:${tone[1]};border:1px solid ${tone[0]};box-shadow:0 0 12px ${tone[1]};opacity:0;transform:translateY(6px);transition:opacity .18s ease,transform .22s ease;`;
    h.appendChild(el);
    requestAnimationFrame(() => { el.style.opacity = '1'; el.style.transform = 'translateY(0)'; });
    setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateY(-8px)'; setTimeout(() => el.remove(), 220); }, 1550);
  });
})();

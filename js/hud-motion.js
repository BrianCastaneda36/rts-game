// HUD motion helpers (swappable): only toggles the .hm-* state classes / CSS variables defined in css/hud-motion.css.
const cssMs = (name, el = document.documentElement) => { const v = getComputedStyle(el).getPropertyValue(name).trim(); return v.endsWith('ms') ? parseFloat(v) : parseFloat(v) * 1000; };
export const HM = {
  replay(el, cls = 'hm-replay') { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); },
  stagger(container) { if (!container) return; [...container.children].forEach((c, i) => c.style.setProperty('--i', i)); this.replay(container, 'hm-stagger'); },
  countUp(el, to) { // number counts up over 400ms
    if (!el) return; const from = +el.dataset.v || 0; el.dataset.v = to; if (from === to) return;
    const t0 = performance.now(), D = 400; cancelAnimationFrame(el._hmRaf);
    const step = t => { const k = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(from + (to - from) * e); if (k < 1) el._hmRaf = requestAnimationFrame(step); };
    el._hmRaf = requestAnimationFrame(step);
  },
  delta(host, n) { if (!host || !n) return; const s = document.createElement('span'); s.className = 'hm-delta ' + (n > 0 ? 'up' : 'down'); s.textContent = (n > 0 ? '+' : '') + n; host.appendChild(s); setTimeout(() => s.remove(), cssMs('--t-slow') + 50); },
  shake(el) { this.replay(el, 'hm-shake'); },
  alert(stack, html, cls = '') { // slide in, hold --alert-hold, exit
    if (!stack) return null; const a = document.createElement('div'); a.className = 'alert hm-alert ' + cls; a.innerHTML = html; stack.prepend(a);
    while (stack.children.length > 4) stack.lastChild.remove();
    setTimeout(() => { a.classList.add('hm-leave'); setTimeout(() => a.remove(), cssMs('--t-base') * 0.7 + 40); }, cssMs('--t-base') + cssMs('--alert-hold'));
    return a;
  },
  ping(host, x, y) { if (!host) return; const p = document.createElement('i'); p.className = 'mmping hm-ping'; p.style.left = x + '%'; p.style.top = y + '%'; host.appendChild(p); setTimeout(() => p.remove(), 2500); },
  tipDelay() { return cssMs('--tip-delay'); },
  showTip(el, on) { if (el) el.classList.toggle('hm-show', on); },
  banner(el, html) { if (!el) return; el.innerHTML = html; el.style.display = 'block'; this.replay(el, 'hm-banner'); clearTimeout(el._hmT); el._hmT = setTimeout(() => { el.style.display = 'none'; }, 2800); },
};

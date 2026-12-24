/* starfall_overlay.js (optional, ~1.5 KB): SfOverlay.picker(el, opts) and SfOverlay.toast(msg, opts). Plain JS, no deps. */
(function (w) {
  var SfOverlay = w.SfOverlay = w.SfOverlay || {};
  /* Difficulty picker. el = the .sf-slot (or any node). opts: {value:'normal', options:[['easy','Easy'],...], label:'AI difficulty', hints:{easy:'..'}, onChange(v)}. Returns {get,set,el}. */
  SfOverlay.picker = function (el, o) {
    o = o || {}; var opts = o.options || [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], val = o.value || 'normal', hints = o.hints || {};
    el.innerHTML = '<div class="sf-diff" role="radiogroup" aria-label="' + (o.label || 'AI difficulty') + '"><span class="sf-diff__lbl" aria-hidden="true">' + (o.label || 'AI difficulty') + '</span><div class="sf-diff__seg">' +
      opts.map(function (p) { return '<button type="button" class="sf-diff__opt" role="radio" data-diff="' + p[0] + '">' + p[1] + '</button>'; }).join('') + '</div><p class="sf-diff__hint" aria-live="polite"></p></div>';
    var btns = [].slice.call(el.querySelectorAll('.sf-diff__opt')), hint = el.querySelector('.sf-diff__hint');
    function set(v, fire) { val = v; btns.forEach(function (b) { var on = b.dataset.diff === v; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; }); hint.textContent = hints[v] || ''; if (fire && o.onChange) o.onChange(v); }
    el.querySelector('.sf-diff__seg').addEventListener('click', function (e) { var b = e.target.closest('.sf-diff__opt'); if (b && !b.disabled) set(b.dataset.diff, true); });
    el.querySelector('.sf-diff__seg').addEventListener('keydown', function (e) { /* roving radio: arrows move + select, Home/End jump */
      var i = btns.indexOf(document.activeElement), n = btns.length, d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (e.key === 'Home') i = 0; else if (e.key === 'End') i = n - 1; else if (d && i > -1) i = (i + d + n) % n; else return;
      e.preventDefault(); e.stopPropagation(); btns[i].focus(); set(btns[i].dataset.diff, true); });
    set(val, false); return { get: function () { return val; }, set: function (v) { set(v, false); }, el: el.firstChild };
  };
  /* Toast stack. variant 'error' (default) or 'info'. msg may contain <b>; pass plain text unless you trust it. Same message already showing = restarts its timer (no spam). */
  var host, MAX = 4;
  SfOverlay.toast = function (msg, o) {
    o = o || {}; if (!host) { host = document.createElement('div'); host.className = 'sf-toasts'; host.setAttribute('role', 'log'); host.setAttribute('aria-live', 'polite'); document.body.appendChild(host); }
    var v = o.variant || 'error', key = v + '|' + msg, t = [].filter.call(host.children, function (c) { return c.dataset.k === key && c.classList.contains('is-open'); })[0];
    if (!t) {
      t = document.createElement('div'); t.className = 'sf-toast sf-toast--' + v; t.dataset.k = key; t.setAttribute('role', v === 'error' ? 'alert' : 'status');
      t.innerHTML = '<span class="sf-toast__ic" aria-hidden="true"></span><span class="sf-toast__msg"></span>'; t.lastChild[o.html ? 'innerHTML' : 'textContent'] = msg; host.appendChild(t);
      while (host.children.length > MAX) host.firstChild.remove();
      void t.offsetWidth; t.classList.add('is-open');
    }
    clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove('is-open'); setTimeout(function () { t.remove(); }, 260); }, o.ms || 2600);
    return t;
  };
})(window);

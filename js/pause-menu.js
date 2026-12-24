/* pause-menu.js — STARFALL pause menu + end screen enhancer (framework-free, Web Animations not needed: CSS transitions do the motion,
   so it keeps running while the game loop is paused). Safe to load before or after the game; the game never has to call it.

   Pause menu  — hooks #sfPause:
     opens when  : window event 'sf:pause-open' (dispatch on window, document or #sfPause), OR #sfPause gets .is-open, OR it becomes
                   visible (hidden attr removed / aria-hidden != "true" / inline display not "none" / a class that un-hides it).
     closes when : 'sf:pause-close', OR .is-open removed, OR it becomes hidden (the close animation still plays; see .sf-closing).
   It adds .sf-armed (motion on), keeps .is-open in sync, upgrades markup (classes, label/bar/chevron spans, hints), and adds keyboard nav:
     ↑/↓/Home/End move focus between .sf-btn, Tab/Shift+Tab are trapped inside, hover moves focus, focus returns to the opener on close.
     Esc / P / Enter are NOT handled here (the game owns Esc/P; Enter/Space are native button clicks).
   Optional API  — window.SfPauseMenu: {open, close, toggle, isOpen, setRace(r), setTitle(t), configure({confirm:['restart','quit']}), refresh()}.
     (open/close just dispatch the same events and toggle .is-open; they are for the demo and tests.)
   End screen    — window.SfEndScreen.show({result:'victory'|'defeat'|'neutral', title, eyebrow, sub, race, accent, stats:[{label,value,prefix,suffix}],
                    actions:[{id,label,primary}], onSelect(id), inputDelay}) and .hide(). One call replaces the old #msg innerHTML. */
(function (g) {
  'use strict';
  var doc = document, reduced = function () { return g.matchMedia && g.matchMedia('(prefers-reduced-motion: reduce)').matches; };
  var cfg = { confirm: [], confirmMs: 3000, hints: true, eyebrow: 'STARFALL' };
  var NAV = '.sf-btn:not([disabled]):not([aria-disabled="true"]),[data-sf-nav]';
  var FOCUSABLE = 'button:not([disabled]),[href],input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  var OWN_ARROWS = 'input,select,textarea,[role=radio],[role=slider],[role=tab],[data-sf-own-arrows]';
  var SKIP_BTN = '.sf-slot button,[role=radiogroup] button,[role=radio],[data-sf-skip],.sf-diff button,.sf-picker button';
  var ACTION_RE = [['resume', /resume|continue|back to (game|match)/i], ['options', /option|setting/i], ['restart', /restart|retry|rematch|play again/i], ['quit', /quit|exit|leave|surrender|abandon|main menu/i]];

  function visible(el) { return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length); }
  function navItems(root) { return [].slice.call(root.querySelectorAll(NAV)).filter(visible); }
  function el(tag, cls, txt) { var e = doc.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function guessAction(b) {
    var a = b.getAttribute('data-sf-action') || b.getAttribute('data-action'); if (a) return a.toLowerCase();
    var s = (b.id + ' ' + b.textContent).trim();
    for (var i = 0; i < ACTION_RE.length; i++) if (ACTION_RE[i][1].test(s)) return ACTION_RE[i][0];
    return '';
  }
  /** Give a bare <button> the .sf-btn inner structure (idempotent). Keeps the original node, so game listeners survive.
   *  v38: a <small> hint inside the label ("(Esc / P)") becomes the key-cap, a leading pictograph (▶ ⚙ ↻ ◀) becomes a drawn icon, and the
   *  legacy menu classes (.big from style.css) are dropped so they cannot out-rank .sf-btn. */
  var ICON_ACTIONS = { resume: 1, options: 1, restart: 1, quit: 1, back: 1, 'confirm-yes': 1, 'confirm-no': 1, menu: 'quit', 'main-menu': 'quit', fullgfx: 1 };
  function upgradeButton(b, action, keyHint) {
    b.classList.add('sf-btn'); b.classList.remove('big');
    if (!b.hasAttribute('type')) b.setAttribute('type', 'button');
    if (action && !b.hasAttribute('data-sf-action')) b.setAttribute('data-sf-action', action);
    if (b.querySelector('.sf-btn__label')) return;
    var small = b.querySelector('small'); if (small) { keyHint = small.textContent.replace(/[()]/g, '').trim(); small.parentNode.removeChild(small); }
    var label = el('span', 'sf-btn__label'); while (b.firstChild) label.appendChild(b.firstChild);
    var ic = null, f = label.firstChild;
    var act = (b.getAttribute('data-sf-action') || action || '').toLowerCase(), key = ICON_ACTIONS[act];
    if (f && f.nodeType === 3) { var m = /^\s*(\p{So}[\uFE0E\uFE0F]?)\s*/u.exec(f.nodeValue); if (m) f.nodeValue = f.nodeValue.slice(m[0].length); else if (!key) key = 0; if (m || key) { ic = el('i', 'sf-btn__ic'); ic.setAttribute('aria-hidden', 'true'); if (key) ic.setAttribute('data-icon', key === 1 ? act : key); else ic.textContent = m[1]; } }
    else if (key) { ic = el('i', 'sf-btn__ic'); ic.setAttribute('aria-hidden', 'true'); ic.setAttribute('data-icon', key === 1 ? act : key); }
    else if (!f || f.nodeType !== 3) { /* label starts with an element: leave as is */ }
    b.appendChild(el('i', 'sf-btn__bar')); if (ic) b.appendChild(ic); b.appendChild(label);
    if (keyHint) b.appendChild(el('kbd', 'sf-btn__key', keyHint));
    b.appendChild(el('i', 'sf-btn__chev')); b.appendChild(el('i', 'sf-btn__sheen')); b.appendChild(el('i', 'sf-btn__timer'));
    ['bar', 'chev', 'sheen', 'timer'].forEach(function (n) { var n_ = b.querySelector('.sf-btn__' + n); if (n_) n_.setAttribute('aria-hidden', 'true'); });
  }

  /* ======================================================= keyboard nav shared by pause + end screen */
  function onNavKey(e, root, axis) {
    var items = navItems(root); if (!items.length) return;
    var a = doc.activeElement, i = items.indexOf(a), t = e.target;
    if (e.key === 'Tab') {                                    // focus trap (WAI-ARIA APG modal dialog)
      var f = [].slice.call(root.querySelectorAll(FOCUSABLE)).filter(visible); if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (!root.contains(a)) { e.preventDefault(); first.focus({ preventScroll: true }); }
      else if (e.shiftKey && a === first) { e.preventDefault(); last.focus({ preventScroll: true }); }
      else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus({ preventScroll: true }); }
      e.stopPropagation(); return;
    }
    var next = null, k = e.key, isRange = !!(t && t.matches && t.matches('input[type=range]'));
    var row = a && a.closest && a.closest('.sf-menu--row'); if (row) axis = 'both';   // Yes / No sit side by side: Left/Right move too
    if (isRange && (k === 'Home' || k === 'End' || k === 'PageUp' || k === 'PageDown')) return;           // native: jump to min / max / step
    if (t && t.matches && t.matches(OWN_ARROWS) && !(isRange && (k === 'ArrowUp' || k === 'ArrowDown')) && (k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight')) return;   // a slider keeps Left/Right, gives Up/Down to the menu
    if ((k === 'Home' || k === 'End') && t && t.matches && t.matches('input,select,textarea')) return;
    var fwd = k === 'ArrowDown' || (axis === 'x' && k === 'ArrowRight') || (axis === 'both' && k === 'ArrowRight');
    var back = k === 'ArrowUp' || (axis === 'x' && k === 'ArrowLeft') || (axis === 'both' && k === 'ArrowLeft');
    if (fwd) next = items[(i + 1) % items.length]; else if (back) next = items[(i - 1 + items.length) % items.length];
    else if (k === 'Home') next = items[0]; else if (k === 'End') next = items[items.length - 1];
    if (!next) return;
    e.preventDefault(); e.stopPropagation(); next.focus({ preventScroll: true });
  }
  function hoverFocus(root) {
    root.addEventListener('pointerover', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      var b = e.target.closest && e.target.closest('.sf-btn'); if (b && root.contains(b) && doc.activeElement !== b && !b.disabled) b.focus({ preventScroll: true });
    });
  }

  /* ======================================================= PAUSE MENU */
  var P = { root: null, panel: null, on: false, opener: null, closingTimer: 0, mo: null, confirmBtn: null, confirmTimer: 0, internal: false };
  function displayed(root) { return g.getComputedStyle(root).display !== 'none'; }
  var VIEW_SEL = ':scope > .sf-pause-view, :scope > [data-sf-view]';
  var VIEW_ORDER = ['main'];
  var HINTS = {
    main: '<span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span><span><kbd>Enter</kbd> Select</span><span><kbd>Esc</kbd> Resume</span>',
    opts: '<span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span><span><kbd>←</kbd><kbd>→</kbd> Adjust</span><span><kbd>Esc</kbd> Back</span>',
    confirm: '<span><kbd>←</kbd><kbd>→</kbd> Choose</span><span><kbd>Enter</kbd> Select</span><span><kbd>Esc</kbd> Cancel</span>'
  };
  var VIEW_EYEBROW = { opts: 'Options', confirm: 'Confirm' };
  function viewName(v, i) { var n = v.getAttribute('data-sf-view'); if (!n) n = (v.id || '').replace(/^sfpause/i, '').toLowerCase() || ('v' + i); return n; }
  function currentView() { return P.panel && P.panel.querySelector(':scope > .sf-view:not([hidden])'); }
  function setHints(name) { var h = P.panel && P.panel.querySelector('.sf-hints'); if (h && h.getAttribute('data-v') !== name) { h.innerHTML = HINTS[name] || HINTS.main; h.setAttribute('data-v', name); } }
  /** Make one group of buttons a .sf-menu and upgrade them. host = the panel (legacy flat markup) or one view. */
  function groupMenu(host, isView) {
    var btns = [].slice.call(host.querySelectorAll('button')).filter(function (b) { return !b.matches(SKIP_BTN); });
    if (!btns.length) return;
    var menu = isView && host.classList.contains('sf-menu') ? host : (isView ? host.querySelector(':scope > .sf-menu') : host.querySelector('.sf-menu'));
    if (!menu) {
      var p0 = btns[0].parentElement, same = btns.every(function (b) { return b.parentElement === p0; });
      if (same && p0 !== host) { menu = p0; menu.classList.add('sf-menu'); }
      else if (same && isView && [].every.call(host.children, function (c) { return c.tagName === 'BUTTON'; })) { menu = host; menu.classList.add('sf-menu'); }
      else { menu = el('div', 'sf-menu'); btns[0].parentNode.insertBefore(menu, btns[0]); btns.forEach(function (b) { menu.appendChild(b); }); }
    }
    if (menu.classList.contains('menu-row') || menu.classList.contains('two')) menu.classList.add('sf-menu--row');
    btns.forEach(function (b, i) {
      var act = guessAction(b);
      upgradeButton(b, act, act === 'resume' ? 'ESC' : '');
      if (!/\bsf-btn--/.test(b.className)) { if (act === 'resume' || act === 'confirm-no') b.classList.add('sf-btn--primary'); else if (act === 'quit' || act === 'confirm-yes') b.classList.add('sf-btn--danger'); }
      b.style.setProperty('--i', String(Math.min(3 + i, 7)));
    });
  }
  /** <label>Master<input type=range></label> -> name | slider | value read-out. Nodes stay, so the game's oninput handlers keep working. */
  function upgradeFields(v) {
    [].forEach.call(v.querySelectorAll('.menu-vol,.sf-pause-vol'), function (g_) { g_.classList.add('sf-fields'); var h = g_.querySelector('.vol-hdr'); if (h && !h.classList.contains('sf-view__hdr')) { h.classList.add('sf-view__hdr'); h.textContent = h.textContent.replace(/^[^\p{L}\p{N}]+/u, ''); } });
    [].forEach.call(v.querySelectorAll('label'), function (l) {
      var r = l.querySelector('input[type=range]'); if (!r || l.classList.contains('sf-field')) return;
      l.classList.add('sf-field'); r.classList.add('sf-range'); r.setAttribute('data-sf-nav', '');
      var nm = el('span', 'sf-field__name'); [].slice.call(l.childNodes).forEach(function (n) { if (n !== r) nm.appendChild(n); }); l.insertBefore(nm, r);
      var out = el('output', 'sf-field__val'); out.setAttribute('aria-hidden', 'true'); l.appendChild(out);
      r.addEventListener('input', function () { syncRange(r); }); r.addEventListener('change', function () { syncRange(r); });
    });
    refreshRanges(v);
  }
  function syncRange(r) {
    var min = +r.min || 0, max = r.max === '' ? 100 : +r.max, p = max > min ? Math.max(0, Math.min(1, (+r.value - min) / (max - min))) : 0, out = r.parentNode && r.parentNode.querySelector('.sf-field__val');
    r.style.setProperty('--p', String(p)); if (out) { var txt = Math.round(+r.value) + (max === 100 && min === 0 ? '%' : ''); if (out.textContent !== txt) out.textContent = txt; }   // re-writing identical text still mutates the DOM and would re-trigger the child observer
  }
  function refreshRanges(v) { [].forEach.call((v || P.panel).querySelectorAll('input.sf-range'), syncRange); }
  function normalize() {
    var root = P.root; if (!root) return; P.internal = true;
    root.classList.add('sf-pause');
    if (!root.hasAttribute('role')) root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    var panel = root.querySelector('.sf-panel');
    if (!panel) {                                              // pick the container that holds the buttons, else wrap the children
      var b0 = root.querySelector('button'); var host = b0 && b0.parentElement;
      while (host && host.parentElement !== root && host !== root) host = host.parentElement;
      if (host && host !== root && host.querySelectorAll('button').length >= 2 && root.children.length === 1) { panel = host; }
      else { panel = el('div', 'sf-panel'); while (root.firstChild) panel.appendChild(root.firstChild); root.appendChild(panel); }
      panel.classList.add('sf-panel');
    }
    P.panel = panel; panel.classList.remove('menu-card');      // v38: .menu-card (style.css) paints its own box under the kit's frame
    var title = panel.querySelector('.sf-title') || panel.querySelector('h1,h2,h3,h4'); if (title) { title.classList.add('sf-title'); if (!title.id) title.id = 'sfPauseTitle'; root.setAttribute('aria-labelledby', title.id); }
    if (cfg.eyebrow && !panel.querySelector('.sf-eyebrow')) { var ey = el('p', 'sf-eyebrow', cfg.eyebrow); ey.setAttribute('aria-hidden', 'true'); panel.insertBefore(ey, panel.firstChild); }
    var note = panel.querySelector(':scope > .sf-pause-note,:scope > [data-sf-note]'); if (note) { note.classList.add('sf-note'); if (title) title.classList.add('sf-title--note'); if (!note.hasAttribute('aria-live')) note.setAttribute('aria-live', 'polite'); }
    var views = [].slice.call(panel.querySelectorAll(VIEW_SEL));
    if (views.length) {
      views.forEach(function (v, i) {
        v.classList.add('sf-view'); v.setAttribute('data-sf-view', viewName(v, i)); groupMenu(v, true); upgradeFields(v);
        var cf = v.querySelector('.sf-pause-confirm-text'); if (cf) cf.classList.add('sf-confirm-text');
      });
    } else groupMenu(panel, false);
    var slot = panel.querySelector('.sf-slot');
    if (!slot) { slot = el('div', 'sf-slot'); slot.setAttribute('data-sf-slot', ''); var first = views[0] || panel.querySelector('.sf-menu'); panel.insertBefore(slot, first ? (first.parentNode === panel ? first : first.parentNode) : null); }
    else if (views.length && (slot.compareDocumentPosition(views[0]) & 2)) panel.insertBefore(slot, views[0]);   // the picker sits ABOVE the buttons
    if (cfg.hints && !panel.querySelector('.sf-hints') && root.getAttribute('data-sf-hints') !== 'off') {
      var h = el('div', 'sf-hints'); h.setAttribute('aria-hidden', 'true'); panel.appendChild(h); setHints('main');
    }
    var cv = currentView(); if (cv) { P.view = viewName(cv, 0); panel.setAttribute('data-sf-view', P.view); setHints(P.view); }
    P.internal = false;
  }
  /** The game swaps views by toggling [hidden] (main / opts / confirm). Follow it: state attribute, hints, read-outs, slide, height, focus. */
  function viewChanged() {
    var v = currentView(); if (!v || !P.panel) return; var name = viewName(v, 0), prev = P.view; if (name === prev) return;
    var h0 = P.lastH; P.view = name; P.panel.setAttribute('data-sf-view', name); setHints(name); refreshRanges(v);
    var ey = P.panel.querySelector('.sf-eyebrow'); if (ey) ey.textContent = cfg.eyebrow + (VIEW_EYEBROW[name] ? ' \u00B7 ' + VIEW_EYEBROW[name] : '');
    var live = P.on && prev && P.openedAt && (performance.now() - P.openedAt > 450);
    if (live) {
      var dir = name === 'main' ? 'back' : 'fwd'; v.classList.remove('sf-view-in--fwd', 'sf-view-in--back'); void v.offsetWidth; v.classList.add('sf-view-in--' + dir);
      clearTimeout(v.__sfT); v.__sfT = setTimeout(function () { v.classList.remove('sf-view-in--fwd', 'sf-view-in--back'); }, 700);
      animateHeight(h0);
    }
    var ae = doc.activeElement;
    if (live || !(ae && v.contains(ae) && visible(ae))) {   // after a real view change, always land on the view's own first control (a hover may have focused a button that is now hidden)               // focus was on a button that just disappeared
      var f = name === 'main' ? (P.trigger && P.trigger.isConnected && visible(P.trigger) ? P.trigger : v.querySelector('.sf-btn--primary')) : (v.querySelector('[data-sf-initial]') || navItems(v)[0]);
      if (f) f.focus({ preventScroll: true });
    }
  }
  function animateHeight(h0) {
    var p = P.panel, h1 = p.offsetHeight; if (!h0 || Math.abs(h1 - h0) < 3 || reduced()) return;
    p.classList.add('sf-resizing'); p.style.height = h0 + 'px'; void p.offsetHeight; p.style.height = h1 + 'px'; P.resizing = true;
    clearTimeout(P.rt); P.rt = setTimeout(function () { p.style.height = ''; p.classList.remove('sf-resizing'); P.resizing = false; P.lastH = p.offsetHeight; }, 330);
  }
  function autoRace() { var r = P.root.getAttribute('data-race') ? null : (doc.body.getAttribute('data-race') || doc.documentElement.getAttribute('data-race')); if (r) P.root.setAttribute('data-race', r); }
  function setOn(on, opts) {
    var root = P.root; if (!root) return; opts = opts || {};
    if (on) {
      clearTimeout(P.closingTimer); root.classList.remove('sf-closing');
      if (P.on && !opts.replay && root.classList.contains('is-open')) return;
      P.on = true; autoRace(); normalize();
      P.openedAt = performance.now();
      var ae = doc.activeElement; if (ae && !root.contains(ae) && ae !== doc.body) P.opener = ae;
      P.internal = true; root.classList.remove('is-open'); void root.offsetWidth; root.classList.add('is-open'); P.lastCls = true; P.lastHidden = gameHidden(); P.internal = false;
      doc.documentElement.classList.add('sf-menu-open');
      var cv = currentView() || root, f = cv.querySelector('[data-sf-initial]') || cv.querySelector('.sf-btn--primary') || navItems(cv)[0];
      if (f) f.focus({ preventScroll: true });
      root.dispatchEvent(new CustomEvent('sf:menu-shown', { bubbles: true }));
    } else {
      if (!P.on) return; P.on = false; disarmConfirm();
      P.internal = true;
      if (opts.instant) root.classList.remove('sf-closing');
      else { root.classList.add('sf-closing'); clearTimeout(P.closingTimer); P.closingTimer = setTimeout(function () { root.classList.remove('sf-closing'); P.lastHidden = gameHidden(); }, reduced() ? 200 : 300); }
      root.classList.remove('is-open'); P.lastCls = false; P.internal = false;
      doc.documentElement.classList.remove('sf-menu-open');
      var o = P.opener; P.opener = null; if (root.contains(doc.activeElement) || doc.activeElement === doc.body) { if (o && o.isConnected && o.focus) o.focus({ preventScroll: true }); else if (doc.activeElement && doc.activeElement.blur) doc.activeElement.blur(); }
      root.dispatchEvent(new CustomEvent('sf:menu-hidden', { bubbles: true }));
    }
  }
  function gameHidden() { var r = P.root; return r.hidden || r.style.display === 'none' || r.getAttribute('aria-hidden') === 'true' || (!r.classList.contains('sf-closing') && displayed(r) === false); }
  /** Follow what the game does to #sfPause: .is-open toggled, or hidden / aria-hidden / inline display / its own CSS un-hiding it. */
  function sync() {
    var root = P.root; if (!root || P.internal || root.classList.contains('sf-closing')) return;
    var cls = root.classList.contains('is-open');
    if (cls !== P.lastCls) { P.lastCls = cls; if (cls && !P.on) setOn(true, { replay: true }); else if (!cls && P.on) setOn(false); P.lastHidden = gameHidden(); return; }
    var h = gameHidden(); if (h === P.lastHidden) return; P.lastHidden = h;
    if (!h) setOn(true, { replay: true }); else if (P.on) setOn(false);
  }
  function disarmConfirm() { clearTimeout(P.confirmTimer); var b = P.confirmBtn; if (b) { b.classList.remove('is-armed-confirm'); var l = b.querySelector('.sf-btn__label'); if (l && b.__sfLabel) l.textContent = b.__sfLabel; b.removeAttribute('aria-live'); } P.confirmBtn = null; }
  function onClickCapture(e) {                                 // optional "press twice" guard for destructive buttons (off by default)
    var root = P.root; if (!root || !P.on) return; var b = e.target.closest && e.target.closest('.sf-btn'); if (!b || !root.contains(b)) return;
    var act = b.getAttribute('data-sf-action') || guessAction(b), want = cfg.confirm.indexOf(act) > -1 || b.hasAttribute('data-sf-confirm');
    if (!want) { if (P.confirmBtn && P.confirmBtn !== b) disarmConfirm(); return; }
    if (P.confirmBtn === b) { disarmConfirm(); return; }       // second click: let it through
    e.stopImmediatePropagation(); e.preventDefault(); disarmConfirm();
    var l = b.querySelector('.sf-btn__label'); b.__sfLabel = l ? l.textContent : ''; if (l) l.textContent = b.getAttribute('data-sf-confirm-label') || 'Confirm ' + (b.__sfLabel || act) + '?';
    b.classList.add('is-armed-confirm'); b.setAttribute('aria-live', 'polite'); P.confirmBtn = b;
    b.style.setProperty('--sf-confirm-ms', cfg.confirmMs + 'ms'); var tm = b.querySelector('.sf-btn__timer'); if (tm) { tm.style.animation = 'none'; void tm.offsetWidth; tm.style.animation = ''; }
    P.confirmTimer = setTimeout(disarmConfirm, cfg.confirmMs);
  }
  function onKeyCapture(e) {
    if (!P.on || !P.root) return;
    if (e.key === 'Escape' && P.confirmBtn) { disarmConfirm(); e.stopImmediatePropagation(); e.preventDefault(); return; }   // Esc cancels a pending confirm first
    onNavKey(e, P.root, 'y');
    if (e.key.indexOf('Arrow') === 0) e.stopPropagation();   // the game scrolls the camera on arrows; a paused menu (and its sliders) must not move it
  }
  function attach(root) {
    if (P.root === root) return; P.root = root; normalize();
    root.addEventListener('pointerover', function () {}, { passive: true }); hoverFocus(root);
    P.mo = new MutationObserver(function () { sync(); }); P.mo.observe(root, { attributes: true, attributeFilter: ['class', 'hidden', 'style', 'aria-hidden'] });
    P.vo = new MutationObserver(function (ms) { for (var i = 0; i < ms.length; i++) if (ms[i].target.classList && ms[i].target.classList.contains('sf-view')) { viewChanged(); return; } });
    P.vo.observe(root, { attributes: true, attributeFilter: ['hidden'], subtree: true });
    if (g.ResizeObserver && P.panel) { P.ro = new g.ResizeObserver(function () { if (!P.resizing && P.panel) P.lastH = P.panel.offsetHeight; }); P.ro.observe(P.panel); }
    root.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('.sf-btn'); if (b && b.closest('.sf-view[data-sf-view="main"]')) P.trigger = b; }, true);   // Back / Esc returns focus here
    new MutationObserver(function () { if (!P.internal) { P.internal = true; normalize(); P.internal = false; } }).observe(root, { childList: true, subtree: true });
    var initiallyOpen = root.classList.contains('is-open') || root.getAttribute('data-sf-open') === 'true';
    P.lastHidden = gameHidden(); P.lastCls = false; root.classList.add('sf-armed');
    if (initiallyOpen) { root.classList.remove('is-open'); setOn(true); }
    root.setAttribute('data-sf-kit', '1');
  }
  function findRoot() { return doc.getElementById('sfPause') || doc.querySelector('.sf-pause'); }
  function init() {
    var r = findRoot(); if (r) { attach(r); return true; } return false;
  }
  g.addEventListener('sf:pause-open', function () { if (!P.root) init(); if (P.root) { if (!P.on) setOn(true); } }, true);
  g.addEventListener('sf:pause-close', function () { if (P.root) setOn(false); }, true);
  g.addEventListener('keydown', onKeyCapture, true);
  g.addEventListener('click', onClickCapture, true);
  if (!init()) {                                               // #sfPause may be injected later by the game
    var wait = new MutationObserver(function () { if (init()) wait.disconnect(); }); wait.observe(doc.documentElement, { childList: true, subtree: true });
    doc.addEventListener('DOMContentLoaded', function () { init(); });
  }
  function ev(name) { var t = P.root || g; t.dispatchEvent(new CustomEvent(name, { bubbles: true })); }
  g.SfPauseMenu = {
    open: function () { if (!P.root) init(); ev('sf:pause-open'); if (P.root && !P.on) setOn(true); },
    close: function () { ev('sf:pause-close'); setOn(false); },
    toggle: function () { P.on ? g.SfPauseMenu.close() : g.SfPauseMenu.open(); },
    get isOpen() { return P.on; },
    setRace: function (r) { if (P.root) P.root.setAttribute('data-race', r); },
    setTitle: function (t, eyebrow) { var x = P.panel && P.panel.querySelector('.sf-title'); if (x) x.textContent = t; var y = P.panel && P.panel.querySelector('.sf-eyebrow'); if (y && eyebrow != null) y.textContent = eyebrow; },
    get slot() { return P.panel && P.panel.querySelector('.sf-slot'); },
    configure: function (o) { for (var k in o) cfg[k] = o[k]; },
    refresh: function () { normalize(); },
    get root() { return P.root; }
  };

  /* ======================================================= END SCREEN */
  var E = { root: null, timer: 0, kd: null, show: 0 };
  var EYEBROW = { victory: 'Mission complete', defeat: 'Base lost', neutral: 'Match over' };
  function fmt(n) { return Math.round(n).toLocaleString('en-US'); }
  function countUp(node, to, pre, suf, delay) {
    if (typeof to !== 'number' || !isFinite(to)) { node.textContent = (pre || '') + String(to == null ? '' : to) + (suf || ''); return; }
    if (reduced()) { node.textContent = (pre || '') + fmt(to) + (suf || ''); return; }
    node.textContent = (pre || '') + '0' + (suf || '');
    var id = E.show; setTimeout(function () {
      var s = performance.now(), D = 600; (function tick(now) {
        if (id !== E.show) return; var p = Math.min(1, (now - s) / D), v = 1 - Math.pow(1 - p, 4); node.textContent = (pre || '') + fmt(to * v) + (suf || ''); if (p < 1) requestAnimationFrame(tick);
      })(s);
    }, delay);
  }
  function hideEnd(instant) {
    var r = E.root; if (!r) return; clearTimeout(E.timer); E.show++; r.classList.remove('is-open'); r.setAttribute('aria-hidden', 'true');
    if (E.kd) { g.removeEventListener('keydown', E.kd, true); E.kd = null; }
    if (instant) { r.remove(); E.root = null; } else { var rr = r; setTimeout(function () { if (rr !== E.root) rr.remove(); }, 400); }
  }
  g.SfEndScreen = {
    show: function (o) {
      o = o || {}; if (E.root) { E.root.remove(); E.root = null; clearTimeout(E.timer); if (E.kd) g.removeEventListener('keydown', E.kd, true); }
      E.show++; var res = o.result || 'neutral', r = el('div', 'sf-endscreen is-' + res); r.id = 'sfEnd'; r.setAttribute('role', 'dialog'); r.setAttribute('aria-modal', 'true'); r.setAttribute('aria-labelledby', 'sfEndTitle');
      var race = o.race || doc.body.getAttribute('data-race') || doc.documentElement.getAttribute('data-race'); if (race) r.setAttribute('data-race', race);
      if (o.accent) r.style.setProperty('--sf-acc', o.accent), r.style.setProperty('--sf-acc-hi', o.accentHi || o.accent);
      var title = String(o.title || (res === 'victory' ? 'Victory' : res === 'defeat' ? 'Defeat' : 'Match over')).toUpperCase();
      r.appendChild(el('div', 'sf-end-rays')); var st = el('div', 'sf-end-stage'); r.appendChild(st);
      if (o.logoHtml) { var lg = el('div', 'sf-end-logo'); lg.innerHTML = o.logoHtml; st.appendChild(lg); }
      st.appendChild(el('p', 'sf-end-eyebrow', o.eyebrow != null ? o.eyebrow : EYEBROW[res]));
      var h = el('h1', 'sf-end-title', title); h.id = 'sfEndTitle'; h.setAttribute('data-text', title); st.appendChild(h);
      var rule = el('div', 'sf-end-rule'); rule.appendChild(el('i')); st.appendChild(rule);
      if (o.badge) st.appendChild(el('div', 'sf-end-badge', o.badge));
      if (o.sub) st.appendChild(el('p', 'sf-end-sub', o.sub));
      var vals = [];
      if (o.stats && o.stats.length) { var ul = el('ul', 'sf-end-stats'); ul.setAttribute('data-count', String(o.stats.length));
        o.stats.forEach(function (s, i) { var li = el('li'); li.style.setProperty('--i', i); li.appendChild(el('span', 'sf-end-k', s.label)); var v = el('b', 'sf-end-v'); li.appendChild(v); ul.appendChild(li); vals.push([v, s, i]); }); st.appendChild(ul); }
      var acts = o.actions || [{ id: 'menu', label: 'Main menu', primary: true }, { id: 'restart', label: 'Restart' }], bar = el('div', 'sf-end-actions'), btns = [];
      acts.forEach(function (a, i) { var b = el('button', 'sf-btn' + (a.primary ? ' sf-btn--primary' : '') + (a.danger ? ' sf-btn--danger' : ''), a.label); b.type = 'button'; b.setAttribute('data-sf-action', a.id); b.style.setProperty('--i', i); upgradeButton(b, a.id);
        b.classList.add('is-locked'); b.setAttribute('aria-disabled', 'true'); bar.appendChild(b); btns.push(b);
        b.addEventListener('click', function (e) { if (b.getAttribute('aria-disabled') === 'true') { e.preventDefault(); e.stopImmediatePropagation(); return; }
          r.dispatchEvent(new CustomEvent('sf:end-select', { bubbles: true, detail: { id: a.id } })); if (o.onSelect) o.onSelect(a.id, b); }); });
      st.appendChild(bar); hoverFocus(r); doc.body.appendChild(r); E.root = r;
      var delay = o.inputDelay != null ? o.inputDelay : (reduced() ? 150 : 1100);   // ignore stray key-mashing from the match for a beat
      E.kd = function (e) { onNavKey(e, r, 'both'); }; g.addEventListener('keydown', E.kd, true);
      void r.offsetWidth; r.classList.add('is-open');
      vals.forEach(function (x) { countUp(x[0], x[1].value, x[1].prefix, x[1].suffix, reduced() ? 0 : 760 + x[2] * 60); });
      E.timer = setTimeout(function () { btns.forEach(function (b) { b.classList.remove('is-locked'); b.removeAttribute('aria-disabled'); }); var p = r.querySelector('.sf-btn--primary') || btns[0]; if (p) p.focus({ preventScroll: true }); }, delay);
      return r;
    },
    hide: function (instant) { hideEnd(instant); },
    get root() { return E.root; }
  };
})(window);

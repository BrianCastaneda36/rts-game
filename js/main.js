import { setTHREE, warmShaders } from './T.js';
import { profile } from './profile.js';
import { Menu } from './menu.js';
import { audio } from './audio.js';
import { playCutscene, openList, INTRO, CLIPS } from './cutscene.js';
import { RACES } from './races.js';

function bootLog(msg, frac) {
  performance.mark('boot:' + msg);
  console.log('[boot]', (performance.now() / 1000).toFixed(2) + 's', msg);
  for (const id of ['bootProg', 'loadScreen']) {
    const el = document.getElementById(id); if (!el) continue;
    if (frac >= 1) { el.hidden = true; continue; }
    if (id === 'bootProg') el.hidden = false;
    const bar = el.querySelector('.bootProg-bar'), lab = el.querySelector('.bootProg-msg');
    if (bar && frac != null) bar.style.width = Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%';
    if (lab) lab.textContent = msg;
  }
}
// v30: SW update request gate. When the new worker calls skipWaiting, Chromium stops the old (still controlling) worker to activate it.
// Any page fetch or postMessage routed to the old worker in that 5-15 ms window restarts it and the activation is dropped until the
// old worker's 30 s idle stop. So from updatefound (or a waiting worker) until controllerchange, nothing on the page starts SW-routed
// work: loaders await __sfGate.wait() (queued, not dropped). Released on controllerchange, on the new worker going redundant/erroring,
// or after a 4 s cap (then everything queued continues and the page just runs the old build until the claim).
const sfGate = window.__sfGate = (() => {
  let on = false, waiters = [], timer = null, since = 0;
  const g = {
    log: [],
    get active() { return on; },
    engage(why, capMs = 4000) {
      if (on) return; on = true; since = performance.now(); g.log.push(['on', why, Math.round(since)]);
      timer = setTimeout(() => g.release('cap'), capMs);
    },
    release(why) {
      if (!on) return; on = false; clearTimeout(timer); g.log.push(['off', why, Math.round(performance.now() - since)]);
      const w = waiters; waiters = []; for (const f of w) { try { f(); } catch (e) {} }
    },
    wait() { return on ? new Promise(r => waiters.push(r)) : Promise.resolve(); },
  };
  return g;
})();
const RNAME = { BlueAvian: 'Blue Avian', Reptilian: 'Reptilian', Nordic: 'Nordic', Mantis: 'Mantis', Anunnaki: 'Anunnaki' };

async function boot() {
  profile.load();
  // v40: after a fallback to the WebGL build (safe graphics mode), carry the reason from the previous page into window.__errs and say so
  try {
    const bad = +localStorage.getItem('sf_gpu_bad'), rs = localStorage.getItem('sf_gpu_reason');
    if (rs && bad > 0 && Date.now() - bad < 7 * 864e5 && window.__THREE_BUILD === 'webgl') {
      const r = JSON.parse(rs);
      (window.__errs = window.__errs || []).push({ t: Math.round(performance.now()), kind: 'safe-mode', msg: 'Running in safe graphics mode (WebGL) after a graphics fallback' + (r.t ? ' at ' + new Date(r.t).toLocaleString() : '') + ': ' + r.why, prevErrs: r.errs || [] });
      const sfPlainReason = why => { // v41: fallback reason in plain words
        const w = String(why || '').toLowerCase();
        if (!w) return '';
        if (w.includes('blank')) return ', because the 3D view stayed blank on the previous graphics setting';
        if (w.includes('device lost')) return ', because the graphics device stopped responding';
        if (w.includes('draw error')) return ', because drawing the 3D view failed';
        if (w.includes('pipeline') || w.includes('post')) return ', because the graphics effects could not start';
        return ', because of a graphics problem on the previous setting';
      };
      const note = () => {
        if (document.getElementById('sfSafeNote')) return;
        const d = document.createElement('div'); d.id = 'sfSafeNote'; d.className = 'sf-safemode-note'; d.setAttribute('role', 'status');
        d.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:1500'; // minimal layout only: Motion Designer styles .sf-safemode-note later
        d.innerHTML = '<span>Safe graphics mode: using the WebGL renderer for stability' + sfPlainReason(r.why) + '. You can try full graphics again in Options.</span><button class="sf-safemode-dismiss" aria-label="Dismiss">&#10005;</button>';
        d.querySelector('button').onclick = () => d.remove(); document.body.appendChild(d);
      };
      if (document.body) note(); else addEventListener('DOMContentLoaded', note);
    }
  } catch (e) {}
  let settleGlb; const world = { renderer: null, name: '', menu3d: null, glbReady: new Promise(r => { settleGlb = r; }) };

  // a second call (double-click on Single Player, a harness click on top of the user's) returns the match already starting: a second Game would build
  // a second scene + pipeline on the shared renderer and compile every program twice (the 6-8 s click-at-5 s hang)
  let _startP = null;
  const startGame = opts => { if (_startP) return _startP; _startP = startGameOnce(opts).catch(e => { _startP = null; throw e; }); return _startP; };
  const startGameOnce = async (opts) => {
    await sfGate.wait(); // v30: capped; ensureFresh decides about the update below
    const ls = document.getElementById('loadScreen'); if (ls) ls.hidden = false; const _up = document.getElementById('sfUpdating'); if (_up) _up.hidden = true; document.documentElement.classList.remove('sf-boot'); try { if (window.__sfDismissBoot) window.__sfDismissBoot(); } catch (e) {}
    bootLog('Starting match…', 0.05);
    const races = [...new Set(opts.slots.map(s => s.race).filter(r => RNAME[r]))];
    world.wantRaces = races; world.ownRace = opts.slots[opts.me || 0].race; if (world.prioritize) world.prioritize(races, true, world.ownRace); // the match's races jump the model queue
    // combat + unit sounds are fetched once the first frame is up (audio.preloadGame below): at 5 Mbps they would compete with the loaders for the first seconds
    world.matchStarted = true; if (world.mp4Prefetch) world.mp4Prefetch.abort(); // an unfinished cutscene prefetch must not compete with the clip's own stream
    for (const href of ['js/game.js', 'js/touch.js']) { const l = document.createElement('link'); l.rel = 'modulepreload'; l.href = href; document.head.appendChild(l); } // fetch the game's module closure while the cutscene plays (no evaluation yet)
    if (opts.mode === 'sp') { // opening cinematic once (localStorage), then this race's intro once; already-seen clips are skipped. An update autostart skips only clips the player has already seen.
      const seen = k => { try { return !!localStorage.getItem(k); } catch (e) { return false; } };
      const mark = k => { try { localStorage.setItem(k, '1'); } catch (e) {} };
      if (!seen('sf_seen_intro')) { const r = await playCutscene(INTRO); if (r !== 'error') mark('sf_seen_intro'); }
      const race = opts.slots[opts.me || 0].race, rkey = 'sf_seen_race_' + race;
      const R = RACES[race], clip = R && CLIPS.find(c => c.file === R.clip);
      if (clip && !seen(rkey)) { const r = await playCutscene(clip); if (r !== 'error') mark(rkey); }
    }
    if (ls) ls.hidden = false;
    if (!world.renderer) bootLog('Downloading the 3D engine…', 0.2);
    const { renderer, name } = await world.rendererReady;
    if (world.menu3d) { world.menu3d.dispose(); world.menu3d = null; }
    if (!world.glbSettled) bootLog('Loading ' + races.map(r => RNAME[r]).join(' + ') + ' essentials…', 0.45);
    await world.glbReady; if (window.GLB && GLB.ownReady) await Promise.race([GLB.ownReady, new Promise(r => setTimeout(r, 20000))]); // gate on essentials + the player's own race; the AI races' models stream in during the match
    try { const tx = await import('./textures.js'); await tx.preloadDetailNormals(); } catch (e) {} // retry now that the KTX2 loader exists; a miss still does not swap
    if (world.terrainBake) { bootLog('Loading the battlefield textures…', 0.62); await world.terrainBake; }
    bootLog('Building the battlefield…', 0.7);
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); // paint the stage name before the heavy constructor
    const { Game } = await import('./game.js');
    document.body.classList.add('ingame');
    const game = new Game(renderer, name, opts);
    window.game = game;
    try { sessionStorage.removeItem('sf_autostart'); sessionStorage.removeItem('sf_autoopts'); } catch (e) {}
    bootLog('Compiling shaders…', 0.9);
    renderer.setAnimationLoop(() => game.frame()); // v29: the loop first (frame 1 must not wait for the touch module's fetch); nothing in the game reads game.touch
    const { Touch } = await import('./touch.js'); game.touch = new Touch(game);
    // Start the loop immediately (v24). Do not await compileAsync: on WebGL without
    // KHR_parallel_shader_compile it is a synchronous compile of every material and a
    // 4 s cap cannot interrupt it (the 7–9 s click-at-5 s hang). The first render
    // compiles only what that frame needs, behind the load screen if the pipeline is still coming up.
    try { performance.mark('sf:match-warm-start'); } catch (e) {}
    // Remaining programs: fire-and-forget, and only when compileAsync is actually async.
    try { if (!game._shaderWarm) game._shaderWarm = warmShaders(renderer, game.scene, game.camera); } catch (e) {}
    try { performance.mark('sf:match-warm-end'); performance.measure('sf:match-warm', 'sf:match-warm-start', 'sf:match-warm-end'); } catch (e) {}
    const done = () => { if (ls) ls.hidden = true; bootLog('Ready', 1); };
    setTimeout(() => { if (window.GLB && GLB.releaseHold) GLB.releaseHold(); audio.preloadGame(); }, 0); // the first frame is queued: the rest of the match's models and the combat sounds may stream now
    (function wait() {
      if (!game.pipePending && !game._warming) {
        try { if (game.dc && !game.dc.active) game.dc.warmDirectControl(); } catch (e) {}
        done();
      } else setTimeout(wait, 50);
    })();
    return game;
  };

  // Show the HTML menu immediately. Heavy work (three.js import, renderer.init, KTX2/meshopt, GLBs, the 3D hero
  // terrain) runs afterwards so a cold ?gpuwebgl=1 boot cannot stall the menu behind shader compile or MenuScene.
  window.menu = new Menu(startGame); audio.initUI(); audio.music('menu');
  try { sessionStorage.removeItem('sf_updating'); if (!sessionStorage.getItem('sf_autostart')) { const u = document.getElementById('sfUpdating'); if (u) u.hidden = true; document.documentElement.classList.remove('sf-boot'); try { if (window.__sfDismissBoot) window.__sfDismissBoot(); } catch (e2) {} } } catch (e) {}
  if (sessionStorage.getItem('sf_autostart')) { // a match-start click asked us to reload into this build; start that match once
    const kind = sessionStorage.getItem('sf_autostart'); sessionStorage.removeItem('sf_autostart');
    let opts = {}; try { opts = JSON.parse(sessionStorage.getItem('sf_autoopts') || '{}'); } catch (e) {}
    sessionStorage.removeItem('sf_autoopts');
    const apply = () => {
      const rs = document.getElementById('raceSel'), ai = document.getElementById('aiCount'), dis = document.getElementById('disastersOn'), pn = document.getElementById('playerName');
      if (rs && opts.race) { rs.value = opts.race; rs.dispatchEvent(new Event('change')); }
      if (ai && opts.aiCount != null) ai.value = opts.aiCount;
      if (dis && opts.disasters != null) dis.checked = !!opts.disasters;
      if (pn && opts.name) pn.value = opts.name;
      window.menu.closeModal && window.menu.closeModal();
      if (kind === 'sp') { window.__sfStarting = true; window.menu.single(); }
    };
    setTimeout(apply, 0);
  }
  document.getElementById('btnCutscenes').onclick = () => openList();
  const loadEl = document.getElementById('loading'); if (loadEl) loadEl.remove();
  bootLog('Loading 3D engine…', 0.08);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const hadSW = !!navigator.serviceWorker.controller;
    const pingSkip = w => { if (w && !w.__sfSkipSent && w !== navigator.serviceWorker.controller) { w.__sfSkipSent = true; try { w.postMessage({ type: 'SKIP_WAITING' }); } catch (e) {} } }; // ONE message per incoming worker (it also skips on its own); never the old worker
    const askVersion = sw => new Promise(resolve => {
      if (!sw) return resolve(null);
      if (sfGate.active && sw === navigator.serviceWorker.controller) return resolve(null); // no message to the old worker during the activation window
      const ch = new MessageChannel();
      const t = setTimeout(() => resolve(null), 800);
      ch.port1.onmessage = e => { clearTimeout(t); resolve(e.data && e.data.version || null); };
      try { sw.postMessage({ type: 'GET_VERSION' }, [ch.port2]); } catch (e) { clearTimeout(t); resolve(null); }
    });
    const showUpdating = () => { const el = document.getElementById('sfUpdating'); if (el) el.hidden = false; document.documentElement.classList.add('sf-boot'); };
    const onThisBuild = ver => !!(ver && window.__SF_BUILD && ver === window.__SF_BUILD);
    const clearUpdatingFlag = () => { try { sessionStorage.removeItem('sf_updating'); } catch (e) {} };
    // v29: everything the old page still does delays the NEW document: its parser starts only after the old page's pagehide, and a 3D menu / match
    // with a live WebGL context, rAF loops, decoders, streams and media made that 1.3-1.9 s (seconds in game). Quiet it all, then navigate on the next task.
    const quietPage = () => {
      window.__sfQuiet = true;
      try { if (world.mp4Prefetch) world.mp4Prefetch.abort(); } catch (e) {}
      try { if (world.menu3d && world.menu3d.dispose) world.menu3d.dispose(); } catch (e) {}
      try { if (window.GLB && window.GLB.halt) window.GLB.halt(); } catch (e) {} // empties the model queue, stops the KTX2/meshopt workers
      try { audio.quiet(); } catch (e) {}
      window.__sfNoWorkers = true; try { for (const w of window.__sfWorkers || []) w.terminate(); } catch (e) {} // v30: every tracked worker, not only the GLB loader's pools
      try { for (const m of document.querySelectorAll('video,audio')) { m.pause(); m.removeAttribute('src'); m.load(); } } catch (e) {} // also ends in-flight media streams
      try { window.requestAnimationFrame = () => 0; } catch (e) {} // every self-re-arming rAF loop (HUD, menu, cutscene, portraits) ends after its current callback
      try {
        const r = world.renderer;
        if (r) {
          if (r.setAnimationLoop) r.setAnimationLoop(null);
          let gl = null; try { gl = (r.backend && r.backend.gl) || (r.getContext && r.getContext()) || null; } catch (e) {}
          if (r.backend && r.backend.isWebGPUBackend && r.backend.device) { window.__gpuLost = true; try { r.backend.device.destroy(); } catch (e) {} } // __gpuLost: the device-lost banner is for real losses
          if (r.dispose) r.dispose();
          const el = r.domElement; if (el && el.parentNode) el.parentNode.removeChild(el);
          let lose = null; try { lose = gl && gl.getExtension && gl.getExtension('WEBGL_lose_context'); } catch (e) {}
          if (lose) { try { lose.loseContext(); } catch (e) {} } // the GPU process frees the context now instead of during the unload
        }
      } catch (e) {}
    };
    window.__sfQuietPage = quietPage; // also used by the QA harness to replace an in-game page
    const reloadOnce = () => {
      // never once a match has started (matchStarted: the Single Player / Host / Join start is under way): the new worker then takes control silently and the
      // update applies on the next menu or visit. A start that only has its click stashed (sf_autostart, nothing started yet) may still reload and resume.
      // a first visit (no controller at load) must never reload
      if (!hadSW) return;
      if (world.matchStarted || window.game || document.body.classList.contains('ingame')) return;
      if (window.__sfReloading) return;
      if (sessionStorage.getItem('sf_reloaded') === '1' && !sessionStorage.getItem('sf_autostart')) return;
      window.__sfReloading = true; window.__sfStarting = true; // block MenuScene: a 3 s main-thread task here delays pagehide and is the 4 s blank gap
      sessionStorage.setItem('sf_reloaded', '1'); sessionStorage.setItem('sf_updating', '1');
      quietPage();
      showUpdating();
      // v30: navigate only once the new controller is 'activated'. controllerchange fires while it is still 'activating'; a navigation sent then sits
      // unpainted (workerStart 0.7-1.0 s) until activation completes. Waiting here keeps the painted Updating overlay up instead of a blank page.
      let navd = false; const nav = () => { if (navd) return; navd = true; location.replace(location.href); };
      const c = navigator.serviceWorker.controller;
      if (c && c.state === 'activating') { c.addEventListener('statechange', () => { if (c.state !== 'activating') nav(); }); setTimeout(nav, 1500); }
      else setTimeout(nav, 0); // next task: the context release and media teardown above are queued before the navigation
    };
    const watch = r => {
      if (!r || !hadSW) return; // a first visit's installing worker is not an update: never overlay, never abort, never reload
      // a waiting worker cannot activate while the old worker is still busy serving this page's in-flight fetches (the 25 Mbps
      // case, where the first paint burst keeps the old worker occupied). Stop starting new work, then keep skipping.
      const yieldToUpdate = () => {
        if (!hadSW || world.matchStarted || window.game || document.body.classList.contains('ingame') || window.__sfReloading) return;
        const apply = () => {
          window.__sfStarting = true; // no MenuScene / match start on a document we are about to leave
          try { if (world.mp4Prefetch) world.mp4Prefetch.abort(); } catch (e) {}
          try { if (world.menu3d && world.menu3d.dispose) world.menu3d.dispose(); } catch (e) {}
          showUpdating();
          pingSkip(r.waiting); pingSkip(r.installing);
        };
        // already on this build (controller version matches): never flash Updating… again, even if update() briefly
        // reports a same-version installing worker. A real update has an incoming worker whose version differs.
        (async () => {
          { // this page was served by the controlling worker, so its build is the page's own __SF_BUILD (no message to the old worker here)
            const inc = r.waiting || r.installing;
            if (!inc) { clearUpdatingFlag(); return; }
            const iv = await askVersion(inc);
            // same-build reinstall, or still-unknown incoming after we already reloaded into this build: do not flash
            if (onThisBuild(iv) || (!iv && sessionStorage.getItem('sf_reloaded') === '1')) { clearUpdatingFlag(); return; }
          }
          apply();
        })();
      };
      let nudges = 0;
      const nudge = () => { // the old worker went idle while the page was busy and Chromium dropped the activation: one tiny SW-routed request, issued while
        // the page is otherwise quiet, gives the old worker a work -> no-work transition, which re-triggers the activation attempt
        if (!sfGate.active || !r.waiting || nudges >= 3) return; nudges++;
        fetch('sw-nudge.txt?n=' + Date.now(), { cache: 'no-store' }).catch(() => {}).finally(() => setTimeout(nudge, 1000));
      };
      const gateOn = why => { if (!world.matchStarted && !window.game && !document.body.classList.contains('ingame')) sfGate.engage(why); };
      const arm = w => {
        if (!w || w.__sfArmed) return; w.__sfArmed = true;
        w.addEventListener('statechange', () => {
          if (w.state === 'redundant') { sfGate.release('redundant'); return; } // failed install / replaced: run the old build, never stay frozen
          if (w.state === 'installed') { pingSkip(w); setTimeout(nudge, 700); yieldToUpdate(); }
        });
      };
      if (r.installing || r.waiting) gateOn(r.waiting ? 'waiting' : 'installing');
      arm(r.installing); arm(r.waiting); pingSkip(r.waiting);
      if (r.waiting) setTimeout(nudge, 300);
      r.addEventListener('updatefound', () => { gateOn('updatefound'); arm(r.installing); yieldToUpdate(); });
      if (r.waiting || r.installing) yieldToUpdate();
    };
    const cap = ms => new Promise(r => setTimeout(r, ms));
    const within = (p, ms, dflt = null) => Promise.race([Promise.resolve(p).catch(() => dflt), cap(ms).then(() => dflt)]); // nothing below may wait without a limit
    // only an update (there was already a controlling worker) reloads; a first visit's claim must not, even if a click already stashed sf_autostart
    navigator.serviceWorker.addEventListener('controllerchange', () => { sfGate.release('controllerchange'); if (hadSW) reloadOnce(); });
    navigator.serviceWorker.register('sw.js').then(r => {
      if (!r) return;
      if (!hadSW) return; // first visit: let the new worker install in the background; do not watch it as an update
      askVersion(navigator.serviceWorker.controller).then(ver => { if (onThisBuild(ver)) clearUpdatingFlag(); });
      r.update().catch(() => {});
      watch(r);
      // v40 self-heal: in plain Chrome about 1 in 6 jumps from an old page left the new worker 'installed' (waiting) and never activated, even after
      // the one SKIP_WAITING per worker above. If a worker has been waiting for more than ~5 s, post SKIP_WAITING to it again (and nudge the old
      // worker once), every ~5 s, up to 6 times per worker. Never during a match (the update then applies on the next menu or visit).
      let waitW = null, waitT = 0;
      const heal = () => {
        if (window.__sfReloading) return;
        const w = r.waiting;
        if (!w || !r.active || w === navigator.serviceWorker.controller) { waitW = null; return; }
        if (w !== waitW) { waitW = w; waitT = performance.now(); w.__sfHeals = w.__sfHeals || 0; return; }
        if (performance.now() - waitT < 5000 || w.__sfHeals >= 6 || world.matchStarted || window.game || document.body.classList.contains('ingame')) return;
        w.__sfHeals++; waitT = performance.now(); window.__sfHeals = (window.__sfHeals || 0) + 1;
        try { w.postMessage({ type: 'SKIP_WAITING' }); } catch (e) {}
        fetch('sw-nudge.txt?heal=' + Date.now(), { cache: 'no-store' }).catch(() => {});
      };
      window.__sfHealT = setInterval(heal, 1000);
    }).catch(e => console.warn('SW registration failed', e));
    // Settles once we know whether an update is about to land. A landing update ends in a reload, so the 3D menu scene (a multi-second
    // main-thread task that also starves controllerchange, the reload, and clicks) and the cutscene prefetch (which shares the link with
    // the worker's install) wait for it. Bounded: 1.5 s registration + 3 s update check + 8 s for the install to claim.
    window.__sfUpdateSettled = (async () => {
      if (!hadSW) return;
      const reg = await within(navigator.serviceWorker.getRegistration(), 1500); if (!reg) return;
      await within(reg.update(), 3000);
      let w = reg.installing || reg.waiting;
      if (!w) { // update() can resolve before updatefound; give the new script a moment to appear
        await new Promise(res => { const t = setTimeout(res, 800); reg.addEventListener('updatefound', () => { clearTimeout(t); res(); }, { once: true }); });
        w = reg.installing || reg.waiting;
      }
      if (!w) return;
      await Promise.race([new Promise(res => { navigator.serviceWorker.addEventListener('controllerchange', res, { once: true }); w.addEventListener('statechange', () => { if (w.state === 'redundant') res(); }); }), cap(4000)]);
    })();
    // only a controlling worker means this is an update (a first visit's installing SW is not stale). Hard-capped (v31): about 4.5 s from the click.
    window.__sfEnsureFresh = kind => within((async () => {
      const t0 = performance.now(); // v31: the click never waits more than ~4.5 s for an update (matches the 4 s request gate); a hung install starts the current build
      if (!hadSW || !navigator.serviceWorker || !navigator.serviceWorker.controller) return false;
      let r = await within(navigator.serviceWorker.getRegistration(), 1500);
      let ver = await askVersion(navigator.serviceWorker.controller);
      const isStale = () => !!(r && (r.waiting || (r.installing && r.active))) || !!(ver && window.__SF_BUILD && ver !== window.__SF_BUILD);
      let stale = isStale();
      if (!stale && r && hadSW && performance.now() < 15000) { // a deploy's new sw.js may still be in flight right after this load: the boot-time check settles first
        await within(window.__sfUpdateSettled, 2000);
        r = (await within(navigator.serviceWorker.getRegistration(), 1500)) || r;
        ver = await askVersion(navigator.serviceWorker.controller);
        stale = isStale();
      }
      if (!stale) return false;
      if (sessionStorage.getItem('sf_reloaded') === '1') return false; // already reloaded once this session: don't loop
      showUpdating();
      if (r) { pingSkip(r.waiting); pingSkip(r.installing); r.update && r.update().catch(() => {}); }
      let claimed = false;
      // a worker already sitting in waiting often never claims (v22: ~22%). Give it ~3 s, then start on this build; never loop.
      const waitMs = Math.max(1200, Math.min((r && r.waiting) ? 3000 : 4000, 4500 - (performance.now() - t0)));
      const iv = setInterval(() => {
        navigator.serviceWorker.getRegistration().then(reg => { if (reg) { pingSkip(reg.waiting); pingSkip(reg.installing); } }).catch(() => {});
      }, 400);
      await new Promise(resolve => {
        const t = setTimeout(resolve, waitMs);
        navigator.serviceWorker.addEventListener('controllerchange', () => { claimed = true; clearTimeout(t); resolve(); }, { once: true });
      });
      clearInterval(iv);
      const ver2 = await askVersion(navigator.serviceWorker.controller);
      // a new controlling worker's version differs from this page's __SF_BUILD: reload into that shell
      if (claimed || (ver2 && window.__SF_BUILD && ver2 !== window.__SF_BUILD)) {
        reloadOnce();
        return true;
      }
      console.warn('[sw] update still pending after ' + (waitMs / 1000) + 's; starting on controlling build', ver2);
      return false; // start on whatever is still controlling
    })(), 6000, false).then(v => { if (v === false) { const u = document.getElementById('sfUpdating'); if (u && !window.__sfReloading) { u.hidden = true; document.documentElement.classList.remove('sf-boot'); } } return v; });
    setTimeout(() => { try { sessionStorage.removeItem('sf_reloaded'); } catch (e) {} }, 20000); // the loop guard only has to outlive the reload it guards
  }

  world.rendererReady = (async () => {
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    if (window.__sfReloading) return { renderer: null, name: '' };
    bootLog('Downloading three.js…', 0.12);
    await sfGate.wait(); // v30: queued while an update activates (capped)
    const THREE = await import('three');
    if (window.__sfReloading) return { renderer: null, name: '' };
    setTHREE(THREE);
    bootLog('Initialising renderer…', 0.28);
    let renderer = null, name = '';
    if (window.__THREE_BUILD === 'webgpu') { // the import map points every "three" specifier at three.webgpu.js
      try {
        renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: /[?&]gpuwebgl=1\b/.test(location.search) }); await renderer.init();
        name = renderer.backend && renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGPURenderer (WebGL2 backend)';
      } catch (e) { // same build, WebGL2 backend (three.webgpu.js has no WebGLRenderer)
        console.warn('WebGPU init failed, using the WebGL2 backend:', e);
        renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: true }); await renderer.init(); name = 'WebGPURenderer (WebGL2 backend)';
      }
    } else {
      renderer = new THREE.WebGLRenderer({ antialias: true });
      name = 'WebGL';
    }
    // Production: skip getProgramInfoLog / getShaderInfoLog on every program (three.js r170).
    // Keep checks on under ?debug=1. Same flag exists on WebGPURenderer and its WebGL2 backend.
    if (renderer.debug) renderer.debug.checkShaderErrors = /[?&]debug=1\b/.test(location.search);
    if (renderer.isWebGPURenderer) { // device loss is unrecoverable for this renderer: report it once, and swallow the async pipeline rejections that follow
      try { const dev = renderer.backend && renderer.backend.device; if (dev && dev.addEventListener) { let n = 0; dev.addEventListener('uncapturederror', ev => { window.__sfGpuErrs = (window.__sfGpuErrs || 0) + 1; if (n++ < 20) { const m = String(ev.error && ev.error.message).slice(0, 300); (window.__errs = window.__errs || []).push({ t: Math.round(performance.now()), kind: 'gpu-validation', msg: m }); console.warn('[gpu] ' + m); } }); } } catch (e) {} // v38: WebGPU validation errors were invisible
      const prev = renderer.onDeviceLost && renderer.onDeviceLost.bind(renderer);
      renderer.onDeviceLost = info => {
        if (window.__gpuLost) return; window.__gpuLost = true; console.warn('[gpu] WebGPU device lost (' + (info && info.message) + '); reload the page to recover');
        renderer.setAnimationLoop(null); // every later GPU call would throw
        try { (window.__errs = window.__errs || []).push({ t: Math.round(performance.now()), kind: 'gpu-lost', msg: String(info && info.message).slice(0, 300) }); localStorage.setItem('sf_gpu_bad', String(Date.now())); localStorage.setItem('sf_gpu_reason', JSON.stringify({ t: Date.now(), why: 'WebGPU device lost: ' + String(info && info.message).slice(0, 200), build: window.__THREE_BUILD })); } catch (e) {} // v38: the next load takes the WebGL build
        if (window.game && window.__sfGpuFallback) { window.__sfGpuFallback(window.game, 'WebGPU device lost'); return; } // v38: early in a single-player match: restart it once on the WebGL build
        const d = document.createElement('div'); d.id = 'gpuLost'; d.style.cssText = 'position:fixed;inset:auto 0 40% 0;margin:auto;width:max-content;z-index:2000;padding:14px 20px;background:#0b1018e6;border:1px solid #5aa9d6;border-radius:8px;color:#e9f2f8;font:600 15px Rajdhani,sans-serif;text-align:center';
        d.innerHTML = 'The graphics device was lost. <button style="margin-left:10px;font:inherit;padding:4px 12px;cursor:pointer">Reload</button>'; d.querySelector('button').onclick = () => location.reload(); document.body.appendChild(d);
      };
      addEventListener('unhandledrejection', e => { if (window.__gpuLost && e.reason && /GPU(Pipeline|Validation)?Error|OperationError/.test(e.reason.name || '')) e.preventDefault(); });
      void prev;
    }
    const coarse = matchMedia('(pointer: coarse)').matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, coarse ? 1.5 : 2));
    document.getElementById('view').appendChild(renderer.domElement);
    bootLog('Renderer ready', 0.45);
    return { renderer, name };
  })();

  const { renderer, name } = await world.rendererReady;
  if (window.__sfReloading || !renderer) return; // an update reload is in flight: do not start GLB / MenuScene on a document that is leaving
  world.renderer = renderer; world.name = name; window.__rendererName = name;

  bootLog('Loading models…', 0.55);
  await sfGate.wait();
  const { preloadGLB, GLB, prioritizeRaces, onGLBProgress } = await import('./glb.js');
  window.GLB = GLB;
  world.prioritize = prioritizeRaces;
  const sel = document.getElementById('raceSel'), first = world.wantRaces || (sel && RNAME[sel.value] ? [sel.value] : []);
  onGLBProgress((d, n) => { const ls = document.getElementById('loadScreen'); if (!document.body.classList.contains('ingame') && world.glbSettled && (!ls || ls.hidden)) bootLog(`Streaming models ${d}/${n}`, 0.6 + 0.4 * d / n); });
  // Resolve the same promise startGame already awaits — never replace it with a later one, or an early click can see the stale initial promise and spawn the match before the KTX2 loader exists.
  // glbReady = loaders + essentials only; every other model streams in the background (GLB.allReady).
  world.terrainBake = sfGate.wait().then(() => import('./terrain.js')).then(m => m.preloadTerrainBake()).catch(() => null); // pre-baked terrain textures (750 KB) instead of a 1-5 s JS bake at match start
  // no timeout: on a slow link the match waits on the load screen with real progress instead of starting without models
  preloadGLB(renderer, first, !!world.matchStarted, world.ownRace).then(v => { world.glbSettled = true; settleGlb(v); }, () => { world.glbSettled = true; settleGlb(false); });
  world.glbReady.then(() => bootLog('Models streaming', 0.6));
  world.glbReady.then(() => GLB.allReady).then(() => { if (!document.body.classList.contains('ingame')) bootLog('Ready', 1); audio.preloadGame(); });
  // cutscene prefetch: once the models are in and the menu is idle, fetch the opening cinematic and the selected race's intro
  // in full so the service worker keeps them (it then answers the video's range requests from cache: warm visits download
  // nothing). Only with a controlling SW (otherwise it would be a second download), and abandoned the moment a match starts
  // (the clip then streams from the network as before). Existing clips only.
  const mp4Fetch = async files => { // sequential, skips what the SW already holds; stops on abort
    if (!navigator.serviceWorker || !navigator.serviceWorker.controller || world.matchStarted || !window.caches) return;
    const ac = world.mp4Prefetch || (world.mp4Prefetch = new AbortController());
    for (const f of files) {
      await sfGate.wait(); if (world.matchStarted || ac.signal.aborted) break; const u = 'assets/cutscenes/' + f;
      try { if (await caches.match(new URL(u, location.href).pathname)) continue; await (await fetch(u, { signal: ac.signal })).arrayBuffer(); } catch (e) { break; }
    }
  };
  const raceClip = () => { const sel = document.getElementById('raceSel'), R = sel && RACES[sel.value]; return R && R.clip ? [R.clip] : []; };
  world.glbReady.then(() => GLB.allReady).then(() => window.__sfUpdateSettled).then(() => new Promise(r => setTimeout(r, 1500))).then(() => sfGate.wait()).then(() => {
    try { const c = navigator.serviceWorker && navigator.serviceWorker.controller; if (c) c.postMessage({ type: 'WARM' }); } catch (e) {} // fill the rest of the shell cache now that the menu is idle
    mp4Fetch([INTRO.file, ...raceClip()]);
    const sel = document.getElementById('raceSel'); if (sel) sel.addEventListener('change', () => mp4Fetch(raceClip())); // a newly picked race's intro
  });

  // The 3D menu scene (terrain + props) is a 4-5 s main-thread task: build it only after every model has streamed and the
  // thread is idle, and never once a match has been started (the hero image stays until then).
  if (!/[?&]menu3d=0\b/.test(location.search)) {
    world.glbReady.then(() => GLB.allReady).then(() => window.__sfUpdateSettled).then(() => new Promise(r => window.requestIdleCallback ? requestIdleCallback(r, { timeout: 3000 }) : setTimeout(r, 200))).then(() => sfGate.wait()).then(async () => {
      if (world.matchStarted || window.__sfStarting || window.__sfReloading) return; // a click or an update reload is in flight: no multi-second scene build now
      bootLog('Preparing the 3D scene…', 0.99);
      // Use pre-baked detail normals only if they are already in irondom-assets-v1. Never wait on a download here.
      try { const tx = await import('./textures.js'); await tx.preloadDetailNormals(); } catch (e) {}
      await sfGate.wait(); const { MenuScene } = await import('./menu3d.js');
      if (world.matchStarted || window.__sfStarting || window.__sfReloading) return; // a click or an update reload is in flight: no multi-second scene build now
      world.menu3d = window.__m3 = new MenuScene(renderer, world.glbReady);
      if (!document.body.classList.contains('ingame')) bootLog('Ready', 1);
    }).catch(e => console.warn('[menu3d] fallback to the hero image:', e));
  }
}
boot().catch(e => { console.error(e); const l = document.getElementById('loading') || document.getElementById('bootProg'); if (l) l.textContent = 'Failed: ' + e.message; });

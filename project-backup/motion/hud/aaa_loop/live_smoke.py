#!/usr/bin/env python3
import sys, os, time, json, base64, threading, functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright

ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist']
INIT = """
window.__errs = [];
addEventListener('error', e => window.__errs.push('error: ' + e.message));
addEventListener('unhandledrejection', e => window.__errs.push('rejection: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));
try {
  localStorage.setItem('sf_seen_intro', '1');
  ['BlueAvian', 'Reptilian', 'Nordic', 'Mantis'].forEach(r => localStorage.setItem('sf_seen_race_' + r, '1'));
  const d = new Date();
  const today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  localStorage.setItem('irondom.profile.v1', JSON.stringify({ points: 350, lifetime: 350, streak: 3, lastClaim: today, upgrades: {}, wins: 4, losses: 1, kills: 58, name: 'Commander' }));
} catch (e) {}
"""
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

root_dir, out_dir = sys.argv[1], sys.argv[2]
os.makedirs(out_dir, exist_ok=True)
httpd = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root_dir))
port = httpd.server_address[1]
threading.Thread(target=httpd.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{port}/?debug=1&webgl=1&q=low&csm=0&ao=0&bloom=0&grade=0&aa=0"
rep = {'console_errors': [], 'bad_http': [], 'checks': {}}
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(headless=True, args=ARGS)
        ctx = br.new_context(viewport={'width': 1366, 'height': 768}, device_scale_factor=1, service_workers='block')
        ctx.add_init_script(INIT)
        page = ctx.new_page()
        page.set_default_timeout(180000)
        cdp = ctx.new_cdp_session(page)
        page.on('console', lambda m: rep['console_errors'].append(m.text[:300]) if m.type == 'error' else None)
        page.on('pageerror', lambda e: rep['console_errors'].append(str(e)[:300]))
        page.on('response', lambda r: rep['bad_http'].append((r.status, r.url)) if r.status >= 400 and 'favicon' not in r.url else None)

        page.goto(url, wait_until='commit')
        page.wait_for_function("() => !!(window.menu && window.menu.single && document.getElementById('btnSP') && document.getElementById('btnSP').offsetParent)", timeout=120000)
        rep['checks']['menu_loaded'] = True
        page.click('#btnSP')
        page.wait_for_function("() => { if (window.game) game._probeDone = true; return window.game && game.time > 0.15 && document.body.classList.contains('ingame'); }", timeout=240000)
        rep['checks']['match_started'] = True

        # Pause -> Options (test Ambient, Quality, Damage Numbers) -> Confirm -> Resume
        page.keyboard.press('Escape')
        page.wait_for_function("() => !document.getElementById('sfPause').hidden", timeout=20000)
        rep['checks']['pause_title'] = page.evaluate("() => document.getElementById('sfPauseTitle').textContent.trim()")

        page.click('#sfPauseOptions')
        page.wait_for_function("() => !document.getElementById('sfPauseOpts').hidden", timeout=20000)
        page.wait_for_timeout(300)
        rep['checks']['options_live'] = page.evaluate("""() => {
            const title = document.getElementById('sfPauseTitle').textContent.trim();
            const amb = document.getElementById('sfVol_ambient');
            amb.value = '45'; amb.dispatchEvent(new Event('input', { bubbles: true }));
            const dmg = document.getElementById('sfOptDmg');
            const beforeDmg = game.showDmg;
            dmg.click();
            const afterDmg = game.showDmg;
            dmg.click();
            const medBtn = document.querySelector('#sfPauseOpts .sf-seg__btn[data-sf-tier="Med"]');
            if (medBtn) medBtn.click();
            return { title, ambVol: audio.vol.ambient, beforeDmg, afterDmg, restoredDmg: game.showDmg, quality: game.quality };
        }""")
        res = cdp.send('Page.captureScreenshot', {'format': 'png', 'fromSurface': True})
        open(os.path.join(out_dir, 'live3d_options_1366x768.png'), 'wb').write(base64.b64decode(res['data']))

        page.click('#sfPauseBack')
        page.wait_for_function("() => !document.getElementById('sfPauseMain').hidden", timeout=20000)
        rep['checks']['back_title'] = page.evaluate("() => document.getElementById('sfPauseTitle').textContent.trim()")
        page.click('#sfPauseResume')
        page.wait_for_function("() => document.getElementById('sfPause').hidden", timeout=20000)
        rep['checks']['resumed'] = True

        # Live Victory via real ui.js showEnd()
        page.evaluate("() => { game.kills = 14; game.teams[game.me].earned = 5400; game.endMatch(true); }")
        page.wait_for_timeout(600)
        for _ in range(15):
            if not page.evaluate("() => { const b = document.querySelector('.cs-skip'); if (b && b.offsetParent) { b.click(); return true; } return false; }"): break
            page.wait_for_timeout(200)
        page.wait_for_timeout(1200)
        rep['checks']['victory_live'] = page.evaluate("""() => {
            const items = [...document.querySelectorAll('#sfEnd .sf-end-stats li')].map(li => [li.querySelector('.sf-end-k')?.textContent?.trim(), li.querySelector('.sf-end-v')?.textContent?.trim()]);
            const badge = document.querySelector('#sfEnd .sf-end-badge')?.textContent?.trim();
            return { count: items.length, badge, items, hasBad: items.some(([,v]) => !v || /nan|undefined/i.test(v)) };
        }""")
        res = cdp.send('Page.captureScreenshot', {'format': 'png', 'fromSurface': True})
        open(os.path.join(out_dir, 'live3d_victory_1366x768.png'), 'wb').write(base64.b64decode(res['data']))

        # Live Defeat via real ui.js showEnd()
        page.evaluate("() => { SfEndScreen.hide(true); game.over = false; game.kills = 6; game.endMatch(false); }")
        page.wait_for_timeout(600)
        for _ in range(15):
            if not page.evaluate("() => { const b = document.querySelector('.cs-skip'); if (b && b.offsetParent) { b.click(); return true; } return false; }"): break
            page.wait_for_timeout(200)
        page.wait_for_timeout(1200)
        rep['checks']['defeat_live'] = page.evaluate("""() => {
            const items = [...document.querySelectorAll('#sfEnd .sf-end-stats li')].map(li => [li.querySelector('.sf-end-k')?.textContent?.trim(), li.querySelector('.sf-end-v')?.textContent?.trim()]);
            return { count: items.length, items, hasBad: items.some(([,v]) => !v || /nan|undefined/i.test(v)) };
        }""")
        rep['page_errs'] = page.evaluate("() => window.__errs || []")
        ctx.close()
        br.close()
finally:
    httpd.shutdown()

open(os.path.join(out_dir, 'live3d_report.json'), 'w').write(json.dumps(rep, indent=2))
print("LIVE 3D SMOKE:", json.dumps(rep, indent=2))

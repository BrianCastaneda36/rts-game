#!/usr/bin/env python3
import sys, os, time, json, base64, threading, functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright

ARGS = [
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--enable-webgl', '--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist'
]

INIT_SCRIPT = """
window.__errs = [];
addEventListener('error', e => window.__errs.push('error: ' + e.message));
addEventListener('unhandledrejection', e => window.__errs.push('rejection: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));
try {
  localStorage.setItem('sf_seen_intro', '1');
  ['BlueAvian', 'Reptilian', 'Nordic', 'Mantis'].forEach(r => localStorage.setItem('sf_seen_race_' + r, '1'));
  const d = new Date();
  const today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const p = JSON.stringify({ points: 350, lifetime: 350, streak: 3, lastClaim: today, upgrades: {}, wins: 4, losses: 1, kills: 58, name: 'Commander' });
  localStorage.setItem('irondom.profile.v1', p);
} catch (e) {}

window.__sfHoldRaf = false;
window.__sfHeldCbs = [];
const __origRaf = window.requestAnimationFrame.bind(window);
window.requestAnimationFrame = function(cb) {
  if (window.__sfHoldRaf) { window.__sfHeldCbs.push(cb); return 0; }
  return __origRaf(cb);
};
window.__sfPauseRaf = () => { window.__sfHoldRaf = true; };
window.__sfResumeRaf = () => {
  window.__sfHoldRaf = false;
  const cbs = window.__sfHeldCbs.splice(0);
  for (const cb of cbs) __origRaf(cb);
};
"""

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

def start_server(root_dir):
    handler = functools.partial(QuietHandler, directory=root_dir)
    httpd = ThreadingHTTPServer(('127.0.0.1', 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port

def log(msg):
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)

def modal_close(page):
    try:
        if page.evaluate("() => { const m = document.getElementById('modal'); return m && !m.classList.contains('hidden'); }"):
            page.click('#modalClose', timeout=5000)
            page.wait_for_timeout(200)
    except Exception:
        pass

def skip_cutscene(page):
    for _ in range(25):
        skipped = page.evaluate("""() => {
            const b = document.querySelector('.cs-skip');
            if (b && getComputedStyle(b).display !== 'none' && b.offsetParent) { b.click(); return true; }
            return false;
        }""")
        if skipped:
            page.wait_for_timeout(200)
        else:
            break

def fast_shot(page, cdp, path):
    page.evaluate("() => window.__sfPauseRaf && window.__sfPauseRaf()")
    page.wait_for_timeout(120)
    try:
        res = cdp.send('Page.captureScreenshot', {'format': 'png', 'fromSurface': True})
        with open(path, 'wb') as f:
            f.write(base64.b64decode(res['data']))
    finally:
        page.evaluate("() => window.__sfResumeRaf && window.__sfResumeRaf()")

def check_overflow(page, sel):
    return page.evaluate("""(sel) => {
        const root = document.querySelector(sel);
        if (!root) return { exists: false };
        const r = root.getBoundingClientRect();
        const off = [];
        for (const el of root.querySelectorAll('button, h1, h2, h3, .sf-panel, .sf-end-card, .sf-end-stats, .sf-end-actions')) {
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden' || el.hidden) continue;
            const er = el.getBoundingClientRect();
            if (er.width === 0 || er.height === 0) continue;
            if (er.left < -2 || er.top < -2 || er.right > innerWidth + 2 || er.bottom > innerHeight + 2) {
                off.push({ tag: el.tagName, id: el.id, cls: (el.className||'').toString().slice(0,40), rect: [Math.round(er.left), Math.round(er.top), Math.round(er.right), Math.round(er.bottom)] });
            }
        }
        return { exists: true, rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)], offscreen: off, docScroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight], vw: innerWidth, vh: innerHeight };
    }""", sel)

def run_session(pw, base_url, out_dir, race='BlueAvian', sizes=((1366, 768), (1920, 1080)), tag_prefix=''):
    report = {'race': race, 'sizes': [f'{w}x{h}' for w, h in sizes], 'console_errors': [], 'bad_http': [], 'checks': {}, 'shots': []}
    browser = pw.chromium.launch(headless=True, args=ARGS)
    ctx = browser.new_context(viewport={'width': sizes[0][0], 'height': sizes[0][1]}, device_scale_factor=1, service_workers='block')
    ctx.add_init_script(INIT_SCRIPT)
    page = ctx.new_page()
    page.set_default_timeout(120000)
    cdp = ctx.new_cdp_session(page)

    page.on('console', lambda m: report['console_errors'].append(('console.' + m.type, m.text[:300])) if m.type == 'error' else None)
    page.on('pageerror', lambda e: report['console_errors'].append(('pageerror', str(e)[:300])))
    page.on('response', lambda r: report['bad_http'].append((r.status, r.url)) if r.status >= 400 and 'favicon' not in r.url else None)

    def snap_both(name, check_sel=None, settle_ms=700):
        for idx, (w, h) in enumerate(sizes):
            cur = page.viewport_size
            if cur['width'] != w or cur['height'] != h:
                page.set_viewport_size({'width': w, 'height': h})
                page.wait_for_timeout(400)
            elif idx == 0:
                page.wait_for_timeout(settle_ms)
            p = os.path.join(out_dir, f"{tag_prefix}{name}_{w}x{h}.png")
            fast_shot(page, cdp, p)
            report['shots'].append(p)
            log(f"shot {os.path.basename(p)}")
            if check_sel:
                report['checks'][f"{name}_{w}x{h}"] = check_overflow(page, check_sel)
        if page.viewport_size['width'] != sizes[0][0]:
            page.set_viewport_size({'width': sizes[0][0], 'height': sizes[0][1]})
            page.wait_for_timeout(150)

    try:
        q = '?debug=1&webgl=1&q=low&csm=0&ao=0&bloom=0&grade=0&aa=0'
        log(f"goto {base_url}{q} ({race})")
        page.goto(base_url + q, wait_until='commit')
        page.wait_for_function("() => !!(window.menu && window.menu.single && document.getElementById('btnSP') && document.getElementById('btnSP').offsetParent)", timeout=120000)
        log("menu ready")
        page.wait_for_timeout(800)
        modal_close(page)
        page.evaluate("""(race) => {
            const sel = document.getElementById('raceSel');
            if (sel) { sel.value = race; sel.dispatchEvent(new Event('change', { bubbles: true })); }
            const card = document.querySelector('#raceCards [data-race="' + race + '"]');
            if (card) card.click();
            const dis = document.getElementById('disastersOn');
            if (dis) dis.checked = false;
        }""", race)
        snap_both('main_menu', settle_ms=900)

        log("clicking #btnSP")
        modal_close(page)
        page.click('#btnSP')
        page.wait_for_function("() => { if (window.game) game._probeDone = true; return window.game && game.time > 0.2 && document.body.classList.contains('ingame'); }", timeout=180000)
        log("match started")
        page.wait_for_timeout(1200)

        page.evaluate("""() => {
            if (window.game && game.entities) {
                const mine = game.entities.filter(u => u.team === game.me && !u.dead && !u.isBuilding).slice(0, 4);
                if (mine.length) {
                    game.sel = mine;
                    if (game.ui && game.ui.updateSel) game.ui.updateSel();
                }
            }
        }""")
        snap_both('hud_gameplay', settle_ms=700)

        log("opening pause")
        page.keyboard.press('Escape')
        page.wait_for_function("() => document.getElementById('sfPause') && !document.getElementById('sfPause').hidden", timeout=20000)
        snap_both('pause', check_sel='#sfPause', settle_ms=800)

        log("opening options")
        page.click('#sfPauseOptions')
        page.wait_for_function("() => !document.getElementById('sfPauseOpts').hidden", timeout=20000)
        page.wait_for_timeout(350)
        report['checks']['options_controls'] = page.evaluate("""() => {
            const title = (document.getElementById('sfPauseTitle')?.textContent || '').trim();
            const amb = document.getElementById('sfVol_ambient');
            const segs = [...document.querySelectorAll('#sfPauseOpts .sf-seg__btn')].map(b => b.textContent.trim());
            const dmg = document.getElementById('sfOptDmg');
            if (amb) { amb.value = '75'; amb.dispatchEvent(new Event('input', { bubbles: true })); }
            if (dmg) { dmg.click(); dmg.click(); }
            return {
              title,
              hasAmbient: !!amb,
              ambientVol: window.audio && audio.vol ? audio.vol.ambient : null,
              qualityTiers: segs,
              hasDmgToggle: !!dmg,
              dmgText: dmg ? dmg.textContent.trim() : null
            };
        }""")
        snap_both('options', check_sel='#sfPause', settle_ms=650)

        log("opening confirm")
        page.click('#sfPauseBack')
        page.wait_for_function("() => !document.getElementById('sfPauseMain').hidden", timeout=20000)
        page.wait_for_timeout(300)
        page.click('#sfPauseRestart')
        page.wait_for_function("() => !document.getElementById('sfPauseConfirm').hidden", timeout=20000)
        snap_both('confirm', check_sel='#sfPause', settle_ms=600)

        page.click('#sfPauseNo')
        page.wait_for_function("() => !document.getElementById('sfPauseMain').hidden", timeout=20000)
        page.wait_for_timeout(250)
        page.click('#sfPauseResume')
        page.wait_for_function("() => document.getElementById('sfPause').hidden", timeout=20000)
        report['checks']['resume_ok'] = True
        log("resumed OK")

        log("forcing victory")
        page.evaluate("() => { game.kills = Math.max(game.kills || 0, 14); game.endMatch(true); }")
        page.wait_for_timeout(450)
        skip_cutscene(page)
        end_sel = '#sfEnd' if page.evaluate("() => !!document.getElementById('sfEnd')") else '#msg'
        snap_both('victory', check_sel=end_sel, settle_ms=1400)
        report['checks']['victory_stats'] = page.evaluate("""() => {
            const items = [...document.querySelectorAll('#sfEnd .sf-end-stats li')].map(li => ({
              k: (li.querySelector('.sf-end-k')?.textContent || '').trim(),
              v: (li.querySelector('.sf-end-v')?.textContent || '').trim()
            }));
            const badge = (document.querySelector('#sfEnd .sf-end-badge')?.textContent || '').trim();
            const bad = items.filter(x => !x.v || /nan|undefined/i.test(x.v));
            return { count: items.length, badge, items, bad };
        }""")

        log("forcing defeat")
        page.evaluate("""() => {
            if (window.SfEndScreen && SfEndScreen.hide) SfEndScreen.hide();
            game.over = false;
            game.kills = Math.max(game.kills || 0, 7);
            game.endMatch(false);
        }""")
        page.wait_for_timeout(450)
        skip_cutscene(page)
        end_sel = '#sfEnd' if page.evaluate("() => !!document.getElementById('sfEnd')") else '#msg'
        snap_both('defeat', check_sel=end_sel, settle_ms=1400)

        report['page_errs'] = page.evaluate("() => window.__errs || []")
    except Exception:
        import traceback
        report['exception'] = traceback.format_exc()[-1000:]
        log("EXC: " + report['exception'][:300])
    finally:
        ctx.close()
        browser.close()
    return report

def main():
    root_dir = sys.argv[1]
    out_dir = sys.argv[2]
    extra_race = sys.argv[3] if len(sys.argv) > 3 else None
    os.makedirs(out_dir, exist_ok=True)
    httpd, port = start_server(root_dir)
    base_url = f"http://127.0.0.1:{port}/"
    log(f"Serving {root_dir} at {base_url}")
    results = []
    try:
        with sync_playwright() as pw:
            results.append(run_session(pw, base_url, out_dir, race='BlueAvian', sizes=((1366, 768), (1920, 1080))))
            if extra_race:
                results.append(run_session(pw, base_url, out_dir, race=extra_race, sizes=((1366, 768),), tag_prefix=extra_race.lower() + '_'))
    finally:
        httpd.shutdown()
    rep_path = os.path.join(out_dir, 'report.json')
    with open(rep_path, 'w') as f:
        json.dump(results, f, indent=2)
    log("Report written: " + rep_path)
    for r in results:
        print(f"SUMMARY {r['race']} {r['sizes']}: console_errs={len(r['console_errors'])}, page_errs={len(r.get('page_errs',[]))}, bad_http={len(r['bad_http'])}, shots={len(r['shots'])}, exc={bool(r.get('exception'))}")

if __name__ == '__main__':
    main()

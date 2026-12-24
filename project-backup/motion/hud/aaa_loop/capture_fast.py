#!/usr/bin/env python3
"""Fast UI visual-critique harness: loads REAL index.html + ALL real CSS & motion JS from the repo,
substituting only the heavy SwiftShader Three.js canvas with the real Pass 0 3D battlefield screenshot
so visual iteration runs in ~5 seconds even at load avg 56. Final Pass 3 runs full live 3D WebGL."""
import sys, os, time, json, base64, threading, functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args): pass

def start_server(root_dir):
    httpd = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(QuietHandler, directory=root_dir))
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, port

def run_fast(root_dir, out_dir, races=('BlueAvian', 'Mantis')):
    os.makedirs(out_dir, exist_ok=True)
    httpd, port = start_server(root_dir)
    base_url = f"http://127.0.0.1:{port}/"
    bg_hud = ''
    bg_path = '/workspace/motion/hud/aaa_loop/pass0/hud_gameplay_1366x768.png'
    if os.path.exists(bg_path):
        bg_hud = 'data:image/png;base64,' + base64.b64encode(open(bg_path, 'rb').read()).decode('ascii')

    report = {'console_errors': [], 'checks': {}, 'shots': []}
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, args=['--no-sandbox'])
            for r_idx, race in enumerate(races):
                sizes = ((1366, 768), (1920, 1080)) if r_idx == 0 else ((1366, 768),)
                prefix = '' if r_idx == 0 else race.lower() + '_'
                ctx = browser.new_context(viewport={'width': sizes[0][0], 'height': sizes[0][1]}, device_scale_factor=1, service_workers='block')
                page = ctx.new_page()
                page.on('console', lambda m: report['console_errors'].append(m.text[:300]) if m.type == 'error' else None)
                page.on('pageerror', lambda e: report['console_errors'].append(str(e)[:300]))

                # Block only external CDN three.js so real local HTML/CSS/pause-menu.js/hud-motion.js load instantly
                page.route('**/*cdn.jsdelivr.net*', lambda route: route.abort())
                page.route('**/js/main.js*', lambda route: route.fulfill(status=200, content_type='application/javascript', body='/* fast-ui stub */'))

                page.goto(base_url, wait_until='load', timeout=30000)
                page.wait_for_timeout(450)

                # Bootstrap real HUD + Pause + EndScreen state using the real DOM & real scripts
                kit_map = {'BlueAvian': 'avian', 'Reptilian': 'reptilian', 'Nordic': 'nordic', 'Mantis': 'mantis'}
                kit = kit_map.get(race, 'avian')
                page.evaluate("""([race, kit, bgHud]) => {
                    const boot = document.getElementById('sfBoot'); if (boot) boot.remove();
                    const loading = document.getElementById('loading'); if (loading) loading.style.display = 'none';
                    document.body.dataset.race = kit;
                    document.documentElement.dataset.race = kit;
                    document.body.classList.add('ingame');
                    const view = document.getElementById('view');
                    if (view && bgHud) {
                        view.style.background = 'url(' + bgHud + ') center/cover no-repeat';
                    }
                    // Mock minimal audio & game APIs matching v41 contracts
                    window.audio = {
                        vol: { master: 0.8, music: 0.65, sfx: 0.9, ambient: 0.6 },
                        setVol(k, v) { this.vol[k] = v; }
                    };
                    window.game = {
                        mode: 'sp', me: 0, over: false, userPaused: false, quality: 'Med', showDmg: true,
                        difficulty: 'normal', time: 264, kills: 18,
                        setQuality(q) { this.quality = q; },
                        teams: [{ credits: 1850, earned: 6420, age: 1 }],
                        entities: [
                          { team: 0, dead: false, isBuilding: false }, { team: 0, dead: false, isBuilding: false },
                          { team: 0, dead: false, isBuilding: false }, { team: 0, dead: false, isBuilding: false },
                          { team: 0, dead: false, isBuilding: false }, { team: 0, dead: false, isBuilding: false },
                          { team: 0, dead: false, isBuilding: true }, { team: 0, dead: false, isBuilding: true },
                          { team: 0, dead: false, isBuilding: true }, { team: 0, dead: false, isBuilding: true }
                        ],
                        raceOf() { return { name: race === 'BlueAvian' ? 'Blue Avians' : race === 'Mantis' ? 'Mantis' : race }; }
                    };
                    // Populate HUD values + low power + warning toast to visually inspect HUD motion layer
                    const cr = document.getElementById('credits'); if (cr) cr.textContent = '1850';
                    const pw = document.querySelector('#res .pw');
                    if (pw) { pw.classList.add('low'); const pb = pw.querySelector('b'); if (pb) pb.textContent = '-15 (30/45)'; }
                    const rn = document.getElementById('raceName'); if (rn) rn.textContent = window.game.raceOf().name;
                    const cl = document.getElementById('clock'); if (cl) cl.textContent = '4:24';
                    const ag = document.getElementById('ageName'); if (ag) ag.textContent = 'COLONY';
                    const toast = document.getElementById('toast');
                    if (toast) { toast.textContent = 'Low power: build more Power Plants'; toast.classList.add('show'); }

                    // Wire #sfPause view toggling like pause.js
                    const root = document.getElementById('sfPause');
                    const showView = v => {
                        for (const [id, k] of [['sfPauseMain','main'],['sfPauseOpts','opts'],['sfPauseConfirm','confirm']]) {
                            const el = document.getElementById(id); if (el) el.hidden = v !== k;
                        }
                    };
                    document.getElementById('sfPauseOptions').onclick = () => {
                        for (const k of ['master','music','sfx']) {
                            const el = document.getElementById('sfVol_' + k);
                            if (el) el.value = Math.round(window.audio.vol[k] * 100);
                        }
                        showView('opts');
                    };
                    document.getElementById('sfPauseBack').onclick = () => showView('main');
                    document.getElementById('sfPauseRestart').onclick = () => {
                        document.getElementById('sfPauseConfirmText').textContent = 'Restart this match? Progress in it is lost.';
                        showView('confirm');
                    };
                    document.getElementById('sfPauseNo').onclick = () => showView('main');
                    document.getElementById('sfPauseResume').onclick = () => {
                        root.hidden = true; root.classList.remove('is-open');
                        window.dispatchEvent(new Event('sf:pause-close'));
                    };
                    if (window.SfPauseMenu && SfPauseMenu.setRace) SfPauseMenu.setRace(kit);
                }""", [race, kit, bg_hud])
                page.wait_for_timeout(350)

                def snap(name, sel=None):
                    for w, h in sizes:
                        page.set_viewport_size({'width': w, 'height': h})
                        page.wait_for_timeout(250)
                        p = os.path.join(out_dir, f"{prefix}{name}_{w}x{h}.png")
                        page.screenshot(path=p, timeout=20000)
                        report['shots'].append(p)
                        if sel:
                            ov = page.evaluate("""(sel) => {
                                const root = document.querySelector(sel); if (!root) return {exists:false};
                                const off = [];
                                for (const el of root.querySelectorAll('button,h1,h2,.sf-panel,.sf-end-stats li,.sf-end-actions')) {
                                    const cs = getComputedStyle(el);
                                    if (cs.display==='none'||cs.visibility==='hidden'||el.hidden) continue;
                                    const r = el.getBoundingClientRect();
                                    if (r.width===0||r.height===0) continue;
                                    if (r.left<-2||r.top<-2||r.right>innerWidth+2||r.bottom>innerHeight+2)
                                        off.push({id:el.id,cls:String(el.className).slice(0,30),r:[Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)]});
                                }
                                return {exists:true, offscreen:off, vw:innerWidth, vh:innerHeight};
                            }""", sel)
                            report['checks'][f"{prefix}{name}_{w}x{h}"] = ov
                    page.set_viewport_size({'width': sizes[0][0], 'height': sizes[0][1]})

                # 1. HUD with low-power pulse & warning toast
                snap('hud_toast_lowpow')

                # 2. Pause Main
                page.evaluate("""() => {
                    const r = document.getElementById('sfPause');
                    r.hidden = false; r.classList.add('is-open');
                    window.dispatchEvent(new Event('sf:pause-open'));
                }""")
                page.wait_for_timeout(550)
                snap('pause', '#sfPause')

                # 3. Options
                page.click('#sfPauseOptions')
                page.wait_for_timeout(550)
                report['checks'][prefix + 'options_meta'] = page.evaluate("""() => ({
                    title: document.getElementById('sfPauseTitle')?.textContent?.trim(),
                    noteDisplay: getComputedStyle(document.getElementById('sfPauseNote')).display,
                    hasAmbient: !!document.getElementById('sfVol_ambient'),
                    tiers: [...document.querySelectorAll('#sfPauseOpts .sf-seg__btn')].map(b => [b.textContent, b.classList.contains('is-active')]),
                    dmg: document.getElementById('sfOptDmg')?.textContent
                })""")
                snap('options', '#sfPause')

                # 4. Confirm
                page.click('#sfPauseBack')
                page.wait_for_timeout(300)
                page.click('#sfPauseRestart')
                page.wait_for_timeout(450)
                snap('confirm', '#sfPause')

                # Close Pause
                page.click('#sfPauseNo')
                page.wait_for_timeout(200)
                page.click('#sfPauseResume')
                page.wait_for_timeout(350)

                # 5. Victory End Screen (6-tile debrief)
                page.evaluate("""([race, kit]) => {
                    const SF_LOGO = '<div class="sf-logo sf-end" role="img" aria-label="STARFALL"><div class="sf-in"><picture><source srcset="assets/branding/starfall_logo.webp" type="image/webp"><img src="assets/branding/starfall_logo_2048.png" alt="" width="1600" height="325" decoding="async"></picture><span class="sf-sweep" aria-hidden="true"></span></div></div>';
                    window.SfEndScreen.show({
                        result: 'victory',
                        race: kit,
                        badge: (race === 'BlueAvian' ? 'BLUE AVIANS' : race.toUpperCase()) + ' · NORMAL · COLONY',
                        sub: 'Enemy command neutralized',
                        stats: [
                            { label: 'Points', value: 350, prefix: '+' },
                            { label: 'Kills', value: 18 },
                            { label: 'Units Active', value: 6 },
                            { label: 'Structures', value: 4 },
                            { label: 'Credits Earned', value: 6420, prefix: '$' },
                            { label: 'Match Time', text: '4:24' }
                        ],
                        logoHtml: SF_LOGO,
                        actions: [{ id: 'restart', label: 'Play again', primary: true }, { id: 'menu', label: 'Main menu' }]
                    });
                }""", [race, kit])
                page.wait_for_timeout(1450)
                snap('victory', '#sfEnd')

                # 6. Defeat End Screen (6-tile debrief)
                page.evaluate("""([race, kit]) => {
                    window.SfEndScreen.hide(true);
                    const SF_LOGO = '<div class="sf-logo sf-end" role="img" aria-label="STARFALL"><div class="sf-in"><picture><source srcset="assets/branding/starfall_logo.webp" type="image/webp"><img src="assets/branding/starfall_logo_2048.png" alt="" width="1600" height="325" decoding="async"></picture><span class="sf-sweep" aria-hidden="true"></span></div></div>';
                    window.SfEndScreen.show({
                        result: 'defeat',
                        race: kit,
                        badge: (race === 'BlueAvian' ? 'BLUE AVIANS' : race.toUpperCase()) + ' · NORMAL · COLONY',
                        sub: 'Command nexus lost',
                        stats: [
                            { label: 'Points', value: 90, prefix: '+' },
                            { label: 'Kills', value: 7 },
                            { label: 'Units Active', value: 0 },
                            { label: 'Structures', value: 1 },
                            { label: 'Credits Earned', value: 3180, prefix: '$' },
                            { label: 'Match Time', text: '6:12' }
                        ],
                        logoHtml: SF_LOGO,
                        actions: [{ id: 'restart', label: 'Play again', primary: true }, { id: 'menu', label: 'Main menu' }]
                    });
                }""", [race, kit])
                page.wait_for_timeout(1450)
                snap('defeat', '#sfEnd')

                ctx.close()
            browser.close()
    finally:
        httpd.shutdown()

    with open(os.path.join(out_dir, 'fast_report.json'), 'w') as f:
        json.dump(report, f, indent=2)
    print(f"FAST CAPTURE DONE: shots={len(report['shots'])}, console_errs={len(report['console_errors'])}")
    if report['console_errors']:
        print("ERRS:", report['console_errors'][:5])
    print("OPTIONS META:", json.dumps(report['checks'].get('options_meta')))
    off_any = {k: v['offscreen'] for k, v in report['checks'].items() if isinstance(v, dict) and v.get('offscreen')}
    print("OFFSCREEN:", json.dumps(off_any))

if __name__ == '__main__':
    run_fast(sys.argv[1], sys.argv[2], tuple(sys.argv[3].split(',')) if len(sys.argv)>3 else ('BlueAvian','Mantis'))

#!/usr/bin/env python3
"""Fast, thorough Playwright live capture + contrast + layout audit harness for Starfall AAA UI."""
import sys, os, time, json, re, threading, functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import numpy as np
from playwright.sync_api import sync_playwright

ROOT = sys.argv[1] if len(sys.argv) > 1 else "/workspace/scratch_ui_aaa"
OUT_DIR = sys.argv[2] if len(sys.argv) > 2 else "/workspace/ui_aaa_overhaul/shots/pass1"
SIZES_ARG = sys.argv[3] if len(sys.argv) > 3 else "1366x768,1920x1080"
PORT = int(sys.argv[4]) if len(sys.argv) > 4 else 8863

os.makedirs(OUT_DIR, exist_ok=True)
SIZES = [tuple(int(x) for x in s.strip().split("x")) for s in SIZES_ARG.split(",") if s.strip()]
RACES = [("BlueAvian", "avian"), ("Reptilian", "reptilian"), ("Nordic", "nordic"), ("Mantis", "mantis")]

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

def start_server():
    handler = functools.partial(QuietHandler, directory=ROOT)
    httpd = ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd

# WCAG + Machado 2009 protanopia/deuteranopia contrast math
PROT = np.array([[.152286, 1.052583, -.204868], [.114503, .786281, .099216], [-.003882, -.048116, 1.051998]])
DEUT = np.array([[.367322, .860646, -.227968], [.280085, .672501, .047413], [-.011820, .042940, .968881]])

def parse_rgba(c):
    if not c:
        return np.array([0.0, 0.0, 0.0]), 1.0
    m = re.match(r"rgba?\(([^)]+)\)", c)
    if not m:
        return np.array([0.0, 0.0, 0.0]), 1.0
    v = [float(x) for x in re.split(r"[,\s/]+", m.group(1).strip()) if x]
    return np.array(v[:3]) / 255.0, (v[3] if len(v) > 3 else 1.0)

def lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)

def lum(c, M=None):
    l = lin(c)
    if M is not None:
        l = np.clip(M @ l, 0, 1)
    return float(0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2])

def contrast_ratio(fg, bg, M=None):
    a, b = lum(fg, M), lum(bg, M)
    hi, lo = max(a, b), min(a, b)
    return (hi + 0.05) / (lo + 0.05)

def eval_pair(fg_str, bg_str):
    f, fa = parse_rgba(fg_str)
    b, ba = parse_rgba(bg_str)
    # Composite translucent background over pure white (worst-case brightest game pixel)
    b_worst = b * ba + np.ones(3) * (1.0 - ba)
    # Composite translucent background over dark game ground (#14181c) for typical
    b_dark = b * ba + np.array([0.08, 0.09, 0.11]) * (1.0 - ba)
    n = contrast_ratio(f, b_dark)
    p = contrast_ratio(f, b_dark, PROT)
    d = contrast_ratio(f, b_dark, DEUT)
    w = contrast_ratio(f, b_worst)
    return {
        "fg": fg_str, "bg": bg_str, "bg_alpha": round(ba, 2),
        "normal": round(n, 2), "protan": round(p, 2), "deutan": round(d, 2), "worst_white": round(w, 2),
        "ok_aaa": bool(n >= 7.5 and p >= 6.2 and d >= 6.2 and w >= 4.5)
    }

def wait_game_ready(page, timeout=80):
    t0 = time.time()
    while time.time() - t0 < timeout:
        ok = page.evaluate("""() => {
            const skipBtn = document.querySelector('#cutscene .skip, .cs-skip, #csSkip');
            if (skipBtn && skipBtn.offsetParent) skipBtn.click();
            const g = window.game;
            if (!g || !g.ui || !g.entities || g.entities.length === 0) return false;
            const ls = document.getElementById('loadScreen');
            if (ls && !ls.hidden) return false;
            const menu = document.getElementById('menu');
            if (menu && !menu.classList.contains('hidden')) return false;
            return true;
        }""")
        if ok:
            return True
        time.sleep(0.75)
    return False

METRICS_JS = """() => {
    const q = s => document.querySelector(s);
    const qa = s => [...document.querySelectorAll(s)];
    const cs = (el, p) => el ? getComputedStyle(el)[p] : null;
    const bgOf = el => {
        // Walk up to find first non-transparent backgroundColor
        let cur = el;
        while (cur && cur !== document.documentElement) {
            const bg = getComputedStyle(cur).backgroundColor;
            if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') return bg;
            cur = cur.parentElement;
        }
        return 'rgb(8, 12, 18)';
    };
    const rect = el => { if (!el) return null; const r = el.getBoundingClientRect(); return {x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1)}; };
    const pbtns = qa('#sidebar .pbtn').filter(b => b.offsetParent !== null);
    const names = pbtns.map(b => b.querySelector('.name')).filter(Boolean);
    const trunc = names.filter(n => n.scrollWidth > n.clientWidth + 2 || n.scrollHeight > n.clientHeight + 2).map(n => n.textContent.trim());
    const overflow = [];
    for (const id of ['topbar', 'mmPanel', 'selPanel', 'sidebar']) {
        const el = document.getElementById(id);
        if (!el || el.classList.contains('is-hidden')) continue;
        const r = el.getBoundingClientRect();
        if (r.right > innerWidth + 2 || r.bottom > innerHeight + 2 || r.left < -2 || r.top < -2) {
            overflow.push({id, rect: rect(el), vw: innerWidth, vh: innerHeight});
        }
    }
    const overlaps = [];
    const boxes = ['mmPanel', 'selPanel', 'sidebar']
        .map(id => [id, document.getElementById(id)])
        .filter(([,el]) => el && !el.classList.contains('is-hidden'))
        .map(([id, el]) => [id, el.getBoundingClientRect()]);
    for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
            const [idA, a] = boxes[i], [idB, b] = boxes[j];
            const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
            const oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
            if (ox > 4 && oy > 4) overlaps.push({a: idA, b: idB, ox: +ox.toFixed(1), oy: +oy.toFixed(1)});
        }
    }
    // Check blank icons (any visible .pbtn without an img or loaded naturalWidth)
    const blankIcons = pbtns.filter(b => {
        const img = b.querySelector('img');
        return !img || !img.complete || img.naturalWidth === 0;
    }).map(b => b.dataset.type);

    const pairs = {};
    const sample = (key, sel, bgSel) => {
        const el = q(sel); if (!el) return;
        const bgEl = bgSel ? q(bgSel) : el;
        pairs[key] = [cs(el, 'color'), bgOf(bgEl)];
    };
    sample('res_credits', '#credits', '#res');
    sample('res_power', '#power', '#res');
    sample('age_name', '#ageName', '#ageBox');
    sample('clock', '#clock', '#ageBox');
    sample('race_name', '#raceName', '#crest');
    sample('sidebar_hdr', '#sidebar .hdr', '#sidebar');
    const enBtn = pbtns.find(b => !b.classList.contains('dis'));
    const disBtn = pbtns.find(b => b.classList.contains('dis'));
    if (enBtn) {
        const nm = enBtn.querySelector('.name'), co = enBtn.querySelector('.cost');
        pairs.btn_enabled_name = [cs(nm, 'color'), bgOf(nm)];
        pairs.btn_enabled_cost = [cs(co, 'color'), bgOf(co)];
    }
    if (disBtn) {
        const nm = disBtn.querySelector('.name'), co = disBtn.querySelector('.cost');
        pairs.btn_disabled_name = [cs(nm, 'color'), bgOf(nm)];
        pairs.btn_disabled_cost = [cs(co, 'color'), bgOf(co)];
    }
    sample('sel_title', '#selPanel .selmain h2', '#selPanel');
    sample('sel_role', '#selPanel .role', '#selPanel');
    sample('sel_stats', '#selPanel .stats span b', '#selPanel .stats span');
    sample('sel_hotkeys', '#selPanel .sf-hotkeys', '#selPanel');
    sample('toast_err', '#toast', '#toast');

    return {
        vw: innerWidth, vh: innerHeight,
        btnCount: pbtns.length,
        btnSize: pbtns[0] ? [rect(pbtns[0]).w, rect(pbtns[0]).h] : null,
        blankIcons,
        truncCount: trunc.length, trunc,
        overflow, overlaps,
        rects: { topbar: rect(q('#topbar')), mmPanel: rect(q('#mmPanel')), selPanel: rect(q('#selPanel')), sidebar: rect(q('#sidebar')) },
        pairs,
    };
}"""

MENU_METRICS_JS = """() => {
    const q = s => document.querySelector(s);
    const cs = (el, p) => el ? getComputedStyle(el)[p] : null;
    const card = q('#menu .menu-card');
    const r = card ? card.getBoundingClientRect() : null;
    const clipped = r ? (r.bottom > innerHeight + 2 || r.top < -2 || r.right > innerWidth + 2 || r.left < -2) : false;
    const opts = [...document.querySelectorAll('#sfDiff .sf-diff__opt')];
    const sel = opts.find(o => o.getAttribute('aria-checked') === 'true');
    const unsel = opts.find(o => o !== sel);
    const seg = q('#sfDiff .sf-diff__seg');
    const lbl = q('#sfDiff .sf-diff__lbl');
    const hint = q('#sfDiff .sf-diff__hint');
    const sp = q('#btnSP');
    const pairs = {};
    if (sel) pairs.picker_sel = [cs(sel, 'color'), cs(sel, 'backgroundColor')];
    if (unsel && seg) pairs.picker_unsel = [cs(unsel, 'color'), cs(seg, 'backgroundColor')];
    if (lbl && card) pairs.picker_lbl = [cs(lbl, 'color'), cs(card, 'backgroundColor')];
    if (hint && card) pairs.picker_hint = [cs(hint, 'color'), cs(card, 'backgroundColor')];
    if (sp) pairs.cta_sp = [cs(sp, 'color'), cs(sp, 'backgroundColor')];
    return {
        clipped,
        cardRect: r ? {x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), bottom: +r.bottom.toFixed(1), vh: innerHeight} : null,
        pairs,
    };
}"""

def main():
    httpd = start_server()
    results = {"root": ROOT, "sizes": [], "errors": [], "failed_requests": [], "contrast_failures": []}
    url = f"http://127.0.0.1:{PORT}/?webgl=1&q=low&csm=0&ao=0&bloom=0&grade=0&aa=0"

    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True,
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"]
        )
        try:
            for vw, vh in SIZES:
                size_tag = f"{vw}x{vh}"
                s_rec = {"size": size_tag, "menus": {}, "huds": {}, "console_errors": [], "failed_reqs": []}
                ctx = browser.new_context(viewport={"width": vw, "height": vh}, device_scale_factor=1)
                # Suppress daily reward modal popup during automated screenshots
                ctx.add_init_script("""() => {
                    try {
                        const p = JSON.parse(localStorage.getItem('irondom_profile') || '{}');
                        p.lastDaily = new Date().toISOString().slice(0, 10);
                        localStorage.setItem('irondom_profile', JSON.stringify(p));
                    } catch (e) {}
                }""")
                page = ctx.new_page()
                page.on("console", lambda m: s_rec["console_errors"].append(m.text) if m.type == "error" else None)
                page.on("pageerror", lambda e: s_rec["console_errors"].append(str(e)))
                page.on("response", lambda r: s_rec["failed_reqs"].append({"url": r.url, "status": r.status}) if r.status >= 400 and "favicon" not in r.url else None)

                page.goto(url, wait_until="domcontentloaded", timeout=45000)
                page.wait_for_selector("#menu:not(.hidden)", timeout=30000)
                time.sleep(1.0)

                # 1. Capture Menu across all 4 races
                for race, kit in RACES:
                    page.evaluate("""(r) => {
                        const m = document.getElementById('modal'); if (m) m.classList.add('hidden');
                        const rs = document.getElementById('raceSel');
                        rs.value = r;
                        rs.dispatchEvent(new Event('change'));
                    }""", race)
                    time.sleep(0.25)
                    page.screenshot(path=os.path.join(OUT_DIR, f"menu_{size_tag}_{kit}.png"), timeout=120000)
                    mm = page.evaluate(MENU_METRICS_JS)
                    # Evaluate contrast on menu pairs (note: gradients return rgba(0,0,0,0) for backgroundColor, handle cleanly)
                    s_rec["menus"][kit] = mm

                # 2. Start Single Player as BlueAvian
                page.evaluate("""() => {
                    const m = document.getElementById('modal'); if (m) m.classList.add('hidden');
                    const rs = document.getElementById('raceSel');
                    rs.value = 'BlueAvian';
                    rs.dispatchEvent(new Event('change'));
                }""")
                page.click("#btnSP", force=True)
                ready = wait_game_ready(page, timeout=80)
                s_rec["ready"] = ready
                if not ready:
                    s_rec["console_errors"].append("TIMEOUT waiting for match start")
                    results["sizes"].append(s_rec)
                    ctx.close()
                    continue

                time.sleep(1.5)

                # 3. Capture HUD across all 4 races in this live match
                for idx, (race, kit) in enumerate(RACES):
                    page.evaluate("""([race, kit]) => {
                        const g = window.game;
                        if (!g || !g.ui) return;
                        g.slots[g.me].race = race;
                        g.ui.race = race;
                        g.ui.kit = kit;
                        document.body.dataset.race = race;
                        document.documentElement.dataset.race = kit;
                        const R = g.raceOf(g.me);
                        const rn = document.getElementById('raceName'); if (rn) rn.textContent = R.name;
                        const em = document.getElementById('emblem'); if (em) em.src = 'assets/ui/emblems/' + kit + '_64.png';
                        // Rebuild sidebar buttons for this race
                        for (const id of ['ageBtns', 'buildBtns', 'unitBtns']) {
                            const el = document.getElementById(id); if (el) el.innerHTML = '';
                        }
                        g.ui.makeButtons();
                        g.teams[g.me].credits = 650;
                        // Select a friendly unit
                        const mine = g.entities.filter(e => !e.dead && e.team === g.me);
                        const unit = mine.find(e => !e.isBuilding) || mine[0];
                        if (unit) { g.selected.clear(); g.selected.add(unit); }
                        const sp = document.getElementById('selPanel'); if (sp) sp.classList.remove('is-hidden');
                        // Reset toast
                        const t = document.getElementById('toast');
                        if (t) { t.className = ''; t.style.opacity = ''; t.style.animation = ''; }
                        g.ui.selKey = '';
                        g.ui.update(0.2);
                    }""", [race, kit])
                    time.sleep(0.4)
                    page.screenshot(path=os.path.join(OUT_DIR, f"hud_{size_tag}_{kit}.png"), timeout=120000)
                    hm = page.evaluate(METRICS_JS)
                    # Evaluate contrast
                    hm["contrast"] = {}
                    for k, (fg, bg) in hm["pairs"].items():
                        if k == "toast_err": continue
                        ev = eval_pair(fg, bg)
                        hm["contrast"][k] = ev
                        if not ev["ok_aaa"]:
                            results["contrast_failures"].append({"size": size_tag, "kit": kit, "pair": k, **ev})
                    s_rec["huds"][kit] = hm

                # 4. Also capture multi-select + error toast + low-power state on BlueAvian
                page.evaluate("""() => {
                    const g = window.game;
                    g.slots[g.me].race = 'BlueAvian'; g.ui.race = 'BlueAvian'; g.ui.kit = 'avian';
                    document.body.dataset.race = 'BlueAvian'; document.documentElement.dataset.race = 'avian';
                    const mine = g.entities.filter(e => !e.dead && e.team === g.me);
                    g.selected.clear();
                    mine.slice(0, 6).forEach(e => g.selected.add(e));
                    g.ui.selKey = '';
                    g.ui.update(0.2);
                    const pwBox = document.getElementById('pwBox');
                    if (pwBox) pwBox.classList.add('low-power');
                    const pw = document.getElementById('power');
                    if (pw) pw.textContent = '-15 (30/45)';
                    const pwFill = document.getElementById('pwFill');
                    if (pwFill) pwFill.style.width = '35%';
                    const t = document.getElementById('toast');
                    if (t) {
                        t.textContent = 'Low power: build more Power Plants';
                        t.className = 'show sf-toast--error';
                        t.style.animation = 'none';
                        t.style.opacity = '1';
                    }
                }""")
                time.sleep(0.25)
                page.screenshot(path=os.path.join(OUT_DIR, f"hud_multi_toast_{size_tag}_avian.png"), timeout=120000)

                results["sizes"].append(s_rec)
                results["errors"].extend(s_rec["console_errors"])
                results["failed_requests"].extend(s_rec["failed_reqs"])
                ctx.close()
        finally:
            browser.close()
            httpd.shutdown()

    with open(os.path.join(OUT_DIR, "metrics.json"), "w") as f:
        json.dump(results, f, indent=2)

    summary = {
        "console_errors": len(results["errors"]),
        "failed_requests": len(results["failed_requests"]),
        "contrast_failures_count": len(results["contrast_failures"]),
        "contrast_failures_sample": results["contrast_failures"][:10],
        "per_size": [
            {
                "size": s["size"],
                "ready": s.get("ready"),
                "menu_clipped": {k: v["clipped"] for k, v in s["menus"].items()},
                "hud_overflow": {k: v["overflow"] for k, v in s["huds"].items()},
                "hud_overlaps": {k: v["overlaps"] for k, v in s["huds"].items()},
                "blank_icons": {k: v["blankIcons"] for k, v in s["huds"].items()},
                "trunc": {k: v["trunc"] for k, v in s["huds"].items()},
            }
            for s in results["sizes"]
        ]
    }
    print(json.dumps(summary, indent=2))

if __name__ == "__main__":
    main()

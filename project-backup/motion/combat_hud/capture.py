import sys, json
from playwright.sync_api import sync_playwright
base = "file:///workspace/motion/combat_hud/demo.html"
scenes = [("shot=combat", "shots/ground_combat.png"), ("shot=kill", "shots/ground_kill_ads.png"), ("shot=space&mode=space", "shots/space_chase.png")]
report = {}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for q, out in scenes:
        pg = b.new_page(viewport={"width": 1366, "height": 768})
        errs = []
        pg.on("console", lambda m: errs.append(m.type + ": " + m.text) if m.type in ("error", "warning") else None)
        pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        pg.goto(base + "?" + q)
        pg.wait_for_timeout(3600)
        pg.wait_for_function("window.__shotReady === true", timeout=15000)
        pg.wait_for_timeout(1200)
        pg.screenshot(path=out)
        report[out] = errs
        pg.close()
    # interactive smoke: live demo, keys
    pg = b.new_page(viewport={"width": 1366, "height": 768})
    errs = []
    pg.on("console", lambda m: errs.append(m.type + ": " + m.text) if m.type in ("error", "warning") else None)
    pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
    pg.goto(base)
    pg.wait_for_timeout(3000)
    for k in ["h", "k", "x", "d", "s", "3", "b", "r", "m", "c", "v", "v"]:
        pg.keyboard.press(k); pg.wait_for_timeout(250)
    pg.mouse.click(900, 300); pg.wait_for_timeout(3500)
    pg.screenshot(path="shots/live_interactive.png")
    report["live"] = errs
    b.close()
print(json.dumps(report, indent=1))

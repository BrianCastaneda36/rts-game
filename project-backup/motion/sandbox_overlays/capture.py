import json
from playwright.sync_api import sync_playwright
base = "file:///workspace/motion/sandbox_overlays/demo.html"
scenes = [("era", "era_up.png"), ("fringe", "fringe_sacrifice.png"), ("evo", "alien_evolution.png"), ("extract", "raid_extract_secured.png")]
report = {}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for shot, out in scenes:
        pg = b.new_page(viewport={"width": 1366, "height": 768})
        errs = []
        pg.on("console", lambda m: errs.append(m.type + ": " + m.text) if m.type in ("error", "warning") else None)
        pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        pg.on("requestfailed", lambda r: errs.append("requestfailed: " + r.url))
        pg.goto(base + "?shot=" + shot)
        try:
            pg.wait_for_function("window.__shotReady === true", timeout=60000)
        except Exception:
            errs.append("timeout waiting shotReady")
        pg.wait_for_timeout(250)
        pg.screenshot(path="shots/" + out, timeout=120000)
        report[out] = errs
        pg.close()
    # live interaction smoke test
    pg = b.new_page(viewport={"width": 1366, "height": 768})
    errs = []
    pg.on("console", lambda m: errs.append(m.type + ": " + m.text) if m.type in ("error", "warning") else None)
    pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
    pg.goto(base)
    pg.wait_for_timeout(800)
    for k in ["2"]:
        pg.keyboard.press(k)
    pg.wait_for_timeout(500)
    # click should not confirm
    btn = pg.locator(".fr-hold")
    btn.click(timeout=8000)
    pg.wait_for_timeout(200)
    click_locked = pg.evaluate("document.querySelector('.sb-lock').classList.contains('is-on') || document.querySelector('.sb-fringe').classList.contains('is-locking')")
    box = btn.bounding_box()
    pg.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    pg.mouse.down(); pg.wait_for_timeout(900); pg.mouse.up(); pg.wait_for_timeout(300)
    after_short = pg.evaluate("document.querySelector('.fr-hold .pct').textContent")
    pg.mouse.down(); pg.wait_for_timeout(2300); pg.mouse.up()
    pg.wait_for_timeout(2600)
    locked = pg.evaluate("document.querySelector('.sb-lock').classList.contains('is-on')")
    for k in ["3", "4", "5", "Escape", "1", "r"]:
        pg.keyboard.press(k); pg.wait_for_timeout(400)
    report["live"] = {"errs": errs, "click_locked": click_locked, "after_short_hold_release": after_short, "lock_sequence_after_full_hold": locked}
    b.close()
print(json.dumps(report, indent=1))

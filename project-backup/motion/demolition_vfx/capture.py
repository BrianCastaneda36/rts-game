import json, sys
from playwright.sync_api import sync_playwright
base = "http://127.0.0.1:8797/demolition_vfx/demo.html"
report = {}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    for shot in ["armed", "blast", "collapse"]:
        pg = b.new_page(viewport={"width": 1366, "height": 768})
        errs = []
        pg.on("console", lambda m: errs.append(m.type + ": " + m.text) if m.type in ("error", "warning") else None)
        pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        pg.on("requestfailed", lambda r: errs.append("requestfailed: " + r.url))
        pg.goto(base + "?shot=" + shot)
        try:
            pg.wait_for_function("window.__shotReady === true", timeout=150000)
        except Exception as e:
            errs.append("timeout waiting shotReady")
        pg.wait_for_timeout(300)
        pg.screenshot(path="shots/" + shot + ".png", timeout=120000)
        report[shot] = {"errs": errs, "stats": pg.evaluate("window.__stats || null")}
        pg.close()
    b.close()
print(json.dumps(report, indent=1))

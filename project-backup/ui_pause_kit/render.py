import sys
from playwright.sync_api import sync_playwright
base='file:///workspace/ui_pause_kit/demo.html'
with sync_playwright() as pw:
    b=pw.chromium.launch(headless=True)
    try:
        pg=b.new_page(viewport={'width':1920,'height':1080})
        for r in ['avian','reptilian','nordic','mantis']:
            pg.goto(f'{base}?race={r}'); pg.wait_for_timeout(700)
            pg.screenshot(path=f'sheets/contact_{r}_1920.png')
    finally: b.close()

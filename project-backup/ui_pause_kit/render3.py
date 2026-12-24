from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw
base='file:///workspace/ui_pause_kit/'
with sync_playwright() as pw:
    b=pw.chromium.launch(headless=True)
    try:
        pg=b.new_page(viewport={'width':1366,'height':768})
        for r,tag in [('avian','avian'),('mantis','mantis')]:
            pg.goto(f'{base}demo.html?mode=hud&race={r}&bg=measure/k1366_{tag}_after.png'); pg.wait_for_timeout(800)
            pg.screenshot(path=f'sheets/hud1366_{r}_kit_overlay.png')
    finally: b.close()
def lab(im,t):
    d=ImageDraw.Draw(im); d.rectangle((0,0,420,26),fill=(0,0,0)); d.text((8,6),t,fill=(255,255,255)); return im
for r in ['avian','mantis']:
    b=lab(Image.open(f'sheets/k1366_{r}_before.png').convert('RGB'),f'{r} 1366x768 BEFORE (v31: --s .711, 41px buttons, 11px labels)')
    a=lab(Image.open(f'sheets/k1366_{r}_after.png').convert('RGB'),f'{r} 1366x768 AFTER (kit: --u .91, 64px buttons, 13px labels)')
    s=Image.new('RGB',(1366,768*2)); s.paste(b,(0,0)); s.paste(a,(0,768)); s.save(f'sheets/hud1366_{r}_before_after.png')

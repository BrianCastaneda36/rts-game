from playwright.sync_api import sync_playwright
from PIL import Image
base='file:///workspace/ui_pause_kit/'
with sync_playwright() as pw:
    b=pw.chromium.launch(headless=True)
    try:
        errs=[]
        for (W,H) in [(1366,768),(1920,1080)]:
            pg=b.new_page(viewport={'width':W,'height':H}); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None); pg.on('pageerror',lambda e: errs.append(str(e)))
            for r in ['avian','reptilian','nordic','mantis']:
                pg.goto(f'{base}demo_pause.html?race={r}'); pg.wait_for_timeout(1800)
                pg.screenshot(path=f'sheets/pause_slot_{r}_{W}.png')
                if W==1366:
                    # focus-visible via keyboard on the picker
                    pg.keyboard.press('Tab')
        print('errors',errs)
    finally: b.close()
ims=[Image.open(f'sheets/pause_slot_{r}_1366.png') for r in ['avian','reptilian','nordic','mantis']]
sheet=Image.new('RGB',(1366*2,768*2))
for i,im in enumerate(ims): sheet.paste(im,((i%2)*1366,(i//2)*768))
sheet.save('sheets/contact_pause_slot_all_1366.png')

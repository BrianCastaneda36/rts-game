# Composite raw transparent renders onto the race panel backdrop at the shipped sizes (portrait 256, icon 128, RGBA PNG).
import sys, json, os, numpy as np
from PIL import Image, ImageDraw, ImageFilter
PAL = json.load(open('/workspace/ui_kit/palette.json'))['races']
W = '/workspace/art_pass_portraits/work'
def hx(h): h = h.lstrip('#'); return np.array([int(h[i:i+2], 16) for i in (0, 2, 4)], float)
def race_of(n): return next(r for r in PAL if r in n)
def backdrop(race, size):
    top, bot = hx(PAL[race]['glass'][0]), hx(PAL[race]['glass'][1]); acc = hx(PAL[race]['accent'])
    y, x = np.mgrid[0:size, 0:size]/size; d = np.sqrt((x-.5)**2 + (y-.44)**2)
    img = top*(1-y[..., None]) + bot*y[..., None]
    img = img*1.15 + acc*.16*(np.clip(1-d*2.0, 0, 1)[..., None]**1.8)     # soft accent halo behind the subject
    img *= (1-.07*((np.arange(size) % 3) == 0))[:, None, None]              # kit scanlines (subtle)
    img *= np.clip(1.22-d*.85, 0, 1)[..., None]                             # vignette
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).convert('RGBA')
def grade(im):
    # gentle S-curve on the subject only, keeps blacks deep and highlights off the clip
    a = np.array(im).astype(float); rgb = a[..., :3]/255
    rgb = np.clip(rgb + .10*np.sin(np.pi*(rgb-.5))*(rgb > 0), 0, 1)
    a[..., :3] = rgb*255; return Image.fromarray(a.astype(np.uint8))
def portrait(n):
    race = race_of(n); raw = grade(Image.open(f'{W}/raw/portrait_{n}.png').convert('RGBA').resize((256, 256), Image.LANCZOS))
    bg = backdrop(race, 256); bg.alpha_composite(raw)
    ImageDraw.Draw(bg).rectangle((0, 252, 255, 255), fill=tuple(hx(PAL[race]['accent']).astype(int)) + (255,))
    return bg
def icon(n):
    race = race_of(n); acc = tuple(hx(PAL[race]['accent']).astype(int))
    raw = grade(Image.open(f'{W}/raw/icon_{n}.png').convert('RGBA').resize((128, 128), Image.LANCZOS))
    plate = backdrop(race, 128); plate.alpha_composite(raw)
    mask = Image.new('L', (128, 128), 0); ImageDraw.Draw(mask).rounded_rectangle((0, 0, 127, 127), 14, fill=255)
    ImageDraw.Draw(plate).rounded_rectangle((1, 1, 126, 126), 14, outline=acc + (200,), width=2)
    plate.putalpha(mask); return plate
if __name__ == '__main__':
    out = sys.argv[1]; names = sys.argv[2:]
    for n in names:
        for kind, fn in (('portraits', portrait), ('icons', icon)):
            if not os.path.exists(f'{W}/raw/{kind[:-1]}_{n}.png'): continue
            os.makedirs(f'{out}/{kind}', exist_ok=True); fn(n).save(f'{out}/{kind}/{n}.png', optimize=True)
            print('wrote', f'{out}/{kind}/{n}.png')

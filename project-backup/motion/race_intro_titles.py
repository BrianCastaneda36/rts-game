"""Race intro title comp (CUT_RaceIntro_<Race>_02): upscales the 50% Cycles plates to 1920x1080 and lays
a race lower-third over them: accent rule wipe, emblem, race name (Orbitron), tagline (Rajdhani), glow.
Timing (s): rule 0.70-1.15, name lands 1.10 (score's name hit), tagline 1.35-2.0, out 6.85-7.35,
fade from black 0-0.2, fade to black over the last 0.3 s (f232-240).
Usage: python3 race_intro_titles.py <Race> [--only f1,f2]"""
import os, sys
from multiprocessing import Pool
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np
FPS = 30; W, H = 1920, 1080; NF = 240
FD = '/usr/share/fonts/truetype/sand-box/google/'
ORB = FD + 'Orbitron/Orbitron-VariableFont_wght.ttf'
RAJ = FD + 'Rajdhani/Rajdhani-Medium.ttf'
EMB = '/workspace/motion/race_intro_work/%s_256.png'      # rasterised from /workspace/ui_kit/emblems/<race>.svg
RACES = {   # name, accent, emblem, tagline (taglines carried over from the _01 cards), race no.
    'BlueAvian': ('BLUE AVIANS', '#2fb8ff', 'avian', 'Beings of light from beyond the sphere', 1),
    'Reptilian': ('REPTILIANS', '#c6ff00', 'reptilian', 'They were here first', 2),
    'Nordic':    ('NORDICS', '#e8e2d8', 'nordic', 'Honor. Plunder. The stars.', 3),
    'Mantis':    ('MANTIS BEINGS', '#FF8A2A', 'mantis', 'The hive sees all', 4),
}
def hexrgb(h): h = h.lstrip('#'); return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))
def clamp(t): return max(0., min(1., t))
def eo(t, p=3): return 1 - (1 - clamp(t)) ** p
def smooth(t): t = clamp(t); return t * t * (3 - 2 * t)
def font(path, size, var=None):
    f = ImageFont.truetype(path, size)
    if var:
        try: f.set_variation_by_name(var)
        except Exception: pass
    return f
def tracked(d, xy, text, f, track, fill):
    x, y = xy
    for ch in text: d.text((x, y), ch, font=f, fill=fill); x += f.getlength(ch) + track
    return x

RACE = sys.argv[1]; NAME, ACC, EKEY, TAG, IDX = RACES[RACE]; ACC = hexrgb(ACC)
SRC = os.environ.get('RI_SRC', '/workspace/renders/race_intro/%s' % RACE)
DST = os.environ.get('RI_DST', '/workspace/renders/race_intro/%s_comp' % RACE)
F_NAME = font(ORB, 96, 'Bold'); F_KICK = font(ORB, 22, 'Medium'); F_TAG = font(RAJ, 40)
EMBLEM = Image.open(EMB % EKEY).convert('RGBA')
X0, YN = 140, 792          # left edge, name baseline-top
ES = 108                   # emblem size

def title_layer(t):
    a_out = 1 - smooth((t - 6.85) / .5)
    if t < .7 or a_out <= 0: return None
    L = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(L)
    slide_out = -30 * smooth((t - 6.85) / .5)
    # accent rule
    rule = int(560 * eo((t - .7) / .45, 4))
    x = X0 + slide_out
    if rule > 0: d.rectangle([x, YN - 30, x + rule, YN - 25], fill=(*ACC, 255))
    # kicker above the rule
    ka = eo((t - .95) / .4)
    if ka > 0:
        tracked(d, (x + 2 + 20 * (1 - ka), YN - 66), 'WAVE I  //  RACE 0%d' % IDX, F_KICK, 8, (*ACC, int(235 * ka)))
    # emblem: scale in 0.80-1.10
    ea = eo((t - .8) / .3)
    if ea > 0:
        s = int(ES * (1.25 - .25 * ea))
        em = EMBLEM.resize((s, s), Image.LANCZOS)
        ar = np.array(em).astype(np.float32); ar[..., 3] *= ea; em = Image.fromarray(ar.astype(np.uint8))
        cx, cy = x + ES / 2, YN + 52
        L.alpha_composite(em, (int(cx - s / 2), int(cy - s / 2)))
    # name: slides in from the right with tracking settling, lands at 1.10 s, slow track-out after
    na = eo((t - .8) / .3)
    if na > 0:
        track = 14 + 16 * (1 - eo((t - .8) / .45, 3)) + 5 * clamp((t - 1.1) / 5.8)
        slide = 70 * (1 - eo((t - .8) / .4, 4))
        tracked(d, (x + ES + 34 + slide, YN), NAME, F_NAME, track, (246, 246, 250, int(255 * na)))
    # tagline: wipe-reveal left to right 1.35-2.0
    ta = eo((t - 1.35) / .65, 2)
    if ta > 0:
        tl = Image.new('RGBA', (W, H), (0, 0, 0, 0)); td = ImageDraw.Draw(tl)
        tx = x + ES + 38; ty = YN + 118 + 10 * (1 - ta)
        tracked(td, (tx, ty), TAG, F_TAG, 3, (225, 228, 235, 235))
        wipe = int(tx + (F_TAG.getlength(TAG) + 3 * len(TAG) + 40) * ta)
        ar = np.array(tl); ar[:, wipe:, 3] = 0; L.alpha_composite(Image.fromarray(ar))
    # accent glow behind everything
    g = L.filter(ImageFilter.GaussianBlur(14)); ga = np.array(g).astype(np.float32)
    ga[..., :3] = ga[..., :3] * .35 + np.array(ACC) * .65; ga[..., 3] *= .55
    out = Image.alpha_composite(Image.fromarray(ga.astype(np.uint8)), L)
    ar = np.array(out).astype(np.float32); ar[..., 3] *= a_out
    return Image.fromarray(ar.astype(np.uint8))

# readability scrim: soft dark falloff in the lower-left, follows the title alpha
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
SCRIM = np.clip(1 - np.sqrt(((xx - 300) / 1500) ** 2 + ((yy - 880) / 330) ** 2), 0, 1) ** 1.5 * .5

def do(f):
    t = (f - 1) / FPS
    im = Image.open(os.path.join(SRC, 'f_%04d.png' % f)).convert('RGB')
    if im.size != (W, H): im = im.resize((W, H), Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.2, 40, 2))
    ar = np.array(im).astype(np.float32)
    sa = smooth((t - .6) / .5) * (1 - smooth((t - 6.85) / .5))
    if sa > 0: ar *= (1 - SCRIM * sa)[..., None]
    im = Image.fromarray(np.clip(ar, 0, 255).astype(np.uint8)).convert('RGBA')
    lay = title_layer(t)
    if lay is not None: im = Image.alpha_composite(im, lay)
    k = 1.0
    if f <= 6: k = (f - 1) / 6.                  # 0.2 s fade up from black
    if f >= 232: k = min(k, (NF - f) / 9.)       # last 0.3 s to black (f240 = black)
    out = im.convert('RGB')
    if k < 1: out = Image.fromarray((np.array(out).astype(np.float32) * k).astype(np.uint8))
    out.save(os.path.join(DST, 'f_%04d.png' % f), compress_level=1)
    return f

if __name__ == '__main__':
    os.makedirs(DST, exist_ok=True)
    frames = list(range(1, NF + 1))
    if '--only' in sys.argv: frames = [int(x) for x in sys.argv[sys.argv.index('--only') + 1].split(',')]
    with Pool(3) as p: p.map(do, frames)
    print('composited', len(frames), RACE)

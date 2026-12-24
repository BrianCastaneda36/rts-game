"""Composite lower-third race names + main title over rendered frames (PIL). Usage: python3 composite_titles.py [--logo logo.png] [--only 481-600] """
import os, sys, math
from multiprocessing import Pool
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np
SRC = '/workspace/renders/intro'; DST = '/workspace/renders/intro_comp'
FPS = 30; W, H = 1920, 1080
FD = '/usr/share/fonts/truetype/sand-box/google/'
CINZEL = FD + 'Cinzel/Cinzel-VariableFont_wght.ttf'
ORB = FD + 'Orbitron/Orbitron-VariableFont_wght.ttf'
RACES = [('BLUE AVIANS', (120, 140, 255), (255, 205, 120)),
         ('REPTILIANS', (90, 220, 110), (255, 160, 60)),
         ('NORDICS', (200, 210, 225), (110, 180, 255)),
         ('MANTIS BEINGS', (150, 190, 80), (200, 160, 90))]

def font(path, size, var=None):
    f = ImageFont.truetype(path, size)
    if var:
        try: f.set_variation_by_name(var)
        except Exception: pass
    return f

def tracked(draw, xy, text, f, track, fill):
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=f, fill=fill); x += f.getlength(ch) + track
    return x

def text_width(text, f, track): return sum(f.getlength(c) + track for c in text) - track

def clamp(t): return max(0., min(1., t))
def eo(t, p=3): return 1 - (1 - clamp(t)) ** p
def smooth(t): t = clamp(t); return t * t * (3 - 2 * t)

def lower_third(idx, t):
    """t = seconds into the shot. returns RGBA layer or None"""
    if t < .6 or t > 3.95: return None
    name, accent, glow = RACES[idx]
    a = eo((t - .6) / .45) * (1 - smooth((t - 3.45) / .45))
    if a <= 0.01: return None
    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
    f = font(ORB, 64, 'Bold'); fs = font(ORB, 22, 'Medium')
    track = 14 + 6 * clamp((t - .6) / 3.4)          # slow tracking-out while on screen
    slide = 60 * (1 - eo((t - .6) / .6, 4))
    x0, y0 = 140 - slide, 820
    # accent rule wipes in
    rule = int(420 * eo((t - .65) / .5, 4))
    d.rectangle([x0, y0 - 18, x0 + rule, y0 - 14], fill=(*accent, 255))
    tracked(d, (x0, y0), name, f, track, (245, 245, 250, 255))
    sub = 'WAVE I  //  RACE  0%d' % (idx + 1)
    tracked(d, (x0 + 2, y0 + 86), sub, fs, 8, (*glow, 255))
    # soft glow behind text
    g = layer.filter(ImageFilter.GaussianBlur(10))
    ga = np.array(g).astype(np.float32); ga[..., 3] *= .6; g = Image.fromarray(ga.astype(np.uint8))
    out = Image.alpha_composite(g, layer)
    arr = np.array(out).astype(np.float32); arr[..., 3] *= a
    return Image.fromarray(arr.astype(np.uint8))

LOGO_PATH = None          # set by --logo <png> (transparent PNG); None -> text fallback
HERO_CY = 470             # vertical centre of the hero (logo) element
HERO_MAXW, HERO_MAXH = 1480, 440
_HERO = None
_HERO_H = HERO_MAXH
_HERO_DY = 0.0
_HERO_DX = 0.0

def _fallback_hero():
    """STARFALL wordmark in gold->steel with bevel lighting, dark outline and bloom.
    Used only when no --logo is supplied. Returns RGBA (padded, transparent)."""
    text = 'STARFALL'; size = 200; track = 16
    f = font(ORB, size, 'Black')
    tw = int(text_width(text, f, track)); pad = 90
    cw, ch = tw + 2 * pad, int(size * 1.5) + 2 * pad
    m = Image.new('L', (cw, ch), 0); d = ImageDraw.Draw(m)
    tracked(d, (pad, pad), text, f, track, 255)
    bbox = m.getbbox(); m = np.array(m).astype(np.float32) / 255
    y0, y1 = bbox[1], bbox[3]
    k = np.clip((np.arange(ch, dtype=np.float32) - y0) / (y1 - y0), 0, 1)
    stops = [(0, (255, 240, 200)), (.45, (240, 190, 90)), (.5, (120, 85, 45)), (.55, (200, 215, 235)), (1, (95, 120, 160))]
    col1 = np.zeros((ch, 3), np.float32)
    for c in range(3):
        col1[:, c] = np.interp(k, [p for p, _ in stops], [cc[c] for _, cc in stops])
    col = col1[:, None, :]
    col = np.broadcast_to(col, (ch, cw, 3)).copy()
    # bevel: lighting from a blurred height map
    def blur(a, r): return np.array(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255
    h = blur(m, 5) * 1.0 + blur(m, 2) * .5
    gy, gx = np.gradient(h); L = np.array([-.6, -.8]) ; shade = (gx * L[0] + gy * L[1]) * 18
    col = col * (1 + np.clip(shade, -.6, .6))[..., None] + np.clip(shade - .25, 0, 1)[..., None] * 160
    inner = blur(m, 9)                                   # subtle inner glow lifting the edge-centre
    col += (1 - np.clip(inner * 1.2, 0, 1))[..., None] * m[..., None] * np.array([40, 25, 5])
    col = np.clip(col, 0, 255)
    # dark outline
    mo = np.array(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7))).astype(np.float32) / 255
    out = np.zeros((ch, cw, 4), np.float32)
    out[..., :3] = np.array([14, 10, 6]); out[..., 3] = mo * 255
    a = m[..., None]; out[..., :3] = out[..., :3] * (1 - a) + col * a; out[..., 3] = np.maximum(out[..., 3], m * 255)
    img = Image.fromarray(out.astype(np.uint8))
    return img.crop((bbox[0] - 40, bbox[1] - 40, bbox[2] + 40, bbox[3] + 40))

def get_hero():
    """(logo RGBA fitted to HERO_MAXW x HERO_MAXH, bloom RGBA same size)"""
    global _HERO
    if _HERO is not None: return _HERO
    if LOGO_PATH:
        lg = Image.open(LOGO_PATH).convert('RGBA')
        bb = lg.getchannel('A').point(lambda v: 255 if v > 3 else 0).getbbox()          # keep the soft glow
        if bb: lg = lg.crop(bb)
        tb = lg.getchannel('A').point(lambda v: 255 if v > 60 else 0).getbbox()         # the solid logo
    else:
        lg = _fallback_hero(); tb = lg.getchannel('A').getbbox()
    r = min(HERO_MAXW / (tb[2] - tb[0]), HERO_MAXH / (tb[3] - tb[1]))
    lg = lg.resize((max(1, int(lg.width * r)), max(1, int(lg.height * r))), Image.LANCZOS)
    global _HERO_H, _HERO_DY, _HERO_DX
    # centre the LETTERS (columns where solid pixels cover a good part of the height), not the meteor accent
    am = (np.asarray(lg.getchannel('A')) > 200).sum(0); c1 = np.nonzero(am > .45 * am.max())[0]; c2 = np.nonzero(am > .12 * am.max())[0]
    _HERO_DX = ((c1.min() + c2.max()) / 2 - lg.width / 2) if len(c1) else 0.0
    _HERO_H = (tb[3] - tb[1]) * r
    _HERO_DY = ((tb[1] + tb[3]) / 2 - lg.height / r / 2) * r      # solid-logo centre relative to image centre
    pad = 120; big = Image.new('RGBA', (lg.width + 2 * pad, lg.height + 2 * pad), (0, 0, 0, 0)); big.paste(lg, (pad, pad))
    al = big.getchannel('A').filter(ImageFilter.GaussianBlur(26))
    gl = Image.new('RGBA', big.size, (255, 175, 80, 0)); gl.putalpha(al.point(lambda v: min(255, int(v * 1.1))))
    _HERO = (big, gl); return _HERO

def main_title(t):
    """t = seconds since 16.0. STARFALL hero (settle 1.06->1.0, light sweep 16.4-18.0 s) + tagline."""
    if t < 0: return None
    a = eo(t / .9, 3)
    big, gl = get_hero()
    sc = 1.0 + .06 * (1 - eo(t / 4.0, 2))
    sw, sh = int(big.width * sc), int(big.height * sc)
    lg = big.resize((sw, sh), Image.LANCZOS); g = gl.resize((sw, sh), Image.BILINEAR)
    arr = np.array(lg).astype(np.float32); al = arr[..., 3:4] / 255
    # light sweep: 16.4-18.0 s i.e. t in [.4, 2.0], diagonal band across the logo
    sp = clamp((t - .4) / 1.6); sweep = None
    # logo sits slightly 'unlit' until the sweep has passed over it, so the pass reads as light catching metal
    yy, xx = np.mgrid[0:sh, 0:sw].astype(np.float32)
    sweep_x = -200 + (sw + 400) * smooth(sp)
    dd = xx - sweep_x - (yy - sh / 2) * .6
    lit = np.clip(.5 + dd / -260., 0, 1) if 0 < sp < 1 else (np.zeros_like(dd) if sp <= 0 else np.ones_like(dd))
    arr[..., :3] *= (.72 + .28 * lit)[..., None]
    if 0 < sp < 1:
        band = (np.exp(-(dd / 16.) ** 2) * 1.0 + np.exp(-(dd / 70.) ** 2) * .45)[..., None]
        arr[..., :3] = arr[..., :3] + np.array([255, 240, 210]) * band * al * 1.15
        sweep = band[..., 0]
    garr = np.array(g).astype(np.float32)
    garr[..., 3] *= (1.0 + (1.6 * sweep if sweep is not None else 0)) * .75
    garr[..., 3] = np.clip(garr[..., 3], 0, 255)
    lg = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)); g = Image.fromarray(garr.astype(np.uint8))
    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    pos = (int(W / 2 - _HERO_DX * sc - sw / 2), int(HERO_CY - _HERO_DY * sc - sh / 2))
    layer.alpha_composite(g, pos); layer.alpha_composite(lg, pos)
    la = np.array(layer).astype(np.float32); la[..., 3] *= a; layer = Image.fromarray(la.astype(np.uint8))
    # tagline (smaller, Cinzel gold) + thin rules
    ta = eo((t - .7) / .9, 3)
    if ta > 0.01:
        tag = 'THE GALAXY WILL BE CLAIMED'
        ft = font(CINZEL, 44, 'Bold'); track = 14 + 14 * (1 - eo((t - .7) / 1.6, 3))
        tw = text_width(tag, ft, track); ty = max(HERO_CY + _HERO_H / 2 + 40, 680)   # keeps the tagline below the planet rim
        tl = Image.new('RGBA', (W, H), (0, 0, 0, 0)); td = ImageDraw.Draw(tl)
        tracked(td, ((W - tw) / 2, ty), tag, ft, track, (255, 255, 255, 255))
        m = np.array(tl)[..., 3].astype(np.float32) / 255
        k = np.clip((np.arange(H)[:, None] - ty) / 56., 0, 1)[..., None]
        col = np.array([255, 236, 190]) * (1 - k) + np.array([205, 148, 62]) * k
        rgba = np.zeros((H, W, 4), np.float32); rgba[..., :3] = col; rgba[..., 3] = m * 255
        gm = np.array(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(14))).astype(np.float32)
        ga = np.zeros((H, W, 4), np.float32); ga[..., :3] = [255, 170, 70]; ga[..., 3] = np.clip(gm * .9, 0, 255)
        t_img = Image.alpha_composite(Image.fromarray(ga.astype(np.uint8)), Image.fromarray(rgba.astype(np.uint8)))
        rl = Image.new('RGBA', (W, H), (0, 0, 0, 0)); rd = ImageDraw.Draw(rl)
        rw = int(430 * eo((t - .5) / .9, 4)); ry = int(ty + 80)
        rd.rectangle([W / 2 - rw, ry, W / 2 + rw, ry + 1], fill=(230, 190, 110, 200))
        t_img = Image.alpha_composite(t_img, rl)
        ta_arr = np.array(t_img).astype(np.float32); ta_arr[..., 3] *= ta
        layer = Image.alpha_composite(layer, Image.fromarray(ta_arr.astype(np.uint8)))
    return layer

def do(fn):
    f = int(fn[2:6]); t = (f - 1) / FPS
    im = Image.open(os.path.join(SRC, fn)).convert('RGBA')
    if im.size != (W, H): im = im.resize((W, H), Image.LANCZOS)   # renders are 67% res on the shared CPU
    shot = int(t // 4)
    lay = lower_third(shot, t - shot * 4) if shot < 4 else main_title(t - 16)
    if lay is not None: im = Image.alpha_composite(im, lay)
    if f >= 591:   # last 10 frames: fade to black
        k = (600 - f) / 10.
        im = Image.fromarray((np.array(im).astype(np.float32) * [k, k, k, 1]).astype(np.uint8))
    im.convert('RGB').save(os.path.join(DST, fn), compress_level=1)
    return fn

if __name__ == '__main__':
    # usage: composite_titles.py [--logo logo.png] [--only 481,482,...|481-600]
    args = sys.argv[1:]
    only = None
    if '--logo' in args:
        LOGO_PATH = os.path.abspath(args[args.index('--logo') + 1])
    if '--only' in args:
        spec = args[args.index('--only') + 1]; only = set()
        for part in spec.split(','):
            if '-' in part: lo, hi = part.split('-'); only |= set(range(int(lo), int(hi) + 1))
            else: only.add(int(part))
    os.makedirs(DST, exist_ok=True)
    files = sorted(x for x in os.listdir(SRC) if x.startswith('f_') and x.endswith('.png'))
    if only is not None:
        files = [x for x in files if int(x[2:6]) in only]
    if LOGO_PATH: get_hero()          # load before fork so workers share it
    with Pool(3) as p: p.map(do, files)
    print('composited', len(files), 'logo:', LOGO_PATH or 'text fallback')

"""Post for the Blender STARFALL renders: premultiplied bloom, meteor-head star glint + anamorphic streak,
alpha-aware so the glow survives on a transparent PNG. Then crops to content.
usage: starfall_post.py in.png out.png [--width W] [--plate]   (plate = dark rounded-square app-icon backing)
v2 additions: --bbox x0,y0,x1,y1  fixed crop (keeps the v1 framing exactly)
              --glow2             layered, colour-graded bloom (white-hot core -> gold -> deep amber) instead of one warm tint
              --rimw K            plate rim thickness multiplier (small icons need a fat rim to survive 32 px)
              --shoulder K        soft highlight shoulder so a bright specular rolls off to gold instead of cream-white
              --gold_sat K        re-saturate warm highlights (cream -> gold) without touching neutral silver
              --plate_lift K      lift the plate centre a touch so the dark gunmetal half stays separated from the plate
--dither              triangular +-1 LSB dither before 8-bit quantisation (kills banding in dark glows; costs PNG size, so only used on the 1024 app icon)."""
import sys, numpy as np
from PIL import Image, ImageFilter, ImageDraw
args = sys.argv[1:]; src, dst = args[0], args[1]
width = int(args[args.index('--width') + 1]) if '--width' in args else None
plate = '--plate' in args; GLOW2 = '--glow2' in args
RIMW = float(args[args.index('--rimw') + 1]) if '--rimw' in args else 1.0
SHOULDER = float(args[args.index('--shoulder') + 1]) if '--shoulder' in args else 0.0
LIFT = float(args[args.index('--plate_lift') + 1]) if '--plate_lift' in args else 0.0
DITHER = '--dither' in args
GSAT = float(args[args.index('--gold_sat') + 1]) if '--gold_sat' in args else 0.0
BBOX = tuple(int(v) for v in args[args.index('--bbox') + 1].split(',')) if '--bbox' in args else None
BL = float(args[args.index('--bloom') + 1]) if '--bloom' in args else 1.0; nocrop = '--nocrop' in args
im = Image.open(src).convert('RGBA'); W, H = im.size
a = np.asarray(im).astype(np.float32) / 255
rgb, al = a[..., :3], a[..., 3:4]
P = rgb * al                                  # premultiplied
S = W / 1600.0                                # radii are tuned at 1600 px wide

def _box(x, r, axis):
    if r < 1: return x
    pad = [(0, 0)] * x.ndim; pad[axis] = (r + 1, r)
    c = np.cumsum(np.pad(x, pad, mode='edge'), axis=axis, dtype=np.float64)
    n = x.shape[axis]
    hi = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=axis); lo = np.take(c, np.arange(0, n), axis=axis)
    return ((hi - lo) / (2 * r + 1)).astype(np.float32)

def blur(x, sigma):
    """gaussian approx: 3 box passes per axis"""
    r = max(1, int(round(np.sqrt(12 * sigma * sigma / 3 + 1) - 1) / 2))
    for _ in range(3): x = _box(_box(x, r, 0), r, 1)
    return x

lum = (P * [.2126, .7152, .0722]).sum(-1, keepdims=True)
hl = P * np.clip((lum - .55) / .45, 0, 1)    # only highlights bloom
if GLOW2:
    # colour-graded bloom: tight scales stay near-white (hot), mid scales gold, the widest scale falls to deep amber.
    # Real glows are not one tint: energy scatters more in blue/green near the source, so the outskirts go red-orange.
    bloom = (blur(hl, 2 * S) * .26 * np.array([1.0, .95, .84]) + blur(hl, 7 * S) * .30 * np.array([1.0, .86, .62]) +
             blur(hl, 22 * S) * .34 * np.array([1.0, .70, .36]) + blur(hl, 70 * S) * .34 * np.array([.96, .52, .22])) * BL
else:
    bloom = blur(hl, 3 * S) * .35 + blur(hl, 12 * S) * .35 + blur(hl, 40 * S) * .45
    bloom *= np.array([1.0, .82, .6]) * BL                       # warm the bloom
# meteor head = leftmost very bright pixel cluster
hot = (lum[..., 0] > .85) & (al[..., 0] > .5)
ys, xs = np.nonzero(hot)
glint = np.zeros_like(P)
if len(xs):
    i = np.argsort(xs)[:max(1, len(xs) // 200)]; hx, hy = xs[i].mean(), ys[i].mean()
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); dx, dy = (xx - hx) / S, (yy - hy) / S
    star = (np.exp(-np.abs(dy) / 1.2) * np.exp(-np.abs(dx) / 80) * 1.0 +      # long horizontal (anamorphic)
            np.exp(-np.abs(dx) / 1.2) * np.exp(-np.abs(dy) / 45) * .7 +        # short vertical spike
            np.exp(-(dx ** 2 + dy ** 2) / (2 * 9 ** 2)) * 1.4 +                # hot core
            np.exp(-np.sqrt(dx ** 2 + dy ** 2) / 40) * .35)                     # halo
    glint = star[..., None] * [1.0, .78, .5]
    print('meteor head at', hx, hy)
add = bloom + glint
Pn = P + add
if SHOULDER > 0:      # soft shoulder on the premultiplied colour (monotonic, keeps hue ratios -> cream-white becomes gold)
    pk = Pn.max(-1, keepdims=True); knee = 1 - SHOULDER
    sc_ = np.where(pk > knee, (knee + (1 - knee) * np.tanh((pk - knee) / (1 - knee))) / np.maximum(pk, 1e-6), 1.0)
    Pn = Pn * sc_
an = np.clip(al + (1 - al) * np.clip(add.max(-1, keepdims=True), 0, 1), 0, 1)
Pn = np.minimum(Pn, an)                       # keep valid premultiplied
out = np.concatenate([np.where(an > 1e-4, Pn / np.maximum(an, 1e-4), 0), an], -1)
if GSAT > 0:   # re-saturate WARM highlights only (cream -> gold); neutral silver bevels have r~b so they stay white
    rgb_ = out[..., :3]; l_ = (rgb_ * [.2126, .7152, .0722]).sum(-1, keepdims=True)
    warm = np.clip(((rgb_[..., 0:1] - rgb_[..., 2:3]) / np.maximum(rgb_.max(-1, keepdims=True), 1e-4)) / 0.14, 0, 1)
    hi = np.clip((l_ - .45) / .3, 0, 1)
    out[..., :3] = np.clip(l_ + (rgb_ - l_) * (1 + GSAT * warm * hi), 0, 1)
rng = np.random.default_rng(7)
dn = (rng.random(out.shape, dtype=np.float32) - rng.random(out.shape, dtype=np.float32)) / 255.0     # triangular dither
if not DITHER: dn = dn * 0
img = Image.fromarray((np.clip(out + dn * (out[..., 3:4] > 0), 0, 1) * 255 + .5).astype(np.uint8), 'RGBA')
if plate:
    n = W; bgp = Image.new('RGBA', (n, n), (0, 0, 0, 0)); m = Image.new('L', (n, n), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, n - 1, n - 1], radius=int(n * .2), fill=255)
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32) / n
    r = np.sqrt((xx - .45) ** 2 + (yy - .55) ** 2)
    base = np.stack([np.interp(r, [0, .75], [c0 + LIFT, c1]) for c0, c1 in ((34, 6), (30, 8), (44, 16))], -1)
    pl = Image.fromarray(np.concatenate([base, np.asarray(m)[..., None]], -1).astype(np.uint8), 'RGBA')
    # thin bevel rim on the plate
    rim = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    ImageDraw.Draw(rim).rounded_rectangle([n * .012, n * .012, n * .988, n * .988], radius=int(n * .19), outline=(150, 115, 60, 150), width=max(1, int(n * RIMW // 170)))
    pl = Image.alpha_composite(pl, rim)
    pl.alpha_composite(img); img = Image.composite(pl, Image.new('RGBA', (n, n), (0, 0, 0, 0)), m)
elif not nocrop:
    bb = img.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox()
    mx = int(W * .035); bb = (max(0, bb[0] - mx), max(0, bb[1] - mx), min(W, bb[2] + mx), min(H, bb[3] + mx))
    if BBOX: bb = BBOX
    img = img.crop(bb)
if width and img.width != width:
    img = img.resize((width, round(img.height * width / img.width)), Image.LANCZOS)
img.save(dst, optimize=True); print('saved', dst, img.size)

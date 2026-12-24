"""4 s STARFALL logo reveal (30 fps, 1920x1080, RGBA frames) composited from the still logo.
0.00-1.00 s  meteor flies in from the right along its own trail line and 'burns' the logo in behind it
0.95-1.40 s  impact bloom pulse at the meteor head
1.50-2.70 s  light sweep across the metal
0.00-3.00 s  scale settle 1.08 -> 1.00; 3.0-4.0 s hold (last frame = clean final logo)
usage: starfall_reveal.py logo.png outdir"""
import sys, os, math, numpy as np
from multiprocessing import Pool
from PIL import Image
LOGO, OUT = sys.argv[1], sys.argv[2]
W, H, FPS, N = 1920, 1080, 30, 120
LW = 1560                                      # logo width on canvas
CUT_ANG = math.radians(3.6)
base = Image.open(LOGO).convert('RGBA'); base = base.resize((LW, round(base.height * LW / base.width)), Image.LANCZOS)
B = np.asarray(base).astype(np.float32) / 255
PX, PY = 300, 220                              # room for glow outside the logo bounds
B = np.pad(B, ((PY, PY), (PX, PX), (0, 0)))
lum = (B[..., :3] * B[..., 3:4] * [.2126, .7152, .0722]).sum(-1)
ys, xs = np.nonzero((lum > .85) & (B[..., 3] > .5)); i = np.argsort(xs)[:max(1, len(xs) // 200)]
HX, HY = xs[i].mean(), ys[i].mean()            # meteor head in logo px
LH, LWd = B.shape[:2]

WARM_WHITE = np.array([1.0, .95, .80], np.float32)     # target of the flash core: warm white-gold (not lemon)
def soft_white(C, k=3.5):
    """v2 flash fix. v1 added a [1,.74,.45] flash on top of the logo and then hard-clipped each channel, so wherever the
    sum overshot 1 the red clipped first and the colour slid to (255,250,184) = lemon / yellow-green (G/R .95, B/R .65).
    Now the straight colour keeps its hue ratio (divide by max) and, in proportion to the overshoot, rolls off to a warm
    white-gold. Colours <= 1 are untouched, so the final frame is still byte-identical to the clean logo."""
    m = C.max(-1, keepdims=True); over = np.clip(m - 1.0, 0, None)
    w = 1 - np.exp(-over * k)
    return np.clip((C / np.maximum(m, 1.0)) * (1 - w) + WARM_WHITE * w, 0, 1)

def clamp(t): return min(1., max(0., t))
def eo(t, p=3): return 1 - (1 - clamp(t)) ** p
def smooth(t): t = clamp(t); return t * t * (3 - 2 * t)

def frame(f):
    t = f / FPS
    P = B[..., :3] * B[..., 3:4]; A = B[..., 3:4].copy()
    yy, xx = np.mgrid[0:LH, 0:LWd].astype(np.float32)
    # meteor head travels along the trail line from off-right to its rest position
    k = eo(t / 1.0, 3)
    hx = HX + (LWd - PX + 260 - HX) * (1 - k); hy = HY - math.tan(CUT_ANG) * (hx - HX)
    # reveal: everything to the right of the head is burnt in; soft edge, with a hot rim
    d = xx - hx
    rev = np.clip(d / 90., 0, 1)[..., None] if t < 1.05 else np.ones_like(A)
    rim = np.exp(-((d - 30) / 45.) ** 2)[..., None] * (1 - smooth((t - .9) / .3))
    P = P * rev + np.array([1., .72, .38]) * rim * A * 1.4
    A = A * rev
    # light sweep 1.5-2.7 s
    sp = clamp((t - 1.5) / 1.2)
    if 0 < sp < 1:
        sx = -200 + (LWd + 400) * smooth(sp); dd = xx - sx - (yy - LH / 2) * .6
        band = (np.exp(-(dd / 14.) ** 2) + .4 * np.exp(-(dd / 60.) ** 2))[..., None]
        P = P + np.array([1., .94, .82]) * band * A * 1.1
    # moving meteor head glint (until it lands, then fades into the baked one) + impact bloom
    dx, dy = xx - hx, yy - hy
    pulse = math.exp(-((t - 1.05) / .22) ** 2)
    g_amt = (1 - smooth((t - 1.0) / .5)) + .8 * pulse
    if g_amt > .01:
        r2 = dx * dx + dy * dy
        star = (np.exp(-np.abs(dy) / 1.6) * np.exp(-np.abs(dx) / (110 + 160 * pulse)) * 1.1 +
                np.exp(-np.abs(dx) / 1.6) * np.exp(-np.abs(dy) / (40 + 50 * pulse)) * .6 +
                np.exp(-r2 / (2 * 11 ** 2)) * 1.5 + np.exp(-np.sqrt(r2) / (40 + 30 * pulse)) * .22)
        # comet tail in flight (behind head, along the line, before the baked trail is revealed)
        along = dx * math.cos(CUT_ANG) - dy * math.sin(CUT_ANG); across = dx * math.sin(CUT_ANG) + dy * math.cos(CUT_ANG)
        tail = np.where(along > 0, np.exp(-along / 380) * np.exp(-(across / (3 + along * .012)) ** 2), 0) * (1 - smooth((t - .8) / .3))
        G = (star * g_amt + tail * 1.2)[..., None] * [1., .70, .42]
        P = P + G; A = np.clip(A + (1 - A) * np.clip(G.max(-1, keepdims=True), 0, 1), 0, 1)
    # global bloom lift on impact
    P = P * (1 + .25 * pulse)
    C = soft_white(np.where(A > 1e-4, P / np.maximum(A, 1e-4), 0))
    rgba = np.concatenate([C, A], -1)
    logo = Image.fromarray((np.clip(rgba, 0, 1) * 255 + .5).astype(np.uint8), 'RGBA')
    sc = 1.0 + .08 * (1 - eo(t / 3.0, 3))
    if f < N - 1: logo = logo.resize((round(LWd * sc), round(LH * sc)), Image.BICUBIC)
    a_in = eo(t / .25, 2)                            # tiny fade so frame 0 isn't a pop
    if a_in < 1:
        la = np.asarray(logo).astype(np.float32); la[..., 3] *= a_in; logo = Image.fromarray(la.astype(np.uint8))
    can = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    can.alpha_composite(logo, (round(W / 2 - logo.width / 2), round(H / 2 - logo.height / 2)))
    can.save(os.path.join(OUT, 'r_%04d.png' % f), compress_level=1)

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    frames = [int(v) for v in os.environ['SF_FRAMES'].split(',')] if os.environ.get('SF_FRAMES') else range(N)
    with Pool(2) as p: p.map(frame, frames)
    print('head', HX, HY, 'frames', N)

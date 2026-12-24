"""Assemble the v2 deliverables from the raw Blender passes (run after render_v2.sh word|large|mid|small).
usage: finish_v2.py logo | preview | icons | sheet"""
import sys, subprocess, numpy as np
from PIL import Image, ImageFilter, ImageDraw, ImageFont
D = '/workspace/branding/starfall'; V = D + '/v2'; W = V + '/work'
OLD_BBOX = '125,226,4158,1046'      # the exact crop v1 used on its 4400 px raw (reproduced byte-for-byte), so framing is identical
def post(src, dst, *a): subprocess.run(['nice', '-n', '15', 'python3', V + '/starfall_post.py', src, dst, *a], check=True)
what = sys.argv[1]
ICON_POST = ['--bloom', '0.4', '--glow2', '--gold_sat', '0.9', '--shoulder', '0.15', '--plate_lift', '8']
if what == 'logo':
    post(W + '/word_raw.png', V + '/starfall_logo_4096.png', '--width', '4096', '--bbox', OLD_BBOX, '--glow2', '--bloom', '0.9')
    im = Image.open(V + '/starfall_logo_4096.png'); print(im.size)
    im.resize((2048, 416), Image.LANCZOS).save(V + '/starfall_logo_2048.png', optimize=True)
if what == 'preview':
    lg = Image.open(V + '/starfall_logo_2048.png').convert('RGBA')
    w, h = 2600, 1000; yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    g = np.exp(-(((xx - w / 2) / 993) ** 2 + ((yy - h / 2 - 20) / 557) ** 2))[..., None]
    bg = np.array([5, 7, 14]) + (np.array([16, 15, 29]) - np.array([5, 7, 14])) * g
    bg = bg + (np.random.default_rng(3).random((h, w, 1)) - .5) * 1.2          # dither against banding
    bgi = Image.fromarray(np.clip(bg + .5, 0, 255).astype(np.uint8)).convert('RGBA')
    bgi.alpha_composite(lg, ((w - lg.width) // 2, (h - lg.height) // 2)); bgi.convert('RGB').save(V + '/starfall_logo_preview_dark.png', optimize=True)
if what == 'icons':
    post(W + '/icon_raw.png', V + '/starfall_icon_1024.png', '--plate', '--dither', *ICON_POST)
    post(W + '/icon_raw.png', V + '/starfall_icon_transparent_1024.png', '--nocrop', '--bloom', '0.4', '--glow2', '--gold_sat', '0.9', '--shoulder', '0.15')
    i1024 = Image.open(V + '/starfall_icon_1024.png'); i1024.resize((512, 512), Image.LANCZOS).save(V + '/starfall_icon_512.png', optimize=True)
    post(W + '/icon_mid_raw.png', W + '/icon_mid_plate.png', '--plate', '--rimw', '1.6', *ICON_POST)
    m = Image.open(W + '/icon_mid_plate.png').resize((192, 192), Image.LANCZOS).filter(ImageFilter.UnsharpMask(0.8, 45, 2)); m.save(V + '/starfall_icon_192.png', optimize=True)
    post(W + '/icon_small_raw.png', W + '/icon_small_plate.png', '--plate', '--rimw', '2.6', *ICON_POST)
    s = Image.open(W + '/icon_small_plate.png').resize((128, 128), Image.LANCZOS).resize((32, 32), Image.LANCZOS).filter(ImageFilter.UnsharpMask(0.5, 70, 1)); s.save(V + '/starfall_icon_32.png', optimize=True)

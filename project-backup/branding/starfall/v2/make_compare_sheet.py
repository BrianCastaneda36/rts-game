"""v2/compare_sheet.png: logo on dark, icons at 1024 / 192 / 32 (+4x nearest-neighbour), old (left) vs new (right)."""
from PIL import Image, ImageDraw, ImageFont
D = '/workspace/branding/starfall'; V = D + '/v2'
F = lambda n: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', n)
def load(p): return Image.open(p).convert('RGBA')
def nn(im, k): return im.resize((im.width * k, im.height * k), Image.NEAREST)
def on(im, col):
    b = Image.new('RGBA', im.size, col + (255,)); b.alpha_composite(im); return b
GAP, PAD = 40, 50
W = 2048 * 1 + 2 * PAD
BG = (30, 31, 38)
rows = []
# logo rows
def logo_row(label, p):
    lg = load(p); h = 470
    c = Image.new('RGBA', (2048, h), (12, 12, 24, 255)); c.alpha_composite(lg, (0, (h - lg.height) // 2)); return label, c
rows.append(('LOGO  -  before (v1)', logo_row('', D + '/starfall_logo_2048.png')[1]))
rows.append(('LOGO  -  after (v2)', logo_row('', V + '/starfall_logo_2048.png')[1]))
# icons 1024
o = load(D + '/starfall_icon_1024.png'); n = load(V + '/starfall_icon_1024.png')
c = Image.new('RGBA', (2048, 1024), BG + (255,)); c.alpha_composite(o, (0, 0)); c.alpha_composite(n, (1024, 0))
rows.append(('ICON 1024  -  before (left) | after (right)', c))
# 192 with 4x NN
def small_pair(size, ks):
    c = Image.new('RGBA', (2048, size * max(ks) + 20), BG + (255,))
    for side, base in ((0, D), (1, V)):
        im = load(f'{base}/starfall_icon_{size}.png'); x = side * 1024 + 8
        c.alpha_composite(im, (x, 0)); x += size + 24
        for k in ks:
            c.alpha_composite(nn(im, k), (x, 0)); x += size * k + 24
    return c
rows.append(('ICON 192  -  1x and 4x nearest-neighbour  -  before (left) | after (right)', small_pair(192, (4,))))
# 32: 1x on dark + light, 4x, 8x NN
def s32():
    ks = (4, 8); c = Image.new('RGBA', (2048, 32 * 8 + 20), BG + (255,))
    for side, base in ((0, D), (1, V)):
        im = load(f'{base}/starfall_icon_32.png'); x = side * 1024 + 8
        c.alpha_composite(on(im, (24, 25, 30)), (x, 0)); c.alpha_composite(on(im, (238, 238, 242)), (x, 48)); x += 32 + 24
        for k in ks:
            c.alpha_composite(nn(on(im, (44, 46, 54)), k), (x, 0)); x += 32 * k + 24
    return c
rows.append(('ICON 32  -  1x (dark / light backing), 4x and 8x nearest-neighbour  -  before (left) | after (right)', s32()))
fnt = F(30); H = PAD
for t, im in rows: H += 52 + im.height + GAP
sheet = Image.new('RGB', (W, H), BG); d = ImageDraw.Draw(sheet); y = PAD
for t, im in rows:
    d.text((PAD, y), t, font=fnt, fill=(235, 200, 120)); y += 52
    sheet.paste(im.convert('RGB'), (PAD, y)); y += im.height + GAP
sheet.save(V + '/compare_sheet.png', optimize=True); print(sheet.size)

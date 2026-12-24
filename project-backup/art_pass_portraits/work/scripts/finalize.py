# Compose -> encode (palette PNG via libimagequant + oxipng, or truecolor+oxipng) -> stage under assets/ui/; byte report.
import sys, os, io, json, glob
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np, imagequant, oxipng
from PIL import Image
import compose
OUT = '/workspace/art_pass_portraits'; REPO = '/workspace/rts-game'
NAMES = "05b_avian_gate 06_avian_wall 07b_reptilian_gate 08_reptilian_wall 09b_nordic_gate 10_nordic_wall 11b_mantis_gate 12_mantis_wall 13_avian_orb_glider 14_reptilian_shapeshifter 15_nordic_berserker 16_mantis_swarmling 17_mantis_hive_queen".split()
MODE = os.environ.get('MODE', 'pal')
def encode(im, path):
    if MODE == 'pal':
        q = imagequant.quantize_pil_image(im, dithering_level=1.0, max_colors=256, min_quality=80, max_quality=98)
        b = io.BytesIO(); q.save(b, 'PNG'); data = b.getvalue()
    else:
        b = io.BytesIO(); im.save(b, 'PNG'); data = b.getvalue()
    data = oxipng.optimize_from_memory(data, level=6, strip=oxipng.StripChunks.safe())
    os.makedirs(os.path.dirname(path), exist_ok=True); open(path, 'wb').write(data); return len(data)
rep = []
for n in NAMES:
    for kind, fn in (('portraits', compose.portrait), ('icons', compose.icon)):
        im = fn(n); dst = f'{OUT}/assets/ui/{kind}/{n}.png'; nb = encode(im, dst)
        src = f'{REPO}/assets/ui/{kind}/{n}.png'; ob = os.path.getsize(src) if os.path.exists(src) else 0
        chk = Image.open(dst); assert chk.size == ((256, 256) if kind == 'portraits' else (128, 128))
        rep.append(dict(file=f'assets/ui/{kind}/{n}.png', before=ob, after=nb, new=ob == 0, size=chk.size, mode=chk.mode))
json.dump(rep, open(f'{OUT}/work/bytes.json', 'w'), indent=1)
tb = sum(r['before'] for r in rep); ta = sum(r['after'] for r in rep); tr = sum(r['after'] for r in rep if not r['new'])
print(f'replaced files: before {tb} after {tr}; incl. new wave1 files: after {ta}  (mode {MODE})')

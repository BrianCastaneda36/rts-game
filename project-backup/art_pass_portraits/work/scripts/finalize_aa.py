# AA-turret additions: same compose + palette-PNG encode as finalize.py, only for the 4 anti-air turrets.
import sys, os, io, json
sys.path.insert(0, os.path.dirname(__file__))
import imagequant, oxipng
from PIL import Image
import compose
OUT = '/workspace/art_pass_portraits'; REPO = '/workspace/scratch_live'
NAMES = "18_avian_aa_turret 19_reptilian_aa_turret 20_nordic_aa_turret 21_mantis_aa_turret".split()
def encode(im, path):
    q = imagequant.quantize_pil_image(im, dithering_level=1.0, max_colors=256, min_quality=80, max_quality=98)
    b = io.BytesIO(); q.save(b, 'PNG'); data = oxipng.optimize_from_memory(b.getvalue(), level=6, strip=oxipng.StripChunks.safe())
    os.makedirs(os.path.dirname(path), exist_ok=True); open(path, 'wb').write(data); return len(data)
rep = []
for n in NAMES:
    for kind, fn in (('portraits', compose.portrait), ('icons', compose.icon)):
        dst = f'{OUT}/assets/ui/{kind}/{n}.png'; nb = encode(fn(n), dst)
        chk = Image.open(dst); assert chk.size == ((256, 256) if kind == 'portraits' else (128, 128))
        rep.append(dict(file=f'assets/ui/{kind}/{n}.png', after=nb, size=chk.size, mode=chk.mode))
json.dump(rep, open(f'{OUT}/work/bytes_aa.json', 'w'), indent=1); print(sum(r['after'] for r in rep), 'bytes', len(rep), 'files')
# contact sheet next to the existing turrets for a consistency check
sheet = Image.new('RGBA', (4*260, 2*260+4*132+10), (20, 20, 20, 255))
for i, n in enumerate(NAMES):
    sheet.alpha_composite(Image.open(f'{OUT}/assets/ui/portraits/{n}.png').convert('RGBA'), (i*260, 0))
    sheet.alpha_composite(Image.open(f'{OUT}/assets/ui/icons/{n}.png').convert('RGBA'), (i*260, 262))
ex = "05_avian_turret_v2 07_reptilian_turret_v2 09_nordic_turret_v2 11_mantis_turret_v2".split()
for i, n in enumerate(ex):
    sheet.alpha_composite(Image.open(f'{REPO}/assets/ui/portraits/{n}.png').convert('RGBA'), (i*260, 400))
    sheet.alpha_composite(Image.open(f'{REPO}/assets/ui/icons/{n}.png').convert('RGBA'), (i*260, 662))
sheet.convert('RGB').save(f'{OUT}/aa_turrets_contact.png')

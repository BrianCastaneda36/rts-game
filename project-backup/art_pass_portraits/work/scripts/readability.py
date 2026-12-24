# Before/after readability sheets per race at the shipped display sizes (1080p, --s=1): command-card icon ~47 px,
# multi-select 56 px, selection portrait 130 px; plus the disabled look (grayscale, 60% opacity, as hud.css .pbtn.dis).
import json, os
from PIL import Image, ImageDraw, ImageFont, ImageOps
FD = '/usr/share/fonts/truetype/sand-box/google/Rajdhani/'
F = lambda s, w='SemiBold': ImageFont.truetype(FD + f'Rajdhani-{w}.ttf', s)
PAL = json.load(open('/workspace/ui_kit/palette.json'))['races']
OLD = '/workspace/rts-game/assets/ui/'; NEW = '/workspace/art_pass_portraits/assets/ui/'
RACES = {'avian': ['05b_avian_gate', '06_avian_wall', '13_avian_orb_glider'], 'reptilian': ['07b_reptilian_gate', '08_reptilian_wall', '14_reptilian_shapeshifter'],
         'nordic': ['09b_nordic_gate', '10_nordic_wall', '15_nordic_berserker'], 'mantis': ['11b_mantis_gate', '12_mantis_wall', '16_mantis_swarmling', '17_mantis_hive_queen']}
SIZES = [('icon', 47, 'button 47px'), ('icon', 47, 'disabled'), ('portraits', 56, 'multi 56px'), ('portraits', 130, 'portrait 130px')]
def load(root, kind, n, px, dis=False):
    p = f'{root}{"icons" if kind == "icon" else "portraits"}/{n}.png'
    if not os.path.exists(p): return None
    im = Image.open(p).convert('RGBA').resize((px, px), Image.LANCZOS)
    if dis:
        g = ImageOps.grayscale(im.convert('RGB')).convert('RGBA'); g.putalpha(im.split()[3].point(lambda v: int(v*.6))); im = g
    return im
for race, names in RACES.items():
    panel = tuple(int(PAL[race]['glass'][0][i:i+2], 16) for i in (1, 3, 5)); acc = PAL[race]['accent']
    colw = [70, 70, 76, 150]; half = sum(colw) + 20; W = 200 + 2*half + 20; rowh = 160
    img = Image.new('RGB', (W, 70 + rowh*len(names)), panel); d = ImageDraw.Draw(img)
    d.text((16, 10), f'{PAL[race]["name"]}: before / after at in-game size (1080p)', fill=acc, font=F(24, 'Bold'))
    for k, lab in enumerate(('BEFORE (shipped)', 'AFTER (art pass)')): d.text((200 + k*half, 42), lab, fill=(233, 242, 248), font=F(17, 'Bold'))
    for r, n in enumerate(names):
        y = 70 + r*rowh; d.text((16, y + 50), n, fill=(233, 242, 248), font=F(15, 'Bold'))
        for k, root in enumerate((OLD, NEW)):
            x = 200 + k*half
            for (kind, px, lab), cw in zip(SIZES, colw):
                im = load(root, kind, n, px, lab == 'disabled')
                if im is None:
                    d.rectangle((x, y, x+px-1, y+px-1), fill=(20, 14, 14), outline=(255, 77, 94)); d.text((x+px//2, y+px//2), '?', fill=(255, 77, 94), font=F(min(40, px//2), 'Bold'), anchor='mm')
                else: img.paste(im, (x, y), im)
                d.text((x, y+px+3 if px > 60 else y+62), lab, fill=(159, 176, 191), font=F(12)); x += cw
            if root == OLD and not os.path.exists(f'{OLD}icons/{n}.png'): d.text((200 + k*half, y+142), 'no static art: runtime WebGL 160px, own team only', fill=(255, 160, 160), font=F(12))
    img.save(f'/workspace/art_pass_portraits/readability_{race}.png'); print('wrote', race, img.size)

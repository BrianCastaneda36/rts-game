# Audit contact sheet: what the sidebar/command card actually shows per race, with flags.
from PIL import Image, ImageDraw, ImageFont
FD = '/usr/share/fonts/truetype/sand-box/google/Rajdhani/'
F = lambda s, w='SemiBold': ImageFont.truetype(FD + f'Rajdhani-{w}.ttf', s)
R = '/workspace/rts-game/assets/ui/'
RACES = [('avian', 'Blue Avians', '#2FB8FF', '05_avian_turret_v2', '05b_avian_gate', '06_avian_wall', ['orb']),
         ('reptilian', 'Reptilians', '#C6FF00', '07_reptilian_turret_v2', '07b_reptilian_gate', '08_reptilian_wall', ['shifter']),
         ('nordic', 'Nordics', '#E8E2D8', '09_nordic_turret_v2', '09b_nordic_gate', '10_nordic_wall', ['berserker']),
         ('mantis', 'Mantis', '#FF8A2A', '11_mantis_turret_v2', '11b_mantis_gate', '12_mantis_wall', ['swarmling', 'queen'])]
FLAG = {'05b_avian_gate': ('REDO', 'no accent rim, small subject, framing'), '06_avian_wall': ('PALE', 'shield blown out, 47% px >0.85 L, cropped'),
        '07b_reptilian_gate': ('PALE', 'rock/scales export white'), '08_reptilian_wall': ('PALE', 'rock/scales white, 18% clipped'),
        '09b_nordic_gate': ('PALE', 'grey silver, flat, posts cut'), '10_nordic_wall': ('PALE', 'silver hot, cropped both ends'),
        '11b_mantis_gate': ('PALE', 'chitin exports white'), '12_mantis_wall': ('PALE', 'chitin white, 21% clipped')}
COL = {'OK': (99, 227, 138), 'PALE': (255, 207, 63), 'REDO': (255, 207, 63), 'MISSING': (255, 77, 94), 'RUNTIME': (127, 199, 255)}
T = 112; W = 1560
H = 70 + 4*(T*2+74) + 360
img = Image.new('RGB', (W, H), (10, 12, 16)); d = ImageDraw.Draw(img)
d.text((24, 16), 'Starfall sidebar / command-card art audit  (rts-game @ 9d5d4dd, read-only)', fill=(233, 242, 248), font=F(30, 'Bold'))
d.text((24, 50), 'top: command-card icon (assets/ui/icons, 128px, shown ~47 css px)   bottom: selection portrait (assets/ui/portraits, 256px, shown 130 css px)   tags: OK / PALE / REDO / MISSING (no static art; runtime WebGL 160px data-URL)', fill=(159, 176, 191), font=F(16))
def tile(x, y, path, size, tag, note, label):
    if path:
        im = Image.open(path).convert('RGBA').resize((size, size), Image.LANCZOS); bg = Image.new('RGBA', im.size, (29, 19, 11, 255)); bg.alpha_composite(im); img.paste(bg.convert('RGB'), (x, y))
    else:
        d.rectangle((x, y, x+size-1, y+size-1), fill=(26, 20, 20), outline=COL['MISSING']); d.text((x+size//2, y+size//2-10), '?', fill=COL['MISSING'], font=F(40, 'Bold'), anchor='mm')
        d.text((x+size//2, y+size//2+24), 'runtime 160px', fill=(200, 160, 160), font=F(13), anchor='mm')
    d.rectangle((x, y+size-18, x+size-1, y+size-1), fill=(0, 0, 0)); d.text((x+4, y+size-17), tag, fill=COL[tag], font=F(15, 'Bold'))
    if label: d.text((x, y-16), label, fill=(233, 242, 248), font=F(14, 'Bold'))
y = 100
for kit, name, acc, tur, gate, wall, units in RACES:
    d.text((24, y-4), name, fill=acc, font=F(24, 'Bold')); y += 30; x = 30
    for f in (tur, gate, wall):
        tag, note = FLAG.get(f, ('OK', 'v2 render, ok'))
        tile(x, y, R + 'icons/' + f + '.png', T, tag, note, f[:18]); tile(x, y+T+6, R + 'portraits/' + f + '.png', T, tag, note, None)
        import textwrap; d.multiline_text((x, y+2*T+8), '\n'.join(textwrap.wrap(note, 19)[:2]), fill=(159, 176, 191), font=F(13), spacing=0); x += T+14
    for u in units:
        tile(x, y, None, T, 'MISSING', '', u); tile(x, y+T+6, None, T, 'MISSING', '', None)
        d.text((x, y+2*T+10), 'no static art', fill=(159, 176, 191), font=F(13)); x += T+14
    d.text((x+6, y+10), 'Also runtime-only (team-colour wash, not race accent):\npower, refinery, barracks, factory, vault, rifle,\nrocket, tank, harvester (procedural meshes, no GLB)\naaturret (GLBs 18-21 exist; next-pass candidate)', fill=(127, 199, 255), font=F(14))
    y += 2*T+44
# shared + evidence
d.text((24, y), 'Shared (all races): landmarks/wonder (neutral grey plate by design, tinted per race in 3D) - OK, not replaced.   Unreferenced by code: 01_avian_orbship_v2, 02_reptilian_hive_v2, 03_nordic_longship_v2, 04_mantis_queen_v2 (icons+portraits, 357 KB).', fill=(159, 176, 191), font=F(15)); y += 26
x = 30
for f in ['L1_planetfall_drop_beacon', 'L2_colony_dome_hub', 'L3_interstellar_orbital_spire', 'L4_galactic_dominion_wonder_citadel']:
    tile(x, y+18, R + 'icons/' + f + '.png', 96, 'OK', '', f[:16]); x += 110
for f in ['01_avian_orbship_v2', '02_reptilian_hive_v2', '03_nordic_longship_v2', '04_mantis_queen_v2']:
    tile(x, y+18, R + 'icons/' + f + '.png', 96, 'OK', '', 'unused ' + f[:10]); x += 110
ev = Image.open('/workspace/qa/protan/mantis_sidebar_after_crop.png').convert('RGB'); ev = ev.resize((int(ev.width*280/ev.height), 280))
if x + ev.width < W: img.paste(ev, (W-ev.width-20, y+20)); d.multiline_text((W-ev.width-20, y-14), 'in-game (Mantis): blank = runtime portrait\nnot drawn yet; Chitin Wall/Gate pale', fill=(255, 207, 63), font=F(13))
img.save('/workspace/art_pass_portraits/audit_contact_sheet.png'); print(img.size)

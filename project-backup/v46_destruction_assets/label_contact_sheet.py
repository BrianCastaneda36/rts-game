from PIL import Image, ImageDraw, ImageFont
import os

p = "/workspace/v46_destruction_assets/destruction_contact_sheet.png"
img = Image.open(p).convert("RGBA")
draw = ImageDraw.Draw(img)
w, h = img.size

def get_font(sz):
    for fp in [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    ]:
        if os.path.exists(fp):
            return ImageFont.truetype(fp, sz)
    return ImageFont.load_default()

f_title = get_font(30)
f_sub = get_font(18)
f_lbl = get_font(20)
f_sm = get_font(15)

# Top translucent header bar
overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
od = ImageDraw.Draw(overlay)
od.rectangle([(0, 0), (w, 86)], fill=(8, 12, 20, 210))
od.rectangle([(0, h - 68), (w, h)], fill=(8, 12, 20, 205))
img = Image.alpha_composite(img, overlay)
draw = ImageDraw.Draw(img)

draw.text((36, 16), "STARFALL v46 — RAPIER3D PHYSICS DESTRUCTION ASSET PACK", fill=(235, 245, 255, 255), font=f_title)
draw.text((36, 54), "Top Row: Exploded Watertight Voronoi Chunks (CoM-Centered, Charred Interiors)   |   Bottom Row: Scorched Ruin Foundations   |   Right: Demolition C4 Prop (c4_led)", fill=(140, 195, 235, 255), font=f_sub)

# Column labels along bottom bar
cols = [
    (220,  "POWER PLANT", "15 chunks (119 KB) | crystal"),
    (590,  "BARRACKS",    "14 chunks (90 KB) | stone"),
    (975,  "REFINERY",    "15 chunks (120 KB) | metal"),
    (1345, "VAULT",       "14 chunks (101 KB) | metal"),
    (1700, "C4 CHARGE",   "c4_led node (30 KB)"),
]
for cx, title, sub in cols:
    tb = draw.textbbox((0, 0), title, font=f_lbl)
    sb = draw.textbbox((0, 0), sub, font=f_sm)
    draw.text((cx - (tb[2] - tb[0]) // 2, h - 58), title, fill=(245, 250, 255, 255), font=f_lbl)
    draw.text((cx - (sb[2] - sb[0]) // 2, h - 30), sub, fill=(145, 200, 235, 255), font=f_sm)

img.convert("RGB").save(p)
print("LABELED_OK", w, h)

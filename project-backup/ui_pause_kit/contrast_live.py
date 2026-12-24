# Contrast re-run for starfall_overlay.css v3 on the live build.
# Uses the COMPUTED colours read from the real menu/match by live_test.py (live_shots/live_<race>.json), plus token pairs from the stylesheet.
import json, os, sys, re
import numpy as np
OUT = '/workspace/ui_pause_kit'
def parse(c):
    m = re.match(r'rgba?\(([^)]+)\)', c); v = [float(x) for x in re.split(r'[,\s/]+', m.group(1).strip()) if x]
    return np.array(v[:3]) / 255, (v[3] if len(v) > 3 else 1.0)
def lin(c): return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
PROT = np.array([[.152286, 1.052583, -.204868], [.114503, .786281, .099216], [-.003882, -.048116, 1.051998]])  # Machado 2009 protanopia, severity 1
DEUT = np.array([[.367322, .860646, -.227968], [.280085, .672501, .047413], [-.011820, .042940, .968881]])  # Machado 2009 deuteranopia, severity 1
def L(c, M=None):
    l = lin(c)
    if M is not None: l = np.clip(M @ l, 0, 1)
    return .2126 * l[0] + .7152 * l[1] + .0722 * l[2]
def cr(fg, bg, M=None):
    a, b = L(fg, M), L(bg, M); hi, lo = max(a, b), min(a, b); return (hi + .05) / (lo + .05)
def hexrgb(h): h = h.lstrip('#'); return np.array([int(h[i:i+2], 16) / 255 for i in (0, 2, 4)])
rows = []
def add(race, name, fg, bg, need, src):
    f, fa = parse(fg) if fg.startswith('rgb') else (hexrgb(fg), 1); b, ba = parse(bg) if bg.startswith('rgb') else (hexrgb(bg), 1)
    if ba < 1: b = b * ba + np.ones(3) * (1 - ba)   # translucent plate over white = worst case
    n, p, d = cr(f, b), cr(f, b, PROT), cr(f, b, DEUT)
    need_p = 6.2 if need == 7.5 else need
    rows.append(dict(race=race, pair=name, fg=fg, bg=bg, normal=round(n, 2), protan=round(p, 2), deutan=round(d, 2), need=f'{need}/{need_p}', ok=bool(n >= need and min(p, d) >= need_p), src=src, alpha=ba))
for race in ['avian', 'reptilian', 'nordic', 'mantis']:
    f = f'{OUT}/live_shots/live_{race}.json'
    if not os.path.exists(f): continue
    R = json.load(open(f)); m = R.get('menu_colours', {})
    if 'picker_sel' in m:
        add(race, 'picker SELECTED text on accent (menu)', *m['picker_sel'], 7.5, 'computed')
        add(race, 'picker unselected text (menu)', *m['picker_unsel'], 7.5, 'computed')
        add(race, 'picker label on track (menu)', *m['picker_label'], 7.5, 'computed')
        add(race, 'picker hint on track (menu)', *m['picker_hint'], 7.5, 'computed')
    for key, lab in (('colours_error', 'toast ERROR text'), ('colours_info', 'toast info text')):
        c = R.get(key)
        if c: add(race, f'{lab} (match)', c['toast'][0], c['toast'][1], 7.5, 'computed'); add(race, f'{lab}: border/icon (graphic)', c['toast'][2], c['toast'][1], 3.0, 'computed')
# token-level worst cases (plates at .95 over pure white) and disabled text
TOK = {'avian': dict(acc='#2fb8ff', ink='#04121c', plate='#0e1b29', hi='#17293b'), 'reptilian': dict(acc='#c6ff00', ink='#0a1002', plate='#121a0b', hi='#1d2a11'),
       'nordic': dict(acc='#e8e2d8', ink='#121316', plate='#202226', hi='#2e3136'), 'mantis': dict(acc='#ff8a2a', ink='#1d130b', plate='#1d130b', hi='#2d1d10')}
for race, t in TOK.items():
    over = lambda fg, a: '#%02x%02x%02x' % tuple(int(round((hexrgb(fg) * a + (1 - a))[i] * 255)) for i in range(3))
    add(race, 'WORST: picker option text, hi plate .95 over white', '#e9f2f8', over(t['hi'], .95), 7.5, 'token')
    add(race, 'WORST: picker label/hint, plate .95 over white', '#aebdcb', over(t['plate'], .95), 7.5, 'token')
    add(race, 'WORST: toast error text, error plate .95 over white', '#ffe8ea', over('#1f0b10', .95), 7.5, 'token')
    add(race, 'picker disabled text on plate', '#aebdcb', t['plate'], 4.5, 'token')
fails = [r for r in rows if not r['ok']]
md = ['# Contrast report: starfall_overlay.css v3 (live build v38)', '', 'WCAG 2.x ratios. "Protan"/"deutan" = Machado 2009 simulation (severity 1.0, linear RGB) on both colours. Target: enabled text >= 7.5 normal and >= 6.2 under both red-colourblind simulations; disabled text >= 4.5; graphics >= 3.', '',
      '| race | pair | fg | bg | normal | protan | deutan | need | pass | source |', '|---|---|---|---|---|---|---|---|---|---|']
for r in rows: md.append(f"| {r['race']} | {r['pair']} | {r['fg']} | {r['bg']} | {r['normal']} | {r['protan']} | {r['deutan']} | {r['need']} | {'yes' if r['ok'] else '**NO**'} | {r['src']} |")
md += ['', '## Minimum text ratio per race (enabled text only)', '', '| race | normal | protan | deutan |', '|---|---|---|---|']
for race in TOK:
    t = [r for r in rows if r['race'] == race and r['need'] == '7.5/6.2']
    if t: md.append(f"| {race} | {min(x['normal'] for x in t)} | {min(x['protan'] for x in t)} | {min(x['deutan'] for x in t)} |")
md.append(f'\nFailing rows: {len(fails)}')
open(f'{OUT}/CONTRAST_REPORT_live.md', 'w').write('\n'.join(md)); json.dump(rows, open(f'{OUT}/contrast_live.json', 'w'), indent=1)
print('\n'.join(md))

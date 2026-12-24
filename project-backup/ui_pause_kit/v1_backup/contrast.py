import json,re,numpy as np
RACES={'avian':dict(acc='#2fb8ff',ink='#04121c',plate='#0e1b29',hi='#17293b'),
'reptilian':dict(acc='#c6ff00',ink='#0a1002',plate='#121a0b',hi='#1d2a11'),
'nordic':dict(acc='#e8e2d8',ink='#121316',plate='#202226',hi='#2e3136'),
'mantis':dict(acc='#ff8a2a',ink='#1d130b',plate='#1d130b',hi='#2d1d10')}
INK='#e9f2f8';DIM='#aebdcb';DANGER='#ff4d5e';ERRPLATE='#1f0b10';ERRINK='#ffe8ea';FOCUS='#ffffff'
def rgb(h):h=h.lstrip('#');return np.array([int(h[i:i+2],16)/255 for i in(0,2,4)])
def lin(c):return np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
PROT=np.array([[.152286,1.052583,-.204868],[.114503,.786281,.099216],[-.003882,-.048116,1.051998]]) # Machado 2009 protanopia severity 1
def L(c,sim=False):
    l=lin(c)
    if sim: l=np.clip(PROT@l,0,1)
    return .2126*l[0]+.7152*l[1]+.0722*l[2]
def cr(a,b,sim=False):
    la,lb=L(rgb(a),sim),L(rgb(b),sim);hi,lo=max(la,lb),min(la,lb);return (hi+.05)/(lo+.05)
def over(fg,bg,a):return '#%02x%02x%02x'%tuple(int(round((rgb(fg)*a+rgb(bg)*(1-a))[i]*255)) for i in range(3))
rows=[];summary={}
for r,t in RACES.items():
    pairs=[('picker option (default) text',INK,t['hi'],7.5),
    ('picker option hover text',INK,t['hi'],7.5),
    ('picker option SELECTED text on accent fill',t['ink'],t['acc'],7.5),
    ('picker option disabled text',DIM,t['plate'],4.5),
    ('picker label (dim) on plate',DIM,t['plate'],7.5),
    ('picker hint (dim) on plate',DIM,t['plate'],7.5),
    ('toast info text on plate',INK,t['plate'],7.5),
    ('toast info bold accent word on plate',t['acc'],t['plate'],7.5),
    ('toast error text on error plate',ERRINK,ERRPLATE,7.5),
    ('toast error bold word on error plate','#ff9ea8',ERRPLATE,7.5),
    ('toast error icon (graphic) vs plate',DANGER,ERRPLATE,3.0),
    ('toast info icon (graphic) vs plate',t['acc'],t['plate'],3.0),
    ('focus ring vs plate (graphic)',FOCUS,t['plate'],3.0),
    ('focus ring vs selected accent fill (graphic)',FOCUS,t['acc'],1.0),
    # worst case if a container renders these plates at .95 alpha over a pure-white pixel
    ('WORST: option text, hi plate .95 over white',INK,over(t['hi'],'#ffffff',.95),7.5),
    ('WORST: dim label, plate .95 over white',DIM,over(t['plate'],'#ffffff',.95),4.5),
    ('WORST: toast info text, plate .95 over white',INK,over(t['plate'],'#ffffff',.95),4.5),
    ('WORST: toast error text, plate .95 over white',ERRINK,over(ERRPLATE,'#ffffff',.95),4.5)]
    for n,f,b,need in pairs:
        n1,n2=cr(f,b),cr(f,b,True)
        rows.append((r,n,f,b,round(n1,2),round(n2,2),need))
    summary[r]=dict(text_min_normal=min(x[4] for x in rows if x[0]==r and x[6]>=4.5 and not x[1].startswith('WORST')),
                    text_min_protan=min(x[5] for x in rows if x[0]==r and x[6]>=4.5 and not x[1].startswith('WORST')))
md=['# Contrast report: starfall_overlay.css','','Ratios are WCAG 2.x relative-luminance contrast. "Protan" = Machado 2009 protanopia (severity 1.0, linear RGB) applied to both colours, then the same formula.',
'Target for enabled text is 7.5:1 normal and 6.2:1 protan; at least 4.5:1 for disabled text and against the brightest pixel behind a .95-alpha plate (the "WORST" rows); 3:1 for graphics/focus rings.','',
'| race | pair | fg | bg | normal | protan | need | pass |','|---|---|---|---|---|---|---|---|']
fails=0
for r,n,f,b,a,p,need in rows:
    need_p=6.2 if need==7.5 else need
    ok=a>=need and p>=need_p; fails+=not ok
    md.append(f'| {r} | {n} | {f} | {b} | {a} | {p} | {need}/{need_p} | {"yes" if ok else "**NO**"} |')
md+=['','## Minimum ratio per race (all text rows, excluding graphics and WORST rows)','','| race | min normal | min protan |','|---|---|---|']
for r,s in summary.items(): md.append(f'| {r} | {s["text_min_normal"]} | {s["text_min_protan"]} |')
md.append(f'\nFailing rows: {fails}')
open('CONTRAST_REPORT.md','w').write('\n'.join(md)); json.dump(dict(rows=rows,summary=summary),open('contrast.json','w'),indent=1)
print('\n'.join(md))

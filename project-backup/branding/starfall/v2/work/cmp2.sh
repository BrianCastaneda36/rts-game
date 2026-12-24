#!/bin/bash
# cmp2.sh out a b  (names already rendered, raw)
out=$1; shift
for n in "$@"; do python3 ../starfall_post.py $n.png ${n}_p.png --nocrop >/dev/null; python3 dark.py ${n}_p.png ${n}_d.png; done
python3 - "$out" "$@" <<'P'
import sys
from PIL import Image
out=sys.argv[1]; ns=sys.argv[2:]
ims=[Image.open(n+'_d.png') for n in ns]; w,h=ims[0].size
c=Image.new('RGB',(w-300,(h-100)*len(ims)))
for i,im in enumerate(ims): c.paste(im.crop((300,100,w,h)),(0,i*(h-100)))
c.save(out)
P

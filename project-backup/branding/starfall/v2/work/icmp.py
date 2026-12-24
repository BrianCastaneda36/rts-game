import sys, subprocess
from PIL import Image
ns=sys.argv[2:]; out=sys.argv[1]; sz=int(512)
c=Image.new('RGB',(sz*len(ns),sz),(40,40,48))
for i,n in enumerate(ns):
    subprocess.run(['python3','../starfall_post.py',n+'.png',n+'_p.png','--plate','--bloom','0.5'],capture_output=True)
    im=Image.open(n+'_p.png').resize((sz,sz),Image.LANCZOS); c.paste(im,(i*sz,0),im)
c.save(out)

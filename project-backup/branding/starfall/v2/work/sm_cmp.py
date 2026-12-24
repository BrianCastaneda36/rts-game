import sys, subprocess
from PIL import Image
out=sys.argv[1]; ns=sys.argv[2:]
c=Image.new('RGB',(512*len(ns),512+32*8+8),(40,40,48)); x=0
for i,n in enumerate(ns):
    subprocess.run(['python3','../starfall_post.py',n+'.png',n+'_p.png','--plate','--bloom','0.4'],capture_output=True)
    im=Image.open(n+'_p.png'); a=im.resize((512,512),Image.LANCZOS); c.paste(a,(i*512,0),a)
    s=im.resize((32,32),Image.LANCZOS).resize((256,256),Image.NEAREST); c.paste(s,(i*512,520),s)
    s=im.resize((32,32),Image.LANCZOS); c.paste(s,(i*512+300,520),s)
c.save(out)

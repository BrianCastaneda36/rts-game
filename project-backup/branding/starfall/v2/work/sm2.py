import sys, subprocess
from PIL import Image, ImageFilter
ns=sys.argv[2:]; c=Image.new('RGB',(300*len(ns),270),(40,40,48))
for i,n in enumerate(ns):
    subprocess.run(['python3','../starfall_post.py',n+'.png',n+'_p.png','--plate','--rimw','2.6','--bloom','0.4','--glow2','--gold_sat','0.9','--shoulder','0.15','--plate_lift','8'],capture_output=True)
    im=Image.open(n+'_p.png'); s=im.resize((128,128),Image.LANCZOS).resize((32,32),Image.LANCZOS).filter(ImageFilter.UnsharpMask(0.5,70,1))
    big=s.resize((256,256),Image.NEAREST); c.paste(big,(i*300,0),big); c.paste(s,(i*300+100,262-0) if False else (i*300+110,0+0),s) if False else None
c.save(sys.argv[1])

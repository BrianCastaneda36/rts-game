import sys
from PIL import Image
im=Image.open(sys.argv[1]); im=im.convert('RGBA') if im.mode!='RGBA' else im
if im.mode=='I;16' or im.mode.startswith('I'): pass
bg=Image.new('RGBA',im.size,(10,12,20,255)); bg.alpha_composite(im); bg.convert('RGB').save(sys.argv[2])

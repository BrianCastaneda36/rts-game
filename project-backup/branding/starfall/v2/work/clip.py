import sys, numpy as np
from PIL import Image
for f in sys.argv[1:]:
    im=np.asarray(Image.open(f).convert('RGBA')).astype(float); h,w=im.shape[:2]
    reg=im[int(h*.24):int(h*.46), int(w*.22):int(w*.78)]
    m=reg[...,3]>200; rgb=reg[...,:3][m]
    lum=rgb@[.2126,.7152,.0722]
    print(f, 'S-top: clipped(min>=245)=%.1f%%  near(lum>235)=%.1f%%  p50=%.0f p95=%.0f p99=%.0f  std=%.1f'%(100*(rgb.min(1)>=245).mean(),100*(lum>235).mean(),*np.percentile(lum,[50,95,99]),lum.std()))

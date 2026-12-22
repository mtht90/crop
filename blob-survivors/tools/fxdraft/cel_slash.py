# DRAFT: brush-like anime slash from Big/Circular.png of the CC0 Slash Effect Collection
# (https://opengameart.org/content/slash-effect-collection), put in FX_RAW. Run after cel_sheets.py.
import os
import numpy as np
from PIL import Image,ImageFilter
R='public/assets/fxdraft/';S=256;Q=512
src=Image.open(os.environ['FX_RAW']+'/Circular.png').convert('RGBA')
L=np.asarray(src.convert('RGBA')).astype(np.float32)/255;g=(L[...,:3].mean(-1)*L[...,3]);g=Image.fromarray((g/g.max()*255).astype('uint8')).resize((int(Q*.94),int(Q*.94)),Image.BICUBIC)
B=Image.new('L',(Q,Q));B.paste(g,(int(Q*.03),int(Q*.03)));B=np.asarray(B)/255.   # thickest at right, open on the left
yy,xx=np.mgrid[0:Q,0:Q];th=np.arctan2(yy-Q/2,xx-Q/2);rad=np.hypot(yy-Q/2,xx-Q/2)/(Q/2)
rng=np.random.default_rng(7);st=np.interp(rad*90,np.arange(140),np.convolve(rng.random(140),[.25,.5,.25],'same'))   # concentric brush streaks
rim=np.clip((rad-.80)/.12,0,1)  # keep the outer edge solid
def sheet(style,heavy):
  ol,sh={'A':(5,.62),'B':(13,.7),'C':(0,.86)}[style];o=Image.new('RGBA',(8*S,8*S));N=36
  for f in range(N):
    t=f/(N-1);head=-2.5+5.0*min(1,t/.28)**.7;tail=-2.6+5.2*max(0,(t-.22)/.78)**1.3
    # taper towards head and tail so both ends stay pointed
    env=np.clip((head-th)/.5,0,1)**.6*np.clip((th-tail)/(1.5+t),0,1)**.8
    er=.18+.45*max(0,(t-.35)/.65)
    v=B*(.55+.45*env)*(env>0)*(1-(1-rim)*(.20+.5*t)*(st>.55)) ;v=v*env**.35
    v=np.asarray(Image.fromarray((v.clip(0,1)*255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.6)))/255.
    m0,m1,m2=v>er,v>er+.13,v>er+(.30 if heavy else .24)
    if style=='C':m1,m2=v>er+.08,v>er+.27
    e=np.asarray(Image.fromarray((m0*255).astype('uint8')).filter(ImageFilter.MaxFilter(ol)))>0 if ol else m0
    r=np.where(m1,1,np.where(m0 if ol else True,sh,0));c=np.stack([r,m2*1.,r*0,e*1.],-1)
    o.paste(Image.fromarray((c*255).astype('uint8'),'RGBA').resize((S,S),Image.LANCZOS),(f%8*S,f//8*S))
  return o
for s in 'ABC':
  for k,h in(('v_arc',0),('v_heavy',1)):sheet(s,h).save(R+f'{s}/{k}.webp',quality=90,method=2,exact=True)

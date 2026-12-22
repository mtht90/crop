# DRAFT: cel-shaded copies of every flipbook -> public/assets/fxdraft (git-ignored). Run from blob-survivors/.
# FX_RAW = folder with vinish.dev 2048px sheets (CC BY 4.0, https://vinish.dev/free-vfx), saved as <name>.png:
#   explosion_big toon_impact_burst hit_star_flash toon_sparkle_pop brawl_cloud_loop toon_speed_puffs
# View with ?fx=A (cel) / B (manga) / C (glow).
import numpy as np,os,shutil
from PIL import Image,ImageFilter
from concurrent.futures import ProcessPoolExecutor as E
R='public/assets/';T=os.environ['FX_RAW']+'/'
G={'Explosion02HD':(5,5),'Explosion01-light-nofire':(5,5),'SmallFlame01':(16,4),'DiscSmoke01':(16,4),'Flame02':(16,4),'ElectricRing':(6,5),'SmallFlame01g':(16,4),'slashC':(6,5)}
for k in 'FireBall01 Cloud02 WispySmoke02 impact04 impact07 impact08 FireBall01g v_slash_hit v_crit v_energy v_magic v_ring v_arc v_heavy v_xcross v_missile v_arrow v_zap v_strike'.split():G[k]=(8,8)
#      tones            outline shade
EXTRA={'Explosion02HD':'explosion_big'}
ST={'A':((.11,.30,.62),5,.62),'B':((.10,.28,.55),13,.70),'C':((.13,.26,.52),0,.86)}
def go(k):
  c,r=G[k];im=Image.open(R+f'fx/{k}.webp').convert('RGBA');A=np.asarray(im).astype(np.float32)/255;I=A[...,3]*(A[...,:3].max(-1)+A[...,:3].min(-1))/2
  if 'Smoke' in k or 'Cloud' in k or 'nofire' in k:I=A[...,3]*(.35+.65*A[...,:3].mean(-1))
  v=(I/np.percentile(I[I>.03],99.5)).clip(0,1);S=256;W,H=im.width//c,im.height//r;K=1.5;Q=int(S*K)
  out={s:Image.new('RGBA',(c*S,r*S)) for s in ST}
  if k in EXTRA:
    c0=Image.open(T+EXTRA[k]+'.png').convert('RGBA');w=c0.width//8;n=c*r;im=Image.new('RGBA',(c*w,r*w))
    for f in range(n):
      g=min(63,int(f*50/n)+2);im.paste(c0.crop((g%8*w,g//8*w,g%8*w+w,g//8*w+w)),(f%c*w,f//c*w))
    A=np.asarray(im).astype(np.float32)/255;I=A[...,3]*(A[...,:3].max(-1)*.6+A[...,:3].min(-1)*.4);v=(I/np.percentile(I[I>.03],99.5)).clip(0,1);W=H=w
  th=2.4 if k in('v_strike','v_zap') else 2.6 if k in('v_ring','v_energy','v_magic','v_crit','ElectricRing') else 1.8 if k in ('impact04','impact07','impact08','slashC') else 1
  yy,xx=np.mgrid[0:H,0:W];fall=np.clip((.5-np.hypot(yy/H-.5,xx/W-.5))/.14,0,1) if any(x in k for x in('Smoke','Cloud')) else 1
  sm=5 if any(x in k for x in('Smoke','Cloud','nofire')) else 1.9
  for f in range(c*r):
    x,y=f%c,f//c;q=v[y*H:y*H+H,x*W:x*W+W]*fall
    a=np.asarray(Image.fromarray((q*255).astype('uint8')).resize((Q,Q),Image.BICUBIC).filter(ImageFilter.GaussianBlur(sm)))/255.
    for s,(t,ol,sh) in ST.items():
      m0,m1,m2=a>t[0]*th,a>t[1]*th,a>(.74 if k in EXTRA else min(.8,t[2]*(1 if th==1 else 1.15)));e=np.asarray(Image.fromarray((m0*255).astype('uint8')).filter(ImageFilter.MaxFilter(ol)))>0 if ol else m0
      rr=np.where(m1,1,np.where(m0 if ol else True,sh,0.));cc=np.stack([rr,m2*1.,rr*0,e*1.],-1)
      out[s].paste(Image.fromarray((cc*255).astype('uint8'),'RGBA').resize((S,S),Image.LANCZOS),(x*S,y*S))
  for s in ST:os.makedirs(R+f'fxdraft/{s}',exist_ok=True);out[s].save(R+f'fxdraft/{s}/{k}.webp',quality=88,method=2,exact=True)
if __name__=='__main__':
  with E(4) as x:list(x.map(go,[k for k in G if k not in('v_arc','v_heavy')]))
  for n in ('toon_impact_burst','hit_star_flash','toon_sparkle_pop','brawl_cloud_loop','toon_speed_puffs'):Image.open(T+n+'.png').convert('RGBA').save(R+f'fxdraft/{n}.webp',quality=88,method=2)

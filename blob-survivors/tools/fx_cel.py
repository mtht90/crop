# Anime ("cel") effect sheets. Run from blob-survivors/:  python3 tools/fx_cel.py && python3 tools/fx_slash.py
# tools/fx_src/*.webp (source flipbooks) -> public/assets/fx/
#   cel/  tone maps for the default glow style: R = shade, G = white core, A = hard edge (see CEL in src/fx/fx.ts)
#   line/ the same with an outline, only for the effects used by the outlined skills (Orbit Sword, Spin Slash)
#   soft/ half-size copies of the originals, drawn as a faint additive glow under cel/
# Sources: Unity VFX sequences (CC0), Slash Effect Collection (CC0), vinish.dev (CC BY 4.0; explosion_big = "Big Explosion").
import numpy as np,os,shutil
from PIL import Image,ImageFilter
from concurrent.futures import ProcessPoolExecutor as E
O='public/assets/fx/';R='tools/fx_src/';LINE=('slashC','v_slash_hit','impact08','v_crit')
G={'Explosion02HD':(5,5),'SmallFlame01':(16,4),'Flame02':(16,4),'ElectricRing':(6,5),'slashC':(6,5)}
for k in 'FireBall01 impact04 impact07 impact08 FireBall01g v_slash_hit v_crit v_energy v_magic v_ring v_arc v_heavy v_missile v_arrow v_zap v_strike'.split():G[k]=(8,8)
#      tones            outline shade
EXTRA={'Explosion02HD':'explosion_big'}
ST={'line':((.11,.30,.62),5,.62),'cel':((.13,.26,.52),0,.86)}
def go(k):
  c,r=G[k];im=Image.open(R+f'{k}.webp').convert('RGBA');A=np.asarray(im).astype(np.float32)/255;I=A[...,3]*(A[...,:3].max(-1)+A[...,:3].min(-1))/2
  os.makedirs(O+'soft',exist_ok=True);im.resize((im.width//2,im.height//2),Image.LANCZOS).save(O+f'soft/{k}.webp',quality=82,method=4)
  v=(I/np.percentile(I[I>.03],99.5)).clip(0,1);S=256;W,H=im.width//c,im.height//r;K=1.5;Q=int(S*K)
  out={s:Image.new('RGBA',(c*S,r*S)) for s in ST}
  if k in EXTRA:
    c0=Image.open(R+EXTRA[k]+'.webp').convert('RGBA');w=c0.width//8;n=c*r;im=Image.new('RGBA',(c*w,r*w))
    for f in range(n):
      g=min(63,int(f*50/n)+2);im.paste(c0.crop((g%8*w,g//8*w,g%8*w+w,g//8*w+w)),(f%c*w,f//c*w))
    A=np.asarray(im).astype(np.float32)/255;I=A[...,3]*(A[...,:3].max(-1)*.6+A[...,:3].min(-1)*.4);v=(I/np.percentile(I[I>.03],99.5)).clip(0,1);W=H=w
  th=2.4 if k in('v_strike','v_zap') else 2.6 if k in('v_ring','v_energy','v_magic','v_crit','ElectricRing') else 1.8 if k in ('impact04','impact07','impact08','slashC') else 1
  tint=k.endswith('1g');sm=7 if tint else 1.9  # tinted flames: rounder shapes, less white
  for f in range(c*r):
    x,y=f%c,f//c;q=v[y*H:y*H+H,x*W:x*W+W]
    a=np.asarray(Image.fromarray((q*255).astype('uint8')).resize((Q,Q),Image.BICUBIC).filter(ImageFilter.GaussianBlur(sm)))/255.*(1.2 if tint else 1)
    for s,(t,ol,sh) in ST.items():
      if s=='line' and k not in LINE:continue
      m0,m1,m2=a>t[0]*th,a>t[1]*th,a>(.74 if k in EXTRA else .93 if tint else min(.8,t[2]*(1 if th==1 else 1.15)));e=np.asarray(Image.fromarray((m0*255).astype('uint8')).filter(ImageFilter.MaxFilter(ol)))>0 if ol else m0
      rr=np.where(m1,1,np.where(m0 if ol else True,sh,0.));cc=np.stack([rr,m2*1.,rr*0,e*1.],-1)
      out[s].paste(Image.fromarray((cc*255).astype('uint8'),'RGBA').resize((S,S),Image.LANCZOS),(x*S,y*S))
  for s in ST:
    if s=='cel' or k in LINE:os.makedirs(O+s,exist_ok=True);out[s].save(O+f'{s}/{k}.webp',quality=82,method=4,exact=True)
if __name__=='__main__':
  with E(4) as x:list(x.map(go,G))

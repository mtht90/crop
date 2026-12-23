"""Pictures of the twelve big bosses for the expedition menu, one sheet (4 x 3). usage: python -I boss_sheet.py <mon2 folder> <out.webp>"""
import sys,json,struct,numpy as np
from PIL import Image,ImageDraw
src,out=sys.argv[1:]; C=300; ids='GobCommander OrcBerserk Minotaur BullKnight GolemIce GobKing SpiderQueen FireDrake BoneLord RedDragon GolemFire DarkGolem'.split(); sheet=Image.new('RGBA',(C*4,C*3))
for ID in ids:
    d=open(f'{src}/{ID}.bin','rb').read(); n=struct.unpack_from('<I',d,0)[0]; h=json.loads(d[4:4+n]); o=4+n
    def rd(dt,c,w):
        global o
        a=np.frombuffer(d,dt,c*w,o).reshape(c,w); o+=a.nbytes; o+=(-a.nbytes%4); return a
    nv=h['nv']; uv=rd('<f4',nv,2); pos=rd('<i2',nv,3)/32767*h['scale']; rd('i1',nv,3); idx=rd('<u2',h['ni']//3,3); bi=rd('u1',nv,4); bw=rd('u1',nv,4)/255.; bw=bw/np.maximum(1e-6,bw.sum(1,keepdims=True)); M=rd('<i2',h['nf']*h['nb']*3,4)/32767.
    M=M.reshape(h['nf'],h['nb'],3,4).copy(); M[...,:3]*=h['ml']; M[...,3]*=h['mt']
    im=np.asarray(Image.open(f'{src}/{ID}.webp').convert('RGB')).astype(float); H,W=im.shape[:2]; c=uv[idx].mean(1); col=im[((1-c[:,1])%1*H).astype(int)%H,(c[:,0]%1*W).astype(int)%W]
    cl=h['clips']; k=next((k for k in cl if 'idle' in k.lower()),list(cl)[0]); v=cl[k]; m=M[v[0]+v[1]//3]; ph=np.c_[pos,np.ones(nv)]; p=np.zeros((nv,3))
    for j in range(4): p+=bw[:,j:j+1]*np.einsum('vab,vb->va',m[bi[:,j]],ph)
    a=np.radians(-25); R=np.array([[np.cos(a),0,np.sin(a)],[0,1,0],[-np.sin(a),0,np.cos(a)]]); e=np.radians(12); R=np.array([[1,0,0],[0,np.cos(e),-np.sin(e)],[0,np.sin(e),np.cos(e)]])@R; p=p@R.T
    lo=p.min(0);hi=p.max(0); s=1100/max(hi[0]-lo[0],hi[1]-lo[1]); w,hh=[int((hi-lo)[i]*s)+20 for i in (0,1)]; t=p[idx]; N=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]); N/=np.maximum(1e-9,np.linalg.norm(N,axis=1,keepdims=True)); sh=.6+.45*np.clip(N@np.array([.4,.7,.6]),0,1); cc=np.clip(255*((col/255)**.7)*sh[:,None],0,255).astype(int)
    S=Image.new('RGBA',(w,hh),(0,0,0,0)); D=ImageDraw.Draw(S)
    for i in np.argsort(t[:,:,2].mean(1)):
        if N[i,2]>-.02: q=[(10+(x-lo[0])*s,hh-10-(y-lo[1])*s) for x,y,_ in t[i]]; D.polygon(q,fill=(*cc[i],255),outline=(*cc[i],255))
    S.thumbnail((C-12,C-12),Image.LANCZOS); a=ids.index(ID); sheet.paste(S,(a%4*C+(C-S.width)//2,a//4*C+C-S.height-2)); print(ID,S.size)
sheet.save(out,quality=82,method=6)

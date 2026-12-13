# お手本(人の声で学習した合成音声)の、拍ごとの声の高さを測る。
#   必要なもの: open_jtalk(1.11)、naist-jdic 辞書、HTS 音声 nitech_jp_atr503_m001、Python の numpy pyworld soundfile
#   (Ubuntu なら apt install open-jtalk open-jtalk-mecab-naist-jdic hts-voice-nitech-jp-atr503-m001)
#   python3 scripts/intonation/make_reference.py  → scripts/intonation/reference.json
# 各文を open_jtalk で読ませ、音素の時刻(-ot の出力)と WORLD の Harvest で測った F0 から、
# 各拍の母音の 20%・50%・80% の位置の高さ(100 Hz からの半音)を取り出す。揺れの大きい点や無声化した拍は捨てる。
import sys, os, json, subprocess, re, tempfile, numpy as np, pyworld, soundfile as sf
HERE=os.path.dirname(os.path.abspath(__file__))
DIC=os.environ.get('OJT_DIC','/var/lib/mecab/dic/open-jtalk/naist-jdic')
VOICE=os.environ.get('OJT_VOICE','/usr/share/hts-voice/nitech-jp-atr503-m001/nitech_jp_atr503_m001.htsvoice')
D=tempfile.mkdtemp()
sents=[l.strip() for l in open(HERE+'/sentences.txt',encoding='utf-8') if l.strip()]
out=[]
V=set('aiueoAIUEO')
POS=[0.2,0.5,0.8]
for k,s in enumerate(sents):
    w=f'{D}/s{k}.wav'; tr=f'{D}/s{k}.trace'
    subprocess.run(['open_jtalk','-x',DIC,'-m',VOICE,'-ow',w,'-ot',tr],input=s.encode(),check=True)
    lines=open(tr,encoding='utf-8',errors='replace').read().split('\n')
    i=lines.index('[Output label]')+1; labs=[]
    while lines[i].strip():
        a,b,l=lines[i].split(' ',2); ph=re.search(r'-(.+?)\+',l).group(1)
        F=re.search(r'/F:(\S+?)_(\S+?)#',l).groups(); A=re.search(r'/A:(\S+?)\+(\S+?)\+',l).groups()
        labs.append((int(a)/1e7,int(b)/1e7,ph,F)); i+=1
    x,sr=sf.read(w); x=x.astype(np.float64)
    f0,t=pyworld.harvest(x,sr,f0_floor=60,f0_ceil=300,frame_period=5)
    st=np.where(f0>0,12*np.log2(np.maximum(f0,1)/100),np.nan)
    morae=[]; cur=None
    for (a,b,ph,F) in labs:
        if ph in('sil','pau'):
            morae.append({'pause':True,'t0':a,'t1':b}); continue
        if cur is None: cur={'t0':a,'ph':''}
        cur['ph']+=ph
        if ph in V or ph in('N','cl'):
            cur['v0']=a; cur['t1']=b; cur['acc']=F; cur['a2']=A[1]; morae.append(cur); cur=None
    for m in morae:
        if m.get('pause'): continue
        pts=[]
        for p in POS:
            tc=m['v0']+p*(m['t1']-m['v0'])
            sel=np.abs(t-tc)<=0.0101
            v=st[sel]; v=v[~np.isnan(v)]
            ok=len(v)>=3 and (v.max()-v.min())<1.5 and m['ph'][-1] not in 'AIUEO'
            pts.append(float(np.median(v)) if ok else None)
        m['pts']=pts
    out.append({'text':s,'morae':morae})
json.dump(out,open(HERE+'/reference.json','w',encoding='utf-8'),ensure_ascii=False)
print(len(out))

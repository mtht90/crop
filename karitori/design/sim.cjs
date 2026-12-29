// Can 'Em All 寄りの流れ。畑 → 抜く → びんづめ機 → びん → コンベア → 石門。最後に農場を売ってやり直す
const CROP=[['にんじん',1,4,25],['こむぎ',2,2,18],['たまねぎ',6,5,35],['トマト',30,5,30],['とうもろこし',95,9,60],['かぼちゃ',420,16,90]];
const FIELD=[16,24,34,46,60,80],GATE=17;
const base=()=>({pull:1,hands:1,sp:5.2,crate:0,bag:0,F:0,vac:0,m:0,proc:.8,out:1,jar:3,tiles:0,belt:4,T:60,night:6,f:0,crop:0,price:1,grow:1,robo:0,rv:.7,arm:0,sow:0,perm:1});
const N=[
[['手','腕まくり',1,s=>s.pull*=1.5],['手','両手で持つ',4,s=>s.hands=2]],
[['機','びんづめ機 1号',1,s=>s.m=1]],
[['機','コンベア 6枚',3,s=>s.tiles+=6],['手','軍手',2,s=>s.pull*=1.5]],
[['機','コンベア 6枚',2,s=>s.tiles+=6],['手','木箱',2,s=>{s.crate=1;s.bag=10}]],
[['機','コンベア 6枚',3,s=>s.tiles+=6],['機','1本から2びん',4,s=>s.out=2]],
[['手','熊手フォーク',4,s=>s.F=5],['時','早起き',2,s=>s.T=70]],
[['ル','ルンバ 1号',5,s=>s.robo=1],['機','てきぱき詰める',3,s=>s.proc*=2]],
[['手','吸引機',5,s=>{s.vac=1;s.bag=40}],['時','夜もちょっと働く',2,s=>s.night=20]],
[['畑','こむぎの種',3,s=>s.crop=1],['機','びんづめ機 2号',4,s=>s.m=2],['機','コンベア 20枚',2,s=>s.tiles+=20]],
[['ル','ルンバ 2号',4,s=>s.robo=2],['畑','畑を広げる 24×24',3,s=>s.f=1],['手','大きなタンク',2,s=>s.bag=80]],
[['ル','かごとアーム',5,s=>s.arm=1],['機','いいびん',3,s=>s.jar=4.5]],
[['畑','たまねぎの種',4,s=>s.crop=2],['ル','ルンバのモーター',3,s=>s.rv*=2],['時','もうすこしだけ',2,s=>s.T=85]],
[['機','1本から3びん',4,s=>s.out=3],['機','もっとてきぱき',3,s=>s.proc*=2]],
[['機','びんづめ機 3号',4,s=>s.m=3],['機','コンベア 30枚',2,s=>s.tiles+=30],['ル','種まき機能',3,s=>s.sow=1]],
[['畑','トマトの種',5,s=>s.crop=3],['機','速いコンベア',2,s=>s.belt=10]],
[['ル','ルンバ 3号',4,s=>s.robo=3],['畑','畑を広げる 34×34',4,s=>s.f=2],['ル','ルンバのモーター 2',3,s=>s.rv*=2]],
[['畑','とうもろこしの種',5,s=>s.crop=4],['機','びんづめ機 4号',3,s=>s.m=4],['機','コンベア 40枚',2,s=>s.tiles+=40]],
[['ル','ルンバ 4号',4,s=>s.robo=4],['機','王さまのラベル',3,s=>s.price*=2],['時','長い午後',2,s=>s.T=105]],
[['畑','かぼちゃの種',5,s=>s.crop=5],['機','びんづめ機 5号',3,s=>s.m=5],['ル','ルンバのモーター 3',3,s=>s.rv*=1.8]],
];
function day(s,e=1){
  const n=FIELD[s.f],c=CROP[s.crop],T=s.T,grow=c[3]*s.grow,W=n*.45;
  const supply=n*n*.95*(1+T/(grow+(s.sow?6:30)));
  const rk=Math.min(1,6/Math.max(5,c[2])*1.2),rr=s.robo*s.rv*rk,rp=Math.min(rr*T,supply*.7);         // ルンバが抜く
  const lines=s.tiles<18?0:Math.min(s.m,1+Math.floor((s.tiles-18)/20)),cap=s.m*s.proc*(T+s.night);  // 機械
  const beltCap=lines*s.belt*(T+s.night);
  let t=T*.94*e,inMach=0,raw=0,auto=0;
  if(s.arm)auto=Math.min(rp*.85,cap);
  const D=s.m?3+W*.12:GATE,trip=s.vac?s.bag:s.crate?s.bag:s.hands,over=s.vac?1:s.crate?3:.9+s.hands*.25;
  const pullT=s.F?1/(s.F*Math.min(1,8/Math.max(5,c[2]))):Math.ceil(c[2]/s.pull)*.22+.45,carry=(2*D/s.sp+over)/trip+(s.vac?.05:0),sow=s.sow?0:.07;
  const loose=rp-(s.arm?rp*.85:0);
  // びんを石門まで運ぶ手間(コンベアがつながるまで)
  const left=Math.max(0,18-s.tiles)*.9,jarHands=s.vac?s.bag:s.crate?s.bag:s.hands*2,jc=lines>=s.m?0:(2*(left+1.5)/s.sp+1.2)/jarHands*s.out*(s.m-lines)/Math.max(1,s.m);
  let room=Math.max(0,cap-auto);
  if(s.m){let k=Math.min(loose,room,t/(carry+jc));inMach+=k;t-=k*(carry+jc);room-=k;k=Math.min(room,Math.max(0,supply-rp),t/(carry+pullT+jc+sow));inMach+=k;t-=k*(carry+pullT+jc+sow)}
  else raw=t/(carry+pullT);
  let jars=(inMach+auto)*s.out,lim='';if(lines&&jars>beltCap){const over=jars-beltCap;jars=beltCap+over*.3;lim='コンベア'}
  if(s.m&&inMach+auto>=cap*.985)lim='機械';
  const v=c[1]*s.price*s.perm,inc=raw*v+jars*v*s.jar/ (s.jar>=3?1:1);
  const share=jars?auto/(inMach+auto)*(lines/s.m||0):0;
  return{T,n,crop:c[0],sold:Math.round(raw||jars),pulled:Math.round(raw||inMach+auto),auto:Math.round(share*100),inc:Math.round(inc),lim,left:Math.round(Math.max(0,rp-auto-Math.min(loose,inMach))),lines,idle:t/T,cap:Math.round(cap)}}
const nice=v=>{if(v<20)return Math.max(1,Math.round(v));const p=10**(Math.floor(Math.log10(v))-1);return Math.floor(v/p)*p};
function plan(){const s=base();let cash=0;const R=[];for(let i=0;i<=N.length;i++){const r=day(s),b={m:s.m,tiles:s.tiles,robo:s.robo,arm:s.arm,f:s.f};cash+=r.inc;const l=N[i]||[],w=l.reduce((a,b)=>a+b[2],0),bud=cash*.96,buys=[];for(const[k,name,x,fx]of l){const c=nice(bud*x/w);cash-=c;buys.push([k,name,c]);fx(s)}R.push({d:i+1,...r,buys,...b,cash})}return R}
function play(R,{e=1,perm=1,f=0,maxf=2,skip=0,end=0,early=()=>{}}={}){const q=R.flatMap(r=>r.buys.map((b,i)=>({c:b[2],n:b[1],fx:N[r.d-1][i][3]})));const s=base();s.perm=perm;early(s);let cash=0,d=0,sec=0,all=0,total=0;const inc=[];while(d<120){d++;const r=day(s,e);cash+=r.inc;total+=r.inc;inc.push(r.inc);sec+=r.T+50;while(q.length&&q[0].c<=cash){cash-=q[0].c;q.shift().fx(s)}if(!q.length&&!all)all=d;if(!q.length&&cash>=end)break}return{d,all,min:Math.round(sec/60),total,last:inc.at(-1)}}
const e2=s=>{s.F=5;s.f=1},e3=s=>{e2(s);s.f=2;s.tiles=18;s.vac=1;s.bag=40};
const LAP2={perm:2.2,early:e2},LAP3={perm:7,early:e3,end:333333333};
module.exports={LAP2,LAP3,plan,play,N,CROP,FIELD};
if(require.main===module){const R=plan();let p=0;for(const r of R){console.log(p&&r.inc/p<1.15?'!!':'  ',String(r.d).padStart(2),r.crop,r.n,'T'+r.T,'抜'+r.pulled,'売'+r.sold,'自動'+r.auto+'%','残'+r.left,'$'+r.inc,r.lim,'能力'+r.cap,'|',r.buys.map(b=>b[1]+' '+b[2]).join(' / '));p=r.inc}
for(const e of[.6,1,1.3])console.log('1周目',e,JSON.stringify(play(R,{e})));
console.log('2周目',JSON.stringify(play(R,LAP2)));console.log('3周目',JSON.stringify(play(R,LAP3)));for(const e of[.6,1.3])console.log(e,play(R,{...LAP2,e}).min,play(R,{...LAP3,e}).min)}

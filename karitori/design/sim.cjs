// Can 'Em All 寄りの流れ。畑 → 抜く → コンベア → 石門。最後に農場を売ってやり直す
const CROP=[['にんじん',1,4,25],['こむぎ',2,2,18],['たまねぎ',6,5,35],['トマト',30,5,30],['とうもろこし',95,9,60],['かぼちゃ',420,16,90]];
const FIELD=[16,24,34,46,60,80],GATE=17;
const base=()=>({pull:1,hands:1,sp:5.2,crate:0,bag:0,F:0,vac:0,m:0,proc:.8,out:1,jar:3,tiles:0,belt:3,T:60,night:8,f:0,crop:0,price:1,grow:1,robo:0,rv:.7,arm:0,sow:0,perm:1});
const N=[
[['手','腕まくり',1,s=>s.pull*=1.5],['手','両手で持つ',4,s=>s.hands=2]],
[['コ','コンベア 6枚',1,s=>s.tiles+=6]],
[['コ','コンベア 6枚',3,s=>s.tiles+=6],['手','軍手',2,s=>s.pull*=1.5]],
[['コ','コンベア 6枚',3,s=>s.tiles+=6],['手','腕いっぱい',2,s=>s.hands=4]],
[['畑','1株から2本',4,s=>s.out=2],['手','木箱',3,s=>{s.crate=1;s.bag=10}]],
[['手','熊手フォーク',4,s=>s.F=5],['時','早起き',2,s=>s.T=70]],
[['ル','ルンバ 1号',5,s=>s.robo=1],['畑','こむぎの種',3,s=>s.crop=1]],
[['手','吸引機',5,s=>{s.vac=1;s.bag=40}],['コ','速いコンベア',3,s=>s.belt=6]],
[['コ','コンベア 12枚',2,s=>s.tiles+=12],['商','水洗い',3,s=>s.price*=1.3],['時','もうすこしだけ',2,s=>s.T=80]],
[['ル','ルンバ 2号',4,s=>s.robo=2],['手','大きなタンク',2,s=>s.bag=80],['畑','畑を広げる 24×24',3,s=>s.f=1]],
[['ル','かごとアーム',5,s=>s.arm=1],['商','手書きの値札',3,s=>s.price*=1.5]],
[['畑','たまねぎの種',4,s=>s.crop=2],['ル','ルンバのモーター',3,s=>s.rv*=2]],
[['畑','1株から3本',4,s=>s.out=3],['コ','コンベア 20枚',3,s=>s.tiles+=20]],
[['ル','種まき機能',3,s=>s.sow=1],['畑','いい肥料',3,s=>s.grow*=.8],['時','長い午後',2,s=>s.T=90]],
[['畑','トマトの種',5,s=>s.crop=3],['コ','もっと速いコンベア',2,s=>s.belt=10]],
[['ル','ルンバ 3号',4,s=>s.robo=3],['畑','畑を広げる 34×34',4,s=>s.f=2],['ル','ルンバのモーター 2',3,s=>s.rv*=2]],
[['畑','とうもろこしの種',5,s=>s.crop=4],['コ','コンベア 30枚',3,s=>s.tiles+=30]],
[['ル','ルンバ 4号',4,s=>s.robo=4],['商','王さまの注文',3,s=>s.price*=2],['時','のんびりした太陽',2,s=>s.T=105]],
[['畑','かぼちゃの種',5,s=>s.crop=5],['コ','コンベア 40枚',3,s=>s.tiles+=40],['ル','ルンバのモーター 3',3,s=>s.rv*=1.8]],
];
// 1本目は18枚で畑から石門まで。2本目からは20枚ずつ
const LINES=t=>t<18?0:t<30?1:t<50?2:t<80?3:4;
function day(s,e=1){
  const n=FIELD[s.f],c=CROP[s.crop],T=s.T,grow=c[3]*s.grow,W=n*.45,out=s.out,all=T+s.night;
  const supply=n*n*.95*(1+T/(grow+(s.sow?6:30)));
  const rk=Math.min(1,6/Math.max(5,c[2])*1.2),rp=Math.min(s.robo*s.rv*rk*T,supply*.7),lines=LINES(s.tiles),cap=lines*s.belt*all;
  const auto=s.arm&&lines?Math.min(rp*.85*out,cap):0;
  const t=T*.94*e,D=lines?2.4+W*.12/Math.sqrt(lines):Math.max(1,GATE-s.tiles*.9),trip=(s.vac||s.crate)?s.bag:s.hands,over=s.vac?1:s.crate?3:.9+s.hands*.25;
  const pullT=s.F?1/(s.F*Math.min(1,8/Math.max(5,c[2]))):Math.ceil(c[2]/s.pull)*.22+.45,carry=((2*D/s.sp+over)/trip+(s.vac?.05:0))*out,sow=s.sow?0:.07;
  let left=t,k=Math.min(Math.max(0,rp-auto/out),left/carry),hand=k*out;left-=k*carry;
  const k2=Math.min(Math.max(0,supply-rp),left/(carry+pullT+sow));hand+=k2*out;
  let lim='';const room=cap-auto;if(lines&&hand>room){hand=room+(hand-room)*.25;lim='コンベア'}
  const sold=hand+auto,inc=sold*c[1]*s.price*s.perm;
  return{T,n,crop:c[0],sold:Math.round(sold),pulled:Math.round(sold/out),auto:Math.round(auto/sold*100),inc:Math.round(inc),lim,left:0,lines,cap:Math.round(cap)}}
const nice=v=>{if(v<20)return Math.max(1,Math.round(v));const p=10**(Math.floor(Math.log10(v))-1);return Math.floor(v/p)*p};
function plan(){const s=base();let cash=0;const R=[];for(let i=0;i<=N.length;i++){const r=day(s),b={tiles:s.tiles,robo:s.robo,arm:s.arm,f:s.f};cash+=r.inc;const l=N[i]||[],w=l.reduce((a,b)=>a+b[2],0),bud=cash*.96,buys=[];for(const[k,name,x,fx]of l){const c=nice(bud*x/w);cash-=c;buys.push([k,name,c]);fx(s)}R.push({d:i+1,...r,buys,...b,cash})}return R}
function play(R,{e=1,perm=1,f=0,maxf=2,skip=0,end=0,early=()=>{}}={}){const q=R.flatMap(r=>r.buys.map((b,i)=>({c:b[2],n:b[1],fx:N[r.d-1][i][3]})));const s=base();s.perm=perm;early(s);let cash=0,d=0,sec=0,all=0,total=0;const inc=[];while(d<120){d++;const r=day(s,e);cash+=r.inc;total+=r.inc;inc.push(r.inc);sec+=r.T+50;while(q.length&&q[0].c<=cash){cash-=q[0].c;q.shift().fx(s)}if(!q.length&&!all)all=d;if(!q.length&&cash>=end)break}return{d,all,min:Math.round(sec/60),total,last:inc.at(-1)}}
const e2=s=>{s.F=5;s.f=1},e3=s=>{e2(s);s.f=2;s.tiles=18;s.vac=1;s.bag=40};
const LAP2={perm:2.2,early:e2},LAP3={perm:7,early:e3,end:111111111};
module.exports={LAP2,LAP3,plan,play,N,CROP,FIELD};
if(require.main===module){const R=plan();let p=0;for(const r of R){console.log(p&&r.inc/p<1.15?'!!':'  ',String(r.d).padStart(2),r.crop,r.n,'T'+r.T,'抜'+r.pulled,'売'+r.sold,'自動'+r.auto+'%','残'+r.left,'$'+r.inc,r.lim,'能力'+r.cap,'|',r.buys.map(b=>b[1]+' '+b[2]).join(' / '));p=r.inc}
for(const e of[.6,1,1.3])console.log('1周目',e,JSON.stringify(play(R,{e})));
console.log('2周目',JSON.stringify(play(R,LAP2)));console.log('3周目',JSON.stringify(play(R,LAP3)));for(const e of[.6,1.3])console.log(e,play(R,{...LAP2,e}).min,play(R,{...LAP3,e}).min)}

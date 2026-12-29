// 新しい流れの計算。1日ずつ「人の手」と「機械」で売れる数を出し、値段は予定日から逆算する
const CROP=[['にんじん',1,40,4,1],['こむぎ',2,25,2,1],['たまねぎ',6,60,5,1],['じゃがいも',6,80,7,3],['トマト',30,50,5,1],['とうもろこし',95,110,9,1],['かぼちゃ',420,160,16,1]];
const FIELD=[16,24,34,46,60,80];
const base=()=>({pull:1,hands:1,sp:5.2,crate:0,bag:10,fork:0,F:0,hop:0,home:0,vac:0,tiles:0,capx:1,fast:5,arm:0,armR:2.2,armV:1,grab:1,robo:0,roboR:2,roboV:.67,pw:7,plant:0,plantV:1.2,sow:.35,f:0,crop:0,grow:1,price:1,pm:CROP.map(()=>1),mach:1,pack:1,T:90,over:0,gate:1,order:0,dbl:0,gold:0,night:0,scoop:0});
// [種類, 名前, 重み, 効果]。種類: 体/箱/畑/商/門
const N=[
[['体','腕まくり',1,s=>s.pull*=1.4],['体','両手で持つ',5,s=>s.hands=2]],
[['体','軍手',6,s=>s.pull*=1.5],['箱','コンベア 6枚',9,s=>s.tiles+=6]],
[['畑','種のばらまき',10,s=>s.sow=.12],['商','元気なあいさつ',10,s=>s.price*=1.2]],
[['箱','コンベア 6枚(2箱目)',18,s=>s.tiles+=6],['体','腕いっぱい',14,s=>s.hands=4]],
[['箱','コンベア 6枚(3箱目)',36,s=>s.tiles+=6]],
[['畑','こむぎの種',34,s=>s.crop=1],['体','長ぐつ',20,s=>s.sp*=1.12]],
[['箱','木箱と受け口',75,s=>{s.crate=1;s.hop=1}],['体','長押し',25,s=>s.pull*=1.3]],
[['箱','熊手フォーク',100,s=>s.F=5]],
[['箱','深い木箱',60,s=>s.bag=25],['体','早起き',40,s=>s.T=105]],
[['箱','収穫ロボ 1号',100,s=>s.robo=1]],
[['箱','植えロボ 1号',70,s=>s.plant=1],['畑','いい肥料',30,s=>s.grow*=.8]],
[['箱','収穫ロボ 2号',60,s=>s.robo=2],['商','手書きの値札',40,s=>s.price*=1.25]],
[['箱','コンベア 12枚',50,s=>s.tiles+=12],['体','もうすこしだけ',50,s=>s.T=120]],
[['箱','アーム 1本',100,s=>s.arm=1]],
[['箱','アーム 1本(2本目)',55,s=>s.arm=2],['箱','継ぎ足した木箱',45,s=>s.bag=45]],
[['畑','畑を広げる(24×24)',55,s=>s.f=1],['箱','収穫ロボ 2台',45,s=>s.robo=4]],
[['畑','たまねぎの種',75,s=>s.crop=2],['門','石門の注文板',25,s=>s.order=1]],
[['箱','アーム 2本',50,s=>s.arm=4],['箱','洗い機',50,s=>s.mach*=1.3]],
[['箱','収穫ロボのばね',50,s=>s.roboV*=1.5],['箱','植えロボ 2号',30,s=>s.plant=2],['体','夕やけ残業',20,s=>s.over=10]],
[['畑','じゃがいもの種',100,s=>s.crop=3]],
[['箱','速いコンベア',60,s=>s.fast=12],['箱','分かれ道',12,s=>0],['体','軽い柄',28,s=>s.F*=1.25]],
[['畑','となりの空き地(34×34)',45,s=>s.f=2],['箱','収穫ロボ 4台',35,s=>s.robo=8],['箱','コンベア 20枚',20,s=>s.tiles+=20]],
[['箱','アーム 4本',55,s=>s.arm=8],['箱','アームの油',45,s=>s.armV*=1.6]],
[['箱','吸引機',75,s=>{s.vac=1;s.F=22;s.bag=120}],['商','産地の名札',25,s=>s.price*=1.3]],
[['畑','トマトの種',75,s=>s.crop=4],['畑','たい肥',25,s=>s.grow*=.8]],
[['畑','丘のふもとまで(46×46)',45,s=>s.f=3],['箱','コンベア 40枚',25,s=>s.tiles+=40],['箱','植えロボ 2台',10,s=>s.plant=4],['箱','収穫ロボの電池',20,s=>s.roboV*=1.6]],
[['箱','箱詰め機',80,s=>{s.pack=10;s.mach*=1.25}],['箱','仕分け板',20,s=>0]],
[['箱','収穫ロボ 6台',50,s=>s.robo=14],['箱','アーム 6本',50,s=>s.arm=14]],
[['門','石門のめざめ',60,s=>s.gate=1.3],['体','長い午後',40,s=>s.T=145]],
[['畑','とうもろこしの種',75,s=>s.crop=5],['箱','力の強いロボ',25,s=>s.pw=9]],
[['箱','ロボの長い手',50,s=>s.roboR=2.8],['箱','長いアーム',50,s=>s.armR=2.8]],
[['畑','村のはずれまで(60×60)',45,s=>s.f=4],['箱','コンベア 80枚',25,s=>s.tiles+=80],['箱','植えロボ 4台',12,s=>s.plant=8],['箱','ロボの新しい足',18,s=>s.roboV*=1.5]],
[['箱','大きな手のアーム',45,s=>{s.grab=3}],['畑','雨のおまじない',55,s=>s.grow*=.75]],
[['箱','しぼり機',70,s=>s.mach*=1.8],['商','町の人気もの',30,s=>s.price*=1.4]],
[['箱','夜も働くロボ',35,s=>s.night=.5],['箱','植えロボの二本腕',25,s=>s.plantV*=2],['体','夏の日ざし',40,s=>s.T=170]],
[['畑','かぼちゃの種',70,s=>s.crop=6],['箱','力持ちのロボ',30,s=>s.pw=16]],
[['畑','見わたすかぎり(80×80)',45,s=>s.f=5],['箱','コンベア 160枚',25,s=>s.tiles+=160],['箱','ロボの三本指',30,s=>s.roboV*=1.6]],
[['箱','収穫ロボ 12台',45,s=>s.robo=26],['箱','アーム 12本',35,s=>s.arm=26],['箱','植えロボ 8台',20,s=>s.plant=16]],
[['箱','とても速いコンベア',50,s=>s.fast=30],['体','のんびりした太陽',50,s=>s.T=200]],
[['門','石門の大うず',55,s=>s.gate=2],['商','王さまの注文',45,s=>s.price*=1.5]],
[['箱','収穫ロボ 12台(最後の箱)',40,s=>s.robo=38],['箱','アーム 12本(最後の箱)',30,s=>s.arm=38],['畑','おばけかぼちゃ',30,s=>s.pm[6]=3]],
];
function day(s,d,eff=1){
  const n=FIELD[s.f],W=n*.45,cells=n*n,c=CROP[s.crop],yieldN=c[4],grow=c[2]*s.grow,T=s.T+s.over,R=Math.PI*s.roboR**2;
  // 供給: 朝に実っている分と、昼のうちに育つ分
  const S=cells*.96*(d>3||1?1:1)*(1+Math.max(0,(T-grow*.6))/(grow+ (s.plant?6:25)));
  const roboOK=s.pw>=c[3], rr=roboOK?s.robo*s.roboV*Math.min(1,7/Math.max(4,c[3])*1.0+.0):0;
  let auto=Math.min(rr*(T+s.night*60),S*.92*Math.min(1,s.robo*R/(W*W)*1.0+.0+(s.robo>=26?.1:0)))*yieldN;
  // アームが拾える割合
  const cover=s.robo?Math.min(.92,s.arm*Math.PI*s.armR**2*.75/(s.robo*R)):0, armMax=s.arm*s.armV*s.grab*(T+s.night*60);
  const {L:lanes,trunk}=layout(s.tiles,W), beltMax=trunk*s.fast*s.pack*(T+s.night*60);
  let line=Math.min(auto*cover,armMax,beltMax), loose=auto-line;
  // 人
  const tE=T*eff*.94, left=Math.max(0,18-s.tiles), D=s.tiles>=18?(lanes?W/(2*(lanes+1))+1.2:2.4+W*.12):left*.9+1.6, trip=s.crate||s.vac?s.bag:s.hands, over=s.vac?1.2:s.crate?3.2+(s.hop||s.home?0:2*17/s.sp):.9+s.hands*.25;
  const carry=(2*D/s.sp+over)/trip, pullT=s.F?1/(s.F*Math.min(1,8/Math.max(5,c[3])))/yieldN:(Math.ceil(c[3]/s.pull)*.22+.5)/yieldN;
  const sowNeed=Math.max(0,1-s.plant*s.plantV/Math.max(.4,rr+.6)), sowT=(d>3?s.sow*sowNeed*(s.F?.35:1):0)/yieldN;
  let t=tE, byHand=0; const l1=Math.min(loose*.6,t/(carry*1.15)); byHand+=l1; t-=l1*carry*1.15; const room=Math.max(0,S*yieldN-auto), l2=Math.min(room,t/(carry+pullT+sowT)); byHand+=l2;
  const handBelt=Math.max(0,beltMax-line); let clog=0; if(s.tiles>=18&&byHand>handBelt){clog=1;byHand=Math.max(handBelt,byHand*.35)}
  const val=c[1]*s.price*s.pm[s.crop]*s.gate*(1+(s.order?.12:0)), hv=val*(s.tiles>=18?s.mach:1), inc=line*val*s.mach+byHand*hv;
  return {sold:Math.round(line+byHand),auto:Math.round(line),left:Math.round(loose-l1),inc,T,n,crop:c[0],D,trip,lanes,trunk,S:Math.round(S*yieldN),lim:line>=armMax*.98&&s.arm?'アーム':clog||line>=beltMax*.98?'コンベア':''};
}
// コンベアの枚数から、敷き方を決める(畑の中の列の数と、石門までの本数)
function layout(t,W){const len=Math.floor(W/.9);let L=0;const need=l=>l*len+(l>1?Math.round(W*(l-1)/l/.9):0);while(t>=18&&need(L+1)<=t-18)L++;return{L,len,trunk:L>=3&&t-18-need(L)>=18?2:1}}
const nice=v=>{if(v<20)return Math.max(1,Math.round(v));const p=10**(Math.floor(Math.log10(v))-1);return Math.floor(v/p)*p};
function plan(){let s=base(),cash=0;const rows=[];for(let i=0;i<=N.length;i++){const r=day(s,i+1),b4={robo:s.robo,arm:s.arm,plant:s.plant,tiles:s.tiles,roboR:s.roboR,armR:s.armR};const inc=Math.round(r.inc);cash+=inc;const buys=[];const l=N[i]||[];const tot=l.reduce((a,b)=>a+b[2],0),bud=cash*.95;for(const [k,name,w,fx] of l){const c=nice(bud*w/tot);cash-=c;fx(s);buys.push([k,name,c])}rows.push({d:i+1,...r,inc,buys,cash,...b4})}return rows}
// 決まった値段で、うまさの違う人が遊ぶ
function play(rows,eff){const q=rows.flatMap(r=>r.buys.map((b,i)=>({c:b[2],fx:N[r.d-1][i][3]})));let s=base(),cash=0,d=0,sec=0;while(q.length&&d<200){d++;const r=day(s,d,eff);cash+=r.inc*(eff<1?Math.min(1,.5+eff*.5):1);sec+=r.T+90;while(q.length&&q[0].c<=cash){cash-=q[0].c;q.shift().fx(s)}}return{d,h:sec/3600}}
module.exports={layout,plan,play,N,CROP,FIELD};
if(require.main===module){const R=plan();let pv=0;for(const r of R){const up=pv?r.inc/pv:9;pv=r.inc;console.log(up<1.08?'!!':'  ',String(r.d).padStart(2),r.crop,r.n,'T'+r.T,'売'+r.sold,'自動'+Math.round(100*r.auto/r.sold)+'%','供給'+r.S,'残'+r.left,'収入'+r.inc,'手'+r.trip,'D'+r.D.toFixed(1),r.lim,'|',r.buys.map(b=>b[1]+' '+b[2]).join(' / '))}for(const e of [.6,1,1.4])console.log(e,play(R,e))}

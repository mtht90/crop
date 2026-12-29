const fs=require('fs'),S=require('./sim.cjs'),T=require('./text.cjs');const R=S.plan();if(T.length!==R.length)throw T.length+' '+R.length;
const rows=R.map((r,i)=>({d:r.d,t:T[i],T:r.T,n:r.n,crop:r.crop,p:r.pulled,sold:r.sold,auto:r.auto,inc:r.inc,lim:r.lim,buys:r.buys,m:r.m,tiles:r.tiles,L:r.lines,robo:r.robo,arm:r.arm}));
const laps=[S.play(R),S.play(R,S.LAP2),S.play(R,S.LAP3)],slow=[S.play(R,{e:.6}),S.play(R,{...S.LAP2,e:.6}),S.play(R,{...S.LAP3,e:.6})];
laps[0].d++;laps[0].min+=3;slow[0].d++;slow[0].min+=3;
console.log(laps.map(l=>[l.d,l.min,l.total]),slow.map(l=>[l.d,l.min]),rows.flatMap(r=>r.buys).length);
fs.writeFileSync('page/index.html',fs.readFileSync('page.src.html','utf8').replace('/*ROWS*/',()=>'const D=[\n'+rows.map(r=>JSON.stringify(r)).join(',\n')+'\n],LAP='+JSON.stringify(laps.map(l=>[l.d,l.min]))+',SLOW='+slow.reduce((a,l)=>a+l.min,0)+';'));

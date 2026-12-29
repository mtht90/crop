const fs=require('fs'),S=require('./sim.cjs'),T=require('./text.cjs');const R=S.plan();
if(T.length!==R.length)throw T.length+' '+R.length;
const rows=R.map((r,i)=>({d:r.d,t:T[i],T:r.T,n:r.n,crop:r.crop,sold:r.sold,auto:r.sold?Math.round(100*r.auto/r.sold):0,left:r.left,inc:r.inc,buys:r.buys,tiles:r.tiles,L:r.lanes,tr:r.trunk,robo:r.robo,arm:r.arm,plant:r.plant,rr:r.roboR,ar:r.armR}));
fs.writeFileSync('page/index.html',fs.readFileSync('page.src.html','utf8').replace('/*ROWS*/',()=>'const D=[\n'+rows.map(r=>JSON.stringify(r)).join(',\n')+'\n];'));
console.log(R.flatMap(x=>x.buys).length,[.6,1,1.4].map(e=>JSON.stringify(S.play(R,e))).join(' '));

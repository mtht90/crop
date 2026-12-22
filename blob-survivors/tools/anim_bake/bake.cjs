const {chromium}=require('playwright');const fs=require('fs');const [,,mode,...a]=process.argv;(async()=>{const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});const p=await b.newPage();p.on('pageerror',e=>console.log('E',e.message));
await p.goto('http://127.0.0.1:8766/viewer/mo.html?'+(mode==='bake'?'bake':'c='+a[1]));await p.waitForFunction(()=>window.READY,null,{timeout:60000});
if(mode==='bake')fs.writeFileSync(a[0],await p.evaluate(()=>bakeAll()));else{const u=await p.evaluate(async([pr,n])=>{await arm(pr.replace(/[+<]/,''),pr.includes('<')?'only':pr.includes('+'));return sheetL(n)},[a[2],a.slice(3)]);fs.writeFileSync(a[0],Buffer.from(u.split(',')[1],'base64'))}
await b.close()})()

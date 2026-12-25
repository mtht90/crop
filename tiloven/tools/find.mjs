import { loadLex } from './lib.mjs';
const lex = loadLex(() => {}); 
for (const q of process.argv.slice(2)) { console.log('# ' + q); let n = 0;
  for (const e of lex.list) { let f = ''; try { f = lex.form(e.id); } catch {}
    if (e.id === q || e.id.split('_').includes(q) || f === q || [].concat(e.ja).some(j => j.includes(q))) { if (n++ < 25) console.log(`  ${e.id}\t${f}\t${e.pos}${e.cls ? '/' + e.cls : ''}\t${[].concat(e.ja).join('、')}`); } }
  if (!n) console.log('  (なし)'); }

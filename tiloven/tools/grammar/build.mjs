// 文法書を作る: node tools/grammar/build.mjs(引数に list をつけると全例文を表示)。原稿は g1.txt と g2.txt。
// 原稿の {{記法}} は今の形に、{{k:記法}} はかなに、{{art:語:格}} は標に置きかわる。
import {readFileSync,writeFileSync} from 'node:fs';import {loadLex,ROOT} from '../lib.mjs';import {compose,ARTICLES} from '../../engine/morph.js';
const lex=loadLex(()=>{});const S=import.meta.dirname;let bad=0,n=0;const E=m=>{bad++;console.log('✗',m)};
const low=d=>{const r=compose(lex,d);return r.text[0].toLowerCase()+r.text.slice(1)};
const fill=(s,at)=>s.replace(/\{\{(.+?)\}\}/g,(_,d)=>{try{
 if(d.startsWith('art:')){const[,id,c]=d.split(':');const[k,cl]=c.split('!');return ARTICLES[cl||lex.get(id).cls][k]}
 if(d.startsWith('k:')){const r=compose(lex,d.slice(2));return r.tokens.map(t=>t.kana||t.punct).join(' ')}
 return low(d)}catch(x){E(at+' '+d+' '+x.message);return d}});
const secs=[];let sec,b;
for(const l of (readFileSync(S+'/g1.txt','utf8')+'\n'+readFileSync(S+'/g2.txt','utf8')).split('\n')){
 if(!l.trim()){b=null;continue}
 const at=sec?.id;
 if(l.startsWith('# ')){const[id,t]=l.slice(2).split(' | ');secs.push(sec={id,title:t,blocks:[]});b=null;continue}
 const add=x=>{sec.blocks.push(x);return x};
 if(l.startsWith('## ')){add({h:l.slice(3)});b=null}
 else if(l.startsWith('> ')){const[t,ja,note]=l.slice(2).split(' || ');const x={t:t.trim(),ja:ja.trim()};if(note)x.note=fill(note.trim(),at);try{compose(lex,x.t);n++}catch(e){E(at+' '+t+' '+e.message)}add(x);b=null}
 else if(l.startsWith('- ')){if(!b?.list)b=add({list:[]});b.list.push(fill(l.slice(2),at))}
 else if(l.startsWith('|')){const c=l.slice(1).replace(/\|\s*$/,'').split('|').map(x=>fill(x.trim(),at));if(!b?.table)b=add({table:{head:c,rows:[]}});else{b.table.rows.push(c);if(c.length!==b.table.head.length)E(at+' 列数 '+l)}}
 else {add({p:fill(l,at)});b=null}
}
writeFileSync(ROOT+'/data/grammar.json',JSON.stringify({sections:secs},null,1)+'\n');
console.log(secs.length,'章',n,'例文',bad,'エラー');
if(process.argv[2])for(const s of secs)for(const x of s.blocks)if(x.t)console.log(compose(lex,x.t).text,'|',x.ja);
process.exit(bad?1:0);

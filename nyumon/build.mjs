// 入門書を組み立てて nyumon.html / nyumon.pdf を書き出す。語彙にない語が例文にあれば止まる。
import {createRequire} from 'module';import fs from 'fs';
const {chromium}=createRequire('/')('playwright');const D=new URL('.',import.meta.url).pathname;
const G={
'人':'ve 私|lo あなた|sha あの人|vem 私たち|mirel 友だち',
'もの・生きもの':'kalu 家|shēn 水|lāka パン|mūl 石|tesh 火|rōvi 歌|pil 鳥|mosh 猫|vāk 犬',
'時':'anu 朝|orēm 夜|rena 昨日|mira 明日',
'ようす':'kel 冷たい・寒い|lum 暖かい|rash 大きい|piki 小さい|lem よい・元気',
'動き':'haki 見る|kanu 話す|tal 行く|sem 聞く|lon 眠る|rōv 歌う|nim 食べる|pish 飲む|lish 好き|tula 来る',
'小さな言葉':'ni 〜に・〜で|so 〜の|la 〜と|mo でも|nol 〜ない・いいえ|ai はい',
'たずねる':'ke 何|mi 誰|rē どこ',
'かず':'ta 1|vu 2|rim 3|kōs 4|hal 5',
'あいさつ':'shala こんにちは|mel ありがとう|talu さようなら'};
const PAST={haki:'hāki',kanu:'kānu',tal:'tāl',sem:'sēm',lon:'lōn',rōv:'rov',nim:'nimen',pish:'pishen',lish:'lishen',tula:'tēl'};
const known=new Set([...Object.values(G).join('|').split('|').map(x=>x.split(' ')[0]),...Object.values(PAST),'lena','miro']);const bad=[];
const chk=s=>{for(const w of s.toLowerCase().match(/[a-zāēōū]+/g)||[])if(!known.has(w))bad.push(w+' ← '+s);return s};
const b=s=>`<b>${chk(s)}</b>`;
const ex=(...a)=>'<div class=ex>'+a.map(x=>{const[s,j]=x.split('|');return `<div>${b(s)}<span>${j}</span></div>`}).join('')+'</div>';
const tb=(h,rows)=>`<table><tr>${h.map(x=>`<th>${x}`).join('')}</tr>${rows.map(r=>`<tr>${r.map(x=>`<td>${x}`).join('')}</tr>`).join('')}</table>`;
const ANS=[];let n=0;
const les=(t,body,...q)=>{n++;let h=`<section><h2><i>${n}</i>${t}</h2>${body}`;if(q.length){h+=`<div class=q><h3>やってみよう</h3><ol>${q.map(x=>{const[a,z]=x.split('|');return `<li>${/[a-zāēōū]/i.test(a)?b(a):a}</li>`}).join('')}</ol></div>`;ANS.push([n,q.map(x=>{const z=x.split('|')[1];return /[a-zāēōū]/i.test(z)?b(z):z})])}return h+'</section>'};
const body=`<section class=cover><h1>はじめの一冊</h1><p>まだ名前のない言語の入門</p><div class=big>${b('Shala!')}</div><p>こんにちは!</p></section>`
+les('読んでみる',`<p>文字はアルファベットです。ほとんどローマ字のように読めます。気をつけるのは次の3つだけです。知らない言葉が出てきたら、巻末の一覧を見てください。</p>
<h3>棒線のある母音</h3><p>棒線は「のばす」印ではありません。別の音になります。</p>${tb(['文字','音','例'],[['ā','「ア」と「エ」の間',b('lāka')+' パン'],['ē','口を軽く開けた、あいまいな「ウ」',b('shēn')+' 水'],['ō','「オ」の口で「エ」',b('rōv')+' 歌う'],['ū','「ウ」の口で「イ」',b('mūl')+' 石']])}
<h3>l と r</h3><p>${b('l')} は舌先を上の歯ぐきにつけたまま。${b('r')} は日本語のラ行でかまいません。</p>
<h3>子音で終わる言葉</h3><p>${b('pil')}(鳥)は「ピル」の最後の「ウ」を言わずに止めます。${b('mosh')}(猫)は「モシュ」の「シュ」を軽く、「ウ」は言いません。</p>`.replace(/<b>([lr])<\/b>/g,'<b>$1</b>'))
+les('あいさつ',ex('Shala!|こんにちは! 朝でも夜でも使える','Lo lem?|元気?','Ai, lem.|うん、元気。','Mel.|ありがとう。','Talu!|さようなら!')+`<p>${b('ai')} は「はい」、${b('nol')} は「いいえ」です。</p>`,'「元気?」と聞く|Lo lem?','「いいえ」と答える|Nol.')
+les('A は B',`<p>「は」や「です」にあたる言葉はありません。並べるだけです。</p>${ex('Ve Lena.|私はレナです。','Sha mirel.|あの人は友だちです。','Shēn kel.|水は冷たい。','Orēm lum.|夜は暖かい。')}
<p>ようすの言葉を前に置くと、「冷たい水」のように、くっついた一つのまとまりになります。</p>${tb(['後ろに置く','前に置く'],[[b('Shēn kel.')+' 水は冷たい。',b('kel shēn')+' 冷たい水'],[b('Mosh rash.')+' 猫は大きい。',b('rash mosh')+' 大きい猫']])}`,'Pil piki.|鳥は小さい。','「小さい鳥」|piki pil')
+les('だれが・する・なにを',`<p>順番は「だれが → する → なにを」。英語と同じです。</p>${ex('Ve haki pil.|私は鳥を見る。','Lena nim lāka.|レナはパンを食べる。','Mosh pish shēn.|猫は水を飲む。','Ve lish orēm.|私は夜が好き。')}<p>順番を入れかえると、意味も入れかわります。${b('Pil haki ve.')} なら「鳥が私を見る」です。</p>`,'Vāk haki mosh.|犬が猫を見る。','「私は歌が好き」|Ve lish rōvi.')
+les('どこに ni',`<p>場所の前に ${b('ni')} を置きます。「〜に」も「〜で」も「〜へ」も、これ一つです。</p>${ex('Ve tal ni kalu.|私は家へ行く。','Sha lon ni kalu.|あの人は家で眠る。')}<p>動きの言葉がなければ、「ある・いる」になります。</p>${ex('Lena ni kalu.|レナは家にいる。','Shēn ni mūl.|石のところに水がある。')}`,'Mosh ni kalu.|猫は家にいる。','「あの人は家へ来る」|Sha tula ni kalu.')
+les('ちがう・たずねる',`<p>「〜ない」は、打ち消したい言葉のすぐ後ろに ${b('nol')}。</p>${ex('Ve tal nol.|私は行かない。','Ve nim nol lāka.|私はパンを食べない。','Shēn kel nol.|水は冷たくない。')}<p>質問は、文の終わりを上げて言うだけ。順番は変えません。</p>${ex('Lo tal?|あなたは行く?')}<p>わからないところには、${b('ke')}(何)、${b('mi')}(誰)、${b('rē')}(どこ)を入れます。</p>${ex('Lo nim ke?|あなたは何を食べる?','Mi rōv?|誰が歌う?','Mosh ni rē?|猫はどこ?')}`,'Lena rōv nol.|レナは歌わない。','「あなたは何を飲む?」|Lo pish ke?')
+les('昨日のこと',`<p>動きの言葉は、昔のことを言うとき形が変わります。見分け方は母音です。</p>${tb(['もとの形','どうなる','例'],[['棒線なし','最初の母音に棒線がつく',`${b('haki')} → ${b('hāki')} 見た<br>${b('tal')} → ${b('tāl')} 行った`],['棒線あり','棒線が消える',`${b('rōv')} → ${b('rov')} 歌った`],['母音が i','棒線がつけられないので en を足す',`${b('nim')} → ${b('nimen')} 食べた<br>${b('pish')} → ${b('pishen')} 飲んだ`],['例外','まるごと変わる',`${b('tula')} → ${b('tēl')} 来た`]])}
${ex('Rena ve hāki pil.|昨日、私は鳥を見た。','Miro tēl ni kalu.|ミロが家に来た。')}<p>「冷たい」などは変わりません。${b('Rena shēn kel.')} で「昨日、水は冷たかった」。明日のことも形はそのままで、${b('mira')}(明日)をつけるだけです。</p>`,'Mosh nimen lāka.|猫がパンを食べた。','「あなたは歌った?」|Lo rov?')
+les('つなぐ・数える',`<p>${b('so')} は「の」ですが、日本語と順番が逆です。「家・の・私」と言います。</p>${ex('kalu so ve|私の家','Mosh so lo piki.|あなたの猫は小さい。')}<p>${b('la')} は「〜と」、${b('mo')} は「でも」。</p>${ex('Lena la Miro tula.|レナとミロが来る。','Ve lish mosh, mo mosh lish nol ve.|私は猫が好き。でも猫は私が好きじゃない。')}<p>数は1から5まで。前に置くだけで、ものの形は変わりません。</p>${tb(['1','2','3','4','5'],[['ta','vu','rim','kōs','hal'].map(b)])}${ex('vu mosh|2匹の猫','rim piki pil|3羽の小さい鳥')}`,'vāk so Lena|レナの犬','「私は鳥を4羽見た」|Ve hāki kōs pil.')
+les('会話を読む',`<p>ここまでの言葉だけでできています。先に左だけ読んでみてください。</p><div class="ex talk">${[['A','Shala, Lena!','やあ、レナ!'],['B','Shala! Lo lem?','やあ! 元気?'],['A','Ai. Rena lo tāl ni rē?','うん。昨日どこ行ってたの?'],['B','Ni kalu so Miro. Vem nimen lāka.','ミロの家。みんなでパンを食べた。'],['A','Lāka lem?','おいしかった?'],['B','Lem! La Miro rov.','おいしかった! それにミロが歌った。'],['A','Miro rov? Lo sēm?','ミロが? 聞いたの?'],['B','Ai… mo ve lōn.','うん……でも寝ちゃった。'],['A','Mira ve tal.','明日は私が行く。'],['B','Lem! Talu!','いいね! じゃあね!']].map(([w,s,j])=>`<div><em>${w}</em>${b(s)}<span>${j}</span></div>`).join('')}</div>`)
+`<section><h2>言葉の一覧</h2><div class=lex>${Object.entries(G).map(([k,v])=>`<div><h3>${k}</h3>${v.split('|').map(x=>{const i=x.indexOf(' '),w=x.slice(0,i);return `<p>${b(w)} ${x.slice(i+1)}${PAST[w]?` <small>昔: ${PAST[w]}</small>`:''}</p>`}).join('')}</div>`).join('')}</div><h2 class=a>答え</h2>${ANS.map(([k,a])=>`<p class=an><i>${k}</i>${a.map((x,i)=>`${i+1}. ${x}`).join('　')}</p>`).join('')}</section>`;
known.add('l').add('r');const real=bad.filter(x=>!/^[lr] ←/.test(x));if(real.length){console.error(real);process.exit(1)}
const html=`<!doctype html><html lang=ja><meta charset=utf-8><meta name=viewport content="width=device-width"><title>はじめの一冊</title><style>@page{size:A5;margin:14mm 13mm}body{font:10.5pt/1.75 'Noto Sans CJK JP','Noto Sans JP','Hiragino Sans',sans-serif;color:#1c1d21;margin:0 auto;max-width:125mm}section{break-before:page}.cover{break-before:auto;text-align:center;padding-top:48mm}h1{font-size:27pt;margin:0}.big{font-size:44pt;margin:18mm 0 0;color:#1b5e52}b{font-family:'DejaVu Serif',Georgia,serif;font-weight:600;color:#1b5e52}h2{font-size:17pt;margin:0 0 4mm;line-height:1.3}h2 i,.an i{font-style:normal;color:#1b5e52;margin-right:4mm}h3{font-size:11pt;margin:4mm 0 1mm}p{margin:0 0 2.5mm}.ex{margin:1mm 0 4mm}.ex>div{display:grid;grid-template-columns:1fr 1fr;gap:4mm;padding:1.3mm 0;border-bottom:.2mm solid #dcdedd}.talk>div{grid-template-columns:4mm 1fr 1fr}.talk em{font-style:normal;color:#777}table{width:100%;border-collapse:collapse;margin:1mm 0 4mm}th{font-size:9pt;color:#666;font-weight:500}th,td{text-align:left;padding:1.3mm 2mm 1.3mm 0;border-bottom:.2mm solid #dcdedd;vertical-align:top}.q{break-inside:avoid;background:#eef4f2;padding:3mm 5mm;margin-top:5mm}.q h3{margin-top:0}.q ol{margin:0;padding-left:5mm}.lex{columns:2;font-size:9.5pt;line-height:1.5}.lex>div{break-inside:avoid}.lex p{margin:0}.lex h3{margin:0 0 1mm;padding-top:2mm}small{color:#777}.a{margin-top:6mm}.an{font-size:9.5pt;margin:0 0 1mm}@media screen{body{padding:20px}section{margin-bottom:18mm}.cover{padding-top:10mm}}</style><body>${body}`;
fs.writeFileSync(D+'nyumon.html',html);const br=await chromium.launch();const p=await br.newPage();await p.setContent(html);await p.pdf({path:D+'nyumon.pdf',preferCSSPageSize:true,printBackground:true});await br.close();

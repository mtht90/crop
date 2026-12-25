// 歴史: 祖語から三つのことばへ
import { validProto, spell, kana } from '../../engine/phon.js';
import { LANGS, cognates, falseFriends, mergers, spellSister } from '../../engine/dialects.js';
import { MAIN_RULES, composeEra } from '../../engine/history.js';
import { short } from '../../engine/morph.js';

const CSS = `
.hi-root{color:var(--ink);line-height:1.7}
.hi-root *{box-sizing:border-box;min-width:0}
.hi-root h2{font-size:clamp(28px,5vw,42px);line-height:1.2;margin:0 0 12px}
.hi-root h3{font-size:clamp(21px,3vw,27px);line-height:1.3;margin:56px 0 8px}
.hi-root p{max-width:42em;margin:0 0 16px}
.hi-sub{color:var(--sub)}
.hi-pick{display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin:20px 0 12px}
.hi-pick label{font-size:14px;color:var(--sub);flex:1 1 240px;max-width:360px}
.hi-root input,.hi-root button{font:inherit;font-size:16px;min-height:44px;color:var(--ink);background:var(--surface);border:1px solid var(--line);border-radius:6px;padding:6px 14px}
.hi-root input{width:100%;display:block}
.hi-root button{cursor:pointer}
.hi-root button[aria-pressed=true]{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.hi-root :focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.hi-chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
.hi-chips button{padding:4px 12px}
.hi-msg{min-height:1.7em;color:var(--sub);font-size:15px}
.hi-tree{background:var(--surface);border-radius:10px;padding:24px clamp(8px,3vw,32px) 28px}
.hi-top{text-align:center}
.hi-top b{font-size:clamp(34px,8vw,60px);line-height:1.1;display:block;font-weight:600}
.hi-fork{display:block;width:100%;height:46px}
.hi-fork path{fill:none;stroke:var(--sub);stroke-width:2;vector-effect:non-scaling-stroke}
.hi-cols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(4px,2vw,28px)}
.hi-col{display:flex;flex-direction:column;text-align:center}
.hi-col h4{margin:0 0 8px;font-size:clamp(13px,2vw,16px);line-height:1.35;min-height:2.7em;font-weight:600}
.hi-col ol{list-style:none;margin:0;padding:0;flex:1}
.hi-col li{position:relative}
.hi-col li button{width:100%;border:0;background:none;padding:6px 0 10px;line-height:1.35;border-bottom:1px solid var(--line);border-radius:0}
.hi-col li button[aria-pressed=true]{background:none;color:var(--ink);border-color:var(--accent);box-shadow:0 1px 0 var(--accent)}
.hi-col li span{display:block;font-size:13px;color:var(--sub)}
.hi-col li b{font-size:clamp(16px,3.4vw,23px);font-weight:500;overflow-wrap:anywhere}
.hi-col mark{background:none;color:var(--accent);font-weight:700}
.hi-col del{color:var(--sub);opacity:.75;text-decoration-thickness:1px}
.hi-end{padding-top:14px}
.hi-end b{display:block;font-size:clamp(21px,5.4vw,38px);line-height:1.2;overflow-wrap:anywhere}
.hi-end span{font-size:13px;color:var(--sub)}
.hi-tell{margin:18px auto 0!important;text-align:center;min-height:3.4em}
.hi-hide{visibility:hidden}
.hi-map{display:block;width:100%;max-width:680px;height:auto;border-radius:10px;background:var(--surface)}
.hi-map text{fill:var(--ink);text-anchor:middle}
.hi-map .hi-w{font-weight:700}.hi-map .hi-s{fill:var(--sub)}
.hi-land{fill:var(--bg);stroke:var(--line);stroke-width:2}
.hi-flat{fill:none;stroke:var(--sub);stroke-width:2;stroke-dasharray:2 8;stroke-linecap:round}
.hi-riv{fill:none;stroke:var(--accent);stroke-width:4;stroke-linecap:round}
.hi-dot{fill:var(--accent)}
.hi-eras{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:16px 0}
.hi-eras button{padding:6px 4px;font-size:14px;line-height:1.35}
.hi-eras small{display:block;font-size:13px;opacity:.8}
.hi-doc{background:var(--surface);border-radius:10px;padding:20px clamp(14px,3vw,32px);margin-top:12px}
.hi-doc h4{margin:0 0 4px;font-size:19px}
.hi-doc dt{font-size:clamp(17px,2.6vw,21px);line-height:1.5;margin-top:14px;overflow-wrap:anywhere}
.hi-doc dd{margin:0;color:var(--sub)}
.hi-doc dt i{font-style:normal;text-decoration:underline;text-decoration-color:var(--accent);text-decoration-thickness:2px;text-underline-offset:4px}
.hi-root table{width:100%;border-collapse:collapse;table-layout:fixed;margin:4px 0 24px}
.hi-root caption{text-align:left;font-weight:600;padding:10px 0 4px}
.hi-root th,.hi-root td{text-align:left;padding:7px 4px;border-bottom:1px solid var(--line);overflow-wrap:anywhere;font-size:16px}
.hi-root th{font-size:13px;font-weight:500;color:var(--sub)}
.hi-pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:0 40px}
.hi-odd{list-style:none;padding:0;margin:0}
.hi-odd li{padding:9px 0;border-bottom:1px solid var(--line)}
.hi-odd b{font-size:19px;margin-right:.5em}
.hi-go .hi-new{animation:hi-in .35s ease-out}
@keyframes hi-in{from{opacity:0;transform:translateY(-6px)}}
@media(prefers-reduced-motion:reduce){.hi-go .hi-new{animation:none}}`;

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const LG = ['isle', 'main', 'river'];
const show = f => spellSister(f).replace(/[PTK]/g, c => c.toLowerCase());
const ruleOf = (l, step) => l === 'main' ? MAIN_RULES[step] : (([, ja, about]) => ({ ja, about }))(LANGS[l].rules.find(r => r[0] === step));
const steps = (l, p) => LANGS[l].trace(p).filter((s, i, a) => !i || show(s.form) !== show(a[i - 1].form));
/** 変わったところに印。消えただけなら消えた字を線で見せる */
function diff(a, b) {
  let i = 0, j = 0;
  while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++;
  while (j < Math.min(a.length, b.length) - i && a.at(-1 - j) === b.at(-1 - j)) j++;
  const mid = b.slice(i, b.length - j), gone = a.slice(i, a.length - j);
  return esc(b.slice(0, i)) + (mid ? `<mark>${esc(mid)}</mark>` : `<del>${esc(gone)}</del>`) + esc(b.slice(b.length - j));
}
const kanaOf = (l, w) => {
  const plain = w.normalize('NFD').replace(/\u0301/g, '');
  return kana(plain.replace(/ng$/, 'n').replace(/w/g, 'u').replace(/uu([aeiou])/g, 'u$1')) + (plain !== w ? '↗' : '');
};

export default {
  id: 'history', title: '歴史',
  async render(root, ctx) {
    if (!document.getElementById('hi-css')) { const s = document.createElement('style'); s.id = 'hi-css'; s.textContent = CSS; document.head.append(s); }
    const lex = ctx.lex;
    const H = ctx.history || await (await fetch(new URL('../../data/history.json', import.meta.url))).json();
    const words = lex.list.filter(e => !e.fixed);
    const nm = Object.fromEntries(['isle', 'river'].map(l => { const w = LANGS[l].form(LANGS[l].selfName.map(i => lex.stem(i)).join('-')); return [l, w[0].toUpperCase() + w.slice(1)]; }));
    nm.main = 'Tiloven';
    const has = id => lex.map.has(id);
    const cog = id => cognates(lex.stem(id));

    root.innerHTML = `<div class="hi-root">
<h2>沈んだ子音は、どこへ行ったのか</h2>
<p>「手」は本土で tema、沖の島では temak、川を上ると chemá。もとは一つのことばでした。語の終わりの k は、本土では沈み、島では残り、川上では<strong>高い声</strong>に化けています。</p>
<div class="hi-pick"><label for="hi-in">語を日本語でさがすか、古い形を自分で作って打つ<input id="hi-in" list="hi-list" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="例: 手、海、kasip"></label><datalist id="hi-list">${words.filter(e => e.proto).slice(0, 1500).map(e => `<option value="${esc(e.ja[0])}">`).join('')}</datalist>
<button id="hi-play" type="button">一段ずつ見る</button></div>
<div class="hi-chips">${H.picks.filter(has).map(id => `<button type="button" data-id="${id}">${esc(short(lex.get(id)))}</button>`).join('')}</div>
<div class="hi-msg" id="hi-msg" role="status"></div>
<div class="hi-tree" id="hi-tree"></div>
<h3>潮の先と、川の先</h3>
<p>上で選んだ語を、話している場所に置くとこうなります。舟で半日ずつ離れただけの三か所です。</p>
<div id="hi-map"></div>
<h3>同じ文を、四つの時代で読む</h3>
<p>時代を切りかえると、同じ文書がその時代の発音に合わせて書きなおされます。線を引いたのは、今とちがう語です。</p>
<div class="hi-chips" id="hi-docs">${H.passages.map(p => `<button type="button" data-p="${p.id}">${esc(p.title)}</button>`).join('')}</div>
<div class="hi-eras" id="hi-eras">${H.eras.map(e => `<button type="button" data-e="${e.id}">${esc(e.ja)}<small>${esc(e.when)}</small></button>`).join('')}</div>
<div class="hi-doc" id="hi-doc"></div>
<h3>ずれ方には、きまりがある</h3>
<p>ひとつの語だけなら、たまたまかもしれません。でも並べると、いつも同じところが同じようにずれています。だから、書き残されていない古い形まで戻せます。</p>
<div class="hi-pair">${H.correspondence.map(c => `<table><caption>${esc(c.ja)}</caption><thead><tr><th scope="col">意味</th><th scope="col">島</th><th scope="col">本土</th><th scope="col">川上</th></tr></thead><tbody>${c.ids.filter(has).map(id => { const k = cog(id); return `<tr><td>${esc(short(lex.get(id)))}</td><td>${k.isle}</td><td>${k.main}</td><td>${k.river}</td></tr>`; }).join('')}</tbody></table>`).join('')}</div>
<h3>通じたと思ったら、ちがう話だった</h3>
<p>よその人の言った語が、本土ではまったく別の語に聞こえることがあります。</p>
<ul class="hi-odd" id="hi-ff"></ul>
<h3>川上では、ひとつの音に意味がつめこまれている</h3>
<p>音がたくさん消えた分、ちがう語がぶつかりました。川上の人は前後の話で聞き分けます。</p>
<ul class="hi-odd" id="hi-mg"></ul>
</div>`;
    const $ = i => root.querySelector('#hi-' + i);

    let proto, label, timer;
    const drawTree = () => {
      clearInterval(timer); timer = 0; $('play').textContent = '一段ずつ見る';
      const T = Object.fromEntries(LG.map(l => [l, steps(l, proto)]));
      $('tree').className = 'hi-tree';
      $('tree').innerHTML = `<div class="hi-top"><span class="hi-sub">約2000年前${label ? `「${esc(label)}」` : ''}</span><b>*${esc(proto)}</b></div>
<svg class="hi-fork" viewBox="0 0 600 46" preserveAspectRatio="none" aria-hidden="true"><path d="M300 4V42M300 4C300 34 100 12 100 42M300 4C300 34 500 12 500 42"/></svg>
<div class="hi-cols">${LG.map(l => { const t = T[l], end = show(t.at(-1).form); return `<section class="hi-col"><h4>${LANGS[l].ja}</h4><ol>${t.slice(1).map((s, i) => `<li data-n="${i}"><button type="button" data-l="${l}" data-s="${s.step}" aria-pressed="false"><span>${ruleOf(l, s.step).ja}</span><b>${diff(show(t[i].form), show(s.form))}</b></button></li>`).join('') || '<li class="hi-sub">何も変わらなかった</li>'}</ol><div class="hi-end" data-n="end"><b lang="x-tiloven">${esc(end)}</b><span>${esc(kanaOf(l, end))}</span></div></section>`; }).join('')}</div>
<p class="hi-tell hi-sub" id="hi-tell">段をおすと、そこで何が起きたかが出ます。${/[áéíóú]/.test(show(T.river.at(-1).form)) ? '川上の ´ は高い声です。' : ''}</p>`;
      const c = cognates(proto), w = Object.fromEntries(LG.map(l => [l, show(T[l].at(-1).form)]));
      $('map').innerHTML = map(w, nm, label);
      root.querySelectorAll('.hi-chips [data-id]').forEach(b => b.setAttribute('aria-pressed', has(b.dataset.id) && lex.stem(b.dataset.id) === proto));
      return c;
    };
    const pick = e => { proto = lex.stem(e.id).replace(/-/g, ''); label = short(e); $('msg').textContent = ''; drawTree(); };
    const search = q => {
      q = q.trim(); if (!q) return;
      const hit = words.find(e => e.ja.includes(q)) || words.find(e => e.id === q || lex.form(e.id) === q.toLowerCase()) || (/[^\x00-\x7f]/.test(q) && words.find(e => e.ja.some(j => j.includes(q))));
      if (hit) return pick(hit);
      const p = q.toLowerCase().replace(/^\*/, '');
      if (!/^[a-z-]+$/.test(p)) return void ($('msg').textContent = `「${q}」は辞書に見つかりません。`);
      if (!validProto(p) || p.length > 14) return void ($('msg').textContent = '古い形に使えるのは p t k m n s h l r w y と a e i o u。子音は二つまで続けられ、wu と yi はありません。');
      proto = p.replace(/-/g, ''); label = ''; $('msg').textContent = '辞書にない形です。もしこの語があったら、こうなっていました。'; drawTree();
    };
    $('in').addEventListener('input', ev => { const q = ev.target.value.trim(); if (words.some(e => e.ja.includes(q)) || validProto(q)) search(q); });
    $('in').addEventListener('change', ev => search(ev.target.value));
    root.querySelector('.hi-chips').addEventListener('click', ev => { const id = ev.target.dataset.id; if (id) { $('in').value = ''; pick(lex.get(id)); } });
    $('tree').addEventListener('click', ev => {
      const b = ev.target.closest('[data-s]'); if (!b) return;
      $('tree').querySelectorAll('[data-s]').forEach(x => x.setAttribute('aria-pressed', x === b));
      const r = ruleOf(b.dataset.l, b.dataset.s); $('tell').textContent = `${r.ja}: ${r.about}。`;
    });
    $('play').addEventListener('click', () => {
      if (timer) return void drawTree();
      const items = [...$('tree').querySelectorAll('[data-n]')], max = Math.max(...items.map(x => +x.dataset.n || 0));
      items.forEach(x => x.classList.add('hi-hide')); $('tree').classList.add('hi-go'); $('play').textContent = '全部見せる';
      let n = 0;
      timer = setInterval(() => {
        if (!root.isConnected) return clearInterval(timer);
        items.filter(x => n > max ? x.dataset.n === 'end' : +x.dataset.n === n).forEach(x => { x.classList.remove('hi-hide'); x.classList.add('hi-new'); });
        if (n++ > max) { clearInterval(timer); timer = 0; $('play').textContent = 'もう一度見る'; }
      }, 900);
    });

    let doc = H.passages.find(p => p.id === 'log') || H.passages[0], era = doc.era;
    const drawDoc = () => {
      root.querySelectorAll('[data-p]').forEach(b => b.setAttribute('aria-pressed', b.dataset.p === doc.id));
      root.querySelectorAll('[data-e]').forEach(b => b.setAttribute('aria-pressed', b.dataset.e === era));
      const E = H.eras.find(e => e.id === era), home = H.eras.find(e => e.id === doc.era);
      const line = t => { // 今とちがう語に線
        const r = composeEra(lex, t, era); const old = new Set(r.tokens.filter(x => !x.punct && x.surface.toLowerCase() !== x.now.toLowerCase()).map(x => x.surface.toLowerCase()));
        return esc(r.text).replace(/[A-Za-z]+/g, w => old.has(w.toLowerCase()) ? `<i>${w}</i>` : w);
      };
      $('doc').innerHTML = `<h4>${esc(doc.title)}</h4><p class="hi-sub">${esc(doc.about)}</p><p><strong>${esc(E.ja)}の形。</strong>${era === doc.era ? '書かれたとき(言われたとき)のままです。' : `もとは${esc(home.ja)}のもの。`}${esc(E.about)}</p><dl>${doc.lines.map(l => `<dt>${line(l.t)}</dt><dd>${esc(l.ja)}</dd>`).join('')}</dl>`;
    };
    root.addEventListener('click', ev => {
      const b = ev.target.closest('[data-p],[data-e]'); if (!b) return;
      if (b.dataset.p) { doc = H.passages.find(p => p.id === b.dataset.p); era = doc.era; } else era = b.dataset.e;
      drawDoc();
    });

    const J = e => esc(short(e));
    const score = x => (x.there.pos === x.here.pos ? 0 : 1) + (/01_|core/.test(x.here._at || '') ? 0 : .5) + (/01_/.test(x.there._at || '') ? 0 : .5);
    const seen = new Set();
    const ff = ['isle', 'river'].flatMap(l => falseFriends(lex, l).sort((a, b) => score(a) - score(b)).filter(x => !seen.has(x.form) && seen.add(x.form)).slice(0, 5).map(x => `<li><b>${esc(x.form)}</b>${l === 'isle' ? '島' : '川上'}では「${J(x.there)}」。本土の人には「${J(x.here)}」に聞こえる</li>`));
    $('ff').innerHTML = ff.join('') || '<li>今の辞書には、まだ見つかっていません。</li>';
    const mg = mergers(lex, 'river').sort((a, b) => b.words.length - a.words.length || a.form.length - b.form.length).slice(0, 8);
    $('mg').innerHTML = mg.map(m => `<li><b>${esc(m.form)}</b>${m.words.map(J).join('、')}</li>`).join('');

    pick(lex.get(has(H.picks[0]) ? H.picks[0] : words[0].id)); drawDoc();
  },
};

function map(w, nm, label) {
  const spot = (x, y, l, place, cx = x, cy = y) => `<circle class="hi-dot" cx="${cx}" cy="${cy}" r="6"/><text class="hi-w" x="${x}" y="${y - 18}" font-size="34">${esc(w[l])}</text><text x="${x}" y="${y + 30}" font-size="18">${place}</text><text class="hi-s" x="${x}" y="${y + 52}" font-size="16">${esc(nm[l])}</text>`;
  return `<svg class="hi-map" viewBox="0 0 600 560" role="img" aria-label="${esc(label || '選んだ語')}の三つの形を置いた見取り図。沖の島々 ${esc(w.isle)}、本土の干潟 ${esc(w.main)}、川上 ${esc(w.river)}">
<path class="hi-land" d="M-4 -4H604V318C560 300 520 338 470 322C420 306 396 344 340 330C290 318 262 344 214 326C150 304 90 336 -4 300Z"/>
<path class="hi-flat" d="M0 336C90 366 150 336 214 356C262 372 300 350 344 362C400 374 430 340 474 354C530 370 560 336 600 350M30 362C110 388 170 364 230 382C300 398 390 380 440 374"/>
<path class="hi-riv" d="M452 -4C430 40 470 62 440 104C404 154 330 128 320 196C314 240 352 262 344 332"/>
<path class="hi-land" d="M36 470C30 414 130 402 176 410C246 420 262 506 178 528C112 538 48 526 36 470ZM300 500C300 482 340 476 356 490C368 504 342 518 322 516C308 514 300 510 300 500ZM410 446C414 434 440 432 446 444C448 456 414 460 410 446Z"/>
${spot(310, 62, 'river', '川上の村', 451, 62)}${spot(190, 244, 'main', '干潟の町')}${spot(146, 462, 'isle', '沖の島々')}</svg>`;
}

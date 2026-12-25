// 文字のページ: 字母表と書き順 / 名前を潮文字に / 砂に書く練習
import { GLYPHS } from '../glyphs.js';

const NS = 'http://www.w3.org/2000/svg';
const GROUPS = [
  ['波', '母音。潮線そのものが波になる', [['a', 'ア', 'くずれる波'], ['e', 'エ', '低いうねり'], ['i', 'イ', '三角波'], ['o', 'オ', '二つに分かれて、また合う流れ'], ['u', 'ウ', '潮だまり']]],
  ['舟底', 'くちびるの音。線の下に沈む', [['p', 'プ', '舟底ひとつ'], ['b', 'ブ', '舟底を二重に。にごる音は二本になる'], ['m', 'ム', '舟底を巻く。鼻の音は巻く'], ['v', 'ヴ', '水にゆれる影。息のもれる音は、s と同じくゆれる']]],
  ['葦', '歯ぐきの音。線の上に立つ', [['t', 'トゥ', '葦が一本'], ['d', 'ドゥ', '葦が二本'], ['n', 'ヌ', '穂先を巻く'], ['s', 'ス', '風にゆれる葦'], ['l', 'ル(舌先をつける)', '陸へなびく葦'], ['r', 'ル(舌先をはじく)', 'l を水に映した形']]],
  ['芽', '舌の中ほどの音。枝分かれする', [['ch', 'チ', '二つに開く芽'], ['sh', 'シュ', 'ゆれる芽'], ['y', 'イ(ヤ行)', '根。線の下へ分かれる']]],
  ['櫂', '舌の奥の音。線を貫く', [['k', 'ク', '櫂が一本'], ['g', 'グ', '櫂が二本'], ['ng', 'ング', '巻いた櫂と櫂。n と g の合字'], ['h', 'フ(息)', '線にふれない。息だけの音']]],
];
const INFO = Object.fromEntries(GROUPS.flatMap(([g, , l]) => l.map(([n, k, d]) => [n, { g, k, d }])));


const CSS = `
.sc-root{--sc-tide:"Tiloven Tide",serif}
.sc-root h2{font-size:clamp(24px,4vw,34px);line-height:1.2;margin:0 0 8px}.sc-root p{max-width:40em;margin:0 0 16px}
.sc-sec{margin:0 0 clamp(48px,8vw,88px)}
.sc-hero svg{display:block;width:100%;height:auto;max-height:46vh}
.sc-hero{margin:0 0 32px}
.sc-two{display:grid;gap:24px;grid-template-columns:minmax(0,1fr)}
@media(min-width:860px){.sc-two{grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr);gap:40px}.sc-big{position:sticky;top:80px;align-self:start}}
.sc-big{background:var(--surface);border-radius:6px;padding:16px 20px 20px;order:-1}
@media(min-width:860px){.sc-big{order:0}}
.sc-big svg{display:block;width:100%;height:230px}
.sc-big b{font-size:26px;margin-right:10px}.sc-big dl{margin:4px 0 14px}.sc-big dd{margin:0}
.sc-grp{margin:0 0 22px}.sc-grp h3{margin:0;font-size:18px}.sc-grp h3 span{font-weight:400;font-size:14px;color:var(--sub);margin-left:10px}
.sc-let{display:flex;flex-wrap:wrap;gap:4px;border-top:1px solid var(--line);margin-top:6px;padding-top:6px}
.sc-let button{all:unset;box-sizing:border-box;cursor:pointer;width:82px;text-align:center;padding:2px 0 8px;border-radius:6px;font-size:14px;color:var(--sub)}
.sc-let button svg{display:block;width:82px;height:82px}
.sc-let button:hover{background:var(--surface)}.sc-let button[aria-pressed=true]{background:var(--ink);color:var(--bg)}
.sc-root button:focus-visible,.sc-root input:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.sc-btn{font:inherit;font-size:15px;min-height:44px;padding:8px 16px;border:1px solid var(--ink);background:transparent;color:var(--ink);border-radius:6px;cursor:pointer}
.sc-btn.sc-main{background:var(--ink);color:var(--bg)}
.sc-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 12px}
.sc-root input[type=text]{font:inherit;font-size:18px;min-height:48px;padding:8px 12px;border:1px solid var(--ink);border-radius:6px;background:var(--bg);color:var(--ink);width:100%;max-width:420px}
.sc-row label{display:inline-flex;gap:8px;align-items:center;min-height:44px;cursor:pointer}.sc-row input[type=checkbox]{width:20px;height:20px;accent-color:var(--accent)}
.sc-name{background:var(--surface);border-radius:6px;padding:12px;margin:0 0 8px}.sc-name svg{display:block;width:100%;height:clamp(150px,32vw,280px)}
.sc-read{font-size:18px;margin:0 0 14px!important}.sc-read small{color:var(--sub);font-size:15px;margin-left:12px}
.sc-note{color:var(--sub);font-size:15px}
.sc-out img{display:block;max-width:100%;border-radius:6px;margin:8px 0}
.sc-sand{display:block;width:100%;height:clamp(240px,48vw,400px);border-radius:6px;touch-action:none;cursor:crosshair}
.sc-let button svg{max-width:100%}@media(max-width:520px){.sc-let{display:grid;grid-template-columns:repeat(6,minmax(0,1fr))}.sc-let button{width:auto}.sc-let button svg{width:100%;height:64px}}
.sc-num{display:flex;flex-wrap:wrap;gap:6px 18px;margin:0;padding:0;list-style:none}.sc-num li{text-align:center;font-size:14px;color:var(--sub);width:66px}.sc-num svg{display:block;width:66px;height:70px;color:var(--ink)}
`;

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const sv = (tag, at = {}) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
const btn = (text, on, cls = '') => { const b = el('button', 'sc-btn ' + cls, text); b.type = 'button'; b.onclick = on; return b; };

/** つづり → 字形の並び [{n, x}] と全体の幅。フォントの合字・語頭語尾の決まりと同じ */
export function layout(text) {
  const D = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
  const names = []; const words = text.split(/(\s+)/);
  for (const w of words) {
    if (!w) continue; if (/^\s+$/.test(w)) { names.push(null); continue; }
    const g = []; const s = w.toLowerCase();
    for (let i = 0; i < s.length;) {
      const cap = w[i] !== s[i]; let n, k = 1;
      if (/^(cch|ssh)/.test(s.slice(i))) { n = s.slice(i + 1, i + 3) + '_2'; k = 3; }
      else if (/^(ch|sh|ng)/.test(s.slice(i))) { n = s.slice(i, i + 2); k = 2; }
      else if (/^'[ptk]/.test(s.slice(i))) { n = 'sunk_' + s[i + 1]; k = 2; }
      else if (/[a-z]/.test(s[i]) && s[i] === s[i + 1] && s[i] !== 'c') { n = /[aeiou]/.test(s[i]) ? s[i] + s[i] : s[i] + '_2'; k = 2; }
      else if (/\d/.test(s[i])) n = D[+s[i]];
      else n = { "'": 'sunk', '.': 'period', ',': 'comma', '?': 'question', '!': 'exclam', '-': 'hyphen' }[s[i]] || s[i];
      if (GLYPHS[n]) g.push({ n: cap && GLYPHS[n + '.cap'] ? n + '.cap' : n, l: /[a-z']/.test(s[i]) });
      i += k;
    }
    g.forEach((q, i) => { if (q.l && !g[i - 1]?.l && !q.n.endsWith('.cap')) names.push('head'); names.push(q.n); if (q.l && !g[i + 1]?.l) names.push('tail'); });
  }
  let x = 0; const out = [];
  for (const n of names) { if (!n) { x += 260; continue; } out.push({ n, x }); x += GLYPHS[n].w; }
  return { glyphs: out, w: x };
}

let uid = 0;
/** 潮文字の SVG。anim: 書き順どおりになぞる */
export function drawText(text, { anim = false, pad = 60, color = 'currentColor', speed = 1500 } = {}) {
  const { glyphs, w } = typeof text === 'string' ? layout(text) : text;
  const svg = sv('svg', { viewBox: `${-pad} ${-600 - pad} ${w + pad * 2} ${1010 + pad * 2}`, role: 'img', 'aria-label': typeof text === 'string' ? text : '' });
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches; let delay = 0;
  if (anim && !still) speed = Math.max(speed, glyphs.reduce((s, { n }) => s + GLYPHS[n].s.reduce((q, t) => q + pathLen(t.c), 0), 0) / 3.6);   // 長い名前でも4秒ほどで書き終える
  for (const { n, x } of glyphs) {
    const g = GLYPHS[n], G = sv('g', { transform: `translate(${x} 0)` });
    if (anim && !still) {
      const id = 'sc-m' + ++uid, m = sv('mask', { id, maskUnits: 'userSpaceOnUse', x: -100, y: -800, width: g.w + 300, height: 1400 });
      for (const s of g.s) {
        const p = sv('path', { d: s.c, fill: 'none', stroke: '#fff', 'stroke-width': s.w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
        const len = pathLen(s.c), ms = Math.max(30, len / speed * 1000);
        p.setAttribute('stroke-dasharray', `${len} ${len + 200}`); p.setAttribute('stroke-dashoffset', len + 60);
        p.animate([{ strokeDashoffset: len + 60 }, { strokeDashoffset: 0 }], { duration: ms, delay, fill: 'forwards', easing: 'linear' }); delay += ms + (glyphs.length < 2 ? 120 : 0); m.append(p);
      }
      svg.append(m); G.setAttribute('mask', `url(#${id})`);
      const wrap = sv('g', { transform: `translate(${x} 0)` }); G.removeAttribute('transform'); m.remove(); wrap.append(m, G); svg.append(wrap);
    } else svg.append(G);
    G.append(sv('path', { d: g.d, fill: color }));
  }
  return svg;
}
function pathLen(d) { const p = d.slice(1).split('L').map(q => q.split(' ').map(Number)); let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return l; }

// ---- 名前の音をうつす ----
const KANA = (() => {
  const m = {}, rows = { '': 'アイウエオ', k: 'カキクケコ', g: 'ガギグゲゴ', s: 'サ_スセソ', t: 'タ_ツテト', d: 'ダ_ヅデド', n: 'ナニヌネノ', h: 'ハヒフヘホ', b: 'バビブベボ', p: 'パピプペポ', m: 'マミムメモ', r: 'ラリルレロ' };
  for (const c in rows) [...rows[c]].forEach((k, i) => { if (k !== '_') m[k] = c + 'aiueo'[i]; });
  Object.assign(m, { シ: 'shi', チ: 'chi', ザ: 'sa', ジ: 'di', ヂ: 'di', ズ: 'su', ゼ: 'se', ゾ: 'so', ヤ: 'ya', ユ: 'yu', ヨ: 'yo', ワ: 'va', ヲ: 'o', ヴ: 'vu', ン: 'n', ヰ: 'i', ヱ: 'e' });
  const y = { ャ: 'a', ュ: 'u', ョ: 'o', ェ: 'e' };
  for (const k of 'キギニヒビピミリジヂシチ') for (const s in y) { const b = m[k]; m[k + s] = k === 'シ' ? 'sh' + y[s] : k === 'チ' ? 'ch' + y[s] : b.slice(0, -1) + 'y' + y[s]; }
  const small = { ァ: 'a', ィ: 'i', ゥ: 'u', ェ: 'e', ォ: 'o' };
  for (const s in small) { m['ヴ' + s] = 'v' + small[s]; m['フ' + s] = 'h' + small[s]; m['ウ' + s] = 'v' + small[s]; m['テ' + s] = 't' + small[s]; m['デ' + s] = 'd' + small[s]; m['ツ' + s] = 't' + small[s]; m['ト' + s] = 't' + small[s]; m['ド' + s] = 'd' + small[s]; }
  return m;
})();
/** 名前(かな・ローマ字)→ ティロヴェンの音。sanal=true で「サナルの口」に寄せる。{text, notes} */
export function nameToTiloven(input, sanal = true) {
  const notes = []; const say = (c, t) => { if (c && !notes.includes(t)) notes.push(t); };
  const kata = input.normalize('NFKC').replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
  const unknown = /[一-鿿々]/.test(kata);
  const words = kata.split(/[\s・=＝]+/).filter(Boolean).map(w => {
    let o = '', geminate = false;
    for (let i = 0; i < w.length;) {
      if (w[i] === 'ッ') { geminate = true; i++; continue; }
      if (w[i] === 'ー') { if (/[aeiou]$/.test(o) && !/([aeiou])\1$/.test(o)) o += o.at(-1); i++; continue; }
      const k = KANA[w.slice(i, i + 2)] !== undefined && w[i + 1] ? w.slice(i, i + 2) : w[i];
      let r = KANA[k];
      if (r === undefined) r = /[A-Za-z']/.test(k) ? '\u0001' + k.toLowerCase() : '';
      if (geminate && r) { r = r[0] === '\u0001' ? r : r[0] + r; geminate = false; }
      o += r; i += k.length;
    }
    const latin = o.includes('\u0001'); o = o.replace(/\u0001/g, '').replace(/'/g, '');
    say(/[ザズゼゾ]/.test(w) || (latin && /z/.test(o)), 'z の音がないので s で受けます');
    say(/[ジヂ]/.test(w) || (latin && /j/.test(o)), 'ジの音は d で受けます');
    say(/ワ/.test(w) || (latin && /w/.test(o)), 'w は v になります。昔のことばに起きた変化と同じです');
    if (latin) {
      o = o.replace(/tch/g, 'cch').replace(/ph/g, 'h').replace(/th/g, 't').replace(/ck/g, 'k').replace(/ts/g, 't').replace(/qu/g, 'kv').replace(/q/g, 'k').replace(/x/g, 'ks').replace(/ji/g, 'di').replace(/j/g, 'dy').replace(/z/g, 's').replace(/f/g, 'h').replace(/w/g, 'v').replace(/c(?=[eiy])/g, 's').replace(/c(?!h)/g, 'k').replace(/si/g, 'shi').replace(/y(?![aeiou])/g, 'i');
    }
    o = o.replace(/ou/g, 'oo').replace(/([aeiou])\1+/g, '$1$1').replace(/yi/g, 'i').replace(/n(?=[pbm])/g, 'm');
    if (sanal) {
      const b = o;
      o = o.replace(/kk(?=[ie])/g, 'cch').replace(/(?<!s)k(?=[ie])/g, 'ch'); say(o !== b, 'k は i と e の前で ch になります');
      const c = o; o = o.replace(/nt/g, 'nd').replace(/mp/g, 'mb').replace(/n(?=k)/g, 'n').replace(/nk/g, 'ng').replace(/nch/g, 'nch'); say(o !== c, '鼻の音のあとの p t k はにごります');
      const m = o.match(/[^aeiou']([ptk])$|[aeiou]([ptk])$/); if (m) { o = o.slice(0, -1) + "'" + o.at(-1); say(true, `終わりの ${m[1] || m[2]} は沈む子音です。ふだんは聞こえず、線の下に影だけが残ります`); }
    }
    return o ? o[0].toUpperCase() + o.slice(1) : '';
  }).filter(Boolean);
  return { text: words.join(' '), notes, unknown };
}
const ROMA = { a: 0, i: 1, u: 2, e: 3, o: 4 };
const YOMI = { '': 'アイウエオ', p: 'パピプペポ', b: 'バビブベボ', t: ['タ', 'ティ', 'トゥ', 'テ', 'ト'], d: ['ダ', 'ディ', 'ドゥ', 'デ', 'ド'], k: 'カキクケコ', g: 'ガギグゲゴ', m: 'マミムメモ', n: 'ナニヌネノ', s: ['サ', 'スィ', 'ス', 'セ', 'ソ'], h: 'ハヒフヘホ', v: ['ヴァ', 'ヴィ', 'ヴ', 'ヴェ', 'ヴォ'], l: 'ラリルレロ', r: 'ラリルレロ', y: ['ヤ', 'イ', 'ユ', 'イェ', 'ヨ'], sh: ['シャ', 'シ', 'シュ', 'シェ', 'ショ'], ch: ['チャ', 'チ', 'チュ', 'チェ', 'チョ'] };
const CODA = { n: 'ン', m: 'ン', s: 'ス', l: 'ル', r: 'ル', k: 'ク', g: 'グ', t: 'ト', d: 'ド', p: 'プ', b: 'ブ', v: 'ヴ', h: '', sh: 'シュ', ch: 'チ', y: 'イ' };
function yomi(t) {
  return t.toLowerCase().replace(/'[ptk]/g, '').replace(/cch|ssh/g, x => 'ッ' + x.slice(1)).replace(/(ッ?)(sh|ch|[pbtdkgmnshvlry])?([aeiou])|(ch|sh|[a-z])/g, (_, q, c, v, coda) => v ? (q || '') + YOMI[c || ''][ROMA[v]] : (CODA[coda] ?? ''))
    .replace(/([アカガサタダナハバパマヤラャァ])ア/g, '$1ー').replace(/([オコゴソトドノホボポモヨロョォ])オ/g, '$1ー').replace(/([ウクグスヌフブプムユルュゥヴ])ウ/g, '$1ー').replace(/([エケゲセテデネヘベペメレェ])エ/g, '$1ー').replace(/([イキギシチニヒビピミリィ])イ/g, '$1ー');
}

function hexVar(node, name, fb) { const c = document.createElement('span'); c.style.color = `var(${name}, ${fb})`; node.append(c); const v = getComputedStyle(c).color; c.remove(); return v; }

function render(root, ctx = {}) {
  if (!document.getElementById('sc-css')) { const s = el('style'); s.id = 'sc-css'; s.textContent = CSS; document.head.append(s); }
  const R = el('div', 'sc-root'); root.append(R);

  // 冒頭
  const hero = el('div', 'sc-hero'); hero.append(drawText('Tiloven', { anim: true, pad: 20 })); R.append(hero);

  // 字母表
  const s1 = el('section', 'sc-sec'); R.append(s1);
  s1.append(el('h2', '', '潮文字は、濡れた砂に書いた字です'), el('p', '', '棒を引いたまま歩くと、線は切れません。その線を「潮線」と呼び、すべての字がこの上でつながります。母音は線そのものが波になり、子音は線の上か下に形を出します。口の同じところで作る音は、同じ形から始まります。'));
  const two = el('div', 'sc-two'), list = el('div'), big = el('div', 'sc-big'); two.append(list, big); s1.append(two);
  const stage = el('div'), cap = el('dl'), dt = el('dt'), dd = el('dd'); cap.append(dt, dd);
  const acts = el('div', 'sc-row'); big.append(stage, cap, acts);
  let cur = 'a';
  const show = n => {
    cur = n; const i = INFO[n]; const e = drawText({ glyphs: [{ n, x: 0 }], w: GLYPHS[n].w }, { anim: true, speed: 620, pad: 30 }); e.setAttribute('aria-label', n); stage.replaceChildren(e);
    dt.replaceChildren(el('b', '', n), document.createTextNode(i.k)); dd.textContent = `${i.g}の形。${i.d}。`;
    list.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.n === n));
  };
  acts.append(btn('もう一度書く', () => show(cur)));
  if (typeof ctx.speak === 'function') acts.append(btn('音を聞く', () => ctx.speak(/[aeiou]/.test(cur) ? cur : cur === 'ng' ? 'anga' : cur + 'a')));
  for (const [g, note, ls] of GROUPS) {
    const d = el('div', 'sc-grp'), h = el('h3', '', g), row = el('div', 'sc-let'); h.append(el('span', '', note)); d.append(h, row); list.append(d);
    for (const [n] of ls) { const b = el('button'); b.type = 'button'; b.dataset.n = n; const e = drawText({ glyphs: [{ n, x: 0 }], w: GLYPHS[n].w }, { pad: 0 }); e.removeAttribute('role'); e.setAttribute('aria-hidden', 'true'); b.append(e, document.createTextNode(n)); b.onclick = () => show(n); row.append(b); }
  }
  show('a');

  // 重ね・数
  const s2 = el('section', 'sc-sec'); R.append(s2);
  s2.append(el('h2', '', '重ねる、沈む、数える'), el('p', '', '長い母音には波のこだまが、重ねた子音にはさざ波がひとつ加わります。語の終わりで聞こえなくなった子音は、線の下に小さな影として書けます。ふだんは書かず、辞書や歌の本で使います。'));
  const strip = (items) => { const u = el('ul', 'sc-num'); for (const [t, l] of items) { const li = el('li'); li.append(drawText(t, { pad: 0 }), document.createTextNode(l)); u.append(li); } return u; };
  s2.append(strip([['aa', 'aa'], ['oo', 'oo'], ['uu', 'uu'], ['tt', 'tt'], ['mm', 'mm'], ["ya'k", '沈んだ k'], ["la't", '沈んだ t']]));
  const p = el('p', '', '数は指と指のあいだを数えたので、4 と 8 で区切れます。4 は手のひと覆い、8 は両手の輪、64 は渦です。'); p.style.marginTop = '24px'; s2.append(p);
  s2.append(strip([['0', '0'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5'], ['6', '6'], ['7', '7'], ['8', '8'], ['9', '64']]));

  // 名前
  const s3 = el('section', 'sc-sec'); R.append(s3);
  s3.append(el('h2', '', 'あなたの名前を潮文字で'), el('p', '', 'ひらがな、カタカナ、ローマ字で入れてください。'));
  const inp = el('input'); inp.type = 'text'; inp.id = 'sc-name-input'; inp.maxLength = 24; inp.autocomplete = 'off'; inp.setAttribute('aria-label', '名前'); inp.value = 'みなと';
  const chk = el('input'); chk.type = 'checkbox'; chk.id = 'sc-name-sanal'; chk.checked = true; const lab = el('label'); lab.append(chk, document.createTextNode('サナルの人が呼ぶ音にする'));
  const r1 = el('div', 'sc-row'), r2 = el('div', 'sc-row'); r1.append(inp); r2.append(lab);
  const box = el('div', 'sc-name'), read = el('p', 'sc-read'), note = el('p', 'sc-note'), out = el('div', 'sc-out'); let name = '';
  const upd = (anim) => {
    const r = nameToTiloven(inp.value, chk.checked); name = r.text; out.replaceChildren();
    if (!name) { box.replaceChildren(); read.textContent = ''; note.textContent = r.unknown ? '漢字は読みがなで入れてください。' : '名前を入れると、ここに出ます。'; return; }
    box.replaceChildren(drawText(name, { anim, pad: 30 }));
    read.replaceChildren(document.createTextNode(name), el('small', '', yomi(name))); note.textContent = (r.unknown ? '漢字は読みがなで入れてください。' : '') + (chk.checked && r.notes.length ? r.notes.join('。') + '。' : '');
  };
  inp.oninput = () => upd(false); inp.onchange = () => upd(true); chk.onchange = () => upd(true);
  const svgText = () => { const e = drawText(name, { pad: 80, color: '#17272d' }); e.setAttribute('xmlns', NS); return new XMLSerializer().serializeToString(e); };
  const offer = (href, file, img) => { const a = el('a', '', file + ' を保存'); a.href = href; a.download = file; const w = [a]; if (img) w.unshift(img, el('p', 'sc-note', '保存できないときは、画像を長押し(右クリック)してください。')); out.replaceChildren(...w); try { a.click(); } catch {} };
  const png = () => {
    const { glyphs, w } = layout(name), pad = 160, k = Math.min(1.2, 4000 / (w + pad * 2)), c = el('canvas'); c.width = (w + pad * 2) * k; c.height = (1010 + pad * 2) * k; const x = c.getContext('2d');
    x.fillStyle = '#e4e8e7'; x.fillRect(0, 0, c.width, c.height); x.scale(k, k); x.translate(pad, 600 + pad); x.fillStyle = '#17272d';
    for (const g of glyphs) { x.save(); x.translate(g.x, 0); x.fill(new Path2D(GLYPHS[g.n].d)); x.restore(); }
    const u = c.toDataURL('image/png'), i = el('img'); i.src = u; i.alt = name; offer(u, `tiloven-${name.replace(/[^A-Za-z]/g, '')}.png`, i);
  };
  const r3 = el('div', 'sc-row');
  r3.append(btn('もう一度書く', () => upd(true)), btn('画像にする', () => name && png(), 'sc-main'), btn('SVG にする', () => name && offer('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText()), `tiloven-${name.replace(/[^A-Za-z]/g, '')}.svg`)), btn('砂に書く', () => { if (name) { setModel(name.split(' ')[0]); s4.scrollIntoView({ behavior: 'smooth' }); } }));
  if (typeof ctx.speak === 'function') r3.append(btn('音を聞く', () => name && ctx.speak(name.replace(/'[ptk]/g, ''))));
  s3.append(r1, r2, box, read, note, r3, out);

  // 砂に書く
  const s4 = el('section', 'sc-sec'); R.append(s4);
  s4.append(el('h2', '', '砂に書いてみる'), el('p', '', 'うすい字の上を、指かマウスでなぞってください。左から右へ、潮線を先に引いて、そのあと上下の形を足します。'));
  const words = ['ven', 'ya', 'omal', 'tiloven', 'sanal', 'nava']; const mean = { ven: '潮', ya: '水', omal: '愛する', tiloven: '潮のことば', sanal: '干潟', nava: '舟' };
  const pick = el('div', 'sc-row'), sand = el('canvas', 'sc-sand'); sand.setAttribute('aria-label', '砂に書く練習面'); let model = 'ven', ghost = true, strokes = [], live = null;
  const tools = el('div', 'sc-row');
  tools.append(btn('ひと筆もどす', () => { strokes.pop(); paint(); }), btn('潮で消す', wash, 'sc-main'), btn('手本を出す・隠す', () => { ghost = !ghost; paint(); }));
  s4.append(pick, sand, tools); tools.style.marginTop = '10px';
  for (const w of words) pick.append(btn(`${w} ${mean[w]}`, () => setModel(w)));
  const X = sand.getContext('2d'); let W = 0, H = 0, grain = null, dpr = 1;
  function setModel(w) { model = w.toLowerCase(); strokes = []; ghost = true; paint(); }
  function size() {
    const b = sand.getBoundingClientRect(); if (!b.width) return; dpr = Math.min(devicePixelRatio || 1, 2); W = b.width; H = b.height; sand.width = W * dpr; sand.height = H * dpr;
    grain = document.createElement('canvas'); grain.width = grain.height = 256; const g = grain.getContext('2d'), d = g.createImageData(256, 256);
    for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() < .5 ? 0 : 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = Math.random() ** 3 * 34; } g.putImageData(d, 0, 0); paint();
  }
  function curve(s, dx, dy, w, col) {
    X.strokeStyle = col; X.lineWidth = w; X.lineCap = X.lineJoin = 'round'; X.beginPath(); X.moveTo(s[0][0] + dx, s[0][1] + dy);
    if (s.length === 1) X.lineTo(s[0][0] + dx + .1, s[0][1] + dy);
    for (let i = 1; i < s.length; i++) { const m = [(s[i - 1][0] + s[i][0]) / 2, (s[i - 1][1] + s[i][1]) / 2]; X.quadraticCurveTo(s[i - 1][0] + dx, s[i - 1][1] + dy, m[0] + dx, m[1] + dy); } X.stroke();
  }
  function paint(tide = -1) {
    if (!W) return; X.setTransform(dpr, 0, 0, dpr, 0, 0);
    const g = X.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#a99f8f'); g.addColorStop(1, '#887f73'); X.fillStyle = g; X.fillRect(0, 0, W, H); X.fillStyle = X.createPattern(grain, 'repeat'); X.fillRect(0, 0, W, H);
    if (ghost) { const { glyphs, w } = layout(model), k = Math.min((W - 40) / w, (H - 30) / 1010); X.save(); X.translate((W - w * k) / 2, (H - 1010 * k) / 2 + 600 * k); X.scale(k, k); X.fillStyle = 'rgba(255,250,240,.26)'; const all = new Path2D(); for (const q of glyphs) all.addPath(new Path2D(GLYPHS[q.n].d), { e: q.x }); X.fill(all); X.restore(); }
    const lw = Math.max(9, H * .032);
    for (const s of strokes) curve(s, 1.6, 2, lw + 5, 'rgba(236,226,208,.75)');   // 盛り上がった縁
    for (const s of strokes) curve(s, 0, 0, lw, '#4c443b');                        // 溝
    for (const s of strokes) curve(s, 1, 1.6, lw * .5, 'rgba(120,108,94,.55)');     // 溝の底
    if (tide >= 0) { X.fillStyle = 'rgba(96,130,138,.9)'; X.beginPath(); X.moveTo(0, H); for (let x = 0; x <= W; x += 8) X.lineTo(x, H - tide * (H + 40) + Math.sin(x / 38) * 9); X.lineTo(W, H); X.fill(); }
  }
  function wash() {
    if (!strokes.length) return; if (matchMedia('(prefers-reduced-motion: reduce)').matches) { strokes = []; return paint(); }
    const t0 = performance.now(); let cleared = false;
    requestAnimationFrame(function f(t) { const u = Math.min(1, Math.max(0, (t - t0) / 1300)); if (u > .5 && !cleared) { strokes = []; cleared = true; } paint(Math.sin(u * Math.PI)); if (u < 1 && sand.isConnected) requestAnimationFrame(f); else paint(); });
  }
  const at = e => { const b = sand.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  sand.onpointerdown = e => { e.preventDefault(); try { sand.setPointerCapture(e.pointerId); } catch {} live = [at(e)]; strokes.push(live); paint(); };
  sand.onpointermove = e => { if (!live) return; for (const q of e.getCoalescedEvents?.() || [e]) live.push(at(q)); paint(); };
  sand.onpointerup = sand.onpointercancel = () => { live = null; };
  const ro = new ResizeObserver(() => { if (!sand.isConnected) return ro.disconnect(); const w = sand.getBoundingClientRect().width; if (Math.abs(w - W) > 1) { strokes = []; size(); } }); ro.observe(sand);
  upd(true);
}
export default { id: 'script', title: '文字', render };

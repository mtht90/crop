import { Lexicon, Parser } from '../engine/morph.js';
import { kana } from '../engine/phon.js';
import { h, line, closePop, mode } from './ui.js';
import home from './views/home.js';
import dictionary from './views/dictionary.js';
import compose from './views/compose.js';
import read from './views/read.js';
import grammar from './views/grammar.js';
import learn from './views/learn.js';

const root = document.getElementById('view'), nav = document.getElementById('nav');
const load = async n => { const r = await fetch(new URL(`./data/${n}.json`, import.meta.url)); if (!r.ok) throw new Error(`${n}.json を読めません(${r.status})`); return r.json(); };
const hira = s => s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 96));

async function boot() {
  const [words, texts, lessons, sections, [mani]] = await Promise.all(['lexicon', 'texts', 'lessons', 'grammar', 'manifest'].map(load));
  if (mani.font) { // フォントは後から届いてもよい
    const f = new FontFace('Tiloven Tide', `url("${new URL('../fonts/' + mani.font, import.meta.url)}")`, { display: 'swap', weight: '400' });
    if (mani.bold) document.fonts.add(new FontFace('Tiloven Tide', `url("${new URL('../fonts/' + mani.bold, import.meta.url)}")`, { display: 'swap', weight: '700' }));
    document.fonts.add(f); f.load().then(() => document.documentElement.classList.add('has-tide'), () => {});
  }
  const lex = new Lexicon(words); let parser, voice, index, idle = 0;
  if (mani.voice) voice = await import('../engine/voice.js').catch(() => null);
  const extra = (await Promise.all(mani.views.map(v => import(`./views/${v}.js`).then(m => m.default, () => null)))).filter(Boolean);
  const views = [home, dictionary, compose, read, grammar, learn, ...extra];

  const ctx = {
    lex, texts, lessons, grammar: sections, words, canSpeak: !!voice?.speak,
    get parser() { return parser ||= new Parser(lex); },
    line: (t, ja, o) => line(ctx, t, ja, o),
    async speak(text, o) { if (!voice) return; try { return await voice.speak(text, o); } catch (e) { console.warn('読み上げできません', e); } },
    hush() { voice?.stop?.(); },
    go(v) { if (location.hash === '#' + v) route(); else location.hash = v; },
    openWord(id) { ctx.go('w-' + id.replace(/_/g, '-')); },
    /** 日本語・綴り・かな・変化形で引く */
    search(q, within = words) {
      index ||= new Map(words.map(e => { const f = lex.form(e.id); return [e.id, { f, k: kana(f), ja: e.ja.map(j => hira(j.replace(/^〜/, ''))) }]; }));
      const s = q.trim().toLowerCase(), k = hira(s), hits = [];
      const latin = /^[a-z]+$/.test(s), inf = latin && s.length > 1 ? new Set(ctx.parser.lookup(s).map(a => a.id)) : new Set();
      for (const e of within) {
        const x = index.get(e.id); let r = 99;
        if (x.f === s || x.ja.includes(k) || x.k === k) r = 0;
        else if (inf.has(e.id)) r = 1;
        else if (latin ? x.f.startsWith(s) : x.ja.some(j => j.startsWith(k)) || x.k.startsWith(k)) r = 2;
        else if (latin ? x.f.includes(s) : x.ja.some(j => j.includes(k))) r = 3;
        else if (!latin && k.length > 1 && x.k.includes(k)) r = 4;
        else if (!latin && k.length > 1 && e.note && hira(e.note).includes(k)) r = 5;
        if (r < 99) hits.push([r, e]);
      }
      return hits.sort((a, b) => a[0] - b[0]).map(x => x[1]);
    },
  };
  mode.set(mode.get());
  for (const v of views.slice(1)) nav.append(h('a', { href: '#' + v.id }, v.title));

  let current, clean;
  function route() {
    closePop(); ctx.hush();
    const raw = decodeURIComponent(location.hash.slice(1)); let id = raw || 'home', param = null;
    if (raw === 'main-view') return root.focus();
    const m = raw.match(/^([wrl])-(.+)$/);
    if (m) { id = { w: 'dictionary', r: 'read', l: 'learn' }[m[1]]; param = m[2]; }
    const v = views.find(x => x.id === id) || home;
    if (param && v === dictionary) param = lex.map.has(param.replace(/-/g, '_')) ? param.replace(/-/g, '_') : null;
    for (const a of nav.children) { if (a.hash === '#' + v.id) { a.setAttribute('aria-current', 'page'); if (nav.scrollWidth > nav.clientWidth) nav.scrollLeft = a.offsetLeft - nav.offsetLeft - 40; } else a.removeAttribute('aria-current'); }
    document.title = v === home ? 'ティロヴェン' : `${v.title} ティロヴェン`;
    if (v === current && v.update) return v.update(param);
    clean?.(); current = v; clean = null; root.replaceChildren(); root.className = 'v-' + v.id;
    try { clean = v.render(root, ctx, param); if (typeof clean !== 'function') clean = null; }
    catch (e) { console.error(e); root.append(h('p.loading', null, `このページを表示できませんでした。${e.message}`)); }
    scrollTo(0, 0);
  }
  addEventListener('hashchange', route);
  document.getElementById('skip').addEventListener('click', e => { e.preventDefault(); root.focus(); });
  route(); (self.requestIdleCallback || setTimeout)(() => ctx.search('あ'), { timeout: 1500 });
}
boot().catch(e => { console.error(e); document.getElementById('loading').textContent = `読み込めませんでした。${e.message}`; });

import { Viewer3D, guessMap, MAP_KINDS, MAP_LABEL, TEX_EXT, MODEL_EXT } from './viewer3d.js';
import { ART, url as aurl, urlWithExt, json as ajson, img as aimg } from './assets.js';

const $ = (s, el = document) => el.querySelector(s);
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
};
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtSize = (b) => !b ? '' : b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';
const extOf = (u) => (u.split('?')[0].split('.').pop() || '').toLowerCase();
const IMG = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif'];
const AUD = ['ogg', 'wav', 'mp3', 'flac', 'opus', 'm4a'];
const toast = (msg) => { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 1600); };
const copy = async (txt, msg = 'コピーしました') => { try { await navigator.clipboard.writeText(txt); toast(msg); } catch { prompt('コピーしてください', txt); } };
const download = (url, name) => { const a = h('a', { href: url, download: name || '' }); document.body.append(a); a.click(); a.remove(); };
const enc = (p) => p.split('/').map(encodeURIComponent).join('/');

const cache = {};
const getJSON = async (p) => (cache[p] ??= fetch(p).then((r) => { if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); }));

// ------------------------------------------------------------------ state
const TABS = [
  ['textures', 'テクスチャ (PBR)'], ['hdris', 'HDRI・空'], ['models', '3Dモデル'], ['sprites', '2D・スプライト'],
  ['audio', '効果音・BGM'], ['icons', 'アイコン'], ['fonts', 'フォント'], ['palettes', 'カラーパレット'],
  ['sources', '入手先リンク集'], ['help', '使い方・ライセンス'],
];
const S = { tab: 'textures', q: '', localOnly: false, src: 'all', cat: 'all', kind: 'all', page: 1, pack: null,
  iconSet: 'game-icons', iconColor: '#e7e9ee', iconSize: 40, fontText: 'あのイーハトーヴォのすきとおった風 Game Over 1234', fontSize: 36, fontCat: 'all',
  price: 'all', cell: 170, bg: 'checker' };
const PAGE = 240;

function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  if (p.get('tab') && TABS.some((t) => t[0] === p.get('tab'))) S.tab = p.get('tab');
  S.pack = p.get('pack');
}
function writeHash() {
  const p = new URLSearchParams({ tab: S.tab });
  if (S.pack) p.set('pack', S.pack);
  history.replaceState(null, '', '#' + p);
}

// ------------------------------------------------------------------ viewer
const viewerEl = $('#viewer');
let V = null;
const view3d = () => (V ??= new Viewer3D($('#c3d'), (s) => { const st = $('#vstatus'); st.hidden = !s; st.textContent = s; }));
function openViewer(flat = false) {
  viewerEl.classList.add('open');
  $('#flat').classList.toggle('show', flat);
  $('#flat').innerHTML = '';
  $('#c3d').style.visibility = flat ? 'hidden' : 'visible';
  if (!flat) { const v = view3d(); v.active = true; v.resize(); }
  $('#vside').innerHTML = '';
  return $('#vside');
}
function closeViewer() {
  viewerEl.classList.remove('open');
  if (V) V.active = false;
  $('#flat').innerHTML = '';
  document.querySelectorAll('#vside audio').forEach((a) => a.pause());
}
$('#vclose').onclick = closeViewer;
viewerEl.addEventListener('click', (e) => { if (e.target === viewerEl) closeViewer(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeViewer(); });

const ctl = (label, min, max, step, val, fn) => {
  const out = h('span', {}, String(val));
  const inp = h('input', { type: 'range', min, max, step, value: val, oninput: (e) => { out.textContent = e.target.value; fn(+e.target.value); } });
  return h('label', { class: 'ctl' }, label, inp, out);
};
const seg = (opts, cur, fn) => {
  const row = h('div', { class: 'row' });
  for (const [v, l] of opts) row.append(h('button', { class: v === cur ? 'on' : '', onclick: (e) => { row.querySelectorAll('button').forEach((b) => b.classList.remove('on')); e.target.classList.add('on'); fn(v); } }, l));
  return row;
};
const sec = (title, ...kids) => h('div', { class: 'sec' }, h('b', {}, title), ...kids);
const infoHead = (it) => [
  h('h2', {}, it.name),
  h('div', { class: 'sub' }, [it.src, it.cat, it.kind].filter(Boolean).join(' / ')),
  h('div', { class: 'row' },
    h('span', { class: 'badge lic' }, 'ライセンス: ' + (it.license || '?')),
    it.author ? h('span', { class: 'sub' }, '作者: ' + it.author) : null),
  it.page ? h('a', { href: it.page, target: '_blank', rel: 'noopener' }, '配布元ページを開く ↗') : null,
];

// ---------- texture viewer
const PH_MAP = { color: ['Diffuse', 'diff_png'], normal: ['nor_gl'], roughness: ['Rough'], metalness: ['Metal'], ao: ['AO'], displacement: ['Displacement'], arm: [] };
async function phFiles(id) { return getJSON('https://api.polyhaven.com/files/' + id); }
const phPick = (node, res) => { if (!node) return null; const r = node[res] || node[Object.keys(node).sort().pop()]; return r?.jpg?.url || r?.png?.url || r?.exr?.url || null; };

async function openTexture(it) {
  const side = openViewer(false);
  const v = view3d();
  v.useStudio(); v.setBackground('dark');
  side.append(...infoHead(it));
  const mapsBox = h('div', { class: 'maps' });
  const flatBtn = h('button', { onclick: () => { $('#flat').classList.remove('show'); $('#c3d').style.visibility = 'visible'; } }, '3D表示に戻る');
  let maps = {};
  const showMaps = () => {
    mapsBox.innerHTML = '';
    for (const k of MAP_KINDS) if (maps[k]) {
      const src = Array.isArray(maps[k]) ? maps[k][0] : maps[k];
      mapsBox.append(h('div', { class: 'm', title: 'クリックで2D表示(3x3タイル)', onclick: () => showFlatTile(src, k) },
        IMG.includes(extOf(Array.isArray(maps[k]) ? maps[k][1] : src)) ? h('img', { src, loading: 'lazy' }) : h('div', { style: { aspectRatio: 1, background: '#222', borderRadius: '6px', display: 'grid', placeItems: 'center' } }, extOf(Array.isArray(maps[k]) ? maps[k][1] : src)),
        MAP_LABEL[k]));
    }
  };
  const load = async () => { await v.showMaterial(maps, it.name); showMaps(); };

  if (it.local) {
    maps = Object.fromEntries(await Promise.all(Object.entries(it.local.maps).map(async ([k, p]) => [k, [await aurl(p), p]])));
    await load();
  } else if (it.src === 'polyhaven') {
    let res = '1k';
    const resSel = seg([['1k', '1K'], ['2k', '2K'], ['4k', '4K']], res, async (r) => { res = r; await fromPH(); });
    side.append(sec('解像度 (Poly Haven から直接読み込み)', resSel));
    const fromPH = async () => {
      try {
        const f = await phFiles(it.id);
        maps = {};
        for (const [k, keys] of Object.entries(PH_MAP)) for (const key of keys) { const u = phPick(f[key], res); if (u) { maps[k] = u; break; } }
        if (!maps.roughness && !maps.metalness && f.arm) maps.arm = phPick(f.arm, res);
        await load();
        dlBox.innerHTML = '';
        for (const [k, u] of Object.entries(maps)) dlBox.append(h('a', { href: u, target: '_blank', rel: 'noopener' }, MAP_LABEL[k] + ' ' + res.toUpperCase()));
        dlBox.append(h('a', { href: it.page, target: '_blank' }, '8Kまで / blend / gltf は配布元で'));
      } catch (e) { v.status('読み込み失敗: ' + e.message); }
    };
    var dlBox = h('div', { class: 'dl' });
    await fromPH();
    side.append(sec('ダウンロード', dlBox));
  } else {
    // ambientCG online-only: show the rendered preview and the zip links
    $('#flat').classList.add('show'); $('#c3d').style.visibility = 'hidden';
    $('#flat').append(h('img', { src: it.thumb.replace('256-JPG-242424', '1024-JPG-242424') }));
    side.append(h('div', { class: 'sub' }, 'この素材はリポジトリ未収録(オンライン一覧)です。zip をダウンロードして下の「自分のテクスチャを試す」に放り込めば 3D で確認できます。'));
  }
  if (it.dl?.length) side.append(sec('ダウンロード (zip)', h('div', { class: 'dl' }, it.dl.filter((d) => /JPG|PNG|^\d+K$/.test(d[0])).slice(0, 10).map((d) => h('a', { href: d[2], target: '_blank', rel: 'noopener' }, `${d[0]} (${fmtSize(d[1])})`)))));
  if (it.local && !ART) side.append(sec('収録ファイル', h('div', { class: 'dl' }, Object.entries(it.local.maps).map(([k, p]) => h('a', { href: enc(p), download: '' }, MAP_LABEL[k])))));

  side.append(sec('マップ (クリックで2D・タイル確認)', mapsBox, flatBtn));
  side.append(sec('形状', seg([['sphere', '球'], ['cube', '立方体'], ['plane', '板'], ['floor', '床'], ['cylinder', '円柱'], ['torus', 'トーラス']], v.params.shape, (s) => v.setParam('shape', s))));
  side.append(sec('調整',
    ctl('タイル数', 1, 12, 1, v.params.repeat, (x) => v.setParam('repeat', x)),
    ctl('高さ(変位)', 0, 0.3, 0.005, v.params.disp, (x) => v.setParam('disp', x)),
    ctl('ノーマル強さ', 0, 3, 0.05, v.params.normal, (x) => v.setParam('normal', x)),
    ctl('ラフネス倍率', 0, 2, 0.05, v.params.rough, (x) => v.setParam('rough', x)),
    ctl('メタル倍率', 0, 1, 0.05, v.params.metal, (x) => v.setParam('metal', x)),
    ctl('露出', 0.1, 3, 0.05, 1, (x) => v.setExposure(x)),
    h('label', { class: 'row sub' }, h('input', { type: 'checkbox', onchange: (e) => v.setParam('flipY', e.target.checked) }), 'ノーマルの緑チャンネルを反転 (DirectX形式のとき)'),
    h('label', { class: 'row sub' }, h('input', { type: 'checkbox', checked: v.autoRotate, onchange: (e) => (v.autoRotate = e.target.checked) }), '自動回転'),
  ));
  side.append(sec('背景・照明', seg([['dark', '暗'], ['light', '明'], ['black', '黒'], ['env', 'HDRI'], ['blur', 'HDRIぼかし']], 'dark', (m) => v.setBackground(m)),
    h('div', { class: 'row' }, h('button', { onclick: () => v.useStudio() }, 'スタジオ照明'), h('button', { onclick: randomHDRI }, 'ランダムな HDRI で照らす')),
    h('div', { class: 'sub' }, 'HDRI タブで「照明に使う」を押した空がここでも使われます')));
  side.append(sec('自分のテクスチャを試す', textureDrop(async (m) => { maps = m; await load(); })));
  side.append(h('button', { onclick: () => download(v.screenshot(), it.id + '.png') }, 'スクリーンショット保存'));
}

async function randomHDRI() {
  const loc = (await getJSON('catalog/hdris.json')).filter((x) => x.local);
  if (ART || !navigator.onLine) { const it = loc[Math.floor(Math.random() * loc.length)]; await view3d().showHDRI(await urlWithExt(it.local.file), it.name, { asEnvOnly: true }); return toast('HDRI: ' + it.name); }
  const list = (await getJSON('catalog/hdris.json')).filter((x) => x.src === 'polyhaven');
  const it = list[Math.floor(Math.random() * Math.min(200, list.length))];
  const f = await phFiles(it.id);
  await view3d().showHDRI(f.hdri['1k'].hdr.url, it.name, { asEnvOnly: true });
  toast('HDRI: ' + it.name);
}

function showFlatTile(src, kind) {
  const f = $('#flat');
  f.innerHTML = '';
  f.classList.add('show');
  $('#c3d').style.visibility = 'hidden';
  let n = 3;
  const box = h('div', { style: { width: '100%', height: '100%', backgroundImage: `url("${src}")`, backgroundRepeat: 'repeat', backgroundSize: `${100 / n}% ${100 / n}%` } });
  const tools = h('div', { style: { position: 'absolute', top: '10px', left: '10px', display: 'flex', gap: '6px' } },
    h('span', { class: 'badge' }, MAP_LABEL[kind] + ' — つなぎ目チェック'),
    ...[1, 2, 3, 4, 6].map((k) => h('button', { onclick: () => { n = k; box.style.backgroundSize = `${100 / n}% ${100 / n}%`; } }, k + 'x' + k)));
  f.append(box, tools);
}

// drop zone: classifies maps by file name
function textureDrop(onMaps) {
  const inp = h('input', { type: 'file', multiple: true, accept: TEX_EXT.map((e) => '.' + e).join(','), hidden: true });
  const d = h('div', { class: 'drop' }, 'ここに画像をドロップ (複数可) / クリックで選択', h('br'),
    h('small', {}, '対応: ' + TEX_EXT.join(' ') + ' ・ ファイル名から Color/Normal/Roughness/Metal/AO/Height/Opacity/Emission/ARM を自動判定'), inp);
  const handle = (files) => {
    const maps = {};
    const list = [...files].filter((f) => TEX_EXT.includes(extOf(f.name)));
    for (const f of list) { const k = guessMap(f.name) || (!maps.color ? 'color' : null); if (k && !maps[k]) maps[k] = [URL.createObjectURL(f), f.name]; }
    if (!Object.keys(maps).length) return toast('対応する画像がありません');
    toast(Object.keys(maps).map((k) => MAP_LABEL[k]).join(' / ') + ' を読み込みました');
    onMaps(maps);
  };
  d.onclick = () => inp.click();
  inp.onchange = () => handle(inp.files);
  d.ondragover = (e) => { e.preventDefault(); d.classList.add('over'); };
  d.ondragleave = () => d.classList.remove('over');
  d.ondrop = (e) => { e.preventDefault(); d.classList.remove('over'); handle(e.dataTransfer.files); };
  return d;
}

// ---------- HDRI viewer
async function openHDRI(it) {
  const side = openViewer(it.src === 'ambientcg' && !it.local);
  side.append(...infoHead(it));
  if (it.local) {
    const v = view3d();
    await v.showHDRI(await urlWithExt(it.local.file), it.name);
    side.append(sec('表示', seg([['env', '背景'], ['blur', 'ぼかし'], ['dark', '球のみ']], 'env', (m) => v.setBackground(m)), ctl('露出', 0.1, 3, 0.05, 1, (x) => v.setExposure(x))));
    side.append(h('div', { class: 'sub' }, '収録: 1K の .hdr。2K〜24K は配布元ページから。この HDRI はテクスチャ/3Dモデルのプレビューの照明にも使われます。'));
    if (!ART) side.append(h('a', { href: enc(it.local.file), download: '' }, '.hdr をダウンロード'));
  } else if (it.src === 'polyhaven') {
    const v = view3d();
    let res = '1k';
    const go = async () => { try { const f = await phFiles(it.id); await v.showHDRI(f.hdri[res].hdr.url, it.name); dl.innerHTML = ''; for (const r of ['1k', '2k', '4k', '8k']) if (f.hdri[r]) dl.append(h('a', { href: f.hdri[r].hdr.url, target: '_blank' }, `${r.toUpperCase()} .hdr (${fmtSize(f.hdri[r].hdr.size)})`)); if (f.tonemapped) dl.append(h('a', { href: f.tonemapped.url, target: '_blank' }, 'JPG(トーンマップ済)')); } catch (e) { v.status('失敗: ' + e.message); } };
    const dl = h('div', { class: 'dl' });
    side.append(sec('解像度', seg([['1k', '1K'], ['2k', '2K'], ['4k', '4K']], res, (r) => { res = r; go(); })));
    side.append(sec('表示', seg([['env', '背景'], ['blur', 'ぼかし'], ['dark', '球のみ']], 'env', (m) => v.setBackground(m)), ctl('露出', 0.1, 3, 0.05, 1, (x) => v.setExposure(x))));
    side.append(sec('ダウンロード', dl));
    side.append(h('div', { class: 'sub' }, 'この HDRI は、テクスチャ/3Dモデルのプレビューの照明としてそのまま使われます(スタジオ照明に戻すボタンあり)。'));
    await go();
  } else {
    $('#flat').append(h('img', { src: it.thumb.replace('256-JPG-242424', '1024-JPG-242424') }));
    side.append(sec('ダウンロード (zip: EXR/HDR + JPG)', h('div', { class: 'dl' }, (it.dl || []).map((d) => h('a', { href: d[2], target: '_blank' }, `${d[0]} (${fmtSize(d[1])})`)))));
  }
  side.append(sec('手持ちの HDR / EXR を試す', fileDrop(['hdr', 'exr', 'jpg', 'png'], async (files) => { const f = files[0]; $('#flat').classList.remove('show'); $('#c3d').style.visibility = 'visible'; await view3d().showHDRI(URL.createObjectURL(f) + '#.' + extOf(f.name), f.name); })));
}

function fileDrop(exts, onFiles, label = 'ここにファイルをドロップ / クリックで選択') {
  const inp = h('input', { type: 'file', multiple: true, hidden: true, accept: exts.map((e) => '.' + e).join(',') });
  const d = h('div', { class: 'drop' }, label, h('br'), h('small', {}, '対応: ' + exts.join(' ')), inp);
  d.onclick = () => inp.click();
  inp.onchange = () => onFiles([...inp.files]);
  d.ondragover = (e) => { e.preventDefault(); d.classList.add('over'); };
  d.ondragleave = () => d.classList.remove('over');
  d.ondrop = (e) => { e.preventDefault(); d.classList.remove('over'); onFiles([...e.dataTransfer.files]); };
  return d;
}

// ---------- model viewer
async function openModel(it) {
  if (it.linkOnly) {
    const side = openViewer(true);
    $('#flat').append(h('img', { src: it.thumb }));
    side.append(...infoHead(it), h('div', { class: 'sub' }, 'Quaternius のパックは配布元ページ(Google Drive 等)からダウンロードします。FBX / OBJ / glTF / Blend 入り、全て CC0。'));
    return;
  }
  const side = openViewer(false);
  const v = view3d();
  v.setBackground('dark');
  side.append(...infoHead(it));
  const animBox = h('div', { class: 'row' });
  const info = h('div', { class: 'sub' });
  const dl = h('div', { class: 'dl' });
  const show = async (url, name, opt) => {
    try {
      const r = await v.showModel(url, name, opt);
      info.textContent = `三角形 約 ${r.tris.toLocaleString()} 枚 / アニメーション ${r.clips.length} 個`;
      animBox.innerHTML = '';
      if (r.clips.length) animBox.append(h('select', { onchange: (e) => v.playClip(+e.target.value) }, r.clips.map((c, i) => h('option', { value: i }, c)), h('option', { value: -1 }, '(停止)')));
    } catch (e) { console.error(e); v.status('読み込み失敗: ' + (e.message || e)); }
  };
  if (it.local) { await show(await urlWithExt(it.local.file), it.local.file); if (!ART) dl.append(h('a', { href: enc(it.local.file), download: '' }, it.local.file.split('/').pop())); }
  else if (it.remote) { await show(it.remote, it.remote); dl.append(h('a', { href: it.remote, target: '_blank' }, 'GLB をダウンロード')); }
  else if (it.src === 'polyhaven') {
    let res = '1k';
    const go = async () => {
      const f = await phFiles(it.id);
      const g = f.gltf?.[res]?.gltf || f.gltf?.['1k']?.gltf;
      if (!g) return v.status('glTF がありません');
      const urlMap = {};
      for (const [k, x] of Object.entries(g.include || {})) urlMap[k] = x.url;
      await show(g.url, g.url, { urlMap });
      dl.innerHTML = '';
      dl.append(h('a', { href: g.url, target: '_blank' }, `glTF ${res}`));
      if (f.fbx?.[res]?.fbx) dl.append(h('a', { href: f.fbx[res].fbx.url, target: '_blank' }, `FBX ${res}`));
      if (f.blend?.[res]?.blend) dl.append(h('a', { href: f.blend[res].blend.url, target: '_blank' }, `Blend ${res}`));
      dl.append(h('div', { class: 'sub' }, 'glTF は .bin とテクスチャが別ファイルです。まとめて欲しいときは配布元ページから zip で。'));
    };
    side.append(sec('解像度 (Poly Haven から直接読み込み)', seg([['1k', '1K'], ['2k', '2K'], ['4k', '4K']], res, (r) => { res = r; go(); })));
    await go();
  }
  side.append(info, sec('アニメーション', animBox));
  side.append(sec('表示',
    seg([['dark', '暗'], ['light', '明'], ['env', 'HDRI'], ['blur', 'HDRIぼかし']], 'dark', (m) => v.setBackground(m)),
    h('div', { class: 'row' }, h('button', { onclick: () => v.useStudio() }, 'スタジオ照明'), h('button', { onclick: randomHDRI }, 'ランダムHDRI')),
    h('label', { class: 'row sub' }, h('input', { type: 'checkbox', onchange: (e) => v.setWireframe(e.target.checked) }), 'ワイヤーフレーム'),
    h('label', { class: 'row sub' }, h('input', { type: 'checkbox', checked: v.autoRotate, onchange: (e) => (v.autoRotate = e.target.checked) }), '自動回転'),
    ctl('露出', 0.1, 3, 0.05, 1, (x) => v.setExposure(x))));
  side.append(sec('ダウンロード', dl));
  side.append(sec('自分のモデルを試す', modelDrop(show)));
  side.append(h('button', { onclick: () => download(v.screenshot(), 'model.png') }, 'スクリーンショット保存'));
}

function modelDrop(show) {
  return fileDrop([...MODEL_EXT, 'bin', 'mtl', ...TEX_EXT], async (files) => {
    const map = {};
    for (const f of files) map[f.name.toLowerCase()] = URL.createObjectURL(f);
    const main = files.find((f) => MODEL_EXT.includes(extOf(f.name)));
    if (!main) return toast('モデルファイルがありません');
    await show(map[main.name.toLowerCase()], main.name, { files: map });
  }, 'モデル+テクスチャ等をまとめてドロップ (glTF の .bin や OBJ の .mtl も一緒に)');
}

// ---------- 2D image viewer with sprite-sheet slicer
function openImage(src, name, lic) {
  const side = openViewer(true);
  const f = $('#flat');
  let zoom = 1;
  const img = h('img', { src, class: 'pix', style: { maxWidth: 'none', maxHeight: 'none' } });
  const wrap = h('div', { class: 'bg-' + S.bg, style: { padding: '20px', display: 'inline-block' } }, img);
  f.style.alignItems = 'center';
  f.append(wrap);
  const fit = () => { const W = f.clientWidth - 60, H = f.clientHeight - 60; zoom = Math.max(1, Math.floor(Math.min(W / img.naturalWidth, H / img.naturalHeight))) || 1; if (img.naturalWidth * zoom > W) zoom = Math.min(W / img.naturalWidth, H / img.naturalHeight); apply(); };
  const apply = () => { img.style.width = img.naturalWidth * zoom + 'px'; zl.textContent = Math.round(zoom * 100) + '%'; };
  const zl = h('span', { class: 'sub' });
  img.onload = () => { fit(); dims.textContent = `${img.naturalWidth} × ${img.naturalHeight} px`; fw.value = fh.value = Math.min(img.naturalHeight, img.naturalWidth); };
  const dims = h('div', { class: 'sub' });
  side.append(h('h2', {}, name.split('/').pop()), dims, lic ? h('div', { class: 'sub' }, lic) : null,
    sec('ズーム', h('div', { class: 'row' }, ...[0.5, 1, 2, 4, 8].map((z) => h('button', { onclick: () => { zoom = z; apply(); } }, z + 'x')), h('button', { onclick: fit }, '合わせる'), zl)),
    sec('背景', seg([['checker', '市松'], ['dark', '暗'], ['light', '明'], ['green', '緑']], S.bg, (b) => { S.bg = b; wrap.className = 'bg-' + b; })),
    h('a', { href: src, download: '' }, 'この画像をダウンロード'));
  // sprite sheet animation
  const fw = h('input', { type: 'number', value: 32, min: 1, style: { width: '70px' } });
  const fh = h('input', { type: 'number', value: 32, min: 1, style: { width: '70px' } });
  const fps = h('input', { type: 'number', value: 8, min: 1, max: 60, style: { width: '60px' } });
  const row = h('input', { type: 'number', value: 0, min: 0, style: { width: '60px' } });
  const cv = h('canvas', { width: 128, height: 128 });
  let timer = null;
  const play = () => {
    clearInterval(timer);
    const w = +fw.value, hh = +fh.value, cols = Math.max(1, Math.floor(img.naturalWidth / w)), r = +row.value;
    const scale = Math.max(1, Math.floor(160 / Math.max(w, hh)));
    cv.width = w * scale; cv.height = hh * scale;
    const ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = false;
    let i = 0;
    timer = setInterval(() => { if (!viewerEl.classList.contains('open')) return clearInterval(timer); ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawImage(img, (i % cols) * w, r * hh, w, hh, 0, 0, cv.width, cv.height); i++; }, 1000 / +fps.value);
  };
  side.append(sec('スプライトシートをアニメ再生', h('div', { class: 'sheet' },
    h('div', { class: 'row sub' }, '1コマ 幅', fw, '高さ', fh), h('div', { class: 'row sub' }, '行', row, 'FPS', fps, h('button', { onclick: play }, '▶ 再生')), cv)));
}

// ------------------------------------------------------------------ grid helper
function grid(items, card, onOpen, { contain = false } = {}) {
  const wrap = h('div');
  const g = h('div', { class: 'grid', style: { '--cell': S.cell + 'px' } });
  wrap.append(h('div', { class: 'count' }, `${items.length.toLocaleString()} 件`), h('div', { style: { height: '8px' } }), g);
  let n = 0;
  const more = h('button', { class: 'more', onclick: () => add() }, 'もっと見る');
  const add = () => {
    const part = items.slice(n, n + PAGE);
    for (const it of part) { const c = card(it); c.classList.toggle('contain', contain); c.onclick = () => onOpen(it); g.append(c); }
    n += part.length;
    more.hidden = n >= items.length;
  };
  add();
  wrap.append(more);
  const io = new IntersectionObserver((es) => { if (es[0].isIntersecting && n < items.length) add(); }, { rootMargin: '800px' });
  io.observe(more);
  if (!items.length) wrap.append(h('div', { class: 'empty' }, '該当なし'));
  return wrap;
}
const card = (it, sub) => h('div', { class: 'card' },
  h('div', { class: 'im' }, it.thumb ? aimg(it.thumb, { loading: 'lazy', alt: '' }) : null,
    h('div', { class: 'badges' }, it.local ? h('span', { class: 'badge local' }, '収録') : null, it.stream || it.remote ? h('span', { class: 'badge live' }, 'ライブ') : null, it.linkOnly ? h('span', { class: 'badge' }, 'リンク') : null)),
  h('div', { class: 'meta' }, h('div', { class: 't' }, it.name), h('div', { class: 's' }, sub ?? [it.src, it.license].join(' · '))));

const match = (it, q) => !q || (it.name + ' ' + (it.id || '') + ' ' + (it.cat || '') + ' ' + (it.tags || []).join(' ') + ' ' + (it.author || '')).toLowerCase().includes(q);
const searchBox = (ph) => h('input', { type: 'search', class: 'grow', placeholder: ph, value: S.q, oninput: debounce((e) => { S.q = e.target.value; render(false); }, 250) });
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
const select = (opts, cur, fn) => h('select', { onchange: (e) => fn(e.target.value) }, opts.map(([v, l]) => h('option', { value: v, selected: v === cur }, l)));
const check = (label, cur, fn) => h('label', {}, h('input', { type: 'checkbox', checked: cur, onchange: (e) => fn(e.target.checked) }), label);
const sizeSlider = () => h('label', {}, 'サイズ', h('input', { type: 'range', min: 100, max: 320, value: S.cell, oninput: (e) => { S.cell = +e.target.value; document.querySelectorAll('.grid').forEach((g) => g.style.setProperty('--cell', S.cell + 'px')); } }));

// ------------------------------------------------------------------ tabs
const R = {};

R.textures = async (bar, main) => {
  const all = await getJSON('catalog/textures.json');
  const cats = [...new Set(all.map((x) => x.cat).filter(Boolean))].sort();
  bar.append(searchBox('検索 (例: wood, brick, 石, metal, grass…)'),
    select([['all', 'すべての配布元'], ['ambientcg', 'ambientCG'], ['polyhaven', 'Poly Haven']], S.src, (v) => { S.src = v; render(); }),
    select([['all', 'すべての種類'], ['Material', 'マテリアル'], ['texture', 'Poly Haven テクスチャ'], ['Decal', 'デカール'], ['Atlas', 'アトラス(葉など)'], ['Substance', 'Substance'], ['Terrain', '地形']], S.kind, (v) => { S.kind = v; render(); }),
    select([['all', 'すべてのカテゴリ'], ...cats.map((c) => [c, c])], S.cat, (v) => { S.cat = v; render(); }),
    check('収録済みのみ', S.localOnly, (v) => { S.localOnly = v; render(); }), sizeSlider());
  const q = S.q.toLowerCase();
  const items = all.filter((x) => (S.src === 'all' || x.src === S.src) && (S.kind === 'all' || x.kind === S.kind) && (S.cat === 'all' || x.cat === S.cat) && (!S.localOnly || x.local) && match(x, q));
  items.sort((a, b) => !!b.local - !!a.local);
  main.append(h('div', { class: 'sub', style: { marginBottom: '8px', color: 'var(--mute)' } }, '「収録」= このリポジトリに 1K のマップ一式あり / 「ライブ」= Poly Haven から 1K〜4K を直接読み込んでプレビュー / それ以外 = 一覧のみ(zip リンク)'));
  main.append(grid(items, (it) => card(it), openTexture));
};

R.hdris = async (bar, main) => {
  const all = await getJSON('catalog/hdris.json');
  bar.append(searchBox('検索 (例: sunset, indoor, sky, night, studio…)'),
    select([['all', 'すべて'], ['polyhaven', 'Poly Haven (ライブ表示)'], ['ambientcg', 'ambientCG']], S.src, (v) => { S.src = v; render(); }), sizeSlider());
  const q = S.q.toLowerCase();
  main.append(grid(all.filter((x) => (S.src === 'all' || x.src === S.src) && match(x, q)).sort((a, b) => !!b.local - !!a.local), (it) => card(it), openHDRI));
};

R.models = async (bar, main) => {
  const all = await getJSON('catalog/models.json');
  bar.append(searchBox('検索 (例: chair, tree, car, character, food…)'),
    select([['all', 'すべて'], ['polyhaven', 'Poly Haven (フォトリアル)'], ['opengameart', 'OpenGameArt (収録)'], ['khronos', 'Khronos glTF サンプル'], ['quaternius', 'Quaternius (CC0 パック)']], S.src, (v) => { S.src = v; render(); }),
    check('収録済みのみ', S.localOnly, (v) => { S.localOnly = v; render(); }),
    h('button', { onclick: () => { const side = openViewer(false); view3d().clear(); side.append(h('h2', {}, '自分のモデルを試す'), modelDrop((u, n, o) => view3d().showModel(u, n, o))); } }, '自分のモデルを開く'), sizeSlider());
  const q = S.q.toLowerCase();
  const items = all.filter((x) => (S.src === 'all' || x.src === S.src) && (!S.localOnly || x.local) && match(x, q));
  main.append(grid(items, (it) => card(it, it.src === 'opengameart' ? it.cat : null), openModel));
};

async function packList(bar, main, kinds, title) {
  const all = (await getJSON('catalog/oga.json')).filter((x) => kinds.includes(x.kind));
  if (S.pack) {
    const it = all.find((x) => x.id === S.pack);
    if (it) return packPage(main, it);
  }
  bar.append(searchBox('検索 (例: tileset, character, ui, explosion, rpg, 8bit…)'),
    check('収録済みのみ', S.localOnly, (v) => { S.localOnly = v; render(); }),
    kinds.length > 1 ? select([['all', 'すべて'], ...kinds.map((k) => [k, { '2d': '2D', texture: 'テクスチャ', sfx: '効果音', music: '音楽' }[k]])], S.kind, (v) => { S.kind = v; render(); }) : null,
    sizeSlider());
  const q = S.q.toLowerCase();
  const items = all.filter((x) => (S.kind === 'all' || x.kind === S.kind || !kinds.includes(S.kind)) && (!S.localOnly || x.local) && match(x, q));
  main.append(h('div', { class: 'sub', style: { marginBottom: '8px', color: 'var(--mute)' } }, title));
  main.append(grid(items, (it) => card(it, `${it.kind} · ${it.license}`), (it) => { S.pack = it.id; writeHash(); render(); scrollTo(0, 0); }));
}

function packPage(main, it) {
  const back = h('button', { onclick: () => { S.pack = null; writeHash(); render(); } }, '← 一覧へ戻る');
  const L = it.local || {};
  const aside = h('aside', {}, back, it.thumb ? aimg(it.thumb) : null, h('h2', {}, it.name),
    h('div', { class: 'sub' }, `${it.kind} · 作者: ${it.author || '?'}`),
    h('span', { class: 'badge lic' }, 'ライセンス: ' + it.license),
    h('div', { class: 'sub' }, /BY/.test(it.license) ? '※ 使うときは作者名とライセンスのクレジット表記が必要です' + (/SA/.test(it.license) ? '(SA: 改変物も同じライセンスで公開)' : '') : 'CC0: クレジット不要・改変/商用自由'),
    h('a', { href: it.page, target: '_blank', rel: 'noopener' }, 'OpenGameArt のページ ↗'),
    L.dir ? h('div', { class: 'sub' }, 'リポジトリ内: ', h('code', {}, L.dir)) : h('div', { class: 'sub' }, '未収録 — 配布元からダウンロードしてください'),
    sec('配布ファイル', h('div', { class: 'files' }, it.files.map(([n, s, u]) => h('a', { href: u, target: '_blank', rel: 'noopener' }, `${n} ${fmtSize(s)}`)))));
  const body = h('div');
  main.append(h('div', { class: 'pack' }, aside, body));
  const imgs = L.img || it.files.filter((f) => IMG.includes(extOf(f[0]))).map((f) => f[2]);
  const auds = L.audio || it.files.filter((f) => AUD.includes(extOf(f[0]))).map((f) => f[2]);
  const mods = L.model || [];
  if (imgs.length) {
    const g = h('div', { class: 'sprites', style: { '--cell': '96px' } });
    const tools = h('div', { class: 'row', style: { marginBottom: '10px' } },
      h('b', {}, `画像 ${imgs.length} 枚`), seg([['checker', '市松'], ['dark', '暗'], ['light', '明'], ['green', '緑']], S.bg, (b) => { S.bg = b; g.querySelectorAll('.sp').forEach((s) => (s.className = 'sp bg-' + b)); }),
      h('label', { class: 'sub' }, 'サイズ', h('input', { type: 'range', min: 48, max: 320, value: 96, oninput: (e) => g.style.setProperty('--cell', e.target.value + 'px') })),
      h('input', { type: 'search', placeholder: 'ファイル名で絞り込み', oninput: debounce((e) => fill(e.target.value.toLowerCase()), 200) }));
    let list = imgs, n = 0;
    const more = h('button', { class: 'more', onclick: () => add() }, 'もっと見る');
    const add = () => {
      for (const p of list.slice(n, n + 300)) { g.append(h('div', { class: 'sp bg-' + S.bg, title: p, onclick: async () => openImage(await aurl(p), p, it.license + ' / ' + (it.author || '')) }, aimg(p, { loading: 'lazy' }), h('span', {}, p.split('/').pop()))); }
      n += 300; more.hidden = n >= list.length;
    };
    const fill = (q) => { g.innerHTML = ''; n = 0; list = imgs.filter((p) => p.toLowerCase().includes(q)); add(); };
    body.append(tools, g, more);
    add();
    new IntersectionObserver((es) => es[0].isIntersecting && n < list.length && add(), { rootMargin: '600px' }).observe(more);
  }
  if (auds.length) {
    const list = h('div', { class: 'audio-list' });
    body.append(h('h3', {}, `音 ${auds.length} 個`), list);
    for (const p of auds.slice(0, 400)) {
      const au = h('audio', { controls: true, preload: 'none' });
      aurl(p).then((u) => (au.src = u)).catch(() => {});
      list.append(h('div', { class: 'au' }, h('span', {}, p.split('/').pop()), au, ART ? h('span') : h('a', { href: L.audio ? enc(p) : p, download: '' }, '保存')));
    }
  }
  if (mods.length) {
    body.append(h('h3', {}, `3Dモデル ${mods.length} 個 (クリックでプレビュー)`));
    const g = h('div', { class: 'row' });
    for (const p of mods.slice(0, 300)) g.append(h('button', { onclick: () => openModel({ name: p.split('/').pop(), src: 'opengameart', license: it.license, author: it.author, page: it.page, local: { file: p } }) }, p.split('/').pop()));
    body.append(g);
  }
  if (!imgs.length && !auds.length && !mods.length) body.append(h('div', { class: 'empty' }, 'プレビューできるファイルがありません(zip/rar のみ)。配布ファイルのリンクからダウンロードしてください。'));
}

R.sprites = (bar, main) => packList(bar, main, ['2d', 'texture'], 'OpenGameArt の人気 2D 素材・テクスチャ。「収録」= リポジトリにファイル一式あり(中の画像を全部プレビュー可)、それ以外は配布元のプレビュー画像とリンク。');
R.audio = (bar, main) => packList(bar, main, ['sfx', 'music'], 'OpenGameArt の人気効果音・BGM。「収録」はファイルを全部その場で再生可。未収録でも mp3/ogg 単体配布ならその場で再生できます。');

R.icons = async (bar, main) => {
  const sets = await getJSON('catalog/icons.json');
  const cur = sets.find((s) => s.prefix === S.iconSet) || sets[0];
  bar.append(searchBox('アイコン名で検索 (英語: sword, heart, home, user, coin…)'),
    select([['*', '★ 全セット横断検索'], ...sets.map((s) => [s.prefix, `${s.name} (${s.total}) ${s.license?.spdx || s.license?.title || ''}`])], S.iconSet, (v) => { S.iconSet = v; render(); }),
    h('label', {}, '色', h('input', { type: 'color', value: S.iconColor, oninput: (e) => { S.iconColor = e.target.value; main.style.setProperty('--icol', S.iconColor); } })),
    h('label', {}, 'サイズ', h('input', { type: 'range', min: 16, max: 96, value: S.iconSize, oninput: (e) => { S.iconSize = +e.target.value; main.style.setProperty('--isz', S.iconSize + 'px'); } })));
  main.style.setProperty('--icol', S.iconColor);
  main.style.setProperty('--isz', S.iconSize + 'px');
  const q = S.q.toLowerCase().trim();
  const targets = S.iconSet === '*' ? sets : [cur];
  if (S.iconSet === '*' && q.length < 2) { main.append(h('div', { class: 'empty' }, '全セット横断検索は 2 文字以上入力してください')); return; }
  const found = [];
  for (const s of targets) {
    const data = await (cache[s.file] ??= ajson(s.file));
    const names = [...Object.keys(data.icons), ...Object.keys(data.aliases || {})];
    for (const n of names) if (!q || n.includes(q)) found.push([s, data, n]);
    if (found.length > 6000) break;
  }
  const info = S.iconSet === '*' ? null : h('div', { class: 'sub', style: { color: 'var(--mute)', marginBottom: '8px' } },
    `${cur.name} — 作者: ${cur.author?.name || ''} / ライセンス: ${cur.license?.title || ''} `, cur.license?.url ? h('a', { href: cur.license.url, target: '_blank' }, '条文') : null,
    ' — クリックで SVG コピー・保存');
  if (info) main.append(info);
  main.append(h('div', { class: 'count' }, `${found.length.toLocaleString()} 個${found.length > 6000 ? '以上' : ''}`));
  const g = h('div', { class: 'icons', style: { marginTop: '8px' } });
  main.append(g);
  let n = 0;
  const more = h('button', { class: 'more', onclick: () => add() }, 'もっと見る');
  const add = () => {
    for (const [s, data, name] of found.slice(n, n + 400)) {
      const svg = iconSVG(data, name);
      if (!svg) continue;
      const el = h('div', { class: 'icon', title: `${s.prefix}:${name}`, html: svg });
      el.append(h('div', {}, name));
      el.onclick = () => openIcon(s, data, name);
      g.append(el);
    }
    n += 400; more.hidden = n >= found.length;
  };
  add();
  main.append(more);
  new IntersectionObserver((es) => es[0].isIntersecting && n < found.length && add(), { rootMargin: '800px' }).observe(more);
};

function iconSVG(data, name, size) {
  let icon = data.icons[name], extra = {};
  if (!icon && data.aliases?.[name]) { const a = data.aliases[name]; extra = a; icon = data.icons[a.parent]; }
  if (!icon) return null;
  const w = icon.width || extra.width || data.width || 16, hh = icon.height || extra.height || data.height || 16;
  const l = icon.left || data.left || 0, t = icon.top || data.top || 0;
  let body = icon.body;
  const flip = (icon.hFlip ^ !!extra.hFlip);
  if (flip) body = `<g transform="translate(${w + 2 * l} 0) scale(-1 1)">${body}</g>`;
  const sz = size ? ` width="${size}" height="${size}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${l} ${t} ${w} ${hh}"${sz}>${body}</svg>`;
}

function openIcon(s, data, name) {
  const side = openViewer(true);
  const color = S.iconColor;
  const svg = () => iconSVG(data, name, 512).replace(/currentColor/g, color);
  const prev = h('div', { html: svg(), style: { width: '60%', maxWidth: '420px', color } });
  $('#flat').append(prev);
  const toPNG = (px) => {
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = px; c.getContext('2d').drawImage(img, 0, 0, px, px); download(c.toDataURL('image/png'), `${s.prefix}-${name}-${px}.png`); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg());
  };
  side.append(h('h2', {}, name), h('div', { class: 'sub' }, `${s.name} (${s.prefix}) — ${s.license?.title || ''} / ${s.author?.name || ''}`),
    /BY/.test(s.license?.spdx || '') ? h('div', { class: 'sub' }, '※ CC-BY: 作者名のクレジット表記が必要') : null,
    sec('コピー', h('div', { class: 'row' }, h('button', { onclick: () => copy(iconSVG(data, name)) }, 'SVG (currentColor)'), h('button', { onclick: () => copy(svg()) }, 'SVG (この色)'), h('button', { onclick: () => copy(`${s.prefix}:${name}`) }, 'Iconify 名'))),
    sec('保存', h('div', { class: 'row' }, h('button', { onclick: () => download('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg()), `${s.prefix}-${name}.svg`) }, 'SVG'), ...[64, 128, 256, 512, 1024].map((px) => h('button', { onclick: () => toPNG(px) }, `PNG ${px}`)))));
}

R.fonts = async (bar, main) => {
  const fonts = await getJSON('catalog/fonts.json');
  const cats = [...new Set(fonts.map((f) => f.category))];
  bar.append(h('input', { type: 'text', class: 'grow', value: S.fontText, oninput: (e) => { S.fontText = e.target.value; main.querySelectorAll('.sample').forEach((s) => (s.textContent = S.fontText)); } }),
    select([['all', 'すべて'], ['jp', '日本語フォント'], ...cats.map((c) => [c, c])], S.fontCat, (v) => { S.fontCat = v; render(); }),
    h('label', {}, 'サイズ', h('input', { type: 'range', min: 12, max: 120, value: S.fontSize, oninput: (e) => { S.fontSize = +e.target.value; main.style.setProperty('--fsz', S.fontSize + 'px'); } })));
  main.style.setProperty('--fsz', S.fontSize + 'px');
  const list = h('div', { class: 'fonts' });
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { const css = e.target.dataset.css; if (!document.querySelector(`link[href="${css}"]`)) document.head.append(h('link', { rel: 'stylesheet', href: css })); io.unobserve(e.target); } }), { rootMargin: '400px' });
  for (const f of fonts.filter((f) => S.fontCat === 'all' || f.category === S.fontCat || (S.fontCat === 'jp' && f.category.startsWith('jp')))) {
    const el = h('div', { class: 'font', 'data-css': f.css },
      h('div', { class: 'h' }, h('b', {}, f.family), f.category, ' · ', f.license, ' · ウェイト ', f.weights.join('/'), ' · ',
        ART ? '' : h('a', { href: f.css.replace('font.css', ''), target: '_blank' }, 'ファイル'), ART ? '' : ' · ',
        h('a', { href: '#', onclick: (e) => { e.preventDefault(); copy(`font-family: '${f.family}';`); } }, 'CSS をコピー'), ' · ',
        h('a', { href: `https://fonts.google.com/specimen/${encodeURIComponent(f.family)}`, target: '_blank' }, 'Google Fonts ↗')),
      h('div', { class: 'sample', style: { fontFamily: `'${f.family}'` } }, S.fontText));
    list.append(el); io.observe(el);
  }
  main.append(h('div', { class: 'sub', style: { color: 'var(--mute)', marginBottom: '8px' } }, 'すべて SIL Open Font License など商用・ゲーム同梱OKのフォント。WOFF2 (Web用、日本語はサブセット分割) を収録。デスクトップ用 TTF は Google Fonts から。'), list);
};

R.palettes = async (bar, main) => {
  const pals = await getJSON('catalog/palettes.json');
  let nc = S.kind;
  bar.append(searchBox('パレット名・タグで検索 (例: pico, gameboy, nes, pastel…)'),
    select([['all', '色数すべて'], ['2-4', '2〜4色'], ['5-8', '5〜8色'], ['9-16', '9〜16色'], ['17-32', '17〜32色'], ['33-999', '33色以上']], nc, (v) => { S.kind = v; render(); }));
  const q = S.q.toLowerCase();
  const [lo, hi] = nc === 'all' ? [0, 999] : nc.split('-').map(Number);
  const g = h('div', { class: 'pals' });
  const items = pals.filter((p) => p.colors.length >= lo && p.colors.length <= hi && (!q || (p.name + ' ' + p.slug + ' ' + p.tags.join(' ')).toLowerCase().includes(q)));
  for (const p of items) {
    const file = (txt, ext, type = 'text/plain') => download(URL.createObjectURL(new Blob([txt], { type })), `${p.slug}.${ext}`);
    const png = () => { const c = document.createElement('canvas'); c.width = p.colors.length; c.height = 1; const x = c.getContext('2d'); p.colors.forEach((col, i) => { x.fillStyle = '#' + col; x.fillRect(i, 0, 1, 1); }); download(c.toDataURL(), `${p.slug}-1x.png`); };
    g.append(h('div', { class: 'pal' },
      h('div', { class: 'h' }, h('b', {}, p.name), `${p.colors.length}色`),
      h('div', { class: 'sw' }, p.colors.map((c) => h('i', { style: { background: '#' + c }, title: '#' + c, onclick: () => copy('#' + c, '#' + c + ' をコピー') }))),
      h('div', { class: 'h' },
        h('a', { href: `https://lospec.com/palette-list/${p.slug}`, target: '_blank' }, 'Lospec ↗'),
        h('span', {},
          h('a', { href: '#', onclick: (e) => { e.preventDefault(); copy(p.colors.map((c) => '#' + c).join(', ')); } }, 'HEXコピー'), ' ',
          h('a', { href: '#', onclick: (e) => { e.preventDefault(); file(p.colors.join('\n'), 'hex'); } }, '.hex'), ' ',
          h('a', { href: '#', onclick: (e) => { e.preventDefault(); file('GIMP Palette\nName: ' + p.name + '\nColumns: 8\n#\n' + p.colors.map((c) => { const n = parseInt(c, 16); return `${n >> 16 & 255}\t${n >> 8 & 255}\t${n & 255}\t#${c}`; }).join('\n'), 'gpl'); } }, '.gpl'), ' ',
          h('a', { href: '#', onclick: (e) => { e.preventDefault(); png(); } }, '.png')))));
  }
  main.append(h('div', { class: 'count' }, `${items.length} 件 (Lospec の人気上位 ${pals.length})`), h('div', { style: { height: '8px' } }), g);
};

R.sources = async (bar, main) => {
  const src = await getJSON('catalog/sources.json');
  const cats = [...new Set(src.map((s) => s.cat))];
  bar.append(searchBox('サイト名・説明で検索'),
    select([['all', 'すべてのジャンル'], ...cats.map((c) => [c, c])], S.cat, (v) => { S.cat = v; render(); }),
    select([['all', '価格すべて'], ['free', '無料'], ['free+paid', '無料+有料'], ['low', '低価格・バンドル']], S.price, (v) => { S.price = v; render(); }));
  const q = S.q.toLowerCase();
  const items = src.filter((s) => (S.cat === 'all' || s.cat === S.cat) && (S.price === 'all' || s.price === S.price) && (!q || (s.name + s.note + s.license + s.cat).toLowerCase().includes(q)));
  const P = { free: '無料', 'free+paid': '無料+有料', low: '低価格', sub: 'サブスク' };
  main.append(h('div', { class: 'sub', style: { color: 'var(--mute)', marginBottom: '8px' } }, `${items.length} サイト。ライセンスや価格は変わることがあるので、使う前に必ず各サイトの規約を確認してください。`),
    h('table', { class: 'src' }, h('thead', {}, h('tr', {}, h('th', {}, 'ジャンル'), h('th', {}, 'サイト'), h('th', {}, '価格'), h('th', {}, 'ライセンス'), h('th', {}, 'メモ'))),
      h('tbody', {}, items.map((s) => h('tr', {}, h('td', {}, s.cat), h('td', {}, h('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.name)), h('td', {}, h('span', { class: 'price ' + s.price }, P[s.price] || s.price)), h('td', {}, s.license), h('td', {}, s.note))))));
};

R.help = async (bar, main) => {
  const sm = await getJSON('catalog/summary.json');
  main.append(h('div', { class: 'help', html: `
<h2>このライブラリについて</h2>
<p>ゲーム・アプリに使える<b>無料(＋低価格)の素材</b>を集めて、ブラウザでプレビューできるようにしたものです。</p>
<ul>
<li><b>収録</b>(リポジトリに実ファイルあり): PBR テクスチャ ${sm.textures_local} セット / OpenGameArt パック ${sm.oga_local} 個 / 3D モデル ${sm.models_local} 個 / アイコン ${sm.icons_total.toLocaleString()} 個 (${sm.icon_sets} セット) / フォント ${sm.fonts_total} 書体 / パレット ${sm.palettes_total}</li>
<li><b>ライブ</b>(配布元から直接読み込んでプレビュー): Poly Haven のテクスチャ・HDRI・モデル、Khronos glTF サンプル</li>
<li><b>一覧</b>(サムネ＋ダウンロードリンク): ambientCG 全 ${sm.textures_total.toLocaleString()} 件、OpenGameArt ${sm.oga_total} 件、Quaternius、入手先リンク集</li>
</ul>
<h3>対応しているテクスチャ形式</h3>
<p>PNG / JPG / WebP / AVIF / GIF / BMP / SVG / <b>TGA / DDS / KTX / KTX2(Basis) / PVR / TIFF / EXR / HDR</b>。
マップは Color(Albedo/BaseColor/Diffuse) / Normal(OpenGL・DirectX 切替) / Roughness / Metalness / AO / Height(Displacement) / Opacity / Emission / <b>ARM・ORM パック</b> に対応。
ファイル名から自動で振り分けます(<code>_Color</code> <code>_diff</code> <code>_nor_gl</code> <code>_Rough</code> <code>_arm</code> など)。</p>
<h3>対応している 3D 形式</h3>
<p>glTF / GLB / VRM / FBX / OBJ(+MTL) / STL / PLY / DAE / 3DS / 3MF / VOX / USDZ。Draco・Meshopt・KTX2 圧縮の glTF も可。アニメーション再生あり。</p>
<h3>ライセンスの注意</h3>
<ul>
<li><b>CC0</b>: クレジット不要・商用/改変自由(ambientCG, Poly Haven, Kenney, Quaternius など)</li>
<li><b>CC-BY / OGA-BY</b>: 作者名とライセンスのクレジット表記が必要(game-icons.net, Twemoji, Font Awesome, 多くの OpenGameArt 素材)</li>
<li><b>CC-BY-SA</b>: クレジット＋改変した素材は同じライセンスで公開(OpenMoji 等)</li>
<li><b>OFL / MIT / Apache / ISC</b>: フォント・アイコン。ゲームへの同梱 OK(フォント単体での販売は不可)</li>
</ul>
<p>OpenGameArt の各パックのフォルダには <code>LICENSE.txt</code>(作者・ライセンス・配布元 URL)を入れてあります。クレジット一覧は <code>CREDITS.md</code> にまとめています。</p>
<h3>ローカルで開くには</h3>
<p><code>cd assets-library && python3 -m http.server 8000</code> → <code>http://localhost:8000</code>(ファイルを直接開くと読み込めません)</p>
<h3>更新・高解像度版の取得</h3>
<p><code>tools/</code> のスクリプトで一覧の更新や 2K/4K 版のダウンロードができます(README.md 参照)。</p>` }));
};

// ------------------------------------------------------------------ render
async function render(resetTabState = false) {
  if (resetTabState) { S.q = ''; S.src = 'all'; S.cat = 'all'; S.kind = 'all'; S.localOnly = false; S.price = 'all'; }
  writeHash();
  const tabs = $('#tabs');
  tabs.innerHTML = '';
  for (const [k, l] of TABS) tabs.append(h('button', { class: k === S.tab ? 'on' : '', onclick: () => { S.tab = k; S.pack = null; render(true); } }, l));
  const bar = $('#bar'), main = $('#main');
  const focused = document.activeElement?.type === 'search';
  const pos = focused ? document.activeElement.selectionStart : 0;
  bar.innerHTML = ''; main.innerHTML = ''; main.removeAttribute('style');
  try { await R[S.tab](bar, main); }
  catch (e) { console.error(e); main.append(h('div', { class: 'empty' }, '読み込みに失敗しました: ' + e.message + ' — ローカルで開く場合は python3 -m http.server などで配信してください')); }
  if (focused) { const s = bar.querySelector('input[type=search]'); if (s) { s.focus(); s.setSelectionRange(pos, pos); } }
  bar.hidden = !bar.children.length;
}

getJSON('catalog/summary.json').then((s) => {
  $('#stats').textContent = `テクスチャ ${s.textures_total.toLocaleString()} · HDRI ${s.hdris_total.toLocaleString()} · 3D ${s.models_total.toLocaleString()} · 2D/音パック ${s.oga_total} · アイコン ${s.icons_total.toLocaleString()} · フォント ${s.fonts_total} · パレット ${s.palettes_total}`;
}).catch(() => {});
readHash();
render();
addEventListener('hashchange', () => { readHash(); render(); });

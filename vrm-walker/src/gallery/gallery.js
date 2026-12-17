// ギャラリー: カタログからキャラを選んで出す。いるキャラのサイズ変更やしまうもここで。
const g = window.gallery;
const $ = (s) => document.querySelector(s);
const PAGE = 120;
const SIZE_LABEL = { mini: 'ミニ', small: '小さめ', normal: 'ふつう', big: '大きめ' };
// コレクションのひとこと説明
const HINT = {
  'xmas-chibis': 'ちびキャラ',
  '100avatars-r1': 'ゆるキャラ',
  '100avatars-r2': 'ゆるキャラ',
  '100avatars-r3': 'ゆるキャラ',
  'halloween-rising': 'ハロウィン',
  'NeonGlitch86-collection': 'ネタ系',
  toxsam: 'クリーチャー',
  'grifters-squaddies': 'ストリート',
  'vipe-heroes-genesis': 'ヒーロー',
};

let cat = null;
let cached = [];
let filtered = [];
let shown = 0;
let colFilter = -1; // -1 = すべて
let roster = [];
let max = 12;
const cardsByUrl = new Map(); // url -> [card 要素]
const progressCards = new Map(); // ダウンロード中の url -> [card 要素]

// IPFS の画像は、ファイルを返してくれるゲートウェイに差しかえる
const GATEWAYS = ['https://gateway.pinata.cloud/ipfs/', 'https://ipfs.filebase.io/ipfs/'];
function ipfsPath(url) {
  let m = url.match(/^https?:\/\/[^/]+\/ipfs\/(.+)$/);
  if (m) return m[1];
  m = url.match(/^https?:\/\/([a-z0-9]{40,})\.ipfs\.[^/]+\/?(.*)$/i);
  if (m) return m[2] ? `${m[1]}/${m[2]}` : m[1];
  return null;
}
function thumbUrls(url) {
  if (!url) return [];
  const p = ipfsPath(url);
  return p ? GATEWAYS.map((gw) => gw + p) : [url];
}
function setImg(img, url, onFail) {
  const list = thumbUrls(url);
  let i = 0;
  const next = () => {
    if (i >= list.length) return onFail?.();
    img.src = list[i++];
  };
  img.onerror = next;
  next();
}

function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2400);
}

// ---------- 一覧 ----------
function makeCard(a, idx) {
  const c = cat.collections[a.c];
  const el = document.createElement('div');
  el.className = 'card';
  el.innerHTML = `
    <div class="thumb"><span class="noimg">?</span><span class="badge"></span></div>
    <div class="meta">
      <div class="name"></div>
      <div class="col"></div>
      <div class="bar"><i></i></div>
      <div class="row"><button class="primary go">出す</button></div>
    </div>`;
  el.querySelector('.name').textContent = a.n;
  el.querySelector('.name').title = a.n;
  el.querySelector('.col').textContent = c.name;
  const badge = el.querySelector('.badge');
  badge.textContent = c.license;
  if (cached[idx]) {
    const s = document.createElement('span');
    s.className = 'badge saved';
    s.textContent = '保存済み';
    el.querySelector('.thumb').append(s);
  }
  if (a.t) {
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.alt = '';
    img.style.display = 'none';
    img.onload = () => {
      img.style.display = '';
      el.querySelector('.noimg')?.remove();
    };
    setImg(img, a.t, () => img.remove());
    el.querySelector('.thumb').prepend(img);
  }
  const row = el.querySelector('.row');
  if (a.v) {
    // 100Avatars はボクセル版も選べる
    const vb = document.createElement('button');
    vb.className = 'ghost';
    vb.textContent = 'ボクセル';
    vb.title = 'ブロックでできたバージョンを出す';
    vb.onclick = () => deploy(a, idx, el, true);
    row.append(vb);
  }
  el.querySelector('.go').onclick = () => deploy(a, idx, el, false);
  const key = a.m;
  if (!cardsByUrl.has(key)) cardsByUrl.set(key, []);
  cardsByUrl.get(key).push(el);
  return el;
}

function applyFilter() {
  const q = $('#q').value.trim().toLowerCase();
  filtered = [];
  cat.avatars.forEach((a, i) => {
    if (colFilter >= 0 && a.c !== colFilter) return;
    if (q && !a.n.toLowerCase().includes(q) && !cat.collections[a.c].name.toLowerCase().includes(q)) return;
    filtered.push(i);
  });
  $('#grid').innerHTML = '';
  cardsByUrl.clear();
  shown = 0;
  showMore();
  $('#count').textContent = `${filtered.length.toLocaleString()} 体${colFilter >= 0 || q ? `（全 ${cat.avatars.length.toLocaleString()} 体）` : ''}`;
}

function showMore() {
  const frag = document.createDocumentFragment();
  const end = Math.min(filtered.length, shown + PAGE);
  for (let k = shown; k < end; k++) frag.append(makeCard(cat.avatars[filtered[k]], filtered[k]));
  $('#grid').append(frag);
  shown = end;
  $('#more').hidden = shown >= filtered.length;
}

function renderChips() {
  const nav = $('#chips');
  nav.innerHTML = '';
  const counts = cat.collections.map(() => 0);
  cat.avatars.forEach((a) => counts[a.c]++);
  const mk = (label, n, i) => {
    const b = document.createElement('button');
    b.className = 'chip' + (colFilter === i ? ' on' : '');
    b.innerHTML = `<span></span><small>${n.toLocaleString()}</small>`;
    b.firstChild.textContent = label;
    b.onclick = () => {
      colFilter = i;
      renderChips();
      applyFilter();
      $('#list').scrollTop = 0;
    };
    nav.append(b);
  };
  mk('すべて', cat.avatars.length, -1);
  cat.collections.forEach((c, i) => mk(HINT[c.id] ? `${c.name}・${HINT[c.id]}` : c.name, counts[i], i));
}

// ---------- 出す ----------
async function deploy(a, idx, card, voxel) {
  if (roster.length >= max) {
    toast(`一度に出せるのは ${max} 体までです。右の一覧からしまってください`);
    return;
  }
  const c = cat.collections[a.c];
  const url = voxel ? a.v : a.m;
  const cards = [card, ...(cardsByUrl.get(a.m) || [])].filter((x, i, arr) => x && arr.indexOf(x) === i);
  cards.forEach((el) => {
    el.classList.add('busy');
    el.querySelectorAll('button').forEach((b) => (b.disabled = true));
    el.querySelector('.go').textContent = 'ダウンロード中…';
  });
  progressCards.set(url, cards);
  const res = await g.deploy({
    url,
    name: voxel ? `${a.n}（ボクセル）` : a.n,
    thumb: a.t,
    size: $('#size').value,
    credit: c.license === 'CC-BY' ? `${c.creator} (CC-BY)` : '',
  });
  progressCards.delete(url);
  cards.forEach((el) => {
    el.querySelector('.bar i').style.width = '0';
    el.classList.remove('busy');
    el.querySelectorAll('button').forEach((b) => (b.disabled = false));
    el.querySelector('.go').textContent = '出す';
  });
  if (res.ok) {
    cached[idx] = 1;
    toast(`${a.n} を出しました`);
  } else {
    toast(`出せませんでした: ${res.error}`);
  }
}

g.onProgress(({ url, p }) => {
  for (const el of progressCards.get(url) || []) el.querySelector('.bar i').style.width = `${p < 0 ? 50 : Math.round(p * 100)}%`;
});

// ---------- いるキャラ ----------
function renderRoster() {
  const ul = $('#roster');
  ul.innerHTML = '';
  $('#rcount').textContent = `${roster.length} / ${max}`;
  $('#rempty').hidden = roster.length > 0;
  $('#clear').hidden = roster.length === 0;
  for (const r of roster) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="ph"></span><div class="nm"></div><div class="ctl"><select></select><button class="link">しまう</button></div>`;
    li.querySelector('.nm').textContent = r.name;
    li.querySelector('.nm').title = r.credit ? `${r.name}\n${r.credit}` : r.name;
    if (r.thumb) {
      const img = document.createElement('img');
      img.alt = '';
      setImg(img, r.thumb, () => img.replaceWith(Object.assign(document.createElement('span'), { className: 'ph' })));
      li.querySelector('.ph').replaceWith(img);
    }
    const sel = li.querySelector('select');
    for (const [v, label] of Object.entries(SIZE_LABEL)) sel.add(new Option(label, v, false, v === r.size));
    sel.onchange = () => g.setSize(r.id, sel.value);
    li.querySelector('button').onclick = () => g.remove(r.id);
    ul.append(li);
  }
}
g.onRoster((r) => {
  roster = r;
  renderRoster();
});

// ---------- ドラフト ----------
function draft() {
  const pool = filtered.length ? filtered : cat.avatars.map((_, i) => i);
  const picks = new Set();
  while (picks.size < Math.min(3, pool.length)) picks.add(pool[Math.floor(Math.random() * pool.length)]);
  const box = $('#picks');
  box.innerHTML = '';
  draft.current = [...picks];
  for (const i of draft.current) box.append(makeCard(cat.avatars[i], i));
  $('#draftbox').hidden = false;
}
$('#draft').onclick = draft;
$('#redraw').onclick = draft;
$('#close').onclick = () => ($('#draftbox').hidden = true);
$('#draftbox').onclick = (e) => {
  if (e.target.id === 'draftbox') $('#draftbox').hidden = true;
};
$('#takeall').onclick = async () => {
  const cards = [...$('#picks').children];
  $('#takeall').disabled = true;
  for (let k = 0; k < draft.current.length; k++) {
    const i = draft.current[k];
    await deploy(cat.avatars[i], i, cards[k], false);
  }
  $('#takeall').disabled = false;
  $('#draftbox').hidden = true;
};
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') $('#draftbox').hidden = true;
});

// ---------- そのほか ----------
let qTimer;
$('#q').oninput = () => {
  clearTimeout(qTimer);
  qTimer = setTimeout(applyFilter, 150);
};
$('#more').onclick = showMore;
$('#file').onclick = () => g.openFile();
$('#clear').onclick = () => {
  if (confirm('いるキャラを全部しまいますか？')) g.removeAll();
};
$('#list').addEventListener('scroll', () => {
  const l = $('#list');
  if (l.scrollTop + l.clientHeight > l.scrollHeight - 300 && shown < filtered.length) showMore();
});

(async () => {
  cat = await g.catalog();
  cached = cat.cached;
  max = cat.max;
  $('#credits').textContent = [...new Set(cat.collections.filter((c) => c.license === 'CC-BY').map((c) => c.creator))].join('、') || 'なし';
  renderChips();
  applyFilter();
  roster = await g.roster();
  renderRoster();
})();

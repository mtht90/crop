// iPad 側: 手書きキャンバス・学習・認識・PC からの手書き再生
'use strict';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const MARGIN = 24;
const LINE_GAP = 1.35;
const CHAR_PAUSE = 140;

// ---------------------------------------------------------------------------
// 状態
// ---------------------------------------------------------------------------
const S = {
  tool: 'pen',
  color: '#222222',
  width: 3,
  grid: false,
  gridSize: 90,
  palm: 'auto',
  penSeen: false,
  variation: 0.5,
  speed: 1,
  pages: [],
  page: 0,
  cursor: { x: MARGIN, y: MARGIN },
  writeSize: 56,
  pcEnabled: false,
  pcError: '',
  anims: [],
};
let W = 0, H = 0, DPR = 1;
const bg = $('#bg'), ink = $('#ink'), overlay = $('#overlay');
const bgx = bg.getContext('2d'), ix = ink.getContext('2d'), ox = overlay.getContext('2d');

function newPage() { return { items: [], undo: [], redo: [] }; }
const page = () => S.pages[S.page];

// ---------------------------------------------------------------------------
// 保存 / 読み込み (localStorage)
// ---------------------------------------------------------------------------
function loadLocal() {
  try {
    const d = JSON.parse(localStorage.getItem('hwpad.v1') || 'null');
    if (d && Array.isArray(d.pages) && d.pages.length) {
      S.pages = d.pages.map((items) => ({ items, undo: [], redo: [] }));
      S.page = Math.min(d.page || 0, S.pages.length - 1);
      Object.assign(S, pick(d.settings || {}, ['color', 'width', 'grid', 'gridSize', 'palm', 'variation', 'speed']));
      return;
    }
  } catch (e) { console.warn(e); }
  S.pages = [newPage()];
}
function pick(o, keys) { const r = {}; for (const k of keys) if (k in o) r[k] = o[k]; return r; }
let saveTimer = 0;
function saveLocal() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem('hwpad.v1', JSON.stringify({
        pages: S.pages.map((p) => p.items),
        page: S.page,
        settings: pick(S, ['color', 'width', 'grid', 'gridSize', 'palm', 'variation', 'speed']),
      }));
    } catch (e) { toast('端末の保存容量がいっぱいです。不要なページを消してください'); }
  }, 600);
}

// ---------------------------------------------------------------------------
// 描画
// ---------------------------------------------------------------------------
function resize() {
  const r = $('#stage').getBoundingClientRect();
  W = r.width; H = r.height; DPR = window.devicePixelRatio || 1;
  for (const c of [bg, ink, overlay]) {
    c.width = Math.round(W * DPR); c.height = Math.round(H * DPR);
    c.getContext('2d').setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  drawBg(); redraw(); drawOverlay();
}

function drawBg(ctx = bgx, w = W, h = H, withGrid = S.grid) {
  ctx.fillStyle = '#fffef9';
  ctx.fillRect(0, 0, w, h);
  if (!withGrid) return;
  const g = S.gridSize;
  ctx.strokeStyle = '#e3ddd0'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = MARGIN; x <= w; x += g) { ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, h); }
  for (let y = MARGIN; y <= h; y += g) { ctx.moveTo(0, y + .5); ctx.lineTo(w, y + .5); }
  ctx.stroke();
  ctx.setLineDash([3, 5]); ctx.strokeStyle = '#efeadf';
  ctx.beginPath();
  for (let x = MARGIN + g / 2; x <= w; x += g) { ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, h); }
  for (let y = MARGIN + g / 2; y <= h; y += g) { ctx.moveTo(0, y + .5); ctx.lineTo(w, y + .5); }
  ctx.stroke(); ctx.setLineDash([]);
}

function lw(item, p) { return Math.max(0.6, item.width * (0.35 + 0.9 * (p ?? 0.5))); }

// 点 i までの線分(中点を通る二次曲線で滑らかに)
function drawSeg(ctx, item, i) {
  const pts = item.pts;
  const a = pts[i - 2] || pts[i - 1], b = pts[i - 1], c = pts[i];
  ctx.strokeStyle = item.color; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.lineWidth = lw(item, (b[3] + c[3]) / 2);
  ctx.beginPath();
  ctx.moveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  ctx.quadraticCurveTo(b[0], b[1], (b[0] + c[0]) / 2, (b[1] + c[1]) / 2);
  ctx.stroke();
}
function drawTail(ctx, item) {
  const pts = item.pts, n = pts.length;
  if (!n) return;
  ctx.strokeStyle = item.color; ctx.fillStyle = item.color; ctx.lineCap = 'round';
  if (n === 1) {
    ctx.beginPath(); ctx.arc(pts[0][0], pts[0][1], lw(item, pts[0][3]) / 2, 0, Math.PI * 2); ctx.fill();
    return;
  }
  const b = pts[n - 2], c = pts[n - 1];
  ctx.lineWidth = lw(item, c[3]);
  ctx.beginPath(); ctx.moveTo((b[0] + c[0]) / 2, (b[1] + c[1]) / 2); ctx.lineTo(c[0], c[1]); ctx.stroke();
}
function drawItem(ctx, item) {
  if (item.kind === 'text') {
    ctx.fillStyle = item.color;
    ctx.font = `${item.size}px "Klee", "Hiragino Maru Gothic ProN", "Comic Sans MS", sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillText(item.text, item.x, item.y + item.size * 0.08);
    return;
  }
  for (let i = 1; i < item.pts.length; i++) drawSeg(ctx, item, i);
  drawTail(ctx, item);
}
function redraw() {
  ix.clearRect(0, 0, W, H);
  for (const it of page().items) drawItem(ix, it);
  updateUi();
}

function drawOverlay(eraserAt) {
  ox.clearRect(0, 0, W, H);
  // PC が書き始める位置
  const { x, y } = S.cursor, s = S.writeSize;
  ox.strokeStyle = 'rgba(47,91,211,.55)'; ox.lineWidth = 2;
  ox.beginPath(); ox.moveTo(x, y + 4); ox.lineTo(x, y + s - 4); ox.stroke();
  ox.beginPath(); ox.moveTo(x - 5, y + 4); ox.lineTo(x + 5, y + 4); ox.moveTo(x - 5, y + s - 4); ox.lineTo(x + 5, y + s - 4); ox.stroke();
  if (eraserAt) {
    ox.strokeStyle = 'rgba(0,0,0,.35)'; ox.lineWidth = 1;
    ox.beginPath(); ox.arc(eraserAt[0], eraserAt[1], eraserR(), 0, Math.PI * 2); ox.stroke();
  }
}

// ---------------------------------------------------------------------------
// 元に戻す / やり直し(ページの内容をスナップショットで保持)
// ---------------------------------------------------------------------------
function pushUndo(pg = page()) {
  pg.undo.push(pg.items.slice());
  if (pg.undo.length > 120) pg.undo.shift();
  pg.redo = [];
}
function undo() {
  stopAnims();
  const pg = page();
  if (!pg.undo.length) return;
  pg.redo.push(pg.items); pg.items = pg.undo.pop();
  redraw(); saveLocal();
}
function redo() {
  stopAnims();
  const pg = page();
  if (!pg.redo.length) return;
  pg.undo.push(pg.items); pg.items = pg.redo.pop();
  redraw(); saveLocal();
}
function clearPage() {
  stopAnims();
  if (!page().items.length) return;
  pushUndo(); page().items = [];
  S.cursor = { x: MARGIN, y: MARGIN };
  redraw(); drawOverlay(); saveLocal();
}

// ---------------------------------------------------------------------------
// 入力(Apple Pencil / 指)
// ---------------------------------------------------------------------------
let active = null;           // 描画中 {id, item} または {id, erasing}
const touches = new Map();   // ジェスチャー判定用
let gesture = null;

const usePalmReject = () => S.palm === 'on' || (S.palm === 'auto' && S.penSeen);
const eraserR = () => Math.max(10, S.width * 4);
function ptFrom(e, el) {
  const r = el.getBoundingClientRect();
  const p = e.pointerType === 'mouse' ? 0.5 : (e.pressure || 0.5);
  return [e.clientX - r.left, e.clientY - r.top, Math.round(e.timeStamp), p];
}

function gestureDown(e) {
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY, moved: 0 });
  if (!gesture) gesture = { t0: e.timeStamp, max: 0, moved: 0 };
  gesture.max = Math.max(gesture.max, touches.size);
}
function gestureMove(e) {
  const t = touches.get(e.pointerId);
  if (t) gesture.moved = Math.max(gesture.moved, Math.hypot(e.clientX - t.x, e.clientY - t.y));
}
function gestureUp(e) {
  touches.delete(e.pointerId);
  if (touches.size || !gesture) return;
  const g = gesture; gesture = null;
  if (e.timeStamp - g.t0 < 450 && g.moved < 25) {
    if (g.max === 2) { undo(); toast('元に戻しました'); }
    else if (g.max === 3) { redo(); toast('やり直しました'); }
  }
}

ink.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'pen') S.penSeen = true;
  if (e.pointerType === 'touch') {
    gestureDown(e);
    // 指 2 本目が来たら、描きかけの指の線は取り消してジェスチャーとして扱う
    if (active && active.touch) {
      if (active.item) { page().items.pop(); page().undo.pop(); redraw(); }
      active = null;
    }
    if (usePalmReject() || touches.size > 1) return;
  }
  if (active) return;
  e.preventDefault();
  ink.setPointerCapture(e.pointerId);
  const p = ptFrom(e, ink);
  if (S.tool === 'cursor') {
    S.cursor = { x: p[0], y: p[1] - S.writeSize / 2 };
    drawOverlay(); toast('ここから PC の文字を書きます');
    return;
  }
  if (S.tool === 'eraser') {
    active = { id: e.pointerId, erasing: true, changed: false, touch: e.pointerType === 'touch' };
    eraseAt(p);
    return;
  }
  stopAnims();
  const item = { kind: 'stroke', src: 'user', color: S.color, width: S.width, pts: [p] };
  pushUndo();
  page().items.push(item);
  active = { id: e.pointerId, item, touch: e.pointerType === 'touch' };
}, { passive: false });

ink.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') gestureMove(e);
  if (!active || active.id !== e.pointerId) return;
  e.preventDefault();
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of (evs.length ? evs : [e])) {
    const p = ptFrom(ev, ink);
    if (active.erasing) { eraseAt(p); continue; }
    const pts = active.item.pts, last = pts[pts.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.8) continue;
    pts.push(p);
    drawSeg(ix, active.item, pts.length - 1);
  }
}, { passive: false });

function endPointer(e) {
  if (e.pointerType === 'touch') gestureUp(e);
  if (!active || active.id !== e.pointerId) return;
  if (active.erasing) {
    drawOverlay();
    if (active.changed) saveLocal();
  } else {
    drawTail(ix, active.item);
    saveLocal();
  }
  active = null;
  updateUi();
}
ink.addEventListener('pointerup', endPointer);
ink.addEventListener('pointercancel', endPointer);

function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l = dx * dx + dy * dy;
  let t = l ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function hits(item, p, r) {
  if (item.kind === 'text') {
    const w = item.size * item.text.length;
    return p[0] > item.x - r && p[0] < item.x + w + r && p[1] > item.y - r && p[1] < item.y + item.size + r;
  }
  const pts = item.pts;
  if (pts.length === 1) return Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) < r + item.width;
  for (let i = 1; i < pts.length; i++) if (segDist(p, pts[i - 1], pts[i]) < r + item.width / 2) return true;
  return false;
}
function eraseAt(p) {
  drawOverlay(p);
  const pg = page(), r = eraserR();
  const keep = pg.items.filter((it) => !hits(it, p, r));
  if (keep.length !== pg.items.length) {
    if (!active.changed) { pushUndo(); active.changed = true; }
    pg.items = keep; redraw();
  }
}

// ---------------------------------------------------------------------------
// PC から送られた文字を、学習した筆跡で「書く」アニメーション
// ---------------------------------------------------------------------------
function stopAnims() {
  for (const a of S.anims) a.stopped = true;
  S.anims = [];
}

function newline(size = S.writeSize) {
  S.cursor = { x: MARGIN, y: S.cursor.y + size * LINE_GAP };
}

// glyphs: サーバーの synthesize の結果。opts: {size, speed, color, newline, at, noUndo}
function playGlyphs(glyphs, opts) {
  const size = opts.size || S.writeSize;
  const speed = Math.max(0.1, opts.speed || 1);
  const color = opts.color || S.color;
  const width = Math.max(1.2, size * 0.045);
  S.writeSize = size;
  if (opts.at) S.cursor = { ...opts.at };
  else if (opts.newline && S.cursor.x > MARGIN + 1) newline(size);
  const pg = page();
  if (!opts.noUndo) pushUndo(pg);

  let { x, y } = S.cursor;
  let t = 0;
  const plan = [];
  for (const g of glyphs) {
    if (g.newline) { x = MARGIN; y += size * LINE_GAP; continue; }
    if (x + g.advance * size > W - MARGIN && x > MARGIN + 1) { x = MARGIN; y += size * LINE_GAP; }
    if (g.fallback) {
      plan.push({ at: t, text: { kind: 'text', x, y, size: size * 0.9, text: g.char, color } });
      t += 250 / speed;
    } else if (g.strokes && g.strokes.length) {
      let end = 0;
      for (const s of g.strokes) {
        const pts = s.map((p) => [x + p[0] * size, y + p[1] * size, t + p[2] / speed, p[3]]);
        end = Math.max(end, pts[pts.length - 1][2]);
        plan.push({ at: pts[0][2], pts, i: 0, item: null });
      }
      t = end + CHAR_PAUSE / speed;
    }
    x += g.advance * size;
  }
  S.cursor = { x, y };
  drawOverlay();

  const anim = { stopped: false };
  S.anims.push(anim);
  const start = performance.now();
  const step = () => {
    if (anim.stopped) return;
    const now = performance.now() - start;
    const visible = page() === pg;
    let pending = 0;
    for (const st of plan) {
      if (st.done) continue;
      if (st.at > now) { pending++; continue; }
      if (st.text) {
        pg.items.push(st.text);
        if (visible) drawItem(ix, st.text);
        st.done = true; continue;
      }
      if (!st.item) {
        st.item = { kind: 'stroke', src: 'ai', color, width, pts: [] };
        pg.items.push(st.item);
      }
      while (st.i < st.pts.length && st.pts[st.i][2] <= now) {
        st.item.pts.push(st.pts[st.i]); st.i++;
        if (visible && st.item.pts.length > 1) drawSeg(ix, st.item, st.item.pts.length - 1);
      }
      if (st.i >= st.pts.length) { st.done = true; if (visible) drawTail(ix, st.item); }
      else pending++;
    }
    if (pending) requestAnimationFrame(step);
    else { S.anims = S.anims.filter((a) => a !== anim); saveLocal(); updateUi(); }
  };
  requestAnimationFrame(step);
}

// ---------------------------------------------------------------------------
// サーバー通信
// ---------------------------------------------------------------------------
async function api(path, body) {
  const r = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const d = await r.json();
  if (!r.ok || d.error) throw new Error(d.error || r.statusText);
  return d;
}

function connect() {
  const es = new EventSource('/events?role=pad');
  es.onopen = () => { $('#conn').classList.add('ok'); $('#conn').textContent = 'PC 接続中'; };
  es.onerror = () => { $('#conn').classList.remove('ok'); $('#conn').textContent = '再接続中…'; };
  es.addEventListener('write', (e) => {
    const d = JSON.parse(e.data);
    if (Train.open) Train.close();
    playGlyphs(d.glyphs, d);
  });
  es.addEventListener('command', (e) => runCommand(JSON.parse(e.data).cmd));
  es.addEventListener('train', (e) => {
    const d = JSON.parse(e.data);
    Train.start(d.chars, d.repeat);
  });
}

function runCommand(cmd) {
  const map = {
    clear: clearPage, undo, redo,
    prev_page: () => gotoPage(S.page - 1),
    next_page: () => gotoPage(S.page + 1),
    new_page: addPage,
    save: savePng,
    newline: () => { newline(); drawOverlay(); },
    grid: toggleGrid,
    train_end: () => Train.close(),
  };
  (map[cmd] || (() => {}))();
}

// ---------------------------------------------------------------------------
// ページ / マス目 / 保存
// ---------------------------------------------------------------------------
function gotoPage(i) {
  if (i < 0 || i >= S.pages.length) return;
  S.page = i; S.cursor = { x: MARGIN, y: MARGIN };
  redraw(); drawOverlay(); saveLocal();
}
function addPage() { S.pages.splice(S.page + 1, 0, newPage()); gotoPage(S.page + 1); }
function toggleGrid() { S.grid = !S.grid; drawBg(); updateUi(); saveLocal(); }

async function savePng() {
  const c = document.createElement('canvas');
  c.width = Math.round(W * DPR); c.height = Math.round(H * DPR);
  const ctx = c.getContext('2d');
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawBg(ctx, W, H, S.grid);
  for (const it of page().items) drawItem(ctx, it);
  const url = c.toDataURL('image/png');
  try {
    const d = await api('/api/save_page', { image: url });
    toast('PC に保存しました: ' + d.file);
  } catch (e) {
    toast('PC に保存できませんでした: ' + e.message);
  }
}

// ---------------------------------------------------------------------------
// 文字認識
// ---------------------------------------------------------------------------
let recogStrokes = [];
let recogChars = [];
async function recognizeInk() {
  let items = page().items.filter((it) => it.kind === 'stroke' && it.src === 'user' && !it.rec);
  if (!items.length) items = page().items.filter((it) => it.kind === 'stroke' && it.src === 'user');
  if (!items.length) { toast('認識する文字がありません'); return; }
  recogStrokes = items;
  const grid = S.grid ? { x: MARGIN, y: MARGIN, size: S.gridSize } : null;
  try {
    const d = await api('/api/recognize', { strokes: items.map((it) => it.pts), grid });
    if (d.error) { toast(d.error); return; }
    recogChars = d.chars || [];
    showRecog(d.text);
  } catch (e) { toast('認識できませんでした: ' + e.message); }
}
function showRecog(text) {
  $('#recogText').value = text;
  const box = $('#cands'); box.innerHTML = '';
  recogChars.forEach((c, ci) => {
    const div = document.createElement('div'); div.className = 'cand';
    c.candidates.slice(0, 4).forEach(([ch], k) => {
      const b = document.createElement('button');
      b.textContent = ch; if (k === 0) b.className = 'first';
      b.onclick = () => replaceChar(ci, ch);
      div.appendChild(b);
    });
    box.appendChild(div);
  });
  $('#recog').classList.remove('hidden');
}
function replaceChar(ci, ch) {
  // 認識結果の ci 番目の文字(空白・改行を除いて数える)を差し替え
  const t = [...$('#recogText').value];
  let k = -1;
  for (let i = 0; i < t.length; i++) {
    if (/\s/.test(t[i])) continue;
    if (++k === ci) { t[i] = ch; break; }
  }
  $('#recogText').value = t.join('');
}
function closeRecog() {
  for (const it of recogStrokes) it.rec = true;
  $('#recog').classList.add('hidden');
  saveLocal();
}
async function neatCopy() {
  const text = $('#recogText').value;
  if (!text.trim()) return;
  const xs = recogStrokes.flatMap((it) => it.pts.map((p) => p[0]));
  const ys = recogStrokes.flatMap((it) => it.pts.map((p) => p[1]));
  const nLines = text.split('\n').length;
  const size = Math.max(24, Math.min(160, (Math.max(...ys) - Math.min(...ys)) / nLines / 1.05));
  try {
    const d = await api('/api/synthesize', { text, variation: S.variation });
    pushUndo();
    const set = new Set(recogStrokes);
    page().items = page().items.filter((it) => !set.has(it));
    redraw();
    $('#recog').classList.add('hidden');
    playGlyphs(d.glyphs, { size, speed: S.speed * 1.5, color: S.color, at: { x: Math.min(...xs), y: Math.min(...ys) - size * 0.05 }, noUndo: true });
    if (d.missing.length) toast('未学習の文字: ' + d.missing.join(''));
  } catch (e) { toast(e.message); }
}
async function learnFromRecog() {
  // 1 文字だけ書いて認識させた場合に、正しい文字として学習させる
  const text = $('#recogText').value.replace(/\s/g, '');
  if ([...text].length !== 1) { toast('1 文字だけのときに使えます'); return; }
  const strokes = recogStrokes.map((it) => it.pts);
  const xs = strokes.flat().map((p) => p[0]), ys = strokes.flat().map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  const size = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0) / 0.7;
  const ox0 = x0 - (size - (Math.max(...xs) - x0)) / 2, oy0 = y0 - (size - (Math.max(...ys) - y0)) / 2;
  const norm = strokes.map((s) => s.map((p) => [(p[0] - ox0) / size, (p[1] - oy0) / size, p[2], p[3]]));
  try {
    await api('/api/sample', { char: text, strokes: norm });
    toast(`「${text}」を学習しました`);
  } catch (e) { toast(e.message); }
}

// ---------------------------------------------------------------------------
// 学習モード
// ---------------------------------------------------------------------------
const Train = {
  open: false, queue: [], idx: 0, strokes: [], active: null, size: 0, counts: {},
  canvas: $('#trainInk'), guide: $('#trainGuide'),

  async show() {
    this.open = true;
    $('#train').classList.remove('hidden');
    $('#bTrain').classList.add('on');
    this.fit();
    try { this.counts = (await api('/api/samples')).samples; } catch (e) { this.counts = {}; }
    if (!this.queue.length) this.startFromUi();
    else this.render();
  },
  close() {
    this.open = false;
    $('#train').classList.add('hidden');
    $('#bTrain').classList.remove('on');
  },
  startFromUi() {
    const v = $('#trainSet').value;
    const chars = v === 'custom' ? [...$('#trainCustom').value].filter((c) => c.trim()) : [...CHARSETS[v].chars];
    if (!chars.length) { toast('文字を入力してください'); return; }
    this.start(chars, +$('#trainRepeat').value || 1);
  },
  start(chars, repeat = 1) {
    this.queue = [];
    for (const c of chars) for (let i = 0; i < repeat; i++) this.queue.push(c);
    this.idx = 0;
    if (!this.open) { this.show(); return; }
    this.render();
  },
  fit() {
    const r = this.canvas.getBoundingClientRect();
    this.size = r.width;
    for (const c of [this.canvas, this.guide]) {
      c.width = Math.round(r.width * DPR); c.height = Math.round(r.height * DPR);
      c.getContext('2d').setTransform(DPR, 0, 0, DPR, 0, 0);
    }
    this.drawGuide(); this.redraw();
  },
  char() { return this.queue[this.idx]; },
  drawGuide() {
    const g = this.guide.getContext('2d'), s = this.size, ch = this.char() || 'あ';
    g.clearRect(0, 0, s, s);
    g.strokeStyle = '#d6d0c4'; g.setLineDash([6, 6]); g.lineWidth = 1;
    g.beginPath();
    if (/^[\x20-\x7e]$/.test(ch)) {
      // 英数字: 4 本線(上・x ハイト・ベースライン・下)
      for (const f of [0.18, 0.42, 0.72, 0.9]) { g.moveTo(0, s * f); g.lineTo(s, s * f); }
    } else {
      g.moveTo(s / 2, 0); g.lineTo(s / 2, s); g.moveTo(0, s / 2); g.lineTo(s, s / 2);
    }
    g.stroke(); g.setLineDash([]);
  },
  redraw() {
    const c = this.canvas.getContext('2d');
    c.clearRect(0, 0, this.size, this.size);
    for (const it of this.strokes) drawItem(c, it);
  },
  render() {
    const ch = this.char();
    this.strokes = [];
    if (!ch) {
      $('#model').textContent = '✓';
      $('#trainInfo').innerHTML = '<b>おつかれさまでした!</b><br>上の文字セットを選んで続けるか、「学習を終わる」を押してください。';
      this.drawGuide(); this.redraw();
      return;
    }
    $('#model').textContent = ch;
    const n = this.counts[ch] || 0;
    $('#trainInfo').innerHTML = `右の枠に <b>「${ch}」</b> を、いつもどおりの字で書いてください(${this.idx + 1} / ${this.queue.length})<br>この文字の登録数: ${n}`;
    this.drawGuide(); this.redraw();
  },
  async ok() {
    const ch = this.char();
    if (!ch) return;
    if (!this.strokes.length) { toast('枠の中に書いてください'); return; }
    const s = this.size;
    const strokes = this.strokes.map((it) => it.pts.map((p) => [p[0] / s, p[1] / s, p[2], p[3]]));
    try {
      const d = await api('/api/sample', { char: ch, strokes });
      this.counts[ch] = d.count;
      this.idx++; this.render();
    } catch (e) { toast('登録できませんでした: ' + e.message); }
  },
  bind() {
    const cv = this.canvas;
    cv.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'pen') S.penSeen = true;
      if (e.pointerType === 'touch' && usePalmReject()) return;
      if (this.active) return;
      e.preventDefault();
      cv.setPointerCapture(e.pointerId);
      const item = { kind: 'stroke', color: '#222', width: Math.max(3, this.size / 90), pts: [ptFrom(e, cv)] };
      this.strokes.push(item);
      this.active = { id: e.pointerId, item };
    }, { passive: false });
    cv.addEventListener('pointermove', (e) => {
      if (!this.active || this.active.id !== e.pointerId) return;
      e.preventDefault();
      const c = cv.getContext('2d');
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const ev of (evs.length ? evs : [e])) {
        const it = this.active.item;
        it.pts.push(ptFrom(ev, cv));
        drawSeg(c, it, it.pts.length - 1);
      }
    }, { passive: false });
    const end = (e) => {
      if (!this.active || this.active.id !== e.pointerId) return;
      drawTail(cv.getContext('2d'), this.active.item);
      this.active = null;
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
  },
};

// ---------------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------------
let toastTimer = 0;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.style.opacity = 1;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.style.opacity = 0), 2200);
}
function updateUi() {
  $('#pageLabel').textContent = `${S.page + 1}/${S.pages.length}`;
  $('#bUndo').disabled = !page().undo.length;
  $('#bRedo').disabled = !page().redo.length;
  $('#bPrev').disabled = S.page === 0;
  $('#bNext').disabled = S.page >= S.pages.length - 1;
  $('#bGrid').classList.toggle('on', S.grid);
  for (const [id, t] of [['#tPen', 'pen'], ['#tEraser', 'eraser'], ['#tCursor', 'cursor']]) $(id).classList.toggle('on', S.tool === t);
  for (const b of $$('.swatch')) b.classList.toggle('on', b.dataset.color === S.color);
}
function togglePanel(sel, btn) {
  const el = $(sel), willOpen = el.classList.contains('hidden');
  for (const s of ['#settings', '#pcPanel']) $(s).classList.add('hidden');
  for (const b of ['#bSettings', '#bPc']) $(b).classList.remove('on');
  if (willOpen) { el.classList.remove('hidden'); $(btn).classList.add('on'); }
}

function bindUi() {
  $('#tPen').onclick = () => { S.tool = 'pen'; updateUi(); };
  $('#tEraser').onclick = () => { S.tool = 'eraser'; updateUi(); };
  $('#tCursor').onclick = () => { S.tool = S.tool === 'cursor' ? 'pen' : 'cursor'; updateUi(); toast('PC が書き始める場所をタップ'); };
  for (const b of $$('.swatch')) b.onclick = () => { S.color = b.dataset.color; if (S.tool !== 'pen') S.tool = 'pen'; updateUi(); saveLocal(); };
  $('#width').value = S.width;
  $('#width').oninput = (e) => { S.width = +e.target.value; saveLocal(); };
  $('#bUndo').onclick = undo;
  $('#bRedo').onclick = redo;
  $('#bClear').onclick = () => { if (confirm('このページを全部消しますか?(元に戻すで復元できます)')) clearPage(); };
  $('#bPrev').onclick = () => gotoPage(S.page - 1);
  $('#bNext').onclick = () => gotoPage(S.page + 1);
  $('#bNew').onclick = addPage;
  $('#bGrid').onclick = toggleGrid;
  $('#bRecog').onclick = recognizeInk;
  $('#bTrain').onclick = () => (Train.open ? Train.close() : Train.show());
  $('#bSave').onclick = savePng;
  $('#bSettings').onclick = () => togglePanel('#settings', '#bSettings');
  $('#bPc').onclick = async () => {
    togglePanel('#pcPanel', '#bPc');
    try {
      const d = await api('/api/samples');
      S.pcEnabled = d.pc_control; S.pcError = d.pc_error || '';
    } catch (e) { /* 無視 */ }
    $('#pcNote').textContent = S.pcEnabled ? 'PC で今選ばれているアプリにキーを送ります。' : S.pcError;
  };
  for (const b of $$('[data-pc]')) b.onclick = () => api('/api/pc', { action: b.dataset.pc }).catch((e) => toast(e.message));

  // 認識パネル
  $('#rClose').onclick = closeRecog;
  $('#rCopy').onclick = async () => {
    try { await navigator.clipboard.writeText($('#recogText').value); toast('コピーしました'); }
    catch (e) { $('#recogText').select(); document.execCommand('copy'); toast('コピーしました'); }
  };
  $('#rPc').onclick = () => api('/api/pc', { action: 'type', text: $('#recogText').value })
    .then(() => { toast('PC に入力しました'); closeRecog(); }).catch((e) => toast(e.message));
  $('#rNeat').onclick = neatCopy;
  $('#rTrain').onclick = learnFromRecog;

  // 設定
  $('#palm').value = S.palm;
  $('#palm').onchange = (e) => { S.palm = e.target.value; saveLocal(); };
  $('#gridSize').value = S.gridSize;
  $('#gridSize').oninput = (e) => { S.gridSize = +e.target.value; drawBg(); saveLocal(); };
  $('#variation').value = S.variation;
  $('#variation').oninput = (e) => { S.variation = +e.target.value; saveLocal(); };
  $('#speed').value = S.speed;
  $('#speed').oninput = (e) => { S.speed = +e.target.value; saveLocal(); };

  // 学習
  const sel = $('#trainSet');
  for (const [k, v] of Object.entries(CHARSETS)) sel.add(new Option(`${v.label}(${[...v.chars].length})`, k));
  sel.add(new Option('自分で入力', 'custom'));
  sel.onchange = () => $('#trainCustom').classList.toggle('hidden', sel.value !== 'custom');
  $('#trainStart').onclick = () => Train.startFromUi();
  $('#trainOk').onclick = () => Train.ok();
  $('#trainRedo').onclick = () => { Train.strokes = []; Train.redraw(); };
  $('#trainSkip').onclick = () => { if (Train.char()) { Train.idx++; Train.render(); } };
  $('#trainBack').onclick = () => { if (Train.idx > 0) { Train.idx--; Train.render(); } };
  $('#trainEnd').onclick = () => Train.close();
  Train.bind();

  window.addEventListener('resize', () => { resize(); if (Train.open) Train.fit(); });
  // iOS のダブルタップ拡大・スクロールを抑止
  document.addEventListener('touchmove', (e) => { if (!e.target.closest('#cands, textarea, #bar')) e.preventDefault(); }, { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
}

loadLocal();
bindUi();
resize();
connect();

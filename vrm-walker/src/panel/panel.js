import { icon } from './icons.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const api = window.panel;
const CIRC = 2 * Math.PI * 90;
const WD = ['日', '月', '火', '水', '木', '金', '土'];
const PRESETS = [1, 3, 5, 10, 15, 25, 30, 60];

let state = null;
let tab = 'home';
let sel = 3; // タイマーで選んでいる分
let clockSkew = 0; // メインプロセスとの時計のずれ

// ---------- アイコン ----------
function paintIcons(root = document) {
  for (const el of root.querySelectorAll('[data-icon]')) {
    if (el.dataset.painted) continue;
    el.innerHTML = icon(el.dataset.icon, +el.dataset.size || 16);
    el.dataset.painted = '1';
  }
}
$('#btn-close').innerHTML = icon('x', 16);
$('#t-minus').innerHTML = icon('minus', 16);
$('#t-plus').innerHTML = icon('plus', 16);

// ---------- タブ ----------
const TABS = ['home', 'timer', 'pomo', 'settings'];
function showTab(name) {
  tab = name;
  const idx = TABS.indexOf(name);
  $('#tab-ink').style.transform = `translateX(${idx * 100}%)`;
  for (const b of $$('#tabs button')) b.classList.toggle('on', b.dataset.tab === name);
  for (const p of $$('.page')) {
    const i = TABS.indexOf(p.dataset.page);
    p.classList.toggle('on', i === idx);
    p.classList.toggle('left', i < idx);
  }
}
for (const b of $$('#tabs button')) b.addEventListener('click', () => showTab(b.dataset.tab));

// ---------- 時間の表示 ----------
const fmt = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};
function left(t) {
  return t.paused ? t.remain : t.endAt - (Date.now() + clockSkew);
}
function setRing(el, frac) {
  el.style.strokeDasharray = `${CIRC}`;
  el.style.strokeDashoffset = `${CIRC * (1 - Math.max(0, Math.min(1, frac)))}`;
}

function frame() {
  requestAnimationFrame(frame);
  if (!state) return;
  const now = new Date();
  $('#h-clock').textContent = `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`;
  $('#h-date').textContent = `${now.getMonth() + 1}月${now.getDate()}日(${WD[now.getDay()]})`;
  const t = state.timer;
  // タイマー
  const tt = t?.kind === 'timer' ? t : null;
  const tw = $('#t-ring').closest('.ring-wrap');
  tw.classList.toggle('running', !!tt && !tt.paused);
  tw.classList.toggle('paused', !!tt?.paused);
  if (tt) {
    const l = left(tt);
    $('#t-digits').textContent = fmt(l);
    setRing($('#t-ring'), l / tt.total);
  } else {
    $('#t-digits').textContent = fmt(sel * 60000);
    setRing($('#t-ring'), 1);
  }
  // ポモドーロ
  const pt = t?.kind === 'pomo' ? t : null;
  const pw = $('#p-ring').closest('.ring-wrap');
  pw.classList.toggle('running', !!pt && !pt.paused);
  pw.classList.toggle('paused', !!pt?.paused);
  pw.classList.toggle('break', pt?.phase === 'break');
  if (pt) {
    const l = left(pt);
    $('#p-digits').textContent = fmt(l);
    setRing($('#p-ring'), l / pt.total);
  } else {
    $('#p-digits').textContent = fmt(state.config.pomoWork * 60000);
    setRing($('#p-ring'), 1);
  }
}

// ---------- 描きなおし ----------
function button(cls, iconName, text, onClick, title = '') {
  const b = document.createElement('button');
  b.className = `btn ${cls}`;
  b.innerHTML = `${icon(iconName, 18)}${text ? `<span>${text}</span>` : ''}`;
  if (title) b.title = title;
  b.addEventListener('click', onClick);
  return b;
}

function renderHome() {
  const w = state.world || {};
  $('#h-off').hidden = !!w.enabled;
  $('#h-weather').hidden = !w.enabled;
  $('#h-holiday').hidden = !w.holiday;
  $('#h-holiday').textContent = w.holiday || '';
  const wx = w.weather;
  if (wx) {
    const night = !wx.isDay;
    const ic = night && (wx.icon === 'sun' || wx.icon === 'cloud-sun') ? (wx.icon === 'sun' ? 'moon' : 'cloud-moon') : wx.icon;
    $('#wx-icon').innerHTML = icon(ic, 22);
    $('#wx-icon').className = `wx-icon ${wx.rainNow ? 'rain' : night ? 'night' : ''}`;
    $('#wx-temp').textContent = wx.temp;
    $('#wx-desc').textContent = wx.desc;
    $('#wx-place').innerHTML = `${icon('map-pin', 11)}<span>${esc(w.place?.name || '')}</span>`;
    const chips = [];
    if (wx.rainSoon) chips.push(`<span class="alert">${icon('umbrella', 12)}${wx.rainSoon.hour}時ごろから雨 ${wx.rainSoon.prob}%</span>`);
    chips.push(`<span>${icon('thermometer', 12)}${wx.min}° / ${wx.max}°</span>`);
    chips.push(`<span>体感 ${wx.feels}°</span>`);
    chips.push(`<span>${icon('droplets', 12)}${wx.humidity}%</span>`);
    chips.push(`<span>${icon('sunset', 12)}${wx.sunset}</span>`);
    if (wx.tomorrow) chips.push(`<span>あした ${esc(wx.tomorrow.desc)} ${wx.tomorrow.min}°/${wx.tomorrow.max}°</span>`);
    $('#wx-meta').innerHTML = chips.join('');
  } else if (w.enabled) {
    $('#wx-icon').innerHTML = icon('cloud', 22);
    $('#wx-temp').textContent = '--';
    $('#wx-desc').textContent = '天気を取得中…';
    $('#wx-place').textContent = '';
    $('#wx-meta').innerHTML = '';
  }
  const news = w.news || [];
  $('#n-source').textContent = news[0]?.source || '';
  const ul = $('#h-news');
  ul.replaceChildren();
  if (!w.enabled || !news.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = w.enabled ? '取得中…' : 'オフ';
    ul.append(li);
  }
  for (const n of news.slice(0, 5)) {
    const li = document.createElement('li');
    li.innerHTML = `<span></span>${icon('arrow-up-right', 14)}`;
    li.firstChild.textContent = n.title;
    li.title = n.title;
    li.addEventListener('click', () => api.action({ type: 'open', url: n.link }));
    ul.append(li);
  }
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function render() {
  const { config, timer: t } = state;
  const st = config.stats;
  renderHome();
  $('#btn-visible').innerHTML = icon(state.visible ? 'eye' : 'eye-off', 16);
  $('#btn-visible').classList.toggle('off', !state.visible);
  const u = state.update || {};
  const UPD = { checking: '確認中…', downloading: `v${u.version} をダウンロード中…`, ready: `v${u.version} の準備ができました`, latest: '最新です', error: '確認できませんでした' };
  $('#ver').textContent = `v${state.version}${UPD[u.state] ? `・${UPD[u.state]}` : ''}`;
  $('#update-bar').hidden = u.state !== 'ready';
  $('#update-text').textContent = `新しい版 v${u.version} が届きました`;

  // タイマー
  const tt = t?.kind === 'timer' ? t : null;
  $('#t-label').textContent = tt ? tt.label || 'タイマー' : $('#t-name').value || 'タイマー';
  for (const c of $$('#t-presets .chip')) c.classList.toggle('on', !tt && +c.dataset.min === sel);
  $('#t-minus').title = tt ? '1 分へらす' : '';
  const ta = $('#t-actions');
  ta.replaceChildren();
  if (!tt) {
    ta.append(button('primary', 'play', 'スタート', () => api.timer({ type: 'start', minutes: sel, label: $('#t-name').value.trim() })));
  } else {
    ta.append(
      tt.paused
        ? button('primary', 'play', '再開', () => api.timer({ type: 'resume' }))
        : button('primary', 'pause', '一時停止', () => api.timer({ type: 'pause' })),
      button('round', 'rotate-ccw', '', () => api.timer({ type: 'stop' }), 'やめる'),
    );
  }
  $('#t-name').disabled = !!tt;

  // ポモドーロ
  const pt = t?.kind === 'pomo' ? t : null;
  $('#p-label').textContent = pt ? `${pt.round} 回目・${pt.label}` : `${config.pomoWork} 分集中 + ${config.pomoBreak} 分休憩`;
  const round = pt ? ((pt.round - 1) % 4) + 1 : 0;
  $('#p-dots').innerHTML = [1, 2, 3, 4]
    .map((i) => `<span class="${i < round || (i === round && pt.phase === 'break') ? 'done' : i === round ? 'now' : ''}"></span>`)
    .join('');
  const pa = $('#p-actions');
  pa.replaceChildren();
  if (!pt) {
    pa.append(button('primary', 'play', 'ポモドーロをはじめる', () => api.timer({ type: 'pomo' })));
  } else {
    pa.append(
      pt.paused
        ? button(`primary ${pt.phase === 'break' ? 'mint' : ''}`, 'play', '再開', () => api.timer({ type: 'resume' }))
        : button(`primary ${pt.phase === 'break' ? 'mint' : ''}`, 'pause', '一時停止', () => api.timer({ type: 'pause' })),
      button('round', pt.phase === 'work' ? 'coffee' : 'skip-forward', '', () => api.timer({ type: 'skip' }), pt.phase === 'work' ? 'すぐ休憩する' : '休憩をおわる'),
      button('round', 'square', '', () => api.timer({ type: 'stop' }), 'やめる'),
    );
  }
  $('#s-pomos').textContent = st.pomos;
  $('#s-focus').textContent = st.focusMin;
  $('#s-timers').textContent = st.timers;

  // 設定
  const values = { ...config, openAtLogin: state.openAtLogin };
  for (const seg of $$('.seg')) {
    for (const b of seg.children) b.classList.toggle('on', String(values[seg.dataset.key]) === b.dataset.value);
  }
  for (const sw of $$('.switch')) sw.classList.toggle('on', !!values[sw.dataset.key]);
  $('#m-default').classList.toggle('on', !config.modelPath);
  $('#m-choose').classList.toggle('on', !!config.modelPath);
  if (config.modelPath) $('#m-choose').title = config.modelPath;
  if (document.activeElement !== $('#city')) $('#city').value = config.city || '';
  paintIcons();
}

// ---------- 部品を作る ----------
for (const m of PRESETS) {
  const c = document.createElement('button');
  c.className = 'chip';
  c.dataset.min = m;
  c.innerHTML = m >= 60 ? `${m / 60}<small>時間</small>` : `${m}<small>分</small>`;
  c.addEventListener('click', () => {
    sel = m;
    if (state) render();
  });
  $('#t-presets').append(c);
}
function step(d) {
  const t = state?.timer;
  if (t?.kind === 'timer') api.timer({ type: 'add', minutes: d });
  else {
    sel = Math.max(1, Math.min(180, sel + d));
    render();
  }
}
// 押しっぱなしで続けて変わる
for (const [id, d] of [['#t-minus', -1], ['#t-plus', 1]]) {
  let rep = null;
  const stop = () => clearTimeout(rep);
  $(id).addEventListener('pointerdown', () => {
    step(d);
    const go = (ms) => (rep = setTimeout(() => (step(d), go(Math.max(60, ms * 0.8))), ms));
    go(420);
  });
  $(id).addEventListener('pointerup', stop);
  $(id).addEventListener('pointerleave', stop);
}
$('#t-name').addEventListener('input', () => state && render());
$('#t-name').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !state?.timer) api.timer({ type: 'start', minutes: sel, label: e.target.value.trim() });
});

for (const seg of $$('.seg')) {
  const vals = seg.dataset.values.split(',');
  const labels = seg.dataset.labels ? seg.dataset.labels.split(',') : vals.map((v) => `${v}${seg.dataset.unit || ''}`);
  vals.forEach((v, i) => {
    const b = document.createElement('button');
    b.dataset.value = v;
    b.textContent = labels[i];
    b.addEventListener('click', () => api.set(seg.dataset.key, /^\d+$/.test(v) ? +v : v));
    seg.append(b);
  });
}
for (const sw of $$('.switch')) {
  sw.addEventListener('click', () => api.set(sw.dataset.key, !sw.classList.contains('on')));
}
$('#m-default').addEventListener('click', () => api.action('default-model'));
$('#m-choose').addEventListener('click', () => api.action('choose-model'));
$('#btn-visible').addEventListener('click', () => api.action('toggle-visible'));
$('#btn-quit').addEventListener('click', () => api.action('quit'));
$('#update-bar').addEventListener('click', () => api.action('install-update'));
$('#btn-check').addEventListener('click', () => api.action('check-update'));
$('#h-enable').addEventListener('click', () => api.set('worldTalk', true));
const saveCity = () => api.set('city', $('#city').value.trim());
$('#city').addEventListener('change', saveCity);
$('#city').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') e.target.blur();
});
$('#btn-close').addEventListener('click', () => close());
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') close();
});

// ---------- 開く・閉じる ----------
function close() {
  $('#card').classList.remove('open');
  setTimeout(() => api.action('close'), 200);
}
function open() {
  requestAnimationFrame(() => $('#card').classList.add('open'));
}
window.addEventListener('focus', open);

function apply(s) {
  if (s.timer) clockSkew = s.timer.now - Date.now();
  if (!state) sel = s.config.lastTimer || 3;
  state = s;
  render();
}
api.on('state', apply);
api.on('tab', showTab);
api.on('closing', close);

paintIcons();
showTab('home');
api.state().then((s) => {
  apply(s);
  open();
});
requestAnimationFrame(frame);

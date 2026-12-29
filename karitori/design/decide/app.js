{
const M = KariModel.make(KARI), { NODES, BY, DEF, NOW, LAST } = M, $ = (s) => document.querySelector(s), KEY = 'karitori.decide.v1', L = ['A', 'B', 'C'], COL = ['#ff9a3a', '#7cc8ff', '#d9c8ff'];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'), copy = (o) => JSON.parse(JSON.stringify(o)), ico = (k, b = '') => `<svg class="ic ${b}" viewBox="0 0 512 512" aria-hidden="true"><path d="${ICONS[k] || ICONS.gears}"/></svg>`;
const big = (v) => { v = Math.round(v); for (const [d, n] of [[1e18, 'Qi'], [1e15, 'Qa'], [1e12, 'T'], [1e9, 'B'], [1e6, 'M']]) if (v >= d) return (+(v / d).toPrecision(3)) + n; return v.toLocaleString('en-US'); }, usd = (v) => '$' + big(v);
const parse = (t) => { const m = /^\s*[$＄]?\s*([\d,.]+)\s*(k|m|b|t|qa|qi|万|億|兆)?\s*$/i.exec(String(t).normalize('NFKC')); if (!m) return 0; const v = parseFloat(m[1].replace(/,/g, '')) * ({ k: 1e3, m: 1e6, b: 1e9, t: 1e12, qa: 1e15, qi: 1e18, 万: 1e4, 億: 1e8, 兆: 1e12 }[(m[2] || '').toLowerCase()] || 1); return v >= 1 && v < 1e21 ? Math.round(v) : 0; };
const MARK = [['e1', 'コンベアがつながる', 'belt'], ['rb1', 'ルンバ1号', 'robot'], ['v1', '吸引機', 'vacuum'], ['ra1', 'アームで自動', 'arm'], ['rb4', 'ルンバ4号', 'robot'], [LAST, '最後', 'world']];
const REC = [copy(DEF), { ...copy(DEF), days: 30, last: 1e12, save: 3, day1: 180 }, copy(NOW)];
let S = { v: 1, t: 0, base: 0, cur: 0, pick: -1, plans: copy(REC), ans: {} }; const old = [];
/** 保存してあったものを、形をたしかめてから使う */
function tidy(d) {
  if (!d || !Array.isArray(d.plans)) return null; const num = (v, z, lo, hi) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : z);
  const plans = [0, 1, 2].map((i) => { const p = d.plans[i] || REC[i], o = { days: Math.round(num(p.days, 20, 8, 60)), last: num(p.last, 1e9, 1e3, 1e20), save: Math.round(num(p.save, 2, 1, 6)), ramp: num(p.ramp, 1, 0, 2), day0: num(p.day0, 60, 30, 240), day1: num(p.day1, 120, 30, 400), night: 1, raw: p.raw ? 1 : 0, pin: {}, hand: {} }; for (const k in DEF.pin) o.pin[k] = num(p.pin?.[k], DEF.pin[k], 0.1, 0.95); for (const k in p.hand || {}) if (BY.has(k) && +p.hand[k] >= 1) o.hand[k] = +p.hand[k]; return o; }), ans = {};
  for (const [, , l] of GROUPS) for (const [id, , , o] of l) { const a = d.ans?.[id]; if (a) ans[id] = { i: o[a.i] ? +a.i : -1, x: String(a.x || '').slice(0, 400) }; } return { v: 1, t: +d.t || 0, base: +d.base || 0, cur: [0, 1, 2].includes(d.cur) ? d.cur : 0, pick: [0, 1, 2].includes(d.pick) ? d.pick : -1, plans, ans };
}
// 計算はおぼえておく
const memo = new Map(), solve = (o) => { const k = JSON.stringify(o); let r = memo.get(k); if (!r) { if (memo.size > 400) memo.clear(); r = M.solve(o); r.slow = M.run(o, r.C, r.P, 0.6, r.night).days; r.fast = M.run(o, r.C, r.P, 1.4, r.night).days; memo.set(k, r); } return r; }, me = () => S.plans[S.cur], dayOf = (r, id) => (id === LAST ? r.days : r.at[id]);
const span = (r) => { const m = Math.round(r.min); return m < 60 ? m + '分' : Math.floor(m / 60) + '時間' + (m % 60 ? (m % 60) + '分' : ''); }, at = (id) => (r) => (r.at[id] ? r.at[id] + '日目' : 'なし');
// ---- 数字 ----
const pin = (id, t, d, f) => ({ t, d, get: (o) => o.pin[id], set: (o, v) => { o.pin[id] = v; o.raw = 0; }, o: f.map((v, i) => [v, ['早め', 'ふつう', 'おそめ'][i]]), sub: at(id) });
const KNOBS = [
  { id: 'last', t: '最後のアップグレードの値段', d: '大きいほど、数字のふえ方がはげしくなる。', get: (o) => o.last, set: (o, v) => { o.last = v; o.raw = 0; delete o.hand[LAST]; }, o: [[1e8, '$100M'], [1e9, '$1B'], [1e10, '$10B'], [1e12, '$1T'], [1e15, '$1Qa']], sub: (r) => (r.miss ? 'むずかしい' : 'かぼちゃ' + usd(r.P[6])), free: 1 },
  { id: 'days', t: '1周は何日?', d: '全部買い終わるまでの日数。', get: (o) => o.days, set: (o, v) => { o.days = v; o.raw = 0; }, o: [[14, '14日'], [20, '20日'], [30, '30日'], [45, '45日']], sub: span },
  { id: 'save', t: '最後の1個のために、何日貯める?', d: 'ほかを全部買ったあと、最後だけを目ざす日数。', get: (o) => o.save, set: (o, v) => { o.save = v; o.raw = 0; }, o: [[1, '1日'], [2, '2日'], [3, '3日'], [5, '5日']], sub: (r) => '次に高い物 ' + usd(Math.max(...NODES.filter((n) => n.id !== LAST).map((n) => r.C[n.id]))) },
  { id: 'ramp', t: '一晩に買える数', d: '序盤から毎晩たくさん買うか、あとでどっさり買うか。', get: (o) => o.ramp, set: (o, v) => { o.ramp = v; o.raw = 0; }, o: [[0, '毎晩ほぼ同じ'], [0.5, '少しずつふえる'], [1, '終盤にどっさり']], sub: (r) => { const f = (l) => Math.round(l.reduce((a, x) => a + x.buys.length, 0) / Math.max(1, l.length)), n = Math.max(1, Math.round(r.R.length / 4)); return `最初${f(r.R.slice(0, n))}個 → 後半${f(r.R.slice(-n * 2, -n))}個`; } },
  { id: 'day0', t: '最初の一日の長さ', d: '', get: (o) => o.day0, set: (o, v) => { o.day0 = v; }, o: [[45, '45秒'], [60, '60秒'], [75, '75秒'], [90, '90秒']], sub: (r) => '1周 ' + span(r) },
  { id: 'day1', t: '強化しきった一日の長さ', d: '', get: (o) => o.day1, set: (o, v) => { o.day1 = v; }, o: [[90, '90秒'], [120, '2分'], [180, '3分'], [240, '4分']], sub: (r) => '1周 ' + span(r) },
  { id: 'e1', ...pin('e1', 'コンベアが泉までつながる日', 'ここまでは、自分の足で運ぶ。', [0.2, 0.3, 0.45]) }, { id: 'rb1', ...pin('rb1', 'ルンバ1号が来る日', 'まだ抜くだけ。', [0.3, 0.42, 0.6]) },
  { id: 'v1', ...pin('v1', '吸引機が手に入る日', '', [0.35, 0.5, 0.65]) }, { id: 'ra1', ...pin('ra1', 'アームで自動になる日', '何もしなくても、お金が入りはじめる。', [0.45, 0.58, 0.72]) },
  { id: 'rb4', ...pin('rb4', 'ルンバが4台そろう日', '', [0.7, 0.85, 0.93]) },
];
$('#knobs').innerHTML = KNOBS.map((k) => `<div data-k="${k.id}"><h3>${k.t}</h3>${k.d ? `<p>${k.d}</p>` : ''}<div class="chips">${k.o.map(([, n], i) => `<button data-i="${i}"><b>${n}</b><small>&nbsp;</small></button>`).join('')}</div>${k.free ? '<label class="free">自分で書く <input id="lastin" inputmode="text" autocomplete="off" placeholder="例 5B"></label>' : ''}</div>`).join('');
let job = 0;
/** ボタンの下の「選んだときの結果」を、少しずつ計算して出す */
function hints() { const my = ++job, todo = []; for (const k of KNOBS) k.o.forEach(([v], i) => todo.push([k, v, i])); const go = () => { if (my !== job) return; const t0 = performance.now(); while (todo.length && performance.now() - t0 < 24) { const [k, v, i] = todo.shift(), o = copy(me()); k.set(o, v); $(`[data-k="${k.id}"] [data-i="${i}"] small`).textContent = k.sub(solve(o)); } if (todo.length) setTimeout(go, 12); }; setTimeout(go, 30); }
// ---- 図 ----
function chart() {
  const s = $('#chart svg'), W = s.clientWidth || 600, R = S.plans.map(solve), D = Math.max(...R.map((r) => r.days)), nar = W < 620, x0 = 70, x1 = W - 14, gh = nar ? 200 : 250, y0 = 14, top = Math.max(...R.flatMap((r) => r.R.map((q) => q.inc))), lo = 0.5, hi = Math.log10(top) + 0.3, X = (d) => x0 + ((d - 1) / Math.max(1, D - 1)) * (x1 - x0), Y = (v) => y0 + gh - ((Math.log10(Math.max(4, v)) - lo) / (hi - lo)) * gh; let h = '';
  for (let e = 1; e <= hi; e += hi > 10 ? 3 : 2) h += `<path d="M${x0} ${Y(10 ** e)}H${x1}" stroke="#ffffff2b"/><text x="${x0 - 8}" y="${Y(10 ** e) + 4}" text-anchor="end">${usd(10 ** e)}</text>`;
  const step = D > 40 || (nar && D > 24) ? 10 : 5; for (let d = 1; d <= D; d = d === 1 ? step : d + step) h += `<text x="${X(d)}" y="${y0 + gh + 20}" text-anchor="${d === 1 ? 'start' : 'middle'}">${d}日</text>`;
  for (const i of [0, 1, 2].filter((q) => q !== S.cur).concat(S.cur)) { const r = R[i], on = i === S.cur; h += `<path d="M${r.R.map((q) => X(q.d).toFixed(1) + ' ' + Y(q.inc).toFixed(1)).join('L')}" fill="none" stroke="${COL[i]}" stroke-width="${on ? 5 : 2.5}" stroke-linejoin="round" opacity="${on ? 1 : 0.75}"/><circle cx="${X(r.days)}" cy="${Y(r.R.at(-1).inc)}" r="${on ? 7 : 5}" fill="${COL[i]}"/>`; }
  h += `<text x="${x0 + 6}" y="${y0 + 10}">1日の稼ぎ</text>`; const rh = 44, ty = y0 + gh + 36;
  R.forEach((r, i) => { const y = ty + i * rh + 18; h += `<text x="14" y="${y + 5}" style="fill:${COL[i]};font-size:17px;font-weight:800">${L[i]}</text><path d="M${x0} ${y}H${X(r.days)}" stroke="${COL[i]}" stroke-width="3" opacity=".6"/>`; const z = nar ? 22 : 30, ms = MARK.map(([id, name, ic]) => ({ name, ic, d: dayOf(r, id) })).filter((m) => m.d).sort((a, b) => a.d - b.d); let px = -99; for (const m of ms) px = m.x = Math.max(X(m.d), px + z + 2); px = x1 + z / 2 + 8; for (const m of [...ms].reverse()) px = m.x = Math.min(m.x, px - z - 2); for (const { name, ic, d, x } of ms) h += `<g transform="translate(${x - z / 2} ${y - z / 2})"><title>${L[i]} ${name} ${d}日目</title><rect width="${z}" height="${z}" rx="8" fill="${COL[i]}"/><path transform="translate(${z * 0.14} ${z * 0.14}) scale(${(z * 0.72) / 512})" fill="#12305e" d="${ICONS[ic] || ICONS.gears}"/></g>`; });
  // 印の名前
  let lx = 14, ly = ty + 3 * rh + 16; for (const [, name, ic] of MARK.filter((m) => m[0] !== 'rb4')) { const w = name.length * 13.5 + 36; if (lx + w > W) { lx = 14; ly += 24; } h += `<path transform="translate(${lx} ${ly - 14}) scale(.035)" fill="#e4ecfa" d="${ICONS[ic] || ICONS.gears}"/><text x="${lx + 23}" y="${ly}">${name === 'ルンバ1号' ? 'ルンバ1号・4号' : name}</text>`; lx += w + (name === 'ルンバ1号' ? 38 : 0); }
  s.setAttribute('viewBox', `0 0 ${W} ${ly + 12}`); s.style.height = ly + 12 + 'px'; s.innerHTML = h;
}
// ---- 表 ----
const most = (r) => Math.max(...r.R.map((q) => q.buys.length)), idle = (r) => r.R.slice(0, -1).filter((q) => !q.buys.length).length;
const ROWS = [['1周の長さ', (r) => `${r.days}日・${span(r)}`], ['うまい人 / ゆっくりな人', (r) => `${r.fast}日 / ${r.slow}日`], ['最後のアップグレード', (r) => usd(r.C[LAST])], ['1日目の稼ぎ', (r) => usd(r.R[0].inc)], ['最後の日の稼ぎ', (r) => usd(r.R.at(-1).inc)], ['コンベアがつながる', at('e1')], ['ルンバ1号', at('rb1')], ['吸引機', at('v1')], ['アームで自動', at('ra1')], ['ルンバ4号', at('rb4')], ['かぼちゃ1個', (r) => usd(r.P[6])], ['何も買えない夜', (r) => idle(r) + '回'], ['一晩でいちばん多く買う数', (r) => most(r) + '個']];
function compare() { const R = S.plans.map(solve); $('#cmp').innerHTML = `<thead><tr><th></th>${L.map((l, i) => `<th style="--col:var(--${l.toLowerCase()})"><b>${l}</b>${S.plans[i].raw ? 'いまのゲーム' : ''}</th>`).join('')}</tr></thead><tbody>${ROWS.map(([n, f]) => `<tr><th>${n}</th>${R.map((r) => `<td>${f(r)}</td>`).join('')}</tr>`).join('')}<tr><th>どれにする?</th>${L.map((l, i) => `<td><button class="btn${S.pick === i ? ' main' : ''}" data-pick="${i}" aria-pressed="${S.pick === i}">${S.pick === i ? l + 'に決定' : l + 'にする'}</button></td>`).join('')}</tr></tbody>`; }
function nights() { const r = solve(me()); $('#nights').innerHTML = r.R.map((q) => `<div class="night"><b>${q.d}日</b><em>${usd(q.inc)}</em><div>${q.buys.length ? q.buys.map((id) => BY.get(id)).sort((a, b) => b.big - a.big).map((n) => (n.big || n.id === LAST ? `<span title="${esc(n.name)} ${usd(r.C[n.id])}">${ico(n.icon, n.b)}${esc(n.name)}</span>` : `<span style="margin:0" title="${esc(n.name)} ${usd(r.C[n.id])}">${ico(n.icon, n.b)}</span>`)).join('') : '<em>貯める</em>'}</div></div>`).join(''); }
let br = '', find = ''; const BR = [['', '全部'], ['R', '手・道具・ルンバ'], ['G', '畑と作物'], ['Y', '商売と時間'], ['B', '泉とコンベア'], ['!', '書きかえた物']];
$('#filter').insertAdjacentHTML('beforeend', BR.map(([k, n]) => `<button class="btn" data-b="${k}">${n}</button>`).join(''));
function list() {
  const o = me(), r = solve(o), foc = document.activeElement?.id; const rows = NODES.filter((n) => (!br || (br === '!' ? o.hand[n.id] : n.b === br)) && (!find || n.name.includes(find))).sort((a, b) => (b.id === LAST) - (a.id === LAST) || r.C[a.id] - r.C[b.id]);
  $('#list tbody').innerHTML = rows.map((n) => `<tr class="${o.hand[n.id] ? 'hand' : ''}${n.id === LAST ? ' end' : ''}"><td><div class="n">${ico(n.icon, n.b)}<span>${esc(n.name)}${n.id === LAST ? '<small>最後のアップグレード</small>' : ''}</span></div></td><td>${usd(n.cost)}</td><td><input id="p-${n.id}" data-p="${n.id}" value="${usd(r.C[n.id])}" aria-label="${esc(n.name)}の値段" autocomplete="off"></td><td>${dayOf(r, n.id) ? dayOf(r, n.id) + '日目' : 'なし'}</td></tr>`).join('') || '<tr><td colspan="4">あてはまる物がありません</td></tr>'; if (foc?.startsWith('p-')) document.getElementById(foc)?.focus(); document.querySelectorAll('[data-b]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.b === br));
}
// ---- 中身の質問 ----
const QS = GROUPS.flatMap((g) => g[2]), done = (id) => { const a = S.ans[id]; return !!a && (a.i >= 0 || !!a.x.trim()); };
$('#qs').innerHTML = GROUPS.map(([g, ic, l]) => `<div class="group"><h3>${ico(ic)}${g}</h3>${l.map(([id, t, d, o, cur]) => `<div class="q" data-q="${id}"><h3>${t}</h3>${d ? `<p>${d}</p>` : ''}<div class="opts">${o.map(([n, x, im], i) => `<button data-a="${i}" aria-pressed="false">${im ? `<img src="${im}" alt="${n}の見た目">` : ''}<b>${n}</b>${x ? `<span>${x}</span>` : ''}${i === 0 || i === cur ? `<i>${[i === 0 ? 'おすすめ' : '', i === cur ? 'いまのゲーム' : ''].filter(Boolean).join('・')}</i>` : ''}</button>`).join('')}</div><input id="x-${id}" data-x="${id}" placeholder="ほかの案やメモ" aria-label="${t} ほかの案やメモ" autocomplete="off" maxlength="400"></div>`).join('')}</div>`).join('');
function answers(all) { for (const [id] of QS) { const a = S.ans[id]; document.querySelectorAll(`[data-q="${id}"] [data-a]`).forEach((b) => b.setAttribute('aria-pressed', !!a && a.i === +b.dataset.a)); if (all) document.getElementById('x-' + id).value = a?.x || ''; } }
function summary() {
  const n = QS.filter((q) => done(q[0])).length, i = S.pick, o = S.plans[i], r = o && solve(o), out = [];
  if (o) { out.push(`■ 数字は ${L[i]}案`, `1周 ${r.days}日・${span(r)}`, `最後のアップグレード ${usd(r.C[LAST])}`, `一日 ${o.day0}秒 → ${o.day1}秒`, ...MARK.slice(0, 5).map(([id, t]) => `${t} ${r.at[id] || '-'}日目`)); const h = Object.keys(o.hand); if (h.length) out.push('手で書きかえた値段: ' + h.map((k) => `${BY.get(k).name} ${usd(o.hand[k])}`).join('、')); } else out.push('■ 数字は まだ決まっていません(「見比べる」で選べます)');
  out.push('', `■ 中身 ${n} / ${QS.length}`); for (const [g, , l] of GROUPS) for (const [id, t, , op] of l) if (done(id)) { const a = S.ans[id]; out.push(`${t} → ${[a.i >= 0 ? op[a.i][0] : '', a.x.trim()].filter(Boolean).join(' / ')}`); } $('#sum').textContent = out.join('\n'); return [n, i >= 0];
}
// ---- 保存 ----
let db = null, ready = false, busy = false, again = false, timer = 0, state = '読みこみ中'; const status = () => { const n = QS.filter((q) => done(q[0])).length + (S.pick >= 0); $('#save').textContent = `決まった ${n}/${QS.length + 1}・${state}`; };
const local = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
async function push() { if (!db || !ready) return; if (busy) { again = true; return; } busy = true; try { const d = copy(S); delete d.base; d.text = $('#sum').textContent; await db.doc('decide/main').set(d); S.base = d.t; local(); state = '保存しました'; } catch { state = 'この端末にだけ保存'; } busy = false; status(); if (again) { again = false; push(); } }
function touch() { S.t = Date.now(); local(); if (db && ready) state = '保存中'; clearTimeout(timer); timer = setTimeout(push, 700); }
async function sync() { let u = null; try { u = await self.claude?.use('db'); } catch {} if (!u) { state = 'この端末にだけ保存'; return status(); } db = u; try { const s = await db.doc('decide/main').get(), d = s.exists ? tidy(copy(s.data())) : null; if (s.metadata?.fromCache && !s.exists) { state = 'この端末にだけ保存'; return status(); } ready = true; if (d && d.t !== S.base) { S = { ...d, base: d.t }; local(); draw(true); } else if (S.t && S.t !== S.base) return push(); state = d ? '保存しました' : '選ぶと保存されます'; } catch { state = 'この端末にだけ保存'; } status(); }
// ---- まとめて描く ----
function tabs() { $('#tabs').innerHTML = S.plans.map((o, i) => { const r = solve(o); return `<button data-t="${i}" style="--col:${COL[i]}" aria-pressed="${S.cur === i}"><b>${L[i]}${S.pick === i ? '<i>決定</i>' : ''}</b><span>${r.days}日・${span(r)}<br>最後は${usd(r.C[LAST])}</span></button>`; }).join(''); }
function draw(all) {
  document.body.className = 'p' + S.cur; const o = me(), r = solve(o); tabs(); chart(); compare(); nights(); list(); answers(all); summary(); status(); $('#numh').textContent = `${L[S.cur]}案の数字`; $('#undo').disabled = !old.length;
  for (const k of KNOBS) { const off = o.raw && !/^day[01]$/.test(k.id); document.querySelectorAll(`[data-k="${k.id}"] [data-i]`).forEach((b) => b.setAttribute('aria-pressed', !off && k.o[b.dataset.i][0] === k.get(o))); } const li = $('#lastin'); if (document.activeElement !== li) li.value = usd(r.C[LAST]);
  $('#miss').textContent = r.miss === 'high' ? `${o.days}日で全部買うと、最後は安くても${usd(r.C[LAST])}になります。日数を減らすか、値段を上げてください。` : r.miss === 'low' ? `${o.days}日では、最後は${usd(r.C[LAST])}までしか届きません。日数をふやしてください。` : !r.ok ? '120日かけても全部は買えません。高すぎる値段があります。' : o.raw ? 'いまのゲームの値段をそのまま計算しています。日数や値段を選ぶと、144個を計算し直します。' : ''; hints();
}
const change = (f) => { old.push(JSON.stringify([S.cur, me()])); if (old.length > 60) old.shift(); f(me()); touch(); draw(); };
addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.t) { S.cur = +d.t; touch(); draw(); } else if (d.i) { const k = KNOBS.find((q) => q.id === b.closest('[data-k]').dataset.k); change((o) => k.set(o, k.o[d.i][0])); }
  else if (d.pick) { S.pick = S.pick === +d.pick ? -1 : +d.pick; touch(); tabs(); compare(); summary(); status(); document.querySelector(`[data-pick="${d.pick}"]`).focus({ preventScroll: true }); }
  else if (d.b !== undefined) { br = d.b; list(); } else if (d.a) { const id = b.closest('[data-q]').dataset.q, a = S.ans[id] || { i: -1, x: '' }; a.i = a.i === +d.a ? -1 : +d.a; S.ans[id] = a; touch(); answers(); summary(); status(); }
  else if (b.id === 'undo') { const q = old.pop(); if (q) { const [i, o] = JSON.parse(q); S.cur = i; S.plans[i] = o; touch(); draw(); } } else if (b.id === 'rec') change(() => { S.plans[S.cur] = copy(DEF); }); else if (b.id === 'now') change(() => { S.plans[S.cur] = copy(NOW); });
  else if (b.id === 'copy') navigator.clipboard.writeText($('#sum').textContent).then(() => { b.textContent = 'コピーしました'; setTimeout(() => (b.textContent = 'この内容をコピー'), 1800); }, () => { const s = getSelection(); s.selectAllChildren($('#sum')); b.textContent = '文字を選びました。コピーしてください'; });
});
addEventListener('change', (e) => {
  const t = e.target; if (t.id === 'lastin') { const v = parse(t.value); if (v >= 1000 && v !== me().last) change((o) => KNOBS[0].set(o, v)); t.blur(); t.value = usd(solve(me()).C[LAST]); }
  else if (t.dataset.p) { const id = t.dataset.p, r = solve(me()), v = parse(t.value); if (t.value.trim() === usd(r.C[id])) return; if (!t.value.trim()) change((o) => { delete o.hand[id]; }); else if (v) change((o) => { v === r.made[id] ? delete o.hand[id] : (o.hand[id] = v); }); else t.value = usd(r.C[id]); }
});
addEventListener('input', (e) => { const t = e.target; if (t.id === 'find') { find = t.value.trim(); list(); } else if (t.dataset.x) { const a = S.ans[t.dataset.x] || { i: -1, x: '' }; a.x = t.value; S.ans[t.dataset.x] = a; touch(); summary(); status(); } });
addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('#lastin,[data-p]') && !e.isComposing) e.target.blur(); });
try { const d = tidy(JSON.parse(localStorage.getItem(KEY))); if (d) S = d; } catch {}
draw(true); const ro = new ResizeObserver(() => chart()); ro.observe($('#chart')); document.fonts?.ready.then(chart); sync();
}

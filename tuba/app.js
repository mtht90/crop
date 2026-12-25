// 画面とキー入力。
'use strict';
{
  const $ = id => document.getElementById(id);
  const EN = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  const JA = ['ド', 'レ♭', 'レ', 'ミ♭', 'ミ', 'ファ', 'ソ♭', 'ソ', 'ラ♭', 'ラ', 'シ♭', 'シ'];
  const STEP = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6];
  const mod = m => ((m % 12) + 12) % 12;
  const oct = m => Math.floor(m / 12) - 1;
  const en = m => EN[mod(m)] + oct(m);

  // ---- 設定(このブラウザに覚えておく)
  const set = { tone: 'tuba', tube: 'Bb', oct: 0, dyn: 2, vol: 70 };
  try {
    const s = JSON.parse(localStorage.getItem('tuba.v1')) || {};
    if (TONES.some(t => t.id === s.tone)) set.tone = s.tone;
    if (TUBES.some(t => t.id === s.tube)) set.tube = s.tube;
    if ([-1, 0, 1, 2].includes(s.oct)) set.oct = s.oct;
    if (DYNAMICS[s.dyn]) set.dyn = s.dyn;
    if (s.vol >= 0 && s.vol <= 100) set.vol = s.vol;
  } catch { /* 保存できない環境では毎回はじめの設定 */ }
  const save = () => { try { localStorage.setItem('tuba.v1', JSON.stringify(set)); } catch { /* 同上 */ } };
  const tone = () => TONES.find(t => t.id === set.tone);
  const base = () => TUBES.find(t => t.id === set.tube).base + set.oct * 12;

  // ---- 演奏の状態。押しているもの(キーや指)ごとに覚え、左手はあとから押したほうが鳴る
  const breath = new Map(); // 押しているもの → PARTIALS の添字
  const valves = new Map(); // 押しているもの → VALVES の添字
  const partial = () => [...breath.values()].at(-1);
  const pressed = i => [...valves.values()].includes(i);
  const drop = () => VALVES.reduce((s, v, i) => s + (pressed(i) ? v.down : 0), 0);
  const midi = p => base() + PARTIALS[p].up - drop();

  let synth, settle;
  const audio = () => {
    if (!synth) { synth = new Synth(); synth.setVolume(set.vol / 100); }
    if (synth.ctx.state !== 'running') synth.ctx.resume();
    return synth;
  };
  const tongue = () => { if (partial() !== undefined) audio().attack(tone(), midi(partial()), set.dyn); };

  function blow(id, i) {
    if (breath.get(id) === i) return;
    const was = partial();
    breath.delete(id);
    breath.set(id, i);
    if (was === undefined) tongue(); else audio().move(midi(i), true);
    paint();
  }
  function unblow(id) {
    if (!breath.delete(id)) return;
    if (partial() === undefined) synth?.release(); else synth?.move(midi(partial()), true);
    paint();
  }
  function valve(id, i) {
    if (i === undefined ? !valves.delete(id) : valves.get(id) === i) return;
    if (i !== undefined) valves.set(id, i);
    // 2本以上を同時に押したつもりのわずかなずれで、途中の音が鳴らないように少し待つ
    clearTimeout(settle);
    settle = setTimeout(() => { if (partial() !== undefined) synth?.move(midi(partial()), false); }, 15);
    paint();
  }
  function allOff() { breath.clear(); valves.clear(); synth?.release(); paint(); }

  // ---- 画面を組み立てる
  const cls = i => ['high', 'mid', 'low'][PARTIALS[i].row];
  $('keys').innerHTML = [0, 1, 2].map(r => `<div class="row r${r}">` + PARTIALS.map((p, i) =>
    p.row === r ? `<div class="key ${cls(i)}" data-p="${i}"><kbd>${p.key}</kbd><span></span></div>` : '').join('') + '</div>').join('');
  $('valves').innerHTML = VALVES.map((v, i) =>
    `<div class="valve" data-v="${i}"><i class="cap">${v.no}</i><i class="stem"></i><i class="case"><kbd>${v.key}</kbd></i><span>${v.finger}</span></div>`).join('');
  $('tones').innerHTML = TONES.map((t, i) => `<button type="button" data-tone="${t.id}">${i < 9 ? `<kbd>${i + 1}</kbd>` : ''}${t.name}</button>`).join('');
  $('tubes').innerHTML = TUBES.map(t => `<button type="button" data-tube="${t.id}">${t.name}</button>`).join('');
  $('octs').innerHTML = [-1, 0, 1, 2].map(o => `<button type="button" data-oct="${o}">${o > 0 ? '+' + o : o < 0 ? '−1' : '0'}</button>`).join('');
  $('dyns').innerHTML = DYNAMICS.map((d, i) => `<button type="button" data-dyn="${i}">${d.name}</button>`).join('');

  const keyEls = [...document.querySelectorAll('[data-p]')].sort((a, b) => a.dataset.p - b.dataset.p);
  const valveEls = [...document.querySelectorAll('[data-v]')];

  // 運指表: 各音を、下げる量がいちばん少ない倍音で吹く
  function chart() {
    const list = [], b = base();
    const ups = PARTIALS.map((p, i) => ({ i, up: p.up })).sort((x, y) => x.up - y.up);
    for (let m = b + ups[0].up; m <= b + ups.at(-1).up; m++) {
      const p = ups.find(u => b + u.up >= m);
      list.push({ m, i: p.i, c: COMBOS[b + p.up - m] });
    }
    $('chart').innerHTML = list.map(({ m, i, c }) =>
      `<li data-m="${m}"><b>${en(m)}</b><em>${JA[mod(m)]}</em><kbd>${PARTIALS[i].key}</kbd><span class="dots" role="img" aria-label="${c ? c.split('').join('と') + '番' : '開放'}">${VALVES.map(v =>
        `<i class="${c.includes(v.no) ? 'on' : ''}">${v.no}</i>`).join('')}</span></li>`).join('');
  }

  // 五線譜(ヘ音記号)。はみ出す高さはオクターブ記号でずらす
  function staff(m) {
    const G = 6, Y = 74; // G = 線の間隔の半分、Y = いちばん下の線
    let s = [0, 1, 2, 3, 4].map(i => `<path d="M8 ${Y - i * G * 2}H172"/>`).join('');
    s += `<path class="clef" d="M18 ${Y - 36}c1-9 18-10 18 3c0 13-9 21-19 26"/><circle class="ink" cx="20" cy="${Y - 35}" r="3.6"/><circle class="ink" cx="42" cy="${Y - 41}" r="2"/><circle class="ink" cx="42" cy="${Y - 31}" r="2"/>`;
    if (m !== undefined) {
      let st = (oct(m) * 7) + STEP[mod(m)] - 18, sh = 0;
      while (st > 13) { st -= 7; sh++; }
      while (st < -6) { st += 7; sh--; }
      const y = Y - st * G, x = 108;
      for (let l = 10; l <= st; l += 2) s += `<path d="M${x - 13} ${Y - l * G}h26"/>`;
      for (let l = -2; l >= st; l -= 2) s += `<path d="M${x - 13} ${Y - l * G}h26"/>`;
      s += `<ellipse class="note" cx="${x}" cy="${y}" rx="8" ry="5.6" transform="rotate(-18 ${x} ${y})"/>`;
      if (EN[mod(m)].length > 1) s += `<text x="${x - 24}" y="${y + 6}">♭</text>`;
      if (sh) s += `<text class="ott" x="136" y="${sh > 0 ? 14 : 116}">${['', '8', '15', '22'][Math.abs(sh)]}${sh > 0 ? 'va' : 'vb'}</text>`;
    }
    $('staff').innerHTML = s;
  }

  let shown;
  function paint() {
    const p = partial(), m = p === undefined ? undefined : midi(p);
    keyEls.forEach((el, i) => {
      el.classList.toggle('on', i === p);
      el.lastElementChild.textContent = en(midi(i));
    });
    valveEls.forEach((el, i) => el.classList.toggle('on', pressed(i)));
    if (m !== undefined && m !== shown) {
      shown = m;
      $('note').textContent = en(m);
      $('doremi').textContent = JA[mod(m)];
      staff(m);
    }
    document.body.classList.toggle('sounding', m !== undefined);
    document.querySelector('#chart li.on')?.classList.remove('on');
    if (m !== undefined) document.querySelector(`#chart [data-m="${m}"]`)?.classList.add('on');
    if (m !== undefined && !raf) raf = requestAnimationFrame(rings);
  }
  function marks() {
    for (const k of ['tone', 'tube', 'oct', 'dyn'])
      document.querySelectorAll(`[data-${k}]`).forEach(b => b.setAttribute('aria-pressed', b.dataset[k] === String(set[k])));
    $('vol').value = set.vol;
    save();
  }

  // ベルの光が音量に合わせてふくらむ
  let raf = 0;
  const wave = new Float32Array(1024), calm = matchMedia('(prefers-reduced-motion: reduce)');
  function rings() {
    raf = 0;
    if (!synth || calm.matches) return;
    synth.meter.getFloatTimeDomainData(wave);
    const lv = Math.min(1, Math.sqrt(wave.reduce((a, x) => a + x * x, 0) / wave.length) * 5);
    $('glow').style.transform = `scale(${1 + lv * .16})`;
    if (partial() !== undefined || lv > .004) raf = requestAnimationFrame(rings);
    else $('glow').style.transform = '';
  }

  function choose(k, v) {
    set[k] = v;
    if (k === 'dyn') synth?.setDyn(v);
    else if (k === 'tone') tongue();
    else { if (partial() !== undefined) synth?.move(midi(partial()), true); chart(); }
    marks();
    paint();
  }

  // ---- キーボード(e.code なので日本語入力がオンでも、配列が違っても位置で効く)
  const nudge = d => choose('dyn', Math.min(DYNAMICS.length - 1, Math.max(0, set.dyn + d)));
  const P = Object.fromEntries(PARTIALS.map((p, i) => [p.code, i]));
  const V = Object.fromEntries(VALVES.map((v, i) => [v.code, i]));
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const c = e.code, digit = /^Digit([1-9])$/.exec(c)?.[1];
    const act = c in P ? () => blow(c, P[c])
      : c in V ? () => valve(c, V[c])
      : c === 'Space' ? tongue
      : c === 'KeyX' ? () => nudge(-1)
      : c === 'KeyC' ? () => nudge(1)
      : digit && TONES[digit - 1] ? () => choose('tone', TONES[digit - 1].id) : null;
    if (!act) return;
    e.preventDefault();
    if (!e.repeat) act();
  });
  addEventListener('keyup', e => {
    if (e.code === 'Space') e.preventDefault();
    unblow(e.code);
    valve(e.code);
    // macOS は Command を押している間に離したキーの keyup が来ない
    if (e.key === 'Meta') allOff();
  });
  addEventListener('blur', allOff);
  document.addEventListener('visibilitychange', () => { if (document.hidden) allOff(); });

  // ---- マウスとタッチ(押したまま隣へすべらせてもよい)
  const at = e => document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-p],[data-v]');
  const fingers = new Map(); // pointerId → 'p' か 'v'
  $('stage').addEventListener('pointerdown', e => {
    const el = at(e);
    if (!el || e.button) return;
    e.preventDefault();
    window.focus();
    if (e.target.hasPointerCapture?.(e.pointerId)) e.target.releasePointerCapture(e.pointerId);
    const kind = el.dataset.p ? 'p' : 'v';
    fingers.set(e.pointerId, kind);
    (kind === 'p' ? blow : valve)(e.pointerId, +el.dataset[kind]);
  });
  addEventListener('pointermove', e => {
    const kind = fingers.get(e.pointerId), v = kind && at(e)?.dataset[kind];
    if (v !== undefined) (kind === 'p' ? blow : valve)(e.pointerId, +v);
  });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => {
    if (!fingers.delete(e.pointerId)) return;
    unblow(e.pointerId);
    valve(e.pointerId);
    audio(); // iOS は指を離したときに初めて音を許すことがある
  });
  $('stage').addEventListener('contextmenu', e => e.preventDefault());

  document.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.tone) choose('tone', d.tone);
    if (d.tube) choose('tube', d.tube);
    if (d.oct) choose('oct', +d.oct);
    if (d.dyn) choose('dyn', +d.dyn);
  });
  $('vol').addEventListener('input', e => { set.vol = +e.target.value; synth?.setVolume(set.vol / 100); save(); });

  marks();
  chart();
  staff();
  paint();
}

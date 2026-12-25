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
  const set = { tone: 'tuba', tube: 'Bb', oct: 0, dyn: 2, vol: 70, flip: false, left: 'air' };
  try {
    const s = JSON.parse(localStorage.getItem('tuba.v1')) || {};
    if (TONES.some(t => t.id === s.tone)) set.tone = s.tone;
    if (TUBES.some(t => t.id === s.tube)) set.tube = s.tube;
    if ([-1, 0, 1, 2].includes(s.oct)) set.oct = s.oct;
    if (DYNAMICS[s.dyn]) set.dyn = s.dyn;
    set.flip = s.flip === true;
    if (s.left === 'direct') set.left = s.left;
    if (s.vol >= 0 && s.vol <= 100) set.vol = s.vol;
  } catch { /* 保存できない環境では毎回はじめの設定 */ }
  const save = () => { try { localStorage.setItem('tuba.v1', JSON.stringify(set)); } catch { /* 同上 */ } };
  const tone = () => TONES.find(t => t.id === set.tone);
  const base = () => TUBES.find(t => t.id === set.tube).base + set.oct * 12;

  // ---- 演奏の状態。押しているもの(キーや指)ごとに覚え、左手はあとから押したほうが鳴る
  const breath = new Map(); // 押しているもの → BLOWS の添字
  const valves = new Map(); // 押しているもの → VALVES の添字
  const blown = () => [...breath.values()].at(-1);
  const pressed = i => [...valves.values()].includes(i);
  const drop = () => VALVES.reduce((s, v, i) => s + (pressed(i) ? v.down : 0), 0);
  const midi = p => base() + BLOWS[p].up - drop();

  let synth, settle;
  const audio = () => {
    if (!synth) { synth = new Synth(); synth.setVolume(set.vol / 100); }
    if (synth.ctx.state !== 'running') synth.ctx.resume();
    return synth;
  };
  const tongue = () => { if (blown() !== undefined) audio().attack(tone(), midi(blown()), set.dyn); };

  function blow(id, i) {
    if (breath.get(id) === i) return;
    const was = blown();
    breath.delete(id);
    breath.set(id, i);
    if (was === undefined) tongue(); else audio().move(midi(i), true);
    paint();
  }
  function unblow(id) {
    if (!breath.delete(id)) return;
    if (blown() === undefined) synth?.release(); else synth?.move(midi(blown()), true);
    paint();
  }
  function valve(id, i) {
    if (i === undefined ? !valves.delete(id) : valves.get(id) === i) return;
    if (i !== undefined) valves.set(id, i);
    // 2本以上を同時に押したつもりのわずかなずれで、途中の音が鳴らないように少し待つ
    clearTimeout(settle);
    settle = setTimeout(() => { if (blown() !== undefined) synth?.move(midi(blown()), false); }, 15);
    paint();
  }

  // ---- 息の強さ。level は 0(いちばん弱い)〜 LADDER の端で、整数のところがそれぞれの開放音
  const LADDER = BLOWS.map((_, i) => i).sort((a, b) => BLOWS[a].up - BLOWS[b].up);
  const airs = new Set(); // 息で鳴らしているもの(スペースキーや指)
  let level = 2, step = 2;
  function setLevel(l) {
    level = Math.min(LADDER.length - 1, Math.max(0, l));
    // 境目でふらつかないよう、半分より少し先まで行ってから切り替える
    if (Math.abs(level - step) > .6) step = Math.round(level);
    airs.forEach(id => blow(id, LADDER[step]));
    paint();
  }
  function push({ by, oct }) { // キーで息を動かす。オクターブは、12半音先を越えないいちばん近い段へ
    if (by) return setLevel(step + by);
    const to = BLOWS[LADDER[step]].up + oct * 12;
    setLevel(Math.max(0, LADDER.findLastIndex(i => BLOWS[i].up <= to)));
  }
  function puff(id) { airs.add(id); level = step; blow(id, LADDER[step]); }
  function rest(id) { airs.delete(id); unblow(id); }

  function allOff() {
    document.querySelectorAll('[data-a].on').forEach(el => el.classList.remove('on'));
    airs.clear(); breath.clear(); valves.clear(); synth?.release(); paint(); }

  // ---- 画面を組み立てる
  $('keys').innerHTML = [0, 1, 2].map(r => `<div class="side" data-r="${r}"></div>` + BLOWS.map((p, i) =>
    p.row === r ? `<div class="key r${r}" style="grid-column:${p.col + 2}" data-p="${i}"><kbd>${p.key}</kbd><span></span></div>` : '').join('')).join('');
  $('gauge').innerHTML = LADDER.map((p, i) => `<div class="zone r${BLOWS[p].row}" data-g="${i}"></div>`).reverse().join('') + '<i id="mark"></i>';
  $('air').innerHTML = AIR_KEYS.map(a => `<div><kbd data-a="${a.code}">${a.key}</kbd><span>${a.label}</span></div>`).join('') +
    '<div class="space"><kbd data-a="Space">スペース</kbd><span>押している間、吹く</span></div>';
  $('valves').innerHTML = VALVES.map((v, i) =>
    `<div class="valve" data-v="${i}"><i class="cap">${v.no}</i><i class="stem"></i><i class="case"><kbd>${v.key}</kbd></i><span>${v.finger}</span></div>`).join('');
  $('tones').innerHTML = TONES.map((t, i) => `<button type="button" data-tone="${t.id}">${i < 9 ? `<kbd>${i + 1}</kbd>` : ''}${t.name}</button>`).join('');
  $('tubes').innerHTML = TUBES.map(t => `<button type="button" data-tube="${t.id}">${t.name}</button>`).join('');
  $('octs').innerHTML = [-1, 0, 1, 2].map(o => `<button type="button" data-oct="${o}">${o > 0 ? '+' + o : o < 0 ? '−1' : '0'}</button>`).join('');
  $('dyns').innerHTML = DYNAMICS.map((d, i) => `<button type="button" data-dyn="${i}">${d.name}</button>`).join('');

  const keyEls = [...document.querySelectorAll('[data-p]')].sort((a, b) => a.dataset.p - b.dataset.p);
  const zoneEls = [...document.querySelectorAll('[data-g]')];
  const valveEls = [...document.querySelectorAll('[data-v]')];

  // 運指表: 各音を、下げる量がいちばん少ない開放音から吹く(=ふつうのチューバの運指)
  function chart() {
    const b = base(), sorted = [...BLOWS].sort((x, y) => x.up - y.up), li = [];
    for (let up = 1; up <= 43; up++) {
      const p = sorted.find(x => x.up >= up), c = COMBOS[p.up - up], m = b + up;
      li.push(`<li data-m="${m}"><b>${en(m)}</b><em>${JA[mod(m)]}</em><kbd>${set.left === 'air' ? en(b + p.up) : p.key}</kbd><span class="dots" role="img" aria-label="${c ? c.split('').join('と') + '番' : '開放'}">${VALVES.map(v =>
        `<i class="${c.includes(v.no) ? 'on' : ''}">${v.no}</i>`).join('')}</span></li>`);
    }
    $('chart').innerHTML = li.join('');
    document.querySelectorAll('.side').forEach(el => {
      el.textContent = JA[mod(b + BLOWS.find(p => p.row === +el.dataset.r).up)] + '側';
    });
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
    const p = blown(), m = p === undefined ? undefined : midi(p);
    keyEls.forEach((el, i) => {
      el.classList.toggle('on', i === p);
      el.querySelector('span').textContent = en(midi(i));
    });
    zoneEls.forEach(el => {
      const i = +el.dataset.g;
      el.textContent = en(midi(LADDER[i]));
      el.classList.toggle('aim', i === step);
      el.classList.toggle('on', LADDER[i] === p);
    });
    $('mark').style.bottom = `${(level + .5) / LADDER.length * 100}%`;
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
    for (const k of ['tone', 'tube', 'oct', 'dyn', 'left'])
      document.querySelectorAll(`[data-${k}]`).forEach(b => b.setAttribute('aria-pressed', b.dataset[k] === String(set[k])));
    document.body.classList.toggle('direct', set.left === 'direct');
    $('flip').setAttribute('aria-pressed', set.flip);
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
    if (blown() !== undefined || lv > .004) raf = requestAnimationFrame(rings);
    else $('glow').style.transform = '';
  }

  function choose(k, v) {
    set[k] = v;
    if (k === 'dyn') synth?.setDyn(v);
    else if (k === 'tone') tongue();
    else { if (blown() !== undefined) synth?.move(midi(blown()), true); chart(); }
    marks();
    paint();
  }

  // ---- キーボード(e.code なので日本語入力がオンでも、配列が違っても位置で効く)
  const nudge = d => choose('dyn', Math.min(DYNAMICS.length - 1, Math.max(0, set.dyn + d)));
  const P = Object.fromEntries(BLOWS.map((p, i) => [p.code, i]));
  const V = Object.fromEntries(VALVES.map((v, i) => [v.code, i]));
  const A = Object.fromEntries(AIR_KEYS.map(a => [a.code, a]));
  const light = (c, on) => document.querySelector(`[data-a="${c}"]`)?.classList.toggle('on', on);
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const c = e.code, digit = /^Digit([1-9])$/.exec(c)?.[1];
    const act = set.left === 'air' && c in A ? () => push(A[c])
      : set.left === 'direct' && c in P ? () => { level = step = LADDER.indexOf(P[c]); blow(c, P[c]); }
      : c in V ? () => valve(c, V[c])
      : c === 'Space' ? () => (blown() === undefined ? puff(c) : tongue())
      : c === 'KeyV' ? () => nudge(-1)
      : c === 'KeyB' ? () => nudge(1)
      : digit && TONES[digit - 1] ? () => choose('tone', TONES[digit - 1].id) : null;
    if (!act) return;
    e.preventDefault();
    if (!e.repeat) { act(); light(c, true); }
  });
  addEventListener('keyup', e => {
    if (e.code === 'Space') e.preventDefault();
    light(e.code, false);
    rest(e.code);
    valve(e.code);
    // macOS は Command を押している間に離したキーの keyup が来ない
    if (e.key === 'Meta') allOff();
  });
  addEventListener('blur', allOff);
  document.addEventListener('visibilitychange', () => { if (document.hidden) allOff(); });

  // ---- マウスとタッチ(押したまま隣へすべらせてもよい)
  const at = e => document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-p],[data-v],[data-g],#bell');
  const kindOf = el => ['p', 'v', 'g'].find(k => k in el.dataset) || 'bell';
  const fingers = new Map(); // pointerId → { kind, last, y }
  const area = document.querySelector('main');
  function touch(id, f, n) {
    if (f.last === n) return;
    f.last = n;
    if (f.kind === 'p') blow(id, n);
    if (f.kind === 'v') valve(id, n);
    if (f.kind === 'g') setLevel(n);
  }
  area.addEventListener('pointerdown', e => {
    const el = at(e);
    if (!el || e.button) return;
    e.preventDefault();
    window.focus();
    if (e.target.hasPointerCapture?.(e.pointerId)) e.target.releasePointerCapture(e.pointerId);
    const f = { kind: kindOf(el), y: e.clientY };
    fingers.set(e.pointerId, f);
    if (f.kind !== 'bell') touch(e.pointerId, f, +el.dataset[f.kind]);
    if (f.kind === 'g' || f.kind === 'bell') puff(e.pointerId);
  });
  addEventListener('pointermove', e => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    if (f.kind === 'bell') { // ベルを押したまま上下に動かしても息が変わる
      setLevel(level + (f.y - e.clientY) / 45);
      f.y = e.clientY;
      return;
    }
    const n = at(e)?.dataset[f.kind];
    if (n !== undefined) touch(e.pointerId, f, +n);
  });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => {
    if (!fingers.delete(e.pointerId)) return;
    rest(e.pointerId);
    valve(e.pointerId);
    audio(); // iOS は指を離したときに初めて音を許すことがある
  });
  area.addEventListener('contextmenu', e => { if (at(e)) e.preventDefault(); });

  // ---- ホイールとトラックパッド。1目盛り(約100px)で1段。鳴らしている間は画面のどこでも、
  // 鳴らしていないときはベルと息のメーターの上だけで効く(ほかではふつうにスクロールする)
  addEventListener('wheel', e => {
    if (e.ctrlKey || !(airs.size || e.target.closest?.('#bell,#gauge'))) return;
    e.preventDefault();
    const px = e.deltaY * [1, 34, 400][e.deltaMode];
    setLevel(level - Math.max(-1, Math.min(1, px / 100)) * (set.flip ? -1 : 1));
  }, { passive: false });

  document.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.tone) choose('tone', d.tone);
    if (d.tube) choose('tube', d.tube);
    if (d.oct) choose('oct', +d.oct);
    if (d.left) choose('left', d.left);
    if (b.id === 'flip') { set.flip = !set.flip; marks(); }
    if (d.dyn) choose('dyn', +d.dyn);
  });
  $('vol').addEventListener('input', e => { set.vol = +e.target.value; synth?.setVolume(set.vol / 100); save(); });

  marks();
  chart();
  staff();
  paint();
}

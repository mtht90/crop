// 画面と、キー・ホイール・タッチの入力。
'use strict';
{
  const $ = id => document.getElementById(id);
  const EN = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  const JA = ['ド', 'レ♭', 'レ', 'ミ♭', 'ミ', 'ファ', 'ソ♭', 'ソ', 'ラ♭', 'ラ', 'シ♭', 'シ'];
  const mod = m => ((m % 12) + 12) % 12;
  const en = m => EN[mod(m)] + (Math.floor(m / 12) - 1);

  // ---- 設定(このブラウザに覚えておく)
  const CHOICES = {
    tone: TONES.map(t => [t.id, t.name]),
    order: [['finger', '人差し指が1番'], ['left', '左端が1番']],
    tube: TUBES.map(t => [t.id, t.name]),
    oct: [[-1, '−1'], [0, '0'], [1, '+1'], [2, '+2']],
    dyn: DYNAMICS.map((d, i) => [i, d.name]),
    wheel: [['up', '奥へ回すと上がる'], ['down', '手前で上がる']],
  };
  const set = { tone: 'tuba', order: 'finger', tube: 'Bb', oct: 0, dyn: 2, wheel: 'up', vol: 70 };
  try {
    const s = JSON.parse(localStorage.getItem('tuba.v1')) || {};
    for (const k in CHOICES) if (CHOICES[k].some(([v]) => v === s[k])) set[k] = s[k];
    if (s.vol >= 0 && s.vol <= 100) set.vol = s.vol;
  } catch { /* 保存できない環境では毎回はじめの設定 */ }
  const save = () => { try { localStorage.setItem('tuba.v1', JSON.stringify(set)); } catch { /* 同上 */ } };
  const tone = () => TONES.find(t => t.id === set.tone);
  const base = () => TUBES.find(t => t.id === set.tube).base + set.oct * 12;
  const valveNo = pos => set.order === 'finger' ? KEYS.length - pos : pos + 1;

  // ---- 演奏の状態。押しているもの(キーや指)ごとに覚える
  const airs = new Set(); //   吹いているもの
  const valves = new Map(); // 押しているもの → KEYS の添字
  let level = 2, step = 2; //  息の強さ。整数のところがそれぞれの開放音
  const pressed = pos => [...valves.values()].includes(pos);
  const drop = () => KEYS.reduce((s, _, pos) => s + (pressed(pos) ? VALVES[valveNo(pos) - 1] : 0), 0);
  const midi = (i = step) => base() + OPENS[i].up - drop();

  let synth, settle;
  const audio = () => {
    if (!synth) { synth = new Synth(); synth.setVolume(set.vol / 100); }
    if (synth.ctx.state !== 'running') synth.ctx.resume();
    return synth;
  };
  const tongue = () => { if (airs.size) audio().attack(tone(), midi(), set.dyn); };

  function blow(id) { airs.add(id); level = step; tongue(); paint(); }
  function rest(id) {
    if (!airs.delete(id)) return;
    if (!airs.size) synth?.release();
    paint();
  }
  function setLevel(l) {
    level = Math.min(OPENS.length - 1, Math.max(0, l));
    // 境目でふらつかないよう、半分より少し先まで行ってから切り替える
    if (Math.abs(level - step) > .6) {
      step = Math.round(level);
      if (airs.size) synth?.move(midi(), true);
    }
    paint();
  }
  function valve(id, pos) {
    if (pos === undefined ? !valves.delete(id) : valves.get(id) === pos) return;
    if (pos !== undefined) valves.set(id, pos);
    // 2本以上を同時に押したつもりのわずかなずれで、途中の音が鳴らないように少し待つ
    clearTimeout(settle);
    settle = setTimeout(() => { if (airs.size) synth?.move(midi(), false); }, 15);
    paint();
  }
  function allOff() { airs.clear(); valves.clear(); fingers.clear(); synth?.release(); paint(); }

  // ---- 画面
  $('valves').innerHTML = KEYS.map((k, i) =>
    `<div class="valve" data-v="${i}"><i class="cap"></i><i class="stem"></i><i class="case"><kbd>${k.key}</kbd></i></div>`).join('');
  $('air').innerHTML = OPENS.map((o, i) => `<div class="${o.main ? 'main' : o.sub ? 'sub' : ''}" data-g="${i}"></div>`).reverse().join('');
  for (const k in CHOICES)
    $(k).innerHTML = CHOICES[k].map(([v, name]) => `<button type="button" data-k="${k}" data-val="${v}">${name}</button>`).join('');
  const valveEls = [...document.querySelectorAll('[data-v]')], airEls = [...document.querySelectorAll('[data-g]')];

  function paint() {
    const m = midi();
    $('note').textContent = en(m);
    $('doremi').textContent = JA[mod(m)];
    airEls.forEach(el => {
      el.textContent = en(midi(+el.dataset.g));
      el.classList.toggle('on', +el.dataset.g === step);
    });
    valveEls.forEach((el, i) => el.classList.toggle('on', pressed(i)));
    document.body.classList.toggle('sounding', airs.size > 0);
    if (airs.size && !raf) raf = requestAnimationFrame(swell);
  }

  // 設定が変わったときだけ描くもの。運指表は、各音を下げる量がいちばん少ない開放音から吹く指使い
  function refresh() {
    document.querySelectorAll('[data-k]').forEach(b => b.setAttribute('aria-pressed', b.dataset.val === String(set[b.dataset.k])));
    $('name').textContent = tone().name;
    $('vol').value = set.vol;
    valveEls.forEach((el, i) => { el.firstElementChild.textContent = valveNo(i); });
    const shown = KEYS.map((_, i) => valveNo(i)), li = [];
    for (let up = 1; up <= OPENS.at(-1).up; up++) {
      const o = OPENS.find(x => x.up >= up), c = COMBOS[o.up - up], m = base() + up;
      li.push(`<li><b>${en(m)}</b><em>${JA[mod(m)]}</em><small>息 ${en(base() + o.up)}</small><span role="img" aria-label="${c ? c.split('').join('と') + '番' : '開放'}">${shown.map(n =>
        `<i class="${c.includes(n) ? 'on' : ''}">${n}</i>`).join('')}</span></li>`);
    }
    $('chart').innerHTML = li.join('');
    save();
    paint();
  }

  // ベルの光が音量に合わせてふくらむ
  let raf = 0;
  const wave = new Float32Array(1024), calm = matchMedia('(prefers-reduced-motion: reduce)');
  function swell() {
    raf = 0;
    if (!synth || calm.matches) return;
    synth.meter.getFloatTimeDomainData(wave);
    const lv = Math.min(1, Math.sqrt(wave.reduce((a, x) => a + x * x, 0) / wave.length) * 5);
    $('glow').style.transform = `scale(${1 + lv * .14})`;
    if (airs.size || lv > .004) raf = requestAnimationFrame(swell);
  }

  function choose(k, v) {
    set[k] = v;
    if (k === 'dyn') synth?.setDyn(v);
    else if (k === 'tone') tongue();
    else if (airs.size) synth?.move(midi(), true);
    refresh();
  }
  const turnTone = d => choose('tone', TONES[(TONES.indexOf(tone()) + d + TONES.length) % TONES.length].id);

  // ---- キーボード(e.code なので日本語入力がオンでも、配列が違っても位置で効く)
  const open = () => document.querySelector('dialog[open]');
  const V = Object.fromEntries(KEYS.map((k, i) => [k.code, i]));
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || open()) return;
    const c = e.code, digit = /^Digit([1-9])$/.exec(c)?.[1];
    const act = c in V ? () => valve(c, V[c])
      : c === 'Space' ? () => blow(c)
      : c === 'ArrowUp' ? () => setLevel(step + 1)
      : c === 'ArrowDown' ? () => setLevel(step - 1)
      : digit && TONES[digit - 1] ? () => choose('tone', TONES[digit - 1].id) : null;
    if (!act) return;
    e.preventDefault();
    if (!e.repeat) act();
  });
  addEventListener('keyup', e => {
    if (e.code === 'Space' && !open()) e.preventDefault();
    rest(e.code);
    valve(e.code);
    // macOS は Command を押している間に離したキーの keyup が来ない
    if (e.key === 'Meta') allOff();
  });
  addEventListener('blur', allOff);
  document.addEventListener('visibilitychange', () => { if (document.hidden) allOff(); });

  // ---- ホイール。1目盛り(約100px)で1段。画面のどこでも効く
  addEventListener('wheel', e => {
    if (e.ctrlKey || open()) return;
    e.preventDefault();
    const px = e.deltaY * [1, 34, 400][e.deltaMode];
    setLevel(level - Math.max(-1, Math.min(1, px / 100)) * (set.wheel === 'up' ? 1 : -1));
  }, { passive: false });

  // ---- マウスとタッチ。ピストンは押す、音名は押さえるとその音、それ以外はどこを押しても吹く
  const fingers = new Map(); // pointerId → { kind, y }
  const at = e => document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-v],[data-g]');
  $('stage').addEventListener('pointerdown', e => {
    if (e.button) return;
    e.preventDefault();
    window.focus();
    document.activeElement?.blur();
    if (e.target.hasPointerCapture?.(e.pointerId)) e.target.releasePointerCapture(e.pointerId);
    const d = at(e)?.dataset ?? {}, kind = d.v ? 'v' : d.g ? 'g' : 'air';
    fingers.set(e.pointerId, { kind, y: e.clientY });
    if (kind === 'v') return valve(e.pointerId, +d.v);
    if (kind === 'g') setLevel(+d.g);
    blow(e.pointerId);
  });
  addEventListener('pointermove', e => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    const d = at(e)?.dataset;
    if (f.kind === 'v' && d?.v) valve(e.pointerId, +d.v);
    if (f.kind === 'g' && d?.g && +d.g !== step && e.clientY !== f.y) setLevel(+d.g);
    // 指なら上下にすべらせても息が変わる。マウスは手が動きやすいのでホイールだけ
    if (f.kind === 'air' && e.pointerType !== 'mouse') setLevel(level + (f.y - e.clientY) / 45);
    f.y = e.clientY;
  });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => {
    if (!fingers.delete(e.pointerId)) return;
    rest(e.pointerId);
    valve(e.pointerId);
    audio(); // iOS は指を離したときに初めて音を許すことがある
  });
  $('stage').addEventListener('contextmenu', e => e.preventDefault());

  // ---- ボタンとパネル
  document.addEventListener('click', e => {
    const b = e.target.closest('button'), d = b?.dataset;
    if (e.target.matches('dialog') || d?.close) return e.target.closest('dialog').close();
    if (!b) return;
    if (d.k) choose(d.k, CHOICES[d.k].find(([v]) => String(v) === d.val)[0]);
    if (d.turn) turnTone(+d.turn);
    if (d.open) { allOff(); $(d.open).showModal(); }
  });
  $('vol').addEventListener('input', e => { set.vol = +e.target.value; synth?.setVolume(set.vol / 100); save(); });

  refresh();
}

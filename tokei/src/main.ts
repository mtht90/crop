import './style.css';
import * as clock from './clock';
import {
  HANDS, SLOTS, CAP_MAX, type State,
  newState, load, save, wipe,
  localSec, angle, accrue, handValue, markCount, perMinute, capSeconds,
  markCost, powerCost, capCost, placeMark, buyPower, buyCap,
  fmt, fmtDur,
} from './game';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

let s: State = load() ?? newState(clock.now());

// ---------- 画面の部品 ----------

$('#app').innerHTML = `
  <section class="info">
    <div class="pt"><small>Point</small><span id="point">0</span></div>
    <div class="rate">平均 <span id="rate">0</span> / 分</div>
    <div class="date" id="date"></div>
    <div class="time" id="time"></div>
    <div class="sync" id="sync"></div>
  </section>
  <section class="dial"><canvas id="cv"></canvas><div class="tip" id="tip" hidden></div></section>
  <section class="shop">
    <h2>赤い点</h2>
    <div class="group" id="marks"></div>
    <h2>針</h2>
    <div class="group" id="hands"></div>
    <h2>放置</h2>
    <div class="group" id="cap"></div>
    <button class="ghost" id="reset">はじめから</button>
  </section>
  <dialog id="welcome"><p id="welcome-text"></p><button id="welcome-ok">受けとる</button></dialog>
`;

function button(parent: HTMLElement, onClick: () => void) {
  const b = document.createElement('button');
  b.innerHTML = '<span class="l"></span><span class="c"></span>';
  b.addEventListener('click', () => {
    onClick();
    save(s);
    refresh();
  });
  parent.appendChild(b);
  return (label: string, cost: string, ok: boolean) => {
    (b.querySelector('.l') as HTMLElement).innerHTML = label;
    (b.querySelector('.c') as HTMLElement).textContent = cost;
    b.disabled = !ok;
  };
}

/** 空いている場所のうち、秒針がいちばん早く通る場所 */
function nextSlot(): number {
  const now = Math.floor(angle(0, localSec(clock.now())) * SLOTS);
  for (let i = 1; i <= SLOTS; i++) {
    const k = (now + i) % SLOTS;
    if (!s.marks[k]) return k;
  }
  return -1;
}

const markBtn = button($('#marks'), () => {
  const k = nextSlot();
  if (k >= 0) placeMark(s, k);
});
const handBtns = HANDS.map((_, h) => button($('#hands'), () => buyPower(s, h)));
const capBtn = button($('#cap'), () => buyCap(s));

$('#reset').addEventListener('click', () => {
  if (!confirm('記録をすべて消して、はじめからにします。よいですか？')) return;
  wipe();
  s = newState(clock.now());
  save(s);
  refresh();
});

// ---------- 表示の更新 ----------

const WD = '日月火水木金土';
const pad = (x: number) => String(x).padStart(2, '0');

function refresh() {
  $('#point').textContent = fmt(s.point);
  $('#rate').textContent = fmt(perMinute(s));

  const n = markCount(s);
  const full = n >= SLOTS;
  markBtn(
    `赤い点を置く <b>${n}/${SLOTS}</b><small>秒針が次に通る空き目盛りへ。目盛りを直接タップしても置けます</small>`,
    full ? '最大' : fmt(markCost(s)),
    !full && s.point >= markCost(s),
  );
  HANDS.forEach((hand, h) => {
    handBtns[h](
      `${hand.name} Lv${s.power[h]}<small>1回 ${fmt(handValue(s, h))} → ${fmt(handValue(s, h) * 2)}</small>`,
      fmt(powerCost(s, h)),
      s.point >= powerCost(s, h),
    );
  });
  const capMax = s.cap >= CAP_MAX;
  const hours = capSeconds(s) / 3600;
  capBtn(
    `ためておける時間 Lv${s.cap}<small>閉じている間 ${hours}時間ぶんまで${capMax ? '' : ` → ${hours + 2}時間`}</small>`,
    capMax ? '最大' : fmt(capCost(s)),
    !capMax && s.point >= capCost(s),
  );
}

function refreshClock(ms: number) {
  const d = new Date(ms);
  $('#date').textContent = `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}（${WD[d.getDay()]}）`;
  $('#time').textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  $('#sync').textContent = clock.synced === 'server' ? '' : '端末の時計で動いています';
}

// ---------- 文字盤 ----------

const cv = $<HTMLCanvasElement>('#cv');
const ctx = cv.getContext('2d')!;
let W = 0;
let R = 0;
const dpr = () => Math.min(window.devicePixelRatio || 1, 2);

function resize() {
  const box = cv.parentElement!.getBoundingClientRect();
  W = Math.floor(Math.min(box.width, box.height));
  cv.style.width = cv.style.height = W + 'px';
  cv.width = cv.height = Math.floor(W * dpr());
  R = W * 0.47;
}
new ResizeObserver(resize).observe(cv.parentElement!);

const INK = '#1b1b1b';
const RED = '#e5372e';
const MARK_R = 0.9; // 赤い点を置く半径(R に対する割合)
const hitAt = new Map<number, number>();
const floats: { x: number; y: number; text: string; born: number }[] = [];
let hover = -1;

const at = (a: number, r: number) => {
  const th = a * Math.PI * 2;
  return { x: W / 2 + Math.sin(th) * r, y: W / 2 - Math.cos(th) * r };
};

function hand(a: number, len: number, width: number, color: string, tail = 0) {
  const p = at(a, len);
  const q = at(a + 0.5, tail);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(q.x, q.y);
  ctx.lineTo(p.x, p.y);
  ctx.stroke();
}

function draw(ms: number) {
  const t = localSec(ms);
  ctx.setTransform(dpr(), 0, 0, dpr(), 0, 0);
  ctx.clearRect(0, 0, W, W);
  const c = W / 2;

  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1, W * 0.004);
  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.stroke();

  // 目盛り
  for (let k = 0; k < SLOTS; k++) {
    const big = k % 5 === 0;
    const p = at(k / SLOTS, R * 0.97);
    const q = at(k / SLOTS, R * (big ? 0.92 : 0.95));
    ctx.strokeStyle = INK;
    ctx.lineWidth = big ? W * 0.005 : W * 0.0022;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
  }

  // 数字は 12・3・6・9 だけ
  ctx.fillStyle = INK;
  ctx.font = `200 ${Math.round(W * 0.075)}px 'Helvetica Neue', 'Hiragino Sans', system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  [12, 3, 6, 9].forEach((n, i) => {
    const p = at(i / 4, R * 0.76);
    ctx.fillText(String(n), p.x, p.y);
  });

  // 赤い点
  for (let k = 0; k < SLOTS; k++) {
    const p = at(k / SLOTS, R * MARK_R);
    if (s.marks[k]) {
      const hit = hitAt.get(k);
      const g = hit ? Math.max(0, 1 - (ms - hit) / 700) : 0;
      ctx.fillStyle = RED;
      if (g > 0) {
        ctx.globalAlpha = g * 0.35;
        ctx.beginPath();
        ctx.arc(p.x, p.y, W * (0.018 + (1 - g) * 0.025), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, W * 0.013 * (1 + g * 0.4), 0, Math.PI * 2);
      ctx.fill();
    } else if (k === hover) {
      ctx.strokeStyle = RED;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, W * 0.013, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // 針(時・分・秒)
  hand(angle(2, t), R * 0.52, W * 0.016, INK, R * 0.08);
  hand(angle(1, t), R * 0.8, W * 0.01, INK, R * 0.1);
  hand(angle(0, t), R * 0.9, W * 0.004, '#555', R * 0.16);
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(c, c, W * 0.014, 0, Math.PI * 2);
  ctx.fill();

  // +ポイント
  ctx.font = `${Math.round(W * 0.032)}px ui-monospace, Menlo, monospace`;
  ctx.fillStyle = RED;
  for (let i = floats.length - 1; i >= 0; i--) {
    const f = floats[i];
    const k = (ms - f.born) / 1200;
    if (k >= 1) {
      floats.splice(i, 1);
      continue;
    }
    ctx.globalAlpha = 1 - k;
    ctx.fillText(f.text, f.x, f.y - k * W * 0.05);
  }
  ctx.globalAlpha = 1;
}

function slotAt(ev: MouseEvent): number {
  const b = cv.getBoundingClientRect();
  const dx = ev.clientX - b.left - W / 2;
  const dy = ev.clientY - b.top - W / 2;
  const d = Math.hypot(dx, dy) / R;
  if (d < 0.8 || d > 1.06) return -1;
  const a = (Math.atan2(dx, -dy) / (Math.PI * 2) + 1) % 1;
  return Math.round(a * SLOTS) % SLOTS;
}

const tip = $('#tip');
cv.addEventListener('pointermove', (ev) => {
  hover = slotAt(ev);
  if (hover < 0) {
    tip.hidden = true;
    return;
  }
  tip.textContent = s.marks[hover] ? `${hover}分の目盛り` : `ここに置く ${fmt(markCost(s))}`;
  tip.style.left = ev.offsetX + 14 + 'px';
  tip.style.top = ev.offsetY + 14 + 'px';
  tip.hidden = false;
});
cv.addEventListener('pointerleave', () => {
  hover = -1;
  tip.hidden = true;
});
cv.addEventListener('click', (ev) => {
  const k = slotAt(ev);
  if (k >= 0 && placeMark(s, k)) {
    save(s);
    refresh();
  }
});

// ---------- 時間をすすめる ----------

function advance(ms: number, effects: boolean) {
  if (ms <= s.lastSeen) {
    s.lastSeen = ms; // 時計が戻ったら、そこから数えなおす
    return { gain: 0, sec: 0, capped: false };
  }
  const sec = (ms - s.lastSeen) / 1000;
  const capped = sec > capSeconds(s);
  const from = capped ? ms - capSeconds(s) * 1000 : s.lastSeen;
  const g = accrue(s, localSec(from), localSec(ms));
  s.lastSeen = ms;
  if (effects) {
    for (const h of g.hits) {
      hitAt.set(h.k, ms);
      const p = at(h.k / SLOTS, R * 0.72);
      floats.push({ x: p.x, y: p.y, text: '+' + fmt(h.value), born: ms });
    }
  }
  return { gain: g.total, sec, capped };
}

function welcome(gain: number, sec: number, capped: boolean) {
  if (gain <= 0 || sec < 60) return;
  $('#welcome-text').innerHTML =
    `${fmtDur(sec)}のあいだに<br><b>+${fmt(gain)}</b>` +
    (capped ? `<small>ためておけるのは ${capSeconds(s) / 3600}時間ぶんまで</small>` : '');
  const dlg = $<HTMLDialogElement>('#welcome');
  if (!dlg.open) dlg.showModal();
}
$('#welcome-ok').addEventListener('click', () => $<HTMLDialogElement>('#welcome').close());

let lastRefresh = 0;
function frame() {
  const ms = clock.now();
  if (ms - s.lastSeen > 5000) {
    // 閉じていた・タブが裏にいた・スリープしていた
    const r = advance(ms, false);
    welcome(r.gain, r.sec, r.capped);
  } else advance(ms, true);
  draw(ms);
  if (ms - lastRefresh > 250) {
    lastRefresh = ms;
    refresh();
    refreshClock(ms);
  }
  requestAnimationFrame(frame);
}

setInterval(() => save(s), 5000);
document.addEventListener('visibilitychange', () => save(s));
window.addEventListener('pagehide', () => save(s));
setInterval(() => clock.sync(), 10 * 60 * 1000);

(async () => {
  resize();
  await clock.sync();
  refresh();
  requestAnimationFrame(frame);
})();

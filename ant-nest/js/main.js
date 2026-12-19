// 起動・ループ・保存
import * as G from './game.js';
import { World, loadSprites, loadEnv } from './world.js';
import { UI } from './ui.js';
import { CHAMBER_NAME } from './nest.js';
import { SPECIES } from './data.js';

const canvas = document.getElementById('view');

function loadSave() {
  try {
    const raw = localStorage.getItem(G.SAVE_KEY);
    if (raw) return G.deserialize(raw);
  } catch (e) {
    console.warn('セーブを読めませんでした', e);
  }
  return null;
}

const app = {
  s: null, world: null, ui: null,
  save() {
    try { localStorage.setItem(G.SAVE_KEY, G.serialize(app.s)); } catch (e) { console.warn(e); }
  },
  reset() {
    localStorage.removeItem(G.SAVE_KEY);
    app.s = G.newState();
    app.world.sync(app.s); app.world.snapCamera(app.s);
    app.save();
    app.ui.refresh(true);
  },
  importSave(str) {
    const s = G.deserialize(str);
    app.s = s;
    app.world.chamberCount = null;
    app.world.sync(s); app.world.snapCamera(s);
    app.save();
    app.ui.refresh(true);
  },
  doPrestige() {
    if (G.prestige(app.s)) {
      app.world.chamberCount = null;
      app.world.sync(app.s); app.world.snapCamera(app.s);
      app.save();
      app.ui.toast(`🪽 新しい女王が巣をはじめました(転生 ${app.s.prestiges}回目)`, 'ach');
      if (G.speciesUnlocked(app.s) > app.s.prestiges) app.ui.toast(`🧬 新しい種「${SPECIES[Math.min(app.s.prestiges, 9)].name}」を選べるようになりました`);
      app.ui.refresh(true);
    }
  },
};

function offlineReport(rep) {
  if (rep.seconds < 60) return;
  const s = app.s;
  app.ui.modal(`<h3>🌙 おかえりなさい</h3>
    <p>${G.fmtTime(rep.seconds)}のあいだ、アリたちは働き続けていました${rep.used < rep.seconds ? `(計算は最大 ${G.fmtTime(rep.used)} まで)` : ''}。</p>
    <p>🍞 食料 <b>+${G.fmt(rep.food)}</b><br>
    🐜 働きアリ <b>+${G.fmt(rep.ants)}</b>(いま ${G.fmt(s.ants)}匹)<br>
    🕳️ 新しい部屋 <b>${rep.chambers}</b>${rep.built ? `<br>🏗️ 自動で建てた施設 <b>${rep.built}</b>` : ''}</p>
    <p class="hint">留守中の効率 ${Math.round(rep.eff * 100)}%</p>`, [['巣をながめる', null, 'primary']]);
}

export function layoutPads() {
  const open = !document.getElementById('panel').classList.contains('closed');
  const mobile = window.innerWidth <= 760;
  app.world.bottomPad = mobile ? (open ? window.innerHeight * 0.46 : 46) : 10;
  app.world.rightPad = !mobile && open ? 340 : 0;
}
window.__layoutPads = () => layoutPads();
window.__app = app;

function handleEvents(ev) {
  for (const e of ev) {
    if (e.type === 'ach') app.ui.toast(`🏆 実績「${e.a.name}」 <small>${e.a.desc}</small>`, 'ach');
    else if (e.type === 'chamber') app.ui.toast(`⛏️ 新しい${CHAMBER_NAME[e.t]}を掘りました`);
    else if (e.type === 'preyStart') app.ui.toast(`🦗 大物の${e.name}を見つけた! アリたちが集まっていく…`);
    else if (e.type === 'prey') app.ui.toast(`🔥 ${e.name}を仕留めた! 食料 +${G.fmt(e.bonus)}、しばらく生産 ×3`, 'ach');
  }
}

async function start() {
  const [sprites, env] = await Promise.all([loadSprites(), loadEnv()]);
  let s = loadSave();
  const isNew = !s;
  if (!s) s = G.newState();
  app.s = s;
  app.world = new World(canvas, sprites, env);
  app.world.quality = s.settings.quality ?? 1;
  app.world.respecies = (st) => {
    const sp = SPECIES[st.species];
    for (const a of app.world.agents) a.sprite = a.role === 'soldier' ? sp.soldier : sp.sprite;
  };
  app.ui = new UI(app);

  // オフライン進行
  if (!isNew) {
    const away = (Date.now() - (s.lastSave ?? Date.now())) / 1000;
    if (away > 5) {
      const rep = G.applyOffline(s, away);
      setTimeout(() => offlineReport(rep), 300);
    }
  }
  app.world.sync(s);
  app.world.snapCamera(s);
  // 貯蔵庫は今ある分を最初から積んでおく
  for (let i = 0; i < 4000 && app.world.grainsVisible() < G.grainTarget(s.food); i++) {
    const p = app.world.pileWithRoom(s);
    if (!p || !app.world.settle(p, s, app.world.pickFoodColor(s))) break;
  }
  if (isNew) {
    app.ui.modal(`<h3>🐜 アリの巣ものがたり</h3>
      <p>地面の下に、小さな女王と数匹の働きアリがいます。</p>
      <p>アリたちは自分で餌を探して運び、女王は卵を産み、巣は少しずつ広がっていきます。
      あなたはときどき<b>施設・強化・研究・進化</b>を選ぶだけ。あとは眺めていてください。</p>
      <p class="hint">ドラッグで移動、ホイール・ピンチで拡大できます(しばらくすると自動で全体表示に戻ります)。閉じている間も巣は育ちます。</p>`,
    [['はじめる', null, 'primary']]);
  }
  app.ui.refresh(true);

  // ループ
  let last = performance.now();
  let uiT = 0, saveT = 0;
  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    const s = app.s;
    if (dt > 2) {
      // タブが裏にあった時間はオフラインと同じ扱い
      const rep = G.applyOffline(s, dt);
      if (rep.seconds > 60) offlineReport(rep);
      dt = 0;
    }
    dt = Math.min(dt, 0.25);
    const ev = [];
    G.step(s, dt, { events: ev });
    if (ev.length) handleEvents(ev);
    app.world.update(s, dt);
    app.world.draw(s);
    uiT += dt; saveT += dt;
    if (uiT > 0.25) { uiT = 0; app.ui.refresh(); }
    if (saveT > 10) { saveT = 0; app.save(); }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  document.addEventListener('visibilitychange', () => { if (document.hidden) app.save(); });
  window.addEventListener('pagehide', () => app.save());
  window.addEventListener('resize', layoutPads);
  layoutPads();

  // カメラ操作(ドラッグ・ホイール・ピンチ)とタップで部屋の名前
  const pointers = new Map();
  let downAt = null, pinch = null;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = Math.hypot(a[0] - b[0], a[1] - b[1]);
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) app.world.userZoom(d / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      pinch = d;
    } else {
      app.world.userPan(e.clientX - prev[0], e.clientY - prev[1]);
    }
  });
  const up = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 6 && performance.now() - downAt.t < 400) {
      const ci = app.world.chamberAt(app.s, e.clientX, e.clientY);
      if (ci >= 0) {
        const c = app.s.chambers[ci];
        app.ui.showTipAt(`<b>${CHAMBER_NAME[c.t]}</b><br>深さ ${Math.round(c.y / 10)}cm`, e.clientX, e.clientY);
      }
    }
    downAt = null;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    app.world.userZoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
  }, { passive: false });
  canvas.addEventListener('dblclick', () => { app.world.userCam = null; });
}

start();

import './style.css';
import {
  CHARS, GACHA_COST, MAX_LV, addExp, applyMissions, charById, checkLogin, expNeed, loadChars, loadSave,
  missionText, persist, pullGacha, save, type Mission,
} from './data';
import { audio } from './audio';
import { Game, type Boosts, type GameEnd } from './game';
import { ICONS, playSvg, starSvg } from './icons';

const app = document.getElementById('app')!;
const $ = <T extends HTMLElement = HTMLElement>(root: ParentNode, q: string) => root.querySelector(q) as T;

function h(html: string): HTMLDivElement {
  const d = document.createElement('div');
  d.innerHTML = html.trim();
  return d.firstElementChild as HTMLDivElement;
}

function toast(html: string, ms = 2200) {
  const t = h(`<div class="toast card">${html}</div>`);
  app.appendChild(t);
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
}

function click() {
  audio.unlock();
  audio.play('click', { vol: 0.6 });
}

const coinHtml = (n: number | string) =>
  `<span class="coin"><img src="${ICONS.coins}" alt="">${typeof n === 'number' ? n.toLocaleString() : n}</span>`;

// 顔ピース(ふちどり付き)
const puni = (id: string, expr: 'normal' | 'happy' | 'blink' | 'wow' | 'sad' = 'normal', cls = '') => {
  const c = charById(id);
  return `<div class="puni ${cls}" style="--c:${c.color}"><img src="${c.img[expr].src}" alt="${c.name}"></div>`;
};

// ---------- アプリの枠(上のステータスと下のタブ) ----------
type Tab = 'home' | 'chars' | 'gacha' | 'missions';
let tab: Tab = 'home';
let shell: HTMLDivElement | null = null;

function statusBar() {
  const need = expNeed(save.level);
  return `
    <div class="lvchip">
      <div class="lvbadge">${starSvg(true)}<b>${save.level}</b></div>
      <div class="exp"><small>ランク ${save.level}・あと ${(need - save.exp).toLocaleString()}</small><div class="bar"><i style="width:${(save.exp / need) * 100}%"></i></div></div>
    </div>
    <div class="coinchip">${coinHtml(save.coins)}</div>
    <button class="rbtn" data-act="mute" aria-label="音"><img src="${save.muted ? ICONS.speakerOff : ICONS.speaker}" alt=""></button>`;
}

function refreshStatus() {
  if (!shell) return;
  const s = $(shell, '.status');
  s.innerHTML = statusBar();
  $(s, '[data-act=mute]').addEventListener('click', () => {
    click();
    save.muted = !save.muted;
    audio.setMuted(save.muted);
    persist();
    refreshStatus();
  });
}

const TABS: { id: Tab; name: string; icon: string }[] = [
  { id: 'home', name: 'ホーム', icon: ICONS.house },
  { id: 'chars', name: 'キャラ', icon: ICONS.person },
  { id: 'gacha', name: 'ガチャ', icon: ICONS.present },
  { id: 'missions', name: 'ミッション', icon: ICONS.scroll },
];

function openShell(t: Tab) {
  app.querySelectorAll('.screen').forEach((s) => s.remove());
  shell = h(`
    <div class="screen shell">
      <header class="status"></header>
      <main class="content"></main>
      <nav class="tabs">${TABS.map((x) => `
        <button data-tab="${x.id}"><div class="ico"><img src="${x.icon}" alt=""></div><span>${x.name}</span><i class="badge" hidden></i></button>`).join('')}
      </nav>
    </div>`);
  shell.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) =>
    b.addEventListener('click', () => {
      if (b.dataset.tab === tab) return;
      click();
      go(b.dataset.tab as Tab);
    }),
  );
  app.appendChild(shell);
  refreshStatus();
  go(t);
  audio.playMusic('bgm_home');
}

function go(t: Tab) {
  if (!shell || !shell.isConnected) return openShell(t);
  tab = t;
  shell.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  $(shell, '[data-tab=gacha] .badge').hidden = save.coins < GACHA_COST;
  const c = $(shell, '.content');
  c.scrollTop = 0;
  c.innerHTML = '';
  const page = { home: homePage, chars: charsPage, gacha: gachaPage, missions: missionsPage }[t]();
  page.classList.add('page');
  c.appendChild(page);
  refreshStatus();
}

// ---------- ホーム ----------
function homePage() {
  const me = charById(save.selected);
  const lv = save.owned[me.id] ?? 1;
  const m = save.missions[0];
  const el = h(`
    <div class="home">
      <h1 class="logo stroke">まるかお<span>ポップ</span></h1>
      <div class="hero">
        <div class="rays"></div>
        <div class="pedestal"></div>
        ${puni(me.id, 'normal', 'big')}
        <div class="nameplate"><b class="stroke">${me.name}</b><small>${me.title}</small></div>
      </div>
      <div class="infos">
        <div class="card"><div class="lbl"><img src="${ICONS.star}" alt="">スキル</div><b>${me.skill.name} <span class="lv">Lv.${lv}</span></b><small>${me.skill.desc(lv)}</small></div>
        <div class="card best"><div class="lbl"><img src="${ICONS.crown}" alt="">ハイスコア</div><b>${save.best.toLocaleString()}</b></div>
      </div>
      <button class="mission-strip" data-act="mission">
        <img src="${ICONS.scroll}" alt="">
        <div class="mb"><span>${missionText(m)}</span><div class="bar"><i style="width:${Math.min(100, (m.progress / m.target) * 100)}%"></i></div></div>
        <b class="go">›</b>
      </button>
      <button class="btn big breathe" data-act="play">${playSvg}スタート</button>
      <a class="credits" data-act="credits">素材クレジット</a>
    </div>`);
  $(el, '[data-act=play]').addEventListener('click', () => (click(), boostSheet()));
  $(el, '[data-act=mission]').addEventListener('click', () => (click(), go('missions')));
  $(el, '[data-act=credits]').addEventListener('click', () => (click(), credits()));
  // まばたき・タップでリアクション
  const ball = $(el, '.puni.big');
  const img = $<HTMLImageElement>(ball, 'img');
  let mood = 0;
  const blink = () => {
    if (!img.isConnected) return;
    if (mood <= 0) {
      img.src = me.img.blink.src;
      setTimeout(() => mood <= 0 && (img.src = me.img.normal.src), 130);
    }
    setTimeout(blink, 1800 + Math.random() * 3000);
  };
  setTimeout(blink, 1500);
  ball.addEventListener('pointerdown', () => {
    audio.unlock();
    audio.play('link', { rate: 1 + Math.random() * 0.4 });
    img.src = (Math.random() < 0.7 ? me.img.happy : me.img.wow).src;
    mood++;
    ball.classList.remove('boing');
    void ball.offsetWidth;
    ball.classList.add('boing');
    setTimeout(() => { if (--mood <= 0) img.src = me.img.normal.src; }, 900);
  });
  return el;
}

// ---------- ミッション ----------
function missionsPage() {
  const el = h(`
    <div class="missions">
      <h2 class="ptitle stroke">ミッション</h2>
      <p class="hint">クリアするとコインがもらえて、次のミッションが出てくる</p>
      <ul>${missionList(save.missions)}</ul>
      <div class="card login">
        <div class="mico"><img src="${ICONS.present}" alt=""></div>
        <div style="flex:1"><b>ログインボーナス</b><br><small>毎日あそぶとコイン。連続ログインで最大 400 まで増える(いま ${save.loginStreak}日連続)</small>
          <div class="streak">${Array.from({ length: 7 }, (_, i) => `<i class="${i < Math.min(7, save.loginStreak) ? 'on' : ''}"></i>`).join('')}</div></div>
      </div>
    </div>`);
  return el;
}

function missionList(ms: Mission[]) {
  return ms
    .map((m) => {
      const k = Math.min(1, m.progress / m.target);
      return `
      <li class="card ${k >= 1 ? 'done' : ''}">
        <div class="mico"><img src="${k >= 1 ? ICONS.trophy : ICONS.scroll}" alt=""></div>
        <div class="mbody"><div class="mt">${missionText(m)}</div>
          <div class="mp"><div class="bar"><i style="width:${k * 100}%"></i></div><small>${Math.min(m.progress, m.target).toLocaleString()}/${m.target.toLocaleString()}</small></div>
        </div>
        <div class="reward"><small>ほうしゅう</small>${coinHtml(m.reward)}</div>
      </li>`;
    })
    .join('');
}

// ---------- キャラ ----------
function charsPage() {
  const el = h(`
    <div class="chars">
      <h2 class="ptitle stroke">キャラ</h2>
      <p class="hint">えらんだキャラの顔を消すとスキルがたまる。点数も少し高い</p>
      <ul class="cgrid">${CHARS.map((c) => {
        const lv = save.owned[c.id];
        return `<li data-id="${c.id}" style="--c:${c.color}" class="card ${lv ? '' : 'locked'} ${save.selected === c.id ? 'sel' : ''}">
          <div class="cbg">${puni(c.id)}</div>
          <b>${lv ? c.name : '???'}</b>
          ${lv ? `<div class="stars">${starRow(lv, MAX_LV)}</div>` : '<small>ガチャで出るよ</small>'}
          ${save.selected === c.id ? '<i class="using">しよう中</i>' : ''}
        </li>`;
      }).join('')}</ul>
      <div class="cdetail card" id="cDetail"></div>
    </div>`);
  const detail = (id: string) => {
    const c = charById(id);
    const lv = save.owned[id];
    $(el, '#cDetail').innerHTML = lv
      ? `<b>${c.name}</b> <small>${c.title}</small><br><span class="sk">スキル</span><b>${c.skill.name}</b> Lv.${lv}<br><small>${c.skill.desc(lv)} / 自分の顔を ${c.skill.need(lv)}個 消すとたまる</small>`
      : 'まだいないキャラ。ガチャで仲間にしよう';
  };
  detail(save.selected);
  el.querySelectorAll<HTMLLIElement>('.cgrid li').forEach((li) =>
    li.addEventListener('click', () => {
      click();
      const id = li.dataset.id!;
      detail(id);
      if (!save.owned[id] || save.selected === id) return;
      save.selected = id;
      persist();
      go('chars');
      const img = $<HTMLImageElement>(shell!, `.cgrid li[data-id="${id}"] img`);
      img.src = charById(id).img.happy.src;
      setTimeout(() => (img.src = charById(id).img.normal.src), 800);
    }),
  );
  return el;
}

const starRow = (n: number, max: number) =>
  Array.from({ length: max }, (_, i) => starSvg(i < n)).join('');

// ---------- ガチャ ----------
function gachaPage() {
  const el = h(`
    <div class="gachas">
      <h2 class="ptitle stroke">ガチャ</h2>
      <p class="hint">新しいキャラが仲間になる。同じキャラならスキルがレベルアップ(最大Lv.${MAX_LV})</p>
      <div class="machine">
        <div class="rays"></div>
        <div class="capsule" id="cap"><div class="top"></div><div class="bottom"></div><div class="who"></div></div>
      </div>
      <div class="gres card" id="gRes">4回続けてハズレたら、次は新キャラが必ず出る</div>
      <button class="btn pink" data-act="pull">1回ひく ${coinHtml(GACHA_COST)}</button>
      <ul class="lineup">${CHARS.map((c) => `<li class="${save.owned[c.id] ? '' : 'locked'}">${puni(c.id)}</li>`).join('')}</ul>
    </div>`);
  const pullBtn = $<HTMLButtonElement>(el, '[data-act=pull]');
  pullBtn.disabled = save.coins < GACHA_COST;
  let busy = false;
  pullBtn.addEventListener('click', () => {
    if (busy) return;
    click();
    const r = pullGacha();
    if (!r) return;
    busy = true;
    pullBtn.disabled = true;
    refreshStatus();
    const cap = $(el, '#cap');
    const c = charById(r.id);
    cap.className = 'capsule shake';
    cap.style.setProperty('--c', c.color);
    $(el, '#gRes').textContent = '……';
    audio.play('gacha');
    setTimeout(() => {
      cap.className = 'capsule open';
      $(el, '.who').innerHTML = puni(c.id, 'happy', 'big');
      audio.play(r.isNew ? 'levelup' : 'coin');
      $(el, '#gRes').innerHTML = '<div>' + (r.isNew
        ? `<b class="new">NEW!</b> ${c.name}が仲間になった!<br><small>スキル「${c.skill.name}」</small>`
        : r.refund
          ? `${c.name}(MAX)… ${coinHtml('+' + r.refund)} もどってきた`
          : `${c.name}のスキルが <b>Lv.${r.lv}</b> になった!`) + '</div>';
      busy = false;
      pullBtn.disabled = save.coins < GACHA_COST;
      $(el, '.lineup').innerHTML = CHARS.map((x) => `<li class="${save.owned[x.id] ? '' : 'locked'}">${puni(x.id)}</li>`).join('');
      $(shell!, '[data-tab=gacha] .badge').hidden = save.coins < GACHA_COST;
    }, 1400);
  });
  return el;
}

// ---------- アイテム選択 ----------
const BOOSTS: { key: keyof Boosts; name: string; desc: string; cost: number; icon: string }[] = [
  { key: 'time', name: '+10びょう', desc: 'あそぶ時間がのびる', cost: 120, icon: ICONS.stopwatch },
  { key: 'bombs', name: 'ボムスタート', desc: 'ボム2個からはじまる', cost: 100, icon: ICONS.bombIcon },
  { key: 'score', name: 'スコア+10%', desc: '点数がすこし増える', cost: 150, icon: ICONS.upgrade },
];

function boostSheet() {
  const sel: Boosts = { time: false, bombs: false, score: false };
  const el = h(`
    <div class="modal"><div class="dialog-wrap"><div class="ribbon">アイテムをえらぶ</div><div class="dialog card">
      <ul class="boosts">${BOOSTS.map((b) => `
        <li data-k="${b.key}"><div class="ico"><img src="${b.icon}" alt=""></div><div class="txt"><b>${b.name}</b><small>${b.desc}</small></div>${coinHtml(b.cost)}<i class="tick"></i></li>`).join('')}
      </ul>
      <div class="sum">のこり ${coinHtml(save.coins)}</div>
      <button class="btn big" data-act="go">${playSvg}スタート</button>
      <button class="btn grey small" data-act="close">もどる</button>
    </div></div></div>`);
  const cost = () => BOOSTS.reduce((s, b) => s + (sel[b.key] ? b.cost : 0), 0);
  const refresh = () => {
    el.querySelectorAll<HTMLLIElement>('.boosts li').forEach((li) => {
      const b = BOOSTS.find((x) => x.key === li.dataset.k)!;
      li.classList.toggle('on', sel[b.key]);
      li.classList.toggle('ng', !sel[b.key] && cost() + b.cost > save.coins);
    });
    $(el, '.sum').innerHTML = `のこり ${coinHtml(save.coins - cost())}`;
  };
  el.querySelectorAll<HTMLLIElement>('.boosts li').forEach((li) =>
    li.addEventListener('click', () => {
      const b = BOOSTS.find((x) => x.key === li.dataset.k)!;
      if (!sel[b.key] && cost() + b.cost > save.coins) return;
      click();
      sel[b.key] = !sel[b.key];
      refresh();
    }),
  );
  $(el, '[data-act=close]').addEventListener('click', () => (click(), el.remove()));
  el.addEventListener('click', (e) => e.target === el && el.remove());
  $(el, '[data-act=go]').addEventListener('click', () => {
    click();
    save.coins -= cost();
    persist();
    el.remove();
    play(sel);
  });
  refresh();
  app.appendChild(el);
}

let lastBoosts: Boosts = { time: false, bombs: false, score: false };
function play(boosts: Boosts) {
  lastBoosts = boosts;
  audio.unlock();
  app.querySelectorAll('.screen').forEach((s) => s.remove());
  shell = null;
  const g = new Game(boosts, result, () => openShell('home'));
  app.appendChild(g.el);
  g.start();
}

// ---------- 結果 ----------
const STAR_SCORE = [15000, 35000, 60000];

function result(r: GameEnd) {
  const prevBest = save.best;
  if (r.newBest) save.best = r.score;
  save.plays++;
  const coins = 20 + Math.floor(r.score / 300);
  save.coins += coins;
  const lvUp = addExp(Math.floor(r.score / 10) + 100);
  if (lvUp) save.coins += lvUp * 200;
  const done = applyMissions(r);
  persist();
  const stars = STAR_SCORE.filter((s) => r.score >= s).length;
  const near = !r.newBest && prevBest > 0 && r.score > prevBest * 0.8;
  const me = charById(save.selected);
  const el = h(`
    <div class="screen result">
      <h1 class="rtitle stroke">${r.newBest ? 'ハイスコア!' : stars >= 3 ? 'すごい!' : 'おつかれさま'}</h1>
      <div class="rpanel card">
        <div class="rstars">${[0, 1, 2].map((i) => starSvg(i < stars).replace('<svg', `<svg style="--i:${i}"`)).join('')}</div>
        ${puni(me.id, stars >= 2 || r.newBest ? 'happy' : stars ? 'normal' : 'sad', 'mid')}
        ${r.newBest ? '<div class="newbest">ハイスコア更新!</div>' : ''}
        <div class="rlabel">SCORE</div>
        <div class="rscore" id="rScore">0</div>
        ${near ? `<div class="near">ハイスコアまで あと <b>${(prevBest - r.score).toLocaleString()}</b>点!</div>` : ''}
        <ul class="rstats">
          <li>最大チェーン<b>${r.maxChain}</b></li>
          <li>最大コンボ<b>${r.maxCombo}</b></li>
          <li>ボム<b>${r.bombs}</b></li>
          <li>フィーバー<b>${r.fevers}</b></li>
        </ul>
        <div class="earn">${coinHtml('+' + coins)} ${lvUp ? `<span class="lvup">レベルアップ! Lv.${save.level} ${coinHtml('+' + lvUp * 200)}</span>` : ''}</div>
        ${done.length ? `<div class="mdone"><b>ミッション達成!</b><ul>${done.map((m) => `<li>${missionText(m)} ${coinHtml('+' + m.reward)}</li>`).join('')}</ul></div>` : ''}
      </div>
      <button class="btn big breathe" data-act="again"><img src="${ICONS.repeat}" alt="">もう一回</button>
      <div class="row2">
        <button class="btn blue" data-act="home">ホーム</button>
        <button class="btn pink ${save.coins >= GACHA_COST ? 'glow' : ''}" data-act="gacha">ガチャ</button>
      </div>
    </div>`);
  $(el, '[data-act=again]').addEventListener('click', () => {
    click();
    // 前回と同じアイテムを、買えるだけ買う
    const b: Boosts = { time: false, bombs: false, score: false };
    for (const x of BOOSTS) if (lastBoosts[x.key] && save.coins >= x.cost) (b[x.key] = true), (save.coins -= x.cost);
    persist();
    play(b);
  });
  $(el, '[data-act=home]').addEventListener('click', () => (click(), openShell('home')));
  $(el, '[data-act=gacha]').addEventListener('click', () => (click(), openShell('gacha')));
  app.querySelectorAll('.screen').forEach((s) => s.remove());
  app.appendChild(el);
  const sEl = $(el, '#rScore');
  const t0 = performance.now();
  const tick = (now: number) => {
    const k = Math.min(1, (now - t0) / 1200);
    sEl.textContent = Math.round(r.score * (1 - Math.pow(1 - k, 3))).toLocaleString();
    if (k < 1) requestAnimationFrame(tick);
    else {
      audio.play('coin');
      if (r.newBest || lvUp) audio.play('levelup');
    }
  };
  requestAnimationFrame(tick);
  for (let i = 0; i < stars; i++) setTimeout(() => audio.play('link', { rate: 1.2 + i * 0.2 }), 400 + i * 250);
}

// ---------- クレジット ----------
function credits() {
  const el = h(`
    <div class="modal"><div class="dialog-wrap"><div class="ribbon">素材クレジット</div><div class="dialog card credits-sheet">
      <h4>キャラクター(VRoid Hub / VRM)</h4>
      <ul>${CHARS.map((c) => `<li>${c.name}: 「${c.model}」 by ${c.author}</li>`).join('')}</ul>
      <div id="audioCred"></div>
      <h4>UI・アイコン</h4>
      <ul><li>game-icons.net(Lorc / Delapouite)CC BY 3.0</li><li>一時停止アイコン: Kenney「Mobile Controls」CC0</li></ul>
      <h4>フォント</h4>
      <ul><li>M PLUS Rounded 1c(SIL OFL)</li></ul>
      <button class="btn grey small" data-act="close">とじる</button>
    </div></div></div>`);
  fetch(`${import.meta.env.BASE_URL}audio/credits.json`)
    .then((r) => r.json())
    .then((list: { use: string; title: string; author: string; license: string }[]) => {
      $(el, '#audioCred').innerHTML = `<h4>音楽・効果音</h4><ul>${list.map((a) => `<li>${a.use}: 「${a.title}」 by ${a.author}(${a.license})</li>`).join('')}</ul>`;
    })
    .catch(() => {});
  $(el, '[data-act=close]').addEventListener('click', () => (click(), el.remove()));
  app.appendChild(el);
}

// ---------- 起動 ----------
(async () => {
  try {
    await loadChars();
  } catch (e) {
    $(app, '#loading').textContent = '顔の画像を読み込めませんでした';
    throw e;
  }
  loadSave();
  audio.setMuted(save.muted);
  const bonus = checkLogin();
  $(app, '#loading')?.remove();
  openShell('home');
  if (bonus) setTimeout(() => toast(`ログインボーナス ${bonus.streak}日目 ${coinHtml('+' + bonus.coins)}`, 2800), 400);
  window.addEventListener('pointerdown', () => audio.unlock(), { once: true });
})();

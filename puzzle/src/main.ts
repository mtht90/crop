import '@fontsource/m-plus-rounded-1c/500.css';
import '@fontsource/m-plus-rounded-1c/800.css';
import './style.css';
import {
  CHARS, GACHA_COST, MAX_LV, addExp, applyMissions, charById, checkLogin, expNeed, loadChars, loadSave,
  missionText, persist, pullGacha, save, type Mission,
} from './data';
import { audio } from './audio';
import { Game, type Boosts, type GameEnd } from './game';
import { ICONS } from './icons';

const app = document.getElementById('app')!;
const $ = <T extends HTMLElement = HTMLElement>(root: ParentNode, q: string) => root.querySelector(q) as T;

function h(html: string): HTMLDivElement {
  const d = document.createElement('div');
  d.innerHTML = html.trim();
  return d.firstElementChild as HTMLDivElement;
}

function show(el: HTMLElement) {
  app.querySelectorAll('.screen').forEach((s) => s.remove());
  app.appendChild(el);
}

function toast(html: string, ms = 2200) {
  const t = h(`<div class="toast">${html}</div>`);
  app.appendChild(t);
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
}

function click() {
  audio.unlock();
  audio.play('click', { vol: 0.6 });
}

const coinHtml = (n: number | string) => `<span class="coin"><img src="${ICONS.coins}" alt="">${typeof n === 'number' ? n.toLocaleString() : n}</span>`;

function topBar() {
  const need = expNeed(save.level);
  return `
    <div class="topbar">
      <div class="lv"><b>Lv.${save.level}</b><div class="bar"><i style="width:${(save.exp / need) * 100}%"></i></div></div>
      ${coinHtml(save.coins)}
      <button class="iconbtn" data-act="mute"><img src="${save.muted ? ICONS.speakerOff : ICONS.speaker}" alt="音"></button>
    </div>`;
}

function bindTop(el: HTMLElement) {
  el.querySelector('[data-act=mute]')?.addEventListener('click', () => {
    save.muted = !save.muted;
    audio.setMuted(save.muted);
    persist();
    $(el, '[data-act=mute] img').setAttribute('src', save.muted ? ICONS.speakerOff : ICONS.speaker);
  });
}

function missionsHtml(ms: Mission[]) {
  return ms
    .map((m) => `
      <li><div class="mt">${missionText(m)}</div>
        <div class="mp"><div class="bar"><i style="width:${Math.min(100, (m.progress / m.target) * 100)}%"></i></div>
        <small>${Math.min(m.progress, m.target).toLocaleString()}/${m.target.toLocaleString()}</small>${coinHtml(m.reward)}</div></li>`)
    .join('');
}

// ---------- ホーム ----------
function home() {
  const me = charById(save.selected);
  const lv = save.owned[me.id] ?? 1;
  const el = h(`
    <div class="screen home">
      ${topBar()}
      <h1 class="logo">まるかお<span>ポップ</span></h1>
      <div class="hero" style="--c:${me.color}">
        <div class="ball"><img id="heroImg" src="${me.img.normal.src}" alt=""></div>
        <div class="name">${me.name}<small>${me.title}</small></div>
        <div class="skillinfo">スキル <b>${me.skill.name}</b> Lv.${lv}<br><small>${me.skill.desc(lv)}</small></div>
      </div>
      <div class="best"><img src="${ICONS.trophy}" alt="">ベスト <b>${save.best.toLocaleString()}</b></div>
      <button class="btn play" data-act="play">あそぶ!</button>
      <div class="row3">
        <button class="btn sub" data-act="chars">キャラ</button>
        <button class="btn sub gacha" data-act="gacha"><img src="${ICONS.present}" alt="">ガチャ</button>
      </div>
      <section class="missions"><h3><img src="${ICONS.scroll}" alt="">ミッション</h3><ul>${missionsHtml(save.missions)}</ul></section>
      <a class="credits" data-act="credits">素材クレジット</a>
    </div>`);
  bindTop(el);
  $(el, '[data-act=play]').addEventListener('click', () => (click(), boostSheet()));
  $(el, '[data-act=chars]').addEventListener('click', () => (click(), charsScreen()));
  $(el, '[data-act=gacha]').addEventListener('click', () => (click(), gachaScreen()));
  $(el, '[data-act=credits]').addEventListener('click', () => (click(), credits()));
  // まばたき・タップで笑う
  const img = $<HTMLImageElement>(el, '#heroImg');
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
  $(el, '.ball').addEventListener('pointerdown', () => {
    audio.unlock();
    audio.play('link', { rate: 1 + Math.random() * 0.4 });
    const faces = [me.img.happy, me.img.wow];
    img.src = faces[Math.floor(Math.random() * faces.length)].src;
    mood++;
    $(el, '.ball').classList.remove('boing');
    void $(el, '.ball').offsetWidth;
    $(el, '.ball').classList.add('boing');
    setTimeout(() => { if (--mood <= 0) img.src = me.img.normal.src; }, 900);
  });
  show(el);
  audio.playMusic('bgm_home');
}

// ---------- アイテム選択 ----------
const BOOSTS: { key: keyof Boosts; name: string; desc: string; cost: number; icon: string }[] = [
  { key: 'time', name: '+10びょう', desc: 'あそぶ時間がのびる', cost: 120, icon: ICONS.clockBoost },
  { key: 'bombs', name: 'ボムスタート', desc: 'ボム2個からはじまる', cost: 100, icon: ICONS.bombIcon },
  { key: 'score', name: 'スコア+10%', desc: '点数がすこし増える', cost: 150, icon: ICONS.upgrade },
];

function boostSheet() {
  const sel: Boosts = { time: false, bombs: false, score: false };
  const el = h(`
    <div class="sheet-wrap"><div class="sheet">
      <h2>アイテムをえらぶ</h2>
      <ul class="boosts">${BOOSTS.map((b) => `
        <li data-k="${b.key}"><img src="${b.icon}" alt=""><div><b>${b.name}</b><small>${b.desc}</small></div>${coinHtml(b.cost)}</li>`).join('')}
      </ul>
      <div class="sum">のこり ${coinHtml(save.coins)}</div>
      <button class="btn play" data-act="go">スタート!</button>
      <button class="btn ghost" data-act="close">もどる</button>
    </div></div>`);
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
  const g = new Game(boosts, result, home);
  show(g.el);
  g.start();
}

// ---------- 結果 ----------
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
  const near = !r.newBest && prevBest > 0 && r.score > prevBest * 0.8;
  const el = h(`
    <div class="screen result">
      ${topBar()}
      <div class="rpanel">
        <h2>けっか</h2>
        ${r.newBest ? '<div class="newbest">ベスト更新!!</div>' : ''}
        <div class="rscore" id="rScore">0</div>
        ${near ? `<div class="near">ベストまで あと <b>${(prevBest - r.score).toLocaleString()}</b>点!</div>` : ''}
        <ul class="rstats">
          <li>最大チェーン<b>${r.maxChain}</b></li>
          <li>最大コンボ<b>${r.maxCombo}</b></li>
          <li>ボム<b>${r.bombs}</b></li>
          <li>フィーバー<b>${r.fevers}</b></li>
        </ul>
        <div class="earn">${coinHtml('+' + coins)} ${lvUp ? `<span class="lvup">レベルアップ! Lv.${save.level} ${coinHtml('+' + lvUp * 200)}</span>` : ''}</div>
        ${done.length ? `<div class="mdone"><h3>ミッション達成!</h3><ul>${done.map((m) => `<li>${missionText(m)} ${coinHtml('+' + m.reward)}</li>`).join('')}</ul></div>` : ''}
      </div>
      <button class="btn play" data-act="again">もう一回!</button>
      <div class="row3">
        <button class="btn sub" data-act="home">ホーム</button>
        <button class="btn sub gacha ${save.coins >= GACHA_COST ? 'glow' : ''}" data-act="gacha"><img src="${ICONS.present}" alt="">ガチャ</button>
      </div>
    </div>`);
  bindTop(el);
  $(el, '[data-act=again]').addEventListener('click', () => {
    click();
    // 前回と同じアイテムを、買えるだけ買う
    const b: Boosts = { time: false, bombs: false, score: false };
    for (const x of BOOSTS) if (lastBoosts[x.key] && save.coins >= x.cost) (b[x.key] = true), (save.coins -= x.cost);
    persist();
    play(b);
  });
  $(el, '[data-act=home]').addEventListener('click', () => (click(), home()));
  $(el, '[data-act=gacha]').addEventListener('click', () => (click(), gachaScreen()));
  show(el);
  // 点数をカウントアップ
  const sEl = $(el, '#rScore');
  const t0 = performance.now();
  const dur = 1200;
  const tick = (now: number) => {
    const k = Math.min(1, (now - t0) / dur);
    sEl.textContent = Math.round(r.score * (1 - Math.pow(1 - k, 3))).toLocaleString();
    if (k < 1) requestAnimationFrame(tick);
    else {
      audio.play('coin');
      if (r.newBest || lvUp) audio.play('levelup');
    }
  };
  requestAnimationFrame(tick);
  if (done.length) setTimeout(() => audio.play('coin', { rate: 1.2 }), 1500);
}

// ---------- キャラ ----------
function charsScreen() {
  const el = h(`
    <div class="screen chars">
      ${topBar()}
      <h2>キャラ</h2>
      <p class="hint">えらんだキャラの顔を消すとスキルがたまる。点数も少し高い</p>
      <ul class="cgrid">${CHARS.map((c) => {
        const lv = save.owned[c.id];
        return `<li data-id="${c.id}" class="${lv ? '' : 'locked'} ${save.selected === c.id ? 'sel' : ''}" style="--c:${c.color}">
          <div class="ball"><img src="${c.img.normal.src}" alt=""></div>
          <b>${lv ? c.name : '???'}</b>
          ${lv ? `<small>Lv.${lv}${lv >= MAX_LV ? ' MAX' : ''}</small><small class="sk">${c.skill.name}</small>` : '<small>ガチャで出るよ</small>'}
        </li>`;
      }).join('')}</ul>
      <div class="cdetail" id="cDetail"></div>
      <button class="btn sub" data-act="back">もどる</button>
    </div>`);
  bindTop(el);
  const detail = (id: string) => {
    const c = charById(id);
    const lv = save.owned[id];
    $(el, '#cDetail').innerHTML = lv
      ? `<b>${c.name}</b> - ${c.title}<br>スキル「${c.skill.name}」Lv.${lv}: ${c.skill.desc(lv)}<br><small>ゲージ: 自分の顔を ${c.skill.need(lv)}個 消すとたまる</small>`
      : 'まだいないキャラ。ガチャで仲間にしよう';
  };
  detail(save.selected);
  el.querySelectorAll<HTMLLIElement>('.cgrid li').forEach((li) =>
    li.addEventListener('click', () => {
      click();
      const id = li.dataset.id!;
      detail(id);
      if (!save.owned[id]) return;
      save.selected = id;
      persist();
      el.querySelectorAll('.cgrid li').forEach((x) => x.classList.toggle('sel', x === li));
      $<HTMLImageElement>(li, 'img').src = charById(id).img.happy.src;
      setTimeout(() => ($<HTMLImageElement>(li, 'img').src = charById(id).img.normal.src), 800);
    }),
  );
  $(el, '[data-act=back]').addEventListener('click', () => (click(), home()));
  show(el);
}

// ---------- ガチャ ----------
function gachaScreen() {
  const el = h(`
    <div class="screen gachas">
      ${topBar()}
      <h2>ガチャ</h2>
      <p class="hint">新しいキャラが仲間になる。同じキャラが出るとスキルがレベルアップ(最大Lv.${MAX_LV})</p>
      <div class="capsule" id="cap"><div class="top"></div><div class="bottom"></div><img id="capImg" alt=""></div>
      <div class="gres" id="gRes"></div>
      <button class="btn play" data-act="pull">1回ひく ${coinHtml(GACHA_COST)}</button>
      <button class="btn sub" data-act="back">もどる</button>
    </div>`);
  bindTop(el);
  const pullBtn = $<HTMLButtonElement>(el, '[data-act=pull]');
  const refresh = () => {
    pullBtn.disabled = save.coins < GACHA_COST;
    el.querySelector('.topbar')!.outerHTML = topBar();
    bindTop(el);
  };
  let busy = false;
  pullBtn.addEventListener('click', () => {
    if (busy) return;
    click();
    const r = pullGacha();
    if (!r) return;
    busy = true;
    refresh();
    const cap = $(el, '#cap');
    const c = charById(r.id);
    cap.className = 'capsule shake';
    cap.style.setProperty('--c', c.color);
    $(el, '#gRes').innerHTML = '';
    audio.play('gacha');
    setTimeout(() => {
      cap.className = 'capsule open';
      $<HTMLImageElement>(el, '#capImg').src = c.img.happy.src;
      audio.play(r.isNew ? 'levelup' : 'coin');
      $(el, '#gRes').innerHTML = r.isNew
        ? `<b class="new">NEW!</b> ${c.name}が仲間になった!<br><small>スキル「${c.skill.name}」</small>`
        : r.refund
          ? `${c.name}(MAX)… ${coinHtml('+' + r.refund)} もどってきた`
          : `${c.name}のスキルが <b>Lv.${r.lv}</b> になった!`;
      busy = false;
    }, 1400);
  });
  $(el, '[data-act=back]').addEventListener('click', () => (click(), home()));
  refresh();
  show(el);
}

// ---------- クレジット ----------
function credits() {
  const el = h(`
    <div class="sheet-wrap"><div class="sheet credits-sheet">
      <h2>素材クレジット</h2>
      <h4>キャラクター(VRoid Hub / VRM、再配布・改変可)</h4>
      <ul>${CHARS.map((c) => `<li>${c.name}: 「${c.model}」 by ${c.author}</li>`).join('')}</ul>
      <div id="audioCred">読み込み中…</div>
      <h4>アイコン</h4>
      <ul><li>game-icons.net(Lorc / Delapouite) CC BY 3.0</li><li>Kenney「Mobile Controls」CC0</li></ul>
      <h4>フォント</h4>
      <ul><li>M PLUS Rounded 1c(SIL OFL)</li></ul>
      <button class="btn sub" data-act="close">とじる</button>
    </div></div>`);
  fetch(`${import.meta.env.BASE_URL}audio/credits.json`)
    .then((r) => r.json())
    .then((list: { use: string; title: string; author: string; license: string }[]) => {
      $(el, '#audioCred').innerHTML = `<h4>音楽・効果音(OpenGameArt)</h4><ul>${list.map((a) => `<li>${a.use}: 「${a.title}」 by ${a.author}(${a.license})</li>`).join('')}</ul>`;
    })
    .catch(() => ($(el, '#audioCred').innerHTML = ''));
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
  $(app, '#loading')?.remove();
  home();
  const bonus = checkLogin();
  if (bonus) home();
  if (bonus) setTimeout(() => toast(`ログインボーナス(${bonus.streak}日目) ${coinHtml('+' + bonus.coins)}`, 2800), 400);
  // 最初のタップで音を有効にする
  window.addEventListener('pointerdown', () => audio.unlock(), { once: true });
})();

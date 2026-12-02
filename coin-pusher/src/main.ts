import './style.css';
import { initRapier, FIELD } from './sim/physics.ts';
import { Game, BOSSES, TOTAL_STAGES, quotaFor, isBossStage, type GameEvent, type Reward } from './sim/game.ts';
import { COINS, COIN_IDS, type CoinId } from './sim/coins.ts';
import { CHARMS, CHARM_IDS, MAX_CHARMS, type CharmId } from './sim/charms.ts';
import { Stage3D } from './render/scene.ts';
import { charmBadge } from './ui/badge.ts';
import { Audio } from './audio.ts';
import { loadMeta, saveMeta, unlockedKeys, saveRun, loadRun, clearRun, type Meta } from './meta.ts';
import { CREDITS_HTML } from './credits.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const ASC_DESC = [
  '標準ルール',
  'A1: ノルマ+15%',
  'A2: 投下数-3',
  'A3: ボスステージに呪いコイン+3',
  'A4: ショップ価格+1',
  'A5: 呪いコイン2枚スタート・ノルマさらに+15%',
];

const COIN_COLOR: Partial<Record<CoinId, string>> = {
  bronze: '#f0a46a', silver: '#e8eef6', gold: '#ffd25a', heavy: '#9aa0aa', split: '#5fe39a', magnet: '#ff6a6a',
  bomb: '#ff9a3a', snow: '#9fe2ff', fever: '#ff5fb8', lucky: '#7dff7d', chain: '#c9b6ff', prism: '#b6a8ff',
  crown: '#ffe07a', clone: '#7fe0d0', glass: '#c8f4ff', giant: '#ffc04a', curse: '#a0ff3a',
};

const iconCache = new Map<string, string>();
function charmImg(c: CharmId) {
  let u = iconCache.get(c);
  if (!u) iconCache.set(c, (u = charmBadge(CHARMS[c].icon, CHARMS[c].rarity)));
  return `<img class="px-ico" src="${u}" alt="">`;
}

class App {
  meta: Meta = loadMeta();
  audio = new Audio();
  game!: Game;
  view!: Stage3D;
  private last = performance.now();
  private paused = false;
  private holding = false;
  private holdTimer = 0;
  private ascSel = 0;
  private resultTimer = 0;
  private lastLcdReach = false;
  private quotaFlash = 0;

  async init() {
    const lt = $('load-text');
    lt.textContent = 'フォント読み込み中…';
    await Promise.all([
      document.fonts.load('40px "Lilita One"', '0123456789$×2JPBARCOINFALL'),
      document.fonts.load('40px "Mochiy Pop One"', 'リーチ!チェッカーを狙えフィーバーベルコインレインチェリーおしい封印中大ビッグボーナス'),
      document.fonts.load('700 16px "Zen Maru Gothic"'),
    ]).catch(() => {});
    lt.textContent = '物理エンジン起動中…';
    const R = await initRapier();
    this.game = new Game(R, unlockedKeys(this.meta));
    lt.textContent = '筐体を組み立て中…';
    await nextFrame();
    this.view = new Stage3D($('game'), this.meta.settings.quality);
    this.audio.setVolumes(this.meta.settings.sfx, this.meta.settings.bgm);
    document.documentElement.style.setProperty('--chip', `url(${this.view.thumbs.get('gold')})`);
    // タイトル背景用に盤面を用意
    this.game.newRun(0);
    this.game.fillField();
    await this.warmup(lt);
    this.game.phase = 'idle';
    window.addEventListener('resize', () => this.view.resize());
    this.bindInput();
    $('loading').style.opacity = '0';
    setTimeout(() => $('loading').remove(), 450);
    this.showTitle();
    requestAnimationFrame(this.frame);
  }

  private async warmup(lt?: HTMLElement) {
    for (let i = 0; i < 7; i++) {
      this.game.warmupSteps(60);
      if (lt) lt.textContent = `コインを敷き詰め中… ${Math.round(((i + 1) / 7) * 100)}%`;
      this.view?.sync(this.game, 0, performance.now() / 1000);
      await nextFrame();
    }
  }

  // ───────────── ループ ─────────────
  private frame = (t: number) => {
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    const now = t / 1000;
    if (!this.paused) {
      if (this.holding && this.game.phase === 'play') {
        this.holdTimer -= dt;
        if (this.holdTimer <= 0 && this.view.aimX !== null) {
          this.doDrop(this.view.aimX);
          this.holdTimer = 0.26;
        }
      }
      this.game.update(dt);
    }
    this.handleEvents();
    this.view.sync(this.game, dt, now);
    this.view.render();
    this.updateHud(dt);
    this.audio.intensity = this.game.feverMult > 1 ? 1 : 0;
    this.audio.tickBgm();
    requestAnimationFrame(this.frame);
  };

  // ───────────── 入力 ─────────────
  private bindInput() {
    const el = this.view.renderer.domElement;
    el.addEventListener('pointerdown', (e) => {
      this.audio.unlock();
      if (this.game.phase !== 'play' || this.paused) return;
      el.setPointerCapture(e.pointerId);
      this.view.aimX = this.view.screenToDropX(e.clientX, e.clientY);
      this.holding = true;
      this.doDrop(this.view.aimX);
      this.holdTimer = 0.32;
      $('hint').classList.add('hidden');
    });
    el.addEventListener('pointermove', (e) => {
      if (this.game.phase !== 'play') return;
      if (this.holding || e.pointerType === 'mouse') this.view.aimX = this.view.screenToDropX(e.clientX, e.clientY);
    });
    const up = () => {
      this.holding = false;
      if (!matchMedia('(hover: hover)').matches) this.view.aimX = null;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', () => {
      if (!this.holding) this.view.aimX = null;
    });
    $('btn-pause').addEventListener('click', () => this.showPause());
    $('btn-cash').addEventListener('click', () => {
      const r = this.game.cashOut();
      if (r) this.onCleared(r);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && (this.game.phase === 'play' || this.game.phase === 'settle')) this.showPause();
    });
    document.addEventListener('pointerdown', () => this.audio.unlock(), { once: false, passive: true });
  }

  private doDrop(x: number) {
    if (this.game.drop(x)) {
      this.audio.play('blip2', 0.25, 1.4);
      this.audio.haptic(6);
    }
  }

  // ───────────── イベント ─────────────
  private handleEvents() {
    const ev = this.game.events;
    if (!ev.length) return;
    this.game.events = [];
    for (const e of ev) this.onEvent(e);
  }

  private onEvent(e: GameEvent) {
    const v = this.view;
    const a = this.audio;
    switch (e.t) {
      case 'score': {
        const p = v.project(clamp(e.x, -4.6, 4.6), -0.3, FIELD.frontZ + 0.2);
        const col = e.pts < 0 ? '#a0ff3a' : COIN_COLOR[e.type] ?? '#fff';
        const size = Math.min(54, 18 + Math.sqrt(Math.abs(e.pts)) * 4);
        this.pop(p.x, p.y - 10, (e.pts >= 0 ? '+' : '') + fmt(e.pts), col, size);
        a.score(e.pts, e.combo);
        v.burst(e.x, 0, FIELD.frontZ + 0.3, col, Math.min(30, 6 + e.pts), 4 + Math.min(4, e.pts / 10));
        if (e.pts >= 20) {
          a.haptic(15);
          v.flashLight(8, col, e.x, FIELD.frontZ);
        }
        if (e.type === 'curse' && e.pts < 0) {
          this.banner('呪い -5', 'b-red', '', 900);
        }
        this.bumpCombo();
        break;
      }
      case 'lost': {
        const p = v.project(clamp(e.x, -5.5, 5.5), -0.5, clamp(e.z, -2, FIELD.frontZ));
        this.pop(p.x, p.y, e.saved ? 'SAVE!' : 'LOST', e.saved ? '#7dff7d' : '#8a8a9a', 15);
        break;
      }
      case 'land':
        a.clink(e.speed);
        if (e.type === 'heavy' || e.type === 'giant') v.addShake(0.08);
        break;
      case 'drop':
        break;
      case 'checker': {
        a.synth('checker');
        const p = v.project(e.x, FIELD.checkerY + 0.4, FIELD.dropZ);
        this.pop(p.x, p.y, 'CHECK!', '#48e0ff', 24);
        v.burst(e.x, FIELD.checkerY, FIELD.dropZ, '#48e0ff', 22, 3);
        a.haptic([10, 30, 10]);
        break;
      }
      case 'slotStart':
        v.lcd.start(e.spin);
        this.spinTickT = 0;
        break;
      case 'slotEnd':
        v.lcd.end(e.spin);
        if (e.spin.win) {
          const big = e.spin.win === 'seven';
          a.synth(big ? 'bigwin' : 'win');
          if (big) a.play('pour_04', 0.9);
          else a.play('pour_09', 0.6);
          const label: Record<string, [string, string, string]> = {
            seven: ['777', 'b-rainbow', 'BIG BONUS!! コインレイン×28 + FEVER'],
            bar: ['BAR FEVER', 'b-pink', '10秒間 得点×2'],
            bell: ['BELL', 'b-gold', 'コインレイン×14'],
            cherry: ['CHERRY', 'b-pink', 'コインレイン×7'],
            star: ['STAR', 'b-cyan', 'JPゲージ +35%'],
          };
          const [t, c, s] = label[e.spin.win];
          this.banner(t, c, s, big ? 2200 : 1400);
          if (big) {
            this.screenFlash();
            v.addShake(0.6);
            a.haptic([30, 40, 30, 40, 60]);
          }
        }
        break;
      case 'fever':
        if (!this.feverShown) {
          this.feverShown = true;
          a.play('powerup', 0.8);
        }
        break;
      case 'bomb':
        a.play('boom', 1);
        v.flashLight(25, '#ff8a30', e.x, e.z);
        v.burst(e.x, e.y + 0.3, e.z, '#ff8a30', 50, 7);
        v.addShake(0.55);
        a.haptic(40);
        break;
      case 'shatter':
        a.play('gem_00', 0.9, 0.7);
        v.burst(e.x, e.y + 0.2, e.z, '#c8f4ff', 30, 3);
        {
          const p = v.project(e.x, e.y, e.z);
          this.pop(p.x, p.y, 'パリン!', '#c8f4ff', 18);
        }
        break;
      case 'split':
        a.play('gem_02', 0.8, 1.3);
        v.burst(e.x, e.y + 0.3, e.z, '#5fe39a', 16, 3);
        break;
      case 'jackpot':
        a.synth('bigwin');
        a.play('bigwin', 1);
        a.play('pour_04', 1, 1, 0.4);
        this.banner('JACKPOT!!', 'b-rainbow', `コインレイン ×${e.coins}`, 3000);
        this.screenFlash();
        v.addShake(1);
        v.flashLight(40, '#ffd25a', 0, 0);
        a.haptic([50, 50, 50, 50, 120]);
        this.meta.jackpots++;
        break;
      case 'quota':
        a.synth('quota');
        a.play('several_06', 0.8);
        this.banner('ノルマ達成!', 'b-gold', '続けて稼ぐか、精算するか', 1800);
        for (let i = 0; i < 5; i++) v.burst(-4 + i * 2, 1, 2, ['#ffd25a', '#ff4fa8', '#48e0ff'][i % 3], 20, 6);
        this.quotaFlash = 1;
        a.haptic([20, 40, 20]);
        break;
      case 'newType': {
        const p = v.project(0, 0, FIELD.frontZ);
        this.pop(p.x, p.y - 60, `NEW ${COINS[e.type].name} +${e.bonus}`, '#b6a8ff', 18);
        break;
      }
      case 'bonus': {
        const p = v.project(0, 1, 0);
        this.pop(p.x, p.y, `${e.label} +${e.pts}`, '#ffb060', 18);
        break;
      }
      case 'settle':
        this.banner('ラストプッシュ!', 'b-cyan', '投下終了 — 盤面が止まるまで', 1500);
        break;
      case 'extend':
        a.synth('extend');
        break;
      case 'stageEnd':
        if (!e.cleared) this.onFailed();
        break;
    }
  }

  private feverShown = false;
  private spinTickT = 0;
  private comboScale = 0;

  private bumpCombo() {
    this.comboScale = 1;
  }

  // ───────────── HUD ─────────────
  private updateHud(dt: number) {
    const g = this.game;
    if (!g.stage || (g.phase !== 'play' && g.phase !== 'settle')) return;
    const st = g.stage;
    $('score').textContent = fmt(st.score);
    $('quota').textContent = fmt(st.quota);
    const ratio = st.score / st.quota;
    $('quota-fill').style.width = `${Math.min(100, Math.max(0, ratio * 100))}%`;
    $('quota-over').style.width = `${Math.min(100, Math.max(0, (ratio - 1) * 100))}%`;
    $('quota-fill').parentElement!.parentElement!.classList.toggle('hit', st.quotaHit);
    $('chips').textContent = String(g.run.chips);
    const left = g.dropsLeft;
    $('drops').textContent = String(left);
    $('drops').classList.toggle('low', left <= 5);
    // キュー
    const q = g.peek(4);
    const key = q.join(',') + '|' + g.stage.dropsUsed;
    const qe = $('queue');
    if (qe.dataset.key !== key) {
      qe.dataset.key = key;
      qe.innerHTML = q.length
        ? q.map((t) => `<div class="q" title="${COINS[t].name}"><img src="${this.view.thumbs.get(t)}" alt=""></div>`).join('')
        : '<div class="q-label">なし</div>';
    }
    // 精算ボタン
    const cash = $('btn-cash');
    cash.classList.toggle('hidden', !st.quotaHit);
    if (st.quotaHit) $('cash-sub').textContent = left > 0 ? `残り投下 ${left} → +${left}チップ` : '';
    // 精算待ち
    const settle = $('settle');
    settle.classList.toggle('hidden', g.phase !== 'settle' || st.quotaHit);
    if (g.phase === 'settle') settle.textContent = `あと ${Math.max(0, st.settleT).toFixed(1)}秒`;
    // フィーバー
    const fever = g.feverMult;
    const ft = $('fever-tag');
    ft.classList.toggle('hidden', fever <= 1);
    if (fever > 1) ft.textContent = `FEVER ×${fever}  ${(g.feverUntil - g.time).toFixed(1)}s`;
    else this.feverShown = false;
    // コンボ
    const combo = $('combo');
    const comboAlive = g.combo >= 3 && g.time - g.lastScoreT < (g.has('bell') ? 2 : 1.2);
    if (comboAlive) {
      combo.innerHTML = `<span class="n">${g.combo}</span> COMBO<span class="x">×${g.comboMult.toFixed(2)}</span>`;
      this.comboScale = Math.max(0, this.comboScale - dt * 6);
      combo.style.transform = `scale(${1 + this.comboScale * 0.35})`;
      combo.style.opacity = '1';
    } else combo.style.opacity = '0';
    // リーチ音
    const reach = this.view.lcd.inReach;
    if (reach && !this.lastLcdReach) {
      this.audio.synth('reach');
      this.audio.haptic([10, 20, 10, 20, 10]);
    }
    this.lastLcdReach = reach;
    if (g.spinning) {
      this.spinTickT -= dt;
      if (this.spinTickT <= 0) {
        this.audio.synth('reelTick');
        this.spinTickT = reach ? 0.16 : 0.07;
      }
    }
    // ブルーム強度
    this.view.setBloomStrength(fever > 1 ? 0.7 : 0.4);
    void this.quotaFlash;
  }

  private renderCharmBar() {
    $('charm-bar').innerHTML = this.game.run.charms
      .map((c) => `<div class="charm-mini" title="${CHARMS[c].name}">${charmImg(c)}</div>`)
      .join('');
  }

  // ───────────── 演出ヘルパ ─────────────
  private pop(x: number, y: number, text: string, color: string, size: number) {
    const layer = $('popups');
    if (layer.childElementCount > 40) layer.firstElementChild?.remove();
    const d = document.createElement('div');
    d.className = 'pop';
    d.textContent = text;
    d.style.left = `${x}px`;
    d.style.top = `${y}px`;
    d.style.color = color;
    d.style.fontSize = `${size}px`;
    layer.appendChild(d);
    setTimeout(() => d.remove(), 950);
  }

  private bannerTimer = 0;
  private banner(text: string, cls: string, sub = '', ms = 1500) {
    const b = $('banner');
    b.className = '';
    void b.offsetWidth;
    b.innerHTML = `<span class="${cls}">${text}</span>${sub ? `<span class="sub">${sub}</span>` : ''}`;
    b.style.animationDuration = `${ms}ms`;
    b.className = 'show';
    clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => (b.className = ''), ms);
  }

  private screenFlash() {
    const f = $('flash');
    f.className = '';
    void f.offsetWidth;
    f.className = 'go';
  }

  /** ページ内の確認ダイアログ(アーティファクトでは confirm() が使えない) */
  private ask(msg: string, ok = 'OK'): Promise<boolean> {
    return new Promise((resolve) => {
      const d = document.createElement('div');
      d.className = 'sheet';
      d.innerHTML = `<div class="panel ask"><p>${msg}</p><div class="row">
        <button class="btn sub" id="ask-no" type="button">やめる</button>
        <button class="btn" id="ask-ok" type="button">${ok}</button></div></div>`;
      document.body.appendChild(d);
      const done = (v: boolean) => {
        d.remove();
        this.audio.play('blip', 0.5);
        resolve(v);
      };
      d.querySelector('#ask-no')!.addEventListener('click', () => done(false));
      d.querySelector('#ask-ok')!.addEventListener('click', () => done(true));
      d.addEventListener('click', (e) => {
        if (e.target === d) done(false);
      });
    });
  }

  private toast(msg: string) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 1800);
  }

  // ───────────── 画面遷移 ─────────────
  private screen(html: string) {
    const s = $('screen');
    s.innerHTML = html;
    s.classList.remove('hidden');
    s.scrollTop = 0;
    return s;
  }

  private hideScreen() {
    $('screen').classList.add('hidden');
    $('screen').innerHTML = '';
  }

  private showHud(on: boolean) {
    $('hud').classList.toggle('hidden', !on);
  }

  showTitle() {
    this.showHud(false);
    this.audio.stopBgm();
    const m = this.meta;
    const save = loadRun();
    const maxAsc = Math.min(5, m.maxAscCleared + 1);
    this.ascSel = Math.min(this.ascSel, maxAsc);
    const s = this.screen(`
      <div class="panel">
        <div class="title-logo">COINFALL</div>
        <div class="title-sub">ROGUE PUSHER</div>
        ${save ? `<button class="btn" id="t-cont">つづきから(STAGE ${save.run.stage})</button>` : ''}
        <button class="btn ${save ? 'sub' : ''}" id="t-new">はじめから</button>
        ${maxAsc > 0 ? `
        <div class="asc"><button id="asc-dn">◀</button><div class="lvl" id="asc-l"></div><button id="asc-up">▶</button></div>
        <div class="asc-desc" id="asc-d"></div>` : ''}
        <div class="row">
          <button class="btn sub small" id="t-coll">図鑑</button>
          <button class="btn sub small" id="t-set">設定</button>
          <button class="btn sub small" id="t-cred">クレジット</button>
        </div>
        <h3>記録</h3>
        <div class="stat-line"><span>最高到達</span><b>STAGE ${m.maxStage}</b></div>
        <div class="stat-line"><span>クリア回数</span><b>${m.wins}</b></div>
        <div class="stat-line"><span>最高ステージ得点</span><b>${fmt(m.bestStageScore)}</b></div>
        <div class="stat-line"><span>最大コンボ</span><b>${m.bestCombo}</b></div>
      </div>`);
    const upd = () => {
      const l = s.querySelector('#asc-l');
      if (l) {
        l.textContent = this.ascSel === 0 ? 'NORMAL' : `ASCENSION ${this.ascSel}`;
        s.querySelector('#asc-d')!.textContent = ASC_DESC.slice(1, this.ascSel + 1).join(' / ') || ASC_DESC[0];
      }
    };
    upd();
    s.querySelector('#asc-dn')?.addEventListener('click', () => { this.ascSel = Math.max(0, this.ascSel - 1); upd(); this.audio.play('blip', 0.5); });
    s.querySelector('#asc-up')?.addEventListener('click', () => { this.ascSel = Math.min(maxAsc, this.ascSel + 1); upd(); this.audio.play('blip', 0.5); });
    s.querySelector('#t-new')!.addEventListener('click', async () => {
      this.audio.unlock();
      if (save && !(await this.ask('中断中のランを破棄して、はじめから遊びますか?', '破棄して始める'))) return;
      clearRun();
      void this.startRun();
    });
    s.querySelector('#t-cont')?.addEventListener('click', () => {
      this.audio.unlock();
      this.continueRun(save!);
    });
    s.querySelector('#t-coll')!.addEventListener('click', () => this.showCollection());
    s.querySelector('#t-set')!.addEventListener('click', () => this.showSettings(() => this.showTitle()));
    s.querySelector('#t-cred')!.addEventListener('click', () => this.showCredits());
  }

  private async startRun() {
    this.audio.play('powerup2', 0.7);
    this.screen(`<div class="panel"><h2 class="ribbon">盤面を準備中…</h2></div>`);
    const g = this.game;
    g.unlocked = unlockedKeys(this.meta);
    g.newRun(this.ascSel);
    g.endless = false;
    g.fillField();
    g.phase = 'idle';
    await this.warmup();
    this.meta.runs++;
    saveMeta(this.meta);
    this.beginStage();
  }

  private continueRun(save: import('./sim/game.ts').SaveData) {
    const g = this.game;
    g.unlocked = unlockedKeys(this.meta);
    g.restore(save);
    this.audio.startBgm();
    this.showShop();
  }

  private beginStage() {
    const g = this.game;
    g.startStage();
    this.view.updateSideGlass(g.phys.opts.sideWallEndZ);
    this.hideScreen();
    this.showHud(true);
    this.renderCharmBar();
    this.audio.startBgm();
    const st = g.stage;
    $('stage-label').textContent = `STAGE ${g.run.stage}${g.run.stage <= TOTAL_STAGES ? `/${TOTAL_STAGES}` : ''}`;
    $('boss-label').textContent = st.boss ? `BOSS: ${BOSSES[st.boss].name}` : '';
    $('queue').dataset.key = '';
    if (st.boss) this.banner(`BOSS: ${BOSSES[st.boss].name}`, 'b-red', BOSSES[st.boss].desc, 2400);
    else this.banner(`STAGE ${g.run.stage}`, 'b-gold', `ノルマ ${fmt(st.quota)}`, 1500);
    if (!this.meta.seenTutorial) {
      $('hint').classList.remove('hidden');
      this.meta.seenTutorial = true;
      saveMeta(this.meta);
    }
  }

  private onCleared(r: Reward) {
    const g = this.game;
    this.holding = false;
    this.view.aimX = null;
    this.audio.play('jal_3_Coins', 0.8);
    this.meta.maxStage = Math.max(this.meta.maxStage, g.run.stage);
    this.recordStats();
    clearTimeout(this.resultTimer);
    this.resultTimer = window.setTimeout(() => {
      if (g.phase === 'win') this.showVictory();
      else this.showResult(r);
    }, 600);
  }

  private onFailed() {
    const g = this.game;
    this.holding = false;
    this.view.aimX = null;
    this.audio.synth('fail');
    this.audio.stopBgm();
    this.banner('GAME OVER', 'b-red', `ノルマ ${fmt(g.stage.quota)} に届かず`, 2200);
    this.meta.maxStage = Math.max(this.meta.maxStage, g.run.stage - 1);
    this.recordStats();
    clearRun();
    clearTimeout(this.resultTimer);
    this.resultTimer = window.setTimeout(() => this.showGameOver(), 2000);
  }

  private recordStats() {
    const st = this.game.run.stats;
    const m = this.meta;
    m.bestStageScore = Math.max(m.bestStageScore, st.bestStageScore);
    m.bestCombo = Math.max(m.bestCombo, st.bestCombo);
    saveMeta(m);
  }

  private showResult(r: Reward) {
    const g = this.game;
    this.showHud(false);
    const st = g.stage;
    const lines: [string, number][] = [
      [st.boss ? 'ステージクリア(ボス)' : 'ステージクリア', r.base],
      [`残り投下 ×${st.drops - st.dropsUsed}`, r.drops],
      ['ノルマ超過ボーナス', r.overflow],
      ['利子(5チップごと+1)', r.interest],
    ];
    const s = this.screen(`
      <div class="panel">
        <h2 class="ribbon y">STAGE ${g.run.stage} CLEAR!</h2>
        <div class="stat-line"><span>得点</span><b>${fmt(st.score)} / ${fmt(st.quota)}</b></div>
        ${lines.map(([l, v]) => `<div class="reward-line"><span>${l}</span><b>+${v}</b></div>`).join('')}
        <div class="reward-total" id="rt">+0</div>
        <button class="btn" id="r-next" disabled>ショップへ</button>
      </div>`);
    const els = [...s.querySelectorAll('.reward-line')];
    let total = 0;
    els.forEach((el, i) => {
      setTimeout(() => {
        el.classList.add('on');
        total += lines[i][1];
        s.querySelector('#rt')!.textContent = `+${total} チップ`;
        this.audio.play(lines[i][1] > 0 ? 'pickup' : 'blip', 0.6, 1 + i * 0.1);
      }, 250 + i * 320);
    });
    setTimeout(() => {
      (s.querySelector('#r-next') as HTMLButtonElement).disabled = false;
      this.audio.play('jal_2_Coins', 0.8);
    }, 250 + els.length * 320);
    s.querySelector('#r-next')!.addEventListener('click', () => {
      g.enterShop();
      saveRun(g.serialize());
      this.showShop();
    });
  }

  // ───────────── ショップ ─────────────
  showShop() {
    const g = this.game;
    this.showHud(false);
    const run = g.run;
    const next = run.stage;
    const boss = isBossStage(next) ? run.bosses[next] : null;
    const thumbs = this.view.thumbs;
    const bagCounts = new Map<CoinId, number>();
    for (const c of run.bag) bagCounts.set(c, (bagCounts.get(c) ?? 0) + 1);
    const card = (i: number) => {
      const it = g.shop[i];
      const cant = run.chips < it.price || (it.kind === 'charm' && run.charms.length >= MAX_CHARMS);
      const cls = `card ${it.sold ? 'sold' : ''} ${cant ? 'cant' : ''}`;
      if (it.kind === 'coin') {
        const d = COINS[it.coin];
        return `<div class="${cls} r${d.rarity}" data-i="${i}">
          <div class="top"><div class="ico"><img src="${thumbs.get(it.coin)}" alt=""></div>
          <div><div class="kind">コイン</div><div class="name">${d.name}</div></div></div>
          <div class="desc">${d.desc}</div>
          <div class="price"><span class="chip-ico"></span>${it.price}</div></div>`;
      }
      if (it.kind === 'charm') {
        const d = CHARMS[it.charm];
        return `<div class="${cls} r${d.rarity}" data-i="${i}">
          <div class="top"><div class="ico">${charmImg(it.charm)}</div>
          <div><div class="kind">チャーム</div><div class="name">${d.name}</div></div></div>
          <div class="desc">${d.desc}</div>
          <div class="price"><span class="chip-ico"></span>${it.price}</div></div>`;
      }
      const d = COINS[it.coin];
      const lv = run.levels[it.coin] ?? 0;
      return `<div class="${cls} r1" data-i="${i}">
        <div class="top"><div class="ico"><img src="${thumbs.get(it.coin)}" alt=""></div>
        <div><div class="kind">刻印(強化)</div><div class="name">${d.name} Lv${lv}→${lv + 1}</div></div></div>
        <div class="desc">${d.name}の価値 +${d.levelStep}${it.coin === 'bronze' ? '(盤面のハウスコインにも効く)' : ''}</div>
        <div class="price"><span class="chip-ico"></span>${it.price}</div></div>`;
    };
    const s = this.screen(`
      <div class="panel">
        <div class="shop-head"><h2 class="ribbon c" style="margin:-36px auto 0">ショップ</h2><div class="chips-box"><span class="chip-ico"></span><span>${run.chips}</span></div></div>
        <div class="next-info">次: <b>STAGE ${next}</b> ノルマ <b>${fmt(quotaFor(next, run.ascension) * (boss === 'hourglass' ? 0.8 : 1))}</b>
          ${boss ? `<br><span class="boss">BOSS「${BOSSES[boss].name}」— ${BOSSES[boss].desc}</span>` : ''}</div>
        <div class="cards">${g.shop.map((_, i) => card(i)).join('')}</div>
        <div class="row" style="margin-top:8px">
          <button class="btn sub small" id="s-reroll">リロール(${g.rerollCost})</button>
          <button class="btn small" id="s-next">STAGE ${next} へ</button>
        </div>
        <h3>袋の中身(${run.bag.length}枚)— タップで1枚削除(${run.removeCost}チップ)</h3>
        <div class="bag">${[...bagCounts.entries()]
          .sort((a, b) => COIN_IDS.indexOf(a[0]) - COIN_IDS.indexOf(b[0]))
          .map(([t, n]) => `<div class="bag-item" data-t="${t}" title="${COINS[t].name}"><img src="${thumbs.get(t)}" alt="">
            <span class="cnt">${n}</span>${run.levels[t] ? `<span class="lv">Lv${run.levels[t]}</span>` : ''}</div>`)
          .join('')}</div>
        <h3>チャーム(${run.charms.length}/${MAX_CHARMS})— タップで半額売却</h3>
        <div class="owned-charms">${run.charms.map((c) => `<div class="charm-chip" data-c="${c}">${charmImg(c)} ${CHARMS[c].name}</div>`).join('') || '<span style="color:var(--dim);font-size:12px">なし</span>'}</div>
        <button class="btn sub small" id="s-menu" style="margin-top:14px">中断してタイトルへ</button>
      </div>`);
    s.querySelectorAll<HTMLElement>('.cards .card').forEach((el) =>
      el.addEventListener('click', () => {
        const i = Number(el.dataset.i);
        const it = g.shop[i];
        if (it.kind === 'charm' && run.charms.length >= MAX_CHARMS) {
          this.toast('チャームは5つまで。売却して枠を空けてください');
          this.audio.synth('deny');
          return;
        }
        if (g.buy(i)) {
          this.audio.synth('buy');
          this.audio.play('jal_1_Coins', 0.6);
          saveRun(g.serialize());
          this.showShop();
        } else {
          this.audio.synth('deny');
          this.toast('チップが足りません');
        }
      }),
    );
    s.querySelector('#s-reroll')!.addEventListener('click', () => {
      if (g.reroll()) {
        this.audio.play('rand', 0.4, 1.6);
        saveRun(g.serialize());
        this.showShop();
      } else {
        this.audio.synth('deny');
        this.toast('チップが足りません');
      }
    });
    s.querySelectorAll<HTMLElement>('.bag-item').forEach((el) =>
      el.addEventListener('click', async () => {
        const t = el.dataset.t as CoinId;
        if (run.bag.length <= 6) return this.toast('袋は最低6枚必要です');
        if (!(await this.ask(`${COINS[t].name}を1枚、袋から削除しますか?(${run.removeCost}チップ)`, '削除する'))) return;
        if (g.removeFromBag(t)) {
          this.audio.play('blip', 0.6);
          saveRun(g.serialize());
          this.showShop();
        } else {
          this.audio.synth('deny');
          this.toast('チップが足りません');
        }
      }),
    );
    s.querySelectorAll<HTMLElement>('.charm-chip').forEach((el) =>
      el.addEventListener('click', async () => {
        const c = el.dataset.c as CharmId;
        if (!(await this.ask(`${CHARMS[c].name}を${Math.floor(CHARMS[c].price / 2)}チップで売却しますか?`, '売却する'))) return;
        g.sellCharm(c);
        saveRun(g.serialize());
        this.showShop();
      }),
    );
    s.querySelector('#s-next')!.addEventListener('click', () => {
      this.audio.play('powerup2', 0.7);
      this.beginStage();
    });
    s.querySelector('#s-menu')!.addEventListener('click', () => {
      saveRun(g.serialize());
      this.showTitle();
    });
  }

  private showGameOver() {
    const g = this.game;
    const st = g.run.stats;
    this.showHud(false);
    const before = unlockedKeys({ ...this.meta, maxStage: this.prevMax ?? this.meta.maxStage });
    const now = unlockedKeys(this.meta);
    const newly = [...now].filter((k) => !before.has(k));
    const s = this.screen(`
      <div class="panel">
        <h1 class="ribbon r" style="color:#fff">GAME OVER</h1>
        <div class="stat-line"><span>到達ステージ</span><b>${g.run.stage}</b></div>
        <div class="stat-line"><span>ノルマ</span><b>${fmt(g.stage.score)} / ${fmt(g.stage.quota)}</b></div>
        <div class="stat-line"><span>総得点</span><b>${fmt(st.totalPts)}</b></div>
        <div class="stat-line"><span>払い出し枚数</span><b>${st.coinsScored}</b></div>
        <div class="stat-line"><span>最大コンボ</span><b>${st.bestCombo}</b></div>
        <div class="stat-line"><span>ジャックポット</span><b>${st.jackpots}</b></div>
        ${newly.length ? `<h3>NEW UNLOCK!</h3><div>${unlockText(newly)}</div>` : ''}
        <button class="btn" id="g-retry">もう一度</button>
        <button class="btn sub" id="g-title">タイトルへ</button>
      </div>`);
    s.querySelector('#g-retry')!.addEventListener('click', () => void this.startRun());
    s.querySelector('#g-title')!.addEventListener('click', () => this.showTitle());
  }

  private prevMax: number | null = null;

  private showVictory() {
    const g = this.game;
    this.showHud(false);
    this.meta.wins++;
    this.meta.maxAscCleared = Math.max(this.meta.maxAscCleared, g.run.ascension);
    saveMeta(this.meta);
    this.audio.synth('bigwin');
    this.audio.play('pour_04', 1);
    const st = g.run.stats;
    const s = this.screen(`
      <div class="panel">
        <h1 class="ribbon y b-rainbow">ALL CLEAR!!</h1>
        <div style="text-align:center;margin-bottom:8px">全${TOTAL_STAGES}ステージ制覇${g.run.ascension ? `(A${g.run.ascension})` : ''}</div>
        <div class="stat-line"><span>総得点</span><b>${fmt(st.totalPts)}</b></div>
        <div class="stat-line"><span>最大コンボ</span><b>${st.bestCombo}</b></div>
        <div class="stat-line"><span>ジャックポット</span><b>${st.jackpots}</b></div>
        <h3>アンロック</h3>
        <div style="font-size:13px">ガラスコイン・ジャイアントコイン・新チャーム / ${g.run.ascension < 5 ? `ASCENSION ${g.run.ascension + 1} 解放` : '最高難度クリア!'}</div>
        <button class="btn" id="v-endless">エンドレスで続ける</button>
        <button class="btn sub" id="v-title">タイトルへ</button>
      </div>`);
    clearRun();
    s.querySelector('#v-endless')!.addEventListener('click', () => {
      g.endless = true;
      g.enterShop();
      saveRun(g.serialize());
      this.showShop();
    });
    s.querySelector('#v-title')!.addEventListener('click', () => this.showTitle());
  }

  private showPause() {
    if (this.game.phase !== 'play' && this.game.phase !== 'settle') return;
    this.paused = true;
    this.holding = false;
    const s = this.screen(`
      <div class="panel">
        <h2 class="ribbon">ポーズ</h2>
        <button class="btn" id="p-res">再開</button>
        <button class="btn sub" id="p-set">設定</button>
        <button class="btn sub" id="p-quit">タイトルへ(このステージは破棄)</button>
        <div style="font-size:11px;color:var(--dim);text-align:center">中断データは直前のショップから再開できます</div>
      </div>`);
    s.querySelector('#p-res')!.addEventListener('click', () => {
      this.paused = false;
      this.hideScreen();
    });
    s.querySelector('#p-set')!.addEventListener('click', () => this.showSettings(() => { this.paused = true; this.showPauseAgain(); }));
    s.querySelector('#p-quit')!.addEventListener('click', () => {
      this.paused = false;
      this.game.phase = 'idle';
      this.showTitle();
    });
  }

  private showPauseAgain() {
    this.paused = false;
    this.showPause();
  }

  private showSettings(back: () => void) {
    const st = this.meta.settings;
    const s = this.screen(`
      <div class="panel">
        <h2 class="ribbon">設定</h2>
        <label class="set">効果音 <input type="range" id="v-sfx" min="0" max="1" step="0.05" value="${st.sfx}"></label>
        <label class="set">BGM <input type="range" id="v-bgm" min="0" max="1" step="0.05" value="${st.bgm}"></label>
        <label class="set">画質
          <select id="v-q">
            <option value="high" ${st.quality === 'high' ? 'selected' : ''}>高(発光・高解像度)</option>
            <option value="mid" ${st.quality === 'mid' ? 'selected' : ''}>中(推奨:スマホ)</option>
            <option value="low" ${st.quality === 'low' ? 'selected' : ''}>低(軽量)</option>
          </select></label>
        <label class="set">振動(対応端末) <input type="checkbox" id="v-hap" ${st.haptics ? 'checked' : ''}></label>
        <div style="font-size:11px;color:var(--dim)">画質の変更は再読み込み後に反映されます</div>
        <button class="btn" id="v-back">戻る</button>
        <button class="btn sub small" id="v-reset">記録をリセット</button>
      </div>`);
    const apply = () => {
      st.sfx = Number((s.querySelector('#v-sfx') as HTMLInputElement).value);
      st.bgm = Number((s.querySelector('#v-bgm') as HTMLInputElement).value);
      st.haptics = (s.querySelector('#v-hap') as HTMLInputElement).checked;
      const q = (s.querySelector('#v-q') as HTMLSelectElement).value as typeof st.quality;
      const changed = q !== st.quality;
      st.quality = q;
      this.audio.setVolumes(st.sfx, st.bgm);
      saveMeta(this.meta);
      return changed;
    };
    s.querySelectorAll('input,select').forEach((el) => el.addEventListener('change', () => apply()));
    s.querySelector('#v-back')!.addEventListener('click', async () => {
      if (apply() && (await this.ask('画質を反映するため再読み込みしますか?', '再読み込み'))) location.reload();
      else back();
    });
    s.querySelector('#v-reset')!.addEventListener('click', async () => {
      if (!(await this.ask('記録・アンロックをすべて消去しますか?', '消去する'))) return;
      localStorage.clear();
      location.reload();
    });
  }

  private showCollection() {
    const keys = unlockedKeys(this.meta);
    const unlockLabel = (k?: string) =>
      k === 'stage4' ? 'STAGE 4 到達で解放' : k === 'stage7' ? 'STAGE 7 到達で解放' : k === 'win' ? '全ステージクリアで解放' : '';
    const s = this.screen(`
      <div class="panel">
        <h2 class="ribbon">図鑑</h2>
        <h3>コイン</h3>
        <div class="coll">${COIN_IDS.map((id) => {
          const d = COINS[id];
          const ok = !d.unlock || keys.has(d.unlock);
          return `<div class="card r${Math.min(2, d.rarity)}"><div class="top"><div class="ico ${ok ? '' : 'locked'}"><img src="${this.view.thumbs.get(id)}" alt=""></div>
            <div class="name">${ok ? d.name : '???'}</div></div><div class="desc">${ok ? d.desc : unlockLabel(d.unlock)}</div></div>`;
        }).join('')}</div>
        <h3>チャーム</h3>
        <div class="coll">${CHARM_IDS.map((id) => {
          const d = CHARMS[id];
          const ok = !d.unlock || keys.has(d.unlock);
          return `<div class="card r${d.rarity}"><div class="top"><div class="ico ${ok ? '' : 'locked'}">${charmImg(id)}</div>
            <div class="name">${ok ? d.name : '???'}</div></div><div class="desc">${ok ? d.desc : unlockLabel(d.unlock)}</div></div>`;
        }).join('')}</div>
        <h3>ボス</h3>
        ${Object.values(BOSSES).map((b) => `<div class="stat-line"><span>${b.name}</span><span style="font-size:12px;color:var(--dim)">${b.desc}</span></div>`).join('')}
        <button class="btn" id="c-back">戻る</button>
      </div>`);
    s.querySelector('#c-back')!.addEventListener('click', () => this.showTitle());
  }

  private showCredits() {
    const s = this.screen(`<div class="panel"><h2 class="ribbon">クレジット</h2><div class="credits">${CREDITS_HTML}</div><button class="btn" id="cr-back">戻る</button></div>`);
    s.querySelector('#cr-back')!.addEventListener('click', () => this.showTitle());
  }
}

function unlockText(keys: string[]) {
  const m: Record<string, string> = {
    stage4: '雪だるまコイン・連鎖コイン・新チャーム',
    stage7: 'プリズム・王冠・複製コイン・新チャーム',
    win: 'ガラス・ジャイアントコイン・新チャーム',
  };
  return keys.map((k) => m[k] ?? k).join(' / ');
}

function fmt(n: number) {
  const a = Math.abs(n);
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 1 : 2) + 'M';
  if (a >= 1e4) return (n / 1e3).toFixed(1) + 'K';
  return String(Math.round(n));
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

const app = new App();
app.init().catch((e) => {
  console.error(e);
  $('load-text').textContent = `起動に失敗しました: ${e?.message ?? e}`;
});
(window as unknown as { app: App }).app = app;

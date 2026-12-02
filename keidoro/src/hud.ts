// 画面の表示(タイトル・残り時間・人数・メッセージ・結果)
// ※UI素材が決まるまでの仮デザイン。文字は異世ゴ(置いてあれば)を使う
import type { Team } from './actor';

export interface HudState {
  timeLeft: number;
  free: number;
  jailed: number;
  total: number;
  stamina: number; // 0〜1
  role: Team;
  playerState: 'free' | 'caught' | 'jailed';
}

export class Hud {
  readonly el: HTMLElement;
  private timer: HTMLElement;
  private counts: HTMLElement;
  private stamina: HTMLElement;
  private role: HTMLElement;
  private toast: HTMLElement;
  private toastTimer = 0;
  private hint: HTMLElement;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'hud';
    this.el.innerHTML = `
      <div class="hud-top">
        <div class="hud-role"></div>
        <div class="hud-timer">3:00</div>
        <div class="hud-counts"></div>
      </div>
      <div class="hud-toast"></div>
      <div class="hud-hint"></div>
      <div class="hud-stamina"><div class="bar"></div></div>`;
    parent.appendChild(this.el);
    this.timer = this.el.querySelector('.hud-timer')!;
    this.counts = this.el.querySelector('.hud-counts')!;
    this.stamina = this.el.querySelector('.hud-stamina .bar')!;
    this.role = this.el.querySelector('.hud-role')!;
    this.toast = this.el.querySelector('.hud-toast')!;
    this.hint = this.el.querySelector('.hud-hint')!;
  }

  show(on: boolean) {
    this.el.hidden = !on;
  }

  update(s: HudState, dt: number) {
    const t = Math.max(0, Math.ceil(s.timeLeft));
    this.timer.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    this.timer.classList.toggle('late', s.timeLeft < 30);
    this.counts.innerHTML = `<span class="free">逃走中 ${s.free}</span><span class="jailed">牢屋 ${s.jailed}</span>`;
    this.role.textContent = s.role === 'police' ? '警察' : '泥棒';
    this.role.dataset.team = s.role;
    this.stamina.style.transform = `scaleX(${s.stamina.toFixed(3)})`;
    this.hint.textContent =
      s.role === 'police'
        ? '泥棒にタッチして捕まえよう'
        : s.playerState === 'jailed'
          ? '牢屋で仲間の助けを待とう'
          : '牢屋にタッチすると仲間を助けられる';
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toast.classList.remove('on');
    }
  }

  say(text: string, kind: 'police' | 'thief' | 'info' = 'info', seconds = 1.6) {
    this.toast.textContent = text;
    this.toast.dataset.kind = kind;
    this.toast.classList.remove('on');
    void this.toast.offsetWidth;
    this.toast.classList.add('on');
    this.toastTimer = seconds;
  }
}

export function titleScreen(parent: HTMLElement, devNotes: string[]): Promise<Team> {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'screen title';
    el.innerHTML = `
      <div class="title-box">
        <p class="eyebrow">KOWLOON KEIDORO</p>
        <h1>九龍<span class="k">ケイ</span><span class="d">ドロ</span></h1>
        <p class="lead">夜の九龍城で、警察と泥棒に分かれて追いかけっこ。</p>
        <div class="roles">
          <button type="button" data-team="thief"><b>泥棒で遊ぶ</b><small>捕まらずに逃げ切る。牢屋にタッチで仲間を救出</small></button>
          <button type="button" data-team="police"><b>警察で遊ぶ</b><small>制限時間内に泥棒を全員つかまえる</small></button>
        </div>
        <p class="keys">移動 WASD ／ ダッシュ Shift ／ 視点 マウス ・ スマホは左で移動、右で視点</p>
        ${devNotes.length ? `<ul class="dev">${devNotes.map((n) => `<li>${n}</li>`).join('')}</ul>` : ''}
      </div>`;
    parent.appendChild(el);
    el.querySelectorAll<HTMLButtonElement>('button[data-team]').forEach((b) =>
      b.addEventListener('click', () => {
        el.remove();
        resolve(b.dataset.team as Team);
      }),
    );
  });
}

export function resultScreen(parent: HTMLElement, win: boolean, detail: string): Promise<'again' | 'title'> {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = `screen result ${win ? 'win' : 'lose'}`;
    el.innerHTML = `
      <div class="title-box">
        <h1>${win ? '勝利！' : '敗北…'}</h1>
        <p class="lead">${detail}</p>
        <div class="roles">
          <button type="button" data-a="again"><b>もう一度</b></button>
          <button type="button" data-a="title"><b>タイトルへ</b></button>
        </div>
      </div>`;
    parent.appendChild(el);
    el.querySelectorAll<HTMLButtonElement>('button').forEach((b) =>
      b.addEventListener('click', () => {
        el.remove();
        resolve(b.dataset.a as 'again' | 'title');
      }),
    );
  });
}

export function loadingScreen(parent: HTMLElement) {
  const el = document.createElement('div');
  el.className = 'screen loading';
  el.innerHTML = `<div class="title-box"><p class="eyebrow">LOADING</p><p class="lead msg">準備中…</p><div class="progress"><div class="bar"></div></div></div>`;
  parent.appendChild(el);
  const msg = el.querySelector<HTMLElement>('.msg')!;
  const bar = el.querySelector<HTMLElement>('.bar')!;
  return {
    set(text: string, ratio: number) {
      msg.textContent = text;
      bar.style.transform = `scaleX(${Math.max(0, Math.min(1, ratio))})`;
    },
    error(text: string) {
      msg.textContent = text;
      el.classList.add('error');
    },
    remove: () => el.remove(),
  };
}

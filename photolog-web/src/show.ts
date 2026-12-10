import { deletePhoto, listOn, thumbOf, type Photo } from './db';
import { formatDateKey, hhmm } from './date';
import { thumbFromBlob } from './image';
import { $, confirmDialog } from './ui';

/** 1カットの表示時間。短いカットが次々に流れる「ログ」にする */
export const CUT_MS = 1500;
const HOLD_MS = 350; // これ以上押し続けたら一時停止(離すと再開)

/**
 * その日のログ: 写真を撮影順に全画面で送る。
 * 左1/3タップ=前、右2/3タップ=次、長押し=一時停止、下のフィルムで好きなカットへ。最後は THE END。
 */
export class Slideshow {
  private photos: Photo[] = [];
  private urls: string[] = [];
  private thumbUrls: string[] = [];
  private dateKey = '';
  private i = 0;
  private elapsed = 0;
  private last = 0;
  private raf = 0;
  private paused = false; // スペースキー・削除シート中
  private holding = false; // 長押し中
  private longPressed = false;
  private holdTimer = 0;
  private ended = false;
  private gen = 0;
  private flip = false;

  constructor() {
    $('prev').addEventListener('click', () => this.go(this.i - 1));
    const next = $('next');
    next.addEventListener('click', () => {
      if (this.longPressed) return void (this.longPressed = false);
      this.go(this.i + 1);
    });
    next.addEventListener('pointerdown', () => {
      clearTimeout(this.holdTimer);
      this.holdTimer = window.setTimeout(() => { this.longPressed = true; this.holding = true; this.syncPaused(); }, HOLD_MS);
    });
    const release = () => {
      clearTimeout(this.holdTimer);
      if (this.holding) { this.holding = false; this.syncPaused(); }
    };
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) next.addEventListener(ev, release);
    next.addEventListener('contextmenu', (e) => e.preventDefault());
    $('del').addEventListener('click', () => void this.deleteCurrent());
    $('replay').addEventListener('click', () => this.go(0));
    document.addEventListener('keydown', (e) => {
      if ($('show').hidden || !$('confirm').hidden) return;
      if (e.key === 'ArrowLeft') this.go(this.i - 1);
      if (e.key === 'ArrowRight') this.go(this.i + 1);
      if (e.key === ' ') { e.preventDefault(); this.paused = !this.paused; this.syncPaused(); }
    });
  }

  async open(dateKey: string): Promise<void> {
    this.close();
    const gen = this.gen;
    this.dateKey = dateKey;
    const photos = await listOn(dateKey);
    if (gen !== this.gen) return;
    this.photos = photos;
    this.urls = photos.map((p) => URL.createObjectURL(p.blob));
    $('showTitle').textContent = formatDateKey(dateKey);
    this.paused = this.holding = false;
    this.renderShell();
    this.go(0);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    void this.loadThumbs(gen);
  }

  close(): void {
    this.gen++;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.holdTimer);
    for (const u of [...this.urls, ...this.thumbUrls]) URL.revokeObjectURL(u);
    this.urls = [];
    this.thumbUrls = [];
    this.photos = [];
    $('showImg').removeAttribute('src');
    $('show').classList.remove('paused');
  }

  /** 枚数が変わったとき(開いた・削除した)に作り直す部分 */
  private renderShell(): void {
    const n = this.photos.length;
    $('showEmpty').hidden = n > 0;
    for (const id of ['showImg', 'del', 'strip', 'segs']) $(id).hidden = n === 0;
    $('showTime').textContent = '';
    $('showPos').textContent = '';
    $('showEnd').hidden = true;
    $('segs').replaceChildren(...this.photos.map(() => {
      const s = document.createElement('span');
      s.append(document.createElement('i'));
      return s;
    }));
    $('strip').replaceChildren(...this.photos.map((p, k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', `${hhmm(p.takenAt)} のカットへ`);
      const t = document.createElement('span');
      t.className = 'mono';
      t.textContent = hhmm(p.takenAt);
      b.append(t);
      if (this.thumbUrls[k]) b.style.backgroundImage = `url("${this.thumbUrls[k]}")`;
      b.addEventListener('click', () => this.go(k));
      return b;
    }));
    $('endTitle').textContent = formatDateKey(this.dateKey);
    $('endSum').textContent = n ? `${n} カット ・ ${hhmm(this.photos[0].takenAt)} – ${hhmm(this.photos[n - 1].takenAt)}` : '';
  }

  private async loadThumbs(gen: number): Promise<void> {
    for (let k = 0; k < this.photos.length; k++) {
      const blob = await thumbOf(this.photos[k].id, async (b) => (await thumbFromBlob(b)).thumb).catch(() => null);
      if (gen !== this.gen) return;
      if (!blob) continue;
      const url = URL.createObjectURL(blob);
      this.thumbUrls[k] = url;
      const btn = $('strip').children[k] as HTMLElement | undefined;
      if (btn) btn.style.backgroundImage = `url("${url}")`;
    }
  }

  private go(n: number): void {
    const len = this.photos.length;
    if (!len) return;
    if (n >= len) return this.end();
    this.i = Math.max(0, n);
    this.ended = false;
    this.elapsed = 0;
    $('showEnd').hidden = true;
    const p = this.photos[this.i];
    const img = $<HTMLImageElement>('showImg');
    img.src = this.urls[this.i];
    img.alt = `${hhmm(p.takenAt)} の写真`;
    // ゆっくり寄るアニメーションを、カットごとに向きを変えてやり直す
    this.flip = !this.flip;
    img.style.setProperty('--kb', `${CUT_MS + 300}ms`);
    img.classList.remove('kb-a', 'kb-b');
    void img.offsetWidth;
    img.classList.add(this.flip ? 'kb-a' : 'kb-b');
    $('showTime').textContent = hhmm(p.takenAt);
    $('showPos').textContent = `CUT ${this.i + 1} / ${len}`;
    const strip = $('strip');
    [...strip.children].forEach((b, k) => b.classList.toggle('cur', k === this.i));
    (strip.children[this.i] as HTMLElement | undefined)?.scrollIntoView?.({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    this.paintSegs();
  }

  private end(): void {
    this.ended = true;
    this.elapsed = CUT_MS;
    this.paintSegs();
    $('showEnd').hidden = false;
    $<HTMLButtonElement>('endClose').focus();
  }

  private paintSegs(): void {
    const segs = $('segs').children;
    for (let k = 0; k < segs.length; k++) {
      const w = k < this.i ? 1 : k > this.i ? 0 : Math.min(1, this.elapsed / CUT_MS);
      (segs[k].firstElementChild as HTMLElement).style.width = `${w * 100}%`;
    }
  }

  private syncPaused(): void {
    const stopped = this.paused || this.holding;
    $('show').classList.toggle('paused', stopped);
    $('paused').hidden = !stopped || this.ended;
  }

  private frame = (t: number): void => {
    const dt = Math.min(100, t - this.last);
    this.last = t;
    if (!this.paused && !this.holding && !this.ended && this.photos.length) {
      this.elapsed += dt;
      if (this.elapsed >= CUT_MS) this.go(this.i + 1);
      else this.paintSegs();
    }
    this.raf = requestAnimationFrame(this.frame);
  };

  private async deleteCurrent(): Promise<void> {
    const p = this.photos[this.i];
    if (!p) return;
    this.paused = true;
    this.syncPaused();
    $('paused').hidden = true;
    const ok = await confirmDialog('このカットを削除しますか？元に戻せません。');
    this.paused = false;
    this.syncPaused();
    if (!ok) return;
    await deletePhoto(p.id);
    URL.revokeObjectURL(this.urls[this.i]);
    if (this.thumbUrls[this.i]) URL.revokeObjectURL(this.thumbUrls[this.i]);
    this.photos.splice(this.i, 1);
    this.urls.splice(this.i, 1);
    this.thumbUrls.splice(this.i, 1);
    this.renderShell();
    if (this.photos.length) this.go(Math.min(this.i, this.photos.length - 1));
    else $('showImg').removeAttribute('src');
  }
}

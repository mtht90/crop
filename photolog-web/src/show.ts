import { deletePhoto, listOn, type Photo } from './db';
import { formatDateKey } from './date';
import { confirmDialog } from './ui';

const INTERVAL_MS = 3000;

/** その日の写真を撮影順に全画面で送るスライドショー */
export class Slideshow {
  private photos: Photo[] = [];
  private urls: string[] = [];
  private i = 0;
  private timer = 0;
  private paused = false;
  private el = {
    img: q<HTMLImageElement>('#showImg'),
    title: q('#showTitle'),
    pos: q('#showPos'),
    empty: q('#showEmpty'),
    bar: q('#bar'),
  };

  constructor() {
    q('#prev').addEventListener('click', () => this.go(this.i - 1));
    q('#next').addEventListener('click', () => this.go(this.i + 1));
    q('#pause').addEventListener('click', () => this.togglePause());
    q('#del').addEventListener('click', () => void this.deleteCurrent());
    document.addEventListener('keydown', (e) => {
      if (q('#show').hidden || !q('#confirm').hidden) return;
      if (e.key === 'ArrowLeft') this.go(this.i - 1);
      if (e.key === 'ArrowRight') this.go(this.i + 1);
      if (e.key === ' ') this.togglePause();
    });
  }

  async open(dateKey: string): Promise<void> {
    this.close();
    this.photos = await listOn(dateKey);
    this.urls = this.photos.map((p) => URL.createObjectURL(p.blob));
    this.el.title.textContent = formatDateKey(dateKey);
    this.paused = false;
    this.showOrEmpty();
    this.go(0);
  }

  private showOrEmpty(): void {
    const has = this.photos.length > 0;
    this.el.empty.hidden = has;
    this.el.img.hidden = !has;
    q('#del').hidden = !has;
    if (!has) {
      this.el.img.removeAttribute('src');
      this.el.pos.textContent = '0 枚';
    }
  }

  private async deleteCurrent(): Promise<void> {
    const p = this.photos[this.i];
    if (!p) return;
    clearTimeout(this.timer);
    const ok = await confirmDialog('この写真を削除しますか？元に戻せません。');
    if (!ok) return this.restartTimer();
    await deletePhoto(p.id);
    URL.revokeObjectURL(this.urls[this.i]);
    this.photos.splice(this.i, 1);
    this.urls.splice(this.i, 1);
    this.showOrEmpty();
    if (this.photos.length) this.go(Math.min(this.i, this.photos.length - 1));
  }

  close(): void {
    clearTimeout(this.timer);
    this.urls.forEach((u) => URL.revokeObjectURL(u));
    this.urls = [];
    this.photos = [];
    this.el.img.removeAttribute('src');
  }

  private go(n: number): void {
    const len = this.photos.length;
    if (!len) return;
    this.i = (n + len) % len;
    this.el.pos.textContent = `${this.i + 1} / ${len}`;
    this.el.img.src = this.urls[this.i];
    this.restartTimer();
  }

  private togglePause(): void {
    this.paused = !this.paused;
    this.restartTimer();
  }

  private restartTimer(): void {
    clearTimeout(this.timer);
    const bar = this.el.bar;
    bar.style.transition = 'none';
    bar.style.width = '0%';
    if (this.paused || this.photos.length < 2) return;
    void bar.offsetWidth; // アニメーションをやり直す
    bar.style.transition = `width ${INTERVAL_MS}ms linear`;
    bar.style.width = '100%';
    this.timer = window.setTimeout(() => this.go(this.i + 1), INTERVAL_MS);
  }
}

function q<T extends HTMLElement = HTMLElement>(sel: string): T {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`missing ${sel}`);
  return el;
}

import { getPhoto, getThumb, putThumb, summarize } from './db';
import { toDateKey } from './date';
import { thumbFromBlob } from './image';

/** 月カレンダー。撮影した日にサムネイルと枚数、タップでその日のスライドショー */
export class CalendarView {
  private y = 0;
  private m = 0; // 0-11
  private urls: string[] = [];
  private gen = 0;

  constructor(private go: (hash: string) => void) {
    $('calPrev').addEventListener('click', () => this.go(`calendar-${ym(this.y, this.m - 1)}`));
    $('calNext').addEventListener('click', () => this.go(`calendar-${ym(this.y, this.m + 1)}`));
  }

  async open(month?: string): Promise<void> {
    const now = new Date();
    const [y, m] = month ? month.split('-').map(Number) : [now.getFullYear(), now.getMonth() + 1];
    this.y = y;
    this.m = m - 1;
    await this.render();
  }

  close(): void {
    this.gen++;
    this.urls.forEach((u) => URL.revokeObjectURL(u));
    this.urls = [];
  }

  private async render(): Promise<void> {
    this.close();
    const gen = this.gen;
    const first = new Date(this.y, this.m, 1);
    const days = new Date(this.y, this.m + 1, 0).getDate();
    const from = toDateKey(first);
    const to = toDateKey(new Date(this.y, this.m, days));
    $('calTitle').textContent = `${this.y}年${this.m + 1}月`;
    const now = new Date();
    ($('calNext') as HTMLButtonElement).disabled = this.y > now.getFullYear() || (this.y === now.getFullYear() && this.m >= now.getMonth());

    const sum = await summarize(from, to);
    if (gen !== this.gen) return;
    let total = 0;
    for (const s of sum.values()) total += s.count;
    $('calSum').textContent = total ? `${sum.size}日 ・ ${total}枚` : 'この月の写真はありません';

    const today = toDateKey();
    const grid = $('calGrid');
    grid.replaceChildren();
    for (let i = 0; i < first.getDay(); i++) grid.append(document.createElement('span'));
    const pending: [HTMLElement, number][] = [];
    for (let d = 1; d <= days; d++) {
      const key = toDateKey(new Date(this.y, this.m, d));
      const s = sum.get(key);
      const cell = document.createElement(s ? 'a' : 'span');
      cell.className = 'day' + (key === today ? ' today' : '') + (s ? ' has' : '');
      const n = document.createElement('b');
      n.textContent = String(d);
      cell.append(n);
      if (s) {
        (cell as HTMLAnchorElement).href = `#day-${key}`;
        cell.setAttribute('aria-label', `${this.m + 1}月${d}日 ${s.count}枚`);
        const c = document.createElement('i');
        c.textContent = String(s.count);
        cell.append(c);
        pending.push([cell, s.firstId]);
      }
      grid.append(cell);
    }
    // サムネイルは後から順に(無ければ元の写真から作って保存しておく)
    for (const [cell, id] of pending) {
      let blob = await getThumb(id);
      if (!blob) {
        const p = await getPhoto(id);
        if (!p) continue;
        blob = (await thumbFromBlob(p.blob)).thumb;
        await putThumb(id, blob);
      }
      if (gen !== this.gen) return;
      const url = URL.createObjectURL(blob);
      this.urls.push(url);
      cell.style.backgroundImage = `url("${url}")`;
    }
  }
}

function ym(y: number, m: number): string {
  const d = new Date(y, m, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function $(id: string): HTMLElement {
  return document.getElementById(id)!;
}

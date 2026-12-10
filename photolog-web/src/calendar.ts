import { shotsOn, summarize, thumbOf } from './db';
import { hhmm, toDateKey, WEEKDAYS } from './date';
import { thumbFromBlob } from './image';
import { $ } from './ui';

const THUMBS_PER_DAY = 4;

/**
 * これまでのログ(月ごと)。
 * 上: 月の日数ぶんのマス(撮った日が黄緑、3カット以上は濃く)
 * 下: 撮った日だけを新しい順にカードで。先頭4カットと時刻。タップでその日のログを再生
 */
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
    const days = new Date(this.y, this.m + 1, 0).getDate();
    const from = toDateKey(new Date(this.y, this.m, 1));
    const to = toDateKey(new Date(this.y, this.m, days));
    const now = new Date();
    const today = toDateKey(now);
    $('calTitle').textContent = `${this.y}年${this.m + 1}月`;
    $<HTMLButtonElement>('calNext').disabled = this.y > now.getFullYear() || (this.y === now.getFullYear() && this.m >= now.getMonth());

    const sum = await summarize(from, to);
    if (gen !== this.gen) return;
    let total = 0;
    for (const s of sum.values()) total += s.count;
    $('calSum').textContent = total ? `${sum.size}日 ・ ${total}カット` : '';

    $('monthDots').replaceChildren(...Array.from({ length: days }, (_, k) => {
      const key = toDateKey(new Date(this.y, this.m, k + 1));
      const n = sum.get(key)?.count ?? 0;
      const s = document.createElement('span');
      s.className = [n >= 3 ? 'lots' : n ? 'some' : key > today ? 'future' : '', key === today ? 'today' : ''].filter(Boolean).join(' ');
      return s;
    }));

    const keys = [...sum.keys()].sort().reverse();
    $('feedNote').textContent = keys.length ? '撮った日だけが並びます。タップで再生。' : 'この月のカットはまだありません。';
    const feed = $('feed');
    feed.replaceChildren();
    const pending: [HTMLElement, number][] = [];
    for (const key of keys) {
      const shots = await shotsOn(key);
      if (gen !== this.gen) return;
      if (!shots.length) continue;
      const [y, mo, d] = key.split('-').map(Number);
      const card = document.createElement('a');
      card.className = 'day-card' + (key === today ? ' today' : '');
      card.href = `#day-${key}`;
      card.setAttribute('aria-label', `${mo}月${d}日 ${shots.length}カットを再生`);
      const head = el('span', 'day-head');
      const big = el('b', '', `${mo}/${d}`);
      const sub = el('small');
      sub.append(`${key === today ? '今日・' : ''}${WEEKDAYS[new Date(y, mo - 1, d).getDay()]}曜日`, document.createElement('br'),
        el('span', 'mono', `${hhmm(shots[0].takenAt)} – ${hhmm(shots[shots.length - 1].takenAt)}`));
      const play = el('span', 'play');
      play.append(el('i', 'tri'));
      head.append(big, sub, el('span', 'grow'), el('span', 'count', `${shots.length} カット`), play);
      const thumbs = el('span', 'day-thumbs');
      shots.slice(0, THUMBS_PER_DAY).forEach((s, k) => {
        const t = el('span');
        t.append(el('i', 'mono', hhmm(s.takenAt)));
        if (k === THUMBS_PER_DAY - 1 && shots.length > THUMBS_PER_DAY) t.append(el('em', '', `+${shots.length - THUMBS_PER_DAY + 1}`));
        thumbs.append(t);
        pending.push([t, s.id]);
      });
      card.append(head, thumbs);
      feed.append(card);
    }
    // サムネイルは後から順に(無ければ元の写真から作って保存しておく)
    for (const [cell, id] of pending) {
      const blob = await thumbOf(id, async (b) => (await thumbFromBlob(b)).thumb).catch(() => null);
      if (gen !== this.gen) return;
      if (!blob) continue;
      const url = URL.createObjectURL(blob);
      this.urls.push(url);
      cell.style.backgroundImage = `url("${url}")`;
    }
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function ym(y: number, m: number): string {
  const d = new Date(y, m, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

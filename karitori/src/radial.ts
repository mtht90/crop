/** ラジアルメニュー。キーを押しているあいだ開き、マウスを倒した向きの物を選ぶ */
export type Slice = { name: string; /** 実物の絵 */ pic: string; num?: string; off?: boolean };

export class Radial {
  readonly el = document.createElement('div'); on = false; pick = -1; private list: Slice[] = []; private x = 0; private y = 0; private turn = 0;
  constructor() { this.el.id = 'wheel'; this.el.hidden = true; }
  open(list: Slice[], now: number) {
    this.on = true; this.list = list; this.x = this.y = 0; const n = list.length, r = n > 6 ? 222 : 212; this.turn = (now * 360) / n;
    this.el.innerHTML = `<div class="ring"><u></u><s></s>${list.map((q, i) => { const a = (i * Math.PI * 2) / n; return `<div class="it${q.off ? ' off' : ''}" style="--x:${(Math.sin(a) * r).toFixed(1)}px;--y:${(-Math.cos(a) * r).toFixed(1)}px"><div><img src="${q.pic}" alt=""><b>${q.off ? '' : q.name}${q.num !== undefined ? `<i>${q.num}</i>` : ''}</b></div></div>`; }).join('')}</div>`;
    this.el.hidden = false; this.set(now);
  }
  /** マウスの動きをためて、向きで選ぶ。動いていなければ、いまの物のまま */
  move(dx: number, dy: number) {
    if (!this.on) return false; this.x += dx; this.y += dy; const l = Math.hypot(this.x, this.y); if (l > 90) { this.x *= 90 / l; this.y *= 90 / l; } if (l < 26) return false;
    const n = this.list.length, i = Math.round((Math.atan2(this.x, -this.y) / (Math.PI * 2)) * n + n) % n; return i !== this.pick && this.set(i);
  }
  private set(i: number) {
    this.pick = i; this.el.querySelectorAll('.it').forEach((e, k) => e.classList.toggle('on', k === i && !this.list[k].off));
    // 針は、近いほうへまわる
    const to = (i * 360) / this.list.length; this.turn += ((((to - this.turn) % 360) + 540) % 360) - 180; this.el.querySelector<HTMLElement>('s')!.style.transform = `rotate(${this.turn}deg)`; return true;
  }
  /** 閉じて、選んだ番号を返す。持っていない物なら -1 */
  close() { if (!this.on) return -1; this.on = false; this.el.hidden = true; return this.pick < 0 || this.list[this.pick].off ? -1 : this.pick; }
}

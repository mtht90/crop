/** ラジアルメニュー。キーを押しているあいだ開き、マウスを倒した向きの物を選ぶ */
export type Slice = { name: string; pic: string; num?: string; off?: boolean };
const R0 = 104, R1 = 250, GAP = 5;
const at = (r: number, a: number) => `${(Math.sin(a) * r).toFixed(1)} ${(-Math.cos(a) * r).toFixed(1)}`;

export class Radial {
  readonly el = document.createElement('div'); on = false; pick = -1; private list: Slice[] = []; private x = 0; private y = 0;
  constructor() { this.el.id = 'wheel'; this.el.hidden = true; }
  open(list: Slice[], now: number) {
    this.on = true; this.list = list; this.x = this.y = 0; const n = list.length, w = (Math.PI * 2) / n;
    this.el.innerHTML = `<div class="ring"><svg viewBox="-270 -270 540 540"><circle r="262" class="rim"/>${list.map((q, i) => { const a = (i - 0.5) * w, b = (i + 0.5) * w, o = GAP / 2 / R1, k = GAP / 2 / R0; return `<path class="${q.off ? 'off' : ''}" d="M${at(R0, a + k)}L${at(R1, a + o)}A${R1} ${R1} 0 0 1 ${at(R1, b - o)}L${at(R0, b - k)}A${R0} ${R0} 0 0 0 ${at(R0, a + k)}Z"/>`; }).join('')}<circle r="92" class="hub"/><path class="tick" d="M-13 -96L0 -116L13 -96Z"/></svg>${list.map((q, i) => { const a = i * w, r = (R0 + R1) / 2; return `<div class="it${q.off ? ' off' : ''}" style="left:${270 + Math.sin(a) * r}px;top:${270 - Math.cos(a) * r}px">${q.pic}${q.num !== undefined ? `<b>${q.num}</b>` : ''}</div>`; }).join('')}<p></p></div>`;
    this.el.hidden = false; this.set(now);
  }
  /** マウスの動きをためて、向きで選ぶ。動いていなければ、いまの物のまま */
  move(dx: number, dy: number) {
    if (!this.on) return false; this.x += dx; this.y += dy; const l = Math.hypot(this.x, this.y); if (l > 90) { this.x *= 90 / l; this.y *= 90 / l; } if (l < 26) return false;
    const n = this.list.length, i = Math.round((Math.atan2(this.x, -this.y) / (Math.PI * 2)) * n + n) % n; return i !== this.pick && this.set(i);
  }
  private set(i: number) {
    this.pick = i; const q = this.list[i]; this.el.querySelectorAll('svg path:not(.tick)').forEach((e, k) => e.classList.toggle('on', k === i && !this.list[k].off)); this.el.querySelectorAll('.it').forEach((e, k) => e.classList.toggle('on', k === i && !this.list[k].off));
    this.el.querySelector<SVGElement>('.tick')!.style.transform = `rotate(${(i * 360) / this.list.length}deg)`; this.el.querySelector('p')!.textContent = q.off ? '' : q.name; return true;
  }
  /** 閉じて、選んだ番号を返す。持っていない物なら -1 */
  close() { if (!this.on) return -1; this.on = false; this.el.hidden = true; return this.pick < 0 || this.list[this.pick].off ? -1 : this.pick; }
}

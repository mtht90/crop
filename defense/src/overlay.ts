// 3D の位置に重ねて出す DOM(体力バー・ダメージの数字・ひとこと)
import * as THREE from 'three';

interface Pop { el: HTMLElement; x: number; y: number; z: number; t: number; life: number; vy: number }

export class Overlay {
  private root: HTMLElement;
  private bars = new Map<number, { el: HTMLElement; fill: HTMLElement; lag: HTMLElement; used: boolean; lagV: number }>();
  private pops: Pop[] = [];
  private pool: HTMLElement[] = [];
  private cam: THREE.Camera | null = null;
  private v = new THREE.Vector3();
  private w = 1;
  private h = 1;
  private baseEls: { el: HTMLElement; txt: HTMLElement }[] = [];
  private screenEl: HTMLElement;

  constructor(root: HTMLElement) {
    this.root = root;
    this.screenEl = document.createElement('div');
    this.screenEl.className = 'scrPop';
    root.appendChild(this.screenEl);
    for (let i = 0; i < 2; i++) {
      const el = document.createElement('div');
      el.className = 'baseLbl b' + i;
      el.innerHTML = '<b></b>';
      root.appendChild(el);
      this.baseEls.push({ el, txt: el.querySelector('b')! });
    }
  }
  resize(w: number, h: number) { this.w = w; this.h = h; }

  private project(x: number, y: number, z: number) {
    this.v.set(x, y, z).project(this.cam!);
    return { sx: (this.v.x * 0.5 + 0.5) * this.w, sy: (-this.v.y * 0.5 + 0.5) * this.h, vis: this.v.z < 1 };
  }

  begin(cam: THREE.Camera) {
    this.cam = cam;
    for (const b of this.bars.values()) b.used = false;
  }
  hpBar(id: number, x: number, y: number, z: number, frac: number, side: number, boss: boolean) {
    let b = this.bars.get(id);
    if (!b) {
      const el = document.createElement('div');
      el.className = 'hpb s' + side + (boss ? ' boss' : '');
      el.innerHTML = '<i class="lag"></i><i class="fill"></i>';
      this.root.appendChild(el);
      b = { el, fill: el.querySelector('.fill')!, lag: el.querySelector('.lag')!, used: true, lagV: frac };
      this.bars.set(id, b);
    }
    b.used = true;
    const p = this.project(x, y, z);
    b.el.style.transform = `translate(${p.sx.toFixed(1)}px,${p.sy.toFixed(1)}px)`;
    b.el.style.display = p.vis ? '' : 'none';
    b.fill.style.width = (frac * 100).toFixed(1) + '%';
    b.lagV = Math.max(frac, b.lagV - 0.012);
    b.lag.style.width = (b.lagV * 100).toFixed(1) + '%';
  }
  baseLabel(side: number, x: number, y: number, z: number, hp: number, max: number) {
    const p = this.project(x, y, z);
    const b = this.baseEls[side];
    b.el.style.transform = `translate(${p.sx.toFixed(1)}px,${p.sy.toFixed(1)}px)`;
    b.el.style.display = p.vis && p.sx > -80 && p.sx < this.w + 80 ? '' : 'none';
    b.txt.textContent = `${Math.ceil(hp).toLocaleString()} / ${max.toLocaleString()}`;
  }
  end() {
    for (const [id, b] of this.bars) if (!b.used) { b.el.remove(); this.bars.delete(id); }
    const dt = 1 / 60;
    let w = 0;
    for (const p of this.pops) {
      p.t += dt;
      p.y += p.vy * dt;
      p.vy *= 0.94;
      if (p.t >= p.life) { p.el.remove(); this.pool.push(p.el); continue; }
      const q = this.project(p.x, p.y, p.z);
      const k = p.t / p.life;
      const sc = k < 0.12 ? 0.6 + (k / 0.12) * 0.6 : 1.2 - Math.min(0.2, (k - 0.12) * 0.6);
      p.el.style.transform = `translate(${q.sx.toFixed(1)}px,${q.sy.toFixed(1)}px) scale(${sc.toFixed(2)})`;
      p.el.style.opacity = k > 0.7 ? String(1 - (k - 0.7) / 0.3) : '1';
      this.pops[w++] = p;
    }
    this.pops.length = w;
  }
  private add(x: number, y: number, z: number, text: string, cls: string, life: number, vy: number) {
    if (this.pops.length > 90) { const o = this.pops.shift()!; o.el.remove(); this.pool.push(o.el); }
    const el = this.pool.pop() ?? document.createElement('div');
    el.className = cls;
    el.textContent = text;
    el.style.opacity = '0';
    this.root.appendChild(el);
    this.pops.push({ el, x: x + (Math.random() - 0.5) * 0.3, y, z, t: 0, life, vy });
  }
  damage(x: number, y: number, z: number, n: number, cls: string) { this.add(x, y, z, String(n), 'dmg ' + cls, 0.9, 1.6); }
  popup(x: number, y: number, z: number, text: string, cls: string) { this.add(x, y, z, text, 'pop ' + cls, 1.2, 1.0); }
  popupScreen(text: string, cls: string) {
    const el = document.createElement('div');
    el.className = 'sp ' + cls;
    el.textContent = text;
    this.screenEl.appendChild(el);
    setTimeout(() => el.remove(), 1600);
  }
  clear() {
    for (const b of this.bars.values()) b.el.remove();
    this.bars.clear();
    for (const p of this.pops) p.el.remove();
    this.pops = [];
    this.screenEl.innerHTML = '';
    for (const b of this.baseEls) b.el.style.display = 'none';
  }
}

// 描画: Canvas 2D。疑似3Dの厚み・回転・拍に合わせた鼓動・光のにじみ(ブルーム)
import { CORE_R, PLAYER_R, type Game } from './game';

const TAU = Math.PI * 2;

interface Shard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  life: number;
  size: number;
}

export interface Fx {
  beat: number;
  /** 段階が上がった時などの白い光(0〜1) */
  flash: number;
  /** 画面の揺れ(0〜1) */
  shake: number;
  /** 死んでからの秒数(生きている時は -1) */
  deathT: number;
  /** メニュー表示中(少し暗く・引きで見せる) */
  menu: number;
}

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private scene = document.createElement('canvas');
  private sctx: CanvasRenderingContext2D;
  private b1 = document.createElement('canvas');
  private b2 = document.createElement('canvas');
  private W = 0;
  private H = 0;
  private hueShift = 0;
  private trail: number[] = [];
  private shards: Shard[] = [];
  private stars: { a: number; r: number; s: number }[] = [];

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.sctx = this.scene.getContext('2d')!;
    for (let i = 0; i < 90; i++) this.stars.push({ a: Math.random() * TAU, r: 0.3 + Math.random() * 2.2, s: 0.4 + Math.random() });
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize(): void {
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.W = Math.round(innerWidth * dpr);
    this.H = Math.round(innerHeight * dpr);
    for (const c of [this.canvas, this.scene]) {
      c.width = this.W;
      c.height = this.H;
    }
    this.b1.width = Math.max(1, Math.round(this.W / 4));
    this.b1.height = Math.max(1, Math.round(this.H / 4));
    this.b2.width = Math.max(1, Math.round(this.W / 10));
    this.b2.height = Math.max(1, Math.round(this.H / 10));
  }

  /** 画面の隅まで壁が届く距離(ワールド単位) */
  spawnDist(): number {
    const m = Math.min(this.W, this.H) / 2;
    return Math.hypot(this.W / 2, this.H / 2) / m / 0.85 + 0.15;
  }

  explode(g: Game): void {
    const x = Math.cos(g.angle) * PLAYER_R;
    const y = Math.sin(g.angle) * PLAYER_R;
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * TAU;
      const sp = 0.15 + Math.random() * 1.1;
      this.shards.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        rot: Math.random() * TAU,
        vr: (Math.random() - 0.5) * 20,
        life: 0.7 + Math.random() * 0.9,
        size: 0.006 + Math.random() * 0.016,
      });
    }
  }

  stageUp(): void {
    this.hueShift += 55;
  }

  draw(g: Game, fx: Fx, dt: number, realTime: number): void {
    const c = this.sctx;
    const { W, H } = this;
    const L = g.level;
    // 色: 時間で色相が回り、段階が上がると大きく変わる
    const hue = L.palette.hue + realTime * L.palette.hueSpeed + this.hueShift;
    const sat = L.palette.sat * (fx.deathT >= 0 ? Math.max(0.25, 1 - fx.deathT * 1.2) : 1);
    const wallCol = `hsl(${hue},${sat}%,${62 + fx.beat * 8}%)`;
    const glowCol = `hsl(${hue},${sat}%,72%)`;
    const shadowCol = `hsl(${hue},${sat * 0.7}%,22%)`;
    const bgA = `hsl(${hue + 180},${sat * 0.35}%,${7 + fx.beat * 3}%)`;
    const bgB = `hsl(${hue + 180},${sat * 0.35}%,${11 + fx.beat * 4}%)`;
    const coreFill = `hsl(${hue + 180},${sat * 0.4}%,5%)`;

    // 自機の残像
    this.trail.unshift(g.angle);
    if (this.trail.length > 7) this.trail.length = 7;

    // 破片
    for (const s of this.shards) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= 1 - dt * 1.6;
      s.vy *= 1 - dt * 1.6;
      s.rot += s.vr * dt;
      s.life -= dt;
    }
    this.shards = this.shards.filter((s) => s.life > 0);

    // 視点
    const baseScale = (Math.min(W, H) / 2) * 0.85;
    const death = fx.deathT >= 0 ? Math.min(1, fx.deathT / 0.9) : 0;
    const zoom = (1 + fx.beat * 0.04) * (1 + death * 0.18) * (1 - fx.menu * 0.12);
    const sc = baseScale * zoom;
    // 遠近: ふだんは少し傾け、ワープ中は大きくつぶす
    const tilt = (0.84 + 0.05 * Math.sin(realTime * 0.6)) * (1 - g.squash * 0.42);
    const sk = fx.shake * Math.min(W, H) * 0.03;
    const cx = W / 2 + (Math.random() - 0.5) * sk;
    const cy = H / 2 + (Math.random() - 0.5) * sk + fx.menu * H * 0.08;
    const depthPx = Math.min(W, H) * 0.0065;

    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = bgA;
    c.fillRect(0, 0, W, H);

    const world = (oy: number) => {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.translate(cx, cy + oy);
      c.scale(sc, sc * tilt);
      c.rotate(g.camAngle);
    };

    // 背景の放射状の帯
    world(0);
    const sn = g.shownN;
    const cnt = Math.ceil(sn - 1e-6);
    const step = TAU / sn;
    c.fillStyle = bgB;
    for (let i = 0; i < cnt; i += 2) {
      const a0 = i * step;
      const a1 = Math.min(TAU, (i + 1) * step);
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(Math.cos(a0) * 6, Math.sin(a0) * 6);
      c.lineTo(Math.cos(a1) * 6, Math.sin(a1) * 6);
      c.closePath();
      c.fill();
    }
    // 流れる光の粒
    const v = g.alive ? g.wallSpeed : g.wallSpeed * 0.1;
    c.fillStyle = `hsla(${hue},${sat}%,75%,0.35)`;
    for (const s of this.stars) {
      s.r -= v * s.s * 0.35 * dt;
      if (s.r < CORE_R) {
        s.r = 2.6;
        s.a = Math.random() * TAU;
      }
      const sz = 0.004 * s.s;
      c.fillRect(Math.cos(s.a) * s.r - sz, Math.sin(s.a) * s.r - sz, sz * 2, sz * 2);
    }

    // 厚み(下にずらした暗い層を重ねる)→ 本体
    const solids = (fill: string, stroke: string, layer: boolean) => {
      c.fillStyle = fill;
      // 壁
      c.beginPath();
      for (const w of g.walls) {
        const ri = Math.max(w.d, CORE_R);
        const ro = w.d + w.t;
        if (ro <= ri) continue;
        const la = TAU / w.n;
        const a0 = w.lane * la;
        const a1 = a0 + la;
        const c0 = Math.cos(a0);
        const s0 = Math.sin(a0);
        const c1 = Math.cos(a1);
        const s1 = Math.sin(a1);
        c.moveTo(c0 * ri, s0 * ri);
        c.lineTo(c1 * ri, s1 * ri);
        c.lineTo(c1 * ro, s1 * ro);
        c.lineTo(c0 * ro, s0 * ro);
        c.closePath();
      }
      c.fill();
      // 中心の多角形
      const cr = CORE_R * (1 + fx.beat * 0.14);
      polygon(c, sn, cr);
      if (!layer) {
        c.fillStyle = coreFill;
        c.fill();
      }
      c.lineWidth = 0.018;
      c.lineJoin = 'round';
      c.strokeStyle = stroke;
      c.stroke();
      // 自機
      if (g.alive || fx.deathT < 0) {
        c.fillStyle = fill;
        if (!layer) {
          for (let i = this.trail.length - 1; i >= 1; i--) {
            c.globalAlpha = 0.12 * (1 - i / this.trail.length);
            tri(c, this.trail[i], PLAYER_R, 1);
          }
          c.globalAlpha = 1;
        }
        tri(c, g.angle, PLAYER_R, 1);
      }
    };
    for (let k = 5; k >= 1; k--) {
      world(k * depthPx);
      solids(shadowCol, shadowCol, true);
    }
    world(0);
    solids(wallCol, wallCol, false);

    // 破片
    c.fillStyle = glowCol;
    for (const s of this.shards) {
      c.save();
      c.globalAlpha = Math.min(1, s.life * 1.5);
      c.translate(s.x, s.y);
      c.rotate(s.rot);
      c.fillRect(-s.size, -s.size * 0.4, s.size * 2, s.size * 0.8);
      c.restore();
    }
    // 衝撃波
    if (fx.deathT >= 0 && fx.deathT < 0.8) {
      const k = fx.deathT / 0.8;
      c.globalAlpha = 1 - k;
      c.strokeStyle = glowCol;
      c.lineWidth = 0.02 * (1 - k);
      c.beginPath();
      c.arc(Math.cos(g.angle) * PLAYER_R, Math.sin(g.angle) * PLAYER_R, 0.05 + k * 1.2, 0, TAU);
      c.stroke();
      c.globalAlpha = 1;
    }

    // 画面に転写 + ブルーム(縮小してぼかした光を足す)
    const o = this.ctx;
    o.setTransform(1, 0, 0, 1, 0, 0);
    o.globalCompositeOperation = 'source-over';
    o.globalAlpha = 1;
    o.drawImage(this.scene, 0, 0);
    const b1c = this.b1.getContext('2d')!;
    const b2c = this.b2.getContext('2d')!;
    b1c.imageSmoothingEnabled = true;
    b1c.drawImage(this.scene, 0, 0, this.b1.width, this.b1.height);
    b2c.drawImage(this.b1, 0, 0, this.b2.width, this.b2.height);
    o.imageSmoothingEnabled = true;
    o.globalCompositeOperation = 'lighter';
    o.globalAlpha = 0.28 + fx.beat * 0.12;
    o.drawImage(this.b1, 0, 0, W, H);
    o.globalAlpha = 0.42 + fx.beat * 0.15;
    o.drawImage(this.b2, 0, 0, W, H);
    o.globalCompositeOperation = 'source-over';

    // 周辺を暗く
    const vg = o.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.55);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, `rgba(0,0,0,${0.55 + fx.menu * 0.2})`);
    o.globalAlpha = 1;
    o.fillStyle = vg;
    o.fillRect(0, 0, W, H);

    if (fx.flash > 0) {
      o.globalAlpha = fx.flash * 0.7;
      o.fillStyle = '#fff';
      o.fillRect(0, 0, W, H);
      o.globalAlpha = 1;
    }
  }
}

function polygon(c: CanvasRenderingContext2D, sn: number, r: number): void {
  const cnt = Math.ceil(sn - 1e-6);
  const step = TAU / sn;
  c.beginPath();
  for (let i = 0; i < cnt; i++) {
    const a = i * step;
    if (i === 0) c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  c.closePath();
}

/** 外向きの小さな三角(自機) */
function tri(c: CanvasRenderingContext2D, a: number, r: number, s: number): void {
  const size = 0.032 * s;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const tx = -sa;
  const ty = ca;
  const bx = ca * r;
  const by = sa * r;
  c.beginPath();
  c.moveTo(bx + ca * size, by + sa * size);
  c.lineTo(bx - ca * size * 0.45 + tx * size * 0.75, by - sa * size * 0.45 + ty * size * 0.75);
  c.lineTo(bx - ca * size * 0.45 - tx * size * 0.75, by - sa * size * 0.45 - ty * size * 0.75);
  c.closePath();
  c.fill();
}

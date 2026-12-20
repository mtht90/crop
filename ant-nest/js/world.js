// 見た目:巣の横断面、アリ一匹一匹の動き、貯蔵庫の粒の山
import { BUILDINGS, SPECIES } from './data.js';
import { buildRoutes, route, floorPoint, nestBounds, rng, CHAMBER_NAME, chamberFloor } from './nest.js';
import { T, GRASS_TOP, SOIL_TOP, loadArt, tile, tileAt, tileC, tilePattern, FOOD_ART, GRAIN_ART, SOIL_CLOD, EGG, BROOD_ART, PREY_ART, drawSky, moundHeight, moundTop, drawMound, drawMoundHole, buildCave, caveFloor, ANT_FW, ANT_FH } from './pixel.js';
import { rates, bcount, grainTarget, STORE_SLOTS } from './game.js';

const ANT_S = 0.42;             // アリの絵の倍率(55×42 ドット → 23×18)
const ANT_W = ANT_FW * ANT_S;
// 地表の草木(Kenney のタイル)
const APHID_PLANTS = [['farm', 57], ['farm', 73], ['farm', 75], ['farm', 59]];
const SEED_PLANTS = [['farm', 58], ['farm', 74], ['farm', 90], ['farm', 106], ['farm', 107]];
const LITTER = [['farm', 104], ['farm', 105], ['tiles', 124], ['farm', 89]];
const SPROUTS = [['tiles', 124], ['tiles', 125], ['farm', 88], ['farm', 72], ['tiles', 128], ['farm', 91], ['tiles', 126]];
const DAY_LEN = 360;            // 昼夜の1周(秒)
const GRAIN = 7;                // 貯蔵の粒の大きさ
const GRAIN_S = GRAIN / 18;     // 粒の絵の倍率
const SKY_H = 300;              // 地表より上に見せる高さ

export { loadArt };

const hash = (n) => {
  n = (n ^ 61) ^ (n >>> 16); n = (n + (n << 3)) | 0; n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15;
  return (n >>> 0) / 4294967296;
};
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function mixColor(c1, c2, t) {
  const p = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  const a = p(c1), b = p(c2);
  return `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], t))).join(',')})`;
}

// 地表に落ちている餌(paint.js で描く)と、その大きさ(半径・ワールド座標)
const FOODS = [
  ['crumb', 7], ['seed', 8], ['honeydew', 6], ['berry', 9], ['leaf', 12], ['fly', 11], ['grape', 13],
  ['apple', 16], ['strawberry', 16], ['cookie', 18], ['beetle', 17], ['cicada', 22], ['cake', 28],
];

export class World {
  constructor(canvas, art) {
    this.art = art;
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.sprites = art.ants;
    this.agents = [];
    this.piles = [];      // 貯蔵庫ごとの粒 { ci, cols:[], grains:[] }
    this.falling = [];    // 落ちていく粒
    this.particles = [];  // 掘った土
    this.foods = [];      // 地表の餌
    this.layoutVersion = -1;
    this.cam = { x: 0, y: 150, z: 1 };
    this.userCam = null;  // ドラッグ・ズーム中
    this.userCamT = 0;
    this.time = 0;
    this.quality = 1;
    this.toasts = [];
  }

  // ---- 状態の変化を見た目に反映 ----
  sync(s) {
    if (this.layoutVersion !== s._layoutVersion || this.chamberCount !== s.chambers.length) {
      const fresh = this.chamberCount == null || s.chambers.length < this.chamberCount || this.seed !== s.seed;
      this.layoutVersion = s._layoutVersion;
      this.chamberCount = s.chambers.length;
      this.seed = s.seed;
      this.routes = buildRoutes(s.chambers);
      this.bounds = nestBounds(s.chambers);
      this.byType = {};
      s.chambers.forEach((c, i) => (this.byType[c.t] ??= []).push(i));
      if (fresh) { this.agents = []; this.piles = []; this.falling = []; this.foods = []; }
      // 貯蔵庫の山
      for (const ci of this.byType.store ?? []) {
        if (!this.piles.find((p) => p.ci === ci)) this.piles.push(this.newPile(s.chambers[ci], ci));
      }
      this.newestChamber = s.chambers.length - 1;
      this.digFlash = 1.5;
    }
  }

  newPile(c, ci) {
    const n = Math.max(6, Math.floor((c.rx * 1.7) / GRAIN));
    return { ci, n, x0: c.x - (n * GRAIN) / 2, cols: new Array(n).fill(0), grains: [] };
  }
  pileFloor(c, x) { return chamberFloor(c, x); }
  pileCeil(c, x) {
    const dx = (x - c.x) / c.rx;
    return c.y - c.ry * Math.sqrt(Math.max(0, 1 - dx * dx)) * 0.55;
  }
  domeTop(c, pile, x) {
    const u = (x - c.x) / (pile.n * GRAIN / 2);
    const fl = this.pileFloor(c, x), top = this.pileCeil(c, x) + 5;
    return fl - (fl - top) * Math.max(0, 1 - u * u) ** 0.45;
  }
  grainsVisible() { return this.piles.reduce((a, p) => a + p.grains.length, 0) + this.falling.length; }

  // 粒を1つ山に積む(落ちる途中の粒が着地したとき)
  settle(pile, s, color) {
    const c = s.chambers[pile.ci];
    let col = clamp(Math.round(pile.n / 2 + (Math.random() + Math.random() + Math.random() - 1.5) * pile.n * 0.35), 0, pile.n - 1);
    // 安息角:となりが低ければ転がる
    for (let k = 0; k < pile.n; k++) {
      const l = col > 0 ? pile.cols[col - 1] : Infinity;
      const r = col < pile.n - 1 ? pile.cols[col + 1] : Infinity;
      const h = pile.cols[col];
      if (l < h - 1 && l <= r) col--;
      else if (r < h - 1) col++;
      else break;
    }
    // 山の形(まるい丘)より上には積まない。だめなら低い列を探す
    const yAt = (cc) => this.pileFloor(c, pile.x0 + cc * GRAIN + GRAIN / 2) - pile.cols[cc] * GRAIN * 0.8 - GRAIN / 2;
    const ok = (cc) => yAt(cc) >= this.domeTop(c, pile, pile.x0 + cc * GRAIN + GRAIN / 2);
    if (!ok(col)) {
      let best = -1;
      for (let cc = 0; cc < pile.n; cc++) if (ok(cc) && (best < 0 || pile.cols[cc] < pile.cols[best] || (pile.cols[cc] === pile.cols[best] && Math.abs(cc - col) < Math.abs(best - col)))) best = cc;
      if (best < 0) { pile.full = true; return false; }
      col = best;
    }
    const x = pile.x0 + col * GRAIN + GRAIN / 2;
    const y = yAt(col);
    pile.cols[col]++;
    pile.grains.push({ x: x + (Math.random() - 0.5) * 1.5, y, c: color, col, r: Math.random() * 6.28 });
    return true;
  }
  pickFoodColor(s) {
    const r = Math.random();
    const b = (id) => bcount(s, id);
    const w = [
      ['crumb', 3], ['seed', 3 + b('seed')], ['leaf', 1 + b('litter') * 0.5], ['honey', b('aphid') + b('honey') * 2 + b('sap')],
      ['meat', b('hunt') * 2], ['fungus', b('fungus') * 1.5 + b('beetle')],
    ];
    const tot = w.reduce((a, x) => a + x[1], 0);
    let acc = 0;
    for (const [k, v] of w) {
      acc += v;
      if (r * tot <= acc) { const p = GRAIN_ART[k]; return p[Math.floor(Math.random() * p.length)]; }
    }
    return GRAIN_ART.seed[0];
  }
  // 粒を落とす先(空きのある最初の貯蔵庫)
  pileWithRoom(s) {
    for (const p of this.piles) {
      if (!p.full && p.grains.length < STORE_SLOTS) return p;
    }
    return null;
  }

  // ---- アリ ----
  visibleTarget(s) {
    const n = s.ants;
    const cap = [160, 420, 700][this.quality] ?? 420;
    if (n <= 60) return Math.floor(n);
    return Math.min(cap, Math.round(60 + 52 * Math.log2(n / 60 + 1)));
  }

  roleFor(s, k) {
    // k: 0..1 の乱数で役割を決める
    const hunt = bcount(s, 'hunt') > 0, aphid = bcount(s, 'aphid') > 0;
    const shares = [
      ['nurse', 0.08], ['dig', s.chambers.length < 170 ? 0.08 : 0], ['idle', 0.14],
      ['soldier', hunt ? 0.1 : 0], ['farm', aphid ? 0.1 : 0],
    ];
    let acc = 0;
    for (const [r, v] of shares) { acc += v; if (k < acc) return r; }
    return 'forage';
  }

  spawnAgent(s) {
    const sp = SPECIES[s.species];
    const role = this.roleFor(s, Math.random());
    const chs = s.chambers;
    const home = Math.floor(Math.random() * chs.length);
    const [fx, fy] = floorPoint(chs[home]);
    const a = {
      role, x: fx + (Math.random() - 0.5) * chs[home].rx, y: fy, at: home, path: null, pi: 0,
      speed: (40 + Math.random() * 18) * (role === 'soldier' ? 1.1 : 1), wait: Math.random() * 3,
      carry: null, anim: Math.random() * 10, rot: 0, flip: false, act: 'walk',
      sprite: role === 'soldier' ? sp.soldier : sp.sprite, scale: role === 'soldier' ? 1.3 : 1,
      surfaceX: null, task: 'start',
    };
    this.agents.push(a);
  }

  pickStore() {
    const l = this.byType.store ?? [0];
    return l[Math.floor(Math.random() * l.length)];
  }
  pickOf(t, fallback = 0) {
    const l = this.byType[t];
    return l && l.length ? l[Math.floor(Math.random() * l.length)] : fallback;
  }
  chamberWander(s, ci) {
    const c = s.chambers[ci];
    const x = c.x + (Math.random() - 0.5) * c.rx * 1.3;
    return [x, this.pileFloor(c, x) - 1];
  }
  goTo(a, s, target, extra) {
    const pts = route(s.chambers, this.routes.walks, a.at, target);
    const path = [[a.x, a.y], ...pts];
    if (extra) path.push(...extra);
    a.path = path; a.pi = 0; a.at = target;
  }

  // 次に何をするか決める
  nextTask(a, s) {
    const chs = s.chambers;
    const surf = (x) => [[0, 0], [x, 0]];
    switch (a.role) {
      case 'forage':
      case 'farm':
      case 'soldier': {
        if (a.task === 'toFood') {
          // 地表で餌をつかんだ → 巣へ戻る
          a.task = 'home';
          const st = this.pickStore();
          a.path = [[a.x, a.y], this.hole(), [0, 0]];
          const down = route(chs, this.routes.walks, -1, st);
          a.path.push(...down);
          const c = chs[st];
          const x = c.x + (Math.random() - 0.5) * c.rx * 0.8;
          a.path.push([x, this.pileFloor(c, x) - 2]);
          a.at = st; a.pi = 0;
          return;
        }
        if (a.task === 'home' && a.carry) {
          // 貯蔵庫で荷を下ろす
          this.dropGrain(a, s);
          a.carry = null;
          a.wait = 0.4 + Math.random() * 0.6; a.act = 'idle';
          a.task = 'unloaded';
          return;
        }
        // 餌場へ
        a.task = 'toFood';
        let x;
        if (s.prey && a.role !== 'farm' && Math.random() < 0.7) {
          x = s.prey.x + (Math.random() - 0.5) * 70;
        } else if (a.role === 'farm') {
          const pl = this.plants?.length ? this.plants[Math.floor(Math.random() * this.plants.length)] : null;
          x = pl ? pl.x + (Math.random() - 0.5) * 16 : (Math.random() < 0.5 ? -1 : 1) * (150 + Math.random() * 200);
        } else if (a.role === 'soldier') {
          x = (Math.random() < 0.5 ? -1 : 1) * (this.surfaceRange(s) * (0.85 + Math.random() * 0.3));
        } else {
          const f = this.pickFood(s);
          x = f ? f.x + (Math.random() - 0.5) * f.r : (Math.random() - 0.5) * 600;
          a.food = f;
        }
        const up = route(chs, this.routes.walks, a.at, -1);
        a.path = [[a.x, a.y], ...up, this.hole(), [x, 0]];
        a.pi = 0; a.at = -1; a.surfaceX = x;
        return;
      }
      case 'nurse': {
        const t = a.task === 'toQueen' ? this.pickOf('nursery') : 0;
        a.task = a.task === 'toQueen' ? 'toNursery' : 'toQueen';
        this.goTo(a, s, t, [this.chamberWander(s, t)]);
        a.carry = a.task === 'toNursery' ? EGG : null;
        return;
      }
      case 'dig': {
        if (a.task === 'toFront') {
          a.task = 'digging';
          a.wait = 2 + Math.random() * 3; a.act = 'attack';
          return;
        }
        if (a.task === 'digging') {
          // 掘った土を地表へ運ぶ
          a.task = 'toSurface';
          a.carry = SOIL_CLOD;
          const up = route(chs, this.routes.walks, a.at, -1);
          const x = (Math.random() < 0.5 ? -1 : 1) * (20 + Math.random() * this.moundR * 0.8);
          a.path = [[a.x, a.y], ...up, this.hole(), [x, -this.moundH(x)]];
          a.pi = 0; a.at = -1;
          return;
        }
        if (a.task === 'toSurface') { a.carry = null; a.wait = 0.5; a.act = 'idle'; a.task = 'dumped'; return; }
        const front = Math.max(0, chs.length - 1 - Math.floor(Math.random() * 3));
        a.task = 'toFront';
        const c = chs[front];
        const ang = Math.random() * Math.PI * 2;
        const ex = [c.x + Math.cos(ang) * c.rx * 0.85, c.y + Math.sin(ang) * c.ry * 0.7];
        if (a.at === -1) {
          a.path = [[a.x, a.y], this.hole(), [0, 0], ...route(chs, this.routes.walks, -1, front), ex];
          a.at = front; a.pi = 0;
        } else this.goTo(a, s, front, [ex]);
        return;
      }
      default: { // idle
        if (Math.random() < 0.3 || a.at < 0) {
          const t = Math.floor(Math.random() * chs.length);
          if (a.at === -1) {
            a.path = [[a.x, a.y], this.hole(), [0, 0], ...route(chs, this.routes.walks, -1, t), this.chamberWander(s, t)];
            a.at = t; a.pi = 0;
          } else this.goTo(a, s, t, [this.chamberWander(s, t)]);
        } else {
          a.path = [[a.x, a.y], this.chamberWander(s, a.at)];
          a.pi = 0;
          a.wait = Math.random() * 2.5;
        }
      }
    }
  }

  dropGrain(a, s) {
    const pile = this.pileWithRoom(s);
    if (!pile) return;
    const want = grainTarget(s.food);
    const have = this.grainsVisible();
    if (have >= want) return;
    const n = clamp(Math.ceil((want - have) / 25), 1, 6);
    for (let i = 0; i < n; i++) {
      this.falling.push({ x: a.x + (Math.random() - 0.5) * 6, y: a.y - 8, vy: -20 - Math.random() * 30, vx: (Math.random() - 0.5) * 30, pile, c: a.carry ?? this.pickFoodColor(s) });
    }
  }

  surfaceRange(s) { return 260 + 70 * Math.log2(s.ants + 1); }
  get moundR() { return this._moundR ?? 40; }
  hole() { return [0, -moundTop(this.moundR) + 1]; }
  moundH(x) { return moundHeight(this.moundR, x); }

  pickFood(s) {
    if (!this.foods.length) return null;
    // 近い餌ほど多く通う
    let tot = 0;
    for (const f of this.foods) tot += f.amount / (50 + Math.abs(f.x));
    let r = Math.random() * tot;
    for (const f of this.foods) { r -= f.amount / (50 + Math.abs(f.x)); if (r <= 0) return f; }
    return this.foods[0];
  }
  updateFoods(s, dt) {
    const range = this.surfaceRange(s);
    const want = clamp(2 + Math.floor(Math.log2(s.ants + 1) / 2), 2, 8);
    while (this.foods.length < want) {
      // 生産が増えるほど大きなごちそうが落ちている
      const tier = clamp(Math.floor(Math.log10(rates(s).total + 1) * 1.6), 0, FOODS.length - 1);
      const [kind, big] = FOODS[Math.max(0, tier - Math.floor(Math.random() * 4))];
      const side = Math.random() < 0.5 ? -1 : 1;
      this.foods.push({ x: side * (this.moundR + 70 + Math.random() * (range - this.moundR - 70)), kind, amount: 1, r: big, born: this.time });
    }
    this.foods = this.foods.filter((f) => f.amount > 0.02);
  }

  update(s, dt) {
    this.time += dt;
    this.sync(s);
    const r = rates(s);
    this._moundR = 34 + 16 * Math.log2(1 + s.ants / 8) + s.chambers.length * 0.6;
    this.updateFoods(s, dt);
    this.updatePlants(s);

    // 見せるアリの数を合わせる
    const target = this.visibleTarget(s);
    let k = 0;
    while (this.agents.length < target && k++ < 8) this.spawnAgent(s);
    if (this.agents.length > target + 5) this.agents.length = target;
    // 役割の入れ替え(施設が増えたとき兵隊や牧場係が生まれるように)
    if (Math.random() < dt * 0.5 && this.agents.length) {
      const a = this.agents[Math.floor(Math.random() * this.agents.length)];
      if (a.task === 'unloaded' || a.task === 'start') {
        const sp = SPECIES[s.species];
        a.role = this.roleFor(s, Math.random());
        a.sprite = a.role === 'soldier' ? sp.soldier : sp.sprite;
        a.scale = a.role === 'soldier' ? 1.3 : 1;
      }
    }
    const speedMul = r.frenzy > 1 ? 1.5 : 1;

    for (const a of this.agents) {
      a.anim += dt * (a.act === 'walk' ? a.speed / 9 : 5);
      if (a.wait > 0) { a.wait -= dt; continue; }
      if (!a.path || a.pi >= a.path.length - 1) {
        // 地表の餌に着いた
        if (a.task === 'toFood' && a.path) {
          if (a.food) a.food.amount -= 0.04;
          a.carry = a.role === 'soldier' ? GRAIN_ART.meat[0] : a.role === 'farm' ? GRAIN_ART.honey[0] : this.pickFoodColor(s);
          a.wait = 0.5 + Math.random() * 0.8; a.act = 'attack';
          a.path = null;
          this.nextTask(a, s);
          continue;
        }
        a.act = 'walk';
        this.nextTask(a, s);
        if (a.wait > 0) continue;
        if (!a.path) continue;
      }
      a.act = 'walk';
      let move = a.speed * speedMul * dt;
      while (move > 0 && a.pi < a.path.length - 1) {
        const [tx, ty] = a.path[a.pi + 1];
        const dx = tx - a.x, dy = ty - a.y;
        const d = Math.hypot(dx, dy);
        if (d < 0.001) { a.pi++; continue; }
        const ang = Math.atan2(dy, dx);
        // 進む向きで左右を決め、坂の角度に合わせて体を傾ける
        if (Math.abs(dx) > 0.3) a.flip = dx > 0;
        const want = a.flip ? ang : ang - Math.PI;
        let dr = ((want - a.rot + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        a.rot += dr * Math.min(1, dt * 10);
        if (d <= move) { a.x = tx; a.y = ty; a.pi++; move -= d; }
        else { a.x += (dx / d) * move; a.y += (dy / d) * move; move = 0; }
      }
      // 地表では山の形に沿って歩く
      if (a.y <= 3 && Math.abs(a.x) > 1.5) {
        const h = this.moundH(a.x);
        if (Math.abs(a.y) < Math.abs(h) + 3) a.y = -h;
      }
    }

    // 落ちる粒
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const g = this.falling[i];
      g.vy += 260 * dt; g.x += g.vx * dt; g.y += g.vy * dt; g.vx *= 0.96;
      const c = s.chambers[g.pile.ci];
      if (!c) { this.falling.splice(i, 1); continue; }
      const col = clamp(Math.round((g.x - g.pile.x0) / GRAIN - 0.5), 0, g.pile.n - 1);
      const top = this.pileFloor(c, g.x) - g.pile.cols[col] * GRAIN * 0.8;
      if (g.y >= top - 2) {
        this.settle(g.pile, s, g.c);
        this.falling.splice(i, 1);
      }
    }
    // 食料が減ったら上から崩す/増えたのに運び手が足りないときは補充
    const want = grainTarget(s.food);
    const have = this.grainsVisible();
    if (have > want + 2) {
      const n = Math.min(have - want, Math.ceil(dt * 60));
      for (let i = 0; i < n; i++) {
        const p = [...this.piles].reverse().find((p) => p.grains.length);
        if (!p) break;
        const g = p.grains.pop();
        p.cols[g.col] = Math.max(0, p.cols[g.col] - 1);
        p.full = false;
        this.particles.push({ x: g.x, y: g.y, vx: (Math.random() - 0.5) * 20, vy: -30, life: 0.6, c: '#e0b070' });
      }
    } else if (have < want - 40 && this.piles.length) {
      // 留守中に増えた分など:天井からこぼれ落ちる
      const n = Math.min(want - have - 40, Math.ceil(dt * 40));
      for (let i = 0; i < n; i++) {
        const p = this.pileWithRoom(s);
        if (!p) break;
        const c = s.chambers[p.ci];
        const x = c.x + (Math.random() - 0.5) * c.rx * 0.5;
        this.falling.push({ x, y: c.y - c.ry * 0.5, vy: 0, vx: (Math.random() - 0.5) * 20, pile: p, c: this.pickFoodColor(s) });
      }
    }

    // 掘っている土
    if (this.digFlash > 0) this.digFlash -= dt;
    if (s.chambers.length < 170 && Math.random() < dt * 6) {
      const c = s.chambers[s.chambers.length - 1];
      if (c) this.particles.push({ x: c.x + (Math.random() - 0.5) * c.rx * 1.6, y: c.y + (Math.random() - 0.5) * c.ry, vx: (Math.random() - 0.5) * 30, vy: -20 - Math.random() * 20, life: 0.9, c: '#9a6a44' });
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt; p.vy += 120 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    if (this.particles.length > 300) this.particles.splice(0, this.particles.length - 300);

    // カメラ
    this.updateCamera(s, dt);
  }

  updatePlants(s) {
    const key = `${bcount(s, 'aphid')}|${bcount(s, 'seed')}|${bcount(s, 'litter')}|${bcount(s, 'sap')}|${Math.round(this.surfaceRange(s))}`;
    if (this._plantKey === key) return;
    this._plantKey = key;
    const range = this.surfaceRange(s);
    const R = rng(s.seed + 5);
    const place = (n) => {
      const out = [];
      for (let i = 0; i < n; i++) {
        const side = R() < 0.5 ? -1 : 1;
        out.push({ x: side * (this.moundR + 40 + R() * (range - 40)), h: 0.7 + R() * 0.6, s: R(), v: Math.floor(R() * 4) });
      }
      return out;
    };
    this.plants = place(Math.min(18, Math.ceil(bcount(s, 'aphid') / 3)));
    this.grasses = place(Math.min(26, Math.ceil(bcount(s, 'seed') / 4)));
    this.litter = place(Math.min(40, Math.ceil(bcount(s, 'litter') / 3)));
    const sap = bcount(s, 'sap');
    this.trees = sap ? [{ x: -range - 90, h: 1 }, ...(sap >= 25 ? [{ x: range + 110, h: 1.33 }] : []), ...(sap >= 75 ? [{ x: -range * 0.6 - 60, h: 1 }] : [])] : [];
  }

  // ---- カメラ ----
  fitTarget(s) {
    const b = this.bounds ?? { minX: -300, maxX: 300, maxY: 260 };
    const range = this.surfaceRange(s);
    const minX = Math.min(b.minX, -range * 0.45), maxX = Math.max(b.maxX, range * 0.45);
    const top = -Math.min(SKY_H, 110 + this.moundR * 1.2);
    const W = this.cv.clientWidth, H = this.cv.clientHeight;
    const padTop = 64, padBottom = this.bottomPad ?? 10, padRight = this.rightPad ?? 0;
    const z = clamp(Math.min((W - padRight) / (maxX - minX + 40), (H - padTop - padBottom) / (b.maxY - top + 20)), 0.05, 1.7);
    return { x: (minX + maxX) / 2 + padRight / 2 / z, y: (top + b.maxY) / 2 - (padTop - padBottom) / 2 / z, z };
  }
  updateCamera(s, dt) {
    const t = this.fitTarget(s);
    if (this.userCam) {
      this.userCamT -= dt;
      if (this.userCamT <= 0) this.userCam = null;
    }
    const goal = this.userCam ?? t;
    const k = Math.min(1, dt * (this.userCam ? 12 : 1.5));
    this.cam.x = lerp(this.cam.x, goal.x, k);
    this.cam.y = lerp(this.cam.y, goal.y, k);
    this.cam.z = Math.exp(lerp(Math.log(this.cam.z), Math.log(goal.z), k));
  }
  snapCamera(s) { Object.assign(this.cam, this.fitTarget(s)); }
  userZoom(factor, sx, sy) {
    const base = this.userCam ?? { ...this.cam };
    const W = this.cv.clientWidth, H = this.cv.clientHeight;
    const wx = base.x + (sx - W / 2) / base.z, wy = base.y + (sy - H / 2) / base.z;
    const z = clamp(base.z * factor, 0.05, 4);
    this.userCam = { x: wx - (sx - W / 2) / z, y: wy - (sy - H / 2) / z, z };
    this.userCamT = 20;
  }
  userPan(dx, dy) {
    const base = this.userCam ?? { ...this.cam };
    this.userCam = { x: base.x - dx / base.z, y: base.y - dy / base.z, z: base.z };
    this.userCamT = 20;
  }
  screenToWorld(sx, sy) {
    const W = this.cv.clientWidth, H = this.cv.clientHeight;
    return [this.cam.x + (sx - W / 2) / this.cam.z, this.cam.y + (sy - H / 2) / this.cam.z];
  }
  chamberAt(s, sx, sy) {
    const [x, y] = this.screenToWorld(sx, sy);
    return s.chambers.findIndex((c) => ((x - c.x) / c.rx) ** 2 + ((y - c.y) / c.ry) ** 2 < 1);
  }

  // ---- 描画 ----
  ensureCavity(s) {
    const gal = bcount(s, 'gallery') + bcount(s, 'super') * 3;
    const nExtra = gal > 0 && s.chambers.length > 4 ? Math.min(8, Math.ceil(gal / 15)) : 0;
    const key = `${this.layoutVersion}|${s.chambers.length}|${nExtra}|${s.seed}`;
    if (this.cavity?.key === key) return this.cavity;
    const b = this.bounds;
    const extra = [];
    for (let i = 0; i < nExtra; i++) {
      const c = s.chambers[Math.floor(hash(i * 11 + 3) * s.chambers.length)];
      const side = i % 2 ? 1 : -1;
      const ex = side > 0 ? b.maxX + 60 : b.minX - 60, ey = c.y + 30 + hash(i) * 60;
      const pts = [];
      for (let k = 0; k <= 12; k++) {
        const u = k / 12;
        pts.push([c.x + (ex - c.x) * u, c.y + c.ry * 0.5 + (ey - c.y - c.ry * 0.5) * u + (Math.sin(u * 7 + i) * 30 + Math.sin(u * 17 + i * 2) * 10) * Math.sin(u * Math.PI)]);
      }
      extra.push(pts);
    }
    const bb = { minX: b.minX - 80, maxX: b.maxX + 80, maxY: b.maxY + 40 };
    this.cavity = { ...buildCave(s.chambers, this.routes.tunnels, bb, extra), key };
    return this.cavity;
  }

  draw(s) {
    const cv = this.cv, ctx = this.ctx, art = this.art;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    }
    ctx.imageSmoothingEnabled = false;
    const { x: cx, y: cy, z } = this.cam;
    const view = { x0: cx - W / 2 / z, x1: cx + W / 2 / z, y0: cy - H / 2 / z, y1: cy + H / 2 / z };
    this.view = view;
    const setW = () => ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (W / 2 - cx * z), dpr * (H / 2 - cy * z));

    const day = (Math.sin((this.time / DAY_LEN) * Math.PI * 2) + 1) / 2; // 1 = 昼
    this.daylight = day;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const gy = (GRASS_TOP + 2 - cy) * z + H / 2;
    if (gy > 0) drawSky(ctx, art, W, gy, day, cx, z);
    else { ctx.fillStyle = '#2a1a1e'; ctx.fillRect(0, 0, W, H); }

    setW();
    // 地面:草の帯と土のタイルをくり返す
    this._pat ??= { grass: tilePattern(ctx, art, ['tiles', 2], 0, GRASS_TOP), soil: tilePattern(ctx, art, ['tiles', 4], 0, SOIL_TOP) };
    const X0 = view.x0 - 20, XW = view.x1 - view.x0 + 40;
    if (view.y0 < SOIL_TOP) { ctx.fillStyle = this._pat.grass ?? '#3c8a3c'; ctx.fillRect(X0, GRASS_TOP, XW, T); }
    if (view.y1 > SOIL_TOP) {
      ctx.fillStyle = this._pat.soil ?? '#c27a4e';
      const y0 = Math.max(SOIL_TOP, view.y0 - 4);
      ctx.fillRect(X0, y0, XW, view.y1 + 4 - y0);
      // 深いほど段々に暗く
      for (let k = 1; k < 14; k++) {
        const ya = SOIL_TOP + k * 6 * T, yb = ya + 6 * T;
        if (yb < view.y0 || ya > view.y1) continue;
        ctx.fillStyle = `rgba(40,16,30,${Math.min(0.5, k * 0.06)})`;
        ctx.fillRect(X0, Math.max(ya, view.y0 - 4), XW, Math.min(yb, view.y1 + 4) - Math.max(ya, view.y0 - 4));
      }
      if (view.y1 > SOIL_TOP + 14 * 6 * T) { ctx.fillStyle = 'rgba(40,16,30,0.5)'; ctx.fillRect(X0, SOIL_TOP + 14 * 6 * T, XW, view.y1); }
    }
    const cav = this.ensureCavity(s);
    ctx.drawImage(cav.cv, cav.x0, cav.y0, cav.W, cav.H);
    this.drawRooms(ctx, s, view);
    this.drawPiles(ctx, s, view, z);
    this.drawBrood(ctx, s, view);
    this.drawQueen(ctx, s);
    // 掘った土くず
    for (const p of this.particles) { ctx.globalAlpha = clamp(p.life * 1.5, 0, 1); ctx.fillStyle = p.c; ctx.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, 2, 2); }
    ctx.globalAlpha = 1;

    // 地上
    if (view.y0 < 30) {
      for (const t of this.trees ?? []) if (t.x > view.x0 - 200 && t.x < view.x1 + 200) this.drawTree(ctx, t);
      this.drawSprouts(ctx, view);
      for (const p of this.plants ?? []) {
        if (p.x < view.x0 - 60 || p.x > view.x1 + 60) continue;
        tileAt(ctx, art, APHID_PLANTS[p.v % APHID_PLANTS.length], p.x, 1, p.h > 1 ? 2 : 1.5, p.s > 0.5);
      }
      for (const g of this.grasses ?? []) {
        if (g.x < view.x0 - 40 || g.x > view.x1 + 40) continue;
        tileAt(ctx, art, SEED_PLANTS[g.v % SEED_PLANTS.length], g.x, 1, 1, g.s > 0.5);
      }
      drawMound(ctx, art, this.moundR);
      for (const l of this.litter ?? []) {
        if (l.x < view.x0 - 30 || l.x > view.x1 + 30) continue;
        tileAt(ctx, art, LITTER[l.v % LITTER.length], l.x, 1, 1, l.s > 0.5);
      }
      // 餌
      for (const f of this.foods) {
        if (f.x < view.x0 - 80 || f.x > view.x1 + 80) continue;
        const parts = FOOD_ART[f.kind] ?? FOOD_ART.crumb;
        const sc = clamp(Math.round(f.r / 12 * (0.6 + 0.4 * clamp(f.amount, 0.35, 1)) * 2) / 2, 1, 2.5);
        const w = 18 * sc;
        parts.forEach((ref, i) => tileAt(ctx, art, ref, f.x + (i - (parts.length - 1) / 2) * w, 1, sc));
      }
      if (s.prey) this.drawPrey(ctx, s.prey);
    }
    drawMoundHole(ctx, this.moundR);
    // アリ(地下 → 地上)
    this.drawAgents(ctx, s, z, view, false);
    if (view.y0 < 30) {
      this.drawAgents(ctx, s, z, view, true);
      // 夜の地表
      if (day < 0.5) {
        ctx.fillStyle = `rgba(16,20,60,${(0.5 - day) * 1.0})`;
        ctx.fillRect(view.x0 - 10, view.y0 - 10, view.x1 - view.x0 + 20, -view.y0 + 10 + GRASS_TOP + 2);
      }
    }
    // 部屋の名前(近づいたとき)
    if (z > 0.8) {
      ctx.font = `700 ${(11 / z).toFixed(2)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      for (const c of s.chambers) {
        if (c.x < view.x0 - 80 || c.x > view.x1 + 80 || c.y < view.y0 - 60 || c.y > view.y1 + 60) continue;
        const y = c.y - c.ry - 6 / z;
        ctx.fillStyle = 'rgba(30,14,22,0.8)'; ctx.fillText(CHAMBER_NAME[c.t] ?? '', c.x + 1 / z, y + 1 / z);
        ctx.fillStyle = '#ffe9c8'; ctx.fillText(CHAMBER_NAME[c.t] ?? '', c.x, y);
      }
    }
  }

  // 背景の若芽やキノコ(地表のにぎやかし)
  drawSprouts(ctx, view) {
    const step = 46;
    for (let i = Math.floor(view.x0 / step) - 1; i <= Math.ceil(view.x1 / step) + 1; i++) {
      const h = hash(i * 7 + 99);
      if (h < 0.3) continue;
      const x = i * step + Math.floor(hash(i * 13 + 5) * 30) - 15;
      if (Math.abs(x) < this.moundR + 10) continue;
      tileAt(ctx, this.art, SPROUTS[Math.floor(hash(i * 3 + 1) * SPROUTS.length)], x, 1, 1, h > 0.7);
    }
  }
  drawTree(ctx, t) {
    // 木:Kenney のタイル(しげみ・幹・根元)を縦に積む
    const S = 3 * t.h, w = 18 * S;
    [77, 97, 117, 117, 137].forEach((id, j, a) => tile(ctx, this.art, ['tiles', id], t.x - w / 2, 2 - (a.length - j) * w, S));
  }
  drawPrey(ctx, p) {
    const art = this.art;
    const shake = Math.sin(this.time * 30) > 0 ? 1 : 0;
    const flip = p.side > 0;
    if (p.name === 'ミミズ' && art.sheets.worm) {
      const f = [0, 1, 2, 1][Math.floor(this.time * 5) % 4];
      const S = 2;
      ctx.save(); ctx.translate(Math.round(p.x + shake), 3);
      if (flip) ctx.scale(-1, 1);
      ctx.drawImage(art.sheets.worm.im, f * 48, 0, 48, 24, -24 * S, -24 * S, 48 * S, 24 * S);
      ctx.restore();
      return;
    }
    tileAt(ctx, art, PREY_ART[p.name] ?? ['crit', 144], p.x + shake, 2, 4, flip);
  }

  drawRooms(ctx, s, view) {
    const chs = s.chambers;
    const nf = Math.max(1, (this.byType.fungus ?? []).length);
    const nh = Math.max(1, (this.byType.honey ?? []).length);
    const nb = Math.max(1, (this.byType.beetle ?? []).length);
    chs.forEach((c, ci) => {
      if (c.x + c.rx < view.x0 || c.x - c.rx > view.x1 || c.y + c.ry < view.y0 || c.y - c.ry > view.y1) return;
      if (c.t === 'fungus') this.drawFungus(ctx, c, ci, Math.min(1, bcount(s, 'fungus') / nf / 12));
      else if (c.t === 'honey') this.drawHoney(ctx, c, ci, Math.min(1, bcount(s, 'honey') / nh / 12));
      else if (c.t === 'beetle') this.drawBeetles(ctx, c, ci, Math.min(4, Math.ceil(bcount(s, 'beetle') / nb / 4)));
      else if (c.t === 'palace') this.drawPalace(ctx, c, ci, s);
    });
    // 掘っている最中の部屋:土くずが舞う(update で出す)
  }
  floorAt(c, x) {
    const f = caveFloor(this.cavity, x, this.pileFloor(c, x) - 2);
    return f ?? this.pileFloor(c, x);
  }

  drawPiles(ctx, s, view, z) {
    const art = this.art;
    for (const p of this.piles) {
      const c = s.chambers[p.ci];
      if (!c || c.x + c.rx < view.x0 || c.x - c.rx > view.x1 || c.y + c.ry < view.y0 || c.y - c.ry > view.y1) continue;
      for (const g of p.grains) tileC(ctx, art, g.c, Math.round(g.x), Math.round(g.y), GRAIN_S * 1.25);
    }
    for (const g of this.falling) tileC(ctx, art, g.c, g.x, g.y, GRAIN_S * 1.25);
  }

  // キノコ畑:キノコのタイルを床に並べる
  drawFungus(ctx, c, ci, f) {
    const n = Math.round(2 + f * 9);
    for (let i = 0; i < n; i++) {
      const u = (hash(ci * 31 + i) - 0.5) * 1.5;
      const x = c.x + u * c.rx;
      const big = hash(ci * 7 + i * 3) < 0.25 + f * 0.4;
      const ref = hash(ci + i * 11) < 0.3 ? ['crit', 13] : hash(ci + i * 5) < 0.6 ? ['tiles', 129] : ['tiles', 128];
      tileAt(ctx, this.art, ref, Math.round(x), this.floorAt(c, x) + 1, big ? 1 : 0.5, hash(i + ci) < 0.5);
    }
  }
  // 蜜壺アリ:天井に逆さにつかまり、ふくらんだお腹(あめ玉)に蜜をためる
  drawHoney(ctx, c, ci, f) {
    const span = c.rx * 1.25;
    const n = clamp(Math.round(2 + f * 6), 2, Math.max(2, Math.floor(span / 16)));
    const step = span / n;
    const sp = this.sprites[this._species ?? 0];
    for (let i = 0; i < n; i++) {
      const x0 = c.x - span / 2 + step * (i + 0.5);
      const top = this.pileCeil(c, x0) + 1;
      const sc = 0.45 + f * 0.35 + hash(ci * 7 + i) * 0.15;
      if (sp) {
        ctx.save(); ctx.translate(Math.round(x0), Math.round(top)); ctx.scale(1, -1);
        if (i % 2) ctx.scale(-1, 1);
        ctx.drawImage(sp.img, 1 * ANT_FW, 0, ANT_FW, ANT_FH, -ANT_W / 2, -ANT_FH * ANT_S, ANT_W, ANT_FH * ANT_S);
        ctx.restore();
      }
      tileC(ctx, this.art, ['food', 9], Math.round(x0 + (i % 2 ? -1 : 1) * ANT_W * 0.3), Math.round(top + 6 + 9 * sc), sc);
    }
  }
  // 共生する甲虫
  drawBeetles(ctx, c, ci, n) {
    for (let i = 0; i < n; i++) {
      const t = this.time * 0.25 + i * 2.1 + ci;
      const x = c.x + Math.sin(t) * c.rx * 0.55;
      const hop = Math.abs(Math.cos(t)) > 0.15 && Math.sin(this.time * 8 + i) > 0 ? 1 : 0;
      tileAt(ctx, this.art, ['crit', 143], Math.round(x), this.floorAt(c, x) + 1 - hop, 1.25, Math.cos(t) > 0);
    }
  }
  drawPalace(ctx, c, ci, s) {
    const art = this.art;
    for (let i = 0; i < 7; i++) {
      const x = c.x + (i - 3) * c.rx * 0.22;
      tileAt(ctx, art, i % 3 === 1 ? ['tiles', 67] : ['tiles', 151], Math.round(x), this.floorAt(c, x) + 2, 0.75);
    }
    for (let i = 0; i < 3; i++) {
      const x = c.x + (i - 1) * c.rx * 0.55;
      this.drawAnt(ctx, s.species, x, this.floorAt(c, x), 1.8, 0, i % 2 === 0, 'idle', this.time * 3 + i);
    }
  }

  drawBrood(ctx, s, view) {
    const ns = this.byType.nursery ?? [];
    if (!ns.length) return;
    const ratio = this.agents.length / Math.max(1, s.ants);
    const show = Math.min(ns.length * 24, Math.ceil(s.brood * Math.max(ratio, 0.6)) + (s.brood > 0.5 ? 3 : 0));
    let i = 0;
    for (const ci of ns) {
      const c = s.chambers[ci];
      const vis = !(c.x + c.rx < view.x0 || c.x - c.rx > view.x1 || c.y + c.ry < view.y0 || c.y - c.ry > view.y1);
      for (let k = 0; k < 24 && i < show; k++, i++) {
        if (!vis) continue;
        const u = (hash(ci * 31 + k) - 0.5) * 1.5;
        const x = c.x + u * c.rx;
        const st = hash(k * 7 + ci);
        const kind = st < 0.4 ? 'egg' : st < 0.75 ? 'larva' : 'pupa';
        const sc = kind === 'egg' ? 0.4 : 0.55;
        tileAt(ctx, this.art, BROOD_ART[kind], Math.round(x), this.floorAt(c, x) + 2 - (k >= 12 ? 6 : 0), sc, k % 2 === 1);
      }
    }
  }

  drawQueen(ctx, s) {
    const q = this.byType.queen?.[0];
    if (q == null) return;
    const c = s.chambers[q];
    const x = c.x + Math.sin(this.time * 0.25) * c.rx * 0.25;
    const eggs = Math.min(10, Math.ceil(s.brood / 2));
    const ex = c.x + c.rx * 0.5;
    for (let i = 0; i < eggs; i++) tileAt(ctx, this.art, EGG, Math.round(ex + (i % 5) * 5 - 10), this.floorAt(c, ex) + 2 - Math.floor(i / 5) * 5, 0.35);
    this.drawAnt(ctx, s.species, x, this.floorAt(c, x), 1.7, 0, Math.sin(this.time * 0.25 + 1.57) > 0, 'idle', this.time * 0.8);
  }

  // アリ1匹。act: walk / idle / attack
  drawAnt(ctx, n, x, y, scale, rot, flip, act, anim) {
    const sp = this.sprites[n];
    if (!sp) return;
    let f;
    if (act === 'walk') f = 2 + (Math.floor(anim) % 2);
    else if (act === 'attack') f = Math.floor(anim * 1.5) % 2 ? 0 : 2;
    else f = Math.floor(anim * 0.5) % 5 === 0 ? 2 : 1;
    const s = ANT_S * scale;
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    if (rot) ctx.rotate(rot);
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(sp.img, f * ANT_FW, 0, ANT_FW, ANT_FH, -ANT_FW * s / 2, -(ANT_FH - 1) * s, ANT_FW * s, ANT_FH * s);
    ctx.restore();
  }

  drawAgents(ctx, s, z, view, surface) {
    this._species = s.species;
    // 遠くからでも見えるよう、画面で 10px より小さくしない
    const minScale = 10 / (ANT_W * z);
    for (const a of this.agents) {
      const onSurface = a.y < 4.5 && Math.abs(a.x) > 1.5;
      if (onSurface !== surface) continue;
      if (a.x < view.x0 - 30 || a.x > view.x1 + 30 || a.y < view.y0 - 30 || a.y > view.y1 + 30) continue;
      const sc = Math.max(a.scale, minScale);
      // 部屋の中を水平に歩くときは、マスの床に足をつける
      let y = a.y;
      if (!onSurface && Math.abs(a.rot) < 0.25) { const f = caveFloor(this.cavity, a.x, a.y - 3); if (f != null && Math.abs(f - a.y) < 8) y = f; }
      this.drawAnt(ctx, a.sprite, a.x, y, sc, a.rot, a.flip, a.act, a.anim);
      if (a.carry) {
        // 大顎でくわえた荷物
        const dir = a.flip ? 1 : -1;
        const L = ANT_W * sc * 0.5;
        const ox = Math.cos(a.rot) * dir * L - Math.sin(a.rot) * -4 * sc, oy = Math.sin(a.rot) * dir * L + Math.cos(a.rot) * -4 * sc;
        tileC(ctx, this.art, a.carry, Math.round(a.x + ox), Math.round(y + oy), (a.carry === SOIL_CLOD ? 0.3 : 0.42) * sc);
      }
    }
  }
}

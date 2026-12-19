// 見た目:巣の横断面、アリ一匹一匹の動き、貯蔵庫の粒の山
import { BUILDINGS, SPECIES } from './data.js';
import { buildRoutes, route, floorPoint, nestBounds, rng, CHAMBER_NAME } from './nest.js';
import { rates, bcount, grainTarget, STORE_SLOTS } from './game.js';

const ANT_W = 26;               // アリの長さ(ワールド座標)
const SKY_H = 300;              // 地表より上に見せる高さ
const DAY_LEN = 360;            // 昼夜の1周(秒)
const GRAIN = 5.2;              // 貯蔵の粒の大きさ

// ---- スプライト ----
// 素材: Ants sprite sheet (M.pandiarajan / itch.io)。assets/ants/<n>.png
// 行: 0 idle(4) / 1 walk(3) / 2 attack(3) / 3 dead(3) / 4 hurt(3)
export function loadSprites() {
  const sprites = {};
  const ps = [];
  for (let n = 1; n <= 10; n++) {
    const img = new Image();
    ps.push(new Promise((res) => {
      img.onload = () => { sprites[n] = { img, fw: img.width / 4, fh: img.height / 5 }; res(); };
      img.onerror = () => res();
    }));
    img.src = `assets/ants/${n}.png`;
  }
  return Promise.all(ps).then(() => sprites);
}

// 背景の素材: Kenney(CC0)と ambientCG(CC0)。assets/CREDITS.md 参照
const ENV_FILES = [
  ...['cloud1', 'cloud2', 'cloud3', 'cloud5', 'cloud7', 'sun', 'moon', 'bg_hills', 'bg_mountains',
    'bushOrange1', 'bushOrange2', 'bushOrange3', 'bushOrange4',
    'flower1', 'flower2', 'flower3', 'flower62', 'tree7', 'tree10', 'grass18', 'grass19', 'grass20', 'grass21',
    'bush49', 'bush50', 'bush51', 'bush52', 'rock56', 'rock57', 'rock58',
    'prey_bee_rest', 'prey_fly_rest', 'prey_ladybug_rest', 'prey_snail_rest', 'prey_worm_normal_rest', 'prey_worm_ring_rest',
  ].map((n) => [n, `assets/kenney/${n}.png`]),
  ...['cookie', 'bread', 'strawberry', 'cherries', 'apple_half', 'croissant', 'grapes', 'banana', 'cake', 'watermelon',
    'apple', 'donut_sprinkles', 'cheese_cut', 'corn', 'pear_half', 'orange', 'carrot', 'mushroom', 'honey', 'meat_raw', 'fish',
  ].map((n) => ['food_' + n, `assets/kenney/food_${n}.png`]),
  ['soil', 'assets/textures/soil.jpg'], ['tunnel', 'assets/textures/tunnel.jpg'], ['topsoil', 'assets/textures/topsoil.jpg'],
];
export function loadEnv() {
  const env = {};
  return Promise.all(ENV_FILES.map(([k, src]) => new Promise((res) => {
    const im = new Image();
    im.onload = () => { env[k] = im; res(); };
    im.onerror = () => res();
    im.src = src;
  }))).then(() => env);
}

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

// 地表に落ちている餌(Kenney Food Kit)と、その大きさ(半径・ワールド座標)
const FOODS = [
  ['cookie', 9], ['bread', 10], ['strawberry', 10], ['cherries', 11], ['carrot', 12], ['mushroom', 12], ['apple_half', 14],
  ['croissant', 15], ['grapes', 16], ['pear_half', 16], ['orange', 17], ['banana', 19], ['corn', 20], ['cheese_cut', 20],
  ['apple', 22], ['meat_raw', 22], ['donut_sprinkles', 24], ['fish', 26], ['cake', 28], ['watermelon', 34],
];
const FOOD_COLORS = {
  seed: ['#c08a4a', '#d19a55', '#a8743a', '#e0b070'],
  leaf: ['#7fb03f', '#6a9a30', '#98c650'],
  honey: ['#e7a91f', '#f2c14e', '#d48e10'],
  meat: ['#c8483a', '#d8604a', '#a8302a'],
  fungus: ['#efe8d6', '#ddd3b8', '#f8f4ea'],
  crumb: ['#f0d49a', '#e2c07a', '#f8e4b8'],
};

export class World {
  constructor(canvas, sprites, env = {}) {
    this.env = env;
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.sprites = sprites;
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
    this.soilPattern = null;
    this.toasts = [];
    this.makeSoilPattern();
  }

  makeSoilPattern() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const R = rng(7);
    for (let i = 0; i < 900; i++) {
      const v = R();
      g.fillStyle = v < 0.5 ? `rgba(0,0,0,${0.05 + R() * 0.12})` : `rgba(255,220,170,${0.03 + R() * 0.07})`;
      const s = 1 + R() * 2.2;
      g.fillRect(R() * 128, R() * 128, s, s);
    }
    this.soilPattern = this.ctx.createPattern(c, 'repeat');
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
  pileFloor(c, x) {
    const dx = (x - c.x) / c.rx;
    return c.y + c.ry * Math.sqrt(Math.max(0, 1 - dx * dx)) * 0.86;
  }
  pileCeil(c, x) {
    const dx = (x - c.x) / c.rx;
    return c.y - c.ry * Math.sqrt(Math.max(0, 1 - dx * dx)) * 0.55;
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
    const x = pile.x0 + col * GRAIN + GRAIN / 2;
    const fy = this.pileFloor(c, x);
    const y = fy - pile.cols[col] * GRAIN * 0.78 - GRAIN / 2;
    if (y < this.pileCeil(c, x) + 6) return false;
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
      if (r * tot <= acc) { const p = FOOD_COLORS[k]; return p[Math.floor(Math.random() * p.length)]; }
    }
    return FOOD_COLORS.seed[0];
  }
  // 粒を落とす先(空きのある最初の貯蔵庫)
  pileWithRoom(s) {
    for (const p of this.piles) {
      if (p.grains.length < STORE_SLOTS) return p;
    }
    return this.piles[this.piles.length - 1];
  }

  // ---- アリ ----
  visibleTarget(s) {
    const n = s.ants;
    const cap = [160, 420, 700][this.quality] ?? 420;
    if (n <= 60) return Math.floor(n);
    return Math.min(cap, Math.round(60 + 70 * Math.log2(n / 60 + 1)));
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
    const pts = route(s.chambers, this.routes.tunnels, a.at, target);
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
          a.path = [[a.x, a.y], [0, 0]];
          const down = route(chs, this.routes.tunnels, -1, st);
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
        const up = route(chs, this.routes.tunnels, a.at, -1);
        a.path = [[a.x, a.y], ...up, [x, 0]];
        a.pi = 0; a.at = -1; a.surfaceX = x;
        return;
      }
      case 'nurse': {
        const t = a.task === 'toQueen' ? this.pickOf('nursery') : 0;
        a.task = a.task === 'toQueen' ? 'toNursery' : 'toQueen';
        this.goTo(a, s, t, [this.chamberWander(s, t)]);
        a.carry = a.task === 'toNursery' ? '#f6f1e3' : null;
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
          a.carry = '#6b4a2e';
          const up = route(chs, this.routes.tunnels, a.at, -1);
          const x = (Math.random() < 0.5 ? -1 : 1) * (20 + Math.random() * this.moundR * 0.8);
          a.path = [[a.x, a.y], ...up, [x, -this.moundH(x) ]];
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
          a.path = [[a.x, a.y], [0, 0], ...route(chs, this.routes.tunnels, -1, front), ex];
          a.at = front; a.pi = 0;
        } else this.goTo(a, s, front, [ex]);
        return;
      }
      default: { // idle
        if (Math.random() < 0.3 || a.at < 0) {
          const t = Math.floor(Math.random() * chs.length);
          if (a.at === -1) {
            a.path = [[a.x, a.y], [0, 0], ...route(chs, this.routes.tunnels, -1, t), this.chamberWander(s, t)];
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
  moundH(x) {
    const r = this.moundR, d = Math.abs(x) / r;
    return d >= 1 ? 0 : r * 0.32 * (1 - d * d);
  }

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
          a.carry = a.role === 'soldier' ? FOOD_COLORS.meat[0] : a.role === 'farm' ? FOOD_COLORS.honey[1] : this.pickFoodColor(s);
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
      if (a.at === -1 && a.y <= 0.5) {
        const h = this.moundH(a.x);
        if (h > 0 && Math.abs(a.y) < h + 3) a.y = -h;
      }
    }

    // 落ちる粒
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const g = this.falling[i];
      g.vy += 260 * dt; g.x += g.vx * dt; g.y += g.vy * dt; g.vx *= 0.96;
      const c = s.chambers[g.pile.ci];
      if (!c) { this.falling.splice(i, 1); continue; }
      const col = clamp(Math.round((g.x - g.pile.x0) / GRAIN - 0.5), 0, g.pile.n - 1);
      const top = this.pileFloor(c, g.x) - g.pile.cols[col] * GRAIN * 0.78;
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
        this.particles.push({ x: g.x, y: g.y, vx: (Math.random() - 0.5) * 20, vy: -30, life: 0.6, c: g.c });
      }
    } else if (have < want - 40 && this.piles.length) {
      // 留守中に増えた分など:天井からこぼれ落ちる
      const n = Math.min(want - have - 40, Math.ceil(dt * 40));
      for (let i = 0; i < n; i++) {
        const p = this.pileWithRoom(s);
        const c = s.chambers[p.ci];
        const x = c.x + (Math.random() - 0.5) * c.rx * 0.5;
        this.falling.push({ x, y: c.y - c.ry * 0.5, vy: 0, vx: (Math.random() - 0.5) * 20, pile: p, c: this.pickFoodColor(s) });
      }
    }

    // 掘っている土
    if (this.digFlash > 0) this.digFlash -= dt;
    if (s.chambers.length < 170 && Math.random() < dt * 6) {
      const c = s.chambers[s.chambers.length - 1];
      if (c) this.particles.push({ x: c.x + (Math.random() - 0.5) * c.rx * 1.6, y: c.y + (Math.random() - 0.5) * c.ry, vx: (Math.random() - 0.5) * 30, vy: -20 - Math.random() * 20, life: 0.9, c: '#7a5636' });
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
        out.push({ x: side * (this.moundR + 40 + R() * (range - 40)), h: 0.7 + R() * 0.6, s: R() });
      }
      return out;
    };
    this.plants = place(Math.min(18, Math.ceil(bcount(s, 'aphid') / 3)));
    this.grasses = place(Math.min(26, Math.ceil(bcount(s, 'seed') / 4)));
    this.litter = place(Math.min(40, Math.ceil(bcount(s, 'litter') / 3)));
    const sap = bcount(s, 'sap');
    this.trees = sap ? [{ x: -range - 90, h: 1 }, ...(sap >= 25 ? [{ x: range + 110, h: 1.2 }] : []), ...(sap >= 75 ? [{ x: -range * 0.6 - 60, h: 0.8 }] : [])] : [];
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
  img(name) { const i = this.env?.[name]; return i && i.complete && i.naturalWidth ? i : null; }
  pattern(name, scale) {
    this._pat ??= {};
    if (this._pat[name]) return this._pat[name];
    const im = this.img(name);
    if (!im) return null;
    const p = this.ctx.createPattern(im, 'repeat');
    p.setTransform?.(new DOMMatrix().scale(scale));
    this._pat[name] = p;
    return p;
  }
  // 足もとを (x, y) に合わせて、高さ h で画像を置く
  sprite(ctx, name, x, y, h, flip = false, alpha = 1) {
    const im = this.img(name);
    if (!im) return false;
    const w = (im.naturalWidth / im.naturalHeight) * h;
    if (alpha < 1) ctx.globalAlpha = alpha;
    if (flip) { ctx.save(); ctx.translate(x, y); ctx.scale(-1, 1); ctx.drawImage(im, -w / 2, -h, w, h); ctx.restore(); }
    else ctx.drawImage(im, x - w / 2, y - h, w, h);
    if (alpha < 1) ctx.globalAlpha = 1;
    return true;
  }

  draw(s) {
    const cv = this.cv, ctx = this.ctx;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    }
    ctx.imageSmoothingQuality = 'high';
    const { x: cx, y: cy, z } = this.cam;
    const view = { x0: cx - W / 2 / z, x1: cx + W / 2 / z, y0: cy - H / 2 / z, y1: cy + H / 2 / z };
    this.view = view;
    const setW = () => ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (W / 2 - cx * z), dpr * (H / 2 - cy * z));

    const day = (Math.sin((this.time / DAY_LEN) * Math.PI * 2) + 1) / 2; // 1 = 昼
    this.daylight = day;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const gy = (0 - cy) * z + H / 2; // 画面上の地表の高さ
    if (gy > 0) this.drawSky(ctx, W, gy, day, z);

    setW();
    this.drawSoil(ctx, s, view);
    this.drawNest(ctx, s, view);
    this.drawSurface(ctx, s, view, z);

    // 貯蔵の粒(影 → 粒 → つや)
    for (const p of this.piles) {
      const c = s.chambers[p.ci];
      if (!c || c.x + c.rx < view.x0 || c.x - c.rx > view.x1 || c.y + c.ry < view.y0 || c.y - c.ry > view.y1) continue;
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      for (const g of p.grains) { ctx.beginPath(); ctx.ellipse(g.x + 0.6, g.y + 0.9, GRAIN * 0.66, GRAIN * 0.5, g.r, 0, 7); ctx.fill(); }
      for (const g of p.grains) {
        ctx.fillStyle = g.c;
        ctx.beginPath(); ctx.ellipse(g.x, g.y, GRAIN * 0.62, GRAIN * 0.48, g.r, 0, 7); ctx.fill();
      }
      if (z > 0.5) {
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        for (const g of p.grains) ctx.fillRect(g.x - 1.2, g.y - 1.4, 1.2, 0.9);
      }
    }
    for (const g of this.falling) { ctx.fillStyle = g.c; ctx.beginPath(); ctx.arc(g.x, g.y, GRAIN * 0.5, 0, 7); ctx.fill(); }
    for (const p of this.particles) { ctx.globalAlpha = clamp(p.life * 1.5, 0, 1); ctx.fillStyle = p.c; ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3); }
    ctx.globalAlpha = 1;

    this.drawBrood(ctx, s);
    this.drawQueen(ctx, s);
    this.drawAgents(ctx, s, z, view);

    // 夜の地表を暗く
    if (day < 0.6) {
      ctx.fillStyle = `rgba(10,15,40,${(0.6 - day) * 0.55})`;
      ctx.fillRect(view.x0 - 10, view.y0 - 10, view.x1 - view.x0 + 20, -view.y0 + 10);
    }
    // 部屋の名前(近づいたとき)
    if (z > 0.75) {
      ctx.font = '600 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (const c of s.chambers) {
        if (c.x < view.x0 - 80 || c.x > view.x1 + 80 || c.y < view.y0 - 60 || c.y > view.y1 + 60) continue;
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillText(CHAMBER_NAME[c.t] ?? '', c.x + 0.8, c.y - c.ry - 6 + 0.8);
        ctx.fillStyle = 'rgba(255,236,205,0.75)';
        ctx.fillText(CHAMBER_NAME[c.t] ?? '', c.x, c.y - c.ry - 6);
      }
    }
  }

  // 空(画面座標)。遠くの山と丘は Kenney の背景、ゆっくり横にずれる
  drawSky(ctx, W, gy, day, z) {
    const skyTop = mixColor('#0d1836', '#4f9de0', day), skyBot = mixColor('#2c3a64', '#cdeaf8', day);
    const sky = ctx.createLinearGradient(0, 0, 0, gy);
    sky.addColorStop(0, skyTop); sky.addColorStop(1, skyBot);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, gy);
    // 夕焼け
    const dusk = Math.max(0, 1 - Math.abs(day - 0.45) * 5);
    if (dusk > 0) {
      const g = ctx.createLinearGradient(0, gy * 0.4, 0, gy);
      g.addColorStop(0, 'rgba(255,140,80,0)'); g.addColorStop(1, `rgba(255,130,70,${dusk * 0.45})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, gy);
    }
    if (day < 0.45) {
      for (let i = 0; i < 90; i++) {
        const tw = 0.6 + 0.4 * Math.sin(this.time * 2 + i * 7);
        ctx.fillStyle = `rgba(255,255,255,${(0.45 - day) * 1.8 * tw})`;
        const sx = hash(i * 7 + 1) * W, sy = hash(i * 13 + 5) * Math.max(0, gy - 30);
        const r = hash(i * 3) < 0.15 ? 1.6 : 1;
        ctx.fillRect(sx, sy, r, r);
      }
    }
    // 太陽と月
    const ang = (this.time / DAY_LEN) * Math.PI * 2;
    const sunX = W / 2 + Math.cos(ang - Math.PI / 2) * W * 0.42, sunY = gy - Math.sin(ang) * gy * 0.8;
    const mX = W / 2 - Math.cos(ang - Math.PI / 2) * W * 0.42, mY = gy + Math.sin(ang) * gy * 0.8;
    if (sunY < gy) {
      const glow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 90);
      glow.addColorStop(0, 'rgba(255,240,180,0.55)'); glow.addColorStop(1, 'rgba(255,240,180,0)');
      ctx.fillStyle = glow; ctx.fillRect(sunX - 90, sunY - 90, 180, 180);
      if (!this.spriteScreen(ctx, 'sun', sunX, sunY, 64)) { ctx.fillStyle = '#ffe99a'; ctx.beginPath(); ctx.arc(sunX, sunY, 22, 0, 7); ctx.fill(); }
    }
    if (mY < gy) this.spriteScreen(ctx, 'moon', mX, mY, 46);
    // 遠くの山・丘(手前ほど速く動く)
    const layers = [['bg_mountains', 0.08, 0.62, 0.55], ['bg_hills', 0.18, 0.42, 0.85]];
    for (const [name, par, hk, alpha] of layers) {
      const im = this.img(name);
      if (!im) continue;
      const h = clamp(gy * hk, 40, 300), w = (im.naturalWidth / im.naturalHeight) * h;
      let x0 = -((this.cam.x * z * par) % w) - w;
      ctx.globalAlpha = alpha;
      for (let x = x0; x < W + w; x += w) ctx.drawImage(im, x, gy - h + 4, w, h);
      ctx.globalAlpha = 1;
    }
    // 夜は山も暗く
    ctx.fillStyle = `rgba(12,20,48,${(1 - day) * 0.55})`;
    ctx.fillRect(0, gy * 0.3, W, gy * 0.7);
    // 雲
    const clouds = ['cloud1', 'cloud2', 'cloud3', 'cloud5', 'cloud7'];
    for (let i = 0; i < 6; i++) {
      const speed = 5 + hash(i + 3) * 9;
      const span = W + 400;
      const sx = ((hash(i + 40) * span + this.time * speed - this.cam.x * z * 0.05) % span + span) % span - 200;
      const sy = 20 + hash(i + 90) * Math.max(10, gy * 0.42);
      const h = 40 + hash(i + 7) * 40;
      this.spriteScreen(ctx, clouds[i % clouds.length], sx, sy + h / 2, h, 0.55 + day * 0.4);
    }
  }
  spriteScreen(ctx, name, x, y, h, alpha = 1) {
    const im = this.img(name);
    if (!im) return false;
    const w = (im.naturalWidth / im.naturalHeight) * h;
    ctx.globalAlpha = alpha;
    ctx.drawImage(im, x - w / 2, y - h / 2, w, h);
    ctx.globalAlpha = 1;
    return true;
  }

  // 地中(写真の土のテクスチャ + 深さで暗く)
  drawSoil(ctx, s, view) {
    const deep = Math.max(view.y1, 300);
    const x0 = view.x0 - 10, w = view.x1 - view.x0 + 20;
    const pat = this.pattern('soil', 0.7);
    ctx.fillStyle = pat ?? '#4a2f1a';
    ctx.fillRect(x0, 0, w, deep + 10);
    if (!pat) { ctx.fillStyle = this.soilPattern; ctx.fillRect(x0, 0, w, deep + 10); }
    const maxY = Math.max(500, this.bounds?.maxY ?? 500);
    const g = ctx.createLinearGradient(0, 0, 0, maxY);
    g.addColorStop(0, 'rgba(60,35,15,0.05)');
    g.addColorStop(0.15, 'rgba(30,18,8,0.2)');
    g.addColorStop(0.6, 'rgba(20,12,10,0.45)');
    g.addColorStop(1, 'rgba(12,8,10,0.65)');
    ctx.fillStyle = g;
    ctx.fillRect(x0, 0, w, deep + 10);
    // 地層の境目
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 6;
    for (const ly of [maxY * 0.33, maxY * 0.66]) {
      if (ly < view.y0 || ly > view.y1) continue;
      ctx.beginPath();
      for (let x = Math.floor(x0 / 40) * 40; x <= x0 + w + 40; x += 40) {
        const yy = ly + Math.sin(x * 0.01) * 10 + hash(Math.floor(x / 40)) * 6;
        x === Math.floor(x0 / 40) * 40 ? ctx.moveTo(x, yy) : ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    this.drawStones(ctx, view);
    this.drawRoots(ctx, s, view);
    // 表土の帯
    const top = this.pattern('topsoil', 0.35);
    ctx.fillStyle = top ?? '#4f7d2c';
    ctx.fillRect(x0, -1, w, 12);
    const tg = ctx.createLinearGradient(0, -1, 0, 16);
    tg.addColorStop(0, 'rgba(60,110,30,0.35)'); tg.addColorStop(0.6, 'rgba(40,25,10,0.25)'); tg.addColorStop(1, 'rgba(40,25,10,0)');
    ctx.fillStyle = tg;
    ctx.fillRect(x0, -1, w, 17);
  }

  drawStones(ctx, view) {
    const G = 90;
    const gx0 = Math.floor(view.x0 / G), gx1 = Math.ceil(view.x1 / G);
    const gy0 = Math.max(0, Math.floor(view.y0 / G)), gy1 = Math.ceil(view.y1 / G);
    if ((gx1 - gx0) * (gy1 - gy0) > 2500) return;
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gy = gy0; gy <= gy1; gy++) {
        const h = hash(gx * 7919 + gy * 104729);
        if (h > 0.3) continue;
        const x = gx * G + hash(gx * 31 + gy * 17) * G, y = gy * G + hash(gx * 13 + gy * 37) * G + 16;
        const r = 3 + hash(gx + gy * 3) * 10;
        const base = h < 0.1 ? [140, 128, 112] : h < 0.2 ? [110, 92, 74] : [125, 105, 88];
        const sg = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r * 1.1);
        sg.addColorStop(0, `rgb(${base.map((v) => v + 50).join(',')})`);
        sg.addColorStop(1, `rgb(${base.map((v) => v - 50).join(',')})`);
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath(); ctx.ellipse(x + 1.5, y + 2, r, r * 0.72, h * 6, 0, 7); ctx.fill();
        ctx.fillStyle = sg;
        ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.72, h * 6, 0, 7); ctx.fill();
      }
    }
  }
  drawRoots(ctx, s, view) {
    ctx.lineCap = 'round';
    const root = (x, h, sd, w) => {
      ctx.strokeStyle = 'rgba(30,18,8,0.5)'; ctx.lineWidth = w + 1.5;
      const path = () => { ctx.beginPath(); ctx.moveTo(x, 4); ctx.quadraticCurveTo(x + (sd - 0.5) * 30, 30 * h, x + (sd - 0.5) * 24, 60 * h); };
      path(); ctx.stroke();
      ctx.strokeStyle = 'rgba(196,160,110,0.75)'; ctx.lineWidth = w; path(); ctx.stroke();
    };
    for (const p of [...(this.plants ?? []), ...(this.grasses ?? [])]) {
      if (p.x < view.x0 - 50 || p.x > view.x1 + 50) continue;
      root(p.x, p.h, p.s, 1.4);
      root(p.x + 3, p.h * 0.7, 1 - p.s, 1);
    }
    for (const t of this.trees ?? []) {
      for (let i = 0; i < 7; i++) {
        ctx.strokeStyle = 'rgba(30,18,8,0.55)'; ctx.lineWidth = 11 - i;
        const path = () => { ctx.beginPath(); ctx.moveTo(t.x, 0); ctx.quadraticCurveTo(t.x + (i - 3) * 40, 40 + i * 10, t.x + (i - 3) * 75, 120 + i * 20); };
        path(); ctx.stroke();
        ctx.strokeStyle = 'rgba(150,105,65,0.9)'; ctx.lineWidth = 8 - i; path(); ctx.stroke();
      }
    }
  }

  drawNest(ctx, s, view) {
    const chs = s.chambers;
    const tunnels = this.routes?.tunnels ?? [];
    // 大回廊・ネットワーク:巣の外へのびる長いトンネル
    const gal = bcount(s, 'gallery') + bcount(s, 'super') * 3;
    const extra = [];
    if (gal > 0 && chs.length > 4) {
      const n = Math.min(8, Math.ceil(gal / 15));
      const b = this.bounds;
      for (let i = 0; i < n; i++) {
        const c = chs[Math.floor(hash(i * 11 + 3) * chs.length)];
        const side = i % 2 ? 1 : -1;
        extra.push([[c.x, c.y + c.ry * 0.5], [side > 0 ? b.maxX + 400 : b.minX - 400, c.y + 30 + hash(i) * 60]]);
      }
    }
    const tunnelPath = () => {
      ctx.beginPath();
      for (const t of tunnels) {
        ctx.moveTo(t[0][0], t[0][1]);
        for (let i = 1; i < t.length; i++) ctx.lineTo(t[i][0], t[i][1]);
      }
      for (const t of extra) { ctx.moveTo(t[0][0], t[0][1]); ctx.lineTo(t[1][0], t[1][1]); }
    };
    const rooms = (grow) => {
      ctx.beginPath();
      for (const c of chs) { ctx.moveTo(c.x + c.rx + grow, c.y); ctx.ellipse(c.x, c.y, c.rx + grow, c.ry + grow, 0, 0, Math.PI * 2); }
    };
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // 掘った跡の縁(暗い土)
    ctx.strokeStyle = 'rgba(15,8,3,0.75)'; ctx.lineWidth = 29; tunnelPath(); ctx.stroke();
    ctx.fillStyle = 'rgba(15,8,3,0.75)'; rooms(6); ctx.fill();
    ctx.strokeStyle = 'rgba(70,45,25,0.9)'; ctx.lineWidth = 24; tunnelPath(); ctx.stroke();
    ctx.fillStyle = 'rgba(70,45,25,0.9)'; rooms(3); ctx.fill();
    // 中(踏み固められた明るい土)
    const tp = this.pattern('tunnel', 0.3);
    ctx.strokeStyle = tp ?? '#8d6c4c'; ctx.lineWidth = 19; tunnelPath(); ctx.stroke();
    // トンネルの陰と、真ん中の踏み跡
    ctx.strokeStyle = 'rgba(40,22,8,0.35)'; ctx.lineWidth = 19; tunnelPath(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,225,180,0.12)'; ctx.lineWidth = 8; tunnelPath(); ctx.stroke();
    ctx.fillStyle = tp ?? '#8d6c4c'; rooms(0); ctx.fill();
    for (const c of chs) {
      if (c.x + c.rx < view.x0 || c.x - c.rx > view.x1 || c.y + c.ry < view.y0 - 20 || c.y - c.ry > view.y1 + 20) continue;
      // まわりが暗く、真ん中が明るい(ほら穴の陰)
      const g = ctx.createRadialGradient(c.x, c.y + c.ry * 0.35, c.ry * 0.2, c.x, c.y, c.rx * 1.05);
      const warm = c.t === 'queen' ? 'rgba(255,190,110,0.22)' : c.t === 'palace' ? 'rgba(255,210,110,0.3)' : 'rgba(255,215,160,0.1)';
      g.addColorStop(0, warm); g.addColorStop(0.65, 'rgba(30,15,5,0.15)'); g.addColorStop(1, 'rgba(20,10,4,0.6)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(c.x, c.y, c.rx, c.ry, 0, 0, 7); ctx.fill();
      const tg = ctx.createLinearGradient(0, c.y - c.ry, 0, c.y + c.ry * 0.2);
      tg.addColorStop(0, 'rgba(15,8,3,0.5)'); tg.addColorStop(1, 'rgba(15,8,3,0)');
      ctx.fillStyle = tg;
      ctx.beginPath(); ctx.ellipse(c.x, c.y, c.rx, c.ry, 0, Math.PI, 0); ctx.fill();
      // 床の線
      ctx.strokeStyle = 'rgba(255,230,190,0.15)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(c.x, c.y, c.rx - 2, c.ry - 2, 0, 0.25, Math.PI - 0.25); ctx.stroke();
    }
    // 掘っている最中の部屋をちらっと光らせる
    if (this.digFlash > 0 && chs.length) {
      const c = chs[chs.length - 1];
      ctx.strokeStyle = `rgba(255,220,150,${this.digFlash / 3})`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(c.x, c.y, c.rx + 6, c.ry + 6, 0, 0, 7); ctx.stroke();
    }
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
  }

  drawFungus(ctx, c, ci, f) {
    const n = Math.round(6 + f * 34);
    for (let i = 0; i < n; i++) {
      const u = (hash(ci * 100 + i) - 0.5) * 1.6;
      const x = c.x + u * c.rx * 0.95;
      const fy = this.pileFloor(c, x);
      const r = 4 + hash(ci * 50 + i) * 6 * (0.5 + f);
      const y = fy - r * 0.6 - hash(i * 3 + ci) * c.ry * 0.7 * f;
      const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r);
      g.addColorStop(0, '#fffdf4'); g.addColorStop(0.7, i % 3 ? '#e6dcc4' : '#d4c6a4'); g.addColorStop(1, '#a8987a');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
    // 菌糸のつぶつぶ
    ctx.fillStyle = 'rgba(255,255,240,0.7)';
    for (let i = 0; i < n * 2; i++) {
      const x = c.x + (hash(ci * 7 + i * 13) - 0.5) * c.rx * 1.4;
      ctx.fillRect(x, this.pileFloor(c, x) - hash(i + ci) * c.ry * 0.9 * f - 4, 1.2, 1.2);
    }
  }
  drawHoney(ctx, c, ci, f) {
    const n = Math.round(2 + f * 9);
    for (let i = 0; i < n; i++) {
      const x = c.x + (i / Math.max(1, n - 1) - 0.5) * c.rx * 1.4;
      const cy = this.pileCeil(c, x) + 3;
      const r = 5 + hash(ci + i * 9) * 4 + f * 3;
      ctx.strokeStyle = '#2a1a0c'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x, cy - 2); ctx.lineTo(x, cy + 4); ctx.stroke();
      const g = ctx.createRadialGradient(x - r * 0.35, cy + 4 + r - r * 0.35, 1, x, cy + 4 + r, r);
      g.addColorStop(0, '#fff2b0'); g.addColorStop(0.4, '#f5b83a'); g.addColorStop(1, '#a8600a');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, cy + 4 + r, r, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath(); ctx.ellipse(x - r * 0.35, cy + 4 + r * 0.6, r * 0.22, r * 0.14, -0.6, 0, 7); ctx.fill();
    }
  }
  drawBeetles(ctx, c, ci, n) {
    for (let i = 0; i < n; i++) {
      const t = this.time * 0.3 + i * 2 + ci;
      const x = c.x + Math.sin(t) * c.rx * 0.55;
      const y = this.pileFloor(c, x) - 2;
      if (this.sprite(ctx, 'prey_ladybug_rest', x, y + 2, 16, Math.cos(t) > 0)) continue;
      ctx.fillStyle = '#2b2440';
      ctx.beginPath(); ctx.ellipse(x, y - 4, 11, 7, 0, 0, 7); ctx.fill();
    }
  }
  drawPalace(ctx, c, ci, s) {
    const g = ctx.createRadialGradient(c.x, c.y, 4, c.x, c.y, c.rx);
    g.addColorStop(0, 'rgba(255,210,100,0.35)'); g.addColorStop(1, 'rgba(255,210,100,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(c.x, c.y, c.rx, c.ry, 0, 0, 7); ctx.fill();
    const sp = SPECIES[s.species];
    for (let i = 0; i < 3; i++) {
      const x = c.x + (i - 1) * c.rx * 0.55;
      this.drawAnt(ctx, sp.sprite, x, this.pileFloor(c, x) - 1, 1.9, 0, i % 2 === 0, 'idle', this.time * 3 + i, 1);
    }
  }

  drawSurface(ctx, s, view, z) {
    // アリ塚(掘り出した土)
    const R = this.moundR;
    const mound = () => {
      ctx.beginPath();
      ctx.moveTo(-R - 6, 2);
      for (let i = 0; i <= 32; i++) { const x = -R + (i / 32) * 2 * R; ctx.lineTo(x, -this.moundH(x) + Math.sin(i * 2.3) * 0.8); }
      ctx.lineTo(R + 6, 2);
      ctx.closePath();
    };
    ctx.fillStyle = this.pattern('tunnel', 0.3) ?? '#7a5532'; mound(); ctx.fill();
    const mg = ctx.createLinearGradient(-R, -R * 0.35, R * 0.6, 4);
    mg.addColorStop(0, 'rgba(255,235,200,0.25)'); mg.addColorStop(0.5, 'rgba(60,35,15,0.15)'); mg.addColorStop(1, 'rgba(30,15,5,0.55)');
    ctx.fillStyle = mg; mound(); ctx.fill();
    // 運び出された土の粒
    for (let i = 0; i < Math.min(400, R * 3); i++) {
      const x = (hash(i * 5 + 1) - 0.5) * 2 * R;
      const y = -this.moundH(x) * hash(i * 7 + 2) * 0.96;
      ctx.fillStyle = i % 3 ? 'rgba(45,25,10,0.45)' : 'rgba(235,210,170,0.35)';
      ctx.fillRect(x, y, 1 + hash(i) * 1.2, 1 + hash(i * 9) * 1.2);
    }
    // 入口の穴
    const eh = -this.moundH(0) + 3;
    const eg = ctx.createRadialGradient(0, eh, 1, 0, eh, 11);
    eg.addColorStop(0, '#000'); eg.addColorStop(0.7, '#1a0e05'); eg.addColorStop(1, 'rgba(26,14,5,0)');
    ctx.fillStyle = eg;
    ctx.beginPath(); ctx.ellipse(0, eh, 12, 6.5, 0, 0, 7); ctx.fill();

    // 木(樹液の採取場)は奥に
    for (const t of this.trees ?? []) {
      if (t.x < view.x0 - 300 || t.x > view.x1 + 300) continue;
      const H = 380 * t.h;
      if (!this.sprite(ctx, t.h > 1 ? 'tree10' : 'tree7', t.x, 4, H)) {
        ctx.fillStyle = '#5a3d22'; ctx.fillRect(t.x - 16, -H * 0.7, 32, H * 0.7);
      }
      // 樹液
      ctx.fillStyle = 'rgba(240,160,30,0.85)';
      ctx.beginPath(); ctx.ellipse(t.x + 6, -H * 0.18, 4, 7, 0, 0, 7); ctx.fill();
    }

    // 地表一面の草花(場所ごとに決まった絵)
    const G = z < 0.25 ? 60 : z < 0.5 ? 34 : 22;
    const gx0 = Math.floor(view.x0 / G), gx1 = Math.ceil(view.x1 / G);
    if (gx1 - gx0 < 900) {
      for (let i = gx0; i <= gx1; i++) {
        const x = i * G + hash(i * 3 + 1) * G * 0.8;
        if (Math.abs(x) < R + 6) continue;
        const h = hash(i * 17 + 5);
        const sw = Math.sin(this.time * 1.3 + i) * 0.04;
        ctx.save(); ctx.translate(x, 3); ctx.rotate(sw);
        if (h < 0.035) this.sprite(ctx, 'flower' + [1, 2, 3, 62][i & 3], 0, 0, 26);
        else if (h < 0.06) this.sprite(ctx, 'rock' + (56 + (i % 3)), 0, 3, 12);
        else if (h < 0.08 && Math.abs(x) > R + 120) this.sprite(ctx, 'bush' + (49 + (i % 4)), 0, 0, 24);
        else this.sprite(ctx, 'grass' + (18 + (i % 4)), 0, 0, 10 + hash(i * 7) * 9, h > 0.55);
        ctx.restore();
      }
    }
    // 落ち葉(落ち葉の採餌路)
    for (const l of this.litter ?? []) {
      if (l.x < view.x0 - 30 || l.x > view.x1 + 30) continue;
      this.sprite(ctx, 'bushOrange' + (1 + Math.floor(l.s * 4)), l.x, 3, 12 * l.h, l.s > 0.5);
    }
    // 種をつけた草(種子の集積所)
    for (const g of this.grasses ?? []) {
      if (g.x < view.x0 - 30 || g.x > view.x1 + 30) continue;
      const h = 48 * g.h, sway = Math.sin(this.time + g.x) * 0.05;
      ctx.save(); ctx.translate(g.x, 3); ctx.rotate(sway);
      this.sprite(ctx, g.s > 0.5 ? 'grass20' : 'grass21', 0, 0, h);
      ctx.fillStyle = '#d9b260';
      for (let k = 0; k < 7; k++) {
        ctx.beginPath(); ctx.ellipse((k % 2 ? 3 : -3), -h + 2 + k * 4, 2.4, 4, k % 2 ? 0.5 : -0.5, 0, 7); ctx.fill();
      }
      ctx.restore();
    }
    // アブラムシのいる草花(アブラムシ牧場)
    for (const p of this.plants ?? []) {
      if (p.x < view.x0 - 40 || p.x > view.x1 + 40) continue;
      const h = 64 * p.h, sway = Math.sin(this.time * 0.8 + p.x) * 0.04;
      ctx.save(); ctx.translate(p.x, 3); ctx.rotate(sway);
      this.sprite(ctx, 'flower' + [1, 2, 3, 62][Math.floor(p.s * 4)], 0, 0, h);
      ctx.fillStyle = '#b7ec5e';
      for (let k = 0; k < 8; k++) {
        const yy = -h * (0.18 + k * 0.07);
        ctx.beginPath(); ctx.ellipse(1.5 + Math.sin(k) * 1.2, yy, 2.4, 1.8, 0.3, 0, 7); ctx.fill();
      }
      ctx.restore();
    }
    // 地表の餌
    for (const f of this.foods) {
      if (f.x < view.x0 - 60 || f.x > view.x1 + 60) continue;
      const k = clamp(f.amount, 0.3, 1);
      const sz = f.r * 2 * (0.55 + 0.45 * k);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.ellipse(f.x, 3, sz * 0.4, 2.5, 0, 0, 7); ctx.fill();
      if (!this.sprite(ctx, 'food_' + f.kind, f.x, 6, sz)) {
        ctx.fillStyle = '#d9a050'; ctx.beginPath(); ctx.arc(f.x, -sz / 2, sz / 2, 0, 7); ctx.fill();
      }
    }
    // 大物の獲物
    if (s.prey) {
      const p = s.prey;
      const k = 1 - p.t / p.dur;
      const name = { 'バッタ': 'prey_fly_rest', 'イモムシ': 'prey_worm_normal_rest', 'セミ': 'prey_bee_rest',
        'カブトムシの幼虫': 'prey_worm_ring_rest', 'トンボ': 'prey_fly_rest', 'ミミズ': 'prey_snail_rest' }[p.name] ?? 'prey_bee_rest';
      const wob = Math.sin(this.time * 9) * 0.06 * k;
      ctx.save(); ctx.translate(p.x, 4); ctx.rotate(wob);
      this.sprite(ctx, name, 0, 0, 44 * (0.55 + 0.45 * k), p.side > 0);
      ctx.restore();
    }
  }

  drawBrood(ctx, s) {
    const ns = this.byType.nursery ?? [];
    if (!ns.length) return;
    const ratio = this.agents.length / Math.max(1, s.ants);
    const show = Math.min(ns.length * 22, Math.ceil(s.brood * Math.max(ratio, 0.6)) + (s.brood > 0.5 ? 2 : 0));
    let i = 0;
    for (const ci of ns) {
      const c = s.chambers[ci];
      for (let k = 0; k < 22 && i < show; k++, i++) {
        const u = (hash(ci * 31 + k) - 0.5) * 1.5;
        const x = c.x + u * c.rx;
        const y = this.pileFloor(c, x) - 3 - (k >= 11 ? 6 : 0);
        const stage = hash(k * 7 + ci) ;
        if (stage < 0.4) { // 卵
          ctx.fillStyle = '#fbf7ea'; ctx.beginPath(); ctx.ellipse(x, y, 2.6, 3.4, 0.3, 0, 7); ctx.fill();
        } else if (stage < 0.75) { // 幼虫
          ctx.fillStyle = '#f2e6c7'; ctx.beginPath(); ctx.ellipse(x, y - 1, 5.5, 3.6, Math.sin(this.time * 2 + k) * 0.2, 0, 7); ctx.fill();
          ctx.fillStyle = '#c9a97a'; ctx.fillRect(x - 5, y - 2, 1.5, 1.5);
        } else { // さなぎ
          ctx.fillStyle = '#d8b98a'; ctx.beginPath(); ctx.ellipse(x, y - 1, 6.5, 3.8, 0, 0, 7); ctx.fill();
          ctx.strokeStyle = 'rgba(80,50,20,0.4)'; ctx.lineWidth = 0.8;
          ctx.beginPath(); ctx.moveTo(x - 3, y - 4); ctx.lineTo(x - 3, y + 2); ctx.moveTo(x + 1, y - 4); ctx.lineTo(x + 1, y + 2); ctx.stroke();
        }
      }
    }
  }

  drawQueen(ctx, s) {
    const q = this.byType.queen?.[0];
    if (q == null) return;
    const c = s.chambers[q];
    const sp = SPECIES[s.species];
    const x = c.x + Math.sin(this.time * 0.25) * c.rx * 0.25;
    const y = this.pileFloor(c, x) - 1;
    // 卵
    ctx.fillStyle = '#fbf7ea';
    const eggs = Math.min(8, Math.ceil(s.brood / 2));
    for (let i = 0; i < eggs; i++) { ctx.beginPath(); ctx.ellipse(c.x + c.rx * 0.45 + (i % 4) * 5, this.pileFloor(c, c.x + c.rx * 0.45) - 3 - Math.floor(i / 4) * 5, 2.6, 3.4, 0.3, 0, 7); ctx.fill(); }
    this.drawAnt(ctx, sp.sprite, x, y, 2.3, 0, Math.sin(this.time * 0.25 + 1.57) > 0, 'idle', this.time * 2.5, 1);
  }

  // スプライト1枚(なければ自作の形)
  drawAnt(ctx, n, x, y, scale, rot, flip, act, anim, alpha) {
    const sp = this.sprites[n];
    const w = ANT_W * scale;
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    if (flip) ctx.scale(-1, 1);
    if (alpha < 1) ctx.globalAlpha = alpha;
    if (sp) {
      const row = act === 'idle' ? 0 : act === 'attack' ? 2 : 1;
      const frames = row === 0 ? 4 : 3;
      const f = Math.floor(anim) % frames;
      const h = w * (sp.fh / sp.fw);
      ctx.drawImage(sp.img, f * sp.fw, row * sp.fh, sp.fw, sp.fh, -w / 2, -h, w, h);
    } else {
      const col = SPECIES.find((x) => x.sprite === n)?.color ?? '#222';
      ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = w * 0.04;
      const leg = Math.sin(anim * 2) * w * 0.06;
      ctx.beginPath();
      for (let i = -1; i <= 1; i++) { ctx.moveTo(i * w * 0.12, -w * 0.18); ctx.lineTo(i * w * 0.2 + (i % 2 ? leg : -leg), 0); }
      ctx.moveTo(-w * 0.36, -w * 0.28); ctx.lineTo(-w * 0.5, -w * 0.48);
      ctx.stroke();
      ctx.beginPath(); ctx.ellipse(w * 0.25, -w * 0.22, w * 0.2, w * 0.13, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-w * 0.02, -w * 0.22, w * 0.12, w * 0.07, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-w * 0.3, -w * 0.25, w * 0.11, w * 0.1, 0, 0, 7); ctx.fill();
    }
    ctx.restore();
  }

  drawAgents(ctx, s, z, view) {
    const tiny = ANT_W * z < 7;  // 遠くからは点で描く
    for (const a of this.agents) {
      if (a.x < view.x0 - 30 || a.x > view.x1 + 30 || a.y < view.y0 - 30 || a.y > view.y1 + 30) continue;
      if (tiny) {
        const sp = SPECIES.find((x) => x.sprite === a.sprite) ?? SPECIES[s.species];
        ctx.fillStyle = sp.color;
        // 画面上で小さくなりすぎないように(最低 6px × 2.5px)
        const L = Math.max(ANT_W * a.scale * 0.8, 6 / z), T = Math.max(6, 2.5 / z);
        ctx.save(); ctx.translate(a.x, a.y - T / 2); ctx.rotate(a.rot);
        ctx.fillRect(-L / 2, -T / 2, L, T);
        if (a.carry) { ctx.fillStyle = a.carry; ctx.fillRect((a.flip ? 1 : -1) * L * 0.45 - T * 0.6, -T * 1.1, T * 1.2, T * 1.2); }
        ctx.restore();
        continue;
      }
      this.drawAnt(ctx, a.sprite, a.x, a.y, a.scale, a.rot, a.flip, a.act, a.anim, 1);
      if (a.carry) {
        // 大顎でくわえた荷物
        const dir = a.flip ? 1 : -1;
        const ox = Math.cos(a.rot) * dir * ANT_W * a.scale * 0.5, oy = Math.sin(a.rot) * dir * ANT_W * a.scale * 0.5;
        ctx.fillStyle = a.carry;
        ctx.beginPath(); ctx.arc(a.x + ox, a.y + oy - 7 * a.scale, a.role === 'nurse' ? 2.8 : 3.6 * a.scale, 0, 7); ctx.fill();
      }
    }
  }
}

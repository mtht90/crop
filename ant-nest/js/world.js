// 見た目:巣の横断面、アリ一匹一匹の動き、貯蔵庫の粒の山
import { BUILDINGS, SPECIES } from './data.js';
import { buildRoutes, route, floorPoint, nestBounds, rng, CHAMBER_NAME, chamberFloor } from './nest.js';
import { hash as hashP, foodSprite, drawPrey } from './paint.js';
import { drawSoilBase, buildCavityLayer } from './terrain.js';
import { drawSky, surfaceY, drawGround, drawBlades, moundProfile, drawMound, drawCached, aphidPlant, seedGrass, fallenLeaf, drawTrunk } from './surface.js';
import { rates, bcount, grainTarget, STORE_SLOTS } from './game.js';

const ANT_W = 22;               // アリの長さ(ワールド座標)
const SKY_H = 300;              // 地表より上に見せる高さ
const DAY_LEN = 360;            // 昼夜の1周(秒)
const GRAIN = 5.2;              // 貯蔵の粒の大きさ

// ---- スプライト ----
// 素材: Ants sprite sheet (M.pandiarajan / itch.io)。assets/ants/<n>.png
// 行: 0 idle(4) / 1 walk(3) / 2 attack(3) / 3 dead(3) / 4 hurt(3)
// 暗い穴の中でも体の形が読めるよう、ふちに淡い光をのせた版を作っておく
// 黒いアリは灰色がかって見えるので、締めてつやを出す
function rimLit(img, n) {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d');
  const tone = document.createElement('canvas');
  tone.width = img.width; tone.height = img.height;
  const tg = tone.getContext('2d');
  tg.filter = n === 10 || n === 5 ? 'brightness(0.85) contrast(1.3) sepia(0.2)' : 'contrast(1.2) saturate(1.2)';
  tg.drawImage(img, 0, 0);
  g.shadowColor = 'rgba(255,214,160,0.6)'; g.shadowBlur = 3;
  g.drawImage(tone, 0, 0);
  g.shadowColor = 'transparent';
  g.drawImage(tone, 0, 0);
  return c;
}
export function loadSprites() {
  const sprites = {};
  const ps = [];
  for (let n = 1; n <= 10; n++) {
    const img = new Image();
    ps.push(new Promise((res) => {
      img.onload = () => { sprites[n] = { img: rimLit(img, n), fw: img.width / 4, fh: img.height / 5 }; res(); };
      img.onerror = () => res();
    }));
    img.src = `assets/ants/${n}.png`;
  }
  return Promise.all(ps).then(() => sprites);
}

// 写真の質感: ambientCG(CC0)。assets/CREDITS.md 参照
const ENV_FILES = [['soil', 'assets/textures/soil.jpg']];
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

// 地表に落ちている餌(paint.js で描く)と、その大きさ(半径・ワールド座標)
const FOODS = [
  ['crumb', 7], ['seed', 8], ['honeydew', 6], ['berry', 9], ['leaf', 12], ['fly', 11], ['grape', 13],
  ['apple', 16], ['strawberry', 16], ['cookie', 18], ['beetle', 17], ['cicada', 22], ['cake', 28],
];
const FOOD_COLORS = {
  seed: ['#b07a40', '#c48d4e', '#9a6634', '#d6a868'],
  leaf: ['#7d8c3a', '#6b7a32', '#8f9a48'],
  honey: ['#d99a2b', '#e8b54a', '#c07f18'],
  meat: ['#8a3a2a', '#a04a34', '#73301f'],
  fungus: ['#efe8d6', '#ddd3b8', '#f8f4ea'],
  crumb: ['#e2c48a', '#d4b070', '#ecd3a0'],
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
    const yAt = (cc) => this.pileFloor(c, pile.x0 + cc * GRAIN + GRAIN / 2) - pile.cols[cc] * GRAIN * 0.78 - GRAIN / 2;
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
      if (r * tot <= acc) { const p = FOOD_COLORS[k]; return p[Math.floor(Math.random() * p.length)]; }
    }
    return FOOD_COLORS.seed[0];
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
  hole() { return [0, -moundProfile(this.moundR, 0) + 1]; }
  moundH(x) { return Math.max(moundProfile(this.moundR, x), -surfaceY(x)); }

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
        p.full = false;
        this.particles.push({ x: g.x, y: g.y, vx: (Math.random() - 0.5) * 20, vy: -30, life: 0.6, c: g.c });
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
        out.push({ x: side * (this.moundR + 40 + R() * (range - 40)), h: 0.7 + R() * 0.6, s: R(), v: Math.floor(R() * 4) });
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
      extra.push([[c.x, c.y + c.ry * 0.5], [side > 0 ? b.maxX + 60 : b.minX - 60, c.y + 30 + hash(i) * 60]]);
    }
    const bb = { minX: b.minX - 40, maxX: b.maxX + 40, maxY: b.maxY };
    this.cavity = { ...buildCavityLayer(s.chambers, this.routes.tunnels, bb, extra), key, extra };
    return this.cavity;
  }

  broodSprite(kind) {
    this._brood ??= {};
    if (this._brood[kind]) return this._brood[kind];
    const S = 48, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d');
    g.translate(S / 2, S / 2);
    const sh = (w) => { g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(1, 9, w, 3, 0, 0, 7); g.fill(); };
    if (kind === 'egg') {
      sh(6);
      const eg = g.createRadialGradient(-2, -3, 1, 0, 0, 10);
      eg.addColorStop(0, '#ffffff'); eg.addColorStop(0.6, '#f4efe0'); eg.addColorStop(1, '#c9c0a8');
      g.fillStyle = eg; g.beginPath(); g.ellipse(0, 1, 6, 8, 0.3, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.ellipse(-2, -3, 1.6, 2.4, 0.3, 0, 7); g.fill();
    } else if (kind === 'larva') {
      sh(12);
      for (let i = 6; i >= 0; i--) {
        const a = Math.PI * (0.1 + i * 0.13), x = Math.cos(a) * 9, y = 2 - Math.sin(a) * 7, r = 4.5 + (i < 2 ? 1.5 : 0);
        const lg = g.createRadialGradient(x - 1.5, y - 1.5, 0.5, x, y, r);
        lg.addColorStop(0, '#fffaf0'); lg.addColorStop(1, '#d8c8a0');
        g.fillStyle = lg; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      }
      g.fillStyle = '#b08a50'; g.beginPath(); g.arc(9, 0, 1.6, 0, 7); g.fill();
    } else {
      sh(12);
      const pg = g.createLinearGradient(0, -8, 0, 8);
      pg.addColorStop(0, '#f2dcae'); pg.addColorStop(1, '#a87e48');
      g.fillStyle = pg; g.beginPath(); g.ellipse(0, 1, 12, 7, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(110,70,30,0.35)'; g.lineWidth = 0.8;
      for (let i = -2; i <= 2; i++) { g.beginPath(); g.ellipse(i * 3.5, 1, 1.2, 6, 0, 0, 7); g.stroke(); }
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.ellipse(-3, -3, 6, 2, 0, 0, 7); g.fill();
    }
    this._brood[kind] = c;
    return c;
  }

  draw(s) {
    const cv = this.cv, ctx = this.ctx;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const { x: cx, y: cy, z } = this.cam;
    const view = { x0: cx - W / 2 / z, x1: cx + W / 2 / z, y0: cy - H / 2 / z, y1: cy + H / 2 / z };
    this.view = view;
    const setW = () => ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (W / 2 - cx * z), dpr * (H / 2 - cy * z));

    const day = (Math.sin((this.time / DAY_LEN) * Math.PI * 2) + 1) / 2; // 1 = 昼
    this.daylight = day;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const gy = (0 - cy) * z + H / 2;
    if (gy > 0) drawSky(ctx, W, gy, day, this.time, cx, z);

    setW();
    const maxY = Math.max(500, (this.bounds?.maxY ?? 500) + 150);
    drawSoilBase(ctx, view, maxY, this.img('soil'));
    drawGround(ctx, view);
    this.drawRoots(ctx, s, view);
    const cav = this.ensureCavity(s);
    ctx.drawImage(cav.cv, cav.x0, cav.y0, cav.W, cav.H);
    this.drawRooms(ctx, s, view);
    this.drawPiles(ctx, s, view, z);
    this.drawBrood(ctx, s, view);
    this.drawQueen(ctx, s);
    // 掘った土くず
    for (const p of this.particles) { ctx.globalAlpha = clamp(p.life * 1.5, 0, 1); ctx.fillStyle = p.c; ctx.fillRect(p.x - 1.2, p.y - 1.2, 2.4, 2.4); }
    ctx.globalAlpha = 1;
    // 地下のアリ
    this.drawAgents(ctx, s, z, view, false);

    // 地上
    if (view.y0 < 30) {
      for (const t of this.trees ?? []) if (t.x > view.x0 - 200 && t.x < view.x1 + 200) drawTrunk(ctx, t.x, view.y0, t.x > 0);
      for (const p of this.plants ?? []) {
        if (p.x < view.x0 - 150 || p.x > view.x1 + 150) continue;
        drawCached(ctx, aphidPlant(p.v), p.x, surfaceY(p.x) + 2, Math.sin(this.time * 0.9 + p.x) * 0.035, p.s > 0.5, p.h);
      }
      for (const g of this.grasses ?? []) {
        if (g.x < view.x0 - 100 || g.x > view.x1 + 100) continue;
        drawCached(ctx, seedGrass(g.v), g.x, surfaceY(g.x) + 2, Math.sin(this.time * 1.2 + g.x) * 0.05, g.s > 0.5, g.h);
      }
      drawMound(ctx, this.moundR);
      for (const l of this.litter ?? []) {
        if (l.x < view.x0 - 60 || l.x > view.x1 + 60) continue;
        drawCached(ctx, fallenLeaf(l.v), l.x, surfaceY(l.x) + 1, (l.s - 0.5) * 0.1, l.s > 0.5, 0.45 + l.h * 0.4);
      }
      drawBlades(ctx, view, this.time, this.moundR + 8, z);
      // 餌
      for (const f of this.foods) {
        if (f.x < view.x0 - 80 || f.x > view.x1 + 80) continue;
        const k = clamp(f.amount, 0.35, 1);
        const D = f.r * 2.6 * (0.6 + 0.4 * k);
        ctx.drawImage(foodSprite(f.kind), f.x - D / 2, surfaceY(f.x) + 2 - D * 0.78, D, D);
      }
      if (s.prey) {
        const p = s.prey;
        const kind = { 'バッタ': 'grasshopper', 'イモムシ': 'caterpillar', 'ミミズ': 'worm', 'カブトムシの幼虫': 'grub' }[p.name] ?? 'caterpillar';
        drawPrey(ctx, kind, p.x, surfaceY(p.x) + 3, 70, this.time, p.side > 0, 1 - p.t / p.dur * 0.7);
      }
      this.drawAgents(ctx, s, z, view, true);
      // 夜の地表
      if (day < 0.6) {
        ctx.fillStyle = `rgba(10,15,45,${(0.6 - day) * 0.6})`;
        ctx.fillRect(view.x0 - 10, view.y0 - 10, view.x1 - view.x0 + 20, -view.y0 + 12);
      }
    }
    // 地中の明るさ:深いほど少し暗く
    // 部屋の名前(近づいたとき)
    if (z > 0.8) {
      ctx.font = `600 ${(11 / z).toFixed(2)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      for (const c of s.chambers) {
        if (c.x < view.x0 - 80 || c.x > view.x1 + 80 || c.y < view.y0 - 60 || c.y > view.y1 + 60) continue;
        const y = c.y - c.ry - 6 / z;
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillText(CHAMBER_NAME[c.t] ?? '', c.x + 1 / z, y + 1 / z);
        ctx.fillStyle = 'rgba(255,236,205,0.7)'; ctx.fillText(CHAMBER_NAME[c.t] ?? '', c.x, y);
      }
    }
    // 周辺減光
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.hypot(W, H) * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  }

  drawRoots(ctx, s, view) {
    if (view.y0 > 260) return;
    ctx.lineCap = 'round';
    const root = (x, len, sd, w, seed) => {
      const R = rng(seed);
      let px = x, py = 2, ang = Math.PI / 2 + (sd - 0.5) * 0.8, ww = w;
      ctx.beginPath(); ctx.moveTo(px, py);
      const pts = [[px, py]];
      for (let i = 0; i < 10; i++) {
        ang += (R() - 0.5) * 0.6;
        px += Math.cos(ang) * len / 10; py += Math.sin(ang) * len / 10;
        pts.push([px, py]);
      }
      for (const [col, add] of [['rgba(20,10,4,0.55)', 1.6], ['#a8865c', 0], ['rgba(255,235,200,0.35)', -w * 0.55]]) {
        ctx.strokeStyle = col;
        for (let i = 1; i < pts.length; i++) {
          ctx.lineWidth = Math.max(0.4, ww * (1 - i / pts.length) + add);
          ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1]); ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
        }
      }
    };
    for (const p of [...(this.plants ?? []), ...(this.grasses ?? [])]) {
      if (p.x < view.x0 - 60 || p.x > view.x1 + 60) continue;
      root(p.x, 60 * p.h, p.s, 2.4, Math.round(p.x * 13));
      root(p.x + 2, 40 * p.h, 1 - p.s, 1.6, Math.round(p.x * 7) + 1);
    }
    for (const t of this.trees ?? []) {
      if (t.x < view.x0 - 400 || t.x > view.x1 + 400) continue;
      for (let i = 0; i < 6; i++) root(t.x + (i - 2.5) * 30, 200 + i * 30, i / 5, 18 - i * 1.5, i * 31 + 7);
    }
  }

  drawRooms(ctx, s, view) {
    const chs = s.chambers;
    // 掘っている最中の部屋をちらっと光らせる
    if (this.digFlash > 0 && chs.length) {
      const c = chs[chs.length - 1];
      const g = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, c.rx * 1.4);
      g.addColorStop(0, `rgba(255,220,160,${this.digFlash * 0.12})`); g.addColorStop(1, 'rgba(255,220,160,0)');
      ctx.fillStyle = g; ctx.fillRect(c.x - c.rx * 1.4, c.y - c.rx * 1.4, c.rx * 2.8, c.rx * 2.8);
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

  drawPiles(ctx, s, view, z) {
    for (const p of this.piles) {
      const c = s.chambers[p.ci];
      if (!c || c.x + c.rx < view.x0 || c.x - c.rx > view.x1 || c.y + c.ry < view.y0 || c.y - c.ry > view.y1) continue;
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      for (const g of p.grains) { ctx.beginPath(); ctx.ellipse(g.x + 0.7, g.y + 1, GRAIN * 0.66, GRAIN * 0.5, g.r, 0, 7); ctx.fill(); }
      for (const g of p.grains) {
        ctx.fillStyle = g.c;
        ctx.beginPath(); ctx.ellipse(g.x, g.y, GRAIN * 0.62, GRAIN * 0.48, g.r, 0, 7); ctx.fill();
      }
      if (z > 0.45) {
        ctx.fillStyle = 'rgba(255,255,255,0.32)';
        for (const g of p.grains) { ctx.beginPath(); ctx.ellipse(g.x - 0.9, g.y - 1, 1.1, 0.7, g.r, 0, 7); ctx.fill(); }
      }
    }
    for (const g of this.falling) { ctx.fillStyle = g.c; ctx.beginPath(); ctx.arc(g.x, g.y, GRAIN * 0.5, 0, 7); ctx.fill(); }
  }

  // キノコ畑:スポンジのような菌の苗床(部屋ごとに絵を作り置き)
  drawFungus(ctx, c, ci, f) {
    this._fungus ??= new Map();
    const lv = Math.round(f * 6);
    const key = ci + ':' + lv + ':' + Math.round(c.rx);
    let o = this._fungus.get(key);
    if (!o) {
      const k = 3, W = c.rx * 2.2, H = c.ry * 2.2;
      const cv = document.createElement('canvas'); cv.width = Math.ceil(W * k); cv.height = Math.ceil(H * k);
      const g = cv.getContext('2d');
      g.setTransform(k, 0, 0, k, W / 2 * k, H / 2 * k);
      const R = rng(ci * 97 + lv);
      const fl = c.ry * 0.6;          // 床(部屋の中心から)
      const hMax = c.ry * (0.45 + 0.9 * (lv / 6));
      const half = c.rx * (0.55 + 0.3 * (lv / 6));
      const top = (x) => { const u = x / half; return u * u >= 1 ? fl : fl - hMax * (1 - u * u) ** 0.6 * (0.92 + 0.08 * Math.sin(x * 0.4 + ci)); };
      const path = new Path2D();
      path.moveTo(-half, fl + 1);
      for (let x = -half; x <= half; x += 1.5) path.lineTo(x, top(x) + Math.sin(x * 1.3 + ci) * 0.8);
      path.lineTo(half, fl + 1); path.closePath();
      g.save();
      g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 6 * k; g.shadowOffsetY = 1.5 * k;
      const bg = g.createLinearGradient(0, fl - hMax, 0, fl);
      bg.addColorStop(0, '#e2d8bf'); bg.addColorStop(0.6, '#b8aa88'); bg.addColorStop(1, '#6f6248');
      g.fillStyle = bg; g.fill(path);
      g.restore();
      g.save(); g.clip(path);
      // スポンジの穴
      const n = Math.round(half * hMax * 0.22);
      for (let i = 0; i < n; i++) {
        const x = (R() * 2 - 1) * half, y = top(x) + R() * (fl - top(x));
        const r = 0.8 + R() ** 2 * 2.8;
        g.fillStyle = `rgba(70,58,40,${0.35 + R() * 0.35})`;
        g.beginPath(); g.ellipse(x, y, r, r * 0.75, 0, 0, 7); g.fill();
        g.fillStyle = 'rgba(255,250,235,0.45)';
        g.beginPath(); g.ellipse(x, y + r * 0.55, r * 0.9, r * 0.3, 0, 0, Math.PI); g.fill();
      }
      // 運びこまれた葉のかけら
      for (let i = 0; i < n * 0.25; i++) {
        const x = (R() * 2 - 1) * half, y = top(x) + R() * (fl - top(x)) * 0.8 + 1;
        g.fillStyle = ['#7c8a3c', '#9aa24c', '#6a6a2c', '#a88c44'][Math.floor(R() * 4)];
        g.save(); g.translate(x, y); g.rotate(R() * 3);
        g.beginPath(); g.moveTo(-2.2, 0); g.lineTo(0, -1.4); g.lineTo(2.4, 0.3); g.lineTo(0.2, 1.3); g.closePath(); g.fill();
        g.restore();
      }
      g.restore();
      // 菌のこぶ(白い粒のかたまり)と菌糸
      for (let i = 0; i < 10 + lv * 6; i++) {
        const x = (R() * 2 - 1) * half * 0.9, y = top(x) + R() * 4;
        for (let j = 0; j < 5; j++) {
          const px = x + (R() - 0.5) * 3, py = y + (R() - 0.5) * 2.5, r = 0.6 + R() * 0.7;
          g.fillStyle = '#fffdf4'; g.beginPath(); g.arc(px, py, r, 0, 7); g.fill();
        }
      }
      g.strokeStyle = 'rgba(255,255,245,0.35)'; g.lineWidth = 0.35;
      for (let i = 0; i < 40 + lv * 20; i++) {
        const x = (R() * 2 - 1) * half, y = top(x);
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (R() - 0.5) * 6, y - 3, x + (R() - 0.5) * 8, y - 1 - R() * 3); g.stroke();
      }
      o = { cv, W, H };
      this._fungus.set(key, o);
      if (this._fungus.size > 200) this._fungus.delete(this._fungus.keys().next().value);
    }
    ctx.drawImage(o.cv, c.x - o.W / 2, c.y - o.H / 2, o.W, o.H);
  }
  // 蜜壺アリ:天井にぶら下がり、ふくらんだお腹に蜜をためる
  drawHoney(ctx, c, ci, f) {
    const span = c.rx * 1.25;
    const n = clamp(Math.round(2 + f * 7), 2, Math.max(2, Math.floor(span / 9)));
    const step = span / n;
    for (let i = 0; i < n; i++) {
      const x0 = c.x - span / 2 + step * (i + 0.5);
      const top = this.pileCeil(c, x0) + 1.5;
      const r = Math.min(step * 0.48, 4 + f * 5 + hash(ci * 7 + i) * 2.5);
      const sw = Math.sin(this.time * 0.7 + i * 1.7) * 0.05;
      ctx.save(); ctx.translate(x0, top); ctx.rotate(sw);
      // 脚(天井をつかむ)
      ctx.strokeStyle = '#1a0f08'; ctx.lineWidth = 0.7; ctx.lineCap = 'round';
      ctx.beginPath();
      for (const s of [-1, 1]) { ctx.moveTo(0, 4); ctx.lineTo(s * 3.5, 1.5); ctx.lineTo(s * 4.5, 0); ctx.moveTo(0, 5); ctx.lineTo(s * 4, 4); ctx.lineTo(s * 5.5, 1); }
      ctx.stroke();
      // 頭と胸
      ctx.fillStyle = '#21140b';
      ctx.beginPath(); ctx.ellipse(0, 2.2, 1.9, 2.2, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, 5.8, 1.5, 2.2, 0, 0, 7); ctx.fill();
      // お腹(蜜で透ける)
      const by = 7.5 + r;
      const g = ctx.createRadialGradient(-r * 0.3, by - r * 0.35, r * 0.1, 0, by, r);
      g.addColorStop(0, '#fff2b0'); g.addColorStop(0.35, '#f5c04a'); g.addColorStop(0.8, '#c8780e'); g.addColorStop(1, '#7a3e06');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, by, r, 0, 7); ctx.fill();
      // 下側の透過光
      const g2 = ctx.createRadialGradient(r * 0.1, by + r * 0.55, 0, r * 0.1, by + r * 0.55, r * 0.6);
      g2.addColorStop(0, 'rgba(255,230,140,0.55)'); g2.addColorStop(1, 'rgba(255,230,140,0)');
      ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(0, by, r, 0, 7); ctx.fill();
      // 引きのばされた背板(黒い帯)
      ctx.strokeStyle = 'rgba(40,20,5,0.75)'; ctx.lineWidth = Math.max(0.5, r * 0.12);
      for (let k = 0; k < 3; k++) {
        const yy = by - r * 0.75 + k * r * 0.5;
        const hw = Math.sqrt(Math.max(0, r * r - (yy - by) ** 2)) * 0.55;
        ctx.beginPath(); ctx.ellipse(0, yy, hw, r * 0.12, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath(); ctx.ellipse(-r * 0.38, by - r * 0.42, r * 0.2, r * 0.12, -0.7, 0, 7); ctx.fill();
      ctx.restore();
    }
  }
  // 共生する甲虫
  drawBeetles(ctx, c, ci, n) {
    for (let i = 0; i < n; i++) {
      const t = this.time * 0.25 + i * 2.1 + ci;
      const x = c.x + Math.sin(t) * c.rx * 0.55;
      const y = this.pileFloor(c, x);
      const walk = Math.abs(Math.cos(t)) > 0.15;
      ctx.save(); ctx.translate(x, y); if (Math.cos(t) > 0) ctx.scale(-1, 1);
      // 影
      ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.ellipse(0, 0, 11, 2, 0, 0, 7); ctx.fill();
      // 脚
      ctx.strokeStyle = '#120a06'; ctx.lineWidth = 1; ctx.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        const ph = walk ? Math.sin(this.time * 9 + k * 2.1 + i) * 1.6 : 0;
        const bx = -5 + k * 5;
        ctx.beginPath(); ctx.moveTo(bx, -3); ctx.lineTo(bx - 2 + ph, -1); ctx.lineTo(bx - 3 + ph, 0); ctx.stroke();
      }
      // 触角
      ctx.beginPath(); ctx.moveTo(-12, -5); ctx.quadraticCurveTo(-15, -9, -17, -8); ctx.stroke();
      // 頭・前胸
      ctx.fillStyle = '#140c08';
      ctx.beginPath(); ctx.ellipse(-11.5, -4, 2.6, 2.3, 0, 0, 7); ctx.fill();
      const pg = ctx.createLinearGradient(0, -9, 0, -1);
      pg.addColorStop(0, '#5a4a36'); pg.addColorStop(0.5, '#2a1e14'); pg.addColorStop(1, '#0e0806');
      ctx.fillStyle = pg; ctx.beginPath(); ctx.ellipse(-7.5, -4.5, 3.6, 3.6, 0, 0, 7); ctx.fill();
      // 上ばね(金属のような光沢)
      const eg = ctx.createLinearGradient(0, -11, 0, -1);
      eg.addColorStop(0, '#7a6a3a'); eg.addColorStop(0.35, '#3c3a1c'); eg.addColorStop(1, '#0c0a04');
      ctx.fillStyle = eg; ctx.beginPath(); ctx.ellipse(2, -5, 9, 5.4, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(-6.5, -5.2); ctx.lineTo(10.5, -5); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,240,190,0.12)';
      for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.ellipse(2, -5, 8.5 - k, 5 - k * 1.3, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke(); }
      ctx.fillStyle = 'rgba(255,250,220,0.45)'; ctx.beginPath(); ctx.ellipse(0, -8.6, 5, 1.1, -0.05, 0, 7); ctx.fill();
      ctx.restore();
    }
  }
  drawPalace(ctx, c, ci, s) {
    const g = ctx.createRadialGradient(c.x, c.y, 4, c.x, c.y, c.rx);
    g.addColorStop(0, 'rgba(255,210,100,0.3)'); g.addColorStop(1, 'rgba(255,210,100,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(c.x, c.y, c.rx, c.ry, 0, 0, 7); ctx.fill();
    const sp = SPECIES[s.species];
    for (let i = 0; i < 3; i++) {
      const x = c.x + (i - 1) * c.rx * 0.55;
      this.drawAnt(ctx, sp.sprite, x, this.pileFloor(c, x) - 1, 1.9, 0, i % 2 === 0, 'idle', this.time * 3 + i, 1);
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
        const y = this.pileFloor(c, x) - 4 - (k >= 12 ? 6 : 0);
        const st = hash(k * 7 + ci);
        const kind = st < 0.4 ? 'egg' : st < 0.75 ? 'larva' : 'pupa';
        const S = kind === 'egg' ? 22 : 30;
        ctx.drawImage(this.broodSprite(kind), x - S / 2, y - S / 2, S, S);
      }
    }
  }

  drawQueen(ctx, s) {
    const q = this.byType.queen?.[0];
    if (q == null) return;
    const c = s.chambers[q];
    const sp = SPECIES[s.species];
    const x = c.x + Math.sin(this.time * 0.25) * c.rx * 0.25;
    const y = this.pileFloor(c, x);
    const eggs = Math.min(10, Math.ceil(s.brood / 2));
    const ex = c.x + c.rx * 0.5;
    for (let i = 0; i < eggs; i++) ctx.drawImage(this.broodSprite('egg'), ex + (i % 5) * 4 - 10, this.pileFloor(c, ex) - 14 - Math.floor(i / 5) * 5, 20, 20);
    // 女王のまわりの淡い光
    const g = ctx.createRadialGradient(x, y - 14, 2, x, y - 14, 60);
    g.addColorStop(0, 'rgba(255,220,150,0.18)'); g.addColorStop(1, 'rgba(255,220,150,0)');
    ctx.fillStyle = g; ctx.fillRect(x - 60, y - 74, 120, 120);
    this.drawAnt(ctx, sp.sprite, x, y, 2.4, 0, Math.sin(this.time * 0.25 + 1.57) > 0, 'idle', this.time * 2.5, 1, true);
  }

  // スプライト1枚(なければ自作の形)
  drawAnt(ctx, n, x, y, scale, rot, flip, act, anim, alpha, shadow) {
    const sp = this.sprites[n];
    const w = ANT_W * scale;
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    if (shadow) {
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath(); ctx.ellipse(0, 0, w * 0.45, w * 0.07, 0, 0, 7); ctx.fill();
    }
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

  drawAgents(ctx, s, z, view, surface) {
    // 遠くからでも見えるよう、画面で 9px より小さくしない
    const minScale = 9 / (ANT_W * z);
    const shadows = z > 0.5;
    for (const a of this.agents) {
      const onSurface = a.y < 4.5 && Math.abs(a.x) > 1.5;
      if (onSurface !== surface) continue;
      if (a.x < view.x0 - 30 || a.x > view.x1 + 30 || a.y < view.y0 - 30 || a.y > view.y1 + 30) continue;
      const sc = Math.max(a.scale, minScale);
      this.drawAnt(ctx, a.sprite, a.x, a.y, sc, a.rot, a.flip, a.act, a.anim, 1, shadows);
      if (a.carry) {
        // 大顎でくわえた荷物
        const dir = a.flip ? 1 : -1;
        const L = ANT_W * sc * 0.5;
        const ox = Math.cos(a.rot) * dir * L - Math.sin(a.rot) * -5 * sc, oy = Math.sin(a.rot) * dir * L + Math.cos(a.rot) * -5 * sc;
        const r = a.role === 'nurse' ? 2.2 * sc : 2.6 * sc;
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath(); ctx.ellipse(a.x + ox + 0.4 * sc, a.y + oy + 0.5 * sc, r * 1.15, r * 0.85, a.rot, 0, 7); ctx.fill();
        ctx.fillStyle = a.carry;
        ctx.beginPath(); ctx.ellipse(a.x + ox, a.y + oy, r * 1.1, r * 0.8, a.rot + 0.3, 0, 7); ctx.fill();
        if (z > 0.5) { ctx.fillStyle = 'rgba(255,250,235,0.5)'; ctx.beginPath(); ctx.ellipse(a.x + ox - r * 0.35, a.y + oy - r * 0.3, r * 0.4, r * 0.22, a.rot, 0, 7); ctx.fill(); }
      }
    }
  }
}

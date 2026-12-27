// ルールだけ(描画なし)。画面からも Node の自動対戦(sim.mjs)からも同じものを使う。
{
const W = 6, H = 6, COLORS = 4, HEAL = 3, ASH = 4; // 色 0〜2 は攻撃、3(みどり)は回復、4 は焦げ(なぞれない。隣で線を消すと一緒に消える)
const RULE = { maxHp: 100, min: 3, maxBombs: 6 };

// 敵は盤の丸に爆弾を付ける。every 秒ごとに count 個、fuse 秒で爆発して dmg
const ENEMIES = [
  { name: 'ふつう', note: '1個ずつ置く', hp: 130, every: 8, count: 1, fuse: 15, dmg: 19, how: 'inner', r: 30 },
  { name: 'かたまり', note: 'まとめて置く', hp: 200, every: 11, count: 3, fuse: 17, dmg: 16, how: 'cluster', r: 34 },
  { name: 'ばらまき', note: 'あちこちに置く', hp: 260, every: 10, count: 3, fuse: 18, dmg: 16, how: 'any', r: 26 },
  { name: 'どかん', note: '1個がとても痛い', hp: 300, every: 9, count: 1, fuse: 12, dmg: 46, how: 'any', r: 38 },
  { name: 'ぬし', note: '弱るほど早くなる', hp: 480, every: 10, count: 3, fuse: 16, dmg: 20, how: 'mix', r: 42, boss: true },
];
// 長いほど 1 個あたりが強くなる: 3個6 / 5個15 / 8個36 / 12個78
const power = n => n * (n + 1) / 2;
// 輪で返した爆弾のおまけ: 1個12 / 2個36 / 3個72
const throwOf = k => 12 * power(k);
const healOf = n => Math.round(power(n) * .45);

class Game {
  constructor(rand = Math.random) {
    this.rand = rand; this.hp = RULE.maxHp; this.stage = 0; this.clock = 0;
    this.best = 0; this.thrown = 0; this.hits = 0; this.over = null; this.chain = [];
    this.grid = Array.from({ length: W * H }, () => null);
    this.fill(); this.enter();
  }
  get enemy() { return ENEMIES[this.stage]; }
  enter() {
    this.ehp = this.enemy.hp; this.wait = 2.5; this.waitMax = 2.5; this.turn = 0;
    for (const p of this.grid) delete p.bomb;
  }
  get bombs() { return this.grid.flatMap((p, i) => p.bomb ? [i] : []); }
  // 敵が爆弾を置く。なぞっている途中の丸には置かない
  plant() {
    const e = this.enemy, how = e.how === 'mix' ? ['cluster', 'any'][this.turn++ % 2] : e.how, put = [];
    const inner = i => i % W > 0 && i % W < W - 1 && i >= W && i < W * (H - 1);
    const free = this.grid.map((p, i) => i).filter(i => !this.grid[i].bomb && this.grid[i].c !== ASH && !this.chain.includes(i));
    for (let k = Math.min(e.count, RULE.maxBombs - this.bombs.length); k > 0; k--) {
      let c = free.filter(i => !put.includes(i));
      if (how !== 'any') c = c.filter(inner);
      if (how === 'cluster' && put.length) c = c.filter(i => put.some(j => this.near(i, j)));
      if (!c.length) break;
      const i = c[this.rand() * c.length | 0]; put.push(i);
      this.grid[i].bomb = { t: e.fuse, max: e.fuse, dmg: e.dmg };
    }
    return put;
  }
  // 線にぐるっと囲まれた丸。外から縦横にたどって届かない所が「中」
  inside(chain = this.chain) {
    if (chain.length < 4) return [];
    const w = W + 2, h = H + 2, m = new Uint8Array(w * h), q = [0]; m[0] = 1;
    for (const i of chain) m[((i / W | 0) + 1) * w + i % W + 1] = 1;
    while (q.length) {
      const a = q.pop(), x = a % w;
      for (const b of [x ? a - 1 : -1, x < w - 1 ? a + 1 : -1, a - w, a + w]) if (b >= 0 && b < w * h && !m[b]) { m[b] = 1; q.push(b); }
    }
    const out = [];
    for (let i = 0; i < W * H; i++) if (!m[((i / W | 0) + 1) * w + i % W + 1]) out.push(i);
    return out;
  }
  near(a, b) { return a !== b && Math.abs(a % W - b % W) < 2 && Math.abs((a / W | 0) - (b / W | 0)) < 2; }
  // なぞりが i に来た。変化があれば true
  touch(i) {
    if (this.over) return false;
    const c = this.chain, last = c[c.length - 1];
    if (this.grid[i].c === ASH) return false;
    if (!c.length) { c.push(i); return true; }
    if (i === c[c.length - 2]) { c.pop(); return true; } // ひとつ戻る
    if (c.includes(i) || !this.near(i, last) || this.grid[i].c !== this.grid[c[0]].c) return false;
    c.push(i); return true;
  }
  release() {
    const c = this.chain; this.chain = [];
    if (this.over || c.length < RULE.min) return null;
    const n = c.length, color = this.grid[c[0]].c, inner = this.inside(c);
    const ash = this.grid.map((p, i) => i).filter(i => this.grid[i].c === ASH && !inner.includes(i) && c.some(j => this.near(i, j)));
    const gone = [...c, ...inner, ...ash];
    // 輪なら線の上と中の爆弾を投げ返す。輪でなければ線の上の爆弾を消すだけ
    const bombs = gone.filter(i => this.grid[i].bomb), thrown = inner.length ? bombs : [];
    const ev = { n, color, cells: c, inner, bombs, thrown, heal: 0, dmg: 0, back: throwOf(thrown.length), kill: false };
    if (color === HEAL) { ev.heal = Math.min(RULE.maxHp - this.hp, healOf(n)); this.hp += ev.heal; }
    else ev.dmg = power(n);
    this.ehp = Math.max(0, this.ehp - ev.dmg - ev.back);
    this.best = Math.max(this.best, n); this.thrown += thrown.length;
    for (const i of gone) this.grid[i] = null;
    this.fill();
    if (this.ehp <= 0) {
      ev.kill = true;
      if (this.stage === ENEMIES.length - 1) this.over = 'win';
      else { this.stage++; this.enter(); }
    }
    return ev;
  }
  step(dt) {
    if (this.over) return null;
    this.clock += dt;
    const ev = { boom: [], lost: 0, plant: [] };
    for (const i of this.bombs) {
      const p = this.grid[i]; p.bomb.t -= dt;
      if (p.bomb.t > 0) continue;
      this.hp = Math.max(0, this.hp - p.bomb.dmg); this.hits++; ev.boom.push([i, p.bomb.dmg]); delete p.bomb;
      if (this.chain.includes(i)) { ev.lost = this.chain.length; this.chain = []; }
      this.burn(i);
    }
    if (!this.hp) { this.over = 'lose'; return ev; }
    if ((this.wait -= dt) <= 0) {
      const e = this.enemy; ev.plant = this.plant();
      this.wait = this.waitMax = e.boss ? 7 + (e.every - 7) * this.ehp / e.hp : e.every;
    }
    return ev.boom.length || ev.plant.length ? ev : null;
  }
  // 爆発した丸と上下左右が焦げる(爆弾つきと、いまなぞっている丸は残す)
  burn(i) {
    for (let j = 0; j < W * H; j++) {
      const d = Math.abs(i % W - j % W) + Math.abs((i / W | 0) - (j / W | 0));
      if (d < 2 && !this.grid[j].bomb && !this.chain.includes(j)) this.grid[j].c = ASH;
    }
    if (this.biggest() < RULE.min) this.fill(true); // 手詰まりにはしない
  }
  // 落として補充。5個以上のかたまりが必ずどこかにある盤面にする
  fill(revive) {
    if (revive) this.grid = this.grid.map(p => p.c === ASH ? null : p);
    for (let x = 0; x < W; x++) {
      let to = H - 1;
      for (let y = H - 1; y >= 0; y--) {
        const p = this.grid[y * W + x];
        if (p) { this.grid[y * W + x] = null; this.grid[to-- * W + x] = p; }
      }
    }
    const fresh = this.grid.map((p, i) => p ? -1 : i).filter(i => i >= 0);
    const gap = {};
    for (const i of fresh) gap[i % W] = (gap[i % W] || 0) + 1;
    for (const i of fresh) this.grid[i] = { c: 0, y: (i / W | 0) - gap[i % W] }; // y は見た目の高さ
    for (let k = 0; k < 50; k++) {
      for (const i of fresh) this.grid[i].c = this.rand() * COLORS | 0;
      if (this.biggest() >= 5) break;
    }
  }
  biggest() {
    const seen = new Set(); let m = 0;
    for (let s = 0; s < W * H; s++) {
      if (seen.has(s) || this.grid[s].c === ASH) continue;
      const q = [s]; seen.add(s); let n = 0;
      while (q.length) {
        const a = q.pop(); n++;
        for (let b = 0; b < W * H; b++)
          if (!seen.has(b) && this.near(a, b) && this.grid[b].c === this.grid[a].c) { seen.add(b); q.push(b); }
      }
      m = Math.max(m, n);
    }
    return m;
  }
}
globalThis.Nazoru = { W, H, HEAL, ASH, RULE, ENEMIES, Game, power, throwOf };
}

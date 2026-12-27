// ルールだけ(描画なし)。画面からも Node の自動対戦(sim.mjs)からも同じものを使う。
{
const W = 6, H = 6, COLORS = 4, HEAL = 3; // 色 0〜2 は攻撃、3(みどり)は回復
const RULE = { maxHp: 100, min: 3, counterMin: 5, window: 0.9, counterMul: 2, stun: 1.5 };

// gauge(t) は 0→1 で攻撃。t は経過の割合
const steady = t => t;
const charge = t => t ** 2.6;                    // ずっと遅くて、最後に急に来る
const feint = t => t < .3 ? t * 2 : t < .72 ? .6 : .6 + (t - .72) / .28 * .4; // 途中で止まる
const ENEMIES = [
  { name: 'ふつう', note: 'まっすぐ来る', hp: 90, atk: 12, time: 9, curve: steady, r: 30 },
  { name: 'せっかち', note: '早いけど軽い', hp: 140, atk: 7, time: 5, curve: steady, r: 24 },
  { name: 'ためる', note: '最後に急に来る', hp: 190, atk: 18, time: 8, curve: charge, r: 34 },
  { name: 'きまぐれ', note: '途中で止まる', hp: 230, atk: 16, time: 7.5, curve: feint, r: 30 },
  { name: 'ぬし', note: '弱るほど早くなる', hp: 380, atk: 22, time: 9.5, curve: steady, r: 42, boss: true },
];
// 長いほど 1 個あたりが強くなる: 3個6 / 5個15 / 8個36 / 12個78
const power = n => n * (n + 1) / 2;
const healOf = n => Math.round(power(n) * .6);

class Game {
  constructor(rand = Math.random) {
    this.rand = rand; this.hp = RULE.maxHp; this.stage = 0; this.clock = 0;
    this.best = 0; this.counters = 0; this.hits = 0; this.over = null; this.chain = [];
    this.grid = Array.from({ length: W * H }, () => null);
    this.fill(); this.enter();
  }
  get enemy() { return ENEMIES[this.stage]; }
  enter() { this.ehp = this.enemy.hp; this.stun = 1; this.startAttack(); }
  startAttack() {
    this.t = 0;
    const e = this.enemy;
    this.time = e.boss ? 5 + (e.time - 5) * this.ehp / e.hp : e.time;
  }
  get gauge() { return this.enemy.curve(Math.min(1, this.t / this.time)); }
  get danger() { return this.stun <= 0 && this.time - this.t <= RULE.window; }

  near(a, b) { return a !== b && Math.abs(a % W - b % W) < 2 && Math.abs((a / W | 0) - (b / W | 0)) < 2; }
  // なぞりが i に来た。変化があれば true
  touch(i) {
    if (this.over) return false;
    const c = this.chain, last = c[c.length - 1];
    if (!c.length) { c.push(i); return true; }
    if (i === c[c.length - 2]) { c.pop(); return true; } // ひとつ戻る
    if (c.includes(i) || !this.near(i, last) || this.grid[i].c !== this.grid[c[0]].c) return false;
    c.push(i); return true;
  }
  release() {
    const c = this.chain; this.chain = [];
    if (this.over || c.length < RULE.min) return null;
    const n = c.length, color = this.grid[c[0]].c, counter = this.danger && n >= RULE.counterMin;
    const ev = { n, color, counter, cells: c, heal: 0, dmg: 0, kill: false };
    const mul = counter ? RULE.counterMul : 1;
    if (color === HEAL) { ev.heal = Math.min(RULE.maxHp - this.hp, healOf(n) * mul); this.hp += ev.heal; }
    else { ev.dmg = power(n) * mul; this.ehp = Math.max(0, this.ehp - ev.dmg); }
    this.best = Math.max(this.best, n);
    if (counter) { this.counters++; this.stun = RULE.stun; this.startAttack(); }
    for (const i of c) this.grid[i] = null;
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
    if (this.stun > 0) { this.stun -= dt; return null; }
    this.t += dt;
    if (this.t < this.time) return null;
    const lost = this.chain.length; this.chain = [];
    const dmg = this.enemy.atk;
    this.hp = Math.max(0, this.hp - dmg); this.hits++;
    if (!this.hp) this.over = 'lose';
    this.startAttack();
    return { hit: dmg, lost };
  }
  // 落として補充。5個以上のかたまりが必ずどこかにある盤面にする
  fill() {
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
      if (seen.has(s)) continue;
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
globalThis.Nazoru = { W, H, HEAL, RULE, ENEMIES, Game, power };
}

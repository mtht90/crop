// ゲームの中身(描画とは別): 壁の生成・移動、自機の回転、当たり判定、時間と段階
import { LEVELS, STAGES, stageIndexAt, type LevelDef } from './levels';
import { makePattern, travelLanes } from './patterns';

export interface Wall {
  lane: number;
  /** 生まれた時の辺の数 */
  n: number;
  /** 内側の縁までの距離(多角形の頂点方向の半径) */
  d: number;
  /** 厚み */
  t: number;
}

const TAU = Math.PI * 2;
export const CORE_R = 0.12;
export const PLAYER_R = 0.175;
/** 自機の当たり判定は先端付近の一点(半径方向に少し幅を持たせる) */
const HIT_IN = PLAYER_R - 0.006;
const HIT_OUT = PLAYER_R + 0.018;

const mod = (a: number, n: number) => ((a % n) + n) % n;

export class Game {
  level: LevelDef;
  walls: Wall[] = [];
  /** 今の辺の数 */
  n = 6;
  /** 表示上の辺の数(変形アニメーション用) */
  shownN = 6;
  /** 自機の角度(ワールド座標) */
  angle = -Math.PI / 2;
  time = 0;
  alive = true;
  /** 自機を持たない見本の動き(タイトル画面の背景) */
  demo: boolean;
  stage = 0;
  /** 画面の回転 */
  camAngle = 0;
  camDir = 1;
  camBoost = 0;
  private camTimer = 4;
  /** 最後に置いた行の内側の距離と、その行 */
  private frontier = 0;
  private lastMask: boolean[] | null = null;
  private lastT = 0;
  private pendingN = 0;
  private morph = 0;
  private morphFrom = 6;
  /** 段階が上がった瞬間など、描画・音に知らせる出来事 */
  events: string[] = [];
  /** 直前のフレームで自機が壁に押し止められたか */
  blocked = false;
  spawnDist = 2.4;
  /** 確認用: 当たっても死なない */
  god = false;
  /** 壁の速さの一時的な倍率(サージ) */
  surge = 1;
  private surgeTarget = 1;
  private surgeTimer = 7;
  private surgeHold = 0;
  private surgeDelay = 0;
  private surgeNext = 1;
  /** 画面の180度反転の残り角度 */
  private flipLeft = 0;
  private flipTimer = 9;
  /** 遠近のつぶれ具合(0〜1)。描画が使う */
  squash = 0;
  /** その回で初めて出た仕掛け(お知らせを1回だけ出すため) */
  private seen = new Set<string>();

  constructor(levelId: number, demo = false) {
    this.level = LEVELS[levelId];
    this.demo = demo;
    this.frontier = this.spawnDist + (demo ? 0 : 0.45);
    this.camDir = Math.random() < 0.5 ? 1 : -1;
  }

  /** 時間とともに速くなる倍率 */
  get speedMul(): number {
    const t = this.time;
    return Math.min(1.5, 1 + 0.22 * Math.min(1, t / 60) + 0.0025 * Math.max(0, t - 60));
  }
  /** サージを含まない壁の速さ */
  get baseWallSpeed(): number {
    return this.level.wallSpeed * this.speedMul;
  }
  get wallSpeed(): number {
    return this.baseWallSpeed * this.surge;
  }
  /** 自機の回転も壁と同じ割合で速くなる(間に合わなくならないように) */
  get turnSpeed(): number {
    return this.level.turnSpeed * this.speedMul;
  }
  /** 仕掛けが今の段階で有効か */
  on(m: keyof LevelDef['mech']): boolean {
    const at = this.level.mech[m];
    return at >= 0 && this.stage >= at;
  }
  private announce(name: string): void {
    if (this.seen.has(name)) return;
    this.seen.add(name);
    this.events.push('warn:' + name);
  }

  update(dt: number, dir: number): void {
    this.events.length = 0;
    if (!this.alive) {
      // 死んだ後も画面はゆっくり回り続ける
      this.camAngle += this.camDir * this.level.spin * 0.25 * dt;
      return;
    }
    this.time += dt;
    const st = stageIndexAt(this.time);
    if (st !== this.stage) {
      this.stage = st;
      this.events.push('stage');
      this.camBoost = 1;
      this.camDir *= -1;
    }

    // 画面の回転(ときどき向きが反転する)
    this.camTimer -= dt;
    if (this.camTimer <= 0) {
      this.camDir *= -1;
      this.camTimer = 3 + Math.random() * (7 - this.stage * 0.6);
      if (this.stage >= 2 && Math.random() < 0.35) this.camBoost = 0.8;
    }
    this.camBoost = Math.max(0, this.camBoost - dt * 0.9);
    const spin = this.level.spin * (1 + this.stage * 0.08) * (1 + this.camBoost * 1.6);
    this.camAngle += this.camDir * spin * dt;

    // サージ: ときどき壁が速く(または遅く)なる。始まる少し前に知らせる
    if (this.on('surge') && !this.demo) {
      this.surgeTimer -= dt;
      if (this.surgeHold > 0) {
        this.surgeHold -= dt;
        if (this.surgeHold <= 0) this.surgeTarget = 1;
      } else if (this.surgeDelay > 0) {
        // 予告から少し待って速さを変える
        this.surgeDelay -= dt;
        if (this.surgeDelay <= 0) {
          this.surgeTarget = this.surgeNext;
          this.surgeHold = 2.2 + Math.random() * 1.5;
          this.surgeTimer = this.surgeHold + 5 + Math.random() * 5;
        }
      } else if (this.surgeTimer <= 0) {
        const up = Math.random() < 0.6;
        this.surgeNext = up ? 1.3 : 0.7;
        this.surgeDelay = 0.8;
        this.events.push(up ? 'surgeUp' : 'surgeDown');
        this.announce('SURGE');
      }
      this.surge += (this.surgeTarget - this.surge) * Math.min(1, dt * 2.5);
    }

    // 画面の180度反転
    if (this.on('flip') && !this.demo) {
      this.flipTimer -= dt;
      if (this.flipTimer <= 0) {
        this.flipLeft = Math.PI;
        this.flipTimer = 6 + Math.random() * 6;
        this.events.push('flip');
        this.announce('FLIP');
      }
    }
    if (this.flipLeft > 0) {
      const k = Math.min(this.flipLeft, (Math.PI * dt) / 0.22);
      this.flipLeft -= k;
      this.camAngle += k * this.camDir;
    }

    // 遠近のつぶれ
    const sq = this.on('squash') ? 0.5 + 0.5 * Math.sin(this.time * 0.9) : 0;
    this.squash += (sq - this.squash) * Math.min(1, dt * 2);
    if (sq > 0.5) this.announce('WARP');

    // 辺の数の変形
    if (this.morph > 0) {
      this.morph = Math.max(0, this.morph - dt / 0.45);
      const k = 1 - this.morph;
      this.shownN = this.morphFrom + (this.n - this.morphFrom) * (k * k * (3 - 2 * k));
    }

    // 細かく区切って動かす(速い壁のすり抜けを防ぐ)
    const steps = Math.max(1, Math.ceil((this.wallSpeed * dt) / 0.02));
    const h = dt / steps;
    this.blocked = false;
    for (let s = 0; s < steps && this.alive; s++) this.step(h, dir);
  }

  private step(dt: number, dir: number): void {
    const v = this.wallSpeed;
    for (const w of this.walls) w.d -= v * dt;
    this.frontier -= v * dt;
    this.walls = this.walls.filter((w) => w.d + w.t > CORE_R * 0.6);

    // 新しいパターンを置く
    if (this.pendingN) {
      if (this.walls.length === 0) {
        this.morphFrom = this.shownN;
        this.n = this.pendingN;
        this.pendingN = 0;
        this.morph = 1;
        this.lastMask = null;
        this.frontier = this.spawnDist + 0.2;
        this.events.push('morph');
      }
    } else {
      while (this.frontier < this.spawnDist) this.placePattern();
    }

    if (this.demo) return;

    if (this.hits(this.angle) && !this.god) {
      this.alive = false;
      this.events.push('death');
      return;
    }
    if (dir !== 0) {
      const next = this.angle + dir * this.turnSpeed * dt;
      if (this.hits(next)) this.blocked = true;
      else this.angle = next;
    }
  }

  private placePattern(): void {
    const L = this.level;
    // 後半は辺の数が変わることがある
    if (this.on('morph') && this.lastMask && Math.random() < 0.12) {
      const choices = [5, 6, 7].filter((x) => x !== this.n);
      this.pendingN = choices[Math.floor(Math.random() * choices.length)];
      this.frontier = this.spawnDist + 10;
      return;
    }
    // 段階が上がるほど難しいパターンが出やすい
    const unlocked = Math.min(L.patterns.length, 4 + this.stage + L.id);
    const pool = L.patterns.slice(0, unlocked);
    let name = pool[Math.floor(Math.random() * pool.length)];
    if (this.on('fork') && Math.random() < 0.25) {
      name = 'fork';
      this.announce('FORK');
    }
    const rows = makePattern(name, this.n, Math.random);

    // サージで速くなっても間に合うよう、間隔は最大の速さで計算する
    const v = this.baseWallSpeed * (this.on('surge') ? 1.3 : 1);
    const w = this.turnSpeed;
    const laneAng = TAU / this.n;
    const baseT = 0.05 + v * 0.04;
    const stageTight = 1 - Math.min(0.15, this.stage * 0.03);
    let pillar: number | null = null;
    let firstD = 0;
    let first = true;
    for (const row of rows) {
      if (row.thick === -1) {
        pillar = row.mask.findIndex((x) => x);
        continue;
      }
      const t = baseT * (row.thick ?? 1);
      let d: number;
      if (!this.lastMask) {
        d = this.frontier;
      } else {
        const travel = first
          ? Math.max(travelLanes(this.lastMask, row.mask), row.travel ?? 0)
          : row.travel ?? travelLanes(this.lastMask, row.mask);
        // レーンの端から端へ動く分の余裕(+0.4レーン)を足す
        const lanes = travel > 0 ? travel + 0.4 : 0;
        const time = ((lanes * laneAng) / w) * 1.08 + L.reaction * stageTight + (row.extra ?? 0) + (first ? 0.3 * stageTight : 0);
        d = this.frontier + this.lastT + v * time;
      }
      row.mask.forEach((closed, lane) => {
        if (closed) this.walls.push({ lane, n: this.n, d, t });
      });
      if (first) firstD = d;
      first = false;
      this.frontier = d;
      this.lastT = t;
      this.lastMask = row.mask;
    }
    if (pillar !== null && pillar >= 0) {
      this.walls.push({ lane: pillar, n: this.n, d: firstD, t: this.frontier + this.lastT - firstD });
    }
  }

  /** 角度 a(ワールド)にいる自機が、どれかの壁に触れているか */
  hits(a: number): boolean {
    for (const w of this.walls) {
      if (w.n !== this.n) continue;
      const laneAng = TAU / w.n;
      const rel = mod(a - w.lane * laneAng, TAU);
      if (rel >= laneAng) continue;
      const f = Math.cos(Math.PI / w.n) / Math.cos(rel - laneAng / 2);
      const inner = w.d * f;
      const outer = (w.d + w.t) * f;
      if (HIT_OUT > inner && HIT_IN < outer) return true;
    }
    return false;
  }

  get stageName(): string {
    return STAGES[this.stage].name;
  }
  /** 次の段階までの進み具合(0〜1)。最後の段階なら1 */
  get stageProgress(): number {
    const cur = STAGES[this.stage];
    const nx = STAGES[this.stage + 1];
    if (!nx) return 1;
    return (this.time - cur.at) / (nx.at - cur.at);
  }
}

// ゲームの進行: ターン・サイコロ・移動・マスの効果・お店・スター・結果
import { store } from './store';
import * as THREE from 'three';
import { audio } from './audio';
import { World } from './world';
import { Piece } from './pieces';
import { DieView } from './dice';
import { Fx } from './fx';
import { UI, ico, thumbUrl, diceBadge, itemBadge } from './ui';
import {
  CHARS, DICE, DICE_BY_ID, ITEMS, ITEM_BY_ID, MAX_DICE, MAX_ITEMS, SPACE, STAR_FACE, STAR_PRICE,
  type DiceDef, type ItemDef, type ItemId,
} from './defs';
import { chooseDice, chooseItem, shopPicks, wantsShop, type AIView, type Level } from './ai';
import type { Rig } from './rig';

export interface Stats { earned: number; maxCoins: number; steps: number; diceUsed: number; happenings: number }
export interface PState {
  char: number; human: boolean; node: number; coins: number; stars: number;
  dice: string[]; items: ItemId[]; stats: Stats;
}
export interface GState {
  v: 1; turn: number; maxTurns: number; order: number[]; cur: number; star: number; bank: number;
  traps: Record<number, number>; players: PState[]; level: Level; fast: boolean; done?: boolean;
}

const SAVE_KEY = 'dp.save.v1';
export function loadSave(): GState | null {
  try {
    const s = JSON.parse(store.get(SAVE_KEY) ?? 'null') as GState | null;
    return s && s.v === 1 && !s.done ? s : null;
  } catch { return null; }
}
export function clearSave() { store.remove(SAVE_KEY); }

const rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
function weighted<T extends { rarity: number }>(list: T[], n: number): T[] {
  const pool = [...list];
  const out: T[] = [];
  while (out.length < n && pool.length) {
    const w = pool.map((d) => (d.rarity === 1 ? 5 : d.rarity === 2 ? 3 : 1.4));
    let r = Math.random() * w.reduce((a, b) => a + b, 0);
    let i = 0;
    while (r > w[i]) { r -= w[i]; i++; }
    out.push(pool.splice(i, 1)[0]);
  }
  return out;
}

// カメラの動き(目標へなめらかに)
export class CamDirector {
  pos = new THREE.Vector3(0, 30, 40);
  look = new THREE.Vector3();
  private tPos = new THREE.Vector3(0, 30, 40);
  private tLook = new THREE.Vector3();
  follow: (() => THREE.Vector3) | null = null;
  offset = new THREE.Vector3(0, 6.2, 8.4);
  rate = 3.2;
  shakeT = 0;
  orbit = 0; // >0 なら盤のまわりをゆっくり回る(タイトル・結果)
  private orbitA = 0;
  constructor(public camera: THREE.PerspectiveCamera) {}
  // 人を追う
  lookY = 0.7;
  track(get: () => THREE.Vector3, offset?: THREE.Vector3, rate = 3.2, lookY = 0.7) {
    this.follow = get;
    this.lookY = lookY;
    this.orbit = 0;
    if (offset) this.offset.copy(offset);
    this.rate = rate;
  }
  // 場所を見る
  at(look: THREE.Vector3, offset = new THREE.Vector3(0, 7, 9), rate = 2.6) {
    this.follow = null;
    this.orbit = 0;
    this.tLook.copy(look);
    this.tPos.copy(look).add(offset);
    this.rate = rate;
  }
  overview(rate = 1.8) {
    this.at(new THREE.Vector3(0, 0, 2), new THREE.Vector3(0, 46, 30), rate);
  }
  spin(center: THREE.Vector3, r: number, h: number, speed = 0.08) {
    this.follow = null;
    this.orbit = speed;
    this.tLook.copy(center);
    this.offset.set(r, h, 0);
    this.rate = 1.2;
  }
  snap() { this.pos.copy(this.tPos); this.look.copy(this.tLook); }
  shake(s = 0.35) { this.shakeT = s; }
  update(dt: number) {
    if (this.follow) {
      const p = this.follow();
      this.tLook.set(p.x, p.y + this.lookY, p.z);
      this.tPos.copy(this.tLook).add(this.offset);
    } else if (this.orbit) {
      this.orbitA += dt * this.orbit;
      this.tPos.set(this.tLook.x + Math.sin(this.orbitA) * this.offset.x, this.tLook.y + this.offset.y, this.tLook.z + Math.cos(this.orbitA) * this.offset.x);
    }
    const k = 1 - Math.exp(-this.rate * dt);
    this.pos.lerp(this.tPos, k);
    this.look.lerp(this.tLook, k * 1.15);
    this.camera.position.copy(this.pos);
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const s = this.shakeT * 0.5;
      this.camera.position.add(new THREE.Vector3((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s));
    }
    this.camera.lookAt(this.look);
  }
}

export interface GameHooks { onEnd: (st: GState) => void; onQuit: () => void }

export class Game {
  pieces: Piece[] = [];
  fx: Fx;
  private dice: DieView[] = [];
  private flags = { boost: false, lucky: false, itemUsed: false };
  private arrows: THREE.Object3D[] = [];
  private stopped = false;
  private paused = false;
  private pauseWait: (() => void) | null = null;

  constructor(public world: World, public ui: UI, public cam: CamDirector, rigs: Rig[], public st: GState, private hooks: GameHooks) {
    this.fx = new Fx(world.scene);
    rigs.forEach((rig, i) => {
      const p = new Piece(rig, CHARS[st.players[i].char].color, world.scene);
      this.pieces.push(p);
    });
    this.arrange(true);
    world.setStar(st.star);
    for (const [n, o] of Object.entries(st.traps)) world.setTrap(Number(n), String(o));
    this.refresh();
  }

  get board() { return this.world.board; }
  private P(i: number) { return this.st.players[i]; }
  private name(i: number) { return CHARS[this.P(i).char].name; }
  private color(i: number) { return CHARS[this.P(i).char].color; }
  private get lastFive() { return this.st.turn > this.st.maxTurns - 5; }

  // ---------- 待つ(CPU は速く) ----------
  private cpuTurn = false;
  private async wait(ms: number) {
    const k = this.cpuTurn && this.st.fast ? 0.55 : 1;
    await new Promise((r) => setTimeout(r, ms * k / ((window as unknown as { __ts?: number }).__ts ?? 1)));
    while (this.paused) await new Promise<void>((r) => (this.pauseWait = r));
    if (this.stopped) throw new Error('stopped');
  }
  pause(on: boolean) {
    this.paused = on;
    if (!on) { this.pauseWait?.(); this.pauseWait = null; }
  }
  stop() { this.stopped = true; this.pause(false); }

  save() { store.set('dp.save.v1', JSON.stringify(this.st)); }

  // ---------- 表示の更新 ----------
  ranks(): number[] {
    const sc = this.st.players.map((p) => p.stars * 10000 + p.coins);
    return sc.map((s) => 1 + sc.filter((o) => o > s).length);
  }
  refresh(active = -1) {
    const rk = this.ranks();
    this.ui.players(this.st.players.map((p, i) => ({
      name: CHARS[p.char].name, char: p.char, color: CHARS[p.char].color, human: p.human, coins: p.coins, stars: p.stars,
      dice: p.dice, items: p.items, rank: rk[i], active: i === active,
    })));
    this.ui.turn(Math.min(this.st.turn, this.st.maxTurns), this.st.maxTurns, this.lastFive);
  }

  // 同じマスにいる人を少しずつずらして立たせる
  private slot(i: number, node = this.P(i).node) {
    const here = this.st.players.map((p, k) => k).filter((k) => this.P(k).node === node);
    const n = this.board.nodes[node];
    const base = n.pos.clone();
    if (here.length <= 1) return base;
    const k = here.indexOf(i);
    const side = new THREE.Vector3(-n.dir.z, 0, n.dir.x);
    const back = n.dir.clone().multiplyScalar(-1);
    const offs = [[-0.58, 0.3], [0.58, 0.3], [-0.58, -0.5], [0.58, -0.5]];
    const [a, b] = offs[k] ?? [0, 0];
    return base.addScaledVector(side, a).addScaledVector(back, b);
  }
  private arrange(snap = false, except = -1) {
    this.st.players.forEach((p, i) => {
      if (i === except) return;
      const s = this.slot(i);
      const pc = this.pieces[i];
      if (snap) pc.place(s, Math.atan2(this.board.nodes[p.node].dir.x, this.board.nodes[p.node].dir.z) + Math.PI * 0.0);
      else if (pc.pos.distanceTo(s) > 0.05 && !pc.busy) pc.runTo(s, 2.5).then(() => { pc.stop(); pc.face(this.faceCam(pc.pos)); });
    });
  }
  private faceCam(p: THREE.Vector3) { return Math.atan2(this.cam.pos.x - p.x, this.cam.pos.z - p.z); }

  // ---------- コイン・スター ----------
  private async coins(i: number, n: number, why = '') {
    const p = this.P(i);
    const pc = this.pieces[i];
    if (n < 0 && p.items.includes('charm')) {
      p.items.splice(p.items.indexOf('charm'), 1);
      audio.play('heal', 0.8);
      this.fx.sparkle(pc.headPos().clone(), 20, 0x9ff7ff);
      this.ui.pop(pc.headPos().clone().add(new THREE.Vector3(0, 0.5, 0)), `${ico('charm')}ガード!`, 'pop guard');
      await this.ui.say(`${this.name(i)}の お守りが コインを守った!`, { icon: 'charm' }, 1500);
      this.refresh();
      return 0;
    }
    const real = n < 0 ? -Math.min(p.coins, -n) : n;
    p.coins += real;
    if (real > 0) { p.stats.earned += real; p.stats.maxCoins = Math.max(p.stats.maxCoins, p.coins); }
    if (real !== 0) {
      this.fx.coins(pc.pos, Math.abs(real), real > 0);
      audio.play(real > 0 ? (real >= 6 ? 'coins' : 'coin') : 'coin_lose', 0.8);
      this.ui.pop(pc.headPos().clone().add(new THREE.Vector3(0, 0.4, 0)), `${ico('coins')}${real > 0 ? '+' : '−'}${Math.abs(real)}`, real > 0 ? 'pop gain' : 'pop loss');
      if (why) this.ui.toast(`${this.name(i)} ${why}`);
    }
    this.refresh(this.activeIdx);
    return real;
  }
  private activeIdx = -1;

  // ---------- 全体の流れ ----------
  async run() {
    try {
      audio.bgm(this.lastFive ? 'last' : 'board');
      if (this.st.turn === 0) await this.intro();
      while (this.st.turn <= this.st.maxTurns) {
        if (this.st.cur === 0) await this.turnStart();
        while (this.st.cur < this.st.order.length) {
          this.save();
          await this.playerTurn(this.st.order[this.st.cur]);
          this.st.cur++;
        }
        this.st.cur = 0;
        this.st.turn++;
        this.save();
      }
      await this.finale();
    } catch (e) {
      if ((e as Error).message !== 'stopped') { console.error(e); throw e; }
    }
  }

  private async intro() {
    this.cam.spin(new THREE.Vector3(0, 0, 2), 38, 26, 0.12);
    await this.ui.banner('ダイスパーティ!', `${this.st.maxTurns}ターン勝負 ― スターを一番集めた人の勝ち!`, '#ff5d6c', 2200);
    // スターの場所
    const sn = this.board.nodes[this.st.star];
    this.cam.at(sn.pos, new THREE.Vector3(0, 5, 7), 2);
    await this.wait(900);
    audio.play('shimmer');
    this.fx.sparkle(sn.pos.clone().add(new THREE.Vector3(0, 1.8, 0)), 30);
    await this.ui.say(`スターは ここ! ${ico('coins')}${STAR_PRICE} コインで 買えるよ。`, { icon: 'star', name: 'スター' }, 2300);
    // 順番決め
    await this.decideOrder();
    this.st.turn = 1;
    this.st.cur = 0;
    this.save();
  }

  private async decideOrder() {
    const center = this.board.nodes[this.board.start].pos;
    this.cam.at(center, new THREE.Vector3(0, 5.4, 7.6), 2.4);
    await this.ui.banner('順番決め', 'サイコロをたたいて 大きい数の人から!', '#5b8cff', 1400);
    const n = this.st.players.length;
    const vals = [...Array(20).keys()].map((k) => k + 1).sort(() => Math.random() - 0.5).slice(0, n);
    const d20 = DICE_BY_ID.get('icosa')!;
    const views = this.st.players.map((_, i) => this.spawnDie(i, d20, 0, 1));
    this.st.players.forEach((_, i) => this.pieces[i].face(this.faceCam(this.pieces[i].pos)));
    const human = this.st.players.findIndex((p) => p.human);
    const hits = this.st.players.map(async (p, i) => {
      if (p.human) await this.ui.hitPrompt();
      else await this.wait(500 + Math.random() * 1400);
      await this.pieces[i].jump(() => { views[i].hit(this.camDir(views[i]), vals[i]); audio.play('pop'); });
    });
    void human;
    await Promise.all(hits);
    await this.wait(700);
    const labels = views.map((v, i) => this.ui.label(() => this.pieces[i].headPos().clone().add(new THREE.Vector3(0, 1.3, 0)), `<b>${vals[i]}</b>`, 'lab num'));
    await this.wait(900);
    this.st.order = [...Array(n).keys()].sort((a, b) => vals[b] - vals[a]);
    for (const v of views) v.vanish();
    labels.forEach((L) => this.ui.unlabel(L));
    this.clearDice(500);
    await this.ui.say(this.st.order.map((i, k) => `<span class="ord" style="--c:${this.color(i)}">${k + 1}. ${this.name(i)}</span>`).join(' '), { icon: 'roll', name: '順番' }, 2400);
  }

  private async turnStart() {
    const t = this.st.turn;
    this.refresh();
    if (t === this.st.maxTurns - 4 && this.st.maxTurns >= 8) {
      audio.bgm('last');
      audio.play('fanfare');
      this.cam.overview();
      await this.ui.banner('ラスト5ターン!', '青マス・赤マスのコインが2倍に!', '#ff8a00', 2200);
      // 最下位にプレゼント
      const rk = this.ranks();
      const worst = rk.indexOf(Math.max(...rk));
      await this.ui.say(`いちばん後ろの ${this.name(worst)} に 10 コインのプレゼント!`, { icon: 'present' }, 1800);
      await this.coins(worst, 10);
    }
    audio.play('turn', 0.7);
    await this.ui.banner(t === this.st.maxTurns ? 'さいごのターン!' : `ターン ${t}`, `のこり ${this.st.maxTurns - t + 1} ターン`, t === this.st.maxTurns ? '#ff3b6b' : '#3a9dff', 1100);
  }

  private camDir(v: DieView) {
    return this.cam.pos.clone().sub(v.root.getWorldPosition(new THREE.Vector3()));
  }
  private spawnDie(i: number, def: DiceDef, k: number, n: number) {
    const v = new DieView(def, def.shape === 'd20' ? 0.78 : def.shape === 'd12' ? 0.74 : 0.62);
    const pc = this.pieces[i];
    const side = new THREE.Vector3().subVectors(this.cam.pos, pc.pos).setY(0).normalize();
    const right = new THREE.Vector3(side.z, 0, -side.x);
    const off = (k - (n - 1) / 2) * 0.9;
    const upd = () => v.root.position.copy(pc.pos).add(new THREE.Vector3(0, 2.55, 0)).addScaledVector(right, off);
    upd();
    v.root.userData.follow = upd;
    this.world.scene.add(v.root);
    this.dice.push(v);
    return v;
  }
  private clearDice(ms = 0) {
    const ds = this.dice;
    this.dice = [];
    for (const d of ds) d.vanish();
    setTimeout(() => ds.forEach((d) => this.world.scene.remove(d.root)), ms + 400);
  }

  // ---------- 1人分のターン ----------
  private async playerTurn(i: number) {
    const p = this.P(i);
    const pc = this.pieces[i];
    this.activeIdx = i;
    this.cpuTurn = !p.human;
    this.flags = { boost: false, lucky: false, itemUsed: false };
    this.refresh(i);
    this.cam.track(() => pc.pos, new THREE.Vector3(0, 5.6, 7.6), 2.6);
    pc.face(this.faceCam(pc.pos));
    await this.ui.banner(`${this.name(i)}のばん`, p.human ? 'あなたの番です!' : '', this.color(i), p.human ? 1100 : 800);

    // 行動を選ぶ
    let def: DiceDef | null = null;
    while (!def) {
      if (p.human) {
        const usable = p.items.filter((d) => ITEM_BY_ID.get(d)!.when === 'before');
        const k = await this.ui.menu([
          { label: 'サイコロ', icon: 'roll', sub: p.dice.length ? `手持ち ${p.dice.length + 1}種` : 'ふつうのサイコロ', key: 'R' },
          { label: 'アイテム', icon: 'magic', sub: this.flags.itemUsed ? '使用済み' : `${usable.length}こ`, disabled: !usable.length || this.flags.itemUsed, key: 'I' },
          { label: 'マップ', icon: 'treasure-map', sub: '盤を見わたす', key: 'M' },
        ], `${this.name(i)} ― どうする?`);
        if (k === 0) {
          const id = p.dice.length ? await this.ui.pickDice(p.dice, p.coins) : 'normal';
          if (id) def = DICE_BY_ID.get(id)!;
        } else if (k === 1) {
          const id = await this.ui.pickItem(p.items);
          if (id) await this.useItem(i, id as ItemId);
          this.cam.track(() => pc.pos, new THREE.Vector3(0, 5.6, 7.6), 2.6);
        } else {
          await this.mapView();
          this.cam.track(() => pc.pos, new THREE.Vector3(0, 5.6, 7.6), 2.6);
        }
      } else {
        await this.wait(450);
        const v = this.aiView(i);
        if (!this.flags.itemUsed) {
          const plan = chooseItem(v, this.st.traps[p.node] !== undefined);
          if (plan) {
            await this.useItem(i, plan.id, plan.target);
            this.cam.track(() => pc.pos, new THREE.Vector3(0, 5.6, 7.6), 2.6);
            continue;
          }
        }
        def = DICE_BY_ID.get(chooseDice(this.aiView(i), this.flags.boost ? 1 : 0))!;
        if (def.id !== 'normal') await this.ui.say(`${this.name(i)}は ${diceBadge(def, 'inl')} <b>${def.name}</b> を使う!`, { img: thumbUrl(p.char) }, 1300);
      }
    }
    // サイコロを使う
    if (def.id !== 'normal') {
      p.dice.splice(p.dice.indexOf(def.id), 1);
      p.stats.diceUsed++;
      this.refresh(i);
    }
    const total = await this.roll(i, def);
    if (total.star) {
      // ★ スターの前へワープ
      await this.warpTo(i, this.board.beforeStar(this.st.star), 'スターの目の前へ ワープ!');
      await this.move(i, 1);
    } else {
      await this.move(i, total.sum);
    }
    if (this.stopped) return;
    await this.wait(400);
    pc.stop();
    this.arrange();
  }

  private aiView(i: number): AIView {
    return {
      board: this.board, me: i, node: (k) => this.P(k).node, coins: (k) => this.P(k).coins, stars: (k) => this.P(k).stars,
      dice: this.P(i).dice, items: this.P(i).items, star: this.st.star, players: this.st.players.length,
      turnsLeft: this.st.maxTurns - this.st.turn, level: this.st.level,
    };
  }

  // 頭の上のサイコロをたたく
  private async roll(i: number, def: DiceDef): Promise<{ sum: number; star: boolean }> {
    const p = this.P(i);
    const pc = this.pieces[i];
    const n = def.count ?? 1;
    const defs: DiceDef[] = Array(n).fill(def);
    if (this.flags.boost) defs.push(DICE_BY_ID.get('normal')!);
    pc.face(this.faceCam(pc.pos));
    this.cam.track(() => pc.pos, new THREE.Vector3(0, 2.6, 6.4), 3, 1.5);
    const views = defs.map((d, k) => this.spawnDie(i, d, k, defs.length));
    audio.play('tick', 0.35);
    if (p.human) await this.ui.hitPrompt();
    else await this.wait(700 + Math.random() * 700);
    const vals: number[] = [];
    await pc.jump(() => {
      views.forEach((v) => vals.push(v.hit(this.camDir(v))));
      audio.play('pop');
      audio.play('dice_roll', 0.5);
      this.cam.shake(0.2);
    });
    await this.wait(650);
    const star = vals.includes(STAR_FACE);
    const sum = vals.filter((v) => v !== STAR_FACE).reduce((a, b) => a + b, 0);
    // ゾロ目
    let bonus = 0;
    if (n > 1 && vals.slice(0, n).every((v) => v === vals[0])) bonus = n === 2 ? 10 : 30;
    this.clearDice();
    const label = this.ui.label(() => pc.headPos().clone().add(new THREE.Vector3(0, 1.1, 0)), `<b>${star ? '★' : sum}</b>`, 'lab num big');
    audio.play(star ? 'lucky' : 'accept', 0.6);
    if (vals.length > 1) this.ui.toast(vals.map((v) => (v === STAR_FACE ? '★' : v)).join(' + ') + (star ? '' : ` = <b>${sum}</b>`));
    await this.wait(900);
    this.ui.unlabel(label);
    if (def.coinPerPip && sum > 0) await this.coins(i, sum * def.coinPerPip, `コインダイスで ${sum * def.coinPerPip} コイン!`);
    if (bonus) {
      audio.play('lucky');
      await this.ui.say(`ゾロ目! ボーナス ${bonus} コイン!`, { icon: 'dices' }, 1300);
      await this.coins(i, bonus);
    }
    return { sum, star };
  }

  // ---------- 移動 ----------
  private async move(i: number, steps: number) {
    const p = this.P(i);
    const pc = this.pieces[i];
    const back = steps < 0;
    let left = Math.abs(steps);
    if (left === 0) {
      await this.ui.say('0 マス… その場にとどまった', { img: thumbUrl(p.char) }, 1200);
      await this.land(i);
      return;
    }
    this.cam.track(() => pc.pos, new THREE.Vector3(0, 6.4, 8.6), 3.2);
    const counter = this.ui.label(() => pc.headPos().clone().add(new THREE.Vector3(0, 0.85, 0)), `<b>${left}</b>`, 'lab steps' + (back ? ' back' : ''));
    const setCount = () => { counter.el.innerHTML = `<b>${left}</b>`; counter.el.classList.remove('tick'); void counter.el.offsetWidth; counter.el.classList.add('tick'); };
    // 他の人を真ん中から少しどける
    while (left > 0) {
      const node = this.board.nodes[p.node];
      const nexts = back ? node.prev : node.next;
      let nx = nexts[0];
      if (nexts.length > 1) nx = await this.chooseBranch(i, nexts, back);
      const target = this.board.nodes[nx];
      // 同じマスの人がいれば、その分ずらす
      p.node = nx;
      const dest = target.type && left === 1 ? this.slot(i, nx) : target.pos;
      await pc.runTo(dest);
      if (target.type) {
        left--;
        p.stats.steps++;
        audio.play('step', 0.55, 1 + (Math.abs(steps) - left) * 0.02);
        setCount();
        if (target.type === 'bank' && left > 0) await this.bankPass(i);
      } else if (target.pass) {
        pc.stop();
        await this.passPoint(i, target.pass);
        this.cam.track(() => pc.pos, new THREE.Vector3(0, 6.4, 8.6), 3.2);
      }
    }
    this.ui.unlabel(counter);
    pc.stop();
    this.arrange(false, i);
    await this.land(i);
  }

  private async chooseBranch(i: number, opts: number[], back: boolean): Promise<number> {
    const p = this.P(i);
    const pc = this.pieces[i];
    pc.stop();
    const node = this.board.nodes[p.node];
    if (!p.human) {
      await this.wait(500);
      if (this.st.level === 'easy' && Math.random() < 0.5) return pick(opts);
      if (back) return pick(opts);
      return this.board.bestNext(p.node, this.st.star);
    }
    // 矢印を出す
    this.cam.at(node.pos, new THREE.Vector3(0, 9, 7), 3);
    const tex = await this.arrowTex();
    const camRight = new THREE.Vector3().subVectors(this.cam.pos, node.pos).setY(0).normalize();
    const right = new THREE.Vector3(camRight.z, 0, -camRight.x);
    const opt = opts.map((id) => {
      const t = this.board.nodes[id];
      const d = new THREE.Vector3().subVectors(t.pos, node.pos).setY(0).normalize();
      const a = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
      a.rotation.x = -Math.PI / 2;
      a.rotation.z = Math.atan2(d.x, d.z) - Math.PI / 2 + Math.PI;
      a.position.copy(node.pos).addScaledVector(d, 1.7).add(new THREE.Vector3(0, 0.35, 0));
      a.rotation.order = 'YXZ';
      a.rotation.set(-Math.PI / 2, 0, 0);
      a.rotateZ(Math.atan2(-d.z, d.x));
      this.world.scene.add(a);
      this.arrows.push(a);
      const toStar = this.board.stepsTo(id, this.st.star);
      const hint = toStar < 99 ? `スターまで ${toStar + (t.type ? 1 : 0)}マス` : 'こっち';
      return { at: () => a.position.clone().add(new THREE.Vector3(0, 0.6, 0)), hint, dir: d.dot(right) };
    });
    const k = await this.ui.choosePath(opt);
    for (const a of this.arrows) this.world.scene.remove(a);
    this.arrows = [];
    this.cam.track(() => pc.pos, new THREE.Vector3(0, 6.4, 8.6), 3.2);
    return opts[k];
  }
  private arrowTexP: Promise<THREE.Texture> | null = null;
  private arrowTex() {
    if (!this.arrowTexP) {
      this.arrowTexP = (async () => {
        const cv = document.createElement('canvas');
        cv.width = cv.height = 128;
        const g = cv.getContext('2d')!;
        const { iconImage } = await import('./world');
        const img = await iconImage('plain-arrow', '#ffd23f');
        g.shadowColor = 'rgba(0,0,0,0.5)';
        g.shadowBlur = 6;
        g.drawImage(img, 8, 8, 112, 112);
        const t = new THREE.CanvasTexture(cv);
        t.colorSpace = THREE.SRGBColorSpace;
        return t;
      })();
    }
    return this.arrowTexP;
  }

  // ---------- 通過点 ----------
  private async passPoint(i: number, kind: 'star' | 'shop' | 'diceShop') {
    if (kind === 'star') {
      if (this.board.nodes[this.st.star] === this.board.nodes[this.P(i).node]) await this.starStop(i);
      return;
    }
    await this.shopStop(i, kind === 'shop' ? 'item' : 'dice');
  }

  private async starStop(i: number) {
    const p = this.P(i);
    const pc = this.pieces[i];
    this.cam.at(pc.pos, new THREE.Vector3(0, 3.6, 6.4), 2.6);
    pc.face(this.faceCam(pc.pos));
    audio.play('shimmer');
    if (p.coins < STAR_PRICE) {
      await this.ui.say(`スター: コインが ${STAR_PRICE} 枚あれば スターをあげるよ。また来てね!`, { icon: 'star', name: 'スター' }, 2000, p.human);
      pc.setMood('sad', 1.4);
      return;
    }
    const yes = p.human
      ? await this.ui.confirm('スターを買う?', `${ico('coins')}${STAR_PRICE} コインで スター1つと交換できます。(いま ${p.coins} コイン)`, '買う!', 'やめる')
      : true;
    if (!yes) return;
    p.coins -= STAR_PRICE;
    p.stars++;
    this.refresh(i);
    audio.duck(4);
    audio.play('star_get');
    audio.play('cheer', 0.5, 1, 0.3);
    this.fx.confetti(pc.pos, 90);
    this.fx.sparkle(pc.headPos().clone(), 40);
    pc.setMood('happy', 3);
    await this.ui.banner(`${this.name(i)} がスターをゲット!`, `スター ${p.stars} こ`, '#ffb400', 2200);
    await this.moveStar();
    this.cam.track(() => pc.pos, new THREE.Vector3(0, 6.4, 8.6), 3.2);
  }

  async moveStar(why = 'スターが 引っこした!') {
    const spots = this.board.starSpots.filter((s) => s !== this.st.star);
    // 今いる人のそばは避ける
    const far = spots.filter((s) => this.st.players.every((p) => this.board.nodes[s].pos.distanceTo(this.board.nodes[p.node].pos) > 6));
    this.st.star = pick(far.length ? far : spots);
    this.world.starHolder.visible = false;
    this.cam.overview(2.2);
    await this.wait(900);
    const n = this.board.nodes[this.st.star];
    this.cam.at(n.pos, new THREE.Vector3(0, 6, 8), 2.4);
    await this.wait(700);
    this.world.setStar(this.st.star);
    audio.play('magic');
    this.fx.pillar(n.pos, 0xffe066);
    await this.ui.say(`${why} 新しいスターは ここ!`, { icon: 'star', name: 'スター' }, 1800);
  }

  private shopLine(kind: 'dice' | 'item') {
    return kind === 'dice'
      ? weighted(DICE.filter((d) => d.id !== 'normal'), 4).sort((a, b) => a.price - b.price).map((d) => d.id)
      : weighted(ITEMS, 4).sort((a, b) => a.price - b.price).map((d) => d.id);
  }
  private async shopStop(i: number, kind: 'dice' | 'item') {
    const p = this.P(i);
    const pc = this.pieces[i];
    const v = this.aiView(i);
    const title = kind === 'dice' ? 'ダイス屋' : '道具屋';
    const room = kind === 'dice' ? p.dice.length < MAX_DICE : p.items.length < MAX_ITEMS;
    if (p.human) {
      if (!room) { this.ui.toast(`${title}: もう持てないので 通りすぎた`); return; }
      if (p.coins < 3) { this.ui.toast(`${title}: コインが足りないので 通りすぎた`); return; }
      const go = await this.ui.confirm(`${title}に寄る?`, kind === 'dice' ? 'いろんなサイコロを売っています' : '役に立つアイテムを売っています', '寄る', '通りすぎる', kind === 'dice' ? 'dices' : 'shop');
      if (!go) return;
    } else {
      if (!wantsShop(v, kind)) return;
    }
    pc.stop();
    this.cam.at(pc.pos, new THREE.Vector3(0, 3.8, 6.6), 2.6);
    const line = this.shopLine(kind);
    audio.bgm('shop');
    const buy = (id: string) => {
      const d = kind === 'dice' ? DICE_BY_ID.get(id)! : ITEM_BY_ID.get(id as ItemId)!;
      p.coins -= d.price;
      if (kind === 'dice') p.dice.push(id); else p.items.push(id as ItemId);
      this.refresh(i);
    };
    if (p.human) {
      const keeper = kind === 'dice' ? 'いらっしゃい! 今日のサイコロはこちら。' : 'いらっしゃいませ! 何にしましょう?';
      await this.ui.shop(kind, line, () => ({ coins: p.coins, dice: p.dice.length, items: p.items.length }), buy, keeper);
    } else {
      const picks = shopPicks(v, kind, line);
      await this.wait(500);
      if (!picks.length) {
        await this.ui.say(`${this.name(i)}は ${title}を のぞいたけど 何も買わなかった`, { img: thumbUrl(p.char) }, 1300);
      }
      for (const id of picks) {
        buy(id);
        audio.play('buy');
        const d = kind === 'dice' ? DICE_BY_ID.get(id)! : ITEM_BY_ID.get(id as ItemId)!;
        await this.ui.say(`${this.name(i)}は ${kind === 'dice' ? diceBadge(d as DiceDef, 'inl') : itemBadge(d as ItemDef, 'inl')} <b>${d.name}</b> を買った!`, { img: thumbUrl(p.char) }, 1300);
      }
    }
    audio.bgm(this.lastFive ? 'last' : 'board');
  }

  private async bankPass(i: number) {
    const p = this.P(i);
    if (p.coins <= 0) return;
    const n = Math.min(3, p.coins);
    p.coins -= n;
    this.st.bank += n;
    audio.play('coin_lose', 0.5);
    this.ui.pop(this.pieces[i].headPos().clone().add(new THREE.Vector3(0, 0.4, 0)), `${ico('piggy')}−${n}`, 'pop loss');
    this.ui.toast(`コイン銀行に ${n} コイン預けた(銀行: ${this.st.bank})`);
    this.refresh(i);
  }

  // ---------- 止まったマス ----------
  private async land(i: number) {
    const p = this.P(i);
    const pc = this.pieces[i];
    const node = this.board.nodes[p.node];
    this.world.flash(node.id);
    this.cam.track(() => pc.pos, new THREE.Vector3(0, 4.8, 7.2), 2.8);
    pc.face(this.faceCam(pc.pos));
    // わな
    const trap = this.st.traps[node.id];
    if (trap !== undefined && trap !== i) {
      delete this.st.traps[node.id];
      this.world.setTrap(node.id, null);
      audio.play('boom');
      this.cam.shake(0.4);
      pc.surprised();
      await this.ui.say(`${this.name(trap)}の トラバサミに かかった!`, { icon: 'trap' }, 1500);
      const got = -(await this.coins(i, -10));
      if (got > 0) await this.coins(trap, got);
    }
    const t = node.type!;
    const mul = this.lastFive ? 2 : 1;
    const st = SPACE[t];
    await this.wait(250);
    switch (t) {
      case 'blue': case 'start': {
        const n = 3 * mul * (this.flags.lucky ? 3 : 1);
        pc.setMood('happy', 1.6);
        await this.coins(i, n);
        break;
      }
      case 'red': {
        const n = this.flags.lucky ? 0 : 3 * mul;
        pc.setMood('sad', 1.6);
        if (n) await this.coins(i, -n); else this.ui.toast('ラッキーポーションで 赤マスのコインは 0!');
        break;
      }
      case 'event': await this.happening(i); break;
      case 'lucky': await this.luckySpace(i); break;
      case 'dice': {
        audio.play('item_get');
        const d = weighted(DICE.filter((x) => x.id !== 'normal'), 1)[0];
        await this.giveDice(i, d.id, 'ダイスマス');
        break;
      }
      case 'warp': {
        audio.play('warp');
        const cands = this.board.spaces.filter((s) => s.id !== node.id && s.type !== 'warp');
        const to = pick(cands).id;
        await this.warpTo(i, to, 'ワープマス! どこかへ飛ばされる…');
        break;
      }
      case 'ghost': {
        audio.play('boom', 0.6);
        pc.surprised();
        const n = rnd(5, 10) * mul;
        await this.ui.say(`おばけ「ヒヒヒ… コインを ${n} 枚 いただくよ!」`, { icon: 'ghost', name: 'おばけ' }, 1700);
        const lost = -(await this.coins(i, -n));
        if (lost > 0) {
          const rk = this.ranks();
          let worst = rk.indexOf(Math.max(...rk));
          if (worst === i) worst = this.st.players.map((_, k) => k).filter((k) => k !== i).sort((a, b) => this.P(a).coins - this.P(b).coins)[0];
          await this.ui.say(`おばけは コインを ${this.name(worst)} に あげちゃった!`, { icon: 'ghost', name: 'おばけ' }, 1500);
          await this.coins(worst, lost);
        }
        break;
      }
      case 'bank': {
        if (this.st.bank > 0) {
          audio.play('fanfare');
          pc.setMood('happy', 2);
          await this.ui.say(`コイン銀行の中身 ${this.st.bank} コインを ぜんぶもらった!`, { icon: 'piggy', name: '銀行' }, 1600);
          await this.coins(i, this.st.bank);
          this.st.bank = 0;
        } else await this.ui.say('コイン銀行は からっぽだった…', { icon: 'piggy', name: '銀行' }, 1300);
        break;
      }
    }
    void st;
    this.refresh(i);
  }

  private async giveDice(i: number, id: string, from: string) {
    const p = this.P(i);
    const d = DICE_BY_ID.get(id)!;
    if (p.dice.length >= MAX_DICE) {
      await this.ui.say(`${from}: ${diceBadge(d, 'inl')}${d.name}… もう持てないので 5 コインに!`, { icon: 'dices' }, 1600);
      await this.coins(i, 5);
      return;
    }
    p.dice.push(id);
    this.pieces[i].setMood('happy', 1.4);
    this.fx.sparkle(this.pieces[i].headPos().clone(), 16, d.color);
    await this.ui.say(`${from}: ${diceBadge(d, 'inl')} <b>${d.name}</b> をもらった! <small>${d.desc}</small>`, { icon: 'dices' }, 1900);
    this.refresh(i);
  }
  private async giveItem(i: number, id: ItemId, from: string) {
    const p = this.P(i);
    const d = ITEM_BY_ID.get(id)!;
    if (p.items.length >= MAX_ITEMS) {
      await this.ui.say(`${from}: ${d.name}… もう持てないので 5 コインに!`, { icon: 'magic' }, 1600);
      await this.coins(i, 5);
      return;
    }
    p.items.push(id);
    audio.play('item_get');
    this.pieces[i].setMood('happy', 1.4);
    await this.ui.say(`${from}: ${itemBadge(d, 'inl')} <b>${d.name}</b> をもらった! <small>${d.desc}</small>`, { icon: 'magic' }, 1900);
    this.refresh(i);
  }

  private async luckySpace(i: number) {
    audio.play('lucky');
    const pc = this.pieces[i];
    // 宝箱が出てきて開く
    const { model } = await import('./assets');
    const box = model('chest2');
    box.scale.setScalar(0.01);
    const at = pc.pos.clone().add(new THREE.Vector3().subVectors(this.cam.pos, pc.pos).setY(0).normalize().multiplyScalar(1.1));
    box.position.copy(at);
    box.rotation.y = this.faceCam(at);
    this.world.scene.add(box);
    for (let t = 0; t <= 1; t += 0.1) { box.scale.setScalar(0.75 * Math.sin(t * Math.PI * 0.5) * (1 + 0.15 * Math.sin(t * Math.PI))); await this.wait(25); }
    await this.wait(300);
    this.fx.sparkle(at.clone().add(new THREE.Vector3(0, 0.6, 0)), 28);
    const r = Math.random();
    if (r < 0.4) {
      const n = pick([5, 8, 10, 15]);
      await this.ui.say(`宝箱から ${n} コイン!`, { icon: 'clover', name: 'ラッキー' }, 1300);
      await this.coins(i, n);
    } else if (r < 0.72) {
      await this.giveDice(i, weighted(DICE.filter((d) => d.id !== 'normal'), 1)[0].id, '宝箱');
    } else {
      await this.giveItem(i, weighted(ITEMS, 1)[0].id, '宝箱');
    }
    this.world.scene.remove(box);
  }

  // ハプニング
  private async happening(i: number) {
    const p = this.P(i);
    const pc = this.pieces[i];
    p.stats.happenings++;
    audio.play('magic');
    await this.ui.banner('ハプニング!', '', '#2fbf5b', 900);
    const n = this.st.players.length;
    const others = [...Array(n).keys()].filter((k) => k !== i);
    const list: [string, number][] = [['gust', 3], ['rain', 3], ['swap', 2], ['tax', 2], ['starMove', 1.4], ['equal', 1.2], ['fountain', 2], ['bankOpen', this.st.bank > 0 ? 1.5 : 0]];
    let r = Math.random() * list.reduce((a, b) => a + b[1], 0);
    let ev = list[0][0];
    for (const [k, w] of list) { if (r < w) { ev = k; break; } r -= w; }
    switch (ev) {
      case 'gust': {
        const k = rnd(2, 5) * (Math.random() < 0.5 ? -1 : 1);
        audio.play('warp');
        pc.surprised();
        await this.ui.say(`つむじ風が ふいてきた! ${Math.abs(k)} マス ${k > 0 ? 'まえ' : 'うしろ'}へ 飛ばされる!`, { icon: 'tornado', name: 'ハプニング' }, 1700);
        let id = p.node;
        for (let s = 0; s < Math.abs(k);) {
          const nx = k > 0 ? this.board.nodes[id].next : this.board.nodes[id].prev;
          id = k > 0 ? this.board.bestNext(id, this.st.star) : nx[0];
          if (this.board.nodes[id].type) s++;
        }
        await this.warpTo(i, id, '', 0xbff4ff);
        break;
      }
      case 'rain': {
        audio.play('coins');
        await this.ui.say('コインの雨が ふってきた! みんな 5 コイン、自分は 10 コイン!', { icon: 'coins', name: 'ハプニング' }, 1700);
        await Promise.all(this.st.players.map((_, k) => this.coins(k, k === i ? 10 : 5)));
        break;
      }
      case 'swap': {
        const t = pick(others);
        await this.ui.say(`${this.name(t)}と 場所が いれかわる!`, { icon: 'swap', name: 'ハプニング' }, 1500);
        await this.swap(i, t);
        break;
      }
      case 'tax': {
        await this.ui.say('みんなから 3 コインずつ もらえる!', { icon: 'coins', name: 'ハプニング' }, 1500);
        let got = 0;
        for (const k of others) got -= await this.coins(k, -3);
        await this.coins(i, got);
        break;
      }
      case 'starMove': {
        await this.moveStar('ハプニング! スターが どこかへ 行っちゃった!');
        this.cam.track(() => pc.pos, new THREE.Vector3(0, 6, 8), 2.6);
        break;
      }
      case 'equal': {
        const sum = this.st.players.reduce((a, b) => a + b.coins, 0);
        const each = Math.floor(sum / n);
        await this.ui.say(`みんなのコインを集めて 平等に分ける! ひとり ${each} コイン`, { icon: 'coins', name: 'ハプニング' }, 1900);
        for (let k = 0; k < n; k++) {
          const d = each - this.P(k).coins;
          if (d) { this.P(k).coins += d; this.ui.pop(this.pieces[k].headPos().clone().add(new THREE.Vector3(0, 0.4, 0)), `${ico('coins')}${d > 0 ? '+' : '−'}${Math.abs(d)}`, d > 0 ? 'pop gain' : 'pop loss'); }
        }
        this.st.bank += sum - each * n;
        audio.play('coins');
        this.refresh(i);
        break;
      }
      case 'fountain': {
        await this.ui.say('ダイスの泉を 見つけた!', { icon: 'dices', name: 'ハプニング' }, 1200);
        await this.giveDice(i, weighted(DICE.filter((d) => d.id !== 'normal' && d.rarity >= 2), 1)[0].id, 'ダイスの泉');
        break;
      }
      case 'bankOpen': {
        const share = Math.floor(this.st.bank / n);
        await this.ui.say(`コイン銀行が パンク! 中身を みんなで山分け(${share} コインずつ)`, { icon: 'piggy', name: 'ハプニング' }, 1800);
        this.st.bank -= share * n;
        await Promise.all(this.st.players.map((_, k) => this.coins(k, share)));
        break;
      }
    }
  }

  // ---------- 移動の演出 ----------
  private async warpTo(i: number, to: number, msg: string, color = 0xff7be0) {
    const p = this.P(i);
    const pc = this.pieces[i];
    if (msg) await this.ui.say(msg, { icon: 'portal' }, 1200);
    audio.play('warp');
    this.fx.pillar(pc.pos, color);
    await this.wait(250);
    p.node = to;
    const dest = this.slot(i, to);
    this.cam.track(() => pc.pos, new THREE.Vector3(0, 6.5, 8.8), 2.2);
    await pc.hopTo(dest, Math.min(1.6, 0.5 + pc.pos.distanceTo(dest) * 0.03));
    this.fx.pillar(dest, color);
    audio.play('pop');
    this.arrange(false, i);
    await this.wait(300);
  }
  private async swap(a: number, b: number) {
    const A = this.P(a), B = this.P(b);
    const na = A.node, nb = B.node;
    audio.play('warp');
    this.fx.pillar(this.pieces[a].pos);
    this.fx.pillar(this.pieces[b].pos);
    this.cam.overview(2.4);
    await this.wait(600);
    A.node = nb; B.node = na;
    await Promise.all([this.pieces[a].hopTo(this.slot(a, nb), 1.2), this.pieces[b].hopTo(this.slot(b, na), 1.2)]);
    audio.play('pop');
    this.arrange();
    await this.wait(400);
  }

  // ---------- アイテム ----------
  private async useItem(i: number, id: ItemId, target?: number) {
    const p = this.P(i);
    const pc = this.pieces[i];
    const d = ITEM_BY_ID.get(id)!;
    const others = this.st.players.map((_, k) => k).filter((k) => k !== i);
    const choose = async (title: string, filt: (k: number) => boolean = () => true) => {
      if (!p.human) return target ?? pick(others.filter(filt));
      const list = others.filter(filt).map((k) => ({ i: k, name: this.name(k), char: this.P(k).char, coins: this.P(k).coins, stars: this.P(k).stars, color: this.color(k) }));
      if (!list.length) { this.ui.toast('えらべる相手がいない'); return null; }
      return this.ui.pickPlayer(title, list);
    };
    let t: number | null = null;
    if (id === 'swap') { t = await choose('だれと いれかわる?'); if (t === null) return; }
    if (id === 'steal') { t = await choose('だれから うばう?', (k) => this.P(k).coins > 0); if (t === null) return; }
    if (id === 'ghost') { t = await choose('だれの スターを うばう?', (k) => this.P(k).stars > 0); if (t === null) return; }
    if (id === 'trap' && this.st.traps[p.node] !== undefined) { this.ui.toast('このマスには もう わながある'); return; }
    // 使う
    p.items.splice(p.items.indexOf(id), 1);
    this.flags.itemUsed = true;
    this.refresh(i);
    this.cam.track(() => pc.pos, new THREE.Vector3(0, 3.6, 6.2), 2.8);
    const { model } = await import('./assets');
    const m = model(d.model);
    m.scale.setScalar(0.5);
    const holder = new THREE.Group();
    holder.add(m);
    holder.position.copy(pc.pos).add(new THREE.Vector3(0, 1.9, 0));
    this.world.scene.add(holder);
    audio.play('magic');
    this.fx.sparkle(holder.position.clone(), 20);
    pc.anim.setPose('cheer', 'arms', 10, 1);
    await this.ui.say(`${this.name(i)}は ${itemBadge(d, 'inl')} <b>${d.name}</b> を使った!`, { img: thumbUrl(p.char) }, 1300);
    pc.anim.setPose(null);
    for (let k = 0; k < 10; k++) { holder.rotation.y += 0.4; holder.scale.setScalar(1 - k / 10); await this.wait(22); }
    this.world.scene.remove(holder);
    switch (id) {
      case 'boost': this.flags.boost = true; this.ui.toast('このターンは サイコロが1つ増える!'); break;
      case 'lucky': this.flags.lucky = true; this.ui.toast('このターンは 止まったマスのコインが3倍!'); break;
      case 'trap':
        this.st.traps[p.node] = i;
        this.world.setTrap(p.node, String(i));
        audio.play('pop');
        this.ui.toast('このマスに トラバサミを しかけた');
        break;
      case 'swap': await this.swap(i, t!); break;
      case 'steal': {
        const n = Math.min(this.P(t!).coins, rnd(5, 15));
        this.cam.at(this.pieces[t!].pos, new THREE.Vector3(0, 4, 6.5), 2.6);
        await this.wait(500);
        this.pieces[t!].surprised();
        const got = -(await this.coins(t!, -n));
        if (got > 0) {
          this.cam.track(() => pc.pos, new THREE.Vector3(0, 4, 6.5), 2.6);
          await this.wait(500);
          await this.coins(i, got, `${this.name(t!)}から ${got} コインうばった!`);
          pc.setMood('happy', 1.5);
        }
        break;
      }
      case 'book': {
        for (const dd of weighted(DICE.filter((x) => x.id !== 'normal'), 2)) await this.giveDice(i, dd.id, 'ダイスの魔導書');
        break;
      }
      case 'portal': await this.warpTo(i, this.board.beforeStar(this.st.star), 'スターの目の前へ ワープ!', 0xffe066); break;
      case 'ghost': {
        const T = this.P(t!);
        this.cam.at(this.pieces[t!].pos, new THREE.Vector3(0, 4, 6.5), 2.6);
        audio.play('boom', 0.6);
        await this.ui.say(`おばけ「${this.name(t!)}の スター、いただき!」`, { icon: 'ghost', name: 'おばけ' }, 1500);
        T.stars--;
        this.pieces[t!].setMood('sad', 2);
        this.cam.track(() => pc.pos, new THREE.Vector3(0, 4, 6.5), 2.6);
        await this.wait(500);
        p.stars++;
        audio.play('star_get');
        this.fx.confetti(pc.pos, 50);
        pc.setMood('happy', 2);
        this.refresh(i);
        await this.ui.banner(`${this.name(i)}が スターをうばった!`, '', '#7a4dff', 1600);
        break;
      }
      case 'charm': break;
    }
  }

  // ---------- マップ ----------
  private async mapView() {
    this.cam.overview(2.4);
    const sn = this.board.nodes[this.st.star];
    const L = this.ui.label(() => sn.pos.clone().add(new THREE.Vector3(0, 3.4, 0)), `${ico('star')}<b>スター</b>`, 'lab maptag star');
    const Ls = this.st.players.map((_, k) => this.ui.label(() => this.pieces[k].headPos().clone().add(new THREE.Vector3(0, 0.6, 0)), `<img src="${thumbUrl(this.P(k).char)}">`, 'lab maptag face'));
    const shops = [...this.board.shops, ...this.board.diceShops].map((id) => this.ui.label(() => this.board.nodes[id].pos.clone().add(new THREE.Vector3(0, 2.2, 0)), `${ico(this.board.nodes[id].pass === 'shop' ? 'shop' : 'dices')}<b>${this.board.nodes[id].pass === 'shop' ? '道具屋' : 'ダイス屋'}</b>`, 'lab maptag shop'));
    await this.ui.menu([{ label: 'もどる', icon: 'roll', key: 'M' }], 'マップ');
    for (const x of [L, ...Ls, ...shops]) this.ui.unlabel(x);
  }

  // ---------- おわり ----------
  private async finale() {
    this.activeIdx = -1;
    this.cpuTurn = false;
    audio.bgm('result');
    this.cam.overview(1.6);
    await this.ui.banner('ゲーム終了!', 'ボーナススターの発表です', '#ff5d6c', 2000);
    const bonus: [string, string, (p: PState) => number][] = [
      ['ダイス王', 'とくべつなサイコロを いちばん たくさん使った', (p) => p.stats.diceUsed],
      ['あるき王', 'いちばん たくさん 歩いた', (p) => p.stats.steps],
      ['コイン王', 'いちばん たくさんコインを 持っていた', (p) => p.stats.maxCoins],
    ];
    for (const [title, desc, f] of bonus) {
      const best = Math.max(...this.st.players.map(f));
      const win = this.st.players.map((_, k) => k).filter((k) => f(this.P(k)) === best);
      await this.ui.say(`<b>${title}</b> ― ${desc}人は…`, { icon: 'crown', name: 'ボーナス' }, 1800);
      if (best <= 0 || win.length === this.st.players.length) {
        await this.ui.say('みんな同じ!今回はなし', { icon: 'crown', name: 'ボーナス' }, 1400);
        continue;
      }
      for (const k of win) {
        this.cam.track(() => this.pieces[k].pos, new THREE.Vector3(0, 4, 6.4), 2.6);
        await this.wait(800);
        this.P(k).stars++;
        audio.play('star_get');
        this.fx.confetti(this.pieces[k].pos, 50);
        this.pieces[k].setMood('happy', 2.5);
        this.refresh();
        await this.ui.say(`${this.name(k)}!(${best}) スターを1つ プレゼント!`, { img: thumbUrl(this.P(k).char) }, 1800);
      }
    }
    this.st.done = true;
    this.save();
    clearSave();
    this.hooks.onEnd(this.st);
  }

  quit() {
    this.stop();
    this.hooks.onQuit();
  }

  update(dt: number) {
    for (const d of this.dice) { d.root.userData.follow?.(); d.update(dt); }
    for (const p of this.pieces) p.update(dt);
    for (const a of this.arrows) a.position.y += Math.sin(performance.now() / 160) * 0.004;
    this.fx.update(dt);
  }
}

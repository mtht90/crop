import * as THREE from 'three';
import { CARD_SCALE, CardView, fanSlots, faceDownQuat, faceUpQuat } from './cards';
import { moveTo, wait } from './anim';
import { Cpu } from './chara';
import { JOKER, OldMaid, findPairs, newDeck, partnerOf, rankOf, shuffle } from './oldmaid';
import { Stage, TABLE_Y } from './stage';
import { play } from './audio';
import { ui } from './ui';
import type { TableGame, TagInfo } from './table';

// ババ抜きの進行と演出。席 0 = あなた(手前)、1 = 左、2 = 正面、3 = 右。
// 自分の番の人は、次の人(席番号が1つ先の、まだ残っている人)の手札から1枚引く。

/** ポーカーフェイスの度合い(1に近いほど顔に出ない) */
export const POKER_FACE: Record<string, number> = { free5: 0.75, kitsune: 0.55, ki: 0.3, 'neon-neko': 0.5 };

interface SeatView {
  name: string;
  cpu: Cpu | null;
  /** 手札の扇の要(カードはこの子として並ぶ)。goal へなめらかに追いつく */
  frame: THREE.Object3D;
  goal: THREE.Object3D;
  views: CardView[];
}

/** 扇の並びを frame の中の座標で求めるための、動かない基準 */
const LOCAL = new THREE.Object3D();

/** あなたの手札の大きさ(ほかの人のカードより少しだけ小さく) */
export const MY_SCALE = 1.1 / CARD_SCALE;

export class Game implements TableGame {
  readonly table = 'oval' as const;
  om = new OldMaid(4);
  seats: SeatView[] = [];
  private discardCount = 0;
  private pickResolve: ((i: number) => void) | null = null;
  pickable: CardView[] = [];
  private hoverIdx = -1;
  private offering = -1;
  turn = -1;
  /** 手札を手前へ出している度合い(0〜1)と、その席 */
  private pull = 0;
  private pullSeat = -1;
  running = false;
  /** 自分の番のとき、カメラを向ける先 */
  focus: THREE.Vector3 | null = null;

  constructor(readonly stage: Stage, cpus: Cpu[]) {
    const me: SeatView = { name: 'あなた', cpu: null, frame: new THREE.Object3D(), goal: new THREE.Object3D(), views: [] };
    this.seats = [me, ...cpus.map((c) => ({ name: c.name, cpu: c, frame: new THREE.Object3D(), goal: new THREE.Object3D(), views: [] }))];
    for (const s of this.seats) stage.scene.add(s.frame);
    me.frame.scale.setScalar(MY_SCALE);
  }

  setCpu(i: number, cpu: Cpu) {
    this.seats[i].cpu = cpu;
    this.seats[i].name = cpu.name;
  }

  /** 毎フレーム: 手札の扇を、持っている手(あなたは決まった位置)へ追いつかせる */
  update(dt: number) {
    // あなたが引く番は、手札だけを目の前へ出して大きく見せる(手が札の前に出ないように)
    const picking = this.offering >= 0 && this.offering === this.pullSeat && !!this.pickResolve;
    this.pull += ((picking ? 1 : 0) - this.pull) * Math.min(1, dt * 5);
    for (const s of this.seats) {
      s.cpu?.handFrame(s.goal);
      if (s.cpu && s === this.seats[this.pullSeat] && this.pull > 0.001) {
        const eye = this.stage.eye;
        // 相手の方向へ 0.4m ほどの所(画面の真ん中)に、大きく出す
        const dir = s.goal.position.clone().sub(eye).setY(0).normalize();
        const p = eye.clone().addScaledVector(dir, 0.4);
        p.y = eye.y - 0.1;
        const q = new THREE.Object3D();
        q.position.copy(p);
        q.lookAt(p.clone().multiplyScalar(2).sub(eye)); // 裏をあなたへ
        s.goal.position.lerp(p, this.pull);
        s.goal.quaternion.slerp(q.quaternion, this.pull);
      }
      const k = s.cpu ? 1 : Math.min(1, dt * 7);
      s.frame.position.lerp(s.goal.position, k);
      s.frame.quaternion.slerp(s.goal.quaternion, k);
    }
  }

  // ---------- 手札の置き場所 ----------

  /** 手札を手元に戻す(CPUは胸の前で持つ) */
  private homeFrame(i: number) {
    const s = this.seats[i];
    if (i === 0) {
      s.goal.position.copy(this.stage.eye).add(new THREE.Vector3(0, -0.2, -0.26));
      s.goal.lookAt(this.stage.eye);
    } else {
      s.cpu?.reachTo(null);
    }
  }

  /** CPU i が、to(相手の顔のあたり)へ手札を差し出す。カードの表は本人に向けたまま */
  private offer(i: number, to: THREE.Vector3) {
    this.seats[i].cpu?.reachTo(to);
  }

  private layout(i: number, dur = 0.35, lifted = -1) {
    const s = this.seats[i];
    const mine = i === 0;
    const slots = fanSlots(s.views.length, LOCAL, {
      radius: (mine ? 0.17 : 0.13) * CARD_SCALE,
      // 差し出しているときは、選びやすいよう大きめに広げる
      step: mine ? 0.14 : i === this.offering ? 0.2 : 0.1,
      max: mine ? 1.55 : i === this.offering ? 1.9 : 1.3,
      lifted,
      liftBy: 0.024 * CARD_SCALE,
    });
    return Promise.all(
      s.views.map((v, k) => {
        if (v.obj.parent !== s.frame) s.frame.attach(v.obj);
        return moveTo(v.obj, slots[k].pos, slots[k].quat, dur);
      }),
    );
  }

  private sortMine() {
    const s = this.seats[0];
    const key = (id: number) => (id === JOKER ? 99 : rankOf(id) * 4 + Math.floor(id / 13));
    s.views.sort((a, b) => key(a.id) - key(b.id));
    this.om.seats[0].hand = s.views.map((v) => v.id);
  }

  private discardSlot() {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random());
    const pos = new THREE.Vector3(Math.cos(a) * 0.34 * r, TABLE_Y + 0.0015 + this.discardCount * 0.0004, Math.sin(a) * 0.2 * r - 0.03);
    this.discardCount++;
    return { pos, quat: faceUpQuat(Math.random() * Math.PI * 2) };
  }

  // ---------- 1回の勝負 ----------

  clear() {
    for (const s of this.seats) {
      for (const v of s.views) v.obj.removeFromParent();
      s.views = [];
    }
    for (const o of [...this.stage.scene.children]) if (o.userData.discard) this.stage.scene.remove(o);
    this.discardCount = 0;
    this.om = new OldMaid(4);
  }

  async play() {
    this.running = true;
    ui.hideResult();
    this.clear();
    this.om = new OldMaid(4);
    for (const s of this.seats) s.cpu?.clearExpr();
    for (let i = 0; i < 4; i++) this.homeFrame(i);
    this.update(1);

    // 山札
    ui.say('カードを配ります');
    const deck = newDeck();
    const pile: CardView[] = deck.map((id, k) => {
      const v = new CardView(id);
      v.obj.position.set(0.0, TABLE_Y + 0.003 + k * 0.0004, 0.05);
      v.obj.userData.discard = true; // 配り終える前にゲームを替えても片付くように
      v.obj.quaternion.copy(faceDownQuat(0.2));
      this.stage.scene.add(v.obj);
      return v;
    });
    play('open');
    await wait(0.5);
    play('shuffle');
    await wait(0.9);

    // 配る(左隣から)
    let seat = 1;
    for (let k = pile.length - 1; k >= 0; k--) {
      const v = pile[k];
      const s = this.seats[seat];
      s.views.push(v);
      this.om.seats[seat].hand.push(v.id);
      const slots = fanSlots(s.views.length, LOCAL, { radius: (seat === 0 ? 0.17 : 0.13) * CARD_SCALE, step: seat === 0 ? 0.14 : 0.1, max: seat === 0 ? 1.55 : 1.3 });
      s.frame.attach(v.obj);
      void moveTo(v.obj, slots[slots.length - 1].pos, slots[slots.length - 1].quat, 0.32, { arc: 0.06 });
      if (k % 2 === 0) play('deal', 0.5);
      seat = (seat + 1) % 4;
      await wait(0.045);
    }
    await wait(0.4);
    this.sortMine();
    await Promise.all([0, 1, 2, 3].map((i) => this.layout(i, 0.35)));
    play('fan');

    // 最初に、同じ数字の組を捨てる
    ui.say('同じ数字の組を捨てます');
    await wait(0.4);
    for (let i = 0; i < 4; i++) {
      const pairs = findPairs(this.om.seats[i].hand);
      for (const [a, b] of pairs) await this.discard(i, a, b, 0.22);
      if (pairs.length >= 4) this.seats[i].cpu?.express('relaxed', 0.5, 1.5);
      await this.layout(i, 0.25);
    }
    this.om.settle([0, 1, 2, 3]);
    this.updateCounts();

    // 順番に引いていく(あなたから)
    let cur = 0;
    if (!this.om.active(0)) cur = this.om.nextActive(0);
    while (!this.om.over()) {
      const victim = this.om.nextActive(cur);
      this.turn = cur;
      const idx = cur === 0 ? await this.playerPick(victim) : await this.cpuPick(cur, victim);
      await this.transfer(victim, cur, idx);
      const gone = this.om.settle([victim, cur]);
      this.updateCounts();
      for (const g of gone) {
        const s = this.seats[g];
        s.cpu?.express('happy', 1, 3);
        ui.say(g === 0 ? 'あなたはあがりました！' : `${s.name}があがりました`, g === 0 ? 'turn' : 'normal');
        play('chip', 0.6);
        await wait(1.1);
      }
      if (this.om.over()) break;
      cur = this.om.nextActive(cur);
    }
    this.turn = -1;
    this.focus = null;
    await this.finish();
    this.running = false;
  }

  private updateCounts() {
    this.myCountChanged?.();
  }
  myCountChanged: (() => void) | null = null;

  /** 手札 i から2枚(組)を捨てる */
  private async discard(i: number, a: number, b: number, dur = 0.35) {
    const s = this.seats[i];
    const va = s.views.find((v) => v.id === a)!;
    const vb = s.views.find((v) => v.id === b)!;
    s.views = s.views.filter((v) => v !== va && v !== vb);
    this.om.seats[i].hand = this.om.seats[i].hand.filter((c) => c !== a && c !== b);
    const sa = this.discardSlot(), sb = this.discardSlot();
    va.obj.userData.discard = vb.obj.userData.discard = true;
    this.stage.scene.attach(va.obj);
    this.stage.scene.attach(vb.obj);
    play('place', 0.6);
    await Promise.all([moveTo(va.obj, sa.pos, sa.quat, dur, { arc: 0.08 }), moveTo(vb.obj, sb.pos, sb.quat, dur, { arc: 0.08, delay: 0.06 })]);
  }

  // ---------- あなたが引く ----------

  private playerPick(victim: number): Promise<number> {
    const s = this.seats[victim];
    this.offering = victim;
    ui.say(`あなたの番：${s.name}の手札から1枚選んでください`, 'turn');
    // 腕は伸ばさず、手札だけを目の前へ出す(手が札の前に出ないように)
    this.pullSeat = victim;
    void this.layout(victim, 0.45);
    // 自分の手札は右下へよける
    const me = this.seats[0];
    me.goal.position.copy(this.stage.eye).add(new THREE.Vector3(0.22, -0.23, -0.2));
    me.goal.lookAt(this.stage.eye);
    this.focus = s.frame.position; // 手と一緒に動くので、そのまま参照する
    for (const c of this.seats) if (c.cpu) this.lookAt(c.cpu, c === s ? this.stage.eye : s.frame.position);
    this.pickable = [...s.views];
    this.hoverIdx = -1;
    return new Promise((resolve) => {
      this.pickResolve = (i) => {
        this.pickable = [];
        this.pickResolve = null;
        this.focus = null;
        resolve(i);
      };
    });
  }

  /** カーソルがカードに乗ったとき(自分の番だけ) */
  hover(v: CardView | null) {
    if (!this.pickResolve || this.offering < 0) return;
    const s = this.seats[this.offering];
    const idx = v ? s.views.indexOf(v) : -1;
    if (idx === this.hoverIdx) return;
    this.hoverIdx = idx;
    void this.layout(this.offering, 0.12, idx);
    if (idx >= 0) this.tell(this.offering, s.views[idx].id);
  }

  pick(v: CardView) {
    if (!this.pickResolve || this.offering < 0) return;
    const idx = this.seats[this.offering].views.indexOf(v);
    if (idx >= 0) this.pickResolve(idx);
  }

  /** 選ぼうとしているカードで、相手の顔に出るかどうか */
  private tell(seat: number, id: number) {
    const s = this.seats[seat];
    const cpu = s.cpu;
    if (!cpu) return;
    const pf = POKER_FACE[cpu.key] ?? 0.5;
    const hasJoker = this.om.seats[seat].hand.includes(JOKER);
    const r = Math.random();
    if (hasJoker && id === JOKER) {
      if (r > pf) cpu.express('happy', 0.45, 1.1);
    } else if (hasJoker) {
      if (r > pf + 0.15) cpu.express('sad', 0.35, 1.0);
    } else if (r < 0.08) {
      cpu.express(Math.random() < 0.5 ? 'happy' : 'relaxed', 0.3, 0.9); // 引っかけ
    }
  }

  // ---------- CPUが引く ----------

  private async cpuPick(cur: number, victim: number): Promise<number> {
    const me = this.seats[cur];
    const vs = this.seats[victim];
    ui.say(`${me.name}が${victim === 0 ? 'あなた' : vs.name}の手札から引きます`);
    for (const c of this.seats) if (c.cpu) this.lookAt(c.cpu, c === me ? vs.frame.position : me.frame.position);
    if (victim === 0) {
      // 取られるときは、取る相手の方を向き、手札もそちらへ差し出す
      const eye = this.stage.eye;
      const toward = me.cpu!.eye().sub(eye).setY(0).normalize();
      vs.goal.position.copy(eye).addScaledVector(toward, 0.36).setY(1.0);
      vs.goal.lookAt(eye);
      this.focus = me.cpu!.eye().lerp(vs.goal.position, 0.55);
      me.cpu?.reachTo(vs.goal.position); // あなたの手札へ手をのばす
    } else {
      this.offer(victim, me.cpu!.eye());
    }
    await wait(0.5 + Math.random() * 0.6);
    const n = vs.views.length;
    // 迷うふり: いくつかのカードに手をのばす
    const tries = 1 + Math.floor(Math.random() * 3);
    let idx = Math.floor(Math.random() * n);
    for (let k = 0; k < tries; k++) {
      idx = Math.floor(Math.random() * n);
      await this.layout(victim, 0.16, idx);
      if (victim !== 0) this.tell2(victim, vs.views[idx].id);
      await wait(0.35 + Math.random() * 0.35);
    }
    return idx;
  }

  /** CPU同士: 引かれそうなカードで顔に出る(あなたへのヒント) */
  private tell2(seat: number, id: number) {
    const cpu = this.seats[seat].cpu;
    if (!cpu) return;
    const pf = POKER_FACE[cpu.key] ?? 0.5;
    if (id === JOKER && Math.random() > pf + 0.1) cpu.express('happy', 0.35, 0.8);
  }

  // ---------- 1枚移す ----------

  private async transfer(victim: number, drawer: number, idx: number) {
    const vs = this.seats[victim];
    const ds = this.seats[drawer];
    const v = vs.views.splice(idx, 1)[0];
    this.om.seats[victim].hand.splice(idx, 1);
    const partner = partnerOf(this.om.seats[drawer].hand, v.id);
    ds.views.push(v);
    this.om.seats[drawer].hand.push(v.id);
    if (drawer === 0) {
      this.homeFrame(0);
      this.sortMine();
    }
    play('deal', 0.8);
    this.offering = -1;
    this.homeFrame(victim);
    this.homeFrame(drawer);
    await Promise.all([this.layout(drawer, 0.45), this.layout(victim, 0.4)]);
    if (victim === 0) this.focus = null; // 正面へ戻る

    const joker = v.id === JOKER;
    if (joker) {
      vs.cpu?.express('happy', 0.9, 2.2);
      if (drawer === 0) {
        ui.say('ババを引いてしまった…', 'warn');
      } else {
        const pf = POKER_FACE[ds.cpu!.key] ?? 0.5;
        if (Math.random() > pf) ds.cpu!.express('surprised', 0.75, 1.2);
        // ババを持ったら、手札を混ぜて隠す
        await wait(0.6);
        shuffle(ds.views);
        this.om.seats[drawer].hand = ds.views.map((x) => x.id);
        play('shove', 0.6);
        await this.layout(drawer, 0.3);
      }
      await wait(0.6);
    } else if (victim !== 0 && vs.cpu && this.om.seats[victim].hand.includes(JOKER) && Math.random() > (POKER_FACE[vs.cpu.key] ?? 0.5)) {
      vs.cpu.express('sad', 0.35, 1.0); // ババを引いてくれなかった
    }

    if (partner >= 0) {
      await wait(drawer === 0 ? 0.45 : 0.3);
      await this.discard(drawer, v.id, partner);
      await this.layout(drawer, 0.3);
      if (ds.cpu && Math.random() < 0.5) ds.cpu.express('relaxed', 0.5, 1.0);
      if (drawer === 0) ui.say('そろったので捨てました');
    } else if (drawer === 0 && !joker) {
      ui.say('そろいませんでした');
    }
    if (drawer === 0) await wait(0.5);
  }

  private lookAt(cpu: Cpu, p: THREE.Vector3) {
    cpu.lookGoal.copy(p);
  }

  // ---------- 終わり ----------

  private async finish() {
    const loser = this.om.loser();
    const ls = this.seats[loser];
    for (const s of this.seats) if (s.cpu) this.lookAt(s.cpu, s === ls ? s.frame.position : this.stage.eye);
    // ババをめくって見せる
    const jv = ls.views.find((v) => v.id === JOKER);
    if (jv) {
      this.stage.scene.attach(jv.obj);
      const slot = this.discardSlot();
      slot.pos.set(0, TABLE_Y + 0.02, 0.15);
      await moveTo(jv.obj, slot.pos, faceUpQuat(0), 0.6, { arc: 0.12 });
      play('place');
    }
    ls.cpu?.express('sad', 1, 6);
    for (const s of this.seats) if (s !== ls) s.cpu?.express('happy', 0.9, 5);
    ui.say(loser === 0 ? 'あなたがババを持って負けました…' : `${ls.name}がババを持って負けました`, loser === 0 ? 'warn' : 'turn');
    await wait(1.6);
    const rows = this.seats
      .map((s, i) => ({ i, s, place: this.om.seats[i].place }))
      .sort((a, b) => (a.place || 99) - (b.place || 99))
      .map(({ i, s, place }) => ({ place: place ? `${place}位` : '負け', name: s.name, me: i === 0, lose: place === 0 }));
    const myPlace = this.om.seats[0].place;
    ui.result(rows, myPlace === 1 ? '1位であがり！' : myPlace ? `${myPlace}位であがり` : 'ババが残ってしまった…');
  }

  /** 名札の表示用 */
  info(): TagInfo[] {
    return this.seats.map((s, i) => {
      const out = this.om.seats[i].place > 0;
      return { name: s.name, sub: out ? 'あがり' : `${s.views.length}枚`, out, turn: this.turn === i };
    });
  }

  mine() {
    return this.om.seats[0].place > 0 ? 'あなた：あがり' : `あなたの手札：${this.seats[0].views.length}枚`;
  }
}

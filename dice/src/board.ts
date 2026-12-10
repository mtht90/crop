// すごろく盤: マスのつながり(グラフ)と位置
import * as THREE from 'three';
import type { SpaceType } from './defs';

// 通過点(歩数に数えない): スターの置き場・道具屋・ダイス屋
export type PassKind = 'star' | 'shop' | 'diceShop';
export interface Node {
  id: number;
  pos: THREE.Vector3; // 地面の高さ込み
  type: SpaceType | null; // 普通のマス(通過点は null)
  pass: PassKind | null;
  next: number[];
  prev: number[];
  dir: THREE.Vector3; // 進む向き(水平・長さ1)
}

// 記号: S=スタート B=青 R=赤 E=ハプニング L=ラッキー D=ダイス W=ワープ G=おばけ K=銀行 / *=スター置き場 $=道具屋 %=ダイス屋
const CODE: Record<string, SpaceType | PassKind> = {
  S: 'start', B: 'blue', R: 'red', E: 'event', L: 'lucky', D: 'dice', W: 'warp', G: 'ghost', K: 'bank',
  '*': 'star', $: 'shop', '%': 'diceShop',
};

type P2 = [number, number];
// 外まわり(閉じた道)。スタートは手前の真ん中、右(東)へ進む
const MAIN_PTS: P2[] = [
  [0, 19], [10, 19.5], [19, 16], [25, 7], [25, -3], [21, -12], [12, -18], [0, -19.5],
  [-12, -18], [-21, -12], [-25.5, -3], [-25, 7], [-19, 16], [-10, 19.5],
];
const MAIN = 'SBBLB$BRBEBDB*BBRBEBKBBWB*BBGBEDBBRB*BLBBEBRBB';
// 近道(東 → 広場 → 西): 町の真ん中を通る。店が近いが赤マスとおばけが多い
const SHORT_A = { from: [25, 7] as P2, to: [-25, 7] as P2, via: [[17, 6], [9, 2.5], [0, 1.5], [-9, 2.5], [-17, 6]] as P2[], types: 'BRB%BGB*BRBEB' };
// 北の分かれ道(北 → 広場): 広場へ下りる近道
const SHORT_C = { from: [0, -19.5] as P2, toShort: [0, 1.5] as P2, via: [[0, -13], [0, -7]] as P2[], types: 'BLBEB' };

export class Board {
  nodes: Node[] = [];
  start = 0;
  starSpots: number[] = [];
  shops: number[] = [];
  diceShops: number[] = [];

  constructor(ground: (x: number, z: number) => number) {
    const mk = (x: number, z: number, code: string): Node => {
      const k = CODE[code];
      if (!k) throw new Error('bad code ' + code);
      const isPass = k === 'star' || k === 'shop' || k === 'diceShop';
      const n: Node = {
        id: this.nodes.length, pos: new THREE.Vector3(x, ground(x, z), z),
        type: isPass ? null : (k as SpaceType), pass: isPass ? (k as PassKind) : null,
        next: [], prev: [], dir: new THREE.Vector3(1, 0, 0),
      };
      this.nodes.push(n);
      return n;
    };
    // 外まわり
    const loop = new THREE.CatmullRomCurve3(MAIN_PTS.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
    const N = MAIN.length;
    const pts = loop.getSpacedPoints(N).slice(0, N);
    const main = pts.map((p, i) => mk(p.x, p.z, MAIN[i]));
    main.forEach((n, i) => link(n, main[(i + 1) % N]));
    this.start = main[0].id;

    const nearest = (list: Node[], [x, z]: P2) => list.reduce((a, b) => (dist2(a, x, z) < dist2(b, x, z) ? a : b));
    const branch = (from: Node, to: Node, via: P2[], types: string) => {
      const ctrl = [from.pos, ...via.map(([x, z]) => new THREE.Vector3(x, 0, z)), to.pos].map((v) => new THREE.Vector3(v.x, 0, v.z));
      const c = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal');
      const ps = c.getSpacedPoints(types.length + 1).slice(1, types.length + 1);
      const ns = ps.map((p, i) => mk(p.x, p.z, types[i]));
      let prev = from;
      for (const n of ns) { link(prev, n); prev = n; }
      link(prev, to);
      return ns;
    };
    const a = branch(nearest(main, SHORT_A.from), nearest(main, SHORT_A.to), SHORT_A.via, SHORT_A.types);
    branch(nearest(main, SHORT_C.from), nearest(a, SHORT_C.toShort), SHORT_C.via, SHORT_C.types);

    for (const n of this.nodes) {
      if (n.pass === 'star') this.starSpots.push(n.id);
      if (n.pass === 'shop') this.shops.push(n.id);
      if (n.pass === 'diceShop') this.diceShops.push(n.id);
      // 進む向き = 前後のマスを結ぶ向き
      const nx = this.nodes[n.next[0]], pv = this.nodes[n.prev[0]];
      n.dir.set(nx.pos.x - pv.pos.x, 0, nx.pos.z - pv.pos.z).normalize();
    }
  }

  // 地面の高さが決まった後で位置を更新する
  isJunction(id: number) { return this.nodes[id].next.length > 1; }

  // マス a から b へ、何歩(数えるマスの数)で行けるか(進む向きのみ・最短)
  stepsTo(a: number, b: number, limit = 80): number {
    const seen = new Map<number, number>([[a, 0]]);
    const q = [a];
    while (q.length) {
      const id = q.shift()!;
      const d = seen.get(id)!;
      if (id === b && id !== a) return d;
      if (d > limit) continue;
      for (const nx of this.nodes[id].next) {
        const nd = d + (this.nodes[nx].type ? 1 : 0);
        if (nx === b) return nd;
        if (!seen.has(nx) || seen.get(nx)! > nd) { seen.set(nx, nd); q.push(nx); }
      }
    }
    return Infinity;
  }
  // 分かれ道で、b へ近い方の次のマス
  bestNext(id: number, target: number): number {
    const n = this.nodes[id];
    let best = n.next[0], bd = Infinity;
    for (const nx of n.next) {
      const d = nx === target ? 0 : this.stepsTo(nx, target);
      if (d < bd) { bd = d; best = nx; }
    }
    return best;
  }
  // スター置き場のひとつ手前(数えるマス)
  beforeStar(star: number): number {
    let id = this.nodes[star].prev[0];
    while (!this.nodes[id].type) id = this.nodes[id].prev[0];
    return id;
  }
  // 数えるマスだけ(ワープ先などに使う)
  get spaces() { return this.nodes.filter((n) => n.type && n.type !== 'start'); }
}

function link(a: Node, b: Node) {
  a.next.push(b.id);
  b.prev.push(a.id);
}
function dist2(n: Node, x: number, z: number) {
  return (n.pos.x - x) ** 2 + (n.pos.z - z) ** 2;
}

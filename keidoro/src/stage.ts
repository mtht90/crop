// ステージの読み込みと、当たり判定(BVH)・歩ける場所の格子(ナビ)の作成
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { MeshBVH, StaticGeometryGenerator, acceleratedRaycast } from 'three-mesh-bvh';
import { assetUrl, firstExisting, type GameConfig } from './config';

THREE.Mesh.prototype.raycast = acceleratedRaycast;

export interface Stage {
  root: THREE.Object3D;
  collider: THREE.Mesh;
  bvh: MeshBVH;
  bounds: THREE.Box3;
  isDevArena: boolean;
  playArea: [number, number, number, number] | null;
  nav: NavGrid;
  jail: THREE.Vector3;
  policeSpawn: THREE.Vector3;
  thiefSpawns: THREE.Vector3[];
}

export async function loadStage(cfg: GameConfig, onProgress: (r: number) => void): Promise<Stage> {
  const file = await firstExisting(cfg.stage.files);
  let root: THREE.Object3D;
  let isDevArena = false;
  if (file) {
    root = await loadModel(file, onProgress);
    let s = cfg.stage.scale;
    if (s === 'auto') {
      const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
      // センチメートル単位で作られたモデルはメートルに直す
      s = Math.max(size.x, size.z) > 1500 ? 0.01 : 1;
    }
    root.scale.multiplyScalar(s);
    root.rotation.y = THREE.MathUtils.degToRad(cfg.stage.rotationY);
    root.position.fromArray(cfg.stage.offset);
  } else {
    root = makeDevArena();
    isDevArena = true;
  }
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.receiveShadow = true;
      m.castShadow = false;
    }
  });

  // 当たり判定用に全メッシュを1つの形状にまとめる
  const meshes: THREE.Mesh[] = [];
  const exclude = new Set(cfg.stage.excludeFromCollision ?? []);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible || (m as THREE.SkinnedMesh).isSkinnedMesh) return;
    // 遠景など、歩いて行けない飾りは当たり判定に入れない
    for (let n: THREE.Object3D | null = m; n; n = n.parent) if (exclude.has(n.name)) return;
    meshes.push(m);
  });
  const gen = new StaticGeometryGenerator(meshes);
  gen.attributes = ['position'];
  const geom = gen.generate();
  const bvh = new MeshBVH(geom);
  geom.boundsTree = bvh;
  const collider = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }));
  const bounds = new THREE.Box3().setFromBufferAttribute(geom.attributes.position as THREE.BufferAttribute);

  const playArea = isDevArena ? null : cfg.stage.playArea ?? null;
  const nav = buildNav(collider, bounds, cfg.stage.navCeiling, playArea);
  const toV = (a: [number, number, number] | null) => (a ? new THREE.Vector3().fromArray(a) : null);
  const jail = toV(cfg.stage.jail) ?? nav.centerCell();
  const policeSpawn = toV(cfg.stage.policeSpawn) ?? nav.near(jail, 4, 8);
  const thiefBase = toV(cfg.stage.thiefSpawn);
  const thiefSpawns = thiefBase ? [thiefBase] : nav.farFrom(jail, 12);
  return { root, collider, bvh, bounds, isDevArena, playArea, nav, jail, policeSpawn, thiefSpawns };
}

async function loadModel(file: string, onProgress: (r: number) => void): Promise<THREE.Object3D> {
  const url = assetUrl(file);
  const prog = (e: ProgressEvent) => e.total && onProgress(e.loaded / e.total);
  if (file.endsWith('.fbx')) return new FBXLoader().loadAsync(url, prog);
  const gltf = await new GLTFLoader().loadAsync(url, prog);
  return gltf.scene;
}

/** ステージ素材がないときだけ使う、テスト用の床と箱(開発用) */
function makeDevArena(): THREE.Object3D {
  const g = new THREE.Group();
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x2a2d3a, roughness: 0.9 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x3b4052, roughness: 0.8 });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(60, 1, 60), floorMat);
  floor.position.y = -0.5;
  g.add(floor);
  const rand = mulberry(7);
  for (let i = 0; i < 26; i++) {
    const w = 2 + rand() * 6, d = 2 + rand() * 6, h = 2 + rand() * 6;
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    box.position.set((rand() - 0.5) * 50, h / 2, (rand() - 0.5) * 50);
    if (box.position.length() < 6) continue;
    g.add(box);
  }
  for (const [x, z, w, d] of [[0, 30, 60, 1], [0, -30, 60, 1], [30, 0, 1, 60], [-30, 0, 1, 60]]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 4, d), wallMat);
    wall.position.set(x, 2, z);
    g.add(wall);
  }
  return g;
}

function mulberry(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ───────────────────────── ナビ(歩ける場所の格子) ─────────────────────────

const CELL = 0.5;
const MAX_STEP = 0.45;
const AGENT_HEIGHT = 1.5;

export class NavGrid {
  readonly heights: Float32Array;
  readonly walk: Uint8Array;
  /** 4方向それぞれに進めるか(bit0:+x bit1:-x bit2:+z bit3:-z) */
  readonly links: Uint8Array;
  readonly comp: Int32Array;
  mainComp = -1;
  constructor(readonly nx: number, readonly nz: number, readonly minX: number, readonly minZ: number) {
    this.heights = new Float32Array(nx * nz);
    this.walk = new Uint8Array(nx * nz);
    this.links = new Uint8Array(nx * nz);
    this.comp = new Int32Array(nx * nz).fill(-1);
  }
  idx(ix: number, iz: number) {
    return iz * this.nx + ix;
  }
  cellOf(p: THREE.Vector3): number {
    const ix = Math.floor((p.x - this.minX) / CELL);
    const iz = Math.floor((p.z - this.minZ) / CELL);
    if (ix < 0 || iz < 0 || ix >= this.nx || iz >= this.nz) return -1;
    return this.idx(ix, iz);
  }
  center(i: number, out = new THREE.Vector3()) {
    const ix = i % this.nx, iz = Math.floor(i / this.nx);
    return out.set(this.minX + (ix + 0.5) * CELL, this.heights[i], this.minZ + (iz + 0.5) * CELL);
  }
  usable(i: number) {
    return i >= 0 && this.walk[i] === 1 && this.comp[i] === this.mainComp;
  }
  /** pに一番近い、主な歩行エリア内のセル */
  nearestUsable(p: THREE.Vector3): number {
    const c = this.cellOf(p);
    if (this.usable(c) && Math.abs(this.heights[c] - p.y) < 2) return c;
    let best = -1, bestD = Infinity;
    const ix0 = Math.floor((p.x - this.minX) / CELL), iz0 = Math.floor((p.z - this.minZ) / CELL);
    for (let r = 1; r < 60 && best < 0; r++) {
      for (let dz = -r; dz <= r; dz++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const ix = ix0 + dx, iz = iz0 + dz;
          if (ix < 0 || iz < 0 || ix >= this.nx || iz >= this.nz) continue;
          const i = this.idx(ix, iz);
          if (!this.usable(i)) continue;
          const d = dx * dx + dz * dz + (this.heights[i] - p.y) ** 2;
          if (d < bestD) (bestD = d), (best = i);
        }
    }
    return best;
  }
  usableCells(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.walk.length; i++) if (this.usable(i)) out.push(i);
    return out;
  }
  centerCell(): THREE.Vector3 {
    const cells = this.usableCells();
    const avg = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (const c of cells) avg.add(this.center(c, v));
    avg.divideScalar(Math.max(1, cells.length));
    // 周りが開けている場所を優先する
    let best = cells[0], bestScore = -Infinity;
    for (const c of cells) {
      const open = this.openness(c);
      const s = open * 2 - this.center(c, v).distanceTo(avg) * 0.15;
      if (s > bestScore) (bestScore = s), (best = c);
    }
    return this.center(best);
  }
  openness(i: number): number {
    const ix = i % this.nx, iz = Math.floor(i / this.nx);
    let n = 0;
    for (let dz = -3; dz <= 3; dz++)
      for (let dx = -3; dx <= 3; dx++) {
        const x = ix + dx, z = iz + dz;
        if (x < 0 || z < 0 || x >= this.nx || z >= this.nz) continue;
        const j = this.idx(x, z);
        if (this.usable(j) && Math.abs(this.heights[j] - this.heights[i]) < 0.6) n++;
      }
    return n / 49;
  }
  near(p: THREE.Vector3, minD: number, maxD: number): THREE.Vector3 {
    const v = new THREE.Vector3();
    const cand = this.usableCells().filter((c) => {
      const d = this.center(c, v).distanceTo(p);
      return d >= minD && d <= maxD;
    });
    if (!cand.length) return this.center(this.nearestUsable(p));
    cand.sort((a, b) => this.openness(b) - this.openness(a));
    return this.center(cand[0]);
  }
  farFrom(p: THREE.Vector3, count: number): THREE.Vector3[] {
    const v = new THREE.Vector3();
    // 壁ぎわの隅ではなく、周りが開けた場所から選ぶ
    let base = this.usableCells().filter((c) => this.openness(c) > 0.7);
    if (base.length < count * 4) base = this.usableCells();
    const cells = base.map((c) => ({ c, d: this.center(c, v).distanceTo(p) }));
    cells.sort((a, b) => b.d - a.d);
    const top = cells.slice(0, Math.max(count, Math.floor(cells.length * 0.25)));
    const out: THREE.Vector3[] = [];
    for (const t of top) {
      const c = this.center(t.c);
      if (out.every((o) => o.distanceTo(c) > 5)) out.push(c);
      if (out.length >= count) break;
    }
    return out.length ? out : [this.center(cells[0].c)];
  }
  randomCell(rand = Math.random): number {
    const cells = this.usableCells();
    return cells[Math.floor(rand() * cells.length)];
  }

  /** A*で経路を探す。戻り値はセル中心の点列 */
  findPath(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3[] | null {
    const s = this.nearestUsable(from), g = this.nearestUsable(to);
    if (s < 0 || g < 0) return null;
    if (s === g) return [this.center(g)];
    const n = this.walk.length;
    const gScore = new Float32Array(n).fill(Infinity);
    const came = new Int32Array(n).fill(-1);
    const closed = new Uint8Array(n);
    const heap = new MinHeap();
    const gx = g % this.nx, gz = Math.floor(g / this.nx);
    const h = (i: number) => {
      const dx = Math.abs((i % this.nx) - gx), dz = Math.abs(Math.floor(i / this.nx) - gz);
      return (Math.max(dx, dz) + 0.414 * Math.min(dx, dz)) * CELL;
    };
    gScore[s] = 0;
    heap.push(s, h(s));
    let iter = 0;
    while (heap.size && iter++ < 60000) {
      const cur = heap.pop();
      if (cur === g) break;
      if (closed[cur]) continue;
      closed[cur] = 1;
      for (const [nb, cost] of this.neighbors(cur)) {
        if (closed[nb]) continue;
        const t = gScore[cur] + cost;
        if (t < gScore[nb]) {
          gScore[nb] = t;
          came[nb] = cur;
          heap.push(nb, t + h(nb));
        }
      }
    }
    if (came[g] < 0) return null;
    const cells: number[] = [];
    for (let c = g; c !== s && c >= 0; c = came[c]) cells.push(c);
    cells.reverse();
    return cells.map((c) => this.center(c));
  }

  *neighbors(i: number): Generator<[number, number]> {
    const L = this.links[i];
    const nx = this.nx;
    const px = L & 1, mx = L & 2, pz = L & 4, mz = L & 8;
    if (px) yield [i + 1, CELL];
    if (mx) yield [i - 1, CELL];
    if (pz) yield [i + nx, CELL];
    if (mz) yield [i - nx, CELL];
    const D = CELL * 1.414;
    // 斜めは、両側の直交方向が通れて、行き先からも通れるときだけ
    if (px && pz && this.links[i + 1] & 4 && this.links[i + nx] & 1) yield [i + 1 + nx, D];
    if (px && mz && this.links[i + 1] & 8 && this.links[i - nx] & 1) yield [i + 1 - nx, D];
    if (mx && pz && this.links[i - 1] & 4 && this.links[i + nx] & 2) yield [i - 1 + nx, D];
    if (mx && mz && this.links[i - 1] & 8 && this.links[i - nx] & 2) yield [i - 1 - nx, D];
  }
}

function buildNav(collider: THREE.Mesh, b: THREE.Box3, ceiling: number | null, area: [number, number, number, number] | null): NavGrid {
  const nx = Math.ceil((b.max.x - b.min.x) / CELL);
  const nz = Math.ceil((b.max.z - b.min.z) / CELL);
  const nav = new NavGrid(nx, nz, b.min.x, b.min.z);
  const ray = new THREE.Raycaster();
  ray.firstHitOnly = true;
  const top = ceiling ?? b.max.y + 1;
  const down = new THREE.Vector3(0, -1, 0);
  const up = new THREE.Vector3(0, 1, 0);
  const o = new THREE.Vector3();

  for (let iz = 0; iz < nz; iz++)
    for (let ix = 0; ix < nx; ix++) {
      const i = nav.idx(ix, iz);
      o.set(b.min.x + (ix + 0.5) * CELL, top, b.min.z + (iz + 0.5) * CELL);
      if (area && (o.x < area[0] + 0.4 || o.z < area[1] + 0.4 || o.x > area[2] - 0.4 || o.z > area[3] - 0.4)) continue;
      ray.set(o, down);
      ray.far = top - b.min.y + 1;
      const hit = ray.intersectObject(collider)[0];
      if (!hit || !hit.face) continue;
      const n = hit.face.normal;
      if (Math.abs(n.y) < 0.65) continue;
      // 頭上に余裕があるか
      o.set(hit.point.x, hit.point.y + 0.15, hit.point.z);
      ray.set(o, up);
      ray.far = AGENT_HEIGHT;
      if (ray.intersectObject(collider).length) continue;
      nav.heights[i] = hit.point.y;
      nav.walk[i] = 1;
    }

  // 隣のセルへ行けるか(段差と、間に壁がないか)
  const dirs: [number, number, number][] = [[1, 0, 1], [-1, 0, 2], [0, 1, 4], [0, -1, 8]];
  const dv = new THREE.Vector3();
  for (let iz = 0; iz < nz; iz++)
    for (let ix = 0; ix < nx; ix++) {
      const i = nav.idx(ix, iz);
      if (!nav.walk[i]) continue;
      for (const [dx, dz, bit] of dirs) {
        const jx = ix + dx, jz = iz + dz;
        if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) continue;
        const j = nav.idx(jx, jz);
        if (!nav.walk[j] || Math.abs(nav.heights[j] - nav.heights[i]) > MAX_STEP) continue;
        nav.center(i, o);
        o.y = Math.max(nav.heights[i], nav.heights[j]) + 0.55;
        dv.set(dx, 0, dz);
        ray.set(o, dv);
        ray.far = CELL;
        if (ray.intersectObject(collider).length) continue;
        nav.links[i] |= bit;
      }
    }

  // つながっている範囲ごとに番号をつけ、一番広い範囲を使う
  let comp = 0, bestSize = 0;
  for (let i = 0; i < nav.walk.length; i++) {
    if (!nav.walk[i] || nav.comp[i] >= 0) continue;
    const stack = [i];
    nav.comp[i] = comp;
    let size = 0;
    while (stack.length) {
      const c = stack.pop()!;
      size++;
      for (const [nb] of nav.neighbors(c)) {
        if (nav.comp[nb] < 0 && nav.walk[nb]) {
          nav.comp[nb] = comp;
          stack.push(nb);
        }
      }
    }
    if (size > bestSize) (bestSize = size), (nav.mainComp = comp);
    comp++;
  }
  return nav;
}

class MinHeap {
  private ids: number[] = [];
  private keys: number[] = [];
  get size() {
    return this.ids.length;
  }
  push(id: number, key: number) {
    const ids = this.ids, keys = this.keys;
    let i = ids.length;
    ids.push(id);
    keys.push(key);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= key) break;
      ids[i] = ids[p];
      keys[i] = keys[p];
      i = p;
    }
    ids[i] = id;
    keys[i] = key;
  }
  pop(): number {
    const ids = this.ids, keys = this.keys;
    const top = ids[0];
    const lastId = ids.pop()!, lastKey = keys.pop()!;
    if (ids.length) {
      let i = 0;
      const n = ids.length;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && keys[c + 1] < keys[c]) c++;
        if (keys[c] >= lastKey) break;
        ids[i] = ids[c];
        keys[i] = keys[c];
        i = c;
      }
      ids[i] = lastId;
      keys[i] = lastKey;
    }
    return top;
  }
}

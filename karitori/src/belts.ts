import * as THREE from 'three';
import type { Assets } from './assets';
import { CELL, DIR, PIT, bi, bj, bkey, bx, bz, type Stats } from './data';
import { U } from './foliage';
import type { Belt } from './state';

/** まっすぐ続くひとつながり。(x, z) から (dx, dz) の向きへ len メートル。next: 終わりでつながる先(なければ -1) / pit: 終わりが穴 */
export type Line = { x: number; z: number; dx: number; dz: number; len: number; next: number; pit: boolean };
export const TOP = 0.27, HALF = 0.42;
const TILE = 2.5, MAX = 460;

/** 作物が売れる深さと、穴の底 */
const FLOOR = -0.12; export const DEEP = -7;
/** シャッターの、閉まる時間と開く時間 */
const SHUT = 0.45, OPEN = 1.3;
/** 穴と、好きな所に置けるコンベア */
export class Belts {
  readonly group = new THREE.Group(); lines: Line[] = []; mouth = 1; /** 穴が開いているか */ open = true; /** シャッターが合わさった・動きだした */ onShut: () => void = () => {}; onMove: (open: boolean) => void = () => {}; /** コンベアが流れているか */ run = true; /** シャッターの進みぐあい。0: 開いている / 1: 閉まっている */ private shut = 0; private jolt = 0; private doors: THREE.Object3D[] = []; private going = 0; readonly floor = FLOOR;
  private tiles: THREE.InstancedMesh; private tops: THREE.InstancedMesh; private pit = new THREE.Group(); private glow: THREE.MeshLambertMaterial[] = []; private hot = 0; private flow = { value: 0 }; private o = new THREE.Object3D();
  /** ます目 → その上を通る線 */
  private line = new Map<number, number>(); readonly ghost = new THREE.Group(); private frame = new THREE.Group(); private tint: THREE.MeshLambertMaterial; private pops: { x: number; z: number; a: number; t: number; s: number }[] = []; private pop: THREE.InstancedMesh;
  constructor(a: Assets) {
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, n = MAX) => { const i = new THREE.InstancedMesh(g, m, n); i.count = 0; i.frustumCulled = false; i.receiveShadow = true; this.group.add(i); return i; };
    const body = a.part('belt')[0].material as THREE.MeshLambertMaterial;
    this.tiles = inst(a.geo('belt'), body); this.tiles.castShadow = true; this.tops = inst(this.top(), this.rubber(this.flow)); this.pop = inst(a.geo('belt'), body, 24);
    // 置く前に見える、すけた1枚
    this.tint = new THREE.MeshLambertMaterial({ color: '#8dffb0', emissive: '#1f7a3c', transparent: true, opacity: 0.55, depthWrite: false }); const arrow = this.rubber(this.flow); arrow.transparent = true; arrow.opacity = 0.85;
    const gb = new THREE.Mesh(a.geo('belt'), this.tint), gt = new THREE.Mesh(this.top(), arrow); gt.position.y = 0.01; this.ghost.add(gb, gt); this.ghost.visible = false; this.group.add(this.ghost);
    const fm = new THREE.MeshBasicMaterial({ color: '#ffb02e', side: THREE.DoubleSide }), bar = (w: number, h: number, d: number, x: number, y: number, z: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), fm); m.position.set(x, y, z); return m; };
    for (let i = 0; i < 4; i++) { const c = new THREE.Group(); c.add(bar(0.34, 0.06, 0.06, 0.17, 0.34, 0.03), bar(0.06, 0.06, 0.34, 0.03, 0.34, 0.17), bar(0.06, 0.34, 0.06, 0.03, 0.17, 0.03)); this.frame.add(c); } this.frame.visible = false; this.group.add(this.frame);
    const gate = a.make('portal'); gate.traverse((m) => { if (m instanceof THREE.Mesh) { const k = (m.material as THREE.MeshLambertMaterial).clone(); k.color.multiplyScalar(1.2); m.material = k; this.glow.push(k); } });
    // ふちと同じ石を、下へ積んでいく。深いほど暗い
    const N = 16; for (const p of a.part('portal')) {
      const m = (p.material as THREE.MeshLambertMaterial).clone(); m.onBeforeCompile = (s) => { s.vertexShader = 'varying float vD;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vD = (modelMatrix * instanceMatrix * vec4(position, 1.0)).y;'); s.fragmentShader = 'varying float vD;\n' + s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight *= 0.72 * exp(min(0.0, vD + 0.3) * 0.95);\n#include <opaque_fragment>'); };
      const w = new THREE.InstancedMesh(p.geometry, m, N); w.frustumCulled = false; w.receiveShadow = true; for (let i = 0; i < N; i++) { this.o.position.set(0, -0.43 - i * 0.45, 0); this.o.rotation.set(0, 1.1 + i * 1.93, 0); const e = 1.03 + Math.sin(i * 2.7) * 0.02; this.o.scale.set(e, 1.02, e); this.o.updateMatrix(); w.setMatrixAt(i, this.o.matrix); } this.pit.add(w);
    }
    const d = new THREE.Mesh(new THREE.CircleGeometry(1.7, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#000' })); d.position.y = DEEP; this.pit.add(gate, d);
    for (const r of [0, Math.PI]) { const k = a.make('shutter'); k.rotation.y = r; k.position.y = -0.03; k.traverse((m) => { if (m instanceof THREE.Mesh) { m.receiveShadow = true; m.castShadow = false; } }); k.visible = false; this.doors.push(k); this.pit.add(k); }
    this.pit.position.set(PIT.x, 0, PIT.z); this.group.add(this.pit);
  }
  /** 地面を抜く半径 */
  get cut() { return 1.3 * this.mouth; }
  /** 動きを見せずに、開け閉めを終える */
  snap() { this.shut = this.open ? 0 : 1; this.going = this.jolt = 0; this.slide(); }
  private slide() { const x = (1 - this.shut) * 1.46 + this.jolt; this.doors.forEach((d, i) => { d.visible = this.shut > 0; d.position.x = i ? -x : x; }); }
  /** 終業でいきおいよく閉まり、朝はゆっくり開く */
  private gate(dt: number) {
    const to = this.open ? 0 : 1; if (this.shut === to && !this.jolt) { this.going = 0; return; }
    if (this.shut !== to) { if (!this.going) this.onMove(this.open); this.going += dt; const was = this.shut; if (this.open) { const e = Math.min(1, this.going / OPEN); this.shut = 1 - e * e * (3 - 2 * e); } else { this.shut = Math.min(1, (this.going / SHUT) ** 2); } if (this.shut === to) { this.going = 0; if (was < 1 && to) { this.jolt = 0.001; this.onShut(); } } }
    else { this.going += dt; const t = this.going; this.jolt = t > 0.3 ? 0 : 0.075 * Math.abs(Math.sin(t * 21)) * (1 - t / 0.3); if (!this.jolt && t > 0.3) this.going = 0; } // 合わさって、はね返る
    this.slide();
  }
  /** ベルトの面(1枚で TILE m。x の向きへ流れる) */
  private top() { const g = new THREE.PlaneGeometry(TILE, 0.72).rotateX(-Math.PI / 2); g.translate(0, TOP, 0); return g; }
  private rubber(flow: { value: number }) {
    const m = new THREE.MeshLambertMaterial({ color: '#fff', polygonOffset: true, polygonOffsetFactor: -2 });
    m.onBeforeCompile = (s) => {
      s.uniforms.uFlow = flow; s.vertexShader = 'varying vec2 vB;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n mat4 bm = modelMatrix;\n#ifdef USE_INSTANCING\n bm = bm * instanceMatrix;\n#endif\n vB = vec2(dot((bm * vec4(position, 1.0)).xyz, normalize(bm[0].xyz)), position.z);');
      s.fragmentShader = 'uniform float uFlow; varying vec2 vB;\n' + s.fragmentShader.replace('#include <map_fragment>', `float a = fract((vB.x - uFlow + abs(vB.y) * 0.75) / 0.625); float w = fwidth(a) + 0.02; float k = smoothstep(0.0, w, a) * smoothstep(0.24 + w, 0.24, a) * step(abs(vB.y), 0.25);
        diffuseColor.rgb = mix(vec3(0.02, 0.055, 0.19), vec3(0.95, 0.42, 0.04), k); diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(0.3, 0.36, abs(vB.y));`);
    };
    return m;
  }
  /** 終わりの所から、そのまま穴へ落ちるか */
  drops(i: number, j: number, d: number) { const [dx, dz] = DIR[d], ex = bx(i) + dx * 0.75, ez = bz(j) + dz * 0.75; return Math.hypot(ex - PIT.x, ez - PIT.z) < PIT.r * this.mouth + 0.75 && dx * (PIT.x - bx(i)) + dz * (PIT.z - bz(j)) > 0; }
  /** 置いてある物に合わせて、つなぎなおす */
  lay(tiles: Map<number, number>, st: Stats, arms: number[] = []) {
    this.mouth = st.mouth; const L: Line[] = [], ends: number[] = []; this.line.clear(); const mask = U.belt.value.image.data as Uint8Array; mask.fill(0); for (const k of arms) mask[k] = 255;
    const step = (k: number, d: number) => bkey(bi(k) + DIR[d][0], bj(k) + DIR[d][1]);
    for (const [k, d] of tiles) {
      mask[k] = 255; if (tiles.get(step(k, (d + 2) % 4)) === d) continue;
      let e = k, n = 1; this.line.set(k, L.length); while (tiles.get(step(e, d)) === d) { e = step(e, d); n++; this.line.set(e, L.length); }
      const [dx, dz] = DIR[d]; L.push({ x: bx(bi(k)) - dx * CELL / 2, z: bz(bj(k)) - dz * CELL / 2, dx, dz, len: n * CELL, next: -1, pit: this.drops(bi(e), bj(e), d) }); ends.push(step(e, d));
    }
    L.forEach((l, q) => { const d = tiles.get(ends[q]); if (d !== undefined && !(DIR[d][0] === -l.dx && DIR[d][1] === -l.dz)) { l.next = this.line.get(ends[q]) ?? -1; l.pit = false; } });
    U.belt.value.needsUpdate = true; this.lines = L; let k = 0; const o = this.o;
    for (const l of L) { const n = Math.max(1, Math.round(l.len / TILE)), s = l.len / n; for (let i = 0; i < n && k < MAX; i++) { const d = (i + 0.5) * s; o.position.set(l.x + l.dx * d, 0.005, l.z + l.dz * d); o.rotation.set(0, Math.atan2(-l.dz, l.dx), 0); o.scale.set(s / TILE, 1, 1); o.updateMatrix(); this.tiles.setMatrixAt(k, o.matrix); this.tops.setMatrixAt(k++, o.matrix); } }
    for (const m of [this.tiles, this.tops]) { m.count = k; m.instanceMatrix.needsUpdate = true; }
  }
  /** この場所を通るベルト。なければ -1 */
  at(x: number, z: number, pad = 0) {
    for (const [ox, oz] of pad ? [[0, 0], [pad, 0], [-pad, 0], [0, pad], [0, -pad]] : [[0, 0]]) { const n = this.line.get(bkey(Math.round((x + ox) / CELL), Math.round((z + oz - bz(0)) / CELL))); if (n === undefined) continue; const l = this.lines[n]; if (Math.abs((x - l.x) * l.dz - (z - l.z) * l.dx) < HALF + 0.03 + pad) return n; }
    return -1;
  }
  /** いちばん近いベルトの上の点 */
  near(x: number, z: number, max: number) {
    let best = max, r: { x: number; z: number; d: number } | null = null;
    for (const l of this.lines) { const a = Math.max(0.3, Math.min(l.len - 0.3, (x - l.x) * l.dx + (z - l.z) * l.dz)), px = l.x + l.dx * a, pz = l.z + l.dz * a, d = Math.hypot(px - x, pz - z); if (d < best) { best = d; r = { x: px, z: pz, d }; } } return r;
  }
  /** まだ落ちるすきまがある。閉まりかけのあいだは、すべりこめる */
  get gap() { return this.open || this.shut < 0.7; }
  /** 穴の口の中か */
  inPit(x: number, z: number, pad = 0) { return this.gap && Math.hypot(x - PIT.x, z - PIT.z) < PIT.r * this.mouth + pad; }
  /** 置いてある物を見ているときの、四すみのかど。cells: その物のます目 / null で消す */
  mark(cells: number[] | null) {
    const f = this.frame; f.visible = !!cells; if (!cells) return; const X = cells.map((k) => bx(bi(k))), Z = cells.map((k) => bz(bj(k))), p = CELL / 2 + 0.05, x0 = Math.min(...X) - p, x1 = Math.max(...X) + p, z0 = Math.min(...Z) - p, z1 = Math.max(...Z) + p;
    f.children.forEach((c, i) => { c.position.set(i % 2 ? x1 : x0, 0, i > 1 ? z1 : z0); c.scale.set(i % 2 ? -1 : 1, 1, i > 1 ? -1 : 1); });
  }
  /** 置く場所の見本。ok: 置ける / null で消す */
  aim(p: (Belt & { ok: boolean }) | null) { this.ghost.visible = !!p; if (!p) return; const [dx, dz] = DIR[p.d], m = (p.n - 1) / 2; this.ghost.position.set(bx(bi(p.k) + dx * m), 0.02, bz(bj(p.k) + dz * m)); this.ghost.rotation.y = Math.atan2(-dz, dx); this.ghost.scale.x = (p.n * CELL) / TILE; this.tint.color.set(p.ok ? '#8dffb0' : '#ff6a5a'); this.tint.emissive.set(p.ok ? '#1f7a3c' : '#8a1a10'); }
  /** 置いたときの、ぽんとふくらむ動き */
  thump(b: Belt) { const [dx, dz] = DIR[b.d], n = Math.max(1, Math.round((b.n * CELL) / TILE)); for (let i = 0; i < n && this.pops.length < 24; i++) { const m = ((i + 0.5) / n) * b.n - 0.5; this.pops.push({ x: bx(bi(b.k) + dx * m), z: bz(bj(b.k) + dz * m), a: Math.atan2(-dz, dx), t: -i * 0.25, s: (b.n * CELL) / n / TILE }); } }
  /** hot: 穴をねらっている */
  update(dt: number, speed: number, hot: boolean, t: number) {
    if (!this.open) hot = false; this.gate(dt); this.flow.value = (this.flow.value + dt * speed * (this.run ? 1 : 0)) % 0.625; this.hot += ((hot ? 1 : 0) - this.hot) * Math.min(1, dt * 14);
    for (const m of this.glow) m.emissive.setRGB(0.1, 0.065, 0.015).multiplyScalar(this.hot * (0.6 + Math.sin(t * 9) * 0.3)); this.pit.scale.set(this.mouth, 1, this.mouth);
    this.pops = this.pops.filter((p) => (p.t += dt * 5) < 1); this.pops.forEach((p, i) => { const s = 1 + Math.sin(Math.max(0, p.t) * Math.PI) * 0.2; this.o.position.set(p.x, 0.005, p.z); this.o.rotation.set(0, p.a, 0); this.o.scale.set(p.s, s, s); this.o.updateMatrix(); this.pop.setMatrixAt(i, this.o.matrix); }); this.pop.count = this.pops.length; if (this.pops.length) this.pop.instanceMatrix.needsUpdate = true;
  }
}

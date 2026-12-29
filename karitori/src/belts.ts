import * as THREE from 'three';
import type { Assets } from './assets';
import { AISLE, FRONT, HOLES, MAXN, PIT, RAIL, SPACING, lanes, type HoleId, type Stats } from './data';
import { U } from './foliage';

/** 1本のベルト。(x, z) から (dx, dz) の向きへ len メートル。next: 終わりでつながる先(-1 なら穴) */
export type Line = { x: number; z: number; dx: number; dz: number; len: number; next: number };
export const TOP = 0.27, HALF = 0.42;
const AX = (AISLE + 0.5 - (MAXN - 1) / 2) * SPACING, TILE = 2.5, MAX = 90;

/** 案ごとの違い。floor: 作物が消える深さ / dark: 底の暗い板の高さ / liquid: 中身の面 */
const STYLE: Record<HoleId, { floor: number; dark: number; ink: string; cut: number }> = { well: { floor: -1.3, dark: -1.3, ink: '#03070a', cut: 1.2 }, mouth: { floor: -0.7, dark: -1.5, ink: '#1a0212', cut: 1.2 }, pot: { floor: -0.02, dark: -2, ink: '#0b2a08', cut: 1.2 }, portal: { floor: -0.12, dark: -0.4, ink: '#061a33', cut: 1.3 } };
/** 地面より下は、奥ほど暗く */
const deep = (ink: THREE.Color, low: number) => (s: THREE.WebGLProgramParametersWithUniforms) => {
  s.uniforms.uInk = { value: ink }; s.vertexShader = 'varying float vD;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vD = position.y;');
  s.fragmentShader = 'varying float vD; uniform vec3 uInk;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n diffuseColor.rgb = mix(uInk, diffuseColor.rgb, smoothstep(${low.toFixed(2)}, 0.12, vD) * 0.92 + 0.08);`);
};
/** 穴と、そこへ向かうベルト */
export class Belts {
  readonly group = new THREE.Group(); lines: Line[] = []; mouth = 1; style: HoleId = 'well'; floor = -1.3;
  private tiles: THREE.InstancedMesh; private tops: THREE.InstancedMesh; private legs: THREE.InstancedMesh; private pit = new THREE.Group(); private skins = {} as Record<HoleId, THREE.Group>; private glow: THREE.MeshLambertMaterial[] = []; private swirl: THREE.Object3D | null = null; private foam: THREE.Object3D | null = null; private hot = 0; private gulp = 0; private flow = { value: 0 }; private o = new THREE.Object3D();
  constructor(a: Assets) {
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, n = MAX) => { const i = new THREE.InstancedMesh(g, m, n); i.count = 0; i.frustumCulled = false; i.receiveShadow = true; this.group.add(i); return i; };
    this.tiles = inst(a.geo('belt'), a.part('belt')[0].material as THREE.Material); this.tiles.castShadow = true; this.tops = inst(this.top(), this.rubber(this.flow)); this.legs = inst(a.geo('leg'), a.part('leg')[0].material as THREE.Material, 40); this.legs.castShadow = true;
    for (const { id } of HOLES) {
      const o = a.make(id), st = STYLE[id], ink = new THREE.Color(st.ink); o.traverse((m) => { if (m instanceof THREE.Mesh) { const k = (m.material as THREE.MeshLambertMaterial).clone(); k.color.multiplyScalar(id === 'mouth' ? 1.25 : 1.35); k.onBeforeCompile = deep(ink, st.floor); if (k.name === 'PortalSurface') { k.color.setRGB(0.5, 0.9, 1.3); k.emissiveIntensity = 0.9; this.swirl = m; } if (k.name === 'Bubbles') { this.foam = m; m.castShadow = false; k.transparent = true; k.opacity = 0.9; } m.material = k; this.glow.push(k); } });
      // 底は暗く
      const d = new THREE.Mesh(new THREE.CircleGeometry(1.5, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: st.ink })); d.position.y = st.dark; o.add(d);
      const wall = new THREE.Mesh(new THREE.CylinderGeometry(st.cut + 0.06, st.cut, 1.7, 40, 1, true).translate(0, -0.85, 0), new THREE.MeshLambertMaterial({ color: '#3d2413', side: THREE.BackSide })); (wall.material as THREE.MeshLambertMaterial).onBeforeCompile = (h) => { h.vertexShader = 'varying float vD;\n' + h.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vD = position.y;'); h.fragmentShader = 'varying float vD;\n' + h.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= smoothstep(-1.3, 0.1, vD);'); }; o.add(wall); this.skins[id] = o; this.pit.add(o);
    }
    this.pit.position.set(PIT.x, 0, PIT.z); this.group.add(this.pit); this.look('well');
  }
  /** 穴のデザインを替える */
  look(id: HoleId) { this.style = id; this.floor = STYLE[id].floor; for (const h of HOLES) this.skins[h.id].visible = h.id === id; }
  /** 地面を抜く半径 */
  get cut() { return STYLE[this.style].cut * this.mouth; }
  /** 作物が入って、ごくりと動く */
  eat() { this.gulp = 1; }
  /** ベルトの面(1枚で TILE m。x の向きへ流れる) */
  private top() { const g = new THREE.PlaneGeometry(TILE, 0.72).rotateX(-Math.PI / 2); g.translate(0, TOP, 0); return g; }
  private rubber(flow: { value: number }) {
    const m = new THREE.MeshLambertMaterial({ color: '#fff', polygonOffset: true, polygonOffsetFactor: -2 });
    m.onBeforeCompile = (s) => {
      s.uniforms.uFlow = flow; s.vertexShader = 'varying vec2 vB;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\n vB = vec2(position.x * length(instanceMatrix[0].xyz), position.z);\n#else\n vB = position.xz;\n#endif');
      s.fragmentShader = 'uniform float uFlow; varying vec2 vB;\n' + s.fragmentShader.replace('#include <map_fragment>', `float a = fract((vB.x - uFlow + abs(vB.y) * 0.75) / 0.625); float w = fwidth(a) + 0.02; float k = smoothstep(0.0, w, a) * smoothstep(0.24 + w, 0.24, a) * step(abs(vB.y), 0.25);
        diffuseColor.rgb = mix(vec3(0.02, 0.055, 0.19), vec3(0.95, 0.42, 0.04), k); diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(0.3, 0.36, abs(vB.y));`);
    };
    return m;
  }
  /** 持っている強化に合わせて、置きなおす */
  lay(st: Stats) {
    const { main, cross } = lanes(st), L: Line[] = [], hw = st.n * SPACING / 2; this.mouth = st.mouth;
    const z1 = PIT.z - PIT.r * st.mouth + 0.05, edge = FRONT + SPACING / 2;
    if (st.rail) {
      const z0 = main ? edge - main * SPACING : Math.max(edge, z1 - RAIL[st.rail]); L.push({ x: AX, z: z0, dx: 0, dz: 1, len: z1 - z0, next: -1 });
      const side = (z: number) => { for (const s of [-1, 1]) L.push({ x: s * hw, z, dx: -s, dz: 0, len: hw - s * AX - HALF + 0.04, next: 0 }); };
      if (st.front && st.rail >= 3) side(FRONT + 0.9); for (const r of cross) side(FRONT - (r + 0.5) * SPACING);
    }
    this.lines = L; let k = 0; const o = this.o;
    for (const l of L) { const n = Math.max(1, Math.round(l.len / TILE)), s = l.len / n; for (let i = 0; i < n && k < MAX; i++) { const d = (i + 0.5) * s; o.position.set(l.x + l.dx * d, 0.005, l.z + l.dz * d); o.rotation.set(0, Math.atan2(-l.dz, l.dx), 0); o.scale.set(s / TILE, 1, 1); o.updateMatrix(); this.tiles.setMatrixAt(k, o.matrix); this.tops.setMatrixAt(k++, o.matrix); } }
    for (const m of [this.tiles, this.tops]) { m.count = k; m.instanceMatrix.needsUpdate = true; } U.front.value = st.front && st.rail >= 3 ? 1 : 0;
    // まだレールのない所には、足だけが並ぶ
    k = 0; const from = st.rail ? L[0].z - 0.35 : z1; for (let z = edge + 0.35; z < from; z += 1.22) for (const s of [-1, 1]) { o.position.set(AX + s * 0.33, 0, z); o.rotation.set(0, s > 0 ? 0 : Math.PI, 0); o.scale.setScalar(0.62); o.updateMatrix(); this.legs.setMatrixAt(k++, o.matrix); } this.legs.count = k; this.legs.instanceMatrix.needsUpdate = true;
  }
  /** この場所を通るベルト。なければ -1 */
  at(x: number, z: number, pad = 0) { for (let i = 0; i < this.lines.length; i++) { const l = this.lines[i], ax = x - l.x, az = z - l.z, a = ax * l.dx + az * l.dz; if (a >= 0 && a <= l.len && Math.abs(ax * l.dz - az * l.dx) < HALF + pad) return i; } return -1; }
  /** いちばん近いベルトの上の点 */
  near(x: number, z: number, max: number) {
    let best = max, r: { x: number; z: number; d: number } | null = null;
    for (const l of this.lines) { const a = Math.max(0.3, Math.min(l.len - 0.3, (x - l.x) * l.dx + (z - l.z) * l.dz)), px = l.x + l.dx * a, pz = l.z + l.dz * a, d = Math.hypot(px - x, pz - z); if (d < best) { best = d; r = { x: px, z: pz, d }; } } return r;
  }
  /** 穴の口の中か */
  inPit(x: number, z: number, pad = 0) { return Math.hypot(x - PIT.x, z - PIT.z) < PIT.r * this.mouth + pad; }
  /** hot: 穴をねらっている */
  update(dt: number, speed: number, hot: boolean, t: number) {
    this.flow.value = (this.flow.value + dt * speed) % 0.625; this.hot += ((hot ? 1 : 0) - this.hot) * Math.min(1, dt * 14); this.gulp = Math.max(0, this.gulp - dt * 4.5);
    for (const m of this.glow) if (m.name !== 'PortalSurface' && !m.emissiveMap) m.emissive.setRGB(0.1, 0.065, 0.015).multiplyScalar(this.hot * (0.6 + Math.sin(t * 9) * 0.3)); if (this.foam) this.foam.position.y = -0.55 + Math.sin(t * 1.7) * 0.12; if (this.swirl) this.swirl.rotation.y = -t * 1.3;
    const g = Math.sin(this.gulp * Math.PI), idle = this.style === 'mouth' ? Math.sin(t * 2.1) * 0.012 : 0, w = this.mouth * (1 + (this.style === 'mouth' ? g * -0.09 : g * 0.025) + idle); this.pit.scale.set(w, 1 + (this.style === 'mouth' ? g * 0.18 : g * 0.05) - idle, w);
  }
}

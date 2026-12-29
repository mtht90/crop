import * as THREE from 'three';
import type { Assets } from './assets';
import { AISLE, FRONT, MACHINE, MAXN, PIT, SPACING, lanes, type Stats } from './data';
import { U } from './foliage';
import ICONS from './icons.json';

/** 1本のベルト。(x, z) から (dx, dz) の向きへ len メートル。next: 終わりでつながる先(-1 なら穴) */
export type Line = { x: number; z: number; dx: number; dz: number; len: number; next: number };
export const TOP = 0.27, HALF = 0.42;
const AX = (AISLE + 0.5 - (MAXN - 1) / 2) * SPACING, TILE = 2.5, MAX = 90;

/** 口をふさいでいる面を取りのぞく */
function open(g: THREE.BufferGeometry) {
  const o = g.clone(), I = o.index!, P = o.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), out: number[] = [];
  for (let i = 0; i < I.count; i += 3) { const k = [I.getX(i), I.getX(i + 1), I.getX(i + 2)]; a.fromBufferAttribute(P, k[0]); b.fromBufferAttribute(P, k[1]).sub(a); c.fromBufferAttribute(P, k[2]).sub(a); b.cross(c).normalize(); if (Math.abs(b.y) < 0.6) out.push(...k); }
  o.setIndex(out); return o;
}
/** 穴の奥ほど暗く */
const deep = (s: THREE.WebGLProgramParametersWithUniforms) => {
  s.vertexShader = 'varying float vD;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vD = position.y;');
  s.fragmentShader = 'varying float vD;\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb = mix(vec3(0.004, 0.012, 0.02), diffuseColor.rgb, smoothstep(0.45, 2.1, vD) * 0.85 + 0.05);');
};
/** 畑のベルト、穴、箱詰めの機械 */
export class Belts {
  readonly group = new THREE.Group(); lines: Line[] = []; mouth = 1; private tiles: THREE.InstancedMesh; private tops: THREE.InstancedMesh; private pit: THREE.Group; private packer: THREE.Group; private glow: THREE.MeshLambertMaterial[] = []; private hot = 0; private busy = 0; private flow = { value: 0 }; private flow2 = { value: 0 }; private o = new THREE.Object3D();
  constructor(a: Assets) {
    const inst = (g: THREE.BufferGeometry, m: THREE.Material) => { const i = new THREE.InstancedMesh(g, m, MAX); i.count = 0; i.frustumCulled = false; i.receiveShadow = true; this.group.add(i); return i; };
    this.tiles = inst(a.geo('belt'), a.part('belt')[0].material as THREE.Material); this.tiles.castShadow = true; this.tops = inst(this.top(), this.rubber(this.flow));
    // 機械から売り場まで
    const out = a.make('belt'); out.scale.set(1.08, 1.34, 1.41); out.position.set(MACHINE.x + 1.42, 0.66, MACHINE.z); this.group.add(out);
    const face = new THREE.Mesh(this.top(), this.rubber(this.flow2)); face.scale.set(1.08, 1, 1.38); face.position.set(MACHINE.x + 1.42, 0.66 + 0.26 * 1.34 + 0.006 - TOP, MACHINE.z); face.receiveShadow = true; this.group.add(face);
    for (const x of [1.0, 2.35]) for (const z of [-0.42, 0.42]) { const l = a.make('leg'); l.position.set(MACHINE.x + x, 0, MACHINE.z + z); l.scale.setScalar(1.34); this.group.add(l); }
    this.packer = a.make('packer'); this.packer.scale.setScalar(2.5 / 2.9); this.packer.position.set(MACHINE.x, 0, MACHINE.z); this.group.add(this.packer);
    this.pit = new THREE.Group(); this.pit.add(new THREE.Mesh(open(a.geo('pit')), a.part('pit')[0].material)); this.pit.traverse((m) => { if (m instanceof THREE.Mesh) { const k = (m.material as THREE.MeshLambertMaterial).clone(); k.side = THREE.DoubleSide; k.color.setRGB(1.2, 1.15, 1.1); k.onBeforeCompile = deep; m.material = k; m.castShadow = false; this.glow.push(k); } });
    this.badge();
    // 底は暗く
    const dark = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#050c12' })); dark.position.y = 0.45; this.pit.add(dark); this.pit.position.set(PIT.x, 0, PIT.z); this.group.add(this.pit);
  }
  /** 機械の横に貼る、にんじんの札 */
  private badge() {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 420; const c = cv.getContext('2d')!; c.fillStyle = '#fbe6cf'; c.beginPath(); c.moveTo(40, 0); c.lineTo(512, 0); c.lineTo(512, 380); c.lineTo(472, 420); c.lineTo(0, 420); c.lineTo(0, 40); c.fill(); c.fillStyle = '#0f192c'; c.fillRect(24, 40, 464, 236);
    c.save(); c.translate(256, 158); c.scale(0.4, 0.4); c.translate(-256, -256); c.fillStyle = '#ff9a1f'; c.fill(new Path2D((ICONS as Record<string, string>).carrot)); c.restore(); c.font = '54px Dela, sans-serif'; c.textAlign = 'center'; c.fillStyle = '#0f192c'; c.fillText('なげいれ口', 256, 342);
    c.beginPath(); c.rect(24, 362, 464, 34); c.clip(); c.fillStyle = '#0f192c'; c.fillRect(24, 362, 464, 34); c.fillStyle = '#ff9a1f'; for (let x = 0; x < 520; x += 56) { c.beginPath(); c.moveTo(x + 24, 362); c.lineTo(x + 52, 362); c.lineTo(x + 28, 396); c.lineTo(x, 396); c.fill(); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.8), new THREE.MeshLambertMaterial({ map: t, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 })); m.rotation.y = -Math.PI / 2; m.position.set(-0.84, 1.47, 0); this.packer.add(m);
  }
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
    const { main, cross } = lanes(st), L: Line[] = [], hw = st.n * SPACING / 2; this.mouth = st.mouth; this.pit.scale.set(st.mouth, 1, st.mouth); this.pit.position.y = -2.21;
    if (main) {
      const z0 = FRONT + SPACING / 2 - main * SPACING, z1 = PIT.z - PIT.hz * st.mouth + 0.12; L.push({ x: AX, z: z0, dx: 0, dz: 1, len: z1 - z0, next: -1 });
      const side = (z: number) => { for (const s of [-1, 1]) L.push({ x: s * hw, z, dx: -s, dz: 0, len: hw - s * AX - HALF + 0.04, next: 0 }); };
      if (st.front) side(FRONT + 0.9); for (const r of cross) side(FRONT - (r + 0.5) * SPACING);
    }
    this.lines = L; let k = 0; const o = this.o;
    for (const l of L) { const n = Math.max(1, Math.round(l.len / TILE)), s = l.len / n; for (let i = 0; i < n && k < MAX; i++) { const d = (i + 0.5) * s; o.position.set(l.x + l.dx * d, 0.005, l.z + l.dz * d); o.rotation.set(0, Math.atan2(-l.dz, l.dx), 0); o.scale.set(s / TILE, 1, 1); o.updateMatrix(); this.tiles.setMatrixAt(k, o.matrix); this.tops.setMatrixAt(k++, o.matrix); } }
    for (const m of [this.tiles, this.tops]) { m.count = k; m.instanceMatrix.needsUpdate = true; } U.front.value = st.front && main ? 1 : 0;
  }
  /** この場所を通るベルト。なければ -1 */
  at(x: number, z: number, pad = 0) { for (let i = 0; i < this.lines.length; i++) { const l = this.lines[i], ax = x - l.x, az = z - l.z, a = ax * l.dx + az * l.dz; if (a >= 0 && a <= l.len && Math.abs(ax * l.dz - az * l.dx) < HALF + pad) return i; } return -1; }
  /** いちばん近いベルトの上の点 */
  near(x: number, z: number, max: number) {
    let best = max, r: { x: number; z: number; d: number } | null = null;
    for (const l of this.lines) { const a = Math.max(0.3, Math.min(l.len - 0.3, (x - l.x) * l.dx + (z - l.z) * l.dz)), px = l.x + l.dx * a, pz = l.z + l.dz * a, d = Math.hypot(px - x, pz - z); if (d < best) { best = d; r = { x: px, z: pz, d }; } } return r;
  }
  /** 穴の口の中か */
  inPit(x: number, z: number, pad = 0) { return Math.abs(x - PIT.x) < PIT.hx * this.mouth - 0.05 + pad && Math.abs(z - PIT.z) < PIT.hz * this.mouth - 0.05 + pad; }
  /** hot: 穴をねらっている / work: 機械が動いている */
  update(dt: number, speed: number, hot: boolean, work: boolean, t: number) {
    this.flow.value = (this.flow.value + dt * speed) % 0.625; this.hot += ((hot ? 1 : 0) - this.hot) * Math.min(1, dt * 14); this.busy += ((work ? 1 : 0) - this.busy) * Math.min(1, dt * 6); if (this.busy > 0.05) this.flow2.value = (this.flow2.value + dt * OUT_V / 1.0) % 0.625;
    for (const m of this.glow) m.emissive.setRGB(0.5, 0.24, 0.02).multiplyScalar(this.hot * (0.75 + Math.sin(t * 9) * 0.25));
    const b = this.busy, s = 2.5 / 2.9; this.packer.scale.set(s * (1 + Math.sin(t * 23) * 0.012 * b), s * (1 + Math.sin(t * 23 + 1.6) * 0.022 * b), s * (1 + Math.sin(t * 23) * 0.012 * b)); this.packer.rotation.z = Math.sin(t * 31) * 0.006 * b;
  }
}
/** 売り場へ運ぶベルトの速さと、そのはじめと終わり */
export const OUT_V = 1.5, OUT = { x0: MACHINE.x + 0.5, x1: MACHINE.x + 2.65, y: 1.03, z: MACHINE.z }, HOPPER = new THREE.Vector3(MACHINE.x - 0.05, 2.3, MACHINE.z);

import * as THREE from 'three';
import type { Assets } from './assets';
import { height } from './world';

/** 管を太くする。向きは変えない */
export const FAT = (() => { const u = [0, -0.681, -0.732], k = 2.5, e = (a: number, b: number) => (a === b ? k : 0) - (k - 1) * u[a] * u[b]; return new THREE.Matrix4().set(e(0, 0), e(0, 1), e(0, 2), 0, e(1, 0), e(1, 1), e(1, 2), 0, e(2, 0), e(2, 1), e(2, 2), 0, 0, 0, 0, 1); })();
/** 管の長さ(m) */
const LONG = 1.62, UP = new THREE.Vector3(0, 1, 0);
const ROPE = 1.5, RINGS = 46, SIDES = 12, RAD = 0.052;
/** 掃除機の本体とホース。持っている人のうしろを、ころころついてくる */
export class Vacuum {
  readonly group = new THREE.Group(); private body = new THREE.Group(); private wheels: THREE.Object3D[]; private hose: THREE.Mesh; private pos = new THREE.Vector3(0, 0, 99); private yaw = 0; private v = 0; private show = 0; private hop = 0; private t = 0; private lumps: number[] = [];
  private c = new THREE.CatmullRomCurve3(Array.from({ length: 6 }, () => new THREE.Vector3())); private p = new THREE.Vector3(); private d = new THREE.Vector3(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private back = new THREE.Vector3();
  /** 管の手もとと、吸い口 */ readonly grip = new THREE.Vector3(); readonly tip = new THREE.Vector3(); /** 地面の上の吸い口。管とは別に動く */ private wand = new THREE.Group(); private rod: THREE.Mesh; private head = new THREE.Group(); private rolls: THREE.Object3D[]; private shade: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; private n = new THREE.Vector3(0, 0, 99); private aim = 0; private up = 0; private buzz = 0; private gl = new THREE.Vector3(0, 0, -0.045).applyMatrix4(FAT); private jl = new THREE.Vector3(-0.022, -0.785, -0.802).applyMatrix4(FAT); private toL = new THREE.Matrix4(); private j = new THREE.Vector3(); private m = new THREE.Matrix4();
  constructor(a: Assets) {
    { // 管と、床をすべる吸い口に切り分ける
      const src = a.geo('vacWand'), P = src.getAttribute('position'), ix = src.index!, far = (i: number) => -0.681 * P.getY(i) - 0.732 * P.getZ(i) > 1.1, cut = (head: boolean) => { const g = src.clone(), k: number[] = []; for (let i = 0; i < ix.count; i += 3) { const t = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)]; if (t.every(far) === head) k.push(...t); } g.setIndex(k); return g; };
      let mat: THREE.Material | undefined; a.make('vacWand').traverse((o) => { if (o instanceof THREE.Mesh) mat = o.material as THREE.Material; });
      this.rod = new THREE.Mesh(cut(false).applyMatrix4(FAT), mat); this.rod.matrixAutoUpdate = false; const skin = (mat as THREE.MeshLambertMaterial).clone(); skin.color.multiplyScalar(2.6); const shoe = new THREE.Mesh(cut(true).translate(0.022, 0.85, 0.875).scale(1.8, 1.9, 2.7), skin); this.head.add(shoe); this.head.rotation.order = 'YXZ';
      this.rolls = [1, -1].map((s) => { const w = a.make(s > 0 ? 'vacWheelL' : 'vacWheelR'); w.scale.setScalar(0.66); w.position.set(0.2 * s, 0.055, 0.12); this.head.add(w); return w; }); this.wand.add(this.rod, this.head); this.wand.traverse((o) => { o.castShadow = true; o.frustumCulled = false; });
      // 地面についている所の影
      const c = document.createElement('canvas'); c.width = 128; c.height = 64; const q = c.getContext('2d')!; q.filter = 'blur(7px)'; q.fillStyle = '#000'; q.fillRect(16, 16, 96, 32); this.shade = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); this.shade.position.set(0, 0.006, 0.03); this.head.add(this.shade);
      const u = this.b.subVectors(this.jl, this.gl).normalize(), x = new THREE.Vector3(1, 0, 0).addScaledVector(u, -u.x).normalize(); this.toL.makeBasis(x, u, new THREE.Vector3().crossVectors(x, u)).transpose();
    }
    this.body.add(a.make('vacBody')); this.wheels = [1, -1].map((s) => { const w = a.make(s > 0 ? 'vacWheelL' : 'vacWheelR'); w.position.set(0.1946 * s, 0.0836, -0.1056); this.body.add(w); return w; });
    const g = new THREE.BufferGeometry(), n = RINGS * SIDES, uv = new Float32Array(n * 2), ix: number[] = []; for (let i = 0; i < RINGS; i++) for (let j = 0; j < SIDES; j++) { uv.set([(i / (RINGS - 1)) * 34, j / SIDES], (i * SIDES + j) * 2); if (i < RINGS - 1) { const k = i * SIDES + j, l = i * SIDES + ((j + 1) % SIDES); ix.push(k, l, k + SIDES, l, l + SIDES, k + SIDES); } }
    for (const k of ['position', 'normal']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix);
    const t = new THREE.DataTexture(new Uint8Array([70, 72, 78, 255, 70, 72, 78, 255, 30, 31, 34, 255, 48, 50, 54, 255]), 4, 1); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
    this.hose = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide })); this.hose.castShadow = true; this.hose.frustumCulled = false; this.group.add(this.body, this.hose, this.wand); this.group.visible = false;
  }
  /** 1つ吸いこんだ。ホースのふくらみが本体まで流れて、本体がはねる */
  gulp() { if (this.lumps.length < 5) this.lumps.push(0); }
  /** 吸い口を、見ている先の地面へ転がす。lift のときだけ、持ちあげて向ける */
  private roll(dt: number, first: boolean, suck: boolean, lift: boolean, you: THREE.Vector3, face: number, look: number, solid: [number, number, number][], ground: (x: number, z: number) => number) {
    const N = this.n, H = this.head, fx = -Math.sin(face), fz = -Math.cos(face), ease = (k: number) => 1 - Math.exp(-dt * k); this.up += ((lift ? 1 : 0) - this.up) * ease(9); this.buzz += ((suck ? 1 : 0) - this.buzz) * ease(10);
    // 吸っているあいだは、前後にこする
    const o = Math.max(1.15, Math.min(1.85, look)) * (1 - this.up * 0.2) + Math.sin(this.t * 5.5) * 0.13 * this.buzz, tx = you.x + fx * o - fz * 0.1, tz = you.z + fz * o + fx * 0.1, ox = N.x, oz = N.z;
    if (first || Math.hypot(N.x - tx, N.z - tz) > 3) { N.set(tx, 0, tz); this.aim = face; } else { const k = ease(13); N.x += (tx - N.x) * k; N.z += (tz - N.z) * k; const ex = N.x - tx, ez = N.z - tz, e = Math.hypot(ex, ez); if (e > 0.5) { N.x = tx + (ex / e) * 0.5; N.z = tz + (ez / e) * 0.5; } }
    for (const [x, z, r] of solid) { const ex = N.x - x, ez = N.z - z, e = Math.hypot(ex, ez), m = r + 0.12; if (e < m && e > 0.001) { N.x = x + (ex / e) * m; N.z = z + (ez / e) * m; } }
    // 管につられて、口の向きもついてくる
    const to = Math.atan2(you.x - fz * 0.2 - N.x, you.z + fx * 0.2 - N.z); this.aim += Math.atan2(Math.sin(to - this.aim), Math.cos(to - this.aim)) * ease(first ? 999 : 12); const hx = -Math.sin(this.aim), hz = -Math.cos(this.aim), at = (f: number, s: number) => ground(N.x + hx * f - hz * s, N.z + hz * f + hx * s);
    if (!first) { const go = (N.x - ox) * hx + (N.z - oz) * hz; for (const w of this.rolls) w.rotation.x -= go / 0.055; }
    N.y = Math.max(at(0, 0), at(0.05, 0.2), at(0.05, -0.2)) + this.up * 0.55; H.position.copy(N); H.rotation.set(Math.atan((at(0.12, 0) - at(-0.12, 0)) / 0.24) + this.up * 0.75, this.aim, Math.atan((at(0, 0.2) - at(0, -0.2)) / 0.4)); H.updateMatrix(); this.shade.material.opacity = 0.55 * (1 - Math.min(1, this.up * 3));
    // 管: 吸い口の根もとから、腰の横の手へ
    const J = this.j.set(0, 0.125, 0.2).applyMatrix4(H.matrix), h = this.a.set(you.x - fz * 0.34 + fx * 0.22, you.y + 1.02, you.z + fx * 0.34 + fz * 0.22).sub(J), len = Math.min(LONG, Math.max(1.3, h.length())); this.grip.copy(J).addScaledVector(h.normalize(), len); this.grip.x += (Math.random() - 0.5) * 0.005 * this.buzz; this.grip.y += (Math.random() - 0.5) * 0.005 * this.buzz;
    const D = this.d.subVectors(J, this.grip).normalize(), R = this.b.crossVectors(D, UP).normalize(), k = this.grip.distanceTo(J) / this.gl.distanceTo(this.jl); this.p.crossVectors(R, D); this.rod.matrix.makeBasis(R, D.clone().multiplyScalar(k), this.p).multiply(this.toL).multiply(this.m.makeTranslation(-this.gl.x, -this.gl.y, -this.gl.z)); this.rod.matrix.premultiply(this.m.makeTranslation(this.grip.x, this.grip.y, this.grip.z));
    this.tip.set(0, 0.07, -0.05).applyMatrix4(H.matrix); const s = this.show; this.wand.scale.setScalar(s); this.wand.position.copy(N).multiplyScalar(1 - s);
  }
  /** on: 出しているか / lift: 吹き出す、または穴をねらう / look: 見ている地面までの距離 */
  update(dt: number, on: boolean, suck: boolean, lift: boolean, you: THREE.Vector3, face: number, look: number, solid: [number, number, number][], ground: (x: number, z: number) => number) {
    const fx = -Math.sin(face), fz = -Math.cos(face), P = this.pos; this.t += dt; if (!on && this.show < 0.02) { this.show = 0; this.group.visible = false; return; }
    const first = !this.group.visible; if (first || Math.hypot(P.x - you.x, P.z - you.z) > 6) { P.set(you.x - fx * 0.9 - fz * 0.75, 0, you.z - fz * 0.9 + fx * 0.75); this.yaw = face + Math.PI; this.v = 0; }
    this.group.visible = true; this.show += ((on ? 1 : 0) - this.show) * Math.min(1, dt * 12); this.roll(dt, first, suck && !lift, lift, you, face, look, solid, ground); const hand = this.grip, back = this.back.subVectors(hand, this.j).setY(0).normalize().multiplyScalar(0.9).setY(-0.45);
    // ホースの長さより離れたら引っぱられ、近すぎたらよける
    let dx = you.x - P.x, dz = you.z - P.z, d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d; const want = d > ROPE ? (d - ROPE) * 8 : 0; this.v += (want - this.v) * Math.min(1, dt * (want > this.v ? 14 : 4)); if (d < ROPE * 0.7) this.v = Math.min(this.v, 0.2);
    P.x += dx * this.v * dt; P.z += dz * this.v * dt; if (d < 0.72) { P.x -= dx * (0.72 - d); P.z -= dz * (0.72 - d); }
    for (const [x, z, r] of solid) { const ex = P.x - x, ez = P.z - z, e = Math.hypot(ex, ez), m = r + 0.24; if (e < m && e > 0.001) { P.x = x + (ex / e) * m; P.z = z + (ez / e) * m; } }
    const to = Math.atan2(dx, dz), turn = Math.atan2(Math.sin(to - this.yaw), Math.cos(to - this.yaw)); this.yaw += turn * Math.min(1, dt * (1.5 + this.v * 5)); for (const w of this.wheels) w.rotation.x += (this.v * dt) / 0.084;
    this.lumps = this.lumps.map((k) => k + dt / 0.42).filter((k) => { if (k >= 1) this.hop = 1; return k < 1; }); this.hop = Math.max(0, this.hop - dt * 6); const j = suck ? 1 : 0, roll = Math.min(1, this.v / 3);
    const bx = Math.sin(this.yaw), bz = Math.cos(this.yaw), gy = (f: number, s: number) => ground(P.x + bx * f + bz * s, P.z + bz * f - bx * s); /* 車輪は地面から離さない */ this.body.position.set(P.x, (gy(0.15, 0) + gy(-0.1, 0.19) + gy(-0.1, -0.19)) / 3, P.z); this.body.rotation.order = 'YXZ'; this.body.rotation.set(-Math.atan((gy(0.15, 0) - gy(-0.15, 0)) / 0.3) + Math.sin(this.t * 71) * 0.006 * j, this.yaw + Math.sin(this.t * 53) * 0.01 * j, Math.atan((gy(0, 0.2) - gy(0, -0.2)) / 0.4) + Math.sin(this.t * 13) * 0.012 * roll); const s = this.show, q = 1 + Math.sin(this.hop * Math.PI) * 0.07; this.body.scale.set(s * q, s * (2 - q), s * q); this.body.updateMatrixWorld();
    // ホース: 手もと → 腰の横 → 地面へたるむ → 本体の口
    const l = this.c.points; l[0].copy(hand); l[1].copy(hand).addScaledVector(back, 0.2); l[5].set(0, 0.274, 0.17).applyMatrix4(this.body.matrixWorld); l[4].set(0, 0.26, 0.4).applyMatrix4(this.body.matrixWorld); const slack = Math.max(0.06, 0.5 - d * 0.28);
    l[2].copy(l[1]).lerp(l[4], 0.3); l[2].y = Math.max(0.2, l[1].y * 0.62 - slack * 0.2); l[2].x += -fz * 0.16; l[2].z += fx * 0.16; l[3].copy(l[1]).lerp(l[4], 0.72); l[3].y = height(l[3].x, l[3].z) + 0.07 + Math.max(0, d - 1.2) * 0.12; l[3].x += -fz * slack * 0.5; l[3].z += fx * slack * 0.5;
    const pa = this.hose.geometry.getAttribute('position') as THREE.BufferAttribute, na = this.hose.geometry.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < RINGS; i++) { const k = i / (RINGS - 1); this.c.getPoint(k, this.p); this.c.getTangent(k, this.d); this.a.set(0, 1, 0).cross(this.d); if (this.a.lengthSq() < 0.001) this.a.set(1, 0, 0); this.a.normalize(); this.b.crossVectors(this.d, this.a); let r = RAD * s; for (const m of this.lumps) r += 0.045 * Math.exp(-(((k - m) / 0.055) ** 2)); for (let e = 0; e < SIDES; e++) { const o = (e / SIDES) * Math.PI * 2, x = Math.cos(o), y = Math.sin(o), n = i * SIDES + e, X = this.a.x * x + this.b.x * y, Y = this.a.y * x + this.b.y * y, Z = this.a.z * x + this.b.z * y; pa.setXYZ(n, this.p.x + X * r, this.p.y + Y * r, this.p.z + Z * r); na.setXYZ(n, X, Y, Z); } }
    pa.needsUpdate = na.needsUpdate = true;
  }
  get at() { return this.pos; }
}

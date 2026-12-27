// VRM を「手・足・剣の行き先」だけで動かす。関節は IK で解くので、どの VRM でも同じ動きになる。
// 座標はキャラ基準: 前 +Z / 左 +X / 上 +Y。単位は身長にあわせて伸び縮みする
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

const V = (a = 0, b = 0, c = 0) => new THREE.Vector3(a, b, c), Q = () => new THREE.Quaternion();
const Y = V(0, 1, 0), X = V(1, 0, 0), Z = V(0, 0, 1);
const PARENT = {
  hips: null, spine: 'hips', chest: 'spine', upperChest: 'chest', neck: 'upperChest', head: 'neck',
  leftShoulder: 'upperChest', leftUpperArm: 'leftShoulder', leftLowerArm: 'leftUpperArm', leftHand: 'leftLowerArm',
  rightShoulder: 'upperChest', rightUpperArm: 'rightShoulder', rightLowerArm: 'rightUpperArm', rightHand: 'rightLowerArm',
  leftUpperLeg: 'hips', leftLowerLeg: 'leftUpperLeg', leftFoot: 'leftLowerLeg',
  rightUpperLeg: 'hips', rightLowerLeg: 'rightUpperLeg', rightFoot: 'rightLowerLeg',
};

// 構え。rh/lh=手, rf/lf=足首より下の接地点, bd=刃の向き, go=敵までの進み(0〜1), up=跳ぶ高さ
export const STANCE = {
  hip: [0, -.11, 0], yaw: -.5, tw: -.15, lean: .1, roll: 0, spin: 0, go: 0, up: 0,
  rh: [-.34, .93, .2], bd: [.12, .42, .9], lh: [.3, .92, .24], rf: [-.17, 0, -.24], lf: [.13, 0, .24],
};
const K = (t, e, o) => ({ t, e, ...o });
const DASH = { hip: [0, -.2, .05], yaw: -.75, tw: -.4, lean: .55, rh: [-.42, .95, -.28], bd: [-.45, -.05, -.9], lh: [.3, 1.05, .35], rf: [-.1, .28, -.55], lf: [.1, .1, .4] };
const LAND = { hip: [0, -.2, 0], yaw: -.6, tw: -.2, lean: .25, go: 0, up: 0 };
// 横なぎ(右→左)
const S1 = t => [
  K(t, 'out', { ...DASH, go: 1, hip: [0, -.16, -.03], lean: .1, yaw: -.95, tw: -.6, rh: [-.5, 1.45, -.15], bd: [-.45, .75, -.5], rf: [-.18, 0, -.3], lf: [.14, 0, .3] }),
  K(t + .045, 'in', { go: 1, hip: [0, -.2, .1], yaw: -.3, tw: -.1, lean: .2, rh: [-.42, 1.38, .42], bd: [-.68, .55, .5], lh: [.35, 1, .1], rf: [-.18, 0, -.3], lf: [.14, 0, .36] }),
  K(t + .085, 'lin', { go: 1, hip: [0, -.22, .14], yaw: .15, tw: .3, lean: .24, rh: [.08, 1.08, .6], bd: [.3, -.02, .95], lh: [.4, .95, -.1], rf: [-.18, 0, -.3], lf: [.14, 0, .36] }),
  K(t + .17, 'out', { go: 1, hip: [0, -.2, .13], yaw: .55, tw: .5, lean: .2, rh: [.44, .8, .28], bd: [.82, -.45, -.2], lh: [.38, .9, -.25], rf: [-.18, .02, -.26], lf: [.14, 0, .36] }),
];
// 切り上げ(左下→右上)
const S2 = t => [
  K(t, 'out', { go: 1, hip: [0, -.28, .08], yaw: .7, tw: .6, lean: .35, rh: [.42, .78, .12], bd: [.75, -.55, -.3], lh: [.35, .85, -.2], rf: [-.18, 0, -.22], lf: [.14, 0, .34] }),
  K(t + .045, 'in', { go: 1, hip: [0, -.2, .14], yaw: .25, tw: .2, lean: .15, rh: [.18, .98, .55], bd: [.5, -.05, .86], lh: [.4, .95, -.05], rf: [-.18, 0, -.22], lf: [.14, 0, .36] }),
  K(t + .085, 'lin', { go: 1, hip: [0, -.1, .16], yaw: -.25, tw: -.3, lean: 0, rh: [-.25, 1.35, .55], bd: [-.35, .6, .72], lh: [.42, 1, .1], rf: [-.18, .03, -.2], lf: [.14, 0, .36] }),
  K(t + .18, 'out', { go: 1, hip: [0, -.06, .12], yaw: -.8, tw: -.5, lean: -.1, rh: [-.48, 1.62, .02], bd: [-.6, .7, -.4], lh: [.4, 1.05, .25], rf: [-.18, .02, -.2], lf: [.14, 0, .34] }),
];
// 回転斬り
const S3 = t => [
  K(t, 'out', { go: 1, hip: [0, -.3, 0], yaw: -.9, tw: -.6, lean: .2, rh: [-.5, 1, -.15], bd: [-.8, 0, -.6], rf: [-.2, 0, -.25], lf: [.16, 0, .25] }),
  K(t + .07, 'in', { go: 1, up: .12, spin: 1.9, hip: [0, -.18, 0], yaw: -.3, tw: 0, lean: .12, rh: [-.62, 1.08, .3], bd: [-.95, .05, .3], lh: [.55, 1.1, 0], rf: [-.1, .1, -.12], lf: [.1, .02, .12] }),
  K(t + .15, 'lin', { go: 1, up: .16, spin: 4.6, hip: [0, -.18, 0], yaw: -.3, tw: 0, lean: .12, rh: [-.62, 1.08, .3], bd: [-.95, .05, .3], lh: [.55, 1.1, 0], rf: [-.1, .1, -.12], lf: [.1, .05, .12] }),
  K(t + .27, 'out', { go: 1, up: 0, spin: Math.PI * 2, hip: [0, -.26, .08], yaw: .5, tw: .45, lean: .2, rh: [.42, 1, .3], bd: [.95, -.05, -.2], lh: [.42, .9, -.2], rf: [-.2, 0, -.28], lf: [.15, 0, .32] }),
];
// 跳んで叩き斬る
const S4 = t => [
  K(t, 'inout', { go: .92, spin: Math.PI * 2, hip: [0, -.36, 0], yaw: 0, tw: 0, lean: .4, rh: [-.1, .85, .3], bd: [-.1, -.2, 1], lh: [.05, .82, .3], rf: [-.17, 0, -.14], lf: [.15, 0, .16] }),
  K(t + .2, 'out', { go: .95, up: .62, spin: Math.PI * 2, hip: [0, 0, 0], yaw: 0, tw: 0, lean: -.32, rh: [-.06, 1.72, -.02], bd: [0, .25, -.97], lh: [.05, 1.68, -.04], rf: [-.12, .3, -.35], lf: [.12, .38, .1] }),
  K(t + .34, 'inout', { go: .97, up: .7, spin: Math.PI * 2, hip: [0, 0, 0], yaw: 0, tw: 0, lean: -.4, rh: [-.06, 1.75, -.08], bd: [0, .1, -1], lh: [.05, 1.7, -.1], rf: [-.12, .32, -.4], lf: [.12, .42, .1] }),
  K(t + .4, 'in', { go: 1, up: .35, spin: Math.PI * 2, hip: [0, -.05, 0], yaw: 0, tw: 0, lean: .1, rh: [-.05, 1.55, .5], bd: [0, .75, .66], lh: [.05, 1.5, .46], rf: [-.12, .2, -.2], lf: [.12, .2, .22] }),
  K(t + .45, 'lin', { go: 1, up: 0, spin: Math.PI * 2, hip: [0, -.42, .06], yaw: 0, tw: 0, lean: .5, rh: [-.04, .82, .62], bd: [0, -.18, .98], lh: [.05, .8, .58], rf: [-.18, 0, -.32], lf: [.16, 0, .3] }),
  K(t + .85, 'out', { go: 1, up: 0, spin: Math.PI * 2, hip: [0, -.44, .06], yaw: 0, tw: 0, lean: .55, rh: [-.04, .74, .6], bd: [0, -.24, .97], lh: [.05, .72, .56], rf: [-.18, 0, -.32], lf: [.16, 0, .3] }),
];
const start = d => [K(0, 'lin', {}), K(.13, 'inout', { hip: [0, -.24, -.06], yaw: -.8, tw: -.35, lean: .3, rh: [-.4, .95, -.15], bd: [-.35, .1, -.93] }), K(.13 + d, 'in', { ...DASH, go: .8, up: .05 })];
const back = (t, spin = 0) => [K(t, 'inout', { ...LAND, spin, go: .45, up: .22, rf: [-.15, .12, -.1], lf: [.13, .14, .25] }), K(t + .15, 'out', { ...LAND, spin }), K(t + .45, 'inout', { spin })];
export const ATTACKS = {
  light: { keys: [...start(.13), ...S1(.32), ...back(.72)], hits: [.4], slash: [[.32, .5]] },
  mid: { keys: [...start(.12), ...S1(.3), ...S2(.56), ...back(1)], hits: [.38, .64], slash: [[.3, .48], [.56, .74]] },
  heavy: { keys: [...start(.12), ...S1(.3), ...S2(.54), ...S3(.8), ...S4(1.2), ...back(2.28, Math.PI * 2)], hits: [.38, .62, .9, 1.65], slash: [[.3, .46], [.54, .72], [.8, 1.07], [1.5, 1.75]], big: 1.2 },
};
const EASE = { lin: t => t, in: t => t * t, out: t => 1 - (1 - t) ** 3, inout: t => t * t * (3 - 2 * t) };
const NUM = ['yaw', 'tw', 'lean', 'roll', 'spin', 'go', 'up'], VEC = ['hip', 'rh', 'lh', 'rf', 'lf', 'bd'];
const make = () => ({ ...Object.fromEntries(NUM.map(k => [k, 0])), ...Object.fromEntries(VEC.map(k => [k, V()])) });
export function sample(keys, t, out = make()) {
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)], f = EASE[b.e]?.(THREE.MathUtils.clamp((t - a.t) / Math.max(1e-4, b.t - a.t), 0, 1)) ?? 1;
  for (const k of NUM) { const p = a[k] ?? STANCE[k], q = b[k] ?? STANCE[k]; out[k] = p + (q - p) * f; }
  for (const k of VEC) out[k].fromArray(a[k] ?? STANCE[k]).lerp(tmp.fromArray(b[k] ?? STANCE[k]), f);
  out.bd.normalize(); return out;
}
const tmp = V(), REST = [K(0, 'lin', {}), K(1, 'lin', {})];

export class Fighter {
  constructor(vrm) {
    this.vrm = vrm; this.root = new THREE.Group(); this.root.add(vrm.scene);
    this.v0 = vrm.meta?.metaVersion === '0'; if (this.v0) VRMUtils.rotateVRM0(vrm);
    vrm.scene.traverse(o => { o.frustumCulled = false; if (o.isMesh) o.castShadow = true; });
    const h = vrm.humanoid; this.node = {}; this.off = {}; this.q = {}; this.p = {};
    for (const b in PARENT) { const n = h.getNormalizedBoneNode(b); if (n) { this.node[b] = n; this.q[b] = Q(); this.p[b] = V(); } }
    h.normalizedHumanBonesRoot.updateWorldMatrix(true, true); h.resetNormalizedPose();
    this.par = {}; for (const b in this.node) { let a = PARENT[b]; while (a && !this.node[a]) a = PARENT[a]; this.par[b] = a; this.off[b] = this.flip(this.node[b].position.clone()); }
    this.hipY = this.off.hips.y; this.s = this.hipY / .9;
    this.ankle = Math.max(.04, this.hipY + this.off.leftUpperLeg.y + this.off.leftLowerLeg.y + this.off.leftFoot.y);
    this.pose = make(); this.att = null; this.t = 0; this.life = Math.random() * 9;
    this.fingers();
    this.blade = [V(), V()];
  }
  flip(v) { if (this.v0) { v.x *= -1; v.z *= -1; } return v; }
  fingers() {
    for (const [side, s] of [['right', 1], ['left', -1]]) for (const f of ['Index', 'Middle', 'Ring', 'Little']) for (const [j, a] of [['Proximal', 1.15], ['Intermediate', 1.35], ['Distal', .7]]) {
      const n = this.vrm.humanoid.getNormalizedBoneNode(side + f + j); if (n) n.rotation.z = s * a * (side === 'left' ? .55 : 1) * (this.v0 ? -1 : 1);
    }
    for (const j of ['Proximal', 'Distal']) { const n = this.vrm.humanoid.getNormalizedBoneNode('rightThumb' + j); if (n) n.rotation.y = -.45; }
  }
  play(name) { this.prev = clonePose(this.pose); this.hold = this.att ? this.pose.go : 0; this.att = ATTACKS[name]; this.t = 0; } // 前の技の途中からでもつながる
  set(b, w) { if (this.q[b]) this.q[b].copy(w); }
  fk(b) { // 親の位置と回転から、この関節の位置
    const a = this.par[b]; this.p[b].copy(this.off[b]).applyQuaternion(this.q[a]).add(this.p[a]); return this.p[b];
  }
  // 2 関節 IK。rest: T ポーズでの骨の向き, bend: 曲げたい側(ひじ・ひざの出る向き)
  limb(up, lo, end, target, rest, restBend, bend) {
    const A = this.fk(up), l1 = this.off[lo].length(), l2 = this.off[end].length(), d = target.clone().sub(A);
    const L = THREE.MathUtils.clamp(d.length(), .05, (l1 + l2) * .995); d.normalize();
    const c = (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), a = Math.acos(THREE.MathUtils.clamp(c, -1, 1));
    const side = bend.clone().addScaledVector(d, -bend.dot(d)).normalize();
    const d1 = d.clone().multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a));
    const mid = A.clone().addScaledVector(d1, l1), d2 = A.clone().addScaledVector(d, L).sub(mid).normalize();
    this.aim(this.q[up], rest, restBend, d1, side); this.aim(this.q[lo], rest, restBend, d2, side);
    this.fk(lo); this.fk(end); return d2;
  }
  aim(q, r1, r2, d1, d2) { q.copy(basis(d1, d2)).multiply(basis(r1, r2).invert()); }

  update(dt) {
    this.life += dt; const P = this.pose;
    if (this.att) { this.t += dt; if (this.t >= this.att.keys.at(-1).t) this.att = null; }
    sample(this.att ? this.att.keys : REST, this.att ? this.t : 0, P);
    if (this.att && this.prev) { const w = Math.min(1, this.t / .12); mixPose(this.prev, P, w * w * (3 - 2 * w)); if (w === 1) this.prev = null; }
    if (this.att && this.hold) { if (P.go >= this.hold) this.hold = 0; else P.go = this.hold; } // 連続技では踏み込んだまま戻らない
    const br = Math.sin(this.life * 2.1), sw = Math.sin(this.life * 1.05), idle = this.att ? 0 : 1, s = this.s;
    const q = this.q, qa = Q();
    // 胴
    q.hips.setFromAxisAngle(Y, P.yaw).multiply(qa.setFromAxisAngle(X, P.lean * .35)).multiply(Q().setFromAxisAngle(Z, P.roll));
    this.p.hips.set(P.hip.x + sw * .012 * idle, .9 + P.hip.y + br * .006 * idle, P.hip.z).multiplyScalar(s);
    const spineChain = ['spine', 'chest', 'upperChest'].filter(b => q[b]);
    spineChain.forEach((b, i) => { const f = (i + 1) / spineChain.length; q[b].setFromAxisAngle(Y, P.yaw + P.tw * f).multiply(qa.setFromAxisAngle(X, P.lean * (.35 + .65 * f) - br * .012 * idle * f)); this.fk(b); });
    const top = q[spineChain.at(-1)];
    // 顔は敵を見つづける
    const face = Q().setFromEuler(new THREE.Euler(Math.max(-.1, P.lean * .25) - (P.up > .3 ? -.25 : 0), P.yaw * .12, 0, 'YXZ'));
    if (q.neck) { q.neck.slerpQuaternions(top, face, .5); this.fk('neck'); } q.head.slerpQuaternions(top, face, .92); this.fk('head');
    for (const S of ['left', 'right']) {
      const R = S === 'right', k = R ? -1 : 1;
      // 足
      const ft = (R ? P.rf : P.lf).clone(), lift = ft.y; ft.multiplyScalar(s); ft.y += this.ankle; if (R && lift === 0 && P.yaw > .3) ft.y += .04 * s;
      this.limb(S + 'UpperLeg', S + 'LowerLeg', S + 'Foot', ft, V(0, -1, 0), Z, V(k * .28 + Math.sin(P.yaw) * .4, 0, 1).normalize());
      q[S + 'Foot'].setFromEuler(new THREE.Euler(Math.min(.9, lift * 2.2) + (R && P.yaw > .3 ? .5 : 0), (R ? -.55 : .1) + P.yaw * .35, 0, 'YXZ'));
      // 腕
      const ht = (R ? P.rh : P.lh).clone().multiplyScalar(s); ht.y += br * .008 * idle;
      if (q[S + 'Shoulder']) { const lift2 = THREE.MathUtils.clamp((ht.y / s - 1.25) * .7, 0, .4); q[S + 'Shoulder'].copy(top).multiply(qa.setFromAxisAngle(Z, k * lift2)); this.fk(S + 'Shoulder'); }
      const out = V(k * .75, -.65, -.45).applyAxisAngle(Y, P.yaw * .6).normalize();
      const f = this.limb(S + 'UpperArm', S + 'LowerArm', S + 'Hand', ht, V(k, 0, 0), V(0, 0, -1), out);
      if (R) { // 刃の向きに手首をあわせる(T ポーズの右手は 指 -X・親指側 +Z)
        const fin = f.clone().addScaledVector(P.bd, -f.dot(P.bd)); if (fin.lengthSq() < .02) fin.set(0, -1, 0).addScaledVector(P.bd, P.bd.y);
        q.rightHand.copy(basis(P.bd, fin.normalize())).multiply(basis(Z, V(-1, 0, 0)).invert());
      } else q.leftHand.copy(q.leftLowerArm).multiply(qa.setFromAxisAngle(Z, -.15));
    }
    // 結果を骨へ
    for (const b in this.node) {
      const a = this.par[b], l = a ? q[a].clone().invert().multiply(q[b]) : q[b].clone();
      if (this.v0) { l.x *= -1; l.z *= -1; } this.node[b].quaternion.copy(l);
    }
    this.node.hips.position.copy(this.flip(this.p.hips.clone()));
    this.place(P); this.root.updateMatrixWorld(true);
    this.edge(P, this.blade);
    const em = this.vrm.expressionManager;
    if (em) { const bl = this.life % 3.7; em.setValue('blink', bl < .14 ? Math.sin(bl / .14 * Math.PI) : 0); em.setValue('angry', this.att ? .55 : 0); }
    this.vrm.update(dt);
  }
  place(P) { this.root.position.set(this.home.x + (this.gap.x - this.home.x) * P.go, P.up, this.home.z + (this.gap.z - this.home.z) * P.go); this.root.rotation.y = P.spin + this.face; }
  // 刃の根元と先(ワールド)。手首の少し先でにぎる
  edge(P, out) {
    const m = new THREE.Matrix4().makeRotationY(P.spin + this.face), h = P.rh.clone().multiplyScalar(this.s);
    if (P === this.pose) h.copy(this.p.rightHand).add(V(-.065, -.025, 0).multiplyScalar(this.s).applyQuaternion(this.q.rightHand));
    const b = P.bd.clone().applyMatrix4(m); h.applyMatrix4(m);
    h.x += this.home.x + (this.gap.x - this.home.x) * P.go; h.y += P.up; h.z += this.home.z + (this.gap.z - this.home.z) * P.go;
    out[0].copy(h).addScaledVector(b, .3); out[1].copy(h).addScaledVector(b, 1.12); out.dir = b; out.grip = h; return out;
  }
}
const clonePose = p => { const o = {}; for (const k in p) o[k] = p[k]?.isVector3 ? p[k].clone() : p[k]; return o; };
function mixPose(a, p, w) { for (const k in p) { if (p[k]?.isVector3) p[k].lerpVectors(a[k], p[k], w); else if (typeof p[k] === 'number' && k !== 'spin') p[k] = a[k] + (p[k] - a[k]) * w; } p.bd.normalize(); }
function basis(a, b) { // a と、a に直角にした b で回転を作る
  const y = b.clone().addScaledVector(a, -a.dot(b)).normalize(), z = a.clone().cross(y);
  return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(a.clone(), y, z));
}
export async function loadFighter(url, onProgress) {
  const l = new GLTFLoader();
  l.register(p => { p.textureLoader = new THREE.TextureLoader(); return { name: 'img' }; }); // blob: の fetch が止められる場所でも画像が出るように
  l.register(p => new VRMLoaderPlugin(p));
  const g = await l.loadAsync(url, onProgress);
  VRMUtils.removeUnnecessaryVertices(g.scene);
  return new Fighter(g.userData.vrm);
}

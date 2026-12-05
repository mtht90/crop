// 足の接地(フットIK): 走り・歩きで、床に着いた足をその場に留める
//
// モーションは「その場で足踏み」なので、体の速さと足の運びが少しでもずれると足が床の上をすべる。
// 足が床に着いたら、その位置(床の上の x,z)を覚えて、太もも・すねを曲げて足をそこへ届かせる。
// 体が進んで足が届かなくなる(または、モーションで足が上がる)と離し、元の動きへなめらかに戻す。
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();

interface Leg {
  up: THREE.Object3D; low: THREE.Object3D; foot: THREE.Object3D;
  locked: boolean;
  lock: THREE.Vector3; // 覚えた床の位置(x,z)
  off: THREE.Vector3; // 元のモーションの足の位置からのずれ(離した後は 0 へ戻す)
  floor: number; // この足の、床に着いているときの高さ(足首)
}

export class FootPlant {
  private legs: Leg[] = [];
  weight = 0; // 0 = 使わない、1 = 全部
  constructor(bones: Partial<Record<string, THREE.Object3D>>) {
    for (const s of ['left', 'right']) {
      const up = bones[s + 'UpperLeg'], low = bones[s + 'LowerLeg'], foot = bones[s + 'Foot'];
      if (up && low && foot) this.legs.push({ up, low, foot, locked: false, lock: new THREE.Vector3(), off: new THREE.Vector3(), floor: 99 });
    }
  }

  // active: 地上で歩き・走りのとき。呼ぶ前に、体の行列は最新にしておく
  update(active: boolean, dt: number) {
    this.weight += ((active ? 1 : 0) - this.weight) * (1 - Math.exp(-(active ? 14 : 18) * dt));
    for (const L of this.legs) {
      const free = L.foot.getWorldPosition(v1); // モーションどおりの足の位置
      // 床に着いているときの足首の高さ(低い所を覚え、少しずつ緩める)
      L.floor = Math.min(L.floor + 0.05 * dt, free.y);
      const touching = active && free.y < L.floor + 0.045;
      const hip = L.up.getWorldPosition(v2);
      const legLen = L.up.getWorldPosition(v3).distanceTo(L.low.getWorldPosition(v4)) + L.low.getWorldPosition(v3).distanceTo(L.foot.getWorldPosition(v4));
      if (touching && !L.locked) {
        L.locked = true;
        L.lock.set(free.x + L.off.x, 0, free.z + L.off.z); // 前の名残のずれごと着く(パッと飛ばない)
      }
      if (L.locked) {
        L.off.set(L.lock.x - free.x, 0, L.lock.z - free.z);
        // 足が上がった / ずれが大きい / 届かない → 離す
        const tx = free.x + L.off.x, tz = free.z + L.off.z;
        const reach = Math.hypot(tx - hip.x, free.y - hip.y, tz - hip.z);
        if (!touching || L.off.length() > 0.32 || reach > legLen * 0.995) L.locked = false;
      }
      if (!L.locked) L.off.multiplyScalar(Math.exp(-22 * dt));
      const w = this.weight;
      if (w < 0.01 || L.off.lengthSq() < 1e-6) continue;
      const target = v3.set(free.x + L.off.x * w, free.y, free.z + L.off.z * w);
      solveTwoBone(L.up, L.low, L.foot, target);
    }
  }
}

// 2 本の骨(太もも・すね)で、足首を target へ届かせる。膝は今曲がっている向きに曲げる
const wq = new THREE.Quaternion(), pq = new THREE.Quaternion();
function solveTwoBone(up: THREE.Object3D, low: THREE.Object3D, foot: THREE.Object3D, target: THREE.Vector3) {
  // 足の向き(ワールド)は元のまま残す
  const footWorld = foot.getWorldQuaternion(new THREE.Quaternion());
  const a = up.getWorldPosition(new THREE.Vector3());
  const b = low.getWorldPosition(new THREE.Vector3());
  const c = foot.getWorldPosition(new THREE.Vector3());
  const lab = a.distanceTo(b), lcb = b.distanceTo(c);
  const lat = THREE.MathUtils.clamp(a.distanceTo(target), 0.01, lab + lcb - 0.002);
  // 1) 膝の角度を合わせる
  const ac0 = c.clone().sub(a), ab0 = b.clone().sub(a), bc0 = c.clone().sub(b);
  let axis = v4.crossVectors(ab0, bc0);
  if (axis.lengthSq() < 1e-8) axis = v4.crossVectors(ab0, UP); // まっすぐ伸びているとき
  axis.normalize();
  const cur = Math.acos(THREE.MathUtils.clamp(ab0.clone().normalize().dot(bc0.clone().normalize()), -1, 1));
  const want = Math.PI - Math.acos(THREE.MathUtils.clamp((lab * lab + lcb * lcb - lat * lat) / (2 * lab * lcb), -1, 1));
  rotateWorld(low, axis, want - cur);
  // 2) 太ももを回して、足首を target の方へ
  const c2 = foot.getWorldPosition(new THREE.Vector3());
  const from = c2.sub(a).normalize();
  const to = target.clone().sub(a).normalize();
  q1.setFromUnitVectors(from, to);
  rotateWorldQ(up, q1);
  // 足の向きを戻す
  foot.parent!.getWorldQuaternion(pq);
  foot.quaternion.copy(pq.invert().multiply(footWorld));
  foot.updateMatrixWorld(true);
  void ac0;
}

function rotateWorld(o: THREE.Object3D, axis: THREE.Vector3, ang: number) {
  q2.setFromAxisAngle(axis, ang);
  rotateWorldQ(o, q2);
}
// ワールドで q だけ回す: local' = parentInv * q * world
function rotateWorldQ(o: THREE.Object3D, q: THREE.Quaternion) {
  o.getWorldQuaternion(wq);
  o.parent!.getWorldQuaternion(pq);
  o.quaternion.copy(pq.invert().multiply(q.clone().multiply(wq)));
  o.updateMatrixWorld(true);
}

import * as THREE from 'three';

// 小さなトゥイーン(位置と向き)。弧を描いて飛ばすこともできる

interface Tween {
  obj: THREE.Object3D;
  p0: THREE.Vector3;
  p1: THREE.Vector3;
  q0: THREE.Quaternion;
  /** 大きさは常に 1 へ戻す(親が変わって大きさがずれたとき用) */
  s0: THREE.Vector3;
  q1: THREE.Quaternion;
  t: number;
  dur: number;
  arc: number;
  delay: number;
  done: () => void;
}

const tweens: Tween[] = [];
const ONE = new THREE.Vector3(1, 1, 1);
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);

export function moveTo(
  obj: THREE.Object3D,
  pos: THREE.Vector3,
  quat: THREE.Quaternion,
  dur = 0.4,
  opts: { arc?: number; delay?: number } = {},
): Promise<void> {
  // 同じ物の古い動きは打ち切る(終わったことにする)
  for (let i = tweens.length - 1; i >= 0; i--) {
    if (tweens[i].obj === obj) {
      tweens[i].done();
      tweens.splice(i, 1);
    }
  }
  return new Promise((resolve) => {
    if (dur <= 0) {
      obj.position.copy(pos);
      obj.quaternion.copy(quat);
      resolve();
      return;
    }
    tweens.push({
      obj,
      p0: obj.position.clone(),
      p1: pos.clone(),
      q0: obj.quaternion.clone(),
      s0: obj.scale.clone(),
      q1: quat.clone(),
      t: 0,
      dur,
      arc: opts.arc ?? 0,
      delay: opts.delay ?? 0,
      done: resolve,
    });
  });
}

export function isMoving(obj: THREE.Object3D) {
  return tweens.some((t) => t.obj === obj);
}

export function updateTweens(dt: number) {
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    if (tw.delay > 0) {
      tw.delay -= dt;
      if (tw.delay > 0) continue;
      tw.p0.copy(tw.obj.position);
      tw.q0.copy(tw.obj.quaternion);
      tw.s0.copy(tw.obj.scale);
    }
    tw.t = Math.min(1, tw.t + dt / tw.dur);
    const k = ease(tw.t);
    tw.obj.position.lerpVectors(tw.p0, tw.p1, k);
    tw.obj.position.y += Math.sin(Math.PI * k) * tw.arc;
    tw.obj.quaternion.slerpQuaternions(tw.q0, tw.q1, k);
    tw.obj.scale.lerpVectors(tw.s0, ONE, k);
    if (tw.t >= 1) {
      tweens.splice(i, 1);
      tw.done();
    }
  }
}

let timeScale = 1;
export function setSpeed(s: number) {
  timeScale = s;
}
export const wait = (s: number) => new Promise<void>((r) => setTimeout(r, (s * 1000) / timeScale));

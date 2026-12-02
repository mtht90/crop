// キャラの背後から映す3人称カメラ(壁にめり込まないよう手前に寄せる)
import * as THREE from 'three';
import type { Stage } from './stage';

const ray = new THREE.Raycaster();
ray.firstHitOnly = true;

export class FollowCamera {
  yaw = Math.PI;
  pitch = 0.32;
  distance = 4.2;
  private current = 4.2;
  private readonly pivot = new THREE.Vector3();

  constructor(readonly camera: THREE.PerspectiveCamera) {}

  rotate(dx: number, dy: number, zoom: number) {
    this.yaw -= dx * 0.0035;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.0028, -0.35, 1.2);
    this.distance = THREE.MathUtils.clamp(this.distance + zoom * 0.4, 2.2, 8);
  }

  /** カメラの向きから見た前・右の方向(XZ平面) */
  basis() {
    const fwd = new THREE.Vector2(-Math.sin(this.yaw), -Math.cos(this.yaw));
    const right = new THREE.Vector2(-fwd.y, fwd.x);
    return { fwd, right };
  }

  update(dt: number, target: THREE.Vector3, height: number, stage: Stage) {
    const goal = new THREE.Vector3(target.x, target.y + height * 0.85, target.z);
    this.pivot.lerp(goal, this.pivot.lengthSq() === 0 ? 1 : Math.min(1, dt * 12));
    const dir = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    );
    ray.set(this.pivot, dir);
    ray.far = this.distance;
    const hit = ray.intersectObject(stage.collider)[0];
    const want = hit ? Math.max(0.6, hit.distance - 0.25) : this.distance;
    // 壁に当たったときはすぐ寄せ、離れるときはゆっくり戻す
    this.current = want < this.current ? want : THREE.MathUtils.lerp(this.current, want, Math.min(1, dt * 3));
    this.camera.position.copy(this.pivot).addScaledVector(dir, this.current);
    this.camera.lookAt(this.pivot);
  }
}

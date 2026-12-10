// タイトル・メニューの後ろで動く 3D(自分の城の前でキャラたちがくつろぐ)
import * as THREE from 'three';
import { World } from './world';
import { UnitActor } from './actor';
import { UNIT_BY_ID } from './data';

export class TitleView {
  readonly world = new World('meadow', 34);
  readonly camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.5, 900);
  private cast: UnitActor[] = [];
  private castKey = '';
  private t = 0;
  focus = 0; // 0 = タイトル, 1 = メニュー(少し右に寄る)
  private f = 0;

  async load(renderer: THREE.WebGLRenderer) {
    await this.world.build(renderer, 'title');
  }

  async setCast(ids: string[]) {
    const key = ids.join(',');
    if (key === this.castKey) return;
    this.castKey = key;
    const made = await Promise.all(ids.slice(0, 5).map((id) => UnitActor.create(UNIT_BY_ID.get(id)!, false)));
    if (this.castKey !== key) { for (const a of made) a.dispose(); return; }
    for (const a of this.cast) a.dispose();
    this.cast = made;
    const spots: [number, number, number][] = [[-8.6, 1.9, 0.1], [-10.0, 1.1, 0.5], [-7.2, 1.0, -0.4], [-11.3, 2.0, 0.6], [-6.0, 2.1, -0.6]];
    made.forEach((a, i) => {
      const [x, z, ry] = spots[i];
      a.root.position.set(this.world.len / 2 + x + 6, 0, z);
      a.body.rotation.y = ry;
      a.play(i % 2 === 0 ? 'win' : 'idle');
      this.world.scene.add(a.root);
    });
  }

  update(dt: number) {
    this.t += dt;
    for (const a of this.cast) a.update(dt);
    this.f += (this.focus - this.f) * (1 - Math.exp(-3 * dt));
    const cx = this.world.len / 2 - 1.5;
    this.world.update(dt, cx);
    const s = Math.sin(this.t * 0.12);
    this.camera.position.set(cx + s * 1.6 - this.f * 3.2, 2.8, 12.5 - this.f * 1.2);
    this.camera.lookAt(cx - this.f * 3.6, 2.9, 0);
  }

  resize(w: number, h: number) {
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 1.2 ? 48 : 32;
    this.camera.updateProjectionMatrix();
  }
}

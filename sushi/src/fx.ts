// 3D の中に出すエフェクト(いまは正解時の小さなキラッだけ)
// 画像は Kenney Particle Pack(scripts/make_fx.py で白い画像にしたもの)。色はここで付ける
import * as THREE from 'three';

const TEX = ['sparkle'] as const;
type Tex = (typeof TEX)[number];

interface Part {
  s: THREE.Sprite;
  m: THREE.SpriteMaterial;
  v: THREE.Vector3;
  age: number;
  life: number;
  size0: number;
  size1: number;
  alpha: number;
  spin: number;
  grav: number;
  drag: number;
  fadeIn: number;
}

interface Opt {
  tex: Tex;
  color: number;
  size: number;
  size1?: number; // 消えるときの大きさ(省くと size と同じ)
  life: number;
  vel?: THREE.Vector3;
  alpha?: number;
  add?: boolean; // 光を足す(暗いところで光らせたいときだけ。白いレーンの上では見えなくなる)
  spin?: number;
  grav?: number;
  drag?: number;
  fadeIn?: number;
  rot?: number;
}

const tmp = new THREE.Vector3();

export class Fx {
  private tex = new Map<Tex, THREE.Texture>();
  private live: Part[] = [];
  private free: Part[] = [];

  constructor(private scene: THREE.Scene, base: string) {
    const loader = new THREE.TextureLoader();
    for (const t of TEX) {
      const tx = loader.load(`${base}img/fx/${t}.png`);
      tx.colorSpace = THREE.SRGBColorSpace;
      this.tex.set(t, tx);
    }
  }

  private spawn(pos: THREE.Vector3, o: Opt): void {
    let p = this.free.pop();
    if (!p) {
      const m = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false });
      const s = new THREE.Sprite(m);
      s.renderOrder = 10;
      p = { s, m, v: new THREE.Vector3(), age: 0, life: 1, size0: 1, size1: 1, alpha: 1, spin: 0, grav: 0, drag: 0, fadeIn: 0 };
    }
    p.m.map = this.tex.get(o.tex)!;
    p.m.color.setHex(o.color);
    p.m.blending = o.add ? THREE.AdditiveBlending : THREE.NormalBlending;
    p.m.rotation = o.rot ?? Math.random() * Math.PI * 2;
    p.m.opacity = 0;
    p.m.needsUpdate = true;
    p.s.position.copy(pos);
    p.v.copy(o.vel ?? new THREE.Vector3());
    p.age = 0;
    p.life = o.life;
    p.size0 = o.size;
    p.size1 = o.size1 ?? o.size;
    p.alpha = o.alpha ?? 1;
    p.spin = o.spin ?? 0;
    p.grav = o.grav ?? 0;
    p.drag = o.drag ?? 0;
    p.fadeIn = o.fadeIn ?? 0.04;
    p.s.scale.setScalar(o.size);
    this.scene.add(p.s);
    this.live.push(p);
  }

  update(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i];
      p.age += dt;
      const k = p.age / p.life;
      if (k >= 1) {
        this.scene.remove(p.s);
        this.live.splice(i, 1);
        this.free.push(p);
        continue;
      }
      p.v.y -= p.grav * dt;
      p.v.multiplyScalar(Math.max(0, 1 - p.drag * dt));
      p.s.position.addScaledVector(p.v, dt);
      p.s.scale.setScalar(THREE.MathUtils.lerp(p.size0, p.size1, 1 - (1 - k) * (1 - k)));
      p.m.rotation += p.spin * dt;
      const fin = p.fadeIn > 0 ? Math.min(1, p.age / p.fadeIn) : 1;
      p.m.opacity = p.alpha * fin * (k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4);
    }
  }

  clear(): void {
    for (const p of this.live) {
      this.scene.remove(p.s);
      this.free.push(p);
    }
    this.live = [];
  }

  // ---- 場面ごとのエフェクト ----

  // 正しく出せたときだけ: 皿の上でほんの小さくキラッ
  sparkle(at: THREE.Vector3, gold: boolean): void {
    const p = tmp.copy(at).add(new THREE.Vector3(-Math.sign(at.x) * 0.1, 0.1, 0.1)); // 吹き出しに隠れないよう少しレーン寄り
    this.spawn(p, { tex: 'sparkle', color: gold ? 0xff9d00 : 0xffbf2e, size: 0.08, size1: 0.3, life: 0.22, rot: 0, spin: 3, fadeIn: 0 });
  }
}

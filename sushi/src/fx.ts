// 3D の中に出すエフェクト(光の粒・きらきら・輪・煙・ハート・星)
// 画像は Kenney Particle Pack(scripts/make_fx.py で白い画像にしたもの)。色はここで付ける
import * as THREE from 'three';

const TEX = ['dot', 'sparkle', 'ring', 'smoke', 'heart', 'star', 'glow', 'streak'] as const;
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

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const tmp = new THREE.Vector3();

export class Fx {
  private tex = new Map<Tex, THREE.Texture>();
  private live: Part[] = [];
  private free: Part[] = [];
  private trailAcc = 0;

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

  // お客さんに出せた: 皿のところに光の輪ときらきら、頭の上にハート
  serve(at: THREE.Vector3, head: THREE.Vector3, combo: number): void {
    const hot = combo >= 10;
    const c1 = hot ? 0xff9a1f : 0xffb43a;
    const c2 = hot ? 0xff5a2a : 0xffd24a;
    this.spawn(at, { tex: 'ring', color: c1, size: 0.25, size1: 1.7, life: 0.4, alpha: 0.95, rot: 0 });
    this.spawn(at, { tex: 'glow', color: 0xffe07a, size: 1.1, size1: 0.3, life: 0.28, alpha: 0.85 });
    const n = 12 + Math.min(combo, 20);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(1.4, 3.0);
      this.spawn(at, {
        tex: i % 3 ? 'sparkle' : 'star', color: i % 2 ? c1 : c2, size: rand(0.14, 0.24), size1: 0.03, life: rand(0.4, 0.65),
        vel: new THREE.Vector3(Math.cos(a) * sp, rand(1.6, 3.2), Math.sin(a) * sp * 0.6), grav: 6, drag: 2.5, spin: rand(-6, 6),
      });
    }
    // ハートは皿の上からお客さんの方へ(頭の上は吹き出しで隠れるので)
    const h = at.clone().add(new THREE.Vector3(0, 0.35, 0));
    const toward = head.clone().sub(h).multiplyScalar(0.9);
    this.spawn(h, { tex: 'heart', color: 0xff4f78, size: 0.16, size1: 0.42, life: 0.85, rot: 0, vel: new THREE.Vector3(toward.x, 1.2, 0), drag: 2.2, fadeIn: 0.06 });
  }

  // 金の皿: 金の星がはじける
  gold(at: THREE.Vector3): void {
    this.spawn(at, { tex: 'glow', color: 0xffb000, size: 0.5, size1: 2.6, life: 0.5, alpha: 0.9 });
    this.spawn(at, { tex: 'ring', color: 0xffa600, size: 0.3, size1: 2.8, life: 0.55, rot: 0 });
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(1.5, 3.4);
      this.spawn(at, {
        tex: i % 2 ? 'star' : 'sparkle', color: i % 2 ? 0xffc21a : 0xff9800, size: rand(0.16, 0.3), size1: 0.05, life: rand(0.6, 0.95),
        vel: new THREE.Vector3(Math.cos(a) * sp, rand(2, 4), Math.sin(a) * sp * 0.6), grav: 5, drag: 1.8, spin: rand(-5, 5),
      });
    }
  }

  // ゴミ箱: 桶から少し煙と粒
  trash(at: THREE.Vector3): void {
    for (let i = 0; i < 5; i++) {
      this.spawn(tmp.copy(at).add(new THREE.Vector3(rand(-0.2, 0.2), 0.3, rand(-0.1, 0.1))), {
        tex: 'smoke', color: 0xb8a48c, size: rand(0.25, 0.4), size1: rand(0.7, 0.9), life: rand(0.5, 0.7), alpha: 0.6,
        vel: new THREE.Vector3(rand(-0.4, 0.4), rand(0.6, 1.1), 0), drag: 2, spin: rand(-1, 1),
      });
    }
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2;
      this.spawn(tmp.copy(at).add(new THREE.Vector3(0, 0.35, 0)), {
        tex: 'dot', color: 0xc89a5a, size: 0.1, size1: 0.02, life: 0.4, vel: new THREE.Vector3(Math.cos(a) * 1.5, rand(1, 2), Math.sin(a) * 0.5), grav: 6, drag: 2,
      });
    }
  }

  // ミス: 暗い煙がもわっと
  miss(at: THREE.Vector3): void {
    for (let i = 0; i < 6; i++) {
      this.spawn(tmp.copy(at).add(new THREE.Vector3(rand(-0.2, 0.2), rand(-0.1, 0.2), 0)), {
        tex: 'smoke', color: 0x4a3a40, size: rand(0.3, 0.45), size1: rand(0.8, 1.1), life: rand(0.6, 0.8), alpha: 0.65,
        vel: new THREE.Vector3(rand(-0.5, 0.5), rand(0.4, 0.9), 0), drag: 2, spin: rand(-1, 1),
      });
    }
  }

  // 皿が飛んでいるあいだの光の尾
  trail(at: THREE.Vector3, gold: boolean, dt: number): void {
    this.trailAcc += dt;
    while (this.trailAcc > 1 / 90) {
      this.trailAcc -= 1 / 90;
      this.spawn(tmp.copy(at).add(new THREE.Vector3(rand(-0.06, 0.06), rand(0.05, 0.18), rand(-0.06, 0.06))), {
        tex: 'dot', color: gold ? 0xffa800 : 0xffc25a, size: rand(0.16, 0.24), size1: 0.02, life: 0.24, alpha: 0.7, fadeIn: 0,
      });
    }
  }

  // 10 コンボごと: レーンの上に大きな光
  combo(at: THREE.Vector3): void {
    this.spawn(at, { tex: 'ring', color: 0xffa600, size: 0.3, size1: 3.4, life: 0.6, rot: 0 });
    this.spawn(at, { tex: 'ring', color: 0xff5a2a, size: 0.2, size1: 2.4, life: 0.5, rot: 0, alpha: 0.8 });
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      this.spawn(at, {
        tex: i % 2 ? 'sparkle' : 'star', color: i % 2 ? 0xffa600 : 0xff6a2a, size: rand(0.18, 0.3), size1: 0.04, life: rand(0.5, 0.8),
        vel: new THREE.Vector3(Math.cos(a) * 3.2, rand(1, 2.4), Math.sin(a) * 1.2), drag: 2.4, grav: 2, spin: rand(-4, 4),
      });
    }
  }
}

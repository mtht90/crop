import * as THREE from 'three';
import type { Ball } from './ball';
import { BALL_R, OWNER_COLOR } from './config';

function glowTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.25, 'rgba(255,255,255,0.5)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
const GLOW = glowTex();
const TRAIL = 24;

/** ボールの見た目: 光る球・残像・床の影・床までの線 */
export class BallView {
  private core: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  private halo: THREE.Sprite;
  private light: THREE.PointLight;
  private trail: THREE.Sprite[] = [];
  private hist: THREE.Vector3[] = [];
  private head = 0;
  private shadow: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private line: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;

  constructor(scene: THREE.Scene) {
    this.core = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.halo.scale.setScalar(1.4);
    this.core.add(this.halo);
    this.light = new THREE.PointLight(0xffffff, 14, 10, 2);
    this.core.add(this.light);
    scene.add(this.core);
    for (let i = 0; i < TRAIL; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      s.visible = false;
      scene.add(s);
      this.trail.push(s);
      this.hist.push(new THREE.Vector3());
    }
    this.shadow = new THREE.Mesh(
      new THREE.CircleGeometry(BALL_R * 1.5, 24),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    scene.add(this.shadow);
    this.line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ transparent: true, opacity: 0.25 }),
    );
    scene.add(this.line);
  }

  /** 物理の1ステップごとに位置を記録(残像用) */
  record(p: THREE.Vector3): void {
    this.head = (this.head + 1) % TRAIL;
    this.hist[this.head].copy(p);
  }

  resetTrail(p: THREE.Vector3): void {
    for (const h of this.hist) h.copy(p);
  }

  update(ball: Ball): void {
    const col = OWNER_COLOR[ball.owner];
    this.core.position.copy(ball.pos);
    this.core.material.color.setHex(col);
    this.halo.material.color.setHex(col);
    this.light.color.setHex(col);
    const sp = ball.hover ? 0 : ball.vel.length();
    const a = Math.min(1, sp / 25);
    for (let i = 0; i < TRAIL; i++) {
      const s = this.trail[i];
      const k = 1 - i / TRAIL;
      s.visible = a > 0.05;
      s.position.copy(this.hist[(this.head - i + TRAIL) % TRAIL]);
      s.scale.setScalar(0.55 * k);
      s.material.color.setHex(col);
      s.material.opacity = 0.45 * k * a;
    }
    const y = ball.pos.y;
    this.shadow.position.set(ball.pos.x, 0.012, ball.pos.z);
    this.shadow.material.opacity = 0.6 * (1 - Math.min(1, y / 7));
    const p = this.line.geometry.attributes.position as THREE.BufferAttribute;
    p.setXYZ(0, ball.pos.x, y, ball.pos.z);
    p.setXYZ(1, ball.pos.x, 0.02, ball.pos.z);
    p.needsUpdate = true;
    this.line.geometry.computeBoundingSphere();
    this.line.material.color.setHex(col);
  }
}

/** 壁に当たった所に広がる輪 */
export class Rings {
  private items: { m: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>; t: number; big: number }[] = [];
  private next = 0;
  private tmp = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(0.2, 0.3, 40),
        new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }),
      );
      m.visible = false;
      scene.add(m);
      this.items.push({ m, t: 1, big: 1 });
    }
  }

  spawn(p: THREE.Vector3, n: THREE.Vector3, color: number, big = 1): void {
    const it = this.items[this.next];
    this.next = (this.next + 1) % this.items.length;
    it.m.position.copy(p).addScaledVector(n, -BALL_R + 0.02);
    it.m.lookAt(this.tmp.copy(it.m.position).add(n));
    it.m.material.color.setHex(color);
    it.m.visible = true;
    it.t = 0;
    it.big = big;
  }

  /** カメラの方を向いた輪(得点の時) */
  burst(p: THREE.Vector3, cam: THREE.Vector3, color: number): void {
    const n = this.tmp.subVectors(cam, p).normalize().clone();
    this.spawn(p.clone().addScaledVector(n, BALL_R), n, color, 3);
  }

  update(dt: number): void {
    for (const it of this.items) {
      if (!it.m.visible) continue;
      it.t += dt / 0.4;
      if (it.t >= 1) { it.m.visible = false; continue; }
      it.m.scale.setScalar((1 + it.t * 3) * it.big);
      it.m.material.opacity = 1 - it.t;
    }
  }
}

/** ラケット(持ち手が +y、面は XY 平面) */
export function makeRacket(color: number): THREE.Group {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.026, 0.32, 10),
    new THREE.MeshStandardMaterial({ color: 0x1a1d26, roughness: 0.6 }),
  );
  handle.position.y = 0.16;
  g.add(handle);
  const frame = new THREE.Mesh(
    new THREE.TorusGeometry(0.15, 0.014, 8, 32),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6 }),
  );
  frame.position.y = 0.49;
  frame.scale.set(0.82, 1.08, 1);
  g.add(frame);
  const face = new THREE.Mesh(
    new THREE.CircleGeometry(0.15, 24),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }),
  );
  face.position.copy(frame.position);
  face.scale.copy(frame.scale);
  g.add(face);
  return g;
}

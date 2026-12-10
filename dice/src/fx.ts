// 演出: コインが飛ぶ・紙吹雪・キラキラ
import * as THREE from 'three';
import { model } from './assets';

interface P { o: THREE.Object3D; v: THREE.Vector3; spin: THREE.Vector3; life: number; max: number; g: number; floor: number; shrink: boolean; target?: THREE.Vector3 }

export class Fx {
  private ps: P[] = [];
  private confettiGeo = new THREE.PlaneGeometry(0.14, 0.22);
  private sparkTex: THREE.CanvasTexture;
  constructor(private scene: THREE.Scene) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const g = cv.getContext('2d')!;
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.25, 'rgba(255,240,170,0.9)');
    grd.addColorStop(1, 'rgba(255,200,60,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    this.sparkTex = new THREE.CanvasTexture(cv);
  }

  // コインが飛び出す(もらう: 上から降ってきて体に入る / 失う: 体から飛び散る)
  coins(at: THREE.Vector3, n: number, gain: boolean) {
    const k = Math.min(n, 14);
    for (let i = 0; i < k; i++) {
      const o = model('coin_gold');
      o.scale.setScalar(0.32);
      const a = Math.random() * Math.PI * 2;
      if (gain) {
        o.position.set(at.x + Math.cos(a) * 0.8, at.y + 2.6 + Math.random() * 1.2, at.z + Math.sin(a) * 0.8);
        this.scene.add(o);
        this.ps.push({ o, v: new THREE.Vector3(0, -1, 0), spin: new THREE.Vector3(0, 10, 0), life: 0, max: 0.6 + i * 0.05, g: -9, floor: -99, shrink: true, target: at.clone().add(new THREE.Vector3(0, 0.6, 0)) });
      } else {
        o.position.set(at.x, at.y + 0.8, at.z);
        this.scene.add(o);
        this.ps.push({ o, v: new THREE.Vector3(Math.cos(a) * (1.5 + Math.random() * 2), 4 + Math.random() * 2.5, Math.sin(a) * (1.5 + Math.random() * 2)), spin: new THREE.Vector3(Math.random() * 10, 12, 0), life: 0, max: 1.1, g: 16, floor: at.y + 0.25, shrink: true });
      }
    }
  }

  confetti(at: THREE.Vector3, n = 80) {
    const cols = [0xff5d6c, 0xffd23f, 0x3fbf6b, 0x5b8cff, 0xff9ec7, 0xffffff];
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.confettiGeo, new THREE.MeshBasicMaterial({ color: cols[i % cols.length], side: THREE.DoubleSide }));
      m.position.set(at.x + (Math.random() - 0.5), at.y + 2.5, at.z + (Math.random() - 0.5));
      this.scene.add(m);
      const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 4;
      this.ps.push({ o: m, v: new THREE.Vector3(Math.cos(a) * s, 5 + Math.random() * 5, Math.sin(a) * s), spin: new THREE.Vector3(Math.random() * 12, Math.random() * 12, Math.random() * 12), life: 0, max: 2.6, g: 7, floor: at.y + 0.05, shrink: false });
    }
  }

  sparkle(at: THREE.Vector3, n = 24, color = 0xffe28a, size = 0.6) {
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.sparkTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      s.scale.setScalar(size * (0.5 + Math.random()));
      s.position.copy(at);
      this.scene.add(s);
      const d = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 + 0.2, Math.random() - 0.5).normalize().multiplyScalar(2 + Math.random() * 3);
      this.ps.push({ o: s, v: d, spin: new THREE.Vector3(), life: 0, max: 0.7 + Math.random() * 0.5, g: 2, floor: -99, shrink: true });
    }
  }

  // ワープの光の柱
  pillar(at: THREE.Vector3, color = 0xff7be0) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 8, 24, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.position.copy(at).add(new THREE.Vector3(0, 4, 0));
    this.scene.add(m);
    this.ps.push({ o: m, v: new THREE.Vector3(), spin: new THREE.Vector3(0, 3, 0), life: 0, max: 0.9, g: 0, floor: -99, shrink: true });
    this.sparkle(at.clone().add(new THREE.Vector3(0, 0.8, 0)), 20, color, 0.5);
  }

  update(dt: number) {
    for (let i = this.ps.length - 1; i >= 0; i--) {
      const p = this.ps[i];
      p.life += dt;
      const k = p.life / p.max;
      if (p.target) {
        // 体に吸いこまれる
        p.o.position.lerp(p.target, Math.min(1, dt * (3 + k * 10)));
      } else {
        p.v.y -= p.g * dt;
        if (p.o instanceof THREE.Mesh && p.o.geometry === this.confettiGeo) p.v.multiplyScalar(1 - dt * 1.4);
        p.o.position.addScaledVector(p.v, dt);
        if (p.o.position.y < p.floor) { p.o.position.y = p.floor; p.v.set(p.v.x * 0.3, Math.abs(p.v.y) * 0.3, p.v.z * 0.3); }
      }
      p.o.rotation.x += p.spin.x * dt; p.o.rotation.y += p.spin.y * dt; p.o.rotation.z += p.spin.z * dt;
      if (p.shrink && k > 0.6) {
        const s = Math.max(0.001, 1 - (k - 0.6) / 0.4);
        p.o.scale.multiplyScalar(Math.pow(s, dt * 8));
        if (p.o instanceof THREE.Sprite) (p.o.material as THREE.SpriteMaterial).opacity = s;
        if (p.o instanceof THREE.Mesh && (p.o.material as THREE.MeshBasicMaterial).transparent) (p.o.material as THREE.MeshBasicMaterial).opacity = s * 0.6;
      }
      if (k >= 1) {
        this.scene.remove(p.o);
        // コイン(モデルの複製)は材質を共有しているので捨てない。それ以外は使い捨ての材質
        if (!(p.o as THREE.Group).isGroup) ((p.o as THREE.Mesh).material as THREE.Material).dispose();
        this.ps.splice(i, 1);
      }
    }
  }
}

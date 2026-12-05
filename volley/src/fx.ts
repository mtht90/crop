// 手ごたえの演出: 当たった所の衝撃リング・火花、ボールの軌跡
import * as THREE from 'three';

interface Burst { mesh: THREE.Mesh; t: number; life: number; grow: number }
interface Spark { mesh: THREE.Mesh; vel: THREE.Vector3; t: number }

export class Fx {
  private bursts: Burst[] = [];
  private sparks: Spark[] = [];
  private trail: THREE.Mesh;
  private trailPts: THREE.Vector3[] = [];
  private trailGeo: THREE.BufferGeometry;
  private readonly N = 14;

  constructor(private scene: THREE.Scene) {
    // 軌跡: カメラに向いた帯ではなく、細いチューブ風の三角形帯(上下2本)
    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.N * 2 * 3), 3));
    this.trailGeo.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(this.N * 2), 1));
    const idx: number[] = [];
    for (let i = 0; i < this.N - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.trailGeo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { color: { value: new THREE.Color(1.0, 0.75, 0.35) } },
      vertexShader: 'attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 color; varying float vA; void main(){ gl_FragColor = vec4(color * vA, vA); }',
    });
    this.trail = new THREE.Mesh(this.trailGeo, mat);
    this.trail.frustumCulled = false;
    scene.add(this.trail);
  }

  // 当たった瞬間の輪と火花。strength 0..1
  burst(at: THREE.Vector3, strength: number, color: number) {
    const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.16, 32), ringMat);
    ring.position.copy(at);
    this.scene.add(ring);
    this.bursts.push({ mesh: ring, t: 0, life: 0.22 + strength * 0.1, grow: 1.2 + strength * 2.6 });
    const n = Math.round(4 + strength * 10);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(0.035 + Math.random() * 0.03, 6, 4),
        new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      m.position.copy(at);
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(2 + strength * 5 * Math.random());
      this.scene.add(m);
      this.sparks.push({ mesh: m, vel: v, t: 0 });
    }
  }

  // 床に落ちたときの土ぼこり風の輪
  floor(at: THREE.Vector3, color: number) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.32, 40), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(at.x, 0.02, at.z);
    this.scene.add(ring);
    this.bursts.push({ mesh: ring, t: 0, life: 0.5, grow: 6 });
  }

  update(dt: number, cam: THREE.Camera, ball: THREE.Vector3, ballSpeed: number) {
    for (const b of this.bursts) {
      b.t += dt;
      const k = b.t / b.life;
      b.mesh.scale.setScalar(1 + k * b.grow);
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - k) * 0.9;
      if (b.mesh.rotation.x === 0) b.mesh.quaternion.copy(cam.quaternion);
    }
    this.bursts = this.bursts.filter((b) => {
      if (b.t < b.life) return true;
      this.scene.remove(b.mesh);
      b.mesh.geometry.dispose();
      (b.mesh.material as THREE.Material).dispose();
      return false;
    });
    for (const s of this.sparks) {
      s.t += dt;
      s.vel.y -= 9 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - s.t / 0.4);
    }
    this.sparks = this.sparks.filter((s) => {
      if (s.t < 0.4) return true;
      this.scene.remove(s.mesh);
      s.mesh.geometry.dispose();
      (s.mesh.material as THREE.Material).dispose();
      return false;
    });

    // 軌跡(速い球ほど濃い)
    this.trailPts.unshift(ball.clone());
    if (this.trailPts.length > this.N) this.trailPts.pop();
    const pos = this.trailGeo.getAttribute('position') as THREE.BufferAttribute;
    const al = this.trailGeo.getAttribute('alpha') as THREE.BufferAttribute;
    const strength = THREE.MathUtils.clamp((ballSpeed - 7) / 12, 0, 1);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    for (let i = 0; i < this.N; i++) {
      const p = this.trailPts[Math.min(i, this.trailPts.length - 1)];
      const f = 1 - i / (this.N - 1);
      const w = 0.11 * f;
      pos.setXYZ(i * 2, p.x + up.x * w, p.y + up.y * w, p.z + up.z * w);
      pos.setXYZ(i * 2 + 1, p.x - up.x * w, p.y - up.y * w, p.z - up.z * w);
      al.setX(i * 2, f * strength * 0.85);
      al.setX(i * 2 + 1, f * strength * 0.85);
    }
    pos.needsUpdate = true;
    al.needsUpdate = true;
  }

  resetTrail() { this.trailPts.length = 0; }

  dispose() {
    for (const b of this.bursts) this.scene.remove(b.mesh);
    for (const sp of this.sparks) this.scene.remove(sp.mesh);
    this.scene.remove(this.trail);
    this.bursts = [];
    this.sparks = [];
  }
}

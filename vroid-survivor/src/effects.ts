import * as THREE from 'three';

interface Particle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; max: number; size: number;
  color: THREE.Color;
}

interface FloatText {
  x: number; y: number; z: number;
  text: string; color: string; life: number; max: number; size: number;
}

interface Pulse {
  mesh: THREE.Mesh;
  life: number;
  max: number;
  from: number;
  to: number;
  active: boolean;
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const tmpV = new THREE.Vector3();

/** 粒、ダメージ数字、衝撃波の輪、落雷の柱 */
export class Effects {
  readonly group = new THREE.Group();
  private particles: Particle[] = [];
  private pMesh: THREE.InstancedMesh;
  private texts: FloatText[] = [];
  private rings: Pulse[] = [];
  private beams: Pulse[] = [];
  private readonly cap = 1500;

  constructor() {
    this.pMesh = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.5, 0),
      new THREE.MeshBasicMaterial({ toneMapped: false }),
      this.cap,
    );
    this.pMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 3), 3);
    this.pMesh.count = 0;
    this.pMesh.frustumCulled = false;
    this.group.add(this.pMesh);
  }

  burst(x: number, y: number, z: number, color: number | THREE.Color, n = 10, speed = 4, size = 0.18): void {
    const c = color instanceof THREE.Color ? color : new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= this.cap) this.particles.shift();
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.8);
      const life = 0.35 + Math.random() * 0.35;
      this.particles.push({
        x, y, z,
        vx: Math.cos(a) * s, vy: 2 + Math.random() * speed, vz: Math.sin(a) * s,
        life, max: life, size: size * (0.6 + Math.random() * 0.8), color: c,
      });
    }
  }

  text(x: number, y: number, z: number, text: string, color = '#fff', size = 18): void {
    if (this.texts.length > 160) this.texts.shift();
    this.texts.push({ x: x + (Math.random() - 0.5) * 0.4, y, z, text, color, life: 0.7, max: 0.7, size });
  }

  ring(x: number, z: number, radius: number, color: number, duration = 0.45): void {
    let r = this.rings.find((p) => !p.active);
    if (!r) {
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
      );
      this.group.add(mesh);
      r = { mesh, life: 0, max: 0, from: 0, to: 0, active: false };
      this.rings.push(r);
    }
    (r.mesh.material as THREE.MeshBasicMaterial).color.set(color);
    r.mesh.position.set(x, 0.08, z);
    r.mesh.visible = true;
    r.active = true;
    r.life = r.max = duration;
    r.from = radius * 0.2;
    r.to = radius;
  }

  beam(x: number, z: number, color: number): void {
    let b = this.beams.find((p) => !p.active);
    if (!b) {
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.35, 14, 8, 1, true).translate(0, 7, 0),
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
      );
      this.group.add(mesh);
      b = { mesh, life: 0, max: 0, from: 1, to: 1, active: false };
      this.beams.push(b);
    }
    (b.mesh.material as THREE.MeshBasicMaterial).color.set(color);
    b.mesh.position.set(x, 0, z);
    b.mesh.visible = true;
    b.active = true;
    b.life = b.max = 0.28;
  }

  update(dt: number): void {
    let w = 0;
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= 14 * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.05, p.y + p.vy * dt);
      p.z += p.vz * dt;
      p.vx *= 0.96;
      p.vz *= 0.96;
      this.particles[w++] = p;
    }
    this.particles.length = w;
    for (let i = 0; i < w; i++) {
      const p = this.particles[i];
      const s = p.size * (p.life / p.max);
      tmpP.set(p.x, p.y, p.z);
      tmpQ.setFromAxisAngle(tmpV.set(0, 1, 0), p.life * 10);
      tmpS.set(s, s, s);
      tmpM.compose(tmpP, tmpQ, tmpS);
      this.pMesh.setMatrixAt(i, tmpM);
      this.pMesh.setColorAt(i, p.color);
    }
    this.pMesh.count = w;
    this.pMesh.instanceMatrix.needsUpdate = true;
    if (this.pMesh.instanceColor) this.pMesh.instanceColor.needsUpdate = true;

    for (const r of this.rings) {
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const k = 1 - r.life / r.max;
      const e = 1 - (1 - k) ** 3;
      const s = r.from + (r.to - r.from) * e;
      r.mesh.scale.set(s, 1, s);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - k;
    }
    for (const b of this.beams) {
      if (!b.active) continue;
      b.life -= dt;
      if (b.life <= 0) {
        b.active = false;
        b.mesh.visible = false;
        continue;
      }
      const k = b.life / b.max;
      b.mesh.scale.set(k * 1.4, 1, k * 1.4);
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = k;
    }

    w = 0;
    for (const t of this.texts) {
      t.life -= dt;
      if (t.life <= 0) continue;
      t.y += dt * 1.6;
      this.texts[w++] = t;
    }
    this.texts.length = w;
  }

  drawTexts(ctx: CanvasRenderingContext2D, camera: THREE.Camera, w: number, h: number): void {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const t of this.texts) {
      tmpV.set(t.x, t.y, t.z).project(camera);
      if (tmpV.z > 1) continue;
      const sx = (tmpV.x * 0.5 + 0.5) * w;
      const sy = (-tmpV.y * 0.5 + 0.5) * h;
      const k = t.life / t.max;
      const pop = k > 0.8 ? 1 + (k - 0.8) * 2.5 : 1;
      ctx.globalAlpha = Math.min(1, k * 2.5);
      ctx.font = `800 ${Math.round(t.size * pop)}px "M PLUS Rounded 1c", sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(30,20,50,0.85)';
      ctx.strokeText(t.text, sx, sy);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, sx, sy);
    }
    ctx.globalAlpha = 1;
  }

  clear(): void {
    this.particles.length = 0;
    this.texts.length = 0;
    for (const r of [...this.rings, ...this.beams]) {
      r.active = false;
      r.mesh.visible = false;
    }
    this.update(0);
  }
}

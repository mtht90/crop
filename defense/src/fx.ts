// 演出: 粒子(火花・煙・光)、衝撃波の輪、星の閃光、どうぶつ砲のビーム
import * as THREE from 'three';
import { ringTex, smokeTex, softDot, starTex } from './assets';

interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; g: number; b: number; a: number; size: number; grow: number; life: number; max: number; drag: number; grav: number }

class Particles {
  readonly points: THREE.Points;
  private ps: P[] = [];
  private pos: Float32Array;
  private col: Float32Array;
  private alpha: Float32Array;
  private size: Float32Array;
  private geo: THREE.BufferGeometry;
  constructor(private cap: number, tex: THREE.Texture, additive: boolean) {
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 3);
    this.alpha = new Float32Array(cap);
    this.size = new Float32Array(cap);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, scale: { value: 500 } },
      vertexShader: `
        attribute float alpha; attribute float size; attribute vec3 color;
        varying float vA; varying vec3 vC; uniform float scale;
        void main(){ vA = alpha; vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = size * scale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `
        uniform sampler2D map; varying float vA; varying vec3 vC;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * t.rgb, t.a * vA);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 20 : 10;
  }
  setScale(h: number, fovY: number) {
    (this.points.material as THREE.ShaderMaterial).uniforms.scale.value = h / (2 * Math.tan((fovY * Math.PI) / 360));
  }
  add(p: Partial<P> & { x: number; y: number; z: number }) {
    if (this.ps.length >= this.cap) this.ps.shift();
    this.ps.push({ vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1, a: 1, size: 0.4, grow: 0, life: 0, max: 0.6, drag: 0, grav: 0, ...p });
  }
  update(dt: number) {
    const ps = this.ps;
    let w = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      p.life += dt;
      if (p.life >= p.max) continue;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vy = p.vy * k - p.grav * dt; p.vz *= k;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.size += p.grow * dt;
      ps[w++] = p;
    }
    ps.length = w;
    for (let i = 0; i < w; i++) {
      const p = ps[i];
      const t = p.life / p.max;
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
      this.col[i * 3] = p.r; this.col[i * 3 + 1] = p.g; this.col[i * 3 + 2] = p.b;
      this.alpha[i] = p.a * (t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85);
      this.size[i] = Math.max(0, p.size);
    }
    this.geo.setDrawRange(0, w);
    for (const a of ['position', 'color', 'alpha', 'size']) (this.geo.getAttribute(a) as THREE.BufferAttribute).needsUpdate = true;
  }
  clear() { this.ps.length = 0; this.geo.setDrawRange(0, 0); }
}

interface Flash { m: THREE.Sprite; life: number; max: number; s0: number; s1: number; spin: number }
interface Ring { m: THREE.Mesh; life: number; max: number; s0: number; s1: number }

const col = new THREE.Color();
export class Fx {
  readonly group = new THREE.Group();
  readonly glow: Particles;
  readonly smoke: Particles;
  private flashes: Flash[] = [];
  private rings: Ring[] = [];
  private starT = starTex();
  private ringT = ringTex();
  private beam: { m: THREE.Mesh; core: THREE.Mesh; life: number; x0: number; x1: number } | null = null;
  shake = 0;

  constructor() {
    this.glow = new Particles(2500, softDot(), true);
    this.smoke = new Particles(1200, smokeTex(), false);
    this.group.add(this.glow.points, this.smoke.points);
  }
  setScale(h: number, fov: number) { this.glow.setScale(h, fov); this.smoke.setScale(h, fov); }

  // 当たったときの火花
  hit(x: number, y: number, z: number, color = 0xffe08a, power = 1) {
    col.set(color);
    const n = Math.round(10 * power);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (3 + Math.random() * 5) * power;
      this.glow.add({ x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.8 + 2, vz: (Math.random() - 0.5) * 3, r: col.r, g: col.g, b: col.b, size: 0.16 + Math.random() * 0.14, max: 0.25 + Math.random() * 0.2, drag: 4, grav: 9 });
    }
    this.flash(x, y, z, 0.6 * power + 0.4, color);
  }
  flash(x: number, y: number, z: number, size: number, color = 0xffffff, max = 0.18) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.starT, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    m.position.set(x, y, z + 0.3);
    m.renderOrder = 30;
    this.group.add(m);
    this.flashes.push({ m, life: 0, max, s0: size * 0.4, s1: size, spin: (Math.random() - 0.5) * 6 });
  }
  // 地面の衝撃波の輪
  ring(x: number, z: number, size: number, color = 0xffffff, max = 0.45, y = 0.06) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.ringT, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.renderOrder = 15;
    this.group.add(m);
    this.rings.push({ m, life: 0, max, s0: size * 0.2, s1: size });
  }
  dust(x: number, z: number, n = 6, color = 0xd8c8a8, power = 1) {
    col.set(color);
    for (let i = 0; i < n; i++) {
      this.smoke.add({ x: x + (Math.random() - 0.5) * 0.6, y: 0.2, z: z + (Math.random() - 0.5) * 0.6, vx: (Math.random() - 0.5) * 2.5 * power, vy: 0.6 + Math.random() * 1.2, vz: (Math.random() - 0.5) * 1.5, r: col.r, g: col.g, b: col.b, a: 0.7, size: 0.6 * power, grow: 1.4 * power, max: 0.7 + Math.random() * 0.4, drag: 2.5 });
    }
  }
  // 倒れたときの煙(ぽふっ)
  poof(x: number, y: number, z: number, size = 1, color = 0xffffff) {
    col.set(color);
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 1.5 + Math.random() * 2.5;
      this.smoke.add({ x, y: y + Math.random() * size * 0.6, z, vx: Math.cos(a) * s * size, vy: Math.sin(a) * s * 0.6 * size + 0.6, vz: (Math.random() - 0.5) * 2, r: col.r, g: col.g, b: col.b, a: 0.9, size: 0.7 * size, grow: 1.2 * size, max: 0.7 + Math.random() * 0.4, drag: 3 });
    }
    for (let i = 0; i < 10; i++) {
      this.glow.add({ x, y: y + size * 0.4, z, vx: (Math.random() - 0.5) * 5, vy: Math.random() * 5, vz: (Math.random() - 0.5) * 3, r: 1, g: 0.95, b: 0.6, size: 0.12, max: 0.5, drag: 2, grav: 6 });
    }
  }
  // 魔法・炎などのしぶき
  burst(x: number, y: number, z: number, color: number, n = 16, speed = 4, size = 0.25, max = 0.5, grav = 0) {
    col.set(color);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const b = Math.random() * Math.PI - Math.PI / 2;
      const s = speed * (0.4 + Math.random() * 0.6);
      this.glow.add({ x, y, z, vx: Math.cos(a) * Math.cos(b) * s, vy: Math.sin(b) * s, vz: Math.sin(a) * Math.cos(b) * s * 0.5, r: col.r, g: col.g, b: col.b, size: size * (0.6 + Math.random() * 0.8), max: max * (0.6 + Math.random() * 0.6), drag: 3, grav });
    }
  }
  trail(x: number, y: number, z: number, color: number, size = 0.22, max = 0.3) {
    col.set(color);
    this.glow.add({ x, y, z, vx: (Math.random() - 0.5) * 0.4, vy: (Math.random() - 0.5) * 0.4, vz: 0, r: col.r, g: col.g, b: col.b, size, grow: -size / max, max });
  }
  // 炎の息(dir = -1 左へ / +1 右へ)
  breath(x: number, y: number, z: number, dir: number, len: number, color = 0xff7a2a) {
    col.set(color);
    for (let i = 0; i < 22; i++) {
      const s = len * (2.2 + Math.random() * 1.5);
      this.glow.add({ x, y, z, vx: dir * s, vy: (Math.random() - 0.4) * 1.5, vz: (Math.random() - 0.5) * 1.5, r: col.r, g: col.g * (0.6 + Math.random() * 0.4), b: col.b, size: 0.25 + Math.random() * 0.3, grow: 1.4, max: 0.35 + Math.random() * 0.2, drag: 1.5 });
    }
  }
  // 光の柱(天使など)
  pillar(x: number, z: number, h: number, color = 0xfff6c0) {
    col.set(color);
    for (let i = 0; i < 26; i++) {
      this.glow.add({ x: x + (Math.random() - 0.5) * 0.8, y: Math.random() * h, z: z + (Math.random() - 0.5) * 0.4, vx: 0, vy: 2 + Math.random() * 3, vz: 0, r: col.r, g: col.g, b: col.b, size: 0.35 + Math.random() * 0.35, max: 0.5 + Math.random() * 0.4, drag: 1 });
    }
    this.ring(x, z, 4, color, 0.5);
    this.flash(x, 1.2, z, 3.2, color, 0.3);
  }
  // どうぶつ砲: x0(城の前)から x1 へ、時間をかけて伸びるビーム
  cannon(x0: number, x1: number) {
    if (this.beam) { this.group.remove(this.beam.m, this.beam.core); }
    const len = Math.abs(x1 - x0);
    const mk = (r: number, c: number, o: number) => {
      const g = new THREE.CylinderGeometry(r, r, 1, 20, 1, true);
      g.rotateZ(Math.PI / 2);
      g.translate(-0.5, 0, 0);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.position.set(x0, 1.3, 0.4);
      m.renderOrder = 25;
      return m;
    };
    const m = mk(1.05, 0x46a8ff, 0.55);
    const core = mk(0.42, 0xffffff, 0.95);
    this.group.add(m, core);
    this.beam = { m, core, life: 0, x0, x1 };
    void len;
    this.shake = Math.max(this.shake, 0.5);
  }
  update(dt: number) {
    this.glow.update(dt);
    this.smoke.update(dt);
    let w = 0;
    for (const f of this.flashes) {
      f.life += dt;
      if (f.life >= f.max) { this.group.remove(f.m); f.m.material.dispose(); continue; }
      const t = f.life / f.max;
      f.m.scale.setScalar(f.s0 + (f.s1 - f.s0) * Math.sqrt(t));
      f.m.material.opacity = 1 - t * t;
      f.m.material.rotation += f.spin * dt;
      this.flashes[w++] = f;
    }
    this.flashes.length = w;
    w = 0;
    for (const r of this.rings) {
      r.life += dt;
      if (r.life >= r.max) { this.group.remove(r.m); (r.m.material as THREE.Material).dispose(); r.m.geometry.dispose(); continue; }
      const t = r.life / r.max;
      r.m.scale.setScalar(r.s0 + (r.s1 - r.s0) * (1 - (1 - t) * (1 - t)));
      (r.m.material as THREE.MeshBasicMaterial).opacity = 1 - t;
      this.rings[w++] = r;
    }
    this.rings.length = w;
    if (this.beam) {
      const b = this.beam;
      b.life += dt;
      const grow = Math.min(1, b.life / 0.35);
      const len = Math.abs(b.x1 - b.x0) * (1 - Math.pow(1 - grow, 3));
      const fade = b.life < 0.9 ? 1 : Math.max(0, 1 - (b.life - 0.9) / 0.5);
      const wob = 1 + Math.sin(b.life * 60) * 0.06;
      for (const m of [b.m, b.core]) {
        m.scale.set(len, wob * fade + 0.02, wob * fade + 0.02);
        (m.material as THREE.MeshBasicMaterial).opacity = (m === b.core ? 0.95 : 0.55) * fade;
      }
      // ビームの先端の火花
      const tip = b.x0 - len;
      if (fade > 0.3) for (let i = 0; i < 3; i++) this.glow.add({ x: tip + Math.random() * 0.5, y: 1.3 + (Math.random() - 0.5) * 1.2, z: 0.4 + (Math.random() - 0.5), vx: (Math.random() - 0.5) * 6, vy: Math.random() * 5, vz: (Math.random() - 0.5) * 3, r: 0.6, g: 0.85, b: 1, size: 0.3, max: 0.5, drag: 2, grav: 4 });
      if (b.life > 1.4) { this.group.remove(b.m, b.core); this.beam = null; }
    }
    this.shake = Math.max(0, this.shake - dt * 1.6);
  }
  clear() {
    this.glow.clear();
    this.smoke.clear();
    for (const f of this.flashes) this.group.remove(f.m);
    for (const r of this.rings) this.group.remove(r.m);
    this.flashes.length = 0;
    this.rings.length = 0;
    if (this.beam) { this.group.remove(this.beam.m, this.beam.core); this.beam = null; }
    this.shake = 0;
  }
}

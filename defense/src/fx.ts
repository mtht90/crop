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
// 時間で動く使い捨ての演出(必殺技用)
interface Tr { obj: THREE.Object3D; life: number; max: number; step: (t: number, dt: number, o: THREE.Object3D) => void; done?: () => void }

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
  private trs: Tr[] = [];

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

  // ---------- 必殺技の演出 ----------
  private addTr(obj: THREE.Object3D, max: number, step: Tr['step'], done?: () => void) {
    obj.traverse((o) => { (o as THREE.Mesh).renderOrder = 26; });
    this.group.add(obj);
    this.trs.push({ obj, life: 0, max, step, done });
  }
  private addMat(c: number, o = 1, add = true) {
    return new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  }
  private fade(o: THREE.Object3D, k: number) {
    o.traverse((m) => { const mm = (m as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined; if (mm) mm.opacity = (mm.userData.o0 ??= mm.opacity) * k; });
  }
  // 雷(空から地面へ、ギザギザの光)
  bolt(x: number, z: number, color = 0xbfe0ff, h = 14, width = 0.12) {
    const g = new THREE.Group();
    const pts: THREE.Vector3[] = [];
    const n = 9;
    for (let i = 0; i <= n; i++) pts.push(new THREE.Vector3(x + (i === 0 || i === n ? 0 : (Math.random() - 0.5) * 1.4), h * (1 - i / n), z + (Math.random() - 0.5) * 0.4));
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[i + 1], len = a.distanceTo(b);
      for (const [r, c, o] of [[width * 3, color, 0.45], [width, 0xffffff, 1]] as const) {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6, 1, true), this.addMat(c, o));
        m.position.copy(a).add(b).multiplyScalar(0.5);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        g.add(m);
      }
    }
    this.addTr(g, 0.32, (t, _dt, o) => { this.fade(o, t < 0.3 ? 1 : Math.random() < 0.5 ? 0.2 : 1 - t); });
    this.flash(x, 0.6, z, 4, color, 0.25);
    this.ring(x, z, 4, color, 0.4);
    this.burst(x, 0.4, z, color, 24, 7, 0.25, 0.5, 6);
  }
  // 巨大な三日月の斬撃(dir: -1 = 左へ)
  slashArc(x: number, y: number, z: number, dir: number, size: number, color: number, tilt = 0) {
    const g = new THREE.Group();
    const outer = new THREE.Mesh(new THREE.RingGeometry(size * 0.86, size, 48, 1, -Math.PI * 0.45, Math.PI * 0.9), this.addMat(color, 0.7));
    const inner = new THREE.Mesh(new THREE.RingGeometry(size * 0.9, size * 0.97, 48, 1, -Math.PI * 0.4, Math.PI * 0.8), this.addMat(0xffffff, 1));
    g.add(outer, inner);
    g.position.set(x, y, z + 0.6);
    g.rotation.z = tilt;
    if (dir > 0) g.rotation.y = Math.PI;
    this.addTr(g, 0.45, (t, dt, o) => {
      o.position.x += dir * 14 * dt;
      o.scale.setScalar(0.6 + t * 0.8);
      o.rotation.z += dt * 1.5 * -dir;
      this.fade(o, 1 - t * t);
      if (Math.random() < 0.8) this.glow.add({ x: o.position.x + dir * size * 0.8, y: o.position.y + (Math.random() - 0.5) * size, z: o.position.z, vx: dir * 4, vy: (Math.random() - 0.5) * 3, vz: 0, r: 1, g: 1, b: 1, size: 0.3, max: 0.35, drag: 3 });
    });
  }
  // 空から隕石(fromX から toX の地面へ)
  meteor(x: number, z: number, color: number, size = 0.7, onHit?: () => void) {
    const g = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(size, 16, 12), this.addMat(0xffffff, 1));
    const halo = new THREE.Mesh(new THREE.SphereGeometry(size * 1.8, 16, 12), this.addMat(color, 0.6));
    g.add(core, halo);
    const sx = x + 6 + Math.random() * 3, sy = 18 + Math.random() * 4;
    g.position.set(sx, sy, z);
    col.set(color);
    const c = { r: col.r, g: col.g, b: col.b };
    this.addTr(g, 0.55, (t, _dt, o) => {
      const e = t * t;
      o.position.set(sx + (x - sx) * e, sy * (1 - e), z);
      for (let i = 0; i < 4; i++) this.glow.add({ x: o.position.x + (Math.random() - 0.5) * size, y: o.position.y + (Math.random() - 0.5) * size, z, vx: 2, vy: 3, vz: 0, ...c, size: size * 1.4, grow: -1, max: 0.4, drag: 2 });
      if (Math.random() < 0.5) this.smoke.add({ x: o.position.x, y: o.position.y, z: z - 0.3, vx: 1, vy: 1, vz: 0, r: 0.3, g: 0.25, b: 0.25, a: 0.6, size: size * 2, grow: 2, max: 0.8, drag: 1 });
    }, () => {
      this.explosion(x, z, color, size * 3);
      onHit?.();
    });
  }
  explosion(x: number, z: number, color: number, size = 2) {
    this.flash(x, size * 0.5, z, size * 2.5, color, 0.3);
    this.flash(x, size * 0.4, z, size * 1.6, 0xffffff, 0.15);
    this.ring(x, z, size * 3, color, 0.55);
    this.burst(x, size * 0.4, z, color, 40, size * 4, 0.35, 0.7, 8);
    this.burst(x, size * 0.3, z, 0xffffff, 16, size * 3, 0.25, 0.4, 4);
    this.poof(x, 0.4, z, size * 0.8, 0x6a5a50);
    this.shake = Math.max(this.shake, 0.6);
  }
  // 竜巻(x から dir 方向へ len 進む)
  tornado(x: number, z: number, dir: number, len: number, color: number, dur = 1.3) {
    const g = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 0.35, 7, 24, 6, true), this.addMat(color, 0.28));
    cone.position.y = 3.5;
    const cone2 = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 0.2, 7.5, 24, 6, true), this.addMat(0xffffff, 0.2));
    cone2.position.y = 3.6;
    g.add(cone, cone2);
    g.position.set(x, 0, z);
    col.set(color);
    const c = { r: col.r, g: col.g, b: col.b };
    this.addTr(g, dur, (t, dt, o) => {
      o.position.x = x + dir * len * t;
      cone.rotation.y += dt * 14; cone2.rotation.y -= dt * 18;
      o.scale.setScalar(Math.min(1, t * 6) * (1 - Math.max(0, t - 0.85) * 6));
      for (let i = 0; i < 6; i++) {
        const h = Math.random() * 7, a = Math.random() * Math.PI * 2, r = 0.3 + h * 0.25;
        this.glow.add({ x: o.position.x + Math.cos(a) * r, y: h, z: z + Math.sin(a) * r * 0.5, vx: -Math.sin(a) * 6, vy: 1.5, vz: Math.cos(a) * 3, ...c, size: 0.3, max: 0.35, drag: 2 });
      }
      if (Math.random() < 0.6) this.dust(o.position.x, z, 2, 0xd8c8a8, 1.2);
    });
  }
  // 色つきの極太ビーム
  bigBeam(x0: number, x1: number, y: number, z: number, color: number, r = 1.4, dur = 1.1) {
    const len = Math.abs(x1 - x0), dir = Math.sign(x1 - x0) || -1;
    const g = new THREE.Group();
    for (const [rr, c, o] of [[r * 1.6, color, 0.3], [r, color, 0.6], [r * 0.4, 0xffffff, 1]] as const) {
      const geo = new THREE.CylinderGeometry(rr, rr, 1, 24, 1, true);
      geo.rotateZ(Math.PI / 2); geo.translate(0.5, 0, 0);
      g.add(new THREE.Mesh(geo, this.addMat(c, o)));
    }
    g.position.set(x0, y, z);
    if (dir < 0) g.rotation.y = Math.PI;
    col.set(color);
    const c = { r: col.r, g: col.g, b: col.b };
    this.flash(x0, y, z, r * 5, color, 0.4);
    this.addTr(g, dur, (t, _dt, o) => {
      const grow = Math.min(1, t * dur / 0.22);
      const fade = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      const wob = 1 + Math.sin(t * 90) * 0.08;
      o.scale.set(len * (1 - Math.pow(1 - grow, 3)), wob * fade + 0.02, wob * fade + 0.02);
      const tip = x0 + dir * len * grow;
      for (let i = 0; i < 4; i++) this.glow.add({ x: tip, y: y + (Math.random() - 0.5) * r * 2, z: z + (Math.random() - 0.5), vx: (Math.random() - 0.5) * 8, vy: Math.random() * 6, vz: (Math.random() - 0.5) * 4, ...c, size: 0.4, max: 0.5, drag: 2, grav: 4 });
      for (let i = 0; i < 2; i++) this.glow.add({ x: x0 + dir * Math.random() * len * grow, y: y + (Math.random() - 0.5) * r * 1.6, z, vx: dir * 6, vy: 0, vz: 0, r: 1, g: 1, b: 1, size: 0.25, max: 0.25 });
    });
    this.shake = Math.max(this.shake, 0.8);
  }
  // 光の大爆発(球が広がる)
  nova(x: number, y: number, z: number, color: number, size: number) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), this.addMat(color, 0.32)));
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.6, 32, 16), this.addMat(0xffffff, 0.45)));
    g.position.set(x, y, z);
    this.addTr(g, 0.7, (t, _dt, o) => { o.scale.setScalar(0.3 + size * (1 - (1 - t) * (1 - t))); this.fade(o, 1 - t); });
    for (let i = 0; i < 3; i++) this.ring(x, z, size * (2 + i), i ? 0xffffff : color, 0.5 + i * 0.15);
    this.flash(x, y, z, size * 3, color, 0.35);
    this.burst(x, y, z, color, 70, size * 4, 0.35, 0.8);
    this.shake = Math.max(this.shake, 0.7);
  }
  // 地割れ・岩が飛ぶ
  quake(x0: number, x1: number, z: number, color: number) {
    const n = 8;
    for (let i = 0; i <= n; i++) {
      const x = x0 + (x1 - x0) * (i / n);
      setTimeout(() => {
        this.ring(x, z, 4, color, 0.5);
        this.dust(x, z, 8, 0xb8a890, 1.6);
        for (let k = 0; k < 6; k++) this.smoke.add({ x, y: 0.2, z: z + (Math.random() - 0.5), vx: (Math.random() - 0.5) * 4, vy: 6 + Math.random() * 6, vz: (Math.random() - 0.5) * 2, r: 0.45, g: 0.38, b: 0.32, a: 1, size: 0.35, max: 1.0, grav: 18, drag: 0.5 });
        // 地面から突き出る岩
        const m = new THREE.Mesh(new THREE.ConeGeometry(0.5 + Math.random() * 0.4, 2 + Math.random() * 1.5, 5), new THREE.MeshStandardMaterial({ color: 0x8a7a6a, roughness: 1, transparent: true }));
        m.position.set(x, -1.5, z + (Math.random() - 0.5));
        m.rotation.z = (Math.random() - 0.5) * 0.5;
        this.addTr(m, 0.9, (t, _dt, o) => { o.position.y = -1.5 + Math.sin(Math.min(1, t * 3) * Math.PI / 2) * 2.2 - Math.max(0, t - 0.6) * 6; });
      }, i * 45);
    }
    this.shake = Math.max(this.shake, 1.0);
  }
  // 氷の柱が並んで突き出す
  iceSpikes(x0: number, x1: number, z: number, color: number) {
    const n = 10;
    for (let i = 0; i <= n; i++) {
      const x = x0 + (x1 - x0) * (i / n);
      setTimeout(() => {
        const m = new THREE.Mesh(new THREE.ConeGeometry(0.35, 2.6 + Math.random() * 1.6, 6), new THREE.MeshStandardMaterial({ color: 0xdff6ff, emissive: color, emissiveIntensity: 0.6, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.9 }));
        m.position.set(x, -1, z + (Math.random() - 0.5) * 1.2);
        m.rotation.z = (Math.random() - 0.5) * 0.6;
        this.addTr(m, 1.1, (t, _dt, o) => {
          o.position.y = -1 + Math.min(1, t * 5) * 2;
          if (t > 0.75) { o.scale.setScalar(1 - (t - 0.75) * 4); }
        }, () => this.burst(x, 1, z, 0xffffff, 10, 3, 0.2, 0.5, 6));
        this.burst(x, 0.6, z, color, 10, 3, 0.25, 0.6);
      }, i * 40);
    }
    for (let i = 0; i < 120; i++) this.glow.add({ x: x0 + Math.random() * 4, y: 1 + Math.random() * 6, z: (Math.random() - 0.5) * 4, vx: (x1 - x0) * (0.8 + Math.random() * 0.5), vy: -1, vz: 0, r: 0.85, g: 0.95, b: 1, size: 0.18, max: 1, drag: 0.5 });
  }
  // 火柱
  firePillar(x: number, z: number, color = 0xff6a1a, h = 7) {
    col.set(color);
    for (let i = 0; i < 40; i++) this.glow.add({ x: x + (Math.random() - 0.5) * 1.2, y: Math.random() * 0.8, z: z + (Math.random() - 0.5) * 0.6, vx: (Math.random() - 0.5), vy: h * (0.8 + Math.random()), vz: 0, r: col.r, g: col.g * (0.5 + Math.random() * 0.5), b: col.b, size: 0.5 + Math.random() * 0.5, grow: 1.2, max: 0.6 + Math.random() * 0.3, drag: 2 });
    for (let i = 0; i < 8; i++) this.smoke.add({ x, y: h * 0.6, z: z - 0.4, vx: (Math.random() - 0.5) * 2, vy: 3, vz: 0, r: 0.25, g: 0.2, b: 0.2, a: 0.7, size: 1.2, grow: 2.5, max: 1.2, drag: 1.5 });
    this.ring(x, z, 3.5, color, 0.45);
    this.flash(x, 1.5, z, 4, color, 0.3);
  }
  // 闇の渦(紫黒の球が吸い込んでからはじける)
  darkVortex(x: number, y: number, z: number, color: number, size: number) {
    const g = new THREE.Group();
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), this.addMat(0x0a0012, 0.85, false));
    const rim = new THREE.Mesh(new THREE.SphereGeometry(1.25, 24, 16), this.addMat(color, 0.5));
    const disk = new THREE.Mesh(new THREE.RingGeometry(1.3, 2.6, 48), this.addMat(color, 0.6));
    disk.rotation.x = -1.2;
    g.add(ball, rim, disk);
    g.position.set(x, y, z);
    col.set(color);
    const c = { r: col.r, g: col.g, b: col.b };
    this.addTr(g, 1.0, (t, dt, o) => {
      const s = t < 0.7 ? size * 0.5 * Math.sin((t / 0.7) * Math.PI / 2) : size * 0.5 * (1 - (t - 0.7) / 0.3);
      o.scale.setScalar(Math.max(0.01, s));
      disk.rotation.z += dt * 8;
      if (t < 0.7) for (let i = 0; i < 6; i++) {
        const a = Math.random() * Math.PI * 2, r = size * 1.2;
        this.glow.add({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * 0.6, z, vx: -Math.cos(a) * r * 2.5, vy: -Math.sin(a) * r * 1.5, vz: 0, ...c, size: 0.3, max: 0.4 });
      }
    }, () => { this.nova(x, y, z, color, size * 0.8); });
  }
  // 大津波(水の壁が前へ進む)
  tsunami(x: number, z: number, dir: number, len: number, color: number) {
    const tex = waveTex();
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 6, 1, 1), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.5), transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    m.position.y = 3;
    const m2 = m.clone(); m2.position.z = -1.2; m2.scale.set(1.1, 0.85, 1);
    const m3 = m.clone(); m3.position.z = 1.6; m3.scale.set(0.9, 0.7, 1);
    g.add(m, m2, m3);
    g.position.set(x, 0, z);
    if (dir > 0) g.rotation.y = Math.PI;
    this.addTr(g, 1.4, (t, _dt, o) => {
      o.position.x = x + dir * len * t;
      const h = Math.min(1, t * 4) * (1 - Math.max(0, t - 0.8) * 5);
      o.scale.set(1, Math.max(0.01, h), 1);
      for (let i = 0; i < 5; i++) this.glow.add({ x: o.position.x + dir * 1.5, y: Math.random() * 6 * h, z: z + (Math.random() - 0.5) * 3, vx: dir * 5, vy: 3 + Math.random() * 3, vz: (Math.random() - 0.5) * 2, r: 0.7, g: 0.9, b: 1, size: 0.3, max: 0.5, grav: 9 });
    });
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
    w = 0;
    for (const r of this.trs) {
      r.life += dt;
      const t = Math.min(1, r.life / r.max);
      r.step(t, dt, r.obj);
      if (r.life >= r.max) { this.group.remove(r.obj); disposeObj(r.obj); r.done?.(); continue; }
      this.trs[w++] = r;
    }
    this.trs.length = w;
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
    for (const r of this.trs) { this.group.remove(r.obj); disposeObj(r.obj); }
    this.trs.length = 0;
    this.shake = 0;
  }
}

function disposeObj(o: THREE.Object3D) {
  o.traverse((m) => { const mm = m as THREE.Mesh; if (mm.isMesh) { mm.geometry.dispose(); (mm.material as THREE.Material).dispose(); } });
}
let waveT: THREE.Texture | null = null;
function waveTex() {
  // 波の絵(下が濃く、上が白く泡立つ)
  if (!waveT) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 128;
    const g = c.getContext('2d')!;
    const gr = g.createLinearGradient(0, 128, 0, 0);
    gr.addColorStop(0, 'rgba(40,120,220,0.9)'); gr.addColorStop(0.7, 'rgba(120,200,255,0.85)'); gr.addColorStop(0.9, 'rgba(255,255,255,0.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 128);
    waveT = new THREE.CanvasTexture(c); waveT.colorSpace = THREE.SRGBColorSpace;
  }
  return waveT;
}

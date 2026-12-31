import * as THREE from 'three';

type Drop = { p: THREE.Vector3; v: THREE.Vector3; s: number; t: number; /** 地面につくと、しみになる大きさ(0 なら残らない) */ mark: number; tooth: boolean; still: boolean };
type Mark = { x: number; y: number; z: number; r: number; s: number; /** ひろがる速さ */ k: number; t: number };
const DROPS = 260, MARKS = 140, RED = new THREE.Color('#b30d16'), WHITE = new THREE.Color('#fff6dc');
/** なぐったときの血しぶき(と、とれた歯)と、地面のしみ */
export class Blood {
  readonly group = new THREE.Group(); drops: Drop[] = []; marks: Mark[] = []; private n = 0; private fly: THREE.InstancedMesh; private flat: THREE.InstancedMesh; private o = new THREE.Object3D(); private to = new THREE.Vector3(); private up = new THREE.Vector3(0, 0, 1);
  constructor(map: THREE.Texture) {
    this.fly = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ emissive: '#2a0002' }), DROPS);
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.5); // 絵の左半分が、地面のしみ
    this.flat = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ map, color: '#8f0a12', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), MARKS);
    for (const m of [this.fly, this.flat]) { m.count = 0; m.frustumCulled = false; this.group.add(m); } this.fly.castShadow = true; this.flat.receiveShadow = true; this.flat.renderOrder = 1; this.fly.setColorAt(0, RED);
  }
  /** (dx, dz) へしぶきが飛ぶ。pow: いきおい */
  spray(x: number, y: number, z: number, dx: number, dz: number, n: number, pow: number, teeth = 0) {
    for (let i = 0; i < n + teeth && this.drops.length < DROPS; i++) {
      const tooth = i >= n, a = (Math.random() - 0.5) * (i % 3 ? 1.1 : 3), c = Math.cos(a), s = Math.sin(a), v = pow * (0.25 + Math.random() ** 1.6 * 0.95); this.drops.push({ p: new THREE.Vector3(x + dx * 0.08, y + (Math.random() - 0.5) * 0.1, z + dz * 0.08), v: new THREE.Vector3((dx * c - dz * s) * v, 0.5 + Math.random() * 2.3 * Math.sqrt(pow / 3), (dz * c + dx * s) * v), s: tooth ? 0.026 : 0.008 + Math.random() ** 3 * 0.024, t: 0, mark: tooth || Math.random() < 0.35 ? 0 : 0.1 + Math.random() * 0.26, tooth, still: false });
    }
  }
  /** ぽたっと1つぶ落ちる */
  drip(x: number, y: number, z: number) { if (this.drops.length < DROPS) this.drops.push({ p: new THREE.Vector3(x, y, z), v: new THREE.Vector3((Math.random() - 0.5) * 0.3, 0, (Math.random() - 0.5) * 0.3), s: 0.017, t: 0, mark: 0.12 + Math.random() * 0.1, tooth: false, still: false }); }
  /** 地面のしみ。k が小さいほど、ゆっくりひろがる */
  mark(x: number, y: number, z: number, s: number, k = 30) { const m = { x, y: y + 0.012 + (this.n % 12) * 0.0012, z, r: Math.random() * 6.28, s, k, t: 0 }; if (this.marks.length < MARKS) this.marks.push(m); else this.marks[this.n % MARKS] = m; this.n++; }
  /** 朝には、きれいになっている */
  clear() { this.drops = []; this.marks = []; this.fly.count = this.flat.count = 0; }
  update(dt: number, ground: (x: number, z: number) => number) {
    if (!this.drops.length && !this.marks.length) return; const o = this.o;
    this.drops = this.drops.filter((q) => {
      q.t += dt; if (q.still) return q.t < 25; q.v.y -= 11 * dt; q.p.addScaledVector(q.v, dt); const g = ground(q.p.x, q.p.z); if (q.p.y > g + 0.01) return q.t < 4;
      if (q.tooth) { q.p.y = g + 0.02; if (q.v.y < -1) { q.v.y *= -0.4; q.v.x *= 0.5; q.v.z *= 0.5; } else q.still = true; return true; } if (q.mark) this.mark(q.p.x, g, q.p.z, q.mark); return false;
    });
    this.drops.forEach((q, i) => { const v = q.v.length(), long = q.tooth ? 1.3 : 1 + Math.min(2.8, v * 0.6); o.position.copy(q.p); o.quaternion.setFromUnitVectors(this.up, q.still || v < 0.01 ? this.to.set(0.6, 0, 0.8) : this.to.copy(q.v).divideScalar(v)); o.scale.set(q.s, q.s, q.s * long); o.updateMatrix(); this.fly.setMatrixAt(i, o.matrix); this.fly.setColorAt(i, q.tooth ? WHITE : RED); });
    this.fly.count = this.drops.length; this.fly.instanceMatrix.needsUpdate = this.fly.instanceColor!.needsUpdate = true;
    this.marks.forEach((q, i) => { q.t += dt; const s = q.s * (1 - Math.exp(-q.k * q.t)); o.position.set(q.x, q.y, q.z); o.rotation.set(0, q.r, 0); o.scale.set(Math.max(0.001, s), 1, Math.max(0.001, s)); o.updateMatrix(); this.flat.setMatrixAt(i, o.matrix); }); this.flat.count = this.marks.length; this.flat.instanceMatrix.needsUpdate = true;
  }
}
/** 顔と服の傷。x: 鼻血 / y: 右ほほ / z: 左ほほ / w: 服としぶき */
export type Wound = { value: THREE.Vector4 };
/** 体の正面から、血の絵を当てる。体がどう動いても、顔からずれない */
export function wounded(m: THREE.MeshLambertMaterial, map: THREE.Texture, wound: Wound) {
  const k = m.clone(); k.onBeforeCompile = (s) => {
    s.uniforms.uWound = wound; s.uniforms.uBlood = { value: map };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBody;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBody = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vBody; uniform vec4 uWound; uniform sampler2D uBlood;
      float stain(vec2 c, vec2 size, float half0, float amount) { vec2 u = (vBody.xy - c) / size + 0.5; if (amount <= 0.0 || u.x < 0.01 || u.x > 0.99 || u.y < 0.01 || u.y > 0.99) return 0.0; return texture2D(uBlood, vec2(half0 + u.x * 0.5, u.y)).a; }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      { float front = smoothstep(0.02, 0.12, vBody.z), b = 0.0; vec4 w = uWound;
        // なぐられた目のまわりは、紫にはれる
        float eye = max(smoothstep(0.17, 0.07, distance(vBody.xy, vec2(-0.13, 1.88))) * smoothstep(0.3, 1.0, w.y), smoothstep(0.17, 0.07, distance(vBody.xy, vec2(0.13, 1.88))) * smoothstep(0.3, 1.0, w.z)) * front; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.5, 0.26, 0.55), eye * 0.85);
        // 鼻血は、下へのびていく
        b = max(b, stain(vec2(0.0, 1.60), vec2(0.46, 0.60), 0.5, w.x) * smoothstep(1.82 - w.x * 0.62, 1.87 - w.x * 0.62, vBody.y));
        b = max(b, stain(vec2(-0.21, 1.70), vec2(0.34) * (0.5 + 0.5 * w.y), 0.0, w.y)); b = max(b, stain(vec2(0.22, 1.72), vec2(-0.32, 0.32) * (0.5 + 0.5 * w.z), 0.0, w.z));
        b = max(b, stain(vec2(0.06, 1.12), vec2(0.72, -0.72) * (0.4 + 0.6 * w.w), 0.0, w.w)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.006, 0.014), b * front * 0.95); }`);
  }; k.customProgramCacheKey = () => 'wounded'; return k;
}

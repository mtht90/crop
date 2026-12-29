import * as THREE from 'three';
import type { Assets } from './assets';
import { FRONT, MACHINE, PIT, SPACING } from './data';
import { Geo, U, leafMaterial } from './foliage';
import { Light, Sky } from './sky';

const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };
const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const CENTER = { x: 0, z: -18 }, ROAM = 40;
export const STALL = new THREE.Vector3(6.6, 0, 0.9);
/** 小屋の場所と向き、戸口の前 */
export const HUT = { x: -10.6, z: 2.4, ry: 0.55 }, DOOR = new THREE.Vector3(-9.0, 0, 5.4), LAMP = new THREE.Vector3(-7.1, 0, 7.4);
/** ぶつかる物 [x, z, 半径] */
export const SOLID: [number, number, number][] = [[7.5, 0.9, 1.75], [MACHINE.x, MACHINE.z, 1.05], [MACHINE.x + 1.3, MACHINE.z, 0.85], [MACHINE.x + 2.2, MACHINE.z, 0.95], [HUT.x, HUT.z, 2.35], [8.3, 4.0, 1.3], [-3.4, 7.8, 1.1], [6.4, 3.3, 0.6], [-14.9, 3.6, 1.5], [LAMP.x, LAMP.z, 0.32]];
export function height(x: number, z: number) {
  const r = Math.hypot(x - CENTER.x, z - CENTER.z);
  return ss(27, 62, r) * (noise(x * 0.045 + 9, z * 0.045) * 7.5 + noise(x * 0.12, z * 0.12) * 1.2) - ss(74, 135, r) * 34 + ss(24, 32, r) * 0.25 * noise(x * 0.3, z * 0.3);
}
const rnd = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();

export class World {
  scene = new THREE.Scene(); private light = new Light(); private sky: Sky; private lamps: THREE.PointLight[] = []; private lampMat!: THREE.MeshLambertMaterial; private fence: THREE.InstancedMesh; private target = { hw: 0, d: 0 };
  private a: Assets; private hole = { value: new THREE.Vector4(PIT.x, PIT.z, PIT.hx, PIT.hz) };
  constructor(a: Assets) {
    this.a = a;
    const s = this.scene; s.fog = new THREE.Fog('#a9dcf5', 55, 230); this.sky = new Sky(a.tex.sky, a.tex.stars); s.add(this.sky.mesh);
    const sun = this.light.sun; sun.castShadow = true; const c = sun.shadow; c.mapSize.set(2048, 2048); c.camera.left = c.camera.bottom = -24; c.camera.right = c.camera.top = 24; c.camera.near = 1; c.camera.far = 120; c.bias = -0.0006; c.normalBias = 0.05; c.intensity = 0.82;
    s.add(sun, sun.target, this.light.hemi);
    // 日が暮れるとともる明かり(小屋の前と売り場)
    for (const [x, y, z] of [[LAMP.x - 0.6, 1.9, LAMP.z - 0.6], [STALL.x + 0.2, 2.5, STALL.z]]) { const p = new THREE.PointLight('#ffb765', 0, 15, 1.5); p.position.set(x, y, z); this.lamps.push(p); s.add(p); }
    this.ground(); this.trees(); this.grass(); this.props();
    this.fence = new THREE.InstancedMesh(a.geo('fence'), a.part('fence')[0].material, 400); this.fence.castShadow = this.fence.receiveShadow = true; this.fence.frustumCulled = false; s.add(this.fence);
  }
  private ground() {
    const g = new THREE.PlaneGeometry(320, 320, 200, 200).rotateX(-Math.PI / 2); g.translate(CENTER.x, 0, CENTER.z); const P = g.attributes.position; for (let i = 0; i < P.count; i++) P.setY(i, height(P.getX(i), P.getZ(i))); g.computeVertexNormals();
    const m = new THREE.MeshLambertMaterial({ color: '#fff' });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uField: U.field, tG: { value: this.a.tex.grass }, tS: { value: this.a.tex.soil }, uStall: { value: STALL }, uDoor: { value: DOOR }, uPit: this.hole });
      sh.vertexShader = 'varying vec3 vW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vW = position;');
      sh.fragmentShader = `varying vec3 vW; uniform vec2 uField; uniform sampler2D tG, tS; uniform vec3 uStall, uDoor; uniform vec4 uPit;
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
      ` + sh.fragmentShader.replace('#include <map_fragment>', `
        vec2 w = vW.xz; float gl = texture2D(tG, w * 0.16).r * 0.6 + texture2D(tG, w * 0.043 + 0.3).r * 0.4; float big = ns(w * 0.07) * 0.6 + ns(w * 0.23) * 0.4;
        vec3 grass = mix(vec3(0.13, 0.36, 0.035), vec3(0.42, 0.66, 0.075), clamp(gl * 0.75 + big * 0.55 - 0.15, 0.0, 1.0));
        float sl = texture2D(tS, w * 0.21).r * 0.65 + texture2D(tS, w * 0.67).r * 0.35;
        vec3 soil = mix(vec3(0.17, 0.068, 0.026), vec3(0.42, 0.205, 0.088), clamp(sl * 1.25 + big * 0.35 - 0.2, 0.0, 1.0));
        vec3 path = mix(vec3(0.36, 0.215, 0.1), vec3(0.62, 0.43, 0.22), clamp(sl * 1.1 + big * 0.4 - 0.15, 0.0, 1.0));
        float e = (ns(w * 1.7) - 0.5) * 0.5 + (ns(w * 5.0) - 0.5) * 0.22;
        vec2 q = abs(vec2(w.x, w.y + 2.0 + uField.y * 0.5)) - vec2(uField.x, uField.y * 0.5); float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) + e;
        float ps = min(length((w - uStall.xz) * vec2(0.8, 1.0)) - 2.6, max(abs(w.y - 0.1 - sin(w.x * 0.5) * 0.35) - 0.95, abs(w.x) - 11.0)); vec2 pa = w - vec2(-3.5, 0.6), ba = uDoor.xz - vec2(-3.5, 0.6); ps = min(ps, min(length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)) - 0.85, length(w - uDoor.xz) - 1.7)) + e * 1.3;
        vec2 qb = abs(w - vec2(3.4, 0.5)) - vec2(3.3, 1.7); ps = min(ps, length(max(qb, 0.0)) + min(max(qb.x, qb.y), 0.0) + e * 0.9);
        vec2 qp = abs(w - uPit.xy) - uPit.zw; float pd = max(qp.x, qp.y); if (pd < 0.0) discard;
        diffuseColor.rgb = mix(grass, path, smoothstep(0.22, -0.12, ps)); diffuseColor.rgb = mix(diffuseColor.rgb, soil, smoothstep(0.3, 0.08, d)); float hz = step(0.5, fract((w.x + w.y) * 2.6)); vec3 tape = mix(vec3(0.012, 0.02, 0.045), vec3(0.95, 0.36, 0.015), hz) * (0.8 + 0.3 * sl); diffuseColor.rgb = mix(diffuseColor.rgb * (0.6 + 0.4 * smoothstep(0.2, 0.36, pd)), tape, 1.0 - smoothstep(0.17, 0.185, pd));`);
    };
    const o = new THREE.Mesh(g, m); o.receiveShadow = true; this.scene.add(o);
  }
  private trees() {
    const bush = this.a.geo('bush'), bt = (this.a.part('bush')[0].material as THREE.MeshLambertMaterial).map!, leaf = leafMaterial(bt, { wind: 0.05, glow: 0.3, cut: 0.4 });
    const variants = [0, 1].map((v) => {
      const g = new Geo(), n = 13, top = 5.7, col = new THREE.Vector3(0, top, 0);
      for (let i = 0; i < n; i++) {
        const az = i * 2.399 + v, up = i < 3, r = up ? i * 0.45 : 1.25 + rnd() * 0.7, y = up ? top + 1.55 - i * 0.3 : top - 1.0 + rnd() * 1.7, sc = up ? 1.6 : 1.2 + rnd() * 0.45, b = 1.0 + (y - top + 1) * 0.13;
        const p0 = g.p.length / 3; g.mesh(bush, new THREE.Matrix4().compose(new THREE.Vector3(Math.sin(az) * r, y - 0.55 * sc, Math.cos(az) * r), new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.5, rnd() * 6, (rnd() - 0.5) * 0.5)), new THREE.Vector3(sc, sc * 1.2, sc)), [b * 1.2, b * 1.14, b * 0.72], 0.6);
        for (let k = p0; k < g.p.length / 3; k++) { const q = new THREE.Vector3(g.p[k * 3], g.p[k * 3 + 1], g.p[k * 3 + 2]).sub(col).normalize(); q.y += 0.35; q.normalize(); const w = 0.6; for (let j = 0; j < 3; j++) g.n[k * 3 + j] = g.n[k * 3 + j] * (1 - w) + q.getComponent(j) * w; }
      }
      return g.build();
    });
    const bark = (this.a.part('trunk1')[0].material as THREE.MeshLambertMaterial).clone(); bark.color.setRGB(3.6, 2.5, 1.7);
    const o = new THREE.Object3D(), spots: [number, number, number][] = [];
    const tryAdd = (x: number, z: number, s: number, gap: number) => { if (spots.every((p) => Math.hypot(p[0] - x, p[1] - z) > gap)) spots.push([x, z, s]); };
    tryAdd(-16.5, 7.5, 1.15, 3); tryAdd(13.5, 2.5, 1.3, 3); tryAdd(-9, 13.5, 1.1, 3);
    for (let i = 0; i < 900 && spots.length < 74; i++) { const an = rnd() * 6.283, r = 33 + Math.sqrt(rnd()) * 43; tryAdd(CENTER.x + Math.cos(an) * r, CENTER.z + Math.sin(an) * r, 0.95 + rnd() * 0.85, 5.6); }
    // 影は畑の近くの木だけが落とす(遠くの木まで描くと重い)
    [0, 1, 2, 3].forEach((k) => {
      const v = k % 2, close = k < 2, l = spots.filter((p, i) => i % 2 === v && (Math.hypot(p[0], p[1]) < 20) === close); if (!l.length) return;
      const T = new THREE.InstancedMesh(this.a.geo(v ? 'trunk2' : 'trunk1'), bark, l.length), L = new THREE.InstancedMesh(variants[v], leaf.m, l.length); L.customDepthMaterial = leaf.depth;
      l.forEach(([x, z, s], i) => { o.position.set(x, height(x, z) - 0.15, z); o.rotation.set(0, rnd() * 6.28, 0); o.scale.set(s, s * (0.9 + rnd() * 0.25), s); o.updateMatrix(); T.setMatrixAt(i, o.matrix); L.setMatrixAt(i, o.matrix); L.setColorAt(i, new THREE.Color().setHSL(0, 0, 1).setRGB(0.9 + rnd() * 0.45, 0.95 + rnd() * 0.2, 0.75 + rnd() * 0.35)); });
      for (const m of [T, L]) { m.castShadow = close; m.receiveShadow = true; m.frustumCulled = false; this.scene.add(m); }
    });
    // 茂み
    const B = new THREE.InstancedMesh(new Geo().mesh(bush, new THREE.Matrix4(), [1.05, 1.02, 0.8], 0.5).build(), leaf.m, 70); B.customDepthMaterial = leaf.depth;
    for (let i = 0; i < 70; i++) { const an = rnd() * 6.283, r = i < 14 ? 29 + rnd() * 3 : 31 + rnd() * 34, x = CENTER.x + Math.cos(an) * r, z = CENTER.z + Math.sin(an) * r, s = 0.55 + rnd() * 0.8; o.position.set(x, height(x, z) - 0.12, z); o.rotation.set(0, rnd() * 6, 0); o.scale.set(s, s * 0.95, s); o.updateMatrix(); B.setMatrixAt(i, o.matrix); }
    B.receiveShadow = true; B.frustumCulled = false; this.scene.add(B);
  }
  private grass() {
    const mk = (l: { rect: [number, number, number, number]; h: number; w: number }[], c0: number[], c1: number[]) => { const g = new Geo(); l.forEach((q, i) => { for (const f of [0, Math.PI]) g.strip({ rect: q.rect, axis: 'v', az: i * 2.1 + f, len: q.h, w: q.w, t0: 0.06, t1: 0.5, seg: 2, r: 0.03, c0, c1 }); }); return g.build(); };
    const { m, depth } = leafMaterial(this.a.tex.tufts, { hideInField: true, wind: 0.2, glow: 0.24, cut: 0.35 }); void depth;
    const sets: [THREE.BufferGeometry, number, number, number][] = [
      [mk([{ rect: [0.67, 0.88, 0.345, 0.63], h: 0.42, w: 0.62 }, { rect: [0.465, 0.64, 0.335, 0.635], h: 0.36, w: 0.62 }], [0.62, 0.85, 0.35], [1.15, 1.3, 0.75]), 9000, 0.75, 0],
      [mk([{ rect: [0.255, 0.365, 0.005, 0.295], h: 0.24, w: 0.56 }, { rect: [0.67, 0.76, 0.005, 0.295], h: 0.22, w: 0.56 }], [0.62, 0.86, 0.35], [1.1, 1.28, 0.75]), 13000, 0.85, 0],
      [mk([{ rect: [0.465, 0.63, 0.005, 0.33], h: 0.8, w: 0.6 }, { rect: [0.67, 0.86, 0.67, 0.985], h: 0.62, w: 0.55 }], [0.75, 0.95, 0.45], [1.25, 1.2, 0.85]), 520, 1, 0.68],
    ];
    const o = new THREE.Object3D(), clear = (x: number, z: number) => Math.hypot((x - STALL.x) * 0.8, z - STALL.z) < 2.9 || (Math.abs(z - 0.1 - Math.sin(x * 0.5) * 0.35) < 1.15 && Math.abs(x) < 11.4) || (Math.abs(x - 3.4) < 3.6 && Math.abs(z - 0.5) < 2.0) || Math.hypot(x - DOOR.x, z - DOOR.z) < 2 || Math.hypot(x - HUT.x, z - HUT.z) < 2.3 || (x > DOOR.x && x < -3 && Math.abs(z - (0.6 + ((x + 3.5) / (DOOR.x + 3.5)) * (DOOR.z - 0.6))) < 1.4);
    for (const [g, n, sc, patch] of sets) {
      const im = new THREE.InstancedMesh(g, m, n); let k = 0;
      for (let t = 0; k < n && t < n * 12; t++) {
        const an = rnd() * 6.283, r = Math.pow(rnd(), 0.62) * 50, x = (t % 3 ? CENTER.x : 0) + Math.cos(an) * r * (t % 3 ? 1 : 0.42), z = (t % 3 ? CENTER.z : 2) + Math.sin(an) * r * (t % 3 ? 1 : 0.42);
        if (clear(x, z) || (patch && noise(x * 0.25 + 40, z * 0.25) < patch)) continue;
        o.position.set(x, height(x, z) - 0.02, z); o.rotation.set(0, rnd() * 6.28, 0); o.scale.setScalar(sc * (0.7 + rnd() * 0.7)); o.updateMatrix(); im.setMatrixAt(k++, o.matrix);
      }
      im.count = k; im.receiveShadow = true; im.frustumCulled = false; this.scene.add(im);
    }
    for (const [name, n, s] of [['flowers', 170, 0.85], ['dandelion', 150, 0.95]] as const) for (const p of this.a.part(name)) {
      const src = p.material as THREE.MeshLambertMaterial, f = src.map ? leafMaterial(src.map, { hideInField: true, wind: 0.05, glow: 0.35 }).m : leafMaterial(this.white(), { hideInField: true, wind: 0.05, glow: 0.5 }).m;
      const gg = new Geo().mesh(p.geometry, new THREE.Matrix4(), src.map ? [1.5, 1.6, 1.2] : [1, 1, 0.95], 0.2).build(), im = new THREE.InstancedMesh(gg, f, n); let s0 = name === 'flowers' ? 11 : 97; const r2 = () => { s0 = (s0 * 16807) % 2147483647; return s0 / 2147483647; };
      let k = 0; for (let t = 0; k < n && t < 9000; t++) { const cx0 = (r2() - 0.5) * 62, cz0 = r2() * 56 - 44, x = cx0, z = cz0; const sc = s * (0.8 + r2() * 0.6), ro = r2() * 6; if (clear(x, z) || noise(x * 0.3 + (name === 'flowers' ? 7 : 70), z * 0.3) < 0.62) continue; o.position.set(x, height(x, z), z); o.rotation.set(0, ro, 0); o.scale.setScalar(sc); o.updateMatrix(); im.setMatrixAt(k++, o.matrix); }
      im.count = k; im.receiveShadow = true; im.frustumCulled = false; this.scene.add(im);
    }
  }
  private white() { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; }
  private put(n: string, x: number, z: number, ry = 0, s = 1, dy = 0) { const o = this.a.make(n); o.position.set(x, height(x, z) + dy, z); o.rotation.y = ry; o.scale.setScalar(s); this.scene.add(o); return o; }
  private props() {
    this.put('stall', 7.5, 0.9, -Math.PI / 2, 1.15); this.put('crates', 8.3, 4.0, 2.0, 0.75); this.put('barrel', 6.4, 3.3, 0.4, 0.75);
    const sg = this.put('sign', 5.3, 3.2, -1.25, 0.95), cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const c = cv.getContext('2d')!; c.font = '150px Dela, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#3a2008'; c.fillText('売り場', 256, 134);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const d = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 0.51), new THREE.MeshLambertMaterial({ map: t, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 })); d.position.set(0, 1.14, 0.105); sg.add(d);
    this.put('hut', HUT.x, HUT.z, HUT.ry, 1.3); this.put('handcart', -3.4, 7.8, 0.7, 0.95); this.put('haycube', -14.2, 3.8, 0.3); this.put('haycube', -15.6, 3.3, 1.0); this.put('haycube', -14.9, 3.5, 0.5, 0.95, 0.88);
    const lamp = this.put('lantern', LAMP.x, LAMP.z, 1.05, 1.05); lamp.traverse((o) => { if (o instanceof THREE.Mesh) { this.lampMat = (o.material as THREE.MeshLambertMaterial).clone(); o.material = this.lampMat; } });
    // 近くの岩と、遠くの大岩
    for (let i = 0; i < 26; i++) { const an = rnd() * 6.283, r = 30 + rnd() * 30, x = CENTER.x + Math.cos(an) * r, z = CENTER.z + Math.sin(an) * r; this.put('rock' + [0, 1, 2, 5, 6][i % 5], x, z, rnd() * 6, 0.6 + rnd() * 1.5, -0.2); }
    for (const [an, r, s, k] of [[-1.15, 88, 30, 3], [-0.85, 96, 22, 0], [-2.35, 90, 26, 3], [-2.62, 98, 34, 1], [0.35, 92, 24, 1], [2.7, 94, 28, 3], [-1.62, 118, 26, 0]]) { const x = CENTER.x + Math.cos(an) * r, z = CENTER.z + Math.sin(an) * r, o = this.put('rock' + k, x, z, an * 7, s); o.position.y = height(x, z) - s * 0.12; o.scale.set(s, s * 0.95, s); o.traverse((m) => { m.castShadow = false; }); }
  }
  /** 穴の大きさ。地面をその形に抜く */
  setPit(k: number) { this.hole.value.set(PIT.x, PIT.z, PIT.hx * k - 0.03, PIT.hz * k - 0.03); }
  /** 畑の大きさ。柵も動かす */
  setField(n: number, now = false) { const hw = (n * SPACING) / 2 + 0.25, d = n * SPACING + 0.55; this.target = { hw, d }; if (now) U.field.value.set(hw, d); this.layFence(); }
  private layFence() {
    const { x: hw, y: d } = U.field.value, o = new THREE.Object3D(), m = 0.85, L = 2; let k = 0;
    const run = (x0: number, z0: number, x1: number, z1: number) => { const l = Math.hypot(x1 - x0, z1 - z0), c = Math.max(1, Math.round(l / L)), a = Math.atan2(-(z1 - z0), x1 - x0); for (let i = 0; i < c && k < 400; i++) { const t = (i + 0.5) / c, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; o.position.set(x, height(x, z) - 0.06, z); o.rotation.set(0, a, 0); o.scale.set((l / c / L) * 1.02, 0.82, 0.8); o.updateMatrix(); this.fence.setMatrixAt(k++, o.matrix); } };
    const zf = FRONT + 0.4 + m - 0.55, zb = -2 - d - m; run(-hw - m, zf, -hw - m, zb); run(-hw - m, zb, hw + m, zb); run(hw + m, zb, hw + m, zf);
    this.fence.count = k; this.fence.instanceMatrix.needsUpdate = true;
  }
  /** s: 空の段階(sky.ts の stage) */
  update(dt: number, p: THREE.Vector3, s: number) {
    this.sky.set(s); this.light.set(s, this.scene.fog as THREE.Fog); const on = Math.max(0, Math.min(1, (s - 1.1) / 0.6)); this.lamps[0].intensity = on * 20; this.lamps[1].intensity = on * 26; this.lampMat.emissiveIntensity = 0.15 + on * 2.2;
    const f = U.field.value; if (Math.abs(f.x - this.target.hw) + Math.abs(f.y - this.target.d) > 0.002) { const k = 1 - Math.exp(-dt * 5); f.x += (this.target.hw - f.x) * k; f.y += (this.target.d - f.y) * k; this.layFence(); }
    // 影は歩く場所の近くだけ、にじまないよう刻みで動かす
    const sx = Math.round(p.x / 2) * 2, sz = Math.round((p.z - 6) / 2) * 2; const { sun, at } = this.light; sun.target.position.set(sx, 0, sz); sun.position.set(sx + at.x, at.y, sz + at.z); U.you.value.copy(p);
  }
}

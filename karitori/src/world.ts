import * as THREE from 'three';
import type { Assets } from './assets';
import { FRONT, LAND, MAXN, PIT, SPACING, WELL, edge, landFor } from './data';
import { cropCrate, hash } from './crate';
import type { CropView } from './crops';
import { Geo, U, leafMaterial, thin } from './foliage';
import { Smoke } from './extras';
import { Light, Sky, lamp, night } from './sky';

const noise = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };
const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 歩ける範囲を、平らな所からどれだけはみ出してよいか */
export const CENTER = { x: 0, get z() { return LAND.z; } }, ROAM = 4;
/** 小屋の場所と向き、戸口の前 */
export const HUT = { x: -10.6, z: 2.4, ry: 0.55 }, DOOR = new THREE.Vector3(-9.0, 0, 5.4), LAMP = new THREE.Vector3(-7.1, 0, 7.4);
/** 店の場所と向き、台の前に立つ所 */
export const SHOP = { x: -11.4, z: 10.9, ry: 1.12 }, STAND = new THREE.Vector3(SHOP.x + Math.sin(SHOP.ry) * 1.75, 0, SHOP.z + Math.cos(SHOP.ry) * 1.75);
/** ぶつかる物 [x, z, 半径] */
/** かざり。小屋と店の裏手と、穴のうしろに置く。畑と穴のあいだは、コンベアのために空けておく */
const CRATES = { x: PIT.x + 3.6, z: PIT.z + 4.6 }, LAMP2 = { x: PIT.x + 1.9, z: PIT.z + 2.7 }, CART = { x: -13.6, z: 16.6 }, HAY = { x: -24.6, z: 0.5 };
/** 温室のまんなか。入り口は、店のほう(+x)を向いている。いちばん大きくなった小屋(z 12.8 まで)に当たらない所 */
export const LAB = { x: -19.4, z: 19.2 };
/** 品評会の台 */
export const FAIR = { x: -8.7, z: 15.2, w: 4.6, d: 0.86 };
/** 温室の中か、すぐ外か */
export const inLab = (x: number, z: number, pad = 0) => { const a = Math.abs(x - LAB.x), b = Math.abs(z - LAB.z); return (a < 3.4 + pad && b < 5.9 + pad && a + b < 7.6 + pad * 1.4) || (x > LAB.x && x < LAB.x + 5 + pad && z > LAB.z - 0.2 - pad && z < LAB.z + 2.2 + pad); };
const LABWALL: [number, number, number][] = (() => { const l: [number, number, number][] = [], P = [[2.75, 2.62], [2.75, 3.72], [1.35, 5.12], [-1.35, 5.12], [-2.75, 3.72], [-2.75, -3.72], [-1.35, -5.12], [1.35, -5.12], [2.75, -3.72], [2.75, -0.62]]; P.slice(1).forEach(([x, z], i) => { const [a, b] = P[i], n = Math.ceil(Math.hypot(x - a, z - b) / 0.5); for (let k = i ? 1 : 0; k <= n; k++) l.push([LAB.x + a + ((x - a) * k) / n, LAB.z + b + ((z - b) * k) / n, 0.7]); }); for (const z of [0.12, 1.88]) for (const x of [3.45, 3.95]) l.push([LAB.x + x, LAB.z + z, 0.36]); /* 花だん、机、黒板 */ l.push([LAB.x, LAB.z - 2.04, 1.66], ...[-0.25, 0.35, 0.95].map((x): [number, number, number] => [LAB.x + x, LAB.z + 3.85, 0.72]), [LAB.x - 1.42, LAB.z + 3.6, 0.72]); return l; })();
export const SOLID: [number, number, number][] = [[HUT.x, HUT.z, 2.35], [CRATES.x, CRATES.z, 1.25], [CRATES.x - 1.6, CRATES.z + 0.7, 0.6], [CART.x, CART.z, 1.1], [HAY.x, HAY.z, 1.5], [LAMP.x, LAMP.z, 0.32], [WELL.x, WELL.z, 1.0], ...[-1.25, 0, 1.25].map((k): [number, number, number] => [SHOP.x + Math.cos(SHOP.ry) * k, SHOP.z - Math.sin(SHOP.ry) * k, 0.95]), [LAMP2.x, LAMP2.z, 0.32]];
export function height(x: number, z: number) {
  const e = edge(x, z), p = ss(4, 12, Math.hypot(x - PIT.x, z - PIT.z));
  return p * ss(1, 32, e) * (noise(x * 0.045 + 9, z * 0.045) * 7.5 + noise(x * 0.12, z * 0.12) * 1.2) - ss(42, 104, e) * 34 + p * ss(0, 7, e) * 0.25 * noise(x * 0.3, z * 0.3);
}
const rnd = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();

/** 小屋がふえていく順。[部品, x, z, 向き, 大きさ] は、いちばん初めの棟から見た場所 */
const WINGS: { parts: [string, number, number, number, number][]; solid: [number, number, number][]; smoke: [number, number, number][]; /** 次の棟が建つと、なくなる */ gone?: boolean }[] = [
  { parts: [['hutTower', -3.3, 0.5, 0.5, 0.78]], solid: [[-3.3, 0.5, 1.9]], smoke: [[-3.0, 0.1, 4.7]], gone: true },
  { parts: [['hutMain', 0, 0, 0, 1]], solid: [[-5.3, -0.2, 3.3], [-5.0, 2.2, 1.9], [-2.3, -0.2, 1.1]], smoke: [[-5.45, -0.55, 7.7]] },
  { parts: [['hutTent', 0, 0, 0, 1], ['hutTower', -4.9, -3.3, 0, 1.25]], solid: [[-8.6, 0, 1.6], [-4.9, -3.3, 2.35]], smoke: [[-4.58, -4.07, 7.4]] },
  { parts: [['hutTower', -9.4, -1.2, 0.3, 2.0]], solid: [[-9.4, -1.2, 4.2]], smoke: [[-8.9, -2.4, 11.9]] },
];
export class World {
  /** 草の生えていない所か(小道や、建物のまわり) */ bare: (x: number, z: number) => boolean = () => false;
  scene = new THREE.Scene(); private light = new Light(); private sky: Sky; private lamps: THREE.PointLight[] = []; private lampMat!: THREE.MeshLambertMaterial; private fence: THREE.InstancedMesh; target = { hw: 0, d: 0 };
  /** 畑が広がると切りひらかれる物。木は [x, z, 幹の太さ] */
  private wild: { x: number; z: number; pad: number; r: number; set: (on: boolean) => void; on: boolean }[] = [];
  private a: Assets; private hole = { value: new THREE.Vector3(PIT.x, PIT.z, PIT.r) };
  constructor(a: Assets) {
    this.a = a;
    const s = this.scene; s.fog = new THREE.Fog('#a9dcf5', 55, 230); this.sky = new Sky(a.tex.sky, a.tex.stars); s.add(this.sky.mesh);
    const sun = this.light.sun; sun.castShadow = true; const c = sun.shadow; c.mapSize.set(2048, 2048); c.camera.left = c.camera.bottom = -24; c.camera.right = c.camera.top = 24; c.camera.near = 1; c.camera.far = 120; c.bias = -0.0006; c.normalBias = 0.05; c.intensity = 0.82;
    s.add(sun, sun.target, this.light.hemi);
    // 日が暮れるとともる明かり(小屋の前と穴のそば)
    for (const [x, y, z] of [[LAMP.x - 0.6, 1.9, LAMP.z - 0.6], [PIT.x + 2.4, 2.1, PIT.z + 0.4]]) { const p = new THREE.PointLight('#ffb765', 0, 15, 1.5); p.position.set(x, y, z); this.lamps.push(p); s.add(p); }
    this.ground(); this.trees(); this.grass(); this.props();
    this.fence = new THREE.InstancedMesh(a.geo('fence'), a.part('fence')[0].material, 400); this.fence.castShadow = this.fence.receiveShadow = true; this.fence.frustumCulled = false; s.add(this.fence);
  }
  private ground() {
    const g = this.soil = new THREE.PlaneGeometry(1, 1, 200, 200).rotateX(-Math.PI / 2); this.shape();
    const m = new THREE.MeshLambertMaterial({ color: '#fff' });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uField: U.field, tG: { value: this.a.tex.grass }, tS: { value: this.a.tex.soil }, uDoor: { value: DOOR }, uShop: { value: STAND }, uSoil: U.soil, uPit: this.hole, uDirt: U.dirt });
      sh.vertexShader = 'varying vec3 vW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vW = position;');
      sh.fragmentShader = `#define FRZ ${FRONT.toFixed(3)}\n#define SPC ${SPACING.toFixed(4)}\n#define NMAX ${MAXN.toFixed(1)}\nvarying vec3 vW; uniform vec2 uField; uniform sampler2D tG, tS, uDirt; uniform vec3 uDoor, uPit, uShop; uniform float uSoil;
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
      ` + sh.fragmentShader.replace('#include <map_fragment>', `
        vec2 w = vW.xz; float gl = texture2D(tG, w * 0.16).r * 0.6 + texture2D(tG, w * 0.043 + 0.3).r * 0.4; float big = ns(w * 0.07) * 0.6 + ns(w * 0.23) * 0.4;
        vec3 grass = mix(vec3(0.13, 0.36, 0.035), vec3(0.42, 0.66, 0.075), clamp(gl * 0.75 + big * 0.55 - 0.15, 0.0, 1.0));
        float sl = texture2D(tS, w * 0.21).r * 0.65 + texture2D(tS, w * 0.67).r * 0.35;
        vec3 soil = mix(vec3(0.17, 0.068, 0.026), vec3(0.42, 0.205, 0.088), clamp(sl * 1.25 + big * 0.35 - 0.2, 0.0, 1.0));
        // やせた土は、白っぽくひび割れている。よくなるほど黒くしめる
        float dry = 1.0 - smoothstep(0.0, 0.62, uSoil); vec2 ci = w * 2.5 + (vec2(ns(w * 1.3), ns(w * 1.3 + 31.0)) - 0.5) * 1.5 + (vec2(ns(w * 7.0), ns(w * 7.0 + 57.0)) - 0.5) * 0.34, cf = floor(ci); float d1 = 9.0, d2 = 9.0; for (int a = -1; a < 2; a++) for (int b = -1; b < 2; b++) { vec2 o = cf + vec2(float(a), float(b)); o += vec2(h2(o), h2(o + 17.3)) * 0.86; float m = distance(ci, o); if (m < d1) { d2 = d1; d1 = m; } else d2 = min(d2, m); }
        vec3 poor = mix(vec3(0.40, 0.27, 0.155), vec3(0.66, 0.50, 0.32), clamp(sl * 1.1 + big * 0.4 - 0.1, 0.0, 1.0)) * mix(1.0, mix(0.5, 1.0, smoothstep(0.0, 0.03 + 0.09 * ns(w * 0.9 + 9.0), d2 - d1)), smoothstep(0.25, 0.6, ns(w * 0.55 + 3.0))); soil = mix(soil, poor, dry); soil *= 1.0 - 0.42 * smoothstep(0.55, 1.0, uSoil);
        // 堆肥をまいた所は黒くふかふかに、ぬれた所はしっとり暗く
        { // 畑の外は、いちばん近い株の値を使い、はなれるほど薄くする(列の端で一直線に切れないように)
          float hf = uField.x / SPC - 1.056; vec2 gp = vec2(w.x / SPC, (FRZ - w.y) / SPC), gc = clamp(gp, vec2(-hf, 0.0), vec2(hf, uField.y / SPC - 2.22)); float outc = length(gp - gc); vec2 dm = texture2D(uDirt, (gc + vec2(NMAX * 0.5, 0.5)) / NMAX).rg * (1.0 - smoothstep(0.2, 2.6, outc + (ns(w * 3.1) - 0.5) * 1.6)); float gn = (ns(w * 6.5) - 0.5) * 0.42 + (ns(w * 19.0) - 0.5) * 0.26, rich = smoothstep(0.24, 0.5, dm.g + gn * step(0.01, dm.g)), wet = smoothstep(0.22, 0.72, dm.r + gn * step(0.01, dm.r));
          soil = mix(soil, mix(vec3(0.03, 0.014, 0.007), vec3(0.15, 0.075, 0.032), clamp(sl * 1.7 - 0.45 + (ns(w * 23.0) - 0.5) * 0.5, 0.0, 1.0)), rich * 0.92); soil = mix(soil, soil * vec3(0.40, 0.37, 0.40), wet); }
        vec3 path = mix(vec3(0.36, 0.215, 0.1), vec3(0.62, 0.43, 0.22), clamp(sl * 1.1 + big * 0.4 - 0.15, 0.0, 1.0));
        float e = (ns(w * 1.7) - 0.5) * 0.5 + (ns(w * 5.0) - 0.5) * 0.22;
        vec2 q = abs(vec2(w.x, w.y + 2.0 + uField.y * 0.5)) - vec2(uField.x, uField.y * 0.5); float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) + e;
        float ps = min(length(w - uPit.xy) - 3.1, max(abs(w.y - 0.1 - sin(w.x * 0.5) * 0.35) - 0.95, abs(w.x) - 11.0)); vec2 pa = w - vec2(-3.5, 0.6), ba = uDoor.xz - vec2(-3.5, 0.6); ps = min(ps, min(length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)) - 0.85, length(w - uDoor.xz) - 1.7)) + e * 1.3; { vec2 sa = w - uDoor.xz, sb = uShop.xz - uDoor.xz; ps = min(ps, min(length(sa - sb * clamp(dot(sa, sb) / dot(sb, sb), 0.0, 1.0)) - 0.8, length(w - uShop.xz) - 1.75) + e * 1.3); }
        vec2 qb = abs(w - vec2(uPit.x - 0.4, uPit.y * 0.5)) - vec2(1.5, uPit.y * 0.5); ps = min(ps, length(max(qb, 0.0)) + min(max(qb.x, qb.y), 0.0) + e * 0.9);
        float pd = length(w - uPit.xy) - uPit.z; if (pd < 0.0) discard;
        diffuseColor.rgb = mix(grass, path, smoothstep(0.22, -0.12, ps)); diffuseColor.rgb = mix(diffuseColor.rgb, soil, smoothstep(0.3, 0.08, d)); diffuseColor.rgb *= 0.62 + 0.38 * smoothstep(0.35, 1.1, pd);`);
    };
    const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.frustumCulled = false; this.scene.add(o);
  }
  private soil!: THREE.PlaneGeometry;
  /** いまの土地に合わせて、地面の起伏を作る */
  private shape() {
    const P = this.soil.attributes.position, n = 201, sx = 320 + (LAND.w - 36) * 2, sz = 320 + (LAND.d - 46) * 2; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = CENTER.x + (i / 200 - 0.5) * sx, z = CENTER.z + (j / 200 - 0.5) * sz; P.setXYZ(j * n + i, x, height(x, z), z); }
    P.needsUpdate = true; this.soil.computeVertexNormals();
  }
  /** 土地が広がる前の、草・花・遠くの木・岩の置き方 */
  private first: (() => void)[] = []; /** 土地に合わせて置きなおす物。rnd は毎回同じ列 */ private relays: ((rnd: () => number) => void)[] = []; private big = false; /** 広がった土地に立つ木 */ private far: [number, number, number][] = []; /** 土地が変わったとき(物理演算の地面を作りなおす) */ onLand: () => void = () => {};
  private relay() {
    const wide = LAND.w > 36.01, turf = !!this.turf; if (turf) this.mow(false); this.shape(); this.far = []; const fog = this.scene.fog as THREE.Fog; fog.near = wide ? 80 : 55; fog.far = 230 + (LAND.d - 46) * 1.7;
    if (wide) { let s = 41; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; for (const f of this.relays) f(r); } else if (this.big) for (const f of this.first) f();
    this.big = wide; if (turf) this.mow(true); this.lodAt.x = 1e9; this.onLand();
  }
  /** あとで元にもどせるように、いまの置き方を覚える */
  private keep(m: THREE.InstancedMesh) { const a = (m.instanceMatrix.array as Float32Array).slice(), n = m.count; this.first.push(() => { m.instanceMatrix.array.set(a); m.count = n; m.instanceMatrix.needsUpdate = true; }); }
  /** 畑になる所か */
  private tilled(x: number, z: number, pad = 0) { return Math.abs(x) < this.target.hw + pad && z < -1.75 + pad && z > -this.target.d - 2 - pad; }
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
    const few = variants.map((v) => thin(v, 6)), rare = variants.map((v) => thin(v, 13)); const bark = (this.a.part('trunk1')[0].material as THREE.MeshLambertMaterial).clone(); bark.color.setRGB(3.6, 2.5, 1.7);
    const o = new THREE.Object3D(), spots: [number, number, number][] = [];
    const tryAdd = (x: number, z: number, s: number, gap: number) => { if (Math.hypot(x - PIT.x, z - PIT.z) > 6.5 && spots.every((p) => Math.hypot(p[0] - x, p[1] - z) > gap)) spots.push([x, z, s]); };
    tryAdd(-32, 3, 1.15, 3); tryAdd(27, 3, 1.3, 3); tryAdd(-8.5, 22, 1.1, 3); tryAdd(24, 12, 1.2, 3); tryAdd(-28.5, 19, 1.25, 3);
    // 畑のまわりの林。畑が広がると、かかった木から切りひらかれる
    for (let i = 0; i < 900 && spots.length < 58; i++) { const x = (rnd() * 2 - 1) * (LAND.w - 2), z = -4 - rnd() * (LAND.d * 2 - 28); if (Math.abs(x) > 8 || z < -15) tryAdd(x, z, 0.8 + rnd() * 0.6, 6.2); } const inner = spots.length;
    for (let i = 0; i < 2600 && spots.length < inner + 84; i++) { const x = (rnd() * 2 - 1) * (LAND.w + 46), z = CENTER.z + (rnd() * 2 - 1) * (LAND.d + 46), e = edge(x, z); if (e > 5 && e < 46) tryAdd(x, z, 0.95 + rnd() * 0.85, 5.6); }
    // 影は畑の近くの木だけが落とす(遠くの木まで描くと重い)
    [0, 1, 2, 3].forEach((k) => {
      const v = k % 2, close = k < 2, l = spots.filter((_, i) => i % 2 === v && (i < inner) === close), room = close ? l.length : 260; if (!l.length) return;
      const T = new THREE.InstancedMesh(this.a.geo(v ? 'trunk2' : 'trunk1'), bark, room), L = new THREE.InstancedMesh(variants[v], leaf.m, room); T.count = L.count = l.length; L.customDepthMaterial = leaf.depth;
      l.forEach(([x, z, s], i) => { o.position.set(x, height(x, z) - 0.15, z); o.rotation.set(0, rnd() * 6.28, 0); o.scale.set(s, s * (0.9 + rnd() * 0.25), s); o.updateMatrix(); T.setMatrixAt(i, o.matrix); L.setMatrixAt(i, o.matrix); if (close) this.grow(x, z, 2.6, 0.34 * s, i, T); L.setColorAt(i, new THREE.Color().setHSL(0, 0, 1).setRGB(0.9 + rnd() * 0.45, 0.95 + rnd() * 0.2, 0.75 + rnd() * 0.35)); });
      // 遠くの木は、葉を大きく少なくした形で描く
      const F = new THREE.InstancedMesh(few[v], leaf.m, room); F.customDepthMaterial = leaf.depth; F.castShadow = false; F.receiveShadow = true; F.frustumCulled = false; this.scene.add(F); F.setColorAt(0, new THREE.Color());
      let all = l.map(([x, z], i) => { const m = new THREE.Matrix4(), c = new THREE.Color(); L.getMatrixAt(i, m); L.getColorAt(i, c); return { x, z, m, c, w: close ? this.wild[this.wild.length - l.length + i] : null }; });
      if (!close) {
        const old = all; this.keep(T); this.first.push(() => { all = old; F.geometry = few[v]; });
        // 広がった土地の、まわりの林と、手前の左右の野原の木
        this.relays.push((r) => {
          F.geometry = rare[v]; const spot: [number, number, number][] = [], ok = (x: number, z: number, gap: number) => spot.every((p) => Math.hypot(p[0] - x, p[1] - z) > gap), W = LAND.w, D = LAND.d, side = Math.min(26, Math.round((W - 40) / 2.4));
          for (let i = 0; i < 900 && spot.length < side; i++) { const x = (40 + r() * (W - 43)) * (r() < 0.5 ? -1 : 1), z = 7.5 + r() * 12; if (ok(x, z, 6.5)) { spot.push([x, z, 0.85 + r() * 0.6]); this.far.push([x, z, 0.34 * spot[spot.length - 1][2]]); } }
          const want = Math.min(room, side + Math.round(((W + D) / 82) * 46)); for (let i = 0; i < 9000 && spot.length < want; i++) { const x = (r() * 2 - 1) * (W + 46), z = CENTER.z + (r() * 2 - 1) * (D + 46), e = edge(x, z); if (e > 5 && e < 40 && ok(x, z, 5.6)) spot.push([x, z, 0.95 + r() * 0.85]); }
          all = spot.map(([x, z, s], i) => { const m = new THREE.Matrix4(); o.position.set(x, height(x, z) - 0.15, z); o.rotation.set(0, r() * 6.28, 0); o.scale.set(s, s * (0.9 + r() * 0.25), s); o.updateMatrix(); m.copy(o.matrix); T.setMatrixAt(i, m); return { x, z, m, c: new THREE.Color(0.9 + r() * 0.45, 0.95 + r() * 0.2, 0.75 + r() * 0.35), w: null }; }); T.count = spot.length; T.instanceMatrix.needsUpdate = true;
        });
      }
      this.lods.push((e) => { let a = 0, b = 0; for (const t of all) if (!t.w || t.w.on) { if (Math.hypot(t.x - e.x, t.z - e.z) < 24) { L.setMatrixAt(a, t.m); L.setColorAt(a++, t.c); } else { F.setMatrixAt(b, t.m); F.setColorAt(b++, t.c); } } L.count = a; F.count = b; for (const m of [L, F]) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = m.instanceColor!.needsUpdate = true; } });
      for (const m of [T, L]) { m.castShadow = close; m.receiveShadow = true; m.frustumCulled = false; this.scene.add(m); }
    });
    // 茂み
    const B = new THREE.InstancedMesh(new Geo().mesh(bush, new THREE.Matrix4(), [1.05, 1.02, 0.8], 0.5).build(), leaf.m, 70); B.customDepthMaterial = leaf.depth;
    for (let i = 0; i < 70; i++) { let x = 0, z = 0; do { x = (rnd() * 2 - 1) * (LAND.w + (i < 34 ? 0 : 34)); z = i < 34 ? -5 - rnd() * (LAND.d * 2 - 26) : CENTER.z + (rnd() * 2 - 1) * (LAND.d + 34); } while (i < 34 ? Math.abs(x) < 7 && z > -14 : edge(x, z) < 1); const near = Math.hypot(x - PIT.x, z - PIT.z) < 4.6 || (Math.abs(x - PIT.x) < 2.8 && z > 0 && z < PIT.z), s = (0.55 + rnd() * 0.8) * (near ? 0 : 1); o.position.set(x, height(x, z) - 0.12, z); o.rotation.set(0, rnd() * 6, 0); o.scale.set(s, s * 0.95, s); o.updateMatrix(); B.setMatrixAt(i, o.matrix); if (i < 34) this.grow(x, z, 1.1, 0, i, B); }
    this.keep(B); this.relays.push((r) => { for (let i = 34; i < 70; i++) { let x = 0, z = 0; do { x = (r() * 2 - 1) * (LAND.w + 10); z = CENTER.z + (r() * 2 - 1) * (LAND.d + 10); } while (this.tilled(x, z, 2) || (Math.abs(x) < 38 && z > -4)); const s = 0.55 + r() * 0.8; o.position.set(x, height(x, z) - 0.12, z); o.rotation.set(0, r() * 6, 0); o.scale.set(s, s * 0.95, s); o.updateMatrix(); B.setMatrixAt(i, o.matrix); } B.instanceMatrix.needsUpdate = true; });
    B.receiveShadow = true; B.frustumCulled = false; this.scene.add(B);
  }
  private grass() {
    const mk = (l: { rect: [number, number, number, number]; h: number; w: number }[], c0: number[], c1: number[]) => { const g = new Geo(); l.forEach((q, i) => { for (const f of [0, Math.PI]) g.strip({ rect: q.rect, axis: 'v', az: i * 2.1 + f, len: q.h, w: q.w, t0: 0.06, t1: 0.5, seg: 2, r: 0.03, c0, c1 }); }); return g.build(); };
    const { m, depth } = leafMaterial(this.a.tex.tufts, { hideInField: true, wind: 0.2, glow: 0.24, cut: 0.35 }); void depth;
    const sets: [THREE.BufferGeometry, number, number, number][] = [
      [mk([{ rect: [0.67, 0.88, 0.345, 0.63], h: 0.42, w: 0.62 }, { rect: [0.465, 0.64, 0.335, 0.635], h: 0.36, w: 0.62 }], [0.62, 0.85, 0.35], [1.15, 1.3, 0.75]), 11000, 0.75, 0],
      [mk([{ rect: [0.255, 0.365, 0.005, 0.295], h: 0.24, w: 0.56 }, { rect: [0.67, 0.76, 0.005, 0.295], h: 0.22, w: 0.56 }], [0.62, 0.86, 0.35], [1.1, 1.28, 0.75]), 16000, 0.85, 0],
      [mk([{ rect: [0.465, 0.63, 0.005, 0.33], h: 0.8, w: 0.6 }, { rect: [0.67, 0.86, 0.67, 0.985], h: 0.62, w: 0.55 }], [0.75, 0.95, 0.45], [1.25, 1.2, 0.85]), 700, 1, 0.68],
    ];
    const o = new THREE.Object3D(), clear = (x: number, z: number) => Math.hypot(x - PIT.x, z - PIT.z) < 3.3 || (Math.abs(z - 0.1 - Math.sin(x * 0.5) * 0.35) < 1.15 && Math.abs(x) < 11.4) || (Math.abs(x - PIT.x + 0.4) < 1.75 && z > -1 && z < PIT.z) || Math.hypot(x - DOOR.x, z - DOOR.z) < 2 || Math.hypot(x - HUT.x, z - HUT.z) < 2.3 || Math.hypot(x - SHOP.x, z - SHOP.z) < 2.3 || Math.hypot(x - WELL.x, z - WELL.z) < 1.05 || Math.hypot(x - STAND.x, z - STAND.z) < 1.8 || (Math.abs(x - (DOOR.x + ((z - DOOR.z) / (STAND.z - DOOR.z)) * (STAND.x - DOOR.x))) < 1.0 && z > DOOR.z && z < STAND.z) || (x > DOOR.x && x < -3 && Math.abs(z - (0.6 + ((x + 3.5) / (DOOR.x + 3.5)) * (DOOR.z - 0.6))) < 1.4);
    this.bare = clear; for (const [g, n, sc, patch] of sets) {
      const im = new THREE.InstancedMesh(g, m, n); let k = 0;
      for (let t = 0; k < n && t < n * 12; t++) {
        const an = rnd() * 6.283, r = Math.pow(rnd(), 0.62) * 24, all = t % 5 < 3, x = all ? (rnd() * 2 - 1) * (LAND.w + 12) : Math.cos(an) * r, z = all ? CENTER.z + (rnd() * 2 - 1) * (LAND.d + 10) : Math.sin(an) * r;
        if (clear(x, z) || (patch && noise(x * 0.25 + 40, z * 0.25) < patch)) continue;
        o.position.set(x, height(x, z) - 0.02, z); o.rotation.set(0, rnd() * 6.28, 0); o.scale.setScalar(sc * (0.7 + rnd() * 0.7)); o.updateMatrix(); im.setMatrixAt(k++, o.matrix);
      }
      im.count = k; im.receiveShadow = true; im.frustumCulled = false; this.lawns.push(im); this.scene.add(im); this.keep(im);
      // 土地が広がったら、畑になった所の草を、畑の外へ植えかえる
      this.relays.push((r) => { let j = 0; for (let t = 0; j < n && t < n * 14; t++) { const an = r() * 6.283, d = Math.pow(r(), 0.62) * 24, all = t % 5 < 3, x = all ? (r() * 2 - 1) * (LAND.w + 12) : Math.cos(an) * d, z = all ? (r() < 0.55 ? -2 + r() * 27 : CENTER.z + (r() * 2 - 1) * (LAND.d + 10)) : Math.sin(an) * d; if (this.tilled(x, z) || clear(x, z) || (patch && noise(x * 0.25 + 40, z * 0.25) < patch)) continue; o.position.set(x, height(x, z) - 0.02, z); o.rotation.set(0, r() * 6.28, 0); o.scale.setScalar(sc * (0.7 + r() * 0.7)); o.updateMatrix(); im.setMatrixAt(j++, o.matrix); } im.count = j; im.instanceMatrix.needsUpdate = true; });
    }
    for (const [name, n, s] of [['flowers', 230, 0.85], ['dandelion', 200, 0.95]] as const) for (const p of this.a.part(name)) {
      const src = p.material as THREE.MeshLambertMaterial, f = src.map ? leafMaterial(src.map, { hideInField: true, wind: 0.05, glow: 0.35 }).m : leafMaterial(this.white(), { hideInField: true, wind: 0.05, glow: 0.5 }).m;
      const gg = new Geo().mesh(p.geometry, new THREE.Matrix4(), src.map ? [1.5, 1.6, 1.2] : [1, 1, 0.95], 0.2).build(), im = new THREE.InstancedMesh(gg, f, n); let s0 = name === 'flowers' ? 11 : 97; const r2 = () => { s0 = (s0 * 16807) % 2147483647; return s0 / 2147483647; };
      let k = 0; for (let t = 0; k < n && t < 9000; t++) { const cx0 = (r2() - 0.5) * 72, cz0 = r2() * 90 - 70, x = cx0, z = cz0; const sc = s * (0.8 + r2() * 0.6), ro = r2() * 6; if (clear(x, z) || noise(x * 0.3 + (name === 'flowers' ? 7 : 70), z * 0.3) < 0.62) continue; o.position.set(x, height(x, z), z); o.rotation.set(0, ro, 0); o.scale.setScalar(sc); o.updateMatrix(); im.setMatrixAt(k++, o.matrix); }
      im.count = k; im.receiveShadow = true; im.frustumCulled = false; this.lawns.push(im); this.scene.add(im); this.keep(im);
      this.relays.push((r) => { let j = 0; for (let t = 0; j < n && t < 9000; t++) { const x = (r() * 2 - 1) * (LAND.w + 2), z = r() < 0.7 ? -2 + r() * 22 : CENTER.z + (r() * 2 - 1) * LAND.d; if (this.tilled(x, z) || clear(x, z) || noise(x * 0.3 + (name === 'flowers' ? 7 : 70), z * 0.3) < 0.5) continue; o.position.set(x, height(x, z), z); o.rotation.set(0, r() * 6, 0); o.scale.setScalar(s * (0.8 + r() * 0.6)); o.updateMatrix(); im.setMatrixAt(j++, o.matrix); } im.count = j; im.instanceMatrix.needsUpdate = true; });
    }
  }
  private white() { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; }
  private put(n: string, x: number, z: number, ry = 0, s = 1, dy = 0) { const o = this.a.make(n); o.position.set(x, height(x, z) + dy, z); o.rotation.y = ry; o.scale.setScalar(s); this.scene.add(o); return o; }
  private props() {
    this.put('crates', CRATES.x, CRATES.z, -0.6, 0.75); this.put('barrel', CRATES.x - 1.6, CRATES.z + 0.7, 0.4, 0.75);
    this.put('hut', HUT.x, HUT.z, HUT.ry, 1.3); this.put('handcart', CART.x, CART.z, 0.7, 0.95); this.put('haycube', HAY.x + 0.7, HAY.z + 0.2, 0.3); this.put('haycube', HAY.x - 0.7, HAY.z - 0.3, 1.0); this.put('haycube', HAY.x, HAY.z - 0.1, 0.5, 0.95, 0.88); this.scene.add(this.smoke.group);
    for (const lamp of [this.put('lantern', LAMP.x, LAMP.z, 1.05, 1.05), this.put('lantern', LAMP2.x, LAMP2.z, Math.atan2(PIT.x - LAMP2.x, PIT.z - LAMP2.z), 0.95)]) lamp.traverse((o) => { if (o instanceof THREE.Mesh) { this.lampMat ??= (o.material as THREE.MeshLambertMaterial).clone(); o.material = this.lampMat; } });
    // 近くの岩と、遠くの大岩
    for (let i = 0; i < 26; i++) { let x = 0, z = 0; do { x = (rnd() * 2 - 1) * (LAND.w + 26); z = CENTER.z + (rnd() * 2 - 1) * (LAND.d + 26); } while (edge(x, z) < 5); const q = this.put('rock' + [0, 1, 2, 5, 6][i % 5], x, z, rnd() * 6, 0.6 + rnd() * 1.5, -0.2), p0 = q.position.clone(); this.first.push(() => q.position.copy(p0)); this.relays.push((r) => { do { x = (r() * 2 - 1) * (LAND.w + 26); z = CENTER.z + (r() * 2 - 1) * (LAND.d + 26); } while (edge(x, z) < 5); q.position.set(x, height(x, z) - 0.2, z); }); }
    for (const [an, r, s, k] of [[-1.15, 88, 30, 3], [-0.85, 96, 22, 0], [-2.35, 90, 26, 3], [-2.62, 98, 34, 1], [0.35, 92, 24, 1], [2.7, 94, 28, 3], [-1.62, 118, 26, 0]]) { const at = () => { const x = CENTER.x + Math.cos(an) * (r + 12 + LAND.w - 36), z = CENTER.z + Math.sin(an) * (r + 22 + LAND.d - 46); o.position.set(x, height(x, z) - s * 0.12, z); }, o = this.put('rock' + k, 0, 0, an * 7, s); at(); this.first.push(at); this.relays.push(at); o.scale.set(s, s * 0.95, s); o.traverse((m) => { m.castShadow = false; }); }
  }
  /** 店。台には、このゲームの作物を木箱で並べる(手前に4つ、奥に3つ) */
  stall(view: CropView) {
    const g = this.put('stall', SHOP.x, SHOP.z, SHOP.ry), crop = (i: number, size: number, x: number, y: number, z: number, rot: [number, number, number]) => { const m = new THREE.Mesh(view.items[i], view.itemMat), b = new THREE.Box3().setFromBufferAttribute(m.geometry.attributes.position as THREE.BufferAttribute), o = new THREE.Group(), h = b.max.y - b.min.y; b.getCenter(m.position).negate(); m.castShadow = m.receiveShadow = true; o.add(m); o.scale.setScalar(size / h); o.position.set(x, y, z); o.rotation.set(...rot); g.add(o); };
    [[-1.26, 0], [-0.42, 0], [0.42, 0], [1.26, 0], [-0.9, 1], [0, 1], [0.9, 1]].forEach(([x, back], i) => {
      const c = cropCrate(this.a, view, i), y = 1.33; c.mat.color.setScalar(1.75); c.g.position.set(x, y + (back ? c.h : 0) + 0.04, back ? -0.14 : 0.52); c.g.rotation.set(0.16, (hash(i, 3) - 0.5) * 0.12, 0); g.add(c.g);
      if (back) { const u = this.a.make('box'), b = new THREE.Box3().setFromObject(u), k = 0.74 / (b.max.x - b.min.x); u.scale.setScalar(k); u.rotation.x = Math.PI; u.position.set(x - ((b.max.x + b.min.x) / 2) * k, y + b.max.y * k, -0.14 + ((b.max.z + b.min.z) / 2) * k); g.add(u); }
    });
    // 屋根の上のにんじんの看板と、つるした玉ねぎ
    crop(0, 2.5, 0, 5.3, 0.36, [0, 0.5, Math.PI / 2 - 0.06]); for (let i = 0; i < 3; i++) crop(2, 0.62, -1.7 + (i - 1) * 0.1, 2.32 - i * 0.12, -0.42 + (i % 2) * 0.1, [0.1, i * 2, (1 - i) * 0.22]);
  }
  /** 見る場所が動いたら、木の細かさを選びなおす */
  private lods: ((e: THREE.Vector3) => void)[] = []; private lodAt = new THREE.Vector3(1e9, 0, 0);
  lod(e: THREE.Vector3) { if (Math.hypot(e.x - this.lodAt.x, e.z - this.lodAt.z) < 2) return; this.lodAt.copy(e); for (const f of this.lods) f(e); }
  /** 小屋の大きさ(0〜4)。棟がふえていく */
  hutLevel = -1; /** 小屋がふさいでいる所 */ solid: [number, number, number][] = [...SOLID]; private wings: THREE.Object3D[][] = []; readonly smoke = new Smoke();
  setHut(n: number) {
    if (n === this.hutLevel) return; this.hutLevel = n; const c = Math.cos(HUT.ry), s = Math.sin(HUT.ry), at = (x: number, z: number) => [HUT.x + (x * c + z * s) * 1.3, HUT.z + (z * c - x * s) * 1.3];
    if (!this.wings.length) this.wings = WINGS.map((w) => w.parts.map(([m, x, z, ry, k]) => { const [X, Z] = at(x, z), o = this.a.rig(m) as THREE.Object3D; o.position.set(X, 0, Z); o.rotation.y = HUT.ry + ry; o.scale.setScalar(1.3 * k); this.scene.add(o); return o; }));
    const now = WINGS.filter((w, i) => i < n && !(w.gone && n > i + 1)); this.wings.forEach((l, i) => l.forEach((o) => { o.visible = i < n && !(WINGS[i].gone && n > i + 1); })); this.huts = [...SOLID, ...now.flatMap((w) => w.solid.map(([x, z, r]): [number, number, number] => { const [X, Z] = at(x, z); return [X, Z, r]; }))]; this.mow(false); this.mow(true); this.block();
    this.smoke.set([[0.27, -0.62, 5.95], ...now.flatMap((w) => w.smoke)].slice(n ? 0 : 99).map(([x, z, y]) => { const [X, Z] = at(x, z); return new THREE.Vector3(X, y * 1.3, Z); }));
  }
  private huts: [number, number, number][] = [...SOLID]; private lab = false; private fair = false; private turf: { m: THREE.InstancedMesh; i: number; k: THREE.Matrix4 }[] | null = null; private lawns: THREE.InstancedMesh[] = [];
  private block() { this.solid = [...this.huts, ...(this.lab ? LABWALL : []), ...(this.fair ? [-1.75, -0.9, 0, 0.9, 1.75].map((x): [number, number, number] => [FAIR.x + x, FAIR.z, 0.78]) : [])]; }
  /** 温室が建つ(中の草は刈られる) / 品評会の台が出る */
  setLab(on: boolean, fair: boolean) {
    this.fair = fair; if (on !== this.lab) { this.mow(false); this.lab = on; this.mow(true); } this.block();
  }
  private mow(on: boolean) {
    if (on) { const wing = this.huts.slice(SOLID.length); this.turf = []; const t = new THREE.Vector3(), none = new THREE.Matrix4().makeScale(0, 0, 0); for (const m of this.lawns) { for (let i = 0; i < m.count; i++) { const k = new THREE.Matrix4(); m.getMatrixAt(i, k); t.setFromMatrixPosition(k); if ((this.lab && inLab(t.x, t.z, 0.12)) || wing.some(([x, z, r]) => Math.hypot(x - t.x, z - t.z) < r)) { this.turf.push({ m, i, k }); m.setMatrixAt(i, none); } } m.instanceMatrix.needsUpdate = true; } } else { for (const { m, i, k } of this.turf ?? []) { m.setMatrixAt(i, k); m.instanceMatrix.needsUpdate = true; } this.turf = null; }
  }
  /** 大きくなった小屋や、温室と品評会の台が、いつか建つ所か */
  reserved(x: number, z: number) { if (inLab(x, z, 0.6) || (Math.abs(x - FAIR.x) < FAIR.w / 2 + 0.6 && Math.abs(z - FAIR.z) < 1.1)) return true; const c = Math.cos(HUT.ry), s = Math.sin(HUT.ry); return WINGS.some((w) => w.solid.some(([a, b, r]) => Math.hypot(HUT.x + (a * c + b * s) * 1.3 - x, HUT.z + (b * c - a * s) * 1.3 - z) < r + 0.3)); }
  /** 地面を、この半径で丸く抜く */
  setPit(k: number) { this.hole.value.set(PIT.x, PIT.z, k); }
  /** 切りひらける物を1つ登録する */
  private grow(x: number, z: number, pad: number, r: number, i: number, ...ms: THREE.InstancedMesh[]) { const keep = ms.map((m) => { const k = new THREE.Matrix4(); m.getMatrixAt(i, k); return k; }), none = new THREE.Matrix4().makeScale(0, 0, 0); this.wild.push({ x, z, pad, r, on: true, set: (on) => ms.forEach((m, k) => { m.setMatrixAt(i, on ? keep[k] : none); m.instanceMatrix.needsUpdate = true; }) }); }
  /** 立っている木に重なるか */
  blocked(x: number, z: number, r: number) { return this.wild.some((w) => w.on && w.r > 0 && Math.hypot(w.x - x, w.z - z) < w.r + r) || this.far.some(([a, b, q]) => Math.hypot(a - x, b - z) < q + r); }
  /** 木から押しもどす */
  /** 立っている木や岩 [x, z, 半径] */
  posts() { return this.wild.filter((w) => w.on && w.r > 0).map((w): [number, number, number] => [w.x, w.z, w.r]).concat(this.far); }
  shove(p: THREE.Vector3, r: number) { const hit = (x: number, z: number, q: number) => { const dx = p.x - x, dz = p.z - z, m = q + r, d = Math.hypot(dx, dz) || 1; if (d < m) { p.x = x + (dx / d) * m; p.z = z + (dz / d) * m; } }; for (const w of this.wild) if (w.on && w.r > 0) hit(w.x, w.z, w.r); for (const [x, z, q] of this.far) hit(x, z, q); }
  /** 畑の大きさ。柵も動かす */
  setField(n: number, now = false) { const hw = (n * SPACING) / 2 + 0.25, d = n * SPACING + 0.55; this.target = { hw, d }; const moved = landFor(n); for (const w of this.wild) { const on = !(Math.abs(w.x) < hw + w.pad && w.z > -d - 2 - w.pad); if (on !== w.on) { w.on = on; w.set(on); } } if (moved) this.relay(); this.lodAt.x = 1e9; if (now) U.field.value.set(hw, d); this.layFence(); }
  private layFence() {
    const { x: hw, y: d } = U.field.value, o = new THREE.Object3D(), m = 0.85, L = 2; let k = 0;
    const run = (x0: number, z0: number, x1: number, z1: number) => { const l = Math.hypot(x1 - x0, z1 - z0), c = Math.max(1, Math.round(l / L)), a = Math.atan2(-(z1 - z0), x1 - x0); for (let i = 0; i < c && k < 400; i++) { const t = (i + 0.5) / c, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; o.position.set(x, height(x, z) - 0.06, z); o.rotation.set(0, a, 0); o.scale.set((l / c / L) * 1.02, 0.82, 0.8); o.updateMatrix(); this.fence.setMatrixAt(k++, o.matrix); } };
    const zf = FRONT + 0.4 + m - 0.55, zb = -2 - d - m; run(-hw - m, zf, -hw - m, zb); run(-hw - m, zb, hw + m, zb); run(hw + m, zb, hw + m, zf);
    this.fence.count = k; this.fence.instanceMatrix.needsUpdate = true;
  }
  /** 影の側を明るくする(タイトル) */
  fill(k: number) { this.light.hemi.intensity *= k; }
  /** s: 空の段階(sky.ts の stage) */
  /** after: 時間になってからの秒数(昼は0) */
  update(dt: number, p: THREE.Vector3, s: number, after = 0) {
    this.smoke.update(dt, U.lit.value); const n = night(after); this.sky.set(s, n); this.light.set(s, this.scene.fog as THREE.Fog, n, n * 0.6 * Math.max(0, 1 - Math.max(0, after - 0.6) / 1.6)); const on = lamp(after); this.lamps[0].intensity = on * 20; this.lamps[1].intensity = on * 26; this.lampMat.emissiveIntensity = 0.15 + on * 2.2;
    const f = U.field.value; if (Math.abs(f.x - this.target.hw) + Math.abs(f.y - this.target.d) > 0.002) { const k = 1 - Math.exp(-dt * 5); f.x += (this.target.hw - f.x) * k; f.y += (this.target.d - f.y) * k; this.layFence(); }
    // 影は歩く場所の近くだけ、にじまないよう刻みで動かす
    const sx = Math.round(p.x / 2) * 2, sz = Math.round((p.z - 6) / 2) * 2; const { sun, at } = this.light; sun.target.position.set(sx, 0, sz); sun.position.set(sx + at.x, at.y, sz + at.z); U.you.value.copy(p);
  }
}

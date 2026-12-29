import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import raw from './creatures.json';

const TOUCH = matchMedia('(pointer: coarse)').matches, CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
let seed = 7; const R = (a = 1, b = 0) => { seed = (seed * 16807) % 2147483647; return b + (seed / 2147483647) * (a - b); };
const canvas = document.getElementById('c') as HTMLCanvasElement;
const gl = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
gl.setPixelRatio(Math.min(devicePixelRatio, TOUCH ? 1.75 : 2)); gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFShadowMap;
gl.toneMapping = T.NeutralToneMapping; gl.toneMappingExposure = 0.98;
const scene = new T.Scene(), cam = new T.PerspectiveCamera(58, 1, 0.05, 400); cam.rotation.order = 'YXZ'; scene.add(cam);
scene.background = new T.Color(0x39443f);

// ── 工場の中と光(背景はくすませて、色は生き物に集める)
const lamps: [number, number][] = [[-5, -3], [5, -3], [-5, -8.5], [5, -8.5], [-5, -14], [5, -14]];
{ // 映り込み用の部屋: 天井に帯状の照明
  const e = new T.Scene(); e.add(new T.Mesh(new T.BoxGeometry(24, 10, 24), new T.MeshBasicMaterial({ color: 0x5d6f68, side: T.BackSide })));
  for (const x of [-6, 0, 6]) { const l = new T.Mesh(new T.BoxGeometry(1.4, 0.1, 15), new T.MeshBasicMaterial({ color: new T.Color(7, 6.6, 5.8) })); l.position.set(x, 4.8, 0); e.add(l); }
  scene.environment = new T.PMREMGenerator(gl).fromScene(e, 0.03, 0.1, 60).texture; scene.environmentIntensity = 0.5;
}
const sun = new T.DirectionalLight(0xffecd2, 1.75); sun.castShadow = true; sun.shadow.mapSize.setScalar(TOUCH ? 1536 : 3072); Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 50 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.035; sun.shadow.radius = 4; sun.position.set(-7, 20, 1); sun.target.position.set(0, 0, -7.5); scene.add(sun, sun.target);
scene.add(new T.HemisphereLight(0xe6ece8, 0xb5a68e, 1.15));
const yard = (x: number, z: number) => Math.max(Math.abs(x) - 8.6, Math.abs(z + 7.5) - 7.6);
const time = { value: 0 }; const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), V = new T.Vector3(), S = new T.Vector3();
const tex = (w: number, h: number, f: (g: CanvasRenderingContext2D) => void, rx = 1, ry = 1) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')!); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; return t; };
{
  const flat = (w: number, h: number, m: T.Material, x: number, y: number, z: number, rx = 0, ry = 0) => { const o = new T.Mesh(new T.PlaneGeometry(w, h), m); o.position.set(x, y, z); o.rotation.set(rx, ry, 0); o.receiveShadow = true; scene.add(o); return o; };
  // 床: 大きなタイルと細い目地
  const tile = tex(1024, 1024, (g) => { const c = ['#bdb29c', '#b9ae98', '#c0b59f', '#bab09a']; for (let i = 0; i < 4; i++) { const x = (i % 2) * 512, y = (i >> 1) * 512; g.fillStyle = '#a2967f'; g.fillRect(x, y, 512, 512); g.fillStyle = c[i]; g.fillRect(x + 4, y + 4, 504, 504); g.fillStyle = '#ffffff22'; g.fillRect(x + 4, y + 4, 504, 4); g.fillRect(x + 4, y + 4, 4, 504); } }, 5, 6);
  flat(22, 26, new T.MeshStandardMaterial({ map: tile, roughness: 0.3, envMapIntensity: 0.75 }), 0, 0, -5, -Math.PI / 2);
  // 壁: くすんだ緑のパネル
  const wall = (rx: number) => new T.MeshStandardMaterial({ roughness: 0.75, map: tex(512, 512, (g) => { g.fillStyle = '#6aa588'; g.fillRect(0, 0, 512, 512); g.fillStyle = '#578f74'; g.fillRect(0, 0, 512, 5); g.fillRect(0, 0, 5, 512); g.fillStyle = '#7ab396'; g.fillRect(5, 5, 507, 3); }, rx, 3) });
  flat(22, 7, wall(9), 0, 3.5, -16.5); flat(26, 7, wall(10), -10.5, 3.5, -5, 0, Math.PI / 2); flat(26, 7, wall(10), 10.5, 3.5, -5, 0, -Math.PI / 2); flat(22, 7, wall(9), 0, 3.5, 7, 0, Math.PI);
  flat(22, 26, new T.MeshStandardMaterial({ color: 0x5f6f67, emissive: 0x2c3a34, roughness: 1 }), 0, 7, -5, Math.PI / 2);
  // 黄黒のライン
  const hz = (n: number) => new T.MeshStandardMaterial({ roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, map: tex(128, 64, (g) => { g.fillStyle = '#c99a2e'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#2c313a'; for (const x of [-64, 64]) { g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 64, 0); g.lineTo(x + 128, 0); g.lineTo(x + 64, 64); g.fill(); } }, n, 1) });
  flat(20, 0.26, hz(38), 0, 0.006, -15.6, -Math.PI / 2); for (const s of [-1, 1]) { const o = flat(20, 0.26, hz(38), s * 9.6, 0.006, -5.5, -Math.PI / 2); o.rotation.z = Math.PI / 2; }
}

// ── 機械とベルトコンベア
const paint = (c: number, rough = 0.32, o: T.MeshPhysicalMaterialParameters = {}) => new T.MeshPhysicalMaterial({ color: c, roughness: rough, clearcoat: 0.3, clearcoatRoughness: 0.3, ...o });
const cream = paint(0xcfc8b6, 0.45), orange = paint(0xc9541c, 0.42), teal = paint(0x5b6b78, 0.4), navy = paint(0x222a38, 0.45), steel = new T.MeshStandardMaterial({ color: 0xc6d0dc, metalness: 0.85, roughness: 0.28 }), yellow = paint(0xc9962a, 0.4), rubber = new T.MeshStandardMaterial({ color: 0x2b3044, roughness: 0.75 });
const add = (g: T.BufferGeometry, m: T.Material, x: number, y: number, z: number, p: T.Object3D, rx = 0, ry = 0, rz = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
const rb = (w: number, h: number, d: number, r = 0.08) => new RoundedBoxGeometry(w, h, d, 5, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
const cyl = (r: number, h: number, r2 = r) => { const b = Math.min(0.05, r * 0.3, h * 0.3); return new T.LatheGeometry([[0, -h / 2], [r - b, -h / 2], [r - b * 0.3, -h / 2 + b * 0.3], [r, -h / 2 + b], [r2, h / 2 - b], [r2 - b * 0.3, h / 2 - b * 0.3], [r2 - b, h / 2], [0, h / 2]].map(([a, c]) => new T.Vector2(a, c)), 36); };
const boxes: T.Object3D[] = []; const spinners: T.Object3D[] = [];
{
  const F = new T.Group(); F.position.set(3.7, 0, -10.6); F.rotation.y = -0.42; scene.add(F);
  add(rb(3.5, 0.35, 2.5, 0.14), navy, 0, 0.17, 0, F); add(rb(3.2, 2.2, 2.1, 0.42), cream, 0, 1.42, 0, F); add(rb(3.3, 0.5, 2.2, 0.22), orange, 0, 0.72, 0, F); add(rb(2.3, 0.42, 1.6, 0.2), orange, -0.2, 2.62, 0, F);
  add(new T.TorusGeometry(0.62, 0.11, 18, 48), orange, -0.75, 1.72, 1.04, F); const glass = new T.MeshPhysicalMaterial({ color: 0x4fa9c4, roughness: 0.1, metalness: 0, clearcoat: 1, emissive: 0x0d5570, emissiveIntensity: 0.5 }); const w = add(new T.SphereGeometry(0.6, 32, 20), glass, -0.75, 1.72, 1.0, F); w.scale.z = 0.28;
  add(rb(1.05, 0.72, 0.12, 0.09), navy, 0.78, 1.82, 1.04, F); [0xc8463c, 0xd09a2c, 0x4fa865].forEach((c, i) => add(new T.SphereGeometry(0.1, 20, 14), paint(c, 0.15, { emissive: c, emissiveIntensity: 0.35 }), 0.48 + i * 0.3, 1.98, 1.11, F)); [0.5, 0.78, 1.06].forEach((x, i) => add(rb(0.2, 0.12 + i * 0.05, 0.05, 0.03), [teal, yellow, orange][i], x, 1.68, 1.12, F));
  // じょうご
  const hop = add(new T.LatheGeometry([[0.36, 0], [0.42, 0.25], [0.95, 0.95], [1.02, 1.0], [1.04, 1.1], [0.96, 1.12], [0.88, 1.02], [0.34, 0.3]].map(([a, b]) => new T.Vector2(a, b)), 40), teal, -0.2, 2.78, 0, F); (hop.material as T.Material).side = T.DoubleSide;
  // 煙突と曲がったパイプ
  add(cyl(0.17, 1.5), steel, 1.2, 3.1, -0.5, F); add(cyl(0.25, 0.22), orange, 1.2, 3.8, -0.5, F);
  add(new T.TubeGeometry(new T.CatmullRomCurve3([[-1.5, 1.9, -0.3], [-2.2, 2.0, -0.3], [-2.45, 1.5, -0.3], [-2.45, 0.1, -0.3]].map((p) => new T.Vector3(...p))), 40, 0.19, 18), yellow, 0, 0, 0, F); for (const y of [0.35, 1.3]) add(cyl(0.25, 0.14), navy, -2.45, y, -0.3, F); 
  const gear = new T.Group(); gear.position.set(1.66, 1.5, 0.1); gear.rotation.y = Math.PI / 2; F.add(gear); add(cyl(0.42, 0.16), yellow, 0, 0, 0, gear, Math.PI / 2); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; add(rb(0.2, 0.2, 0.15, 0.05), yellow, Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0, gear, 0, 0, a); } add(cyl(0.15, 0.22), navy, 0, 0, 0, gear, Math.PI / 2); spinners.push(gear);
  // ベルト(機械の正面から手前へ)
  const B = new T.Group(); B.position.set(-0.75, 0, 1); F.add(B); add(rb(1.15, 0.7, 0.3, 0.12), navy, 0, 0.78, 0.05, B);
  const LB = 5; add(rb(0.86, 0.16, LB, 0.08), rubber, 0, 0.62, LB / 2, B); for (const s of [-1, 1]) { add(rb(0.14, 0.3, LB + 0.1, 0.07), orange, s * 0.5, 0.62, LB / 2, B); for (const z of [0.7, 2.6, 4.5]) { add(cyl(0.07, 0.5), steel, s * 0.45, 0.25, z, B); add(cyl(0.13, 0.08), navy, s * 0.45, 0.04, z, B); } }
  const cols = [0xb98a58, 0xb98a58, 0xc29562, 0xb08250]; for (let i = 0; i < 5; i++) { const g = new T.Group(); add(rb(0.5, 0.42, 0.5, 0.06), paint(cols[i % 4], 0.35), 0, 0.21, 0, g); add(rb(0.12, 0.44, 0.52, 0.03), cream, 0, 0.21, 0, g); g.userData.o = i / 5; B.add(g); boxes.push(g); } B.userData.L = LB;
  // 出荷台に積まれた箱
  const P = new T.Group(); P.position.set(-1.9, 0, 4.9); F.add(P); const wood = new T.MeshStandardMaterial({ color: 0xd59a5b, roughness: 0.7 }); for (let i = 0; i < 5; i++) add(rb(1.7, 0.08, 0.26, 0.03), wood, 0, 0.22, (i - 2) * 0.33, P); for (const x of [-0.7, 0, 0.7]) add(rb(0.14, 0.18, 1.6, 0.03), wood, x, 0.09, 0, P);
  [[-0.5, 0, -0.4], [0.05, 0, -0.45], [0.58, 0, -0.38], [-0.48, 0, 0.2], [0.1, 0, 0.15], [-0.22, 1, -0.38], [0.34, 1, -0.36], [0.05, 2, -0.4]].forEach(([x, l, z], i) => { const g = new T.Group(); add(rb(0.5, 0.42, 0.5, 0.06), paint(cols[(i * 3) % 4], 0.35), 0, 0.21, 0, g); add(rb(0.12, 0.44, 0.52, 0.03), cream, 0, 0.21, 0, g); g.position.set(x, 0.26 + l * 0.43, z); g.rotation.y = R(0.2, -0.2); P.add(g); });
}
// ── 壁ぎわの設備
{
  const dark = navy; for (const x of [-10.4, 10.4]) add(rb(0.3, 0.45, 23, 0.08), dark, x, 0.22, -5, scene); add(rb(21, 0.45, 0.3, 0.08), dark, 0, 0.22, -16.4, scene);
  for (const x of [-8.2, -2.6, 2.6, 8.2]) add(rb(0.45, 7, 0.4, 0.08), paint(0x4d8068, 0.6), x, 3.5, -16.35, scene);
  // 奥の扉
  add(rb(3.2, 3.6, 0.3, 0.2), dark, -5.4, 1.8, -16.35, scene); for (const s of [-1, 1]) add(rb(1.3, 3.1, 0.2, 0.1), paint(0x76828c, 0.45), -5.4 + s * 0.68, 1.65, -16.15, scene); add(rb(2.6, 0.22, 0.22, 0.06), yellow, -5.4, 3.4, -16.12, scene);
  // 壁をはう配管と天井の照明
  for (const [y, r, m] of [[5.1, 0.2, cream], [4.6, 0.12, orange]] as [number, number, T.Material][]) add(cyl(r, 20.6), m, 0, y, -16, scene, 0, 0, Math.PI / 2); for (const x of [-7, -3.5, 0, 3.5, 7]) add(rb(0.16, 1.1, 0.5, 0.05), dark, x, 4.9, -16.15, scene);
  const glow = new T.MeshBasicMaterial({ color: 0xfff1d8 }); for (const [x, z] of lamps) { const a = add(rb(2.6, 0.2, 0.7, 0.08), dark, x, 6.3, z, scene); a.castShadow = false; add(rb(2.4, 0.08, 0.5, 0.03), glow, x, 6.18, z, scene).castShadow = false; }
  // 奥の貯蔵タンク
  for (const x of [-8.9, -1.2]) { add(cyl(0.85, 2.3), cream, x, 1.4, -15.1, scene); add(cyl(0.9, 0.3), orange, x, 0.5, -15.1, scene); add(cyl(0.7, 0.3, 0.45), dark, x, 2.7, -15.1, scene); }
}

// ── 生き物
type Mesh = { p: string; n: string; c: string; i: string }; type Rec = Mesh & { eye: number[]; mouth: [number, number, number, string] | null; lo: Mesh };
const by = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
const geo = (r: Mesh) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(Float32Array.from(new Int16Array(by(r.p)), (v) => v / 12000), 3)); g.setAttribute('normal', new T.BufferAttribute(new Int8Array(by(r.n)), 3, true)); g.setAttribute('color', new T.BufferAttribute(new Uint16Array(by(r.c)), 3, true)); g.setIndex(new T.BufferAttribute(new Uint16Array(by(r.i)), 1)); return g; };
const skin = new T.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, clearcoat: 0.18, clearcoatRoughness: 0.4, sheen: 0.15, sheenRoughness: 0.5, sheenColor: new T.Color(0.5, 0.42, 0.4) });
const black = new T.MeshPhysicalMaterial({ color: 0x1a1220, roughness: 0.08, clearcoat: 1 }), white = new T.MeshBasicMaterial({ color: 0xffffff }), lip = new T.MeshStandardMaterial({ color: 0x5b2436, roughness: 0.5 });
const ball = new T.SphereGeometry(1, 24, 18), lidG = new T.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.36); const lids: Record<string, T.Material> = Object.fromEntries(Object.entries({ chick: 0xe07a1c, frog: 0x4f9e2f, bunny: 0x3f8bd0 }).map(([k, c]) => [k, new T.MeshStandardMaterial({ color: c, roughness: 0.5 })]));
const arc = (w: number) => new T.TubeGeometry(new T.CatmullRomCurve3([-1, -0.5, 0, 0.5, 1].map((t) => new T.Vector3((t * w) / 2, (t * t - 1) * w * 0.28, -Math.abs(t) * w * 0.1))), 16, Math.min(0.017, w * 0.13), 8);
const kinds = Object.fromEntries(Object.entries(raw as unknown as Record<string, Rec>).map(([k, r]) => [k, { r, hi: geo(r), lo: geo(r.lo) }]));
interface Pet { g: T.Group; body: T.Group; eyes: T.Group[]; x: number; z: number; yaw: number; tx: number; tz: number; hop: number; rate: number; wait: number; blink: number; jump: number; jv: number; s: number }
const pets: Pet[] = [];
function pet(kind: string, x: number, z: number, yaw: number, s: number, hi: boolean) {
  const { r, hi: H, lo } = kinds[kind], g = new T.Group(), body = new T.Group(); g.add(body); scene.add(g); const m = new T.Mesh(hi ? H : lo, skin); m.castShadow = m.receiveShadow = true; m.userData.i = pets.length; body.add(m);
  const [ex, ey, ez, er] = r.eye, eyes = [-1, 1].map((d) => { const e = new T.Group(); e.position.set(d * ex, ey, ez - er * 0.12); e.rotation.y = d * 0.32; const a = new T.Mesh(ball, black); a.scale.set(er * 0.92, er * 1.12, er * 0.5); const h = new T.Mesh(ball, white); h.scale.setScalar(er * 0.32); h.position.set(-er * 0.28 - d * er * 0.1, er * 0.42, er * 0.4); const h2 = new T.Mesh(ball, white); h2.scale.setScalar(er * 0.15); h2.position.set(er * 0.3 - d * er * 0.1, -er * 0.4, er * 0.42); const lid = new T.Mesh(lidG, lids[kind]); lid.scale.set(er * 1.08, er * 1.24, er * 0.62); lid.rotation.set(0.35, 0, d * 0.34); e.add(a, h, h2, lid); body.add(e); return e; });
  if (r.mouth) { const [my, mz, mw, t] = r.mouth; for (const o of t === 'w' ? [-0.5, 0.5] : [0]) { const q = new T.Mesh(arc(mw), lip); q.position.set(o * mw, my, mz + 0.004); body.add(q); } }
  pets.push({ g, body, eyes, x, z, yaw, tx: x, tz: z, hop: R(1), rate: R(1.25, 0.9), wait: R(5, 1), blink: R(4), jump: 0, jv: 0, s }); g.scale.setScalar(s);
}
// 手前に5種類、奥に群れ
pet('chick', -0.95, -4.1, 0.15, 0.8, true); pet('bunny', 0.7, -4.6, -0.12, 0.84, true); pet('frog', -2.7, -5.3, 0.4, 0.82, true); pet('chick', 2.4, -5.9, -0.4, 0.8, true); pet('frog', 0.1, -6.6, 0, 0.82, true);
{ const names = ['chick', 'bunny', 'frog']; for (let i = 0; i < (TOUCH ? 17 : 28); i++) { let x = 0, z = 0; for (let t = 0; t < 80; t++) { x = R(8, -8); z = R(-7, -14.3); if (yard(x, z) < -0.7 && !blocked(x, z) && pets.every((p) => Math.hypot(p.x - x, p.z - z) > 1.15)) break; } pet(names[i % 3], x, z, R(1.4, -1.4), R(0.84, 0.7), false); } }
function blocked(x: number, z: number) { const dx = x - 3.7, dz = z + 10.6, c = Math.cos(-0.42), s = Math.sin(-0.42), a = dx * c - dz * s, b = dx * s + dz * c; return a > -3.4 && a < 2.4 && b > -1.8 && b < 6.6; }

// ── 手に持つ吸い込み機
const gun = new T.Group(); cam.add(gun);
{
  const L = (p: number[][], m: T.Material, z = 0) => add(new T.LatheGeometry(p.map(([a, b]) => new T.Vector2(a, b)), 40), m, 0, 0, z, gun, -Math.PI / 2);
  L([[0, 0], [0.13, 0], [0.165, 0.03], [0.17, 0.08], [0.17, 0.3], [0.15, 0.34], [0.11, 0.36]], cream); L([[0.125, 0.34], [0.125, 0.56]], navy); for (const y of [0.38, 0.44, 0.5]) L([[0.12, y], [0.143, y + 0.01], [0.143, y + 0.035], [0.12, y + 0.045]], teal);
  L([[0.11, 0.55], [0.13, 0.58], [0.19, 0.74], [0.205, 0.76], [0.205, 0.8], [0.185, 0.81], [0.17, 0.77], [0.1, 0.6]], orange).material = Object.assign(orange.clone(), { side: T.DoubleSide }); L([[0, 0.62], [0.12, 0.64]], new T.MeshBasicMaterial({ color: 0x14203a, side: T.DoubleSide }));
  add(cyl(0.075, 0.26), new T.MeshPhysicalMaterial({ color: 0x57b9c9, roughness: 0.05, clearcoat: 1, emissive: 0x1c7f92, emissiveIntensity: 0.35 }), -0.03, 0.2, -0.16, gun, Math.PI / 2); for (const z of [-0.04, -0.28]) add(cyl(0.087, 0.04), navy, -0.03, 0.2, z, gun, Math.PI / 2);
  add(rb(0.085, 0.24, 0.1, 0.04), navy, 0, -0.24, -0.06, gun, 0.25); add(new T.SphereGeometry(0.028, 16, 12), yellow, -0.165, 0.03, -0.2, gun); gun.traverse((o) => { o.castShadow = false; });
}

// ── 操作
let yaw = 0, pitch = -0.13, ty = 0, tp = -0.13, drag: [number, number, number] | null = null; const ray = new T.Raycaster();
const size = () => { const a = innerWidth / innerHeight; gl.setSize(innerWidth, innerHeight, false); cam.aspect = a; cam.fov = a < 0.8 ? 74 : 56; cam.updateProjectionMatrix(); const n = Math.min(1, a / 1.3); gun.position.set(0.17 + 0.3 * n, -0.37, -0.62); gun.rotation.set(0.13, 0.24, 0.03); gun.scale.setScalar(0.6 * (0.75 + 0.25 * n)); }; addEventListener('resize', size); size();
canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY, 0]; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag[0], dy = e.clientY - drag[1]; drag = [e.clientX, e.clientY, drag[2] + Math.abs(dx) + Math.abs(dy)]; ty = ty + dx * 0.004; tp = T.MathUtils.clamp(tp + dy * 0.003, -0.8, 0.6); });
canvas.addEventListener('pointerup', (e) => { if (drag && drag[2] < 8) { ray.setFromCamera(new T.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), cam); const h = ray.intersectObjects(pets.map((p) => p.body.children[0]), false)[0]; if (h) { const p = pets[h.object.userData.i]; if (!p.jump) p.jv = 5; p.wait = 2; } } drag = null; });
canvas.addEventListener('pointercancel', () => (drag = null));

function step(dt: number, t: number) {
  time.value = CALM ? 0 : t; yaw += (ty - yaw) * Math.min(1, dt * 12); pitch += (tp - pitch) * Math.min(1, dt * 12); cam.position.set(0, 1.62 + (CALM ? 0 : Math.sin(t * 1.3) * 0.008), 0); cam.rotation.set(pitch, yaw, 0); gun.rotation.z = 0.03 + Math.sin(t * 1.3) * 0.006 + (ty - yaw) * 0.15;
  for (const b of boxes) { const k = (b.userData.o + (CALM ? 0 : t * 0.07)) % 1; b.position.set(0, 0.7, 0.05 + k * 4.75); b.scale.setScalar(Math.min(1, k * 14, (1 - k) * 14) || 0.001); } for (const s of spinners) s.rotation.z = CALM ? 0 : t * 1.2;
  pets.forEach((p, i) => {
    const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz), walk = d > 0.08 && !CALM;
    if (walk) { let a = Math.atan2(dx, dz) - p.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); p.yaw += a * Math.min(1, dt * 5); const v = 0.75 * dt; p.x += (dx / d) * v; p.z += (dz / d) * v; } else { p.wait -= dt; let a = Math.atan2(-p.x, -p.z) * (i < 5 ? 1 : 0.6) - p.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); p.yaw += a * Math.min(1, dt * 2); if (p.wait < 0) { p.wait = R(6, 2); if (i >= 5) for (let q = 0; q < 8; q++) { const x = p.x + R(2.4, -2.4), z = p.z + R(2.4, -2.4); if (yard(x, z) < -0.7 && z < -6.4 && !blocked(x, z) && pets.every((o) => o === p || Math.hypot(o.tx - x, o.tz - z) > 1.1)) { p.tx = x; p.tz = z; break; } } } }
    p.hop = (p.hop + dt * (walk ? 2.4 : 0.55) * p.rate) % 1; let y = 0, sq = 0; if (walk) { y = Math.sin(p.hop * Math.PI) * 0.22; sq = Math.cos(p.hop * Math.PI * 2) * -0.09; } else if (!CALM) sq = Math.sin(p.hop * Math.PI * 2) * 0.022;
    if (p.jv || p.jump > 0) { p.jump += p.jv * dt; p.jv -= 15 * dt; sq = T.MathUtils.clamp(Math.abs(p.jv) * 0.035 - 0.03, -0.1, 0.14); p.body.rotation.y += dt * 9.5; if (p.jump <= 0) { p.jump = p.jv = 0; p.body.rotation.y = 0; } }
    p.body.scale.set(1 - sq * 0.6, 1 + sq, 1 - sq * 0.6); p.body.rotation.z = walk ? Math.sin(p.hop * Math.PI * 2) * 0.07 : 0; p.g.position.set(p.x, y + p.jump, p.z); p.g.rotation.y = p.yaw;
    p.blink -= dt; if (p.blink < 0) p.blink = R(5, 1.8); const e = p.blink < 0.13 ? 0.1 : 1; for (const o of p.eyes) o.scale.y = e;
  });
}
let last = performance.now(), T0 = last; function loop(n: number) { const dt = Math.min(0.05, (n - last) / 1000); last = n; step(dt, (n - T0) / 1000 + 3); gl.render(scene, cam); requestAnimationFrame(loop); } requestAnimationFrame(loop);
Object.assign(window, { __info: () => gl.info.render });

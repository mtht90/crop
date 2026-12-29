import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import raw from './creatures.json';

const TOUCH = matchMedia('(pointer: coarse)').matches, CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
let seed = 7; const R = (a = 1, b = 0) => { seed = (seed * 16807) % 2147483647; return b + (seed / 2147483647) * (a - b); };
const canvas = document.getElementById('c') as HTMLCanvasElement;
const gl = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
gl.setPixelRatio(Math.min(devicePixelRatio, TOUCH ? 1.75 : 2)); gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFShadowMap;
gl.toneMapping = T.NeutralToneMapping; gl.toneMappingExposure = 1.02;
const scene = new T.Scene(), cam = new T.PerspectiveCamera(58, 1, 0.05, 400); cam.rotation.order = 'YXZ'; scene.add(cam);
scene.fog = new T.Fog(0xaee2ff, 38, 150);

// ── 空と光
const sunDir = new T.Vector3(-0.55, 0.75, 0.48).normalize();
const skyMat = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: { s: { value: sunDir } }, vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: 'varying vec3 d;uniform vec3 s;void main(){vec3 n=normalize(d);float h=clamp(n.y,0.,1.);vec3 c=mix(vec3(.60,.88,1.),vec3(.06,.36,.92),pow(h,.55));c=mix(c,vec3(.93,.98,1.),exp(-h*16.)*.75);c+=vec3(1.,.85,.5)*pow(max(dot(n,s),0.),60.)*.5;if(n.y<0.)c=mix(c,vec3(.33,.56,.14),clamp(-n.y*6.,0.,1.));gl_FragColor=vec4(c,1.);\n#include <colorspace_fragment>\n}' });
const sky = new T.Mesh(new T.SphereGeometry(300, 32, 20), skyMat); scene.add(sky);
{ // 映り込み用: 空+まるい窓のような明るい面(ツヤが出る)
  const e = new T.Scene(); e.add(new T.Mesh(new T.SphereGeometry(50, 32, 20), skyMat)); const p = new T.Mesh(new T.PlaneGeometry(26, 26), new T.MeshBasicMaterial({ color: new T.Color(9, 8.6, 7.8), side: T.DoubleSide })); p.position.copy(sunDir).multiplyScalar(32); p.lookAt(0, 0, 0); e.add(p);
  scene.environment = new T.PMREMGenerator(gl).fromScene(e, 0.02, 0.1, 100).texture; scene.environmentIntensity = 0.42;
}
const sun = new T.DirectionalLight(0xfff0cf, 2.75); sun.castShadow = true; sun.shadow.mapSize.setScalar(TOUCH ? 1536 : 3072); Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -13, near: 1, far: 80 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.035; sun.shadow.radius = 3; sun.position.copy(sunDir).multiplyScalar(40).add(new T.Vector3(0, 0, -8)); sun.target.position.set(0, 0, -8); scene.add(sun, sun.target);
scene.add(new T.HemisphereLight(0xbfe6ff, 0x86a83c, 0.6));

// ── 地面(手前は踏みならした土、まわりは草)
const yard = (x: number, z: number) => { const a = Math.atan2(z + 7, x); return Math.hypot(x / 1.35, z + 7) - 6.2 - Math.sin(a * 3) * 0.5 - Math.sin(a * 7 + 1) * 0.22; };
const ground = (x: number, z: number) => { const d = Math.max(0, Math.hypot(x, z + 7) - 11); return Math.sin(x * 0.11 + 1) * Math.cos(z * 0.09) * Math.min(3.4, d * 0.13) + Math.min(9, d * d * 0.0026); };
const GA = new T.Color(0x4fae1e), GB = new T.Color(0x9bd531), DA = new T.Color(0xc58a4c), DB = new T.Color(0xe0ab68), tc = new T.Color(), tc2 = new T.Color();
const gcol = (x: number, z: number, o = tc) => { const n = 0.5 + 0.5 * Math.sin(x * 0.45 + Math.sin(z * 0.6) * 1.3) * Math.cos(z * 0.37 + x * 0.1); return o.copy(GA).lerp(GB, n * 0.75); };
{
  const g = new T.PlaneGeometry(200, 200, 260, 260).rotateX(-Math.PI / 2), p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { // 中央ほど細かい格子にする
    const u = p.getX(i) / 100, v = p.getZ(i) / 100, x = 100 * u * (0.22 + 0.78 * u * u), z = 100 * v * (0.22 + 0.78 * v * v) - 7, d = yard(x, z); p.setXYZ(i, x, ground(x, z), z);
    gcol(x, z); const n = 0.5 + 0.5 * Math.sin(x * 1.9 + z * 0.7) * Math.sin(z * 1.6 - x * 0.5); tc2.copy(DA).lerp(DB, n); tc.lerp(tc2, T.MathUtils.smoothstep(-d, -0.35, 0.35)); tc.toArray(c, i * 3);
  }
  g.setAttribute('color', new T.BufferAttribute(c, 3)); g.computeVertexNormals(); const m = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.5 })); m.receiveShadow = true; scene.add(m);
}
const time = { value: 0 };
const windy = (m: T.MeshStandardMaterial, amt: string) => { m.onBeforeCompile = (s) => { s.uniforms.uT = time; s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvec4 wp=instanceMatrix*vec4(0.,0.,0.,1.);float w=sin(uT*1.6+wp.x*.6+wp.z*.45)+.4*sin(uT*3.7+wp.x*2.1);transformed.x+=w*${amt};`); }; return m; };
const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), V = new T.Vector3(), S = new T.Vector3();
{ // 草: 根元は濃く先は明るい、上向きの法線でふんわり見せる
  const g = new T.BufferGeometry(); const w = 0.045, pos = [-w, 0, 0, w, 0, 0, -w * 0.75, 0.5, 0.05, w * 0.75, 0.5, 0.05, 0, 1, 0.2], col = [0.55, 0.62, 0.5, 0.55, 0.62, 0.5, 1, 1, 0.9, 1, 1, 0.9, 1.45, 1.35, 1];
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(Array(5).fill([0, 1, 0.12]).flat(), 3)); g.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]);
  const N = TOUCH ? 26000 : 62000, m = new T.InstancedMesh(g, windy(new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.8, envMapIntensity: 0.4 }), 'position.y*position.y*.07'), N); let k = 0;
  while (k < N) { const a = R(Math.PI * 2), r = 4 + 40 * R() ** 1.5, x = Math.cos(a) * r, z = Math.sin(a) * r - 7, d = yard(x, z); if (d < R(0.5, -0.25) || z > 6 || Math.hypot(x, z) < 2.6) continue; const h = R(0.42, 0.2) * Math.min(1, 0.45 + Math.max(0, d) * 0.4) * (1 + r * 0.012); m.setMatrixAt(k, M.compose(V.set(x, ground(x, z) - 0.02, z), Q.setFromEuler(E.set(R(0.3, -0.3), R(6.3), 0)), S.set(1 + r * 0.05, h, 1))); m.setColorAt(k, gcol(x, z).multiplyScalar(R(1.25, 0.92))); k++; }
  m.receiveShadow = true; m.frustumCulled = false; scene.add(m);
}
// ── 葉っぱを球の表面に敷きつめた木
{
  const leaf = new T.BufferGeometry(); leaf.setAttribute('position', new T.Float32BufferAttribute([0, -0.5, 0, 0.3, 0, 0.08, 0, 0.55, 0, -0.3, 0, 0.08], 3)); leaf.setAttribute('normal', new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); leaf.setIndex([0, 1, 2, 0, 2, 3]);
  const spots: [number, number, number, number][] = [[-11, -15, 1.25, 0x58b524], [-17, -9, 1.5, 0x3f9f2a], [12.5, -17, 1.35, 0x6cc02c], [18, -11, 1.6, 0x49a82a], [-7, -26, 1.6, 0x7fca30], [5, -29, 1.9, 0x4eab26], [-25, -24, 2.1, 0x67b92e], [27, -28, 2.2, 0x3f9f2a], [15, -34, 1.7, 0xffa3bd], [-16, -36, 2, 0xffa3bd]];
  const per = TOUCH ? 900 : 1800, m = new T.InstancedMesh(leaf, windy(new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 0.65, envMapIntensity: 0.5 }), '.05'), spots.length * per);
  // 裏向きの葉も球の外向きの法線で照らす → 綿のような丸い陰影
  const bark = new T.MeshStandardMaterial({ color: 0x9a5f36, roughness: 0.85 }), core = new T.MeshStandardMaterial({ roughness: 1 }); let k = 0; const up = new T.Vector3(0, 0, 1), n = new T.Vector3();
  for (const [x, z, s, hex] of spots) {
    const y = ground(x, z), pts = [[0, 0, -0.45].map((r, i) => new T.Vector2([0.55, 0.3, 0.7][i], i * 1.3 + r))].flat(); const tr = new T.Mesh(new T.LatheGeometry([new T.Vector2(0.62, 0), new T.Vector2(0.38, 0.35), new T.Vector2(0.28, 1.2), new T.Vector2(0.34, 2.3)], 14), bark); void pts; tr.position.set(x, y - 0.1, z); tr.scale.setScalar(s); tr.castShadow = true; scene.add(tr);
    const balls = [[0, 3.1, 0, 1.35], [1, 2.55, 0.3, 0.95], [-1, 2.65, 0.1, 1], [0.2, 2.5, 0.95, 0.9], [-0.1, 4, -0.1, 0.95], [0.1, 2.7, -0.9, 0.95]];
    for (const [a, b, c, r] of balls) { const o = new T.Mesh(new T.SphereGeometry(r * 0.88, 16, 12), new T.MeshStandardMaterial({ color: new T.Color(hex).multiplyScalar(0.42), roughness: 1 })); o.position.set(x + a * s, y + b * s, z + c * s); o.scale.setScalar(s); o.castShadow = true; scene.add(o); } void core;
    for (let i = 0; i < per; i++) { const [a, b, c, r] = balls[Math.floor(R(balls.length))]; n.set(R(1, -1), R(1, -1), R(1, -1)).normalize(); V.set(x + (a + n.x * r) * s, y + (b + n.y * r) * s, z + (c + n.z * r) * s); Q.setFromUnitVectors(up, n).multiply(new T.Quaternion().setFromEuler(E.set(R(0.5, -0.5), R(0.5, -0.5), R(6.3)))); m.setMatrixAt(k, M.compose(V, Q, S.setScalar(R(0.5, 0.3) * s))); tc.setHex(hex).multiplyScalar(R(1.15, 0.8) * (0.8 + 0.3 * n.y + (b - 2.5) * 0.06)); m.setColorAt(k++, tc); }
  }
  m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; scene.add(m);
}
// ── 雲
{ const m = new T.InstancedMesh(new T.SphereGeometry(1, 20, 14), new T.MeshStandardMaterial({ color: 0xffffff, roughness: 1, fog: false, emissive: 0x9fcdf0, emissiveIntensity: 0.42 }), 70); let k = 0;
  for (const [a, y, s] of [[-0.62, 42, 6], [-0.12, 55, 5], [0.38, 40, 7], [0.95, 52, 6], [-1.2, 50, 7], [2.2, 46, 7], [3.3, 50, 8]]) for (let i = 0; i < 10; i++) { const t = (i - 4.5) / 4.5, r = s * (1.15 - Math.abs(t) * 0.6) * R(1.15, 0.6), w = t * s * 1.9, x = Math.sin(a) * 150 + Math.cos(a) * w, z = -Math.cos(a) * 150 + Math.sin(a) * w; m.setMatrixAt(k++, M.compose(V.set(x, y + r * 0.45, z), Q.identity(), S.set(r, r * 0.78, r))); } m.frustumCulled = false; scene.add(m); }

// ── 機械とベルトコンベア
const paint = (c: number, rough = 0.32, o: T.MeshPhysicalMaterialParameters = {}) => new T.MeshPhysicalMaterial({ color: c, roughness: rough, clearcoat: 0.6, clearcoatRoughness: 0.18, ...o });
const cream = paint(0xfff3df), orange = paint(0xff6a13), teal = paint(0x12b3a6), navy = paint(0x27335c, 0.4), steel = new T.MeshStandardMaterial({ color: 0xc6d0dc, metalness: 0.85, roughness: 0.28 }), yellow = paint(0xffc21c), rubber = new T.MeshStandardMaterial({ color: 0x2b3044, roughness: 0.75 });
const add = (g: T.BufferGeometry, m: T.Material, x: number, y: number, z: number, p: T.Object3D, rx = 0, ry = 0, rz = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
const rb = (w: number, h: number, d: number, r = 0.08) => new RoundedBoxGeometry(w, h, d, 5, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
const cyl = (r: number, h: number, r2 = r) => { const b = Math.min(0.05, r * 0.3, h * 0.3); return new T.LatheGeometry([[0, -h / 2], [r - b, -h / 2], [r - b * 0.3, -h / 2 + b * 0.3], [r, -h / 2 + b], [r2, h / 2 - b], [r2 - b * 0.3, h / 2 - b * 0.3], [r2 - b, h / 2], [0, h / 2]].map(([a, c]) => new T.Vector2(a, c)), 36); };
const boxes: T.Object3D[] = []; const spinners: T.Object3D[] = [];
{
  const F = new T.Group(); F.position.set(3.7, 0, -10.6); F.rotation.y = -0.42; scene.add(F);
  add(rb(3.5, 0.35, 2.5, 0.14), navy, 0, 0.17, 0, F); add(rb(3.2, 2.2, 2.1, 0.42), cream, 0, 1.42, 0, F); add(rb(3.3, 0.5, 2.2, 0.22), orange, 0, 0.72, 0, F); add(rb(2.3, 0.42, 1.6, 0.2), orange, -0.2, 2.62, 0, F);
  add(new T.TorusGeometry(0.62, 0.11, 18, 48), orange, -0.75, 1.72, 1.04, F); const glass = new T.MeshPhysicalMaterial({ color: 0x63dcff, roughness: 0.05, metalness: 0, clearcoat: 1, emissive: 0x0a6d9a, emissiveIntensity: 0.5 }); const w = add(new T.SphereGeometry(0.6, 32, 20), glass, -0.75, 1.72, 1.0, F); w.scale.z = 0.28;
  add(rb(1.05, 0.72, 0.12, 0.09), navy, 0.78, 1.82, 1.04, F); [0xff4f5e, 0xffc21c, 0x37d67a].forEach((c, i) => add(new T.SphereGeometry(0.1, 20, 14), paint(c, 0.15, { emissive: c, emissiveIntensity: 0.35 }), 0.48 + i * 0.3, 1.98, 1.11, F)); [0.5, 0.78, 1.06].forEach((x, i) => add(rb(0.2, 0.12 + i * 0.05, 0.05, 0.03), [teal, yellow, orange][i], x, 1.68, 1.12, F));
  // じょうご
  const hop = add(new T.LatheGeometry([[0.36, 0], [0.42, 0.25], [0.95, 0.95], [1.02, 1.0], [1.04, 1.1], [0.96, 1.12], [0.88, 1.02], [0.34, 0.3]].map(([a, b]) => new T.Vector2(a, b)), 40), teal, -0.2, 2.78, 0, F); (hop.material as T.Material).side = T.DoubleSide;
  // 煙突と曲がったパイプ
  add(cyl(0.17, 1.5), steel, 1.2, 3.1, -0.5, F); add(cyl(0.25, 0.22), orange, 1.2, 3.8, -0.5, F);
  add(new T.TubeGeometry(new T.CatmullRomCurve3([[-1.5, 1.9, -0.3], [-2.2, 2.0, -0.3], [-2.45, 1.5, -0.3], [-2.45, 0.1, -0.3]].map((p) => new T.Vector3(...p))), 40, 0.19, 18), yellow, 0, 0, 0, F); for (const y of [0.35, 1.3]) add(cyl(0.25, 0.14), navy, -2.45, y, -0.3, F); 
  const gear = new T.Group(); gear.position.set(1.66, 1.5, 0.1); gear.rotation.y = Math.PI / 2; F.add(gear); add(cyl(0.42, 0.16), yellow, 0, 0, 0, gear, Math.PI / 2); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; add(rb(0.2, 0.2, 0.15, 0.05), yellow, Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0, gear, 0, 0, a); } add(cyl(0.15, 0.22), navy, 0, 0, 0, gear, Math.PI / 2); spinners.push(gear);
  // ベルト(機械の正面から手前へ)
  const B = new T.Group(); B.position.set(-0.75, 0, 1); F.add(B); add(rb(1.15, 0.7, 0.3, 0.12), navy, 0, 0.78, 0.05, B);
  const LB = 5; add(rb(0.86, 0.16, LB, 0.08), rubber, 0, 0.62, LB / 2, B); for (const s of [-1, 1]) { add(rb(0.14, 0.3, LB + 0.1, 0.07), orange, s * 0.5, 0.62, LB / 2, B); for (const z of [0.7, 2.6, 4.5]) { add(cyl(0.07, 0.5), steel, s * 0.45, 0.25, z, B); add(cyl(0.13, 0.08), navy, s * 0.45, 0.04, z, B); } }
  const cols = [0xff5d8f, 0x19c9b5, 0xffc21c, 0x8a5cf0]; for (let i = 0; i < 5; i++) { const g = new T.Group(); add(rb(0.5, 0.42, 0.5, 0.06), paint(cols[i % 4], 0.35), 0, 0.21, 0, g); add(rb(0.12, 0.44, 0.52, 0.03), cream, 0, 0.21, 0, g); g.userData.o = i / 5; B.add(g); boxes.push(g); } B.userData.L = LB;
  // 出荷台に積まれた箱
  const P = new T.Group(); P.position.set(-1.9, 0, 4.9); F.add(P); const wood = new T.MeshStandardMaterial({ color: 0xd59a5b, roughness: 0.7 }); for (let i = 0; i < 5; i++) add(rb(1.7, 0.08, 0.26, 0.03), wood, 0, 0.22, (i - 2) * 0.33, P); for (const x of [-0.7, 0, 0.7]) add(rb(0.14, 0.18, 1.6, 0.03), wood, x, 0.09, 0, P);
  [[-0.5, 0, -0.4], [0.05, 0, -0.45], [0.58, 0, -0.38], [-0.48, 0, 0.2], [0.1, 0, 0.15], [-0.22, 1, -0.38], [0.34, 1, -0.36], [0.05, 2, -0.4]].forEach(([x, l, z], i) => { const g = new T.Group(); add(rb(0.5, 0.42, 0.5, 0.06), paint(cols[(i * 3) % 4], 0.35), 0, 0.21, 0, g); add(rb(0.12, 0.44, 0.52, 0.03), cream, 0, 0.21, 0, g); g.position.set(x, 0.26 + l * 0.43, z); g.rotation.y = R(0.2, -0.2); P.add(g); });
}
// ── 柵・石・花
{
  const wood = new T.MeshStandardMaterial({ color: 0xf2dcb8, roughness: 0.6 }), parts: T.BufferGeometry[] = []; const put = (g: T.BufferGeometry, x: number, y: number, z: number, ry: number, rz = 0) => parts.push(g.applyMatrix4(M.compose(V.set(x, y, z), Q.setFromEuler(E.set(0, ry, rz)), S.set(1, 1, 1))));
  const pts: [number, number][] = []; for (let i = 0; i <= 13; i++) { const a = Math.PI + (i / 13) * Math.PI; pts.push([Math.cos(a) * 11.4, Math.sin(a) * 8.6 - 7.6]); }
  pts.forEach(([x, z], i) => { put(rb(0.24, 1.25, 0.24, 0.08), x, ground(x, z) + 0.5, z, 0.3 * i); if (!i) return; const [a, b] = pts[i - 1], l = Math.hypot(x - a, z - b), ry = -Math.atan2(z - b, x - a), rz = Math.atan2(ground(x, z) - ground(a, b), l); for (const h of [0.42, 0.84]) put(rb(l + 0.1, 0.16, 0.09, 0.04), (x + a) / 2, (ground(x, z) + ground(a, b)) / 2 + h, (z + b) / 2, ry, rz); });
  add(mergeGeometries(parts), wood, 0, 0, 0, scene);
  const st = new T.MeshStandardMaterial({ color: 0xaab4c4, roughness: 0.75 }); for (const [x, z, s] of [[-7.6, -4.4, 0.6], [-8.3, -5.1, 0.36], [8.7, -6.4, 0.7], [7.9, -5.7, 0.33], [-4.8, -14.4, 0.6]]) { const g = new T.IcosahedronGeometry(s, 4), p = g.attributes.position; for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i); const k = 1 + 0.13 * Math.sin(V.x * 5 / s + x) * Math.sin(V.z * 4 / s) + 0.08 * Math.sin(V.y * 7 / s); p.setXYZ(i, V.x * k * 1.2, V.y * k * 0.8, V.z * k); } g.computeVertexNormals(); add(g, st, x, ground(x, z) + s * 0.25, z, scene); }
  const pet = new T.SphereGeometry(0.06, 10, 8), fg = mergeGeometries([...Array.from({ length: 5 }, (_, i) => pet.clone().scale(1, 0.4, 1).translate(Math.cos(i * 1.257) * 0.075, 0, Math.sin(i * 1.257) * 0.075))]), n = 240, a = new T.InstancedMesh(fg, new T.MeshStandardMaterial({ roughness: 0.5 }), n), b = new T.InstancedMesh(new T.SphereGeometry(0.045, 10, 8), new T.MeshStandardMaterial({ color: 0xffc21c, roughness: 0.5 }), n); let k = 0;
  while (k < n) { const c = Math.floor(k / 8), ca = c * 2.4, cr = 9 + (c * 1.13) % 14, x = Math.cos(ca) * cr + R(1.3, -1.3), z = Math.sin(ca) * cr - 7 + R(1.3, -1.3); if (yard(x, z) < 0.4 || z > 3) { V.set(0, -9, 0); } else V.set(x, ground(x, z) + R(0.42, 0.28), z); M.compose(V, Q.setFromEuler(E.set(R(0.5, -0.1), 0, R(0.3, -0.3))), S.setScalar(R(1.5, 1))); a.setMatrixAt(k, M); a.setColorAt(k, tc.setHex([0xffffff, 0xff7fb0, 0xffe25a, 0xb78bff][c % 4])); V.y += 0.035; b.setMatrixAt(k, M.compose(V, Q, S)); k++; } a.frustumCulled = b.frustumCulled = false; scene.add(a, b);
}

// ── 生き物
type Mesh = { p: string; n: string; c: string; i: string }; type Rec = Mesh & { eye: number[]; mouth: [number, number, number, string] | null; lo: Mesh };
const by = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
const geo = (r: Mesh) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(Float32Array.from(new Int16Array(by(r.p)), (v) => v / 12000), 3)); g.setAttribute('normal', new T.BufferAttribute(new Int8Array(by(r.n)), 3, true)); g.setAttribute('color', new T.BufferAttribute(new Uint16Array(by(r.c)), 3, true)); g.setIndex(new T.BufferAttribute(new Uint16Array(by(r.i)), 1)); return g; };
const skin = new T.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new T.Color(0.5, 0.42, 0.4) });
const black = new T.MeshPhysicalMaterial({ color: 0x1a1220, roughness: 0.08, clearcoat: 1 }), white = new T.MeshBasicMaterial({ color: 0xffffff }), lip = new T.MeshStandardMaterial({ color: 0x5b2436, roughness: 0.5 });
const ball = new T.SphereGeometry(1, 24, 18);
const arc = (w: number) => new T.TubeGeometry(new T.CatmullRomCurve3([-1, -0.5, 0, 0.5, 1].map((t) => new T.Vector3((t * w) / 2, (t * t - 1) * w * 0.28, -Math.abs(t) * w * 0.1))), 16, Math.min(0.017, w * 0.13), 8);
const kinds = Object.fromEntries(Object.entries(raw as unknown as Record<string, Rec>).map(([k, r]) => [k, { r, hi: geo(r), lo: geo(r.lo) }]));
interface Pet { g: T.Group; body: T.Group; eyes: T.Group[]; x: number; z: number; yaw: number; tx: number; tz: number; hop: number; rate: number; wait: number; blink: number; jump: number; jv: number; s: number }
const pets: Pet[] = [];
function pet(kind: string, x: number, z: number, yaw: number, s: number, hi: boolean) {
  const { r, hi: H, lo } = kinds[kind], g = new T.Group(), body = new T.Group(); g.add(body); scene.add(g); const m = new T.Mesh(hi ? H : lo, skin); m.castShadow = m.receiveShadow = true; m.userData.i = pets.length; body.add(m);
  const [ex, ey, ez, er] = r.eye, eyes = [-1, 1].map((d) => { const e = new T.Group(); e.position.set(d * ex, ey, ez - er * 0.12); e.rotation.y = d * 0.32; const a = new T.Mesh(ball, black); a.scale.set(er * 0.92, er * 1.12, er * 0.5); const h = new T.Mesh(ball, white); h.scale.setScalar(er * 0.32); h.position.set(-er * 0.28 - d * er * 0.1, er * 0.42, er * 0.4); const h2 = new T.Mesh(ball, white); h2.scale.setScalar(er * 0.15); h2.position.set(er * 0.3 - d * er * 0.1, -er * 0.4, er * 0.42); e.add(a, h, h2); body.add(e); return e; });
  if (r.mouth) { const [my, mz, mw, t] = r.mouth; for (const o of t === 'w' ? [-0.5, 0.5] : [0]) { const q = new T.Mesh(arc(mw), lip); q.position.set(o * mw, my, mz + 0.004); body.add(q); } }
  pets.push({ g, body, eyes, x, z, yaw, tx: x, tz: z, hop: R(1), rate: R(1.25, 0.9), wait: R(5, 1), blink: R(4), jump: 0, jv: 0, s }); g.scale.setScalar(s);
}
// 手前に5種類、奥に群れ
pet('bunny', -0.75, -3.9, 0.12, 0.82, true); pet('chick', 0.85, -4.3, -0.2, 0.74, true); pet('frog', -2.35, -5, 0.4, 0.8, true); pet('calf', 2.35, -5.4, -0.45, 0.86, true); pet('mush', 0.05, -5.9, 0.02, 0.84, true);
{ const names = Object.keys(kinds); for (let i = 0; i < (TOUCH ? 13 : 20); i++) { let x = 0, z = 0; for (let t = 0; t < 60; t++) { x = R(5.5, -7); z = R(-6.6, -13.2); if (yard(x, z) < -0.7 && !blocked(x, z) && pets.every((p) => Math.hypot(p.x - x, p.z - z) > 1.15)) break; } pet(names[i % 5], x, z, R(1.4, -1.4), R(0.82, 0.66), false); } }
function blocked(x: number, z: number) { const dx = x - 3.7, dz = z + 10.6, c = Math.cos(-0.42), s = Math.sin(-0.42), a = dx * c - dz * s, b = dx * s + dz * c; return a > -3.4 && a < 2.4 && b > -1.8 && b < 6.6; }

// ── 手に持つ吸い込み機
const gun = new T.Group(); cam.add(gun);
{
  const L = (p: number[][], m: T.Material, z = 0) => add(new T.LatheGeometry(p.map(([a, b]) => new T.Vector2(a, b)), 40), m, 0, 0, z, gun, -Math.PI / 2);
  L([[0, 0], [0.13, 0], [0.165, 0.03], [0.17, 0.08], [0.17, 0.3], [0.15, 0.34], [0.11, 0.36]], orange); L([[0.125, 0.34], [0.125, 0.56]], cream); for (const y of [0.38, 0.44, 0.5]) L([[0.12, y], [0.143, y + 0.01], [0.143, y + 0.035], [0.12, y + 0.045]], teal);
  L([[0.11, 0.55], [0.13, 0.58], [0.19, 0.74], [0.205, 0.76], [0.205, 0.8], [0.185, 0.81], [0.17, 0.77], [0.1, 0.6]], orange).material = Object.assign(orange.clone(), { side: T.DoubleSide }); L([[0, 0.62], [0.12, 0.64]], new T.MeshBasicMaterial({ color: 0x14203a, side: T.DoubleSide }));
  add(cyl(0.075, 0.26), new T.MeshPhysicalMaterial({ color: 0x7af0e0, roughness: 0.05, clearcoat: 1, emissive: 0x13b6a6, emissiveIntensity: 0.35 }), -0.03, 0.2, -0.16, gun, Math.PI / 2); for (const z of [-0.04, -0.28]) add(cyl(0.087, 0.04), navy, -0.03, 0.2, z, gun, Math.PI / 2);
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

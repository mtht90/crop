import * as THREE from 'three';
import type { Assets } from './assets';
import type { CropView } from './crops';
import { U } from './foliage';
import type { Look, Plant } from './genes';
import { cx, cz, type Game } from './state';
import { LAB, height } from './world';

type V = THREE.Vector3;
/** 見ている物。鉢 / 花だんの株 / 落とした株 / 顕微鏡 / 黒板 */
export type Spot = { k: 'pot' | 'bed' | 'loose' | 'scope' | 'board'; i: number };
type Show = { id: number; key: string; o: THREE.Group; s: number };
/** 鉢の場所。はじめの6つは左の棚、あとの6つは右の棚と奥 */
const POT: [number, number][] = [[-2.6, 0.75], [-2.6, 0.05], [-2.6, -0.65], [-2.6, -1.35], [-2.6, -2.05], [-2.6, -2.75], [2.58, -0.65], [2.58, -1.35], [2.58, -2.05], [2.58, -2.75], [-2.6, 1.45], [-2.6, 2.15]];
/** 花だんのまんなかと、土の高さ / 棚の高さ / 床の高さ */
const BED = { x: 0, y: 0.31, z: -2.04 }, SHELF = 0.475, FLOOR = 0.06, TOP = 0.99;
/** 黒板の向きと場所 */
const BOARD = { x: -1.42, z: 3.5, ry: Math.PI / 2 + 0.3 }, DESK = { x: 0.35, z: 3.75 };
const WARM = new THREE.Color('#c98a4a'), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
/** 花だんの i 番目(全部で n 株)の場所 */
const seat = (i: number, n: number): [number, number] => { const r = 0.98 * Math.sqrt((i + 0.5) / n), a = i * 2.399 + 0.4; return [BED.x + Math.cos(a) * r, BED.z + Math.sin(a) * r]; };

/** ビニールのうしろの景色。ビニールをかく直前の画面をうつしとって、ぼかして使う */
const BACK = { value: null as THREE.Texture | null }, SIZE = { value: new THREE.Vector2(1, 1) }, buf = new THREE.Vector2();
const grab = (r: THREE.WebGLRenderer) => {
  r.getDrawingBufferSize(buf); let t = BACK.value as THREE.FramebufferTexture | null; if (!t || !SIZE.value.equals(buf)) { t?.dispose(); t = new THREE.FramebufferTexture(buf.x, buf.y); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; BACK.value = t; SIZE.value.copy(buf); } r.copyFramebufferToTexture(t);
  // ぼかしに使う縮小版は、自分で作る(three はここでは作らない)
  const gl = r.getContext(); r.state.bindTexture(gl.TEXTURE_2D, (r.properties.get(t) as { __webglTexture: WebGLTexture }).__webglTexture); gl.generateMipmap(gl.TEXTURE_2D); r.state.unbindTexture();
};
function frost(m: THREE.MeshPhongMaterial) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uBack = BACK; s.uniforms.uSize = SIZE; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uBack; uniform vec2 uSize;').replace('#include <dithering_fragment>', `#include <dithering_fragment>
      { vec2 p = gl_FragCoord.xy / uSize, e = vec2(uSize.y / uSize.x, 1.) * (.026 / (1. + length(vViewPosition) * .16)); p += normal.xy * e * .5; vec3 b = vec3(0.); float lod = max(0., log2(e.y * uSize.y * .42));
        for (int i = 0; i < 12; i++) { float r = sqrt((float(i) + .5) / 12.), a = float(i) * 2.39996; b += textureLod(uBack, p + vec2(cos(a), sin(a)) * r * e, lod).rgb; }
        gl_FragColor = vec4(mix(b / 12., gl_FragColor.rgb, diffuseColor.a), 1.); }`);
  };
}
/** ビニールのにごりと、しわの模様(1枚が2m四方。つなぎ目なし) */
function film() {
  const S = 512, c = document.createElement('canvas'), k = c.getContext('2d')!; c.width = c.height = S; k.fillStyle = 'rgba(255, 255, 255, .47)'; k.fillRect(0, 0, S, S); let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; k.lineCap = 'round';
  const line = (n: number, w: number, a: number, l: number) => { for (let i = 0; i < n; i++) { const x = rnd() * S, y = rnd() * S, t = rnd() * 0.9 - 0.45 + (rnd() < 0.2 ? 1.4 : 0), q = l * (0.5 + rnd()), dx = Math.sin(t) * q, dy = Math.cos(t) * q, b = (rnd() - 0.5) * q * 0.3; const W = w * (0.5 + rnd()), A = a * (0.4 + rnd()); /* ふちをぼかすため、太さを変えて重ねる */ for (let e = 1; e <= 8; e++) { k.lineWidth = W * e / 8; k.strokeStyle = `rgba(255, 255, 255, ${A / 8})`; for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { k.beginPath(); k.moveTo(x + ox, y + oy); k.quadraticCurveTo(x + ox + dx / 2 + b, y + oy + dy / 2 - b, x + ox + dx, y + oy + dy); k.stroke(); } } } };
  line(30, 48, 0.17, 300); line(15, 13, 0.24, 230); line(5, 5, 0.2, 170); k.filter = 'none'; line(46, 1.2, 0.42, 110);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.5, 0.5); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** 温室と、変わり株の絵。何が起きるかは state.ts が決める */
export class LabView {
  readonly group = new THREE.Group(); private home = new THREE.Group(); private view: CropView; private pots: THREE.Group[] = []; private shown = new Map<string, Show>(); private odd = new Map<number, THREE.Group>(); private flower: THREE.Mesh[]; private clod: THREE.Mesh; private bulbs: THREE.MeshLambertMaterial[] = []; private vinyl!: THREE.MeshPhongMaterial; private lamp = new THREE.PointLight('#ffc27a', 0, 13, 1.4);
  /** 手に持っている株 / 落とした株 */ hand: { q: Plant; from: number } | null = null; private held: THREE.Group | null = null; loose: { q: Plant; o: THREE.Group; p: V; v: V; still: boolean }[] = [];
  /** 黒板の絵(画面の黒板と同じ物) */ readonly chalk = document.createElement('canvas'); private tex: THREE.CanvasTexture; private sway = 0; private swing = new THREE.Vector3();
  constructor(a: Assets, view: CropView) {
    this.view = view; this.flower = a.make('flowers').children as THREE.Mesh[]; const soil = a.tex.soil;
    this.clod = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 2), new THREE.MeshLambertMaterial({ color: '#8a5a38', map: soil })); { const P = this.clod.geometry.attributes.position; for (let i = 0; i < P.count; i++) { v1.fromBufferAttribute(P, i); const k = 1 + 0.16 * Math.sin(v1.x * 31 + 1) * Math.cos(v1.y * 27) + 0.1 * Math.sin(v1.z * 43); P.setXYZ(i, v1.x * k, v1.y * k * 0.85, v1.z * k); } this.clod.geometry.computeVertexNormals(); this.clod.castShadow = true; }
    const H = this.home; H.position.set(LAB.x, height(LAB.x, LAB.z) + FLOOR, LAB.z); H.visible = false; this.group.add(H); const put = (o: THREE.Object3D, x: number, y: number, z: number, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; H.add(o); return o; };
    const lift = (o: THREE.Object3D, r: number, g: number, b: number) => { o.traverse((m) => { if (m instanceof THREE.Mesh) { m.material = (m.material as THREE.MeshLambertMaterial).clone(); (m.material as THREE.MeshLambertMaterial).color.setRGB(r, g, b); } }); return o; };
    put(a.make('house'), 0, 0, 0); put(a.make('bedStone'), BED.x, 0, BED.z);
    // ビニール。白くにごって、向こうがぼんやり透ける。光が当たると、しわが白く光る
    { const g = a.make('glass'), m = new THREE.MeshPhongMaterial({ color: '#f3f8f4', emissive: '#a9bdb4', emissiveIntensity: 0.32, specular: '#ffffff', shininess: 38, map: film(), transparent: true, side: THREE.DoubleSide, forceSinglePass: true }); frost(m); this.vinyl = m; g.traverse((o) => { if (o instanceof THREE.Mesh) { o.material = m; o.castShadow = o.receiveShadow = false; o.renderOrder = 3; o.onBeforeRender = grab; } }); put(g, 0, 0, 0); }
    { const b = a.make('bulbs'); b.traverse((m) => { if (m instanceof THREE.Mesh) { m.material = (m.material as THREE.MeshLambertMaterial).clone(); const k = m.material as THREE.MeshLambertMaterial; k.emissive.set('#ffb45a'); k.emissiveMap = k.map; k.emissiveIntensity = 0; m.castShadow = false; this.bulbs.push(k); } }); put(b, 0, 0, 0); }
    // 床(石だたみのすきまの土)と、花だんの土
    const ground = (r: number[], c: string, y: number) => { const s = new THREE.Shape(r.reduce<THREE.Vector2[]>((l, _, i) => (i % 2 ? l : [...l, new THREE.Vector2(r[i], r[i + 1])]), [])), g = new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), U0 = g.attributes.uv, m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: c, map: soil })); for (let i = 0; i < U0.count; i++) U0.setXY(i, U0.getX(i) * 0.55, U0.getY(i) * 0.55); m.receiveShadow = true; put(m, 0, y, 0); return m; };
    ground([2.9, 3.6, 1.3, 5.2, -1.3, 5.2, -2.9, 3.6, -2.9, -3.6, -1.3, -5.2, 1.3, -5.2, 2.9, -3.6], '#b98a5e', -0.03);
    { const g = new THREE.CylinderGeometry(1.31, 1.31, 0.05, 32, 1), m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: '#6b4327', map: soil })); m.receiveShadow = true; put(m, BED.x, BED.y - 0.03, BED.z); }
    put(lift(a.make('desk'), 1.75, 1.3, 0.95), DESK.x, 0.03, DESK.z, Math.PI / 2); put(lift(a.make('scope'), 1.9, 1.45, 0.8), 0.1, TOP, 3.5, 2.5); put(a.make('dlamp'), 1.0, TOP, 3.7); put(lift(a.make('tubes'), 1.5, 1.5, 1.5), -0.32, TOP, 3.62, 1.7); for (let i = 0; i < 4; i++) put(a.make('dish'), 0.42 + (i % 2) * 0.2, TOP, 3.42 + (i >> 1) * 0.17, i);
    // 黒板。板の面は、手前から光を当ててさがす
    const b = put(a.make('board'), BOARD.x, 0.03, BOARD.z, 0), ray = new THREE.Raycaster(v1.set(5, 1.36, 0.08).clone(), new THREE.Vector3(-1, 0, 0)); b.updateWorldMatrix(true, true); ray.ray.origin.applyMatrix4(b.matrixWorld); const hit = ray.intersectObject(b, true)[0], X = hit ? b.worldToLocal(hit.point.clone()).x : 0.06; b.rotation.y = BOARD.ry - Math.PI / 2;
    this.chalk.width = 1600; this.chalk.height = 1000; this.tex = new THREE.CanvasTexture(this.chalk); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.53, 0.956), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, color: '#dfe6df' })); p.rotation.y = Math.PI / 2; p.position.set(X + 0.012, 1.4, 0.025); b.add(p); { const q = new THREE.Mesh(p.geometry, new THREE.MeshLambertMaterial({ color: '#3d6152', polygonOffset: true, polygonOffsetFactor: -1 })); q.rotation.copy(p.rotation); q.position.copy(p.position); q.position.x -= 0.004; q.scale.set(1.075, 1.095, 1); q.receiveShadow = true; b.add(q); }
    POT.forEach(([x, z], i) => { const o = a.make('pot'), e = new THREE.Mesh(new THREE.CircleGeometry(0.135, 20).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#5a3821', map: soil })); e.position.y = 0.262; o.add(e); put(o, x, SHELF, z, i * 1.7); this.pots.push(o); });
    this.lamp.position.set(0, 2.5, 0.4); this.lamp.visible = false; H.add(this.lamp);
  }
  /** 建っているか */
  get open() { return this.home.visible; }
  build(on: boolean) { this.home.visible = on; this.lamp.visible = on; if (!on) { this.drop(); this.clear(); } }
  /** 黒板を書きなおした */
  redraw() { this.tex.needsUpdate = true; }
  /** 花の咲いた1株の形 / 写真を撮るときにも使う */
  figure(c: number, l: Look, clod = false) {
    const g = new THREE.Group(), geo = this.view.odd(c, l, true), m = new THREE.Mesh(geo, this.view.itemMat); m.castShadow = m.receiveShadow = true; g.add(m); geo.computeBoundingBox(); const top = geo.boundingBox!.max.y;
    const f = new THREE.Group(); for (const p of this.flower) { const q = new THREE.Mesh(p.geometry, p.material); q.castShadow = false; f.add(q); } f.scale.setScalar(0.95); f.position.y = top * 0.93 - 0.16; g.add(f); if (clod) { const k = this.clod.clone(); k.position.y = -0.08; g.add(k); } return g;
  }
  /** 株1つ分を、いまの姿に合わせる */
  private fit(key: string, q: Plant, g: Game, x: number, y: number, z: number, s: number, seen: Set<string>) {
    seen.add(key); let e = this.shown.get(key); const l = g.lookOf(q.c, q.g), k = `${q.id}/${q.c}${l.h}${l.c}${l.k}`;
    if (!e || e.key !== k) { if (e) this.home.remove(e.o); e = { id: q.id, key: k, o: this.figure(q.c, l), s: 0 }; e.o.position.set(x, y, z); e.o.rotation.y = (q.id * 2.4) % 6.28; this.home.add(e.o); this.shown.set(key, e); }
    const t = g.grownUp(q), to = s * (0.16 + 0.84 * t ** 0.8); e.s = to; const hot = key === this.hot ? 1.07 : 1; e.o.scale.setScalar(e.o.scale.x === 1 ? to : e.o.scale.x + (to * hot - e.o.scale.x) * 0.25); e.o.position.set(x, y, z); e.o.children[1].visible = t >= 0.98;
  }
  private hot = '';
  private clear() { for (const e of this.shown.values()) this.home.remove(e.o); this.shown.clear(); }
  /** 落とした株と、持っている株をなくす(夜になった) */
  drop() { for (const q of this.loose) this.group.remove(q.o); this.loose = []; if (this.held) this.group.remove(this.held); this.held = null; this.hand = null; }
  /** 朝になった。畑の変わり株を、並べなおす */
  dawn() { for (const o of this.odd.values()) this.group.remove(o); this.odd.clear(); }
  /** 花粉のついた花を、手に持つ */
  private bloom: THREE.Group | null = null;
  pollen(on: boolean) { if (!on === !this.bloom) return; if (this.bloom) { this.group.remove(this.bloom); this.bloom = null; return; } const f = new THREE.Group(); for (const p of this.flower) f.add(new THREE.Mesh(p.geometry, p.material)); f.scale.setScalar(0.5); this.bloom = f; this.group.add(f); }
  /** 花を持つ場所 */
  wave(cam: THREE.Object3D, k: number) { const b = this.bloom; if (!b) return; b.position.set(0.24 - k * 0.12, -0.34 + k * 0.1 + Math.sin(this.sway * 1.7) * 0.006, -0.62 - k * 0.25).applyMatrix4(cam.matrixWorld); b.quaternion.copy(cam.quaternion); b.rotateZ(-0.2 + k * 0.5); b.rotateX(-0.35 - k * 0.5); }
  /** 畑の変わり株の絵を合わせる */
  field(g: Game) {
    for (const [i, o] of this.odd) if (!g.lab.odd.has(i)) { this.group.remove(o); this.odd.delete(i); }
    for (const [i, gene] of g.lab.odd) if (g.crop[i] >= 0 && !this.odd.has(i)) { this.view.remove(i); const o = this.figure(g.crop[i], g.lookOf(g.crop[i], gene)); o.position.set(cx(i), 0, cz(i)); o.rotation.y = i * 1.7; o.scale.setScalar(g.size(i) * 1.16); this.group.add(o); this.odd.set(i, o); }
  }
  /** 畑の変わり株を引いている */
  tug(i: number, lift: number, shake: number) { const o = this.odd.get(i); if (!o) return false; o.position.y = lift; o.rotation.z = Math.sin(U.time.value * 38) * shake * 0.12; return true; }
  /** 株を手に持つ。from: もとの鉢(100 からは花だん)。なければ -1 */
  take(q: Plant, from: number, g: Game, at: V) { this.hand = { q, from }; this.held = this.figure(q.c, g.lookOf(q.c, q.g), true); this.held.scale.setScalar(0.62); this.held.position.copy(at); this.group.add(this.held); this.swing.set(0, 0, 0); }
  /** 手からはなす。絵も消える */
  free() { const h = this.hand; if (this.held) this.group.remove(this.held); this.held = null; this.hand = null; return h; }
  /** その場に落とす */
  fall(v: V) { if (!this.hand || !this.held) return; this.loose.push({ q: this.hand.q, o: this.held, p: this.held.position.clone(), v: v.clone(), still: false }); this.held = null; this.hand = null; }
  pick(i: number) { const q = this.loose[i]; if (!q) return null; this.loose.splice(i, 1); this.group.remove(q.o); return q; }
  /** 見ている物 */
  look(eye: V, f: V, g: Game, max = 2.7): Spot | null {
    let best = 99, r: Spot | null = null; const H = this.home.position, near = (x: number, y: number, z: number, w: number, s: () => Spot) => { v1.set(x, y, z).sub(eye); const a = v1.dot(f); if (a < 0.15 || a > max) return; const d = v1.addScaledVector(f, -a).length(), e = a * 0.5 + d * 3 - (w > 0.4 ? 0.2 : 0); if (d < w && e < best) { best = e; r = s(); } };
    this.loose.forEach((q, i) => near(q.p.x, q.p.y + 0.2, q.p.z, 0.3, () => ({ k: 'loose', i }))); if (!this.open || Math.hypot(eye.x - LAB.x, eye.z - LAB.z) > 9) return r;
    for (let i = 0; i < g.potN; i++) near(H.x + POT[i][0], H.y + SHELF + (g.lab.pots[i] ? 0.45 : 0.2), H.z + POT[i][1], 0.32, () => ({ k: 'pot', i }));
    const n = g.lab.beds, w = n > 14 ? 0.24 : 0.3; g.lab.bed.forEach((q, i) => { const [x, z] = seat(q.id - g.lab.first, n); near(H.x + x, H.y + BED.y + 0.2, H.z + z, w, () => ({ k: 'bed', i })); });
    near(H.x + 0.1, H.y + TOP + 0.26, H.z + 3.5, 0.34, () => ({ k: 'scope', i: 0 })); near(H.x + BOARD.x, H.y + 1.38, H.z + BOARD.z, 0.62, () => ({ k: 'board', i: 0 })); return r;
  }
  /** その場所(株を取る前の目印や、音の出る所) */
  at(s: Spot, g: Game): V { const H = this.home.position; if (s.k === 'pot') return v2.set(H.x + POT[s.i][0], H.y + SHELF + 0.3, H.z + POT[s.i][1]); if (s.k === 'bed') { const [x, z] = seat(g.lab.bed[s.i].id - g.lab.first, g.lab.beds); return v2.set(H.x + x, H.y + BED.y + 0.1, H.z + z); } if (s.k === 'loose') return v2.copy(this.loose[s.i].p); return v2.set(H.x + (s.k === 'scope' ? 0.1 : BOARD.x), H.y + 1.3, H.z + 3.5); }
  /** hold: 持っている株の行き先 / see: 見ている物 / dark: 夜の明かり(0〜1) */
  update(dt: number, g: Game, hold: V, yaw: number, see: Spot | null, dark: number) {
    this.field(g); this.sway += dt;
    if (this.held) { const p = this.held.position; v1.copy(p); p.lerp(v2.copy(hold).setY(hold.y - 0.1), 1 - Math.exp(-dt * 15)); if (dt > 0) { v1.subVectors(p, v1).divideScalar(dt); this.swing.lerp(v1, Math.min(1, dt * 10)); } this.held.rotation.set(Math.max(-0.5, Math.min(0.5, this.swing.z * -0.07)), yaw, Math.max(-0.5, Math.min(0.5, this.swing.x * 0.07))); }
    for (const q of this.loose) if (!q.still) { q.v.y -= 13 * dt; q.p.addScaledVector(q.v, dt); const gy = height(q.p.x, q.p.z) + (this.open && Math.abs(q.p.x - LAB.x) < 3 && Math.abs(q.p.z - LAB.z) < 5.4 ? 0.12 : 0.05) + 0.12; if (q.p.y < gy) { q.p.y = gy; if (Math.abs(q.v.y) < 1.4) q.still = true; q.v.set(q.v.x * 0.4, q.v.y * -0.25, q.v.z * 0.4); } q.o.position.copy(q.p); q.o.rotation.z += (0.35 - q.o.rotation.z) * Math.min(1, dt * 6); q.o.rotation.x *= 0.9; }
    if (!this.open) return; this.hot = see && (see.k === 'pot' || see.k === 'bed') && !this.hand ? see.k + see.i : ''; const L = g.lab, seen = new Set<string>();
    this.pots.forEach((o, i) => { o.visible = i < g.potN; }); L.pots.forEach((q, i) => { if (q && i < g.potN) this.fit('pot' + i, q, g, POT[i][0], SHELF + 0.26, POT[i][1], 0.6, seen); });
    const n = L.beds, s = n > 14 ? 0.48 : n > 7 ? 0.62 : 0.74; L.bed.forEach((q, i) => { const [x, z] = seat(q.id - L.first, n); this.fit('bed' + i, q, g, x, BED.y, z, s, seen); });
    for (const [k, e] of this.shown) if (!seen.has(k)) { this.home.remove(e.o); this.shown.delete(k); }
    this.lamp.intensity = dark * 15; this.vinyl.emissive.set('#a9bdb4').lerp(WARM, dark); this.vinyl.emissiveIntensity = 0.32 - dark * 0.14; for (const m of this.bulbs) m.emissiveIntensity = 0.15 + dark * 1.6;
  }
}

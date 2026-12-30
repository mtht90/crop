import * as THREE from 'three';
import type { Assets } from './assets';
import type { CropView } from './crops';
import { CROPS, FIELD, TRACKS } from './data';
import { bombShape } from './extras';

/** 画面に出す絵。どれも、ゲームの中の実物を撮ったもの */
export type Pics = { crops: string[]; tool: Record<'hand' | 'fork' | 'vac' | 'belt' | 'arm' | 'dock' | 'hammer' | 'bomb', string>; /** 畑の強化の絵。段ごと */ farm: Record<string, string[]> };
type V3 = [number, number, number];
const Q = 320, W = 1500, H = 1240, COL = ['#a8703f', '#9a6335', '#b47b48', '#a26a3a', '#925c30'];
/** 木箱の場所。[x, 奥の段か] */
const SPOT: [number, boolean][] = [[-1.33, false], [-0.44, false], [0.45, false], [1.34, false], [-0.95, true], [0, true], [0.95, true]];
const hash = (a: number, b = 0) => { const q = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return q - Math.floor(q); };
const lamb = (color: THREE.ColorRepresentation, map: THREE.Texture | null = null) => new THREE.MeshLambertMaterial({ color, map });

/** 絵を撮る所と、店の棚。ゲームの画面とは別の、背景のすけた画面に描く */
export class Studio {
  private r = new THREE.WebGLRenderer({ alpha: true, antialias: true }); private a: Assets; private view: CropView; private ghost: THREE.Object3D;
  readonly canvas = this.r.domElement; private scene?: THREE.Scene; private cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 50); private box: { g: THREE.Group; full: THREE.Object3D; mat: THREE.MeshLambertMaterial; y: number; v: number; to: number }[] = []; private raf = 0; private last = 0;
  /** 木箱が動くたびに、値札の場所(幅1、高さ1のうちの割合)を知らせる */
  onMove: (at: [number, number][]) => void = () => {};
  constructor(a: Assets, view: CropView, ghost: THREE.Object3D) { this.a = a; this.view = view; this.ghost = ghost; this.r.setClearColor(0, 0); this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap; }

  private shot(o: THREE.Object3D, rot: V3) {
    const s = new THREE.Scene(), d = new THREE.DirectionalLight(0xfff2dd, 3), w = new THREE.Group(); s.add(new THREE.HemisphereLight(0xffffff, 0xa8906a, 2.5), d); d.position.set(-2, 4, 4); w.rotation.set(...rot); w.add(o); s.add(w); w.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(w, true), c = b.getCenter(new THREE.Vector3()), z = b.getSize(new THREE.Vector3()), e = Math.max(z.x, z.y) * 0.53, k = new THREE.OrthographicCamera(-e, e, e, -e, 0.01, 100); k.position.set(c.x, c.y, c.z + 50);
    this.r.render(s, k); return this.canvas.toDataURL('image/webp', 0.92);
  }
  pics(): Pics {
    const { a, r } = this; r.setPixelRatio(1); r.setSize(Q, Q, false); const crop = (i: number) => new THREE.Mesh(this.view.items[i], this.view.itemMat), dock = new THREE.Group(), pad = a.rig('dockPad'), sun = a.rig('dockSun'); pad.rotation.y = -Math.PI / 2; dock.add(pad, sun);
    return {
      crops: CROPS.map((_, i) => this.shot(crop(i), [0.35, 0.5, 0.45])),
      tool: { hand: this.shot(this.hand(), [-1.15, Math.PI - 0.35, 0.25]), fork: this.shot(a.make('fork'), [0, 0.5, 0.75]), vac: this.shot(this.vac(), [0.25, -0.7, 0]), belt: this.solid(() => this.shot(this.belt(), [0.6, -0.7, 0])), arm: this.shot(a.rig('arm'), [0.35, 0.6, 0]), dock: this.shot(dock, [0.4, 0.6, 0]), hammer: this.shot(a.rig('mallet'), [0.1, 0.5, -0.6]), bomb: this.shot(bombShape(a, this.view), [0.3, 0.4, 0.5]) },
      farm: { land: FIELD.slice(0, TRACKS[0].nodes.length + 1).map((_, i) => this.shot(this.plot(0.42, Math.min(6, i + 2)), [0.62, 0.75, 0])), soil: TRACKS[1].names!.map((_, i) => this.shot(this.plot(i / 5, i >> 1, 1), [0.62, 0.75, 0])), dung: [this.shot(a.make('sack'), [0.45, 0.5, 0])], mail: [this.shot(a.make('carton'), [0.45, 0.6, 0])] },
    };
  }
  /** 置く前のすけた面を、撮るあいだだけ、すけなくする */
  private solid(f: () => string) { const m = (this.ghost.children[1] as THREE.Mesh).material as THREE.Material, o = m.opacity; m.transparent = false; m.opacity = 1; const u = f(); m.transparent = true; m.opacity = o; return u; }
  /** 右手だけを、指先から手首まで切りだす */
  private hand() {
    const o = new THREE.Group(), h = this.a.hands, mx = new THREE.AnimationMixer(h.scene); mx.clipAction(h.animations.find((c) => c.name === 'idle')!).play(); mx.update(0.02); h.scene.updateMatrixWorld(true);
    h.scene.traverse((q) => {
      if (!(q instanceof THREE.SkinnedMesh)) return; const s = q.geometry as THREE.BufferGeometry, P = s.attributes.position, U = s.attributes.uv, I = s.index!, w: THREE.Vector3[] = []; q.skeleton.update();
      for (let i = 0; i < P.count; i++) w.push(q.applyBoneTransform(i, new THREE.Vector3().fromBufferAttribute(P, i)));
      const tip = w.filter((v) => v.x > 0).reduce((x, v) => (v.z > x.z ? v : x)), p: number[] = [], u: number[] = [], ok = (j: number) => w[j].x > 0 && w[j].distanceTo(tip) < 0.27;
      for (let i = 0; i < I.count; i += 3) { const t = [I.getX(i), I.getX(i + 1), I.getX(i + 2)]; if (t.every(ok)) for (const j of t) { p.push(...w[j].toArray()); u.push(U.getX(j), U.getY(j)); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.computeVertexNormals(); const m = lamb(0xffffff, (q.material as THREE.MeshLambertMaterial).map); m.side = THREE.DoubleSide; o.add(new THREE.Mesh(g, m));
    });
    mx.stopAllAction(); return o;
  }
  private vac() {
    const { a } = this, o = new THREE.Group(), w = a.make('vacWand'); o.add(a.make('vacBody'), w); for (const s of [1, -1]) { const q = a.make(s > 0 ? 'vacWheelL' : 'vacWheelR'); q.position.set(0.1946 * s, 0.0836, -0.1056); o.add(q); } w.position.set(0.42, 0.86, 0.75); w.rotation.y = 2.6;
    const c = new THREE.CatmullRomCurve3([[0, 0.274, 0.17], [0, 0.25, 0.42], [0.25, 0.12, 0.75], [0.62, 0.35, 0.75], [0.6, 0.8, 0.7], [0.42, 0.85, 0.73]].map((p) => new THREE.Vector3(...p))); o.add(new THREE.Mesh(new THREE.TubeGeometry(c, 80, 0.03, 10), lamb(0x3a3d44))); return o;
  }
  private belt() {
    const o = new THREE.Group(), [body, top] = this.ghost.children as THREE.Mesh[], m = top.material as THREE.Material;
    for (let i = -1; i < 2; i++) { const b = new THREE.Mesh(body.geometry, this.a.part('belt')[0].material), t = new THREE.Mesh(top.geometry, m); b.position.x = t.position.x = i * 0.45; t.position.y = 0.01; o.add(b, t); } return o;
  }
  /** 切りとった畑。k: 土のよさ(0〜1) / n: 一辺の株の数 */
  private plot(k: number, n: number, size = n * 0.42 + 0.17) {
    const o = new THREE.Group(), t = this.a.tex.soil.clone(); t.repeat.set(size / 1.4, size / 1.4); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
    const stop: [string, number][] = [['#f3dcb4', 5.5], ['#b98a5c', 3], ['#5b4030', 1.6]], i = Math.min(1, Math.floor(k * 2)), c = (j: number, b: number) => new THREE.Color(stop[j][0]).multiplyScalar(b * stop[j][1]), mix = (b: number) => c(i, b).lerp(c(i + 1, b), k * 2 - i), top = lamb(mix(1), t), side = lamb(mix(0.11));
    o.add(new THREE.Mesh(new THREE.BoxGeometry(size, 0.28, size), [side, side, top, side, side, side])); const g = this.view.items[0], b = new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute);
    for (let x = 0; x < n; x++) for (let z = 0; z < n; z++) { const m = new THREE.Mesh(g, this.view.itemMat); m.position.set((x - (n - 1) / 2) * 0.42, 0.16 - (b.max.y + b.min.y) / 2, (z - (n - 1) / 2) * 0.42); m.rotation.y = x * 2.1 + z; o.add(m); } return o;
  }

  /** 二段の棚と、種の木箱7つ */
  private build() {
    const s = (this.scene = new THREE.Scene()), sun = new THREE.DirectionalLight(0xfff0d6, 3.1), c = sun.shadow; s.add(new THREE.HemisphereLight(0xffffff, 0x9a7a55, 1.9), sun); sun.position.set(-3, 7, 5); sun.castShadow = true; c.mapSize.set(2048, 2048); Object.assign(c.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 0.1, far: 30 }); c.bias = -0.0006; c.normalBias = 0.02; c.radius = 3;
    const plank = (w: number, h: number, d: number, i: number, x: number, y: number, z: number, k = 1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lamb(new THREE.Color(COL[i % 5]).multiplyScalar(k))); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; s.add(m); };
    for (const [y, z, d] of [[0, 0, 0.86], [0.5, -0.82, 0.84]]) { for (let i = 0; i < 4; i++) plank(3.7, 0.07, d / 4 - 0.012, i + (y ? 2 : 0), 0, y - 0.035, z - d / 2 + ((i + 0.5) * d) / 4); plank(3.76, 0.16, 0.06, 3, 0, y - 0.1, z + d / 2 + 0.03, 0.85); }
    for (let i = 0; i < 9; i++) { plank(0.4, 0.42, 0.05, i, -1.64 + i * 0.41, 0.2, -0.44, 0.72); plank(0.4, 0.6, 0.05, i + 1, -1.64 + i * 0.41, -0.46, 0.4, 0.72); }
    this.box = SPOT.map(([x, back], i) => { const q = this.crate(i); q.g.position.set(x, back ? 0.5 : 0, back ? -0.82 : 0); q.g.rotation.x = 0.16; s.add(q.g); return { ...q, y: 0, v: 0, to: 0 }; });
    this.cam.position.set(0, 2.25, 5.75); this.cam.lookAt(0, 0.33, -0.3); this.cam.updateMatrixWorld(true);
  }
  private crate(c: number) {
    const g = new THREE.Group(), b = this.a.make('box'), bb = new THREE.Box3().setFromObject(b), z = bb.getSize(new THREE.Vector3()), mat = ((b.children[0] as THREE.Mesh).material as THREE.MeshLambertMaterial).clone(), it = this.view.items[c], ib = new THREE.Box3().setFromBufferAttribute(it.attributes.position as THREE.BufferAttribute), iz = ib.getSize(new THREE.Vector3()), ic = ib.getCenter(new THREE.Vector3());
    b.position.set(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); for (const m of b.children) (m as THREE.Mesh).material = mat; g.add(b);
    // にんじん・こむぎ・たまねぎは立てて、ほかは山もりにする
    const up = c < 3, big = c === 6, n = big ? 5 : up ? (c === 1 ? 26 : 14) : c === 5 ? 16 : 22, k = up ? (z.y * 1.15) / iz.y : Math.min((z.z * (big ? 0.62 : 0.44)) / Math.max(iz.x, iz.z), (z.z * 0.62) / iz.y), full = new THREE.InstancedMesh(it, this.view.itemMat, n), o = new THREE.Object3D(), back = new THREE.Matrix4().makeTranslation(-ic.x, -ic.y, -ic.z), row = c === 1 ? 7 : 5;
    for (let i = 0; i < n; i++) {
      const u = hash(i, c), v = hash(i + 50, c), t = Math.floor(i / row); o.scale.setScalar(k);
      if (up) { o.position.set((((i % row) + 0.5 + (t % 2) * 0.3) / row - 0.5) * z.x * 0.8, z.y * (0.62 + 0.12 * u + (c === 1 ? 0.2 : 0)), ((t + 0.5) / Math.ceil(n / row) - 0.5) * z.z * 0.7); o.rotation.set(-0.15 + 0.3 * u, u * 6, (v - 0.5) * 0.35); }
      else { o.position.set((u - 0.5) * z.x * (big ? 0.6 : 0.72), z.y * (0.55 + (0.5 * i) / n), (v - 0.5) * z.z * (big ? 0.4 : 0.66)); o.rotation.set(u * 6, v * 6, hash(i, 9) * 6); if (c === 5) o.rotation.set(1.35, 0, (v - 0.5) * 0.7); }
      o.updateMatrix(); full.setMatrixAt(i, o.matrix.multiply(back));
    }
    full.castShadow = full.receiveShadow = true; full.frustumCulled = false; g.add(full); g.scale.setScalar(0.74 / z.x); return { g, full, mat };
  }
  /** 棚をひらく。w: 画面での幅 */
  open(w: number) { if (!this.scene) this.build(); this.r.setPixelRatio(Math.min(2, devicePixelRatio)); this.r.setSize(w, (w * H) / W, false); for (const b of this.box) { b.y = b.to; b.v = 0; } this.wake(); }
  close() { cancelAnimationFrame(this.raf); this.raf = 0; }
  /** 持っている種と、選んでいる種 */
  set(open: boolean[], pick: number, hover = -1) { this.box.forEach((b, i) => { b.full.visible = open[i]; b.mat.color.setScalar(open[i] ? 1.25 : 0.7); b.to = !open[i] ? 0 : i === pick ? 0.1 : i === hover ? 0.045 : 0; }); this.wake(); }
  /** 買った木箱を弾ませる */
  hop(i: number) { this.box[i].v = 1.5; this.wake(); }
  private wake() { if (!this.raf && this.scene) { this.last = performance.now(); this.raf = requestAnimationFrame(this.tick); this.draw(); } }
  private tick = (now: number) => {
    let dt = Math.min(0.05, (now - this.last) / 1000), moving = false; this.last = now;
    for (; dt > 0; dt -= 0.008) for (const b of this.box) { b.v += ((b.to - b.y) * 420 - b.v * 24) * Math.min(dt, 0.008); b.y += b.v * Math.min(dt, 0.008); }
    for (const b of this.box) if (Math.abs(b.v) > 0.004 || Math.abs(b.to - b.y) > 0.0006) moving = true; else b.y = b.to;
    this.draw(); this.raf = moving ? requestAnimationFrame(this.tick) : 0;
  };
  private draw() {
    const v = new THREE.Vector3(); this.box.forEach((b, i) => { b.g.position.y = (SPOT[i][1] ? 0.5 : 0) + b.y; }); this.r.render(this.scene!, this.cam);
    this.onMove(this.box.map((b, i) => { v.set(SPOT[i][0], b.g.position.y + 0.17, SPOT[i][1] ? -0.42 : 0.4).project(this.cam); return [(v.x + 1) / 2, (1 - v.y) / 2]; }));
  }
}

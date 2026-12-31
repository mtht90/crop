import * as THREE from 'three';
import type { Assets } from './assets';
import { cropCrate } from './crate';
import type { CropView } from './crops';
import { CROPS, FIELD, TRACKS } from './data';
import type { Folk } from './folk';
import { FAT } from './vac';
import type { Yard } from './yard';

/** 画面に出す絵。どれも、ゲームの中の実物を撮ったもの */
export type Pics = { crops: string[]; tool: Record<'hand' | 'fork' | 'vac' | 'belt' | 'arm' | 'dock' | 'hammer' | 'bomb' | 'bot' | 'crate' | 'hose' | 'can' | 'spr' | 'bin' | 'sort', string>; /** ひとつかみの堆肥 */ muck: string; /** 畑の強化の絵。段ごと */ farm: Record<string, string[]> };
type V3 = [number, number, number];
/** ひも3組の色 */
export const CORD = [0x7a4fb3, 0x3f79b8, 0xb3477d];
const Q = 320, W = 1500, H = 1240, COL = ['#a8703f', '#9a6335', '#b47b48', '#a26a3a', '#925c30'];
/** 木箱の場所。[x, 奥の段か] */
const SPOT: [number, boolean][] = [[-1.33, false], [-0.44, false], [0.45, false], [1.34, false], [-0.95, true], [0, true], [0.95, true]];
const lamb = (color: THREE.ColorRepresentation, map: THREE.Texture | null = null) => new THREE.MeshLambertMaterial({ color, map });

/** 絵を撮る所と、店の棚。ゲームの画面とは別の、背景のすけた画面に描く */
export class Studio {
  private r = new THREE.WebGLRenderer({ alpha: true, antialias: true }); private a: Assets; private view: CropView; private ghost: THREE.Object3D;
  readonly canvas = this.r.domElement; private scene?: THREE.Scene; private cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 50); private box: { g: THREE.Group; full: THREE.Object3D; mat: THREE.MeshLambertMaterial; y: number; v: number; to: number }[] = []; private raf = 0; private last = 0;
  /** 木箱が動くたびに、値札の場所(幅1、高さ1のうちの割合)を知らせる */
  onMove: (at: [number, number][]) => void = () => {};
  private yard: Yard; constructor(a: Assets, view: CropView, ghost: THREE.Object3D, yard: Yard) { this.yard = yard; this.a = a; this.view = view; this.ghost = ghost; this.r.setClearColor(0, 0); this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap; }

  private shot(o: THREE.Object3D, rot: V3) {
    const s = new THREE.Scene(), d = new THREE.DirectionalLight(0xfff2dd, 3), w = new THREE.Group(); s.add(new THREE.HemisphereLight(0xffffff, 0xa8906a, 2.5), d); d.position.set(-2, 4, 4); w.rotation.set(...rot); w.add(o); s.add(w); w.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(w, true), c = b.getCenter(new THREE.Vector3()), z = b.getSize(new THREE.Vector3()), e = Math.max(z.x, z.y) * 0.53, k = new THREE.OrthographicCamera(-e, e, e, -e, 0.01, 100); k.position.set(c.x, c.y, c.z + 50);
    this.r.render(s, k); return this.canvas.toDataURL('image/webp', 0.92);
  }
  /** 実績の飾り。ろくろでひいた木の台に、品物をのせる */
  trophy(k: number | string, gold: boolean, more: (k: string) => THREE.Object3D | null) {
    const key = `t${k}${gold ? 'g' : ''}`; let u = this.kept.get(key); if (u) return u; const { a } = this, item = (i: number) => new THREE.Mesh(this.view.items[i], this.view.itemMat); let o: THREE.Object3D, turn = 0.5, tip = 0;
    if (typeof k === 'number') { o = item(k); tip = k === 5 ? 0.12 : 0.3; } else switch (k) {
      case 'flat': o = item(4); o.scale.set(1.35, 0.34, 1.35); break; case 'crop': o = cropCrate(a, this.view, 4).g; break; case 'crate': o = cropCrate(a, this.view, 0).g; break; case 'hand': o = this.hand(); turn = Math.PI - 0.35; tip = -1.3; break;
      case 'belt': o = this.belt(); turn = -0.7; break; case 'bot': o = a.rig('bot0'); turn = 0.7; break; case 'back': { o = new THREE.Group(); const b = a.rig('bot0'), c = item(0), h = new THREE.Box3().setFromObject(b), q = new THREE.Box3().setFromObject(c); c.scale.setScalar(1.5); c.position.y = h.max.y - q.min.y * 1.5 - 0.02; o.add(b, c); turn = 0.7; break; }
      case 'cups': { o = new THREE.Group(); o.add(a.make('cup')); const h = new THREE.Box3().setFromObject(o); [[2, 0.28, 0, 0.2], [4, -0.24, 0.12, 0], [0, 0.02, -0.2, -0.3], [5, -0.3, -0.16, 0.5]].forEach(([i, x, z, r]) => { const c = item(i), q = new THREE.Box3().setFromObject(c).getSize(new THREE.Vector3()), k = ((h.max.y - h.min.y) * 0.5) / Math.max(q.x, q.y, q.z); c.scale.setScalar(k * (i ? 1 : 1.5)); c.rotation.set(0.1, i, r); c.position.set(x * (h.max.x - h.min.x) * 0.6, h.max.y, z * (h.max.x - h.min.x) * 0.6); o.add(c); }); break; }
      case 'coin': { o = new THREE.Group(); const c = a.make('coin'), q = new THREE.Box3().setFromObject(c).getSize(new THREE.Vector3()); if (q.y < q.x * 0.6) c.rotation.x = Math.PI / 2; o.add(c); turn = 0.35; break; }
      case 'sort': o = this.yard.model('sort').o; turn = 0.6; break; case 'hammer': o = a.rig('mallet'); tip = 0; break; case 'land': o = this.plot(0.8, 6); turn = 0.75; break; case 'can': o = a.make('can'); turn = -2.3; break;
      case 'spring': { o = a.make('portal'); const d = new THREE.Mesh(new THREE.CircleGeometry(1.4, 32).rotateX(-Math.PI / 2), lamb('#080504')); d.position.y = -0.06; o.traverse((m) => { if (m instanceof THREE.Mesh) { m.material = (m.material as THREE.MeshLambertMaterial).clone(); (m.material as THREE.MeshLambertMaterial).color.multiplyScalar(1.3); } }); o.add(d); break; }
      default: o = more(k) ?? a.make(k); }
    if (gold) o.traverse((m) => { if (m instanceof THREE.Mesh) { const w = m.material as THREE.MeshLambertMaterial, q = new THREE.MeshPhongMaterial({ map: w.map, alphaTest: w.alphaTest, side: w.side, emissive: '#6b3a00', specular: '#fff1b0', shininess: 46 }); q.onBeforeCompile = (h) => { h.fragmentShader = h.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = vec3(0.86, 0.38, 0.012) * (0.72 + 0.7 * dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)));'); }; q.customProgramCacheKey = () => 'gilt'; m.material = q; } });
    const g = new THREE.Group(), w = new THREE.Group(), i = new THREE.Group(); i.add(o); i.rotation.set(typeof k === 'number' || k === 'hand' ? tip : 0, 0, typeof k === 'number' ? 0.12 : 0); w.add(i); w.rotation.y = turn; w.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(w, true), z = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), s = Math.min(1.5 / Math.max(z.x, z.z), 1.3 / z.y); w.scale.setScalar(s); w.position.set(-c.x * s, 0.3 - b.min.y * s, -c.z * s); g.add(w);
    const ring = (r0: number, r1: number, h: number, y: number, m: THREE.Material) => { const q = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 48), m); q.position.y = y; g.add(q); }, wood = lamb('#8a5228'), dark = lamb('#5d3517'), brass = new THREE.MeshPhongMaterial({ color: '#e0a030', emissive: '#5a3300', specular: '#fff0b8', shininess: 60 });
    ring(0.62, 0.7, 0.1, 0.05, dark); ring(0.6, 0.6, 0.05, 0.125, brass); ring(0.52, 0.6, 0.15, 0.225, wood);
    this.r.setPixelRatio(1); this.r.setSize(256, 256, false); u = k === 'belt' ? this.solid(() => this.stage(g)) : this.stage(g); this.kept.set(key, u); return u;
  }
  /** 飾りは、どれも同じ大きさの台が、同じ場所に来るように撮る */
  private stage(o: THREE.Object3D) {
    const s = new THREE.Scene(), d = new THREE.DirectionalLight(0xfff2dd, 3), w = new THREE.Group(); s.add(new THREE.HemisphereLight(0xffffff, 0xa8906a, 2.5), d); d.position.set(-2, 4, 4); w.rotation.x = 0.2; w.add(o); s.add(w);
    const k = new THREE.OrthographicCamera(-0.95, 0.95, 1.76, -0.14, 0.01, 100); k.position.z = 50; this.r.render(s, k); return this.canvas.toDataURL('image/webp', 0.92);
  }
  /** 花の咲いた株の写真(図鑑の札に使う) */
  private kept = new Map<string, string>();
  plant(key: string, make: () => THREE.Object3D) { let u = this.kept.get(key); if (!u) { this.r.setPixelRatio(1); this.r.setSize(220, 220, false); u = this.shot(make(), [0.2, 0.5, 0]); this.kept.set(key, u); } return u; }
  /** 顕微鏡で見た、葉の中。ひもが3組、粒が効くほうはだいだい色 */
  private cell?: THREE.Texture;
  private cells() {
    const S = 1024, c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = S; g.fillStyle = '#dff0b4'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 60; i++) { const x = Math.random() * S, y = Math.random() * S, w = 70 + Math.random() * 50; g.beginPath(); for (let a = 0; a < 7; a++) { const t = (a / 7) * 6.283, q = w * (0.85 + Math.random() * 0.3); g[a ? 'lineTo' : 'moveTo'](x + Math.cos(t) * q, y + Math.sin(t) * q); } g.closePath(); g.fillStyle = `rgba(${150 + ((Math.random() * 40) | 0)}, ${200 + ((Math.random() * 30) | 0)}, 90, .16)`; g.fill(); g.strokeStyle = 'rgba(90, 140, 50, .22)'; g.lineWidth = 7; g.stroke(); }
    const o = document.createElement('canvas'), b = o.getContext('2d')!; o.width = o.height = S; b.filter = 'blur(9px)'; b.drawImage(c, 0, 0); b.filter = 'none'; const rg = b.createRadialGradient(512, 512, 120, 512, 512, 560); rg.addColorStop(0, 'rgba(255, 255, 230, .75)'); rg.addColorStop(0.6, 'rgba(255, 255, 220, .1)'); rg.addColorStop(1, 'rgba(60, 90, 20, .5)'); b.fillStyle = rg; b.fillRect(0, 0, S, S); const t = new THREE.CanvasTexture(o); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  slide(gene: number, seed: number) {
    const key = `s${gene}/${seed % 5}`; let u = this.kept.get(key); if (u) return u; const s = new THREE.Scene(), C = new THREE.Vector3(), V = new THREE.Vector3(), d = new THREE.DirectionalLight(0xffffff, 2.2), turn = (seed % 5) * 0.4 - 0.8; s.background = this.cell ??= this.cells(); s.add(new THREE.HemisphereLight(0xffffff, 0xb7c98a, 2.4), d); d.position.set(-1, 2, 3);
    [[-1.2, 0.78, 0.5], [1.12, 0.92, -0.55], [-0.05, -1.12, 1.35]].forEach(([x, y, a], i) => {
      const G = new THREE.Group(); for (let k = 0; k < 2; k++) {
        const o = (k - 0.5) * 0.56, cv = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, j) => { const e = j / 4 - 1; return new THREE.Vector3(o + Math.sin(e * 2.6 + i + k * 0.7) * 0.12 + (k - 0.5) * e * e * 0.18, e * 0.98, Math.cos(e * 3 + k) * 0.06); })), N = 120, geo = new THREE.TubeGeometry(cv, N, 0.15, 20), P = geo.attributes.position;
        for (let j = 0; j <= N; j++) { cv.getPointAt(j / N, C); const e = j / N, w = Math.sqrt(Math.max(0, 1 - Math.abs(e * 2 - 1) ** 9)) * (1 + 0.1 * Math.sin(e * 70)) * (1 - 0.38 * Math.exp(-(((e - 0.5) * 13) ** 2))); for (let q = 0; q <= 20; q++) { const n = j * 21 + q; V.fromBufferAttribute(P, n).sub(C).multiplyScalar(w).add(C); P.setXYZ(n, V.x, V.y, V.z); } } geo.computeVertexNormals();
        G.add(new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color: CORD[i], shininess: 60, specular: 0x888888, transparent: true, opacity: 0.88 })));
        for (const l of [0, 1]) { const on = (gene >> (k * 6 + i * 2 + l)) & 1, m = new THREE.Mesh(new THREE.SphereGeometry(on ? 0.215 : 0.17, 28, 20), new THREE.MeshPhongMaterial(on ? { color: 0xff9a1f, emissive: 0x8a3a00, shininess: 90 } : { color: 0xf2f0dc, shininess: 40 })); cv.getPointAt(l ? 0.22 : 0.78, C); m.position.copy(C); m.scale.y = 0.72; m.position.z += 0.05; G.add(m); }
      } G.position.set(x, y, 0); G.rotation.z = a * 0.55 + turn * 0.2; s.add(G);
    });
    this.r.setPixelRatio(1); this.r.setSize(640, 640, false); this.r.render(s, new THREE.OrthographicCamera(-2.75, 2.75, 2.75, -2.75, -5, 5)); u = this.canvas.toDataURL('image/webp', 0.9); this.kept.set(key, u); return u;
  }
  pics(): Pics {
    const { a, r } = this; r.setPixelRatio(1); r.setSize(Q, Q, false); const crop = (i: number) => new THREE.Mesh(this.view.items[i], this.view.itemMat), dock = new THREE.Group(), pad = a.rig('dockPad'), sun = a.rig('dockSun'); pad.rotation.y = -Math.PI / 2; dock.add(pad, sun);
    return {
      crops: CROPS.map((_, i) => this.shot(crop(i), [0.35, 0.5, 0.45])),
      tool: { hand: this.shot(this.hand(), [-1.15, Math.PI - 0.35, 0.25]), fork: this.shot(a.make('fork'), [0, 0.5, 0.75]), vac: this.shot(this.vac(), [0.25, -0.7, 0]), belt: this.solid(() => this.shot(this.belt(), [0.6, -0.7, 0])), arm: this.shot(a.rig('arm'), [0.35, 0.6, 0]), dock: this.shot(dock, [0.4, 0.6, 0]), hammer: this.shot(a.rig('mallet'), [0.1, 0.5, -0.6]), bomb: this.shot(a.make('bomb'), [0.25, 0.5, -0.35]), bot: this.shot(a.rig('bot0'), [0.5, 0.7, 0]), crate: this.shot(a.make('box'), [0.45, 0.6, 0]), hose: this.shot(this.hose(), [0.15, 0, 0]), can: this.shot(a.make('can'), [0.35, -2.3, 0]), spr: this.shot(this.yard.model('spr').o, [0.55, 0.5, 0]), bin: this.shot(this.yard.model('bin').o, [0.42, 0.6, 0]), sort: this.shot(this.yard.model('sort').o, [0.3, 0.6, 0]) },
      muck: this.shot(this.muck(), [0.5, 0.4, 0]),
      farm: { land: FIELD.slice(0, TRACKS[0].nodes.length + 1).map((_, i) => this.shot(this.plot(0.42, Math.min(6, i + 2)), [0.62, 0.75, 0])), soil: TRACKS[1].names!.map((_, i) => this.shot(this.plot(i / 5, 3, 1.43, [0.75, 0.55, 0.36, 0.2, 0.1, 0][i]), [0.62, 0.75, 0])), dung: [this.shot(a.make('sack'), [0.45, 0.5, 0])] },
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
    const { a } = this, o = new THREE.Group(), w = new THREE.Group(), f = a.make('vacWand'); f.matrixAutoUpdate = false; f.matrix.copy(FAT); w.add(f); o.add(a.make('vacBody'), w); for (const s of [1, -1]) { const q = a.make(s > 0 ? 'vacWheelL' : 'vacWheelR'); q.position.set(0.1946 * s, 0.0836, -0.1056); o.add(q); } w.position.set(-0.05, 0.92, 0.42); w.rotation.set(0.25, 2.3, 0.12);
    const c = new THREE.CatmullRomCurve3([[0, 0.274, 0.17], [0, 0.25, 0.42], [0.3, 0.16, 0.62], [0.48, 0.5, 0.55], [0.3, 0.92, 0.45], [-0.03, 0.93, 0.42]].map((p) => new THREE.Vector3(...p))); o.add(new THREE.Mesh(new THREE.TubeGeometry(c, 80, 0.055, 12), lamb(0x6a6f7a))); return o;
  }
  /** 巻いたホースと、その先 */
  private hose() { const { a } = this, o = new THREE.Group(), t = a.make('hoseTip'), c = a.make('hoseCoil'); c.rotation.y = -Math.PI / 2; t.scale.setScalar(1.25); t.position.set(-0.05, 0.1, 0.36); t.rotation.set(0.35, 0.9, 0); o.add(c, t); return o; }
  /** 堆肥の山 */
  private muck() {
    let mat!: THREE.MeshLambertMaterial; this.a.make('binSoil').traverse((m) => { if (m instanceof THREE.Mesh) mat = (m.material as THREE.MeshLambertMaterial).clone(); }); mat.color.setRGB(1.15, 0.85, 0.66); mat.side = THREE.DoubleSide; const o = new THREE.Group(), map = mat.map; if (map) { mat.map = map.clone(); mat.map.wrapS = mat.map.wrapT = THREE.RepeatWrapping; mat.map.needsUpdate = true; }
    const lump = (r: number, h: number, x: number, z: number, k: number) => { const g = new THREE.SphereGeometry(1, 30, 18, 0, Math.PI * 2, 0, Math.PI / 2), P = g.getAttribute('position'), T = g.getAttribute('uv'); for (let i = 0; i < P.count; i++) { const X = P.getX(i), Y = P.getY(i), Z = P.getZ(i), n = 1 + 0.1 * Math.sin(X * 7 + k) * Math.sin(Z * 6 + k * 2) + 0.06 * Math.sin(X * 17 + Y * 13 + k) * Math.sin(Z * 19 + Y * 11); P.setXYZ(i, X * r * n, Math.pow(Y, 1.35) * h * n, Z * r * n); T.setXY(i, 0.5 + X * 0.16, 0.5 + Z * 0.16 + Y * 0.1); } g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.position.set(x, 0, z); o.add(m); };
    lump(0.5, 0.52, 0, 0, 1); for (let i = 0; i < 9; i++) { const t = i * 2.4 + 0.4, d = 0.46 + (i % 3) * 0.06; lump(0.09 + (i % 4) * 0.022, 0.1, Math.cos(t) * d, Math.sin(t) * d, i); } return o;
  }
  private belt() {
    const o = new THREE.Group(), [body, top] = this.ghost.children as THREE.Mesh[], m = top.material as THREE.Material;
    for (let i = -1; i < 2; i++) { const b = new THREE.Mesh(body.geometry, this.a.part('belt')[0].material), t = new THREE.Mesh(top.geometry, m); b.position.x = t.position.x = i * 0.45; t.position.y = 0.01; o.add(b, t); } return o;
  }
  /** 雇った農夫の絵。仕事の内容ごとに、服の色がちがう */
  folk(f: Folk) { this.r.setPixelRatio(1); this.r.setSize(Q * 1.5, Q * 1.5, false); return ([[-1, 'idle', 0.4], [0, 'run', 0.25], [1, 'dig', 0.3], [2, 'bag', 0.2], [3, 'bag', 0.55]] as const).map(([j, p, t]) => this.shot(f.body(j, p, t), [0.08, 0.45, 0])); }
  /** 切りとった畑。k: 土のよさ(0〜1) / n: 一辺の株の数 / odd: 育ちのばらつき */
  private plot(k: number, n: number, size = n * 0.42 + 0.17, odd = 0) {
    const o = new THREE.Group(), t = this.a.tex.soil.clone(); t.repeat.set(size / 1.4, size / 1.4); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
    const stop: [string, number][] = [['#f3dcb4', 5.5], ['#b98a5c', 3], ['#5b4030', 1.6]], i = Math.min(1, Math.floor(k * 2)), c = (j: number, b: number) => new THREE.Color(stop[j][0]).multiplyScalar(b * stop[j][1]), mix = (b: number) => c(i, b).lerp(c(i + 1, b), k * 2 - i), top = lamb(mix(1), t), side = lamb(mix(0.11));
    o.add(new THREE.Mesh(new THREE.BoxGeometry(size, 0.28, size), [side, side, top, side, side, side])); const g = this.view.items[0], b = new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute);
    for (let x = 0; x < n; x++) for (let z = 0; z < n; z++) { const m = new THREE.Mesh(g, this.view.itemMat); m.position.set((x - (n - 1) / 2) * 0.42, 0.16 - (b.max.y + b.min.y) / 2, (z - (n - 1) / 2) * 0.42); m.rotation.y = x * 2.1 + z; if (odd) { const s = 1 - odd * [0.75, 0.2, 1, 0, 0.9, 0.45, 1.05, 0.6, 0.1][(x * 3 + z) % 9]; m.scale.setScalar(s); m.position.y = 0.16 - ((b.max.y + b.min.y) / 2) * s; } o.add(m); } return o;
  }

  /** 二段の棚と、種の木箱7つ */
  private build() {
    const s = (this.scene = new THREE.Scene()), sun = new THREE.DirectionalLight(0xfff0d6, 3.1), c = sun.shadow; s.add(new THREE.HemisphereLight(0xffffff, 0x9a7a55, 1.9), sun); sun.position.set(-3, 7, 5); sun.castShadow = true; c.mapSize.set(2048, 2048); Object.assign(c.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 0.1, far: 30 }); c.bias = -0.0006; c.normalBias = 0.02; c.radius = 3;
    const plank = (w: number, h: number, d: number, i: number, x: number, y: number, z: number, k = 1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lamb(new THREE.Color(COL[i % 5]).multiplyScalar(k))); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; s.add(m); };
    for (const [y, z, d] of [[0, 0, 0.86], [0.5, -0.82, 0.84]]) { for (let i = 0; i < 4; i++) plank(3.7, 0.07, d / 4 - 0.012, i + (y ? 2 : 0), 0, y - 0.035, z - d / 2 + ((i + 0.5) * d) / 4); plank(3.76, 0.16, 0.06, 3, 0, y - 0.1, z + d / 2 + 0.03, 0.85); }
    for (let i = 0; i < 9; i++) { plank(0.4, 0.42, 0.05, i, -1.64 + i * 0.41, 0.2, -0.44, 0.72); plank(0.4, 0.6, 0.05, i + 1, -1.64 + i * 0.41, -0.46, 0.4, 0.72); }
    this.box = SPOT.map(([x, back], i) => { const q = cropCrate(this.a, this.view, i); q.g.position.set(x, back ? 0.5 : 0, back ? -0.82 : 0); q.g.rotation.x = 0.16; s.add(q.g); return { ...q, y: 0, v: 0, to: 0 }; });
    this.cam.position.set(0, 2.25, 5.75); this.cam.lookAt(0, 0.33, -0.3); this.cam.updateMatrixWorld(true);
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

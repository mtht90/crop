import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GROUPS, jaName, parseName, type Group } from './names';
import { parse } from './lang/ja/kana';
import { speak, VOICE_KINDS, type VoiceKind, type Utterance, type SpeakOptions } from './articulate';
import { VOWELS, NEUTRAL, areaToGap, type Vowel, type VowelP } from './artic';
import { DX } from './tract';
import { LiveVoice, SAMPLE_RATE } from './live';
import { TubeView } from './tube';
import { roomResponse } from './room';
import { loadJaDict, readJapanese } from './lang/ja/frontend';
import { PitchEditor } from './pitched';
import type { JaDict } from './lang/ja/morph';
import { accentPhrases } from './lang/ja/accent';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------- 画面の土台 ----------
const canvas = $<HTMLCanvasElement>('view');
// 3D が使えない端末でも、声の機能は使えるようにする
let renderer: THREE.WebGLRenderer | null = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.localClippingEnabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
} catch (e) {
  console.warn(e);
  const l = $('loading');
  l.textContent = 'この端末では3Dの頭を表示できませんでしたが、声は使えます。';
  l.classList.add('no3d');
}

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d1117);
const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.minDistance = 0.6;
controls.maxDistance = 12;

scene.add(new THREE.HemisphereLight(0xdde8ff, 0x302020, 1.2));
const key = new THREE.DirectionalLight(0xffffff, 2.2);
key.position.set(4, 5, 6);
scene.add(key);
const rim = new THREE.DirectionalLight(0xaaccff, 1.2);
rim.position.set(-5, 2, -4);
scene.add(rim);
// カメラについてくる明かり(断面の内側が暗くならないように)
const headLight = new THREE.PointLight(0xffffff, 6, 0, 1.5);
camera.add(headLight);
scene.add(camera);

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer?.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------- 断面(真ん中で切る) ----------
// 法線が -x の面: x が cut より大きいところを消す → +x 側(左半分)がなくなり、中が見える
const clip = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);
const clipPlanes = [clip];

// ---------- グループごとの見た目 ----------
const mats = new Map<Group, THREE.MeshStandardMaterial>();
for (const g of GROUPS) {
  const m = new THREE.MeshStandardMaterial({
    color: g.color,
    roughness: g.id === 'tract' || g.id === 'folds' || g.id === 'tongue' ? 0.45 : g.id === 'teeth' ? 0.3 : 0.75,
    emissive: g.id === 'tongue' ? 0x5a1e10 : 0x000000,
    metalness: 0,
    side: THREE.DoubleSide,
    clippingPlanes: clipPlanes,
  });
  mats.set(g.id, m);
}
function setOpacity(g: Group, v: number) {
  const m = mats.get(g)!;
  m.opacity = v;
  m.transparent = v < 0.999;
  m.depthWrite = v >= 0.999;
  m.needsUpdate = true;
}

const groupMeshes = new Map<Group, THREE.Mesh[]>();
const allMeshes: THREE.Mesh[] = [];
const byBase = new Map<string, THREE.Mesh[]>();

// ---------- 口とのどを動かすしくみ ----------
const S = 10; // モデルはメートル単位なので 10 倍して扱いやすくする
const root = new THREE.Group();
root.scale.setScalar(S);
scene.add(root);

const jawPivot = new THREE.Group(); // 顎関節を軸に回る(下あご・下の歯・口の底の筋肉・舌)
const tongueRig = new THREE.Group(); // 舌(形は声道の断面積から毎フレーム作りなおす)
const velumPivot = new THREE.Group(); // 硬口蓋のうしろの端を軸に上下する軟口蓋
const folds: { pivot: THREE.Group; side: number; baseYaw: number }[] = [];
const lips: THREE.Mesh[] = [];

const JAW_PARTS = /^(Mandible|Lower .*|Anterior belly of digastric muscle|Geniohyoid muscle|Mylohyoid muscle|Mentalis muscle|Depressor anguli oris|Depressor labii inferioris)$/;
const TONGUE_PARTS = /^(Tongue|Genioglossus muscle|Hyoglossus muscle|Styloglossus muscle)$/;

const boxOf = (names: string[]) => {
  const b = new THREE.Box3();
  for (const n of names) for (const m of byBase.get(n) ?? []) b.union(new THREE.Box3().setFromBufferAttribute(m.geometry.getAttribute('position') as THREE.BufferAttribute));
  return b;
};

function buildRig() {
  // あごの回転軸: 左右の顎関節円板の真ん中
  const tmj = boxOf(['Articular disc of temporomandibular joint']);
  const pivot = tmj.isEmpty() ? boxOf(['Mandible']).getCenter(new THREE.Vector3()) : tmj.getCenter(new THREE.Vector3());
  jawPivot.position.copy(pivot);
  root.add(jawPivot);
  jawPivot.add(tongueRig);

  // 軟口蓋の軸: 軟口蓋のいちばん前・上(硬口蓋につながるところ)
  const sp = boxOf(['Soft palate']);
  if (!sp.isEmpty()) {
    velumPivot.position.set(0, sp.max.y, sp.max.z);
    root.add(velumPivot);
  }

  for (const m of allMeshes) {
    const base = m.userData.base as string;
    if (TONGUE_PARTS.test(base)) tongueRig.attach(m);
    else if (JAW_PARTS.test(base)) jawPivot.attach(m);
    else if (!sp.isEmpty() && (base === 'Soft palate' || base === 'Uvula of palate')) velumPivot.attach(m);
    if (base === 'Orbicularis oris muscle') lips.push(m);
  }
  buildTongue();

  // 声帯: 甲状軟骨(のどぼとけ)の内側から、左右の披裂軟骨へ張った2本のひだ
  const thy = boxOf(['Thyroid cartilage']);
  const ary = boxOf(['Arytenoid cartilage']);
  if (thy.isEmpty() || ary.isEmpty()) return;
  const y = ary.min.y + (ary.max.y - ary.min.y) * 0.22;
  const front = new THREE.Vector3(0, y, thy.max.z - (thy.max.z - thy.min.z) * 0.18);
  const halfW = (ary.max.x - ary.min.x) * 0.22;
  const backZ = ary.min.z + (ary.max.z - ary.min.z) * 0.75;
  const mat = mats.get('folds')!;
  for (const side of [-1, 1]) {
    const back = new THREE.Vector3(side * halfW, y, backZ);
    const len = front.distanceTo(back);
    const geo = new THREE.CapsuleGeometry(0.0016, len, 4, 12);
    geo.rotateX(Math.PI / 2); // 長い向きを z に
    geo.translate(0, 0, len / 2);
    geo.scale(1, 1.6, 1);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData.part = side < 0 ? 'folds|Vocal fold.r' : 'folds|Vocal fold.l';
    mesh.userData.base = 'Vocal fold';
    mesh.userData.group = 'folds';
    const p = new THREE.Group();
    p.position.copy(front).add(new THREE.Vector3(side * 0.0006, 0, 0));
    const d = back.clone().sub(front);
    const baseYaw = Math.atan2(d.x, d.z);
    p.rotation.y = baseYaw;
    p.add(mesh);
    root.add(p);
    folds.push({ pivot: p, side, baseYaw });
    groupMeshes.get('folds')!.push(mesh);
    allMeshes.push(mesh);
  }
}

// ---------- 舌の形を声道の断面積から作る ----------
// 舌の中に中心をとり、そこから放射状に 56 本の線を引く(Maeda の極座標の格子と同じ考え方)。
// 線ごとに「舌の表面」と「向かいの壁(口蓋・軟口蓋・のどの奥の壁)」までの距離を測っておき、
// 声道のその場所の断面積 → すき間の距離(A = 1.6 d^1.5)→ 舌の表面がどこにあればよいか、を毎フレーム計算して頂点を動かす。
interface Bin { ok: boolean; restR: number; wallR: number; fromLip: number; push: number }
const BINS = 56;
const A_MIN = -0.25, A_MAX = 4.0; // 角度の範囲(前 0、上 π/2、うしろ π、うしろ下 〜4)
const tongue: {
  center: THREE.Vector2; // (z, y)
  bins: Bin[];
  meshes: { geo: THREE.BufferGeometry; rest: Float32Array; bin: Float32Array; dirY: Float32Array; dirZ: Float32Array; w: Float32Array; normals: boolean }[];
} = { center: new THREE.Vector2(), bins: [], meshes: [] };
// 舌の輪郭の線(切り口の面に重ねる)
const tongueLine = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xfff2a8 }));
tongueLine.renderOrder = 2;
tongueRig.add(tongueLine);
const binOf = (ang: number) => ((ang - A_MIN) / (A_MAX - A_MIN)) * (BINS - 1);
const angOf = (b: number) => A_MIN + (b / (BINS - 1)) * (A_MAX - A_MIN);

function buildTongue() {
  const tb = boxOf(['Tongue']);
  if (tb.isEmpty()) return;
  const cz = tb.min.z + (tb.max.z - tb.min.z) * 0.42;
  const cy = tb.min.y + (tb.max.y - tb.min.y) * 0.3;
  tongue.center.set(cz, cy);
  tongueLine.position.copy(jawPivot.position).negate(); // 舌のメッシュと同じ座標で描く
  const bins: Bin[] = Array.from({ length: BINS }, () => ({ ok: false, restR: 0, wallR: 0, fromLip: 0, push: 0 }));
  // 舌の表面(真ん中付近の頂点で、線ごとにいちばん外側)
  for (const m of byBase.get('Tongue') ?? []) {
    const pos = m.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getX(i)) > 0.006) continue;
      const dz = pos.getZ(i) - cz, dy = pos.getY(i) - cy;
      const a = Math.atan2(dy, dz);
      const ang = a < A_MIN ? a + Math.PI * 2 : a;
      const b = Math.round(binOf(ang));
      if (b < 0 || b >= BINS) continue;
      const r = Math.hypot(dz, dy);
      if (r > bins[b].restR) { bins[b].restR = r; bins[b].ok = true; }
    }
  }
  // 向かいの壁: 真ん中の面の近くにある、口蓋・軟口蓋・のどの奥の壁・上の前歯の頂点のうち、線ごとに舌の表面より外でいちばん近いもの
  // (左右の骨のつなぎ目がちょうど真ん中にあるので、線を飛ばして当てるより頂点で探すほうが確か)
  const WALLS = ['Maxilla', 'Palatine bone', 'Soft palate', 'Uvula of palate', 'Superior pharyngeal constrictor', 'Middle pharyngeal constrictor',
    'Inferior pharyngeal constrictor', 'Oropharynx', 'Laryngopharynx', 'Upper medial incisor', 'Epiglottis', 'Gingiva'];
  const wall = new Float32Array(BINS).fill(0);
  for (const name of WALLS) {
    for (const m of byBase.get(name) ?? []) {
      const pos = m.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        if (Math.abs(pos.getX(i)) > 0.008) continue;
        const dz = pos.getZ(i) - cz, dy = pos.getY(i) - cy;
        const a = Math.atan2(dy, dz);
        const ang = a < A_MIN ? a + Math.PI * 2 : a;
        const b = Math.round(binOf(ang));
        if (b < 0 || b >= BINS || !bins[b].ok) continue;
        const r = Math.hypot(dz, dy);
        if (r < bins[b].restR * 0.92 || r > bins[b].restR + 0.04) continue;
        if (!wall[b] || r < wall[b]) wall[b] = r;
      }
    }
  }
  // 見つからなかった線は、となりから補う
  for (let b = 0; b < BINS; b++) {
    if (!bins[b].ok) continue;
    if (wall[b]) { bins[b].wallR = wall[b]; continue; }
    let l = b - 1, r = b + 1;
    while (l >= 0 && !wall[l]) l--;
    while (r < BINS && !wall[r]) r++;
    const gl = l >= 0 ? wall[l] - bins[l].restR : NaN, gr = r < BINS ? wall[r] - bins[r].restR : NaN;
    const g = isNaN(gl) ? (isNaN(gr) ? 0.012 : gr) : isNaN(gr) ? gl : (gl + gr) / 2;
    bins[b].wallR = bins[b].restR + Math.max(0.002, g);
  }
  const pts: (THREE.Vector2 | null)[] = bins.map((bn, b) => (bn.ok ? new THREE.Vector2(cz + Math.cos(angOf(b)) * bn.wallR, cy + Math.sin(angOf(b)) * bn.wallR) : null));
  // 声道の真ん中の線(舌の表面と壁の中間)にそって、唇からの道のりを測る。
  // 頂点の粗さでがたつくので、壁の距離をならしてから。最後に、のどの奥の端から声帯までの距離を足すと
  // 男性の声道の長さ(17.5 cm)になるように全体の目盛りをそろえる
  const sm = bins.map((bn, b) => {
    if (!bn.ok) return 0;
    const vals: number[] = [];
    for (let j = b - 2; j <= b + 2; j++) if (j >= 0 && j < BINS && bins[j].ok) vals.push(bins[j].wallR - bins[j].restR);
    vals.sort((x, y) => x - y);
    return vals[vals.length >> 1];
  });
  const lipBox = boxOf(['Orbicularis oris muscle']);
  const lipPt = new THREE.Vector2(lipBox.max.z - (lipBox.max.z - lipBox.min.z) * 0.15, (lipBox.min.y + lipBox.max.y) / 2);
  const ary = boxOf(['Arytenoid cartilage']);
  const glot = ary.isEmpty() ? null : new THREE.Vector2((ary.min.z + ary.max.z) / 2, ary.min.y + (ary.max.y - ary.min.y) * 0.22);
  let acc = 0, first = -1, lastB = -1;
  let prev: THREE.Vector2 | null = null;
  for (let b = 0; b < BINS; b++) {
    if (!bins[b].ok) continue;
    const r = bins[b].restR + sm[b] / 2;
    const p = new THREE.Vector2(cz + Math.cos(angOf(b)) * r, cy + Math.sin(angOf(b)) * r);
    acc += prev ? p.distanceTo(prev) : p.distanceTo(lipPt);
    bins[b].fromLip = acc * 100; // m → cm
    if (first < 0) first = b;
    lastB = b;
    prev = p;
  }
  if (glot && prev && first >= 0 && lastB > first) {
    const want = 17.5 - prev.distanceTo(glot) * 100;
    const f0 = bins[first].fromLip, f1 = bins[lastB].fromLip;
    const k = Math.min(1.5, Math.max(0.5, (want - f0) / (f1 - f0)));
    for (const bn of bins) if (bn.ok) bn.fromLip = f0 + (bn.fromLip - f0) * k;
  }
  void pts;
  tongue.bins = bins;
  // 動かす頂点: 舌と、その中の筋肉
  for (const m of allMeshes) {
    if (!TONGUE_PARTS.test(m.userData.base)) continue;
    const geo = m.geometry;
    const pos = geo.getAttribute('position');
    const rest = new Float32Array(pos.array as Float32Array);
    const bin = new Float32Array(pos.count), dirY = new Float32Array(pos.count), dirZ = new Float32Array(pos.count), w = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const dz = rest[i * 3 + 2] - cz, dy = rest[i * 3 + 1] - cy;
      const r = Math.hypot(dz, dy) || 1e-6;
      const a0 = Math.atan2(dy, dz);
      const ang = a0 < A_MIN ? a0 + Math.PI * 2 : a0;
      const fb = Math.min(BINS - 1, Math.max(0, binOf(ang)));
      bin[i] = fb;
      dirY[i] = dy / r; dirZ[i] = dz / r;
      const near = bins[Math.round(fb)];
      const rel = near.ok ? r / near.restR : 0;
      // 表面に近い頂点ほどよく動く。横の方の頂点は少し控えめに
      const t = Math.min(1, Math.max(0, (rel - 0.25) / 0.7));
      const side = Math.abs(rest[i * 3]);
      w[i] = t * t * (3 - 2 * t) * (1 - 0.45 * Math.min(1, side / 0.025));
    }
    tongue.meshes.push({ geo, rest, bin, dirY, dirZ, w, normals: m.userData.base === 'Tongue' });
  }
}

/** 断面積の並び(のど → 唇)から、舌の頂点を動かす */
function shapeTongue(A: ArrayLike<number>, jawAngle: number, dt: number) {
  if (!tongue.bins.length) return;
  const n = A.length;
  const L = n * DX;
  const scale = L / 17.5; // 声道の短い声(女声・子ども)は、同じ頭の上で割合として当てはめる
  const piv = jawPivot.position;
  const cs = Math.cos(jawAngle), sn = Math.sin(jawAngle);
  const { center } = tongue;
  const k = 1 - Math.exp(-dt * 40);
  for (let b = 0; b < BINS; b++) {
    const bn = tongue.bins[b];
    if (!bn.ok) continue;
    // この線の位置の声道の断面積
    const x = L - bn.fromLip * scale; // のどからの距離
    const fi = Math.min(n - 1, Math.max(0, x / DX - 0.5));
    const i0 = Math.floor(fi), f = fi - i0;
    const a = A[i0] * (1 - f) + A[Math.min(n - 1, i0 + 1)] * f;
    const gap = areaToGap(a) * 0.01 / scale; // cm → m(短い声道は頭の大きさに合わせて広げる)
    const want = Math.max(bn.restR * 0.55, bn.wallR - gap);
    // あごが開くと舌ごと回るので、その分を差し引く
    const ang = angOf(b);
    const pz = center.x + Math.cos(ang) * bn.restR - piv.z, py = center.y + Math.sin(ang) * bn.restR - piv.y;
    const rz = py * sn + pz * cs + piv.z, ry = py * cs - pz * sn + piv.y;
    const rotR = (rz - center.x) * Math.cos(ang) + (ry - center.y) * Math.sin(ang);
    const push = Math.min(0.02, Math.max(-0.03, want - rotR));
    bn.push += (push - bn.push) * k;
  }
  // 線のない(舌の下側など)ところは、となりの値をのばす
  const P = new Float32Array(BINS);
  let last = 0;
  for (let b = 0; b < BINS; b++) { if (tongue.bins[b].ok) last = tongue.bins[b].push; P[b] = tongue.bins[b].ok ? tongue.bins[b].push : last; }
  // 舌の表面の真ん中の線(MRI の写真をなぞった線のように)
  const pts: THREE.Vector3[] = [];
  for (let b = 0; b < BINS; b++) {
    const bn = tongue.bins[b];
    if (!bn.ok) continue;
    const r = bn.restR + P[b];
    const a = angOf(b);
    pts.push(new THREE.Vector3(-0.0012, center.y + Math.sin(a) * r, center.x + Math.cos(a) * r));
  }
  if (pts.length > 3) {
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(curve, 90, 0.00075, 6, false);
    tongueLine.geometry.dispose();
    tongueLine.geometry = geo;
  }
  for (const m of tongue.meshes) {
    const pos = m.geo.getAttribute('position') as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let i = 0; i < pos.count; i++) {
      const fb = m.bin[i];
      const b0 = Math.floor(fb), fr = fb - b0;
      const d = (P[b0] * (1 - fr) + P[Math.min(BINS - 1, b0 + 1)] * fr) * m.w[i];
      arr[i * 3 + 1] = m.rest[i * 3 + 1] + m.dirY[i] * d;
      arr[i * 3 + 2] = m.rest[i * 3 + 2] + m.dirZ[i] * d;
    }
    pos.needsUpdate = true;
    if (m.normals) m.geo.computeVertexNormals();
  }
}

// ---------- 読みこみ ----------
const loader = new GLTFLoader();
for (const g of GROUPS) groupMeshes.set(g.id, []);

let modelBox = new THREE.Box3();
// .glb を配信できない置き場所(Claude のアーティファクト)では、npm run build:json で作った .gltf.json を読む。
// その中に埋めこんだデータ(data: URI)は読めない置き場所もあるので、自分で取り出してメモリ上で .glb に組み直す。
const MODEL_URLS = ['./models/head.glb', './models/head.gltf.json'];
async function fetchModel(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const buf = await res.arrayBuffer();
  if (new DataView(buf).getUint32(0, true) === 0x46546c67) return buf; // すでに .glb
  const json = JSON.parse(new TextDecoder().decode(buf));
  const uri: string = json.buffers[0].uri;
  const b64 = uri.slice(uri.indexOf(',') + 1);
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  delete json.buffers[0].uri;
  const pad = (n: number) => (n + 3) & ~3;
  const js = new TextEncoder().encode(JSON.stringify(json));
  const jsLen = pad(js.length);
  const binLen = pad(bin.length);
  const out = new Uint8Array(12 + 8 + jsLen + 8 + binLen);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.length, true);
  dv.setUint32(12, jsLen, true); dv.setUint32(16, 0x4e4f534a, true);
  out.fill(0x20, 20, 20 + jsLen); out.set(js, 20);
  const o = 20 + jsLen;
  dv.setUint32(o, binLen, true); dv.setUint32(o + 4, 0x004e4942, true);
  out.set(bin, o + 8);
  return out.buffer;
}
function loadModel(i: number) {
  fetchModel(MODEL_URLS[i])
    .then((buf) => loader.parseAsync(buf, './models/'))
    .then(onModel)
    .catch((e) => {
      if (i + 1 < MODEL_URLS.length) { loadModel(i + 1); return; }
      $('loading').textContent = 'モデルを読みこめませんでした';
      console.error(e);
    });
}
if (renderer) loadModel(0);
function onModel(gltf: { scene: THREE.Group }) {
  const meshes: THREE.Mesh[] = [];
  gltf.scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  for (const m of meshes) {
    let n: THREE.Object3D | null = m;
    while (n && !n.userData.name) n = n.parent;
    const part = (n?.userData.name as string) ?? m.name;
    const { group, base } = parseName(part);
    if (!mats.has(group)) continue;
    m.updateWorldMatrix(true, false);
    // 軽くするために整数で保存してある座標を、計算しやすい小数に戻してから位置を焼きこむ
    for (const name of ['position', 'normal'] as const) {
      const at = m.geometry.getAttribute(name);
      if (!at || at.array instanceof Float32Array) continue;
      const f = new Float32Array(at.count * 3);
      for (let i = 0; i < at.count; i++) { f[i * 3] = at.getX(i); f[i * 3 + 1] = at.getY(i); f[i * 3 + 2] = at.getZ(i); }
      m.geometry.setAttribute(name, new THREE.BufferAttribute(f, 3));
    }
    m.geometry.applyMatrix4(m.matrixWorld);
    m.position.set(0, 0, 0);
    m.rotation.set(0, 0, 0);
    m.scale.set(1, 1, 1);
    m.material = mats.get(group)!;
    m.userData = { part, base, group };
    root.add(m);
    groupMeshes.get(group)!.push(m);
    allMeshes.push(m);
    if (!byBase.has(base)) byBase.set(base, []);
    byBase.get(base)!.push(m);
  }
  // 真ん中(左右の中心)を x=0 に、頭全体の中心を原点にそろえる
  modelBox = new THREE.Box3();
  for (const m of allMeshes) { m.geometry.computeBoundingBox(); modelBox.union(m.geometry.boundingBox!); }
  const c = modelBox.getCenter(new THREE.Vector3());
  for (const m of allMeshes) { m.geometry.translate(-c.x, 0, -c.z); m.geometry.translate(0, -c.y, 0); m.geometry.computeBoundingSphere(); }
  modelBox.translate(c.clone().negate());
  buildRig();
  applyGroups();
  applyCut();
  setView('angle', true);
  $('loading').classList.add('done');
}

// ---------- パネル ----------
const groupState = new Map(GROUPS.map((g) => [g.id, { on: g.on, opacity: g.opacity }]));
const groupsEl = $('groups');
for (const g of GROUPS) {
  const row = document.createElement('label');
  row.className = 'grp';
  row.innerHTML = `<input type="checkbox" ${g.on ? 'checked' : ''}/><span><i class="sw" style="background:#${g.color.toString(16).padStart(6, '0')}"></i> ${g.label}</span><input type="range" min="0.05" max="1" step="0.05" value="${g.opacity}" title="濃さ"/>`;
  const [chk, , rng] = row.children as unknown as [HTMLInputElement, HTMLElement, HTMLInputElement];
  chk.addEventListener('change', () => { groupState.get(g.id)!.on = chk.checked; applyGroups(); });
  rng.addEventListener('input', () => { groupState.get(g.id)!.opacity = +rng.value; applyGroups(); });
  groupsEl.appendChild(row);
}
function applyGroups() {
  for (const g of GROUPS) {
    const st = groupState.get(g.id)!;
    setOpacity(g.id, st.opacity);
    for (const m of groupMeshes.get(g.id)!) m.visible = st.on;
  }
}

const cutOn = $<HTMLInputElement>('cut-on');
const cutEl = $<HTMLInputElement>('cut');
function applyCut() {
  if (!cutOn.checked) {
    clip.constant = 1e6;
    return;
  }
  const v = +cutEl.value;
  if (modelBox.isEmpty()) { clip.constant = 0; return; }
  const x = v >= 0 ? v * modelBox.max.x : -v * modelBox.min.x;
  clip.constant = x * S;
}
cutOn.addEventListener('change', applyCut);
cutEl.addEventListener('input', applyCut);
applyCut();

$('panel-toggle').addEventListener('click', () => {
  const p = $('panel');
  p.classList.toggle('closed');
  $('panel-toggle').setAttribute('aria-expanded', String(!p.classList.contains('closed')));
});
if (innerWidth <= 700) $('panel').classList.add('closed');

// ---------- 視点 ----------
type View = 'side' | 'front' | 'angle' | 'mouth' | 'throat';
let camAnim: { from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; t: number } | null = null;
function setView(v: View, instant = false) {
  const size = modelBox.getSize(new THREE.Vector3()).length() * S;
  const fit = (size / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (camera.aspect < 1 ? 0.72 / camera.aspect : 0.95);
  let target = new THREE.Vector3(0, 0, 0);
  let pos: THREE.Vector3;
  if (v === 'side') pos = new THREE.Vector3(fit, 0.05 * fit, 0);
  else if (v === 'front') pos = new THREE.Vector3(0, 0.05 * fit, fit);
  else if (v === 'angle') pos = new THREE.Vector3(fit * 0.75, fit * 0.18, fit * 0.62);
  else if (v === 'mouth') {
    // 真横から、舌と口蓋とのどの奥が一度に見える近さで
    const m = boxOf(['Tongue', 'Soft palate', 'Epiglottis']);
    target = m.getCenter(new THREE.Vector3()).multiplyScalar(S);
    pos = target.clone().add(new THREE.Vector3(fit * 0.5, 0, 0));
    const lift = fit * (camera.aspect < 1 ? 0.035 : 0.02);
    target.y -= lift;
    pos.y -= lift;
  } else {
    const lar = boxOf(['Thyroid cartilage', 'Epiglottis', 'Tongue']);
    target = lar.getCenter(new THREE.Vector3()).multiplyScalar(S);
    pos = target.clone().add(new THREE.Vector3(fit * 0.38, fit * 0.04, fit * 0.08));
  }
  if (v !== 'throat' && v !== 'mouth') {
    // 下の操作パネルに隠れないよう、頭を画面の上寄りに置く
    const lift = fit * (camera.aspect < 1 ? 0.03 : 0.075);
    target.y -= lift;
    pos.y -= lift;
  }
  if (instant) {
    camera.position.copy(pos);
    controls.target.copy(target);
    controls.update();
  } else {
    camAnim = { from: camera.position.clone(), to: pos, tFrom: controls.target.clone(), tTo: target, t: 0 };
  }
}
document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view as View)));

// ---------- 部位の名前(なぞる・タップ) ----------
const tip = $('tip');
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let selected: THREE.Mesh | null = null;
let hovered: THREE.Mesh | null = null;

function pick(e: PointerEvent): THREE.Mesh | null {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(allMeshes.filter((m) => m.visible), false);
  for (const h of hits) {
    if (h.point.x > clip.constant + 1e-4) continue; // 切って見えない側
    const g = (h.object.userData.group as Group);
    if (mats.get(g)!.opacity < 0.2) continue;
    return h.object as THREE.Mesh;
  }
  return null;
}
function highlight(m: THREE.Mesh | null, on: boolean) {
  if (!m) return;
  // 同じ材質を共有しているので、選んだ部位だけ専用の材質にする
  if (on) {
    const base = m.material as THREE.MeshStandardMaterial;
    const hl = base.clone();
    hl.emissive = new THREE.Color(0x3366ff);
    hl.emissiveIntensity = 0.6;
    m.userData.baseMat = base;
    m.material = hl;
  } else if (m.userData.baseMat) {
    (m.material as THREE.Material).dispose();
    m.material = m.userData.baseMat;
    delete m.userData.baseMat;
  }
}
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || e.buttons) { tip.hidden = true; return; }
  const m = pick(e);
  if (m !== hovered) hovered = m;
  if (!m) { tip.hidden = true; return; }
  const n = jaName(m.userData.part);
  tip.innerHTML = `${n.ja}<small>${n.en}</small>`;
  tip.style.left = e.clientX + 'px';
  tip.style.top = e.clientY + 'px';
  tip.hidden = false;
});
canvas.addEventListener('pointerleave', () => { tip.hidden = true; });
let downAt: { x: number; y: number } | null = null;
canvas.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 6) return;
  const m = pick(e);
  highlight(selected, false);
  selected = m;
  highlight(selected, true);
  const info = $('info');
  if (!m) { info.hidden = true; return; }
  const n = jaName(m.userData.part);
  $('info-ja').textContent = n.ja;
  $('info-en').textContent = n.en;
  info.hidden = false;
});

// ---------- 音の出口 ----------
// 声道の計算は 44.1 kHz で作るので、音の出口も同じ速さにする
let audio: { ctx: AudioContext; master: GainNode; analyser: AnalyserNode; wet: GainNode } | null = null;
const roomEl = $<HTMLInputElement>('room');
roomEl.addEventListener('change', () => { if (audio) audio.wet.gain.setTargetAtTime(roomEl.checked ? 1 : 0, audio.ctx.currentTime, 0.05); });
function getAudio() {
  if (!audio) {
    let ctx: AudioContext;
    try { ctx = new AudioContext({ sampleRate: SAMPLE_RATE }); } catch { ctx = new AudioContext(); }
    const master = ctx.createGain();
    master.gain.value = 0.9;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.6;
    analyser.minDecibels = -100;
    analyser.maxDecibels = -25;
    // 部屋の響き(鏡像法で作ったはね返り)を、そのままの声に足す
    const conv = ctx.createConvolver();
    conv.normalize = false;
    const [irL, irR] = roomResponse(ctx.sampleRate);
    const ir = ctx.createBuffer(2, irL.length, ctx.sampleRate);
    ir.copyToChannel(irL as Float32Array<ArrayBuffer>, 0); ir.copyToChannel(irR as Float32Array<ArrayBuffer>, 1);
    conv.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = roomEl.checked ? 1 : 0;
    master.connect(analyser);
    master.connect(conv); conv.connect(wet); wet.connect(ctx.destination);
    analyser.connect(ctx.destination);
    audio = { ctx, master, analyser, wet };
    live.connect(ctx, master);
  }
  if (audio.ctx.state === 'suspended') void audio.ctx.resume();
  return audio;
}

// ---------- その場で鳴らす声と、口の構えのスライダー ----------
const live = new LiveVoice();
const midiName = (m: number) => `${['ド', 'ド#', 'レ', 'レ#', 'ミ', 'ファ', 'ファ#', 'ソ', 'ソ#', 'ラ', 'ラ#', 'シ'][m % 12]}${Math.floor(m / 12) - 1}`;
const midiToHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

type SliderKey = 'X' | 'D' | 'jaw' | 'lip' | 'velum' | 'abduct';
const sliders: Record<SliderKey, HTMLInputElement> = {
  X: $('s-x'), D: $('s-d'), jaw: $('s-jaw'), lip: $('s-lip'), velum: $('s-velum'), abduct: $('s-abduct'),
};
const holdEl = $<HTMLInputElement>('hold');
function readSliders() {
  const t = live.target;
  t.p = { ...t.p, X: +sliders.X.value, D: +sliders.D.value, jaw: +sliders.jaw.value, lip: +sliders.lip.value };
  t.velum = +sliders.velum.value;
  t.abduct = +sliders.abduct.value;
}
for (const el of Object.values(sliders)) el.addEventListener('input', () => { readSliders(); if (holdEl.checked) startLive(); });
holdEl.addEventListener('change', () => { if (holdEl.checked) { stopSpeech(); startLive(); readSliders(); live.target.on = true; } else live.target.on = !!held; });
function showSliders(p: VowelP, velum: number, abduct: number) {
  const vals: Record<SliderKey, number> = { X: p.X, D: p.D, jaw: p.jaw, lip: p.lip, velum, abduct };
  for (const k of Object.keys(sliders) as SliderKey[]) if (document.activeElement !== sliders[k]) sliders[k].value = String(vals[k]);
}
function startLive() { getAudio(); }

// ---------- 声の種類・高さ ----------
const kindEl = $<HTMLSelectElement>('voice-kind');
const pitchEl = $<HTMLInputElement>('pitch');
const pitchName = $('pitch-name');
function applyPitch() {
  const m = +pitchEl.value;
  pitchName.textContent = midiName(m);
  live.target.f0 = midiToHz(m);
}
pitchEl.addEventListener('input', applyPitch);
kindEl.addEventListener('change', () => {
  const k = kindEl.value as VoiceKind;
  live.setKind(k);
  pitchEl.value = String(VOICE_KINDS[k].pitch);
  applyPitch();
});
live.setKind(kindEl.value as VoiceKind);
pitchEl.value = String(VOICE_KINDS[kindEl.value as VoiceKind].pitch);
applyPitch();

// ---------- あいうえおボタン(押している間だけ声が出る) ----------
let held: Vowel | null = null;
function vowelOn(v: Vowel) {
  stopSpeech();
  startLive();
  held = v;
  live.target.p = { ...VOWELS[v] };
  live.target.velum = 0;
  live.target.abduct = 0.006;
  live.target.on = true;
  showSliders(VOWELS[v], 0, 0.012);
  document.querySelectorAll<HTMLButtonElement>('[data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
}
function vowelOff(v?: Vowel) {
  if (v && held !== v) return;
  held = null;
  live.target.on = holdEl.checked;
  document.querySelectorAll<HTMLButtonElement>('[data-v]').forEach((b) => b.classList.remove('on'));
}
document.querySelectorAll<HTMLButtonElement>('[data-v]').forEach((b) => {
  const v = b.dataset.v as Vowel;
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); vowelOn(v); });
  b.addEventListener('pointerup', () => vowelOff(v));
  b.addEventListener('pointercancel', () => vowelOff(v));
});
const KEYS: Record<string, Vowel> = { a: 'a', i: 'i', u: 'u', e: 'e', o: 'o' };
addEventListener('keydown', (e) => {
  const v = KEYS[e.key.toLowerCase()];
  if (v && !e.repeat && !(e.target instanceof HTMLInputElement && e.target.type !== 'range') && !(e.target instanceof HTMLSelectElement)) vowelOn(v);
});
addEventListener('keyup', (e) => {
  const v = KEYS[e.key.toLowerCase()];
  if (v) vowelOff(v);
});

// ---------- 文をしゃべる・うたう ----------
const textEl = $<HTMLInputElement>('text');
const speedEl = $<HTMLInputElement>('speed');
const moraeEl = $('morae');
const noteEl = $('say-note');
const NOTE = noteEl.textContent ?? '';
// ページが落ち着いたら、辞書を先に読みこんでおく
setTimeout(() => { void ensureDict(true); }, 2500);

const EXAMPLES = [
  'こんにちは。わたしは、こえのからくりです。',
  '今日は、いい天気ですね。',
  '東京駅から新幹線に乗って、大阪へ行きました。',
  '明日の朝、駅の前で待っていますよ。',
  'あいうえお、かきくけこ、さしすせそ、たちつてと、なにぬねの。',
  'はひふへほ、まみむめも、やゆよ、らりるれろ、わをん。',
  'がぎぐげご、ざじずぜぞ、だぢづでど、ばびぶべぼ、ぱぴぷぺぽ。',
  'きゃきゅきょ、しゃしゅしょ、ちゃちゅちょ、りゃりゅりょ。',
  'きょうは、いいてんきですね？',
  'ラーメン、いっしょに たべにいこう！',
  'は\'しで たべる。はし\'を わたる。',
];
$('examples').innerHTML = EXAMPLES.map((t, i) => `<button type="button" data-ex="${i}">${t.length > 12 ? t.slice(0, 12) + '…' : t}</button>`).join('');
$('examples').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-ex]');
  if (!b) return;
  textEl.value = EXAMPLES[+b.dataset.ex!];
  void say(false);
});

// かえるのうた(ドイツ民謡)のメロディー: [ノート番号, 拍数]
const MELODY: [number, number][] = [
  [60, 1], [62, 1], [64, 1], [65, 1], [64, 1], [62, 1], [60, 2],
  [64, 1], [65, 1], [67, 1], [69, 1], [67, 1], [65, 1], [64, 2],
  [60, 2], [60, 2], [60, 2], [60, 2],
  [60, 0.5], [60, 0.5], [62, 0.5], [62, 0.5], [64, 0.5], [64, 0.5], [65, 0.5], [65, 0.5], [64, 1], [62, 1], [60, 2],
];

let speechSrc: AudioBufferSourceNode | null = null;
let utter: { u: Utterance; start: number } | null = null;

function stopSpeech() {
  if (speechSrc) { try { speechSrc.stop(); } catch { /* もう止まっている */ } }
  speechSrc = null;
  utter = null;
  moraeEl.querySelectorAll('.now').forEach((x) => x.classList.remove('now'));
  editor.setPlayhead(-1);
  $('sing').classList.remove('on');
  $('speak').classList.remove('on');
}

// 漢字かなまじり文を読むための辞書(数 MB)。はじめて「しゃべる」「うたう」を押したときに読みこむ
let jaDict: JaDict | null = null;
let dictFailed = false;
async function ensureDict(quiet = false): Promise<JaDict | null> {
  if (jaDict || dictFailed) return jaDict;
  if (!quiet) noteEl.textContent = '辞書を読みこんでいます…(はじめの 1 回だけ)';
  try { jaDict = await loadJaDict('./dict/ja-dict.json'); }
  catch (e) { console.warn('辞書を読みこめませんでした', e); dictFailed = true; }
  return jaDict;
}

// ---------- 抑揚と長さの手直し ----------
const edWrap = $<HTMLDetailsElement>('ed-wrap');
const editor = new PitchEditor($<HTMLCanvasElement>('ed'), $('ed-info'), $<HTMLInputElement>('ed-snap'), () => (utter ? stopSpeech() : void say(lastSing)));
let lastSing = false;
document.querySelectorAll<HTMLInputElement>('input[name="ed-tool"]').forEach((r) => r.addEventListener('change', () => { if (r.checked) editor.setTool(r.value as never); }));
$('ed-play').addEventListener('click', () => (utter ? stopSpeech() : void say(lastSing)));
$('ed-undo').addEventListener('click', () => editor.undoLast());
$('ed-clear').addEventListener('click', () => { if (confirm('この文の手直しをすべて消しますか?')) editor.clear(); });
$('ed-reading').addEventListener('click', async () => {
  const r = readJapanese(textEl.value, await ensureDict());
  textEl.value = r.text;
  textEl.focus();
});
edWrap.addEventListener('toggle', () => { if (edWrap.open) void prepare(lastSing); });

/** 文を読んで拍に分け、話し方の設定と手直しをそろえる(音はまだ作らない) */
async function prepare(singing: boolean) {
  const reading = readJapanese(textEl.value, await ensureDict());
  const { morae, skipped } = parse(reading.text);
  const pitch = +pitchEl.value;
  const opts: SpeakOptions = {
    voice: kindEl.value as VoiceKind,
    pitch: pitch - (singing ? 0 : 2),
    speed: +speedEl.value,
    sing: singing ? { melody: MELODY.map(([n, b]) => [n + (pitch - 60), b] as [number, number]), beat: 0.34 / +speedEl.value } : undefined,
  };
  const key = `${singing ? 'sing' : 'talk'}|${reading.text}|${morae.length}`;
  lastSing = singing;
  if (morae.length) editor.setSource({ key, morae, pitch: opts.pitch, plan: (e) => speak(morae, { ...opts, planOnly: true, edit: e }) });
  return { reading, morae, skipped, opts, key };
}

async function say(singing: boolean) {
  vowelOff();
  holdEl.checked = false;
  live.target.on = false;
  stopSpeech();
  const btn0 = $(singing ? 'sing' : 'speak');
  btn0.classList.add('busy');
  const { reading, morae, skipped, opts, key } = await prepare(singing);
  btn0.classList.remove('busy');
  const bad = [...new Set([...skipped, ...reading.unknown])];
  noteEl.textContent = bad.length
    ? `読めない文字をとばしました: ${bad.join(' ')}`
    : dictFailed ? '辞書を読みこめなかったので、ひらがな・カタカナだけ読みます。' + NOTE : NOTE;
  noteEl.classList.toggle('warn', bad.length > 0 || dictFailed);
  // 拍の並び。アクセントで高いところは上に出す(東京式: 句の 1 拍目は低く、2 拍目から核まで高い)
  const high = new Set<number>();
  if (!singing) {
    for (const ap of accentPhrases(morae, parse)) {
      for (let k = ap.start; k < ap.end; k++) {
        const pos = k - ap.start + 1;
        const hi = ap.type === 1 ? pos === 1 : pos >= 2 && (ap.type === 0 || pos <= ap.type);
        if (hi) high.add(k);
      }
    }
  }
  moraeEl.textContent = '';
  morae.forEach((m, k) => {
    const sp = document.createElement('span');
    sp.textContent = m.kana === ' ' || m.kana === '　' ? '·' : m.kana;
    const cls: string[] = [];
    if (m.kind === 'pause') cls.push('p');
    if (m.devoiced) cls.push('dv');
    if (high.has(k)) cls.push('hi');
    sp.className = cls.join(' ');
    sp.title = m.devoiced ? '声帯をふるわせない音(無声化)' : '';
    moraeEl.appendChild(sp);
  });
  if (!morae.length) return;
  const { ctx, master } = getAudio();
  const btn = btn0;
  btn.classList.add('busy');
  // 声道の計算には少し時間がかかるので、ボタンの表示を変えてから始める
  setTimeout(() => {
    const u = speak(morae, { ...opts, edit: editor.editFor(key) });
    btn.classList.remove('busy');
    const buf = ctx.createBuffer(1, u.samples.length, u.sampleRate);
    buf.copyToChannel(u.samples as Float32Array<ArrayBuffer>, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(master);
    const start = ctx.currentTime + 0.05;
    src.start(start);
    src.onended = () => { if (speechSrc === src) stopSpeech(); };
    speechSrc = src;
    utter = { u, start };
    btn.classList.add('on');
  }, 30);
}
$('say').addEventListener('submit', (e) => { e.preventDefault(); void say(false); });
$('sing').addEventListener('click', () => (utter ? stopSpeech() : void say(true)));
textEl.addEventListener('keydown', (e) => e.stopPropagation());
textEl.addEventListener('keyup', (e) => e.stopPropagation());

// ---------- クレジット ----------
$('credit-open').addEventListener('click', () => $<HTMLDialogElement>('credits').showModal());

// ---------- 毎フレーム ----------
if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__koe = { allMeshes, byBase, tongue, live, state: () => ({ audio: audio && { t: audio.ctx.currentTime, st: audio.ctx.state, sr: audio.ctx.sampleRate }, utter: utter && { start: utter.start, dur: utter.u.duration } }) };
const tube = new TubeView($<HTMLCanvasElement>('tube'), $('formants'));
const timer = new THREE.Timer();
let phase = 0;
function frame() {
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.05);

  if (camAnim) {
    camAnim.t = Math.min(1, camAnim.t + dt * 1.8);
    const k = 1 - Math.pow(1 - camAnim.t, 3);
    camera.position.lerpVectors(camAnim.from, camAnim.to, k);
    controls.target.lerpVectors(camAnim.tFrom, camAnim.tTo, k);
    if (camAnim.t >= 1) camAnim = null;
  }
  controls.update();

  // いまの声道の様子: しゃべっている間は計算したときの記録、それ以外はその場の声の計算から
  let A: ArrayLike<number>, velum: number, agMin: number, agMax: number, jaw: number, noiseAt: number, velumAt: number;
  let fromUtter = false;
  if (utter && audio) {
    const t = audio.ctx.currentTime - utter.start;
    if (t >= 0 && t <= utter.u.duration) {
      if (edWrap.open) editor.setPlayhead(t);
      const fr = utter.u.frameAt(t);
      A = fr.A; velum = fr.velum; agMin = fr.agMin; agMax = fr.agMax; jaw = fr.jaw; noiseAt = fr.noiseAt;
      velumAt = Math.round(utter.u.sections * 0.56);
      fromUtter = true;
      const idx = utter.u.times.findIndex(([s0, s1]) => t >= s0 && t < s1);
      moraeEl.querySelectorAll('span').forEach((sp, i) => sp.classList.toggle('now', i === idx));
    }
  }
  if (!fromUtter) {
    const tr = live.tract;
    A = tr.A; velum = live.cur.velum; jaw = live.cur.p.jaw; velumAt = tr.velumAt;
    agMin = live.sounding ? live.agMin : live.cur.abduct;
    agMax = live.sounding ? live.agMax : live.cur.abduct;
    noiseAt = live.sounding && tr.out.turb ? tr.out.constriction : -1;
    if (!held && !holdEl.checked) {
      // 声を出していないときは、力を抜いた構えで鼻から息をしている
      live.target.p = { ...NEUTRAL, jaw: 0.08, lip: 1.2 };
      live.target.velum = 1.0;
    }
    if (live.sounding || held) showSliders(live.cur.p, live.cur.velum, live.cur.abduct);
  }
  A = A!; velum = velum!; agMin = agMin!; agMax = agMax!; jaw = jaw!; noiseAt = noiseAt!; velumAt = velumAt!;

  // あご・舌・軟口蓋・唇
  const jawAngle = jaw * 0.2;
  jawPivot.rotation.x = jawAngle;
  shapeTongue(A, jawAngle, dt);
  tongueLine.visible = cutOn.checked && groupState.get('tongue')!.on;
  velumPivot.rotation.x = 0.32 * (1 - Math.min(1, velum / 0.9));
  const lipA = A[A.length - 1];
  for (const m of lips) m.scale.x = 1 - Math.min(1, Math.max(0, 1 - lipA / 4)) * 0.3;

  // 声帯: すき間の面積を角度に。震えは本当は 1 秒に 100 回以上なので、見えるようにゆっくりにしてある
  phase += dt * 6;
  const ag = agMin + (agMax - agMin) * (0.5 + 0.5 * Math.sin(phase * Math.PI * 2));
  for (const f of folds) {
    const open = Math.min(0.3, (ag / 0.3) * 0.22);
    const cur = f.pivot.rotation.y - f.baseYaw;
    const want = -f.side * open;
    f.pivot.rotation.y = f.baseYaw + cur + (want - cur) * (1 - Math.exp(-dt * 25));
  }

  tube.draw({ A, velum, velumAt, ag, noiseAt }, audio && (fromUtter || live.sounding) ? audio.analyser : null, audio?.ctx.sampleRate ?? SAMPLE_RATE);

  renderer?.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();

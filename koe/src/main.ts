import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GROUPS, jaName, parseName, type Group } from './names';
import { Voice, midiToHz, midiName, type Vowel } from './voice';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------- 画面の土台 ----------
const canvas = $<HTMLCanvasElement>('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.localClippingEnabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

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
  renderer.setSize(w, h, false);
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
    roughness: g.id === 'tract' || g.id === 'folds' ? 0.45 : g.id === 'teeth' ? 0.3 : 0.75,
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

const jawPivot = new THREE.Group(); // 顎関節を軸に回る(下あご・下の歯・口の底の筋肉)
const tongueRig = new THREE.Group(); // あごの中で前後・上下に動く舌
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

  for (const m of allMeshes) {
    const base = m.userData.base as string;
    if (TONGUE_PARTS.test(base)) tongueRig.attach(m);
    else if (JAW_PARTS.test(base)) jawPivot.attach(m);
    if (base === 'Orbicularis oris muscle') lips.push(m);
  }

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

// ---------- 読みこみ ----------
const draco = new DRACOLoader().setDecoderPath({ js: './draco/draco_wasm_wrapper.js', wasm: './draco/draco_decoder.wasm' });
const loader = new GLTFLoader().setDRACOLoader(draco);
for (const g of GROUPS) groupMeshes.set(g.id, []);

let modelBox = new THREE.Box3();
loader.load('./models/head.glb', (gltf) => {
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
}, undefined, (e) => {
  $('loading').textContent = 'モデルを読みこめませんでした';
  console.error(e);
});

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
type View = 'side' | 'front' | 'angle' | 'throat';
let camAnim: { from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; t: number } | null = null;
function setView(v: View, instant = false) {
  const size = modelBox.getSize(new THREE.Vector3()).length() * S;
  const fit = (size / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (camera.aspect < 1 ? 0.72 / camera.aspect : 0.95);
  let target = new THREE.Vector3(0, 0, 0);
  let pos: THREE.Vector3;
  if (v === 'side') pos = new THREE.Vector3(fit, 0.05 * fit, 0);
  else if (v === 'front') pos = new THREE.Vector3(0, 0.05 * fit, fit);
  else if (v === 'angle') pos = new THREE.Vector3(fit * 0.75, fit * 0.18, fit * 0.62);
  else {
    const lar = boxOf(['Thyroid cartilage', 'Epiglottis', 'Tongue']);
    target = lar.getCenter(new THREE.Vector3()).multiplyScalar(S);
    pos = target.clone().add(new THREE.Vector3(fit * 0.38, fit * 0.04, fit * 0.08));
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

// ---------- 口の形 ----------
type Shape = { jaw: number; front: number; high: number; round: number };
const REST: Shape = { jaw: 0.05, front: 0, high: 0, round: 0 };
const SHAPES: Record<Vowel, Shape> = {
  a: { jaw: 0.9, front: 0, high: -0.9, round: 0.1 },
  i: { jaw: 0.15, front: 0.9, high: 0.9, round: 0 },
  u: { jaw: 0.2, front: -0.6, high: 0.8, round: 0.45 },
  e: { jaw: 0.45, front: 0.6, high: 0.2, round: 0 },
  o: { jaw: 0.55, front: -0.9, high: -0.2, round: 0.9 },
};
const sliders = {
  jaw: $<HTMLInputElement>('jaw'),
  front: $<HTMLInputElement>('tfront'),
  high: $<HTMLInputElement>('thigh'),
  round: $<HTMLInputElement>('round'),
};
const shape: Shape = { ...REST };
let target: Shape = { ...REST };
for (const [k, el] of Object.entries(sliders)) {
  el.addEventListener('input', () => { target = { ...target, [k]: +el.value }; });
}
function setShape(s: Shape) {
  target = { ...s };
}

// ---------- 声 ----------
const voice = new Voice();
const pitchEl = $<HTMLInputElement>('pitch');
const pitchName = $('pitch-name');
function applyPitch() {
  const m = +pitchEl.value;
  pitchName.textContent = midiName(m).replace(/(\D+)(\d)/, '$1$2');
  voice.setPitch(midiToHz(m));
}
pitchEl.addEventListener('input', applyPitch);
applyPitch();

let held: Vowel | null = null;
function vowelOn(v: Vowel) {
  stopSong();
  held = v;
  voice.start(v);
  setShape(SHAPES[v]);
  document.querySelectorAll<HTMLButtonElement>('[data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
}
function vowelOff(v?: Vowel) {
  if (v && held !== v) return;
  held = null;
  voice.stop();
  setShape(REST);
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
  if (v && !e.repeat && !(e.target instanceof HTMLInputElement && e.target.type !== 'range')) vowelOn(v);
});
addEventListener('keyup', (e) => {
  const v = KEYS[e.key.toLowerCase()];
  if (v) vowelOff(v);
});

// かえるのうた(ドイツ民謡)のはじめを母音だけで
const SONG: [Vowel, number, number][] = [
  ['a', 60, 1], ['e', 62, 1], ['u', 64, 1], ['o', 65, 1], ['u', 64, 1], ['a', 62, 1], ['a', 60, 2],
  ['i', 64, 1], ['o', 65, 1], ['e', 67, 1], ['e', 69, 1], ['u', 67, 1], ['u', 65, 1], ['o', 64, 2],
];
let songTimers: number[] = [];
function stopSong() {
  songTimers.forEach(clearTimeout);
  songTimers = [];
  $('sing').classList.remove('on');
}
$('sing').addEventListener('click', () => {
  if (songTimers.length) { stopSong(); vowelOff(); return; }
  const beat = 380;
  let t = 0;
  const shift = +pitchEl.value - 60;
  $('sing').classList.add('on');
  for (const [v, note, len] of SONG) {
    songTimers.push(window.setTimeout(() => {
      voice.setPitch(midiToHz(note + shift), 0.02);
      voice.start(v);
      setShape(SHAPES[v]);
    }, t));
    // 音と音の間に少しだけ口を戻す
    songTimers.push(window.setTimeout(() => setShape({ ...SHAPES[v], jaw: SHAPES[v].jaw * 0.6 }), t + len * beat - 70));
    t += len * beat;
  }
  songTimers.push(window.setTimeout(() => { voice.stop(); setShape(REST); stopSong(); applyPitch(); }, t));
});

// ---------- クレジット ----------
$('credit-open').addEventListener('click', () => $<HTMLDialogElement>('credits').showModal());

// ---------- 毎フレーム ----------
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

  // 口の形をなめらかに目標へ
  const a = 1 - Math.exp(-dt * 14);
  (Object.keys(shape) as (keyof Shape)[]).forEach((k) => { shape[k] += (target[k] - shape[k]) * a; });
  for (const [k, el] of Object.entries(sliders)) {
    if (document.activeElement !== el) el.value = String(shape[k as keyof Shape]);
  }
  jawPivot.rotation.x = shape.jaw * 0.32;
  tongueRig.position.set(0, shape.high * 0.006, shape.front * 0.007);
  tongueRig.rotation.x = -shape.jaw * 0.12;
  for (const m of lips) m.scale.x = 1 - shape.round * 0.28;

  // 声帯: 息をしているときは開いて、声を出すと閉じて震える(震えは見えるようにゆっくりにしてある)
  phase += dt * 9;
  for (const f of folds) {
    const open = voice.sounding ? 0.01 + Math.max(0, Math.sin(phase * Math.PI)) * 0.05 : 0.22;
    const cur = f.pivot.rotation.y - f.baseYaw;
    const want = -f.side * open;
    f.pivot.rotation.y = f.baseYaw + cur + (want - cur) * (1 - Math.exp(-dt * 20));
  }

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();

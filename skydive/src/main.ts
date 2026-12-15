import * as THREE from 'three';
import './style.css';
import { STAGES, type Stage } from './stages';
import { World, TARGET } from './world';
import { Diver, POSES, mixPose } from './diver';
import { readControls, type Controls } from './input';
import { initAudio, setWind, sfx } from './audio';
import { clamp, lerp } from './noise';

const G = 9.8;
const DEPLOY_MAX = 1800; // これより高い所では開けない(対地)
const ZONE_HI = 750; // おすすめの開傘高度
const ZONE_LO = 400;
const AAD_ALT = 160; // 自動で開く高さ

type Phase = 'title' | 'plane' | 'free' | 'opening' | 'canopy' | 'landed' | 'result';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------- 描画の準備 ----------
const canvas = $<HTMLCanvasElement>('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 40000);

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// 空気中のちり(速さを感じるため)
const DUST_N = 900;
const DUST_R = 50;
const dustGeo = new THREE.BufferGeometry();
const dustPos = new Float32Array(DUST_N * 3);
for (let i = 0; i < DUST_N * 3; i++) dustPos[i] = (Math.random() * 2 - 1) * DUST_R;
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.12, transparent: true, opacity: 0.55, depthWrite: false }));
dust.frustumCulled = false;

// ---------- ゲームの状態 ----------
let stageIdx = 0;
let world: World;
let diver: Diver;
let phase: Phase = 'title';
let paused = false;
let camMode = 0;

const pos = new THREE.Vector3();
const vAir = new THREE.Vector2(); // 空気に対する横の速さ
let vy = 0;
let heading = 0;
let camYaw = 0;
let phaseT = 0; // 今のフェーズに入ってからの時間
let planeT = 0; // 飛行機が出てからの時間
let clock = 0; // ジャンプしてからの時間
let worldT = 0;
let openAmt = 0;
let flareE = 1;
let flaring = false;
let lastWarn = 0;
let prevY = 0;
const camOff = new THREE.Vector3(0, 6, -10);
const camLook = new THREE.Vector3();

interface Score {
  rings: number;
  ringPts: number;
  combo: number;
  maxCombo: number;
  speedBonus: number;
  deploy: { label: string; pts: number };
  landing: { label: string; pts: number };
  accuracy: { label: string; pts: number };
  dist: number;
  landVy: number;
  crashed: boolean;
}
let sc: Score;

function newScore(): Score {
  return {
    rings: 0,
    ringPts: 0,
    combo: 0,
    maxCombo: 0,
    speedBonus: 0,
    deploy: { label: '-', pts: 0 },
    landing: { label: '-', pts: 0 },
    accuracy: { label: '-', pts: 0 },
    dist: 0,
    landVy: 0,
    crashed: false,
  };
}
const total = () => sc.ringPts + sc.speedBonus + sc.deploy.pts + sc.landing.pts + sc.accuracy.pts;

// ---------- ベストスコア ----------
const bestKey = (s: Stage) => 'soradive.best.' + s.id;
const getBest = (s: Stage) => Number(localStorage.getItem(bestKey(s)) || 0);

// ---------- 画面 ----------
const hud = $('hud');
const titleEl = $('title');
const pauseEl = $('pause');
const resultEl = $('result');
const msgEl = $('msg');
const subEl = $('sub');
const keysEl = $('keys');
let msgTimer = 0;

function showMsg(text: string, cls = '', dur = 1.6, sub = '') {
  msgEl.textContent = text;
  msgEl.className = cls;
  msgEl.style.opacity = '1';
  subEl.textContent = sub;
  msgTimer = dur;
}

function popup(text: string, cls = '') {
  const el = document.createElement('div');
  el.className = 'pop ' + cls;
  el.textContent = text;
  el.style.top = -$('popups').childElementCount * 34 + 'px';
  $('popups').appendChild(el);
  setTimeout(() => el.remove(), 1300);
}

function setKeys(list: [string, string][]) {
  keysEl.innerHTML = list.map(([k, t]) => `<b>${k}</b>${t}`).join(' ');
}

function buildStageCards() {
  const box = $('stages');
  box.innerHTML = '';
  STAGES.forEach((s, i) => {
    const b = document.createElement('button');
    b.className = 'stage' + (i === stageIdx ? ' sel' : '');
    const best = getBest(s);
    b.innerHTML = `<h3>${i + 1}. ${s.name}</h3><p>${s.desc}</p><div class="meta">高度 ${s.exitAlt}m ・ リング ${s.rings}個 ・ 風 ${Math.hypot(...s.wind).toFixed(1)}m/s</div><div class="best">${best ? 'ベスト ' + best + ' 点' : 'まだ遊んでいません'}</div>`;
    b.addEventListener('mouseenter', () => selectStage(i));
    b.addEventListener('click', () => {
      selectStage(i);
      startRun();
    });
    box.appendChild(b);
  });
}

function selectStage(i: number) {
  if (i === stageIdx && world) return;
  stageIdx = i;
  document.querySelectorAll('.stage').forEach((el, k) => el.classList.toggle('sel', k === i));
  loadWorld();
}

// ---------- ワールドの読み込み ----------
function loadWorld() {
  if (world) {
    world.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
  }
  world = new World(STAGES[stageIdx]);
  diver = new Diver();
  world.scene.add(diver.root, dust);
}

function gotoTitle() {
  phase = 'title';
  paused = false;
  hud.hidden = true;
  pauseEl.hidden = true;
  resultEl.hidden = true;
  titleEl.hidden = false;
  buildStageCards();
  setWind(0);
}

function startRun() {
  initAudio();
  loadWorld();
  sc = newScore();
  titleEl.hidden = true;
  resultEl.hidden = true;
  pauseEl.hidden = true;
  hud.hidden = false;
  paused = false;
  phase = 'plane';
  phaseT = 0;
  planeT = 0;
  clock = 0;
  openAmt = 0;
  flareE = 1;
  vy = 0;
  vAir.set(0, 0);
  heading = world.exitHeading;
  camYaw = heading;
  diver.setPose(POSES.stand);
  diver.setCanopy(0, 0);
  world.setNextRing(0);
  $('altbar').style.display = '';
  showMsg('もうすぐ降下地点', '', 2.5);
  setKeys([
    ['Space', 'ジャンプ'],
    ['Esc', '一時停止'],
  ]);
}

// ---------- 計算の補助 ----------
const fwd3 = (h: number) => new THREE.Vector3(Math.cos(h), 0, Math.sin(h));

function wind(t: number): THREE.Vector2 {
  const s = world.stage;
  const g = s.gust * (Math.sin(t * 0.37) + Math.sin(t * 0.91 + 1.3)) * 0.5;
  const g2 = s.gust * Math.sin(t * 0.53 + 2.1) * 0.5;
  const wl = Math.hypot(s.wind[0], s.wind[1]) || 1;
  const ux = s.wind[0] / wl;
  const uz = s.wind[1] / wl;
  return new THREE.Vector2(s.wind[0] + ux * g - uz * g2, s.wind[1] + uz * g + ux * g2);
}

const agl = () => pos.y - world.ground(pos.x, pos.z);

function nextRingIdx(): number {
  return world.rings.findIndex((r) => r.state === 'wait');
}

// ---------- 1コマ分の更新 ----------
function planeDoor(t: number): { p: THREE.Vector3; planePos: THREE.Vector3 } {
  const f = fwd3(world.exitHeading);
  const planePos = world.exit.clone().addScaledVector(f, (t - 6) * 45);
  planePos.y = world.stage.exitAlt + 2;
  world.plane.position.copy(planePos);
  world.plane.rotation.y = -world.exitHeading;
  const door = new THREE.Vector3(-2.5, -0.5, -1.6).applyEuler(world.plane.rotation).add(planePos);
  return { p: door, planePos };
}

function jump() {
  phase = 'free';
  phaseT = 0;
  clock = 0;
  const f = fwd3(world.exitHeading);
  vAir.set(f.x * 40, f.z * 40);
  vy = -2;
  sfx.jump();
  showMsg('GO!', 'good', 1.0);
  setKeys([
    ['A/D', '向き'],
    ['W', '前へ'],
    ['S', 'ブレーキ'],
    ['Shift', '急降下'],
    ['Space', '開傘'],
    ['C', 'カメラ'],
  ]);
}

function updatePlane(dt: number, c: Controls) {
  phaseT += dt;
  const { p } = planeDoor(planeT);
  pos.copy(p);
  heading = world.exitHeading;
  diver.blendTo(POSES.stand, 0.2);
  const toExit = (6 - planeT) * 45;
  if (toExit > 0) subEl.textContent = `降下地点まで ${Math.round(toExit)}m ・ Space でジャンプ`;
  if (planeT > 5.8 && planeT - dt <= 5.8) showMsg('いまだ!', 'good', 1.5, 'Space でジャンプ');
  if (c.actionPressed && phaseT > 0.6) jump();
  else if (planeT > 10) jump();
}

function checkRings(y0: number, y1: number, speed: number) {
  for (const r of world.rings) {
    if (r.state !== 'wait') continue;
    if (y0 >= r.pos.y && y1 < r.pos.y) {
      const d = Math.hypot(pos.x - r.pos.x, pos.z - r.pos.z);
      if (d < r.radius) {
        r.state = 'pass';
        sc.rings++;
        sc.combo++;
        sc.maxCombo = Math.max(sc.maxCombo, sc.combo);
        const pts = (r.gold ? 300 : 100) + (sc.combo - 1) * 25;
        sc.ringPts += pts;
        if (r.gold) {
          sfx.gold();
          popup(`ゴールド +${pts}`, 'gold');
        } else {
          sfx.ring(sc.combo);
          popup(`+${pts}` + (sc.combo > 1 ? `  コンボ×${sc.combo}` : ''));
        }
        if (speed > 220) {
          sc.speedBonus += 50;
          popup('ハイスピード +50');
        }
      } else {
        r.state = 'miss';
        sc.combo = 0;
        sfx.miss();
        popup('ミス', 'bad');
      }
    } else if (y1 < r.pos.y - 5) {
      r.state = 'miss';
      sc.combo = 0;
    }
  }
  world.setNextRing(nextRingIdx());
}

function deploy(auto: boolean) {
  const a = agl();
  if (auto) sc.deploy = { label: '自動開傘(低すぎ)', pts: -300 };
  else if (a <= ZONE_HI && a >= ZONE_LO) sc.deploy = { label: `ナイス開傘 ${Math.round(a)}m`, pts: 200 };
  else if (a > ZONE_HI) sc.deploy = { label: `早めの開傘 ${Math.round(a)}m`, pts: 50 };
  else sc.deploy = { label: `低い開傘 ${Math.round(a)}m`, pts: 0 };
  if (auto) showMsg('自動開傘!', 'warn', 1.5, '低すぎた…');
  else popup(sc.deploy.label + (sc.deploy.pts ? ` +${sc.deploy.pts}` : ''), sc.deploy.pts >= 200 ? 'gold' : '');
  phase = 'opening';
  phaseT = 0;
  sfx.open();
  world.rings.forEach((r) => {
    if (r.state === 'wait') r.state = 'miss';
  });
  world.setNextRing(-1);
  setKeys([
    ['A/D', '旋回'],
    ['W', '加速'],
    ['S', 'ブレーキ'],
    ['Space(長押し)', 'フレア'],
    ['C', 'カメラ'],
  ]);
}

function updateFree(dt: number, c: Controls) {
  phaseT += dt;
  const dive = c.dive;
  // 旋回
  heading += c.steerX * (dive ? 1.0 : 1.7) * dt;
  // 落下(終端速度に向かう)
  const vt = dive ? 80 : c.fwd > 0 ? 58 : c.fwd < 0 ? 48 : 53;
  vy += (-G + (G * vy * vy) / (vt * vt) * (vy < 0 ? 1 : -1)) * dt;
  // 横の動き
  const track = dive ? (c.fwd > 0 ? 14 : 4) : c.fwd > 0 ? 20 : c.fwd < 0 ? -6 : 2;
  const f = fwd3(heading);
  const tx = f.x * track;
  const tz = f.z * track;
  const k = Math.min(1, dt * 1.1);
  vAir.x += (tx - vAir.x) * k;
  vAir.y += (tz - vAir.y) * k;
  move(dt);
  const speed = Math.hypot(vAir.x, vAir.y, vy) * 3.6;
  checkRings(prevY, pos.y, speed);

  // 姿勢
  const pose = dive ? POSES.track : c.fwd > 0 ? POSES.track : c.fwd < 0 ? POSES.brake : POSES.arch;
  diver.blendTo(pose, Math.min(1, dt * 5));
  const pitch = Math.PI / 2 + (dive ? 1.15 : c.fwd > 0 ? 0.22 : c.fwd < 0 ? -0.25 : 0);
  diver.pitchG.rotation.x = lerp(diver.pitchG.rotation.x, pitch, Math.min(1, dt * 4));
  diver.bank.rotation.z = lerp(diver.bank.rotation.z, c.steerX * 0.5, Math.min(1, dt * 4));

  const a = agl();
  if (c.actionPressed) {
    if (a < DEPLOY_MAX) deploy(false);
    else showMsg('まだ高い', 'warn', 1.0, `対地 ${DEPLOY_MAX}m 以下で開けます`);
  } else if (a < AAD_ALT) deploy(true);
  else if (a < ZONE_LO + 50 && worldT - lastWarn > 0.5) {
    lastWarn = worldT;
    sfx.warn();
  }
  if (a < ZONE_HI && a > ZONE_LO && phaseT > 1 && msgTimer <= 0) showMsg('開傘!', 'good', 0.6, 'Space');
  if (pos.y <= world.ground(pos.x, pos.z)) crash();
}

function crash() {
  pos.y = world.ground(pos.x, pos.z);
  sc.crashed = true;
  sc.landing = { label: '墜落…', pts: -500 };
  sc.accuracy = { label: '-', pts: 0 };
  sfx.land(true);
  showMsg('墜落…', 'warn', 3);
  finishLanding();
}

function move(dt: number) {
  const w = wind(worldT);
  prevY = pos.y;
  pos.x += (vAir.x + w.x) * dt;
  pos.z += (vAir.y + w.y) * dt;
  pos.y += vy * dt;
}

function updateCanopy(dt: number, c: Controls) {
  phaseT += dt;
  const opening = phase === 'opening';
  if (opening) {
    openAmt = Math.min(1, phaseT / 1.8);
    if (openAmt >= 1) {
      phase = 'canopy';
      phaseT = 0;
      showMsg('パラシュート OK', 'good', 1.2, '的(光の柱)へ向かおう');
    }
  }
  const control = opening ? 0.2 : 1;
  const steer = c.steerX * control;
  const fw = c.fwd * control;
  heading += steer * (fw > 0 ? 1.1 : 0.75) * dt;

  // フレア
  flaring = !opening && c.action && flareE > 0;
  if (!opening && c.action) flareE = Math.max(0, flareE - dt * 0.55);
  else flareE = Math.min(1, flareE + dt * 0.12);
  const stall = !opening && c.action && flareE <= 0;

  let air = fw > 0 ? 16 : fw < 0 ? 5 : 12;
  let sink = fw > 0 ? 15 : fw < 0 ? 6.5 : 10;
  sink += Math.abs(steer) * 2.5;
  if (flaring) {
    air = 4;
    sink = 1.0;
  } else if (stall) {
    air = 1;
    sink = 7.5;
  }
  const kv = opening ? 0.3 + openAmt * 3.2 : flaring ? 3.5 : 1.8;
  vy += (-sink - vy) * Math.min(1, dt * kv);
  const f = fwd3(heading);
  const kh = Math.min(1, dt * (opening ? 1.5 : 1.2));
  vAir.x += (f.x * air - vAir.x) * kh;
  vAir.y += (f.z * air - vAir.y) * kh;
  move(dt);

  diver.setCanopy(openAmt, worldT);
  diver.flutter(worldT, 0.04 + (1 - openAmt) * 0.2);
  const pose = opening ? POSES.pull : flaring || stall ? POSES.flare : fw < 0 ? mixPose(POSES.canopy, POSES.flare, 0.5) : POSES.canopy;
  diver.blendTo(pose, Math.min(1, dt * 5));
  diver.pitchG.rotation.x = lerp(diver.pitchG.rotation.x, opening ? 0.5 : 0.08 + (flaring ? -0.2 : 0), Math.min(1, dt * (opening ? 2 : 4)));
  diver.bank.rotation.z = lerp(diver.bank.rotation.z, steer * 0.35, Math.min(1, dt * 3));

  const a = agl();
  if (!opening && a < 7 && a > 1 && !flaring && flareE > 0.5 && msgTimer <= 0) showMsg('フレア!', 'good', 0.4, 'Space 長押し');
  const gy = world.ground(pos.x, pos.z);
  if (pos.y <= gy) land(gy);
}

function land(gy: number) {
  pos.y = gy;
  const water = world.height(pos.x, pos.z) < 0;
  const sv = -vy;
  sc.landVy = sv;
  const d = Math.hypot(pos.x - TARGET.x, pos.z - TARGET.z);
  sc.dist = d;
  if (water) {
    sc.landing = { label: '着水…', pts: -200 };
    sfx.splash();
    showMsg('着水…', 'warn', 3);
  } else if (sv < 2.5) {
    sc.landing = { label: `パーフェクト着地 (${sv.toFixed(1)}m/s)`, pts: 400 };
    sfx.land(false);
  } else if (sv < 4.5) {
    sc.landing = { label: `グッド着地 (${sv.toFixed(1)}m/s)`, pts: 200 };
    sfx.land(false);
  } else if (sv < 7) {
    sc.landing = { label: `ハード着地 (${sv.toFixed(1)}m/s)`, pts: 0 };
    sfx.land(true);
  } else {
    sc.landing = { label: `ドスン!けが… (${sv.toFixed(1)}m/s)`, pts: -300 };
    sfx.land(true);
  }
  if (!water) {
    if (d < 1.6) sc.accuracy = { label: 'ど真ん中!!', pts: 2000 };
    else if (d < 60) sc.accuracy = { label: `的から ${d.toFixed(1)}m`, pts: Math.round(1500 * Math.pow(1 - d / 60, 2)) };
    else sc.accuracy = { label: `的から ${Math.round(d)}m(外れ)`, pts: 0 };
    const good = sc.landing.pts > 0;
    showMsg(d < 1.6 ? 'ど真ん中!!' : sc.landing.label.split(' ')[0], good ? 'good' : 'warn', 3, `的から ${d.toFixed(1)}m`);
  }
  finishLanding();
}

function finishLanding() {
  phase = 'landed';
  phaseT = 0;
  vy = 0;
  vAir.set(0, 0);
  setKeys([]);
}

function updateLanded(dt: number, c: Controls) {
  phaseT += dt;
  // 傘がしぼむ
  openAmt = Math.max(0, openAmt - dt * 0.6);
  if (openAmt > 0) {
    diver.setCanopy(openAmt, worldT);
    diver.canopy.rotation.x = -(1 - openAmt) * 1.3;
    diver.canopy.position.z = -(1 - openAmt) * 4;
  } else diver.setCanopy(0, 0);
  diver.blendTo(phaseT < 0.8 && !sc.crashed ? POSES.land : POSES.stand, Math.min(1, dt * 4));
  diver.pitchG.rotation.x = lerp(diver.pitchG.rotation.x, sc.crashed ? Math.PI / 2 : 0, Math.min(1, dt * 5));
  diver.bank.rotation.z = lerp(diver.bank.rotation.z, 0, Math.min(1, dt * 5));
  if (phaseT > 3 || (phaseT > 0.8 && c.actionPressed)) showResult();
}

function showResult() {
  phase = 'result';
  const s = world.stage;
  const t = total();
  const best = getBest(s);
  const isNew = t > best;
  if (isNew) localStorage.setItem(bestKey(s), String(t));
  const ringMax = s.rings * 100 + world.rings.filter((r) => r.gold).length * 200 + ((s.rings - 1) * s.rings * 25) / 2;
  const max = ringMax + 200 + 400 + 2000;
  const ratio = t / max;
  const rank = ratio > 0.75 ? 'S' : ratio > 0.5 ? 'A' : ratio > 0.25 ? 'B' : 'C';
  $('resTitle').textContent = s.name;
  const rk = $('rank');
  rk.textContent = rank;
  rk.className = rank;
  const row = (a: string, b: string, p: number) => `<tr><td>${a}</td><td>${b}</td><td class="${p < 0 ? 'neg' : ''}">${p > 0 ? '+' : ''}${p}</td></tr>`;
  $('resTable').innerHTML =
    row('リング', `${sc.rings}/${s.rings}(最大コンボ ${sc.maxCombo})`, sc.ringPts) +
    row('ハイスピード', '', sc.speedBonus) +
    row('開傘', sc.deploy.label, sc.deploy.pts) +
    row('着地', sc.landing.label, sc.landing.pts) +
    row('正確さ', sc.accuracy.label, sc.accuracy.pts) +
    `<tr><td>時間</td><td>${clock.toFixed(1)} 秒</td><td></td></tr>`;
  $('resTotal').textContent = `${t} 点`;
  const rb = $('resBest');
  rb.textContent = isNew ? '★ ベスト更新!' : `ベスト ${best} 点`;
  rb.className = isNew ? 'new' : '';
  if (isNew || rank === 'S') sfx.fanfare();
  resultEl.hidden = false;
  hud.hidden = true;
  setWind(0);
}

// ---------- カメラ ----------
function updateCamera(dt: number) {
  const k = 1 - Math.exp(-dt * 4);
  if (phase === 'title') {
    const a = worldT * 0.05;
    const cx = Math.cos(a) * 700;
    const cz = Math.sin(a) * 700;
    camera.position.set(cx, Math.max(420, world.ground(cx, cz) + 200), cz);
    camera.lookAt(0, 120, 0);
    return;
  }
  // 向きはゆっくり追う
  let dy = heading - camYaw;
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  camYaw += dy * Math.min(1, dt * (phase === 'canopy' ? 2 : 3));
  const f = fwd3(camYaw);
  const up = new THREE.Vector3(0, 1, 0);
  let off: THREE.Vector3;
  let look: THREE.Vector3;
  if (phase === 'plane') {
    const r = fwd3(world.exitHeading - Math.PI / 2);
    off = r.clone().multiplyScalar(9).addScaledVector(f, -10).addScaledVector(up, 1.5);
    look = f.clone().multiplyScalar(4).addScaledVector(up, -3);
  } else if (phase === 'free') {
    const far = camMode === 1;
    off = f.clone().multiplyScalar(far ? -18 : -8).addScaledVector(up, far ? 10 : 5);
    look = f.clone().multiplyScalar(far ? 4 : 6).addScaledVector(up, far ? -20 : -14);
  } else if (phase === 'opening' || phase === 'canopy') {
    const far = camMode === 1;
    off = f.clone().multiplyScalar(far ? -26 : -13).addScaledVector(up, far ? 12 : 4);
    look = f.clone().multiplyScalar(far ? 10 : 18).addScaledVector(up, far ? -2 : 1);
  } else {
    // 着地後: まわりを回る
    const a = camYaw + Math.PI + phaseT * 0.35;
    off = new THREE.Vector3(Math.cos(a) * 9, 3.5, Math.sin(a) * 9);
    look = new THREE.Vector3(0, 0.8, 0);
  }
  camOff.lerp(off, phase === 'plane' ? 1 : k);
  camLook.lerp(look, phase === 'plane' ? 1 : k);
  camera.position.copy(pos).add(camOff);
  const gy = world.ground(camera.position.x, camera.position.z) + 1.2;
  if (camera.position.y < gy) camera.position.y = gy;
  camera.lookAt(pos.clone().add(camLook));
  // 速いほど視野を広く
  const sp = Math.hypot(vAir.x, vAir.y, vy);
  const fov = 65 + clamp((sp - 40) / 40, 0, 1) * 15;
  camera.fov = lerp(camera.fov, fov, k);
  camera.updateProjectionMatrix();
  // 速いときはすこし揺らす
  if (phase === 'free' && sp > 60) {
    const s = (sp - 60) * 0.004;
    camera.rotation.z += (Math.random() - 0.5) * s;
  }
}

// ---------- HUD ----------
const altEl = $('alt');
const spdEl = $('spd');
const vsEl = $('vs');
const timeEl = $('time');
const scoreEl = $('score');
const ringsEl = $('rings');
const comboEl = $('combo');
const arrowEl = $('arrow');
const navLabel = $('navLabel');
const navDist = $('navDist');
const leftEl = $('left');
const flareBox = $('flare');

function updateHud(dt: number) {
  const a = Math.max(0, agl());
  altEl.textContent = String(Math.round(a));
  const sp = Math.hypot(vAir.x, vAir.y, vy) * 3.6;
  spdEl.textContent = String(Math.round(sp));
  vsEl.textContent = Math.max(0, -vy).toFixed(1);
  timeEl.textContent = clock.toFixed(1);
  scoreEl.textContent = String(total());
  ringsEl.textContent = `${sc.rings}/${world.rings.length}`;
  comboEl.textContent = sc.combo > 1 ? '×' + sc.combo : '-';
  leftEl.classList.toggle('danger', phase === 'free' && a < ZONE_LO);
  leftEl.classList.toggle('zone', phase === 'free' && a >= ZONE_LO && a <= ZONE_HI);

  // 高度バー
  const maxA = world.stage.exitAlt;
  const yOf = (h: number) => (1 - clamp(h / maxA, 0, 1)) * 300;
  const zone = $('zone');
  zone.style.top = yOf(ZONE_HI) + 'px';
  zone.style.height = yOf(ZONE_LO) - yOf(ZONE_HI) + 'px';
  const aad = $('aad');
  aad.style.top = yOf(AAD_ALT) + 'px';
  aad.style.height = 300 - yOf(AAD_ALT) + 'px';
  $('altmark').style.top = yOf(a) - 2 + 'px';

  // 行き先の矢印
  const ni = nextRingIdx();
  let tgt: THREE.Vector3;
  if (phase === 'free' && ni >= 0) {
    tgt = world.rings[ni].pos;
    navLabel.textContent = world.rings[ni].gold ? 'ゴールドリング' : `リング ${ni + 1}`;
  } else {
    tgt = TARGET;
    navLabel.textContent = '的';
  }
  const dx = tgt.x - pos.x;
  const dz = tgt.z - pos.z;
  const ang = Math.atan2(dz, dx) - camYaw;
  arrowEl.style.transform = `rotate(${(ang * 180) / Math.PI}deg)`;
  navDist.textContent = `${Math.round(Math.hypot(dx, dz))}m`;

  // 風
  const w = wind(worldT);
  const wa = Math.atan2(w.y, w.x) - camYaw;
  $('windArrow').style.transform = `rotate(${(wa * 180) / Math.PI - 90}deg)`;
  $('windSpd').textContent = `風 ${w.length().toFixed(1)} m/s`;

  flareBox.style.display = phase === 'canopy' ? '' : 'none';
  $('flareFill').style.width = flareE * 100 + '%';

  if (msgTimer > 0) {
    msgTimer -= dt;
    if (msgTimer <= 0) {
      msgEl.style.opacity = '0';
      subEl.textContent = '';
    }
  }
}

// ---------- ちりと雲 ----------
const baseFog = { near: 600, far: 7000, color: new THREE.Color() };
function updateAtmos() {
  const arr = dustGeo.attributes.position.array as Float32Array;
  for (let i = 0; i < DUST_N; i++) {
    for (let j = 0; j < 3; j++) {
      const c = j === 0 ? pos.x : j === 1 ? pos.y : pos.z;
      let v = arr[i * 3 + j];
      if (v - c > DUST_R) v -= DUST_R * 2;
      else if (v - c < -DUST_R) v += DUST_R * 2;
      arr[i * 3 + j] = v;
    }
  }
  dustGeo.attributes.position.needsUpdate = true;
  const fog = world.scene.fog as THREE.Fog;
  baseFog.color.set(world.stage.sky.fog);
  const d = phase === 'title' ? 0 : world.cloudDensity(camera.position);
  fog.near = lerp(baseFog.near, 2, d);
  fog.far = lerp(baseFog.far, 140, d);
  fog.color.copy(baseFog.color).lerp(new THREE.Color(0xf4f6fa), d);
}

// ---------- ボタン ----------
$('resume').onclick = () => togglePause(false);
$('retry1').onclick = () => startRun();
$('retry2').onclick = () => startRun();
$('toTitle1').onclick = () => gotoTitle();
$('toTitle2').onclick = () => gotoTitle();

function togglePause(v: boolean) {
  paused = v;
  pauseEl.hidden = !v;
  if (v) setWind(0);
}

window.addEventListener('keydown', (e) => {
  if (phase === 'title') {
    if (e.code === 'ArrowRight' || e.code === 'KeyD') selectStage((stageIdx + 1) % STAGES.length);
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') selectStage((stageIdx + STAGES.length - 1) % STAGES.length);
    if (e.code === 'Space' || e.code === 'Enter') startRun();
    if (/^Digit[1-9]$/.test(e.code)) {
      const i = Number(e.code.slice(5)) - 1;
      if (i < STAGES.length) selectStage(i);
    }
  } else if (phase === 'result') {
    if (e.code === 'Space' || e.code === 'KeyR' || e.code === 'Enter') startRun();
    if (e.code === 'Escape') gotoTitle();
  } else if (paused) {
    if (e.code === 'KeyR') startRun();
    if (e.code === 'KeyQ') gotoTitle();
  } else if (e.code === 'KeyR' && e.ctrlKey) startRun();
});

// ---------- メインループ ----------
let last = performance.now();
const SPEED = Number(new URLSearchParams(location.search).get('speed') || 1);
function frame(now: number) {
  const real = Math.min(0.05, (now - last) / 1000);
  last = now;
  for (let i = 0; i < SPEED; i++) step(real, i === 0);
  renderer.render(world.scene, camera);
  requestAnimationFrame(frame);
}

function step(dt: number, first: boolean) {
  const c = first ? readControls() : { ...lastControls, actionPressed: false, pausePressed: false, camPressed: false };
  lastControls = c;

  if (phase !== 'title' && phase !== 'result' && c.pausePressed) togglePause(!paused);
  if (c.camPressed) camMode = (camMode + 1) % 2;

  if (!paused) {
    worldT += dt;
    if (phase !== 'plane' && phase !== 'title' && phase !== 'landed' && phase !== 'result') clock += dt;
    if (phase === 'plane') updatePlane(dt, c);
    else if (phase === 'free') updateFree(dt, c);
    else if (phase === 'opening' || phase === 'canopy') updateCanopy(dt, c);
    else if (phase === 'landed') updateLanded(dt, c);

    if (phase !== 'title') {
      // 飛行機は降下地点を過ぎても飛び続ける
      planeT += dt;
      if (phase !== 'plane') planeDoor(planeT);
      world.plane.children.forEach((o) => {
        if (o.name === 'prop') o.rotation.x += dt * 40;
      });
      world.plane.visible = phase === 'plane' || phase === 'free';
      diver.root.position.copy(pos);
      diver.root.rotation.y = Math.PI / 2 - heading;
      updateHud(dt);
      const sp = phase === 'free' ? Math.hypot(vAir.x, vAir.y, vy) : phase === 'canopy' || phase === 'opening' ? Math.hypot(vAir.x, vAir.y, vy) * 0.6 : 0;
      setWind(sp);
    }
    world.update(worldT, phase === 'title' ? TARGET : pos, nextRingIdx());
    updateCamera(dt);
    updateAtmos();
  }
}
let lastControls: Controls = readControls();
(window as unknown as { __sd: unknown }).__sd = { get pos() { return pos; }, get heading() { return heading; }, get phase() { return phase; }, get world() { return world; } };

loadWorld();
sc = newScore();
gotoTitle();
requestAnimationFrame(frame);

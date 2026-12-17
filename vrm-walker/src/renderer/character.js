// キャラ 1 体分の動き。ボーンを直接回して歩く・座る・手をふるなどを作る(アニメーションファイルは使わない)。
// 座標は「メートル」。画面左下が (0, 0)、地面(タスクバーの上)が y = 0。
import * as THREE from 'three';
import { VRMUtils } from '@pixiv/three-vrm';
import { MOTIONS, duration, sampleBone, sampleValue } from './motion.js';

// ---------- 小道具 ----------
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ease = (cur, goal, k, dt) => cur + (goal - cur) * (1 - Math.exp(-k * dt));
export const smooth = (t) => t * t * (3 - 2 * t);
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
const wobble = (t, seed = 0) =>
  (Math.sin(t * 0.73 + seed) + Math.sin(t * 1.37 + seed * 2.1) * 0.6 + Math.sin(t * 2.11 + seed * 3.7) * 0.3) / 1.9;

// 「ふつう」の身長(m)。どのモデルもいったんこの高さにそろえてから大きさを掛ける
const BASE_HEIGHT = 1.45;
export const SIZE = { mini: 0.42, small: 0.7, normal: 1, big: 1.35 };

const BONE_NAMES = [
  'hips', 'spine', 'chest', 'upperChest', 'neck', 'head',
  'leftShoulder', 'rightShoulder',
  'leftUpperArm', 'rightUpperArm', 'leftLowerArm', 'rightLowerArm', 'leftHand', 'rightHand',
  'leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg', 'leftFoot', 'rightFoot',
  'leftToes', 'rightToes',
];
// モーションキャプチャをどれだけ強く使うか(首と頭はカーソルを見る動きと半分ずつ)
const MOCAP_MIX = { neck: 0.5, head: 0.5, upperChest: 0 };
// ひざを抱える腕(上腕 x, 上腕 y, 上腕 z, ひじ, 手首)
const HUG = [0, -1.05, 0.85, 1.25, 0.2];
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _zAxis = new THREE.Vector3(0, 0, 1);

const LINES = {
  chatter: ['ふんふーん♪', 'いい天気かな', 'お散歩中〜', '水分とってる？', 'ちょっと休憩しない？', '肩こってない？'],
  late: ['もう遅いよ、寝よ？', 'ふぁ…ねむい'],
  click: ['やっほー', 'えへへ', 'なあに？', 'どうしたの？', 'がんばってるね', 'つんつんしないで〜'],
  drag: ['わわっ', 'はなして〜', 'たかいたかい'],
  ouch: ['いたた…', 'ぐえっ', 'もう〜'],
  hello: ['やあ', 'こんにちは〜', 'なにしてるの？', 'いっしょに歩こ', 'いい天気だね'],
  reply: ['やあ！', 'えへへ', 'うん！', 'おさんぽ中〜'],
  arrive: ['とうちゃく！', 'よいしょ', 'きたよ〜'],
};

function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 32;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 16, 0, 64, 16, 64);
  grd.addColorStop(0, 'rgba(0,0,0,0.35)');
  grd.addColorStop(0.6, 'rgba(0,0,0,0.12)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 32);
  return new THREE.CanvasTexture(c);
}
let shadowTex = null;

function makeFallbackMesh() {
  const g = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.35, 8, 16), new THREE.MeshToonMaterial({ color: 0x9ad0ff }));
  mesh.position.y = 0.48;
  g.add(mesh);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x223344 });
  for (const sx of [-0.1, 0.1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8), eyeMat);
    eye.position.set(sx, 0.62, 0.26);
    g.add(eye);
  }
  return g;
}

export class Character {
  // stage: 画面全体の情報(大きさ・カーソル・設定・ほかのキャラ)
  constructor(stage, { id, name, size = 'normal', vrm = null, fallback = false }) {
    this.stage = stage;
    this.id = id;
    this.name = name;
    this.sizeKey = size;
    this.layer = 0; // 手前/奥(z)。stage が決める
    this.removed = false;
    this.dead = false;

    this.actor = new THREE.Group(); // 足元が原点
    this.inner = new THREE.Group(); // 大きさを変えるための入れ物
    this.actor.add(this.inner);
    stage.scene.add(this.actor);
    this.lookTarget = new THREE.Object3D();
    stage.scene.add(this.lookTarget);

    shadowTex ||= shadowTexture();
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, depthTest: false }),
    );
    this.shadow.renderOrder = -1;
    stage.scene.add(this.shadow);

    this.bubble = document.createElement('div');
    this.bubble.className = 'bubble';
    document.body.append(this.bubble);
    this.bubbleTime = 0;

    this.bones = {};
    this.pose = {};
    this.current = {};
    this.velocity = {};
    for (const k of BONE_NAMES) this.pose[k] = [0, 0, 0];

    this.body = { x: 2, y: 0, vx: 0, vy: 0, speed: 0, dir: 1, facing: 0, tilt: 0, tiltV: 0 };
    this.state = 'idle';
    this.stateTime = 0;
    this.stateDur = 3;
    this.walkGoal = 0;
    this.walkSpeed = 0.75;
    this.afterWalk = null;
    this.idleVariant = 0;
    this.lookGoal = { yaw: 0, pitch: 0 };
    this.look = { yaw: 0, pitch: 0 };
    this.nextGlance = 2;
    this.sleepReason = null;
    this.lastNotice = -999;
    this.partner = null; // あいさつの相手
    this.gait = Math.random() * 6;
    this.gaitAmp = 0;
    this.face = { happy: 0, surprised: 0, relaxed: 0, aa: 0, blink: 0 };
    this.faceGoal = { happy: 0, surprised: 0, relaxed: 0, aa: 0 };
    this.faceHold = 0;
    this.blinkTimer = rand(1, 4);
    this.blinkPhase = -1;
    this.grab = { lx: 0, ly: 0 };
    this.dragPt = { x: 0, y: 0, vx: 0, vy: 0, ax: 0, px: 0, py: 0 };
    // モーションキャプチャ: 歩き(ループ)と、手をふる・おじぎ(1 回)
    this.mo = { walk: MOTIONS.walk, walkT: Math.random() * 3, walkW: 0, walkGoal: 0, shot: null, shotT: 0, shotW: 0, shotRate: 1, hy: 0 };

    // 大きさ(なめらかに変わる)
    this.scale = 0.001;
    this.scaleGoal = SIZE[size] || 1;

    this.vrm = null;
    this.fallback = null;
    if (vrm) this.setVrm(vrm);
    else if (fallback) this.setFallback();
  }

  // ---------- モデル ----------
  setVrm(v) {
    VRMUtils.removeUnnecessaryVertices(v.scene);
    VRMUtils.combineSkeletons(v.scene);
    VRMUtils.rotateVRM0(v);
    v.scene.traverse((o) => (o.frustumCulled = false));
    this.vrm = v;
    // VRM 0.x はボーンの回転の向き(x と z)が 1.0 と逆
    this.vrm0 = v.meta?.metaVersion === '0';
    this.inner.add(v.scene);
    for (const name of BONE_NAMES) this.bones[name] = v.humanoid.getNormalizedBoneNode(name);

    // T ポーズのまま測る
    v.scene.updateMatrixWorld(true);
    const p = (n) => {
      const node = v.humanoid.getRawBoneNode(n);
      return node ? node.getWorldPosition(new THREE.Vector3()) : null;
    };
    const head = p('head');
    const hips = p('hips');
    const foot = p('leftFoot');
    const box = new THREE.Box3().setFromObject(v.scene);
    const top = clamp(box.max.y, head.y * 1.05, head.y * 1.6);
    // どのモデルも BASE_HEIGHT にそろえる
    this.norm = BASE_HEIGHT / top;
    v.scene.scale.setScalar(this.norm);
    this.base = {
      height: BASE_HEIGHT,
      hipsY: hips.y * this.norm,
      legLen: (foot ? hips.y - foot.y : hips.y * 0.9) * this.norm,
    };
    // 脚の長さ(座る・立つときに、足を床につけたまま脚を曲げる計算に使う)
    const ul = p('leftUpperLeg');
    const ll = p('leftLowerLeg');
    if (ul && ll && foot) {
      Object.assign(this.base, {
        thigh: ul.distanceTo(ll) * this.norm,
        shin: ll.distanceTo(foot) * this.norm,
        hipJointY: ul.y * this.norm,
        ankleY: Math.max(0.02, foot.y * this.norm),
      });
    }
    if (v.lookAt) v.lookAt.target = this.lookTarget;
    v.springBoneManager?.reset();
  }

  setFallback() {
    this.fallback = makeFallbackMesh();
    this.inner.add(this.fallback);
    this.base = { height: 0.95, hipsY: 0.5, legLen: 0.4, thigh: 0.2, shin: 0.2, hipJointY: 0.45, ankleY: 0.03 };
  }

  get k() {
    return this.scale;
  }
  get height() {
    return this.base.height * this.scale;
  }
  get hipsY() {
    return this.base.hipsY * this.scale;
  }
  get legLen() {
    return this.base.legLen * this.scale;
  }

  setSize(key) {
    this.sizeKey = key;
    this.scaleGoal = SIZE[key] || 1;
  }

  dispose() {
    const s = this.stage.scene;
    s.remove(this.actor);
    s.remove(this.lookTarget);
    s.remove(this.shadow);
    this.shadow.geometry.dispose();
    this.shadow.material.dispose();
    if (this.vrm) VRMUtils.deepDispose(this.vrm.scene);
    this.bubble.remove();
    this.dead = true;
  }

  // しまう: 小さくなって消える
  remove() {
    this.removed = true;
    this.scaleGoal = 0;
    this.hush();
  }

  // 登場: 空から降ってくる
  dropIn(x) {
    const s = this.stage;
    this.body.x = x ?? rand(1, s.worldW() - 1);
    this.body.y = s.worldH() + 0.2;
    this.body.vx = 0;
    this.body.vy = -1;
    this.scale = this.scaleGoal;
    this.setState('fall');
    this.arrivalLine = true;
  }

  // ---------- ふきだし ----------
  say(text, sec = 3, important = false, link = null) {
    if (!important && this.stage.settings.talk === 'off') return;
    this.bubble.textContent = text;
    this.bubbleLink = link;
    this.bubbleHit = link ? { link, char: this } : null;
    this.bubble.classList.toggle('link', !!link);
    if (link) {
      const more = document.createElement('span');
      more.className = 'more';
      more.textContent = 'クリックで記事をひらく';
      this.bubble.append(more);
    }
    this.bubble.classList.add('show');
    this.bubbleTime = sec;
  }
  // ---------- タイマーなど ----------
  // 頭のてっぺんの高さ(足元から)
  headTop() {
    return this.height + 0.05 - (this.legSinkV || 0) * 0.9;
  }
  // 座っていたら立って、動けるようになってから反応する
  reactWith(motion, line, sec = 5) {
    this.setFace('happy', 1, 2.5);
    if (line) this.say(line, sec, true);
    if (['drag', 'fall', 'land'].includes(this.state)) return;
    if (this.state === 'sit' || this.state === 'sleep' || this.state === 'peek') {
      this.setState('idle', 4);
      this.performSoon(motion, 1.1);
    } else {
      this.body.speed = 0;
      this.perform(motion);
    }
  }
  onTimerStart(t) {
    const line = t.kind === 'pomo' ? 'よし、集中しよ！' : t.label ? `${t.label}ね、まかせて` : pick(['はかっておくね', 'まかせて！', 'よーい、スタート']);
    this.say(line, 3, true);
    this.setFace('happy', 0.8, 1.5);
  }
  react(ev) {
    switch (ev.kind) {
      case 'timer-done':
        this.reactWith('cheer', ev.label ? `${ev.label}、時間だよ！` : pick(['時間だよ！', 'じかんだよ〜！', 'ぴぴぴっ、時間だよ']), 6);
        break;
      case 'pomo-work-done':
        this.reactWith('cheer', pick(['おつかれさま！ちょっと休憩しよ', 'がんばったね！休憩しよっか']), 6);
        break;
      case 'pomo-break-done':
        this.reactWith('respond', pick(['よし、もうひとがんばり！', '休憩おわり〜、いこっか']), 5);
        break;
      case 'updating':
        this.say(`新しい版にするね！\nちょっと待ってて`, 3, true);
        this.setFace('happy', 0.8, 2);
        break;
      case 'update-ready':
        this.say(`新しい版が届いたよ！\n再起動すると入れかわるね`, 6, true);
        this.setFace('happy', 0.8, 2);
        break;
      case 'break-remind':
        this.reactWith('wave', `${ev.minutes >= 60 ? `${ev.minutes / 60} 時間` : `${ev.minutes} 分`}たったよ。ちょっと休憩しない？`, 7);
        break;
    }
  }
  hush() {
    this.bubbleLink = null;
    this.bubbleHit = null;
    this.bubbleTime = 0;
    this.bubble.classList.remove('show');
  }
  chatter() {
    const h = new Date().getHours();
    this.say(h < 4 ? pick(LINES.late) : pick(LINES.chatter), 3);
  }

  // ---------- 状態 ----------
  // idle 立つ / walk 歩く / look きょろきょろ / stretch のび / sit 腰かける / sleep 寝る
  // peek 端からのぞく / wave 手をふる / greet ほかのキャラとあいさつ / drag つままれる / fall 落ちる / land 着地
  // 1 回だけのモーション(手をふる など)。長さ(秒)を返す
  playShot(name, rate = 1) {
    const clip = MOTIONS[name];
    if (!clip || !this.vrm) return 0;
    Object.assign(this.mo, { shot: clip, shotT: 0, shotRate: rate });
    return duration(clip) / rate;
  }
  // モーションつきの反応(手をふる・おじぎ など)
  perform(name, rate = 1) {
    this.pending = null;
    this.setState('wave', 2.2);
    const d = this.playShot(name, rate);
    if (d) this.stateDur = d;
  }
  // 少し待ってから反応する(座っていたら立ち上がってから)
  performSoon(name, at = 1.2) {
    this.pending = { name, at };
  }
  stopShot() {
    this.mo.shotEnd = true;
  }
  updateMocap(dt) {
    const m = this.mo;
    m.walkW = ease(m.walkW, m.walkGoal, 5, dt);
    m.walkGoal = 0;
    if (m.shot) {
      m.shotT += dt * m.shotRate;
      const left = duration(m.shot) - m.shotT;
      const goal = left > 0.45 && !m.shotEnd ? 1 : 0;
      m.shotW = ease(m.shotW, goal, goal ? 6 : 7, dt);
      if (goal === 0 && m.shotW < 0.01) Object.assign(m, { shot: null, shotW: 0, shotEnd: false });
    }
    // 腰の上下(脚の長さに合わせる)
    let hy = 0;
    if (m.walkW > 0.001) hy += sampleValue(m.walk, 'hy', m.walkT) * m.walkW;
    if (m.shot) hy += sampleValue(m.shot, 'hy', m.shotT) * m.shotW;
    m.hy = hy * this.legLen;
  }
  setState(s, dur) {
    // 座っていたら、まず立ち上がってから次のことをする
    if ((this.state === 'sit' || this.state === 'sleep') && !['sit', 'sleep', 'drag', 'fall', 'land', 'standup'].includes(s) && this.vrm) {
      this.next = { s, dur, partner: this.partner, walkGoal: this.walkGoal, walkSpeed: this.walkSpeed, afterWalk: this.afterWalk };
      s = 'standup';
      dur = 1.45;
    }
    if (this.mo.shot && s !== this.state) this.stopShot();
    this.state = s;
    this.stateTime = 0;
    this.stateDur = dur ?? 3;
    if (this.faceHold <= 0) this.setFace(null);
    if (s === 'idle') this.idleVariant = Math.floor(Math.random() * 3);
    if (s !== 'sleep') this.sleepReason = null;
    if (s !== 'greet' && s !== 'walk') this.partner = null;
  }
  get busy() {
    return ['drag', 'fall', 'land', 'greet', 'wave', 'standup'].includes(this.state) || this.removed;
  }

  areaRange() {
    const w = this.stage.worldW();
    const m = 0.5;
    const a = this.stage.settings.area;
    if (a === 'right') return [Math.max(m, w * 0.6), w - m];
    if (a === 'left') return [m, Math.min(w - m, w * 0.4)];
    return [m, w - m];
  }

  walkTo(x, speed, then = null) {
    const [a, b] = this.areaRange();
    this.walkGoal = clamp(x, a - 0.8, b + 0.8);
    this.walkSpeed = speed * clamp(Math.sqrt(this.k), 0.55, 1.15);
    this.afterWalk = then;
    this.body.dir = Math.sign(this.walkGoal - this.body.x) || this.body.dir;
    const keep = this.partner;
    this.setState('walk', 9999);
    this.partner = keep;
  }

  // ほかのキャラと重ならない場所にずらす
  freeSpot(x) {
    const others = this.stage.chars.filter((c) => c !== this && !c.removed && c.vrm);
    for (let i = 0; i < 6; i++) {
      const hit = others.find((c) => Math.abs((c.state === 'walk' ? c.walkGoal : c.body.x) - x) < (c.height + this.height) * 0.22);
      if (!hit) return x;
      x += (x > hit.body.x ? 1 : -1) * (hit.height + this.height) * 0.25;
    }
    return x;
  }

  // 次に何をするか(ほとんどの時間は近くでのんびり)
  decide() {
    const [a, b] = this.areaRange();
    const r = Math.random();
    const k = this.k;
    if (!this.stage.settings.walk) {
      if (r < 0.15) return this.setState('stretch', 3.2);
      if (r < 0.35) return this.setState('look', rand(3, 5));
      if (r < 0.55) return this.setState('sit', rand(15, 40));
      return this.setState('idle', rand(5, 12));
    }
    if (this.body.x < a || this.body.x > b) return this.walkTo(this.freeSpot(rand(a, b)), 0.75);
    // ほかのキャラのところへあいさつしにいく(たまに)
    if (r < 0.07) {
      const others = this.stage.chars.filter((c) => c !== this && c.vrm && !c.busy && c.state !== 'sleep' && c.state !== 'walk');
      if (others.length) {
        const o = pick(others);
        const side = this.body.x < o.body.x ? -1 : 1;
        this.partner = o;
        return this.walkTo(o.body.x + side * (o.height + this.height) * 0.34, rand(0.7, 0.9), 'greet');
      }
    }
    if (r < 0.4) {
      const d = rand(0.7, 2.6) * Math.pow(k, 0.7) * (Math.random() < 0.5 ? -1 : 1);
      let x = this.body.x + d;
      if (x < a || x > b) x = this.body.x - d;
      return this.walkTo(this.freeSpot(x), rand(0.5, 0.8));
    }
    if (r < 0.47) return this.walkTo(this.freeSpot(rand(a, b)), rand(0.8, 1.05));
    if (r < 0.5 && this.stage.settings.area === 'all') {
      const left = this.body.x < this.stage.worldW() / 2;
      return this.walkTo(left ? -0.05 : this.stage.worldW() + 0.05, 0.85, 'peek');
    }
    if (r < 0.6) return this.setState('look', rand(3, 5));
    if (r < 0.66) return this.setState('stretch', 3.2);
    if (r < 0.78) return this.setState('sit', rand(15, 45));
    return this.setState('idle', rand(5, 12));
  }

  // ---------- さわられたとき ----------
  onClick() {
    if (this.fallback) {
      this.stage.api.menu();
      return;
    }
    if (this.state === 'sleep') {
      this.setFace(null);
      this.say('ふぁ…おはよ', 2.5);
      this.setState('idle', 3);
      return;
    }
    if (this.state === 'sit') {
      this.say(pick(LINES.click), 2.5);
      this.stateTime = 0;
      this.setFace('happy', 0.8, 1.5);
      return;
    }
    this.perform(pick(['respond', 'wave']));
    this.say(pick(LINES.click), 2.5);
  }

  startDrag(w) {
    const b = this.body;
    this.grab.lx = w.x - b.x;
    this.grab.ly = clamp(w.y - b.y, this.hipsY * 0.9, this.height);
    Object.assign(this.dragPt, { x: w.x, y: w.y, vx: 0, vy: 0, ax: 0, px: w.x, py: w.y });
    b.tilt = 0;
    b.tiltV = 0;
    this.hush();
    this.setState('drag', 9999);
    if (this.vrm) this.setFace('surprised', 0.8);
    if (Math.random() < 0.6) this.say(pick(LINES.drag), 1.8);
  }
  moveDrag(w) {
    this.dragPt.x = w.x;
    this.dragPt.y = w.y;
  }
  endDrag() {
    this.body.vx = clamp(this.dragPt.vx, -7, 7);
    this.body.vy = clamp(this.dragPt.vy, -4, 7);
    this.setState(this.body.y > 0.02 ? 'fall' : 'land', 0.5);
  }

  // ほかのキャラから声をかけられた
  greetedBy(o) {
    if (this.busy || this.state === 'sleep') return false;
    this.partner = o;
    this.setState('greet', rand(2.4, 3.2));
    this.replyAt = rand(0.6, 1.0);
    return true;
  }

  // ---------- 表情 ----------
  setFace(name, v = 1, hold = 0) {
    for (const k of Object.keys(this.faceGoal)) this.faceGoal[k] = 0;
    if (name) this.faceGoal[name] = v;
    this.faceHold = hold;
  }
  updateFace(dt) {
    const em = this.vrm.expressionManager;
    if (!em) return;
    const face = this.face;
    const goal = this.faceGoal;
    if (this.faceHold > 0) {
      this.faceHold -= dt;
      if (this.faceHold <= 0) this.setFace(null);
    }
    const eyesShut = this.state === 'sleep';
    if (!eyesShut && goal.happy < 0.5) {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0 && this.blinkPhase < 0) this.blinkPhase = 0;
      if (this.blinkPhase >= 0) {
        this.blinkPhase += dt;
        const t = this.blinkPhase / 0.18;
        face.blink = t < 0.4 ? smooth(t / 0.4) : smooth(1 - (t - 0.4) / 0.6);
        if (t >= 1) {
          this.blinkPhase = -1;
          face.blink = 0;
          this.blinkTimer = Math.random() < 0.2 ? 0.25 : rand(2, 5.5);
        }
      }
    } else {
      face.blink = ease(face.blink, eyesShut ? 1 : 0, 5, dt);
    }
    for (const k of Object.keys(goal)) face[k] = ease(face[k], goal[k], 7, dt);
    for (const k of Object.keys(face)) if (em.getExpression(k)) em.setValue(k, face[k]);
  }

  // ---------- ポーズ ----------
  // 向き(VRM 1.0 の正規化ボーン): 太もも x- で前、ひざ x+ で曲がる、背骨 x+ で前かがみ、頭 y+ で(キャラから見て)左。
  // 腕: 左 z- / 右 z+ で下ろす、x+ で後ろへ振る、ひじは左 y- / 右 y+ で曲がる。
  basePose() {
    const pose = this.pose;
    for (const k of BONE_NAMES) {
      const p = pose[k];
      p[0] = p[1] = p[2] = 0;
    }
    pose.leftUpperArm[2] = -1.3;
    pose.rightUpperArm[2] = 1.3;
    pose.leftUpperArm[0] = 0.08;
    pose.rightUpperArm[0] = 0.08;
    pose.leftLowerArm[1] = -0.3;
    pose.rightLowerArm[1] = 0.3;
    pose.leftHand[1] = -0.15;
    pose.rightHand[1] = 0.15;
    pose.leftHand[2] = -0.12;
    pose.rightHand[2] = 0.12;
  }
  setP(name, x, y, z) {
    const p = this.pose[name];
    if (x !== undefined) p[0] = x;
    if (y !== undefined) p[1] = y;
    if (z !== undefined) p[2] = z;
  }
  addP(name, x = 0, y = 0, z = 0) {
    const p = this.pose[name];
    p[0] += x;
    p[1] += y;
    p[2] += z;
  }
  // 目標の角度へ、ばねのように加速・減速しながら近づく(臨界減衰。dt が大きくても安定)
  applyPose(dt, rate) {
    const flip = this.vrm0 ? -1 : 1;
    const w = rate * 1.5;
    const e = Math.exp(-w * dt);
    for (const name of BONE_NAMES) {
      const node = this.bones[name];
      if (!node) continue;
      const goal = this.pose[name];
      const c = (this.current[name] ||= [goal[0], goal[1], goal[2]]);
      const v = (this.velocity[name] ||= [0, 0, 0]);
      for (let i = 0; i < 3; i++) {
        const x0 = c[i] - goal[i];
        const tmp = (v[i] + w * x0) * dt;
        c[i] = goal[i] + (x0 + tmp) * e;
        v[i] = (v[i] - w * tmp) * e;
      }
      node.rotation.set(c[0] * flip, c[1], c[2] * flip);
      this.blendMocap(name, node, flip);
    }
  }
  blendMocap(name, node, flip) {
    const m = this.mo;
    const mix = MOCAP_MIX[name] ?? 1;
    if (!mix) return;
    for (const [clip, t, w] of [[m.walk, m.walkT, m.walkW], [m.shot, m.shotT, m.shotW]]) {
      if (!clip || w < 0.001 || !sampleBone(clip, name, t, _q)) continue;
      // VRM 0.x は x と z が逆
      if (flip < 0) _q.set(-_q.x, _q.y, -_q.z, _q.w);
      node.quaternion.slerp(_q, w * mix);
    }
    // 元の人より体が細いので、歩くときは腕を少し体に寄せる(左 z- / 右 z+ で下ろす)
    if (m.walkW > 0.001 && (name === 'leftUpperArm' || name === 'rightUpperArm')) {
      const sgn = name === 'leftUpperArm' ? -1 : 1;
      _q2.setFromAxisAngle(_zAxis, sgn * 0.14 * m.walkW * flip);
      node.quaternion.multiply(_q2);
    }
  }
  // 足を床につけたまま腰を h(股関節の高さ)まで下げ、足を f だけ前に置くときの脚の角度
  legIK(h, f) {
    const b = this.base;
    const s = this.scale;
    const Lt = b.thigh * s;
    const Ls = b.shin * s;
    const v = h - b.ankleY * s;
    const D = clamp(Math.hypot(f, v), 0.01 * s, (Lt + Ls) * 0.9995);
    const knee = Math.PI - Math.acos(clamp((Lt * Lt + Ls * Ls - D * D) / (2 * Lt * Ls), -1, 1));
    const thigh = Math.atan2(f, v) + Math.acos(clamp((Lt * Lt + D * D - Ls * Ls) / (2 * Lt * D), -1, 1));
    return { thigh, knee };
  }
  setLegs(h, f, splay = 0.05) {
    const { thigh, knee } = this.legIK(h, f);
    // 太もも x- で前、ひざ x+ で曲がる。足首は床と平行に保つ
    this.setP('leftUpperLeg', -thigh, 0, -splay);
    this.setP('rightUpperLeg', -thigh, 0, splay);
    this.setP('leftLowerLeg', knee, 0, 0);
    this.setP('rightLowerLeg', knee, 0, 0);
    this.setP('leftFoot', thigh - knee, 0, 0);
    this.setP('rightFoot', thigh - knee, 0, 0);
  }
  // いま実際に描いている脚の角度から、腰をどれだけ下げると足が床につくか
  legSink() {
    const b = this.base;
    const c = this.current.leftUpperLeg;
    const d = this.current.rightUpperLeg;
    const kl = this.current.leftLowerLeg;
    const kr = this.current.rightLowerLeg;
    if (!c || !kl || !b.thigh) return 0;
    const s = this.scale;
    const height = (a, k) => b.ankleY * s + b.thigh * s * Math.cos(a) + b.shin * s * Math.cos(a - k);
    // 低いほうの脚ではなく、高いほう(体重がのっている脚)で決める
    const h = Math.max(height(-c[0], kl[0]), height(-d[0], kr[0]));
    return clamp(b.hipJointY * s - Math.max(h, b.hipJointY * s * 0.1), 0, b.hipJointY * s);
  }
  // 座る・立つの流れ。キーフレームの間をなめらか(Catmull-Rom)につなぐ
  sitPose(t, keys) {
    const n = keys.length;
    let i = 0;
    while (i < n - 2 && t > keys[i + 1].t) i++;
    const k0 = keys[Math.max(0, i - 1)];
    const k1 = keys[i];
    const k2 = keys[i + 1];
    const k3 = keys[Math.min(n - 1, i + 2)];
    const u = clamp((t - k1.t) / (k2.t - k1.t), 0, 1);
    const out = {};
    for (const key of Object.keys(k1)) {
      if (key === 't') continue;
      const p0 = k0[key];
      const p1 = k1[key];
      const p2 = k2[key];
      const p3 = k3[key];
      const m1 = (p2 - p0) * 0.5;
      const m2 = (p3 - p1) * 0.5;
      const u2 = u * u;
      const u3 = u2 * u;
      out[key] = (2 * u3 - 3 * u2 + 1) * p1 + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2 + (u3 - u2) * m2;
    }
    return out;
  }
  sitKeys(up) {
    const H = this.base.hipJointY * this.scale;
    const L = (this.base.thigh + this.base.shin) * this.scale;
    // h 股関節の高さ / f 足を前に置く距離 / lean 前かがみ / reach 腕を前に出す / hug ひざを抱える
    const stand = { h: H, f: 0.02 * L, lean: 0, reach: 0, hug: 0 };
    const squat = { h: H * 0.58, f: 0.14 * L, lean: 0.5, reach: 1, hug: 0 };
    const low = { h: H * 0.26, f: 0.34 * L, lean: 0.42, reach: 0.6, hug: 0.3 };
    const seat = { h: H * 0.11, f: 0.32 * L, lean: 0.24, reach: 0, hug: 1 };
    const push = { h: H * 0.13, f: 0.4 * L, lean: 0.62, reach: 0.8, hug: 0.2 };
    if (!up) return [{ t: 0, ...stand }, { t: 0.5, ...squat }, { t: 1.0, ...low }, { t: 1.55, ...seat }];
    return [{ t: 0, ...seat }, { t: 0.45, ...push }, { t: 0.95, ...squat }, { t: 1.45, ...stand }];
  }
  applySit(p, extraLean = 0) {
    this.setLegs(p.h, p.f, 0.06 * p.hug + 0.02);
    this.setP('hips', 0, 0, 0);
    this.addP('spine', (p.lean + extraLean) * 0.65);
    this.addP('chest', (p.lean + extraLean) * 0.35);
    // 腕: ふつう → 前に出してバランス → ひざを抱える
    const r = clamp(p.reach, 0, 1);
    const g = clamp(p.hug, 0, 1);
    const H = HUG;
    this.setP('leftUpperArm', lerp(lerp(0.08, -0.7, r), H[0], g), lerp(0, H[1], g), lerp(lerp(-1.3, -1.0, r), -H[2], g));
    this.setP('rightUpperArm', lerp(lerp(0.08, -0.7, r), H[0], g), lerp(0, -H[1], g), lerp(lerp(1.3, 1.0, r), H[2], g));
    this.setP('leftLowerArm', 0, lerp(lerp(-0.3, -0.2, r), -H[3], g), 0);
    this.setP('rightLowerArm', 0, lerp(lerp(0.3, 0.2, r), H[3], g), 0);
    this.setP('leftHand', 0, 0, lerp(-0.12, H[4], g));
    this.setP('rightHand', 0, 0, lerp(0.12, -H[4], g));
  }
  breathe(t, amount = 1) {
    const b = Math.sin(t * 1.7 + this.layer) * 0.018 * amount;
    this.addP('chest', b);
    this.addP('upperChest', b * 0.6);
    this.addP('leftShoulder', 0, 0, -b * 0.8);
    this.addP('rightShoulder', 0, 0, b * 0.8);
    this.addP('leftUpperArm', 0, 0, b * 0.5);
    this.addP('rightUpperArm', 0, 0, -b * 0.5);
  }
  headLook(dt, yaw, pitch) {
    const l = this.look;
    l.yaw = ease(l.yaw, yaw, 5, dt);
    l.pitch = ease(l.pitch, pitch, 5, dt);
    this.addP('neck', l.pitch * 0.4, l.yaw * 0.4);
    this.addP('head', l.pitch * 0.6, l.yaw * 0.6);
    const b = this.body;
    this.lookTarget.position.set(
      b.x + Math.sin(b.facing + l.yaw) * 2,
      b.y + this.height * 0.9 - l.pitch * 2,
      this.actor.position.z + Math.cos(b.facing + l.yaw) * 2,
    );
  }
  // カーソルの方向(キャラから見た角度)。遠いときは null
  cursorAngles(range = 3.5) {
    const cur = this.stage.cursor;
    const b = this.body;
    const hy = b.y + this.height * 0.9;
    const dx = cur.wx - b.x;
    const dy = cur.wy - hy;
    if (Math.hypot(dx, dy) > range) return null;
    return {
      yaw: clamp(Math.atan2(dx, 1.6) - b.facing, -1.0, 1.0),
      pitch: clamp(-Math.atan2(dy, 1.6), -0.45, 0.45),
    };
  }

  // ---------- 歩き ----------
  // 歩幅を速さに合わせて、足がすべって見えないようにする。小さいキャラは小股で速く足を動かす
  walkCycle(dt, speed, amp) {
    const sk = Math.sqrt(Math.max(this.k, 0.2));
    const hz = (0.55 + 0.42 * (speed / sk)) / sk;
    this.gait += dt * hz * Math.PI * 2;
    const stride = speed / hz;
    const swing = Math.asin(clamp(stride / (4 * this.legLen), 0, 0.6)) * 1.15;
    const s = Math.sin(this.gait);
    const c = Math.cos(this.gait);
    const k = amp;
    const lThigh = s * swing;
    const rThigh = -s * swing;
    const lKnee = Math.max(0, c) ** 1.5 * (0.28 + swing * 1.25) + 0.06;
    const rKnee = Math.max(0, -c) ** 1.5 * (0.28 + swing * 1.25) + 0.06;
    this.addP('leftUpperLeg', -lThigh * k);
    this.addP('rightUpperLeg', -rThigh * k);
    this.addP('leftLowerLeg', lKnee * k);
    this.addP('rightLowerLeg', rKnee * k);
    this.addP('leftFoot', (-lThigh * 0.6 + (c < 0 ? -c * 0.25 : -lKnee * 0.3)) * k);
    this.addP('rightFoot', (-rThigh * 0.6 + (c > 0 ? c * 0.25 : -rKnee * 0.3)) * k);
    this.addP('hips', 0, s * 0.1 * k, Math.cos(this.gait * 2) * 0.025 * k);
    this.addP('spine', 0.03 * k, -s * 0.06 * k);
    this.addP('chest', 0.02 * k, -s * 0.05 * k);
    this.addP('head', -0.02 * k, s * 0.04 * k);
    // 腕: 脚と逆に小さく振る。前に来たときだけひじを少し曲げる
    const arm = (0.06 + swing * 0.38) * k;
    this.addP('leftUpperArm', s * arm, 0, 0);
    this.addP('rightUpperArm', -s * arm, 0, 0);
    this.addP('leftLowerArm', 0, -(0.1 + Math.max(0, -s) * 0.3) * k);
    this.addP('rightLowerArm', 0, (0.1 + Math.max(0, s) * 0.3) * k);
    return (-Math.abs(s) * 0.022 - 0.004) * k * this.k * clamp(speed / (0.6 * sk), 0.3, 1.4);
  }

  // ---------- 毎フレーム ----------
  update(dt, t) {
    const stage = this.stage;
    const b = this.body;
    const K = this.k;
    this.stateTime += dt;
    this.basePose();
    let bob = 0;
    let sink = 0;
    let poseRate = 9;
    let facingGoal = 0;
    let facingRate = 4;
    let lookYaw = 0;
    let lookPitch = 0;
    const cursorMoving = Math.hypot(stage.cursor.vx, stage.cursor.vy) > 0.15;

    // 大きさ
    this.scale = ease(this.scale, this.scaleGoal, this.removed ? 9 : 6, dt);
    this.inner.scale.setScalar(Math.max(this.scale, 0.0001));
    if (this.removed && this.scale < 0.02) {
      this.dispose();
      return;
    }

    if (stage.userIdle > 300 && !['drag', 'fall', 'land'].includes(this.state) && this.vrm) {
      if (this.state !== 'sleep') this.setState('sleep', 9999);
      this.sleepReason = 'user-away';
    }
    if (this.pending && this.state === 'idle' && this.stateTime >= this.pending.at) this.perform(this.pending.name);
    else if (this.pending && !['idle', 'walk'].includes(this.state)) this.pending = null;
    const ca = this.cursorAngles();

    switch (this.state) {
      case 'idle': {
        const side = this.idleVariant === 1 ? -1 : 1;
        this.addP('hips', 0, 0, 0.035 * side);
        this.addP('spine', 0, 0, -0.03 * side);
        this.addP('chest', 0.01, 0, -0.015 * side);
        this.addP(side > 0 ? 'rightUpperLeg' : 'leftUpperLeg', -0.07, 0, 0.03 * side);
        this.addP(side > 0 ? 'rightLowerLeg' : 'leftLowerLeg', 0.16);
        this.addP(side > 0 ? 'rightFoot' : 'leftFoot', -0.08);
        if (this.idleVariant === 2) {
          this.setP('leftUpperArm', -0.22, 0, -1.32);
          this.setP('rightUpperArm', -0.22, 0, 1.32);
          this.setP('leftLowerArm', 0, -1.15, 0);
          this.setP('rightLowerArm', 0, 1.15, 0);
          this.setP('leftHand', 0, 0, 0.25);
          this.setP('rightHand', 0, 0, -0.25);
        }
        this.addP('hips', 0, wobble(t * 0.4, this.layer) * 0.04);
        this.breathe(t);
        this.nextGlance -= dt;
        if (this.nextGlance <= 0) {
          this.nextGlance = rand(1.5, 4);
          this.lookGoal = Math.random() < 0.5 ? { yaw: 0, pitch: 0 } : { yaw: rand(-0.6, 0.6), pitch: rand(-0.15, 0.2) };
        }
        lookYaw = this.lookGoal.yaw;
        lookPitch = this.lookGoal.pitch;
        if (ca && cursorMoving) {
          lookYaw = ca.yaw;
          lookPitch = ca.pitch;
        }
        // ほかのキャラと重なっていたら、少しずれる
        if (this.stateTime > 1.2 && stage.settings.walk) {
          const o = stage.chars.find((c) => c !== this && c.vrm && !c.removed && c.state !== 'drag' && Math.abs(c.body.x - b.x) < (c.height + this.height) * 0.15);
          if (o && this.layer < o.layer) {
            this.walkTo(this.freeSpot(b.x + (b.x >= o.body.x ? 1 : -1) * (o.height + this.height) * 0.3), 0.6);
            break;
          }
        }
        if (this.stateTime > this.stateDur) this.decide();
        break;
      }
      case 'walk': {
        // あいさつの相手が動いたら、追いかけるのをやめる
        if (this.afterWalk === 'greet' && (!this.partner || this.partner.removed || this.partner.busy || this.partner.state === 'walk')) {
          this.afterWalk = null;
          this.partner = null;
        }
        const dist = this.walkGoal - b.x;
        const dir = Math.sign(dist) || b.dir;
        if (dir !== b.dir && b.speed < 0.05) b.dir = dir;
        facingGoal = b.dir * 1.08;
        facingRate = 3.2;
        const turning = Math.abs(b.facing - facingGoal) > 0.35;
        const brake = clamp(Math.abs(dist) / (0.6 * Math.sqrt(K)), 0, 1);
        const want = dir !== b.dir || turning ? 0 : this.walkSpeed * lerp(0.35, 1, brake);
        b.speed = ease(b.speed, want, want > b.speed ? 2.2 : 4, dt);
        b.x += b.dir * b.speed * dt;
        const amp = clamp(b.speed / (0.35 * Math.sqrt(K)), 0, 1);
        this.gaitAmp = ease(this.gaitAmp, turning ? 0.35 : amp, 6, dt);
        bob = this.walkCycle(dt, Math.max(b.speed, turning ? 0.25 * Math.sqrt(K) : 0), this.gaitAmp);
        poseRate = 22;
        {
          // 歩幅が合うように再生の速さを決める(足がすべらない)
          const m = this.mo;
          const natural = (m.walk.dist * this.legLen) / duration(m.walk);
          const rate = clamp(b.speed / natural, 0.55, 1.6);
          m.walkT += dt * rate;
          m.walkGoal = turning ? 0.25 : clamp(b.speed / (0.3 * natural), 0, 1);
          bob *= 1 - m.walkW;
        }
        this.breathe(t, 0.5);
        this.nextGlance -= dt;
        if (this.nextGlance <= 0) {
          this.nextGlance = rand(3, 7);
          this.lookGoal = Math.random() < 0.35 ? { yaw: -b.dir * 0.75, pitch: 0 } : { yaw: 0, pitch: rand(-0.1, 0.1) };
        }
        lookYaw = this.lookGoal.yaw;
        lookPitch = this.lookGoal.pitch;
        if (this.faceHold <= 0) this.faceGoal.happy = this.walkSpeed < 0.6 && Math.sin(t * 0.3 + this.layer) > 0.7 ? 0.3 : 0;
        if (ca && cursorMoving && t - this.lastNotice > 40 && Math.random() < dt * 0.8 && this.afterWalk !== 'greet') {
          this.lastNotice = t;
          this.setState('idle', rand(2, 3.5));
          break;
        }
        if ((b.dir > 0 && b.x >= this.walkGoal) || (b.dir < 0 && b.x <= this.walkGoal) || Math.abs(dist) < 0.02) {
          const then = this.afterWalk;
          this.afterWalk = null;
          if (then === 'peek') this.setState('peek', rand(4, 7));
          else if (then === 'greet' && this.partner && this.partner.greetedBy(this)) {
            const p = this.partner;
            this.setState('greet', rand(2.4, 3.2));
            this.partner = p;
            this.say(pick(LINES.hello), 2.5);
          } else this.setState('idle', rand(3, 9));
        }
        break;
      }
      case 'greet': {
        // 相手のほうを向いて手をふる
        const p = this.partner;
        const toward = p && !p.dead ? Math.sign(p.body.x - b.x) || 1 : 0;
        facingGoal = toward * 0.95;
        const q = this.stateTime / this.stateDur;
        const kk = smooth(clamp(q / 0.15, 0, 1)) * (1 - smooth(clamp((q - 0.75) / 0.25, 0, 1)));
        // 相手に近いほうの手をふる
        const arm = toward > 0 ? 'left' : 'right';
        const sgn = arm === 'left' ? -1 : 1;
        this.setP(`${arm}UpperArm`, lerp(0.05, -0.1, kk), lerp(0, 0.15 * sgn, kk), lerp(1.22 * sgn, -0.15 * sgn, kk));
        this.setP(`${arm}LowerArm`, 0, lerp(0.25 * sgn, 0.1 * sgn, kk), lerp(0, (-1.45 + Math.sin(this.stateTime * 10) * 0.35) * sgn, kk));
        this.faceGoal.happy = 0.8 * kk;
        bob = Math.max(0, Math.sin(this.stateTime * 6)) * 0.015 * K * kk;
        this.breathe(t);
        lookYaw = -toward * 0.15;
        if (this.replyAt && this.stateTime > this.replyAt) {
          this.replyAt = 0;
          this.say(pick(LINES.reply), 2.2);
        }
        poseRate = 10;
        if (this.stateTime > this.stateDur) this.setState('idle', rand(3, 7));
        break;
      }
      case 'look': {
        const phase = this.stateTime / this.stateDur;
        lookYaw = Math.sin(phase * Math.PI * 2) * 0.8;
        lookPitch = -0.08;
        this.addP('spine', 0, lookYaw * 0.15);
        this.addP('hips', 0, lookYaw * 0.05);
        this.breathe(t);
        if (this.stateTime > this.stateDur) this.setState('idle', rand(3, 6));
        break;
      }
      case 'stretch': {
        const p = this.stateTime / this.stateDur;
        const k = smooth(clamp(p / 0.35, 0, 1)) * (1 - smooth(clamp((p - 0.7) / 0.3, 0, 1)));
        this.setP('leftUpperArm', lerp(0.05, -0.15, k), lerp(0, 0.2, k), lerp(-1.22, 1.3, k));
        this.setP('rightUpperArm', lerp(0.05, -0.15, k), lerp(0, -0.2, k), lerp(1.22, -1.3, k));
        this.setP('leftLowerArm', 0, lerp(-0.25, -0.5, k), 0);
        this.setP('rightLowerArm', 0, lerp(0.25, 0.5, k), 0);
        this.addP('spine', -0.1 * k);
        this.addP('chest', -0.12 * k);
        lookPitch = -0.35 * k;
        sink = -0.02 * k * K;
        this.addP('leftFoot', 0.15 * k);
        this.addP('rightFoot', 0.15 * k);
        poseRate = 6;
        this.faceGoal.relaxed = 0.7 * k;
        this.faceGoal.aa = p > 0.3 && p < 0.65 ? 0.5 : 0;
        if (this.stateTime > this.stateDur) {
          this.setFace(null);
          this.setState('idle', rand(3, 6));
        }
        break;
      }
      case 'wave': {
        const p = this.stateTime / this.stateDur;
        const k = smooth(clamp(p / 0.15, 0, 1)) * (1 - smooth(clamp((p - 0.8) / 0.2, 0, 1)));
        this.faceGoal.happy = 0.9;
        if (!this.mo.shot) {
          this.setP('rightUpperArm', lerp(0.05, -0.1, k), lerp(0, -0.15, k), lerp(1.22, -0.15, k));
          this.setP('rightLowerArm', 0, lerp(0.25, 0.1, k), lerp(0, -1.45 + Math.sin(this.stateTime * 10) * 0.4, k));
          this.addP('head', 0, 0, Math.sin(this.stateTime * 3) * 0.08 * k);
          this.addP('spine', 0, 0, 0.04 * k);
          bob = Math.max(0, Math.sin(this.stateTime * 7)) * 0.02 * k * K;
        }
        this.breathe(t);
        if (ca) {
          lookYaw = ca.yaw * 0.6;
          lookPitch = ca.pitch * 0.6;
        }
        poseRate = 12;
        if (this.stateTime > this.stateDur) {
          this.setFace(null);
          this.setState('idle', rand(3, 6));
        }
        break;
      }
      case 'peek': {
        const left = b.x < stage.worldW() / 2;
        const inward = left ? 1 : -1;
        facingGoal = inward * 0.45;
        const k = smooth(clamp(this.stateTime / 0.8, 0, 1)) * (1 - smooth(clamp((this.stateTime - this.stateDur + 0.8) / 0.8, 0, 1)));
        b.x = ease(b.x, left ? 0.06 * K : stage.worldW() - 0.06 * K, 3, dt);
        this.addP('spine', 0.05 * k, 0, -0.26 * inward * k);
        this.addP('chest', 0.05 * k, 0, -0.2 * inward * k);
        this.addP('neck', 0, 0, -0.15 * inward * k);
        this.addP('head', 0, 0, -0.12 * inward * k);
        this.addP(left ? 'leftUpperLeg' : 'rightUpperLeg', 0, 0, 0.2 * inward * k);
        this.addP('hips', 0, 0, 0.05 * inward * k);
        lookYaw = -facingGoal * 0.6;
        if (ca) {
          lookYaw = ca.yaw;
          lookPitch = ca.pitch;
        }
        this.breathe(t);
        if (this.stateTime > this.stateDur) {
          const [a, bb] = this.areaRange();
          this.walkTo(this.freeSpot(left ? a + rand(1, 3) * K : bb - rand(1, 3) * K), 0.7);
        }
        break;
      }
      case 'sit':
      case 'sleep': {
        // 体育座り(ひざを抱えて、少し横を向く)。全身がタスクバーの上に収まる
        const inward = b.x > stage.worldW() / 2 ? -1 : 1;
        facingGoal = inward * 0.85;
        facingRate = 2.5;
        // 足を床につけたまま、しゃがんで → お尻をついて → ひざを抱える
        const k = smooth(clamp(this.stateTime / 1.55, 0, 1));
        const rock = this.state === 'sit' ? Math.sin(t * 0.8 + this.layer) * 0.03 * k : 0;
        this.applySit(this.sitPose(this.stateTime, this.sitKeys(false)), rock);
        poseRate = 7;
        if (this.state === 'sleep') {
          // ひざに顔をうずめて眠る
          this.addP('spine', 0.18 * k);
          this.addP('chest', 0.1 * k + Math.sin(t * 1.1) * 0.02);
          lookPitch = 0.45;
          lookYaw = 0;
          this.faceGoal.relaxed = 0.5;
          if (this.bubbleTime <= 0 && stage.settings.talk !== 'off' && Math.sin(t * 0.5 + this.layer * 1.7) > 0.995) this.say('Zzz…', 3);
          if (this.sleepReason === 'user-away' && stage.userIdle < 5) {
            this.setFace('happy', 0.8, 2);
            if (stage.claimGreeting()) this.say('あ、おかえり', 3);
            this.setState('idle', 4);
            this.performSoon('bow', 1.3);
          }
        } else {
          this.breathe(t);
          this.nextGlance -= dt;
          if (this.nextGlance <= 0) {
            this.nextGlance = rand(2, 5);
            // 横を向いているので、ときどきこちらを見る
            this.lookGoal = Math.random() < 0.5 ? { yaw: -inward * 0.7, pitch: 0 } : { yaw: rand(-0.2, 0.3), pitch: rand(-0.25, 0.1) };
          }
          lookYaw = this.lookGoal.yaw;
          lookPitch = this.lookGoal.pitch;
          if (ca && cursorMoving) {
            lookYaw = ca.yaw;
            lookPitch = ca.pitch;
          }
          if (this.stateTime > this.stateDur) {
            if (stage.userIdle > 120 && Math.random() < 0.5) this.setState('sleep', 9999);
            else this.setState('idle', rand(2, 4));
          }
        }
        break;
      }
      case 'standup': {
        // 前に体重をかけて、しゃがんだ姿勢を通って立つ
        facingRate = 2;
        facingGoal = b.facing;
        this.applySit(this.sitPose(this.stateTime, this.sitKeys(true)));
        this.breathe(t, 0.5);
        poseRate = 7;
        if (this.stateTime > this.stateDur) {
          const n = this.next || { s: 'idle', dur: 3 };
          this.next = null;
          this.state = 'idle'; // 立ったので、もう割り込まない
          if (n.s === 'walk') {
            this.walkTo(n.walkGoal, n.walkSpeed / clamp(Math.sqrt(this.k), 0.55, 1.15), n.afterWalk);
          } else {
            this.setState(n.s, n.dur);
            if (n.partner) this.partner = n.partner;
          }
          if (this.pending) this.pending.at = 0.15;
        }
        break;
      }
      case 'drag': {
        const d = this.dragPt;
        const vx = (d.x - d.px) / dt;
        const vy = (d.y - d.py) / dt;
        d.ax = ease(d.ax, (vx - d.vx) / dt, 20, dt);
        d.vx = vx;
        d.vy = vy;
        d.px = d.x;
        d.py = d.y;
        const L = Math.max(0.2 * K, this.grab.ly - this.hipsY * 0.95);
        const acc = -(9.8 / L) * Math.sin(b.tilt) - 3.2 * b.tiltV + (clamp(d.ax, -60, 60) / L) * Math.cos(b.tilt);
        b.tiltV += acc * dt;
        b.tilt = clamp(b.tilt + b.tiltV * dt, -1.1, 1.1);
        facingRate = 8;
        const sw = b.tiltV * 0.08;
        this.setP('leftUpperLeg', -0.1 + Math.sin(t * 5) * 0.12 + sw);
        this.setP('rightUpperLeg', -0.15 - Math.sin(t * 5) * 0.12 + sw);
        this.setP('leftLowerLeg', 0.35 + Math.max(0, Math.sin(t * 5)) * 0.3);
        this.setP('rightLowerLeg', 0.45 + Math.max(0, -Math.sin(t * 5)) * 0.3);
        this.setP('leftFoot', 0.35);
        this.setP('rightFoot', 0.35);
        this.setP('leftUpperArm', -0.1, 0, -0.55 + Math.sin(t * 8) * 0.15);
        this.setP('rightUpperArm', -0.1, 0, 0.55 - Math.sin(t * 8 + 1) * 0.15);
        this.setP('leftLowerArm', 0, -0.5, 0);
        this.setP('rightLowerArm', 0, 0.5, 0);
        lookPitch = 0.25;
        poseRate = 10;
        break;
      }
      case 'fall': {
        b.vy -= 9.8 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        const m = 0.3 * K;
        if (b.x < m || b.x > stage.worldW() - m) {
          b.vx *= -0.45;
          b.x = clamp(b.x, m, stage.worldW() - m);
        }
        b.tiltV += (-12 * b.tilt - 3 * b.tiltV) * dt;
        b.tilt += b.tiltV * dt;
        this.setP('leftUpperArm', -0.2, 0, -0.35);
        this.setP('rightUpperArm', -0.2, 0, 0.35);
        this.setP('leftLowerArm', 0, -0.6, 0);
        this.setP('rightLowerArm', 0, 0.6, 0);
        this.setP('leftUpperLeg', -0.35);
        this.setP('rightUpperLeg', 0.1);
        this.setP('leftLowerLeg', 0.7);
        this.setP('rightLowerLeg', 0.3);
        poseRate = 10;
        if (b.y <= 0) {
          b.y = 0;
          const hard = b.vy < -4.5;
          b.vx *= 0.3;
          b.vy = 0;
          this.setState('land', hard ? 1.1 : 0.55);
          if (this.arrivalLine) {
            this.arrivalLine = false;
            this.setFace('happy', 0.8, 2);
            this.say(pick(LINES.arrive), 2.5);
          } else if (hard && Math.random() < 0.7) this.say(pick(LINES.ouch), 2);
        }
        break;
      }
      case 'land': {
        const p = this.stateTime / this.stateDur;
        const k = p < 0.2 ? smooth(p / 0.2) : 1 - smooth((p - 0.2) / 0.8);
        b.x += b.vx * dt;
        b.vx = ease(b.vx, 0, 6, dt);
        b.tilt = ease(b.tilt, 0, 10, dt);
        b.tiltV = 0;
        sink = k * 0.18 * (this.legLen / 0.75);
        this.setP('leftUpperLeg', -0.7 * k, 0, -0.05 * k);
        this.setP('rightUpperLeg', -0.7 * k, 0, 0.05 * k);
        this.setP('leftLowerLeg', 1.3 * k);
        this.setP('rightLowerLeg', 1.3 * k);
        this.setP('leftFoot', -0.55 * k);
        this.setP('rightFoot', -0.55 * k);
        this.addP('spine', 0.35 * k);
        this.setP('leftUpperArm', -0.3 * k, 0, lerp(-1.22, -0.9, k));
        this.setP('rightUpperArm', -0.3 * k, 0, lerp(1.22, 0.9, k));
        poseRate = 18;
        if (this.stateTime > this.stateDur) this.setState('idle', rand(2, 4));
        break;
      }
    }

    if (this.state !== 'walk') {
      b.speed = ease(b.speed, 0, 5, dt);
      this.gaitAmp = ease(this.gaitAmp, 0, 6, dt);
    }
    if (this.state !== 'drag' && this.state !== 'fall') b.y = Math.max(0, b.y);
    if (!['peek', 'walk', 'drag', 'fall'].includes(this.state)) b.x = clamp(b.x, 0.3 * K, stage.worldW() - 0.3 * K);
    if (!['drag', 'fall', 'land'].includes(this.state)) {
      b.tilt = ease(b.tilt, 0, 8, dt);
      b.tiltV = 0;
    }

    b.facing = ease(b.facing, facingGoal, facingRate, dt);
    this.headLook(dt, lookYaw, lookPitch);

    if (this.state === 'drag') {
      const c = Math.cos(b.tilt);
      const s = Math.sin(b.tilt);
      b.x = this.dragPt.x - (this.grab.lx * c - this.grab.ly * s);
      b.y = this.dragPt.y - (this.grab.lx * s + this.grab.ly * c);
    }
    const gy = stage.ground();
    this.updateMocap(dt);
    // 座る・立つ・しゃがむときは、いま描いている脚の形から腰の高さを決める(足が浮いたり沈んだりしない)
    if (this.vrm && ['sit', 'sleep', 'standup', 'idle', 'wave', 'greet', 'look', 'stretch'].includes(this.state)) {
      this.legSinkV = ease(this.legSinkV || 0, this.legSink(), 30, dt);
      sink += this.legSinkV;
    } else this.legSinkV = 0;
    this.actor.position.set(b.x, b.y + gy + bob + this.mo.hy - sink, this.layer);
    this.actor.rotation.set(0, b.facing, b.tilt, 'ZYX');

    const lift = clamp(b.y / 1.5, 0, 1);
    this.shadow.position.set(b.x, gy + 0.005, -20);
    const sw = this.height * (this.state === 'sit' || this.state === 'sleep' ? 0.42 : 0.3) * (1 - lift * 0.5);
    this.shadow.scale.set(Math.max(sw, 0.001), Math.max(sw * 0.16, 0.001), 1);
    this.shadow.material.opacity = (1 - lift) * (this.fallback ? 0.6 : 1);
    this.shadow.visible = !(this.state === 'peek' && this.stateTime > 0.6) && b.y < stage.worldH();

    if (this.vrm) {
      this.applyPose(dt, poseRate);
      this.updateFace(dt);
      this.vrm.update(dt);
    } else if (this.fallback) {
      this.fallback.position.y = Math.abs(Math.sin(t * 2.5)) * 0.06;
      this.fallback.rotation.z = Math.sin(t * 1.2) * 0.06;
    }

    // ふきだし
    if (this.bubbleTime > 0) {
      // ふきだしにマウスがのっている間は消さない
      if (!this.bubble.classList.contains('hover')) this.bubbleTime -= dt;
      if (this.bubbleTime <= 0) {
        this.bubble.classList.remove('show');
        this.bubbleLink = null;
        this.bubbleHit = null;
      }
    }
    if (this.bubble.classList.contains('show') || this.bubbleTime > -0.4) {
      if (this.bubbleTime <= 0) this.bubbleTime -= dt;
      const sp = stage.toScreen(b.x, b.y + this.headTop());
      sp.y -= stage.badgeH || 0; // タイマーのバッジの上に出す
      const half = this.bubble.offsetWidth / 2;
      this.bubble.style.left = `${clamp(sp.x, half + 6, stage.W - half - 6)}px`;
      this.bubble.style.top = `${Math.max(this.bubble.offsetHeight + 6, sp.y)}px`;
    }
  }

  // 画面上のおおまかな範囲(この中にカーソルがあるときだけピクセルを調べる)
  roughRect() {
    const s = this.stage.toScreen(this.body.x, this.body.y);
    const ppm = this.stage.ppm;
    const hpx = (this.height + 0.3 * this.k) * ppm;
    const wpx = this.height * 0.8 * ppm;
    return { l: s.x - wpx / 2, r: s.x + wpx / 2, t: s.y - hpx, b: s.y + 8 };
  }

  get fast() {
    return ['walk', 'drag', 'fall', 'land', 'wave', 'greet'].includes(this.state) || Math.abs(this.scale - this.scaleGoal) > 0.01;
  }
}

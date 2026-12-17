// Bandai Namco Research Motion Dataset (CC BY-NC 4.0) の BVH を、
// VRM の正規化ボーン用のクォータニオンに変換して src/renderer/motions.json に書き出す。
//
//   node scripts/build-motions.mjs <BVH のフォルダ>
//
// BVH の基本姿勢は T ポーズではない(全部の骨が一直線)ので、骨ごとの補正 C を
// モーションの中の関節の位置から求める: VRM の世界回転 = BVH の世界回転 * C
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';

const dir = process.argv[2];
if (!dir) {
  console.error('usage: node scripts/build-motions.mjs <bvh dir>');
  process.exit(1);
}
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'src', 'renderer', 'motions.json');

// ---------- BVH ----------
function parseBvh(text) {
  const tok = text.split(/\s+/).filter(Boolean);
  let i = 0;
  const joints = [];
  const stack = [];
  let channels = 0;
  while (tok[i] !== 'MOTION') {
    const t = tok[i++];
    if (t === 'ROOT' || t === 'JOINT') {
      const j = { name: tok[i++], parent: stack.at(-1) ?? -1, offset: null, ch: [], chStart: 0 };
      joints.push(j);
      stack.push(joints.length - 1);
    } else if (t === 'End') {
      i++; // Site
      stack.push(-2);
    } else if (t === 'OFFSET') {
      const o = [+tok[i++], +tok[i++], +tok[i++]];
      const top = stack.at(-1);
      if (top >= 0 && !joints[top].offset) joints[top].offset = o;
    } else if (t === 'CHANNELS') {
      const n = +tok[i++];
      const j = joints[stack.at(-1)];
      j.chStart = channels;
      for (let k = 0; k < n; k++) j.ch.push(tok[i++]);
      channels += n;
    } else if (t === '}') stack.pop();
  }
  i++; // MOTION
  i++; // Frames:
  const frames = +tok[i++];
  i += 2; // Frame Time:
  const ft = +tok[i++];
  const data = [];
  for (let f = 0; f < frames; f++) {
    data.push(tok.slice(i, i + channels).map(Number));
    i += channels;
  }
  return { joints, frames, ft, data };
}

const AX = { X: new THREE.Vector3(1, 0, 0), Y: new THREE.Vector3(0, 1, 0), Z: new THREE.Vector3(0, 0, 1) };
// 1 フレームぶんの世界回転と位置(メートル)
function fk(bvh, f) {
  const row = bvh.data[f];
  const W = [];
  const P = [];
  const q = new THREE.Quaternion();
  bvh.joints.forEach((j, idx) => {
    const local = new THREE.Quaternion();
    const pos = new THREE.Vector3(...j.offset);
    j.ch.forEach((c, k) => {
      const v = row[j.chStart + k];
      if (c.endsWith('position')) pos.setComponent('XYZ'.indexOf(c[0]), v);
      else local.multiply(q.setFromAxisAngle(AX[c[0]], THREE.MathUtils.degToRad(v)));
    });
    pos.multiplyScalar(0.01);
    if (j.parent < 0) {
      W[idx] = local;
      P[idx] = pos;
    } else {
      W[idx] = W[j.parent].clone().multiply(local);
      P[idx] = P[j.parent].clone().add(pos.applyQuaternion(W[j.parent]));
    }
  });
  const by = {};
  bvh.joints.forEach((j, idx) => (by[j.name] = { w: W[idx], p: P[idx] }));
  return by;
}

// p0,h0(T ポーズでの向き) を p,h(いまの向き) に移す回転
function frameRot(p0, h0, p, h) {
  const basis = (a, b) => {
    const x = a.clone().normalize();
    const z = new THREE.Vector3().crossVectors(x, b).normalize();
    const y = new THREE.Vector3().crossVectors(z, x);
    return new THREE.Matrix4().makeBasis(x, y, z);
  };
  const m = basis(p, h).multiply(basis(p0, h0).invert());
  return new THREE.Quaternion().setFromRotationMatrix(m);
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const sub = (a, b) => a.clone().sub(b);

// ---------- VRM の骨と BVH の関節 ----------
const MAP = {
  hips: 'Hips', spine: 'Spine', chest: 'Chest', neck: 'Neck', head: 'Head',
  leftShoulder: 'Shoulder_L', leftUpperArm: 'UpperArm_L', leftLowerArm: 'LowerArm_L', leftHand: 'Hand_L',
  rightShoulder: 'Shoulder_R', rightUpperArm: 'UpperArm_R', rightLowerArm: 'LowerArm_R', rightHand: 'Hand_R',
  leftUpperLeg: 'UpperLeg_L', leftLowerLeg: 'LowerLeg_L', leftFoot: 'Foot_L', leftToes: 'Toes_L',
  rightUpperLeg: 'UpperLeg_R', rightLowerLeg: 'LowerLeg_R', rightFoot: 'Foot_R', rightToes: 'Toes_R',
};
const PARENT = {
  hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck',
  leftShoulder: 'chest', leftUpperArm: 'leftShoulder', leftLowerArm: 'leftUpperArm', leftHand: 'leftLowerArm',
  rightShoulder: 'chest', rightUpperArm: 'rightShoulder', rightLowerArm: 'rightUpperArm', rightHand: 'rightLowerArm',
  leftUpperLeg: 'hips', leftLowerLeg: 'leftUpperLeg', leftFoot: 'leftLowerLeg', leftToes: 'leftFoot',
  rightUpperLeg: 'hips', rightLowerLeg: 'rightUpperLeg', rightFoot: 'rightLowerLeg', rightToes: 'rightFoot',
};
const BONES = Object.keys(MAP);

// 補正 C を求めるための「解剖学的な向き」(VRM 1.0: 前 +Z、左 +X、上 +Y)
// 戻り値 [VRM の世界回転, 重み]
const CAL = {
  hips: (J) => [frameRot(V(0, 1, 0), V(1, 0, 0), sub(J.Spine.p, J.Hips.p), sub(J.UpperLeg_L.p, J.UpperLeg_R.p)), 1],
  spine: (J) => [frameRot(V(0, 1, 0), V(1, 0, 0), sub(J.Chest.p, J.Spine.p), sub(J.UpperLeg_L.p, J.UpperLeg_R.p).add(sub(J.Shoulder_L.p, J.Shoulder_R.p))), 1],
  chest: (J) => [frameRot(V(0, 1, 0), V(1, 0, 0), sub(J.Neck.p, J.Chest.p), sub(J.Shoulder_L.p, J.Shoulder_R.p)), 1],
  ...Object.fromEntries(
    ['L', 'R'].flatMap((s) => {
      const side = s === 'L' ? 1 : -1;
      const limb = (a, b, c, p0, flex) => (J) => {
        const d1 = sub(J[b].p, J[a].p);
        const d2 = sub(J[c].p, J[b].p);
        const n = new THREE.Vector3().crossVectors(d1, d2);
        const w = n.length() / (d1.length() * d2.length()); // 曲がっているほど確か
        const n0 = new THREE.Vector3().crossVectors(p0, flex);
        return [frameRot(p0, n0, d1, n), w > 0.25 ? w : 0];
      };
      return [
        [`arm${s}`, limb(`UpperArm_${s}`, `LowerArm_${s}`, `Hand_${s}`, V(side, 0, 0), V(0, 0, 1))],
        [`leg${s}`, limb(`UpperLeg_${s}`, `LowerLeg_${s}`, `Foot_${s}`, V(0, -1, 0), V(0, 0, -1))],
      ];
    }),
  ),
};

function averageQuat(list) {
  // 重み付き平均(向きをそろえてから足す)
  const acc = new THREE.Vector4();
  let ref = null;
  for (const [q, w] of list) {
    if (!w) continue;
    ref ||= q;
    const s = ref.dot(q) < 0 ? -w : w;
    acc.x += q.x * s;
    acc.y += q.y * s;
    acc.z += q.z * s;
    acc.w += q.w * s;
  }
  return new THREE.Quaternion(acc.x, acc.y, acc.z, acc.w).normalize();
}

function calibrate(bvh) {
  const lists = {};
  const legFrames = { L: [], R: [] };
  for (let f = 0; f < bvh.frames; f += 2) {
    const J = fk(bvh, f);
    for (const [key, fn] of Object.entries(CAL)) {
      const [r, w] = fn(J);
      const bj = { hips: 'Hips', spine: 'Spine', chest: 'Chest', armL: 'UpperArm_L', armR: 'UpperArm_R', legL: 'UpperLeg_L', legR: 'UpperLeg_R' }[key];
      (lists[key] ||= []).push([J[bj].w.clone().invert().multiply(r), w]);
      if (key === 'legL' || key === 'legR') legFrames[key[3]].push([J, r, w]);
    }
  }
  const C = {};
  for (const k of Object.keys(lists)) C[k] = averageQuat(lists[k]);
  // 足首: つま先の向き(+Z)とひざの軸(+X)
  for (const s of ['L', 'R']) {
    const list = [];
    for (let f = 0; f < bvh.frames; f += 2) {
      const J = fk(bvh, f);
      const shin = J[`LowerLeg_${s}`].w.clone().multiply(C[`leg${s}`]);
      const axis = V(1, 0, 0).applyQuaternion(shin);
      const r = frameRot(V(0, 0, 1), V(1, 0, 0), sub(J[`Toes_${s}`].p, J[`Foot_${s}`].p), axis);
      list.push([J[`Foot_${s}`].w.clone().invert().multiply(r), 1]);
    }
    C[`foot${s}`] = averageQuat(list);
  }
  const angle = (a, b) => THREE.MathUtils.radToDeg(a.angleTo(b)).toFixed(1);
  console.log('  C diff hips/spine', angle(C.hips, C.spine), 'spine/chest', angle(C.spine, C.chest), 'deg');
  const per = {};
  for (const b of BONES) {
    const s = b.startsWith('left') ? 'L' : 'R';
    if (b === 'hips') per[b] = C.hips;
    else if (b === 'spine') per[b] = C.spine;
    else if (['chest', 'neck', 'head'].includes(b)) per[b] = C.chest;
    else if (/Shoulder|Arm|Hand/.test(b)) per[b] = C[`arm${s}`];
    else if (/Leg/.test(b)) per[b] = C[`leg${s}`];
    else per[b] = C[`foot${s}`];
  }
  return per;
}

// ---------- クリップ ----------
function convert(bvh, C, from, to) {
  const out = [];
  for (let f = from; f < to; f++) {
    const J = fk(bvh, f);
    const world = {};
    for (const b of BONES) world[b] = J[MAP[b]].w.clone().multiply(C[b]);
    out.push({ world, hips: J.Hips.p.clone(), J });
  }
  return out;
}

function heading(q) {
  const fwd = V(0, 0, 1).applyQuaternion(q);
  return Math.atan2(fwd.x, fwd.z);
}

function finish(frames, { loop, name, fps }) {
  // 向きを +Z にそろえる(平均の向き)
  let sx = 0;
  let sz = 0;
  for (const fr of frames) {
    const h = heading(fr.world.hips);
    sx += Math.sin(h);
    sz += Math.cos(h);
  }
  const yaw = Math.atan2(sx, sz);
  const fix = new THREE.Quaternion().setFromAxisAngle(AX.Y, -yaw);
  const n = frames.length;
  const local = {};
  for (const b of BONES) local[b] = [];
  const hipsPos = [];
  for (const fr of frames) {
    const w = {};
    for (const b of BONES) w[b] = fix.clone().multiply(fr.world[b]);
    for (const b of BONES) {
      const p = PARENT[b];
      local[b].push(p ? w[p].clone().invert().multiply(w[b]) : w[b]);
    }
    hipsPos.push(fr.hips.clone().applyQuaternion(fix));
  }
  // つなぎ目: 最後のフレームが最初に戻るよう、ずれを少しずつ配る
  if (loop) {
    for (const b of BONES) {
      const arr = local[b];
      const last = arr[n - 1];
      // 1 周 = n-1 フレーム(最後 = 最初)
      const err = last.clone().invert().multiply(arr[0]);
      for (let i = 0; i < n; i++) arr[i] = arr[i].clone().multiply(new THREE.Quaternion().slerp(err, i / (n - 1)));
    }
  }
  // 腰の高さ・横ゆれ(BVH の脚の長さで割る)
  const legLen = frames[0].J ? 0.8 : 0.8;
  const meanY = hipsPos.reduce((a, p) => a + p.y, 0) / n;
  const meanX = hipsPos.reduce((a, p) => a + p.x, 0) / n;
  const y0 = loop ? meanY : hipsPos[0].y;
  let dist = 0;
  if (loop) dist = (hipsPos[n - 1].z - hipsPos[0].z) / legLen;
  const frameCount = loop ? n - 1 : n;
  const r4 = (v) => Math.round(v * 10000) / 10000;
  const bones = {};
  for (const b of BONES) {
    const flat = [];
    // 符号をそろえる(補間が遠回りしないように)
    let prev = null;
    for (let i = 0; i < frameCount; i++) {
      const q = local[b][i];
      if (prev && prev.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      prev = q;
      flat.push(r4(q.x), r4(q.y), r4(q.z), r4(q.w));
    }
    bones[b] = flat;
  }
  const hy = [];
  const hx = [];
  for (let i = 0; i < frameCount; i++) {
    hy.push(r4((hipsPos[i].y - y0) / legLen));
    hx.push(r4((hipsPos[i].x - (loop ? meanX : hipsPos[0].x)) / legLen));
  }
  console.log(`  ${name}: ${frameCount} frames, ${(frameCount / fps).toFixed(2)}s, dist/legLen ${dist.toFixed(2)}`);
  return { fps, loop, frames: frameCount, dist: r4(dist), hy, hx, bones };
}

// 歩き: 左足が一番前に出た瞬間から、次にまた出るまでを 1 周にする
function walkCycle(bvh, C, name, cycles = 2) {
  const fr = convert(bvh, C, 0, bvh.frames);
  const s = fr.map((f) => {
    const h = heading(f.world.hips);
    const fwd = V(Math.sin(h), 0, Math.cos(h));
    return sub(f.J.Foot_L.p, f.J.Foot_R.p).dot(fwd);
  });
  const peaks = [];
  for (let i = 3; i < s.length - 3; i++) if (s[i] > 0.1 && s[i] >= Math.max(...s.slice(i - 3, i + 4))) peaks.push(i);
  // 真ん中あたり(加速・減速していないところ)
  const mid = Math.floor(peaks.length / 2) - Math.floor(cycles / 2);
  const a = peaks[Math.max(0, mid)];
  const b = peaks[Math.min(peaks.length - 1, Math.max(0, mid) + cycles)];
  console.log(`  ${name}: peaks ${peaks.join(',')} -> ${a}..${b}`);
  return finish(fr.slice(a, b + 1), { loop: true, name, fps: Math.round(1 / bvh.ft) });
}

function oneShot(bvh, C, name, trim = [0, 0]) {
  const fr = convert(bvh, C, trim[0], bvh.frames - trim[1]);
  return finish(fr, { loop: false, name, fps: Math.round(1 / bvh.ft) });
}

const load = (f) => parseBvh(fs.readFileSync(path.join(dir, `dataset-1_${f}.bvh`), 'utf8'));
const motions = {};
const jobs = [
  ['walk', 'walk_feminine_001', 'walk'], // ふだんの歩き
  ['cheer', 'byebye_feminine_001', 'shot'], // 片足を上げて両手をふる(タイマーが終わったとき)
  ['wave', 'byebye_normal_001', 'shot'], // 両手で小さくふる
  ['respond', 'respond_normal_001', 'shot'], // 「はーい」と手を上げる
  ['bow', 'bow_happy_001', 'shot'], // おじぎ(おかえり)
];
// 試しに別のクリップも入れたいとき: EXTRA=key:file:kind,...
for (const e of (process.env.EXTRA || '').split(',').filter(Boolean)) jobs.push(e.split(':'));
// 補正は関節の軸の決まりごとなので、どのファイルでも同じ。
// ひざやひじがよく曲がる「歩き」で求めて、全部に使う(立ったままのクリップでは求められない)
console.log('calibrate');
const C = calibrate(load('walk_feminine_001'));
for (const [key, file, kind] of jobs) {
  console.log(file);
  const bvh = load(file);
  motions[key] = kind === 'walk' ? walkCycle(bvh, C, key) : oneShot(bvh, C, key);
}
fs.writeFileSync(OUT, JSON.stringify(motions));
console.log('wrote', OUT, (fs.statSync(OUT).size / 1024).toFixed(0), 'KB');

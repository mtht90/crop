// 掃除機を、管・本体・車輪に分けて public/models/vac.glb にまとめる。黄色い胴は、にんじん色に塗りかえる。
// 使い方と必要なものは build-models.mjs と同じ。node scripts/build-vac.mjs <元の glb のフォルダ> [出力先]
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, weld } from '@gltf-transform/functions';
import sharp from 'sharp';
import path from 'node:path';
const dir = path.resolve(process.argv[2]), out = path.resolve(process.argv[3] ?? 'public/models/vac.glb');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene('vac'), src = await io.read(path.join(dir, 'vacuum.glb'));
const mul = (m, [x, y, z], w = 1) => [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
const node = src.getRoot().listNodes().find((n) => n.getMesh()), pr = node.getMesh().listPrimitives()[0], M = node.getWorldMatrix(), P = pr.getAttribute('POSITION'), N = pr.getAttribute('NORMAL'), U = pr.getAttribute('TEXCOORD_0'), I = pr.getIndices().getArray(), v = [], key = new Map(), id = [];
for (let i = 0; i < P.getCount(); i++) { const p = mul(M, P.getElement(i, [])); v.push(p); const k = p.map((a) => a.toFixed(3)).join(); if (!key.has(k)) key.set(k, key.size); id.push(key.get(k)); }
const up = [...Array(key.size).keys()], find = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }; for (let i = 0; i < I.length; i += 3) for (const k of [1, 2]) up[find(id[I[i + k]])] = find(id[I[i]]);
const box = new Map(); v.forEach((p, i) => { const r = find(id[i]); if (!box.has(r)) box.set(r, { lo: [...p], hi: [...p] }); const b = box.get(r); p.forEach((a, e) => { b.lo[e] = Math.min(b.lo[e], a); b.hi[e] = Math.max(b.hi[e], a); }); });
// 元のホースは使わない(ゲームの中で、管と本体をつないで動かす)
const kind = ({ lo, hi }) => (hi[0] - lo[0] > 85 ? 'vacWand' : hi[0] > 36 && hi[2] > 40 ? '' : lo[0] > 22 && hi[1] < 22 ? 'vacWheelL' : hi[0] < -22 && hi[1] < 22 ? 'vacWheelR' : 'vacBody');
const S = 0.0076, TOP = [19.5, 112, -12], yaw = Math.PI - Math.atan2(-90, 105), c = Math.cos(yaw), s = Math.sin(yaw), same = (p) => p, turn = ([x, y, z]) => [c * x + s * z, y, -s * x + c * z];
const PARTS = { vacWand: [TOP, turn], vacBody: [[0, 0, 6], same], vacWheelL: [[25.6, 11, -7.9], same], vacWheelR: [[-25.6, 11, -7.9], same] };
// 黄色を、にんじん色へ
const m = pr.getMaterial(), raw = await sharp(Buffer.from(m.getBaseColorTexture().getImage())).removeAlpha().resize(1024, 1024, { fit: 'inside', withoutEnlargement: true }).raw().toBuffer({ resolveWithObject: true }), d = raw.data;
for (let i = 0; i < d.length; i += 3) { const hi = Math.max(d[i], d[i + 1], d[i + 2]), t = Math.max(0, Math.min(1, ((hi - Math.min(d[i], d[i + 1], d[i + 2])) / 255 - 0.12) / 0.25)); if (d[i + 1] > d[i + 2]) d[i + 1] *= 1 - 0.4 * t; }
const mat = doc.createMaterial('vac').setRoughnessFactor(1).setMetallicFactor(0).setDoubleSided(true).setBaseColorTexture(doc.createTexture('vac').setMimeType('image/webp').setImage(await sharp(d, { raw: raw.info }).webp({ quality: 88 }).toBuffer()));
const acc = (t, a) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf);
for (const [name, [o, r]] of Object.entries(PARTS)) {
  const seen = new Map(), p = [], n = [], u = [], idx = []; for (let i = 0; i < I.length; i += 3) if (kind(box.get(find(id[I[i]]))) === name) for (let k = 0; k < 3; k++) { const q = I[i + k]; if (!seen.has(q)) { seen.set(q, seen.size); p.push(...r(v[q].map((a, e) => (a - o[e]) * S))); const w = mul(M, N.getElement(q, []), 0), l = Math.hypot(...w) || 1; n.push(...r(w.map((a) => a / l))); u.push(...U.getElement(q, [])); } idx.push(seen.get(q)); }
  const R = [0, 1, 2].map((e) => { const l = p.filter((_, i) => i % 3 === e); return [Math.min(...l), Math.max(...l)].map((a) => a.toFixed(2)).join('〜'); }); console.log(name.padEnd(10), idx.length / 3, R.join(' '));
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(doc.createPrimitive().setMaterial(mat).setIndices(acc('SCALAR', new Uint32Array(idx))).setAttribute('POSITION', acc('VEC3', new Float32Array(p))).setAttribute('NORMAL', acc('VEC3', new Float32Array(n))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(u))))));
}
doc.createExtension(ALL_EXTENSIONS.find((e) => e.EXTENSION_NAME === 'EXT_texture_webp')).setRequired(true); await doc.transform(weld(), dedup(), prune()); await io.write(out, doc);

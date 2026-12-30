// 店の屋台と肥料の袋を public/models/shop.glb にまとめる。元は stall.glb(魚屋の屋台)と med.glb。
// 魚、魚の看板、地面は使わず、台にはゲームの作物を並べる(src/world.ts)。
// 使い方と必要なものは build-models.mjs と同じ。node scripts/build-shop.mjs <元の glb のフォルダ> [出力先]
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, weld } from '@gltf-transform/functions';
import sharp from 'sharp';
import path from 'node:path';
const dir = path.resolve(process.argv[2]), out = path.resolve(process.argv[3] ?? 'public/models/shop.glb');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene('shop'), src = await io.read(path.join(dir, 'stall.glb'));
const mul = (m, [x, y, z], w = 1) => [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
const det = (m) => m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
const acc = (t, a) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf), mesh = doc.createMesh('stall'), K = 4.54, all = { p: [], n: [], u: [], i: [] };
for (const n of src.getRoot().listNodes()) {
  const me = n.getMesh(); if (!me || /fish|^plane|^pPlane/i.test(n.getName())) continue; const M = n.getWorldMatrix(), flip = det(M) < 0;
  for (const pr of me.listPrimitives()) { const P = pr.getAttribute('POSITION'), N = pr.getAttribute('NORMAL'), U = pr.getAttribute('TEXCOORD_0'), I = pr.getIndices(), o = all.p.length;
    for (let i = 0; i < P.getCount(); i++) { const q = mul(M, N.getElement(i, []), 0), l = Math.hypot(...q) || 1; all.p.push(mul(M, P.getElement(i, [])).map((a) => a * K)); all.n.push(q.map((a) => a / l)); all.u.push(U.getElement(i, [])); }
    for (let i = 0; i < I.getCount(); i += 3) { const t = [0, 1, 2].map((k) => I.getScalar(i + k) + o); all.i.push(...(flip ? [t[0], t[2], t[1]] : t)); } }
}
const wood = doc.createMaterial('stall').setAlphaMode('MASK').setAlphaCutoff(0.4).setRoughnessFactor(1).setMetallicFactor(0).setDoubleSided(true).setBaseColorTexture(doc.createTexture('stall').setMimeType('image/webp').setImage(await sharp(Buffer.from(src.getRoot().listMaterials()[0].getBaseColorTexture().getImage())).webp({ quality: 88 }).toBuffer()));
mesh.addPrimitive(doc.createPrimitive().setMaterial(wood).setIndices(acc('SCALAR', new Uint32Array(all.i))).setAttribute('POSITION', acc('VEC3', new Float32Array(all.p.flat()))).setAttribute('NORMAL', acc('VEC3', new Float32Array(all.n.flat()))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(all.u.flat()))));
scene.addChild(doc.createNode('stall').setMesh(mesh));
// 肥料の袋(店の黒板の絵)
{ const med = await io.read(path.join(dir, 'med.glb')), me = doc.createMesh('sack'), l = new Map(); let c = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (const n of med.getRoot().listNodes()) for (const pr of n.getMesh()?.listPrimitives() ?? []) { const m = pr.getMaterial(); if (!/^Sack(_Plane)?1$/.test(m.getName())) continue; const M = n.getWorldMatrix(), P = pr.getAttribute('POSITION'), N = pr.getAttribute('NORMAL'), U = pr.getAttribute('TEXCOORD_0'), g = l.get(m) ?? { p: [], n: [], u: [], i: [] }, o = g.p.length; l.set(m, g);
    for (let i = 0; i < P.getCount(); i++) { const p = mul(M, P.getElement(i, [])), q = mul(M, N.getElement(i, []), 0), k = Math.hypot(...q) || 1; g.p.push(p); g.n.push(q.map((a) => a / k)); g.u.push(U.getElement(i, [])); c = c.map((v, j) => (j < 3 ? Math.min(v, p[j]) : Math.max(v, p[j - 3]))); } const I = pr.getIndices(); for (let i = 0; i < I.getCount(); i++) g.i.push(I.getScalar(i) + o); }
  const k = 1 / (c[4] - c[1]); for (const [m, g] of l) { const plane = /Plane/.test(m.getName()), t = m.getBaseColorTexture(), d = doc.createMaterial('sack' + (plane ? 'In' : '')).setBaseColorFactor(plane ? [0.147, 0.069, 0.034, 1] : [1, 1, 1, 1]).setRoughnessFactor(1).setMetallicFactor(0).setDoubleSided(true); if (t) d.setBaseColorTexture(doc.createTexture('sack').setMimeType('image/webp').setImage(await sharp(Buffer.from(t.getImage())).resize(256, 256, { fit: 'inside' }).webp({ quality: 86 }).toBuffer()));
    me.addPrimitive(doc.createPrimitive().setMaterial(d).setIndices(acc('SCALAR', new Uint32Array(g.i))).setAttribute('POSITION', acc('VEC3', new Float32Array(g.p.flatMap((p) => [(p[0] - (c[0] + c[3]) / 2) * k, (p[1] - c[1]) * k, (p[2] - (c[2] + c[5]) / 2) * k])))).setAttribute('NORMAL', acc('VEC3', new Float32Array(g.n.flat()))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(g.u.flat())))); }
  scene.addChild(doc.createNode('sack').setMesh(me)); }
 doc.createExtension(ALL_EXTENSIONS.find((e) => e.EXTENSION_NAME === 'EXT_texture_webp')).setRequired(true); await doc.transform(weld(), dedup(), prune({ keepAttributes: true })); await io.write(out, doc);

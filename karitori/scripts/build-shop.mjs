// 店の屋台と肥料の袋を public/models/shop.glb にまとめる。元は stall.glb と med.glb。果物と石だたみは使わず、棚にはゲームの作物を並べる(src/world.ts)。
// 使い方と必要なものは build-models.mjs と同じ。node scripts/build-shop.mjs <元の glb のフォルダ> [出力先]
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, weld } from '@gltf-transform/functions';
import sharp from 'sharp';
import path from 'node:path';
const dir = path.resolve(process.argv[2]), out = path.resolve(process.argv[3] ?? 'public/models/shop.glb');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene('shop'), src = await io.read(path.join(dir, 'stall.glb'));
const mul = (m, [x, y, z], w = 1) => [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
// 使う材質。青い布は、にんじん色へ寄せる
const USE = { Material__18: 0, Material__19: 0, Material__32: 1, Material__33: 1, Material__35: 0, Material__34: 0, Material__37: 0, Material__40: 0 }, parts = new Map();
for (const n of src.getRoot().listNodes()) { const me = n.getMesh(); if (!me) continue; const M = n.getWorldMatrix(); for (const pr of me.listPrimitives()) { const m = pr.getMaterial(); if (!(m.getName() in USE)) continue; if (!parts.has(m)) parts.set(m, { p: [], n: [], u: [], i: [] }); const g = parts.get(m), P = pr.getAttribute('POSITION'), N = pr.getAttribute('NORMAL'), U = pr.getAttribute('TEXCOORD_0'), I = pr.getIndices(), o = g.p.length; for (let i = 0; i < P.getCount(); i++) { const v = mul(M, P.getElement(i, [])); if (v[2] > 60) { v[0] -= 38; v[2] -= 48; } g.p.push(v); // 立て看板は、台の横へ寄せる
      const q = mul(M, N.getElement(i, []), 0), l = Math.hypot(...q) || 1; g.n.push(q.map((a) => a / l)); g.u.push(U ? U.getElement(i, []) : [0, 0]); } for (let i = 0; i < I.getCount(); i++) g.i.push(I.getScalar(i) + o); } }
let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const g of parts.values()) for (const p of g.p) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
const H = 3.3, s = H / (hi[1] - lo[1]); console.log('元の範囲', lo, hi, '倍率', s); const roof = parts.get([...parts.keys()].find((m) => m.getName() === 'Material__33')).p, cx = (Math.min(...roof.map((p) => p[0])) + Math.max(...roof.map((p) => p[0]))) / 2, cz = (Math.min(...roof.map((p) => p[2])) + Math.max(...roof.map((p) => p[2]))) / 2;
const acc = (t, a) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf), mesh = doc.createMesh('stall');
for (const [m, g] of parts) {
  const nm = m.getName(), t = m.getBaseColorTexture(), f = m.getBaseColorFactor(), d = doc.createMaterial(nm).setBaseColorFactor(nm === 'Material__34' ? [0.9, 0.9, 0.9, 1] : f).setRoughnessFactor(1).setMetallicFactor(0).setDoubleSided(true); console.log(nm, f.map((v) => v.toFixed(2)).join(' '), t ? 'tex ' + t.getSize() : '-', g.i.length / 3);
  if (t && nm !== 'Material__34') { let im = sharp(Buffer.from(t.getImage())).resize(512, 512, { fit: 'inside', withoutEnlargement: true }); if (process.env.RAW) await im.clone().png().toFile(process.env.RAW + '/' + nm + '.png'); if (USE[nm]) { const st = await im.clone().stats(); if (st.channels[2].mean > st.channels[0].mean + 12) im = im.modulate({ hue: 180, saturation: 1.5, brightness: 1.08 }); } d.setBaseColorTexture(doc.createTexture(nm).setImage(await im.webp({ quality: 85 }).toBuffer()).setMimeType('image/webp')); }
  mesh.addPrimitive(doc.createPrimitive().setMaterial(d).setIndices(acc('SCALAR', new Uint32Array(g.i))).setAttribute('POSITION', acc('VEC3', new Float32Array(g.p.flatMap((p) => [(p[0] - cx) * s, (p[1] - lo[1]) * s, (p[2] - cz) * s])))).setAttribute('NORMAL', acc('VEC3', new Float32Array(g.n.flat()))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(g.u.flat()))));
}
scene.addChild(doc.createNode('stall').setMesh(mesh));
// 肥料の袋(店の黒板の絵)
{ const med = await io.read(path.join(dir, 'med.glb')), me = doc.createMesh('sack'), l = new Map(); let c = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (const n of med.getRoot().listNodes()) for (const pr of n.getMesh()?.listPrimitives() ?? []) { const m = pr.getMaterial(); if (!/^Sack(_Plane)?1$/.test(m.getName())) continue; const M = n.getWorldMatrix(), P = pr.getAttribute('POSITION'), N = pr.getAttribute('NORMAL'), U = pr.getAttribute('TEXCOORD_0'), g = l.get(m) ?? { p: [], n: [], u: [], i: [] }, o = g.p.length; l.set(m, g);
    for (let i = 0; i < P.getCount(); i++) { const p = mul(M, P.getElement(i, [])), q = mul(M, N.getElement(i, []), 0), k = Math.hypot(...q) || 1; g.p.push(p); g.n.push(q.map((a) => a / k)); g.u.push(U.getElement(i, [])); c = c.map((v, j) => (j < 3 ? Math.min(v, p[j]) : Math.max(v, p[j - 3]))); } const I = pr.getIndices(); for (let i = 0; i < I.getCount(); i++) g.i.push(I.getScalar(i) + o); }
  const k = 1 / (c[4] - c[1]); for (const [m, g] of l) { const plane = /Plane/.test(m.getName()), t = m.getBaseColorTexture(), d = doc.createMaterial('sack' + (plane ? 'In' : '')).setBaseColorFactor(plane ? [0.147, 0.069, 0.034, 1] : [1, 1, 1, 1]).setRoughnessFactor(1).setMetallicFactor(0).setDoubleSided(true); if (t) d.setBaseColorTexture(doc.createTexture('sack').setMimeType('image/webp').setImage(await sharp(Buffer.from(t.getImage())).resize(256, 256, { fit: 'inside' }).webp({ quality: 86 }).toBuffer()));
    me.addPrimitive(doc.createPrimitive().setMaterial(d).setIndices(acc('SCALAR', new Uint32Array(g.i))).setAttribute('POSITION', acc('VEC3', new Float32Array(g.p.flatMap((p) => [(p[0] - (c[0] + c[3]) / 2) * k, (p[1] - c[1]) * k, (p[2] - (c[2] + c[5]) / 2) * k])))).setAttribute('NORMAL', acc('VEC3', new Float32Array(g.n.flat()))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(g.u.flat())))); }
  scene.addChild(doc.createNode('sack').setMesh(me)); }
 doc.createExtension(ALL_EXTENSIONS.find((e) => e.EXTENSION_NAME === 'EXT_texture_webp')).setRequired(true); await doc.transform(weld(), dedup(), prune({ keepAttributes: true })); await io.write(out, doc);

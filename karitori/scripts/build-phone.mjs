// 二つ折りの携帯を、画面の側とボタンの側に分けて public/models/phone.glb にまとめる。付いていた飾りと画面の絵は使わない。
// 使い方と必要なものは build-models.mjs と同じ。node scripts/build-phone.mjs <元の glb のフォルダ> [出力先]
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, weld } from '@gltf-transform/functions';
import sharp from 'sharp';
import path from 'node:path';
const dir = path.resolve(process.argv[2]), out = path.resolve(process.argv[3] ?? 'public/models/phone.glb');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene('phone'), src = await io.read(path.join(dir, 'flipphone.glb'));
const mul = (m, [x, y, z], w = 1) => [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
// ちょうつがいを原点に、画面もボタンも +z を向くまで起こす
const HINGE = [0, 0.0795, -0.03], spin = (a) => ([x, y, z]) => [x, Math.cos(a) * y - Math.sin(a) * z, Math.sin(a) * y + Math.cos(a) * z];
const SIDE = { phoneTop: [/^(Phone_Screen_Phone|Phone_Front|Camera)/, Math.atan2(0.29, 0.96)], phoneBase: [/^(Middle|Rigth|Top|Navagation|Number|Phone_bottom)/, Math.PI / 4] };
const mats = new Map(), acc = (t, a) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf);
// 商標の入ったシールや紋章を、まわりの色でぬりつぶす。[左, 上, 幅, 高さ](絵の大きさに対する割合)と、色をとる場所
const WIPE = { Phone_Body_Top: [[0.195, 0.075, 0.082, 0.056, 0.15, 0.1], [0.53, 0.582, 0.335, 0.165, 0.7, 0.765]], Phone_Body_Bottom: [[0.555, 0.128, 0.405, 0.59, 0.84, 0.45]] };
async function clean(name, img) {
  const l = WIPE[name]; if (!l) return img; const { width: w, height: h } = await sharp(img).metadata(), put = [];
  for (const [x, y, a, b, cx, cy] of l) { const [r, g, e] = await sharp(img).extract({ left: Math.round(cx * w), top: Math.round(cy * h), width: 6, height: 6 }).resize(1, 1).removeAlpha().raw().toBuffer(), W = Math.round(a * w), H = Math.round(b * h); put.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><filter id="f"><feGaussianBlur stdDeviation="5"/></filter><rect x="6" y="6" width="${W - 12}" height="${H - 12}" rx="10" fill="rgb(${r},${g},${e})" filter="url(#f)"/></svg>`), left: Math.round(x * w), top: Math.round(y * h) }); }
  return sharp(img).composite(put).png().toBuffer();
}
async function mat(m) {
  if (!mats.has(m)) { const q = doc.createMaterial(m.getName()).setRoughnessFactor(1).setMetallicFactor(0), t = m.getBaseColorTexture(); if (t) q.setBaseColorTexture(doc.createTexture(m.getName()).setMimeType('image/webp').setImage(await sharp(await clean(m.getName(), Buffer.from(t.getImage()))).removeAlpha().resize(512, 512).webp({ quality: 88 }).toBuffer())); else q.setBaseColorFactor([0.02, 0.03, 0.05, 1]); mats.set(m, q); }
  return mats.get(m);
}
for (const [name, [re, a]] of Object.entries(SIDE)) {
  const top = doc.createNode(name), r = spin(a); scene.addChild(top);
  for (const n of src.getRoot().listNodes()) {
    if (!n.getMesh() || !re.test(n.getName())) continue; const M = n.getWorldMatrix(), me = doc.createMesh(n.getName());
    for (const pr of n.getMesh().listPrimitives()) {
      const P = pr.getAttribute('POSITION'), N = pr.getAttribute('NORMAL'), U = pr.getAttribute('TEXCOORD_0'), p = [], v = [], u = []; for (let i = 0; i < P.getCount(); i++) { p.push(...r(mul(M, P.getElement(i, [])).map((c, e) => c - HINGE[e]))); const w = mul(M, N.getElement(i, []), 0), l = Math.hypot(...w) || 1; v.push(...r(w.map((c) => c / l))); u.push(...(U ? U.getElement(i, []) : [0, 0])); }
      me.addPrimitive(doc.createPrimitive().setMaterial(await mat(pr.getMaterial())).setIndices(acc('SCALAR', new Uint32Array(pr.getIndices().getArray()))).setAttribute('POSITION', acc('VEC3', new Float32Array(p))).setAttribute('NORMAL', acc('VEC3', new Float32Array(v))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(u))));
      console.log(name, n.getName(), [0, 1, 2].map((e) => { const l = p.filter((_, i) => i % 3 === e); return [Math.min(...l), Math.max(...l)].map((c) => c.toFixed(4)).join('〜'); }).join(' '));
    }
    top.addChild(doc.createNode(n.getName()).setMesh(me));
  }
}
// 画面をはる四角。[x, y, z] の小さいほうと大きいほう
{ const n = src.getRoot().listNodes().find((e) => e.getName().startsWith('Phone_Screen_Graphic_')), P = n.getMesh().listPrimitives()[0].getAttribute('POSITION'), r = spin(SIDE.phoneTop[1]); for (let i = 0; i < 4; i++) console.log('画面', r(mul(n.getWorldMatrix(), P.getElement(i, [])).map((c, e) => c - HINGE[e])).map((c) => c.toFixed(4)).join(' ')); }
doc.createExtension(ALL_EXTENSIONS.find((e) => e.EXTENSION_NAME === 'EXT_texture_webp')).setRequired(true); await doc.transform(weld(), dedup(), prune()); await io.write(out, doc);

// 作物を入れる深い穴(石のふち)と、終業で閉まる鋼鉄のシャッターと、段ボールを public/models/holes.glb にまとめる。
// 使い方と必要なものは build-models.mjs と同じ。node scripts/build-holes.mjs <元の glb のフォルダ> [出力先]
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, weld } from '@gltf-transform/functions';
import sharp from 'sharp';
import path from 'node:path';
const dir = path.resolve(process.argv[2]), out = path.resolve(process.argv[3] ?? 'public/models/holes.glb');
// w: 横幅 / rim: ふちの上の面の高さ(元の形での y) / top: 地面からふちまで / face: 口が上を向くように寝かせる
const ITEMS = [
  // もとは「うずの門」。うずの面と光は使わず、石にちらばった青い光も石の色にする
  { name: 'portal', skip: [], noMat: ['PortalSurface'], stone: 1, w: 3.4, face: 1, rim: 0.0648, top: 0.26 },
  // 玄関に届く段ボール(閉じた箱と、開けた箱)
  { name: 'carton', skip: [], w: 0.86, size: 512 }, { name: 'cartonopen', skip: [], w: 1.05, size: 512 },
];
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene('holes');
const mul = (m, [x, y, z], w = 1) => [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
/** 青いところだけ、明るさを残して石の色に */
const gray = async (x) => { const { data: d, info } = await sharp(Buffer.from(x.getImage())).removeAlpha().raw().toBuffer({ resolveWithObject: true }); for (let i = 0; i < d.length; i += 3) { const r = d[i], g = d[i + 1], b = d[i + 2], k = Math.min(1, Math.max(0, (b - Math.max(r, 1) * 1.06) / 26)); if (!k) continue; const l = Math.min(135, r * 0.45 + g * 0.35 + b * 0.2), to = [l * 1.02, l, l * 0.92]; for (let c = 0; c < 3; c++) d[i + c] += (to[c] - d[i + c]) * k; } return sharp(d, { raw: info }).png().toBuffer(); };
for (const it of ITEMS) {
  const src = await io.read(path.join(dir, it.name + '.glb')); await src.transform(weld());
  const nodes = src.getRoot().listNodes().filter((n) => n.getMesh() && !it.skip.some((s) => n.getName().startsWith(s))), turn = (v) => (it.face ? [-v[0], v[2], v[1]] : v);
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], parts = [];
  for (const n of nodes) for (const pr of n.getMesh().listPrimitives()) {
    if (it.noMat?.includes(pr.getMaterial().getName())) continue; const M = n.getWorldMatrix(), P = pr.getAttribute('POSITION'), N = pr.getAttribute('NORMAL'), U = pr.getAttribute('TEXCOORD_0'), p = [], nn = [], u = [];
    for (let i = 0; i < P.getCount(); i++) { const v = turn(mul(M, P.getElement(i, []))), q = turn(mul(M, N.getElement(i, []), 0)), l = Math.hypot(...q) || 1; p.push(v); nn.push(...q.map((a) => a / l)); u.push(...U.getElement(i, [])); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], v[k]); hi[k] = Math.max(hi[k], v[k]); } }
    parts.push({ p, n: nn, u, i: Array.from(pr.getIndices().getArray()), m: pr.getMaterial() });
  }
  const sc = it.w / Math.max(hi[0] - lo[0], hi[2] - lo[2]), cx = (lo[0] + hi[0]) / 2, cz = (lo[2] + hi[2]) / 2, mesh = doc.createMesh(it.name), mats = new Map(); let tris = 0;
  for (const g of parts) {
    if (!mats.has(g.m)) {
      const t = g.m.getBaseColorTexture(), e = it.stone ? null : g.m.getEmissiveTexture(), img = async (x, s) => doc.createTexture(it.name).setMimeType('image/webp').setImage(await sharp(it.stone ? await gray(x) : Buffer.from(x.getImage())).resize(s, s, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toBuffer());
      const m = doc.createMaterial(g.m.getName()).setBaseColorTexture(await img(t, it.size ?? 1024)).setRoughnessFactor(1).setMetallicFactor(0).setDoubleSided(g.m.getDoubleSided()); if (e) m.setEmissiveTexture(await img(e, 512)).setEmissiveFactor([1, 1, 1]); mats.set(g.m, m);
    }
    const acc = (t, a) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf); tris += g.i.length / 3;
    mesh.addPrimitive(doc.createPrimitive().setMaterial(mats.get(g.m)).setIndices(acc('SCALAR', new Uint32Array(g.i))).setAttribute('POSITION', acc('VEC3', new Float32Array(g.p.flatMap((v) => [(v[0] - cx) * sc, (v[1] - (it.rim ?? lo[1])) * sc + (it.top ?? 0), (v[2] - cz) * sc])))).setAttribute('NORMAL', acc('VEC3', new Float32Array(g.n))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(g.u))));
  }
  scene.addChild(doc.createNode(it.name).setMesh(mesh)); console.log(it.name, 'tris', Math.round(tris), 'prims', parts.length, 'scale', sc.toFixed(3));
}
// シャッターの右半分。もとは巻き上げ式の1枚で、先(しま模様)から LEN m ぶんを寝かせる。x: 合わせ目からの長さ / 上の面が y = 0
{
  const S = 1.25, LEN = 1.55, src = await io.read(path.join(dir, 'gilla.glb')), mesh = doc.createMesh('shutter'); let top = -1e9, tris = 0; const parts = [];
  for (const n of src.getRoot().listNodes().filter((n) => n.getMesh())) for (const pr of n.getMesh().listPrimitives()) {
    const name = pr.getMaterial().getName(); if (name !== 'DoorSteel' && name !== 'Hazard') continue; const M = n.getWorldMatrix(), P = pr.getAttribute('POSITION'), N = pr.getAttribute('NORMAL'), U = pr.getAttribute('TEXCOORD_0'), I = pr.getIndices().getArray(), p = [], nn = [], u = [], ix = [], at = new Map();
    const v = (i) => { const [x, y, z] = mul(M, P.getElement(i, [])); return [y * S, z * S, x * S]; };
    for (let t = 0; t < I.length; t += 3) { const q = [I[t], I[t + 1], I[t + 2]]; if (Math.max(...q.map((i) => v(i)[0])) > LEN) continue; for (const i of q) { if (!at.has(i)) { at.set(i, at.size); const a = v(i), [nx, ny, nz] = mul(M, N.getElement(i, []), 0), l = Math.hypot(nx, ny, nz) || 1; top = Math.max(top, a[1]); p.push(a); nn.push(ny / l, nz / l, nx / l); u.push(...U.getElement(i, [])); } ix.push(at.get(i)); } }
    parts.push({ name, p, nn, u, ix, t: pr.getMaterial().getBaseColorTexture() }); tris += ix.length / 3;
  }
  const acc = (t, a) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf);
  // さびの赤みをおさえて、鋼の色に
  for (const g of parts) { const im = sharp(Buffer.from(g.t.getImage())).resize(512, 512, { fit: 'inside' }), steel = g.name === 'DoorSteel'; const m = doc.createMaterial(steel ? 'Steel' : 'Hazard').setBaseColorTexture(doc.createTexture('shutter').setMimeType('image/webp').setImage(await (steel ? im.modulate({ saturation: 0.3 }) : im).webp({ quality: 84 }).toBuffer())).setRoughnessFactor(1).setMetallicFactor(0); mesh.addPrimitive(doc.createPrimitive().setMaterial(m).setIndices(acc('SCALAR', new Uint32Array(g.ix))).setAttribute('POSITION', acc('VEC3', new Float32Array(g.p.flatMap((a) => [a[0], a[1] - top, a[2]])))).setAttribute('NORMAL', acc('VEC3', new Float32Array(g.nn))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(g.u)))); }
  scene.addChild(doc.createNode('shutter').setMesh(mesh)); console.log('shutter tris', tris);
}
doc.createExtension(ALL_EXTENSIONS.find((e) => e.EXTENSION_NAME === 'EXT_texture_webp')).setRequired(true);
await doc.transform(dedup(), prune()); await io.write(out, doc);

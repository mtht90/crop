// 作物を入れる「穴」の案(4つ)を public/models/holes.glb にまとめる。
// 使い方と必要なものは build-models.mjs と同じ(+ meshoptimizer)。node scripts/build-holes.mjs <元の glb のフォルダ> [出力先]
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, weld, simplify } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import path from 'node:path';
const dir = path.resolve(process.argv[2]), out = path.resolve(process.argv[3] ?? 'public/models/holes.glb');
// w: 横幅 / rim: ふちの上の面の高さ(元の形での y) / top: 地面からふちまで / face: 口が上を向くように寝かせる / tilt: 奥を起こす角度
const ITEMS = [
  { name: 'well', skip: [], w: 3.3, by: 'StoneBase_Well_0', rim: 84.8, top: 0.27 },
  { name: 'mouth', skip: [], w: 4.1, face: 1, tilt: 0.62, rim: 0.0, top: 0.42 },
  { name: 'pot', skip: ['Glow', 'Outline'], w: 3.1, rim: 0.7, top: 0.34, keep: 0.22 },
  { name: 'portal', skip: [], w: 3.4, face: 1, rim: 0.0648, top: 0.26 },
];
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene('holes');
const mul = (m, [x, y, z], w = 1) => [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
for (const it of ITEMS) {
  const src = await io.read(path.join(dir, it.name + '.glb')); await src.transform(weld()); if (it.keep) await src.transform(simplify({ simplifier: MeshoptSimplifier, ratio: it.keep, error: 0.004 }));
  const nodes = src.getRoot().listNodes().filter((n) => n.getMesh() && !it.skip.some((s) => n.getName().startsWith(s))), ca = Math.cos(it.tilt ?? 0), sa = Math.sin(it.tilt ?? 0), turn = (v) => { if (!it.face) return v; const [x, y, z] = [-v[0], v[2], v[1]]; return [x, y * ca + z * sa, z * ca - y * sa]; };
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], parts = [];
  for (const n of nodes) for (const pr of n.getMesh().listPrimitives()) {
    const M = n.getWorldMatrix(), P = pr.getAttribute('POSITION'), N = pr.getAttribute('NORMAL'), U = pr.getAttribute('TEXCOORD_0'), p = [], nn = [], u = [];
    for (let i = 0; i < P.getCount(); i++) { const v = turn(mul(M, P.getElement(i, []))), q = turn(mul(M, N.getElement(i, []), 0)), l = Math.hypot(...q) || 1; p.push(v); nn.push(...q.map((a) => a / l)); u.push(...U.getElement(i, [])); if (!it.by || n.getName() === it.by) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], v[k]); hi[k] = Math.max(hi[k], v[k]); } }
    parts.push({ p, n: nn, u, i: Array.from(pr.getIndices().getArray()), m: pr.getMaterial() });
  }
  const sc = it.w / Math.max(hi[0] - lo[0], hi[2] - lo[2]), cx = (lo[0] + hi[0]) / 2, cz = (lo[2] + hi[2]) / 2, mesh = doc.createMesh(it.name), mats = new Map(); let tris = 0;
  for (const g of parts) {
    if (!mats.has(g.m)) {
      const t = g.m.getBaseColorTexture(), e = g.m.getEmissiveTexture(), img = async (x, s) => doc.createTexture(it.name).setMimeType('image/webp').setImage(await sharp(Buffer.from(x.getImage())).resize(s, s, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toBuffer());
      const m = doc.createMaterial(g.m.getName()).setBaseColorTexture(await img(t, it.name === 'mouth' ? 512 : 1024)).setRoughnessFactor(1).setMetallicFactor(0).setDoubleSided(g.m.getDoubleSided()); if (e) m.setEmissiveTexture(await img(e, 512)).setEmissiveFactor([1, 1, 1]); mats.set(g.m, m);
    }
    const acc = (t, a) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf); tris += g.i.length / 3;
    mesh.addPrimitive(doc.createPrimitive().setMaterial(mats.get(g.m)).setIndices(acc('SCALAR', new Uint32Array(g.i))).setAttribute('POSITION', acc('VEC3', new Float32Array(g.p.flatMap((v) => [(v[0] - cx) * sc, (v[1] - it.rim) * sc + it.top, (v[2] - cz) * sc])))).setAttribute('NORMAL', acc('VEC3', new Float32Array(g.n))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(g.u))));
  }
  scene.addChild(doc.createNode(it.name).setMesh(mesh)); console.log(it.name, 'tris', Math.round(tris), 'prims', parts.length, 'scale', sc.toFixed(3));
}
doc.createExtension(ALL_EXTENSIONS.find((e) => e.EXTENSION_NAME === 'EXT_texture_webp')).setRequired(true);
await doc.transform(dedup(), prune()); await io.write(out, doc);

// 乗れる草刈り機・荷車・充電台・ハンマー・爆弾の導火線・大きくなる小屋を public/models/tools.glb にまとめる。
// 動く部品は「まわる所」が原点になるように切り分ける。乗り物は +z が前。
// 使い方と必要なものは build-models.mjs と同じ。node scripts/build-tools.mjs <元の glb のフォルダ> [出力先]
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, weld, simplify } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import path from 'node:path';
const dir = path.resolve(process.argv[2]), out = path.resolve(process.argv[3] ?? 'public/models/tools.glb');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene('tools');
const mul = (m, [x, y, z], w = 1) => [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
const acc = (t, a) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf), same = (v) => v;
const texs = new Map(), img = async (x, s) => { const k = x.getName() + x.getImage().length + '/' + s; if (!texs.has(k)) texs.set(k, doc.createTexture(k).setMimeType('image/webp').setImage(await sharp(Buffer.from(x.getImage())).resize(s, s, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 86 }).toBuffer())); return texs.get(k); };
/** 三角形を「つながったかたまり」ごとに分けて返す。b は lo / hi / c(まんなか) */
async function open(name, cut) {
  const src = await io.read(path.join(dir, name + '.glb')); await src.transform(weld()); if (cut) await src.transform(simplify({ simplifier: MeshoptSimplifier, ratio: cut, error: 0.004 })); const l = [];
  for (const n of src.getRoot().listNodes()) if (n.getMesh()) for (const pr of n.getMesh().listPrimitives()) {
    const M = n.getWorldMatrix(), P = pr.getAttribute('POSITION'), N = pr.getAttribute('NORMAL'), U = pr.getAttribute('TEXCOORD_0'), I = pr.getIndices().getArray(), v = [], nn = [], u = []; for (let i = 0; i < P.getCount(); i++) { v.push(mul(M, P.getElement(i, []))); const q = mul(M, N.getElement(i, []), 0), k = Math.hypot(...q) || 1; nn.push(q.map((a) => a / k)); u.push(U ? U.getElement(i, []) : [0, 0]); }
    const key = new Map(), id = v.map((p) => { const k = p.map((a) => a.toFixed(3)).join(); if (!key.has(k)) key.set(k, key.size); return key.get(k); }), up = [...Array(key.size).keys()], find = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }; for (let i = 0; i < I.length; i += 3) for (const k of [1, 2]) up[find(id[I[i + k]])] = find(id[I[i]]);
    const by = new Map(); for (let i = 0; i < I.length; i += 3) { const r = find(id[I[i]]); if (!by.has(r)) by.set(r, { id: n.getName(), m: pr.getMaterial(), t: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }); const b = by.get(r); for (let k = 0; k < 3; k++) { const q = I[i + k]; b.t.push([v[q], nn[q], u[q], q]); v[q].forEach((a, e) => { b.lo[e] = Math.min(b.lo[e], a); b.hi[e] = Math.max(b.hi[e], a); }); } }
    for (const b of by.values()) { b.c = b.lo.map((a, k) => (a + b.hi[k]) / 2); b.n = b.t.length / 3; l.push(b); }
  }
  return l;
}
const box = (l) => { const lo = [0, 1, 2].map((k) => Math.min(...l.map((b) => b.lo[k]))), hi = [0, 1, 2].map((k) => Math.max(...l.map((b) => b.hi[k]))); return { lo, hi, c: lo.map((v, k) => (v + hi[k]) / 2) }; };
/** 集めたかたまりを1つの節にする。o: 原点 / s: 大きさ / r: 向きの変え方 */
async function node(name, l, o = [0, 0, 0], s = 1, r = same, opt = {}) {
  const mesh = doc.createMesh(name), by = new Map(); let tris = 0; for (const b of l) { if (!by.has(b.m)) by.set(b.m, []); by.get(b.m).push(b); }
  for (const [m, q] of by) {
    const P = [], N = [], U = [], I = [], seen = new Map(); for (const b of q) for (const [v, n, u, k] of b.t) { const key = b.id + k; if (!seen.has(key)) { seen.set(key, seen.size); P.push(...r(v.map((a, e) => (a - o[e]) * s))); N.push(...r(n)); U.push(...u); } I.push(seen.get(key)); }
    const t = m.getBaseColorTexture(), e = m.getEmissiveTexture(), g = doc.createMaterial(m.getName()).setBaseColorFactor(m.getBaseColorFactor()).setRoughnessFactor(1).setMetallicFactor(0).setDoubleSided(m.getDoubleSided()); if (opt.tint) g.setBaseColorFactor([...opt.tint, 1]);
    if (t) g.setBaseColorTexture(await img(t, opt.size ?? 512)); if (e && opt.glow) g.setEmissiveTexture(await img(e, 256)).setEmissiveFactor([1, 1, 1]); tris += I.length / 3;
    mesh.addPrimitive(doc.createPrimitive().setMaterial(g).setIndices(acc('SCALAR', new Uint32Array(I))).setAttribute('POSITION', acc('VEC3', new Float32Array(P))).setAttribute('NORMAL', acc('VEC3', new Float32Array(N))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(U))));
  }
  console.log(name.padEnd(10), 'tris', tris); return doc.createNode(name).setMesh(mesh);
}
const at = (n, p) => n.setTranslation(p), add = (n, up = scene) => { up.addChild(n); return n; }, flip = ([x, y, z]) => [-x, y, -z];

// 乗れる草刈り機。前の回る刃と受け皿は、コンバインから借りる
{
  const l = await open('lawntractor', 0.7), S = 0.8, mower = add(doc.createNode('mower')), wheel = (b) => Math.abs(b.c[0]) > 0.5 && b.hi[1] < 1; add(await node('mowerBody', l.filter((b) => !wheel(b)), [0, 0, 0], S), mower);
  for (const [x, z, n] of [[1, 1, 'FL'], [-1, 1, 'FR'], [1, -1, 'RL'], [-1, -1, 'RR']]) { const w = l.filter((b) => wheel(b) && b.c[0] * x > 0 && b.c[2] * z > 0), { c } = box(w); add(at(await node('wheel' + n, w, c, S), c.map((v) => v * S)), mower); }
  const h = await open('comb1'), reel = h.filter((b) => b.id === 'Object_9'), R = box(reel), k = 1 / (R.hi[0] - R.lo[0]), wide = 1.6; // 幅1mにそろえておき、ゲームの中で広げる
  const head = h.filter((b) => b.id === 'Object_19' && b.lo[2] > 1.55 && b.hi[1] < 2 && b.hi[2] > 3.6); add(await node('mowerReel', reel, R.c, k)); add(await node('mowerHead', head, [R.c[0], 0, R.c[2]], k)); console.log('刃の半径', ((R.hi[1] - R.lo[1]) / 2 * k * wide).toFixed(3), '高さ', (R.c[1] * k * wide).toFixed(3));
}
// 荷車。車輪・引き棒と、傾く荷台に分ける
{
  const l = (await open('wagon', 0.6)).filter((b) => b.hi[1] < 1.3 && b.lo[1] < 0.9), S = 0.78, low = Math.min(...l.map((b) => b.lo[1])), wheel = (b) => Math.abs(b.c[0]) > 0.8 && b.hi[1] - b.lo[1] > 0.6 && b.lo[1] < -0.3, frame = (b) => !wheel(b) && (b.hi[2] - b.lo[2] > 3 || b.lo[2] < -1.15 || (b.hi[1] < 0.1 && b.hi[0] - b.lo[0] > 1.5));
  const spokes = l.filter((b) => !wheel(b) && b.lo[1] < -0.15 && Math.abs(b.c[0]) > 0.75), cart = add(doc.createNode('cart')), wl = l.filter((b) => wheel(b) || spokes.includes(b)), ax = box(wl).c, put = (v) => flip(v.map((a, k) => (a - (k === 1 ? low : ax[k])) * S));
  add(await node('cartFrame', l.filter((b) => !wl.includes(b) && frame(b)), [ax[0], low, ax[2]], S, flip), cart); for (const s of [1, -1]) { const w = wl.filter((b) => b.c[0] * s > 0), { c } = box(w); add(at(await node('cartWheel' + (s > 0 ? 'R' : 'L'), w, c, S, flip), put(c)), cart); }
  const bed = l.filter((b) => !wl.includes(b) && !frame(b)), B = box(bed), hinge = [ax[0], 0.2, B.hi[2]]; add(at(await node('cartBed', bed, hinge, S, flip), put(hinge)), cart); console.log('荷台', B.lo.map((v) => v.toFixed(2)).join(), B.hi.map((v) => v.toFixed(2)).join(), 'ちょうつがい', put(hinge).map((v) => v.toFixed(3)).join(), '引き棒の先', put([0, 0.05, Math.min(...l.map((b) => b.lo[2]))]).map((v) => v.toFixed(3)).join());
}
// 充電台(丸い台)と、そのうしろのソーラーパネル
{
  const l = await open('charger'), pad = l.filter((b) => b.m.getName() === 'base2' && !/cabbbel/.test(b.id)), sun = l.filter((b) => b.m.getName() === 'base1'), core = pad.filter((b) => /main|bas/.test(b.id)), P = box(core), Q = box(sun), k = 1.62 / (P.hi[0] - P.lo[0]);
  add(await node('dockPad', pad, [P.c[0], P.lo[1], P.c[2]], k, same, { size: 512, glow: 1 })); add(await node('dockSun', sun, [Q.c[0], Q.lo[1], Q.c[2]], 1.25 / (Q.hi[0] - Q.lo[0]), same, { size: 1024 })); console.log('台の高さ', ((P.hi[1] - P.lo[1]) * k).toFixed(3));
}
{ const l = await open('mallet'), B = box(l), k = 1.15 / (B.hi[1] - B.lo[1]); add(await node('mallet', l, B.c, k, same, { size: 512 })); }
// 爆弾は、導火線だけを使う(玉のかわりは、にんじん)
{ const l = (await open('bomb')).filter((b) => b.lo[1] > 1), B = box(l); add(await node('fuse', l, [B.hi[0], B.lo[1], B.c[2]], 0.3 / (B.hi[1] - B.lo[1]), same, { size: 256 })); }
// 小屋の大きくなった姿。farm.glb の hut(右の小さな棟)と、同じ大きさ・同じ原点にそろえる
{
  const l = await open('house'), side = new Map(); for (const b of l) { const s = side.get(b.id) ?? { lo: 9, hi: -9 }; s.lo = Math.min(s.lo, b.lo[0]); s.hi = Math.max(s.hi, b.hi[0]); side.set(b.id, s); }
  const kind = (b) => { const s = side.get(b.id), c = (s.lo + s.hi) / 2; return s.lo > 0.48 ? 'R' : c < -0.85 ? 'L' : c > 0.13 ? 'B' : 'M'; }, T = box(l.filter((b) => kind(b) === 'R')), k = 6 / (T.hi[1] - T.lo[1]), o = [T.c[0], T.lo[1], T.c[2]];
  for (const [n, f] of [['hutTower', 'R'], ['hutMain', 'MB'], ['hutTent', 'L']]) add(await node(n, l.filter((b) => f.includes(kind(b))), o, k, same, { size: 1024 })); const M = box(l.filter((b) => kind(b) === 'M')); console.log('母屋', M.lo.map((v, e) => ((v - o[e]) * k).toFixed(2)).join(), M.hi.map((v, e) => ((v - o[e]) * k).toFixed(2)).join());
}
doc.createExtension(ALL_EXTENSIONS.find((e) => e.EXTENSION_NAME === 'EXT_texture_webp')).setRequired(true);
await doc.transform(dedup(), prune()); await io.write(out, doc);

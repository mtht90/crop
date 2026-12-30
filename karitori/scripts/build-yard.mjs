// 井戸・スプリンクラー・コンポスター・ホースの先・選別機を public/models/yard.glb にまとめる。
// 動く部品は「まわる所」が原点になるように切り分ける。
// 使い方と必要なものは build-models.mjs と同じ。node scripts/build-yard.mjs <元の glb のフォルダ> [出力先]
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, weld, simplify } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import path from 'node:path';
const dir = path.resolve(process.argv[2]), out = path.resolve(process.argv[3] ?? 'public/models/yard.glb');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene('yard');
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


if (process.env.LIST) { for (const b of (await open(process.env.LIST)).sort((a, b) => b.n - a.n).slice(0, 60)) console.log(b.id, b.n, b.lo.map((v) => v.toFixed(2)).join(), b.hi.map((v) => v.toFixed(2)).join()); process.exit(); }

// 井戸。屋根・土台と、回る車輪のある軸
{ const l = await open('well', 0.45), B = box(l), k = 0.92; add(await node('well', l, [0, 0, 0], k, same, { size: 768 })); console.log('井戸', B.lo.map((v) => (v * k).toFixed(2)).join(), B.hi.map((v) => (v * k).toFixed(2)).join()); }
// スプリンクラー。脚と、回る腕
{ const l = await open('sprinkler', 0.35), a = l.filter((b) => /Lanceur/.test(b.id)), c = l.filter((b) => !/Lanceur/.test(b.id)), A = box(a), C = box(c), k = 0.62 / (C.hi[0] - C.lo[0]); add(await node('sprBase', c, [0, 0, 0], k, same, { size: 512 })); add(await node('sprArm', a, [0, A.lo[1], 0], k, same, { size: 512 })); console.log('腕', A.lo.map((v) => (v * k).toFixed(3)).join(), A.hi.map((v) => (v * k).toFixed(3)).join(), '脚', C.lo.map((v) => (v * k).toFixed(3)).join(), C.hi.map((v) => (v * k).toFixed(3)).join()); }
// コンポスター。木の枠と、中の土
{ const l = await open('compost'), dirt = l.filter((b) => b.n > 400), box0 = l.filter((b) => b.n <= 400), B = box(box0), k = 0.86 / (B.hi[0] - B.lo[0]), o = [0, 0, 0]; add(await node('binBox', box0, o, k, same, { size: 512 })); add(await node('binSoil', dirt, o, k, same, { size: 512 })); console.log('枠', B.lo.map((v) => (v * k).toFixed(3)).join(), B.hi.map((v) => (v * k).toFixed(3)).join()); }
// ホースの先。左の1本だけを使う(先は -z を向く)
{ const l = (await open('nozzle', 0.3)).filter((b) => b.hi[0] < 0.11), B = box(l), k = 0.42 / (B.hi[0] - B.lo[0]); add(await node('hoseTip', l, B.c, k, ([x, y, z]) => [-z, y, x], { size: 256 })); }
// 巻いたホース
{ const l = await open('coil', 0.35), B = box(l), k = 0.62 / (B.hi[1] - B.lo[1]); add(await node('hoseCoil', l.filter((b) => b.hi[2] > 0), [(B.lo[0] + B.hi[0]) / 2, B.lo[1], 0], k, same, { size: 512 })); }
// じょうろ。口が -z を向くように回す。原点は底のまんなか
// 白い胴のよごれは、ざらつきの絵のほうに入っている。その濃淡を強めて、青みのあるブリキの色として焼きこむ
{ const l = await open('can'), m = l[0].m, q = 512, raw = (t) => sharp(Buffer.from(t.getImage())).resize(q, q).removeAlpha().raw().toBuffer(), c = await raw(m.getBaseColorTexture()), r = await raw(m.getMetallicRoughnessTexture()); let mean = 0; for (let i = 0; i < r.length; i += 3) mean += r[i + 1] / (q * q);
  for (let i = 0; i < c.length; i += 3) { const k = Math.min(1.35, Math.max(0.55, 1 - (r[i + 1] - mean) / 52)), white = c[i] > 215 && c[i + 1] > 215 ? 1 : 0, T = white ? [0.5, 0.6, 0.65] : [0.95, 0.74, 0.6]; for (let e = 0; e < 3; e++) c[i + e] = Math.min(255, c[i + e] * T[e] * k); }
  for (const b of l) b.m.getBaseColorTexture().setImage(await sharp(c, { raw: { width: q, height: q, channels: 3 } }).png().toBuffer()).setMimeType('image/png');
  const a = -0.751, b = 0.66; add(await node('can', l, [0, 0, 0], 1, ([x, y, z]) => [-b * x + a * z, y, -(a * x + b * z)], { size: 512 })); }
// 選別機。胴と、上下する箱。屋上の手すりは外す
{ const l = await open('press'), head = (b) => b.lo[1] > 150 && b.hi[1] < 372 && b.lo[0] > -175 && b.hi[0] < 150 && b.lo[2] > -60 && b.hi[2] < 107, low = (b) => b.hi[1] < 32 && b.lo[0] > -160 && b.hi[0] < 135 && b.lo[2] > -60, rail = (b) => b.lo[1] > 380 && b.hi[0] - b.lo[0] < 390 && b.hi[1] > 526, P = l.filter(head), k = 0.003; add(await node('sortBody', l.filter((b) => !head(b) && !low(b) && !rail(b)), [-12.5, 0, -5], k, same, { size: 1024 })); add(await node('sortHead', P, [-12.5, box(P).lo[1], -5], k, same, { size: 512 })); }
doc.createExtension(ALL_EXTENSIONS.find((e) => e.EXTENSION_NAME === 'EXT_texture_webp')).setRequired(true);
await doc.transform(dedup(), prune()); await io.write(out, doc);

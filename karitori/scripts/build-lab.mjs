// 温室と、研究机・顕微鏡・黒板・品評会のトロフィーを public/models/lab.glb にまとめる。
// 使い方と必要なものは build-models.mjs と同じ。node scripts/build-lab.mjs <元の glb のフォルダ> [出力先]
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, weld, simplify } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import path from 'node:path';
const dir = path.resolve(process.argv[2]), out = path.resolve(process.argv[3] ?? 'public/models/lab.glb');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene('lab');
const mul = (m, [x, y, z], w = 1) => [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
const acc = (t, a) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf);
const texs = new Map(), img = async (f, x, s) => { const k = f + x.getName() + x.getImage().length + '/' + s; if (!texs.has(k)) texs.set(k, doc.createTexture(k).setMimeType('image/webp').setImage(await sharp(Buffer.from(x.getImage())).resize(s, s, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toBuffer())); return texs.get(k); };
/** 部品ごとに、世界の座標の点と、外側の箱を返す */
async function open(f, cut, error = 0.004) {
  const src = await io.read(path.join(dir, f + '.glb')); await src.transform(weld()); if (cut) await src.transform(simplify({ simplifier: MeshoptSimplifier, ratio: cut, error })); const l = [];
  for (const n of src.getRoot().listNodes()) if (n.getMesh()) for (const pr of n.getMesh().listPrimitives()) {
    const M = n.getWorldMatrix(), P = pr.getAttribute('POSITION'), N = pr.getAttribute('NORMAL'), U = pr.getAttribute('TEXCOORD_0'), C = pr.getAttribute('COLOR_0'), I = pr.getIndices()?.getArray() ?? Uint32Array.from({ length: P.getCount() }, (_, i) => i), v = [], nn = [], u = [], c = [], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < P.getCount(); i++) { v.push(mul(M, P.getElement(i, []))); v[i].forEach((a, e) => { lo[e] = Math.min(lo[e], a); hi[e] = Math.max(hi[e], a); }); const q = mul(M, N.getElement(i, []), 0), k = Math.hypot(...q) || 1; nn.push(q.map((a) => a / k)); u.push(U ? U.getElement(i, []) : [0, 0]); if (C) c.push(C.getElement(i, []).slice(0, 3)); }
    l.push({ f, id: n.getName().replace(/\s/g, '_').replace(/[[\].:/]/g, ''), m: pr.getMaterial(), v, n: nn, u, c, I: [...I], lo, hi, mid: lo.map((a, e) => (a + hi[e]) / 2), s: lo.map((a, e) => hi[e] - a), flip: det(M) < 0 });
  }
  return l;
}
const det = (m) => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
/** 集めた部品を1つの節にする。h: 高さをそろえる / 底のまんなかが原点。なければ、大きさ k と原点 o のまま */
async function node(name, l, { h, k = 1, o = [0, 0, 0], size = 512 }) {
  if (h) { const lo = [0, 1, 2].map((e) => Math.min(...l.map((b) => b.lo[e]))), hi = [0, 1, 2].map((e) => Math.max(...l.map((b) => b.hi[e]))); k = h / (hi[1] - lo[1]); o = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]; }
  const mesh = doc.createMesh(name), by = new Map(); let tris = 0; for (const b of l) by.set(b.m, [...(by.get(b.m) ?? []), b]);
  for (const [m, q] of by) {
    const P = [], N = [], U = [], I = []; for (const b of q) { const s = P.length / 3; b.v.forEach((v, i) => { P.push(...v.map((a, e) => (a - o[e]) * k)); N.push(...b.n[i]); U.push(...b.u[i]); }); for (let i = 0; i < b.I.length; i += 3) I.push(b.I[i] + s, b.I[i + (b.flip ? 2 : 1)] + s, b.I[i + (b.flip ? 1 : 2)] + s); }
    const t = m.getBaseColorTexture(), g = doc.createMaterial(m.getName()).setBaseColorFactor(m.getBaseColorFactor()).setRoughnessFactor(1).setMetallicFactor(0).setDoubleSided(m.getDoubleSided()).setAlphaMode(m.getAlphaMode());
    if (t) g.setBaseColorTexture(await img(l[0].f, t, size)); tris += I.length / 3;
    mesh.addPrimitive(doc.createPrimitive().setMaterial(g).setIndices(acc('SCALAR', P.length / 3 < 65536 ? new Uint16Array(I) : new Uint32Array(I))).setAttribute('POSITION', acc('VEC3', new Float32Array(P))).setAttribute('NORMAL', acc('VEC3', new Float32Array(N))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(U))));
  }
  console.log(name.padEnd(8), 'k', k.toFixed(4), 'o', o.map((v) => v.toFixed(3)).join(), '部品', l.length, '材質', by.size, '三角', tris); scene.addChild(doc.createNode(name).setMesh(mesh))
}

if (process.env.LIST) { for (const b of await open(process.env.LIST)) console.log(b.id, b.m.getName(), b.I.length / 3, b.lo.map((v) => v.toFixed(2)).join(), b.hi.map((v) => v.toFixed(2)).join()); process.exit(); }

// 温室。島・木・ふち取り・池・まんなかの荷物は外して、骨組みと棚、鉢だけを使う。
// 元の絵は片側がこわれているので、無事な側を鏡うつしにして、骨組みに合わせてビニールを張る
{
  const all = (await open('ghD')).filter((b) => !/Line_art/.test(b.id)), is = (r) => all.filter((b) => r.test(b.id)), S = 0.66, wood = is(/^Cube00[134567]_|^Cube028_|^Cube008_/), whole = is(/^Cube037_/)[0];
  const back = { ...whole, v: whole.v.map(([x, y, z]) => [x, y, -z]), n: whole.n.map(([x, y, z]) => [x, y, -z]), flip: !whole.flip };
  // 棚の下と、入り口のわきの草だけ残す
  const green = is(/^Plane(07[4-9]|08[0-59]|09[0-8]|11[5-9]|120)_/), hang = is(/^Circle(019|020|009|015)_/);
  // 入り口の、目の高さをふさいでいる横木を外す
  for (const b of all) { const at = (i) => { const [x, y, z] = b.v[i].map((a) => a * S); return x > 2.9 && y > 1.2 && y < 2.05 && z > 0.45 && z < 1.55; }, I = []; for (let i = 0; i < b.I.length; i += 3) { const t = b.I.slice(i, i + 3); if (!t.every(at)) I.push(...t); } if (I.length < b.I.length) { console.log('横木', b.id, (b.I.length - I.length) / 3); b.I = I; } }
  await node('house', [...wood, whole, back, ...green, ...hang, ...is(/^Cube0(15|17|25)_/)], { k: S, size: 1024 });
  await node('bulbs', is(/^Circle05[1-4]_/), { k: S, size: 256 }); const stone = is(/^Circle_/); await node('bedStone', stone, { k: S * 0.74, o: [0, 0, stone[0].mid[2]], size: 512 });
  { const l = is(/^Circle02[12]_/), c = l[0].mid; await node('pot', l, { k: S * 1.25, o: [c[0], Math.min(...l.map((b) => b.lo[1])), c[2]], size: 256 }); }
  // ビニール。骨組みのあいだに張った面 [x, y, z] をならべる。細かく割って、外へ少しふくらませ、しわを寄せる。模様の座標はメートル
  const P = [], N = [], T = [], I = [], G = 18, sub = (a, b) => a.map((v, e) => v - b[e]), cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], len = (v) => Math.hypot(...v), unit = (v) => v.map((q) => q / (len(v) || 1));
  const pane = (...q) => {
    const [a, b, c, d = c] = q, s = P.length / 3, mid = q.reduce((m, p) => m.map((v, e) => v + p[e] / q.length), [0, 0, 0]); let n = unit(cross(sub(b, a), sub(c, a))); if (n[0] * mid[0] + n[1] * (mid[1] - 1.2) + n[2] * mid[2] < 0) n = n.map((v) => -v);
    const ex = unit(sub(b, a)), ey = unit(cross(n, ex)), at = (u, v) => { const p = a.map((_, e) => (a[e] * (1 - u) + b[e] * u) * (1 - v) + (d[e] * (1 - u) + c[e] * u) * v), edge = (t) => Math.min(1, Math.max(0, 7 * (Math.min(t, 1 - t) - 0.07))), k = edge(u) * edge(v), q = p[0] + p[2] * 1.3, h = k * (2 - k) * k * (0.03 + 0.013 * Math.sin(q * 2.9 + p[1] * 1.1 + 1.7 * Math.sin(p[1] * 2.1 + p[2])) + 0.0085 * Math.sin(p[1] * 6.3 - q * 3.1 + 2.2 * Math.sin(q * 1.3))); return p.map((v, e) => v + n[e] * h); };
    for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) { const u = i / G, v = j / G, p = at(u, v), e = 0.02, U = Math.min(1 - e, Math.max(e, u)), V = Math.min(1 - e, Math.max(e, v)), m = unit(cross(sub(at(U + e, V), at(U - e, V)), sub(at(U, V + e), at(U, V - e)))), f = m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < 0 ? -1 : 1; P.push(...p); N.push(...m.map((v) => v * f)); const r = sub(p, a), dot = (x) => r[0] * x[0] + r[1] * x[1] + r[2] * x[2]; T.push(dot(ex) + mid[0], dot(ey) + mid[2]); if (i < G && j < G) { const k = s + j * (G + 1) + i; I.push(k, k + 1, k + G + 2, k, k + G + 2, k + G + 1); } }
  };
  for (const x of [-1, 1]) for (const [a, b] of [[-1.95, -0.06], [0.06, 1.95]]) { if (x < 0 || a < 0) pane([3.13 * x, 0.42, a], [3.13 * x, 0.42, b], [3.13 * x, 2.35, b], [3.13 * x, 2.35, a]); pane([3.07 * x, 2.4, a], [3.07 * x, 2.4, b], [0.25 * x, 3.79, b], [0.25 * x, 3.79, a]); }
  const low = [[2.96, 2.38], [2.94, 3.87], [1.34, 5.45], [-1.34, 5.45], [-2.94, 3.87], [-2.96, 2.38]], mid = [[1.82, 2.38], [1.8, 3.42], [0.76, 4.2], [-0.76, 4.2], [-1.8, 3.42], [-1.82, 2.38]];
  for (const z of [-1, 1]) for (let i = 0; i < 5; i++) { const [a, b, c, d] = [low[i], low[i + 1], mid[i + 1], mid[i]], at = ([x, w], y) => [x, y, w * z]; pane(at(a, 0.47), at(b, 0.47), at(b, 2.36), at(a, 2.36)); pane(at(a, 2.38), at(b, 2.38), at(c, 2.8), at(d, 2.8)); pane(at([d[0] * 0.95, d[1]], 3.02), at([c[0] * 0.95, c[1]], 3.02), [0, 3.74, 2.42 * z]); }
  const m = doc.createMaterial('Vinyl').setBaseColorFactor([0.95, 0.97, 0.96, 0.5]).setAlphaMode('BLEND').setDoubleSided(true).setMetallicFactor(0).setRoughnessFactor(1);
  scene.addChild(doc.createNode('glass').setMesh(doc.createMesh('glass').addPrimitive(doc.createPrimitive().setMaterial(m).setIndices(acc('SCALAR', new Uint16Array(I))).setAttribute('POSITION', acc('VEC3', new Float32Array(P))).setAttribute('NORMAL', acc('VEC3', new Float32Array(N))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(T))))));
}
await node('desk', await open('bench', 0.6), { h: 1.34, size: 768 });
await node('scope', await open('scopeB', 0.5, 0.01), { h: 0.56, size: 512 });
await node('dlamp', await open('lamp', 0.35), { h: 0.42, size: 256 });
await node('tubes', await open('rack', 0.25, 0.02), { h: 0.24, size: 256 });
await node('dish', await open('petri', 0.6), { h: 0.045, size: 256 });
await node('board', await open('board', 0.6), { h: 1.95, size: 512 });
await node('cup', await open('trophy', 0.1, 0.02), { h: 0.62, size: 512 });
doc.createExtension(ALL_EXTENSIONS.find((e) => e.EXTENSION_NAME === 'EXT_texture_webp')).setRequired(true);
await doc.transform(dedup(), prune({ keepAttributes: true })); await io.write(out, doc);

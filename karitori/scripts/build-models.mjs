// Sketchfab から落とした glb(CC BY)から、使う部分だけを抜き出して public/models/farm.glb にまとめる。
// 使い方: node scripts/build-models.mjs <元の glb を置いたフォルダ>
//   元の glb の名前と配布元は src/credits.ts の models を参照(ファイル名は key.glb)。
// 必要なもの(ゲーム本体には不要なので package.json には入れていない):
//   npm i --no-save @gltf-transform/core@4 @gltf-transform/functions@4 @gltf-transform/extensions@4 sharp
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, weld, quantize } from '@gltf-transform/functions';
import sharp from 'sharp';
import path from 'node:path';

const dir = path.resolve(process.argv[2]);
const out = path.resolve(process.argv[3] ?? 'public/models/farm.glb');

// name: 出力する名前 / from: 元の glb / pick: 使うメッシュ(名前の先頭一致) / skip: 除くメッシュ / nth: 何番目のメッシュか
// h: 高さをこの値にそろえる / w: 最大の横幅をそろえる / center: 原点を中心にする(指定がなければ底の中央)
const ITEMS = [
  // 実(葉は src/render/crops.ts で、同じ絵から葉を切り出して茂らせる)
  ...[['carrot', 'Carrot_low', 0.42], ['onion', 'Onion_low', 0.24], ['potato', 'Potato_low', 0.17], ['tomato', 'Tomato_low', 0.17],
    ['corn', 'Corn_low', 0.4], ['pumpkin', 'Pumpkin_low', 0.42]].map(([n, p, h]) => ({ name: n, from: 'plants', pick: [p], h, center: 1 })),
  { name: 'stick', from: 'plants', pick: ['Stick_low'], h: 1 },
  { name: 'bush', from: 'bush1', pick: [''], w: 2 },
  { name: 'trunk1', from: 'htree', pick: ['oak_dead_1_'], h: 5.6 }, { name: 'trunk2', from: 'htree', pick: ['oak_dead_3_'], h: 5.6 },
  { name: 'fence', from: 'fence', pick: [''], w: 2 }, { name: 'crates', from: 'crate', pick: [''], h: 1.7 },
  { name: 'sign', from: 'sign', pick: [''], h: 1.7 }, { name: 'fork', from: 'fork', pick: [''], len: 1.5, center: 1 },
  { name: 'stall', from: 'stall', skip: ['fish', 'hangingfish', 'woodfish', 'string', 'plane_low', 'pPlane', 'woodsupport'], pick: [''], h: 2.9 },
  { name: 'box', from: 'propfarm', pick: ['SM_StylizedFarm_Bin'], w: 1 }, { name: 'handcart', from: 'propfarm', pick: ['SM_StylizedFarm_HandCart'], w: 3 },
  { name: 'barrel', from: 'propfarm', pick: ['SM_StylizedFarm_WoodenBarrel'], h: 1 },
  // 建物は、右側の小さな棟だけを使う
  { name: 'hut', from: 'house', pick: [''], minx: 0.48, h: 6 },
  // 小屋の中と、外の街灯
  { name: 'room', from: 'interior1', skip: ['Object_18', 'Object_8'], pick: [''], scale: 1, keep: 1 }, { name: 'fire', from: 'interior1', pick: ['Object_18'], scale: 1, keep: 1 },
  { name: 'lantern', from: 'lantern', pick: [''], h: 2.7 }, { name: 'blower', from: 'blower', pick: [''], len: 0.8, center: 1 },
  // 穴・箱詰めの機械・コンベア(1つの機械を切り分けて使う)
  { name: 'pit', from: 'packer', pick: ['Cube007'], w: 2.5 }, { name: 'packer', from: 'packer', skip: ['Cube003', 'Cube004', 'Cube005', 'Cube013', 'Cube014', 'Cube015', 'Cylinder001_', 'Cylinder002_', 'Cylinder003_'], pick: [''], h: 2.9 },
  { name: 'belt', from: 'packer', pick: ['Cube003', 'Cube004'], w: 2.5 }, { name: 'leg', from: 'packer', pick: ['Cube005'], h: 0.5 },
  { name: 'haycube', from: 'hay', pick: ['Cube_Straw01'], w: 1.5 },
  { name: 'coin', from: 'rewards', pick: ['SM_Rewards_CoinStar'], w: 0.3, center: 1 },
  { name: 'flowers', from: 'flowers', pick: ['Yellow_Flower_Patch'], h: 0.42 }, { name: 'dandelion', from: 'flowers', pick: ['Dandelion_Patch'], h: 0.4 },
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ name: 'rock' + i, from: 'rocks', nth: i, h: 1 })),
];
const TEX = { plants: 1024, bush1: 1024, htree: 1024, stall: 1024, fence: 1024, fork: 1024, crate: 1024, sign: 512, rocks: 1024, interior1: 768, lantern: 512, house: 1024, blower: 512, packer: 1024 };
// 送風機の絵は、実在の会社のロゴや注意書きが読めなくなるまでならし、黄色を朱色に寄せる
const EDIT = { blower: (s) => s.median(23).modulate({ hue: -34, saturation: 1.05 }) };

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = new Document();
const buf = doc.createBuffer();
const scene = doc.createScene('farm');
const srcs = new Map();
const texCache = new Map(), matCache = new Map();

const mul = (m, [x, y, z], w = 1) => [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
const mm = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((a) => a / l); };

const clean = (s) => s.replace(/\s/g, '_').replace(/[.:/[\]]/g, ''); // three.js の読み込み後の名前と同じ形
async function load(k) {
  if (!srcs.has(k)) srcs.set(k, await io.read(path.join(dir, k + '.glb')));
  return srcs.get(k);
}
async function material(from, m) {
  const key = from + '/' + m.getName();
  if (matCache.has(key)) return matCache.get(key);
  const n = doc.createMaterial(key).setBaseColorFactor(m.getBaseColorFactor()).setRoughnessFactor(1).setMetallicFactor(0)
    .setDoubleSided(m.getDoubleSided() || ['plants', 'bush1', 'htree', 'flowers'].includes(from));
  const t = m.getBaseColorTexture() ?? m.getEmissiveTexture();
  if (m.getAlphaMode() !== 'OPAQUE') n.setAlphaMode('MASK').setAlphaCutoff(0.45);
  if (t) {
    if (!texCache.has(t)) {
      const size = TEX[from] ?? 512;
      const im = sharp(Buffer.from(t.getImage())), img = await (EDIT[from]?.(im) ?? im).resize(size, size, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 86, alphaQuality: 90 }).toBuffer();
      texCache.set(t, doc.createTexture(from).setImage(img).setMimeType('image/webp'));
    }
    n.setBaseColorTexture(texCache.get(t));
  }
  const e = m.getEmissiveTexture();
  if (e && ['lantern', 'interior1'].includes(from)) n.setEmissiveFactor([1, 1, 1]).setEmissiveTexture(doc.createTexture(from + 'E').setImage(await sharp(Buffer.from(e.getImage())).resize(256).webp({ quality: 85 }).toBuffer()).setMimeType('image/webp'));
  matCache.set(key, n);
  return n;
}

for (const it of ITEMS) {
  const src = await load(it.from);
  let nodes = src.getRoot().listNodes().filter((n) => n.getMesh());
  if (it.nth !== undefined) nodes = [nodes[it.nth]];
  const nm = (n) => [clean(n.getName()), clean(n.getMesh().getName())];
  if (it.skip) nodes = nodes.filter((n) => !it.skip.some((p) => nm(n).some((v) => v.startsWith(p))));
  if (it.pick) nodes = nodes.filter((n) => it.pick.some((p) => clean(n.getName()).startsWith(p) || clean(n.getMesh().getName()).startsWith(p)));
  if (it.minx !== undefined) nodes = nodes.filter((n) => { const M = n.getWorldMatrix(), P = n.getMesh().listPrimitives()[0].getAttribute('POSITION'); let lo = 1e9; for (let i = 0; i < P.getCount(); i++) lo = Math.min(lo, mul(M, P.getElement(i, []))[0]); return lo > it.minx; });
  const parts = new Map();
  for (const n of nodes) {
    const wm = n.getWorldMatrix(), skin = n.getSkin();
    const jm = skin && skin.listJoints().map((j, i) => mm(j.getWorldMatrix(), skin.getInverseBindMatrices().getElement(i, [])));
    for (const pr of n.getMesh().listPrimitives()) {
      const m = pr.getMaterial();
      if (it.mats && !it.mats.includes(m.getName())) continue;
      const g = parts.get(m) ?? { p: [], n: [], u: [], i: [] };
      parts.set(m, g);
      const A = (s) => pr.getAttribute(s), pos = A('POSITION'), nor = A('NORMAL'), uv = A('TEXCOORD_0'), base = g.p.length / 3;
      const J = A('JOINTS_0'), W = A('WEIGHTS_0');
      for (let i = 0; i < pos.getCount(); i++) {
        let M = wm;
        if (skin) { const j = J.getElement(i, []), w = W.getElement(i, []); M = new Array(16).fill(0); for (let k = 0; k < 4; k++) for (let q = 0; q < 16; q++) M[q] += jm[j[k]][q] * w[k]; }
        g.p.push(...mul(M, pos.getElement(i, [])));
        g.n.push(...norm(nor ? mul(M, nor.getElement(i, []), 0) : [0, 1, 0]));
        g.u.push(...(uv ? uv.getElement(i, []) : [0, 0]));
      }
      const ix = pr.getIndices();
      const c = ix ? ix.getCount() : pos.getCount();
      for (let i = 0; i < c; i++) g.i.push(base + (ix ? ix.getScalar(i) : i));
    }
  }
  if (!parts.size) { console.error('見つかりません', it.name); continue; }
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const g of parts.values()) for (const v of g.i) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], g.p[v * 3 + k]); hi[k] = Math.max(hi[k], g.p[v * 3 + k]); }
  const s = hi.map((v, k) => v - lo[k]);
  const sc = it.scale ?? (it.len ? it.len / Math.max(...s) : null) ?? (it.h ? it.h / s[1] : it.w / Math.max(s[0], s[2]));
  const o = it.keep ? [0, 0, 0] : [(lo[0] + hi[0]) / 2, it.center ? (lo[1] + hi[1]) / 2 : lo[1], (lo[2] + hi[2]) / 2];
  const mesh = doc.createMesh(it.name);
  let tris = 0;
  for (const [m, g] of parts) {
    // 使われている頂点だけを残す
    const map = new Map(), p = [], n = [], u = [], ix = [];
    for (const v of g.i) {
      if (!map.has(v)) { map.set(v, map.size); for (let k = 0; k < 3; k++) { p.push((g.p[v * 3 + k] - o[k]) * sc); n.push(g.n[v * 3 + k]); } u.push(g.u[v * 2], g.u[v * 2 + 1]); }
      ix.push(map.get(v));
    }
    tris += ix.length / 3;
    const acc = (t, a) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf);
    mesh.addPrimitive(doc.createPrimitive().setMaterial(await material(it.from, m)).setIndices(acc('SCALAR', new Uint32Array(ix)))
      .setAttribute('POSITION', acc('VEC3', new Float32Array(p))).setAttribute('NORMAL', acc('VEC3', new Float32Array(n))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(u))));
  }
  scene.addChild(doc.createNode(it.name).setMesh(mesh));
  console.log(it.name.padEnd(12), 'tris', String(tris).padStart(5), 'size', s.map((v) => (v * sc).toFixed(2)).join(' '), 'prims', parts.size);
}
doc.createExtension(ALL_EXTENSIONS.find((e) => e.EXTENSION_NAME === 'EXT_texture_webp')).setRequired(true);
await doc.transform(weld(), dedup(), prune());
await io.write(out, doc);

// 地面・草・空の絵。色は描画のときに明るい緑や茶へ置きかえるので、ここでは濃淡だけ残す
const tdir = path.resolve('public/tex');
const pull = async (from, mat) => Buffer.from((await load(from)).getRoot().listMaterials().find((m) => m.getName() === mat).getBaseColorTexture().getImage());
await sharp(await pull('htree', 'grass')).resize(512).greyscale().normalise().webp({ quality: 80 }).toFile(tdir + '/grass.webp');
await sharp(await pull('ground', 'Material.013')).resize(1024).greyscale().normalise().webp({ quality: 82 }).toFile(tdir + '/soil.webp');
await sharp(await pull('grass', 'Grass_M')).webp({ quality: 88, alphaQuality: 90 }).toFile(tdir + '/tufts.webp');
// じゃがいもの葉のすぐ横に来ている、麦の穂の先を消す
const hole = await sharp({ create: { width: 47, height: 104, channels: 4, background: '#000' } }).png().toBuffer();
await sharp(await sharp(await pull('plants', 'Plants')).ensureAlpha().composite([{ input: hole, left: 494, top: 520, blend: 'dest-out' }]).png().toBuffer()).webp({ quality: 90, alphaQuality: 95 }).toFile(tdir + '/plants.webp');
await sharp(path.join(dir, 'sky6k.jpg')).resize(4096).webp({ quality: 84 }).toFile(tdir + '/sky.webp');
// 夜空の星。天の川の下半分だけを使う
await sharp(Buffer.from((await load('milky')).getRoot().listTextures()[0].getImage())).extract({ left: 0, top: 545, width: 1024, height: 440 }).resize(1536, 660).webp({ quality: 80 }).toFile(tdir + '/stars.webp');

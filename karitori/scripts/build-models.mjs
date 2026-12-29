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

// name: 出力する名前 / from: 元の glb / pick: 使うメッシュ(名前の先頭一致)か関数
// h: 高さをこの値にそろえる / w: 最大の横幅をそろえる / center: 原点を中心にする(指定がなければ底の中央)
const P = (name, pick, o = {}) => ({ name, from: 'plants', pick: [pick], ...o });
const F = (name, mats, o) => ({ name, from: 'farm1', mats, ...o });
const ITEMS = [
  P('wheat', 'Wheat_single', { h: 1.25 }), P('carrot', 'Carrot_single', { h: 1.0 }), P('corn', 'Corn_single', { h: 1.7 }),
  P('onion', 'Onion_single', { h: 0.95 }), P('tomato', 'Tomato_single', { h: 1.15 }), P('potato', 'Potato_single', { h: 0.85 }),
  P('pumpkin', 'Pumpkin_single', { h: 0.8 }),
  ...[['wheat', 'Wheat_spike', 0.7], ['carrot', 'Carrot_low', 0.55], ['corn', 'Corn_low', 0.55], ['onion', 'Onion_low', 0.34],
    ['tomato', 'Tomato_low', 0.3], ['potato', 'Potato_low', 0.3], ['pumpkin', 'Pumpkin_low', 0.45]].map(([n, p, h]) => P('p_' + n, p, { h, center: 1 })),
  ...[['wheat', 'Wheat_leaf'], ['carrot', 'Carrot_leaf'], ['corn', 'Corn_leaf_small'], ['tomato', 'Tomato_leaf'], ['pumpkin', 'Pumpkin_leaf']]
    .map(([n, p]) => P('l_' + n, p, { h: 0.5, center: 1 })),
  P('bed', 'Bed_low', { w: 8 }),
  { name: 'grass', from: 'grass', pick: ['SM_Grass_07'], w: 1.15 }, { name: 'grassGold', from: 'grass', pick: ['SM_Grass_09'], w: 1.3 },
  { name: 'tuft1', from: 'grass', pick: ['SM_Grass_08'], w: 1.4 }, { name: 'tuft2', from: 'grass', pick: ['SM_Grass_02'], w: 1.0 },
  { name: 'sprout', from: 'tomato', pick: ['SM_Tomato_Lv1'], w: 0.5 },
  { name: 'watermelon', from: 'fruits', pick: ['SM_Fruits_Watermelon_1'], w: 0.85 }, { name: 'pineapple', from: 'fruits', pick: ['SM_Fruits_Pineapple_1'], h: 0.95 },
  { name: 'coin', from: 'rewards', pick: ['SM_Rewards_CoinStar'], w: 0.5, center: 1 }, { name: 'chest', from: 'rewards', pick: ['SM_Rewards_ChestGold'], w: 1.8 },
  { name: 'haystack', from: 'hay', pick: ['HayCock'], h: 1 }, { name: 'hayroll', from: 'hay', pick: ['HayRoll_Straw01'], w: 1.4 },
  { name: 'haycube', from: 'hay', pick: ['Cube_Straw01'], w: 1.4 },
  { name: 'stump', from: 'logs', pick: ['SM_WoodLogs_v9'], w: 1 }, { name: 'logs', from: 'logs', pick: ['SM_WoodLogs_v10'], w: 1.6 },
  { name: 'sickle', from: 'propfarm', pick: ['SM_StylizedFarm_Sickle'], w: 1, center: 1 }, { name: 'handcart', from: 'propfarm', pick: ['SM_StylizedFarm_HandCart'], w: 3 },
  { name: 'barrel', from: 'propfarm', pick: ['SM_StylizedFarm_WoodenBarrel'], h: 1 }, { name: 'crate', from: 'propfarm', pick: ['SM_StylizedFarm_Bin'], w: 1.2 },
  { name: 'can', from: 'propfarm', pick: ['SM_StylizedFarm_WateringCan'], w: 0.9 },
  { name: 'saw', from: 'saw', pick: ['Circular_saw_blade'], w: 1, center: 1 },
  { name: 'cat', from: 'catdog', pick: ['Object_6'], h: 1 }, { name: 'dog', from: 'catdog', pick: ['Object_8'], h: 1 },
  F('tractor', ['Tractor', 'Tractor2', 'Tractor3', 'Tractor4'], { h: 1.9 }),
  F('barn', ['Barn', 'Barn2', 'Barn3', 'Silo3', 'Silo5'], { h: 6 }), F('clouds', ['Clouds'], { w: 30, center: 1 }),
  { name: 'mill', from: 'windfarm', pick: ['Circle_', 'Cube001_', 'Plane001_', 'Cube002_', 'Plane002_', 'Cylinder_', 'Cube004_', 'Cube003_', 'Cube005_', 'Circle001_', 'Cube027_', 'Cone_', 'Cube030_', 'Cube031_', 'Cube008_'], scale: 3.4, anchor: 'mill' },
  { name: 'sails', from: 'windfarm', pick: ['Plane005_'], scale: 3.4, center: 1 },
  { name: 'tornado', from: 'tornado', pick: [''], h: 3.2 },
  ...[1, 2, 3, 4].map((i) => ({ name: 'tree' + i, from: 'trees', nth: [1, 4, 5, 0][i - 1], h: [5, 4.2, 4.6, 3.4][i - 1] })),
  ...[1, 2, 3].map((i) => ({ name: 'rock' + i, from: 'rocks', nth: [0, 3, 6][i - 1], w: [2, 1.3, 1.1][i - 1] })),
];
const TEX = { plants: 1024, windfarm: 512, farm1: 256 };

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
  const n = doc.createMaterial(key).setBaseColorFactor(m.getBaseColorFactor()).setRoughnessFactor(1).setMetallicFactor(from === 'saw' ? 1 : 0)
    .setDoubleSided(m.getDoubleSided() || ['plants', 'grass', 'trees', 'tomato'].includes(from));
  if (from === 'saw') n.setRoughnessFactor(0.35);
  const t = m.getBaseColorTexture();
  if (m.getAlphaMode() !== 'OPAQUE') n.setAlphaMode('MASK').setAlphaCutoff(0.45);
  if (t) {
    if (!texCache.has(t)) {
      const size = TEX[from] ?? 512;
      const img = await sharp(Buffer.from(t.getImage())).resize(size, size, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 86, alphaQuality: 90 }).toBuffer();
      texCache.set(t, doc.createTexture(from).setImage(img).setMimeType('image/webp'));
    }
    n.setBaseColorTexture(texCache.get(t));
  }
  matCache.set(key, n);
  return n;
}

for (const it of ITEMS) {
  const src = await load(it.from);
  let nodes = src.getRoot().listNodes().filter((n) => n.getMesh());
  if (it.nth !== undefined) nodes = [nodes[it.nth]];
  if (it.pick) nodes = nodes.filter((n) => it.pick.some((p) => clean(n.getName()).startsWith(p) || clean(n.getMesh().getName()).startsWith(p)));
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
  const sc = it.scale ?? (it.h ? it.h / s[1] : it.w / Math.max(s[0], s[2], it.center && it.name === 'saw' ? s[1] : 0));
  const o = [(lo[0] + hi[0]) / 2, it.center ? (lo[1] + hi[1]) / 2 : lo[1], (lo[2] + hi[2]) / 2];
  if (it.from === 'windfarm') console.log(it.name, 'origin(×3.4)', o.map((v) => (v * 3.4).toFixed(3)).join(' '));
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

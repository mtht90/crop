// 村の家を Medieval Village MegaKit (CC0, Quaternius) の部品から組み立てて 1 つの GLB にする
// 使い方: node scripts/build-village.mjs <MegaKit の glTF フォルダ> public/assets/props/village.glb
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, mergeDocuments, unpartition, textureCompress, weld } from '@gltf-transform/functions';
import sharp from 'sharp';

const [SRC, OUT] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = new Document();
doc.createBuffer();
const scene = doc.createScene('village');

// 部品は 1 回だけ読み込み、メッシュを使い回す
const lib = new Map();
async function piece(name) {
  if (lib.has(name)) return lib.get(name);
  const src = await io.read(`${SRC}/${name}.gltf`);
  const map = mergeDocuments(doc, src);
  const roots = src.getRoot().listScenes()[0].listChildren().map((n) => map.get(n));
  lib.set(name, roots);
  return roots;
}
const copy = (n) => {
  const c = doc.createNode(n.getName()).setTranslation(n.getTranslation()).setRotation(n.getRotation()).setScale(n.getScale());
  if (n.getMesh()) c.setMesh(n.getMesh());
  for (const k of n.listChildren()) c.addChild(copy(k));
  return c;
};
const Q = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
async function put(parent, name, x, y, z, ry = 0) {
  const holder = doc.createNode(name).setTranslation([x, y, z]).setRotation(Q(ry));
  for (const r of await piece(name)) holder.addChild(copy(r));
  parent.addChild(holder);
}

const H = 3; // 1 階分の高さ
/**
 * 正面(+z)が道を向く家。x は [-W/2, W/2]、奥行きは z = 0 から -D まで
 * floors[i] は正面の壁を左から並べたもの: 'w' 壁 / 'win' 窓 / 'door' 扉 / 'grid' 木組み
 */
async function house(name, { W, D, floors, brick, roof, front }) {
  const root = doc.createNode(name);
  scene.addChild(root);
  const n = W / 2;
  for (let f = 0; f < floors.length; f++) {
    const y = f * H;
    const mat = f === 0 && brick ? 'UnevenBrick' : 'Plaster';
    const wall = (k) => {
      if (k === 'win') return mat === 'Plaster' ? 'Wall_Plaster_Window_Wide_Round' : 'Wall_UnevenBrick_Window_Wide_Round';
      if (k === 'door') return mat === 'Plaster' ? 'Wall_Plaster_Door_Round' : 'Wall_UnevenBrick_Door_Round';
      if (k === 'grid') return 'Wall_Plaster_WoodGrid';
      return mat === 'Plaster' ? 'Wall_Plaster_Straight' : 'Wall_UnevenBrick_Straight';
    };
    for (let i = 0; i < n; i++) {
      const k = floors[f][i];
      const x = -W / 2 + 1 + i * 2;
      await put(root, wall(k), x, y, 0);
      if (k === 'win') {
        await put(root, 'Window_Wide_Round1', x, y, 0);
        await put(root, f % 2 ? 'WindowShutters_Wide_Round_Open' : 'WindowShutters_Wide_Round_Closed', x, y, 0);
      }
      if (k === 'door') await put(root, 'Door_1_Round', x - 0.53, y, 0);
      // 裏の壁(道から少し見える)
      await put(root, wall(i % 2 ? 'w' : 'win'), x, y, -D, Math.PI);
    }
    // 横の壁: 左は -x、右は +x を向く
    for (let j = 0; j < D / 2; j++) {
      const z = -1 - j * 2;
      const k = j === 1 ? 'win' : f > 0 && j === 0 ? 'grid' : 'w';
      await put(root, wall(k), -W / 2, y, z, -Math.PI / 2);
      await put(root, wall(k), W / 2, y, z, Math.PI / 2);
      if (k === 'win') {
        await put(root, 'Window_Wide_Round1', -W / 2, y, z, -Math.PI / 2);
        await put(root, 'Window_Wide_Round1', W / 2, y, z, Math.PI / 2);
      }
    }
    for (const [cx, cz] of [[-W / 2, 0], [W / 2, 0], [-W / 2, -D], [W / 2, -D]]) await put(root, 'Corner_Exterior_Wood', cx, y, cz);
    if (f > 0) for (let i = 0; i < n; i++) await put(root, 'Wall_BottomCover', -W / 2 + 1 + i * 2, y, 0);
  }
  const top = floors.length * H;
  await put(root, roof, 0, top, -D / 2);
  await put(root, front, 0, top, 0);
  await put(root, front, 0, top, -D, Math.PI);
  return root;
}

await house('house_a', { W: 4, D: 6, brick: false, roof: 'Roof_RoundTiles_4x6', front: 'Roof_Front_Brick4',
  floors: [['door', 'win'], ['win', 'grid']] });
await house('house_b', { W: 6, D: 6, brick: true, roof: 'Roof_RoundTiles_6x6', front: 'Roof_Front_Brick6',
  floors: [['win', 'door', 'win'], ['win', 'grid', 'win']] });
await house('house_c', { W: 4, D: 6, brick: true, roof: 'Roof_RoundTiles_4x6', front: 'Roof_Front_Brick4',
  floors: [['win', 'door'], ['grid', 'win'], ['win', 'win']] });
// 村の小物
for (const [name, p] of [['crate', 'Prop_Crate'], ['wagon', 'Prop_Wagon'], ['fence', 'Prop_WoodenFence_Single']]) {
  const root = doc.createNode(name);
  scene.addChild(root);
  await put(root, p, 0, 0, 0);
}

// 読み込み用に作られた場面と部品の元ノードを片付ける
for (const s of doc.getRoot().listScenes()) if (s !== scene) s.dispose();
for (const roots of lib.values()) for (const r of roots) r.dispose();
doc.getRoot().setDefaultScene(scene);

await doc.transform(
  unpartition(),
  weld(),
  dedup(),
  prune(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 78 }),
);
await io.write(OUT, doc);
console.log('wrote', OUT);

// 農夫(動きつき)と、ボマーを public/models/folk.glb・bomb.glb にまとめる。
// 使い方: node scripts/build-folk.mjs <農夫の glb> <ボマーの glb>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, resample } from '@gltf-transform/functions';
import sharp from 'sharp';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), [folk, bomb] = process.argv.slice(2);
/** 色の絵だけを残して、小さくする */
async function slim(src, out, size) {
  const d = await io.read(src), r = d.getRoot();
  for (const m of r.listMaterials()) { m.setNormalTexture(null).setMetallicRoughnessTexture(null).setOcclusionTexture(null).setEmissiveTexture(null).setEmissiveFactor([0, 0, 0]).setMetallicFactor(0).setRoughnessFactor(1); for (const e of m.listExtensions()) m.setExtension(e.extensionName, null); }
  await d.transform(prune(), dedup(), resample()); for (const t of r.listTextures()) t.setMimeType('image/webp').setImage(await sharp(Buffer.from(t.getImage())).resize(size, size, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 86 }).toBuffer());
  await io.write(out, d); console.log(out, r.listAnimations().map((a) => a.getName()).join(), r.listNodes().map((n) => n.getName()).join(' ').slice(0, 1500));
}
await slim(folk, 'public/models/folk.glb', 1024); await slim(bomb, 'public/models/bomb.glb', 512);

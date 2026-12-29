// 素手のモデル(CC BY)から、使う動きだけを残して public/models/hands.glb を作る
// 使い方: node scripts/build-hands.mjs <元の glb を置いたフォルダ> [出力先]   (必要なものは build-models.mjs と同じ)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, resample, quantize } from '@gltf-transform/functions';
import sharp from 'sharp';
import path from 'node:path';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), d = await io.read(path.join(process.argv[2], 'hands1.glb')), r = d.getRoot();
const USE = { Idle: 'idle', Take_Start: 'take', Take_Loop: 'hold', Take_Stop: 'put', Punch_R: 'punch' };
for (const a of r.listAnimations()) { const n = USE[a.getName().replace('rig|', '')]; if (!n) { for (const x of [...a.listChannels(), ...a.listSamplers()]) x.dispose(); a.dispose(); continue; } a.setName(n); for (const c of a.listChannels()) if (c.getTargetPath() === 'scale') c.dispose(); }
// 皮膚を動かしていない骨の動きは捨て、残りは毎秒12こまに間引く
const skin = r.listSkins()[0], joints = skin.listJoints(), live = new Set();
for (const n of r.listNodes()) if (n.getSkin()) for (const q of n.getMesh().listPrimitives()) { const J = q.getAttribute('JOINTS_0'), W = q.getAttribute('WEIGHTS_0'); for (let i = 0; i < J.getCount(); i++) { const j = J.getElement(i, []), w = W.getElement(i, []); for (let k = 0; k < 4; k++) if (w[k] > 0.002) live.add(joints[j[k]]); } }
const up = new Map(); for (const n of r.listNodes()) for (const c of n.listChildren()) up.set(c, n);
for (const j of [...live]) for (let n = up.get(j); n; n = up.get(n)) live.add(n);
const buf = r.listBuffers()[0];
for (const a of r.listAnimations()) for (const c of a.listChannels()) {
  if (!live.has(c.getTargetNode())) { c.dispose(); continue; }
  const s = c.getSampler(), T = s.getInput(), V = s.getOutput(), t = [], v = []; let last = -1;
  for (let i = 0; i < T.getCount(); i++) { const x = T.getScalar(i); if (i && i < T.getCount() - 1 && x - last < 1 / 12) continue; last = x; t.push(x); v.push(...V.getElement(i, [])); }
  s.setInput(d.createAccessor().setType('SCALAR').setArray(new Float32Array(t)).setBuffer(buf)).setOutput(d.createAccessor().setType(V.getType()).setArray(new Float32Array(v)).setBuffer(buf));
}
for (const a of r.listAnimations()) { const use = new Set(a.listChannels().map((c) => c.getSampler())); for (const q of a.listSamplers()) if (!use.has(q)) q.dispose(); }
for (const n of r.listNodes()) if (/Background/.test(n.getName())) n.dispose();
for (const m of r.listMaterials()) {
  const g = m.getExtension('KHR_materials_pbrSpecularGlossiness'), t = g?.getDiffuseTexture() ?? m.getBaseColorTexture();
  m.setBaseColorTexture(t).setBaseColorFactor(g?.getDiffuseFactor() ?? [1, 1, 1, 1]).setNormalTexture(null).setMetallicRoughnessTexture(null).setOcclusionTexture(null).setExtension('KHR_materials_pbrSpecularGlossiness', null);
  if (t) t.setImage(await sharp(Buffer.from(t.getImage())).resize(512).webp({ quality: 88 }).toBuffer()).setMimeType('image/webp');
}
for (const e of r.listExtensionsUsed()) if (e.extensionName === 'KHR_materials_pbrSpecularGlossiness') e.dispose();
d.createExtension(ALL_EXTENSIONS.find((e) => e.EXTENSION_NAME === 'EXT_texture_webp')).setRequired(true);
await d.transform(resample({ tolerance: 1e-3 }), prune(), dedup(), quantize());
console.log('数の並び', r.listAccessors().length, '動き', r.listAnimations().map((a) => a.getName() + ':' + a.listChannels().length + '/' + a.listSamplers().length).join(' '));
await io.write(path.resolve(process.argv[3] ?? 'public/models/hands.glb'), d);

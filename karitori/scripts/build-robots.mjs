// ルンバ(色ちがい4台)・アーム・かごを public/models/robo.glb にまとめる。
// 動く部品は「まわる所」が原点になるように切り分ける。アームの節は、どれも +x へまっすぐ伸びた形にそろえる。
// 使い方と必要なものは build-models.mjs と同じ。node scripts/build-robots.mjs <元の glb のフォルダ> [出力先]
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, weld, simplify } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import path from 'node:path';
const dir = path.resolve(process.argv[2]), out = path.resolve(process.argv[3] ?? 'public/models/robo.glb');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene('robo');
const mul = (m, [x, y, z], w = 1) => [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
const acc = (t, a) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf), rotY = ([x, y, z], a) => [x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a)], rotZ = ([x, y, z], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z];
const texs = new Map(), img = async (x, s, hue) => { const k = x.getURI() + x.getName() + x.getImage().length + '/' + s + '/' + hue; if (!texs.has(k)) { let p = sharp(Buffer.from(x.getImage())).resize(s, s, { fit: 'inside', withoutEnlargement: true }); if (hue !== undefined) p = p.modulate({ hue, saturation: hue ? 1.9 : 1.6, brightness: 1.15 }); texs.set(k, doc.createTexture(k).setMimeType('image/webp').setImage(await p.webp({ quality: 86 }).toBuffer())); } return texs.get(k); };
/** w: 横幅 / cut: 減らす割合 / turn: 正面を +z へ */
async function open(name, w, cut) {
  const src = await io.read(path.join(dir, name + '.glb')); await src.transform(weld()); if (cut) await src.transform(simplify({ simplifier: MeshoptSimplifier, ratio: cut, error: 0.004 }));
  const parts = [], joint = {}, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const n of src.getRoot().listNodes()) {
    const M = n.getWorldMatrix(); joint[n.getName()] = [M[12], M[13], M[14]]; if (!n.getMesh() || n.getName() === 'Object_45') continue;
    for (const pr of n.getMesh().listPrimitives()) { const P = pr.getAttribute('POSITION'), N = pr.getAttribute('NORMAL'), U = pr.getAttribute('TEXCOORD_0'), p = [], nn = [], u = []; for (let i = 0; i < P.getCount(); i++) { const v = mul(M, P.getElement(i, [])), q = mul(M, N.getElement(i, []), 0), l = Math.hypot(...q) || 1; p.push(v); nn.push(q.map((a) => a / l)); u.push(...(U ? U.getElement(i, []) : [0, 0])); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], v[k]); hi[k] = Math.max(hi[k], v[k]); } } parts.push({ id: n.getParentNode().getName() + '/' + n.getName(), p, n: nn, u, i: Array.from(pr.getIndices().getArray()), m: pr.getMaterial() }); }
  }
  const s = w / Math.max(hi[0] - lo[0], hi[2] - lo[2]), c = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2], fit = (v) => v.map((a, k) => (a - c[k]) * s); for (const p of parts) p.p = p.p.map(fit); for (const k in joint) joint[k] = fit(joint[k]); return { parts, joint };
}
/** 集めた部品を1つの節にする。f: 場所の変え方 / r: 向きの変え方 */
async function node(name, parts, f, r, opt = {}) {
  const mesh = doc.createMesh(name), by = new Map(); for (const p of parts) { if (!by.has(p.m)) by.set(p.m, []); by.get(p.m).push(p); }
  for (const [m, l] of by) {
    const P = [], N = [], U = [], I = []; let o = 0; for (const p of l) { p.p.forEach((v) => P.push(...f(v))); p.n.forEach((v) => N.push(...r(v))); U.push(...p.u); for (const i of p.i) I.push(i + o); o += p.p.length; }
    const nm = m.getName(), t = m.getBaseColorTexture(), e = m.getEmissiveTexture(), g = doc.createMaterial(nm).setBaseColorFactor(m.getBaseColorFactor()).setRoughnessFactor(1).setMetallicFactor(0).setDoubleSided(m.getDoubleSided());
    if (t) g.setBaseColorTexture(await img(t, opt.size ?? 256, opt.hue !== undefined && /body/.test(nm) ? opt.hue : undefined)); if (e) g.setEmissiveTexture(await img(e, 128)).setEmissiveFactor([1, 1, 1]);
    mesh.addPrimitive(doc.createPrimitive().setMaterial(g).setIndices(acc('SCALAR', new Uint32Array(I))).setAttribute('POSITION', acc('VEC3', new Float32Array(P))).setAttribute('NORMAL', acc('VEC3', new Float32Array(N))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(U))));
  }
  return doc.createNode(name).setMesh(mesh);
}
// ルンバ。元の形は -z が正面なので、半回転する
{
  const { parts } = await open('botB', 1.32, 0.42), flip = ([x, y, z]) => [-x, y, -z], pick = (re) => parts.filter((p) => re.test(p.id)); let n = 0;
  const roll = { rear: /^Cylinder(\.004)?\//, front: /^Cylinder\.003\// }, body = parts.filter((p) => !Object.values(roll).some((q) => q.test(p.id))), mid = (l) => [1, 2].map((k) => { const v = l.flatMap((p) => p.p.map((q) => flip(q)[k])); return (Math.min(...v) + Math.max(...v)) / 2; });
  for (const hue of [0, 170, 110, 290]) {
    const b = doc.createNode('bot' + n); b.addChild(await node('body' + n, body, flip, flip, { hue, size: 512 })); for (const k in roll) { const l = pick(roll[k]), [y, z] = mid(l), w = await node(k + n, l, (v) => { const q = flip(v); return [q[0], q[1] - y, q[2] - z]; }, flip); w.setTranslation([0, y, z]); b.addChild(w); } scene.addChild(b); n++;
  }
  console.log('bot tris', parts.reduce((a, p) => a + p.i.length / 3, 0));
}
// アーム。台・まわる台・3つの節
{
  const { parts, joint } = await open('armA', 1.35, 0), J = [joint.Arm1Bone_01, joint.Arm2Bone_02, joint.Arm3Bone_04], pick = (re) => parts.filter((p) => re.test(p.id)), O = [J[0][0], 0, J[0][2]], az = Math.atan2(-(J[2][2] - J[1][2]), J[2][0] - J[1][0]);
  // 節がのびる向きを +x にそろえる
  const flat = (v) => rotY([v[0] - O[0], v[1], v[2] - O[2]], -az), F = J.map(flat), end = pick(/^WeldingTool\//).flatMap((p) => p.p.map(flat)), tip = end.reduce((a, b) => (b[0] > a[0] ? b : a)); F.push([tip[0], F[2][1], F[2][2]]);
  const arm = doc.createNode('arm'), len = [], z0 = (F[0][2] + F[2][2]) / 2; let up = arm;
  arm.addChild(await node('armBase', pick(/^Base\//), flat, (v) => rotY(v, -az), { size: 1024 })); const turn = await node('armTurn', pick(/^(BaseDisc|FootTurn)/), flat, (v) => rotY(v, -az), { size: 1024 }); arm.addChild(turn); up = turn;
  const L = [/^Arm1\//, /^(Arm2|Connector)\//, /^(Arm3|WeldingTool)\//]; for (let i = 0; i < 3; i++) { const a = F[i], b = F[i + 1], th = Math.atan2(b[1] - a[1], b[0] - a[0]), l = Math.hypot(b[0] - a[0], b[1] - a[1]); len.push(l); const o = await node('armJ' + i, pick(L[i]), (v) => { const q = flat(v); return rotZ([q[0] - a[0], q[1] - a[1], q[2] - z0], -th); }, (v) => rotZ(rotY(v, -az), -th), { size: 1024 }); o.setTranslation(i ? [len[i - 1], 0, 0] : [a[0], a[1], z0]); up.addChild(o); up = o; }
  scene.addChild(arm); console.log('arm 肩の高さ', F[0][1].toFixed(3), '長さ', len.map((v) => v.toFixed(3)).join(' '), 'z', F.map((v) => v[2].toFixed(3)).join(' '));
}
// かご。取っ手のてっぺんを原点にして、ぶら下がる形にする
{ const { parts } = await open('basket', 0.52, 0.3), h = Math.max(...parts.flatMap((p) => p.p.map((v) => v[1]))), q = ([x, y, z]) => [z, y, -x]; scene.addChild(await node('basket', parts, (v) => { const [x, y, z] = q(v); return [x, y - h, z]; }, q, { size: 512 })); console.log('basket 高さ', h.toFixed(3), 'tris', parts.reduce((a, p) => a + p.i.length / 3, 0)); }
doc.createExtension(ALL_EXTENSIONS.find((e) => e.EXTENSION_NAME === 'EXT_texture_webp')).setRequired(true);
await doc.transform(dedup(), prune()); await io.write(out, doc);

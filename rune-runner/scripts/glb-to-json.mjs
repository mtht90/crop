// dist の .glb を「データを埋め込んだ glTF(.gltf.json)」に変える。
// .glb を配信できない場所(Claude のアーティファクトなど)に置くとき用:npm run build:json
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

// アーティファクトでは WebAssembly が使えず meshopt を解けないので、ここで圧縮を解いておく
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
async function unpack(file) {
  const doc = await io.read(file);
  const ext = doc.getRoot().listExtensionsUsed().find((e) => e.extensionName === EXTMeshoptCompression.EXTENSION_NAME);
  if (!ext) return;
  ext.dispose();
  fs.writeFileSync(file, await io.writeBinary(doc));
}

const dist = path.resolve(process.argv[2] ?? 'dist');

function convert(file) {
  const buf = fs.readFileSync(file);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('GLB ではありません: ' + file);
  let off = 12;
  let json = null;
  let bin = null;
  while (off < buf.length) {
    const len = buf.readUInt32LE(off);
    const type = buf.readUInt32LE(off + 4);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8'));
    else if (type === 0x004e4942) bin = data;
    off += 8 + len;
  }
  // 埋め込み画像は別ファイルに出す(blob: を読めない置き場所があるため)
  const base = path.basename(file, '.glb');
  for (const [i, img] of (json.images ?? []).entries()) {
    if (img.bufferView === undefined || !bin) continue;
    const bv = json.bufferViews[img.bufferView];
    const ext = { 'image/png': 'png', 'image/webp': 'webp' }[img.mimeType] ?? 'jpg';
    const name = `${base}-tex${i}.${ext}`;
    fs.writeFileSync(path.join(path.dirname(file), name), bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength));
    delete img.bufferView;
    delete img.mimeType;
    img.uri = name;
  }
  if (bin && json.buffers?.length) {
    json.buffers[0].uri = 'data:application/octet-stream;base64,' + bin.toString('base64');
  }
  const out = file.replace(/\.glb$/, '.gltf.json');
  fs.writeFileSync(out, JSON.stringify(json));
  fs.rmSync(file);
}

async function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const full = path.join(d, f);
    if (fs.statSync(full).isDirectory()) await walk(full);
    else if (f.endsWith('.glb')) {
      await unpack(full);
      convert(full);
    }
    else if (f.endsWith('.js')) fs.writeFileSync(full, fs.readFileSync(full, 'utf8').replaceAll('.glb', '.gltf.json'));
  }
}
await walk(dist);
console.log('glb → .gltf.json に変換しました');

// dist の .glb を「データを埋め込んだ glTF(.gltf.json)」に変える。
// .glb を配信できない場所(Claude のアーティファクトなど)に置くとき用:npm run build:json
import fs from 'node:fs';
import path from 'node:path';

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

function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const full = path.join(d, f);
    if (fs.statSync(full).isDirectory()) walk(full);
    else if (f.endsWith('.glb')) convert(full);
    else if (f.endsWith('.js')) fs.writeFileSync(full, fs.readFileSync(full, 'utf8').replaceAll('.glb', '.gltf.json'));
  }
}
walk(dist);
console.log('glb → .gltf.json に変換しました');

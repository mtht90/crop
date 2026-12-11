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

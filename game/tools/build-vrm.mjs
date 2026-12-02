// Shrinks a VRoid VRM for the web build without touching its structure:
// every texture is downscaled (longest side <= MAX) and re-encoded (PNG for
// textures with transparency, JPEG otherwise), and the binary chunk is
// repacked. JSON indices (nodes, materials, textures, VRM extension data) stay
// exactly as they were, so the file remains a valid VRM.
// Usage: node tools/build-vrm.mjs <in.vrm> <out.vrm> [maxSize=1024]
import fs from 'node:fs';
import sharp from 'sharp';

const [input, output, maxArg] = process.argv.slice(2);
const MAX = Number(maxArg ?? 1024);
const src = fs.readFileSync(input);
if (src.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB/VRM file');
const jsonLen = src.readUInt32LE(12);
const json = JSON.parse(src.subarray(20, 20 + jsonLen).toString('utf8'));
const binStart = 20 + jsonLen + 8;
const bin = src.subarray(binStart, binStart + src.readUInt32LE(20 + jsonLen));

// New contents per bufferView (images get replaced, the rest is copied).
const views = json.bufferViews.map((v) => bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
let before = 0;
let after = 0;
for (const img of json.images ?? []) {
  if (img.bufferView === undefined) continue;
  const data = views[img.bufferView];
  const meta = await sharp(data).metadata();
  const stats = meta.hasAlpha ? await sharp(data).stats() : null;
  const opaque = !meta.hasAlpha || stats.channels[3].min === 255;
  let pipe = sharp(data);
  if (Math.max(meta.width, meta.height) > MAX) pipe = pipe.resize(MAX, MAX, { fit: 'inside' });
  const out = opaque ? await pipe.jpeg({ quality: 88 }).toBuffer() : await pipe.png({ compressionLevel: 9, palette: false }).toBuffer();
  before += data.length;
  after += out.length;
  views[img.bufferView] = out;
  img.mimeType = opaque ? 'image/jpeg' : 'image/png';
}

// Repack the binary chunk (4-byte aligned views).
let offset = 0;
const parts = [];
json.bufferViews.forEach((v, i) => {
  const pad = (4 - (offset % 4)) % 4;
  if (pad) parts.push(Buffer.alloc(pad));
  offset += pad;
  v.byteOffset = offset;
  v.byteLength = views[i].length;
  parts.push(views[i]);
  offset += views[i].length;
});
const tail = (4 - (offset % 4)) % 4;
if (tail) parts.push(Buffer.alloc(tail));
const newBin = Buffer.concat(parts);
json.buffers[0].byteLength = newBin.length;

let jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
const jpad = (4 - (jsonBuf.length % 4)) % 4;
if (jpad) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jpad, 0x20)]);
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + newBin.length, 8);
const jh = Buffer.alloc(8);
jh.writeUInt32LE(jsonBuf.length, 0);
jh.writeUInt32LE(0x4e4f534a, 4);
const bh = Buffer.alloc(8);
bh.writeUInt32LE(newBin.length, 0);
bh.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(output, Buffer.concat([header, jh, jsonBuf, bh, newBin]));
console.log(`${output}: ${(src.length / 1e6).toFixed(1)}MB -> ${(fs.statSync(output).size / 1e6).toFixed(1)}MB (textures ${(before / 1e6).toFixed(1)} -> ${(after / 1e6).toFixed(1)}MB)`);

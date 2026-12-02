// Wraps dist/assets/models/*.glb as JSON ({ "glb": "<base64>" }) for hosts that
// only serve common web file types and block data: URLs. The game decodes the
// bytes itself and parses them as GLB. Usage: node tools/embed-gltf.mjs dist
import fs from 'fs';
import path from 'path';

const dir = path.join(process.argv[2] ?? 'dist', 'assets/models');
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.glb'))) {
  const out = f.replace(/\.glb$/, '.json');
  fs.writeFileSync(path.join(dir, out), JSON.stringify({ glb: fs.readFileSync(path.join(dir, f)).toString('base64') }));
  fs.unlinkSync(path.join(dir, f));
  console.log(f, '->', out);
}

// VRM bodies: base64 split into parts under the host's per-file limit.
// <id>.json = { "parts": n }, <id>.<k>.json = { "glb": "<base64 chunk>" }.
const vrmDir = path.join(process.argv[2] ?? 'dist', 'assets/vrm');
const CHUNK = 9_000_000; // bytes per part (a multiple of 3, so chunks encode independently)
if (fs.existsSync(vrmDir)) {
  for (const f of fs.readdirSync(vrmDir).filter((f) => f.endsWith('.vrm'))) {
    const id = f.replace(/\.vrm$/, '');
    const buf = fs.readFileSync(path.join(vrmDir, f));
    let n = 0;
    for (let o = 0; o < buf.length; o += CHUNK, n++) {
      fs.writeFileSync(path.join(vrmDir, `${id}.${n}.json`), JSON.stringify({ glb: buf.subarray(o, o + CHUNK).toString('base64') }));
    }
    fs.writeFileSync(path.join(vrmDir, `${id}.json`), JSON.stringify({ parts: n }));
    fs.unlinkSync(path.join(vrmDir, f));
    console.log(f, '->', `${id}.json + ${n} parts`);
  }
}

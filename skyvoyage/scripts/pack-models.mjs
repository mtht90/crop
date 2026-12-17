// Blender から書き出した glb を小さくする(meshopt 圧縮+量子化)。
// public/models/*.glb をその場で置き換える。使い方: npm run models [id ...]
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync, renameSync } from 'node:fs';
import { join } from 'node:path';

const dir = new URL('../public/models/', import.meta.url).pathname;
const ids = process.argv.slice(2);
const files = readdirSync(dir).filter((f) => f.endsWith('.glb') && !f.endsWith('.tmp.glb'))
  .filter((f) => ids.length === 0 || ids.includes(f.replace('.glb', '')));
const bin = new URL('../node_modules/.bin/gltf-transform', import.meta.url).pathname;
for (const f of files) {
  const src = join(dir, f);
  const tmp = src.replace('.glb', '.tmp.glb');
  const before = statSync(src).size;
  // 頂点を重ね、位置は 16bit・法線は 10bit 程度に丸めてから meshopt で詰める
  // (塔と街を 1 つにまとめると、量子化の目が粗くなって細い鉄骨がゆがむので join はしない)
  execFileSync(bin, ['weld', src, tmp], { stdio: 'inherit' });
  execFileSync(bin, ['meshopt', tmp, tmp, '--level', 'high', '--quantize-position', '16'], { stdio: 'inherit' });
  renameSync(tmp, src);
  console.log(`${f}: ${(before / 1e6).toFixed(1)} MB → ${(statSync(src).size / 1e6).toFixed(1)} MB`);
}

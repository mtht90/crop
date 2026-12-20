// 了承済みの素材を配布元(itch.io)から assets-src/ に取ってくる。
// 新しい素材を足すときは、必ずユーザーの確認を取ってから(CLAUDE.md)。
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

export const SOURCES = [
  { id: 'minimal', page: 'https://layerlab.itch.io/2d-characters-minimal-characters', file: '.' },
  { id: 'casual-monsters', page: 'https://layerlab.itch.io/free-2d-casual-monsters', file: '.' },
  { id: 'cute-adventurers', page: 'https://layerlab.itch.io/2d-characters-cute-adventurers', file: '.' },
  { id: 'ravenmore', page: 'https://ravenmore.itch.io/fantasy-weapon-armor-icons', file: '128px' },
  { id: 'marcix-card', page: 'https://marcixlab.itch.io/sci-fi-card-frame-kit-free-sample', file: 'FREE' },
  { id: 'brackeys-vfx', page: 'https://brackeysgames.itch.io/brackeys-vfx-bundle', file: '.' },
  { id: 'kawaii-gui', page: 'https://pocogamesco.itch.io/ui-user-interface-kawaii-pack', file: 'FREE' },
];

// itch.io 以外から直接取るファイル
export const FILES = [
  // 源泉丸ゴシック(OFL)— 文字はこれ一本。H を見出し・数字、B を本文に使う
  { out: 'gensen-H.otf', url: 'https://raw.githubusercontent.com/ButTaiwan/gensen-font/master/otf/PJP/GenSenRounded2PJP-H.otf' },
  { out: 'gensen-B.otf', url: 'https://raw.githubusercontent.com/ButTaiwan/gensen-font/master/otf/PJP/GenSenRounded2PJP-B.otf' },
  { out: 'gensen-OFL.txt', url: 'https://raw.githubusercontent.com/ButTaiwan/gensen-font/master/SIL_Open_Font_License_1.1.txt' },
];

fs.mkdirSync('assets-src', { recursive: true });
for (const s of SOURCES) {
  const out = `assets-src/${s.id}.zip`;
  if (fs.existsSync(out) && fs.statSync(out).size > 0) { console.log(`${out} はもうある`); continue; }
  execFileSync('node', ['scripts/fetch-itch.mjs', s.page, s.file, out], { stdio: 'inherit' });
  await new Promise((r) => setTimeout(r, 5000));
}

for (const f of FILES) {
  const out = `assets-src/${f.out}`;
  if (fs.existsSync(out) && fs.statSync(out).size > 0) { console.log(`${out} はもうある`); continue; }
  const res = await fetch(f.url);
  if (!res.ok) throw new Error(`${f.url} の取得に失敗 (${res.status})`);
  fs.writeFileSync(out, Buffer.from(await res.arrayBuffer()));
  console.log(`${out} を取得`);
}

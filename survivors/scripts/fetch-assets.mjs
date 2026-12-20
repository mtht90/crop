// 了承済みの素材を配布元(itch.io)から assets-src/ に取ってくる。
// 新しい素材を足すときは、必ずユーザーの確認を取ってから(CLAUDE.md)。
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

export const SOURCES = [
  { id: 'ravenmore', page: 'https://ravenmore.itch.io/fantasy-weapon-armor-icons', file: '128px' },
  { id: 'marcix-card', page: 'https://marcixlab.itch.io/sci-fi-card-frame-kit-free-sample', file: 'FREE' },
  { id: 'kawaii-gui', page: 'https://pocogamesco.itch.io/ui-user-interface-kawaii-pack', file: 'FREE' },
];

fs.mkdirSync('assets-src', { recursive: true });
for (const s of SOURCES) {
  const out = `assets-src/${s.id}.zip`;
  if (fs.existsSync(out) && fs.statSync(out).size > 0) { console.log(`${out} はもうある`); continue; }
  execFileSync('node', ['scripts/fetch-itch.mjs', s.page, s.file, out], { stdio: 'inherit' });
  await new Promise((r) => setTimeout(r, 5000));
}

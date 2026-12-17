// Open Source Avatars(https://github.com/ToxSam/open-source-avatars)の一覧から、
// アプリに同梱するカタログ src/catalog.json を作る。モデル本体は入れない(使うときに元の URL から落とす)。
//   node scripts/build-catalog.mjs
import { writeFileSync } from 'node:fs';

const BASE = 'https://raw.githubusercontent.com/ToxSam/open-source-avatars/main/data/';
// 再配布してよいライセンスだけ。CC-BY はギャラリーに作者名を出す
const OK = new Set(['CC0', 'CC-BY']);
const CREATORS = {
  'Polygonal-Mind': 'Polygonal Mind',
  vipe: 'VIPE',
  toxsam: 'ToxSam',
  NeonGlitch86: 'NeonGlitch86',
};
// 並べる順番(かわいい・ゆるいものを先に)
const ORDER = ['xmas-chibis', '100avatars-r1', '100avatars-r2', '100avatars-r3', 'halloween-rising', 'NeonGlitch86-collection', 'toxsam', 'grifters-squaddies', 'vipe-heroes-genesis'];

const get = async (path) => {
  const r = await fetch(BASE + path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
};

const projects = (await get('projects.json'))
  .filter((p) => p.is_public !== false && OK.has(p.license))
  .sort((a, b) => (ORDER.indexOf(a.id) + 1 || 99) - (ORDER.indexOf(b.id) + 1 || 99));

const collections = [];
const avatars = [];
for (const p of projects) {
  const list = await get(p.avatar_data_file);
  const ci = collections.length;
  collections.push({
    id: p.id,
    name: p.name,
    license: p.license,
    creator: CREATORS[p.creator_id] || p.creator_id || '',
    description: p.description || '',
  });
  let n = 0;
  for (const a of list) {
    if (!a.model_file_url || a.is_public === false || a.is_draft) continue;
    const e = { c: ci, n: a.name, m: a.model_file_url, t: a.thumbnail_url || '' };
    // 100Avatars はボクセル版もある
    const vox = a.metadata?.alternateModels?.voxel_vrm;
    if (vox) e.v = vox;
    const num = a.metadata?.number;
    if (num) e.n = `${num} ${a.name}`;
    avatars.push(e);
    n++;
  }
  console.log(`${p.name} (${p.license}): ${n}`);
}
avatars.sort((a, b) => a.c - b.c || a.n.localeCompare(b.n, 'en', { numeric: true }));
writeFileSync(new URL('../src/catalog.json', import.meta.url), JSON.stringify({ source: 'https://opensourceavatars.com', collections, avatars }));
console.log(`total ${avatars.length}`);

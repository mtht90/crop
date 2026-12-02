// 自動で取得できる素材(CC0)をダウンロードして public/assets に置く。
// 使い方: npm run fetch-assets
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';

const ASSETS = path.resolve(import.meta.dirname, '../public/assets');
const jar = new Map();

async function req(url, init = {}) {
  const headers = { 'User-Agent': 'Mozilla/5.0 (asset fetch)', ...(init.headers ?? {}) };
  if (jar.size) headers.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  const res = await fetch(url, { ...init, headers, redirect: 'follow' });
  for (const c of res.headers.getSetCookie?.() ?? []) {
    const [kv] = c.split(';');
    const i = kv.indexOf('=');
    jar.set(kv.slice(0, i).trim(), kv.slice(i + 1).trim());
  }
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
}
const csrf = (html) => html.match(/name="csrf_token" value="([^"]+)"/)?.[1] ?? '';

// itch.io の無料(投げ銭)素材をダウンロードする
async function itch(page, pattern) {
  const html0 = await (await req(page)).text();
  const { url: dlPage } = await (await req(`${page}/download_url`, { method: 'POST', body: new URLSearchParams({ csrf_token: csrf(html0) }) })).json();
  const html = await (await req(dlPage)).text();
  const files = [...html.matchAll(/data-upload_id="(\d+)"[\s\S]{0,400}?class="name"[^>]*>([^<]+)</g)];
  const hit = files.find((f) => pattern.test(f[2]));
  if (!hit) throw new Error(`${page} に ${pattern} が見つかりませんでした`);
  const { url } = await (await req(`${page}/file/${hit[1]}?source=game_download`, { method: 'POST', body: new URLSearchParams({ csrf_token: csrf(html) }) })).json();
  return Buffer.from(await (await fetch(url)).arrayBuffer());
}

function save(rel, buf) {
  const p = path.join(ASSETS, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, buf);
  console.log(`  保存: ${rel} (${(buf.length / 1e6).toFixed(1)}MB)`);
}
const has = (rel) => fs.existsSync(path.join(ASSETS, rel));

if (!has('anim/UAL1_Standard.glb')) {
  console.log('Universal Animation Library (Quaternius, CC0) を取得中…');
  const zip = new AdmZip(await itch('https://quaternius.itch.io/universal-animation-library', /Standard/i));
  const entry = zip.getEntries().find((e) => /Unreal-Godot\/UAL1_Standard\.glb$/.test(e.entryName));
  if (!entry) throw new Error('UAL1_Standard.glb が zip にありません');
  save('anim/UAL1_Standard.glb', entry.getData());
}

if (!has('sky/shanghai_bund_2k.hdr')) {
  console.log('夜空 shanghai_bund (Poly Haven, CC0) を取得中…');
  const buf = Buffer.from(await (await req('https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/shanghai_bund_2k.hdr')).arrayBuffer());
  save('sky/shanghai_bund_2k.hdr', buf);
}

console.log('完了。手で置く素材は public/assets/README.md を見てください。');

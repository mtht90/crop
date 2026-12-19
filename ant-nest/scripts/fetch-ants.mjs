// itch.io から「Ants sprite sheet」(M.pandiarajan)をダウンロードして assets/ants/1..10.png に置く。
// 素材のページにライセンスの記載がないため、リポジトリには入れず、ビルドのたびに配布元から取得する。
// 使い方: node scripts/fetch-ants.mjs [保存先zip]   (zip が既にあればダウンロードは省く)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const PAGE = 'https://mpandiarajan.itch.io/ants';
const here = path.dirname(new URL(import.meta.url).pathname);
const root = path.resolve(here, '..');
const zipPath = path.resolve(process.argv[2] ?? path.join(root, 'ants.zip'));
const jar = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// itch.io は混んでいると 429 や 5xx を返すので、間をあけて取り直す
async function fetchRetry(url, init) {
  for (let i = 0; ; i++) {
    const res = await fetch(url, init);
    if ((res.status !== 429 && res.status < 500) || i >= 5) return res;
    const after = Number(res.headers.get('retry-after'));
    const wait = Number.isFinite(after) && after > 0 ? after * 1000 : 20000 * 2 ** i;
    console.log(`${res.status} ${url} … ${Math.round(wait / 1000)} 秒待って取り直す(${i + 1}回目)`);
    await sleep(Math.min(wait, 180000));
  }
}
async function req(url, init = {}) {
  const headers = { 'User-Agent': 'Mozilla/5.0 (asset fetch for build)', ...(init.headers ?? {}) };
  if (jar.size) headers.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  const res = await fetchRetry(url, { ...init, headers, redirect: 'follow' });
  for (const c of res.headers.getSetCookie?.() ?? []) {
    const [kv] = c.split(';');
    const i = kv.indexOf('=');
    jar.set(kv.slice(0, i).trim(), kv.slice(i + 1).trim());
  }
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
}
const csrf = (html) => html.match(/name="csrf_token" value="([^"]+)"/)?.[1];

if (!fs.existsSync(zipPath) || fs.statSync(zipPath).size === 0) {
  const page = await (await req(PAGE)).text();
  const form = new URLSearchParams({ csrf_token: csrf(page) ?? '' });
  const { url: dlPage } = await (await req(`${PAGE}/download_url`, { method: 'POST', body: form })).json();
  const html = await (await req(dlPage)).text();
  const m = [...html.matchAll(/data-upload_id="(\d+)"[\s\S]{0,400}?class="name"[^>]*>([^<]+)</g)];
  const file = m.find((x) => /\.zip/i.test(x[2]));
  if (!file) throw new Error('zip が見つかりませんでした');
  const form2 = new URLSearchParams({ csrf_token: csrf(html) ?? '' });
  const { url } = await (await req(`${PAGE}/file/${file[1]}?source=game_download`, { method: 'POST', body: form2 })).json();
  const zipRes = await fetchRetry(url);
  if (!zipRes.ok) throw new Error(`${zipRes.status} ${url}`);
  fs.writeFileSync(zipPath, Buffer.from(await zipRes.arrayBuffer()));
  console.log(`${file[2].trim()} を ${zipPath} に保存しました`);
}

// 10種類それぞれのシート(ant-Sheet.png / ant_Sheet.png)だけを取り出す
const tmp = fs.mkdtempSync(path.join(root, '.ants-'));
try {
  execFileSync('unzip', ['-q', '-o', zipPath, '-d', tmp]);
  const out = path.join(root, 'assets', 'ants');
  fs.mkdirSync(out, { recursive: true });
  let n = 0;
  for (let i = 1; i <= 10; i++) {
    const dir = path.join(tmp, 'ants_sprite_sheet', String(i));
    const sheet = fs.readdirSync(dir).find((f) => /^ant[-_]sheet\.png$/i.test(f));
    if (!sheet) throw new Error(`${dir} にシートがありません`);
    fs.copyFileSync(path.join(dir, sheet), path.join(out, `${i}.png`));
    n++;
  }
  console.log(`assets/ants に ${n} 種類のシートを置きました`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

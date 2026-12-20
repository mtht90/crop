// itch.io から無料素材の zip をダウンロードする(ビルド用)。
// 素材はリポジトリに入れない約束なので、ビルドのたびに配布元から取得する(CLAUDE.md 参照)。
// 使い方: node scripts/fetch-itch.mjs <ページURL> <ファイル名の正規表現> <保存先zip>
import fs from 'node:fs';

const [PAGE, namePattern, out] = process.argv.slice(2);
if (!PAGE || !namePattern || !out) {
  console.error('使い方: node scripts/fetch-itch.mjs <ページURL> <ファイル名の正規表現> <保存先zip>');
  process.exit(1);
}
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

const page = await (await req(PAGE)).text();
const form = new URLSearchParams({ csrf_token: csrf(page) ?? '' });
const { url: dlPage } = await (await req(`${PAGE}/download_url`, { method: 'POST', body: form })).json();
const html = await (await req(dlPage)).text();
const files = [...html.matchAll(/data-upload_id="(\d+)"[\s\S]{0,400}?class="name"[^>]*>([^<]+)</g)];
const hit = files.find((x) => new RegExp(namePattern, 'i').test(x[2]));
if (!hit) throw new Error(`見つかりませんでした。ある物: ${files.map((x) => x[2].trim()).join(', ')}`);
const form2 = new URLSearchParams({ csrf_token: csrf(html) ?? '' });
const { url } = await (await req(`${PAGE}/file/${hit[1]}?source=game_download`, { method: 'POST', body: form2 })).json();
const zipRes = await fetchRetry(url);
if (!zipRes.ok) throw new Error(`${zipRes.status} ${url}`);
const zip = Buffer.from(await zipRes.arrayBuffer());
fs.writeFileSync(out, zip);
console.log(`${hit[2].trim()} を ${out} に保存しました(${(zip.length / 1e6).toFixed(2)}MB)`);

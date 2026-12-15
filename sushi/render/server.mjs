// Render 用のサーバー: ゲーム(dist)をそのまま配り、/api/scores は Cloudflare のランキングへ中継する
// (遊ぶ人は onrender.com だけにつなげばよい。記録は Cloudflare D1 に一本化)
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../dist/', import.meta.url));
const API = process.env.RANKING_API ?? 'https://sushi-sabaki.pages.dev/api/scores';
const PORT = Number(process.env.PORT ?? 10000);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

async function relay(req, res, url) {
  const body = req.method === 'POST' ? await new Promise((ok) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size < 4096) chunks.push(c);
    });
    req.on('end', () => ok(Buffer.concat(chunks)));
  }) : undefined;
  try {
    const r = await fetch(API + url.search, {
      method: req.method,
      headers: { 'Content-Type': 'application/json' },
      body,
      signal: AbortSignal.timeout(8000),
    });
    res.writeHead(r.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(await r.text());
  } catch {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end('{"error":"ranking unavailable"}');
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  if (url.pathname === '/api/scores') {
    if (req.method === 'GET' || req.method === 'POST') return relay(req, res, url);
    res.writeHead(405).end();
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405).end();
    return;
  }
  // dist の外は見せない
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
  if (path.endsWith('/')) path += 'index.html';
  let file = join(ROOT, path);
  if (!file.startsWith(ROOT)) {
    res.writeHead(403).end();
    return;
  }
  try {
    if (!(await stat(file)).isFile()) throw new Error();
  } catch {
    file = join(ROOT, 'index.html');
  }
  const data = await readFile(file);
  const hashed = file.includes('/assets/');
  res.writeHead(200, {
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    // 名前にハッシュが付いたものは長く、それ以外(index.html・sw.js など)は毎回確かめる
    'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  res.end(req.method === 'HEAD' ? undefined : data);
}).listen(PORT, () => console.log(`すしさばき: http://localhost:${PORT}`));

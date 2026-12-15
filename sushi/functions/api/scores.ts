// ランキングの API(Cloudflare Pages Functions + D1)
//   GET  /api/scores?pid=...   上位 50 人と、自分の順位
//   POST /api/scores           { pid, name, score, level, combo, served, ms }
interface Env {
  DB: D1Database;
}

const ORIGINS = [
  'https://mtht90.github.io',
  'https://sushi-sabaki.netlify.app',
  'https://sushi-sabaki.pages.dev',
  'http://localhost:4173',
  'http://localhost:5173',
];
const MAX_PER_PLATE = 1200; // 100 点 × コンボ倍率 4 × 金の皿 3
const TOP = 50;

function cors(req: Request): Record<string, string> {
  const o = req.headers.get('Origin') ?? '';
  const ok = ORIGINS.includes(o) || /^https:\/\/[a-z0-9-]+\.sushi-sabaki\.pages\.dev$/.test(o);
  return ok ? { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' } : { Vary: 'Origin' };
}
function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors(req) } });
}
const int = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : null);

// 名前: 前後の空白を取り、制御文字・タグに使う記号を除いて 10 文字まで
function cleanName(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = [...v.normalize('NFKC').replace(/[\p{C}<>&"'`\\]/gu, '').trim()].slice(0, 10).join('');
  return s.length ? s : null;
}

async function top(env: Env, pid: string | null) {
  const { results } = await env.DB.prepare('SELECT pid, name, score, level, combo FROM players ORDER BY score DESC, updated_at ASC LIMIT ?').bind(TOP).all<{ pid: string; name: string; score: number; level: number; combo: number }>();
  const list = results.map((r, i) => ({ rank: i + 1, name: r.name, score: r.score, level: r.level, combo: r.combo, me: !!pid && r.pid === pid }));
  let me: { rank: number; score: number; name: string } | null = null;
  if (pid) {
    const row = await env.DB.prepare('SELECT name, score, updated_at FROM players WHERE pid = ?').bind(pid).first<{ name: string; score: number; updated_at: number }>();
    if (row) {
      const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM players WHERE score > ? OR (score = ? AND updated_at < ?)').bind(row.score, row.score, row.updated_at).first<{ n: number }>();
      me = { rank: (c?.n ?? 0) + 1, score: row.score, name: row.name };
    }
  }
  const total = await env.DB.prepare('SELECT COUNT(*) AS n FROM players').first<{ n: number }>();
  return { list, me, total: total?.n ?? 0 };
}

export const onRequestOptions: PagesFunction<Env> = async ({ request }) => new Response(null, { status: 204, headers: cors(request) });

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const pid = new URL(request.url).searchParams.get('pid');
  return json(request, await top(env, pid && /^[a-z0-9-]{8,40}$/.test(pid) ? pid : null));
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let b: Record<string, unknown>;
  try {
    b = await request.json();
  } catch {
    return json(request, { error: 'bad json' }, 400);
  }
  const pid = typeof b.pid === 'string' && /^[a-z0-9-]{8,40}$/.test(b.pid) ? b.pid : null;
  const name = cleanName(b.name);
  const score = int(b.score, 0, 10_000_000);
  const level = int(b.level, 1, 999);
  const combo = int(b.combo, 0, 100_000);
  const served = int(b.served, 0, 100_000);
  const ms = int(b.ms, 0, 24 * 3600 * 1000);
  if (!pid || !name || score === null || level === null || combo === null || served === null || ms === null) return json(request, { error: 'bad data' }, 400);
  // ありえない記録ははじく(1 皿の最高点・皿を出せる速さ・コンボは皿の数まで)
  if (score > served * MAX_PER_PLATE || combo > served || served > ms / 150 + 5) return json(request, { error: 'rejected' }, 422);

  const now = Date.now();
  const old = await env.DB.prepare('SELECT score, last_post FROM players WHERE pid = ?').bind(pid).first<{ score: number; last_post: number }>();
  if (old && score > 0 && now - old.last_post < 5000) return json(request, { error: 'too fast' }, 429);
  if (!old) {
    await env.DB.prepare('INSERT INTO players (pid, name, score, level, combo, served, updated_at, last_post) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(pid, name, score, level, combo, served, now, now).run();
  } else if (score > old.score) {
    await env.DB.prepare('UPDATE players SET name = ?, score = ?, level = ?, combo = ?, served = ?, updated_at = ?, last_post = ? WHERE pid = ?').bind(name, score, level, combo, served, now, now, pid).run();
  } else {
    await env.DB.prepare('UPDATE players SET name = ?, last_post = ? WHERE pid = ?').bind(name, now, pid).run();
  }
  return json(request, { ...(await top(env, pid)), best: !old || score > old.score });
};

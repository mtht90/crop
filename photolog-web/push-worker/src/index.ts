/**
 * フォトログの通知サーバー(Cloudflare Worker + D1)。
 * 写真は一切受け取らない。持つのは「プッシュの宛先・通知の設定・タイムゾーン・最後に撮った時刻」だけ。
 *
 *   POST /subscribe    { subscription, tz, time: 'HH:MM', daily: bool, hourly: bool, from?: 0-23, to?: 0-23 }
 *                      … 登録・設定変更(同じ endpoint は上書き)。両方オフなら削除
 *   POST /shot         { endpoint }          … 撮った(この時間の声かけを止める)
 *   POST /unsubscribe  { endpoint }
 *   POST /test         { endpoint, kind?: 'daily' | 'hourly' }  … すぐに1通送る(1分に1回まで)
 *   GET  /health
 *   cron(毎分)                               … 時刻が来た購読者に送る
 */
import { dateKeyIn, hourKeyIn, isValidHour, isValidTime, isValidTimeZone, nextHourly, nextOccurrence } from './schedule.ts';
import { sendPush, type PushSubscriptionJSON, type Vapid } from './webpush.ts';

export interface Env {
  DB: D1Database;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string; // wrangler secret put VAPID_PRIVATE_KEY
  VAPID_SUBJECT: string; // 例 'mailto:you@example.com' か 'https://あなたのサイト'
  ALLOWED_ORIGINS: string; // カンマ区切り。例 'https://mtht90.github.io,http://localhost:5173'
}

type Row = {
  endpoint: string; p256dh: string; auth: string; tz: string; time: string; next_at: number | null;
  h_from: number; h_to: number; hourly_at: number | null; last_shot: number; last_test: number;
};
type Kind = 'daily' | 'hourly';

// 宛先はブラウザのプッシュサービスだけに限る(任意の URL に POST させないため)
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.apple\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
const BATCH = 200;

function isPushEndpoint(s: unknown): s is string {
  if (typeof s !== 'string' || s.length > 1024) return false;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && PUSH_HOSTS.some((r) => r.test(u.hostname));
  } catch {
    return false;
  }
}

function parseSubscription(x: unknown): PushSubscriptionJSON | null {
  const s = x as PushSubscriptionJSON | null;
  if (!s || !isPushEndpoint(s.endpoint)) return null;
  const { p256dh, auth } = s.keys ?? {};
  if (typeof p256dh !== 'string' || typeof auth !== 'string' || p256dh.length > 200 || auth.length > 100) return null;
  return { endpoint: s.endpoint, keys: { p256dh, auth } };
}

function vapidOf(env: Env): Vapid {
  return { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT };
}

function cors(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
  return allowed.includes(origin)
    ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' }
    : {};
}

function json(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

/** 通知の中身。日付・時は購読者のタイムゾーンで決める(タップが日付をまたいでもその日を開く) */
export function message(kind: Kind, tz: string, at: number, test = false) {
  const dateKey = dateKeyIn(tz, at);
  if (kind === 'hourly') return { type: 'hourly', dateKey, hour: Number(hourKeyIn(tz, at).slice(11)), test, url: './' };
  return { type: 'daily', dateKey, test, url: `./#day-${dateKey}` };
}

async function deliver(env: Env, row: Row, kind: Kind, at: number, test = false): Promise<boolean> {
  const sub = { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } };
  // 声かけは古くなると意味がないので短く、まとめは6時間
  const ttl = test ? 300 : kind === 'hourly' ? 20 * 60 : 6 * 3600;
  try {
    const r = await sendPush(sub, message(kind, row.tz, at, test), vapidOf(env), { ttl });
    if (r.gone) await env.DB.prepare('DELETE FROM subs WHERE endpoint = ?').bind(row.endpoint).run();
    else if (!r.ok) console.warn('push failed', r.status, r.body);
    return r.ok;
  } catch (e) {
    console.warn('push error', e);
    return false;
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const h = cors(req, env);
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    if (req.method === 'GET' && url.pathname === '/health') return json({ ok: true, publicKey: env.VAPID_PUBLIC_KEY }, 200, h);
    if (req.method !== 'POST') return json({ error: 'not found' }, 404, h);
    if (!h['Access-Control-Allow-Origin']) return json({ error: 'origin not allowed' }, 403, h);

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return json({ error: 'bad json' }, 400, h);
    }
    const now = Date.now();

    if (url.pathname === '/subscribe') {
      const sub = parseSubscription(body.subscription);
      if (!sub) return json({ error: 'bad subscription' }, 400, h);
      if (!isValidTime(body.time)) return json({ error: 'bad time' }, 400, h);
      if (!isValidTimeZone(body.tz)) return json({ error: 'bad tz' }, 400, h);
      const daily = body.daily !== false; // 省略時はオン(以前のクライアントとの互換)
      const hourly = body.hourly === true;
      const from = body.from ?? 9;
      const to = body.to ?? 21;
      if (!isValidHour(from) || !isValidHour(to) || from > to) return json({ error: 'bad hours' }, 400, h);
      if (!daily && !hourly) {
        await env.DB.prepare('DELETE FROM subs WHERE endpoint = ?').bind(sub.endpoint).run();
        return json({ ok: true, nextAt: null, hourlyAt: null }, 200, h);
      }
      const nextAt = daily ? nextOccurrence(body.time, body.tz, now) : null;
      const hourlyAt = hourly ? nextHourly(from, to, body.tz, now) : null;
      await env.DB.prepare(
        `INSERT INTO subs (endpoint, p256dh, auth, tz, time, next_at, h_from, h_to, hourly_at, last_shot, last_test, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
         ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, tz = excluded.tz, time = excluded.time,
           next_at = excluded.next_at, h_from = excluded.h_from, h_to = excluded.h_to, hourly_at = excluded.hourly_at`,
      ).bind(sub.endpoint, sub.keys.p256dh, sub.keys.auth, body.tz, body.time, nextAt, from, to, hourlyAt, now).run();
      return json({ ok: true, nextAt, hourlyAt }, 200, h);
    }

    if (url.pathname === '/shot') {
      if (!isPushEndpoint(body.endpoint)) return json({ error: 'bad endpoint' }, 400, h);
      await env.DB.prepare('UPDATE subs SET last_shot = ? WHERE endpoint = ?').bind(now, body.endpoint).run();
      return json({ ok: true }, 200, h);
    }

    if (url.pathname === '/unsubscribe') {
      if (typeof body.endpoint !== 'string') return json({ error: 'bad endpoint' }, 400, h);
      await env.DB.prepare('DELETE FROM subs WHERE endpoint = ?').bind(body.endpoint).run();
      return json({ ok: true }, 200, h);
    }

    if (url.pathname === '/test') {
      const row = typeof body.endpoint === 'string'
        ? await env.DB.prepare('SELECT * FROM subs WHERE endpoint = ?').bind(body.endpoint).first<Row>()
        : null;
      if (!row) return json({ error: 'not subscribed' }, 404, h);
      if (now - row.last_test < 60_000) return json({ error: 'too many requests' }, 429, h);
      await env.DB.prepare('UPDATE subs SET last_test = ? WHERE endpoint = ?').bind(now, row.endpoint).run();
      const kind: Kind = body.kind === 'hourly' ? 'hourly' : 'daily';
      const ok = await deliver(env, row, kind, now, true);
      return json({ ok }, ok ? 200 : 502, h);
    }

    return json({ error: 'not found' }, 404, h);
  },

  async scheduled(_ev: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runDue(env, Date.now()));
  },
};

/**
 * 時刻が来た購読者に送り、次の時刻を進める。送れなくても先へ進める(同じ回を何度も送らない)。
 *   まとめ: 6時間以上遅れた分(サーバー停止明けなど)は送らない
 *   声かけ: 20分以上遅れた分は送らない。その時間にもう撮っていれば送らない
 */
export async function runDue(env: Env, now: number): Promise<{ daily: number; hourly: number }> {
  const sent = { daily: 0, hourly: 0 };
  const { results } = await env.DB.prepare(
    'SELECT * FROM subs WHERE next_at <= ?1 OR hourly_at <= ?1 ORDER BY MIN(IFNULL(next_at, ?2), IFNULL(hourly_at, ?2)) LIMIT ?3',
  ).bind(now, Number.MAX_SAFE_INTEGER, BATCH).all<Row>();
  for (const row of results) {
    if (row.next_at != null && row.next_at <= now) {
      await env.DB.prepare('UPDATE subs SET next_at = ? WHERE endpoint = ?').bind(nextOccurrence(row.time, row.tz, now), row.endpoint).run();
      if (now - row.next_at < 6 * 3600_000 && (await deliver(env, row, 'daily', now))) sent.daily++;
    }
    if (row.hourly_at != null && row.hourly_at <= now) {
      const at = row.hourly_at;
      await env.DB.prepare('UPDATE subs SET hourly_at = ? WHERE endpoint = ?').bind(nextHourly(row.h_from, row.h_to, row.tz, now), row.endpoint).run();
      const shotThisHour = row.last_shot > 0 && hourKeyIn(row.tz, row.last_shot) === hourKeyIn(row.tz, at);
      if (now - at < 20 * 60_000 && !shotThisHour && (await deliver(env, row, 'hourly', at))) sent.hourly++;
    }
  }
  return sent;
}

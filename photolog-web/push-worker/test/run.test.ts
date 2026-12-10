import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker, { runDue, type Env } from '../src/index.ts';

/** D1 の代わり(このテストで使う SQL だけ解釈する小さな偽物) */
function fakeDb() {
  const rows = new Map<string, Record<string, unknown>>();
  const db = {
    rows,
    prepare(sql: string) {
      let args: unknown[] = [];
      const stmt = {
        bind(...a: unknown[]) { args = a; return stmt; },
        async run() {
          if (sql.startsWith('INSERT INTO subs')) {
            const [endpoint, p256dh, auth, tz, time, next_at, h_from, h_to, hourly_at, created_at] = args;
            const old = rows.get(endpoint as string);
            rows.set(endpoint as string, { last_shot: 0, last_test: 0, ...old, endpoint, p256dh, auth, tz, time, next_at, h_from, h_to, hourly_at, created_at: old?.created_at ?? created_at });
          } else if (sql.startsWith('DELETE')) rows.delete(args[0] as string);
          else if (sql.startsWith('UPDATE subs SET')) {
            const col = /SET (\w+) =/.exec(sql)![1];
            const r = rows.get(args[1] as string);
            if (r) r[col] = args[0];
          } else throw new Error('unexpected ' + sql);
          return {};
        },
        async first() { return rows.get(args[0] as string) ?? null; },
        async all() {
          const now = args[0] as number;
          return { results: [...rows.values()].filter((r) => (r.next_at != null && (r.next_at as number) <= now) || (r.hourly_at != null && (r.hourly_at as number) <= now)).map((r) => ({ ...r })) };
        },
      };
      return stmt;
    },
  };
  return db;
}

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc';
// 公開鍵・auth は RFC 8291 の例の値(暗号化が通れば何でもよい)
const SUB = { endpoint: ENDPOINT, keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } };

async function setup() {
  const kp = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey('jwk', kp.privateKey)) as JsonWebKey;
  const raw = new Uint8Array((await crypto.subtle.exportKey('raw', kp.publicKey)) as ArrayBuffer);
  const b64u = (b: Uint8Array) => Buffer.from(b).toString('base64url');
  const db = fakeDb();
  const env = { DB: db, VAPID_PUBLIC_KEY: b64u(raw), VAPID_PRIVATE_KEY: jwk.d!, VAPID_SUBJECT: 'mailto:test@example.com', ALLOWED_ORIGINS: 'https://app.example' } as unknown as Env;
  const sent: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => { sent.push(`${url} TTL=${(init.headers as Record<string, string>).TTL}`); return new Response('', { status: 201 }); }) as typeof fetch;
  const call = (path: string, body: unknown) => worker.fetch(new Request('https://w.example' + path, { method: 'POST', headers: { Origin: 'https://app.example', 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env);
  return { db, env, sent, call, restore: () => { globalThis.fetch = realFetch; } };
}

test('両方オンで登録 → 声かけは撮っていない時間だけ、まとめは毎日', async () => {
  const t = await setup();
  try {
    const realNow = Date.now;
    let now = Date.UTC(2026, 11, 10, 5, 10); // 東京 14:10
    Date.now = () => now;
    try {
      const r = await t.call('/subscribe', { subscription: SUB, tz: 'Asia/Tokyo', time: '21:00', daily: true, hourly: true });
      const j = (await r.json()) as { nextAt: number; hourlyAt: number };
      assert.equal(j.hourlyAt, Date.UTC(2026, 11, 10, 5, 30));
      assert.equal(j.nextAt, Date.UTC(2026, 11, 10, 12, 0));

      // 14:20 に撮影 → 14:30 の声かけは送らない
      now = Date.UTC(2026, 11, 10, 5, 20);
      assert.equal((await t.call('/shot', { endpoint: ENDPOINT })).status, 200);
      assert.deepEqual(await runDue(t.env, Date.UTC(2026, 11, 10, 5, 30)), { daily: 0, hourly: 0 });
      assert.equal(t.db.rows.get(ENDPOINT)!.hourly_at, Date.UTC(2026, 11, 10, 6, 30));

      // 15時台は撮っていない → 15:30 に送る(TTL 20分)
      assert.deepEqual(await runDue(t.env, Date.UTC(2026, 11, 10, 6, 30)), { daily: 0, hourly: 1 });
      assert.match(t.sent.at(-1)!, /TTL=1200$/);

      // 21:00 はまとめ(21:30 の声かけはまだ)
      assert.deepEqual(await runDue(t.env, Date.UTC(2026, 11, 10, 12, 0)), { daily: 1, hourly: 0 });
      assert.match(t.sent.at(-1)!, /TTL=21600$/);
      // サーバーが止まっていて 21:30 の声かけを 1時間後に拾った → 送らずに翌朝へ
      t.db.rows.get(ENDPOINT)!.hourly_at = Date.UTC(2026, 11, 10, 12, 30);
      assert.deepEqual(await runDue(t.env, Date.UTC(2026, 11, 10, 13, 31)), { daily: 0, hourly: 0 });
      assert.equal(t.db.rows.get(ENDPOINT)!.hourly_at, Date.UTC(2026, 11, 11, 0, 30));
    } finally {
      Date.now = realNow;
    }
  } finally {
    t.restore();
  }
});

test('声かけだけ / 両方オフで削除 / 入力チェック', async () => {
  const t = await setup();
  try {
    const r = await t.call('/subscribe', { subscription: SUB, tz: 'Asia/Tokyo', time: '21:00', daily: false, hourly: true, from: 10, to: 18 });
    const j = (await r.json()) as { nextAt: number | null; hourlyAt: number };
    assert.equal(j.nextAt, null);
    assert.equal(t.db.rows.get(ENDPOINT)!.h_from, 10);
    assert.equal((await t.call('/subscribe', { subscription: SUB, tz: 'Asia/Tokyo', time: '21:00', hourly: true, from: 20, to: 8 })).status, 400);
    assert.equal((await t.call('/shot', { endpoint: 'https://evil.example/x' })).status, 400);
    await t.call('/subscribe', { subscription: SUB, tz: 'Asia/Tokyo', time: '21:00', daily: false, hourly: false });
    assert.equal(t.db.rows.size, 0);
  } finally {
    t.restore();
  }
});

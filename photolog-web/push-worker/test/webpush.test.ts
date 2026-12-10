import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { test } from 'node:test';
// @ts-expect-error 型定義なし(テスト専用。別実装で復号して突き合わせる)
import ece from 'http_ece';
import { b64urlDecode, b64urlEncode } from '../src/b64.ts';
import { encryptPayload, sendPush, vapidAuthorization } from '../src/webpush.ts';

function makeSubscriber() {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = crypto.randomBytes(16);
  return {
    ecdh,
    sub: {
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: auth.toString('base64url') },
    },
  };
}

test('RFC 8291 の暗号文を別実装(http_ece)で復号できる', async () => {
  const { ecdh, sub } = makeSubscriber();
  const text = JSON.stringify({ type: 'daily', dateKey: '2026-12-10', url: './#day-2026-12-10', note: '日本語も' });
  const body = await encryptPayload(sub, new TextEncoder().encode(text));
  const plain = ece.decrypt(Buffer.from(body), { version: 'aes128gcm', privateKey: ecdh, authSecret: sub.keys.auth });
  assert.equal(plain.toString('utf8'), text);
  // ヘッダー: salt16 + rs4 + idlen1 + 送信者公開鍵65
  assert.equal(new DataView(body.buffer).getUint32(16), 4096);
  assert.equal(body[20], 65);
});

test('RFC 8291 付録 A のテストベクタと一致する', async () => {
  // https://www.rfc-editor.org/rfc/rfc8291#appendix-A
  const asPriv = 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw';
  const asPub = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
  const uaPub = 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4';
  const auth = 'BTBZMqHH6r4Tts7J_aSIgg';
  const salt = 'DGv6ra1nlYgDCS1FRnbzlw';
  const expected = 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN';
  const pub = b64urlDecode(asPub);
  const privateKey = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d: asPriv, x: b64urlEncode(pub.slice(1, 33)), y: b64urlEncode(pub.slice(33)) }, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const publicKey = await crypto.subtle.importKey('raw', pub, { name: 'ECDH', namedCurve: 'P-256' }, true, []);
  const body = await encryptPayload(
    { endpoint: 'https://example', keys: { p256dh: uaPub, auth } },
    new TextEncoder().encode('When I grow up, I want to be a watermelon'),
    { salt: b64urlDecode(salt), senderKeys: { privateKey, publicKey } },
  );
  assert.equal(b64urlEncode(body), expected);
});

test('VAPID の JWT が公開鍵で検証でき、aud は endpoint のオリジン', async () => {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publicKey = b64urlEncode(await crypto.subtle.exportKey('raw', kp.publicKey));
  const { d } = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const now = Date.UTC(2026, 11, 10);
  const h = await vapidAuthorization('https://web.push.apple.com/abc/def', { publicKey, privateKey: d!, subject: 'https://example.com' }, now);
  const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h);
  assert.ok(m);
  assert.equal(m[4], publicKey);
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, kp.publicKey, b64urlDecode(m[3]), new TextEncoder().encode(`${m[1]}.${m[2]}`));
  assert.ok(ok);
  const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(m[2])));
  assert.deepEqual(claims, { aud: 'https://web.push.apple.com', exp: now / 1000 + 12 * 3600, sub: 'https://example.com' });
});

test('sendPush のヘッダーと 410 の扱い', async () => {
  const { sub } = makeSubscriber();
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
  const vapid = { publicKey: b64urlEncode(await crypto.subtle.exportKey('raw', kp.publicKey)), privateKey: (await crypto.subtle.exportKey('jwk', kp.privateKey)).d!, subject: 'https://example.com' };
  let seen: RequestInit | undefined;
  const fetcher = (async (_u: string, init: RequestInit) => { seen = init; return new Response('gone', { status: 410 }); }) as unknown as typeof fetch;
  const r = await sendPush(sub, { a: 1 }, vapid, { fetcher, ttl: 60 });
  assert.equal(r.gone, true);
  const hd = seen!.headers as Record<string, string>;
  assert.equal(hd['Content-Encoding'], 'aes128gcm');
  assert.equal(hd.TTL, '60');
  assert.match(hd.Authorization, /^vapid t=/);
});

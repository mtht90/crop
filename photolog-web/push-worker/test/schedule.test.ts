import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dateKeyIn, isValidTime, isValidTimeZone, nextOccurrence } from '../src/schedule.ts';

test('東京 21:00: 当日まだなら当日、過ぎていれば翌日', () => {
  const before = Date.UTC(2026, 11, 10, 11, 0); // 東京 20:00
  assert.equal(nextOccurrence('21:00', 'Asia/Tokyo', before), Date.UTC(2026, 11, 10, 12, 0));
  const after = Date.UTC(2026, 11, 10, 12, 0); // ちょうど 21:00 → 翌日
  assert.equal(nextOccurrence('21:00', 'Asia/Tokyo', after), Date.UTC(2026, 11, 11, 12, 0));
});

test('UTC では日付が前日でも、東京の日付で計算する', () => {
  const now = Date.UTC(2026, 11, 9, 16, 30); // 東京 12/10 01:30
  assert.equal(nextOccurrence('07:00', 'Asia/Tokyo', now), Date.UTC(2026, 11, 9, 22, 0)); // 東京 12/10 07:00
  assert.equal(dateKeyIn('Asia/Tokyo', now), '2026-12-10');
});

test('夏時間の切り替え日(ニューヨーク)', () => {
  // 2026-03-08 に EST(-5) → EDT(-4)
  const now = Date.UTC(2026, 2, 8, 6, 0); // NY 3/8 01:00 EST
  assert.equal(nextOccurrence('21:00', 'America/New_York', now), Date.UTC(2026, 2, 9, 1, 0)); // 21:00 EDT
  const before = Date.UTC(2026, 2, 7, 12, 0);
  assert.equal(nextOccurrence('21:00', 'America/New_York', before), Date.UTC(2026, 2, 8, 2, 0)); // 21:00 EST
});

test('入力チェック', () => {
  assert.ok(isValidTime('00:00') && isValidTime('23:59'));
  assert.ok(!isValidTime('24:00') && !isValidTime('9:00') && !isValidTime(900));
  assert.ok(isValidTimeZone('Asia/Tokyo'));
  assert.ok(!isValidTimeZone('Mars/Base') && !isValidTimeZone(1));
});

// 抑揚の数値(src/lang/ja/intonation.ts の JA_INTONATION)を、お手本(reference.json)に合わせる。
//
//   npx tsx scripts/intonation/fit.ts         … いまの数値で、お手本とのずれを測る
//   npx tsx scripts/intonation/fit.ts fit     … 数値を合わせなおして表示する(コードは書きかえない)
//
// はじめの 50 文で合わせ、残りの 30 文(合わせるのに使っていない文)で確かめる。
// 比べるのは、各拍の母音の 20%・50%・80% の位置の高さ(半音)。文ごとの平均の高さは引いて、形だけを比べる。
// 文の最後の拍・疑問・「ね」「よ」・「！」の文末は、お手本の声が学習していないか、きしみ声で測れないので比べない。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JaDict } from '../../src/lang/ja/morph';
import { readJapanese } from '../../src/lang/ja/frontend';
import { parse, type Mora } from '../../src/lang/ja/kana';
import { speak } from '../../src/articulate';
import { japaneseProsody, JA_INTONATION, type JaIntonationParams, type MoraTiming } from '../../src/lang/ja/intonation';
import { fujisaki } from '../../src/prosody';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const ref = JSON.parse(readFileSync(at('./reference.json'), 'utf8'));
const dict = await JaDict.fromJson(JSON.parse(readFileSync(at('../../public/dict/ja-dict.json'), 'utf8')));
const PITCH = 48; // お手本の声(男声)に近い高さ
const HZ = 440 * Math.pow(2, (PITCH - 69) / 12);
const POS = [0.2, 0.5, 0.8];
const STEP = 0.005;

interface Sent { text: string; morae: Mora[]; tm: MoraTiming[]; dur: number; pts: { k: number; p: number; ref: number }[]; train: boolean }
const sents: Sent[] = [];
ref.forEach((r: any, idx: number) => {
  const { morae } = parse(readJapanese(r.text, dict).text);
  const u = speak(morae, { voice: 'male', pitch: PITCH, speed: 1, planOnly: true });
  const ours = morae.map((m, k) => [m, k] as const).filter(([m]) => m.kind !== 'pause');
  const theirs = r.morae.filter((m: any) => !m.pause);
  if (ours.length !== theirs.length) { console.warn('拍の数が合わないので飛ばす:', r.text); return; }
  const pts: Sent['pts'] = [];
  theirs.forEach((m: any, j: number) => {
    const [mm, k] = ours[j];
    const nx = morae[k + 1];
    if (mm.devoiced || !nx || nx.end || mm.end) return;
    m.pts.forEach((v: number | null, pi: number) => { if (v != null) pts.push({ k, p: POS[pi], ref: v }); });
  });
  sents.push({ text: r.text, morae, tm: u.timing, dur: u.duration, pts, train: idx < 50 });
});

function evalSent(s: Sent, params: Partial<JaIntonationParams>) {
  const pr = japaneseProsody(s.morae, s.tm, HZ, { params });
  const f = fujisaki(s.dur, { fb: pr.fb, alpha: pr.alpha, beta: pr.beta, gamma: pr.gamma }, pr.phrases, pr.accents, pr.micro, STEP);
  const ours = s.pts.map(({ k, p }) => {
    const t = s.tm[k];
    return 12 * Math.log2(f[Math.round((t.vowelOn + p * (t.end - t.vowelOn)) / STEP)] / 100);
  });
  const theirs = s.pts.map((q) => q.ref);
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const mo = mean(ours), mr = mean(theirs);
  let se = 0, hub = 0, so = 0, sr = 0, sor = 0;
  for (let i = 0; i < ours.length; i++) {
    const a = ours[i] - mo, b = theirs[i] - mr, d = Math.abs(a - b);
    se += d * d; hub += d < 2 ? d * d : 4 * d - 4; // 外れた点に引きずられないよう、2 半音より大きいずれは 1 乗で数える
    so += a * a; sr += b * b; sor += a * b;
  }
  return { se, hub, n: ours.length, corr: sor / Math.sqrt(so * sr) };
}

function score(params: Partial<JaIntonationParams>, train: boolean) {
  let se = 0, hub = 0, n = 0, c = 0, m = 0;
  for (const s of sents) if (s.train === train) { const e = evalSent(s, params); se += e.se; hub += e.hub; n += e.n; c += e.corr; m++; }
  return { hub: hub / n, rmse: Math.sqrt(se / n), corr: c / m, m };
}
const show = (label: string, o: ReturnType<typeof score>) =>
  console.log(`${label}: ずれ ${o.rmse.toFixed(2)} 半音、相関 ${o.corr.toFixed(3)}(${o.m} 文)`);

const P: Record<string, number> = { ...JA_INTONATION };
show('合わせる文', score(P, true));
show('確かめる文', score(P, false));

if (process.argv[2] === 'fit') {
  // お手本から決められない数値は動かさない
  const FIXED = new Set(['fbSt', 'finT2', 'qAa', 'qT1', 'neAa', 'yoAa', 'excl', 'microUp', 'microDown']);
  const keys = Object.keys(P).filter((k) => !FIXED.has(k));
  const step: Record<string, number> = Object.fromEntries(keys.map((k) => [k, Math.max(0.01, Math.abs(P[k]) * 0.25)]));
  let best = score(P, true).hub;
  // 座標ごとの探索: 良くなる向きには歩幅を広げ、だめなら縮める
  for (let it = 0; it < 40; it++) {
    for (const k of keys) {
      for (const dir of [1, -1]) {
        const old = P[k];
        P[k] = old + dir * step[k];
        if (k === 'alpha' || k === 'beta') P[k] = Math.max(0.5, P[k]);
        const e = score(P, true).hub;
        if (e < best - 1e-5) { best = e; step[k] *= 1.3; break; }
        P[k] = old;
      }
      step[k] *= 0.8;
    }
    if (Math.max(...keys.map((k) => step[k] / Math.max(0.05, Math.abs(P[k])))) < 0.01) break;
  }
  show('合わせたあと・合わせる文', score(P, true));
  show('合わせたあと・確かめる文', score(P, false));
  console.log(JSON.stringify(Object.fromEntries(Object.entries(P).map(([k, v]) => [k, +v.toFixed(4)]))));
}

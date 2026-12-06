// 小さなアニメーション基盤: 毎フレーム更新する関数を登録し、Promise で終わりを待てる。
type Job = { t0: number; dur: number; fn: (k: number) => void; done: () => void };
const jobs: Job[] = [];
const loops = new Set<(dt: number, t: number) => void>();
let now = 0;
export let speed = 1;
export function setSpeed(s: number) {
  speed = s;
}

export const ease = {
  linear: (k: number) => k,
  outCubic: (k: number) => 1 - (1 - k) ** 3,
  inOutCubic: (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2),
  outBack: (k: number) => 1 + 2.70158 * (k - 1) ** 3 + 1.70158 * (k - 1) ** 2,
  inCubic: (k: number) => k * k * k,
  outQuad: (k: number) => 1 - (1 - k) * (1 - k),
  outElastic: (k: number) => (k === 0 || k === 1 ? k : 2 ** (-10 * k) * Math.sin((k * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
};

/** dur ミリ秒かけて fn(0..1) を呼ぶ。 */
export function tween(dur: number, fn: (k: number) => void, e: (k: number) => number = ease.linear): Promise<void> {
  return new Promise((res) => {
    jobs.push({ t0: now, dur: Math.max(1, dur / speed), fn: (k) => fn(e(k)), done: res });
  });
}

export function wait(ms: number): Promise<void> {
  return tween(ms, () => {});
}

export function onFrame(fn: (dt: number, t: number) => void): () => void {
  loops.add(fn);
  return () => loops.delete(fn);
}

export function step(t: number) {
  const dt = Math.min(0.05, (t - now) / 1000 || 0);
  now = t;
  for (let i = jobs.length - 1; i >= 0; i--) {
    const j = jobs[i];
    const k = Math.min(1, (t - j.t0) / j.dur);
    j.fn(k);
    if (k >= 1) {
      jobs.splice(i, 1);
      j.done();
    }
  }
  for (const f of loops) f(dt, t / 1000);
}

export const time = () => now;

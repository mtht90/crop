export const randInt = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
export const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
export function shuffle<T>(a: T[]): T[] {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}
/** 重みつきで 1 つ選ぶ */
export function weighted<T extends string>(w: Partial<Record<T, number>>): T {
  const entries = Object.entries(w) as [T, number][];
  let x = Math.random() * entries.reduce((s, [, v]) => s + v, 0);
  for (const [k, v] of entries) { x -= v; if (x < 0) return k; }
  return entries[entries.length - 1][0];
}

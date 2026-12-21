// チップの残高(ポーカーとブラックジャックで共通)。ブラウザに保存する

export const START = 1000;
const KEY = 'cards-poker-v1'; // 名前はポーカーだけだった頃のまま(保存済みの残高を引き継ぐ)

export interface Bank {
  me: number;
  cpus: Record<string, number>;
}

export function loadBank(): Bank {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (s && typeof s.me === 'number') return { me: s.me, cpus: s.cpus ?? {} };
  } catch {
    /* 保存できない環境 */
  }
  return { me: START, cpus: {} };
}

export function saveBank(b: Bank) {
  try {
    localStorage.setItem(KEY, JSON.stringify(b));
  } catch {
    /* 保存できない環境 */
  }
}

/** 一部だけ書き換えて保存 */
export function updateBank(me: number | null, cpus: Record<string, number>) {
  const b = loadBank();
  if (me !== null) b.me = me;
  Object.assign(b.cpus, cpus);
  saveBank(b);
}

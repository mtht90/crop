// localStorage が使えない所(埋め込み表示など)でも止まらないようにする
const mem = new Map<string, string>();
export const store = {
  get(k: string): string | null {
    try { return localStorage.getItem(k); } catch { return mem.get(k) ?? null; }
  },
  set(k: string, v: string) {
    mem.set(k, v);
    try { localStorage.setItem(k, v); } catch { /* 保存できなくても遊べる */ }
  },
  remove(k: string) {
    mem.delete(k);
    try { localStorage.removeItem(k); } catch { /* 同上 */ }
  },
};

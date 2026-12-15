// 埋め込み先(サンドボックスの iframe など)で localStorage が使えないときは、メモリ上の代わりを置く
try {
  const k = '__uchikomi_probe';
  window.localStorage.setItem(k, '1');
  window.localStorage.removeItem(k);
} catch {
  const m = new Map<string, string>();
  const mem: Storage = {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
  try {
    Object.defineProperty(window, 'localStorage', { value: mem, configurable: true });
  } catch {
    /* どうしようもない */
  }
}

/** アーティファクト版(外のサイトに通信できない)として作ったか */
export const ARTIFACT = import.meta.env.MODE === 'artifact';

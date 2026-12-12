// localStorage は使えない環境(埋め込み表示など)もあるので、失敗しても止まらないようにする
export function load(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* 保存できなくても遊べる */
  }
}

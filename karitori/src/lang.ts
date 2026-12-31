// 日本語と英語。文はコードの中に日本語で書き、英語のときは en.ts の表で置きかえる
import { EN } from './en';

/** いまの言葉を決める。?lang= → 設定 → 前から遊んでいる人は日本語 → ブラウザの言葉 */
export const ENGLISH = (() => {
  const q = new URLSearchParams(location.search), l = q.get('lang'); if (l) return l === 'en'; if (q.has('test')) return false;
  try { const o = JSON.parse(localStorage.getItem('karitori.opt') ?? 'null'); if (o && Number.isFinite(o.lang)) return o.lang === 1; const was = localStorage.getItem('karitori.lang'), en = was ? was === 'en' : !Object.keys(localStorage).some((k) => k.startsWith('karitori.')) && !/^ja/i.test(navigator.language); localStorage.setItem('karitori.lang', en ? 'en' : 'ja'); return en; } catch { return !/^ja/i.test(navigator.language); /* 保存できない環境 */ }
})();
document.documentElement.lang = ENGLISH ? 'en' : 'ja';

const JP = /[ぁ-んァ-ヶ一-龠々]/, HOLE = 0xe000, ONE = 0xe100, kept = new WeakMap<object, string>(), words = new Map<string, string>(); /** 訳がない文(確認用) */ export const missing = new Set<string>();
/** 札(< >)と引用符のあいだの文を、1つずつ訳す。値の入る所は {0} {1} と数え、{0:one|many} は 1 のときと、それ以外 */
function turn(s: string) {
  return s.replace(/[^<>"]+/g, (m) => {
    if (!JP.test(m)) return m; const head = /^\s*/.exec(m)![0], tail = /\s*$/.exec(m)![0], at: number[] = [], k = m.trim().replace(/[\ue000-\ue0ff]/g, (c) => `{${at.push(c.charCodeAt(0) - HOLE) - 1}}`), e = EN[k];
    if (e === undefined) { missing.add(k); return m; }
    return head + e.replace(/\{(\d)(?::([^|}]*)\|([^}]*))?\}/g, (_, d, a, b) => (a === undefined ? String.fromCharCode(HOLE + at[+d]) : String.fromCharCode(ONE + at[+d]) + a + '\ue200' + b + '\ue201')) + tail;
  });
}
/** tr`あと${n}日` か、tr('文') */
export function tr(s: TemplateStringsArray | string, ...v: unknown[]): string {
  if (typeof s === 'string') { if (!ENGLISH) return s; let r = words.get(s); if (r === undefined) words.set(s, (r = turn(s))); return r; }
  if (!ENGLISH) return s.reduce((a, t, i) => a + v[i - 1] + t);
  let t = kept.get(s); if (t === undefined) kept.set(s, (t = turn(s.reduce((a, q, i) => a + String.fromCharCode(HOLE + i - 1) + q))));
  return t.replace(/[\ue100-\ue1ff]([^\ue200]*)\ue200([^\ue201]*)\ue201|[\ue000-\ue0ff]/g, (c, a, b) => { const i = c.charCodeAt(0); return i >= ONE ? (String(v[i - ONE]) === '1' ? a : b) : String(v[i - HOLE]); });
}

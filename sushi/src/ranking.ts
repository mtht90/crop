// みんなのランキング(Cloudflare Pages Functions + D1)
// pages.dev と Render(onrender.com)は自分のサイトの /api を使う(Render は pages.dev へ中継する)
// ほかの場所(GitHub Pages・Netlify)からは pages.dev の API を呼ぶ
const SAME = /(^|\.)sushi-sabaki\.pages\.dev$|\.onrender\.com$/.test(location.hostname) || location.port === '8788' || location.port === '10000';
const API = SAME ? '/api/scores' : 'https://sushi-sabaki.pages.dev/api/scores';
const PID_KEY = 'sushi-sabaki-pid';
const NAME_KEY = 'sushi-sabaki-name';

export interface Row {
  rank: number;
  name: string;
  score: number;
  level: number;
  combo: number;
  me: boolean;
}
export interface Board {
  list: Row[];
  me: { rank: number; score: number; name: string } | null;
  total: number;
  best?: boolean;
}

export function pid(): string {
  let id = localStorage.getItem(PID_KEY);
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(PID_KEY, id);
  }
  return id;
}

export const getName = (): string => localStorage.getItem(NAME_KEY) ?? '';
export function setName(n: string): string {
  const s = [...n.normalize('NFKC').replace(/[\p{C}<>&"'`\\]/gu, '').trim()].slice(0, 10).join('');
  if (s) localStorage.setItem(NAME_KEY, s);
  return s;
}

async function call(init?: RequestInit, query = ''): Promise<Board | null> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(API + query, { ...init, signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    return (await r.json()) as Board;
  } catch {
    return null; // オフライン・つながらない場所(アーティファクトなど)では静かにあきらめる
  }
}

export const fetchBoard = (): Promise<Board | null> => call(undefined, `?pid=${encodeURIComponent(pid())}`);

export interface Entry {
  score: number;
  level: number;
  combo: number;
  served: number;
  ms: number;
}
export function submit(e: Entry, name = getName()): Promise<Board | null> {
  if (!name) return Promise.resolve(null);
  return call({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pid: pid(), name, ...e }) });
}

// 名前だけ変える(点は 0 で送る。ベストは残る)
export const rename = (name: string): Promise<Board | null> => submit({ score: 0, level: 1, combo: 0, served: 0, ms: 0 }, name);

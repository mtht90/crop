// 日本語の形態素解析: 文を語に分け、それぞれの読み・発音・品詞・アクセント型を辞書から引く。
//
// しくみは MeCab と同じ「コスト最小のラティス探索」(Kudo ほか 2004):
// 文のどの位置から、どの語が始まりうるかを全部並べ(ラティス)、
// 語そのもののコスト(使われにくさ)+ 前の語との連接コスト(品詞のつながりやすさ)の合計が最小になる並びを、
// 動的計画法(ビタビ)で選ぶ。辞書は NAIST Japanese Dictionary(Open JTalk 版、BSD ライセンス)。
// 漢字まじりの文はもちろん、ひらがなだけ・カタカナだけで書いた語も、読みの索引で引けるようにしてある。

export interface Token {
  surface: string;
  /** 品詞・細分類 1〜3・活用型・活用形 */
  pos: string; pos1: string; pos2: string; pos3: string; ctype: string; cform: string;
  /** 読み(カタカナ)と発音(のばす音を「ー」で書いたもの) */
  reading: string;
  pron: string;
  /** アクセント型(核の位置、0 = 平板)と拍の数 */
  acc: number;
  mora: number;
  /** アクセント結合の規則(Open JTalk の形式) */
  rule: string;
  /** 辞書にない語 */
  unknown?: boolean;
  /** 前の語とは別のアクセント句にする */
  separate?: boolean;
}

export interface DictJson {
  format: number;
  pos: string[];
  rules: string[];
  entries: string;
  readingIndex: string;
  matrix: { nR: number; nL: number; data: string };
}

const toHira = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const toKata = (s: string) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

async function gunzip(b64: string): Promise<ArrayBuffer> {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const ds = new DecompressionStream('gzip');
  const stream = new Blob([bin]).stream().pipeThrough(ds);
  return await new Response(stream).arrayBuffer();
}

/** 半角の英数字・記号を全角に(辞書の書き方に合わせる) */
export function normalizeForDict(s: string): string {
  return s.normalize('NFKC').replace(/[!-~]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).replace(/ /g, '　');
}

const MAX_LEN = 24; // 1 語のいちばん長い表記(文字)
const READING_PENALTY = 900; // 漢字で書く語を、かなで書いたときの追加コスト
const KATA_UNK = /[ァ-ヶー]/;
const KANJI = /[㐀-鿿豈-﫿々〆ヶ]/;

interface LNode {
  start: number; end: number;
  id: number; cost: number;
  line: number; // 辞書の行(−1 = 辞書にない)
  unk?: { surface: string; pron: string; pos: string };
  best: number; prev: LNode | null;
}

export class JaDict {
  private lines: string[] = [];
  private keys: string[] = [];
  private rIndex!: Int32Array;
  private rKeys: string[] = [];
  private matrix!: Int16Array;
  private nL = 0;
  private pos: string[] = [];
  private rules: string[] = [];
  private nounId = 0;
  private symbolId = 0;

  static async load(url: string): Promise<JaDict> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return JaDict.fromJson((await res.json()) as DictJson);
  }

  static async fromJson(json: DictJson): Promise<JaDict> {
    const d = new JaDict();
    const [ent, ri, mat] = await Promise.all([gunzip(json.entries), gunzip(json.readingIndex), gunzip(json.matrix.data)]);
    d.lines = new TextDecoder().decode(ent).split('\n');
    d.keys = d.lines.map((l) => l.slice(0, l.indexOf('\t')));
    d.rIndex = new Int32Array(ri);
    d.rKeys = Array.from(d.rIndex, (i) => toHira(d.field(i, 3)));
    d.matrix = new Int16Array(mat);
    d.nL = json.matrix.nL;
    d.pos = json.pos;
    d.rules = json.rules;
    d.nounId = d.pos.findIndex((p) => p.startsWith('名詞,一般,'));
    d.symbolId = d.pos.findIndex((p) => p.startsWith('記号,一般,'));
    return d;
  }

  private field(line: number, k: number): string {
    return this.lines[line].split('\t')[k];
  }

  /** 並べた鍵の中から key と同じものの範囲 [lo, hi) を探す */
  private static range(keys: string[], key: string): [number, number] {
    let lo = 0, hi = keys.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (keys[m] < key) lo = m + 1; else hi = m; }
    const a = lo;
    hi = keys.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (keys[m] <= key) lo = m + 1; else hi = m; }
    return [a, lo];
  }

  private conn(rightOfPrev: number, leftOfNext: number) {
    return this.matrix[rightOfPrev * this.nL + leftOfNext];
  }

  /** 文を語に分ける */
  analyze(input: string): Token[] {
    const s = [...normalizeForDict(input)];
    const n = s.length;
    const starts: LNode[][] = Array.from({ length: n + 1 }, () => []);
    for (let i = 0; i < n; i++) {
      let found = false;
      for (let len = 1; len <= Math.min(MAX_LEN, n - i); len++) {
        const sub = s.slice(i, i + len).join('');
        // 表記で引く
        const [a, b] = JaDict.range(this.keys, sub);
        const surfIds = new Set<number>();
        for (let k = a; k < b; k++) {
          const p = this.lines[k].split('\t');
          starts[i].push({ start: i, end: i + len, id: +p[1], cost: +p[2], line: k, best: Infinity, prev: null });
          surfIds.add(+p[1]);
          found = true;
        }
        // かなで書いた語は、読みでも引く(漢字で書く語にも当たる)
        if (len >= 2 && /^[ぁ-ゖァ-ヶー]+$/.test(sub)) { // 1 文字のかなは、表記どおりの語(助詞など)として読む
          const [c, d] = JaDict.range(this.rKeys, toHira(sub));
          for (let k = c; k < d; k++) {
            const line = this.rIndex[k];
            if (this.keys[line] === sub) continue; // 表記で引いたものと同じ
            const p = this.lines[line].split('\t');
            // そのかな書きの語が同じ品詞で辞書にあれば、そちらを使う(「ちょっと」を「一寸」のアクセントで読まない)
            if (surfIds.has(+p[1])) continue;
            starts[i].push({ start: i, end: i + len, id: +p[1], cost: +p[2] + READING_PENALTY, line, best: Infinity, prev: null });
            found = true;
          }
        }
      }
      // 辞書にない語: カタカナの続き(外来語)はひとまとめに、それ以外は 1 文字ずつ
      if (KATA_UNK.test(s[i]) && (i === 0 || !KATA_UNK.test(s[i - 1]))) {
        let j = i;
        while (j < n && KATA_UNK.test(s[j])) j++;
        const sur = s.slice(i, j).join('');
        starts[i].push({ start: i, end: j, id: this.nounId, cost: 4000 + 200 * (j - i), line: -1, unk: { surface: sur, pron: sur, pos: '名詞' }, best: Infinity, prev: null });
      }
      const ch = s[i];
      const isKana = /[ぁ-ゖァ-ヶー]/.test(ch);
      const sym = !isKana && !KANJI.test(ch);
      starts[i].push({
        start: i, end: i + 1, id: sym ? this.symbolId : this.nounId, cost: found ? 30000 : sym ? 2000 : 12000, line: -1,
        unk: { surface: ch, pron: isKana ? toKata(ch) : '', pos: sym ? '記号' : '名詞' }, best: Infinity, prev: null,
      });
    }
    // ビタビ
    const bos: LNode = { start: 0, end: 0, id: 0, cost: 0, line: -1, best: 0, prev: null };
    const ends: LNode[][] = Array.from({ length: n + 1 }, () => []);
    ends[0].push(bos);
    for (let i = 0; i < n; i++) {
      if (!ends[i].length) continue;
      for (const node of starts[i]) {
        let best = Infinity, from: LNode | null = null;
        for (const p of ends[i]) {
          const c = p.best + this.conn(p.id, node.id);
          if (c < best) { best = c; from = p; }
        }
        node.best = best + node.cost;
        node.prev = from;
        ends[node.end].push(node);
      }
    }
    let last: LNode | null = null, best = Infinity;
    for (const p of ends[n]) {
      const c = p.best + this.conn(p.id, 0);
      if (c < best) { best = c; last = p; }
    }
    const path: LNode[] = [];
    for (let p = last; p && p !== bos; p = p.prev) path.push(p);
    path.reverse();
    return path.flatMap((node) => this.toTokens(node, s.slice(node.start, node.end).join('')));
  }

  /** 辞書の 1 項目が「アリガトー:ゴザイマス」のように何語かをつないだものなら、語ごとに分ける(2 語目からは別の句) */
  private toTokens(node: LNode, surface: string): Token[] {
    const t = this.toToken(node, surface);
    if (!t.pron.includes(':')) return [t];
    const prons = t.pron.split(':'), reads = t.reading.split(':');
    const accs = (node.line >= 0 ? this.lines[node.line].split('\t')[5] : '').split(':');
    return prons.map((pr, k) => {
      const [a, b] = (accs[k] ?? '0/*').split('/');
      return {
        ...t, surface: k === 0 ? surface : '', reading: reads[k] ?? pr, pron: pr,
        acc: a === '*' || a === undefined ? 0 : +a, mora: b === undefined || b === '*' || isNaN(+b) ? countMora(pr) : +b,
        separate: k > 0,
      };
    });
  }

  private toToken(node: LNode, surface: string): Token {
    if (node.line < 0) {
      const u = node.unk!;
      const posF = (this.pos[node.id] || u.pos).split(',');
      const pron = u.pron;
      return {
        surface, pos: u.pos, pos1: u.pos === '記号' ? '一般' : '一般', pos2: '*', pos3: '*', ctype: posF[4] ?? '*', cform: posF[5] ?? '*',
        reading: pron, pron, acc: 0, mora: countMora(pron), rule: '*', unknown: true,
      };
    }
    const p = this.lines[node.line].split('\t');
    const [pos, pos1, pos2, pos3, ctype, cform] = this.pos[+p[1]].split(',');
    const reading = p[3];
    const pron = p[4] || reading;
    const [a, b] = p[5].split('/');
    return {
      surface, pos, pos1, pos2, pos3, ctype, cform, reading, pron,
      acc: a === '*' ? 0 : parseInt(a), mora: b === undefined || b === '*' || isNaN(+b) ? countMora(pron) : +b,
      rule: this.rules[+p[6]],
    };
  }
}

const SMALL = /[ァィゥェォャュョヮぁぃぅぇぉゃゅょゎ]/;
/** カタカナの拍の数(小さい「ャ」などは前の拍の一部。「ー」「ッ」「ン」は 1 拍) */
export function countMora(kana: string): number {
  let n = 0;
  for (const c of kana) if (/[ァ-ヶぁ-ゖー]/.test(c) && !SMALL.test(c)) n++;
  return n;
}
/** カタカナを拍ごとに分ける */
export function splitMora(kana: string): string[] {
  const out: string[] = [];
  for (const c of kana) {
    if (!/[ァ-ヶぁ-ゖー]/.test(c)) continue;
    if (SMALL.test(c) && out.length) out[out.length - 1] += c;
    else out.push(c);
  }
  return out;
}

// ひとこと — 名言をホーム画面・ロック画面に届けるウィジェット(Scriptable 用)
//
// 名言は2種類: いやし(疲れたときに。休んでいい・大丈夫)/ げんき(背中を押す)。
// ふだんは時間帯で出し分ける: 朝(5〜11時)は げんき、夕方〜夜(18〜4時)は いやし、昼はどちらも。
//
// ウィジェットの「Parameter」で切り替え(「,」で組み合わせられる。例: day,いやし):
//   空 … 1時間ごとに変わる / day … 1日ごとに変わる(時間帯の出し分けはしない)
//   いやし(iyashi)… いやしだけ / げんき(genki)… げんきだけ / まぜ(mix)… 時間帯にかかわらず両方
// 名言は GitHub Pages の quotes.json から読み、読めないときは前回の分を使う。
//
// 見切れ対策:
//   1. 名言の長さとウィジェットの大きさから、収まるいちばん大きい文字サイズを選ぶ
//   2. いちばん小さい文字でも収まらない名言は、そのサイズでは飛ばして次の名言にする
//   3. 念のため iOS の自動縮小(minimumScaleFactor)もかけておく。途中で「…」と切らない

const DATA_URL = "https://mtht90.github.io/crop/hitokoto/quotes.json";
const CACHE_FILE = "hitokoto-quotes.json";

// ---------- 書体 ----------
// 名言は「さつき源代明朝」(フリーフォント・SIL OFL 1.1)。入っていなければ iOS が別の書体で代わりに出す。
const QUOTE_FONT = "SatsukiGendaiMincho-M";
const F = {
  quote: (s) => new Font(QUOTE_FONT, s),
  who: (s) => new Font("HiraginoSans-W6", s),
  sub: (s) => new Font("HiraginoSans-W3", s),
  num: (s) => new Font("Menlo-Regular", s),
};

// ---------- 色(辞書カード風。ライト/ダークで自動切り替え) ----------
const PAPER = Color.dynamic(new Color("#f5f0e6"), new Color("#1b1a17"));
const INK = Color.dynamic(new Color("#23201c"), new Color("#ece6d8"));
const SUB = Color.dynamic(new Color("#8a8378"), new Color("#8f887c"));
const ACCENT = {
  げんき: Color.dynamic(new Color("#c2412d"), new Color("#ef8a72")), // 朱
  いやし: Color.dynamic(new Color("#2b4c7e"), new Color("#86a8e0")), // 藍
};
const accentOf = (q) => ACCENT[q.mood] || ACCENT.げんき;

// 時間帯でどちらを出すか(null は両方)
function moodFor(date, mode, force) {
  if (force) return force;
  if (mode === "day") return null;
  const h = date.getHours();
  if (h >= 5 && h < 12) return "げんき";
  if (h >= 18 || h < 5) return "いやし";
  return null;
}

// ---------- 大きさごとの「名言を置ける箱」と、試す文字サイズ ----------
// 箱はいちばん小さい iPhone(SE: 小148×148 / 中321×148 / 大321×324)から余白・見出し・名前の行を
// 引いた控えめな値(pt)。大きい iPhone では少し余裕が出る。
const LAYOUT = {
  small:                { w: 120, h: 92,  sizes: [22, 20, 18, 17, 16, 15, 14, 13, 12] },
  medium:               { w: 282, h: 90,  sizes: [28, 26, 24, 22, 20, 19, 18, 17, 16, 15, 14] },
  large:                { w: 282, h: 194, sizes: [38, 34, 32, 30, 28, 26, 24, 22, 21, 20, 19, 18, 17, 16] },
  extraLarge:           { w: 600, h: 210, sizes: [32, 30, 28, 26, 24, 22, 20, 18] },
  accessoryRectangular: { w: 138, h: 41,  sizes: [15, 14, 13, 12, 11] },
  accessoryCircular:    { w: 54,  h: 42,  sizes: [14, 13, 12, 11, 10] },
  accessoryInline:      { w: 230, h: 16,  sizes: [12] },
};
const LINE_HEIGHT = 1.32; // 行の高さ(文字サイズに対する倍率)。明朝はやや広めに見積もる

// 文字の幅(文字サイズを1として): 半角は約0.55、全角は1
function charWidth(ch) {
  return /[\u0000-ÿ｡-ﾟ]/.test(ch) ? 0.56 : 1;
}

// 行頭に来てはいけない文字(禁則)。これが行頭に来そうなときは、前の1字といっしょに次の行へ送られる
const NO_START = "、。,.)」』】〕〉》!?ーっゃゅょァィゥェォッャュョぁぃぅぇぉ…・:;";
// 行末に来てはいけない文字(開きかっこ)。これが行末に来そうなときも次の行へ送られる
const NO_END = "「『(【〔〈《“";

// size の文字で、幅 w に何行で収まるかを数える(英単語は途中で切らない)
function countLines(text, size, w) {
  const limit = w * 0.92; // 余白ぶん控えめに
  let lines = 1, x = 0;
  const tokens = text.match(/[A-Za-z0-9'’.,!?\-]+ ?|./gu) || [];
  let prevW = 0, prevT = "";
  for (const t of tokens) {
    let tw = 0;
    for (const ch of t) tw += charWidth(ch) * size;
    if (x + tw > limit && x > 0) {
      lines++;
      // 禁則: 句読点などは前の1字を連れて次の行へ(短いほうに見積もらないよう、安全側で数える)
      x = NO_START.includes(t[0]) || NO_END.includes(prevT) ? prevW : 0;
    }
    prevW = tw;
    prevT = t;
    if (tw > limit) { // 1語が1行より長い
      lines += Math.floor(tw / limit);
      x = tw % limit;
    } else {
      x += tw;
    }
  }
  return { lines, last: x };
}

// 収まるいちばん大きい文字サイズ。収まらなければ null
function fitSize(text, family) {
  const box = LAYOUT[family] || LAYOUT.medium;
  for (const size of box.sizes) {
    const maxLines = Math.floor(box.h / (size * LINE_HEIGHT));
    if (maxLines < 1) continue;
    const r = countLines(text, size, box.w);
    if (r.lines > maxLines) continue;
    // 最後の行に1〜2字だけ残る(「なら/ず」)ときは、1段小さくして収まりがよくなるならそちら
    if (r.lines > 1 && r.last < size * 2.5) {
      const k = box.sizes.indexOf(size);
      for (const next of box.sizes.slice(k + 1, k + 4)) { // 3段まで小さくしてみる
        const r2 = countLines(text, next, box.w);
        const max2 = Math.floor(box.h / (next * LINE_HEIGHT));
        if (r2.lines <= max2 && (r2.lines < r.lines || r2.last >= next * 2.5)) return next;
      }
    }
    return size;
  }
  return null;
}

// ---------- データ ----------
async function loadQuotes() {
  const fm = FileManager.local();
  const path = fm.joinPath(fm.documentsDirectory(), CACHE_FILE);
  try {
    const req = new Request(DATA_URL);
    req.timeoutInterval = 10;
    const json = await req.loadJSON();
    if (json && Array.isArray(json.quotes) && json.quotes.length > 0) {
      fm.writeString(path, JSON.stringify(json));
      return json.quotes;
    }
  } catch (e) {
    // オフラインなど
  }
  if (fm.fileExists(path)) return JSON.parse(fm.readString(path)).quotes;
  return [{ text: "はじめはネットにつないでください。", who: "ひとこと" }];
}

function slotOf(date, mode) {
  const local = date.getTime() - date.getTimezoneOffset() * 60000;
  return Math.floor(local / (mode === "day" ? 86400000 : 3600000));
}

function nextChange(date, mode) {
  const d = new Date(date);
  if (mode === "day") {
    d.setDate(d.getDate() + 1);
    d.setHours(0, 0, 5, 0);
  } else {
    d.setHours(d.getHours() + 1, 0, 5, 0);
  }
  return d;
}

// このサイズに収まる名言だけを残し、その中で時間枠ごとに順番に出す
// (収まらない名言は、このサイズでは出さない。続けて同じ名言になることもない)
function pick(quotes, slot, family, mood) {
  const fits = [];
  quotes.forEach((q, i) => {
    if (mood && q.mood && q.mood !== mood) return;
    const text = family === "accessoryInline" ? `${q.text} ${q.who}` : q.text;
    const size = fitSize(text, family);
    if (size) fits.push({ q, i, size });
  });
  if (fits.length) return fits[((slot % fits.length) + fits.length) % fits.length];
  if (mood) return pick(quotes, slot, family, null); // その種類がひとつも無いときは両方から
  // どれも収まらない(ありえないが念のため): いちばん短いもの
  let best = 0;
  quotes.forEach((q, i) => { if (q.text.length < quotes[best].text.length) best = i; });
  return { q: quotes[best], i: best, size: LAYOUT[family].sizes.slice(-1)[0] };
}

// ---------- 見た目 ----------
// 狭いところでは長い名前を姓だけに(「ウォルト・ホイットマン」→「ホイットマン」)
function shortWho(who, max) {
  if (who.length <= max) return who;
  const parts = who.split(/[・=＝]/);
  return parts.length > 1 ? parts[parts.length - 1] : who;
}

function quoteText(stack, q, size, color) {
  const t = stack.addText(q.text);
  t.font = F.quote(size);
  t.textColor = color;
  t.lineLimit = 0;            // 行数で切らない
  t.minimumScaleFactor = 0.7; // 見積もりが外れたときの保険
  return t;
}

function buildHome({ q, i, size }, family, mode, now) {
  const small = family === "small";
  const large = family === "large" || family === "extraLarge";
  const w = new ListWidget();
  w.backgroundColor = PAPER;
  w.setPadding(small ? 14 : 16, small ? 14 : 18, small ? 12 : 14, small ? 14 : 18);

  if (large) {
    const head = w.addStack();
    head.centerAlignContent();
    const tag = head.addText(q.mood ? `ひとこと・${q.mood}` : "ひとこと");
    tag.font = F.who(11);
    tag.textColor = accentOf(q);
    head.addSpacer(6);
    const no = head.addText("No." + String(i + 1).padStart(3, "0"));
    no.font = F.num(10);
    no.textColor = SUB;
    head.addSpacer();
    const when = head.addText(mode === "day" ? `${now.getMonth() + 1}/${now.getDate()}` : `${now.getHours()}時`);
    when.font = F.num(10);
    when.textColor = SUB;
    w.addSpacer(12);
  } else {
    // 短い色の線で書き出しの印に(げんき=朱、いやし=藍)
    const bar = w.addStack();
    bar.size = new Size(small ? 14 : 18, 2.5);
    bar.backgroundColor = accentOf(q);
    bar.cornerRadius = 1.25;
    w.addSpacer(small ? 6 : 8);
  }

  w.addSpacer();
  quoteText(w, q, size, INK);
  w.addSpacer();

  // 言った人(右寄せ)
  const foot = w.addStack();
  foot.addSpacer();
  const who = foot.addText("— " + (small ? shortWho(q.who, 9) : q.who));
  who.font = F.who(small ? 10 : 11);
  who.textColor = SUB;
  who.lineLimit = 1;
  who.minimumScaleFactor = 0.6;

  if (large && q.source) {
    const src = w.addStack();
    src.addSpacer();
    const s = src.addText(q.source);
    s.font = F.sub(10);
    s.textColor = SUB;
    s.lineLimit = 1;
    s.minimumScaleFactor = 0.6;
  }
  if (large && q.note) {
    w.addSpacer(10);
    const nt = w.addText(q.note);
    nt.font = F.sub(13);
    nt.textColor = INK;
    nt.textOpacity = 0.8;
    nt.lineLimit = 2;
    nt.minimumScaleFactor = 0.8;
  }
  return w;
}

// ロック画面(iOS が白黒・単色で描く)。ホーム画面と同じ組み方にする:
//   うっすらした台紙 → 短い線 → 名言(さつき源代明朝)→ 右寄せの「— 名前」
const LOCK_INK = new Color("#ffffff");
function lockBar(stack, width) {
  const bar = stack.addStack();
  bar.size = new Size(width, 2);
  bar.backgroundColor = LOCK_INK;
  bar.cornerRadius = 1;
}
function buildAccessory({ q, size }, family) {
  const w = new ListWidget();
  if (family === "accessoryInline") {
    const t = w.addText(`${q.text} — ${shortWho(q.who, 10)}`);
    t.font = F.who(12);
    return w;
  }
  w.addAccessoryWidgetBackground = true; // ホーム画面のカードにあたる台紙
  if (family === "accessoryCircular") {
    w.setPadding(8, 4, 6, 4);
    const top = w.addStack();
    top.addSpacer();
    lockBar(top, 10);
    top.addSpacer();
    w.addSpacer(3);
    const row = w.addStack();
    row.addSpacer();
    const t = row.addText(q.text);
    t.font = F.quote(size);
    t.textColor = LOCK_INK;
    t.centerAlignText();
    t.lineLimit = 0;
    t.minimumScaleFactor = 0.6;
    row.addSpacer();
    w.addSpacer();
    return w;
  }
  // 横長(1:2)
  w.setPadding(6, 9, 5, 9);
  lockBar(w, 12);
  w.addSpacer(3);
  const t = w.addText(q.text);
  t.font = F.quote(size);
  t.textColor = LOCK_INK;
  t.lineLimit = 0;
  t.minimumScaleFactor = 0.7;
  w.addSpacer();
  const foot = w.addStack();
  foot.addSpacer();
  const who = foot.addText("— " + shortWho(q.who, 12));
  who.font = F.who(9);
  who.textColor = LOCK_INK;
  who.textOpacity = 0.7;
  who.lineLimit = 1;
  who.minimumScaleFactor = 0.6;
  return w;
}

// アプリ内(タップしたとき)は全文と解説
async function showDetail(q) {
  const a = new Alert();
  a.title = q.text;
  a.message = `— ${q.who}` + (q.source ? `\n${q.source}` : "") + (q.note ? `\n\n${q.note}` : "");
  a.addCancelAction("閉じる");
  await a.presentAlert();
}

// ---------- 実行 ----------
const param = (args.widgetParameter || (args.queryParameters || {}).p || "").trim().toLowerCase();
const words = param.split(/[,、\s]+/);
const mode = words.includes("day") ? "day" : "hour";
const force = words.some((x) => x === "いやし" || x === "iyashi") ? "いやし"
  : words.some((x) => x === "げんき" || x === "genki") ? "げんき" : null;
const mix = words.includes("まぜ") || words.includes("mix");
const now = new Date();
const quotes = await loadQuotes();
const family = config.widgetFamily || "medium";
const mood = mix ? null : moodFor(now, mode, force);
const chosen = pick(quotes, slotOf(now, mode), family, mood);

if (config.runsInWidget) {
  const w = family.startsWith("accessory") ? buildAccessory(chosen, family) : buildHome(chosen, family, mode, now);
  w.refreshAfterDate = nextChange(now, mode);
  w.url = `scriptable:///run/${encodeURIComponent(Script.name())}?p=${encodeURIComponent(param)}`;
  Script.setWidget(w);
} else {
  const w = buildHome(pick(quotes, slotOf(now, mode), "medium", mood), "medium", mode, now);
  await w.presentMedium();
  await showDetail(chosen.q);
}
Script.complete();

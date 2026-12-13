// ひとくち — ためになる豆知識をホーム画面に届けるウィジェット(Scriptable 用)
// 見た目は辞書カード風: 生成りの紙 + 明朝の見出し + 角ゴの本文 + ジャンルごとの差し色
//
// ウィジェットの「Parameter」で切り替え:
//   空 or hour … 1時間ごとに変わる
//   day        … 1日ごとに変わる
// ネタは GitHub Pages の items.json から読み、読めないときは前回の分を使う。

const DATA_URL = "https://mtht90.github.io/crop/hitokuchi/items.json";
const CACHE_FILE = "hitokuchi-items.json";

// ---------- 色と書体(辞書カード風) ----------
// 紙・墨・差し色。ライト/ダークで自動切り替え
const PAPER = Color.dynamic(new Color("#f5f0e6"), new Color("#1b1a17"));
const INK = Color.dynamic(new Color("#23201c"), new Color("#ece6d8"));
const SUB = Color.dynamic(new Color("#8a8378"), new Color("#8f887c"));
// ジャンルを5つの系統に分けて色をつける [ライト, ダーク]
const GROUPS = [
  { color: ["#c2412d", "#ef8a72"], genres: ["ことわざ", "漢字", "語源", "英語", "和製英語"] },       // 朱: ことば
  { color: ["#3f7a4f", "#8cc79b"], genres: ["ライフハック", "食べ物", "体", "お金", "法律"] },       // 松葉: くらし
  { color: ["#2b4c7e", "#86a8e0"], genres: ["今日は何の日", "歴史", "世界", "生き物", "科学"] },     // 藍: 世界
  { color: ["#6b4c8a", "#b9a0d9"], genres: ["心理", "名言", "仕事"] },                               // 紫: こころ
  { color: ["#8a5a2b", "#d6a874"], genres: ["名前", "色"] },                                         // 茶: なまえ
];
function genreOf(item) {
  return item.genre || item.type || "豆知識";
}
function accentOf(genre) {
  const g = GROUPS.find((g) => g.genres.includes(genre));
  const [l, d] = g ? g.color : ["#23201c", "#ece6d8"];
  return Color.dynamic(new Color(l), new Color(d));
}
// ---------- 書体 ----------
// 見出しは「さつき源代明朝」(フリーフォント・SIL OFL 1.1)。iPhone に入れておく(入れ方は index.html)。
// 入っていないときは iOS がほかの書体で代わりに表示する。
// 本文もさつき源代明朝にしたいときは BODY_FONT を "SatsukiGendaiMincho-M" に変える。
const TITLE_FONT = "SatsukiGendaiMincho-M";
const BODY_FONT = "HiraginoSans-W3";            // ヒラギノ角ゴ W3(iPhone に最初から入っている)
const F = {
  title: (s) => new Font(TITLE_FONT, s),
  body: (s) => new Font(BODY_FONT, s),
  label: (s) => new Font("HiraginoSans-W6", s),  // ヒラギノ角ゴ W6
  num: (s) => new Font("Menlo-Regular", s),      // 等幅数字
};

// ---------- データ ----------
async function loadItems() {
  const fm = FileManager.local();
  const path = fm.joinPath(fm.documentsDirectory(), CACHE_FILE);
  try {
    const req = new Request(DATA_URL);
    req.timeoutInterval = 10;
    const json = await req.loadJSON();
    if (json && Array.isArray(json.items) && json.items.length > 0) {
      fm.writeString(path, JSON.stringify(json));
      return json.items;
    }
  } catch (e) {
    // オフラインなど。下のキャッシュへ
  }
  if (fm.fileExists(path)) {
    return JSON.parse(fm.readString(path)).items;
  }
  return [{ genre: "豆知識", title: "つながりません", body: "はじめて使うときはネットにつないでください。一度読めれば、その後はオフラインでも表示できます。" }];
}

// 今の「時間枠」の番号(端末の時刻で区切る)
function slotOf(date, mode) {
  const local = date.getTime() - date.getTimezoneOffset() * 60000;
  const unit = mode === "day" ? 86400000 : 3600000;
  return Math.floor(local / unit);
}

// 次に切り替わる時刻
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

// 時間枠ごとにネタを選ぶ。items.json はジャンルが続かない順に並んでいるので、その順に1つずつ進む。
// 「今日は何の日」(date つき)はふだんの順番には入れず、その日付のときだけ出す:
//   1日ごと → その日ずっと / 1時間ごと → 8時台
const TODAY_HOUR = 8;
function pick(items, now, mode) {
  const mmdd = String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
  const today = items.findIndex((it) => it.date === mmdd);
  if (today >= 0 && (mode === "day" || now.getHours() === TODAY_HOUR)) return today;
  const pool = items.map((it, i) => i).filter((i) => !items[i].date);
  const slot = slotOf(now, mode);
  return pool[((slot % pool.length) + pool.length) % pool.length];
}

// ---------- 見た目 ----------
function buildWidget(item, index, family, mode, now) {
  const small = family === "small";
  const large = family === "large" || family === "extraLarge";
  const genre = genreOf(item);
  const accent = accentOf(genre);

  const w = new ListWidget();
  w.backgroundColor = PAPER;
  w.setPadding(small ? 14 : 16, small ? 14 : 18, small ? 12 : 14, small ? 14 : 18);

  // 見出し行: 「語源  No.012」 ……… 「14時」
  const head = w.addStack();
  head.centerAlignContent();
  const tag = head.addText(genre);
  tag.font = F.label(small ? 10 : 11);
  tag.textColor = accent;
  head.addSpacer(6);
  const no = head.addText("No." + String(index + 1).padStart(3, "0"));
  no.font = F.num(small ? 9 : 10);
  no.textColor = SUB;
  head.addSpacer();
  if (!small) {
    const when = head.addText(mode === "day" ? `${now.getMonth() + 1}/${now.getDate()}` : `${now.getHours()}時`);
    when.font = F.num(10);
    when.textColor = SUB;
  }

  w.addSpacer(small ? 6 : 8);

  // 見出し語(明朝)
  const title = w.addText(item.title);
  title.font = F.title(small ? 19 : large ? 30 : 23);
  title.textColor = INK;
  title.lineLimit = 2; // 名言など長い見出しは2行に
  title.minimumScaleFactor = 0.5;

  if (item.reading) {
    w.addSpacer(2);
    const r = w.addText(item.reading);
    r.font = F.body(small ? 9 : 11);
    r.textColor = SUB;
  }

  // 差し色の短い線。「色」のネタはその色の見本にする
  w.addSpacer(small ? 6 : 8);
  const bar = w.addStack();
  if (item.color) {
    bar.size = new Size(small ? 34 : large ? 64 : 48, small ? 10 : large ? 16 : 12);
    bar.backgroundColor = new Color(item.color);
    bar.cornerRadius = 2;
  } else {
    bar.size = new Size(small ? 16 : 22, 2.5);
    bar.backgroundColor = accent;
    bar.cornerRadius = 1.25;
  }
  w.addSpacer(small ? 6 : 8);

  // 本文(角ゴ)
  const body = w.addText(item.body);
  body.font = F.body(small ? 11 : large ? 15 : 13);
  body.textColor = INK;
  body.lineLimit = small ? 4 : large ? 0 : 3;
  body.minimumScaleFactor = 0.8;

  // 大サイズだけ: 例文と次の時刻
  if (large && item.example) {
    w.addSpacer(14);
    const ex = w.addStack();
    ex.spacing = 8;
    const mark = ex.addStack();
    mark.backgroundColor = accent;
    mark.cornerRadius = 3;
    mark.setPadding(1, 5, 1, 5);
    const m = mark.addText("例");
    m.font = F.label(11);
    m.textColor = PAPER;
    const et = ex.addText(item.example);
    et.font = F.body(14);
    et.textColor = INK;
  }

  w.addSpacer();

  if (large) {
    const foot = w.addStack();
    foot.addSpacer();
    const next = nextChange(now, mode);
    const nt = foot.addText(mode === "day" ? "つぎは あした" : `つぎは ${next.getHours()}時`);
    nt.font = F.body(10);
    nt.textColor = SUB;
  }
  return w;
}

// ---------- ロック画面(白黒で描かれるので色は使わない) ----------
// accessoryCircular … 丸(1:1)/ accessoryRectangular … 横長(1:2)/ accessoryInline … 時計の上の1行
function buildAccessory(item, family) {
  const genre = genreOf(item);
  const w = new ListWidget();

  if (family === "accessoryInline") {
    const t = w.addText(`${genre}・${item.title}`);
    t.font = F.label(12);
    return w;
  }

  if (family === "accessoryCircular") {
    // 丸: うすい背景の上に、ジャンルと見出しだけ
    w.addAccessoryWidgetBackground = true;
    w.setPadding(6, 6, 6, 6);
    const col = w.addStack();
    col.layoutVertically();
    col.centerAlignContent();
    const g = col.addStack();
    g.addSpacer();
    const gt = g.addText(genre);
    gt.font = F.label(8);
    gt.textOpacity = 0.7;
    gt.lineLimit = 1;
    gt.minimumScaleFactor = 0.6;
    g.addSpacer();
    col.addSpacer(1);
    const tl = col.addStack();
    tl.addSpacer();
    const tt = tl.addText(item.title);
    tt.font = F.title(15);
    tt.centerAlignText();
    tt.lineLimit = 3;
    tt.minimumScaleFactor = 0.4;
    tl.addSpacer();
    return w;
  }

  // 横長: ジャンル行 → 見出し(明朝)→ 本文1〜2行
  w.setPadding(0, 2, 0, 2);
  const head = w.addStack();
  head.centerAlignContent();
  const bar = head.addStack();
  bar.size = new Size(2.5, 9);
  bar.backgroundColor = Color.white();
  bar.cornerRadius = 1;
  head.addSpacer(4);
  const gt = head.addText(item.reading ? `${genre}・${item.reading}` : genre);
  gt.font = F.label(10);
  gt.textOpacity = 0.75;
  gt.lineLimit = 1;
  w.addSpacer(1);
  const tt = w.addText(item.title);
  tt.font = F.title(16);
  tt.lineLimit = 1;
  tt.minimumScaleFactor = 0.55;
  w.addSpacer(1);
  const bt = w.addText(item.body);
  bt.font = F.body(11);
  bt.textOpacity = 0.85;
  bt.lineLimit = 2;
  bt.minimumScaleFactor = 0.85;
  return w;
}

// アプリ内(ウィジェットをタップしたとき)は全文を見せる
async function showDetail(item) {
  const a = new Alert();
  a.title = item.reading ? `${item.title}(${item.reading})` : item.title;
  a.message = item.body + (item.example ? `\n\n例) ${item.example}` : "") + `\n\n[${genreOf(item)}]`;
  a.addCancelAction("閉じる");
  await a.presentAlert();
}

// ---------- 実行 ----------
// ウィジェットの Parameter、またはタップで開いたときの ?mode=
const param = (args.widgetParameter || (args.queryParameters || {}).mode || "").trim().toLowerCase();
const mode = param === "day" ? "day" : "hour";
const now = new Date();
const items = await loadItems();
const index = pick(items, now, mode);
const item = items[index];

if (config.runsInWidget) {
  const fam = config.widgetFamily || "medium";
  const w = fam.startsWith("accessory")
    ? buildAccessory(item, fam)
    : buildWidget(item, index, fam, mode, now);
  w.refreshAfterDate = nextChange(now, mode);
  w.url = `scriptable:///run/${encodeURIComponent(Script.name())}?mode=${mode}`;
  Script.setWidget(w);
} else {
  // アプリから直接実行したときは、中サイズのプレビューと全文
  const w = buildWidget(item, index, "medium", mode, now);
  await w.presentMedium();
  await showDetail(item);
}
Script.complete();

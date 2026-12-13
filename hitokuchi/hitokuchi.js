// ひとくち — 雑学・ことばをホーム画面に届けるウィジェット(Scriptable 用)
// 見た目は辞書カード風: 生成りの紙 + 明朝の見出し + 角ゴの本文 + 種類ごとの差し色(藍・朱・松葉)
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
const ACCENT = {
  "雑学": ["#2b4c7e", "#86a8e0"],      // 藍
  "ことば": ["#c2412d", "#ef8a72"],    // 朱
  "カタカナ語": ["#3f7a4f", "#8cc79b"], // 松葉
};
function accentOf(type) {
  const [l, d] = ACCENT[type] || ["#23201c", "#ece6d8"];
  return Color.dynamic(new Color(l), new Color(d));
}
// iPhone に最初から入っている書体
const F = {
  title: (s) => new Font("HiraMinProN-W6", s),   // ヒラギノ明朝 W6
  body: (s) => new Font("HiraginoSans-W3", s),   // ヒラギノ角ゴ W3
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
  return [{ type: "雑学", title: "つながりません", body: "はじめて使うときはネットにつないでください。一度読めれば、その後はオフラインでも表示できます。" }];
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

// 時間枠ごとにネタを選ぶ。n 回は同じものが出ない並び(大きい素数をかけて散らす)
function pick(items, slot) {
  const n = items.length;
  const P = 7919;
  return ((slot % n) * (P % n)) % n;
}

// ---------- 見た目 ----------
function buildWidget(item, index, family, mode, now) {
  const small = family === "small";
  const large = family === "large" || family === "extraLarge";
  const accent = accentOf(item.type);

  const w = new ListWidget();
  w.backgroundColor = PAPER;
  w.setPadding(small ? 14 : 16, small ? 14 : 18, small ? 12 : 14, small ? 14 : 18);

  // 見出し行: 「雑学  No.012」 ……… 「14時」
  const head = w.addStack();
  head.centerAlignContent();
  const tag = head.addText(item.type);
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
  title.lineLimit = small ? 2 : 1;
  title.minimumScaleFactor = 0.5;

  if (item.reading) {
    w.addSpacer(2);
    const r = w.addText(item.reading);
    r.font = F.body(small ? 9 : 11);
    r.textColor = SUB;
  }

  // 差し色の短い線
  w.addSpacer(small ? 6 : 8);
  const bar = w.addStack();
  bar.size = new Size(small ? 16 : 22, 2.5);
  bar.backgroundColor = accent;
  bar.cornerRadius = 1.25;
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

// アプリ内(ウィジェットをタップしたとき)は全文を見せる
async function showDetail(item) {
  const a = new Alert();
  a.title = item.reading ? `${item.title}(${item.reading})` : item.title;
  a.message = item.body + (item.example ? `\n\n例) ${item.example}` : "") + `\n\n[${item.type}]`;
  a.addCancelAction("閉じる");
  await a.presentAlert();
}

// ---------- 実行 ----------
// ウィジェットの Parameter、またはタップで開いたときの ?mode=
const param = (args.widgetParameter || (args.queryParameters || {}).mode || "").trim().toLowerCase();
const mode = param === "day" ? "day" : "hour";
const now = new Date();
const items = await loadItems();
const index = pick(items, slotOf(now, mode));
const item = items[index];

if (config.runsInWidget) {
  const w = buildWidget(item, index, config.widgetFamily, mode, now);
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

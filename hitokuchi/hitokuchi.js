// ひとくち — 雑学・ことばをホーム画面に届けるウィジェット(Scriptable 用)
//
// ウィジェットの「Parameter」で切り替え:
//   空 or hour … 1時間ごとに変わる
//   day        … 1日ごとに変わる
// ネタは GitHub Pages の items.json から読み、読めないときは前回の分を使う。

const DATA_URL = "https://mtht90.github.io/crop/hitokuchi/items.json";
const CACHE_FILE = "hitokuchi-items.json";

const COLORS = {
  "雑学": "#7fd1ff",
  "ことば": "#ffd36b",
  "カタカナ語": "#b6f28a",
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
  const i = ((slot % n) * (P % n)) % n;
  return items[(i + n) % n];
}

// ---------- 見た目 ----------
function buildWidget(item, family, mode, now) {
  const w = new ListWidget();
  const bg = new LinearGradient();
  bg.colors = [new Color("#1c1c24"), new Color("#2a2a36")];
  bg.locations = [0, 1];
  w.backgroundGradient = bg;
  w.setPadding(14, 16, 14, 16);

  const accent = new Color(COLORS[item.type] || "#ffffff");
  const small = family === "small";
  const large = family === "large" || family === "extraLarge";

  // 見出し行: 種類 ・ 時刻
  const head = w.addStack();
  head.centerAlignContent();
  const tag = head.addText(item.type);
  tag.font = Font.boldSystemFont(small ? 10 : 11);
  tag.textColor = accent;
  head.addSpacer();
  const when = head.addText(mode === "day" ? "今日のひとくち" : `${now.getHours()}時のひとくち`);
  when.font = Font.systemFont(small ? 9 : 10);
  when.textColor = new Color("#ffffff", 0.45);

  w.addSpacer(small ? 4 : 6);

  // 見出し語
  const title = w.addText(item.title);
  title.font = Font.boldSystemFont(small ? 18 : large ? 26 : 22);
  title.textColor = Color.white();
  title.lineLimit = small ? 2 : 1;
  title.minimumScaleFactor = 0.5;

  if (item.reading) {
    const r = w.addText(item.reading);
    r.font = Font.systemFont(small ? 10 : 12);
    r.textColor = new Color("#ffffff", 0.6);
  }

  w.addSpacer(small ? 4 : 6);

  const body = w.addText(item.body);
  body.font = Font.systemFont(small ? 11 : large ? 15 : 13);
  body.textColor = new Color("#ffffff", 0.88);
  body.lineLimit = small ? 4 : large ? 0 : 3;
  body.minimumScaleFactor = 0.75;

  if (large && item.example) {
    w.addSpacer(10);
    const ex = w.addText("例) " + item.example);
    ex.font = Font.italicSystemFont(14);
    ex.textColor = accent;
  }

  w.addSpacer();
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
const item = pick(items, slotOf(now, mode));

if (config.runsInWidget) {
  const w = buildWidget(item, config.widgetFamily, mode, now);
  w.refreshAfterDate = nextChange(now, mode);
  w.url = `scriptable:///run/${encodeURIComponent(Script.name())}?mode=${mode}`;
  Script.setWidget(w);
} else {
  // アプリから直接実行したときは、中サイズのプレビューと全文
  const w = buildWidget(item, "medium", mode, now);
  await w.presentMedium();
  await showDetail(item);
}
Script.complete();

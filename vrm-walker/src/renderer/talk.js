// ひとりごとの中身を、いまの現実(時間・曜日・季節・天気・ニュース・祝日・バッテリー・今日の集中)から作る。
// 同じ話題を何度もくり返さないよう、話題ごとに「次に話してよい時刻」を覚えておく。
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const cooldown = new Map(); // key → 次に話してよい時刻(ms)
const said = new Set(); // 1 回きりの話題(ニュースの見出しなど)

// まだ話してよい話題か(ここでは記録しない。選ばれたときだけ記録する)
let pending = null;
function ok(key, minutes) {
  if ((cooldown.get(key) || 0) > Date.now()) return false;
  pending = { key, minutes };
  return true;
}
const short = (s, n = 26) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// 季節の行事(月-日)
const EVENTS = [
  [[1, 1], [1, 3], ['あけましておめでと！', 'お正月はのんびりしよ']],
  [[2, 3], [2, 3], ['今日は節分だね。豆まきする？']],
  [[2, 14], [2, 14], ['今日はバレンタインだね']],
  [[3, 3], [3, 3], ['今日はひなまつり']],
  [[3, 20], [4, 10], ['桜、もう咲いてるかな']],
  [[5, 3], [5, 5], ['ゴールデンウィークだね']],
  [[6, 10], [7, 15], ['梅雨の時期だね、じめじめ']],
  [[7, 7], [7, 7], ['今日は七夕！願いごとある？']],
  [[8, 13], [8, 16], ['お盆だね']],
  [[10, 31], [10, 31], ['ハッピーハロウィン！']],
  [[12, 20], [12, 23], ['もうすぐクリスマスだね']],
  [[12, 24], [12, 25], ['メリークリスマス！']],
  [[12, 26], [12, 30], ['今年もあと少しだね', '大掃除した？']],
  [[12, 31], [12, 31], ['今日は大みそか。今年もおつかれさま']],
];

// 候補を [重み, せりふ, リンク?] で返す
function candidates(world, ctx) {
  const now = new Date();
  const h = now.getHours();
  const min = now.getMinutes();
  const dow = now.getDay();
  const out = [];
  // 直前の ok() の話題を、このせりふに結びつける
  const add = (w, text, link) => {
    out.push({ w, text, link, cd: pending });
    pending = null;
  };

  // ---------- 時間・曜日 ----------
  if (h >= 0 && h < 4) add(5, pick(['もう遅いよ、寝よ？', 'ふぁ…ねむい', `${h}時だよ…夜ふかしさん`]));
  if (h >= 6 && h < 10 && ok('morning', 300)) add(4, pick(['おはよ！今日もがんばろ', 'おはよ〜、朝ごはん食べた？']));
  if (h === 12 && ok('lunch', 600)) add(4, pick(['お昼だね。なに食べる？', 'おなかすいた〜']));
  if (h === 15 && ok('tea', 600)) add(3, pick(['3時だ、おやつの時間！', 'ひと息いれよっか']));
  if (h >= 18 && h < 20 && ok('evening', 600)) add(2, pick(['今日もおつかれさま', 'そろそろ晩ごはんかな']));
  if (dow === 1 && h < 12 && ok('monday', 1440)) add(3, '月曜日だね。ゆっくりいこ');
  if (dow === 5 && h >= 15 && ok('friday', 1440)) add(4, 'もう金曜日！あとちょっと');
  if ((dow === 0 || dow === 6) && ok('weekend', 600)) add(2, pick(['休みの日もパソコン？えらいね', 'のんびりしてる？']));
  if (min === 0 && ok(`hour-${h}`, 50)) add(2, `${h}時になったよ`);

  // ---------- 季節・祝日 ----------
  const md = (now.getMonth() + 1) * 100 + now.getDate();
  for (const [[m1, d1], [m2, d2], lines] of EVENTS) {
    if (md >= m1 * 100 + d1 && md <= m2 * 100 + d2 && ok(`ev-${m1}-${d1}`, 240)) add(4, pick(lines));
  }
  if (world?.holiday && ok('holiday', 360)) add(5, `今日は${world.holiday}だね`);

  // ---------- 天気 ----------
  const wx = world?.weather;
  if (wx && Date.now() - wx.at < 3 * 3600 * 1000) {
    const place = world.place?.name || '';
    const here = place ? `${place}は` : '外は';
    if (ok('wx-now', 120)) {
      if (wx.rainNow) add(5, pick([`${here}${wx.desc}みたい。出かけるなら傘わすれずに`, `${wx.desc}の音、聞こえる？`]));
      else add(4, `${here}いま${wx.temp}℃、${wx.desc}だって`);
    }
    if (wx.rainSoon && ok('wx-rain', 180)) add(8, `${wx.rainSoon.hour}時ごろから雨みたい(${wx.rainSoon.prob}%)。傘あるといいかも`);
    if (wx.temp >= 30 && ok('wx-hot', 180)) add(6, `${wx.temp}℃もあるよ…水分とってね`);
    else if (wx.feels <= 3 && ok('wx-cold', 180)) add(6, `体感${wx.feels}℃だって、さむっ…あったかくしてね`);
    if (wx.max - wx.min >= 10 && h < 12 && ok('wx-range', 600)) add(4, `今日は${wx.min}〜${wx.max}℃。寒暖差に気をつけて`);
    if (wx.uv >= 6 && h >= 9 && h < 15 && ok('wx-uv', 600)) add(3, '今日は日差しが強いみたい');
    if (wx.humidity <= 30 && ok('wx-dry', 600)) add(3, `湿度${wx.humidity}%、かわいてるね。のど大丈夫？`);
    if (wx.sunset) {
      const [sh, sm] = wx.sunset.split(':').map(Number);
      const left = sh * 60 + sm - (h * 60 + min);
      if (left > 0 && left <= 30 && ok('wx-sunset', 600)) add(5, `あと${left}分くらいで日が沈むよ`);
    }
    if (h >= 20 && wx.tomorrow && ok('wx-tomorrow', 600)) add(4, `あしたは${wx.tomorrow.desc}、${wx.tomorrow.min}〜${wx.tomorrow.max}℃みたい`);
  }

  // ---------- ニュース ----------
  const news = (world?.news || []).filter((n) => !said.has(n.link));
  if (news.length && ok('news', 25)) {
    const n = news[Math.floor(Math.random() * Math.min(news.length, 5))];
    add(6, `${pick(['ねえ、知ってた？', 'ニュース見た？', 'いま話題なのは', 'さっきのニュース、'])}\n「${short(n.title)}」`, n.link);
  }

  // ---------- パソコンとあなた ----------
  if (ctx.battery && !ctx.battery.charging && ctx.battery.level <= 0.2 && ok('battery', 30)) {
    add(9, `バッテリーあと${Math.round(ctx.battery.level * 100)}%だよ。充電しよ？`);
  }
  if (ctx.stats?.pomos >= 2 && ok(`pomos-${ctx.stats.pomos}`, 600)) add(5, `今日はもう${ctx.stats.pomos}回も集中したね、すごい`);
  if (ctx.workMin >= 90 && ok('long-work', 90)) add(5, `${Math.floor(ctx.workMin / 60)}時間以上がんばってるね。目、つかれてない？`);

  // ---------- いつもの(ほかに話題がないとき) ----------
  pending = null;
  add(out.length ? 0.6 : 1, pick(['ふんふーん♪', 'お散歩中〜', '水分とってる？', '肩こってない？', 'いい感じ？']));
  return out;
}

// 1 つ選ぶ(重みつき)
export function nextLine(world, ctx = {}) {
  const c = candidates(world, ctx);
  const total = c.reduce((a, x) => a + x.w, 0);
  let r = Math.random() * total;
  let chosen = c[c.length - 1];
  for (const x of c) {
    r -= x.w;
    if (r <= 0) {
      chosen = x;
      break;
    }
  }
  if (chosen.cd) cooldown.set(chosen.cd.key, Date.now() + chosen.cd.minutes * 60 * 1000);
  if (chosen.link) said.add(chosen.link);
  return chosen;
}

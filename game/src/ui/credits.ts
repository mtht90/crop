/** In-game credits (title screen). Keep in sync with CREDITS.md. */
export const MODEL_CREDITS: [fighter: string, model: string, author: string][] = [
  ['アメリ', 'long hair', 'siroihakumai'],
  ['ブレイズ', 'Dragon boy', 'S0m3B0dy'],
  ['スター', 'ふわまる', 'ちよろー'],
  ['アロー', 'エルフの女性', 'りん'],
  ['ピコ', '凛那―Rina', 'レイ中井'],
  ['カゲツ', 'しゃれまる', 'ちよろー'],
  ['ララ', '否ネコ', 'たわし'],
  ['ジップ', '褐色', '通行人E（セルキー）'],
  ['ドン', 'チョイ悪スタイル「隻眼さん」', 'アツコ☆DYNAMIX'],
  ['トリック', '吸血鬼の乙女', 'xdczka'],
  ['レイ', 'おねーさんフルギア', 'ひなゆずき'],
];

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export const creditsHtml = `
<h3>キャラクターモデル（VRoid Hub）</h3>
<table class="credits">${MODEL_CREDITS.map(([f, m, a]) => `<tr><th>${esc(f)}</th><td>${esc(m)}</td><td>${esc(a)}</td></tr>`).join('')}</table>
<h3>そのほかの素材（CC0）</h3>
<p>Quaternius（キャラクター骨格・アニメーション・衣装）、Kenney（武器・海賊・効果音）、OpenGameArt の各作者（傘・刀・エフェクト）、Juhani Junkala（BGM）</p>`;

// 『爆走デリバリー娘』の素材(SVG)をまとめて作るスクリプト
// 使い方: node delivery/tools/make-assets.mjs
// 線の太さや色はこのファイル冒頭の定数で一括して変えられる。
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'assets');

// ---- スタイル定数 ----
const INK = '#1A1A1A'; // 輪郭線
const O = 6; // 輪郭線の太さ(キャラ・障害物・エフェクト)
const OB = 5; // 背景の輪郭線
const C = {
  skin: '#FFDDB8', skinS: '#F2B48A',
  hair: '#4A2A1A',
  cap: '#FF8A1F', capS: '#D9641A',
  jacket: '#E8322B', jacketS: '#B5221D',
  pants: '#2B3A67',
  shoe: '#FFFFFF', shoeS: '#C9D3E6',
  box: '#FFC93C', boxS: '#E09A1E', tape: '#B5221D',
  blush: '#FF8FA3', mouth: '#C2273A', tongue: '#FF7A8A',
  white: '#FFFFFF',
  purple: '#A64DFF', purpleL: '#E6C7FF',
  yellow: '#FFE135', yellowS: '#FFB020',
  steel: '#E8622B', steelS: '#B8431A',
  gray: '#A8B3C4', grayS: '#7D889C',
  water: '#4FC3F7', waterL: '#D6F3FF',
  pastel: ['#FFB3C7', '#B3E5FF', '#C8F5B0', '#FFF0A0', '#D9C2FF', '#FFD1A6'],
};

// ---- 小さな道具 ----
const svg = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>\n`;
const st = (fill, o = O) =>
  `fill="${fill}" stroke="${INK}" stroke-width="${o}" stroke-linejoin="round" stroke-linecap="round"`;
const line = (d, color, w) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
// 太い手足: 黒で太く引いてから色を重ねると、均一な輪郭線になる
const limb = (d, color, w, o = O) => line(d, INK, w + o * 2) + line(d, color, w);
const circle = (cx, cy, r, fill, o = O) => `<circle cx="${cx}" cy="${cy}" r="${r}" ${st(fill, o)}/>`;
const ell = (cx, cy, rx, ry, fill, o = O, extra = '') =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" ${st(fill, o)} ${extra}/>`;
const poly = (pts) => pts.map((p) => p.map((v) => +v.toFixed(1)).join(',')).join(' ');
function spiral(cx, cy, r, turns = 2.2) {
  const pts = [];
  const n = 60;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = t * turns * Math.PI * 2;
    const rr = r * t;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return 'M' + pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' L');
}
function star(cx, cy, n, ro, ri, rot = -Math.PI / 2) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? ri : ro;
    const a = rot + (i * Math.PI) / n;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return poly(pts);
}
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const files = {};
const put = (path, content) => (files[path] = content);

// =====================================================================
// 主人公: 配達娘(右向き)  viewBox 200x220, 地面 y=212
// =====================================================================
function face(expr) {
  let s = '';
  if (expr === 'crash') {
    s += line(spiral(116, 70, 11, 2.4), INK, 3.5);
    s += line('M118,96 q6,-6 12,0 q6,6 12,0', INK, 4);
  } else {
    // 目
    s += ell(116, 70, 6, 10, INK, 0);
    s += `<circle cx="118" cy="65" r="2.6" fill="${C.white}"/>`;
    // 眉
    s += line(expr === 'jump' ? 'M106,52 L124,50' : 'M106,54 L124,50', INK, 4.5);
    // 口
    if (expr === 'jump') {
      s += `<path d="M120,88 q10,0 14,-4 q-2,14 -12,12 z" ${st(C.mouth, 4)}/>`;
    } else if (expr === 'slide') {
      s += line('M120,90 l14,-2', INK, 4.5);
    } else {
      s += `<path d="M118,86 q12,2 18,-4 q-2,16 -14,15 q-6,-2 -4,-11 z" ${st(C.mouth, 4)}/>`;
      s += `<path d="M124,96 q5,-4 9,-2" fill="none" stroke="${C.tongue}" stroke-width="4" stroke-linecap="round"/>`;
    }
    s += `<ellipse cx="106" cy="84" rx="8" ry="4.5" fill="${C.blush}"/>`;
  }
  return s;
}

function head(expr, capOn = true) {
  let s = '';
  // ポニーテール(後ろになびく)
  s += `<path d="M70,56 C50,44 34,52 18,40 C26,58 40,66 30,80 C48,78 60,74 72,70 z" ${st(C.hair)}/>`;
  s += `<path d="M44,56 q-8,4 -14,0" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>`;
  // 顔
  s += circle(100, 68, 40, C.skin);
  // 一段影(帽子の下)
  s += `<path d="M64,56 Q100,72 136,56 L136,62 Q100,80 64,64 z" fill="${C.skinS}"/>`;
  // 後ろ髪・もみあげ
  s += `<path d="M62,60 Q60,86 76,98 Q74,80 82,66 z" ${st(C.hair, 4)}/>`;
  s += `<circle cx="84" cy="74" r="8" ${st(C.skin, 4)}/>`; // 耳
  s += face(expr);
  if (capOn) s += cap(0, 0);
  return s;
}
function cap(dx, dy, rot = 0) {
  return `<g transform="translate(${dx},${dy}) rotate(${rot},100,48)">
<path d="M126,54 Q156,50 168,60 Q150,66 126,62 z" ${st(C.capS)}/>
<path d="M58,60 Q56,22 100,20 Q142,22 140,60 Q100,50 58,60 z" ${st(C.cap)}/>
<path d="M62,56 Q100,46 138,56 L139,60 Q100,50 59,60 z" fill="${C.capS}"/>
<circle cx="108" cy="38" r="9" ${st(C.white, 4)}/>
<path d="M104,38 l8,0 M108,34 l0,8" stroke="${C.cap}" stroke-width="3.5" stroke-linecap="round"/>
</g>`;
}
function torso() {
  let s = '';
  // 背中の配達ボックス
  s += `<rect x="34" y="92" width="48" height="50" rx="6" ${st(C.box)}/>`;
  s += `<rect x="34" y="92" width="14" height="50" rx="4" fill="${C.boxS}"/>`;
  s += `<rect x="34" y="92" width="48" height="50" rx="6" fill="none" stroke="${INK}" stroke-width="${O}"/>`;
  s += line('M58,92 L58,142', C.tape, 6);
  // 上着
  s += `<path d="M74,106 Q96,98 118,108 L116,152 Q96,158 76,152 z" ${st(C.jacket)}/>`;
  s += `<path d="M77,140 Q96,146 116,140 L116,152 Q96,158 76,152 z" fill="${C.jacketS}"/>`;
  s += `<path d="M74,106 Q96,98 118,108 L116,152 Q96,158 76,152 z" fill="none" stroke="${INK}" stroke-width="${O}" stroke-linejoin="round"/>`;
  s += line('M96,108 L96,150', INK, 3);
  return s;
}
function shoe(x, y, rot) {
  return `<g transform="rotate(${rot},${x},${y})"><path d="M${x - 10},${y - 8} q22,-4 26,6 q2,8 -10,8 l-18,0 q-6,-6 2,-14 z" ${st(C.shoe, 5)}/><path d="M${x - 14},${y + 2} l30,0" stroke="${C.shoeS}" stroke-width="4"/></g>`;
}
function leg(pts, shoeRot = 0) {
  const [h, k, f] = pts;
  return limb(`M${h} L${k} L${f}`, C.pants, 17) + shoe(...f.split(',').map(Number), shoeRot);
}
function arm(pts, color = C.jacket) {
  const [s, e, h] = pts;
  return limb(`M${s} L${e}`, color, 14) + limb(`M${e} L${h}`, color, 13) +
    circle(...h.split(',').map(Number), 8, C.skin, 5);
}

function chara({ backLeg, frontLeg, backArm, frontArm, expr, upper = '', capOn = true, extra = '' }) {
  return svg(200, 220, `
<g>${arm(backArm, C.jacketS)}</g>
<g>${leg(backLeg.pts, backLeg.rot)}</g>
<g ${upper}>${torso()}</g>
<g>${leg(frontLeg.pts, frontLeg.rot)}</g>
<g ${upper}>${head(expr, capOn)}</g>
<g ${upper}>${arm(frontArm)}</g>
${extra}`);
}

put('chara/girl_run1.svg', chara({
  backLeg: { pts: ['90,150', '70,172', '42,162'], rot: -30 },
  frontLeg: { pts: ['102,150', '132,168', '128,200'], rot: 0 },
  backArm: ['88,116', '112,128', '124,114'],
  frontArm: ['100,116', '82,138', '70,130'],
  expr: 'run',
}));
put('chara/girl_run2.svg', chara({
  backLeg: { pts: ['92,150', '92,180', '82,202'], rot: 0 },
  frontLeg: { pts: ['100,150', '118,176', '104,196'], rot: 10 },
  backArm: ['88,116', '72,136', '62,124'],
  frontArm: ['100,116', '124,130', '138,116'],
  expr: 'run',
  upper: 'transform="translate(0,4)"',
}));
put('chara/girl_jump.svg', chara({
  backLeg: { pts: ['90,150', '112,166', '92,184'], rot: 20 },
  frontLeg: { pts: ['102,150', '138,154', '130,182'], rot: 0 },
  backArm: ['88,116', '70,96', '62,76'],
  frontArm: ['102,116', '128,96', '140,74'],
  expr: 'jump',
  upper: 'transform="translate(0,-6)"',
}));
put('chara/girl_slide.svg', chara({
  backLeg: { pts: ['92,172', '74,196', '102,206'], rot: 0 },
  frontLeg: { pts: ['104,174', '150,196', '186,200'], rot: -10 },
  backArm: ['88,132', '62,160', '48,184'],
  frontArm: ['100,130', '76,162', '66,190'],
  expr: 'slide',
  upper: 'transform="translate(-6,38) rotate(-16,96,150)"',
}));
put('chara/girl_crash.svg', chara({
  backLeg: { pts: ['92,150', '120,128', '146,140'], rot: -60 },
  frontLeg: { pts: ['102,150', '132,160', '164,150'], rot: -40 },
  backArm: ['88,116', '62,96', '44,104'],
  frontArm: ['100,116', '76,80', '86,58'],
  expr: 'crash',
  capOn: false,
  upper: 'transform="rotate(-24,96,150) translate(-4,10)"',
  extra: cap(-34, -20, -30),
}));

// =====================================================================
// 障害物(左向き = プレイヤーに向かってくる)
// =====================================================================
// 野良犬 160x130
put('obstacle/dog.svg', svg(160, 130, `
${limb('M122,66 Q148,40 140,22', '#FFF6E8', 10)}
${limb('M66,84 L60,118', '#FFF6E8', 11)}${limb('M112,84 L118,118', '#FFF6E8', 11)}
${ell(92, 74, 42, 26, '#FFF6E8')}
<path d="M70,60 q16,-6 26,4 q-6,14 -24,10 z" fill="#C9783B"/>
${ell(92, 74, 42, 26, 'none')}
${limb('M80,90 L76,120', '#FFF6E8', 11)}${limb('M100,90 L104,120', '#FFF6E8', 11)}
${circle(46, 54, 28, '#FFF6E8')}
<path d="M54,30 q14,-10 20,6 q-4,18 -14,20 z" ${st('#C9783B', 5)}/>
<path d="M28,60 q-18,0 -20,12 q14,10 30,4 z" ${st('#FFF6E8', 5)}/>
<path d="M14,72 q8,14 22,8 q-4,-6 -22,-8 z" ${st(C.mouth, 4)}/>
${ell(10, 62, 6, 5, INK, 0)}
<path d="M34,44 l12,6" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>
${ell(38, 52, 4.5, 6, INK, 0)}
`));

// 逆走自転車おじさん 240x250
put('obstacle/bike_man.svg', svg(240, 250, `
${circle(56, 206, 36, 'none')}${circle(56, 206, 8, C.gray, 4)}
${circle(184, 206, 36, 'none')}${circle(184, 206, 8, C.gray, 4)}
${limb('M56,206 L104,150 L164,152 L184,206 M104,150 L120,206 L164,152 M64,128 L104,150', C.jacket, 8)}
${limb('M50,120 L76,124', C.gray, 7)}
${limb('M150,144 L172,144', INK, 6)}
${limb('M150,128 L132,172 L120,206', C.pants, 17)}
${limb('M150,128 L114,160 L106,184', '#3B6FB5', 17)}
<path d="M120,70 Q170,64 168,132 L130,138 Q110,104 120,70 z" ${st('#3BB273')}/>
<path d="M126,118 Q150,124 168,118 L168,132 L130,138 z" fill="#2A8A57"/>
<path d="M120,70 Q170,64 168,132 L130,138 Q110,104 120,70 z" fill="none" stroke="${INK}" stroke-width="${O}" stroke-linejoin="round"/>
${limb('M124,86 L90,104 L64,122', '#3BB273', 14)}
${circle(64, 122, 9, C.skin, 5)}
${circle(96, 58, 36, C.skin)}
<path d="M62,52 Q96,40 130,56 L130,64 Q96,50 62,62 z" fill="${C.skinS}"/>
${circle(96, 58, 36, 'none')}
<path d="M68,36 L120,30 L122,42 L66,48 z" ${st('#FFFFFF', 5)}/>
<path d="M92,34 l-2,12" stroke="${C.jacket}" stroke-width="5"/>
${line('M68,58 l16,-6', INK, 5)}
${ell(76, 66, 5, 8, INK, 0)}
<path d="M64,80 q14,-8 22,4 q-6,16 -20,10 z" ${st(C.mouth, 4)}/>
<path d="M132,40 q10,10 2,20 q-10,-6 -2,-20 z" ${st(C.water, 4)}/>
<path d="M140,62 q8,8 2,16 q-8,-4 -2,-16 z" ${st(C.water, 4)}/>
`));

// 吊り看板(スライディングでくぐる) 200x210
put('obstacle/sign.svg', svg(200, 210, `
${limb('M200,12 L10,12', C.grayS, 10)}
${line('M50,14 L50,60 M150,14 L150,60', INK, 6)}
<rect x="18" y="58" width="164" height="120" rx="10" ${st(C.jacket)}/>
<rect x="18" y="150" width="164" height="28" rx="0" fill="${C.jacketS}"/>
<rect x="18" y="58" width="164" height="120" rx="10" fill="none" stroke="${INK}" stroke-width="${O}"/>
${circle(100, 112, 40, C.white)}
<path d="M70,108 L130,108 Q128,140 100,142 Q72,140 70,108 z" ${st(C.yellow, 5)}/>
${line('M88,98 L110,76 M96,100 L120,80', INK, 5)}
<path d="M80,108 q10,-8 20,0 q10,8 20,0" fill="none" stroke="${C.cap}" stroke-width="4"/>
`));

// 落ちてくる鉄骨 280x80 と 影
put('obstacle/beam.svg', svg(280, 80, `
<rect x="6" y="6" width="268" height="20" rx="4" ${st(C.steel)}/>
<rect x="6" y="54" width="268" height="20" rx="4" ${st(C.steelS)}/>
<rect x="20" y="26" width="240" height="28" ${st(C.steel)}/>
${[40, 80, 120, 160, 200, 240].map((x) => `<circle cx="${x}" cy="40" r="6" ${st(C.steelS, 4)}/>`).join('')}
`));
put('obstacle/beam_shadow.svg', svg(280, 40,
  `<ellipse cx="140" cy="20" rx="130" ry="14" fill="#000" fill-opacity="0.28"/>`));

// 切れた電線(稲妻は fx/lightning を重ねる) 120x300
put('obstacle/wire.svg', svg(120, 300, `
${limb('M60,0 C56,80 70,150 58,230', '#3A3A3A', 9)}
<path d="M44,226 L72,226 L68,262 L48,262 z" ${st(C.gray)}/>
${line('M50,262 L44,282 M58,262 L58,286 M66,262 L74,282', C.yellowS, 5)}
`));

// マンホールの蓋と噴水
put('obstacle/manhole.svg', svg(180, 50, `
${ell(90, 25, 80, 18, C.gray)}
<ellipse cx="90" cy="25" rx="56" ry="11" fill="none" stroke="${C.grayS}" stroke-width="5"/>
${line('M50,25 L130,25 M90,16 L90,34', C.grayS, 4)}
`));
put('obstacle/water_spout.svg', svg(140, 320, `
<path d="M34,320 Q30,120 40,60 Q70,30 100,60 Q110,120 106,320 z" ${st(C.water)}/>
<path d="M54,320 Q52,150 58,80" fill="none" stroke="${C.waterL}" stroke-width="10" stroke-linecap="round"/>
${[[24, 52, 16], [70, 26, 20], [116, 50, 16], [46, 22, 11], [100, 18, 12]].map(([x, y, r]) => circle(x, y, r, C.waterL, 5)).join('')}
`));

// =====================================================================
// エフェクト
// =====================================================================
// 白い渦巻き煙
function smoke(w, h, puffs, swirls) {
  const outline = puffs.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r + O}" fill="${INK}"/>`).join('');
  const fill = puffs.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${C.white}"/>`).join('');
  const sw = swirls.map(([x, y, r]) => line(spiral(x, y, r, 1.7), INK, 4)).join('');
  return svg(w, h, outline + fill + sw);
}
put('fx/smoke.svg', smoke(240, 200,
  [[66, 120, 44], [118, 86, 56], [172, 118, 46], [96, 150, 38], [148, 152, 38]],
  [[118, 88, 30], [66, 122, 22], [172, 120, 24]]));
put('fx/smoke_small.svg', smoke(100, 90, [[38, 50, 24], [64, 42, 22], [56, 62, 18]], [[50, 50, 16]]));

// 紫のジグザグ稲妻
const bolt = [[70, 0], [96, 0], [78, 80], [108, 84], [62, 170], [92, 172], [30, 300], [52, 190], [22, 188], [54, 100], [26, 98]];
const boltIn = [[78, 12], [86, 12], [68, 90], [94, 92], [52, 178], [74, 180], [44, 254], [58, 182], [36, 180], [62, 92], [40, 90]];
put('fx/lightning.svg', svg(130, 304, `
<polygon points="${poly(bolt.map(([x, y]) => [x + 4, y + 2]))}" ${st(C.purple, 7)}/>
<polygon points="${poly(boltIn.map(([x, y]) => [x + 4, y + 2]))}" fill="${C.purpleL}"/>
`));
// 小さなスパーク
put('fx/spark.svg', svg(120, 120, `
<polygon points="${star(60, 60, 6, 54, 16, -Math.PI / 2 + 0.2)}" ${st(C.purple, 5)}/>
<polygon points="${star(60, 60, 6, 26, 8, -Math.PI / 2 + 0.2)}" fill="${C.purpleL}"/>
`));

// 星バースト
put('fx/starburst.svg', svg(240, 240, `
<polygon points="${star(120, 120, 12, 112, 62)}" ${st(C.yellow, 7)}/>
<polygon points="${star(120, 120, 12, 80, 50)}" fill="${C.yellowS}" fill-opacity="0"/>
<polygon points="${star(120, 120, 8, 66, 34, -Math.PI / 2 + 0.2)}" ${st(C.white, 5)}/>
`));
put('fx/star.svg', svg(80, 80, `<polygon points="${star(40, 42, 5, 34, 15)}" ${st(C.yellow, 5)}/>`));

// パステルの四角い紙吹雪
{
  let s = '';
  for (let i = 0; i < 34; i++) {
    const x = 10 + rnd() * 380, y = 10 + rnd() * 240, sz = 10 + rnd() * 12, r = rnd() * 90;
    const c = C.pastel[i % C.pastel.length];
    s += `<rect x="${(x - sz / 2).toFixed(1)}" y="${(y - sz / 2).toFixed(1)}" width="${sz.toFixed(1)}" height="${sz.toFixed(1)}" fill="${c}" stroke="${INK}" stroke-width="3" transform="rotate(${r.toFixed(0)},${x.toFixed(1)},${y.toFixed(1)})"/>`;
  }
  put('fx/confetti.svg', svg(400, 260, s));
  for (let i = 0; i < C.pastel.length; i++) {
    put(`fx/confetti_${i}.svg`, svg(24, 24, `<rect x="3" y="3" width="18" height="18" fill="${C.pastel[i]}" stroke="${INK}" stroke-width="3"/>`));
  }
}

// ギザギザ吹き出し(文字はゲーム側で載せる)
{
  const pts = [];
  const n = 22;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = i % 2 ? 1 : 0.78 + rnd() * 0.06;
    pts.push([170 + Math.cos(a) * 160 * r, 110 + Math.sin(a) * 96 * r]);
  }
  put('fx/bubble_burst.svg', svg(340, 220, `<polygon points="${poly(pts)}" ${st(C.white, 7)}/>`));
}
// 予告の「！」吹き出し
put('fx/bubble_warn.svg', svg(110, 130, `
<path d="M55,8 C92,8 104,30 104,54 C104,82 86,98 66,100 L58,124 L46,99 C22,96 6,80 6,54 C6,28 20,8 55,8 z" ${st(C.yellow, 6)}/>
<path d="M46,24 L64,24 L60,66 L50,66 z" ${st(C.jacket, 4)}/>
${circle(55, 82, 8, C.jacket, 4)}
`));

// 集中線(速度演出) 1280x720
{
  let s = '';
  for (let i = 0; i < 90; i++) {
    const a = rnd() * Math.PI * 2;
    const w = 0.006 + rnd() * 0.012;
    const r0 = 430 + rnd() * 160;
    const p = (ang, r) => [640 + Math.cos(ang) * r * 1.6, 360 + Math.sin(ang) * r];
    s += `<polygon points="${poly([p(a - w, 900), p(a + w, 900), p(a, r0)])}" fill="${INK}"/>`;
  }
  put('fx/speedlines.svg', svg(1280, 720, s));
}

// =====================================================================
// 背景: 商店街(横につなげて流せる 1280x480) と 歩道
// =====================================================================
{
  const walls = ['#FFE9C7', '#FFD1DC', '#D6F0C8', '#FFF3A6', '#CDE7FF'];
  const awn = [C.jacket, C.cap, '#3BB273', '#4F7BE8', C.jacket];
  let s = `<rect width="1280" height="480" fill="#9FE3FF"/>`;
  // 遠くの雲
  for (const [x, y] of [[180, 70], [760, 50], [1120, 90]]) {
    s += [[0, 0, 26], [30, -10, 32], [62, 0, 24]].map(([dx, dy, r]) => `<circle cx="${x + dx}" cy="${y + dy}" r="${r}" fill="#FFFFFF"/>`).join('');
  }
  for (let i = 0; i < 5; i++) {
    const x = i * 256, top = [150, 110, 170, 126, 140][i];
    s += `<rect x="${x}" y="${top}" width="256" height="${480 - top}" ${st(walls[i], OB)}/>`;
    s += `<rect x="${x + 196}" y="${top}" width="60" height="${480 - top}" fill="#000" fill-opacity="0.08"/>`;
    // 屋根
    s += `<rect x="${x - 4}" y="${top - 16}" width="264" height="22" rx="4" ${st('#5B4A6B', OB)}/>`;
    // 2階の窓
    s += `<rect x="${x + 40}" y="${top + 30}" width="70" height="56" rx="4" ${st('#BFEFFF', OB)}/><path d="M${x + 75},${top + 30} l0,56" stroke="${INK}" stroke-width="${OB}"/>`;
    s += `<rect x="${x + 146}" y="${top + 30}" width="70" height="56" rx="4" ${st('#BFEFFF', OB)}/><path d="M${x + 181},${top + 30} l0,56" stroke="${INK}" stroke-width="${OB}"/>`;
    // 縞の日よけ
    const ay = 300;
    let stripes = '';
    for (let k = 0; k < 8; k++) if (k % 2 === 0) stripes += `<rect x="${x + 10 + k * 29.5}" y="${ay}" width="29.5" height="34" fill="${awn[i]}"/>`;
    let scal = `M${x + 10},${ay + 34}`;
    for (let k = 0; k < 8; k++) scal += ` q14.75,18 29.5,0`;
    s += `<rect x="${x + 10}" y="${ay}" width="236" height="34" fill="#FFFFFF"/>${stripes}`;
    s += `<path d="M${x + 10},${ay} L${x + 246},${ay} L${x + 246},${ay + 34} ${scal.replace(/^M[^ ]+/, '').replace(/ q/g, ' q')} " fill="none"/>`;
    s += `<path d="${scal} L${x + 246},${ay} L${x + 10},${ay} z" fill="none" stroke="${INK}" stroke-width="${OB}" stroke-linejoin="round"/>`;
    // ふくらみ部分の色
    for (let k = 0; k < 8; k++) s += `<path d="M${x + 10 + k * 29.5},${ay + 34} q14.75,18 29.5,0 z" fill="${k % 2 === 0 ? awn[i] : '#FFFFFF'}" stroke="${INK}" stroke-width="${OB}" stroke-linejoin="round"/>`;
    // 店先(暗い入口とのれん)
    s += `<rect x="${x + 30}" y="${ay + 52}" width="196" height="${480 - ay - 52}" ${st('#4A3B5C', OB)}/>`;
    for (let k = 0; k < 4; k++) s += `<rect x="${x + 44 + k * 42}" y="${ay + 52}" width="38" height="58" ${st(awn[(i + 2) % 5], OB - 1)}/>`;
  }
  put('bg/street.svg', svg(1280, 480, s));

  let g = `<rect width="1280" height="160" fill="#F2C48D"/>`;
  g += `<rect x="0" y="0" width="1280" height="22" ${st('#D9D3C7', OB)}/>`;
  for (let x = 0; x < 1280; x += 80) g += `<path d="M${x},22 l0,138" stroke="#D9A066" stroke-width="5"/>`;
  g += `<path d="M0,90 L1280,90" stroke="#D9A066" stroke-width="5"/>`;
  put('bg/ground.svg', svg(1280, 160, g));
}

for (const [p, content] of Object.entries(files)) {
  const full = join(OUT, p);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}
console.log(`wrote ${Object.keys(files).length} files to ${OUT}`);

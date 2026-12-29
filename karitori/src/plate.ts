// 画面の枠と札。どの大きさの画面でも角の形がくずれないよう、線で描く
const CREAM = '#fbe6cf', NAVY = '#0f192c', ORANGE = '#ff9a1f', DEEP = '#072a1b', PANEL = '#0a3520';
type P = [number, number];
const poly = (p: P[], fill: string, more = '') => `<path d="M${p.map((q) => q.map((v) => Math.round(v * 10) / 10).join(' ')).join('L')}Z" fill="${fill}" ${more}/>`;
/** しま模様の札と、飾りのバーコード */
const stripes = (x: number, y: number, w: number, h: number, n = Math.round(w / 26)) => { let s = ''; const g = w / n; for (let i = 0; i < n; i++) s += poly([[x + i * g + h * 0.55, y], [x + i * g + h * 0.55 + g * 0.55, y], [x + i * g + g * 0.55, y + h], [x + i * g, y + h]], ORANGE); return `<g>${poly([[x + h * 0.55, y], [x + w + h * 0.55, y], [x + w, y + h], [x, y + h]], NAVY)}${s}</g>`; };
const bars = (x: number, y: number, w: number, h: number, seed = 7) => { let s = '', a = x, r = seed; while (a < x + w) { r = (r * 73 + 41) % 997; const b = 1 + (r % 4) * 0.9; if (a + b > x + w) break; s += `M${a.toFixed(1)} ${y}h${b.toFixed(1)}v${h}h-${b.toFixed(1)}z`; a += b + 1.2 + ((r >> 3) % 3); } return `<path d="${s}" fill="${NAVY}"/>`; };
const dots = (x: number, y: number, dx: number, dy: number, n = 5) => Array.from({ length: n }, (_, i) => `<ellipse cx="${x + dx * i}" cy="${y + dy * i}" rx="5" ry="6" fill="#8b9a8f"/>`).join('');

const jag = (y: number, x0: number, x1: number, n: number, d: number) => Array.from({ length: n + 1 }, (_, i) => `L${(x1 + ((x0 - x1) * i) / n).toFixed(1)} ${y + (i % 2 ? d : 0)}`).join('');
/** お金の札(左上)のデザイン案。どれも 490×150 の中に、数字の <b> を置く */
export const PURSES: { id: string; name: string; html: (em: string) => string }[] = [
  { id: 'tag', name: '荷札', html: (em) => `<svg viewBox="0 0 490 150"><path d="M-30 38C8 14 26 98 62 76" fill="none" stroke="#b8322a" stroke-width="5" stroke-linecap="round"/><path d="M-30 52C0 84 34 46 62 76" fill="none" stroke="#e9dcc4" stroke-width="5" stroke-linecap="round"/>
    <path d="M30 58L74 18H434Q446 18 446 30V122Q446 134 434 134H74L30 94Z" fill="#0003" transform="translate(5 7)"/><path d="M30 58L74 18H434Q446 18 446 30V122Q446 134 434 134H74L30 94Z" fill="#e3b878"/><path d="M44 62L80 30H434V122H80L44 90Z" fill="none" stroke="#8a5a2a" stroke-width="2.5" stroke-dasharray="9 6"/><circle cx="64" cy="76" r="17" fill="#c0392f"/><circle cx="64" cy="76" r="8" fill="#3a2414"/>
    <text x="104" y="54" class="lab" fill="#6b4320">おかね</text><g transform="rotate(-12 392 58)" opacity=".85"><circle cx="392" cy="58" r="25" fill="none" stroke="#c0392f" stroke-width="4"/><g transform="translate(374 40) scale(.0703)" fill="#c0392f">${em}</g></g></svg><b></b>` },
  { id: 'slip', name: 'レシート', html: (em) => `<svg viewBox="0 0 490 150"><rect x="22" y="-40" width="330" height="58" rx="12" fill="#3b2a20"/><rect x="40" y="6" width="294" height="9" rx="4.5" fill="#1b120c"/></svg><div class="roll"><svg viewBox="0 0 270 150" preserveAspectRatio="none"><path d="M0 0H270V138${jag(138, 0, 270, 18, 9)}Z" fill="#fffdf4"/><path d="M0 0H270V16H0Z" fill="#0002"/></svg><i><svg viewBox="0 0 512 512">${em}</svg>かりとり日和</i><b></b><u></u></div>` },
  { id: 'board', name: '黒板', html: (em) => `<svg viewBox="0 0 490 150"><path d="M96 -30V26M394 -30V26" stroke="#c9a06a" stroke-width="7"/><rect x="24" y="24" width="442" height="120" rx="10" fill="#0004" transform="translate(4 6)"/><rect x="24" y="20" width="442" height="120" rx="10" fill="#9a6233"/><path d="M24 34H466M24 128H466" stroke="#7c4a22" stroke-width="2"/><rect x="38" y="33" width="414" height="94" rx="4" fill="#24473b"/><path d="M60 112Q180 98 300 116T440 104M70 52Q200 66 420 48" stroke="#fff" stroke-width="13" opacity=".045" fill="none" stroke-linecap="round"/>
    <g transform="translate(54 46) rotate(-8 34 34) scale(.133)" fill="none" stroke="#ffb36b" stroke-width="17" stroke-linejoin="round">${em}</g><path d="M142 110Q290 102 436 110" stroke="#f4efdf" stroke-width="3" stroke-linecap="round" fill="none" opacity=".8" stroke-dasharray="60 3 90 2"/><rect x="380" y="122" width="44" height="9" rx="3" fill="#f4efdf"/><rect x="346" y="124" width="26" height="7" rx="3" fill="#ffd36b"/><circle cx="96" cy="27" r="6" fill="#4b2c14"/><circle cx="394" cy="27" r="6" fill="#4b2c14"/></svg><b></b>` },
];
/** 日づけと時計の札(右上) */
export const clockPlate = (gear: string) => `<svg viewBox="0 0 400 130">${poly([[10, 30], [26, 12], [330, 12], [330, 118], [118, 118], [100, 104], [22, 104], [10, 90]], CREAM)}${poly([[22, 38], [34, 24], [330, 24], [330, 92], [34, 92], [22, 80]], NAVY)}${stripes(128, 97, 118, 17, 6)}<circle cx="336" cy="65" r="58" fill="${CREAM}"/><circle cx="336" cy="65" r="50" fill="${NAVY}"/></svg><span class="gear">${gear}</span><b></b><em></em><u><s></s></u>`;
export const smallPlate = (w: number) => `<svg viewBox="0 0 ${w} 66">${poly([[0, 0], [w - 22, 0], [w, 24], [w - 6, 60], [w - 14, 66], [24, 66], [8, 44]], CREAM)}${poly([[22, 10], [w - 30, 10], [w - 11, 30], [w - 16, 56], [34, 56], [20, 42]], NAVY)}</svg>`;
/** 見出しの札 */
export const headPlate = (t: string, sub: string) => `<svg viewBox="0 0 600 156">${poly([[0, 0], [600, 0], [600, 112], [530, 153], [76, 153], [0, 108]], CREAM)}${bars(18, 11, 564, 22, 31)}${poly([[18, 43], [582, 43], [582, 103], [534, 127], [66, 127], [18, 97]], NAVY)}${stripes(326, 127, 190, 26, 8)}<text x="300" y="101" class="ttl">${t}</text><text x="86" y="145" class="sub">${sub}</text></svg>`;

/** ツリーの画面ぜんたいの枠。u: 1920×1080 を 1 とした大きさ / art: 奥にうすく見せる絵 */
export function frame(W: number, H: number, art: (x: number, y: number, s: number, r: number, k: number) => string) {
  const u = Math.max(0.62, Math.min(W / 1920, H / 1080)), w = W / u, h = H / u;
  const half: string[] = []; for (const [cx, cy, n] of [[w * 0.075, h * 0.33, 7], [w * 0.75, h * 0.18, 9], [w * 0.4, h * 0.86, 8], [w * 0.84, h * 0.5, 6]]) for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const d = Math.hypot(i, j) / n; if (d < 1) half.push(`<circle cx="${cx + i * 17 + (j % 2) * 8}" cy="${cy + j * 15}" r="${(5.2 * (1 - d)).toFixed(1)}"/>`); }
  return { u, svg: `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
    ${poly([[415, h - 32], [w - 400, h - 32], [w - 424, h], [425, h]], DEEP)}
    ${poly([[18, h - 210], [18, h - 114], [94, h - 30], [w / 2 - 180, h - 30], [w / 2 - 154, h - 15], [w / 2 + 154, h - 15], [w / 2 + 180, h - 30], [w - 94, h - 30], [w - 18, h - 114], [w - 18, h - 210]], CREAM)}
    ${poly([[165, 22], [w - 165, 22], [w - 20, 195], [w - 20, h - 210], [w - 36, h - 172], [w - 36, h - 116], [w - 90, h - 55], [90, h - 55], [36, h - 116], [36, h - 172], [20, h - 210], [20, 195]], DEEP)}
    <g fill="none" stroke="${CREAM}" stroke-width="2.6"><path d="M360 57H${w - 172}L${w - 52} 196V${h - 128}"/><path d="M52 180V${h - 128}"/><path d="M104 ${h - 74}H${w - 330}"/></g>
    <path d="M75 70H${w - 150}L${w - 75} 150V${h - 90}H75Z" fill="${PANEL}"/>
    <g fill="#fff" opacity=".045">${half.join('')}</g><g fill="#bff2cf" opacity=".055">${art(w * 0.2, h * 0.42, 420, -14, 0)}${art(w * 0.21, h * 0.68, 210, 18, 1)}${art(w * 0.47, h * 0.62, 260, -16, 2)}${art(w * 0.63, h * 0.16, 260, 10, 3)}${art(w * 0.72, h * 0.4, 190, 24, 1)}${art(w * 0.5, h * 0.88, 190, 30, 4)}${art(w * 0.86, h * 0.72, 330, -10, 5)}${art(w * 0.39, h * 0.2, 180, 20, 4)}</g>
    <g fill="#8b9a8f">${dots(478, 37, 15, 0)}${dots(w - 538, 37, 15, 0)}${dots(35, 206, 0, 17)}${dots(35, h - 290, 0, 17)}${dots(w - 35, 206, 0, 17)}${dots(w - 35, h - 300, 0, 17)}<rect x="30" y="${h * 0.385}" width="10" height="${h * 0.2}" rx="5"/><rect x="${w - 40}" y="${h * 0.385}" width="10" height="${h * 0.2}" rx="5"/></g>${bars(w / 2 - 146, h - 44, 292, 22, 113)}</svg>` };
}

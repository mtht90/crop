// カードの見た目(枠・絵・ホロ加工)
import { CARDS, CARD_LIST, RARITY_NAME, type Fmt } from './cards';
import { ART } from './artinfo';
import { FLAVOR } from './flavor';
import { ic } from './icons';
import type { CardInst } from './run';

export const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);

export const plainFmt: Fmt = { d: (n) => String(n), b: (n) => String(n) };

const TYPE_ICON = { attack: 'katana', skill: 'scroll-unfurled', power: 'lotus-flower' } as const;
const BAND = { attack: '攻撃札', skill: '術札', power: '秘伝札' } as const;
const RARITY_MARK = { basic: '◇', common: '●', uncommon: '◆', rare: '★' } as const;
const NO = new Map(CARD_LIST.map((d, i) => [d.id, i + 1]));
const TOTAL = String(CARD_LIST.length).padStart(3, '0');

/** 説明文の決まった言葉を目立たせる */
const KEYWORDS = ['ダメージ', 'ブロック', '灯', '脆弱', '弱体', '毒', '力', '敏捷', 'エネルギー', '廃棄', '棘', '不動', '引く'];
function decorate(html: string) {
  return html.replace(new RegExp(`(${KEYWORDS.join('|')})`, 'g'), '<em>$1</em>');
}

export function cardCost(ci: CardInst) {
  const d = CARDS[ci.id];
  return ci.up && d.upCost !== undefined ? d.upCost : d.cost;
}

export function artUrl(kind: 'card' | 'enemy' | 'bg', id: string) {
  return `assets/${kind}/${id}.webp`;
}

export function cardHtml(ci: CardInst, o: { f?: Fmt; attrs?: string; cls?: string; price?: number; big?: boolean } = {}) {
  const d = CARDS[ci.id];
  const f = o.f ?? plainFmt;
  const cost = cardCost(ci);
  const cheaper = ci.up && d.upCost !== undefined && d.upCost < d.cost;
  const exhaust = d.exhaust === true || (d.exhaust === 'base' && !ci.up);
  const text = d.desc(ci.up, f).split('\n').join('<br>');
  const len = d.desc(ci.up, plainFmt).replace(/\s/g, '').length + (exhaust ? 3 : 0);
  const art = ART.card[d.id];
  const no = String(NO.get(d.id) ?? 0).padStart(3, '0');
  return `<div class="card t-${d.type} r-${d.rarity}${ci.up ? ' up' : ''}${o.big ? ' big' : ''} ${o.cls ?? ''}" ${o.attrs ?? ''}>
    <div class="cframe">
      <div class="chead">
        <div class="cgem${cheaper ? ' cheaper' : ''}"><b>${d.unplayable ? '-' : cost}</b></div>
        <div class="cname"><span>${esc(d.name)}</span>${ci.up ? '<i>+</i>' : ''}</div>
        <div class="ctype">${ic(TYPE_ICON[d.type])}</div>
      </div>
      <div class="cart">
        <img src="${artUrl('card', d.id)}" alt="" draggable="false" loading="lazy" decoding="async">
        <div class="cby">画・${art ? esc(art.a) : ''}</div>
      </div>
      <div class="cband"><span class="ctn">${BAND[d.type]}</span>${exhaust ? '<span class="cex">廃棄</span>' : ''}${d.ethereal ? '<span class="cex">霞</span>' : ''}<span class="crar"><small>${RARITY_NAME[d.rarity]}</small>${RARITY_MARK[d.rarity]}</span></div>
      <div class="ctext">
        <div class="cdesc${len > 24 ? ' vlong' : len > 15 ? ' long' : ''}">${decorate(text)}</div>
        ${o.big && FLAVOR[d.id] ? `<div class="cflav">${esc(FLAVOR[d.id])}</div>` : ''}
      </div>
      <div class="cfoot"><span class="cset">${ic('oni')}鬼祓</span><span class="cno">${no}/${TOTAL}</span><span class="crar2">${RARITY_MARK[d.rarity]}</span></div>
    </div>
    <div class="cholo"></div><div class="cglare"></div>
    ${o.price !== undefined ? `<div class="price">${ic('two-coins')}${o.price}</div>` : ''}
  </div>`;
}

/** 裏面 */
export function cardBack(cls = '') {
  return `<div class="card back ${cls}"><div class="bk">${ic('oni')}<span>鬼祓</span></div></div>`;
}

/** 大きく見せたカードを指やマウスで傾ける */
export function tiltable(el: HTMLElement) {
  const set = (x: number, y: number) => {
    const r = el.getBoundingClientRect();
    const px = Math.max(0, Math.min(1, (x - r.left) / r.width));
    const py = Math.max(0, Math.min(1, (y - r.top) / r.height));
    el.style.setProperty('--mx', `${px * 100}%`);
    el.style.setProperty('--my', `${py * 100}%`);
    el.style.setProperty('--rx', `${(0.5 - py) * 22}deg`);
    el.style.setProperty('--ry', `${(px - 0.5) * 26}deg`);
    el.style.setProperty('--hyp', String(Math.min(1, Math.hypot(px - 0.5, py - 0.5) * 2)));
    el.classList.add('tilting');
  };
  const reset = () => {
    el.classList.remove('tilting');
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  };
  el.addEventListener('pointermove', (e) => set(e.clientX, e.clientY));
  el.addEventListener('pointerdown', (e) => set(e.clientX, e.clientY));
  el.addEventListener('pointerleave', reset);
  // 触っていないときはゆっくり揺らしてホロを見せる
  let t = 0;
  let raf = 0;
  const idle = () => {
    if (!el.isConnected) { cancelAnimationFrame(raf); return; }
    if (!el.classList.contains('tilting')) {
      t += 0.012;
      const px = 0.5 + Math.sin(t) * 0.32;
      const py = 0.5 + Math.cos(t * 0.7) * 0.22;
      el.style.setProperty('--mx', `${px * 100}%`);
      el.style.setProperty('--my', `${py * 100}%`);
      el.style.setProperty('--rx', `${(0.5 - py) * 14}deg`);
      el.style.setProperty('--ry', `${(px - 0.5) * 18}deg`);
      el.style.setProperty('--hyp', '0.5');
    }
    raf = requestAnimationFrame(idle);
  };
  raf = requestAnimationFrame(idle);
}

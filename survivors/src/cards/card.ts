// TCG 風カードの DOM を作る。絵はすべて外部素材(カード枠:MarcixLab、アイコン:Ravenmore)。
// コードで作るのは、重ね方・色の乗せ方・光り方・動きだけ。
import { RARITY_LABEL, type CardData } from '../data/cards';

const A = './assets';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function img(cls: string, src: string) {
  const i = el('img', cls);
  i.src = src;
  i.alt = '';
  i.draggable = false;
  return i;
}

function levelText(c: CardData) {
  if (c.level === 'new') return 'NEW';
  if (c.level === 'max') return 'MAX';
  return `${c.level.to}`;
}

function front(c: CardData) {
  const f = el('div', 'face front');
  const art = el('div', 'art');
  art.append(el('div', 'art-glow'), img('art-icon', `${A}/icons/${c.icon}`));
  f.append(art);
  f.append(el('div', 'art-holo'));
  f.append(img('frame', `${A}/card/frame_gear_mech.png`));
  f.append(el('div', 'tint'));
  f.append(el('div', 'name', c.name));
  const cost = el('div', 'cost');
  cost.append(el('span', '', levelText(c)));
  if (typeof c.level === 'object') cost.append(el('small', '', `Lv${c.level.from}→`));
  f.append(cost);
  f.append(el('div', 'type', c.kind));
  const text = el('div', 'text');
  for (const l of c.lines) {
    const row = el('div', 'line');
    row.append(el('span', 'label', l.label));
    if (l.to) {
      const v = el('span', 'value');
      if (l.from) v.append(el('span', 'from', l.from), el('span', 'arrow', '→'));
      v.append(el('span', 'to', l.to));
      row.append(v);
    }
    text.append(row);
  }
  text.append(el('div', 'flavor', c.flavor));
  f.append(text);
  f.append(img('core', `${A}/card/core_3_rare.png`));
  const foot = el('div', 'foot');
  foot.append(el('span', '', `NR-${String(c.no).padStart(3, '0')}`), el('span', '', RARITY_LABEL[c.rarity]));
  f.append(foot);
  f.append(el('div', 'holo'), el('div', 'glare'), el('div', 'sparkles'));
  return f;
}

function back() {
  const b = el('div', 'face back');
  const art = el('div', 'art back-art');
  art.append(el('div', 'art-glow'), img('back-ufo', `${A}/card/ufo.png`));
  b.append(art);
  b.append(img('frame', `${A}/card/frame_gear_mech.png`));
  b.append(el('div', 'tint'));
  b.append(el('div', 'name back-title', 'NOVA ROGU'));
  const text = el('div', 'text back-text');
  text.append(img('back-sat', `${A}/card/satellite.png`), img('back-planet', `${A}/card/token_planet.png`));
  b.append(text);
  b.append(el('div', 'glare'));
  return b;
}

export interface CardView {
  root: HTMLElement;
  data: CardData;
  /** 表にする(true)/裏にする(false) */
  setFaceUp(up: boolean): void;
}

export function createCard(data: CardData): CardView {
  const root = el('div', `card r-${data.rarity}`);
  const flip = el('div', 'flip');
  flip.append(front(data), back());
  root.append(flip);
  root.dataset.rarity = data.rarity;
  return {
    root,
    data,
    setFaceUp(up) {
      root.classList.toggle('face-up', up);
    },
  };
}

/** 指やマウス、スマホの傾きに合わせて、カードを少し傾けてホロの光を動かす */
export function attachTilt(target: HTMLElement) {
  const set = (x: number, y: number) => {
    // x, y は 0〜1
    target.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
    target.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
    target.style.setProperty('--rx', `${((0.5 - y) * 16).toFixed(2)}deg`);
    target.style.setProperty('--ry', `${((x - 0.5) * 20).toFixed(2)}deg`);
  };
  const onMove = (e: PointerEvent) => {
    const r = target.getBoundingClientRect();
    set(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)));
  };
  const onLeave = () => set(0.5, 0.5);
  const onTilt = (e: DeviceOrientationEvent) => {
    if (e.beta == null || e.gamma == null) return;
    // 持っている角度(だいたい 45°)を中心にする
    set(0.5 + Math.max(-1, Math.min(1, e.gamma / 30)) / 2, 0.5 + Math.max(-1, Math.min(1, (e.beta - 45) / 30)) / 2);
  };
  target.addEventListener('pointermove', onMove);
  target.addEventListener('pointerleave', onLeave);
  window.addEventListener('deviceorientation', onTilt);
  set(0.5, 0.5);
  return () => {
    target.removeEventListener('pointermove', onMove);
    target.removeEventListener('pointerleave', onLeave);
    window.removeEventListener('deviceorientation', onTilt);
  };
}

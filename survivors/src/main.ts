// カード見本(M0.5):レベルアップでカードが配られ、めくれ、選んで HUD に収まるまで。
import './style.css';
import './cards/card.css';
import { createCard, attachTilt, type CardView } from './cards/card';
import { drawCards, SAMPLE_CARDS, type CardData, type Rarity } from './data/cards';
import { sprite, KAWAII } from './ui/sprite';

const W = 390;
const H = 844;
const CARD_W = 300;
const CARD_H = (CARD_W * 717) / 512;

const app = document.getElementById('app')!;
const stage = document.createElement('div');
stage.className = 'stage';
app.append(stage);

// 画面に合わせて 390×844 の舞台を拡大・縮小する
function fit() {
  const s = Math.min(window.innerWidth / W, window.innerHeight / H);
  stage.style.transform = `translate(-50%, -50%) scale(${s})`;
}
window.addEventListener('resize', fit);
fit();

// ---------- HUD ----------
const hud = document.createElement('div');
hud.className = 'hud';
const lv = document.createElement('div');
lv.className = 'hud-lv';
let level = 3;
lv.textContent = `Lv ${level}`;
const slots = document.createElement('div');
slots.className = 'hud-slots';
const slotEls: HTMLElement[] = [];
for (let i = 0; i < 6; i++) {
  const s = sprite(KAWAII.squarePink, 44);
  s.classList.add('hud-slot');
  slots.append(s);
  slotEls.push(s);
}
hud.append(lv, slots);
stage.append(hud);
const owned: CardData[] = [];

// ---------- ボタン ----------
function button(label: string, box: (typeof KAWAII)[keyof typeof KAWAII], width: number, onTap: () => void) {
  const b = sprite(box, width);
  b.classList.add('btn');
  const t = document.createElement('span');
  t.textContent = label;
  b.append(t);
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!b.classList.contains('off')) onTap();
  });
  stage.append(b);
  return {
    el: b,
    show(x: number, y: number) {
      b.style.left = `${x - width / 2}px`;
      b.style.top = `${y}px`;
      b.classList.add('shown');
    },
    hide() {
      b.classList.remove('shown');
    },
    setLabel(s: string) {
      t.textContent = s;
    },
    setEnabled(on: boolean) {
      b.classList.toggle('off', !on);
    },
  };
}

const btnLevelUp = button('レベルアップ!', KAWAII.pillPink, 220, () => void levelUp());
const btnReroll = button('選び直し', KAWAII.pillBlue, 150, () => void reroll());
const btnPick = button('これにする', KAWAII.pillPink, 180, () => void pick());
const btnBack = button('もどる', KAWAII.pillPurple, 130, () => unfocus());
btnLevelUp.show(W / 2, 690);

const galleryLink = document.createElement('button');
galleryLink.className = 'text-link';
galleryLink.textContent = '全カードを見る';
galleryLink.addEventListener('click', () => toggleGallery());
stage.append(galleryLink);

// ---------- カードを置く・動かす ----------
interface Pose {
  x: number;
  y: number;
  s: number;
  r: number;
}
const poseOf = new WeakMap<CardView, Pose>();
function poseCss(p: Pose) {
  return `translate(${p.x - CARD_W / 2}px, ${p.y - CARD_H / 2}px) rotate(${p.r}deg) scale(${p.s})`;
}
function place(c: CardView, p: Pose) {
  poseOf.set(c, p);
  c.root.style.transform = poseCss(p);
}
function move(c: CardView, p: Pose, ms: number, easing = 'cubic-bezier(.2,.8,.2,1)', delay = 0) {
  const from = poseOf.get(c) ?? p;
  poseOf.set(c, p);
  const a = c.root.animate([{ transform: poseCss(from) }, { transform: poseCss(p) }], { duration: ms, easing, delay, fill: 'both' });
  return a.finished.then(() => {
    c.root.style.transform = poseCss(p);
    a.cancel();
  });
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const DECK: Pose = { x: W / 2, y: 735, s: 0.28, r: 0 };
const DECK_HIDDEN: Pose = { x: W / 2, y: H + 160, s: 0.3, r: 0 };
const ROW_S = 0.38;
const rowPose = (i: number): Pose => ({ x: W / 2 + (i - 1) * 124, y: 440, s: ROW_S, r: (i - 1) * 3 });
const FOCUS: Pose = { x: W / 2, y: 345, s: 1, r: 0 };

const REVEAL_DELAY: Record<Rarity, number> = { common: 220, rare: 420, epic: 760, legend: 1250 };

// ---------- 演出の部品 ----------
const dim = document.createElement('div');
dim.className = 'dim';
stage.append(dim);

function burst(p: Pose, rarity: Rarity) {
  const b = document.createElement('div');
  b.className = `burst b-${rarity}`;
  b.style.left = `${p.x}px`;
  b.style.top = `${p.y}px`;
  stage.append(b);
  b.animate(
    [
      { transform: 'translate(-50%,-50%) scale(0.2)', opacity: 1 },
      { transform: 'translate(-50%,-50%) scale(2.4)', opacity: 0 },
    ],
    { duration: rarity === 'legend' ? 900 : 600, easing: 'cubic-bezier(.1,.7,.3,1)' },
  ).finished.then(() => b.remove());
}
function flash(color: string, ms = 500) {
  const f = document.createElement('div');
  f.className = 'flash';
  f.style.background = color;
  stage.append(f);
  f.animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: ms, easing: 'ease-out' }).finished.then(() => f.remove());
}
function shake(c: CardView, ms: number) {
  const p = poseOf.get(c)!;
  const k: Keyframe[] = [];
  for (let i = 0; i <= 10; i++) {
    const a = i === 10 ? 0 : (i % 2 ? 1 : -1) * (2 + i * 0.5);
    k.push({ transform: poseCss({ ...p, r: p.r + a, x: p.x + a * 0.6 }) });
  }
  return c.root.animate(k, { duration: ms, easing: 'ease-in' }).finished;
}
async function levelUpIntro() {
  dim.classList.add('on');
  const ring = document.createElement('div');
  ring.className = 'lvup-ring';
  const text = document.createElement('div');
  text.className = 'lvup-text';
  text.textContent = 'LEVEL UP!';
  stage.append(ring, text);
  ring.animate(
    [
      { transform: 'translate(-50%,-50%) scale(0.1)', opacity: 1 },
      { transform: 'translate(-50%,-50%) scale(3)', opacity: 0 },
    ],
    { duration: 800, easing: 'cubic-bezier(.1,.7,.3,1)' },
  ).finished.then(() => ring.remove());
  text.animate(
    [
      { transform: 'translate(-50%,-50%) scale(0.3)', opacity: 0 },
      { transform: 'translate(-50%,-50%) scale(1.15)', opacity: 1, offset: 0.25 },
      { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: 0.7 },
      { transform: 'translate(-50%,-80%) scale(1)', opacity: 0 },
    ],
    { duration: 1100, easing: 'ease-out' },
  ).finished.then(() => text.remove());
  level++;
  lv.textContent = `Lv ${level}`;
  await wait(700);
}

// ---------- 山札と配る流れ ----------
let deck: CardView[] = [];
let hand: CardView[] = [];
let state: 'idle' | 'busy' | 'row' | 'focus' = 'idle';
let rerolls = 2;
let focused: CardView | null = null;
let untilt: (() => void) | null = null;
let firstDeal = true;

function makeDeck() {
  deck = [];
  for (let i = 0; i < 3; i++) {
    const c = createCard(SAMPLE_CARDS[0]);
    c.root.classList.add('deck-card');
    stage.append(c.root);
    place(c, { ...DECK_HIDDEN, x: DECK_HIDDEN.x + i * 2, y: DECK_HIDDEN.y - i * 3 });
    deck.push(c);
  }
}

async function deal() {
  // 最初の1回は、レア度の違いが分かるように レア・エピック・レジェンド を出す
  const picks = firstDeal ? [SAMPLE_CARDS[2], SAMPLE_CARDS[4], SAMPLE_CARDS[6]] : drawCards(3);
  firstDeal = false;
  hand = picks.map((d) => {
    const c = createCard(d);
    stage.append(c.root);
    place(c, DECK);
    return c;
  });
  for (let i = 0; i < hand.length; i++) {
    void move(hand[i], rowPose(i), 420, 'cubic-bezier(.2,.9,.25,1.15)');
    await wait(170);
  }
  await wait(350);
  for (let i = 0; i < hand.length; i++) {
    const c = hand[i];
    const r = c.data.rarity;
    if (r === 'epic' || r === 'legend') await shake(c, REVEAL_DELAY[r]);
    else await wait(REVEAL_DELAY[r]);
    c.setFaceUp(true);
    burst(rowPose(i), r);
    if (r === 'legend') flash('radial-gradient(circle at 50% 52%, #fff6c4, #ffc83d80 40%, transparent 75%)', 700);
    await wait(260);
  }
}

async function levelUp() {
  if (state !== 'idle') return;
  state = 'busy';
  btnLevelUp.hide();
  galleryLink.classList.add('hidden');
  await levelUpIntro();
  makeDeck();
  await Promise.all(deck.map((c, i) => move(c, { ...DECK, x: DECK.x + i * 2, y: DECK.y - i * 3 }, 380, 'cubic-bezier(.2,.9,.3,1.2)', i * 40)));
  rerolls = 2;
  await deal();
  showRowButtons();
  state = 'row';
}

function showRowButtons() {
  btnReroll.setLabel(`選び直し ${rerolls}`);
  btnReroll.setEnabled(rerolls > 0);
  btnReroll.show(W / 2, 560);
}

async function returnToDeck(cards: CardView[]) {
  for (const c of cards) c.setFaceUp(false);
  await wait(300);
  await Promise.all(cards.map((c, i) => move(c, DECK, 320, 'cubic-bezier(.5,0,.75,0)', i * 60)));
  for (const c of cards) c.root.remove();
}

async function reroll() {
  if (state !== 'row' || rerolls <= 0) return;
  state = 'busy';
  rerolls--;
  btnReroll.hide();
  await returnToDeck(hand);
  // 山札を切る
  await Promise.all(
    deck.map((c, i) => {
      const p = poseOf.get(c)!;
      const off = (i - 1) * 34;
      return c.root
        .animate(
          [
            { transform: poseCss(p) },
            { transform: poseCss({ ...p, x: p.x + off, r: off / 4 }) },
            { transform: poseCss({ ...p, x: p.x - off * 0.6, r: -off / 6 }) },
            { transform: poseCss(p) },
          ],
          { duration: 520, easing: 'ease-in-out' },
        )
        .finished;
    }),
  );
  await deal();
  showRowButtons();
  state = 'row';
}

function focusCard(c: CardView) {
  if (state !== 'row') return;
  state = 'focus';
  focused = c;
  btnReroll.hide();
  for (const o of hand) if (o !== c) o.root.classList.add('dimmed');
  c.root.classList.add('focused');
  void move(c, FOCUS, 380, 'cubic-bezier(.2,.9,.3,1.1)').then(() => {
    c.root.classList.add('tilting');
    untilt = attachTilt(c.root);
  });
  btnBack.show(W / 2 - 92, 600);
  btnPick.show(W / 2 + 72, 600);
}

function unfocus() {
  if (state !== 'focus' || !focused) return;
  const c = focused;
  const i = hand.indexOf(c);
  untilt?.();
  untilt = null;
  c.root.classList.remove('tilting', 'focused');
  c.root.style.removeProperty('--rx');
  c.root.style.removeProperty('--ry');
  for (const o of hand) o.root.classList.remove('dimmed');
  btnBack.hide();
  btnPick.hide();
  focused = null;
  void move(c, rowPose(i), 320).then(() => {
    state = 'row';
    showRowButtons();
  });
}

async function pick() {
  if (state !== 'focus' || !focused) return;
  state = 'busy';
  const c = focused;
  untilt?.();
  untilt = null;
  c.root.classList.remove('tilting');
  c.root.style.removeProperty('--rx');
  c.root.style.removeProperty('--ry');
  btnBack.hide();
  btnPick.hide();
  // 選んだカードは HUD の枠へ飛んでいく
  const slotIndex = Math.min(owned.length, slotEls.length - 1);
  const slot = slotEls[slotIndex];
  const sr = slot.getBoundingClientRect();
  const st = stage.getBoundingClientRect();
  const k = st.width / W;
  const target: Pose = { x: (sr.left + sr.width / 2 - st.left) / k, y: (sr.top + sr.height / 2 - st.top) / k, s: 0.08, r: 0 };
  burst(FOCUS, c.data.rarity);
  await move(c, { ...FOCUS, s: 1.08 }, 140, 'ease-out');
  const others = hand.filter((o) => o !== c);
  void returnToDeck(others);
  await move(c, target, 520, 'cubic-bezier(.6,-0.2,.4,1)');
  c.root.remove();
  owned[slotIndex] = c.data;
  slot.querySelector('img')?.remove();
  const icon = document.createElement('img');
  icon.src = `./assets/icons/${c.data.icon}`;
  icon.className = `hud-icon r-${c.data.rarity}`;
  slot.append(icon);
  slot.animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'cubic-bezier(.2,1.6,.4,1)' });
  await wait(300);
  await Promise.all(deck.map((d, i) => move(d, DECK_HIDDEN, 360, 'ease-in', i * 40)));
  for (const d of deck) d.root.remove();
  deck = [];
  hand = [];
  focused = null;
  for (const o of others) o.root.remove();
  dim.classList.remove('on');
  btnLevelUp.show(W / 2, 690);
  galleryLink.classList.remove('hidden');
  state = 'idle';
}

stage.addEventListener('click', (e) => {
  if (state !== 'row') return;
  const t = (e.target as HTMLElement).closest('.card');
  const c = hand.find((h) => h.root === t);
  if (c) focusCard(c);
});

// ---------- 全カード一覧(見本の確認用) ----------
let gallery: HTMLElement | null = null;
function toggleGallery() {
  if (gallery) {
    gallery.remove();
    gallery = null;
    galleryLink.textContent = '全カードを見る';
    btnLevelUp.show(W / 2, 690);
    return;
  }
  btnLevelUp.hide();
  galleryLink.textContent = 'とじる';
  gallery = document.createElement('div');
  gallery.className = 'gallery';
  const all = [...SAMPLE_CARDS];
  const s = 0.4;
  all.forEach((d, i) => {
    const c = createCard(d);
    c.setFaceUp(true);
    const col = i % 3;
    const row = Math.floor(i / 3);
    c.root.style.transform = poseCss({ x: 70 + col * 125, y: 190 + row * 178, s, r: 0 });
    gallery!.append(c.root);
  });
  const backCard = createCard(SAMPLE_CARDS[0]);
  backCard.root.style.transform = poseCss({ x: 70 + 1 * 125, y: 190 + 2 * 178, s, r: 0 });
  gallery.append(backCard.root);
  stage.append(gallery);
}

// 画面の文字・ボタン(DOM)。選択は Promise で返す
import * as THREE from 'three';
import { audio } from './audio';
import { ICONS, DICE_BY_ID, ITEM_BY_ID, CHARS, MAX_DICE, MAX_ITEMS, STAR_PRICE, type DiceDef, type ItemDef, type IconName } from './defs';

const BASE = import.meta.env.BASE_URL;
export const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
export const ico = (n: IconName, cls = 'ico') => `<i class="${cls}">${ICONS[n]}</i>`;
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
export const thumbUrl = (i: number) => `${BASE}vrm/thumbs/${CHARS[i].thumb}`;

export function el(html: string): HTMLElement {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// サイコロのアイコン(色つきの丸)
export function diceBadge(d: DiceDef, cls = 'dbadge') {
  return `<span class="${cls}" style="--c:${hex(d.color)};--ink:${hex(d.ink)}">${ICONS[d.icon]}</span>`;
}
export function itemBadge(d: ItemDef, cls = 'ibadge') {
  return `<span class="${cls} r${d.rarity}">${ICONS[d.icon]}</span>`;
}
export function facesText(d: DiceDef) {
  const f = d.faces.map((v) => (v === 99 ? '★' : v < 0 ? `−${-v}` : String(v)));
  const uniq = [...new Set(f)];
  const s = uniq.length > 8 ? `${f[0]}〜${f[f.length - 1] === '★' ? f[f.length - 2] + '・★' : f[f.length - 1]}` : uniq.join('・');
  return (d.count ?? 1) > 1 ? `${s} ×${d.count}` : s;
}

export interface PView {
  name: string; char: number; color: string; human: boolean; coins: number; stars: number;
  dice: string[]; items: string[]; rank: number; active: boolean;
}

interface Label { el: HTMLElement; get: () => THREE.Vector3 | null; dy: number }

export class UI {
  root = $('#ui');
  private labels = new Set<Label>();
  private v = new THREE.Vector3();
  camera!: THREE.Camera;
  private keyHandlers: ((e: KeyboardEvent) => boolean)[] = [];

  constructor() {
    addEventListener('keydown', (e) => {
      for (let i = this.keyHandlers.length - 1; i >= 0; i--) if (this.keyHandlers[i](e)) { e.preventDefault(); return; }
    });
  }
  private onKey(f: (e: KeyboardEvent) => boolean) {
    this.keyHandlers.push(f);
    return () => { const i = this.keyHandlers.indexOf(f); if (i >= 0) this.keyHandlers.splice(i, 1); };
  }

  // ---------- 3D に付いていく文字 ----------
  label(get: () => THREE.Vector3 | null, html: string, cls = 'lab', dy = 0): Label {
    const e = el(`<div class="${cls}">${html}</div>`);
    $('#labels').appendChild(e);
    const L = { el: e, get, dy };
    this.labels.add(L);
    this.place(L);
    return L;
  }
  unlabel(L: Label | null | undefined, anim = true) {
    if (!L) return;
    this.labels.delete(L);
    if (anim) { L.el.classList.add('out'); setTimeout(() => L.el.remove(), 350); } else L.el.remove();
  }
  // ふわっと上がって消える文字(+3 など)
  pop(at: THREE.Vector3, html: string, cls = 'pop') {
    const p = at.clone();
    const L = this.label(() => p, html, cls);
    setTimeout(() => this.unlabel(L, false), 1500);
  }
  private place(L: Label) {
    const p = L.get();
    if (!p || !this.camera) { L.el.style.display = 'none'; return; }
    this.v.copy(p).project(this.camera);
    if (this.v.z > 1) { L.el.style.display = 'none'; return; }
    L.el.style.display = '';
    const x = (this.v.x * 0.5 + 0.5) * innerWidth, y = (-this.v.y * 0.5 + 0.5) * innerHeight + L.dy;
    L.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }
  update() {
    for (const L of this.labels) this.place(L);
  }

  // ---------- 大きな文字 ----------
  async banner(text: string, sub = '', color = '#ff5d6c', ms = 1500) {
    const b = el(`<div class="banner" style="--c:${color}"><b>${text}</b>${sub ? `<span>${sub}</span>` : ''}</div>`);
    $('#banners').appendChild(b);
    await wait(ms);
    b.classList.add('out');
    setTimeout(() => b.remove(), 400);
    await wait(250);
  }
  toast(html: string, ms = 2200) {
    const t = el(`<div class="toast">${html}</div>`);
    $('#toasts').appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 400); }, ms);
  }
  // 話す人つきのメッセージ(クリックか時間で進む)
  async say(html: string, who: { icon?: IconName; img?: string; name?: string } = {}, ms = 1800, wantClick = false) {
    const box = el(`<div class="say">${who.img ? `<img src="${who.img}">` : who.icon ? ico(who.icon, 'sico') : ''}<div>${who.name ? `<em>${who.name}</em>` : ''}<p>${html}</p></div>${wantClick ? '<kbd>▶</kbd>' : ''}</div>`);
    $('#says').appendChild(box);
    await new Promise<void>((res) => {
      let done = false;
      const fin = () => { if (done) return; done = true; off(); res(); };
      const off = this.onKey((e) => { if (e.key === ' ' || e.key === 'Enter') { fin(); return true; } return false; });
      box.addEventListener('pointerdown', fin);
      if (!wantClick) setTimeout(fin, ms);
    });
    box.classList.add('out');
    setTimeout(() => box.remove(), 300);
  }

  // ---------- プレイヤーの情報 ----------
  players(ps: PView[]) {
    const host = $('#players');
    host.innerHTML = ps.map((p, i) => `
      <div class="pc p${i} ${p.active ? 'act' : ''}" style="--c:${p.color}">
        <div class="rank r${p.rank}">${p.rank}<small>位</small></div>
        <img src="${thumbUrl(p.char)}" alt="">
        <div class="info">
          <div class="nm">${p.name}${p.human ? '<i class="you">YOU</i>' : ''}</div>
          <div class="nums"><span class="st">${ico('star')}<b>${p.stars}</b></span><span class="co">${ico('coins')}<b>${p.coins}</b></span></div>
          <div class="inv">${p.dice.map((d) => diceBadge(DICE_BY_ID.get(d)!, 'mini')).join('')}${p.items.map((d) => itemBadge(ITEM_BY_ID.get(d as never)!, 'mini i')).join('')}</div>
        </div>
      </div>`).join('');
  }
  turn(n: number, max: number, last: boolean) {
    $('#turn').style.visibility = n > 0 ? '' : 'hidden';
    $('#turn').innerHTML = `<small>ターン</small><b>${n}</b><span>/${max}</span>${last ? '<em>ラスト5</em>' : ''}`;
  }

  // ---------- 選ぶ ----------
  menu(opts: { label: string; icon: IconName; sub?: string; disabled?: boolean; key?: string }[], title = ''): Promise<number> {
    return new Promise((res) => {
      const m = el(`<div class="menu">${title ? `<div class="mt">${title}</div>` : ''}<div class="mb">${opts.map((o, i) => `
        <button class="mbtn ${i === 0 ? 'main' : ''}" data-i="${i}" ${o.disabled ? 'disabled' : ''}>${ico(o.icon)}<b>${o.label}</b>${o.sub ? `<small>${o.sub}</small>` : ''}${o.key ? `<kbd>${o.key}</kbd>` : ''}</button>`).join('')}</div></div>`);
      $('#dock').appendChild(m);
      const fin = (i: number) => { off(); audio.play('click'); m.classList.add('out'); setTimeout(() => m.remove(), 250); res(i); };
      m.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => fin(Number(b.dataset.i))));
      const off = this.onKey((e) => {
        const i = opts.findIndex((o) => !o.disabled && o.key && o.key.toLowerCase() === e.key.toLowerCase());
        if (i >= 0) { fin(i); return true; }
        if ((e.key === ' ' || e.key === 'Enter') && !opts[0].disabled) { fin(0); return true; }
        return false;
      });
    });
  }

  // 手持ちのサイコロから選ぶ
  pickDice(own: string[], coins: number): Promise<string | null> {
    const list = ['normal', ...own];
    return new Promise((res) => {
      const m = el(`<div class="panel dicepick"><h3>${ico('dices')}どのサイコロを振る?</h3><div class="cards">${list.map((id, i) => {
        const d = DICE_BY_ID.get(id)!;
        return `<button class="card dcard r${d.rarity}" data-i="${i}" style="--c:${hex(d.color)};--ink:${hex(d.ink)}">
          ${diceBadge(d, 'big')}<b>${d.name}</b><span class="faces">${facesText(d)}</span><small>${d.desc}</small>${i === 0 ? '<i class="inf">∞</i>' : ''}<kbd>${i + 1}</kbd></button>`;
      }).join('')}</div><button class="back">もどる</button></div>`);
      void coins;
      $('#modal').appendChild(m);
      const fin = (v: string | null) => { off(); audio.play(v ? 'accept' : 'cancel', 0.6); m.classList.add('out'); setTimeout(() => m.remove(), 250); res(v); };
      m.querySelectorAll<HTMLButtonElement>('.card').forEach((b) => b.addEventListener('click', () => fin(list[Number(b.dataset.i)])));
      m.querySelector('.back')!.addEventListener('click', () => fin(null));
      const off = this.onKey((e) => {
        const k = Number(e.key);
        if (k >= 1 && k <= list.length) { fin(list[k - 1]); return true; }
        if (e.key === 'Escape' || e.key === 'Backspace') { fin(null); return true; }
        return false;
      });
    });
  }

  pickItem(own: string[]): Promise<string | null> {
    return new Promise((res) => {
      const m = el(`<div class="panel itempick"><h3>${ico('magic')}どのアイテムを使う?</h3><div class="cards">${own.map((id, i) => {
        const d = ITEM_BY_ID.get(id as never)!;
        const ok = d.when === 'before';
        return `<button class="card icard r${d.rarity}" data-i="${i}" ${ok ? '' : 'disabled'}>${itemBadge(d, 'big')}<b>${d.name}</b><small>${ok ? d.desc : '持っているだけで効く'}</small><kbd>${i + 1}</kbd></button>`;
      }).join('')}</div><button class="back">もどる</button></div>`);
      $('#modal').appendChild(m);
      const fin = (v: string | null) => { off(); audio.play(v ? 'accept' : 'cancel', 0.6); m.classList.add('out'); setTimeout(() => m.remove(), 250); res(v); };
      m.querySelectorAll<HTMLButtonElement>('.card').forEach((b) => b.addEventListener('click', () => fin(own[Number(b.dataset.i)])));
      m.querySelector('.back')!.addEventListener('click', () => fin(null));
      const off = this.onKey((e) => {
        const k = Number(e.key);
        if (k >= 1 && k <= own.length && ITEM_BY_ID.get(own[k - 1] as never)!.when === 'before') { fin(own[k - 1]); return true; }
        if (e.key === 'Escape' || e.key === 'Backspace') { fin(null); return true; }
        return false;
      });
    });
  }

  pickPlayer(title: string, ps: { i: number; name: string; char: number; coins: number; stars: number; color: string }[]): Promise<number | null> {
    return new Promise((res) => {
      const m = el(`<div class="panel ppick"><h3>${title}</h3><div class="cards">${ps.map((p, k) => `
        <button class="card pcard" data-i="${p.i}" style="--c:${p.color}"><img src="${thumbUrl(p.char)}"><b>${p.name}</b>
        <span>${ico('star')}${p.stars}　${ico('coins')}${p.coins}</span><kbd>${k + 1}</kbd></button>`).join('')}</div><button class="back">やめる</button></div>`);
      $('#modal').appendChild(m);
      const fin = (v: number | null) => { off(); audio.play(v !== null ? 'accept' : 'cancel', 0.6); m.classList.add('out'); setTimeout(() => m.remove(), 250); res(v); };
      m.querySelectorAll<HTMLButtonElement>('.card').forEach((b) => b.addEventListener('click', () => fin(Number(b.dataset.i))));
      m.querySelector('.back')!.addEventListener('click', () => fin(null));
      const off = this.onKey((e) => {
        const k = Number(e.key);
        if (k >= 1 && k <= ps.length) { fin(ps[k - 1].i); return true; }
        if (e.key === 'Escape') { fin(null); return true; }
        return false;
      });
    });
  }

  confirm(title: string, body: string, yes = 'はい', no = 'いいえ', icon: IconName = 'star'): Promise<boolean> {
    return new Promise((res) => {
      const m = el(`<div class="panel confirm">${ico(icon, 'cico')}<h3>${title}</h3><p>${body}</p><div class="row"><button class="yes">${yes}<kbd>Enter</kbd></button><button class="no">${no}<kbd>Esc</kbd></button></div></div>`);
      $('#modal').appendChild(m);
      const fin = (v: boolean) => { off(); audio.play(v ? 'accept' : 'cancel', 0.6); m.classList.add('out'); setTimeout(() => m.remove(), 250); res(v); };
      m.querySelector('.yes')!.addEventListener('click', () => fin(true));
      m.querySelector('.no')!.addEventListener('click', () => fin(false));
      const off = this.onKey((e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'y') { fin(true); return true; }
        if (e.key === 'Escape' || e.key === 'n') { fin(false); return true; }
        return false;
      });
    });
  }

  // お店: 買うたびに onBuy を呼ぶ。閉じたら終わり
  shop(kind: 'dice' | 'item', lineup: string[], wallet: () => { coins: number; dice: number; items: number }, onBuy: (id: string) => void, keeper: string): Promise<void> {
    return new Promise((res) => {
      const isDice = kind === 'dice';
      const m = el(`<div class="panel shop ${kind}"><div class="sh"><h3>${ico(isDice ? 'dices' : 'shop')}${isDice ? 'ダイス屋' : '道具屋'}</h3><div class="wallet"></div></div>
        <p class="keeper">${keeper}</p>
        <div class="cards">${lineup.map((id, i) => {
          const d = isDice ? DICE_BY_ID.get(id)! : ITEM_BY_ID.get(id as never)!;
          const badge = isDice ? diceBadge(d as DiceDef, 'big') : itemBadge(d as ItemDef, 'big');
          return `<button class="card scard r${d.rarity}" data-i="${i}" ${isDice ? `style="--c:${hex((d as DiceDef).color)};--ink:${hex((d as DiceDef).ink)}"` : ''}>
            ${badge}<b>${d.name}</b>${isDice ? `<span class="faces">${facesText(d as DiceDef)}</span>` : ''}<small>${d.desc}</small>
            <span class="price">${ico('coins')}${d.price}</span><kbd>${i + 1}</kbd></button>`;
        }).join('')}</div><button class="back">お店を出る<kbd>Esc</kbd></button></div>`);
      $('#modal').appendChild(m);
      const refresh = () => {
        const w = wallet();
        const cap = isDice ? w.dice < MAX_DICE : w.items < MAX_ITEMS;
        m.querySelector('.wallet')!.innerHTML = `${ico('coins')}<b>${w.coins}</b><span>${isDice ? `サイコロ ${w.dice}/${MAX_DICE}` : `アイテム ${w.items}/${MAX_ITEMS}`}</span>`;
        m.querySelectorAll<HTMLButtonElement>('.card').forEach((b) => {
          const id = lineup[Number(b.dataset.i)];
          const d = isDice ? DICE_BY_ID.get(id)! : ITEM_BY_ID.get(id as never)!;
          b.disabled = !cap || w.coins < d.price || b.classList.contains('sold');
          b.classList.toggle('poor', w.coins < d.price);
        });
        if (!cap) m.querySelector('.keeper')!.textContent = 'もう持てないみたいだね。また来てね!';
      };
      refresh();
      const buy = (i: number) => {
        const b = m.querySelector<HTMLButtonElement>(`.card[data-i="${i}"]`)!;
        if (b.disabled) { audio.play('cancel', 0.4); return; }
        b.classList.add('sold');
        onBuy(lineup[i]);
        audio.play('buy');
        refresh();
      };
      const fin = () => { off(); audio.play('cancel', 0.5); m.classList.add('out'); setTimeout(() => m.remove(), 250); res(); };
      m.querySelectorAll<HTMLButtonElement>('.card').forEach((b) => b.addEventListener('click', () => buy(Number(b.dataset.i))));
      m.querySelector('.back')!.addEventListener('click', fin);
      const off = this.onKey((e) => {
        const k = Number(e.key);
        if (k >= 1 && k <= lineup.length) { buy(k - 1); return true; }
        if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'Enter') { fin(); return true; }
        return false;
      });
    });
  }

  // サイコロをたたく合図
  hitPrompt(label = 'たたく!'): Promise<void> {
    return new Promise((res) => {
      const b = el(`<button class="hitbtn">${ico('roll')}<b>${label}</b><kbd>Space</kbd></button>`);
      $('#dock').appendChild(b);
      const fin = () => { off(); b.classList.add('out'); setTimeout(() => b.remove(), 250); res(); };
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); fin(); });
      const off = this.onKey((e) => { if (e.key === ' ' || e.key === 'Enter') { fin(); return true; } return false; });
    });
  }

  // 分かれ道: 3D の矢印の上にボタンを出す
  choosePath(opts: { at: () => THREE.Vector3; hint: string; dir: number }[]): Promise<number> {
    return new Promise((res) => {
      const Ls: Label[] = [];
      let off = () => {};
      const fin = (i: number) => { off(); audio.play('accept', 0.6); for (const L of Ls) this.unlabel(L); res(i); };
      opts.forEach((o, i) => {
        const L = this.label(o.at, `<button class="pathbtn">${ico('split')}<b>${o.hint}</b><kbd>${['←', '→', '↑', '↓'][i] ?? i + 1}</kbd></button>`, 'lab pathlab');
        L.el.querySelector('button')!.addEventListener('click', () => fin(i));
        Ls.push(L);
      });
      // 矢印キー: 画面上で左右(dir)に近いもの
      off = this.onKey((e) => {
        const want = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
        if (want) {
          let best = 0, bd = Infinity;
          opts.forEach((o, i) => { const d = Math.abs(o.dir - want); if (d < bd) { bd = d; best = i; } });
          fin(best);
          return true;
        }
        const k = Number(e.key);
        if (k >= 1 && k <= opts.length) { fin(k - 1); return true; }
        return false;
      });
    });
  }

  clearDock() { $('#dock').innerHTML = ''; }
}

export const STAR_COST = STAR_PRICE;

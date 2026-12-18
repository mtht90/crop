// 画面の文字や枠(HTML)
import * as THREE from 'three';
import { projectBent } from './bend';
import { RARITIES, type Rarity, type UpgradeDef, type UpgradeId } from './config';
import { ICONS, ICON_VIEWBOX } from './icons';

export interface Offer {
  def: UpgradeDef;
  rarity: Rarity;
  steps: number;
}
import type { Style } from './look';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;

export class UI {
  onCard: (id: UpgradeId, steps: number) => void = () => {};
  onStart: () => void = () => {};
  onMute: (m: boolean) => void = () => {};
  private dmgPool: HTMLDivElement[] = [];
  private dmgLayer = $('#dmg');
  private lastDist = -1;

  constructor(muted: boolean) {
    $('#mute').addEventListener('click', (e) => {
      e.stopPropagation();
      const m = !document.body.classList.contains('muted');
      document.body.classList.toggle('muted', m);
      this.onMute(m);
    });
    document.body.classList.toggle('muted', muted);
    $('#ult').addEventListener('click', (e) => {
      e.stopPropagation();
      this.onUlt();
    });
    for (const id of ['#title', '#over']) {
      $(id).addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('#mute, #look')) return;
        if (id === '#over' && !(e.target as HTMLElement).closest('#retry')) return;
        this.onStart();
      });
    }
    for (let i = 0; i < 40; i++) {
      const d = document.createElement('div');
      d.className = 'dn';
      this.dmgLayer.appendChild(d);
      this.dmgPool.push(d);
    }
  }

  setLook(list: Style[], cur: string, change: (id: string) => void) {
    const box = $('#look');
    for (const st of list) {
      const b = document.createElement('button');
      b.textContent = st.name;
      b.dataset.look = st.id;
      b.classList.toggle('on', st.id === cur);
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (st.id !== cur) change(st.id);
      });
      box.appendChild(b);
    }
  }

  loading(p: number) {
    $('#loadbar i').style.width = `${Math.round(p * 100)}%`;
  }

  ready(best: number) {
    $('#loading').classList.add('hide');
    this.showTitle(best);
  }

  showTitle(best: number) {
    $('#title').classList.remove('hide');
    $('#best').textContent = best > 0 ? `最高記録 ${best.toLocaleString()} m` : '';
    this.showHud(false);
    $('#over').classList.add('hide');
  }

  showHud(on: boolean) {
    $('#hud').classList.toggle('hide', !on);
    if (on) {
      $('#title').classList.add('hide');
      $('#over').classList.add('hide');
    }
  }

  setHud(s: { hp: number; maxHp: number; lv: number; xp: number; need: number }) {
    $('#hpfill').style.width = `${(s.hp / s.maxHp) * 100}%`;
    $('#hptext').textContent = `${Math.ceil(s.hp)} / ${s.maxHp}`;
    $('#lv').textContent = `Lv ${s.lv}`;
    $('#xpfill').style.width = `${Math.min(1, s.xp / s.need) * 100}%`;
    $('#hpbar').classList.toggle('low', s.hp / s.maxHp < 0.3);
  }

  setDistance(d: number) {
    const m = Math.floor(d);
    if (m === this.lastDist) return;
    this.lastDist = m;
    $('#dist').textContent = m.toLocaleString();
  }

  showBoss(name: string) {
    $('#bossname').textContent = name;
    $('#bossbar').classList.remove('hide');
    const w = $('#warn');
    w.querySelector('b')!.textContent = name;
    w.classList.remove('hide');
    w.classList.remove('go');
    void w.offsetWidth;
    w.classList.add('go');
    this.setBossHp(1);
  }
  hideBoss() {
    $('#bossbar').classList.add('hide');
  }
  setBossHp(f: number) {
    $('#bossfill').style.width = `${Math.max(0, f) * 100}%`;
  }

  showCards(list: Offer[], lv: number, level: (id: UpgradeId) => number) {
    const box = $('#cards');
    box.innerHTML = '';
    $('#lvnum').textContent = String(lv);
    list.forEach((o, i) => {
      const u = o.def;
      const r = RARITIES[o.rarity];
      const c = document.createElement('button');
      c.className = `card el-${u.el} r-${r.key}`;
      c.style.animationDelay = `${0.1 + i * 0.12}s`;
      const lvNow = level(u.id);
      const pips = u.max ? `<span class="pips">${'◆'.repeat(lvNow)}<em>${'◆'.repeat(o.steps)}</em>${'◇'.repeat(Math.max(0, u.max - lvNow - o.steps))}</span>` : '';
      const gems = '★'.repeat(o.rarity + 1);
      c.innerHTML = `
        <span class="frame">
          <span class="head"><span class="nm">${u.name}</span><span class="gem" title="${r.name}">${gems}</span></span>
          <span class="art"><svg viewBox="${ICON_VIEWBOX}" aria-hidden="true">${ICONS[u.id]}</svg>${o.rarity >= 2 ? '<span class="holo"></span>' : ''}</span>
          <span class="type"><span>${u.type}</span><span class="rn">${r.name}</span></span>
          <span class="text"><span class="ds">${u.desc(o.steps)}</span><span class="fl">${u.flavor}</span>${pips}</span>
        </span>`;
      c.setAttribute('aria-label', `${r.name} ${u.name}: ${u.desc(o.steps)}`);
      let armed = false;
      setTimeout(() => (armed = true), 650); // 連打で選んでしまわないように
      c.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!armed) return;
        c.classList.add('chosen');
        box.classList.add('done');
        setTimeout(() => this.onCard(u.id, o.steps), 260);
      });
      box.appendChild(c);
    });
    box.classList.remove('done');
    $('#levelup').classList.remove('hide');
  }
  hideCards() {
    $('#levelup').classList.add('hide');
  }

  showOver(r: { dist: number; lv: number; kills: number; best: number; isBest: boolean; time: number }) {
    $('#odist').textContent = r.dist.toLocaleString();
    $('#olv').textContent = String(r.lv);
    $('#okills').textContent = r.kills.toLocaleString();
    const mm = Math.floor(r.time / 60), ss = Math.floor(r.time % 60);
    $('#otime').textContent = `${mm}:${String(ss).padStart(2, '0')}`;
    $('#obest').textContent = `最高記録 ${r.best.toLocaleString()} m`;
    $('#newbest').classList.toggle('hide', !r.isBest);
    $('#over').classList.remove('hide');
    $('#hud').classList.add('hide');
  }

  private xh = $('#xhair');
  private xhB = $('#xhair b');
  setCrosshair(x: number, y: number, on: boolean, reload: boolean) {
    this.xh.classList.toggle('hide', !on);
    this.xh.classList.toggle('reload', reload);
    if (on) this.xh.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }
  private hmT = 0;
  hitMarker(kill: boolean) {
    const now = performance.now();
    if (!kill && now - this.hmT < 60) return;
    this.hmT = now;
    const b = this.xhB;
    b.classList.remove('go');
    void b.offsetWidth;
    b.classList.toggle('kill', kill);
    b.classList.add('go');
  }
  private ammoKey = '';
  setAmmo(n: number, max: number, reload: number) {
    const key = `${n}/${max}`;
    if (key !== this.ammoKey) {
      this.ammoKey = key;
      $('#pips').innerHTML = Array.from({ length: max }, (_, i) => `<i${i < n ? '' : ' class="e"'}></i>`).join('');
    }
    $('#rl').style.width = reload < 1 ? `${Math.round(reload * 60)}px` : '0';
  }
  onUlt: () => void = () => {};
  setUlt(f: number) {
    $('#ultring').style.strokeDashoffset = String(106.8 * (1 - f));
    $('#ult').classList.toggle('ready', f >= 1);
  }
  ultFlash() {
    const f = $('#ultflash');
    f.classList.remove('go');
    void f.offsetWidth;
    f.classList.add('go');
  }

  hurtFlash() {
    const f = $('#hurt');
    f.classList.remove('go');
    void f.offsetWidth;
    f.classList.add('go');
  }

  damageNumber(p: THREE.Vector3, v: number, crit: boolean, cam: THREE.Camera, hero = false) {
    const d = this.dmgPool.shift();
    if (!d) return;
    this.dmgPool.push(d);
    const s = projectBent(_v.copy(p), cam);
    if (s.z > 1) return;
    const x = (s.x * 0.5 + 0.5) * window.innerWidth + (Math.random() - 0.5) * 24;
    const y = (-s.y * 0.5 + 0.5) * window.innerHeight;
    d.textContent = hero ? `-${v}` : String(v);
    d.className = 'dn' + (crit ? ' crit' : '') + (hero ? ' hero' : '');
    d.style.left = `${x}px`;
    d.style.top = `${y}px`;
    void d.offsetWidth;
    d.classList.add('go');
  }
}
const _v = new THREE.Vector3();

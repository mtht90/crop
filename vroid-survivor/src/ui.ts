import {
  MAX_LV, MAX_PASSIVES, MAX_WEAPONS, PASSIVES, WEAPONS,
  type Choice, type PassiveId, type WeaponId,
} from './upgrades';

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const fmtTime = (s: number) => {
  const m = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  return `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
};
export { fmtTime };

/** 画面上の表示(値が変わったときだけDOMを書き換える) */
export class Hud {
  private cache = new Map<string, string | number | boolean>();
  private toastTimer = 0;

  private changed(key: string, v: string | number | boolean): boolean {
    if (this.cache.get(key) === v) return false;
    this.cache.set(key, v);
    return true;
  }

  reset(): void {
    this.cache.clear();
  }

  xp(frac: number, lv: number): void {
    const w = `${(Math.min(1, frac) * 100).toFixed(1)}%`;
    if (this.changed('xp', w)) $('xpFill').style.width = w;
    if (this.changed('lv', lv)) $('lvText').textContent = `Lv ${lv}`;
  }

  timer(sec: number): void {
    const t = fmtTime(sec);
    if (this.changed('timer', t)) $('timer').textContent = t;
  }

  kills(n: number): void {
    if (this.changed('kills', n)) $('kills').textContent = String(n);
  }

  hp(hp: number, max: number): void {
    const w = `${Math.max(0, (hp / max) * 100).toFixed(1)}%`;
    if (this.changed('hp', w)) {
      $('hpFill').style.width = w;
      $('hpGhost').style.width = w;
    }
    const n = `${Math.ceil(Math.max(0, hp))} / ${max}`;
    if (this.changed('hpn', n)) $('hpNum').textContent = n;
    const low = hp / max < 0.3;
    if (this.changed('low', low)) $('vignette').classList.toggle('low', low);
  }

  special(frac: number): void {
    const off = (276.5 * (1 - Math.min(1, frac))).toFixed(1);
    if (this.changed('sp', off)) $('specialGauge').setAttribute('stroke-dashoffset', off);
    const ready = frac >= 1;
    if (this.changed('spr', ready)) $('specialBtn').classList.toggle('ready', ready);
  }

  boss(name: string | null, frac = 1): void {
    const bar = $('bossbar');
    if (this.changed('boss', name ?? '')) {
      bar.hidden = !name;
      $('bossName').textContent = name ?? '';
    }
    if (name) {
      const w = `${Math.max(0, frac * 100).toFixed(1)}%`;
      if (this.changed('bossw', w)) $('bossFill').style.width = w;
    }
  }

  slots(weapons: Map<WeaponId, number>, passives: Map<PassiveId, number>): void {
    const key = JSON.stringify([...weapons, ...passives]);
    if (!this.changed('slots', key)) return;
    const html: string[] = [];
    const ws = [...weapons];
    for (let i = 0; i < MAX_WEAPONS; i++) {
      const w = ws[i];
      if (!w) html.push('<div class="slot empty"></div>');
      else {
        const d = WEAPONS[w[0]];
        html.push(`<div class="slot ${w[1] >= MAX_LV ? 'awaken' : ''}" style="color:${d.color}" title="${d.name}">${d.icon}<span class="slv">${w[1] >= MAX_LV ? '★' : w[1]}</span></div>`);
      }
    }
    const ps = [...passives];
    for (let i = 0; i < MAX_PASSIVES; i++) {
      const p = ps[i];
      if (!p) html.push('<div class="slot empty"></div>');
      else html.push(`<div class="slot" title="${PASSIVES[p[0]].name}">${PASSIVES[p[0]].icon}<span class="slv">${p[1]}</span></div>`);
    }
    $('slots').innerHTML = html.join('');
  }

  hit(): void {
    const v = $('vignette');
    v.classList.add('hit');
    requestAnimationFrame(() => requestAnimationFrame(() => v.classList.remove('hit')));
  }

  flash(alpha: number): void {
    const v = alpha.toFixed(2);
    if (this.changed('flash', v)) $('flash').style.opacity = v;
  }

  banner(text: string): void {
    const b = $('banner');
    b.querySelector('span')!.textContent = text;
    b.classList.remove('show');
    void b.offsetWidth;
    b.classList.add('show');
  }

  toast(text: string, ms = 2200): void {
    const t = $('toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => t.classList.remove('show'), ms);
  }
}

export function choiceCard(c: Choice, index: number): string {
  if (c.kind === 'heal') {
    return `<button class="choice" data-i="${index}">
      <div class="choice-head"><div class="choice-icon" style="background:#ffe1e8">❤</div>
      <div><div class="choice-name">ひと休み</div><span class="choice-tag">回復</span></div><span class="choice-num">${index + 1}</span></div>
      <div class="choice-desc">体力を 40 回復する</div></button>`;
  }
  if (c.kind === 'weapon') {
    const d = WEAPONS[c.id];
    const isNew = c.next === 1;
    const isAwaken = c.next === MAX_LV;
    const tag = isNew ? '<span class="choice-tag new">NEW</span>' : isAwaken ? '<span class="choice-tag awaken">覚醒!</span>' : `<span class="choice-tag">Lv ${c.next}</span>`;
    const desc = isNew ? d.desc : d.levels[c.next - 1];
    return `<button class="choice ${isAwaken ? 'is-awaken' : ''}" data-i="${index}">
      <div class="choice-head"><div class="choice-icon" style="background:${d.color}">${d.icon}</div>
      <div><div class="choice-name">${d.name}</div>${tag}</div><span class="choice-num">${index + 1}</span></div>
      <div class="choice-desc">${desc}</div>
      ${isAwaken ? `<div class="choice-awaken">✦ 装いが変わる:${d.awaken}</div>` : ''}</button>`;
  }
  const d = PASSIVES[c.id];
  const tag = c.next === 1 ? '<span class="choice-tag new">NEW</span>' : `<span class="choice-tag">Lv ${c.next}</span>`;
  return `<button class="choice" data-i="${index}">
    <div class="choice-head"><div class="choice-icon" style="background:#fff">${d.icon}</div>
    <div><div class="choice-name">${d.name}</div>${tag}</div><span class="choice-num">${index + 1}</span></div>
    <div class="choice-desc">${d.desc}</div></button>`;
}

export function buildHtml(weapons: Map<WeaponId, number>, passives: Map<PassiveId, number>): string {
  const parts: string[] = [];
  for (const [id, lv] of weapons) {
    const d = WEAPONS[id];
    parts.push(`<div class="slot ${lv >= MAX_LV ? 'awaken' : ''}"><span style="color:${d.color}">${d.icon}</span>${d.name} ${lv >= MAX_LV ? '★覚醒' : `Lv${lv}`}</div>`);
  }
  for (const [id, lv] of passives) parts.push(`<div class="slot">${PASSIVES[id].icon}${PASSIVES[id].name} Lv${lv}</div>`);
  return `<div class="build">${parts.join('')}</div>`;
}

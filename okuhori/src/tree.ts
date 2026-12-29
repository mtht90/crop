import iconsJson from './assets/icons.json';
import { UPGRADES, byId, costOf, unlocked, yen, type Id, type Levels } from './data.ts';
const icons = iconsJson as Record<string, string>;
const $ = (id: string) => document.getElementById(id)!;
const CX = 128, CY = 124, PAD = 26;
let sel: Id = 'pick', get: () => { money: number; levels: Levels }, buy: (id: Id) => boolean;

export function initTree(getter: typeof get, onBuy: typeof buy) {
  get = getter; buy = onBuy;
  const box = $('nodes'), w = CX * 5 + 76 + PAD * 2, h = CY * 3 + 76 + PAD * 2 + 20;
  box.style.width = w + 'px'; box.style.height = h + 'px';
  const at = (id: Id) => [byId[id].x * CX + PAD + 38, byId[id].y * CY + PAD + 38];
  box.innerHTML = `<svg class="l" viewBox="0 0 ${w} ${h}">` + UPGRADES.filter((u) => u.req).map((u) => { const [a, b] = at(u.id), [c, d] = at(u.req![0]); return `<path id="l-${u.id}" d="M${c} ${d}L${a} ${b}" stroke-width="5" fill="none"/>`; }).join('') + '</svg>'
    + UPGRADES.map((u) => `<button class="n" id="n-${u.id}" aria-label="${u.name}" style="left:${u.x * CX + PAD}px;top:${u.y * CY + PAD}px"><svg viewBox="0 0 512 512"><path d="${icons[u.id]}"/></svg><u></u><s>${u.name}</s></button>`).join('');
  for (const u of UPGRADES) {
    const e = $('n-' + u.id);
    e.addEventListener('pointerenter', (ev) => { if (ev.pointerType === 'mouse') { sel = u.id; draw(); } });
    e.addEventListener('click', () => { if (sel === u.id) buy(u.id); sel = u.id; draw(); });
  }
  $('bBuy').addEventListener('click', () => { buy(sel); draw(); });
}
export const affordable = () => { const { money, levels } = get(); return UPGRADES.filter((u) => levels[u.id] < u.max && unlocked(u, levels) && costOf(u, levels[u.id]) <= money).length; };
export function draw() {
  const { money, levels } = get();
  $('cash2').textContent = yen(money);
  for (const u of UPGRADES) {
    const lv = levels[u.id], open = unlocked(u, levels), max = lv >= u.max, e = $('n-' + u.id), c = costOf(u, lv);
    e.className = 'n' + (max ? ' max' : !open ? ' lock' : c <= money ? ' buy' : '') + (sel === u.id ? ' sel' : '');
    e.querySelector('u')!.textContent = !open ? '' : u.max === 1 ? (max ? '済' : '') : max ? '最大' : `${lv}/${u.max}`;
    document.getElementById('l-' + u.id)?.setAttribute('stroke', open ? '#f0c04f' : '#2c5a4b');
  }
  const u = byId[sel], lv = levels[sel], open = unlocked(u, levels), max = lv >= u.max, c = costOf(u, lv), b = $('bBuy') as HTMLButtonElement;
  $('nName').textContent = u.name;
  $('nDesc').textContent = open ? u.desc : `${byId[u.req![0]].name}を${u.req![1]}まで上げると買える`;
  b.textContent = max ? '最大' : yen(c); b.disabled = max || !open || c > money;
}

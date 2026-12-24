import { skyNow } from '../core/render';
import { hallNow } from '../world/world';

/**
 * In a home-screen app on an iPhone the clock sits on a band above the page. The page cannot draw there; iOS fills it with
 * the page colour. So the page colour follows whatever is at the top of the picture, and the band reads as part of it.
 */
const mix = (a: string, b: string, k: number) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
const app = document.getElementById('app')!, meta = document.querySelector<HTMLMetaElement>('meta[name=theme-color]');
const CUT = { R: '#1d6072', SR: '#6866b8', SSR: '#88677b' };
const rarity = (c: DOMTokenList, pre: string) => CUT[c.contains(pre + 'SSR') ? 'SSR' : c.contains(pre + 'SR') ? 'SR' : 'R'];
function top(): string {
  if (document.body.classList.contains('rest')) return '#100c12';
  const pop = app.querySelector('.gpop'), pull = app.querySelector('.gshow'), cut = pull?.classList.contains('cut') && pull.querySelector('.gcut');
  if (cut) return rarity(cut.classList, 'c'); if (pull) return '#150476'; if (pop) return mix(rarity(pop.classList, 'rb-'), '#ffffff', 0.3);
  const world = hallNow() ? mix(hallNow()!.dark, '#000000', 0.5) : skyNow[0], on = app.querySelector('.screen.show');
  if (!on) return world;
  if (on.id === 'loading') return '#a5d0fb'; if (on.id === 'grow') return mix(world, '#281028', 0.1); if (on.id === 'expe') return '#2a1c28';
  if (on.id === 'gacha') { const g = on.querySelector('.gv')?.classList; return g?.contains('skill') ? '#837fc4' : g?.contains('arm') ? '#b18d8c' : '#8294cc'; }
  return on.classList.contains('veil') ? mix(world, '#feccdc', 0.63) : world;
}
let now = '';
export function edge() {
  const c = top(); if (c === now) return; now = c;
  document.documentElement.style.setProperty('--edge', c); meta?.setAttribute('content', c);
}
setInterval(edge, 150);

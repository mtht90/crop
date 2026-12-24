/**
 * Power-saving screen: nothing is drawn in 3D, the fight goes on a few steps at a time behind a dark still picture.
 * It is entered with the moon button or after a few minutes without a touch, and left with a slide.
 */
import { settings, meta } from '../core/save';
import { quiet } from '../core/audio';
import { G } from '../game/state';
import { enemies } from '../game/enemies';
import { stageLabel } from '../game/meta';
import { ARM } from '../game/arms';
import { num } from '../core/fmt';
import torch from './rest/torch.webp';
import flame from './rest/flame.webp';

export interface RestHooks {
  /** Can it be entered by itself now? Leaves menus that only show something. */ ready(): boolean;
  /** An open menu would hold the fight up. */ unpause(): void;
  item(id: string): string; arm(id: string): string; coin: string;
}
/** Set by main.ts. draw: stop or start the picture loop; step: go on by so many seconds without drawing. */
export const restLoop = { draw: (_on: boolean) => {}, step: (_dt: number) => {} };
let hooks: RestHooks, el: HTMLElement, on = false, timer = 0, t0 = 0, lastT = 0, touched = Date.now(), lock: { release(): Promise<void> } | null = null, asking = false;
let base: { gold: number; stones: number; bag: Set<string>; arms: Record<string, number> };
export const resting = () => on;

/** Keep the tablet from locking itself: in the power-saving screen, and before it while it is due to come by itself. */
async function awake(want: boolean) {
  if (!want) { void lock?.release().catch(() => {}); lock = null; return; }
  if (lock || asking || document.hidden || !navigator.wakeLock) return; asking = true;
  try { const l = await navigator.wakeLock.request('screen'); lock = l; l.addEventListener('release', () => { if (lock === l) lock = null; }); } catch { /* low battery, or not allowed here */ }
  asking = false;
}
const two = (n: number) => String(n).padStart(2, '0');
const armCount = () => Object.fromEntries(Object.entries(meta.arms).map(([k, a]) => [k, a.star + 1]));
const set = (q: string, t: string) => { const e = el.querySelector<HTMLElement>(q)!; if (e.innerHTML !== t) e.innerHTML = t; };
function show() {
  const d = new Date(), s = Math.floor((Date.now() - t0) / 1000);
  set('.rt', `${d.getHours()}:${two(d.getMinutes())}`); set('.rs', `放置中 ${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`);
  set('.rn', G.exp ? `遠征 第${G.exp.floor}層` : `STAGE ${stageLabel(G.stage)}`);
  const boss = G.bossOut, bi = G.finalBoss, hp = boss && bi >= 0 && enemies.alive[bi] ? enemies.hp[bi] / enemies.maxHp[bi] : 0; set('.rq small', boss ? 'ボス戦' : G.exp && G.exp.floor % 5 ? '次の層' : 'ボスまで'); el.querySelector<HTMLElement>('.rq i i')!.style.width = `${boss ? Math.round(hp * 100) : Math.min(100, Math.round(G.kills / G.quota * 100))}%`; el.querySelector('.rq')!.classList.toggle('boss', boss);
  set('.rg', `<span>${hooks.coin}+${num(Math.max(0, meta.gold - base.gold))}</span><span><i class="stone"></i>+${num(Math.max(0, meta.stones - base.stones))}</span>`);
  const got = [...Object.keys(meta.arms).map((k): [string, number] => [k, meta.arms[k].star + 1 - (base.arms[k] ?? 0)]).filter(([k, n]) => n > 0 && ARM[k]).map(([k, n]) => `<b>${hooks.arm(k)}${n > 1 ? `<em>×${n}</em>` : ''}</b>`), ...meta.bag.filter((k) => !base.bag.has(k)).map((k) => `<b>${hooks.item(k)}</b>`)];
  set('.rd', got.slice(0, 10).join('') + (got.length > 10 ? `<em>+${got.length - 10}</em>` : ''));
  const m = Math.floor(s / 60); el.querySelector<HTMLElement>('.rb0')!.style.transform = `translate(${[0, 5, 8, 5, 0, -5, -8, -5][m % 8]}px, ${[0, 4, 0, -4][m % 4]}px)`; // spares the screen
}
let shown = 0;
function tick() {
  const now = performance.now(), dt = Math.min(1, (now - lastT) / 1000); lastT = now; if (document.hidden) return;
  hooks.unpause(); restLoop.step(dt); if (now - shown > 950) { shown = now; show(); }
}
/** The torch burns at eleven pictures a second: only that small patch is painted again. */
let burn = 0, beat = 0; const calm = matchMedia('(prefers-reduced-motion: reduce)');
function flicker() {
  if (document.hidden || calm.matches) return; beat++; const q = (k: string) => el.querySelector<HTMLElement>(k)!.style;
  q('.fire').backgroundPositionX = `${(beat % 32) / 31 * 100}%`; if (beat % 2) q('.glow').opacity = String(0.62 + 0.2 * Math.sin(beat * 0.9) * Math.sin(beat * 0.37) + Math.random() * 0.14);
}
export function enterRest() {
  if (on) return; on = true; G.rest = true; hooks.unpause(); base = { gold: meta.gold, stones: meta.stones, bag: new Set(meta.bag), arms: armCount() };
  t0 = Date.now(); lastT = performance.now(); shown = 0; restLoop.draw(false); quiet(true); document.body.classList.add('rest'); knob(0); show(); timer = window.setInterval(tick, 200); burn = window.setInterval(flicker, 90); void awake(true);
}
export function leaveRest() {
  if (!on) return; on = false; G.rest = false; clearInterval(timer); clearInterval(burn); touched = Date.now(); document.body.classList.remove('rest'); quiet(false); restLoop.draw(true);
}
let x = 0; const knob = (k: number) => { x = k; const s = el.querySelector<HTMLElement>('.slide')!; s.style.setProperty('--x', String(k)); };
export function initRest(h: RestHooks) {
  hooks = h; el = document.createElement('div'); el.id = 'rest';
  el.innerHTML = `<div class="bg" style="background-image:url(${torch})"><i class="glow"></i><i class="fire" style="background-image:url(${flame})"></i></div><div class="rb0"><div class="rt"></div><div class="rs"></div><div class="rn"></div><div class="rq"><small></small><i><i></i></i></div><div class="rg"></div><div class="rd"></div></div>
    <div class="slide" role="button" tabindex="0" aria-label="省電力モードを終わる"><span>スライドで もどる</span><b><img src="assets/ui/k_fastForward.png" alt="" draggable="false"></b></div>`;
  document.body.append(el); const s = el.querySelector<HTMLElement>('.slide')!; let from: number | null = null;
  s.addEventListener('pointerdown', (e) => { from = e.clientX; s.setPointerCapture(e.pointerId); s.classList.add('drag'); });
  s.addEventListener('pointermove', (e) => { if (from !== null) knob(Math.max(0, Math.min(1, (e.clientX - from) / (s.clientWidth - s.clientHeight)))); });
  const end = () => { if (from === null) return; from = null; s.classList.remove('drag'); if (x > 0.75) leaveRest(); else knob(0); };
  s.addEventListener('pointerup', end); s.addEventListener('pointercancel', () => { knob(0); end(); });
  window.addEventListener('keydown', (e) => { touched = Date.now(); if (on) { e.stopPropagation(); if (e.key === 'Escape' || e.key === 'Enter') leaveRest(); } }, true);
  for (const k of ['pointerdown', 'pointermove', 'wheel'] as const) window.addEventListener(k, () => { touched = Date.now(); }, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { touched = Date.now(); lastT = performance.now(); if (!document.hidden && on) void awake(true); });
  setInterval(() => {
    if (on || document.hidden) return; const due = settings.rest > 0 && Date.now() - touched > settings.rest * 60000, ok = settings.rest > 0 && hooks.ready();
    if (due && ok) enterRest(); else void awake(ok); // in a pause left open the tablet may go to sleep as usual
  }, 5000);
}

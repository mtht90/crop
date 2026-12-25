import * as boss from './game/boss';
import './fonts/fonts.css';
import * as paint from './game/paint';
import './style.css';
import * as THREE from 'three';
import { renderer, scene, camera, render, applyQuality, resize, gpuLost, recoverGpu } from './core/render';
import { loadFirst, loadRest, fxFor, FLIPBOOKS, assets, bakeGeo } from './core/assets';
import { initTouch, input } from './core/input';
import { unlock, resumeMusic, musicDuck, field } from './core/audio';
import { initFx, warmFx, clearFx, updateFx, makeDigits, juice, fb, glint, fbPop } from './fx/fx';
import { initWorld, growWorld, updateWorld } from './world/world';
import { initWeaponAssets } from './game/weapons';
import { initGame, updateRun, runSpeed, setCameraTitle, useChar, startRun, castSkill, castSig, ui } from './game/game';
import { enemies } from './game/enemies';
import { COMBO } from './game/moves';
import { G } from './game/state';
import { settings, meta, save, autosave } from './core/save';
import { armOf, styleOf } from './game/arms';
import { CH, treasure, MAX_STAGE, stage, stageCast, combatPower, fullStats } from './game/meta';
import { restLoop, leaveRest } from './ui/rest';
import { gachaOn, updateGacha, playGacha } from './ui/gacha';
import { buildIcons, icons } from './ui/icons';
import { buildUI, preloadPics, enterField, pollPause, isOnTitle, beat, menuOpen } from './ui/ui';

/** Boot: load assets with a progress bar, build the world, then run the main loop. */
const loading = document.getElementById('loading')!;
const fill = loading.querySelector<HTMLElement>('.fill')!; const lbl = loading.querySelector<HTMLElement>('.lbl')!;
document.body.prepend(renderer.domElement);
resize();
const QS = new URLSearchParams(location.search);

/** Thin line that shows the rest arriving, with a word when the field is still waiting for its monsters. */
const more = document.createElement('div'); more.id = 'more';
function waiting() {
  const t = G.state !== 'play' || G.bossOut ? '' : G.kills >= G.quota ? 'ボスを よみこみ中…' : enemies.count === 0 && G.kills === 0 ? 'モンスターを よみこみ中…' : '';
  if (more.textContent !== t) more.textContent = t; if (t && !more.isConnected) document.getElementById('app')!.append(more);
}
// the game was opened in another tab: this one stops, that one goes on
autosave(() => {
  leaveRest(); renderer.setAnimationLoop(null); musicDuck(0);
  const d = document.createElement('div'), b = document.createElement('button'), t = document.createElement('b'); d.id = 'elsewhere'; t.textContent = 'ほかの画面で プレイ中です'; b.className = 'btn primary'; b.textContent = 'こちらで つづける';
  b.onclick = () => location.reload(); d.append(t, b); document.body.append(d);
});
/** The title picture stays until it is tapped; the rest of the files keep arriving behind it. */
const title = () => new Promise<void>((go) => {
  lbl.textContent = 'タップして はじめる'; loading.classList.add('ready');
  const key = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') start(); };
  const start = () => { loading.removeEventListener('click', start); window.removeEventListener('keydown', key); loading.classList.add('out'); setTimeout(() => { if (loading.classList.contains('out')) loading.classList.remove('show', 'out', 'ready'); }, 480); go(); };
  loading.addEventListener('click', start); window.addEventListener('keydown', key);
});
async function boot() {
  // a page that is still fetching when it starts can be held back by its host until everything has arrived: let it show first
  if (document.readyState !== 'complete') await new Promise((r) => window.addEventListener('load', r, { once: true }));
  let top = 0; const S0 = stage(Math.min(MAX_STAGE, meta.cleared + 1)), FX0 = fxFor(styleOf(meta), meta.loadout.slice(0, meta.slots)), { nice: view } = await loadFirst((k) => { top = Math.max(top, k); fill.style.width = `${Math.round(top * 94)}%`; lbl.textContent = `よみこみ中… ${Math.round(top * 100)}%`; }, meta.party, armOf(meta), FX0, S0.theme.set, S0.n > 1 ? [...S0.types, treasure(S0.n)] : S0.types);
  lbl.textContent = 'じゅんび中…';
  if (QS.has('q')) settings.quality = +QS.get('q')!;
  makeDigits(); initFx(); initWorld(); growWorld(); initWeaponAssets(); initGame(); await enemies.ensure(Object.keys(assets.mon)); await useChar(meta.party);
  applyQuality();
  buildIcons(); buildUI(); initTouch(document.getElementById('app')!);
  // warm up shaders: render a few frames with everything visible
  G.player.reset(); updateWorld(0.016, G.player.pos, 0); setCameraTitle(0);
  // her attacks and their effects once behind the curtain, so that the first real swing does not stutter
  for (const m of COMBO[G.player.style]) { G.player.play(m.clip, m.sp, 0.1); G.player.update(0.05, new THREE.Vector3(), 1); }
  warmFx(FX0.filter((n) => FLIPBOOKS[n]), new THREE.Vector3(0, 1, 0)); updateFx(0.016);
  renderer.compile(scene, camera); render(0.016); clearFx(); G.player.reset();
  fill.style.width = '100%';
  await new Promise((r) => setTimeout(r, 250));
  (window as any).DBG = { renderer, playGacha, G, enemies, icons, assets, bakeGeo, paint, meta, useChar, startRun, castSkill, castSig, settings, ui, boss, stage: { stage, stageCast, power: (m: typeof meta) => combatPower(fullStats(m, m.party), m.loadout.filter((id) => id && m.skills[id]).map((id) => ({ id: id as any, star: m.skills[id].star })), m) }, fx: { fb, glint, fbPop } };
  const first = () => { unlock(); resumeMusic(); window.removeEventListener('pointerdown', first); window.removeEventListener('keydown', first); };
  window.addEventListener('pointerdown', first); window.addEventListener('keydown', first);
  if (QS.has('fixed') && !QS.has('title')) loading.classList.remove('show'); // test tools go straight to the field
  let full = false; const rest = loadRest((k) => { more.style.setProperty('--k', String(k)); }).then(() => view).then(growWorld).then(() => { full = true; more.remove(); preloadPics(); });
  if (loading.classList.contains('show')) await title();
  enterField(); if (!full) document.getElementById('app')!.append(more);
  if (QS.has('fixed')) await rest; // test tools want everything in place
  (window as any).READY = true; rest.then(() => { (window as any).FULL = true; });
  if (QS.has('fixed')) { (window as any).STEP = (n: number, dt = 1 / 30, dry = false) => { for (let i = 0; i < n; i++) { skipRender = dry || i < n - 1; frame(dt); } skipRender = false; }; return; }
  const clock = new THREE.Clock(), run = () => frame(Math.min(clock.getDelta(), 1 / 20));
  restLoop.draw = (on) => { clock.getDelta(); renderer.setAnimationLoop(on ? run : null); }; renderer.setAnimationLoop(run);
}

/** One beat of the power-saving screen: the same fight in the same small steps, only not drawn. */
restLoop.step = (dt) => {
  beat();
  tt += dt; if (G.state !== 'play' && G.state !== 'intro' && G.state !== 'dead' && G.state !== 'win') return;
  const t = dt * runSpeed(), n = Math.max(1, Math.ceil(t / 0.045)); for (let i = 0; i < n; i++) updateRun(t / n, false);
  updateFx(t);
};
/** The gacha show borrows the stage, so the fight stands still for it and catches up behind the menu afterwards (seconds still to go). */
let owed = 0;
let tt = 0; let skipRender = false;
function frame(dt: number) {
  tt += dt;
  if (gachaOn()) { owed = Math.min(60, owed + dt); meta.seen = Date.now(); updateFx(updateGacha(dt)); if (!skipRender) render(dt); return; }
  pollPause(); waiting(); beat(); const menu = input.menu = menuOpen();
  if (isOnTitle()) {
    G.real += dt;
    G.player.update(dt, new THREE.Vector3(), 1);
    setCameraTitle(tt);
  } else if (G.state === 'play' || G.state === 'intro' || G.state === 'dead' || G.state === 'win') {
    // several short steps when it runs fast, so that nothing jumps through anything
    const v = runSpeed(), more = menu ? Math.max(0, Math.min(owed, dt * 3, 0.36 / v - dt)) : 0; owed = menu ? owed - more : 0;
    const t = (dt + more) * v, n = Math.max(1, Math.min(8, Math.ceil(t / 0.045)));
    field.vol = menu ? 0.35 : 1; for (let i = 0; i < n; i++) updateRun(t / n, i === n - 1); field.vol = 1;
  }
  const k = isOnTitle() ? 1 : runSpeed(); updateFx(juice.hitstop > 0 ? dt * 0.08 * k : dt * k);
  updateWorld(dt, G.player.pos, tt);
  if (!skipRender) render(dt);
}

function gpuGone() {
  loading.classList.remove('ready', 'out');
  if (recoverGpu()) { loading.classList.add('show'); fill.style.width = '100%'; lbl.textContent = '画面を立て直しています…'; return; }
  loading.classList.add('show'); lbl.innerHTML = ''; loading.querySelector('.err')?.remove();
  const err = document.createElement('div'); err.className = 'err'; err.textContent = 'メモリが足りず、画面を表示できませんでした。\nほかのタブを閉じてから、下のボタンを押してください。';
  const b = document.createElement('button'); b.className = 'btn primary'; b.textContent = 'もういちど'; b.onclick = () => location.reload(); loading.append(err, b);
}
renderer.domElement.addEventListener('webglcontextlost', () => { save(); leaveRest(); renderer.setAnimationLoop(null); gpuGone(); });
boot().catch((e) => {
  console.error(e);
  if (gpuLost()) { gpuGone(); return; }
  lbl.innerHTML = '';
  const err = document.createElement('div'); err.className = 'err'; err.textContent = 'よみこみに失敗しました。ページを再読み込みしてください。\n' + String(e?.message ?? e); loading.appendChild(err);
  (window as any).ERR = String(e?.stack ?? e);
});

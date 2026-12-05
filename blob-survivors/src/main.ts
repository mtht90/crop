import '@fontsource/m-plus-rounded-1c/500.css';
import '@fontsource/m-plus-rounded-1c/700.css';
import '@fontsource/m-plus-rounded-1c/800.css';
import '@fontsource/m-plus-rounded-1c/900.css';
import './style.css';
import * as THREE from 'three';
import { renderer, scene, camera, render, applyQuality, resize } from './core/render';
import { loadAll, assets, bakeGeo } from './core/assets';
import { initTouch } from './core/input';
import { unlock, resumeMusic } from './core/audio';
import { initFx, updateFx, makeDigits, juice } from './fx/fx';
import { initWorld, updateWorld } from './world/world';
import { initWeaponAssets } from './game/weapons';
import { initGame, updateRun, setCameraTitle, addWeapon, addPassive, applyChoice } from './game/game';
import { enemies } from './game/enemies';
import { G } from './game/state';
import { drop } from './game/pickups';
import { settings } from './core/save';
import { buildIcons, icons } from './ui/icons';
import { buildUI, showTitle, pollPause, isOnTitle } from './ui/ui';

/** Boot: load assets with a progress bar, build the world, then run the main loop. */
const loading = document.getElementById('loading')!;
const fill = loading.querySelector<HTMLElement>('.fill')!; const lbl = loading.querySelector<HTMLElement>('.lbl')!;
document.body.prepend(renderer.domElement);
resize();
const QS = new URLSearchParams(location.search);

async function boot() {
  await document.fonts.load('800 52px "M PLUS Rounded 1c"').catch(() => {});
  await loadAll((k, label) => { fill.style.width = `${Math.round(k * 92)}%`; lbl.textContent = `よみこみ中… ${label}`; });
  lbl.textContent = 'じゅんび中…';
  if (QS.has('q')) settings.quality = +QS.get('q')!;
  makeDigits(); initFx(); initWorld(); initWeaponAssets(); initGame();
  applyQuality();
  buildIcons(); buildUI(); initTouch(document.getElementById('app')!);
  // warm up shaders: render a few frames with everything visible
  G.player.reset(); updateWorld(0.016, G.player.pos, 0); setCameraTitle(0);
  renderer.compile(scene, camera); render(0.016);
  fill.style.width = '100%';
  await new Promise((r) => setTimeout(r, 250));
  loading.classList.remove('show');
  showTitle();
  G.player.playFull('idle', 0);
  const first = () => { unlock(); resumeMusic(); window.removeEventListener('pointerdown', first); window.removeEventListener('keydown', first); };
  window.addEventListener('pointerdown', first); window.addEventListener('keydown', first);
  (window as any).DBG = { G, enemies, addWeapon, addPassive, applyChoice, drop, icons, assets, bakeGeo };
  (window as any).READY = true;
  if (QS.has('fixed')) { (window as any).STEP = (n: number, dt = 1 / 30) => { for (let i = 0; i < n; i++) { skipRender = i < n - 1; frame(dt); } skipRender = false; }; return; }
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => frame(Math.min(clock.getDelta(), 1 / 20)));
}

let tt = 0; let skipRender = false;
function frame(dt: number) {
  tt += dt;
  pollPause();
  if (isOnTitle()) {
    G.real += dt;
    G.player.update(dt, new THREE.Vector3(), 1);
    setCameraTitle(tt);
  } else if (G.state === 'play' || G.state === 'intro' || G.state === 'dead' || G.state === 'win') {
    updateRun(dt);
  } else {
    // paused / level-up / chest: keep the world breathing but frozen in time
    G.player.vrm.update(dt);
  }
  const frozen = G.state === 'levelup' || G.state === 'pause' || G.state === 'chest';
  updateFx(frozen ? 0 : juice.hitstop > 0 ? dt * 0.08 : dt);
  updateWorld(frozen ? 0 : dt, G.player.pos, tt);
  if (!skipRender) render(dt);
}

boot().catch((e) => {
  console.error(e);
  lbl.innerHTML = '';
  const err = document.createElement('div'); err.className = 'err'; err.textContent = 'よみこみに失敗しました。ページを再読み込みしてください。\n' + String(e?.message ?? e); loading.appendChild(err);
  (window as any).ERR = String(e?.stack ?? e);
});

import './style.css';
import { Sound } from './audio.ts';
import { loadModels } from './render/models.ts';
import { Stage } from './render/stage.ts';
import { FIELDS } from './sim/fields.ts';
import { Run } from './sim/run.ts';
import { fmt, load, newState, save, statsOf, wipe } from './sim/state.ts';
import { UI, type Settings } from './ui/ui.ts';

const state = load();
const SKEY = 'karitori.settings.v1';
const settings: Settings = { se: 0.7, bgm: 0.5, low: false };
try { Object.assign(settings, JSON.parse(localStorage.getItem(SKEY) ?? '{}')); } catch { /* 既定値のまま */ }

const snd = new Sound(); snd.setVol(settings.se, settings.bgm);
const stage = new Stage(document.getElementById('view') as HTMLCanvasElement, document.getElementById('over') as HTMLCanvasElement);
if (settings.low) stage.setLow(true);

let run: Run | null = null, mode: 'load' | 'title' | 'run' | 'dusk' | 'night' | 'end' = 'load', wait = 0, paused = false, moved = false, gone = false, hitStop = 0;
const mouse = { x: innerWidth / 2, y: innerHeight / 2 };

/** タイトルのうしろで、どうぶつたちが刈っている畑 */
function demo() {
  const s = newState(); s.field = Math.min(state.unlocked - 1, 4); s.levels = { root: 1, cat: 1, cats: 2, dog: 1, dens1: 5, field1: 2, day1: 5, petPower: 2 + s.field * 5, grow1: 5 };
  return new Run(s, { ...statsOf(s), day: 1e9 });
}
function startDay() {
  if (mode !== 'night' && mode !== 'title') return;
  if (state.gauge[state.field] >= FIELDS[state.field].gauge) snd.sfx('rooster', 0.35, 0.85); else snd.sfx('rooster', 0.35);
  run = new Run(state, statsOf(state)); stage.start(run); mode = 'run'; ui.show('run'); stage.setHome(...ui.coinSpot());
  ui.banner(`${state.days + 1}日目`, run.field.name); snd.play(state.field % 2 ? 'day2' : 'day1');
}
function endDay() {
  run!.finish(); state.playSec += run!.st.day; mode = 'dusk'; wait = 1.5; save(state);
  ui.banner('日がくれた', `+${fmt(run!.coins)}`, 1700);
}
function toNight() {
  if (state.kills[4] && !state.ended) {
    state.ended = true; save(state); mode = 'end'; snd.play('night'); snd.sfx('victory', 0.9);
    ui.ending(() => { mode = 'night'; ui.night(run); });
    return;
  }
  const opened = state.unlocked - 1;
  if (state.field < opened && state.kills[state.field] === 1 && newField) { state.field = opened; ui.toast(`新しい畑「${FIELDS[opened].name}」に行けるようになった`); }
  newField = false; mode = 'night'; snd.play('night'); ui.night(run); save(state);
}
let newField = false;

const ui = new UI(state, settings, {
  begin() { void snd.unlock(); if (state.days) { mode = 'night'; run = new Run({ ...state, gauge: state.gauge.map(() => 0) }, { ...statsOf(state) }); stage.start(run); snd.play('night'); ui.night(null); } else startDay(); },
  nextDay: startDay,
  reset() { gone = true; wipe(); location.reload(); },
  settings(s) { snd.setVol(s.se, s.bgm); if (s.low !== stage.low) stage.setLow(s.low); try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch { /* なし */ } },
  pause(v) { paused = v; },
  bought() { save(state); },
}, snd);

addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; moved = true; });
addEventListener('pointerdown', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; moved = true; void snd.unlock(); });
addEventListener('keydown', () => void snd.unlock());
document.addEventListener('visibilitychange', () => { snd.hold(document.hidden); if (document.hidden && !gone) save(state); });
addEventListener('beforeunload', () => { if (!gone && mode !== 'load') save(state); });

function sounds(r: Run) {
  for (const e of r.events) {
    if (e.t === 'cut') { snd.sfx('cut', 0.4, 0.9 + Math.random() * 0.35); snd.sfx('pop', 0.26, 0.85 + Math.min(1, r.combo / 150) * 0.8); if (e.gold) snd.sfx('coin', 0.5, 1.1); }
    else if (e.t === 'hit') snd.sfx('cut', 0.2, 0.7);
    else if (e.t === 'burst') snd.sfx('popcorn', 0.35, 0.9 + Math.random() * 0.4);
    else if (e.t === 'bolt') snd.sfx('thunder', 0.28, 1.2 + Math.random() * 0.4);
    else if (e.t === 'bossHit') snd.sfx('poof', 0.4, 0.8 + Math.random() * 0.3);
    else if (e.t === 'tractor') snd.sfx('tractor', 0.3, 1.2);
    else if (e.t === 'rain') snd.sfx('wind', 0.5);
    else if (e.t === 'seed') snd.sfx('coin', 0.9, 0.8);
    else if (e.t === 'bossIn') { snd.sfx('poof', 1, 0.6); ui.banner(r.field.boss.name, 'ぬしがあらわれた!'); }
    else if (e.t === 'bossDown') { snd.sfx('fanfare', 0.8); hitStop = 0.35; if (e.first) newField = true; ui.banner(`${r.field.boss.name}を かりとった!`, `金の種 +${e.seeds}`, 2400); }
  }
}

let last = performance.now(), coinT = 0, coinWas = state.coins;
function loop(now: number) {
  requestAnimationFrame(loop);
  const real = Math.min(0.05, (now - last) / 1000); last = now;
  if (mode === 'load') return;
  let dt = paused ? 0 : real;
  if (hitStop > 0) { hitStop -= real; dt *= 0.25; }
  snd.update(real);
  if (run && (mode === 'run' || mode === 'title')) {
    const [x, z] = stage.pick(mouse.x, mouse.y);
    if (!moved && mode === 'run') { run.bx = run.bz = 0; }
    run.update(dt, x, z, mode === 'run' && moved);
    if (mode === 'run') sounds(run);
    stage.events(run, mode === 'title' ? run.events.filter((e) => e.t !== 'cut' || Math.random() < 0.6) : run.events, fmt);
    run.events.length = 0;
    if (mode === 'run') {
      ui.hud(run);
      if ((coinT -= real) <= 0 && state.coins !== coinWas) { coinT = 0.12; coinWas = state.coins; ui.bump(); }
      if (run.over) endDay();
    }
  } else if (mode === 'dusk') { ui.money(); if ((wait -= dt) <= 0) toNight(); }
  document.body.classList.toggle('cutting', mode === 'run' && !paused);
  stage.frame(dt, run, mode === 'run' || mode === 'title', mode === 'night' || mode === 'end' ? 1 : mode === 'dusk' ? 0.45 : 0);
}

async function boot() {
  try { await Promise.all([loadModels((v) => ui.progress(v)), document.fonts.load('20px Mochiy', 'あ1'), document.fonts.load('20px Mplus', 'あ1')]); }
  catch (e) { console.error(e); document.querySelector('#load b')!.textContent = '読みこめませんでした。ページを開き直してください'; return; }
  run = demo(); stage.start(run); mode = 'title'; ui.show('title'); ui.title();
}
requestAnimationFrame(loop);
void boot();

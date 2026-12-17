// そらめぐり:画面の切りかえと、旅の進行

import { Ride, ORDER, Quality, SceneMeta } from './ride';
import { Sound } from './audio';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
let canvas = $<HTMLCanvasElement>('view');
const sound = new Sound();
let ride: Ride | null = null;
let rideQuality: Quality | null = null;

type Photo = { url: string; name: string; score: number };
let photos: Photo[] = [];
let tour: string[] = [];
let index = 0;
let running = false;
let fading = false;
let meta: SceneMeta | null = null;
const NAMES: Record<string, { name: string; place: string }> = {};

// ---------------------------------------------------------------- 画面

function show(id: string) {
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('show', s.id === id);
}

document.querySelectorAll<HTMLElement>('[data-go]').forEach((b) =>
  b.addEventListener('click', () => {
    if (b.dataset.go === 'title') startSlides();
    show(b.dataset.go!);
  }),
);

// タイトルの背景:Blender で描いた名所の絵を順に
let slideTimer = 0;
function startSlides() {
  const box = $('slides');
  if (!box.children.length) {
    for (const id of ORDER) {
      const img = new Image();
      img.src = `thumbs/${id}.jpg`;
      img.alt = '';
      box.appendChild(img);
    }
  }
  let i = 0;
  const imgs = [...box.querySelectorAll('img')];
  const step = () => {
    imgs.forEach((im, k) => im.classList.toggle('on', k === i));
    i = (i + 1) % imgs.length;
  };
  clearInterval(slideTimer);
  step();
  slideTimer = window.setInterval(step, 6000);
}

async function loadNames() {
  await Promise.all(
    ORDER.map(async (id) => {
      try {
        const m = await (await fetch(`scenes/${id}.json`)).json();
        NAMES[id] = { name: m.name, place: m.place };
      } catch {
        NAMES[id] = { name: id, place: '' };
      }
    }),
  );
  const cards = $('cards');
  cards.innerHTML = '';
  for (const id of ORDER) {
    const c = document.createElement('div');
    c.className = 'card';
    c.innerHTML = `<img src="thumbs/${id}.jpg" alt="" /><div class="lbl"><b>${NAMES[id].name}</b><span>${NAMES[id].place}</span></div>`;
    c.addEventListener('click', () => begin([id]));
    cards.appendChild(c);
  }
}

// ---------------------------------------------------------------- 旅

function quality(): Quality {
  return ($<HTMLSelectElement>('opt-quality').value as Quality) || 'mid';
}

async function begin(list: string[]) {
  clearInterval(slideTimer);
  tour = list;
  index = 0;
  photos = [];
  const q = quality();
  if (!ride || rideQuality !== q) {
    // 画質を変えたときは作り直す(影やアンチエイリアスの設定が変わるため)
    if (ride) ride.renderer.dispose();
    const fresh = canvas.cloneNode() as HTMLCanvasElement;
    canvas.replaceWith(fresh);
    canvas = fresh;
    ride = new Ride(fresh, q);
    rideQuality = q;
    bindLook(fresh);
  }
  if ($<HTMLInputElement>('opt-sound').checked) sound.start();
  sound.setMuted(!$<HTMLInputElement>('opt-sound').checked);
  $('btn-mute').textContent = sound.muted ? '🔇' : '🔊';
  const dots = $('dots');
  dots.innerHTML = tour.map(() => '<i></i>').join('');
  await goTo(0);
}

async function goTo(i: number) {
  if (!ride) return;
  running = false;
  index = i;
  const id = tour[i];
  setFade(1, 0.01);
  $('board-name').textContent = NAMES[id]?.name ?? '';
  $('board-next').textContent = i === 0 ? '最初の行き先' : 'つぎの行き先';
  $<HTMLElement>('board-bar').style.width = '0%';
  show('board');
  $('caption').classList.remove('on');
  sound.fadeMusic(0.35, 2);
  try {
    meta = await ride.load(id, (f) => ($<HTMLElement>('board-bar').style.width = `${Math.round(f * 100)}%`));
  } catch (e) {
    console.error(e);
    $('board-name').textContent = '読み込めませんでした';
    return;
  }
  $<HTMLElement>('board-bar').style.width = '100%';
  sound.setMood(meta.music);
  sound.fadeMusic(1, 3);
  [...$('dots').children].forEach((d, k) => {
    d.classList.toggle('done', k < i);
    d.classList.toggle('now', k === i);
  });
  $('cap-place').textContent = meta.place;
  $('cap-name').textContent = meta.name;
  $('cap-facts').textContent = [meta.year && `建造 ${meta.year}`, meta.height && `高さ・規模 ${meta.height}`].filter(Boolean).join(' ・ ');
  $('cap-text').textContent = meta.caption;
  show('hud');
  running = true;
  fading = false;
  ride.update(0.016);
  setFade(0, 2.6);
  setTimeout(() => $('caption').classList.add('on'), 1800);
  setTimeout(() => $('caption').classList.remove('on'), 11000);
}

function setFade(o: number, sec: number) {
  const f = $('fade');
  f.style.transition = `opacity ${sec}s ease`;
  f.style.opacity = String(o);
}

function finish() {
  running = false;
  sound.fadeMusic(0.4, 2);
  const box = $('photos');
  box.innerHTML = '';
  if (!photos.length) box.innerHTML = '<p class="empty">写真はありません。次は 📷 で撮ってみましょう。</p>';
  photos.forEach((p, k) => {
    const d = document.createElement('div');
    d.className = 'photo';
    d.style.setProperty('--r', `${((k * 37) % 7) - 3}deg`);
    const stars = '★'.repeat(p.score) + '☆'.repeat(3 - p.score);
    d.innerHTML = `<img src="${p.url}" alt="" /><p><span>${p.name}</span><span class="stars">${stars}</span></p><p><a href="${p.url}" download="sorameguri-${k + 1}.jpg">保存する</a></p>`;
    box.appendChild(d);
  });
  const total = photos.reduce((a, p) => a + p.score, 0);
  $('album-sum').textContent = photos.length ? `${photos.length} 枚 ・ ★ ${total}` : '';
  setFade(0, 1.5);
  show('album');
}

$('btn-tour').addEventListener('click', () => begin([...ORDER]));
$('btn-pick').addEventListener('click', () => show('select'));
$('btn-again').addEventListener('click', () => begin(tour.length ? tour : [...ORDER]));
$('btn-exit').addEventListener('click', exitRide);
$('btn-mute').addEventListener('click', () => {
  sound.start();
  sound.setMuted(!sound.muted);
  $('btn-mute').textContent = sound.muted ? '🔇' : '🔊';
});
$('btn-photo').addEventListener('click', takePhoto);
addEventListener('keydown', (e) => {
  if (!running) return;
  if (e.code === 'Space') {
    e.preventDefault();
    takePhoto();
  }
  if (e.code === 'Escape') exitRide();
});

function exitRide() {
  running = false;
  setFade(1, 0.6);
  setTimeout(finish, 650);
}

let toastTimer = 0;
function takePhoto() {
  if (!ride || !running || !meta) return;
  const name = meta.name;
  const score = ride.photoScore();
  sound.shutter();
  ride.snap((url) => photos.push({ url, name, score }));
  const f = $('flash');
  f.classList.remove('on');
  void f.offsetWidth;
  f.classList.add('on');
  const msg = ['名所が写っていないみたい…', '★ いい感じ', '★★ すてきな一枚!', '★★★ 絶景をおさめた!'][score];
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('on'), 1600);
}

// ---------------------------------------------------------------- 見まわし

function bindLook(el: HTMLCanvasElement) {
  let touching = false;
  let sx = 0, sy = 0;
  el.addEventListener('pointermove', (e) => {
    if (!ride) return;
    if (e.pointerType === 'mouse') {
      ride.setHead((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    } else if (touching) {
      ride.setHead(Math.max(-1, Math.min(1, (e.clientX - sx) / (innerWidth * 0.35))), Math.max(-1, Math.min(1, (e.clientY - sy) / (innerHeight * 0.35))));
    }
  });
  el.addEventListener('pointerdown', (e) => {
    touching = true;
    sx = e.clientX;
    sy = e.clientY;
  });
  const end = () => {
    touching = false;
    ride?.setHead(0, 0);
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('pointerleave', end);
}

// ---------------------------------------------------------------- 毎フレーム

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (ride && running) {
    ride.update(dt);
    sound.wind(ride.speed, Math.max(0, Math.sin(now / 2300)) * 0.5);
    const left = ride.duration - ride.time;
    if (left < 2.6 && !fading) {
      fading = true;
      setFade(1, 2.4);
      sound.fadeMusic(0.5, 2.4);
    }
    if (left <= 0) {
      running = false;
      if (index + 1 < tour.length) goTo(index + 1);
      else finish();
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// 開発用:?go=eiffel&t=20 で、その場面のその時刻から
const qs = new URLSearchParams(location.search);
loadNames().then(() => {
  startSlides();
  const go = qs.get('go');
  if (go) {
    if (qs.get('q')) $<HTMLSelectElement>('opt-quality').value = qs.get('q')!;
    $<HTMLInputElement>('opt-sound').checked = false;
    begin(go.split(',')).then(() => {
      if (ride && qs.get('t')) ride.time = Number(qs.get('t'));
      if (ride && qs.get('cam')) ride.debugCam = qs.get('cam')!.split(',').map(Number);
    });
  }
});

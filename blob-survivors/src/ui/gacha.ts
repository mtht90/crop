import * as THREE from 'three';
import { scene, camera, setSky, skyNow, fog, renderer } from '../core/render';
import { assets, modelClone, loadNature } from '../core/assets';
import { cssUrl, SPARKS, hurry } from '../core/files';
import { fb, glint, flat, flash, juice, clearFx, R } from '../fx/fx';
import { sfx } from '../core/audio';
import skyUrl from './cut/sky_0.webp';
const ART = import.meta.glob<string>('./cut/*.webp', { eager: true, query: '?url', import: 'default' });
import type { Rarity } from '../game/meta';

/**
 * Gacha presentation: a treasure chest opens in a short 3D scene far away from the field, then a cut-in for each notable result.
 * All colours follow the rarity; a good result sometimes starts in a lower colour and is promoted midway.
 */
export interface Card { r: Rarity; name: string; sub: string; line: string; img: string; skill: boolean; arm?: boolean; isNew: boolean; note: string }
const COL: Record<Rarity, number> = { R: 0x3fa4ff, SR: 0xa84dff, SSR: 0xffb21f };
const ORD: Rarity[] = ['R', 'SR', 'SSR'];
const O = new THREE.Vector3(0, 0, 900); // the stage
const at = (x: number, y: number, z: number) => new THREE.Vector3(O.x + x, O.y + y, O.z + z);
const io = (k: number) => k * k * (3 - 2 * k), out = (k: number) => 1 - (1 - k) ** 3;

let T = 0, slow = 1, slowT = 0, kick = 0;
let evs: { t: number; f: () => void }[] = [], tws: { t: number; d: number; f: (k: number) => void }[] = [];
let el: HTMLElement | null = null, objs: THREE.Object3D[] = [], end: (() => void) | null = null, cards: Card[] = [], ci = -1, phase: 'scene' | 'cut' = 'scene';
let waiting = false;
let saved: { pos: THREE.Vector3; q: THREE.Quaternion; fov: number; sky: [string, string]; fog: number; hid: THREE.Object3D[] } | null = null;
const cam = { p: new THREE.Vector3(), l: new THREE.Vector3() };
export const gachaOn = () => !!el;

const after = (t: number, f: () => void) => { evs.push({ t: T + t, f }); };
/** Run `f` with 0..1 over `d` seconds, starting `t` seconds from now. */
const tween = (t: number, d: number, f: (k: number) => void) => { tws.push({ t: T + t, d, f }); };
const bump = (v: number) => { kick = Math.max(kick, v); };
const add = <X extends THREE.Object3D>(o: X) => { scene.add(o); objs.push(o); return o; };

// ------------------------------------------------------------------ props
let beamTex: THREE.CanvasTexture | null = null, floorTex: THREE.CanvasTexture | null = null;
function gradTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
/** Column of light; `set(width, opacity)`. */
function pillar(color: number) {
  beamTex ??= gradTex(128, 128, (g) => {
    const d = g.createImageData(128, 128); for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const u = Math.abs(x - 63.5) / 64, i = (y * 128 + x) * 4; d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; d.data[i + 3] = 255 * Math.max(0, 1 - u) ** 1.7 * Math.min(1, y / 70) * Math.min(1, (127 - y) / 7); } g.putImageData(d, 0, 0); });
  const g = add(new THREE.Group()); g.position.copy(O); const ms: THREE.MeshBasicMaterial[] = [];
  for (const [r, c] of [[3.2, color], [1.7, color], [0.7, 0xffffff]]) {
    const m = new THREE.MeshBasicMaterial({ map: beamTex, color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0 }); ms.push(m);
    const q = new THREE.Mesh(new THREE.PlaneGeometry(r, 18), m); q.position.y = 9.02; q.renderOrder = 4; g.add(q);
  }
  return { g, set(w: number, a: number) { g.scale.set(w, 1, 1); ms.forEach((m, i) => { m.opacity = a * (i === 2 ? 1 : 0.8); }); }, tint(c: number) { ms[0].color.set(c); ms[1].color.set(c); } };
}
let skyTex: THREE.Texture | null = null;
/** Painted night sky behind the scene. */
function backdrop() {
  if (!skyTex) { skyTex = new THREE.TextureLoader().load(skyUrl); skyTex.colorSpace = THREE.SRGBColorSpace; }
  const m = add(new THREE.Mesh(new THREE.PlaneGeometry(54, 96), new THREE.MeshBasicMaterial({ map: skyTex, fog: false, depthWrite: false }))); m.position.copy(at(0, 14, -46)); m.renderOrder = -1;
}
function floor(center: string, edge: string) {
  floorTex?.dispose(); floorTex = gradTex(256, 256, (g) => { const l = g.createRadialGradient(128, 128, 6, 128, 128, 126); l.addColorStop(0, center); l.addColorStop(0.55, edge); l.addColorStop(1, edge); g.fillStyle = l; g.fillRect(0, 0, 256, 256); });
  const m = add(new THREE.Mesh(new THREE.CircleGeometry(46, 48), new THREE.MeshBasicMaterial({ map: floorTex, fog: false }))); m.rotation.x = -Math.PI / 2; m.position.copy(at(0, -0.02, 0));
}
/** Backdrop plants as flat silhouettes, paler with distance. */
function trees(names: string[], n: number, r0: number, r1: number, h: number, near: string, far: string) {
  for (let i = 0; i < n; i++) {
    const src = assets.nature[names[i % names.length]]; if (!src) continue; const t = src.clone(); const u = (i * 0.618) % 1, a = Math.PI * (1.02 + 0.96 * (i + 0.5) / n) + R(-0.05, 0.05), r = r0 + (r1 - r0) * u, c = new THREE.Color(near).lerp(new THREE.Color(far), u);
    const bx = new THREE.Box3().setFromObject(src).getSize(new THREE.Vector3()); t.scale.setScalar(h * R(0.8, 1.3) / Math.max(0.1, bx.y)); t.position.copy(at(Math.cos(a) * r, -0.05, Math.sin(a) * r)); t.rotation.y = R(0, 6);
    t.traverse((o: any) => { if (o.isMesh) { const m = Array.isArray(o.material) ? o.material[0] : o.material; o.material = new THREE.MeshBasicMaterial({ color: c, alphaMap: null, map: null, fog: false, side: THREE.DoubleSide }); if (m.alphaTest > 0 || m.transparent) { o.material.map = m.map; o.material.alphaTest = 0.4; o.material.onBeforeCompile = (sh: any) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.a *= texture2D(map, vMapUv).a;'); }; } o.userData.keepGeo = true; } }); add(t);
  }
}
const spark = (p: THREE.Vector3, c: number, n: number, v: number, size = 0.35, life = 0.9) => {
  for (let i = 0; i < n; i++) { const a = R(0, 6.283), u = R(0.15, 1); glint(['f_sparkle', 'star_06', 'star_07', 'star_01'][i & 3], p, size * R(0.6, 1.5), i % 3 ? c : 0xffffff, life * R(0.6, 1.3), { vel: { x: Math.cos(a) * v * R(0.3, 1), y: v * u, z: Math.sin(a) * v * R(0.3, 1) }, g: 5, drag: 1.2, spin: R(-4, 4) }); }
};
/** The models' plain grey fittings in gold, the dark crystals in a clear blue. */
function gild(o: THREE.Object3D) {
  o.traverse((m: any) => { if (!m.isMesh) return; const n = m.material.name, c = ({ DarkMetal: 0xd08c34, Metal: 0xffe08a, Wood: 0xa65a48, Gold: 0xffd24d, crystal: 0x8fd8ff } as Record<string, number>)[n]; if (c != null) m.material = new THREE.MeshLambertMaterial({ name: n, color: c, emissive: c, emissiveIntensity: n === 'Wood' ? 0.12 : n === 'DarkMetal' ? 0.16 : 0.3 }); });
}
/** Things thrown out of the chest. */
function toss(model: string, n: number, size: number, from: THREE.Vector3) {
  const src = assets.models[model]; if (!src) return;
  for (let i = 0; i < n; i++) {
    const o = add(modelClone(model, size)); gild(o); const v = new THREE.Vector3(R(-2.6, 2.6), R(5, 9), R(-1.5, 2.2)), s = R(3, 9), p = from.clone();
    tween(R(0, 0.25), 1.7, (k) => { const t = k * 1.7; o.visible = k > 0; o.position.set(p.x + v.x * t, Math.max(0.1, p.y + v.y * t - 6.5 * t * t), p.z + v.z * t); o.rotation.set(t * s, t * s * 0.7, 0); });
  }
}

// ------------------------------------------------------------------ the scene
function ring(c: number, p = O, size = 5) { flat(p, 'magic_04', size, c, 1.6, { grow: 0.5, spin: 1.2, bright: 1.6 }); flat(p, 'f_ring', size * 0.6, 0xffffff, 0.6, { grow: 3 }); }
function burst(c: number, r: Rarity) {
  const P = pillar(c); sfx(r === 'SSR' ? ['evolve'] : ['levelup'], { vol: 0.5 }); sfx('boom', { vol: 0.5 }); bump(r === 'SSR' ? 0.9 : 0.55); ring(c, O, 9);
  fb('v_ring', at(0, 1, 0), 7, { color: c, fps: 60 }); fb('impact08', at(0, 0.5, 0), 5, { color: c, fps: 50 }); flash(at(0, 1.5, 0), c, 60, 1.2, 20); spark(at(0, 0.6, 0), c, r === 'SSR' ? 46 : 26, 8, 0.5, 1.2);
  tween(0, 0.7, (k) => { P.set(0.2 + out(k) * (r === 'SSR' ? 2.6 : 1.8), Math.min(1, k * 4)); if (r === 'SSR') P.tint(new THREE.Color().setHSL((T * 0.9) % 1, 1, 0.6).getHex()); });
  if (r === 'SSR') for (let i = 0; i < 6; i++) after(i * 0.08, () => flat(O, 'f_ring', 4 + i, new THREE.Color().setHSL(i / 6, 1, 0.6).getHex(), 0.8, { grow: 2.5 }));
  after(0.5, () => white(0.32)); after(0.78, toCuts);
}
/** The colours to show on the way: the real one, or a lower one first that is promoted. */
function path(best: Rarity): Rarity[] { const i = ORD.indexOf(best); if (!i || Math.random() < 0.45) return [best, best, best]; return i === 2 ? (Math.random() < 0.5 ? ['R', 'SR', 'SSR'] : ['SR', 'SR', 'SSR']) : ['R', 'SR', 'SR']; }
function promote(p: THREE.Vector3, c: number) { sfx('glass1', { vol: 0.55 }); sfx('bell', { vol: 0.4 }); slow = 0.22; slowT = 0.3; fb('v_crit', p, 4, { color: c, fps: 45 }); glint('f_nova', p, 6, 0xffffff, 0.35); glint('star_07', p, 8, c, 0.45, { rot: 0 }); spark(p, c, 16, 4); white(0.12, 0.45); }

function chest(best: Rarity, n: number, rar: Rarity[]) {
setSky('#4a4a9c', '#b9a8e6'); backdrop(); floor('#a596dc', '#5a55a4'); trees(['Pine_2', 'Pine_3', 'Pine_2'], 26, 10, 24, 5.2, '#3b3a80', '#7d78c2');
  cam.p.copy(at(0.9, 2.1, 6.2)); cam.l.copy(at(0, 1.5, 0)); const cols = path(best);
  const shut = add(modelClone('Chest_Closed', 1.9, 'base')), open = add(modelClone('Chest_Open', 2.3, 'base')); open.visible = false; open.position.copy(O); const base = shut.scale.x; [shut, open].forEach(gild);
  const P = pillar(COL[cols[0]]); let hop = 0;
  tween(0.15, 0.42, (k) => { shut.position.copy(at(0, 8 * (1 - k * k), 0)); shut.rotation.y = (1 - k) * 2; }); shut.position.copy(at(0, 9, 0));
  const dust = () => { for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; glint('smoke_04', at(Math.cos(a) * 0.9, 0.2, Math.sin(a) * 0.9), 1.1, 0xfff3dc, 0.7, { normal: true, opacity: 0.8, vel: { x: Math.cos(a) * 2.6, y: 0.7, z: Math.sin(a) * 2.6 }, drag: 3, grow: 1 }); } };
  after(0.57, () => { sfx('stomp', { vol: 0.7 }); bump(0.5); dust(); flat(O, 'f_ring', 3, 0xffffff, 0.5, { grow: 2 }); }); tween(0.57, 0.4, (k) => { const w = Math.cos(k * 12) * (1 - k) * 0.25; shut.scale.set(base * (1 + w * 0.6), base * (1 - w), base * (1 + w * 0.6)); });
  [1.1, 1.75, 2.4].forEach((t, i) => {
    const c = COL[cols[i]];
    after(t, () => { hop = i; sfx('rock1', { vol: 0.35 + i * 0.12 }); sfx(['tink1', 'gem2', 'gem4'][i] as any, { vol: 0.45 }); if (i && cols[i] !== cols[i - 1]) promote(at(0, 1.2, 0.6), c); P.tint(c); ring(c, O, 3.4 + i); fb('v_ring', at(0, 1, 0), 2.6 + i, { color: c, fps: 60 }); flash(at(0, 1.6, 1), c, 26 + i * 12, 0.6, 9); spark(at(0, 1.2, 0), c, 10 + i * 7, 4 + i); bump(0.2 + i * 0.14); });
    tween(t, 0.45, (k) => { const h = Math.abs(Math.sin(k * Math.PI)) * (0.35 + i * 0.22); shut.position.copy(at(0, h, 0)); shut.rotation.z = Math.sin(k * 26) * 0.12 * (1 - k) * (1 + i * 0.5); P.set(0.12 + i * 0.12 + 0.05 * Math.sin(T * 40), 0.35 + i * 0.25); });
  });
  tween(2.85, 0.45, (k) => { shut.rotation.z = Math.sin(T * 70) * 0.07; const w = 1 + k * 0.12; shut.scale.set(base * w, base * w, base * w); cam.p.lerpVectors(at(0.9, 2.1, 6.2), at(0.3, 1.9, 5), io(k)); if (Math.random() < 0.6) glint('f_sparkle', at(R(-1.6, 1.6), R(0.2, 2.4), R(-0.4, 1.4)), 0.4, COL[cols[hop]], 0.3); });
  const t1 = 3.3; after(t1, () => { shut.visible = false; open.visible = true; sfx('chest', { vol: 0.7 }); bump(0.6); const c = COL[best]; fb('v_energy', at(0, 1.6, 0), 5, { color: c, fps: 60 }); toss('Coin', 14, 0.34, at(0, 1, 0)); toss('Coin_Star', 6, 0.4, at(0, 1, 0)); if (best !== 'R') toss('crystal', 6, 0.45, at(0, 1, 0)); spark(at(0, 1.4, 0), c, 30, 7); });
  tween(t1, 0.3, (k) => { open.scale.setScalar(open.userData.s0 ??= open.scale.x); open.scale.multiplyScalar(1 + Math.sin(k * Math.PI) * 0.14); P.set(0.3 + k * 0.5, 1); });
  if (n > 1) rar.forEach((r, i) => { const a = Math.PI * (0.1 + 0.8 * i / 9), to = at(-Math.cos(a) * 1.2, 1.75 + Math.sin(a) * 1.25, 0.9), from = at(0, 1.2, 0); const p = new THREE.Vector3(); tween(t1 + 0.12 + i * 0.09, 1.9 - i * 0.09, (k) => { p.lerpVectors(from, to, out(Math.min(1, k * 2.6))); glint('f_star', p, 0.6, COL[r], 0.05, { fadeIn: 0.01 }); glint('star_07', p, 0.75, 0xffffff, 0.07, { fadeIn: 0.01, rot: 0 }); if (Math.random() < 0.3) glint('f_sparkle', p, 0.3, COL[r], 0.5, { g: 3 }); }); after(t1 + 0.12 + i * 0.09, () => sfx(r === 'R' ? 'pop1' : 'gem3', { vol: 0.35, gap: 0 })); });
  after(t1 + (n > 1 ? 2 : 0.7), () => burst(COL[best], best));
}

// ------------------------------------------------------------------ cut-ins
function white(d: number, a = 1) { const w = el?.querySelector<HTMLElement>('.gwhite'); if (!w) return; w.style.setProperty('--a', String(a)); w.style.animation = 'none'; void w.offsetWidth; w.style.animation = `gwh ${d * 2.4}s ease-out both`; }
function toCuts() { phase = 'cut'; ci = -1; nextCut(); }
function nextCut() {
  if (!el) return; ci++; const c = cards[ci]; if (!c) { close(); return; }
  const box = el.querySelector<HTMLElement>('.gcuts')!; if (ci) { sfx('page1', { vol: 0.3 }); white(0.14); }
  const sp = (n: number, cls: string, a: number, b: number) => Array.from({ length: n }, () => `<i class="gsp ${cls}" style="background-image:${cssUrl(SPARKS)};left:${R(2, 98)}%;top:${R(3, 88)}%;--s:${R(a, b)}cqw;animation-delay:${R(0.35, 3.2)}s"></i>`).join('');
  const L = [...c.name], fit = Math.min(17, 80 / L.reduce((w, x) => w + (x.charCodeAt(0) < 256 ? 0.6 : 1), 0));
  box.innerHTML = `<div class="gcut c${c.r} ${c.skill ? 'gsk' : c.arm ? 'garm' : ''}"><div class="gbg"></div><div class="gglow"></div><div class="ghalo"></div>${sp(c.r === 'SSR' ? 12 : 7, 'far', 2, 5)}
    ${c.skill ? '<div class="gring"></div>' : ''}<img class="gwho" src="${c.img}" alt=""><div class="gfoot"></div>${sp(c.r === 'SSR' ? 12 : c.r === 'SR' ? 8 : 5, '', 3, 9)}${c.r === 'SSR' ? '<i class="gcorn a"></i><i class="gcorn b"></i>' : ''}
    <div class="gplate"><i class="gcrest"></i><div class="grar"><b>${c.r}</b></div><small>${c.sub}</small><div class="gname" style="font-size:${fit}cqw">${L.map((x, i) => `<span style="animation-delay:${0.5 + i * 0.07}s">${x}</span>`).join('')}</div><i class="gvine"></i>${c.line ? `<p>${c.arm ? c.line : `「${c.line}」`}</p>` : ''}<em class="${c.isNew ? '' : 'dup'}">${c.isNew ? 'NEW' : c.note}</em></div></div>`;
  el.classList.add('cut'); after(0.42, () => { sfx('blade1', { vol: 0.35 }); sfx(c.r === 'SSR' ? 'evolve' : c.r === 'SR' ? 'levelup' : 'select', { vol: 0.45 }); }); cutT = T;
}
let cutT = 0;
function tap() { if (phase === 'scene') { fast = 3; return; } if (T - cutT > 0.55) nextCut(); }
let fast = 1;

function close() {
  if (!el) return; el.remove(); el = null; document.getElementById('app')!.classList.remove('gsh');
  for (const o of objs) { scene.remove(o); } objs.forEach((o) => o.traverse((m: any) => { if (m.isMesh && (m.material?.isMeshBasicMaterial || m.material?.isMeshLambertMaterial)) { if (!m.userData.keepGeo) m.geometry.dispose(); m.material.dispose(); } })); objs = []; evs = []; tws = []; clearFx();
  if (saved) { camera.position.copy(saved.pos); camera.quaternion.copy(saved.q); camera.fov = saved.fov; camera.updateProjectionMatrix(); setSky(...saved.sky); fog.density = saved.fog; for (const o of saved.hid) o.visible = true; saved = null; }
  const f = end; end = null; f?.();
}
/** Play the show for these results; `cuts` get a full cut-in each. `done` runs when everything has been shown or skipped. */
/** Its scenery and effects are fetched when the gacha tab opens. */
export const gachaNeeds = () => { hurry(['v_ring', 'v_energy', 'v_magic', 'v_missile', 'Explosion02HD', 'impact08'].flatMap((n) => [`assets/fx/cel/${n}.webp`, `assets/fx/soft/${n}.webp`])); return Promise.all([loadNature('pine', 0), document.fonts.load('700 40px "Kaisei Decol"', '星'), ...Object.values(ART).map((u) => { const i = new Image(); i.src = u; return i.decode().catch(() => {}); })]).catch((e) => console.warn('gacha', e)); };
export async function playGacha(rar: Rarity[], cuts: Card[], done: () => void) {
  if (el || waiting) return; waiting = true;
  await Promise.race([gachaNeeds(), new Promise((r) => setTimeout(r, 6000))]).finally(() => { waiting = false; });
  await Promise.all(cuts.map((c) => { const i = new Image(); i.src = c.img; return i.decode().catch(() => {}); })); if (el) return;
  el = document.createElement('div'); el.className = 'gshow'; el.innerHTML = '<div class="gcuts"></div><div class="gwhite"></div><button class="gskip">スキップ</button><div class="gtap">タップで進む</div>';
  const app = document.getElementById('app')!; app.appendChild(el); app.classList.add('gsh');
  el.addEventListener('click', (e) => { e.stopPropagation(); if ((e.target as HTMLElement).closest('.gskip')) { sfx('click', { vol: 0.4 }); close(); } else tap(); });
  T = 0; slow = fast = 1; slowT = kick = 0; evs = []; tws = []; cards = cuts; end = done; phase = 'scene'; clearFx();
  saved = { pos: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov, sky: [...skyNow], fog: fog.density, hid: [] };
  fog.density = 0; camera.fov = 52; camera.updateProjectionMatrix();
  for (const o of scene.children) if (o.visible && ((o as any).isInstancedMesh || o.type === 'Group')) { o.visible = false; saved.hid.push(o); }
  const best = rar.includes('SSR') ? 'SSR' : rar.includes('SR') ? 'SR' : 'R';
  chest(best, rar.length, rar); updateGacha(0); renderer.compile(scene, camera);
}
export function updateGacha(real: number) {
  if (slowT > 0) { slowT -= real; if (slowT <= 0) slow = 1; }
  let dt = real * slow * (phase === 'scene' ? fast : 1); T += dt;
  for (;;) { const i = evs.findIndex((e) => e.t <= T); if (i < 0) break; const [e] = evs.splice(i, 1); e.f(); if (!el) return 0; }
  for (const w of [...tws]) { if (T < w.t) continue; const k = Math.min(1, (T - w.t) / w.d); w.f(k); if (k >= 1) tws.splice(tws.indexOf(w), 1); }
  kick = Math.max(0, kick - dt * 1.6); const s = kick * kick * 0.5; juice.shake = 0;
  camera.position.copy(cam.p); camera.position.x += Math.sin(T * 0.7) * 0.12 + (Math.random() - 0.5) * s; camera.position.y += Math.sin(T * 0.9) * 0.05 + (Math.random() - 0.5) * s; camera.lookAt(cam.l);
  return dt;
}

import * as THREE from 'three';
import { scene, camera, setSky, skyNow, fog, renderer } from '../core/render';
import { assets, modelClone, loadNature } from '../core/assets';
import { cssUrl, SPARKS, hurry } from '../core/files';
import { fb, glint, flat, flash, juice, clearFx, R } from '../fx/fx';
import { sfx } from '../core/audio';
import type { Rarity } from '../game/meta';

/**
 * Gacha presentation: a short 3D scene far away from the field, then a cut-in for each notable result.
 * Three variants share the cut-in: A falling stars, B treasure chest, C slimes that swell and pop.
 * All colours follow the rarity; a good result sometimes starts in a lower colour and is promoted midway.
 */
export type Show = 'A' | 'B' | 'C';
export const SHOWS: [Show, string][] = [['A', '流れ星'], ['B', '宝箱'], ['C', 'ぷにスライム']];
export interface Card { r: Rarity; name: string; sub: string; line: string; img: string; skill: boolean; isNew: boolean; note: string }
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
/** Comet tail pointing from its head at the origin towards +y. */
function comet(color: number) {
  const t = gradTex(4, 64, (g) => { const l = g.createLinearGradient(0, 0, 0, 64); l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(1, '#fff'); g.fillStyle = l; g.fillRect(0, 0, 4, 64); });
  const g = add(new THREE.Group()), ms: THREE.MeshBasicMaterial[] = [];
  for (const [r, L, c, o] of [[0.8, 13, color, 0.35], [0.45, 9, color, 0.6], [0.2, 6, 0xffffff, 0.9]]) { const m = new THREE.MeshBasicMaterial({ map: t, color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }); ms.push(m); const q = new THREE.Mesh(new THREE.CylinderGeometry(0.02, r, L, 20, 1, true), m); q.position.y = L / 2; g.add(q); }
  return { g, tint(c: number) { ms[0].color.set(c); ms[1].color.set(c); } };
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
/** Let the scene fall into dusk so that the light reads. */
function dusk(t: number, d: number, top: string, low: string) {
  const a = skyNow.map((x) => new THREE.Color(x)), b = [top, low].map((x) => new THREE.Color(x)), ms = objs.flatMap((o) => { const r: THREE.MeshBasicMaterial[] = []; o.traverse((m: any) => { if (m.isMesh && m.material.isMeshBasicMaterial && m.material.blending === THREE.NormalBlending) r.push(m.material); }); return r; }), c0 = ms.map((m) => m.color.clone()), dim = new THREE.Color(0.3, 0.28, 0.62);
  tween(t, d, (k) => { setSky('#' + a[0].clone().lerp(b[0], k).getHexString(), '#' + a[1].clone().lerp(b[1], k).getHexString()); ms.forEach((m, i) => m.color.copy(c0[i]).lerp(c0[i].clone().multiply(dim), k)); });
}
const spark = (p: THREE.Vector3, c: number, n: number, v: number, size = 0.35, life = 0.9) => {
  for (let i = 0; i < n; i++) { const a = R(0, 6.283), u = R(0.15, 1); glint(['f_sparkle', 'star_06', 'star_07', 'star_01'][i & 3], p, size * R(0.6, 1.5), i % 3 ? c : 0xffffff, life * R(0.6, 1.3), { vel: { x: Math.cos(a) * v * R(0.3, 1), y: v * u, z: Math.sin(a) * v * R(0.3, 1) }, g: 5, drag: 1.2, spin: R(-4, 4) }); }
};
/** Things thrown out of the chest. */
function toss(model: string, n: number, size: number, from: THREE.Vector3) {
  const src = assets.models[model]; if (!src) return;
  for (let i = 0; i < n; i++) {
    const o = add(modelClone(model, size)); const v = new THREE.Vector3(R(-2.6, 2.6), R(5, 9), R(-1.5, 2.2)), s = R(3, 9), p = from.clone();
    tween(R(0, 0.25), 1.7, (k) => { const t = k * 1.7; o.visible = k > 0; o.position.set(p.x + v.x * t, Math.max(0.1, p.y + v.y * t - 6.5 * t * t), p.z + v.z * t); o.rotation.set(t * s, t * s * 0.7, 0); });
  }
}

// ------------------------------------------------------------------ slimes
interface Slime { m: THREE.Group; mat: THREE.MeshStandardMaterial; x: number; z: number; sx: number; sy: number; y: number; s: number }
let slimes: Slime[] = [];
function mkSlime(x: number, z: number, s: number, c: number): Slime {
  const m = add(modelClone('Slime', 1, 'base')), mat = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.12, roughness: 0.22 });
  // jelly look: lit rim, pale belly light
  mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'float rm = pow(1. - max(0., dot(normalize(normal), normalize(vViewPosition))), 2.2); outgoingLight += mix(diffuseColor.rgb, vec3(1.), .55) * rm * .8;\n#include <opaque_fragment>'); };
  m.traverse((o: any) => { if (o.isMesh && o.material.name === 'Body') o.material = mat; });
  m.children.forEach((c) => { c.rotation.y = -Math.PI / 2; });
  const q: Slime = { m, mat, x, z, sx: 1, sy: 1, y: 0, s }; slimes.push(q); return q;
}
const setSlime = (q: Slime) => { const k = q.s; q.m.position.copy(at(q.x, q.y, q.z)); q.m.scale.set(k * q.sx, k * q.sy, k * q.sx); };
/** Squash on landing, then spring back. */
const boing = (q: Slime, t: number, amt = 0.35) => tween(t, 0.42, (k) => { const w = Math.cos(k * 13) * (1 - k) * amt; q.sy = 1 - w; q.sx = 1 + w * 0.6; });

// ------------------------------------------------------------------ the three scenes; each returns when the light bursts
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

function starFall(best: Rarity, n: number, rar: Rarity[]) {
  setSky('#0a1038', '#4a5aa8'); floor('#33457f', '#1a2350'); trees(['Pine_2', 'Pine_3'], 26, 10, 24, 5.4, '#0b1230', '#2c3a78');
  for (let i = 0; i < 80; i++) { const a = R(-1.2, 1.2), y = R(3, 24); glint(i % 9 ? 'star_01' : 'star_07', at(Math.sin(a) * 38, y, -Math.cos(a) * 38), R(0.25, i % 9 ? 0.7 : 1.7), i % 4 ? 0xffffff : 0xffe2a8, 60, { fadeIn: 0.01, grow: 0 }); }
  cam.p.copy(at(0, 1.1, 8.2)); cam.l.copy(at(0, 5.4, -6)); sfx('whoosh2', { vol: 0.3 });
  const hero = assets.models.Star ? add(modelClone('Star', 0.9)) : null; if (hero) hero.visible = false; const up = new THREE.Vector3(0, 1, 0);
  const fly = (t: number, d: number, from: THREE.Vector3, to: THREE.Vector3, size: number, cols: Rarity[], big: boolean, land: () => void) => {
    let done = -1; const p = new THREE.Vector3(), o = new THREE.Vector3(), mid = from.clone().lerp(to, 0.5).add(new THREE.Vector3(big ? 7 : 0, big ? 2.5 : 0, big ? 3 : 0)), tail = comet(COL[cols[0]]); tail.g.visible = false; tail.g.scale.setScalar(size * (big ? 1.1 : 0.7));
    after(t, () => sfx(big ? 'whoosh1' : 'whoosh3', { vol: big ? 0.5 : 0.2, gap: 0 }));
    tween(t, d, (k) => {
      const e = big ? k * k * 0.7 + k * 0.3 : k; const pt = (u: number, v: THREE.Vector3) => v.copy(from).multiplyScalar((1 - u) ** 2).addScaledVector(mid, 2 * u * (1 - u)).addScaledVector(to, u * u); pt(Math.max(0, e - 0.03), o); pt(e, p); tail.g.visible = k > 0 && k < 1; tail.g.position.copy(p); tail.g.quaternion.setFromUnitVectors(up, o.sub(p).normalize()); const st = k < 0.42 ? 0 : k < 0.7 ? 1 : 2, c = COL[cols[st]];
      if (big && done >= 0 && cols[st] !== cols[done]) promote(p, c); if (st !== done) tail.tint(c); done = st;
      const v = { x: (from.x - to.x) * 0.05, y: (from.y - to.y) * 0.05, z: 0 };
      for (let j = 0; j < (big ? 4 : 2); j++) glint(j & 1 ? 'star_06' : 'f_sparkle', p.clone().add(new THREE.Vector3(R(-0.2, 0.2) * size, R(-0.2, 0.2) * size, 0)), size * R(0.4, 1.1), j ? c : 0xffffff, R(0.35, 0.8), { vel: { x: v.x + R(-0.6, 0.6), y: v.y + R(-0.6, 0.6), z: 0 }, g: 1, spin: R(-3, 3) });
      glint('f_star', p, size * 3, c, 0.08, { fadeIn: 0.01 }); glint('star_07', p, size * 3.6, 0xffffff, 0.06, { fadeIn: 0.01, rot: 0 });
      if (big && hero) { hero.visible = k > 0 && k < 1; hero.position.copy(p); hero.rotation.set(T * 6, T * 9, 0); }
    });
    after(t + d, land);
  };
  const order = [...rar].sort((a, b) => ORD.indexOf(a) - ORD.indexOf(b)); let t0 = 0.45;
  if (n > 1) { order.slice(0, -1).forEach((r, i) => { const to = at((i % 2 ? 1 : -1) * R(1.2, 4), 0.1, R(-5, 1)); fly(0.45 + i * 0.2, 0.6, to.clone().add(new THREE.Vector3(5, 12, -8)), to, 0.55, [r, r, r], false, () => { fb('impact04', to, 1.8, { color: COL[r], fps: 60 }); spark(to, COL[r], 7, 3.4); ring(COL[r], to, 1.8); sfx(r === 'R' ? 'tink1' : 'gem3', { vol: 0.35, gap: 0 }); bump(0.12); }); }); t0 = 0.45 + 9 * 0.2 + 0.35; }
  const D = 1.35; fly(t0, D, at(-9, 15, -24), at(0, 0.3, 0), 1.15, path(best), true, () => { sfx('stomp', { vol: 0.6 }); burst(COL[best], best); });
  tween(t0, D, (k) => { cam.l.lerpVectors(at(0, 5.4, -6), at(0, 1, 0), io(k)); cam.p.lerpVectors(at(0, 1.1, 8.2), at(0, 1.7, 7), io(k)); });
}

function chest(best: Rarity, n: number, rar: Rarity[]) {
  setSky('#2c1f63', '#e58a7c'); floor('#a5607c', '#59366e'); trees(['CommonTree_1', 'CommonTree_3', 'CommonTree_5'], 24, 8, 22, 4.6, '#3a2358', '#a5607c');
  cam.p.copy(at(0.9, 2.1, 6.2)); cam.l.copy(at(0, 1.5, 0)); const cols = path(best);
  const shut = add(modelClone('Chest_Closed', 1.9, 'base')), open = add(modelClone('Chest_Open', 2.3, 'base')); open.visible = false; open.position.copy(O); const base = shut.scale.x;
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

function puni(best: Rarity, n: number, rar: Rarity[]) {
  setSky('#3f9df0', '#c4e9f7'); floor('#9adf7c', '#5fb562'); trees(['CommonTree_1', 'CommonTree_3', 'CommonTree_5'], 24, 9, 24, 4.2, '#4a9e63', '#a6dcc0');
  cam.p.copy(at(0, 2.2, 7.4)); cam.l.copy(at(0, 1.2, 0)); const cols = path(best); const land = (q: Slime, amt = 0.35, v = 0.4) => { sfx(['squish1', 'squish2', 'squish3'], { vol: v, gap: 0 }); boing(q, 0, amt); flat(at(q.x, 0.02, q.z), 'f_ring', q.s * 1.4, 0xffffff, 0.4, { grow: 1 }); };
  const pop = (q: Slime, r: Rarity) => { const c = COL[r], p = at(q.x, q.s * 0.5, q.z); q.m.visible = false; sfx(['pop1', 'pop2'], { vol: 0.5, gap: 0 }); fb('v_magic', p, q.s * 2.6, { color: c, fps: 60 }); spark(p, c, 9, 4.5, 0.4, 0.7); for (let i = 0; i < 10; i++) glint('circle_05', p, q.s * R(0.12, 0.34), c, 0.7, { normal: true, grow: -0.6, vel: { x: R(-4, 4), y: R(1, 6), z: R(-2, 3) }, g: 11 }); flash(p, c, 14, 0.4, 6); bump(0.14); };
  const swell = (q: Slime, t: number) => {
    dusk(t, 1.5, '#1b1a5e', '#6a62b8');
    let s0 = q.s; [1.45, 2.05, 2.7].forEach((s, i) => { const c = COL[cols[i]]; after(t + i * 0.62, () => { s0 = q.s; q.mat.color.set(c); q.mat.emissive.set(c); q.mat.emissiveIntensity = 0.15 + i * 0.16; sfx(['bubble1', 'bubble2', 'bubble3'][i] as any, { vol: 0.6 }); sfx('spring', { vol: 0.25 + i * 0.1 }); if (i && cols[i] !== cols[i - 1]) promote(at(q.x, s * 0.6, 0.8), c); ring(c, O, 3 + i * 1.3); spark(at(0, s * 0.6, 0), c, 8 + i * 6, 4); bump(0.12 + i * 0.1); });
      tween(t + i * 0.62, 0.5, (k) => { q.s = s0 + (s - s0) * (1 - Math.cos(k * 11) * (1 - k) ** 2); const w = Math.sin(k * 16) * (1 - k) * 0.16; q.sy = 1 + w; q.sx = 1 - w * 0.6; }); });
    tween(t + 1.86, 0.5, () => { q.sx = 1 + Math.sin(T * 75) * 0.05; q.sy = 1 + Math.cos(T * 68) * 0.05; }); after(t + 2.36, () => { pop(q, best); burst(COL[best], best); });
    tween(t, 1.8, (k) => { cam.p.lerpVectors(at(0, 2.2, 7.4), at(0, 1.7, 6.6), io(k)); cam.l.lerpVectors(at(0, 1.2, 0), at(0, 1.45, 0), io(k)); });
  };
  if (n === 1) {
    const q = mkSlime(-1.2, -9, 1, COL[cols[0]]); let t = 0.1; [[-1.2, -9], [1.1, -6], [-0.7, -3], [0, 0]].forEach(([x, z], i, L) => { if (i === 3) return; const [x1, z1] = L[i + 1]; tween(t, 0.4, (k) => { q.x = x + (x1 - x) * k; q.z = z + (z1 - z) * k; q.y = Math.sin(k * Math.PI) * 1.7; q.sy = 1.15; q.sx = 0.93; }); after(t + 0.4, () => { q.y = 0; land(q); }); t += 0.56; });
    swell(q, t + 0.3);
  } else {
    const order = [...rar].sort((a, b) => ORD.indexOf(a) - ORD.indexOf(b)), last = mkSlime(0, 0, 1.15, COL[cols[0]]), rest = order.slice(0, -1).map((r, i) => ({ r, q: mkSlime([-1.5, -0.95, 0.95, 1.5, -1.45, -0.5, 0.5, 1.45, 0][i], [0.5, 1.7, 1.7, 0.5, -1.5, -1.9, -1.9, -1.5, -3.4][i], 0.72, COL.R) }));
    [...rest.map((x) => x.q), last].forEach((q, i) => { q.y = 12; tween(0.1 + i * 0.08, 0.45, (k) => { q.y = 11 * (1 - k * k); q.sy = 1.2; q.sx = 0.9; }); after(0.55 + i * 0.08, () => { q.y = 0; land(q, 0.45, 0.3); }); });
    rest.forEach(({ r, q }, i) => { const t = 1.75 + i * 0.17; after(t - 0.3, () => { q.mat.color.set(COL[r]); q.mat.emissive.set(COL[r]); q.mat.emissiveIntensity = 0.3; if (r !== 'R') { sfx('gem3', { vol: 0.4, gap: 0 }); glint('star_07', at(q.x, 0.8, q.z + 0.5), 2, 0xffffff, 0.3); } }); tween(t - 0.3, 0.3, (k) => { q.s = 0.72 * (1 + k * 0.35); q.sx = 1 + Math.sin(T * 70) * 0.05; }); after(t, () => pop(q, r)); });
    swell(last, 3.55);
  }
}

// ------------------------------------------------------------------ cut-ins
function white(d: number, a = 1) { const w = el?.querySelector<HTMLElement>('.gwhite'); if (!w) return; w.style.setProperty('--a', String(a)); w.style.animation = 'none'; void w.offsetWidth; w.style.animation = `gwh ${d * 2.4}s ease-out both`; }
function toCuts() { phase = 'cut'; ci = -1; nextCut(); }
function nextCut() {
  if (!el) return; ci++; const c = cards[ci]; if (!c) { close(); return; }
  const box = el.querySelector<HTMLElement>('.gcuts')!; if (ci) { sfx('page1', { vol: 0.3 }); white(0.14); }
  const st = Array.from({ length: c.r === 'SSR' ? 22 : c.r === 'SR' ? 12 : 6 }, () => `<i class="gsp" style="background-image:${cssUrl(SPARKS)};left:${R(2, 96)}%;top:${R(4, 82)}%;--s:${R(3, 11)}cqw;animation-delay:${R(0.35, 1.8)}s"></i>`).join('');
  box.innerHTML = `<div class="gcut c${c.r} ${c.skill ? 'gsk' : ''}"><div class="gbg"></div><div class="glines"></div><div class="gword">${c.r}</div><img class="gshade" src="${c.img}" alt=""><img class="gwho" src="${c.img}" alt="">${st}
    <div class="gname"><small>${c.sub}</small><b>${c.name}</b></div><div class="gmeta"><span class="grar">${c.r}</span>${c.isNew ? '<em>NEW!</em>' : `<em class="dup">${c.note}</em>`}</div>${c.line ? `<p>「${c.line}」</p>` : ''}</div>`;
  el.classList.add('cut'); after(0.42, () => { sfx('blade1', { vol: 0.35 }); sfx(c.r === 'SSR' ? 'evolve' : c.r === 'SR' ? 'levelup' : 'select', { vol: 0.45 }); }); cutT = T;
}
let cutT = 0;
function tap() { if (phase === 'scene') { fast = 3; return; } if (T - cutT > 0.55) nextCut(); }
let fast = 1;

function close() {
  if (!el) return; el.remove(); el = null; document.getElementById('app')!.classList.remove('gsh');
  for (const o of objs) { scene.remove(o); } objs.forEach((o) => o.traverse((m: any) => { if (m.isMesh && m.material?.isMeshBasicMaterial) { if (!m.userData.keepGeo) m.geometry.dispose(); m.material.dispose(); } })); objs = []; slimes = []; evs = []; tws = []; clearFx();
  if (saved) { camera.position.copy(saved.pos); camera.quaternion.copy(saved.q); camera.fov = saved.fov; camera.updateProjectionMatrix(); setSky(...saved.sky); fog.density = saved.fog; for (const o of saved.hid) o.visible = true; saved = null; }
  const f = end; end = null; f?.();
}
/** Play variant `k` for these results; `cuts` get a full cut-in each. `done` runs when everything has been shown or skipped. */
/** Its scenery and effects are fetched when the gacha tab opens. */
export const gachaNeeds = () => { hurry(['v_ring', 'v_energy', 'v_magic', 'v_missile', 'Explosion02HD', 'impact08'].flatMap((n) => [`assets/fx/cel/${n}.webp`, `assets/fx/soft/${n}.webp`])); return Promise.all([loadNature('pine', 0), loadNature('meadow', 0)]).catch((e) => console.warn('gacha', e)); };
export async function playGacha(k: Show, rar: Rarity[], cuts: Card[], done: () => void) {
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
  (k === 'A' ? starFall : k === 'B' ? chest : puni)(best, rar.length, rar); updateGacha(0); renderer.compile(scene, camera);
}
export function updateGacha(real: number) {
  if (slowT > 0) { slowT -= real; if (slowT <= 0) slow = 1; }
  let dt = real * slow * (phase === 'scene' ? fast : 1); T += dt;
  for (;;) { const i = evs.findIndex((e) => e.t <= T); if (i < 0) break; const [e] = evs.splice(i, 1); e.f(); if (!el) return 0; }
  for (const w of [...tws]) { if (T < w.t) continue; const k = Math.min(1, (T - w.t) / w.d); w.f(k); if (k >= 1) tws.splice(tws.indexOf(w), 1); }
  if (slimes.length) { slimes.forEach(setSlime); }
  kick = Math.max(0, kick - dt * 1.6); const s = kick * kick * 0.5; juice.shake = 0;
  camera.position.copy(cam.p); camera.position.x += Math.sin(T * 0.7) * 0.12 + (Math.random() - 0.5) * s; camera.position.y += Math.sin(T * 0.9) * 0.05 + (Math.random() - 0.5) * s; camera.lookAt(cam.l);
  return dt;
}

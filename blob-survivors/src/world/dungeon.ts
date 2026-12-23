import * as THREE from 'three';
import { scene } from '../core/render';
import { pair } from '../core/files';

/**
 * The halls of the expedition: a ring of walls around the round field, pillars and clutter inside, torches that flicker.
 * Pieces come from KayKit's Dungeon Pack (tools/dungeon_bake) and carry a material number per vertex, so every area can
 * have its own stone. A hall is merged into a few meshes when it is entered; nothing is rebuilt while she fights.
 */
export interface Hall { name: string; stone: string; dark: string; floor: string; cloth: [string, string]; flame: number; glow: number; sky: [string, string]; props: string[]; wall: string[]; plan: 'ring' | 'nave' | 'cross' }
export const HALLS: Hall[] = [
  { name: '石の回廊', stone: '#a3aecb', dark: '#7a86a8', floor: '#c3cce2', cloth: ['#3f6fc4', '#9cc3f2'], flame: 0xffa23a, glow: 0xff9a40, sky: ['#141a33', '#2b3560'], props: ['barrel', 'crate', 'potA', 'bricks'], wall: ['wallSingle_decorationA', 'wall_gate'], plan: 'ring' },
  { name: '砂の宝物庫', stone: '#dcc19a', dark: '#b3946e', floor: '#eadbbd', cloth: ['#b23a3a', '#f2c46a'], flame: 0xffb040, glow: 0xffa040, sky: ['#2c1a1c', '#5c3a30'], props: ['chest', 'coinsMedium', 'potB_decorated', 'lootSackA', 'coinsMedium'], wall: ['wallSingle_decorationB', 'wallSingle_door'], plan: 'nave' },
  { name: '苔の地下牢', stone: '#97b9ab', dark: '#6d9285', floor: '#bcd6c8', cloth: ['#3f7f5a', '#b6e08a'], flame: 0x7dffb0, glow: 0x4fe89a, sky: ['#0f2424', '#20463f'], props: ['skull', 'bricks', 'barrel', 'weaponRack', 'skull'], wall: ['wall_gateDoor', 'wallSingle_windowGate'], plan: 'cross' },
  { name: '星の書庫', stone: '#b0a5d6', dark: '#857ab2', floor: '#cfc7ea', cloth: ['#6a3fb0', '#e0b4ff'], flame: 0xa8b4ff, glow: 0x8c8cff, sky: ['#1a1238', '#3a2a6c'], props: ['books', 'table', 'books', 'spellBook', 'artifact'], wall: ['wallSingle_decorationA', 'wallSingle_door'], plan: 'nave' },
  { name: '炎の玉座', stone: '#cfa5a0', dark: '#a37678', floor: '#e2c3bb', cloth: ['#8c1f3a', '#ff9a6a'], flame: 0xff6a30, glow: 0xff5a28, sky: ['#2a0f1c', '#642638'], props: ['skull', 'weaponRack', 'bricks', 'chest', 'crate'], wall: ['wall_gate', 'wallSingle_decorationB'], plan: 'ring' },
];
interface Kit { mats: [string, [number, number, number]][]; pieces: Record<string, [number, number, number, number]>; pos: Int16Array; nm: Int8Array; ix: Uint16Array; floor: HTMLImageElement }
let kit: Kit | null = null, coming: Promise<void> | null = null;
export const kitReady = () => !!kit;
export function loadDungeon(prio = 2): Promise<void> {
  return coming ??= (async () => {
    const [b, url] = await pair('assets/dungeon/kit', prio), hl = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, hl)));
    let nv = 0; for (const p of Object.values(h.pieces) as number[][]) nv = Math.max(nv, p[0] + p[1]);
    const o = 4 + hl, q = (o + nv * 6 + 3) & ~3, floor = new Image(); floor.src = url; await floor.decode();
    kit = { mats: h.mats, pieces: h.pieces, pos: new Int16Array(b, o, nv * 3), nm: new Int8Array(b, q, nv * 4), ix: new Uint16Array(b, q + nv * 4), floor };
  })().catch((e) => { coming = null; throw e; });
}
/** The stone floor in this hall's colour, one 9 m tile. */
export function floorTexture(h: Hall) {
  const N = 1024, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!;
  for (const x of [0, N / 2]) for (const y of [0, N / 2]) g.drawImage(kit!.floor, x, y, N / 2, N / 2); g.globalCompositeOperation = 'screen'; g.fillStyle = '#4a4a55'; g.fillRect(0, 0, N, N); g.globalCompositeOperation = 'multiply'; g.fillStyle = h.floor; g.fillRect(0, 0, N, N);
  g.globalCompositeOperation = 'soft-light'; let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 26; i++) { // worn and stained patches, wrapped around the edges
    const x = rnd() * N, y = rnd() * N, r = 90 + rnd() * 190, l = rnd() < 0.5 ? '255,255,255' : '30,20,60';
    for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r); gr.addColorStop(0, `rgba(${l},.3)`); gr.addColorStop(1, `rgba(${l},0)`); g.fillStyle = gr; g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}

let group: THREE.Group | null = null; let flames: { m: THREE.Sprite; g: THREE.Mesh; ph: number; k: number }[] = [];
export const dungeonMat = new THREE.MeshLambertMaterial({ vertexColors: true }); const mat = dungeonMat, uHero = { value: new THREE.Vector3() };
/** Stones on the camera's side of her dissolve (the camera always looks north): she is never lost behind a wall. */
mat.onBeforeCompile = (sh) => {
  sh.uniforms.uHero = uHero;
  sh.vertexShader = 'varying vec3 vDW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvDW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  sh.fragmentShader = 'uniform vec3 uHero; varying vec3 vDW;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  {
    float ahead = vDW.z - uHero.z, k = smoothstep(0.1, 0.7, ahead) * smoothstep(0.1, 0.45, vDW.y) * (1.0 - smoothstep(2.6, 4.2, abs(vDW.x - uHero.x)));
    vec2 q = floor(mod(gl_FragCoord.xy, 4.0)); float b = mod(q.x * 8.0 + q.y * 4.0 + mod(q.x + q.y, 2.0) * 2.0 + q.y, 16.0) / 16.0;
    float th = fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00583)) * 52.98) * 0.5 + b * 0.5; if (th < k * 0.9) discard;
  }`);
};
let soft: THREE.Texture | null = null;
function softDot() {
  if (soft) return soft; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!, r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.5)'); r.addColorStop(0.6, 'rgba(255,255,255,.12)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return soft = new THREE.CanvasTexture(c);
}
export function clearDungeon() {
  if (!group) return; scene.remove(group);
  group.traverse((o: any) => { if (o.isMesh && o.geometry !== disc) o.geometry.dispose(); if (o.material && o.material !== mat) o.material.dispose(); }); group = null; flames = [];
}
const disc = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2);

/** Build the hall for a field of radius F and fill `solid` with what cannot be walked through. */
export function buildDungeon(h: Hall, F: number, seed: number, solid: { x: number; z: number; r: number }[]) {
  clearDungeon(); if (!kit) return; const K = kit; solid.length = 0;
  let sd = (seed * 7919 + 13) % 2147483647 || 1; const rnd = () => ((sd = (sd * 48271) % 2147483647) / 2147483647), pick = <T>(a: T[]) => a[(rnd() * a.length) | 0];
  const over: Record<string, string> = { Stone: h.stone, StoneDark: h.dark, BlueDark: h.cloth[0], BlueLight: h.cloth[1] };
  const cols = K.mats.map(([n, c]) => { const k = over[n] ? new THREE.Color(over[n]) : new THREE.Color().setRGB(c[0], c[1], c[2]); if (!over[n]) k.lerp(new THREE.Color(1, 1, 1), n === 'Black' ? 0 : 0.18).multiplyScalar(1.15); return k; }); // props a little paler, like the monsters
  // everything is put on one of eight slices of the circle, so that what is out of sight is skipped
  const NS = 8, bin = Array.from({ length: NS }, () => ({ p: [] as number[], n: [] as number[], c: [] as number[], i: [] as number[] }));
  const put = (name: string, x: number, y: number, z: number, ry: number, s = 1) => {
    const e = K.pieces[name]; if (!e) return; const [v0, nv, i0, ni] = e, b = bin[Math.floor(((Math.atan2(z, x) / 6.2832) + 1) * NS) % NS], base = b.p.length / 3, C = Math.cos(ry), W = Math.sin(ry), j = 0.95 + rnd() * 0.1;
    for (let v = v0; v < v0 + nv; v++) {
      const px = K.pos[v * 3] / 1000 * s, py = K.pos[v * 3 + 1] / 1000 * s, pz = K.pos[v * 3 + 2] / 1000 * s, nx = K.nm[v * 4], ny = K.nm[v * 4 + 1], nz = K.nm[v * 4 + 2], c = cols[K.nm[v * 4 + 3]];
      b.p.push(x + px * C + pz * W, y + py, z - px * W + pz * C); b.n.push(nx * C + nz * W, ny, -nx * W + nz * C);
      const k = j * (0.6 + 0.4 * Math.min(1, (y + py) / 1.1)) * (y + py > 3.4 ? Math.max(0.22, 1 - 0.3 * (y + py - 3.4)) : 1); b.c.push(c.r * k, c.g * k, c.b * k); // corners in the dark: at the floor and high up
    }
    for (let i = i0; i < i0 + ni; i++) b.i.push(K.ix[i] + base);
  };
  group = new THREE.Group();
  const flame = (x: number, y: number, z: number, fx: number, fz: number, big = 1) => {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: h.flame, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); m.position.set(x, y, z); m.scale.setScalar(1.7 * big); m.renderOrder = 3;
    const g = new THREE.Mesh(disc, new THREE.MeshBasicMaterial({ map: softDot(), color: h.glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.5, fog: false })); g.position.set(fx, 0.05, fz); g.scale.setScalar(4.2 * big); g.renderOrder = 1;
    group!.add(m, g); flames.push({ m, g, ph: rnd() * 9, k: big });
  };
  const block = (x: number, z: number, r: number) => solid.push({ x, z, r });
  // ---- the wall
  const S = 1.12, RW = F + 0.7, N = Math.round(6.2832 * RW / (4 * S)), w = 6.2832 / N;
  for (let k = 0; k < N; k++) {
    const a = k * w - Math.PI / 2, x = Math.cos(a) * RW, z = Math.sin(a) * RW, ry = Math.atan2(-x, -z), odd = k % 4 === 0;
    put(odd ? h.wall[(k / 4) % h.wall.length | 0] : 'wallSingle', x, 0, z, ry, S); put('wallSingle', x, 4 * S, z, ry, S); // the upper half is lost in the dark
    if (odd || k % 4 === 2) { // a pillar on both sides of the gates, torches on them, banners between
      const b = a + w / 2, px = Math.cos(b) * (RW - 0.35), pz = Math.sin(b) * (RW - 0.35), py = Math.atan2(-px, -pz); put('pillar', px, 0, pz, py, S);
      const tx = Math.cos(b) * (RW - 1.35), tz = Math.sin(b) * (RW - 1.35); put('torchWall', tx, 2.35, tz, py, 1); flame(Math.cos(b) * (RW - 1.95), 3.25, Math.sin(b) * (RW - 1.95), Math.cos(b) * (RW - 3), Math.sin(b) * (RW - 3));
    }
    if (k % 4 === 2) put('banner', Math.cos(a) * (RW - 1.0), 3.75, Math.sin(a) * (RW - 1.0), ry, 1.15);
  }
  // ---- clutter along the wall, always in small heaps
  const prop = (kind: string, x: number, z: number, ry: number) => {
    if (kind === 'barrel') { put('barrel', x, 0.42, z, ry, 1.05); if (rnd() < 0.6) put('barrel', x + Math.cos(ry) * 1.05, 0.42, z + Math.sin(ry) * 1.05, ry + 1, 1.05); block(x, z, 0.8); }
    else if (kind === 'crate') { put('crate', x, 0.55, z, ry, 1.05); if (rnd() < 0.6) put('crate', x + 0.1, 1.5, z, ry + 0.5, 0.8); block(x, z, 0.75); }
    else if (kind === 'chest') { put('chest_rare', x, 0, z, ry, 0.85); put('chestTop_rare', x, 0.52, z, ry, 0.85); block(x, z, 0.8); }
    else if (kind === 'books') { put(rnd() < 0.7 ? 'bookcaseWideFilled' : 'bookcaseFilled_broken', x, 0, z, ry, 1.25); block(x, z, 1.1); }
    else if (kind === 'table') { put('tableMedium', x, 0, z, ry); put('spellBook', x, 1.15, z, ry + 0.4); block(x, z, 0.9); }
    else if (kind === 'skull') { put('skull', x, 0.02, z, ry + 0.5, 0.42); put('skull', x + 0.42, 0.02, z + 0.2, ry - 0.4, 0.36); if (rnd() < 0.5) put('skull', x + 0.2, 0.34, z + 0.1, ry, 0.36); }
    else if (kind === 'spellBook') { put('spellBook', x, 0.18, z, ry, 0.9); put('spellBook', x + 0.1, 0.44, z, ry + 0.7, 0.8); }
    else if (kind === 'weaponRack') { put('weaponRack', x, 0, z, ry, 1.1); block(x, z, 0.7); }
    else if (kind === 'artifact') put('artifact', x, 0.5, z, ry);
    else put(kind, x, 0, z, ry, kind === 'potA' ? 0.95 : 1);
  };
  for (let k = 0; k < N; k++) if (k % 4 !== 0 && rnd() < 0.72) for (let i = 0, n = 1 + rnd() * 2.4 | 0; i < n; i++) { const a = k * w - Math.PI / 2 + (i - n / 2 + 0.5) * 0.07, r = F - 1.1 - rnd() * 0.5; prop(pick(h.props), Math.cos(a) * r, Math.sin(a) * r, Math.atan2(-Math.cos(a), -Math.sin(a)) + (rnd() - 0.5) * 0.4); }
  // ---- inside: pillars with torches, broken walls, traps and holes in the floor. The middle stays open for the boss.
  const spots: [number, number][] = [];
  if (h.plan === 'ring') for (let k = 0; k < 8; k++) spots.push([Math.cos((k + 0.5) * 0.7854) * 14.5, Math.sin((k + 0.5) * 0.7854) * 14.5]);
  if (h.plan === 'nave') for (const x of [-8.5, 8.5]) for (const z of [-16, -8, 0, 8, 16]) spots.push([x, z]);
  if (h.plan === 'cross') for (const [x, z] of [[9, 9], [-9, 9], [9, -9], [-9, -9], [16, 5], [16, -5], [-16, 5], [-16, -5]]) spots.push([x, z]);
  spots.forEach(([x, z], k) => {
    const whole = (k * 5 + seed) % 7 !== 0; put(whole ? 'pillar' : 'pillar_broken', x, 0, z, k, 1); block(x, z, 0.95);
    if (whole && k % 2 === (h.plan === 'nave' ? (k >> 1) % 2 : 0)) { const d = Math.atan2(-x, -z) || 0; const ox = Math.sin(d) * 0.72, oz = Math.cos(d) * 0.72; put('torchWall', x + ox, 1.75, z + oz, d, 0.95); flame(x + ox * 1.75, 2.6, z + oz * 1.75, x + ox * 3, z + oz * 3); }
    else if (rnd() < 0.7) prop(pick(h.props), x + 1.35, z + 0.4, rnd() * 6);
  });
  const free = (x: number, z: number, r: number) => Math.hypot(x, z) > 7 && Math.hypot(x, z - F * 0.55) > 4 && !solid.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r);
  for (let k = 0, n = 0; k < 60 && n < (h.plan === 'cross' ? 5 : 3); k++) { // pieces of older rooms
    const a = rnd() * 6.2832, r = 8 + rnd() * 10, x = Math.cos(a) * r, z = Math.sin(a) * r; if (!free(x, z, 3)) continue; const ry = Math.round(rnd() * 3) * 1.5708; put('wall_broken', x, 0, z, ry, 0.8); n++;
    for (const d of [-1.2, 0, 1.2]) block(x + Math.cos(ry) * d, z - Math.sin(ry) * d, 0.75);
  }
  for (let k = 0, n = 0; k < 90 && n < 16; k++) { const a = rnd() * 6.2832, r = 3 + rnd() * (F - 6), x = Math.cos(a) * r, z = Math.sin(a) * r; if (!free(x, z, 1.4) && r > 7) continue; put(r < 8 ? 'floorDecoration_shatteredBricks' : pick(['floorDecoration_shatteredBricks', 'floorDecoration_shatteredBricks', 'trapdoor', 'bricks', 'floorDecoration_wood']), x, 0, z, Math.round(rnd() * 3) * 1.5708, 0.8); n++; }
  for (const b of bin) {
    if (!b.i.length) continue; const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b.n.map(Math.round)), 3, true)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(b.c.map((v) => Math.min(255, Math.round(v * 255)))), 3, true)); g.setIndex(b.i);
    const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; group.add(m);
  }
  scene.add(group);
}
/** Torches flicker. */
export function updateDungeon(t: number, hero: THREE.Vector3) { uHero.value.copy(hero); for (const f of flames) { const k = 0.86 + 0.14 * Math.sin(t * 9 + f.ph) * Math.sin(t * 5.3 + f.ph * 2); f.m.scale.setScalar(1.7 * f.k * k); (f.g.material as THREE.MeshBasicMaterial).opacity = 0.42 * k; } }

import * as THREE from 'three';
import { scene, camera, hazePass } from '../core/render';
import { assets, FLIPBOOKS, LINE_FX } from '../core/assets';
import { UNITS, short } from '../core/fmt';
import { settings } from '../core/save';

/**
 * Effect engine. Every sprite/flipbook/ground quad/beam is an instance in a batched draw
 * (one InstancedBufferGeometry per texture+blend), so hundreds of effects cost a handful of draw calls.
 */
export const R = (a: number, b: number) => a + Math.random() * (b - a);
const _v = new THREE.Vector3();

// ------------------------------------------------------------------ sprite batches
const SPRITE_VS = /* glsl */`
attribute vec3 iPos; attribute vec2 iSize; attribute float iRot; attribute vec4 iCol; attribute float iFrame; attribute vec3 iAxis;
uniform vec2 grid; uniform float ground;
varying vec2 vUv; varying vec4 vCol; varying vec2 vQ;
void main(){
  vec2 p = position.xy; vQ = uv; vCol = iCol;
  float f = floor(iFrame + 0.001); float col = mod(f, grid.x); float row = floor(f / grid.x);
  vec2 tuv = uv;
  #ifdef UVROT
  tuv = vec2(uv.y, 1.0 - uv.x);
  #endif
  vUv = (vec2(col, grid.y - 1.0 - row) + tuv) / grid;
  float c = cos(iRot), s = sin(iRot);
  vec2 rp = vec2(c*p.x - s*p.y, s*p.x + c*p.y) * iSize;
  if (dot(iAxis, iAxis) > 1e-6) {
    vec3 ax = normalize(iAxis); vec3 toC = normalize(cameraPosition - iPos); vec3 side = normalize(cross(ax, toC));
    vec3 wp = iPos + side * p.x * iSize.x + ax * p.y * iSize.y;
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  } else if (ground > 0.5) {
    vec3 wp = iPos + vec3(rp.x, 0.0, -rp.y);
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  } else {
    vec4 mv = viewMatrix * vec4(iPos, 1.0); mv.xy += rp; gl_Position = projectionMatrix * mv;
  }
}`;
const SPRITE_FS = /* glsl */`
uniform sampler2D map; varying vec2 vUv; varying vec4 vCol; varying vec2 vQ;
void main(){
  #ifdef CEL
  vec4 k = texture2D(map, vUv); if (k.a < 0.02) discard;
  vec3 shade = mix(vCol.rgb * vCol.rgb * vec3(0.55, 0.28, 0.6), vCol.rgb, smoothstep(0.2, 1.0, k.r));
  vec4 c = vec4(mix(shade, vec3(1.0), k.g), k.a * vCol.a);
  #else
  vec4 c = texture2D(map, vUv) * vCol;
  #endif
  #ifdef MASK
  float rq = smoothstep(0.5, 0.36, length(vQ - 0.5)); c.a *= rq;
  #endif
  if (c.a < 0.002) discard;
  gl_FragColor = c;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class SpriteBatch {
  mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; cap = 0; n = 0;
  pos!: Float32Array; size!: Float32Array; rot!: Float32Array; col!: Float32Array; frame!: Float32Array; axis!: Float32Array;
  constructor(public tex: THREE.Texture, grid: [number, number], o: { add?: boolean; ground?: boolean; mask?: boolean; depth?: boolean; uvrot?: boolean; order?: number; cel?: boolean }) {
    const base = new THREE.PlaneGeometry(1, 1);
    this.geo = new THREE.InstancedBufferGeometry(); this.geo.index = base.index; this.geo.setAttribute('position', base.getAttribute('position')); this.geo.setAttribute('uv', base.getAttribute('uv'));
    this.grow(256);
    const defines: Record<string, string> = {}; if (o.mask) defines.MASK = ''; if (o.uvrot) defines.UVROT = ''; if (o.cel) defines.CEL = '';
    const mat = new THREE.ShaderMaterial({ uniforms: { map: { value: tex }, grid: { value: new THREE.Vector2(grid[0], grid[1]) }, ground: { value: o.ground ? 1 : 0 } },
      vertexShader: SPRITE_VS, fragmentShader: SPRITE_FS, defines, transparent: true, depthWrite: false, depthTest: o.depth ?? false,
      blending: o.add ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = o.order ?? (o.ground ? 2 : o.add ? 6 : 5);
    scene.add(this.mesh);
  }
  grow(cap: number) {
    const old = this.cap ? { pos: this.pos, size: this.size, rot: this.rot, col: this.col, frame: this.frame, axis: this.axis } : null;
    this.cap = cap;
    const mk = (k: string, n: number, prev?: Float32Array) => { const a = new Float32Array(cap * n); if (prev) a.set(prev); const at = new THREE.InstancedBufferAttribute(a, n); at.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(k, at); return a; };
    this.pos = mk('iPos', 3, old?.pos); this.size = mk('iSize', 2, old?.size); this.rot = mk('iRot', 1, old?.rot); this.col = mk('iCol', 4, old?.col); this.frame = mk('iFrame', 1, old?.frame); this.axis = mk('iAxis', 3, old?.axis);
  }
  push(x: number, y: number, z: number, sx: number, sy: number, rot: number, r: number, g: number, b: number, a: number, frame: number, ax = 0, ay = 0, az = 0) {
    if (this.n >= this.cap) { if (this.cap >= 8192) return; this.grow(this.cap * 2); }
    const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.size[i * 2] = sx; this.size[i * 2 + 1] = sy; this.rot[i] = rot;
    this.col[i * 4] = r; this.col[i * 4 + 1] = g; this.col[i * 4 + 2] = b; this.col[i * 4 + 3] = a; this.frame[i] = frame;
    this.axis[i * 3] = ax; this.axis[i * 3 + 1] = ay; this.axis[i * 3 + 2] = az;
  }
  flush() {
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n) for (const k of ['iPos', 'iSize', 'iRot', 'iCol', 'iFrame', 'iAxis']) { const at = this.geo.getAttribute(k) as THREE.InstancedBufferAttribute; at.clearUpdateRanges(); at.addUpdateRange(0, this.n * at.itemSize); at.needsUpdate = true; }
    this.n = 0;
  }
}
const batches = new Map<string, SpriteBatch>();
function batch(tex: string, add: boolean, ground = false, extra: { mask?: boolean; depth?: boolean } = {}) {
  const key = `${tex}|${add ? 'a' : 'n'}|${ground ? 'g' : 'b'}|${extra.mask ? 'm' : ''}|${extra.depth ? 'd' : ''}`;
  let b = batches.get(key);
  if (!b) {
    const grid: [number, number] = tex === 'particles' ? [8, 8] : tex === 'digits' ? [8, 4] : FLIPBOOKS[tex.replace(/^(soft|line)_/, '')] ?? [1, 1];
    const cel = !!FLIPBOOKS[tex.replace('line_', '')];
    const t = tex === 'digits' ? digitsTex : assets.fx[tex];
    b = new SpriteBatch(t, grid, { add, ground, cel, mask: extra.mask, depth: extra.depth, uvrot: tex === 'spark_07', order: tex === 'digits' ? 20 : undefined });
    batches.set(key, b);
  }
  return b;
}

// ------------------------------------------------------------------ particles
interface P {
  b: SpriteBatch; bAlt?: SpriteBatch[]; x: number; y: number; z: number; vx: number; vy: number; vz: number; g: number; drag: number;
  size: number; sy: number; grow: number; rot: number; spin: number; r: number; gg: number; bb: number; a0: number;
  t: number; life: number; f0: number; nf: number; fps: number; fadeIn: number; fade: number; follow?: { position: THREE.Vector3 } | null; fo?: THREE.Vector3;
  axis?: THREE.Vector3 | null; velAxis?: boolean; flick?: number; ft?: number; curve: number; ground: boolean; delay: number; loop?: boolean; step?: number;
}
const parts: P[] = [];
const col = new THREE.Color();
function mkP(b: SpriteBatch, pos: THREE.Vector3, size: number, color: THREE.ColorRepresentation, life: number, o: any): P {
  col.set(color as any); const br = o.bright ?? 1;
  const p: P = { b, x: pos.x, y: pos.y, z: pos.z, vx: o.vel?.x ?? 0, vy: o.vel?.y ?? 0, vz: o.vel?.z ?? 0, g: o.g ?? 0, drag: o.drag ?? 0,
    size, sy: o.aspect ?? 1, grow: o.grow ?? 0, rot: o.rot ?? R(0, 6.283), spin: o.spin ?? 0, r: col.r * br, gg: col.g * br, bb: col.b * br, a0: o.opacity ?? 1,
    t: 0, life, f0: o.start ?? 0, nf: o.frames ?? 1, fps: o.fps ?? 0, fadeIn: o.fadeIn ?? 0.12, fade: o.fade ?? 0.85, follow: o.follow ?? null,
    axis: o.axis ?? null, velAxis: !!o.velAxis, curve: o.curve ?? 0, ground: !!o.ground, delay: o.delay ?? 0, loop: !!o.loop, step: o.step };
  if (p.follow) p.fo = pos.clone().sub(p.follow.position);
  parts.push(p); return p;
}
const _hsl = { h: 0, s: 0, l: 0 };
/** Effects started inside `f` use the outlined cel sheets instead of the default glow look. */
let outlined = false;
export function withOutline(f: () => void) { const was = outlined; outlined = true; try { f(); } finally { outlined = was; } }
/**
 * Anime-style flipbook: hard-edged two-tone shape with a white core, held on every 4th frame, tinted by a saturated `color`.
 * Default look adds a faint soft glow under it; inside withOutline() the shape gets a dark outline and no glow.
 * Looping sprites (projectiles) get no glow copy of their own; pass `soft` to draw just the glow layer.
 */
export function fb(key: string, pos: THREE.Vector3, size: number, o: any = {}): P {
  const [c, r] = FLIPBOOKS[key]; const n = o.frames ?? c * r; const fps = o.fps ?? 30; const rot = o.rot ?? R(0, 6.283);
  const base = { ...o, frames: n, fps, rot, fadeIn: o.fadeIn ?? 0, fade: o.fade ?? 0.25 }; const life = o.life ?? (n - (o.start ?? 0)) / fps;
  const glow = (op: number) => mkP(batch('soft_' + key, true, !!o.ground), pos, size * 1.12, o.color ?? 0xffffff, life, { ...base, opacity: (o.opacity ?? 1) * op });
  if (o.soft) return glow(0.6);
  const line = outlined && LINE_FX.includes(key);
  if (!line && !o.loop) glow(0.28);
  if (key === 'v_arc' || key === 'v_heavy') size *= 0.8; // the brush slashes fill their cell, keep the hero visible
  if (key === 'v_strike' || key === 'v_zap' || key === 'ElectricRing') col.set(0x2fb4ff);
  else {
    col.set(o.color ?? 0xffffff); col.getHSL(_hsl);
    if (_hsl.s > 0.12) col.setHSL(_hsl.h, 1, Math.min(0.58, Math.max(0.5, _hsl.l)));
    else col.set(/^(Explosion|Fire|Flame|Small)/.test(key) ? 0xff7a1a : 0x6ab8ff);
  }
  return mkP(batch((line ? 'line_' : '') + key, false, !!o.ground), pos, size, col.getHex(), life, { ...base, bright: 1, opacity: 1, fade: o.fade === 0.001 ? 0.001 : 0.05, step: 4 });
}
/** Single-cell atlas sprite (glints, sparks, stars, smoke puffs). */
export function glint(cell: string, pos: THREE.Vector3, size: number, color: THREE.ColorRepresentation, life = 0.35, o: any = {}) {
  const p = mkP(batch('particles', o.normal ? false : true, false), pos, size, color, life, { grow: 0.4, ...o });
  p.f0 = assets.cells[cell] ?? 0; return p;
}
/** Ground-aligned atlas quad (slash rings, ripples, scorch). */
export function flat(pos: THREE.Vector3, cell: string, size: number, color: THREE.ColorRepresentation, life: number, o: any = {}) {
  const p = mkP(batch('particles', !o.normal, true), pos, size, color, life, { fadeIn: 0.12, fade: 0.88, curve: 1.4, ...o, rot: o.rz ?? R(0, 6.283) });
  p.f0 = assets.cells[cell] ?? 0; return p;
}
/** Camera-facing quad stretched between two points; flickers between textures (lightning). */
export function beam(a: THREE.Vector3, b: THREE.Vector3, keys: string[], width: number, color: THREE.ColorRepresentation, life: number, o: any = {}) {
  const mid = a.clone().add(b).multiplyScalar(0.5); const ax = b.clone().sub(a); const L = ax.length();
  const bs = keys.map((k) => batch(k, true, false, { mask: false }));
  const p = mkP(bs[0], mid, width, color, life, { ...o, axis: ax.normalize(), aspect: L / width, rot: 0, fadeIn: 0.0, fade: 0.9, grow: 0 });
  p.bAlt = bs; p.flick = o.flick ?? 0.035; p.ft = 0; return p;
}
export function stopFx(p: { t: number; life: number } | null | undefined) { if (p) p.life = Math.min(p.life, p.t); }

// ------------------------------------------------------------------ digits (damage numbers)
let digitsTex: THREE.Texture;
const DIGITS = '0123456789!.-' + UNITS.map((u) => u[1]).join('');
export function makeDigits() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d')!;
  const draw = () => { const chars = DIGITS; g.clearRect(0, 0, 512, 256); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '800 52px "M PLUS Rounded 1c", sans-serif';
  for (let i = 0; i < chars.length; i++) {
    const x = (i % 8) * 64 + 32, y = Math.floor(i / 8) * 64 + 34;
    g.lineJoin = 'round'; g.lineWidth = 10; g.strokeStyle = 'rgba(120,20,60,0.85)'; g.strokeText(chars[i], x, y);
    g.fillStyle = '#fff'; g.fillText(chars[i], x, y);
  } };
  draw(); digitsTex = new THREE.CanvasTexture(c); document.fonts.load('800 52px "M PLUS Rounded 1c"').then(() => { draw(); digitsTex.needsUpdate = true; }).catch(() => {}); digitsTex.colorSpace = THREE.SRGBColorSpace; digitsTex.anisotropy = 4;
}
interface Num { x: number; y: number; z: number; vy: number; t: number; life: number; s: string; size: number; r: number; g: number; b: number }
const nums: Num[] = [];
export function dmgNum(pos: THREE.Vector3, v: number, crit = false, color?: number) {
  if (!settings.dmgNum) return;
  if (nums.length > 90) nums.shift();
  col.set(color ?? (crit ? 0xffd24a : 0xffffff));
  nums.push({ x: pos.x + R(-0.15, 0.15), y: pos.y, z: pos.z + R(-0.1, 0.1), vy: 2.2, t: 0, life: crit ? 0.9 : 0.7, s: short(v) + (crit ? '!' : ''), size: crit ? 0.42 : 0.3, r: col.r, g: col.g, b: col.b });
}
const camRight = new THREE.Vector3();
function updNums(dt: number) {
  if (!nums.length) return;
  const b = batch('digits', false, false, { mask: false });
  camRight.setFromMatrixColumn(camera.matrixWorld, 0);
  for (let i = nums.length - 1; i >= 0; i--) {
    const n = nums[i]; n.t += dt; if (n.t >= n.life) { nums.splice(i, 1); continue; }
    n.vy -= 5 * dt; n.y += n.vy * dt; const k = n.t / n.life;
    const pop = n.t < 0.08 ? 0.6 + n.t / 0.08 * 0.7 : n.t < 0.16 ? 1.3 - (n.t - 0.08) / 0.08 * 0.3 : 1;
    const a = k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1; const sz = n.size * pop; const w = sz * 0.62;
    for (let j = 0; j < n.s.length; j++) {
      const ch = n.s[j]; const fi = DIGITS.indexOf(ch);
      const off = (j - (n.s.length - 1) / 2) * w;
      b.push(n.x + camRight.x * off, n.y, n.z + camRight.z * off, sz, sz, 0, n.r, n.g, n.b, a, fi);
    }
  }
}

// ------------------------------------------------------------------ ground decals (scorch, pools, shockwave rings)
const DECAL_VS = /* glsl */`
attribute vec3 iPos; attribute float iSize; attribute vec4 iCol; attribute vec4 iP; // prog, ring, seed, useMap
varying vec2 vUv; varying vec4 vCol; varying vec4 vP; varying vec2 vW;
void main(){ vUv = uv; vCol = iCol; vP = iP; vec3 wp = iPos + vec3(position.x * iSize, 0.0, -position.y * iSize); vW = wp.xz; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0); }`;
const DECAL_FS = /* glsl */`
uniform sampler2D map; varying vec2 vUv; varying vec4 vCol; varying vec4 vP; varying vec2 vW;
float h(vec2 p, float s){ return fract(sin(dot(p, vec2(127.1, 311.7)) + s) * 43758.5453); }
float n(vec2 p, float s){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i,s),h(i+vec2(1,0),s),f.x), mix(h(i+vec2(0,1),s),h(i+vec2(1,1),s),f.x), f.y); }
void main(){
  float prog = vP.x, ring = vP.y, seed = vP.z, useMap = vP.w;
  vec2 p = vUv - 0.5; float r = length(p) * 2.0; float ang = atan(p.y, p.x);
  float nz = n(vec2(ang * 3.0, r * 4.0), seed) * 0.5 + n(p * 14.0, seed) * 0.5;
  float m; vec3 c = vCol.rgb;
  if (ring > 0.5) { float w = 0.10 + 0.18 * (1.0 - prog); m = smoothstep(w, 0.0, abs(r - prog * 0.92)) * (1.0 - prog) * (0.7 + 0.6 * nz); }
  else { float edge = prog * (0.85 + nz * 0.3); m = 1.0 - smoothstep(edge * 0.35, edge, r);
    if (useMap > 0.5) { vec4 t = texture2D(map, vW * 0.35); c *= 0.7 + 0.6 * t.r; m *= 0.6 + 0.4 * t.r; }
    m *= smoothstep(1.0, 0.85, r); }
  gl_FragColor = vec4(c, m * vCol.a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
class DecalBatch {
  geo = new THREE.InstancedBufferGeometry(); mesh: THREE.Mesh; cap = 512; n = 0;
  pos = new Float32Array(512 * 3); size = new Float32Array(512); colA = new Float32Array(512 * 4); pr = new Float32Array(512 * 4);
  constructor(add: boolean, order: number) {
    const base = new THREE.PlaneGeometry(1, 1); this.geo.index = base.index; this.geo.setAttribute('position', base.getAttribute('position')); this.geo.setAttribute('uv', base.getAttribute('uv'));
    const at = (k: string, a: Float32Array, n: number) => { const x = new THREE.InstancedBufferAttribute(a, n); x.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(k, x); };
    at('iPos', this.pos, 3); at('iSize', this.size, 1); at('iCol', this.colA, 4); at('iP', this.pr, 4);
    const mat = new THREE.ShaderMaterial({ uniforms: { map: { value: assets.fx.iceCol } }, vertexShader: DECAL_VS, fragmentShader: DECAL_FS, transparent: true, depthWrite: false,
      blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = order; scene.add(this.mesh);
  }
  push(x: number, z: number, y: number, s: number, r: number, g: number, b: number, a: number, prog: number, ring: number, seed: number, map: number) {
    if (this.n >= this.cap) return; const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.size[i] = s;
    this.colA[i * 4] = r; this.colA[i * 4 + 1] = g; this.colA[i * 4 + 2] = b; this.colA[i * 4 + 3] = a;
    this.pr[i * 4] = prog; this.pr[i * 4 + 1] = ring; this.pr[i * 4 + 2] = seed; this.pr[i * 4 + 3] = map;
  }
  flush() { this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; for (const k of ['iPos', 'iSize', 'iCol', 'iP']) (this.geo.getAttribute(k) as THREE.BufferAttribute).needsUpdate = true; this.n = 0; }
}
let decN: DecalBatch, decA: DecalBatch;
interface D { x: number; z: number; size: number; r: number; g: number; b: number; amax: number; t: number; life: number; grow: number; hold: number; ring: boolean; seed: number; map: boolean; add: boolean; follow?: { position: THREE.Vector3 } | null; sizeFn?: (t: number) => number }
const decals: D[] = [];
export function decal(pos: THREE.Vector3, size: number, o: any = {}) {
  col.set(o.color ?? 0xffffff);
  const d: D = { x: pos.x, z: pos.z, size, r: col.r, g: col.g, b: col.b, amax: o.alpha ?? 0.85, t: 0, life: o.life ?? 2, grow: o.grow ?? 0.15, hold: o.hold ?? 0.6, ring: !!o.ring, seed: R(0, 100), map: !!o.map, add: !!o.add, follow: o.follow ?? null };
  decals.push(d); if (decals.length > 400) decals.shift(); return d;
}
function updDecals(dt: number) {
  for (let i = decals.length - 1; i >= 0; i--) {
    const d = decals[i]; d.t += dt; const B = d.add ? decA : decN; if (d.follow) { d.x = d.follow.position.x; d.z = d.follow.position.z; }
    const y = 0.015 + (i % 40) * 0.0004;
    if (d.ring) { const k = d.t / d.life; if (k >= 1) { decals.splice(i, 1); continue; } B.push(d.x, d.z, y, d.size, d.r, d.g, d.b, d.amax, 1 - Math.pow(1 - k, 2.2), 1, d.seed, 0); continue; }
    if (d.t >= d.life) { decals.splice(i, 1); continue; }
    const fk = Math.max(0, (d.t - d.hold) / Math.max(1e-3, d.life - d.hold));
    B.push(d.x, d.z, y, d.size, d.r, d.g, d.b, d.amax * (1 - fk), Math.min(1, d.t / d.grow), 0, d.seed, d.map ? 1 : 0);
  }
  decN.flush(); decA.flush();
}

// ------------------------------------------------------------------ rigid debris (instanced)
interface Deb { x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; rz: number; wx: number; wy: number; wz: number; sx: number; sy: number; sz: number; t: number; life: number; g: number; bounce: number; stretch: number; onEnd?: (p: THREE.Vector3) => void; c?: THREE.Color }
class DebrisPool {
  mesh: THREE.InstancedMesh; list: Deb[] = [];
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, colored: boolean) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap); this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    if (colored) this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    scene.add(this.mesh);
  }
}
const pools = new Map<string, DebrisPool>();
export function debrisPool(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, cap = 300, colored = false) { if (!pools.has(name)) pools.set(name, new DebrisPool(geo, mat, cap, colored)); return pools.get(name)!; }
export function debris(pool: string, pos: THREE.Vector3, vel: THREE.Vector3, scale: THREE.Vector3 | number, life: number, o: any = {}) {
  const P = pools.get(pool); if (!P) return; if (P.list.length >= P.mesh.instanceMatrix.count) P.list.shift();
  const s = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : scale;
  const w = o.spin ?? 12;
  P.list.push({ x: pos.x, y: pos.y, z: pos.z, vx: vel.x, vy: vel.y, vz: vel.z, rx: R(0, 6.28), ry: R(0, 6.28), rz: R(0, 6.28), wx: R(-w, w), wy: R(-w, w), wz: R(-w, w), sx: s.x, sy: s.y, sz: s.z, t: 0, life, g: o.g ?? 14, bounce: o.bounce ?? 0.3, stretch: o.stretch ?? 0, onEnd: o.onEnd, c: o.color != null ? new THREE.Color(o.color) : undefined });
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _d = new THREE.Vector3();
function updDebris(dt: number) {
  for (const P of pools.values()) {
    let n = 0; const L = P.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const d = L[i]; d.t += dt; d.vy -= d.g * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (d.y < 0.03) { d.y = 0.03; d.vy = -d.vy * d.bounce; d.vx *= 0.6; d.vz *= 0.6; d.wx *= 0.6; d.wy *= 0.6; d.wz *= 0.6; if (d.onEnd) { d.onEnd(_p.set(d.x, 0, d.z)); d.onEnd = undefined; d.t = d.life; } }
      if (d.t >= d.life) { L.splice(i, 1); continue; }
    }
    for (const d of L) {
      d.rx += d.wx * dt; d.ry += d.wy * dt; d.rz += d.wz * dt;
      const k = (d.t - d.life * 0.7) / (d.life * 0.3); const sk = k > 0 ? Math.max(0.001, 1 - k) : 1;
      if (d.stretch) { const sp = Math.hypot(d.vx, d.vy, d.vz); _d.set(d.vx, d.vy, d.vz).normalize(); _q.setFromUnitVectors(_v.set(0, 0, 1), _d); _s.set(d.sx * sk, d.sy * sk, d.sz * sk * (1 + sp * d.stretch)); }
      else { _q.setFromEuler(_e.set(d.rx, d.ry, d.rz)); _s.set(d.sx * sk, d.sy * sk, d.sz * sk); }
      _m.compose(_p.set(d.x, d.y, d.z), _q, _s); P.mesh.setMatrixAt(n, _m); if (d.c && P.mesh.instanceColor) P.mesh.setColorAt(n, d.c); n++;
    }
    P.mesh.count = n; P.mesh.instanceMatrix.needsUpdate = true; if (P.mesh.instanceColor) P.mesh.instanceColor.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ light flashes (fixed pool: no shader recompiles)
const lights: { l: THREE.PointLight; t: number; life: number; inten: number; follow?: { position: THREE.Vector3 } | null }[] = [];
export function initLights(n = 6) { for (let i = 0; i < n; i++) { const l = new THREE.PointLight(0xffffff, 0, 8, 1.6); scene.add(l); lights.push({ l, t: 1, life: 1, inten: 0 }); } }
export function flash(pos: THREE.Vector3, color: THREE.ColorRepresentation, inten: number, life: number, dist = 8, follow?: { position: THREE.Vector3 }) {
  let best = lights[0]; for (const L of lights) { const rem = L.life - L.t; if (rem <= 0) { best = L; break; } if (rem * L.inten < (best.life - best.t) * best.inten) best = L; }
  best.l.position.copy(pos); best.l.color.set(color as any); best.l.distance = dist; best.t = 0; best.life = life; best.inten = inten; best.follow = follow ?? null;
}
function updLights(dt: number) { for (const L of lights) { L.t += dt; const k = L.t / L.life; L.l.intensity = k >= 1 ? 0 : L.inten * (1 - k) * (1 - k); if (L.follow && k < 1) L.l.position.set(L.follow.position.x, L.l.position.y, L.follow.position.z); } }

// ------------------------------------------------------------------ screen juice
export const juice = { shake: 0, hitstop: 0, dim: 0, hurt: 0, white: 0, slowmo: 1, sat: 1 };
export function shake(v: number) { if (settings.shake) juice.shake = Math.max(juice.shake, v); }
export function hitstop(v: number) { juice.hitstop = Math.max(juice.hitstop, v); }

// ------------------------------------------------------------------ frame update
export function updateFx(dt: number) {
  updateBalls(dt);
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    if (p.delay > 0) { p.delay -= dt; continue; }
    p.t += dt; if (p.t >= p.life) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
    if (p.g) p.vy -= p.g * dt; if (p.drag) { const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; p.vz *= k; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.spin * dt;
    if (p.follow) { p.x = p.follow.position.x + p.fo!.x; p.z = p.follow.position.z + p.fo!.z; }
  }
  for (const p of parts) {
    if (p.delay > 0) continue;
    const k = p.t / p.life;
    let a: number;
    if (p.fps) { a = p.a0 * Math.min(1, (1 - k) / p.fade, p.fadeIn ? p.t / p.fadeIn : 1); }
    else if (p.curve) { a = p.a0 * (k < 0.12 ? k / 0.12 : Math.pow(1 - (k - 0.12) / 0.88, p.curve)); }
    else { a = p.a0 * (k < p.fadeIn ? k / p.fadeIn : 1 - (k - p.fadeIn) / (1 - p.fadeIn)); }
    const ge = p.curve ? 1 - Math.pow(1 - k, 2) : k;
    const s = p.size * Math.max(0.01, 1 + p.grow * ge);
    const frame = p.fps ? (p.loop ? p.f0 + ((p.t * p.fps) % (p.nf - p.f0)) : Math.min(p.nf - 1, p.f0 + p.t * p.fps)) : p.f0; const fr = p.step ? p.f0 + Math.floor((frame - p.f0) / p.step) * p.step : frame;
    let b = p.b;
    if (p.bAlt) { p.ft! -= dt; if (p.ft! <= 0) { p.ft = p.flick!; p.f0 = Math.floor(Math.random() * p.bAlt.length); p.rot = Math.random() < 0.5 ? 0 : 1; } b = p.bAlt[p.f0 | 0] ?? p.b; a *= 0.75 + 0.25 * Math.random(); }
    if (p.axis) { const mir = p.bAlt && p.rot > 0.5 ? -1 : 1; b.push(p.x, p.y, p.z, s * mir, s * p.sy, 0, p.r, p.gg, p.bb, a, 0, p.axis.x, p.axis.y, p.axis.z); }
    else if (p.velAxis) { const sp = Math.hypot(p.vx, p.vy, p.vz) || 1; b.push(p.x, p.y, p.z, s, s * p.sy, 0, p.r, p.gg, p.bb, a, fr, p.vx / sp, p.vy / sp, p.vz / sp); }
    else b.push(p.x, p.y, p.z, s, s * p.sy, p.rot, p.r, p.gg, p.bb, a, fr);
  }
  updNums(dt);
  for (const b of batches.values()) b.flush();
  updDecals(dt); updDebris(dt); updLights(dt);
  juice.dim = Math.max(0, juice.dim - dt); juice.hurt = Math.max(0, juice.hurt - dt * 2.2); juice.white = Math.max(0, juice.white - dt * 1.5);
  hazePass.uniforms.dim.value = Math.min(1, juice.dim / 0.08) * 0.6; hazePass.uniforms.hurt.value = juice.hurt; hazePass.uniforms.white.value = juice.white; hazePass.uniforms.sat.value = juice.sat;
}
// ------------------------------------------------------------------ solid energy balls (missiles and enemy bullets)
/** A real sphere, toon shaded, with a spinning swirl from the particle atlas. `foe`: white-hot core, crimson body, dark outline, so enemy shots never look like the hero's. */
export interface Ball { x: number; y: number; z: number; r: number; t: number; life: number; vx: number; vy: number; vz: number }
interface BallI extends Ball { cr: number; cg: number; cb: number; foe: boolean; ax: number }
const balls: BallI[] = []; let ballMesh: THREE.InstancedMesh[] = []; const _bm = new THREE.Matrix4(), _bq = new THREE.Quaternion(), _ba = new THREE.Vector3(), _bp = new THREE.Vector3(), _bs = new THREE.Vector3();
function initBalls() {
  const sw = assets.cells.twirl_01 ?? 4, geo = new THREE.IcosahedronGeometry(1, 4);
  ballMesh = [false, true].map((foe) => {
    const m = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
      uniforms: { map: { value: assets.fx.particles }, cell: { value: new THREE.Vector2(sw % 8, 7 - Math.floor(sw / 8)) } }, defines: foe ? { FOE: 1 } : {},
      vertexShader: `varying vec3 vN, vV, vP, vC; void main(){ mat4 w = modelMatrix * instanceMatrix; vec4 p = w * vec4(position, 1.0); vN = normalize(mat3(w) * normal); vV = cameraPosition - p.xyz; vP = position; vC = instanceColor; gl_Position = projectionMatrix * viewMatrix * p; }`,
      fragmentShader: `varying vec3 vN, vV, vP, vC; uniform sampler2D map; uniform vec2 cell;
        void main(){ vec3 n = normalize(vN); float f = 1.0 - max(0.0, dot(n, normalize(vV))), l = dot(n, normalize(vec3(-0.45, 0.8, 0.4)));
          vec4 s = texture2D(map, (cell + 0.5 + vP.xy * 0.44) / 8.0); float sw = smoothstep(0.25, 0.7, s.a * max(s.r, max(s.g, s.b)));
          #ifdef FOE
          vec3 c = mix(vec3(1.0, 0.97, 0.8), vC, smoothstep(0.07, 0.13, f)); c = mix(c, vC * 0.6, smoothstep(0.02, -0.08, l) * step(0.13, f)); c = mix(c, vec3(1.0, 0.75, 0.7), sw * 0.5 * step(0.13, f)); c = mix(c, vec3(0.2, 0.0, 0.05), smoothstep(0.58, 0.63, f));
          #else
          vec3 c = mix(vC * 0.6, vC, smoothstep(-0.2, -0.1, l)); c = mix(c, mix(vC, vec3(1.0), 0.32), smoothstep(0.4, 0.5, l)); c = mix(c, vec3(1.0), sw * 0.6);
          c = mix(c, vec3(1.0), smoothstep(0.88, 0.93, l)); c = mix(c, vC * 0.34, smoothstep(0.62, 0.68, f));
          #endif
          gl_FragColor = vec4(c, 1.0); }`,
    }), 128);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(128 * 3), 3); m.count = 0; m.frustumCulled = false; m.castShadow = true; m.renderOrder = 7; scene.add(m); return m;
  });
}
/** Starts a ball; move it by writing x, y, z, end it with stopFx. */
export function ball(pos: THREE.Vector3, r: number, color: THREE.ColorRepresentation, foe = false): Ball {
  col.set(color as any); const b: BallI = { x: pos.x, y: pos.y, z: pos.z, r, t: 0, life: 99, vx: 0, vy: 0, vz: 0, cr: col.r, cg: col.g, cb: col.b, foe, ax: R(0, 6.283) }; balls.push(b); return b;
}
function updateBalls(dt: number) {
  const n = [0, 0];
  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i]; b.t += dt; if (b.t >= b.life) { balls[i] = balls[balls.length - 1]; balls.pop(); continue; }
    const k = +b.foe, m = ballMesh[k]; if (n[k] >= 128) continue;
    const s = b.r * Math.min(1, 0.4 + b.t * 7) * (1 + 0.06 * Math.sin(b.t * 22)); _bq.setFromAxisAngle(_ba.set(Math.cos(b.ax), 0.5, Math.sin(b.ax)).normalize(), b.t * 9);
    m.setMatrixAt(n[k], _bm.compose(_bp.set(b.x, b.y, b.z), _bq, _bs.setScalar(s))); m.instanceColor!.setXYZ(n[k]++, b.cr, b.cg, b.cb);
  }
  ballMesh.forEach((m, k) => { m.count = n[k]; if (n[k]) { m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; } });
}
export function clearFx() {
  parts.length = 0; balls.length = 0; decals.length = 0; nums.length = 0; for (const P of pools.values()) P.list.length = 0; for (const L of lights) L.t = L.life;
  juice.shake = juice.hitstop = juice.dim = juice.hurt = juice.white = 0; juice.sat = 1;
}
export function fxCount() { return parts.length; }
export function initFx() {
  initBalls(); decN = new DecalBatch(false, 1); decA = new DecalBatch(true, 2); initLights(6);
  // pre-create common batches so their shaders compile during loading, not mid-fight
  for (const k of Object.keys(FLIPBOOKS)) { batch(k, false); batch('soft_' + k, true); } for (const k of LINE_FX) batch('line_' + k, false);
  batch('particles', true); batch('particles', false); batch('particles', true, true); batch('particles', false, true);
  for (const k of ['spark_05', 'spark_06', 'spark_07']) batch(k, true, false, { mask: false });
  batch('digits', false, false, { mask: false });
}
export { _v as tmpV };
/** Hit / slash flipbook with the usual timing (vinish.dev sheets). */
export function fbPop(key: string, pos: THREE.Vector3, size: number, color: THREE.ColorRepresentation, o: any = {}) {
  return fb(key, pos, size * 1.15, { fps: 60, frames: 44, ...o, color });
}
/** Draw each of these once, very small: creates the sprite batches, compiles their shaders and uploads the sheets. */
export function warmFx(names: string[], at: THREE.Vector3) {
  for (const n of names) { fbPop(n, at, 0.02, 0xff8040); fbPop(n, at, 0.02, 0xff8040, { ground: true }); if (LINE_FX.includes(n)) withOutline(() => fb(n, at, 0.02)); }
  for (const foe of [false, true]) ball(at, 0.01, 0xffffff, foe).life = 0.1;
  glint('f_sparkle', at, 0.02, 0xffffff); glint('f_sparkle', at, 0.02, 0xffffff, 0.3, { normal: true }); flat(at, 'circle_05', 0.02, 0xffffff, 0.3); decal(at, 0.02, { add: true, ring: true }); decal(at, 0.02); dmgNum(at, 1); flash(at, 0xffffff, 0.01, 0.1);
}

import * as THREE from 'three';
import { scene, renderer } from '../core/render';
import { assets, loadMon, type MonClip, unload, dropMon } from '../core/assets';
import { ENEMIES, type EnemyDef } from './data';
import { collideObstacles } from '../world/world';

/**
 * Horde simulation. Struct-of-arrays sim + one InstancedMesh per monster type. Every monster has its own animation state
 * (idle, walk, attacks, flinch, death); the pose is blended on the CPU at any time step, cross-faded between clips, and
 * all bones of all monsters go to the GPU in one small texture. A uniform grid answers radius queries and separation.
 */
export const CAP = 900;
const CELL = 2.0;
/** Bone rows of every visible monster, 3 texels per bone. */
const PW = 1024, PH = 40, pose = new Float32Array(PW * PH * 4);
const poseTex = new THREE.DataTexture(pose, PW, PH, THREE.RGBAFormat, THREE.FloatType); poseTex.minFilter = poseTex.magFilter = THREE.NearestFilter; poseTex.needsUpdate = true;
/** Send only the rows in use (three's own update ranges cover a single row at most). */
function uploadPose(rows: number) {
  const gl = renderer.getContext() as WebGL2RenderingContext, props = renderer.properties as any;
  if (!props.get(poseTex).__webglTexture) renderer.initTexture(poseTex);
  renderer.state.bindTexture(gl.TEXTURE_2D, props.get(poseTex).__webglTexture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, PW, rows, gl.RGBA, gl.FLOAT, pose);
}
const MAXB = 48;

interface TypeR { def: EnemyDef; name: string; mesh: THREE.InstancedMesh; fx: THREE.InstancedBufferAttribute; at: THREE.InstancedBufferAttribute; mats: Float32Array; nb: number; clips: Record<string, MonClip>; swings: string[]; aspect: number; idx: number }

/** The monsters come from many artists and most are painted dark: lift each to the same soft, pale key.
 *  Returns [gamma, share of white, green turned to light blue] for the shader, from the mean brightness of the painted colours the mesh really uses. */
const PALE: Record<string, [number, number, number]> = { Slime: [0.72, 0.18, 1] };
function paleOf(name: string, geo: THREE.BufferGeometry, map: THREE.Texture) {
  const [key, white, blue] = PALE[name] ?? [0.64, 0.12, 0], N = 128, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(map.image as CanvasImageSource, 0, 0, N, N);
  const d = g.getImageData(0, 0, N, N).data, uv = geo.attributes.uv; let s = 0; const px = (v: number) => Math.min(N - 1, Math.floor((v - Math.floor(v)) * N));
  for (let i = 0; i < uv.count; i++) { const y = px(uv.getY(i)), o = ((map.flipY ? N - 1 - y : y) * N + px(uv.getX(i))) * 4; s += d[o] * 0.3 + d[o + 1] * 0.59 + d[o + 2] * 0.11; }
  const mean = Math.min(0.95, Math.max(0.03, s / uv.count / 255)); return new THREE.Vector3(Math.min(1, Math.max(0.38, Math.log(key) / Math.log(mean))), white, blue);
}
export class Enemies {
  n = 0; // high-water mark
  alive = new Uint8Array(CAP); type = new Uint8Array(CAP);
  x = new Float32Array(CAP); z = new Float32Array(CAP); y = new Float32Array(CAP);
  kx = new Float32Array(CAP); kz = new Float32Array(CAP);
  hp = new Float64Array(CAP); maxHp = new Float64Array(CAP); spd = new Float32Array(CAP); dmg = new Float64Array(CAP);
  rad = new Float32Array(CAP); scale = new Float32Array(CAP); phase = new Float32Array(CAP);
  flash = new Float32Array(CAP); frost = new Float32Array(CAP); squash = new Float32Array(CAP); dying = new Float32Array(CAP);
  slow = new Float32Array(CAP); yaw = new Float32Array(CAP); elite = new Uint8Array(CAP); boss = new Uint8Array(CAP);
  burn = new Float32Array(CAP); stun = new Float32Array(CAP); /** seconds left: takes double damage; shares what it takes with the others so marked */ weak = new Float32Array(CAP); link = new Float32Array(CAP); xpv = new Float32Array(CAP);
  /** aggro: idle enemies mill about until the hero comes within aggroR (or hits them) */
  agg = new Uint8Array(CAP); aggroR = 1e9;
  /** attack: progress 0..1 (0 = not attacking), time to the next one, and which clip */
  atk = new Float32Array(CAP); atkCd = new Float32Array(CAP); act: string[] = new Array(CAP).fill('attack');
  /** flinch and death progress, walking speed as seen, body tilt, tint of powered-up bosses */
  hurt = new Float32Array(CAP); gait = new Float32Array(CAP); tier = new Uint8Array(CAP);
  private px_ = new Float32Array(CAP); private pz_ = new Float32Array(CAP);
  /** pose memory: the last written pose and the one being faded out */
  private last = new Float32Array(CAP * MAXB * 12); private from = new Float32Array(CAP * MAXB * 12); private fade = new Float32Array(CAP); private clip: string[] = new Array(CAP).fill('');
  free: number[] = []; count = 0;
  types: TypeR[] = []; byName: Record<string, TypeR> = {};
  hitCd = new Map<string, Float32Array>();
  // grid
  private head = new Int32Array(4096).fill(-1); private next = new Int32Array(CAP).fill(-1); private gx0 = 0; private gz0 = 0; private gw = 64;
  onDeath: (i: number) => void = () => {};
  /** A small enemy raises its weapon (`t` seconds until the blow) / the blow lands. */
  onWind: (i: number, t: number) => void = () => {}; onSwing: (i: number) => void = () => {};
  /** a small one busy with a technique of its own (mobs.ts) */ busy = new Uint8Array(CAP); ctrlMob: ((i: number, dt: number) => boolean) | null = null;
  ctrl: ((i: number, dt: number) => boolean) | null = null; // boss override: return true if handled movement

  /** Load these monsters if needed and make them spawnable. */
  ensure(names: string[], prio = 1, each: () => void = () => {}) { return Promise.all(names.filter((n) => ENEMIES[n]).map(async (n) => { await loadMon(n, prio); this.build1(n); each(); })); }
  /** Forget all monsters but these. Only between two fights: nothing on the field may be one of them. */
  rest(keep: string[]) { for (const t of this.types) if (this.byName[t.name] === t && !keep.includes(t.name)) { t.mesh.count = 0; t.mesh.visible = false; scene.remove(t.mesh); unload(t.mesh); delete this.byName[t.name]; dropMon(t.name); } }
  private build1(name: string) {
    const def = ENEMIES[name], m = assets.mon[name]; if (!m || this.byName[name]) return;
    const cap = def.boss ? 3 : 130;
    const mat = new THREE.MeshLambertMaterial({ map: m.map, emissive: 0xffffff, emissiveIntensity: 0.3 }), pale = { value: paleOf(name, m.geo, m.map) };
    const fx = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); fx.setUsage(THREE.DynamicDrawUsage);
    const at = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1); at.setUsage(THREE.DynamicDrawUsage);
    const uni = { tPose: { value: poseTex }, uTime: this.time };
    const HEAD = `attribute float aAt; attribute vec4 aBi; attribute vec4 aBw;\nuniform highp sampler2D tPose;
      vec4 px(int i) { return texelFetch(tPose, ivec2(i & ${PW - 1}, i / ${PW}), 0); }
      void bone(out vec4 r0, out vec4 r1, out vec4 r2) { r0 = r1 = r2 = vec4(0.0); int o = int(aAt + 0.5); for (int k = 0; k < 4; k++) { float w = aBw[k]; if (w <= 0.0) continue; int i = o + int(aBi[k] + 0.5) * 3; r0 += px(i) * w; r1 += px(i + 1) * w; r2 += px(i + 2) * w; } }\n`;
    const MOVE = 'vec4 r0, r1, r2; bone(r0, r1, r2); vec4 rp = vec4(position, 1.0);';
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, uni); sh.vertexShader = HEAD + sh.vertexShader.replace('#include <begin_vertex>', MOVE + ' vec3 transformed = vec3(dot(r0, rp), dot(r1, rp), dot(r2, rp));'); };
    depth.customProgramCacheKey = () => 'enemydepth';
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uni, { uPale: pale });
      sh.vertexShader = HEAD + 'attribute vec4 aFx;\nvarying vec4 vFx; varying vec3 vVN; varying vec3 vVP;\n' + sh.vertexShader
        .replace('#include <beginnormal_vertex>', MOVE + ' vec3 objectNormal = normalize(vec3(dot(r0.xyz, normal), dot(r1.xyz, normal), dot(r2.xyz, normal)));')
        .replace('#include <begin_vertex>', 'vec3 transformed = vec3(dot(r0, rp), dot(r1, rp), dot(r2, rp));\nvFx = aFx;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvVN = transformedNormal; vVP = -mvPosition.xyz;');
      sh.fragmentShader = 'varying vec4 vFx; varying vec3 vVN; varying vec3 vVP; uniform float uTime; uniform vec3 uPale;\n' + sh.fragmentShader
        .replace('#include <map_fragment>', '#include <map_fragment>\n{ vec3 c = pow(diffuseColor.rgb, vec3(1.0 / 2.2)); c = mix(c, vec3(c.r * 0.6, mix(c.b, c.g, 0.72), max(c.g, c.b) * 1.12), uPale.z); float l = max(dot(c, vec3(0.3, 0.59, 0.11)), 0.02), m = pow(l, uPale.x); diffuseColor.rgb = pow(clamp(mix(vec3(m) + (c - l) * min(m / l, 2.8), vec3(1.0), uPale.y), 0.0, 1.0), vec3(2.2)); }')
        .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance = emissive * diffuseColor.rgb;
        if (vFx.y > 0.02) { totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(0.25, 0.6, 1.0) * (0.2 + vFx.y * 0.35), min(0.7, vFx.y * 1.2)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45, 0.78, 1.0), vFx.y * 0.5); }
        if (vFx.z > 0.02) { totalEmissiveRadiance += vec3(1.0, 0.45, 0.85) * vFx.z * (0.35 + 0.25 * sin(vFx.z * 40.0)); }
        if (vFx.w > 0.5) { // powered-up bosses: a burning rim, hotter and stranger with every rank
          float rim = pow(1.0 - clamp(dot(normalize(vVN), normalize(vVP)), 0.0, 1.0), 2.2), tk = floor(vFx.w + 0.5);
          vec3 rc = tk < 1.5 ? vec3(1.0, 0.42, 0.10) : tk < 2.5 ? vec3(1.0, 0.10, 0.16) : tk < 3.5 ? vec3(0.62, 0.20, 1.0) : vec3(1.0, 0.74, 0.22);
          float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          if (tk > 1.5) { diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lum) * mix(vec3(1.0), rc, 0.45), 0.18 + 0.11 * tk); totalEmissiveRadiance *= 1.0 - 0.13 * tk; }
          totalEmissiveRadiance += rc * rim * (0.5 + 0.28 * tk) * (0.85 + 0.25 * sin(uTime * 5.0 + vVP.y * 3.0));
        }
        if (vFx.x > 0.02) { totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(1.0) * (0.35 + vFx.x * 0.45), min(0.6, vFx.x * 1.6)); }`);
    };
    mat.customProgramCacheKey = () => 'enemyfx';
    const geo = m.geo.clone(); geo.setAttribute('aFx', fx); geo.setAttribute('aAt', at);
    const mesh = new THREE.InstancedMesh(geo, mat, cap); mesh.castShadow = true; mesh.customDepthMaterial = depth; mesh.receiveShadow = false; mesh.frustumCulled = false;
    mesh.count = 0; mesh.visible = false; scene.add(mesh);
    const t: TypeR = { def, name, mesh, fx, at, mats: m.mats, nb: m.nb, clips: m.clips, swings: ['attack', 'atk2'].filter((c) => m.clips[c] && m.clips[c].dur < 2.5), aspect: Math.min((m.aspect[0] + m.aspect[1]) / 2, def.boss && name !== 'SpiderQueen' ? 0.75 : 9), // long weapons are not part of the body
      idx: 0 };
    const was = this.types.findIndex((o) => o.name === name); t.idx = was < 0 ? this.types.length : was; this.types[t.idx] = t; this.byName[name] = t; // back again: in its old place
  }
  time = { value: 0 };
  /** The first of these clips the monster has. */
  has(i: number, ...names: string[]) { const c = this.types[this.type[i]].clips; return names.find((n) => c[n]) ?? 'attack'; }
  clipOf(i: number, n: string): MonClip | undefined { return this.types[this.type[i]].clips[n]; }
  reset() {
    this.alive.fill(0); this.n = 0; this.count = 0; this.free.length = 0; for (const a of this.hitCd.values()) a.fill(0);
    for (const t of this.types) t.mesh.count = 0;
    this.head.fill(-1); this.next.fill(-1);
  }
  spawn(name: string, x: number, z: number, hpMul = 1, o: { elite?: boolean; boss?: boolean; scale?: number; tier?: number } = {}) {
    const t = this.byName[name]; if (!t) return -1;
    let i: number;
    if (this.free.length) i = this.free.pop()!; else { if (this.n >= CAP) return -1; i = this.n++; }
    const d = t.def; const sc = (o.scale ?? 1) * (o.elite ? 1.55 : 1);
    this.alive[i] = 1; this.type[i] = t.idx; this.x[i] = x; this.z[i] = z; this.y[i] = 0; this.kx[i] = this.kz[i] = 0;
    this.maxHp[i] = this.hp[i] = d.hp * hpMul * (o.elite ? 6 : 1); this.spd[i] = d.spd * (0.9 + Math.random() * 0.2) * (o.elite ? 0.85 : 1); this.dmg[i] = d.dmg * (o.elite ? 1.5 : 1);
    this.scale[i] = d.h * sc; this.rad[i] = d.h * sc * t.aspect * 0.42; this.phase[i] = Math.random() * 10;
    this.flash[i] = 0; this.frost[i] = 0; this.squash[i] = 0; this.dying[i] = 0; this.slow[i] = 0; this.elite[i] = o.elite ? 1 : 0; this.boss[i] = d.boss ? 1 : 0;
    this.busy[i] = 0; this.atk[i] = 0; this.atkCd[i] = Math.random() * 0.5; this.burn[i] = 0; this.stun[i] = 0; this.weak[i] = 0; this.link[i] = 0; this.agg[i] = 0; this.hurt[i] = 0; this.gait[i] = 0; this.tier[i] = o.tier ?? 0; this.px_[i] = x; this.pz_[i] = z; this.clip[i] = ''; this.fade[i] = 0; this.act[i] = 'attack'; this.xpv[i] = d.xp * (o.elite ? 8 : 1); this.yaw[i] = 0;
    for (const a of this.hitCd.values()) a[i] = 0;
    this.count++;
    return i;
  }
  def(i: number) { return this.types[this.type[i]].def; }
  /** Per-(weapon, enemy) hit cooldown gate. */
  gate(key: string, i: number, cd: number, now: number) {
    let a = this.hitCd.get(key); if (!a) { a = new Float32Array(CAP); this.hitCd.set(key, a); }
    if (a[i] > now) return false; a[i] = now + cd; return true;
  }
  /** Apply damage. Returns true if this hit killed. */
  damage(i: number, dmg: number, kx: number, kz: number, kb: number) {
    if (!this.alive[i] || this.dying[i] > 0) return false;
    this.hp[i] -= dmg; this.agg[i] = 1; this.flash[i] = this.boss[i] ? 0.22 : 1; this.squash[i] = this.boss[i] ? 0.15 : 0.7;
    if (this.hurt[i] <= 0 && this.atk[i] <= 0 && (!this.boss[i] || Math.random() < 0.06)) this.hurt[i] = 0.001;
    const res = this.boss[i] ? 0.08 : this.elite[i] ? 0.35 : 1; const L = Math.hypot(kx, kz) || 1;
    this.kx[i] += (kx / L) * kb * res; this.kz[i] += (kz / L) * kb * res;
    if (this.hp[i] <= 0) { this.dying[i] = 0.0001; this.onDeath(i); return true; }
    return false;
  }
  kill(i: number) { this.alive[i] = 0; this.free.push(i); this.count--; }

  // ---------------- spatial grid
  private build(cx: number, cz: number) {
    this.head.fill(-1); this.gx0 = Math.floor(cx / CELL) - 32; this.gz0 = Math.floor(cz / CELL) - 32;
    for (let i = 0; i < this.n; i++) {
      if (!this.alive[i] || this.dying[i] > 0) continue;
      const gx = Math.floor(this.x[i] / CELL) - this.gx0, gz = Math.floor(this.z[i] / CELL) - this.gz0;
      if (gx < 0 || gz < 0 || gx >= this.gw || gz >= this.gw) { this.next[i] = -2; continue; }
      const c = gz * this.gw + gx; this.next[i] = this.head[c]; this.head[c] = i;
    }
  }
  /** Iterate live enemies whose body overlaps the circle (x,z,r). Return true from cb to stop. */
  query(x: number, z: number, r: number, cb: (i: number) => boolean | void) {
    const R = r + 2.2; const x0 = Math.floor((x - R) / CELL) - this.gx0, x1 = Math.floor((x + R) / CELL) - this.gx0, z0 = Math.floor((z - R) / CELL) - this.gz0, z1 = Math.floor((z + R) / CELL) - this.gz0;
    for (let gz = Math.max(0, z0); gz <= Math.min(this.gw - 1, z1); gz++) for (let gx = Math.max(0, x0); gx <= Math.min(this.gw - 1, x1); gx++) {
      for (let i = this.head[gz * this.gw + gx]; i >= 0; i = this.next[i]) {
        const dx = this.x[i] - x, dz = this.z[i] - z, rr = r + this.rad[i];
        if (dx * dx + dz * dz <= rr * rr && cb(i)) return;
      }
    }
    // far-out bosses (outside grid) are rare: brute check
    for (let i = 0; i < this.n; i++) if (this.alive[i] && this.next[i] === -2 && this.dying[i] === 0) { const dx = this.x[i] - x, dz = this.z[i] - z, rr = r + this.rad[i]; if (dx * dx + dz * dz <= rr * rr && cb(i)) return; }
  }
  nearest(x: number, z: number, maxR = 30, skip?: Set<number>) {
    let best = -1, bd = maxR * maxR;
    for (let i = 0; i < this.n; i++) {
      if (!this.alive[i] || this.dying[i] > 0 || (skip && skip.has(i))) continue;
      const dx = this.x[i] - x, dz = this.z[i] - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  /** Pick a random live enemy within r (weighted to the near ones). */
  randomNear(x: number, z: number, r: number) {
    const c: number[] = []; this.query(x, z, r, (i) => { c.push(i); }); return c.length ? c[(Math.random() * c.length) | 0] : -1;
  }

  // ---------------- simulation + render
  update(dt: number, px: number, pz: number, now: number) {
    this.build(px, pz);
    for (let i = 0; i < this.n; i++) {
      if (!this.alive[i]) continue;
      if (this.dying[i] > 0) { // thrown back by the last blow, falls over, then sinks away
        this.dying[i] += dt; this.x[i] += this.kx[i] * dt; this.z[i] += this.kz[i] * dt; const kd = Math.exp(-dt * 5); this.kx[i] *= kd; this.kz[i] *= kd; this.flash[i] = Math.max(0, this.flash[i] - dt * 7);
        if (this.dying[i] > this.deathDur(i) + 0.45) this.kill(i); continue;
      }
      if (this.hurt[i] > 0) { this.hurt[i] += dt; if (this.hurt[i] > 0.38) this.hurt[i] = 0; }
      this.flash[i] = Math.max(0, this.flash[i] - dt * 6); this.squash[i] = Math.max(0, this.squash[i] - dt * 4);
      this.frost[i] = Math.max(0, this.frost[i] - dt * 0.5); this.slow[i] = Math.max(0, this.slow[i] - dt); this.stun[i] = Math.max(0, this.stun[i] - dt); this.weak[i] = Math.max(0, this.weak[i] - dt); this.link[i] = Math.max(0, this.link[i] - dt); this.burn[i] = Math.max(0, this.burn[i] - dt);
      const handled = this.boss[i] && this.ctrl ? this.ctrl(i, dt) : this.busy[i] && this.ctrlMob ? this.ctrlMob(i, dt) : false;
      const dx = px - this.x[i], dz = pz - this.z[i]; const d = Math.hypot(dx, dz) || 1;
      if (!handled) {
        const sp = this.spd[i] * (1 - Math.min(0.85, this.frost[i] * 0.8)) * (this.slow[i] > 0 ? 0.55 : 1) * (this.stun[i] > 0 ? 0 : 1);
        if (!this.agg[i] && d < this.aggroR) this.agg[i] = 1;
        let mx = dx, mz = dz, md = d, sp2 = sp;
        if (!this.agg[i]) { const a = now * 0.25 + i * 1.7; mx = Math.cos(a); mz = Math.sin(a); md = 1; sp2 = sp * 0.22; }
        if (md > 0.3) { this.x[i] += (mx / md) * sp2 * dt; this.z[i] += (mz / md) * sp2 * dt; }
        let ty = Math.atan2(mx, mz), dy = ty - this.yaw[i]; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.yaw[i] += dy * Math.min(1, dt * 8);
        // swing at her when close: the clip starts a little before contact and repeats while she stays in reach
        if (this.atk[i] > 0) { const h = this.hitAt(i), was = this.atk[i]; this.atk[i] += dt / this.swingT(i); if (was < h && this.atk[i] >= h && this.stun[i] <= 0) this.onSwing(i); if (this.atk[i] >= 1) { this.atk[i] = 0; this.atkCd[i] = 0.35 + Math.random() * 0.4; } }
        else if ((this.atkCd[i] -= dt) <= 0 && this.agg[i] && this.stun[i] <= 0 && d < this.rad[i] + 0.95) { const sw = this.types[this.type[i]].swings; this.act[i] = sw[(Math.random() * sw.length) | 0] ?? 'attack'; this.atk[i] = 0.001; this.onWind(i, this.hitAt(i) * this.swingT(i)); }
        this.phase[i] += dt * sp2 * (1 - Math.min(0.8, this.frost[i] * 0.8));
      }
      this.x[i] += this.kx[i] * dt; this.z[i] += this.kz[i] * dt; const kd = Math.exp(-dt * 7); this.kx[i] *= kd; this.kz[i] *= kd;
      // separation (cheap: only within own and neighbour cells, capped)
      const r0 = this.rad[i]; let checks = 0;
      this.queryRaw(this.x[i], this.z[i], r0 + 0.8, (j) => {
        if (j === i || ++checks > 10) return checks > 10;
        const sx = this.x[i] - this.x[j], sz = this.z[i] - this.z[j]; const rr = (r0 + this.rad[j]) * 0.9; const d2 = sx * sx + sz * sz;
        if (d2 < rr * rr && d2 > 1e-6) {
          const dd = Math.sqrt(d2); const push = (rr - dd) * 0.5; const wi = this.boss[i] ? 0.05 : this.boss[j] ? 1.0 : 0.5;
          this.x[i] += (sx / dd) * push * wi * 2; this.z[i] += (sz / dd) * push * wi * 2;
        }
        return false;
      });
      if (!this.def(i).fly) { const p = { x: this.x[i], z: this.z[i] }; collideObstacles(p, r0 * 0.6); this.x[i] = p.x; this.z[i] = p.z; }
    }
    this.render(now, dt);
  }
  private queryRaw(x: number, z: number, r: number, cb: (i: number) => boolean) {
    const gx0 = Math.floor((x - r) / CELL) - this.gx0, gx1 = Math.floor((x + r) / CELL) - this.gx0, gz0 = Math.floor((z - r) / CELL) - this.gz0, gz1 = Math.floor((z + r) / CELL) - this.gz0;
    for (let gz = Math.max(0, gz0); gz <= Math.min(this.gw - 1, gz1); gz++) for (let gx = Math.max(0, gx0); gx <= Math.min(this.gw - 1, gx1); gx++)
      for (let j = this.head[gz * this.gw + gx]; j >= 0; j = this.next[j]) if (cb(j)) return;
  }
  private swingT(i: number) { return Math.min(1.15, Math.max(0.6, this.clipOf(i, this.act[i])?.dur ?? 0.7)); }
  private hitAt(i: number) { return Math.min(0.8, Math.max(0.3, this.clipOf(i, this.act[i])?.hit ?? 0.5)); }
  /** How long the fall takes. */
  private deathDur(i: number) { return Math.min(this.boss[i] ? 1.6 : 0.62, this.clipOf(i, 'death')?.dur ?? 0.5); }
  private render(now: number, dt: number) {
    const m4 = _m4, q = _q, s = _s, p = _p; let row = 0; this.time.value = now;
    for (const t of this.types) t.mesh.count = 0;
    for (let i = 0; i < this.n; i++) {
      if (!this.alive[i]) continue;
      const t = this.types[this.type[i]]; const k = t.mesh.count; if (k >= t.mesh.instanceMatrix.count) continue;
      const nt = t.nb * 3; if ((row + nt) * 4 > pose.length) break;
      const def = t.def, C = t.clips, sc = this.scale[i]; let sy = 1, sxz = 1, yOff = 0, tilt = 0;
      // speed over ground, eased: decides between idle and walk, and how fast the legs go
      const v = dt > 0 ? Math.hypot(this.x[i] - this.px_[i], this.z[i] - this.pz_[i]) / dt : 0; this.px_[i] = this.x[i]; this.pz_[i] = this.z[i]; this.gait[i] += (Math.min(v, 9) - this.gait[i]) * Math.min(1, dt * 8);
      // ---- which clip, at which frame
      let name = 'walk', f = 0, walk = 0; const dying = this.dying[i] > 0;
      const cyc = def.fly || def.hop ? (now + i * 0.37) / C.walk.dur * (this.frost[i] > 0.05 ? 0.3 : 1) : this.phase[i] / ((def.stride ?? 0.8) * sc);
      const loop = (c: MonClip, u: number) => c.from + (((u % 1) + 1) % 1) * c.n;
      if (dying) {
        const u = this.dying[i], D = this.deathDur(i), a = Math.min(1, u / D), out = Math.max(0, (u - D) / 0.45);
        if (C.death) { name = 'death'; f = C.death.from + (1 - (1 - a) * (1 - a) * (0.4 + 0.6 * (1 - a))) * (C.death.n - 1); } else { name = 'hit' in C ? 'hit' : 'walk'; f = C[name].from + Math.min(0.5, a) * (C[name].n - 1); tilt = -1.5 * a * a; yOff = Math.sin(a * Math.PI) * 0.25 * sc; }
        sy = sxz = 1 - out * out * 0.55; yOff -= out * out * 0.35 * sc;
      } else if (this.atk[i] > 0 && C[this.act[i]]) { name = this.act[i]; const c = C[name]; f = c.from + Math.min(1, this.atk[i]) * (c.n - 1); }
      else if (this.hurt[i] > 0 && C.hit && this.gait[i] < 6) { name = 'hit'; f = C.hit.from + Math.min(1, this.hurt[i] / 0.38) * (C.hit.n - 1); }
      else {
        if (this.hurt[i] > 0) tilt = -0.32 * Math.sin(this.hurt[i] / 0.38 * Math.PI);
        walk = C.idle && !def.fly ? Math.min(1, Math.max(0, (this.gait[i] / sc - 0.06) / 0.22)) : 1; f = loop(C.walk, cyc);
      }
      // hit squash, hover
      if (!dying) { const sq = this.squash[i]; sy = 1 - sq * 0.22 * Math.sin(sq * Math.PI); sxz = 1 / Math.sqrt(sy); if (def.fly) yOff = 0.35 + Math.sin(now * 3 + i) * 0.12; }
      else if (def.fly) yOff += 0.35 * Math.max(0, 1 - this.dying[i] * 3);
      // ---- blend: neighbouring frames, walk against idle, and the pose that is fading out
      const nb = t.nb, n12 = nb * 12, M = t.mats, base = i * MAXB * 12, L = this.last, F = this.from;
      if (name !== this.clip[i]) { if (this.clip[i]) { F.set(L.subarray(base, base + n12), base); this.fade[i] = 1; } this.clip[i] = name; }
      const c = C[name], isLoop = name === 'walk'; const lf = f - c.from, a0 = Math.min(c.n - 1, Math.floor(lf)), a1 = isLoop ? (a0 + 1) % c.n : Math.min(c.n - 1, a0 + 1), w1 = lf - a0;
      const A = (c.from + a0) * n12, B = (c.from + a1) * n12;
      if (isLoop && walk < 1) {
        const d = C.idle, u = (((now + i * 0.71) / d.dur) % 1) * d.n, b0 = Math.floor(u) % d.n, b1 = (b0 + 1) % d.n, v1 = u - Math.floor(u), E = (d.from + b0) * n12, G = (d.from + b1) * n12;
        for (let j = 0; j < n12; j++) L[base + j] = (M[A + j] * (1 - w1) + M[B + j] * w1) * walk + (M[E + j] * (1 - v1) + M[G + j] * v1) * (1 - walk);
      } else for (let j = 0; j < n12; j++) L[base + j] = M[A + j] * (1 - w1) + M[B + j] * w1;
      if (this.fade[i] > 0) { this.fade[i] = Math.max(0, this.fade[i] - dt / (this.boss[i] ? 0.22 : 0.14)); const e = this.fade[i], w = e * e * (3 - 2 * e); for (let j = 0; j < n12; j++) L[base + j] += (F[base + j] - L[base + j]) * w; }
      pose.set(L.subarray(base, base + n12), row * 4); t.at.setX(k, row); row += nt;
      q.setFromAxisAngle(_up, this.yaw[i]); if (tilt) q.multiply(_q2.setFromAxisAngle(_right, tilt)); s.set(sc * sxz, sc * sy, sc * sxz); m4.compose(p.set(this.x[i], yOff + this.y[i], this.z[i]), q, s);
      t.mesh.setMatrixAt(k, m4);
      const ex = this.elite[i] ? 0.6 + 0.4 * Math.sin(now * 6 + i) : this.burn[i] > 0 ? 0.5 : 0;
      t.fx.setXYZW(k, dying ? Math.max(this.flash[i], 0) : this.flash[i], this.frost[i], ex, this.tier[i]);
      t.mesh.count++;
    }
    for (const t of this.types) { t.mesh.visible = t.mesh.count > 0; if (!t.mesh.count) continue; t.mesh.instanceMatrix.needsUpdate = true; t.fx.needsUpdate = true; t.at.needsUpdate = true; }
    if (row) uploadPose(Math.ceil(row / PW));
  }
}
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _right = new THREE.Vector3(1, 0, 0);
export const enemies = new Enemies();

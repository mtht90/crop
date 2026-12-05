import * as THREE from 'three';
import { scene } from '../core/render';
import { bakeGeo, assets } from '../core/assets';
import { glint, R, flash } from '../fx/fx';

/** XP crystals, star coins, hearts, vacuum stars and treasure chests. */
export type PKind = 'gem1' | 'gem2' | 'gem3' | 'coin' | 'heart' | 'vacuum' | 'chest';
interface Pick { kind: PKind; x: number; z: number; y: number; vy: number; v: number; pull: boolean; t: number; val: number; ph: number; vx: number; vz: number }
const CAP: Record<PKind, number> = { gem1: 500, gem2: 260, gem3: 120, coin: 120, heart: 24, vacuum: 6, chest: 8 };
const meshes = {} as Record<PKind, THREE.InstancedMesh>;
export const picks: Pick[] = [];
let onCollect: (p: { kind: PKind; val: number; x: number; z: number }) => void = () => {};

export function initPickups(cb: typeof onCollect) {
  onCollect = cb;
  const crystal = bakeGeo(assets.models.crystal, 1, 'mid')[0].geo;
  const gm = (c: number, e: number) => new THREE.MeshStandardMaterial({ color: c, emissive: e, emissiveIntensity: 0.9, roughness: 0.15, metalness: 0.1 });
  const mk = (k: PKind, geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[]) => { const m = new THREE.InstancedMesh(geo, mat as any, CAP[k]); m.count = 0; m.frustumCulled = false; m.castShadow = true; scene.add(m); meshes[k] = m; };
  mk('gem1', crystal, gm(0x9fdcff, 0x2a8cff));
  mk('gem2', crystal, gm(0xa6ffcc, 0x18c070));
  mk('gem3', crystal, gm(0xffb6ea, 0xe040b0));
  const one = (n: string, h: number) => { const parts = bakeGeo(assets.models[n], h, 'mid'); return parts[0]; };
  const coin = one('Coin_Star', 0.34); mk('coin', coin.geo, new THREE.MeshStandardMaterial({ color: 0xffd257, emissive: 0xb07800, emissiveIntensity: 0.6, metalness: 0.75, roughness: 0.25 }));
  const heart = one('Heart', 0.36); mk('heart', heart.geo, new THREE.MeshStandardMaterial({ color: 0xff4f7f, emissive: 0xff2050, emissiveIntensity: 0.55, roughness: 0.3 }));
  const star = one('Star', 0.5); mk('vacuum', star.geo, new THREE.MeshStandardMaterial({ color: 0xffe27a, emissive: 0xffb000, emissiveIntensity: 1.0, metalness: 0.5, roughness: 0.2 }));
  const ch = bakeGeo(assets.models.Chest_Closed, 0.7, 'base')[0];
  const chMat = (Array.isArray(ch.mat) ? ch.mat : [ch.mat]).map((m: any) => { const c = m.clone(); c.emissive = new THREE.Color(0xffb0d0); c.emissiveIntensity = 0.25; return c; });
  mk('chest', ch.geo, chMat.length === 1 ? chMat[0] : chMat);
}
export function resetPickups() { picks.length = 0; for (const m of Object.values(meshes)) m.count = 0; }
export function drop(kind: PKind, x: number, z: number, val = 1) {
  if (kind.startsWith('gem')) {
    // merge when the field is crowded
    const same = picks.filter((p) => p.kind.startsWith('gem')).length;
    if (same > 600) { let best: Pick | null = null, bd = 9; for (const p of picks) if (p.kind.startsWith('gem') && !p.pull) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = p; } } if (best) { best.val += val; if (best.val >= 20) best.kind = 'gem3'; else if (best.val >= 5) best.kind = 'gem2'; return; } }
  }
  if (picks.filter((p) => p.kind === kind).length >= CAP[kind]) return;
  const a = R(0, 6.283), s = kind === 'chest' ? 0 : R(0.3, 1.2);
  picks.push({ kind, x, z, y: 0.35, vy: kind === 'chest' ? 0 : R(2.5, 4), v: 0, pull: false, t: 0, val, ph: R(0, 6), vx: Math.cos(a) * s, vz: Math.sin(a) * s });
  if (kind === 'chest') { glint('f_divine', new THREE.Vector3(x, 1.2, z), 3.5, 0xffd0f0, 1.2, { grow: 0.2 }); flash(new THREE.Vector3(x, 1.5, z), 0xffc0e0, 6, 0.8, 6); }
}
export function vacuumAll() { for (const p of picks) if (p.kind.startsWith('gem') || p.kind === 'coin') p.pull = true; }

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
export function updatePickups(dt: number, px: number, pz: number, magnet: number, now: number) {
  for (const m of Object.values(meshes)) m.count = 0;
  for (let i = picks.length - 1; i >= 0; i--) {
    const p = picks[i]; p.t += dt;
    if (p.vy !== 0 || p.y > 0.35) { p.vy -= 14 * dt; p.y += p.vy * dt; p.x += p.vx * dt; p.z += p.vz * dt; if (p.y <= 0.35) { p.y = 0.35; p.vy = 0; p.vx = p.vz = 0; } }
    const dx = px - p.x, dz = pz - p.z, d = Math.hypot(dx, dz);
    const mr = p.kind === 'chest' ? 1.0 : p.kind === 'heart' || p.kind === 'vacuum' ? Math.min(magnet, 2.2) : magnet;
    if (!p.pull && d < mr && p.t > 0.25) p.pull = true;
    if (p.pull) {
      p.v = Math.min(22, p.v + dt * 30); const k = Math.min(1, p.v * dt / Math.max(d, 1e-3));
      // slight outward kick first (classic "pop then suck" feel)
      if (p.t < 0.1 && p.v < 3) { p.x -= dx / (d || 1) * dt * 2; p.z -= dz / (d || 1) * dt * 2; }
      else { p.x += dx * k; p.z += dz * k; }
      p.y += (0.8 - p.y) * Math.min(1, dt * 6);
    }
    if (d < 0.5) { picks.splice(i, 1); onCollect({ kind: p.kind, val: p.val, x: p.x, z: p.z }); continue; }
    const M = meshes[p.kind]; if (M.count >= M.instanceMatrix.count) continue;
    let sc = 1, rx = 0, ry = now * 2 + p.ph, y = p.y + Math.sin(now * 3 + p.ph) * 0.06;
    if (p.kind === 'gem1') sc = 0.26; else if (p.kind === 'gem2') sc = 0.34; else if (p.kind === 'gem3') sc = 0.46;
    if (p.kind === 'coin') { rx = Math.PI / 2; ry = now * 4 + p.ph; }
    if (p.kind === 'chest') { ry = now * 0.6; y = 0.02 + Math.abs(Math.sin(now * 2.4)) * 0.12; if (Math.random() < dt * 6) glint('f_sparkle', _p.set(p.x + R(-0.5, 0.5), R(0.3, 1.1), p.z + R(-0.5, 0.5)), R(0.2, 0.4), 0xffe0a0, 0.5); }
    if (p.kind === 'vacuum' && Math.random() < dt * 8) glint('f_sparkle', _p.set(p.x, y, p.z), 0.5, 0xffe27a, 0.4);
    if (p.kind.startsWith('gem') && Math.random() < dt * 0.6) glint('f_sparkle', _p.set(p.x, y + 0.05, p.z), 0.28, p.kind === 'gem1' ? 0xbfe6ff : p.kind === 'gem2' ? 0xc8ffd8 : 0xffd0f0, 0.35);
    _q.setFromEuler(_e.set(rx, ry, p.kind === 'coin' ? 0 : 0.0)); _s.setScalar(sc); _m.compose(_p.set(p.x, y, p.z), _q, _s);
    M.setMatrixAt(M.count++, _m);
  }
  for (const m of Object.values(meshes)) m.instanceMatrix.needsUpdate = true;
}

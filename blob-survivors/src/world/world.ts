import * as THREE from 'three';
import { scene, setSky, sun, renderer, fog, hazePass, camera, hemi } from '../core/render';
import type { Theme } from '../game/meta';
import { assets, bakeGeo, loadNature, NATURE } from '../core/assets';
import { settings } from '../core/save';
import { patchGroundForPaint } from '../game/paint';
import { buildScenery, clearScenery, floorMap, FLOOR_SIZE, keepOut, LOOKS, setPatch, solids, updateScenery } from './scenery';
import { buildDungeon, clearDungeon, floorTexture, HALLS, kitReady, updateDungeon, type Hall } from './dungeon';
const sunDir = { value: new THREE.Vector3(6, 12, 8).normalize() };

/** Infinite meadow: tiled soft ground, chunk-scattered instanced nature, falling petals. */
const CH = 12;           // chunk size (m)
const RAD = 3;           // chunks around the player
const wind = { value: 0 };
/** Colours the look of a field gives to what grows there. */
const tints: Record<string, { c: { value: THREE.Color }; a: { value: THREE.Vector2 } }> = Object.fromEntries(['leaf', 'grass', 'flower'].map((k) => [k, { c: { value: new THREE.Color(1, 1, 1) }, a: { value: new THREE.Vector2() } }])); const uSnow = { value: 0 }, uFloorOn = { value: 0 };

const hexA = (h: string, a: number) => { const n = parseInt(h.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
function groundTexture(cols: [string, string, string] = ['#a9dc8e', '#c4ec96', '#80c470'], hi: [string, string] = ['rgba(236,255,206,0.30)', 'rgba(255,246,190,0.22)']) {
  const S = 512; const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!;
  g.fillStyle = cols[0]; g.fillRect(0, 0, S, S);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const blob = (x: number, y: number, r: number, col: string) => {
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
      const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r); gr.addColorStop(0, col); gr.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); // same hue all the way out, or the edges turn muddy
      g.fillStyle = gr; g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
    }
  };
  for (let i = 0; i < 70; i++) blob(rnd() * S, rnd() * S, 40 + rnd() * 110, rnd() < 0.5 ? hexA(cols[1], 0.35) : hexA(cols[2], 0.30));
  for (let i = 0; i < 26; i++) blob(rnd() * S, rnd() * S, 30 + rnd() * 70, hi[0]);
  for (let i = 0; i < 18; i++) blob(rnd() * S, rnd() * S, 20 + rnd() * 50, hi[1]);
  // fine grain
  const id = g.getImageData(0, 0, S, S); const d = id.data;
  for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * 10; d[i] += n; d[i + 1] += n; d[i + 2] += n * 0.6; }
  g.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

interface Kind { i: number; name: string; h: [number, number]; per: [number, number]; shadow: boolean; collide?: number; meshes: THREE.InstancedMesh[]; cap: number; tree?: boolean }
const kinds: Kind[] = [];
export const obstacles: { x: number; z: number; r: number }[] = [];
let ground: THREE.Mesh; let groundMat: THREE.MeshLambertMaterial; let lastCx = 1e9, lastCz = 1e9;
let petals: THREE.InstancedMesh; const petalData: { x: number; y: number; z: number; vx: number; vy: number; vz: number; ph: number; s: number }[] = [];

function hash(x: number, z: number, k: number) { let h = (x * 374761393 + z * 668265263 + k * 2246822519) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

const uFocus = { value: new THREE.Vector3() };
/** Wind sway for foliage + dithered fade for tall trees standing between the camera and the player. */
function patchNature(mat: THREE.Material, kind: string, amp: number, fade: boolean) {
  const tint = tints[kind];
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = wind; sh.uniforms.uFocus = uFocus; sh.uniforms.uSnow = uSnow; if (tint) { sh.uniforms.uTint = tint.c; sh.uniforms.uTintA = tint.a; }
    sh.vertexShader = 'uniform float uWind;\nvarying vec3 vNW; varying float vUp;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vUp = normal.y;
      #ifdef USE_INSTANCING
      float ph = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.23;
      #else
      float ph = 0.0;
      #endif
      float sw = sin(uWind * 1.6 + ph) * 0.6 + sin(uWind * 2.9 + ph * 1.7) * 0.4;
      transformed.x += sw * ${amp.toFixed(3)} * max(0.0, transformed.y);
      transformed.z += cos(uWind * 1.3 + ph) * ${(amp * 0.6).toFixed(3)} * max(0.0, transformed.y);`).replace('#include <project_vertex>', `#include <project_vertex>
      #ifdef USE_INSTANCING
      vNW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
      #else
      vNW = (modelMatrix * vec4(transformed, 1.0)).xyz;
      #endif`);
    sh.fragmentShader = 'uniform float uSnow; varying float vUp;\n' + (tint ? 'uniform vec3 uTint; uniform vec2 uTintA;\n' : '') + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      ${tint ? 'float tl = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)); diffuseColor.rgb = mix(diffuseColor.rgb, uTint * (0.5 + tl * 1.1), uTintA.x);' : ''}
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.965, 1.0), uSnow * smoothstep(0.3, 0.75, vUp));`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      ${tint ? 'totalEmissiveRadiance += diffuseColor.rgb * uTintA.y;' : ''}`);
    if (fade) sh.fragmentShader = 'uniform vec3 uFocus;\nvarying vec3 vNW;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      {
        float ahead = vNW.z - uFocus.z;
        float side = abs(vNW.x - uFocus.x);
        float k = smoothstep(-0.5, 2.0, ahead) * smoothstep(0.5, 1.3, vNW.y) * (1.0 - smoothstep(5.0, 9.0, side)) * (1.0 - smoothstep(9.0, 14.0, ahead));
        vec2 q = floor(mod(gl_FragCoord.xy, 4.0));
        float b = mod(q.x * 8.0 + q.y * 4.0 + mod(q.x + q.y, 2.0) * 2.0 + q.y, 16.0) / 16.0;
        float th = fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00583)) * 52.98) * 0.5 + b * 0.5;
        if (th < k * 0.92) discard;
      }`);
  };
  mat.customProgramCacheKey = () => 'nat' + kind + amp + (fade ? 'f' : '');
}

export function initWorld() {
  setPatch(patchNature);
  const tex = groundTexture(); tex.repeat.set(160 / 9, 160 / 9);
  const gm = new THREE.MeshLambertMaterial({ map: tex }); groundMat = gm; patchGroundForPaint(gm, sunDir, { map: { value: floorMap }, k: { value: 1 / FLOOR_SIZE }, on: uFloorOn });
  ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), gm);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.renderOrder = -1; scene.add(ground);
}
/** Put in the plants, trees and rocks whose models have arrived by now. */
export function growWorld() {
  const def: [string, [number, number], [number, number], boolean, number?][] = [
    ['CommonTree_1', [3.6, 4.8], [0, 1], true, 0.45], ['CommonTree_2', [3.6, 4.8], [0, 1], true, 0.45], ['CommonTree_3', [3.4, 4.4], [0, 1], true, 0.45], ['CommonTree_5', [3.6, 4.6], [0, 1], true, 0.45],
    ['Pine_2', [4.2, 5.4], [0, 1], true, 0.4], ['Pine_3', [4.2, 5.4], [0, 1], true, 0.4], ['TwistedTree_1', [3.2, 4.0], [0, 1], true, 0.45], ['TwistedTree_2', [3.2, 4.0], [0, 1], true, 0.45],
    ['Bush_Common', [0.7, 1.0], [0, 3], true],
    ['Flower_3_Group', [0.32, 0.45], [1, 4], false], ['Flower_4_Group', [0.32, 0.45], [1, 4], false],
    ['Grass_Common_Tall', [0.4, 0.6], [2, 6], false], ['Grass_Wispy_Tall', [0.4, 0.6], [2, 5], false], ['Clover_1', [0.16, 0.24], [1, 3], false], ['Clover_2', [0.16, 0.24], [1, 3], false],
    ['Fern_1', [0.5, 0.7], [0, 2], false], ['Plant_1', [0.4, 0.6], [0, 2], false], ['Mushroom_Common', [0.35, 0.5], [0, 1], false], ['Mushroom_Laetiporus', [0.3, 0.45], [0, 1], false],
    ['Rock_Medium_1', [0.6, 1.0], [0, 1], true, 0.5], ['Rock_Medium_2', [0.6, 1.0], [0, 1], true, 0.5], ['Rock_Medium_3', [0.6, 1.0], [0, 1], true, 0.5],
    ['Pebble_Round_1', [0.12, 0.2], [0, 2], false], ['Pebble_Round_2', [0.12, 0.2], [0, 2], false],
  ];
  const nCh = (RAD * 2 + 1) ** 2;
  for (const [i, [name, h, per, shadow, collide]] of def.entries()) {
    const src = assets.nature[name]; if (!src || kinds.some((k) => k.name === name)) continue;
    const parts = bakeGeo(src, 1, 'base'); const tree = h[0] > 3;
    const cap = Math.ceil(nCh * per[1] * (tree ? 1.5 : 1.6)) + 4;
    const meshes = parts.map(({ geo, mat }) => {
      const m0 = (Array.isArray(mat) ? mat[0] : mat) as THREE.MeshStandardMaterial;
      // the bush ships with autumn-red leaves: give it the fresh green canopy of the common trees
      const map = name === 'Bush_Common' && /Leaves/.test(m0.name) ? (assets.leaves ?? m0.map) : m0.map;
      const m = new THREE.MeshLambertMaterial({ map, alphaTest: m0.alphaTest || (m0.transparent ? 0.5 : 0), transparent: false, side: THREE.DoubleSide, color: m0.color.clone().multiplyScalar(1.45) });
      patchNature(m, /Leaves|Leaf/.test(m0.name) ? (tree || name === 'Bush_Common' ? 'leaf' : 'grass') : /Grass/.test(m0.name) ? 'grass' : /Flower/.test(m0.name) ? 'flower' : 'stem', /Leaves|Grass|Flowers|Leaf/.test(m0.name) ? (tree ? 0.012 : 0.06) : 0, tree);
      const im = new THREE.InstancedMesh(geo, m, cap); im.count = 0; im.castShadow = shadow; im.receiveShadow = true; im.frustumCulled = false; scene.add(im); return im;
    });
    kinds.push({ i, name, h, per, shadow, collide, meshes, cap, tree });
  }
  lastCx = lastCz = 1e9;
}
/** What drifts through the air: petals, leaves, snow, dust or fireflies. */
type Air = 'petal' | 'leaf' | 'snow' | 'fire' | 'dust' | 'none'; let air: Air = 'none';
function setAir(kind: Air, color: number) {
  air = kind; if (petals) { scene.remove(petals); petals.geometry.dispose(); (petals.material as THREE.Material).dispose(); petals.dispose(); (petals as unknown) = undefined; } if (kind === 'none') return;
  const n = kind === 'snow' ? 170 : kind === 'fire' ? 46 : kind === 'dust' ? 40 : 90, flat = kind === 'petal' || kind === 'leaf'; let geo: THREE.BufferGeometry;
  if (flat) { const s = new THREE.Shape(), k = kind === 'leaf' ? 0.55 : 0.8; s.moveTo(0, -1); s.quadraticCurveTo(k * 1.2, -0.1, k * 0.3, 0.9); s.lineTo(0, kind === 'leaf' ? 1.15 : 0.7); s.lineTo(-k * 0.3, 0.9); s.quadraticCurveTo(-k * 1.2, -0.1, 0, -1); geo = new THREE.ShapeGeometry(s, 4); const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getX(i) ** 2 * 0.5); geo.scale(0.07, 0.07, 0.07); } else geo = new THREE.IcosahedronGeometry(kind === 'snow' ? 0.035 : kind === 'fire' ? 0.045 : 0.016, 1);
  petals = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: !flat, opacity: kind === 'dust' ? 0.6 : 0.95, fog: false }), n); petals.frustumCulled = false; scene.add(petals); petalData.length = 0;
  for (let i = 0; i < n; i++) petalData.push({ x: (Math.random() - 0.5) * 30, y: Math.random() * (kind === 'fire' ? 2.4 : 7), z: (Math.random() - 0.5) * 30, vx: kind === 'fire' ? 0 : 0.5 + Math.random() * 0.4, vy: kind === 'fire' || kind === 'dust' ? 0 : -(kind === 'snow' ? 0.7 + Math.random() * 0.5 : 0.35 + Math.random() * 0.3), vz: (Math.random() - 0.5) * 0.3, ph: Math.random() * 6, s: 0.7 + Math.random() * 0.8 });
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
/** Current stage field: theme decides the prop mix; outside the field radius a wall of trees (or rocks) closes it in. */
let theme: Theme | null = null; let fieldR = 1e9; let seed = 0; let hall: Hall | null = null;
/** The dungeon hall on screen, if any. */
export const hallNow = () => hall;
let plants: Record<string, number> = {}, dry = false;
export function setField(t: Theme | null, radius = 1e9, sd = 0, inside = -1) {
  theme = t; fieldR = radius; seed = sd; lastCx = lastCz = 1e9; hall = inside >= 0 && kitReady() ? HALLS[inside % HALLS.length] : null;
  hemi.intensity = 2.05; hemi.groundColor.setHex(0x9a90b8); sun.intensity = 1.95;
  if (hall) {
    clearScenery(true); uFloorOn.value = 0; const tex = floorTexture(hall); tex.repeat.set(160 / 9, 160 / 9); groundMat.map?.dispose(); groundMat.map = tex; groundMat.needsUpdate = true;
    setSky(hall.sky[0], hall.sky[1]); fog.color.set(hall.sky[1]); hemi.color.setHex(0xf0eeff); sun.color.setHex(0xfff0dc); hazePass.uniforms.tint.value.set(hall.sky[1]); buildDungeon(hall, radius, sd, obstacles); return;
  }
  clearDungeon();
  if (t && NATURE[t.set].some((n) => !kinds.some((k) => k.name === n))) loadNature(t.set).then(growWorld, (e) => console.warn('nature', e));
  const look = LOOKS[t?.look ?? 'meadow'], tex = groundTexture(t?.ground, look.hi); tex.repeat.set(160 / 9, 160 / 9); groundMat.map?.dispose(); groundMat.map = tex; groundMat.needsUpdate = true;
  setSky(look.sky[0], look.sky[1]); fog.color.set(look.sky[1]); hazePass.uniforms.tint.value.setHex(look.haze);
  hemi.color.setHex(look.hemi); hemi.groundColor.setHex(look.low); hemi.intensity = look.hemiK; sun.color.setHex(look.sun); sun.intensity = look.sunK; uSnow.value = look.snow ?? 0;
  for (const k of ['leaf', 'grass', 'flower'] as const) { const q = look[k]; tints[k].c.value.setHex(q?.[0] ?? 0xffffff); tints[k].a.value.set(q?.[1] ?? 0, q?.[2] ?? 0); }
  setAir(look.air, look.airColor); plants = look.plants ?? {}; dry = !!look.sea;
  if (t) { buildScenery(t.look, radius, sd, settings.quality > 1, () => { uFloorOn.value = 1; }); } else { clearScenery(); uFloorOn.value = 0; }
}
function rebuild(cx: number, cz: number) {
  for (const k of kinds) for (const m of k.meshes) m.count = 0;
  if (hall) return; // the hall is built once, with its own obstacles
  obstacles.length = 0;
  const trees = NATURE[theme?.set ?? 'meadow'];
  for (let gx = cx - RAD; gx <= cx + RAD; gx++) for (let gz = cz - RAD; gz <= cz + RAD; gz++) {
    const sx = gx + seed * 97, sz = gz + seed * 61; // hash coordinates: each stage gets its own layout
    const dc = Math.hypot((gx + 0.5) * CH, (gz + 0.5) * CH);
    const wall = dc > fieldR + CH * 0.6; // outside the field
    const clear = Math.abs(gx + 0.5) * CH < CH && Math.abs(gz + 0.5) * CH < CH; // boss arena / spawn kept open
    for (const k of kinds) {
      const ki = k.i + 1;
      const flowerK = /Flower/.test(k.name) ? theme?.flowers ?? 1 : 1;
      const rockK = /Rock|Pebble/.test(k.name) ? theme?.rocks ?? 1 : 1;
      let n = Math.floor((k.per[0] + hash(sx, sz, ki) * (k.per[1] - k.per[0] + 0.999)) * Math.min(flowerK, rockK) * (flowerK > 1 ? flowerK : 1) * (rockK > 1 ? rockK : 1) * (plants[/Flower/.test(k.name) ? 'flower' : /Grass/.test(k.name) ? 'grass' : /Clover|Fern|Plant/.test(k.name) ? 'low' : /Mush/.test(k.name) ? 'mush' : /Bush/.test(k.name) ? 'bush' : /Rock|Pebble/.test(k.name) ? 'rock' : ''] ?? 1));
      if (k.tree) {
        const ok = trees.includes(k.name); const p = (theme?.trees ?? 0.12) * (theme ? 4 / Math.max(1, trees.length) : 1);
        n = !ok ? 0 : wall ? (hash(sx, sz, ki * 7) < 0.85 ? 2 : 1) : hash(sx, sz, ki * 7) < p * 0.5 ? 1 : 0;
        if (wall && theme?.set === 'rocky') n = Math.min(n, 1);
      } else if (wall && /Rock_Medium/.test(k.name)) n = theme?.set === 'rocky' ? 4 : 1;
      if (clear && (k.tree || k.collide)) n = 0;
      for (let i = 0; i < n; i++) {
        const m0 = k.meshes[0]; if (m0.count >= k.cap) break;
        let x = (gx + hash(sx, sz, ki * 31 + i * 7 + 1)) * CH, z = (gz + hash(sx, sz, ki * 17 + i * 13 + 2)) * CH;
        // flowers & clover like to cluster
        if (/Flower|Clover|Grass/.test(k.name) && i > 0) { x = (gx + 0.5) * CH + (hash(sx, sz, ki + i) - 0.5) * CH * 0.6; z = (gz + 0.5) * CH + (hash(sz, sx, ki + i) - 0.5) * CH * 0.6; }
        // trees / rocks may not stand inside the playable circle's inner part
        if ((k.tree || k.collide) && !wall && Math.hypot(x, z) > fieldR - 1.5) continue;
        if (keepOut.length && keepOut.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < (k.tree || k.collide ? o.r + 0.5 : o.r * (dry || /Rock|Bush/.test(k.name) ? 1 : 0.6)) ** 2)) continue;
        const h = k.h[0] + hash(sx, sz, ki * 3 + i) * (k.h[1] - k.h[0]) * (wall && /Rock/.test(k.name) ? 2.2 : 1);
        _q.setFromEuler(_e.set(0, hash(sx, sz, ki * 5 + i) * 6.283, 0)); _s.set(h, h, h); _m.compose(_p.set(x, 0, z), _q, _s);
        for (const m of k.meshes) { m.setMatrixAt(m.count, _m); m.count++; }
        if (k.collide) obstacles.push({ x, z, r: k.collide * (k.tree ? 1 : h) });
      }
    }
  }
  obstacles.push(...solids);
  for (const k of kinds) for (const m of k.meshes) { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); }
}

let fadeOverride: THREE.Vector3 | null = null;
/** Point the camera looks at: trees between it and the camera dissolve. */
export function setFadeFocus(v: THREE.Vector3 | null) { fadeOverride = v; }
export function updateWorld(dt: number, focus: THREE.Vector3, t: number) {
  wind.value = t; if (hall) updateDungeon(t, focus); else updateScenery(t); uFocus.value.copy(fadeOverride ?? focus);
  const cx = Math.floor(focus.x / CH), cz = Math.floor(focus.z / CH);
  if (cx !== lastCx || cz !== lastCz) { lastCx = cx; lastCz = cz; rebuild(cx, cz); }
  // ground follows in whole texture tiles so the pattern never swims
  const tile = 9; ground.position.set(Math.round(focus.x / tile) * tile, 0, Math.round(focus.z / tile) * tile);
  sun.position.copy(focus).add(_p.set(6, 12, 8)); sun.target.position.copy(focus);
  if (petals) {
    const show = (settings.quality > 0 || air === 'snow' || air === 'fire') && !hall; petals.visible = show;
    if (show) {
      for (let i = 0; i < petalData.length; i++) {
        const p = petalData[i]; p.ph += dt * 2.2; p.x += (p.vx + Math.sin(p.ph) * 0.4) * dt; p.y += (air === 'fire' ? Math.sin(p.ph * 0.4) * 0.25 : p.vy) * dt; p.z += (p.vz + Math.cos(p.ph * 0.7) * 0.3) * dt;
        if (p.y < 0.02 && p.vy) { p.y = 3.5 + Math.random() * 2.5; p.x = focus.x + (Math.random() - 0.5) * 30; p.z = focus.z + (Math.random() - 0.5) * 30; }
        const dx = p.x - focus.x, dz = p.z - focus.z; if (dx > 15) p.x -= 30; if (dx < -15) p.x += 30; if (dz > 15) p.z -= 30; if (dz < -15) p.z += 30;
        _q.setFromEuler(_e.set(p.ph * 1.3, p.ph * 0.6, Math.sin(p.ph) * 1.2)); const cd = Math.hypot(p.x - camera.position.x, p.y - camera.position.y, p.z - camera.position.z); _s.setScalar(p.s * (air === 'fire' ? 0.55 + 0.45 * Math.sin(p.ph * 0.9) : 1) * Math.min(1, Math.max(0, (cd - 2.2) / 2.5))); _m.compose(_p.set(p.x, p.y, p.z), _q, _s); petals.setMatrixAt(i, _m);
      }
      petals.instanceMatrix.needsUpdate = true;
    }
  }
}
export function resetWorld() { lastCx = lastCz = 1e9; }

/** Push a circle out of tree trunks / rocks. */
export function collideObstacles(p: { x: number; z: number }, r: number) {
  for (const o of obstacles) {
    const dx = p.x - o.x, dz = p.z - o.z, rr = r + o.r; const d2 = dx * dx + dz * dz;
    if (d2 < rr * rr && d2 > 1e-8) { const d = Math.sqrt(d2); p.x = o.x + (dx / d) * rr; p.z = o.z + (dz / d) * rr; }
  }
}

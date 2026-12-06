import * as THREE from 'three';

/**
 * Territory paint ("ぬり"). A toroidal 512² grid (0.25 m cells → 128 m window that wraps, so the
 * infinite meadow needs no streaming) stores two channels: R = our pink paint, G = enemy violet goo.
 * Splats are stamped with real splat masks (Kenney Splat Pack, CC0) and the ground shader turns the
 * grid into glossy, thick liquid paint. Gameplay reads it back with at().
 */
export const N = 512, CELL = 0.25, SPAN = N * CELL;
const data = new Uint8Array(N * N * 2);
export const paintTex = new THREE.DataTexture(data, N, N, THREE.RGFormat, THREE.UnsignedByteType);
paintTex.wrapS = paintTex.wrapT = THREE.RepeatWrapping; paintTex.magFilter = paintTex.minFilter = THREE.LinearFilter; paintTex.generateMipmaps = false; paintTex.needsUpdate = true;
export const paintUniforms = { uPaint: { value: paintTex }, uPaintScale: { value: 1 / SPAN }, uPaintTime: { value: 0 }, uPaintBurst: { value: 0 } };

// splat masks (12 × 64²) read out of the atlas once
const MS = 64; let masks: Uint8Array[] = [];
export async function loadSplats(url: string) {
  const img = await createImageBitmap(await (await fetch(url)).blob());
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data; masks = [];
  for (let k = 0; k < 12; k++) {
    const m = new Uint8Array(MS * MS), ox = (k % 4) * MS, oy = Math.floor(k / 4) * MS;
    for (let y = 0; y < MS; y++) for (let x = 0; x < MS; x++) m[y * MS + x] = d[((oy + y) * c.width + ox + x) * 4];
    masks.push(m);
  }
}

const wrap = (i: number) => ((i % N) + N) % N;
let dirty = false;
/** Paint painted (m²) by the player since the last call — feeds the burst gauge. */
export const stats = { gained: 0, total: 0 };

/** Stamp a splat. team 0 = player (pink), 1 = enemy (violet). Covering one team wipes the other. */
export function splat(x: number, z: number, radius: number, team: 0 | 1, strength = 1, shape = -1) {
  if (!masks.length) return;
  const m = masks[shape >= 0 ? shape : (Math.random() * masks.length) | 0];
  const rot = Math.random() * Math.PI * 2, cs = Math.cos(rot), sn = Math.sin(rot);
  const rc = Math.ceil(radius / CELL) + 1; const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  const a = team, b = 1 - team; let gain = 0;
  for (let dz = -rc; dz <= rc; dz++) for (let dx = -rc; dx <= rc; dx++) {
    const wx = (cx + dx + 0.5) * CELL - x, wz = (cz + dz + 0.5) * CELL - z;
    // into mask space (-1..1), rotated
    const u = (wx * cs - wz * sn) / radius, v = (wx * sn + wz * cs) / radius;
    if (u <= -1 || u >= 1 || v <= -1 || v >= 1) continue;
    const mv = m[((v * 0.5 + 0.5) * MS | 0) * MS + ((u * 0.5 + 0.5) * MS | 0)];
    if (mv < 8) continue;
    const val = Math.min(255, mv * strength);
    const idx = (wrap(cz + dz) * N + wrap(cx + dx)) * 2;
    const old = data[idx + a];
    if (val > old) { data[idx + a] = val; if (team === 0) gain += (val - old) / 255; }
    data[idx + b] = Math.max(0, data[idx + b] - val * 1.2) | 0;
  }
  if (team === 0) { const g = gain * CELL * CELL; stats.gained += g; stats.total += g; }
  dirty = true;
}
/** Paint value at a world point: [pink, violet] in 0..1. */
export function at(x: number, z: number): [number, number] {
  const idx = (wrap(Math.floor(z / CELL)) * N + wrap(Math.floor(x / CELL))) * 2;
  return [data[idx] / 255, data[idx + 1] / 255];
}
/** Paint side under a point: 1 = ours, -1 = theirs, 0 = bare. */
export function side(x: number, z: number) { const [p, e] = at(x, z); return p > 0.45 ? 1 : e > 0.45 ? -1 : 0; }

/** Fraction of the disc (radius r) that is ours / theirs. */
export function coverage(x: number, z: number, r: number) {
  let n = 0, p = 0, e = 0; const st = 2; // sample every 2nd cell
  const rc = Math.ceil(r / CELL); const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  for (let dz = -rc; dz <= rc; dz += st) for (let dx = -rc; dx <= rc; dx += st) {
    if (dx * dx + dz * dz > rc * rc) continue; n++;
    const idx = (wrap(cz + dz) * N + wrap(cx + dx)) * 2; if (data[idx] > 115) p++; else if (data[idx + 1] > 115) e++;
  }
  return { mine: p / n, theirs: e / n };
}

/** Consume our paint inside a disc (after a burst): returns the list of painted cells (world xz) sampled. */
export function consume(x: number, z: number, r: number, keep = 0.3, sample = 60) {
  const rc = Math.ceil(r / CELL); const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL); const pts: [number, number][] = []; let seen = 0;
  for (let dz = -rc; dz <= rc; dz++) for (let dx = -rc; dx <= rc; dx++) {
    if (dx * dx + dz * dz > rc * rc) continue;
    const idx = (wrap(cz + dz) * N + wrap(cx + dx)) * 2; if (data[idx] < 115) continue;
    // reservoir-sample burst points
    seen++; const wx = (cx + dx + 0.5) * CELL, wz = (cz + dz + 0.5) * CELL;
    if (pts.length < sample) pts.push([wx, wz]); else { const j = (Math.random() * seen) | 0; if (j < sample) pts[j] = [wx, wz]; }
    data[idx] = (data[idx] * keep) | 0;
  }
  dirty = true; return pts;
}

let upT = 0, gcT = 0;
export function updatePaint(dt: number, px: number, pz: number, t: number) {
  paintUniforms.uPaintTime.value = t;
  paintUniforms.uPaintBurst.value = Math.max(0, paintUniforms.uPaintBurst.value - dt * 1.6);
  upT -= dt; if (dirty && upT <= 0) { paintTex.needsUpdate = true; dirty = false; upT = 1 / 30; }
  // forget paint far behind us so the wrapped window never shows stale splats when we come around
  gcT -= dt; if (gcT <= 0) {
    gcT = 1; const pcx = Math.floor(px / CELL), pcz = Math.floor(pz / CELL); const lim = (56 / CELL) | 0; let any = false;
    for (let iz = 0; iz < N; iz++) {
      const dz = Math.abs(((iz - pcz) % N + N + N / 2) % N - N / 2);
      for (let ix = 0; ix < N; ix++) {
        const dx = Math.abs(((ix - pcx) % N + N + N / 2) % N - N / 2);
        if (dx > lim || dz > lim) { const idx = (iz * N + ix) * 2; if (data[idx] | data[idx + 1]) { data[idx] = data[idx + 1] = 0; any = true; } }
      }
    }
    if (any) dirty = true;
  }
}
export function resetPaint() { data.fill(0); dirty = true; stats.gained = 0; stats.total = 0; }

/** Ground shader patch: glossy, thick liquid paint with soft noisy edges, rim shading and a sun glint. */
export function patchGroundForPaint(mat: THREE.Material, sunDir: { value: THREE.Vector3 }) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, paintUniforms, { uSunDir: sunDir });
    sh.vertexShader = 'varying vec3 vPW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvPW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = `uniform sampler2D uPaint; uniform float uPaintScale, uPaintTime, uPaintBurst; uniform vec3 uSunDir; varying vec3 vPW;
float ph(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float pn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(ph(i), ph(i+vec2(1,0)), f.x), mix(ph(i+vec2(0,1)), ph(i+vec2(1,1)), f.x), f.y); }
float pfield(vec2 uv, vec2 w, int ch){ vec2 t = texture2D(uPaint, uv).rg; float n = pn(w*2.3)*0.6 + pn(w*6.1)*0.3 + pn(w*15.0)*0.1; return (ch == 0 ? t.r : t.g) + (n - 0.5) * 0.22; }
float pm0 = 0.0, pm1 = 0.0; vec3 pNrm = vec3(0.0, 1.0, 0.0);
` + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
  {
    vec2 w = vPW.xz; vec2 uv = w * uPaintScale; float e = uPaintScale * 0.25;
    float f0 = pfield(uv, w, 0), f1 = pfield(uv, w, 1);
    pm0 = smoothstep(0.40, 0.50, f0); pm1 = smoothstep(0.40, 0.50, f1);
    // thickness profile -> normal: paint swells near its edge like a real puddle
    float hx = pfield(uv + vec2(e, 0.0), w + vec2(0.25, 0.0), 0) - pfield(uv - vec2(e, 0.0), w - vec2(0.25, 0.0), 0)
             + pfield(uv + vec2(e, 0.0), w + vec2(0.25, 0.0), 1) - pfield(uv - vec2(e, 0.0), w - vec2(0.25, 0.0), 1);
    float hz = pfield(uv + vec2(0.0, e), w + vec2(0.0, 0.25), 0) - pfield(uv - vec2(0.0, e), w - vec2(0.0, 0.25), 0)
             + pfield(uv + vec2(0.0, e), w + vec2(0.0, 0.25), 1) - pfield(uv - vec2(0.0, e), w - vec2(0.0, 0.25), 1);
    float wob = pn(w * 3.0 + uPaintTime * 0.15) - 0.5;
    pNrm = normalize(vec3(-hx * 3.2 + wob * 0.12, 1.0, -hz * 3.2 - wob * 0.08));
    float rim0 = pm0 * (1.0 - smoothstep(0.50, 0.68, f0)), rim1 = pm1 * (1.0 - smoothstep(0.50, 0.68, f1));
    vec3 pink = mix(vec3(0.92, 0.13, 0.46), vec3(1.0, 0.32, 0.62), pn(w * 0.7));
    vec3 vio = mix(vec3(0.07, 0.02, 0.11), vec3(0.15, 0.05, 0.21), pn(w * 0.9));
    // contact shadow just outside the splat makes it sit on the grass
    float ao = smoothstep(0.30, 0.42, max(f0, f1)) * (1.0 - max(pm0, pm1));
    diffuseColor.rgb *= 1.0 - ao * 0.35;
    diffuseColor.rgb = mix(diffuseColor.rgb, pink * (1.0 - rim0 * 0.28), pm0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vio * (1.0 - rim1 * 0.25), pm1);
    diffuseColor.rgb += vec3(1.0, 0.55, 0.8) * pm0 * uPaintBurst * 0.5;
  }`)
      .replace('#include <opaque_fragment>', `{
    float m = max(pm0, pm1);
    if (m > 0.001) {
      vec3 V = normalize(cameraPosition - vPW); vec3 L = normalize(uSunDir); vec3 H = normalize(L + V);
      float nh = max(dot(pNrm, H), 0.0); float nv = max(dot(pNrm, V), 0.0);
      float spec = pow(nh, 90.0) * 2.2 + pow(nh, 18.0) * 0.18;
      float fres = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
      vec3 sky = mix(vec3(1.0, 0.86, 0.93), vec3(0.85, 0.92, 1.0), pNrm.x * 0.5 + 0.5);
      outgoingLight = mix(outgoingLight, sky * 0.85, fres * (0.22 * pm0 + 0.12 * pm1)) + vec3(1.0, 0.97, 0.95) * spec * m;
      outgoingLight += vec3(0.45, 0.2, 0.7) * pm1 * (0.015 + 0.015 * sin(uPaintTime * 2.0 + vPW.x + vPW.z));
    }
  }
  #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'groundPaint';
}

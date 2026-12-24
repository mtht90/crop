import { bytes } from '../core/files';
import * as THREE from 'three';

/**
 * Kill splats. A toroidal 512² grid (0.25 m cells → 128 m window that wraps, so the infinite meadow
 * needs no streaming) holds how thick the splat is in each cell. Splats are stamped with real splat
 * masks (Kenney Splat Pack, CC0); each one lingers for a while and then dries up from its edges.
 * Purely cosmetic: nothing in the game reads it back.
 */
export const N = 512, CELL = 0.25, SPAN = N * CELL;
/** Seconds a splat stays fresh before it starts drying, and how long the drying takes. */
const HOLD = 9, DRY = 2.5;
const data = new Uint8Array(N * N * 2);
const born = new Float32Array(N * N); // game time each cell was last splashed
export const paintTex = new THREE.DataTexture(data, N, N, THREE.RGFormat, THREE.UnsignedByteType);
paintTex.wrapS = paintTex.wrapT = THREE.RepeatWrapping; paintTex.magFilter = paintTex.minFilter = THREE.LinearFilter; paintTex.generateMipmaps = false; paintTex.needsUpdate = true;
export const paintUniforms = { uPaint: { value: paintTex }, uPaintScale: { value: 1 / SPAN }, uPaintTime: { value: 0 } };

// splat masks (12 × 64²) read out of the atlas once
const MS = 64; let masks: Uint8Array[] = [];
export async function loadSplats(url: string) {
  const img = await createImageBitmap(new Blob([await bytes(url)], { type: 'image/webp' }));
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data; masks = [];
  for (let k = 0; k < 12; k++) {
    const m = new Uint8Array(MS * MS), ox = (k % 4) * MS, oy = Math.floor(k / 4) * MS;
    for (let y = 0; y < MS; y++) for (let x = 0; x < MS; x++) m[y * MS + x] = d[((oy + y) * c.width + ox + x) * 4];
    masks.push(m);
  }
}

const wrap = (i: number) => ((i % N) + N) % N;
let dirty = false, now = 0, live = 0;

/** Stamp a splat where an enemy died. */
export function splat(x: number, z: number, radius: number, strength = 1, shape = -1) {
  if (!masks.length) return;
  const m = masks[shape >= 0 ? shape : (Math.random() * masks.length) | 0];
  const rot = Math.random() * Math.PI * 2, cs = Math.cos(rot), sn = Math.sin(rot);
  const rc = Math.ceil(radius / CELL) + 1; const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  for (let dz = -rc; dz <= rc; dz++) for (let dx = -rc; dx <= rc; dx++) {
    const wx = (cx + dx + 0.5) * CELL - x, wz = (cz + dz + 0.5) * CELL - z;
    const u = (wx * cs - wz * sn) / radius, v = (wx * sn + wz * cs) / radius;
    if (u <= -1 || u >= 1 || v <= -1 || v >= 1) continue;
    const mv = m[((v * 0.5 + 0.5) * MS | 0) * MS + ((u * 0.5 + 0.5) * MS | 0)];
    if (mv < 8) continue;
    const c = wrap(cz + dz) * N + wrap(cx + dx);
    data[c * 2] = Math.max(data[c * 2], Math.min(255, mv * strength)); born[c] = now;
  }
  dirty = true; live = now + HOLD + DRY + 0.5;
}

let upT = 0, dryT = 0;
export function updatePaint(dt: number, px: number, pz: number, t: number) {
  now = t; paintUniforms.uPaintTime.value = t;
  // ~8 Hz: old splats thin out, which the shader shows as the puddle shrinking and drying from its edges;
  // cells far behind us are cleared so the wrapped window never shows stale splats when we come around
  dryT -= dt;
  if (dryT <= 0 && now < live) {
    const step = 0.125 - dryT; dryT = 0.125; const dec = (255 / DRY) * step;
    const pcx = Math.floor(px / CELL), pcz = Math.floor(pz / CELL); const lim = (56 / CELL) | 0;
    for (let iz = 0; iz < N; iz++) {
      const far = Math.abs(((iz - pcz) % N + N + N / 2) % N - N / 2) > lim;
      for (let ix = 0, c = iz * N; ix < N; ix++, c++) {
        const v = data[c * 2]; if (!v) continue;
        if (far || Math.abs(((ix - pcx) % N + N + N / 2) % N - N / 2) > lim) data[c * 2] = 0;
        else if (now - born[c] > HOLD) data[c * 2] = Math.max(0, v - dec) | 0;
        else continue;
        dirty = true;
      }
    }
  }
  upT -= dt; if (dirty && upT <= 0) { paintTex.needsUpdate = true; dirty = false; upT = 1 / 30; }
}
export function resetPaint() { data.fill(0); born.fill(0); dirty = true; live = 0; }

/** Ground shader patch: glossy, thick liquid paint with soft noisy edges, rim shading and a sun glint. */
export function patchGroundForPaint(mat: THREE.Material, sunDir: { value: THREE.Vector3 }, floor: { map: { value: THREE.Texture }; k: { value: number }; on: { value: number } }) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, paintUniforms, { uSunDir: sunDir, uFloor: floor.map, uFloorK: floor.k, uFloorOn: floor.on });
    sh.vertexShader = 'varying vec3 vPW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvPW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = `uniform sampler2D uFloor; uniform float uFloorK, uFloorOn; uniform sampler2D uPaint; uniform float uPaintScale, uPaintTime; uniform vec3 uSunDir; varying vec3 vPW;
float ph(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float pn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(ph(i), ph(i+vec2(1,0)), f.x), mix(ph(i+vec2(0,1)), ph(i+vec2(1,1)), f.x), f.y); }
float pfield(vec2 uv, vec2 w){ float n = pn(w*2.3)*0.6 + pn(w*6.1)*0.3 + pn(w*15.0)*0.1; return texture2D(uPaint, uv).r + (n - 0.5) * 0.22; }
float pm0 = 0.0; vec3 pNrm = vec3(0.0, 1.0, 0.0);
` + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
  {
    vec2 w = vPW.xz; { vec2 q = w * uFloorK + 0.5; vec4 fl = texture2D(uFloor, vec2(q.x, 1.0 - q.y)); vec2 ed = smoothstep(0.5, 0.45, abs(q - 0.5)); diffuseColor.rgb = mix(diffuseColor.rgb, fl.rgb, fl.a * uFloorOn * ed.x * ed.y); } vec2 uv = w * uPaintScale; float e = uPaintScale * 0.25;
    float f0 = pfield(uv, w);
    pm0 = smoothstep(0.40, 0.50, f0);
    // thickness profile -> normal: the splat swells near its edge like a real puddle
    float hx = pfield(uv + vec2(e, 0.0), w + vec2(0.25, 0.0)) - pfield(uv - vec2(e, 0.0), w - vec2(0.25, 0.0));
    float hz = pfield(uv + vec2(0.0, e), w + vec2(0.0, 0.25)) - pfield(uv - vec2(0.0, e), w - vec2(0.0, 0.25));
    float wob = pn(w * 3.0 + uPaintTime * 0.15) - 0.5;
    pNrm = normalize(vec3(-hx * 3.2 + wob * 0.12, 1.0, -hz * 3.2 - wob * 0.08));
    float rim0 = pm0 * (1.0 - smoothstep(0.50, 0.68, f0));
    vec3 pink = mix(vec3(0.92, 0.13, 0.46), vec3(1.0, 0.32, 0.62), pn(w * 0.7));
    // contact shadow just outside the splat makes it sit on the grass
    float ao = smoothstep(0.30, 0.42, f0) * (1.0 - pm0);
    diffuseColor.rgb *= 1.0 - ao * 0.35;
    diffuseColor.rgb = mix(diffuseColor.rgb, pink * (1.0 - rim0 * 0.28), pm0);
  }`)
      .replace('#include <opaque_fragment>', `{
    float m = pm0;
    if (m > 0.001) {
      vec3 V = normalize(cameraPosition - vPW); vec3 L = normalize(uSunDir); vec3 H = normalize(L + V);
      float nh = max(dot(pNrm, H), 0.0); float nv = max(dot(pNrm, V), 0.0);
      float spec = pow(nh, 90.0) * 2.2 + pow(nh, 18.0) * 0.18;
      float fres = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
      vec3 sky = mix(vec3(1.0, 0.86, 0.93), vec3(0.85, 0.92, 1.0), pNrm.x * 0.5 + 0.5);
      outgoingLight = mix(outgoingLight, sky * 0.85, fres * 0.22 * pm0) + vec3(1.0, 0.97, 0.95) * spec * m;
    }
  }
  #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'groundPaint';
}

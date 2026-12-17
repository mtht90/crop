// 実写テクスチャ(Poly Haven の CC0 素材)を、UV なしで世界座標から貼る。
//
// Blender で焼いた頂点カラー(色 × 陰影)はそのまま残し、テクスチャは
// 「平均の色で割った細かい模様」と「法線マップの凹凸」だけを掛け合わせる。
// 貼り方は三面投影(X・Y・Z の 3 方向から投影して、面の向きで混ぜる)。
// 同じ模様の繰り返しが目立たないよう、7 倍の大きさでもう一度引いて少し混ぜる。

import * as THREE from 'three';

export type TexSet = { diff: THREE.Texture; nor: THREE.Texture; mean: THREE.Vector3 };

const loader = new THREE.TextureLoader();
const cache = new Map<string, Promise<TexSet>>();
let maxAniso = 8;

export function setAnisotropy(n: number) {
  maxAniso = n;
}

/** 画像の平均の色(線形)を測る */
function meanColor(img: HTMLImageElement | ImageBitmap): THREE.Vector3 {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img as CanvasImageSource, 0, 0, 64, 64);
  const d = g.getImageData(0, 0, 64, 64).data;
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  let r = 0, gg = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) {
    r += lin(d[i]);
    gg += lin(d[i + 1]);
    b += lin(d[i + 2]);
  }
  const n = d.length / 4;
  return new THREE.Vector3(r / n, gg / n, b / n);
}

export function loadTex(id: string): Promise<TexSet> {
  let p = cache.get(id);
  if (!p) {
    p = Promise.all([
      loader.loadAsync(`tex/${id}_diff.jpg`),
      loader.loadAsync(`tex/${id}_nor.jpg`),
    ]).then(([diff, nor]) => {
      for (const t of [diff, nor]) {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = maxAniso;
        t.generateMipmaps = true;
        t.minFilter = THREE.LinearMipmapLinearFilter;
      }
      diff.colorSpace = THREE.SRGBColorSpace;
      nor.colorSpace = THREE.NoColorSpace;
      return { diff, nor, mean: meanColor(diff.image as HTMLImageElement) };
    });
    cache.set(id, p);
  }
  return p;
}

// ---------------------------------------------------------------- シェーダーの部品

const COMMON_VERT = /* glsl */ `
varying vec3 vWPos;
varying vec3 vWNrm;
`;

const WORLD_VERT = /* glsl */ `
{
  mat4 mm = modelMatrix;
  #ifdef USE_INSTANCING
    mm = modelMatrix * instanceMatrix;
  #endif
  vWPos = (mm * vec4(transformed, 1.0)).xyz;
  vWNrm = normalize(mat3(mm) * objectNormal);
}
`;

const COMMON_FRAG = /* glsl */ `
varying vec3 vWPos;
varying vec3 vWNrm;
vec3 triW(vec3 n) {
  vec3 w = pow(abs(n), vec3(6.0));
  return w / max(1e-4, w.x + w.y + w.z);
}
vec3 triTex(sampler2D t, vec3 p, vec3 w) {
  return texture2D(t, p.zy).rgb * w.x + texture2D(t, p.xz).rgb * w.y + texture2D(t, p.xy).rgb * w.z;
}
// 法線マップを三面投影で混ぜる(ホワイトアウト合成)。結果は世界座標の法線
vec3 triNormal(sampler2D t, vec3 p, vec3 w, vec3 N, float s) {
  vec3 nx = texture2D(t, p.zy).xyz * 2.0 - 1.0;
  vec3 ny = texture2D(t, p.xz).xyz * 2.0 - 1.0;
  vec3 nz = texture2D(t, p.xy).xyz * 2.0 - 1.0;
  nx = vec3(nx.xy * s + N.zy, abs(nx.z) * N.x);
  ny = vec3(ny.xy * s + N.xz, abs(ny.z) * N.y);
  nz = vec3(nz.xy * s + N.xy, abs(nz.z) * N.z);
  return normalize(nx.zyx * w.x + ny.xzy * w.y + nz.xyz * w.z);
}
vec3 detailOf(vec3 c, vec3 mean, float chroma) {
  vec3 d = c / max(mean, vec3(1e-3));
  float l = dot(d, vec3(0.299, 0.587, 0.114));
  return clamp(mix(vec3(l), d, chroma), 0.15, 2.6);
}
`;

export type DetailOpts = {
  tex: TexSet;
  scale: number; // 1 枚の模様が何 m か
  chroma?: number; // テクスチャ自身の色をどれだけ残すか(0 = 明暗だけ)
  normal?: number; // 凹凸の強さ
  glow?: boolean; // 頂点カラーで発光を色づけする(夜のエッフェル塔)
};

/** 建物や岩など:三面投影でテクスチャを貼る */
export function patchDetail(mat: THREE.MeshStandardMaterial, o: DetailOpts) {
  const uniforms = {
    uDiff: { value: o.tex.diff },
    uNor: { value: o.tex.nor },
    uMean: { value: o.tex.mean },
    uScale: { value: o.scale },
    uChroma: { value: o.chroma ?? 0.35 },
    uNStr: { value: o.normal ?? 0.8 },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + COMMON_VERT)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n' + WORLD_VERT);
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uDiff; uniform sampler2D uNor; uniform vec3 uMean;
uniform float uScale; uniform float uChroma; uniform float uNStr;
${COMMON_FRAG}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec3 tw = triW(normalize(vWNrm));
  vec3 P = vWPos / uScale;
  vec3 a = triTex(uDiff, P, tw);
  vec3 b = triTex(uDiff, P * 0.137 + 0.31, tw);
  diffuseColor.rgb *= detailOf(mix(a, b, 0.32), uMean, uChroma);
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  vec3 Nw = normalize(vWNrm) * faceDirection;
  vec3 tw = triW(Nw);
  vec3 Np = triNormal(uNor, vWPos / uScale, tw, Nw, uNStr);
  // 遠くは凹凸を弱めてちらつきを抑える
  float fade = clamp(1.0 - length(vWPos - cameraPosition) / (uScale * 160.0), 0.0, 1.0);
  Np = normalize(mix(Nw, Np, fade));
  normal = normalize((viewMatrix * vec4(Np, 0.0)).xyz);
}`,
      );
    if (o.glow) {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n totalEmissiveRadiance *= vColor.rgb * 3.2;',
      );
    }
  };
  mat.customProgramCacheKey = () => `detail-${o.glow ? 1 : 0}`;
  mat.needsUpdate = true;
}

export type TerrainOpts = {
  grass: TexSet; grassScale: number;
  rock: TexSet; rockScale: number;
  sand: TexSet; sandScale: number;
  snow: TexSet; snowScale: number;
  near: TexSet; nearScale: number;
};

/**
 * 地面:頂点カラー(Blender で塗った草・岩・砂・雪)を見て 4 種の航空写真の模様を混ぜ、
 * 近くでは足もとの細かい模様(草の葉など)を重ねる。急な斜面は岩の三面投影。
 */
export function patchTerrain(mat: THREE.MeshStandardMaterial, o: TerrainOpts) {
  const u = {
    tG: { value: o.grass.diff }, nG: { value: o.grass.nor }, mG: { value: o.grass.mean }, sG: { value: o.grassScale },
    tR: { value: o.rock.diff }, nR: { value: o.rock.nor }, mR: { value: o.rock.mean }, sR: { value: o.rockScale },
    tS: { value: o.sand.diff }, nS: { value: o.sand.nor }, mS: { value: o.sand.mean }, sS: { value: o.sandScale },
    tW: { value: o.snow.diff }, mW: { value: o.snow.mean }, sW: { value: o.snowScale },
    tN: { value: o.near.diff }, nN: { value: o.near.nor }, mN: { value: o.near.mean }, sN: { value: o.nearScale },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + COMMON_VERT)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n' + WORLD_VERT);
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D tG, nG, tR, nR, tS, nS, tW, tN, nN;
uniform vec3 mG, mR, mS, mW, mN;
uniform float sG, sR, sS, sW, sN;
${COMMON_FRAG}
vec4 terrainW(vec3 c, vec3 N) {
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float sat = (mx - mn) / max(mx, 1e-3);
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  float snow = smoothstep(0.45, 0.7, lum) * (1.0 - smoothstep(0.08, 0.2, sat));
  float grass = smoothstep(0.0, 0.03, c.g - max(c.r * 0.92, c.b));
  float sand = smoothstep(0.25, 0.45, sat) * smoothstep(0.08, 0.25, lum) * (1.0 - grass);
  float rock = clamp(1.0 - smoothstep(0.6, 0.85, N.y) + (1.0 - sat) * 0.35, 0.0, 1.0) * (1.0 - snow);
  vec4 w = vec4(grass, rock, sand, snow) + 0.02;
  return w / (w.x + w.y + w.z + w.w);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec3 Nw = normalize(vWNrm);
  vec4 w = terrainW(vColor.rgb, Nw);
  vec3 tw = triW(Nw);
  vec2 xz = vWPos.xz;
  vec3 g = detailOf(mix(texture2D(tG, xz / sG).rgb, texture2D(tG, xz / (sG * 7.1) + 0.3).rgb, 0.35), mG, 0.25);
  vec3 r = detailOf(triTex(tR, vWPos / sR, tw), mR, 0.25);
  vec3 s = detailOf(mix(texture2D(tS, xz / sS).rgb, texture2D(tS, xz / (sS * 6.3) + 0.7).rgb, 0.4), mS, 0.2);
  vec3 sn = detailOf(texture2D(tW, xz / sW).rgb, mW, 0.0);
  vec3 det = g * w.x + r * w.y + s * w.z + sn * w.w;
  float dist = length(vWPos - cameraPosition);
  float nearK = 1.0 - smoothstep(60.0, 260.0, dist);
  vec3 nd = detailOf(texture2D(tN, xz / sN).rgb, mN, 0.2);
  det *= mix(vec3(1.0), nd, nearK * (w.x + w.z) * 0.8);
  diffuseColor.rgb *= det;
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  vec3 Nw = normalize(vWNrm);
  vec4 w = terrainW(vColor.rgb, Nw);
  vec3 tw = triW(Nw);
  vec3 nR3 = triNormal(nR, vWPos / sR, tw, Nw, 1.0);
  vec3 tnG = texture2D(nG, vWPos.xz / sG).xyz * 2.0 - 1.0;
  vec3 tnS = texture2D(nS, vWPos.xz / sS).xyz * 2.0 - 1.0;
  vec2 flat2 = tnG.xy * w.x + tnS.xy * w.z;
  vec3 Np = normalize(Nw + vec3(flat2.x, 0.0, flat2.y) * 0.9);
  Np = normalize(mix(Np, nR3, w.y));
  normal = normalize((viewMatrix * vec4(Np, 0.0)).xyz);
}`,
      );
  };
  mat.customProgramCacheKey = () => 'terrain';
  mat.needsUpdate = true;
}

/** 水面の細かい波の法線(繰り返し模様になるよう三角関数を重ねて描く) */
export function makeWaterNormals(size = 256): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const img = g.createImageData(size, size);
  const waves: [number, number, number, number][] = [];
  const rnd = mulberry(11);
  for (let i = 0; i < 24; i++) {
    const kx = Math.round((rnd() * 2 - 1) * 9);
    const ky = Math.round((rnd() * 2 - 1) * 9);
    if (kx === 0 && ky === 0) continue;
    waves.push([kx, ky, rnd() * Math.PI * 2, 1 / Math.hypot(kx, ky)]);
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let dx = 0, dy = 0;
      for (const [kx, ky, ph, a] of waves) {
        const t = ((kx * x + ky * y) / size) * Math.PI * 2 + ph;
        const cc = Math.cos(t) * a;
        dx += cc * kx;
        dy += cc * ky;
      }
      const n = new THREE.Vector3(-dx * 0.08, -dy * 0.08, 1).normalize();
      const i = (y * size + x) * 4;
      img.data[i] = (n.x * 0.5 + 0.5) * 255;
      img.data[i + 1] = (n.y * 0.5 + 0.5) * 255;
      img.data[i + 2] = (n.z * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function mulberry(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

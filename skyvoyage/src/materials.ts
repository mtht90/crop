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
  facade?: FacadeStyle; // 街の建物:UV(m 単位)から窓・枠・雨戸・バルコニーを描く
};

/** 街並みの窓割り(Blender 側の lib.FACADE と同じ値) */
export type FacadeStyle = {
  gf: number; fl: number; bay: number; sill: number; // 1 階の高さ・階高・窓の間隔・窓台の高さ
  ww: number; wh: number; // 窓の幅・高さ
  shut: number; shutCol: string; // 雨戸(0/1)と色
  balc: number; // 0 なし / 1 パリ(2・5 階に通しのバルコニー)/ 2 ところどころ
  shop: number; // 1 階を店にする
  lit: number; // 夜に灯る窓の割合
  ribbon: number; // 1 = 横長の連窓(高層ビル)
  pediment: number; // 窓の上の飾り(石の庇)
  night?: number; // 0〜1 夜の明るさ(ブラウザ側で決める)
};

// 窓割り:color_fragment の中で計算し、あとの粗さ・法線・発光でも使う
const FACADE_FRAG = /* glsl */ `
uniform vec4 fA; // gf, fl, bay, sill
uniform vec4 fB; // ww, wh, shut, balc
uniform vec4 fC; // shop, lit, ribbon, night
uniform vec3 fShut;
uniform float fPed;
varying vec2 vFUv;
float fh21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
// 箱の内側なら 1(画素の大きさでなめらかに)
float fbox(vec2 q, vec4 r, float px) {
  vec2 a = clamp((q - r.xz) / px + 0.5, 0.0, 1.0);
  vec2 b = clamp((r.yw - q) / px + 0.5, 0.0, 1.0);
  return a.x * a.y * b.x * b.y;
}
`;

const FACADE_COLOR = /* glsl */ `
float fGlass = 0.0;
vec3 fEmit = vec3(0.0);
{
  vec2 U = vFUv;
  float vert = 1.0 - smoothstep(0.35, 0.6, abs(vWNrm.y));
  if (U.y > -30.0 && vert > 0.0) {
    float seed = dot(floor(vColor.rgb * 255.0 + 0.5), vec3(0.913, 0.473, 0.131));
    float gf = fA.x, fl = fA.y, bay = fA.z, sill = fA.w;
    float ww = fB.x, wh = fB.y;
    vec3 wallC = diffuseColor.rgb;
    vec3 col = wallC;
    float glass = 0.0;
    float lit = 0.0;
    float px = max(max(fwidth(U.x), fwidth(U.y)), 0.02);
    float bx = floor(U.x / bay);
    float cx = U.x - bx * bay;
    vec3 glassC = vec3(0.035, 0.04, 0.05);
    vec3 frameC = mix(wallC, vec3(0.78, 0.76, 0.72), 0.55);
    float cover = 0.0; // 遠くで混ぜる平均の窓の割合
    if (U.y < 0.0) {
      // 地面の下
    } else if (U.y < gf) {
      // 1 階:石積みの目地と、店の窓
      float rust = smoothstep(0.0, px * 1.5, abs(fract(U.y / 0.55) - 0.5) * 0.55 - 0.255);
      col *= mix(0.86, 1.0, rust) * 0.94;
      if (fC.x > 0.5) {
        float h = fh21(vec2(bx * 3.1, seed));
        float y1 = gf - 0.85;
        vec4 r = h < 0.18 ? vec4(-1.0) : h < 0.4 ? vec4(bay * 0.5 - 0.65, bay * 0.5 + 0.65, 0.0, y1 - 0.4)
                                                    : vec4(0.35, bay - 0.35, 0.25, y1);
        float inS = h < 0.18 ? 0.0 : fbox(vec2(cx, U.y), r, px);
        float fr = fbox(vec2(cx, U.y), r + vec4(-0.1, 0.1, -0.05, 0.1), px) - inS;
        vec3 shopC = h < 0.4 ? vec3(0.09, 0.06, 0.04) : mix(glassC, vec3(0.16, 0.14, 0.11), 0.5);
        // 看板の帯
        float sign = fbox(vec2(cx, U.y), vec4(0.2, bay - 0.2, y1 + 0.08, y1 + 0.58), px) * step(0.55, h);
        vec3 signC = 0.5 + 0.5 * cos(6.2831 * (fh21(vec2(seed, bx)) + vec3(0.0, 0.33, 0.67)));
        col = mix(col, signC * 0.35 + 0.08, sign * 0.85);
        col = mix(col, vec3(0.12), fr);
        col = mix(col, shopC, inS);
        glass = inS * step(0.4, h);
        lit = inS * step(0.4, h) * 1.6;
        cover = 0.35;
      }
      // 1 階の上の帯(張り出し)
      float band = fbox(vec2(cx, U.y), vec4(-9.0, 99.0, gf - 0.32, gf), px);
      col = mix(col, wallC * 1.12, band);
      col *= 1.0 - 0.35 * fbox(vec2(cx, U.y), vec4(-9.0, 99.0, gf - 0.42, gf - 0.32), px);
    } else {
      float fy = U.y - gf;
      float fi = floor(fy / fl);
      float cy = fy - fi * fl;
      if (fC.z > 0.5) { ww = bay - 0.32; wh = fl - 1.05; }
      float x0 = (bay - ww) * 0.5, x1 = x0 + ww, y0 = sill, y1 = sill + wh;
      float h = fh21(vec2(bx * 1.7 + fi * 13.1, seed));
      float h2 = fh21(vec2(bx * 5.3 - fi * 2.9, seed + 7.0));
      vec2 q = vec2(cx, cy);
      float inW = fbox(q, vec4(x0, x1, y0, y1), px);
      float fr = fbox(q, vec4(x0 - 0.13, x1 + 0.13, y0 - 0.1, y1 + 0.1), px) - inW;
      // 窓の中:ガラス・桟・奥の暗がり・カーテン
      vec2 w = (q - vec2(x0, y0)) / vec2(ww, wh);
      vec3 inside = glassC * (0.8 + 0.6 * h2);
      float curtain = step(0.45, h) * (1.0 - smoothstep(0.0, 0.03, abs(w.x - 0.5) - 0.5 + 0.18 + 0.2 * h2));
      inside = mix(inside, vec3(0.42, 0.38, 0.31) * (0.6 + 0.5 * h2), curtain * 0.8);
      inside *= mix(0.55, 1.0, smoothstep(0.0, 0.25, 1.0 - w.y)); // 上の枠の影
      float mull = 0.0;
      if (fC.z < 0.5) {
        mull = max(mull, 1.0 - smoothstep(0.0, px + 0.02, abs(w.x - 0.5) * ww - 0.03));
        mull = max(mull, 1.0 - smoothstep(0.0, px + 0.02, abs(w.y - 0.72) * wh - 0.03));
      } else {
        mull = 1.0 - smoothstep(0.0, px + 0.02, abs(fract(w.x * ww / 1.5) - 0.5) * 1.5 - 0.72);
      }
      vec3 winC = mix(inside, frameC * 0.9, mull);
      col = mix(col, frameC, fr);
      // 窓台と窓の上の庇
      float sillB = fbox(q, vec4(x0 - 0.28, x1 + 0.28, y0 - 0.24, y0 - 0.1), px);
      col = mix(col, wallC * 1.15, sillB);
      col *= 1.0 - 0.3 * fbox(q, vec4(x0 - 0.28, x1 + 0.28, y0 - 0.34, y0 - 0.24), px);
      if (fPed > 0.5) {
        float ped = fbox(q, vec4(x0 - 0.3, x1 + 0.3, y1 + 0.1, y1 + 0.34), px);
        col = mix(col, wallC * 1.18, ped);
        col *= 1.0 - 0.25 * fbox(q, vec4(x0 - 0.3, x1 + 0.3, y1 + 0.02, y1 + 0.1), px);
      }
      col = mix(col, winC, inW);
      glass = inW * (1.0 - mull);
      lit = inW * (1.0 - mull) * (1.0 - curtain * 0.4);
      // 雨戸(よろい戸)
      if (fB.z > 0.5) {
        float closed = step(h2, 0.28);
        vec4 L = closed > 0.5 ? vec4(x0, x0 + ww * 0.5, y0, y1) : vec4(x0 - ww * 0.5 - 0.02, x0 - 0.02, y0, y1);
        vec4 R = closed > 0.5 ? vec4(x0 + ww * 0.5, x1, y0, y1) : vec4(x1 + 0.02, x1 + ww * 0.5 + 0.02, y0, y1);
        float sh = max(fbox(q, L, px), fbox(q, R, px));
        float slat = mix(0.78, 1.0, smoothstep(0.0, px * 2.0, abs(fract(cy / 0.085) - 0.5) - 0.15));
        vec3 sc = fShut * (0.75 + 0.5 * fh21(vec2(seed, 3.0))) * slat;
        col = mix(col, sc, sh);
        glass *= 1.0 - sh;
        lit *= 1.0 - sh;
      }
      // バルコニーの鉄の手すり
      float balc = 0.0;
      if (fB.w > 0.5) {
        float cont = fB.w < 1.5 ? step(abs(fi - 1.0), 0.1) + step(abs(fi - 4.0), 0.1) : 0.0;
        float each = fB.w > 1.5 ? step(0.72, fh21(vec2(bx * 7.7 + fi, seed + 3.0))) : 0.0;
        float bw = cont > 0.5 ? 99.0 : 0.0;
        vec4 br = each > 0.5 ? vec4(x0 - 0.35, x1 + 0.35, y0 - 0.15, y0 + 0.95) : vec4(-bw, bw, y0 - 0.15, y0 + 0.95);
        float inB = (cont + each) > 0.5 ? fbox(q, br, px) : 0.0;
        float bars = 1.0 - smoothstep(0.0, px * 1.2, abs(fract(U.x / 0.13) - 0.5) * 0.13 - 0.022);
        float rail = fbox(q, vec4(-99.0, 99.0, y0 + 0.86, y0 + 0.95), px) + fbox(q, vec4(-99.0, 99.0, y0 + 0.05, y0 + 0.12), px);
        float iron = inB * clamp(bars + rail, 0.0, 1.0);
        float slab = (cont + each) > 0.5 ? fbox(q, vec4(br.x, br.y, y0 - 0.32, y0 - 0.12), px) : 0.0;
        col = mix(col, wallC * 1.15, slab);
        col *= 1.0 - 0.35 * ((cont + each) > 0.5 ? fbox(q, vec4(br.x, br.y, y0 - 0.5, y0 - 0.32), px) : 0.0);
        col = mix(col, vec3(0.03, 0.03, 0.035), iron * 0.92);
        glass *= 1.0 - iron;
      }
      // 階ごとの水平の帯
      float course = fbox(q, vec4(-99.0, 99.0, 0.0, 0.14), px);
      col = mix(col, wallC * 1.1, course);
      col *= 1.0 - 0.25 * fbox(q, vec4(-99.0, 99.0, fl - 0.05, fl), px);
      cover = ww * wh / (bay * fl);
      lit *= step(h, fC.y);
      if (fC.z > 0.5) lit *= step(h2, 0.75);
    }
    // 遠くは模様を平均の色に
    float far = smoothstep(0.35, 1.1, px);
    vec3 avg = mix(wallC, glassC * 1.6, cover * 0.85);
    col = mix(col, avg, far);
    glass *= 1.0 - far;
    diffuseColor.rgb = mix(wallC, col, vert);
    fGlass = glass * vert;
    vec3 warm = vec3(1.0, 0.62, 0.3) * (0.7 + 0.6 * fh21(vec2(seed, bx * 0.37)));
    fEmit = warm * lit * vert * fC.w * mix(1.0, 0.45, far) * 1.6;
  }
}
`;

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
  const f = o.facade;
  const fu = f
    ? {
        fA: { value: new THREE.Vector4(f.gf, f.fl, f.bay, f.sill) },
        fB: { value: new THREE.Vector4(f.ww, f.wh, f.shut, f.balc) },
        fC: { value: new THREE.Vector4(f.shop, f.lit, f.ribbon, f.night ?? 0) },
        fShut: { value: new THREE.Color(f.shutCol) },
        fPed: { value: f.pediment },
      }
    : {};
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms, fu);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + COMMON_VERT + (f ? 'varying vec2 vFUv;' : ''))
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n' + WORLD_VERT + (f ? 'vFUv = vec2(uv.x, 1.0 - uv.y);' : ''));
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uDiff; uniform sampler2D uNor; uniform vec3 uMean;
uniform float uScale; uniform float uChroma; uniform float uNStr;
${COMMON_FRAG}
${f ? FACADE_FRAG : ''}`,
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
}
${f ? FACADE_COLOR : ''}`,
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
  ${f ? 'Np = normalize(mix(Np, Nw, fGlass));' : ''}
  normal = normalize((viewMatrix * vec4(Np, 0.0)).xyz);
}`,
      );
    if (f) {
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.06, fGlass);',
        )
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n totalEmissiveRadiance += fEmit;',
        );
    }
    if (o.glow) {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n totalEmissiveRadiance *= vColor.rgb * 3.2;',
      );
    }
  };
  mat.customProgramCacheKey = () => `detail-${o.glow ? 1 : 0}-${f ? 1 : 0}`;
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

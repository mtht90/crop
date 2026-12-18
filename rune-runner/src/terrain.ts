// 地形: 道の帯ではなく、起伏のある野原。両側は崖や丘になり、ときどき海へ落ちる切り立った縁になる。
// 高さは「横位置 x」と「走った距離 s」から決まる式で、CPU(物の置き場所)と GPU(描画)で同じ式を使う
import * as THREE from 'three';
import { applyBend } from './bend';

/** 遺跡 300m → 村 300m → 洞窟 260m を繰り返す */
export const CYCLE_LEN = 860;
const V0 = 300, V1 = 600, C1 = 860;
export type Biome = 'ruins' | 'village' | 'cave';
const mod = (s: number) => ((s % CYCLE_LEN) + CYCLE_LEN) % CYCLE_LEN;
const ss = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const win = (r: number, a: number, b: number, e: number) => Math.min(ss(a - e, a + e, r), 1 - ss(b - e, b + e, r));
export function biomeAt(s: number): Biome {
  const r = mod(s);
  return r < V0 ? 'ruins' : r < V1 ? 'village' : 'cave';
}
export const villageW = (s: number) => win(mod(s), V0, V1, 18);
export const caveW = (s: number) => {
  const r = mod(s);
  return Math.max(win(r, V1, C1, 10), win(r + CYCLE_LEN, V1, C1, 10));
};

/** 地面の高さ。x: 横, s: 走った距離(奥ほど大きい) */
export function heightAt(x: number, s: number) {
  const v = villageW(s), c = caveW(s);
  const sin = Math.sin;
  const ax = Math.abs(x), sd = x >= 0 ? 1 : -1;
  let W = 8.5 + 4 * sin(s * 0.013 + 1) + 2.5 * sin(s * 0.031 + sd * 1.3);
  W = Math.max(W, 6.5) + v * 5;
  let C = 7 + 3.5 * sin(s * 0.021 + sd * 2) + 2.5 * sin(s * 0.047 + sd);
  const drop = ss(0.5, 0.75, sin(s * 0.0093 + sd * 1.7 + 0.4));
  C = C + (-22 - C) * drop;
  C *= (1 - 0.6 * v) * (1 - c);
  const rough = sin(x * 0.31 + s * 0.17) * 0.9 + sin(x * 0.13 - s * 0.23 + 1.7) * 1.1 + sin(x * 0.57 + s * 0.41 + 0.3) * 0.4;
  const t = ss(W, W + 8, ax);
  const bumps = (sin(x * 0.45 + s * 0.21) + sin(x * 0.23 - s * 0.37 + 2)) * 0.35 * ss(4.8, 7.5, ax);
  return t * (C + rough * 1.4 * (1 - c)) + (1 - t) * bumps * (1 - c);
}

const GLSL = /* glsl */ `
uniform float uDist;
varying float vS; varying float vX; varying float vH; varying float vNy; varying float vVil; varying float vCave;
float tMod(float s){ return mod(s, ${CYCLE_LEN.toFixed(1)}); }
float tWin(float r, float a, float b, float e){ return min(smoothstep(a - e, a + e, r), 1.0 - smoothstep(b - e, b + e, r)); }
float tVil(float s){ return tWin(tMod(s), ${V0.toFixed(1)}, ${V1.toFixed(1)}, 18.0); }
float tCave(float s){ float r = tMod(s); return max(tWin(r, ${V1.toFixed(1)}, ${C1.toFixed(1)}, 10.0), tWin(r + ${CYCLE_LEN.toFixed(1)}, ${V1.toFixed(1)}, ${C1.toFixed(1)}, 10.0)); }
float tH(float x, float s){
  float v = tVil(s), c = tCave(s);
  float ax = abs(x), sd = x >= 0.0 ? 1.0 : -1.0;
  float W = 8.5 + 4.0 * sin(s * 0.013 + 1.0) + 2.5 * sin(s * 0.031 + sd * 1.3);
  W = max(W, 6.5) + v * 5.0;
  float C = 7.0 + 3.5 * sin(s * 0.021 + sd * 2.0) + 2.5 * sin(s * 0.047 + sd);
  float drop = smoothstep(0.5, 0.75, sin(s * 0.0093 + sd * 1.7 + 0.4));
  C = C + (-22.0 - C) * drop;
  C *= (1.0 - 0.6 * v) * (1.0 - c);
  float rough = sin(x * 0.31 + s * 0.17) * 0.9 + sin(x * 0.13 - s * 0.23 + 1.7) * 1.1 + sin(x * 0.57 + s * 0.41 + 0.3) * 0.4;
  float t = smoothstep(W, W + 8.0, ax);
  float bumps = (sin(x * 0.45 + s * 0.21) + sin(x * 0.23 - s * 0.37 + 2.0)) * 0.35 * smoothstep(4.8, 7.5, ax);
  return t * (C + rough * 1.4 * (1.0 - c)) + (1.0 - t) * bumps * (1.0 - c);
}
`;

export interface TerrainTex {
  grass: THREE.Texture; grassN: THREE.Texture;
  pave: THREE.Texture; paveN: THREE.Texture;
  rock: THREE.Texture; rockN: THREE.Texture;
}

export function makeTerrain(tx: TerrainTex) {
  const W = 110, Z0 = 16, Z1 = -160;
  const g = new THREE.PlaneGeometry(W, Z0 - Z1, 80, 120);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0, (Z0 + Z1) / 2);
  for (const t of Object.values(tx)) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  const uDist = { value: 0 };
  const uTint = { value: new THREE.Color(1, 1, 1) };
  const mat = new THREE.MeshStandardMaterial({ map: tx.grass, normalMap: tx.grassN, roughness: 1, metalness: 0, color: 0xb0a47e });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uDist = uDist;
    sh.uniforms.uTint = uTint;
    sh.uniforms.tPave = { value: tx.pave };
    sh.uniforms.tPaveN = { value: tx.paveN };
    sh.uniforms.tRock = { value: tx.rock };
    sh.uniforms.tRockN = { value: tx.rockN };
    sh.vertexShader = GLSL + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `
        float tS = uDist - position.z;
        float tHt = tH(position.x, tS);
        float e = 0.6;
        float dx = (tH(position.x + e, tS) - tH(position.x - e, tS)) / (2.0 * e);
        float ds = (tH(position.x, tS + e) - tH(position.x, tS - e)) / (2.0 * e);
        vec3 objectNormal = normalize(vec3(-dx, 1.0, ds));
        vS = tS; vX = position.x; vH = tHt; vNy = objectNormal.y; vVil = tVil(tS); vCave = tCave(tS);
        #ifdef USE_TANGENT
        vec3 objectTangent = vec3(tangent.xyz);
        #endif`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y += tHt;');
    applyBend(sh);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tPave, tPaveN, tRock, tRockN; uniform vec3 uTint;
        varying float vS; varying float vX; varying float vH; varying float vNy; varying float vVil; varying float vCave;`)
      .replace('#include <map_fragment>', `
        vec2 uG = vec2(vX, vS) / 3.4;
        vec2 uP = vec2(vX, vS) / 2.6;
        vec2 uR = vec2(vX + vS * 0.3, vS + vH * 1.4) / 5.0;
        // 崩れた古い石畳: 真ん中あたりに、ところどころ途切れながら残る(村では広場のように広がる)
        float meander = vX + 0.9 * sin(vS * 0.05);
        float pz = sin(vS * 0.07) + 0.6 * sin(vS * 0.19 + 1.0) + 0.5 * sin(vX * 0.9 + vS * 0.33) + 0.15 + vVil * 2.5;
        float pathW = (1.0 - smoothstep(2.2 + vVil * 5.0, 4.0 + vVil * 6.0, abs(meander))) * smoothstep(-0.1, 0.35, pz);
        pathW *= 1.0 - vCave;
        float rockW = max(smoothstep(0.82, 0.62, vNy), smoothstep(-1.5, -4.0, vH));
        rockW = max(rockW, vCave * 0.85);
        vec4 cg = texture2D(map, uG);
        // 草に濃淡と土のまだら
        float mott = 0.5 + 0.5 * sin(vX * 0.21 + vS * 0.13) * sin(vX * 0.11 - vS * 0.17 + 2.0);
        cg.rgb *= mix(vec3(1.05, 1.0, 0.85), vec3(0.85, 0.72, 0.55), mott * 0.7);
        vec4 cp = texture2D(tPave, uP) * vec4(1.25, 1.08, 1.0, 1.0);
        vec4 cr = texture2D(tRock, uR) * vec4(0.95, 0.9, 0.95, 1.0);
        vec4 tcol = mix(mix(cg, cp, pathW), cr, rockW);
        diffuseColor *= tcol * vec4(uTint, 1.0);`)
      .replace('#include <normal_fragment_maps>', `
        vec3 mapN = mix(mix(texture2D(normalMap, uG).xyz, texture2D(tPaveN, uP).xyz, pathW), texture2D(tRockN, uR).xyz, rockW) * 2.0 - 1.0;
        mapN.xy *= normalScale;
        normal = normalize(tbn * mapN);`);
  };
  mat.customProgramCacheKey = () => 'terrain';
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return { mesh, uDist, uTint, mat };
}

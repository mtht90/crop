// 曲がる世界: 頂点をカメラからの距離の2乗でずらし、道がカーブしたり坂になったりして見えるようにする。
// 当たり判定や移動はまっすぐのまま、見た目だけを曲げる(走り続けるゲームでよく使われるやり方)
import * as THREE from 'three';

/** x: 左右, y: 上下(1m 先あたりのずれ / 距離の2乗) */
export const BEND = { value: new THREE.Vector2() };
const NEAR = 3; // ここより手前(手元の銃など)は曲げない

const CODE = /* glsl */ `#include <project_vertex>
  { float bd = max(0.0, -mvPosition.z - ${NEAR.toFixed(1)}); mvPosition.xy += uBend * bd * bd; gl_Position = projectionMatrix * mvPosition; }`;

export function applyBend(sh: THREE.WebGLProgramParametersWithUniforms) {
  if (!sh.vertexShader.includes('#include <project_vertex>')) return;
  sh.uniforms.uBend = BEND;
  sh.vertexShader = 'uniform vec2 uBend;\n' + sh.vertexShader.replace('#include <project_vertex>', CODE);
}

/** すべての材質に曲げを入れる(影を描くための材質は除く: 影はまっすぐの位置で計算する。材質の userData.noBend でも外せる) */
export function installBend() {
  const proto = THREE.Material.prototype as THREE.Material & { isMeshDepthMaterial?: boolean; isMeshDistanceMaterial?: boolean };
  proto.onBeforeCompile = function (this: typeof proto, sh: THREE.WebGLProgramParametersWithUniforms) {
    if (this.isMeshDepthMaterial || this.isMeshDistanceMaterial || this.userData.noBend) return;
    applyBend(sh);
  };
}

/** 粒子など自前のシェーダー用(mv はビュー座標の vec4) */
export const BEND_GLSL = `{ float bd = max(0.0, -mv.z - ${NEAR.toFixed(1)}); mv.xy += uBend * bd * bd; }`;

/** CPU 側で画面位置を求めるとき(照準や数字)にも同じ曲げをかける */
export function projectBent(v: THREE.Vector3, cam: THREE.Camera) {
  v.applyMatrix4(cam.matrixWorldInverse);
  const bd = Math.max(0, -v.z - NEAR);
  v.x += BEND.value.x * bd * bd;
  v.y += BEND.value.y * bd * bd;
  return v.applyMatrix4(cam.projectionMatrix);
}

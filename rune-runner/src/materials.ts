// キャラ用マテリアルの手直し: 夕日のリムライト、被弾フラッシュ、色味
import * as THREE from 'three';

export interface CharUniforms {
  uFlash: { value: number };
  uRim: { value: THREE.Color };
  uTint: { value: THREE.Color };
  uDissolve: { value: number };
}

/** MeshStandardMaterial を複製して、リム光とフラッシュを足せるようにする */
export function makeCharMaterial(src: THREE.MeshStandardMaterial, rim: THREE.Color, tint = new THREE.Color(1, 1, 1)) {
  const m = src.clone();
  const u: CharUniforms = {
    uFlash: { value: 0 },
    uRim: { value: rim.clone() },
    uTint: { value: tint.clone() },
    uDissolve: { value: 0 },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uFlash; uniform vec3 uRim; uniform vec3 uTint; uniform float uDissolve;',
      )
      .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= uTint;')
      .replace(
        '#include <opaque_fragment>',
        `{
          vec3 vdir = normalize(vViewPosition);
          float fr = pow(1.0 - clamp(dot(normal, vdir), 0.0, 1.0), 3.0);
          outgoingLight += uRim * fr;
          outgoingLight = mix(outgoingLight, vec3(1.6, 1.35, 1.1), uFlash);
          outgoingLight = mix(outgoingLight, vec3(1.8, 0.6, 0.25), uDissolve);
        }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'charmat';
  return { mat: m, u };
}

/** 背景物の葉っぱなど: アルファマスクの縁がちらつかないように */
export function tuneEnvMaterial(m: THREE.Material) {
  const s = m as THREE.MeshStandardMaterial;
  if (s.alphaTest > 0 || s.transparent) {
    s.transparent = false;
    s.alphaTest = 0.45;
    s.side = THREE.DoubleSide;
    s.alphaToCoverage = true;
  }
  s.envMapIntensity = 0.6;
  if (s.map) s.map.anisotropy = 4;
}

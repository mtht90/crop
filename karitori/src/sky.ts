import * as THREE from 'three';
import { U } from './foliage';

// 空の色の段階。0 昼 / 1 夕焼け / 2 日暮れ / 3 夜。あいだはなめらかにつなぐ
type Key = { sun: string; sunI: number; sky: string; ground: string; hemiI: number; fog: string; lit: number; at: [number, number, number] };
const KEYS: Key[] = [
  { sun: '#fff0cf', sunI: 3.1, sky: '#cfeaff', ground: '#8fae4e', hemiI: 1.75, fog: '#a9dcf5', lit: 1, at: [-29, 46, 25] },
  { sun: '#ffae5c', sunI: 3.2, sky: '#ffdcc0', ground: '#a8904e', hemiI: 1.45, fog: '#f6bd92', lit: 0.85, at: [-42, 22, 22] },
  { sun: '#ff8552', sunI: 1.5, sky: '#b99ad0', ground: '#6a6058', hemiI: 1.25, fog: '#a87a9c', lit: 0.55, at: [-46, 13, 18] },
  { sun: '#8fb0ff', sunI: 0.95, sky: '#6f8fe0', ground: '#2c4048', hemiI: 1.05, fog: '#26376e', lit: 0.3, at: [-30, 40, 24] },
];
const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 残業の時間の空。k: どこまで進んだか(0〜1) / sec: 夕方になってからの秒 */
export const evening = (k: number, sec: number) => ss(0, 5, sec) * (0.85 + 0.85 * Math.min(1, k));
/** 時間になってからの秒数から、夜の濃さ(0〜1)を出す。昼のまま進んで、一瞬で暗くなる */
export const night = (after: number) => ss(0, 0.14, after);
/** 明かりがつく強さ。暗くなって少したってから、ちらついてつく */
export const lamp = (after: number) => (after < 0.9 ? 0 : after < 0.98 ? 0.8 : after < 1.08 ? 0.15 : 1);

export class Sky {
  readonly mesh: THREE.Mesh; private s = { value: 0 }; private n = { value: 0 };
  constructor(day: THREE.Texture, stars: THREE.Texture) {
    const m = new THREE.ShaderMaterial({
      uniforms: { tD: { value: day }, tS: { value: stars }, uS: this.s, uN: this.n, uT: U.time }, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); gl_Position = p; }',
      // 青い所(空)と白い所(雲)を見分けて、別々に色を変える
      fragmentShader: `uniform sampler2D tD, tS; uniform float uS, uN, uT; varying vec3 vD;
      void main(){ vec3 d = normalize(vD); float u = atan(d.z, d.x) * 0.15915494 + 0.5, v = asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5; vec2 uv = vec2(fract(u + 0.08), v);
        vec3 c = textureGrad(tD, uv, vec2(0.0005, 0.0), vec2(0.0, 0.0005)).rgb; float y = clamp(d.y * 1.5, 0.0, 1.0), lum = dot(c, vec3(0.3, 0.55, 0.15)), sky = smoothstep(0.08, 0.42, c.b - c.r);
        vec3 g1 = mix(vec3(1.0, 0.52, 0.17), mix(vec3(0.86, 0.36, 0.30), vec3(0.20, 0.22, 0.52), smoothstep(0.25, 0.95, y)), smoothstep(0.0, 0.45, y));
        vec3 warm = mix(mix(vec3(1.0, 0.62, 0.36), vec3(0.95, 0.47, 0.42), y) * (0.35 + lum * 0.85), g1 * (0.75 + lum * 0.45), sky);
        vec3 g2 = mix(vec3(0.75, 0.30, 0.24), mix(vec3(0.33, 0.17, 0.36), vec3(0.06, 0.07, 0.22), smoothstep(0.2, 0.8, y)), smoothstep(0.0, 0.35, y));
        vec3 dusk = mix(mix(vec3(0.62, 0.26, 0.32), vec3(0.26, 0.17, 0.36), y) * (0.25 + lum * 0.8), g2, sky);
        vec2 dome = d.xz / (1.0 + max(d.y, 0.0)); vec3 st = textureGrad(tS, dome * vec2(0.42, 0.98) + vec2(0.31, 0.47), vec2(0.0007, 0.0), vec2(0.0, 0.0012)).rgb; float puff = pow(clamp(lum, 0.0, 1.0), 3.5);
        vec3 deep = mix(vec3(0.040, 0.085, 0.22), vec3(0.008, 0.018, 0.070), y) + pow(st, vec3(2.1)) * 2.4 * smoothstep(0.02, 0.35, y); vec3 night = mix(mix(deep, vec3(0.055, 0.085, 0.20) * (0.35 + puff * 0.9), 0.82), deep, sky);
        c = mix(c, warm, clamp(uS, 0.0, 1.0)); c = mix(c, dusk, clamp(uS - 1.0, 0.0, 1.0)); c = mix(c, night, clamp(max(uS - 2.0, uN), 0.0, 1.0));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), m); this.mesh.frustumCulled = false; this.mesh.renderOrder = -10;
  }
  set(s: number, n = 0) { this.s.value = s; this.n.value = n; }
}
const a = new THREE.Color(), b = new THREE.Color();
export class Light {
  readonly sun = new THREE.DirectionalLight(); readonly hemi = new THREE.HemisphereLight(); readonly at = new THREE.Vector3(...KEYS[0].at);
  /** night: 昼から夜へじかに変える割合 / dim: 暗くなった直後の、目が慣れるまでの暗さ */
  set(s: number, fog: THREE.Fog, night = 0, dim = 0) {
    s = Math.max(0, Math.min(2.999, s)); const i = Math.floor(s), k = night || s - i, p = KEYS[i], q = night ? KEYS[3] : KEYS[i + 1], n = (x: number, y: number) => x + (y - x) * k;
    this.sun.color.copy(a.set(p.sun).lerp(b.set(q.sun), k)); this.sun.intensity = n(p.sunI, q.sunI); this.hemi.color.copy(a.set(p.sky).lerp(b.set(q.sky), k)); this.hemi.groundColor.copy(a.set(p.ground).lerp(b.set(q.ground), k)); this.hemi.intensity = n(p.hemiI, q.hemiI);
    fog.color.copy(a.set(p.fog).lerp(b.set(q.fog), k)); U.lit.value = n(p.lit, q.lit); this.at.set(n(p.at[0], q.at[0]), n(p.at[1], q.at[1]), n(p.at[2], q.at[2])); if (dim) { const d = 1 - dim; this.sun.intensity *= d; this.hemi.intensity *= d; U.lit.value *= d; fog.color.multiplyScalar(d); }
  }
}

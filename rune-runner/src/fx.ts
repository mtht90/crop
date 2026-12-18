// パーティクル: Kenney Particle Pack のアトラスを使った、1回の描画で全部出すビルボード
import * as THREE from 'three';
import { BEND, BEND_GLSL } from './bend';

export const TILE = { muzzle: 0, spark: 1, magic: 2, flare: 3, smoke: 4, circle: 5, star: 6, flame: 7, symbol: 8, light: 9 } as const;
export type TileName = keyof typeof TILE;

const MAX = 1400;

export interface EmitOpts {
  tile: TileName;
  pos: THREE.Vector3;
  vel?: THREE.Vector3;
  life: number;
  size: number;
  size1?: number; // 終わりの大きさ
  color: THREE.Color | number;
  alpha?: number;
  add?: number; // 1=加算, 0=通常合成
  rot?: number;
  spin?: number;
  drag?: number;
  gravity?: number;
  scroll?: boolean; // 地面と一緒に手前へ流れる
  fadeIn?: number;
}

export class Particles {
  readonly mesh: THREE.Mesh;
  private n = 0;
  private pos = new Float32Array(MAX * 3);
  private vel = new Float32Array(MAX * 3);
  private col = new Float32Array(MAX * 3);
  private age = new Float32Array(MAX);
  private life = new Float32Array(MAX);
  private s0 = new Float32Array(MAX);
  private s1 = new Float32Array(MAX);
  private a0 = new Float32Array(MAX);
  private rot = new Float32Array(MAX);
  private spin = new Float32Array(MAX);
  private drag = new Float32Array(MAX);
  private grav = new Float32Array(MAX);
  private tile = new Float32Array(MAX);
  private add = new Float32Array(MAX);
  private scroll = new Uint8Array(MAX);
  private fin = new Float32Array(MAX);
  private aPos: THREE.InstancedBufferAttribute;
  private aCol: THREE.InstancedBufferAttribute;
  private aMisc: THREE.InstancedBufferAttribute; // size, rot, tile, add
  private geo: THREE.InstancedBufferGeometry;

  constructor(atlas: THREE.Texture) {
    atlas.colorSpace = THREE.NoColorSpace;
    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('uv', quad.getAttribute('uv'));
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aMisc = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', this.aPos);
    geo.setAttribute('iCol', this.aCol);
    geo.setAttribute('iMisc', this.aMisc);
    geo.instanceCount = 0;
    this.geo = geo;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: atlas }, uBend: BEND },
      vertexShader: /* glsl */ `
        uniform vec2 uBend;
        attribute vec3 iPos; attribute vec4 iCol; attribute vec4 iMisc;
        varying vec2 vUv; varying vec4 vCol; varying float vAdd;
        void main(){
          float c = cos(iMisc.y), s = sin(iMisc.y);
          vec2 p = mat2(c, s, -s, c) * position.xy * iMisc.x;
          vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
          ${BEND_GLSL}
          mv.xy += p;
          gl_Position = projectionMatrix * mv;
          float t = iMisc.z;
          vec2 cell = vec2(mod(t, 4.0), floor(t / 4.0));
          vUv = (cell + vec2(uv.x, 1.0 - uv.y)) / vec2(4.0, 3.0);
          vUv.y = 1.0 - vUv.y;
          vCol = iCol; vAdd = iMisc.w;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; varying vec2 vUv; varying vec4 vCol; varying float vAdd;
        void main(){
          float a = texture2D(uMap, vUv).a * vCol.a;
          if (a < 0.003) discard;
          // 事前乗算: 加算(vAdd=1)と通常合成(vAdd=0)を1つの描画で混ぜる
          gl_FragColor = vec4(vCol.rgb * a, a * (1.0 - vAdd));
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
  }

  get count() {
    return this.n;
  }

  emit(o: EmitOpts) {
    if (this.n >= MAX) return;
    const i = this.n++;
    const i3 = i * 3;
    this.pos[i3] = o.pos.x; this.pos[i3 + 1] = o.pos.y; this.pos[i3 + 2] = o.pos.z;
    this.vel[i3] = o.vel?.x ?? 0; this.vel[i3 + 1] = o.vel?.y ?? 0; this.vel[i3 + 2] = o.vel?.z ?? 0;
    const c = typeof o.color === 'number' ? _c.setHex(o.color) : o.color;
    this.col[i3] = c.r; this.col[i3 + 1] = c.g; this.col[i3 + 2] = c.b;
    this.age[i] = 0; this.life[i] = o.life;
    this.s0[i] = o.size; this.s1[i] = o.size1 ?? o.size;
    this.a0[i] = o.alpha ?? 1;
    this.rot[i] = o.rot ?? Math.random() * Math.PI * 2;
    this.spin[i] = o.spin ?? 0;
    this.drag[i] = o.drag ?? 0;
    this.grav[i] = o.gravity ?? 0;
    this.tile[i] = TILE[o.tile];
    this.add[i] = o.add ?? 1;
    this.scroll[i] = o.scroll ? 1 : 0;
    this.fin[i] = o.fadeIn ?? 0;
  }

  /** 飛び散り: 球状にランダムな速度で */
  burst(n: number, base: Omit<EmitOpts, 'vel'>, speed: number, up = 0) {
    for (let k = 0; k < n; k++) {
      const v = _v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize();
      v.multiplyScalar(speed * (0.4 + Math.random() * 0.6));
      v.y += up;
      this.emit({ ...base, vel: v, life: base.life * (0.6 + Math.random() * 0.6) });
    }
  }

  update(dt: number, worldSpeed: number) {
    let i = 0;
    while (i < this.n) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) {
        this.kill(i);
        continue;
      }
      const i3 = i * 3;
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= d; this.vel[i3 + 1] = this.vel[i3 + 1] * d - this.grav[i] * dt; this.vel[i3 + 2] *= d;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += (this.vel[i3 + 2] + (this.scroll[i] ? worldSpeed : 0)) * dt;
      this.rot[i] += this.spin[i] * dt;
      i++;
    }
    const P = this.aPos.array as Float32Array, C = this.aCol.array as Float32Array, M = this.aMisc.array as Float32Array;
    for (let j = 0; j < this.n; j++) {
      const t = this.age[j] / this.life[j];
      const j3 = j * 3, j4 = j * 4;
      P[j3] = this.pos[j3]; P[j3 + 1] = this.pos[j3 + 1]; P[j3 + 2] = this.pos[j3 + 2];
      const fi = this.fin[j] > 0 ? Math.min(1, t / this.fin[j]) : 1;
      const a = this.a0[j] * fi * (1 - t) * (1 - t * 0.3);
      C[j4] = this.col[j3]; C[j4 + 1] = this.col[j3 + 1]; C[j4 + 2] = this.col[j3 + 2]; C[j4 + 3] = a;
      M[j4] = this.s0[j] + (this.s1[j] - this.s0[j]) * t;
      M[j4 + 1] = this.rot[j]; M[j4 + 2] = this.tile[j]; M[j4 + 3] = this.add[j];
    }
    this.geo.instanceCount = this.n;
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aMisc.needsUpdate = true;
    this.aPos.clearUpdateRanges(); this.aPos.addUpdateRange(0, this.n * 3);
    this.aCol.clearUpdateRanges(); this.aCol.addUpdateRange(0, this.n * 4);
    this.aMisc.clearUpdateRanges(); this.aMisc.addUpdateRange(0, this.n * 4);
  }

  clear() {
    this.n = 0;
    this.geo.instanceCount = 0;
  }

  private kill(i: number) {
    const l = --this.n;
    if (i === l) return;
    const i3 = i * 3, l3 = l * 3;
    for (let k = 0; k < 3; k++) {
      this.pos[i3 + k] = this.pos[l3 + k];
      this.vel[i3 + k] = this.vel[l3 + k];
      this.col[i3 + k] = this.col[l3 + k];
    }
    this.age[i] = this.age[l]; this.life[i] = this.life[l]; this.s0[i] = this.s0[l]; this.s1[i] = this.s1[l];
    this.a0[i] = this.a0[l]; this.rot[i] = this.rot[l]; this.spin[i] = this.spin[l]; this.drag[i] = this.drag[l];
    this.grav[i] = this.grav[l]; this.tile[i] = this.tile[l]; this.add[i] = this.add[l]; this.scroll[i] = this.scroll[l];
    this.fin[i] = this.fin[l];
  }
}

const _c = new THREE.Color();
const _v = new THREE.Vector3();

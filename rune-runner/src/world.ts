// 世界: 空、光、霧、流れる地面、道沿いの遺跡と木々(インスタンス描画)
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Assets, PropName } from './assets';
import { tuneEnvMaterial } from './materials';
import type { Particles } from './fx';
import { POP, STYLE, toToon, toonRamp } from './look';
import { BEND } from './bend';

/** 場所: 遺跡 → 村 → 洞窟 を繰り返す */
export type Biome = 'ruins' | 'village' | 'cave';
const CYCLE: [Biome, number][] = [['ruins', 300], ['village', 300], ['cave', 260]];
const CYCLE_LEN = CYCLE.reduce((a, c) => a + c[1], 0);
export function biomeAt(d: number): Biome {
  let r = ((d % CYCLE_LEN) + CYCLE_LEN) % CYCLE_LEN;
  for (const [b, len] of CYCLE) {
    if (r < len) return b;
    r -= len;
  }
  return 'ruins';
}
/** 洞窟の中ほど 1、外 0(出入り口の前後 20m で切り替わる) */
function caveWeight(d: number) {
  const r = ((d % CYCLE_LEN) + CYCLE_LEN) % CYCLE_LEN;
  const a = CYCLE[0][1] + CYCLE[1][1], b = CYCLE_LEN;
  const ss = THREE.MathUtils.smoothstep;
  return Math.min(ss(r, a - 6, a + 14), 1 - ss(r, b - 14, b + 6));
}

export const ROAD_HALF = 5.2;
const NEAR_Z = 14; // ここより手前に来たら奥へ戻す
const FAR_Z = -125;

interface PropDef {
  name: PropName;
  height: number; // 目標の高さ(m)
  shadow: boolean;
  cap: number;
  yOffset?: number;
}
interface Lane {
  defs: PropName[];
  xMin: number;
  xMax: number;
  both: boolean; // 左右両側に置く
  gap: [number, number];
  faceRoad?: boolean;
  jitterRot?: number;
  scale?: [number, number];
  biomes?: Biome[]; // ここに無い場所では置かない
  items: { def: PropName; x: number; z: number; ry: number; s: number; side: number }[];
}

class PropType {
  meshes: THREE.InstancedMesh[] = [];
  count = 0;
  baseScale = 1;
  constructor(src: THREE.Object3D, def: PropDef, group: THREE.Group) {
    src.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(src);
    const h = box.max.y - box.min.y;
    this.baseScale = def.height ? def.height / Math.max(h, 0.01) : 1;
    const lift = def.height ? -box.min.y + (def.yOffset ?? 0) / this.baseScale : 0;
    // 同じ材質の部品はひとまとめにする(家は部品が多いので描画回数を減らす)
    const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
    src.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || Array.isArray(m.material)) return;
      const geo = dequantize(m.geometry.clone());
      for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
      if (!geo.index) geo.setIndex([...Array(geo.getAttribute('position').count).keys()]);
      geo.applyMatrix4(m.matrixWorld);
      geo.translate(0, lift, 0);
      const list = byMat.get(m.material) ?? [];
      list.push(geo);
      byMat.set(m.material, list);
    });
    for (const [x, geos] of byMat) {
      const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos) ?? geos[0];
      tuneEnvMaterial(x);
      let mat: THREE.Material = x;
      if (POP) {
        const t = toToon(x) as THREE.MeshToonMaterial;
        // ポップ: 見た目ごとに色をずらす
        t.color.offsetHSL(...STYLE.prop);
        mat = t;
      }
      const im = new THREE.InstancedMesh(geo, mat, def.cap);
      im.castShadow = def.shadow;
      im.receiveShadow = true;
      im.count = 0;
      im.frustumCulled = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.meshes.push(im);
      group.add(im);
    }
  }
}

/** 圧縮で整数になった頂点データを小数に戻す(行列を焼き込むため) */
function dequantize(g: THREE.BufferGeometry) {
  for (const name of Object.keys(g.attributes)) {
    const a = g.getAttribute(name) as THREE.BufferAttribute;
    if (a.array instanceof Float32Array && !a.normalized && !(a as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) continue;
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
    g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
  }
  return g;
}

const DEFS: PropDef[] = [
  // 遺跡(Ultimate Modular Ruins)
  { name: 'arch', height: 9.5, shadow: true, cap: 4 },
  { name: 'column', height: 5.2, shadow: true, cap: 30 },
  { name: 'wall_over', height: 5.0, shadow: true, cap: 16 },
  { name: 'wall_broken', height: 4.4, shadow: true, cap: 16 },
  { name: 'statue', height: 3.2, shadow: true, cap: 6 },
  { name: 'torch', height: 1.1, shadow: false, cap: 30 },
  { name: 'barrel', height: 0.95, shadow: true, cap: 12 },
  { name: 'flag', height: 2.6, shadow: false, cap: 16 },
  // 代わりの遺跡(Ruins が無いとき)
  { name: 'wall_arch', height: 4.6, shadow: true, cap: 20 },
  { name: 'wall_ruin', height: 4.2, shadow: true, cap: 20 },
  // 自然(Ultimate Stylized Nature)
  { name: 'tree_a', height: 8.5, shadow: true, cap: 30 },
  { name: 'deadtree_a', height: 7.5, shadow: true, cap: 14 },
  { name: 'deadtree_b', height: 8.5, shadow: true, cap: 14 },
  { name: 'bush', height: 1.3, shadow: false, cap: 50 },
  { name: 'grass', height: 0.9, shadow: false, cap: 160 },
  { name: 'flowers_a', height: 0.8, shadow: false, cap: 80 },
  { name: 'flowers_b', height: 0.8, shadow: false, cap: 80 },
  // 村(Medieval Village MegaKit を組んだ家)
  { name: 'house_a', height: 9.7, shadow: true, cap: 10 },
  { name: 'house_b', height: 10.9, shadow: true, cap: 10 },
  { name: 'house_c', height: 12.7, shadow: true, cap: 10 },
  { name: 'crate', height: 1.0, shadow: true, cap: 14 },
  { name: 'wagon', height: 1.5, shadow: true, cap: 4 },
  { name: 'fence', height: 0.8, shadow: false, cap: 30 },
  // 洞窟(その場で作る)
  { name: 'cave', height: 0, shadow: false, cap: 40 },
  { name: 'crystal', height: 0, shadow: false, cap: 40 },
];

export class World {
  readonly group = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  private road: THREE.Mesh;
  private grassMeshes: THREE.Mesh[] = [];
  private curbs: THREE.Mesh[] = [];
  private types = new Map<PropName, PropType>();
  private lanes: Lane[] = [];
  private torchSpots: THREE.Vector3[] = [];
  private dist = 0;
  private flameT = 0;
  private torchLights: THREE.PointLight[] = [];
  private scene: THREE.Scene;
  private hemi: THREE.HemisphereLight;
  private fill: THREE.DirectionalLight;
  private base = { fog: new THREE.Color(), near: 0, far: 0, hemi: 0, sun: 0, fill: 0, env: 0, grass: new THREE.Color(), road: new THREE.Color() };

  constructor(scene: THREE.Scene, a: Assets, renderer: THREE.WebGLRenderer) {
    this.scene = scene;
    scene.add(this.group);
    // 空と環境光
    const sky = a.tex.sky;
    sky.mapping = THREE.EquirectangularReflectionMapping;
    sky.colorSpace = THREE.SRGBColorSpace;
    scene.background = new THREE.Color(0x2a1418);
    this.skyDome = this.makeSky(sky);
    scene.add(this.skyDome);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromEquirectangular(sky).texture;
    scene.environmentRotation.set(0, -2.2, 0);
    scene.environmentIntensity = STYLE.env;
    pm.dispose();
    scene.fog = new THREE.Fog(...STYLE.fog);

    const hemi = new THREE.HemisphereLight(...STYLE.hemi);
    scene.add(hemi);
    this.hemi = hemi;
    this.sun = new THREE.DirectionalLight(...STYLE.sun);
    this.sun.position.copy(SUN_DIR).multiplyScalar(16);
    this.sun.target.position.set(0, 0, -6);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = -20; sc.right = 20; sc.top = 28; sc.bottom = -26; sc.near = 1; sc.far = 60;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 3;
    scene.add(this.sun, this.sun.target);
    // 正面から当たる弱い補助光(敵の顔が真っ暗にならないように)
    const fill = new THREE.DirectionalLight(...STYLE.fill);
    fill.position.set(4, 6, 12);
    scene.add(fill);
    this.fill = fill;

    // 地面
    const setRep = (t: THREE.Texture, rx: number, ry: number, srgb: boolean) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rx, ry);
      t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    };
    const L = NEAR_Z - FAR_Z + 40;
    // 曲げは頂点ごとにかかるので、長い面は細かく分けておく
    const TILE = 2.6;
    setRep(a.tex.paving, (ROAD_HALF * 2) / TILE, L / TILE, true);
    setRep(a.tex.pavingN, (ROAD_HALF * 2) / TILE, L / TILE, false);
    setRep(a.tex.pavingR, (ROAD_HALF * 2) / TILE, L / TILE, false);
    const roadMat = POP
      ? new THREE.MeshToonMaterial(STYLE.groundTex
          ? { map: a.tex.paving, normalMap: a.tex.pavingN, normalScale: new THREE.Vector2(0.6, 0.6), color: STYLE.road, gradientMap: toonRamp() }
          : { color: STYLE.road, gradientMap: toonRamp() })
      : new THREE.MeshStandardMaterial({
          map: a.tex.paving, normalMap: a.tex.pavingN, roughnessMap: a.tex.pavingR,
          normalScale: new THREE.Vector2(1.2, 1.2), color: 0xc9a690, roughness: 1, metalness: 0,
        });
    this.road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF * 2, L, 4, 90), roadMat);
    this.road.rotation.x = -Math.PI / 2;
    this.road.position.set(0, 0, (NEAR_Z + FAR_Z) / 2 - 20);
    this.road.receiveShadow = true;
    this.group.add(this.road);

    const GW = 70, GT = 3.2;
    setRep(a.tex.grass, GW / GT, L / GT, true);
    setRep(a.tex.grassN, GW / GT, L / GT, false);
    const grassMat = POP
      ? new THREE.MeshToonMaterial({ map: STYLE.groundTex ? a.tex.grass : null, color: STYLE.grass, gradientMap: toonRamp() })
      : new THREE.MeshStandardMaterial({ map: a.tex.grass, normalMap: a.tex.grassN, color: 0x9c9466, roughness: 1 });
    for (const side of [-1, 1]) {
      const g = new THREE.Mesh(new THREE.PlaneGeometry(GW, L, 12, 90), grassMat);
      g.rotation.x = -Math.PI / 2;
      g.position.set(side * (ROAD_HALF + GW / 2), -0.02, this.road.position.z);
      g.receiveShadow = true;
      this.group.add(g);
      this.grassMeshes.push(g);
    }
    // 道のふち石
    const curbTexC = a.tex.paving.clone(), curbTexN = a.tex.pavingN.clone();
    curbTexC.repeat.set(0.25, L / 1.3); curbTexN.repeat.set(0.25, L / 1.3);
    curbTexC.needsUpdate = curbTexN.needsUpdate = true;
    const curbMat = POP
      ? new THREE.MeshToonMaterial({
          map: STYLE.groundTex ? curbTexC : null, color: STYLE.curb, gradientMap: toonRamp(),
          emissive: STYLE.curbGlow ?? 0x000000, emissiveIntensity: STYLE.curbGlow ? 1.6 : 0,
        })
      : new THREE.MeshStandardMaterial({ map: curbTexC, normalMap: curbTexN, color: 0xa88a78, roughness: 1 });
    for (const side of [-1, 1]) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, L, 1, 1, 90), curbMat);
      c.position.set(side * (ROAD_HALF + 0.12), 0.06, this.road.position.z);
      c.receiveShadow = true;
      c.castShadow = false;
      this.group.add(c);
      this.curbs.push(c);
    }

    // 背景物
    for (const d of DEFS) {
      const src = a.props[d.name];
      if (src) this.types.set(d.name, new PropType(src, d, this.group));
    }
    const has = (n: PropName) => this.types.has(n);
    const ruins = has('column');
    const pick = (...n: PropName[]) => n.filter(has);
    if (ruins) {
      this.lane({ defs: ['column'], xMin: 6.4, xMax: 6.4, both: true, gap: [7, 7], jitterRot: 0.3 });
      this.lane({ defs: pick('wall_over', 'wall_broken'), xMin: 9.5, xMax: 10.5, both: true, gap: [9, 16], faceRoad: true });
      if (has('arch')) this.lane({ defs: ['arch'], xMin: 0, xMax: 0, both: false, gap: [55, 75], faceRoad: false });
      this.lane({ defs: pick('statue'), xMin: 7.6, xMax: 8.4, both: false, gap: [40, 70], faceRoad: true });
    } else {
      this.lane({ defs: pick('wall_arch', 'wall_ruin'), xMin: 7.2, xMax: 8.2, both: true, gap: [5, 11], faceRoad: true });
    }
    this.lane({ defs: pick('barrel'), xMin: 5.9, xMax: 6.6, both: false, gap: [12, 26], jitterRot: 3, biomes: ['ruins', 'village'] });
    this.lane({ defs: pick('flag'), xMin: 6.0, xMax: 6.0, both: true, gap: [14, 14], faceRoad: true, biomes: ['ruins'] });
    // 村: 道の両側に家が並ぶ
    this.lane({ defs: pick('house_a', 'house_b', 'house_c'), xMin: 8.6, xMax: 9.6, both: true, gap: [7.2, 9.5], faceRoad: true, biomes: ['village'] });
    this.lane({ defs: pick('crate', 'crate', 'wagon'), xMin: 6.3, xMax: 7.4, both: false, gap: [6, 15], jitterRot: 0.8, biomes: ['village'] });
    this.lane({ defs: pick('fence'), xMin: 6.0, xMax: 6.0, both: true, gap: [2.1, 2.1], faceRoad: true, biomes: ['village'] });
    this.lane({ defs: pick('tree_a', 'deadtree_a', 'deadtree_b', 'tree_a'), xMin: 12.5, xMax: 22, both: true, gap: [4, 9], jitterRot: 6.3, scale: [0.8, 1.25], biomes: ['ruins'] });
    this.lane({ defs: pick('bush', 'flowers_a', 'flowers_b'), xMin: 5.8, xMax: 9, both: true, gap: [1.6, 4], jitterRot: 6.3, scale: [0.8, 1.3], biomes: ['ruins'] });
    this.lane({ defs: pick('grass', 'grass', 'flowers_a'), xMin: 5.6, xMax: 14, both: true, gap: [0.6, 1.6], jitterRot: 6.3, scale: [0.7, 1.4], biomes: ['ruins', 'village'] });
    // 遠くの木立
    this.lane({ defs: pick('tree_a', 'deadtree_b'), xMin: 24, xMax: 40, both: true, gap: [5, 10], jitterRot: 6.3, scale: [1.1, 1.6], biomes: ['ruins', 'village'] });
    // 洞窟: 岩のトンネルと光る結晶
    this.types.set('cave', new PropType(makeCave(a), DEFS.find((d) => d.name === 'cave')!, this.group));
    this.types.set('crystal', new PropType(makeCrystal(), DEFS.find((d) => d.name === 'crystal')!, this.group));
    this.lane({ defs: ['cave'], xMin: 0, xMax: 0, both: false, gap: [CAVE_LEN, CAVE_LEN], biomes: ['cave'] });
    this.lane({ defs: ['crystal'], xMin: 6.0, xMax: 7.6, both: false, gap: [2.5, 7], jitterRot: 6.3, scale: [0.6, 1.4], biomes: ['cave'] });

    const gmat = this.grassMeshes[0].material as THREE.MeshStandardMaterial;
    const fog = scene.fog as THREE.Fog;
    this.base = {
      fog: fog.color.clone(), near: fog.near, far: fog.far, hemi: hemi.intensity, sun: this.sun.intensity, fill: fill.intensity,
      env: scene.environmentIntensity, grass: gmat.color.clone(), road: (this.road.material as THREE.MeshStandardMaterial).color.clone(),
    };

    // たいまつの灯り(近い2本にだけ点光源を付ける)
    for (let i = 0; i < 2; i++) {
      const pl = new THREE.PointLight(STYLE.torch, 0, 9, 1.6);
      this.group.add(pl);
      this.torchLights.push(pl);
    }
    this.layoutTorches();
  }

  private lane(l: Omit<Lane, 'items'>) {
    if (!l.defs.length) return;
    const lane: Lane = { ...l, items: [] };
    let z = NEAR_Z - Math.random() * lane.gap[1];
    while (z > FAR_Z) {
      this.place(lane, z);
      z -= lane.gap[0] + Math.random() * (lane.gap[1] - lane.gap[0]);
    }
    this.lanes.push(lane);
  }

  private place(lane: Lane, z: number) {
    if (lane.biomes && !lane.biomes.includes(biomeAt(this.dist - z))) return;
    const sides = lane.both ? [-1, 1] : [Math.random() < 0.5 ? -1 : 1];
    for (const side of sides) {
      const def = lane.defs[Math.floor(Math.random() * lane.defs.length)];
      const x = side * (lane.xMin + Math.random() * (lane.xMax - lane.xMin));
      let ry = lane.faceRoad ? (side < 0 ? Math.PI / 2 : -Math.PI / 2) : 0;
      ry += (Math.random() - 0.5) * (lane.jitterRot ?? 0);
      if (def === 'cave') ry = 0; // 向きをそろえる(裏返すと継ぎ目に隙間ができる)
      const s = lane.scale ? lane.scale[0] + Math.random() * (lane.scale[1] - lane.scale[0]) : 1;
      lane.items.push({ def, x, z: z + (lane.both ? (Math.random() - 0.5) * 0.6 : 0), ry, s, side });
    }
  }

  private layoutTorches() {
    // 柱(または壁)の手前にたいまつを掛ける
    this.torchSpots.length = 0;
  }

  readonly skyDome: THREE.Mesh;
  private makeSky(tex: THREE.Texture) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uSky: { value: tex }, uSun: { value: SUN_DIR }, uRot: { value: -2.2 },
        uTop: { value: new THREE.Vector3(...STYLE.sky.top) }, uMid: { value: new THREE.Vector3(...STYLE.sky.mid) }, uHor: { value: new THREE.Vector3(...STYLE.sky.hor) },
        uStep: { value: STYLE.sky.step }, uWhite: { value: STYLE.sky.white }, uSunCol: { value: new THREE.Vector3(...STYLE.sky.sun) },
        uDisc: { value: STYLE.sky.disc }, uStars: { value: STYLE.sky.stars },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uSky; uniform vec3 uSun; uniform float uRot; varying vec3 vDir;
        uniform vec3 uTop, uMid, uHor, uSunCol; uniform float uStep, uWhite, uDisc, uStars;
        #define PI 3.14159265
        void main(){
          vec3 d = normalize(vDir);
          float c = cos(uRot), s = sin(uRot);
          vec3 r = vec3(c * d.x + s * d.z, d.y, -s * d.x + c * d.z);
          vec2 uv = vec2(atan(r.z, r.x) / (2.0 * PI) + 0.5, asin(clamp(r.y, -1.0, 1.0)) / PI + 0.5);
          vec3 col = texture2D(uSky, uv).rgb;
          col = pow(col, vec3(2.2));
          float h = clamp(d.y, 0.0, 1.0);
          vec3 grad = mix(uHor, uMid, smoothstep(0.0, 0.10, h));
          grad = mix(grad, uTop, smoothstep(0.08, 0.55, h));
          float lum = dot(col, vec3(0.3, 0.59, 0.11));
          vec3 soft = grad * (0.45 + lum * 0.8);
          // ポップ: 雲をくっきり2段に(uWhite で白い雲に寄せる)
          float cl = smoothstep(0.56, 0.74, lum);
          vec3 stepped = mix(grad * 0.95, mix(grad * 1.25 + vec3(0.08), vec3(1.12, 1.1, 1.08), uWhite), cl);
          col = mix(soft, stepped, uStep);
          // 星(夜の見た目だけ)
          vec2 cell = floor(uv * vec2(1400.0, 700.0));
          float hs = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
          col += vec3(1.3, 1.2, 1.5) * step(0.9975, hs) * smoothstep(0.06, 0.3, h) * uStars;
          float sd = max(dot(d, normalize(uSun)), 0.0);
          col += uSunCol * pow(sd, 10.0) * 0.8 + vec3(5.0, 3.0, 1.5) * pow(sd, 1400.0) * uDisc;
          col += uSunCol * 0.55 * pow(1.0 - h, 8.0) * 0.3;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const m = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), mat);
    m.renderOrder = -10;
    m.frustumCulled = false;
    return m;
  }

  get distance() {
    return this.dist;
  }

  reset() {
    this.dist = 0;
  }

  /** 今いる場所 */
  get biome() {
    return biomeAt(this.dist);
  }

  update(dt: number, speed: number, fx: Particles, time: number) {
    const dz = speed * dt;
    this.dist += dz;
    const roadTex = this.road.material as THREE.MeshStandardMaterial;
    const off = this.dist / 2.6;
    for (const t of [roadTex.map, roadTex.normalMap, roadTex.roughnessMap]) if (t) t.offset.y = off;
    const gm = this.grassMeshes[0].material as THREE.MeshStandardMaterial;
    for (const t of [gm.map, gm.normalMap]) if (t) t.offset.y = this.dist / 3.2;
    const cm = this.curbs[0].material as THREE.MeshStandardMaterial;
    for (const t of [cm.map, cm.normalMap]) if (t) t.offset.y = this.dist / 1.3;

    for (const t of this.types.values()) t.count = 0;
    const m4 = _m4, q = _q, p = _p, s = _s;
    const torchCand: THREE.Vector3[] = [];
    const emitC = Math.random() < dt * 6;
    this.updateBiome(dt);
    for (const lane of this.lanes) {
      let minZ = Infinity;
      for (const it of lane.items) minZ = Math.min(minZ, it.z);
      if (minZ === Infinity) minZ = NEAR_Z;
      minZ += dz;
      for (let i = lane.items.length - 1; i >= 0; i--) {
        const it = lane.items[i];
        it.z += dz;
        if (it.z > NEAR_Z + (it.def === 'arch' ? 10 : 0)) lane.items.splice(i, 1);
      }
      // 奥側を補充
      while (minZ - lane.gap[0] > FAR_Z) {
        minZ -= lane.gap[0] + Math.random() * (lane.gap[1] - lane.gap[0]);
        const before = lane.items.length;
        this.place(lane, minZ);
        for (let k = before; k < lane.items.length; k++) lane.items[k].z = minZ;
      }
      for (const it of lane.items) {
        const t = this.types.get(it.def);
        if (!t || t.count >= t.meshes[0].instanceMatrix.count) continue;
        const sc = t.baseScale * it.s;
        p.set(it.x, 0, it.z);
        q.setFromAxisAngle(_up, it.ry);
        s.set(sc, sc, sc);
        m4.compose(p, q, s);
        for (const im of t.meshes) im.setMatrixAt(t.count, m4);
        t.count++;
        if ((it.def === 'column' || it.def === 'wall_arch' || it.def === 'wall_ruin') && it.z > -70 && it.z < 10) {
          torchCand.push(new THREE.Vector3(it.x - Math.sign(it.x) * 0.55, 2.7, it.z));
        }
        if (it.def === 'cave' && it.z > -70 && it.z < 10 && Math.round(this.dist + it.z) % 2 === 0) {
          const sd = Math.round(it.z) % 4 === 0 ? 1 : -1;
          torchCand.push(new THREE.Vector3(sd * 7.1, 2.4, it.z));
        }
        if (it.def === 'crystal' && it.z > -40 && it.z < 6 && emitC) {
          fx.emit({ tile: 'light', pos: _p.set(it.x + (Math.random() - 0.5), 0.6 + Math.random() * 1.4 * it.s, it.z), vel: _v.set(0, 0.5, 0), life: 0.9, size: 0.25, size1: 0, color: 0x8a7aff, add: 1, scroll: true });
        }
      }
    }
    // たいまつ: 柱の内側に置き、炎の粒を出す
    const torch = this.types.get('torch');
    this.flameT += dt;
    const emit = this.flameT > 0.05;
    if (emit) this.flameT = 0;
    let ti = 0;
    for (const c of torchCand) {
      if (torch && torch.count < torch.meshes[0].instanceMatrix.count) {
        const sc = torch.baseScale;
        q.setFromAxisAngle(_up, c.x < 0 ? Math.PI / 2 : -Math.PI / 2);
        m4.compose(_p.set(c.x - Math.sign(c.x) * 0.05, c.y - 0.6, c.z), q, s.set(sc, sc, sc));
        for (const im of torch.meshes) im.setMatrixAt(torch.count, m4);
        torch.count++;
      }
      if (emit && c.z > -60) {
        fx.emit({ tile: 'flame', pos: _p.set(c.x + (Math.random() - 0.5) * 0.1, c.y, c.z), vel: _v.set(0, 1.4, 0), life: 0.5, size: 0.55, size1: 0.15, color: 0xff7a2a, add: 1, scroll: true, spin: 2 });
        if (Math.random() < 0.3) fx.emit({ tile: 'light', pos: _p.set(c.x, c.y + 0.1, c.z), life: 0.25, size: 1.6, color: 0xff6a20, alpha: 0.5, add: 1, scroll: true });
      }
      ti++;
    }
    // 近いたいまつ2本に点光源
    const near = torchCand.filter((c) => c.z < 4 && c.z > -30).sort((a, b) => Math.abs(a.z + 8) - Math.abs(b.z + 8));
    this.torchLights.forEach((l, i) => {
      const c = near[i];
      if (c) {
        l.position.set(c.x, c.y + 0.3, c.z);
        l.intensity = 9 + Math.sin(time * 17 + i * 3) * 1.6 + Math.sin(time * 7.3 + i) * 1.4;
      } else l.intensity = 0;
    });
    for (const t of this.types.values()) {
      for (const im of t.meshes) {
        im.count = t.count;
        im.instanceMatrix.needsUpdate = true;
      }
    }
    void ti;
  }

  /** 道の曲がりと起伏、洞窟の暗さ */
  private updateBiome(dt: number) {
    const d = this.dist;
    // ゆっくり左右に曲がり、ときどき上り下りする(数本の波を重ねる)
    const cx = Math.sin(d / 61) * 0.0019 + Math.sin(d / 23 + 1.3) * 0.0008;
    const cy = Math.sin(d / 47 + 0.7) * 0.0007 + Math.sin(d / 19) * 0.00025 - 0.0002;
    BEND.value.x = THREE.MathUtils.damp(BEND.value.x, cx, 3, dt);
    BEND.value.y = THREE.MathUtils.damp(BEND.value.y, cy, 3, dt);
    // 洞窟の中は暗く、霧を近くに(入口に向かうと少しずつ)
    const w = caveWeight(d + 18);
    const b = this.base, fog = this.scene.fog as THREE.Fog;
    fog.color.copy(b.fog).lerp(CAVE_FOG, w);
    fog.near = THREE.MathUtils.lerp(b.near, 6, w);
    fog.far = THREE.MathUtils.lerp(b.far, 75, w);
    this.hemi.intensity = b.hemi * (1 - w * 0.4);
    this.hemi.color.setHex(STYLE.hemi[0] as number).lerp(CAVE_SKY, w);
    this.sun.intensity = b.sun * (1 - w * 0.9);
    this.fill.intensity = b.fill * (1 - w * 0.4);
    this.scene.environmentIntensity = b.env * (1 - w * 0.7);
    (this.grassMeshes[0].material as THREE.MeshStandardMaterial).color.copy(b.grass).lerp(CAVE_GROUND, w);
    (this.road.material as THREE.MeshStandardMaterial).color.copy(b.road).multiplyScalar(1 - w * 0.15);
    this.skyDome.visible = w < 0.99;
  }
}

const CAVE_LEN = 8;
const CAVE_FOG = new THREE.Color(0x1c1530);
const CAVE_SKY = new THREE.Color(0x9a8cff);
const CAVE_GROUND = new THREE.Color(0x2c2630);

/** 岩のトンネル 1 区切り(長さ CAVE_LEN)。前後の端がつながるよう、でこぼこは z 方向に周期的にする */
function makeCave(a: Assets) {
  const SEG_A = 28, SEG_Z = 6;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= SEG_Z; j++) {
    const z = (j / SEG_Z - 0.5) * CAVE_LEN;
    const pz = (j / SEG_Z) * Math.PI * 2;
    for (let i = 0; i <= SEG_A; i++) {
      const t = i / SEG_A;
      const th = -0.12 + t * (Math.PI + 0.24); // 地面の少し下から反対側まで
      const n = 1 + 0.07 * Math.sin(th * 5 + 1.7) * Math.cos(pz) + 0.05 * Math.sin(th * 9 + 0.4) * Math.sin(pz * 2 + th * 3) + 0.04 * Math.cos(th * 13) * Math.cos(pz * 3);
      const x = Math.cos(th) * 7.6 * n;
      const y = Math.sin(th) * 8.2 * n;
      pos.push(x, y, z);
      uv.push(t * 6, j / SEG_Z * 2);
    }
  }
  for (let j = 0; j < SEG_Z; j++)
    for (let i = 0; i < SEG_A; i++) {
      const k = j * (SEG_A + 1) + i;
      idx.push(k, k + SEG_A + 1, k + 1, k + 1, k + SEG_A + 1, k + SEG_A + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // 岩肌: 村の部品の石の材質があれば使い、無ければ石畳を暗くして使う
  let rock: THREE.MeshStandardMaterial | undefined;
  a.props.house_a?.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (m && m.name === 'MI_RockTrim') rock = m;
  });
  const mat = new THREE.MeshStandardMaterial({
    map: rock?.map ?? a.tex.paving, normalMap: rock?.normalMap ?? a.tex.pavingN,
    color: 0xa8949a, roughness: 1, metalness: 0, side: THREE.DoubleSide, normalScale: new THREE.Vector2(1.5, 1.5),
  });
  for (const t of [mat.map, mat.normalMap]) if (t) { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(1, 1); c.needsUpdate = true; if (t === mat.map) mat.map = c; else mat.normalMap = c; }
  return new THREE.Mesh(g, mat);
}

/** 光る結晶の束 */
function makeCrystal() {
  const grp = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x6a5aff, emissive: 0x7a5cff, emissiveIntensity: 2.4, roughness: 0.25, metalness: 0.1, flatShading: true });
  const base = new THREE.OctahedronGeometry(0.5, 0);
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(base, mat);
    const h = 0.8 + Math.random() * 1.8;
    m.scale.set(0.35 + Math.random() * 0.25, h, 0.35 + Math.random() * 0.25);
    m.position.set((Math.random() - 0.5) * 1.2, h * 0.3, (Math.random() - 0.5) * 1.2);
    m.rotation.set((Math.random() - 0.5) * 0.8, Math.random() * 3, (Math.random() - 0.5) * 0.8);
    grp.add(m);
  }
  return grp;
}

const SUN_DIR = new THREE.Vector3(-0.62, 0.34, -0.7).normalize();
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _v = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

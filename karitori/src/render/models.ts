import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export type Part = { geo: THREE.BufferGeometry; mat: THREE.Material };
const parts = new Map<string, Part[]>();

/** 風と、刃が近づいたときの「よける」動き。全部の作物で共有する */
export const sway = { uTime: { value: 0 }, uBlade: { value: new THREE.Vector4(0, -99, 0, 1) }, uWind: { value: 1 } };

export function swaying(mat: THREE.Material): THREE.Material {
  const m = mat.clone();
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, sway);
    sh.vertexShader = 'uniform float uTime; uniform float uWind; uniform vec4 uBlade;\n' + sh.vertexShader.replace('#include <project_vertex>', /* glsl */ `
      vec4 wp = instanceMatrix * vec4(transformed, 1.0);
      vec3 root = instanceMatrix[3].xyz;
      float h = max(0.0, wp.y);
      float wv = sin(uTime * 2.1 + root.x * 0.55 + root.z * 0.35) + 0.5 * sin(uTime * 3.7 + root.x * 1.3 - root.z);
      wp.x += wv * 0.055 * h * h * uWind;
      wp.z += wv * 0.03 * h * h * uWind;
      vec2 away = root.xz - uBlade.xz;
      float dist = length(away);
      float push = smoothstep(uBlade.w + 0.9, uBlade.w * 0.5, dist) * uBlade.y;
      wp.xz += away / max(dist, 0.05) * push * 0.38 * h;
      wp.y -= push * 0.16 * h;
      vec4 mvPosition = viewMatrix * modelMatrix * wp;
      gl_Position = projectionMatrix * mvPosition;`);
  };
  m.customProgramCacheKey = () => 'sway';
  return m;
}

const steel = (color: string) => new THREE.MeshPhongMaterial({ color, specular: '#dfeaf0', shininess: 60 });
const STEEL = [steel('#8d9ca5'), steel('#aebbc2'), steel('#e8590c')];

export async function loadModels(onProgress: (v: number) => void) {
  const g = await new GLTFLoader().loadAsync('./models/farm.glb', (e) => e.total && onProgress(e.loaded / e.total));
  const mats = new Map<THREE.Material, THREE.Material>();
  for (const o of g.scene.children) {
    const list: Part[] = [];
    o.updateMatrixWorld(true);
    o.traverse((c) => {
      const m = c as THREE.Mesh;
      if (!m.isMesh) return;
      const src = m.material as THREE.MeshStandardMaterial;
      if (o.name === 'saw') { list.push({ geo: m.geometry.applyMatrix4(m.matrixWorld), mat: STEEL[list.length % 3] }); return; }
      if (!mats.has(src)) {
        const n = new THREE.MeshLambertMaterial({ map: src.map, color: src.color, side: src.side, alphaTest: src.alphaTest });
        if (n.map) n.map.anisotropy = 4;
        if (src.name.startsWith('grass/')) n.alphaTest = 0.3;
        mats.set(src, n);
      }
      m.geometry.applyMatrix4(m.matrixWorld);
      // 草は板に絵を貼ったものなので、法線を上に向けて明るさをそろえる
      if (src.name.startsWith('grass/')) { const n = m.geometry.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0.25); }
      list.push({ geo: m.geometry, mat: mats.get(src)! });
    });
    parts.set(o.name, list);
  }
}
export const part = (name: string): Part[] => {
  const p = parts.get(name);
  if (!p) throw new Error('モデルがありません: ' + name);
  return p;
};
export function make(name: string, scale = 1, shadow = true): THREE.Group {
  const g = new THREE.Group();
  for (const p of part(name)) { const m = new THREE.Mesh(p.geo, p.mat); m.castShadow = shadow; m.receiveShadow = shadow; g.add(m); }
  g.scale.setScalar(scale);
  return g;
}

/** 同じモデルをたくさん並べる。複数の材質でもまとめて動かせる */
export class Many {
  meshes: THREE.InstancedMesh[];
  count = 0;
  cap: number;
  constructor(name: string, cap: number, o: { shadow?: boolean; sway?: boolean; color?: boolean } = {}) {
    this.cap = cap;
    this.meshes = part(name).map((p) => {
      const m = new THREE.InstancedMesh(p.geo, o.sway ? swaying(p.mat) : p.mat, cap);
      m.frustumCulled = false; m.castShadow = !!o.shadow; m.receiveShadow = !!o.shadow || !!o.sway; m.count = 0;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (o.color) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
      return m;
    });
  }
  addTo(s: THREE.Object3D) { for (const m of this.meshes) s.add(m); return this; }
  begin() { this.count = 0; }
  push(mx: THREE.Matrix4, r = 1, g = 1, b = 1) {
    if (this.count >= this.cap) return;
    for (const m of this.meshes) { m.setMatrixAt(this.count, mx); if (m.instanceColor) m.instanceColor.setXYZ(this.count, r, g, b); }
    this.count++;
  }
  end() { for (const m of this.meshes) { m.count = this.count; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } }
  dispose() { for (const m of this.meshes) { m.removeFromParent(); m.dispose(); } }
}

// キャラクター。VRM を読み込んだものと、VRM がないとき用のかんたんなキャラの 2 種類を、同じ形で扱う。
// 骨はどちらも「正規化した骨」(T ポーズで回転 0、+Z が正面)。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRM, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

export type Expr = 'happy' | 'sad' | 'surprised' | 'relaxed' | 'angry' | 'aa' | 'oh' | 'blink';

export const FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'] as const;
export type Finger = (typeof FINGERS)[number];

export interface Avatar {
  root: THREE.Object3D;
  bone(name: string): THREE.Object3D | null;
  /** VRM 0.x は正規化ボーンの X・Z 回転の向きが逆 */
  flip: number;
  setExpr(name: Expr, v: number): void;
  lookTarget: THREE.Object3D;
  update(dt: number): void;
  dispose(): void;
  name: string;
}

export async function loadVrm(data: ArrayBuffer, name: string): Promise<Avatar> {
  const loader = new GLTFLoader();
  loader.register((p) => new VRMLoaderPlugin(p));
  const gltf = await loader.parseAsync(data, '');
  const vrm: VRM | undefined = gltf.userData.vrm;
  if (!vrm) throw new Error('VRM ファイルではないみたい');
  VRMUtils.removeUnnecessaryVertices(gltf.scene);
  VRMUtils.combineSkeletons(gltf.scene);
  VRMUtils.rotateVRM0(vrm);
  vrm.scene.traverse((o) => {
    o.frustumCulled = false;
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  const lookTarget = new THREE.Object3D();
  if (vrm.lookAt) {
    vrm.lookAt.target = lookTarget;
    vrm.lookAt.autoUpdate = true;
  }
  const em = vrm.expressionManager;
  const has = new Set(em ? Object.keys(em.expressionMap) : []);
  return {
    name,
    root: vrm.scene,
    bone: (n) => vrm.humanoid.getNormalizedBoneNode(n as never) ?? null,
    flip: vrm.meta.metaVersion === '0' ? -1 : 1,
    lookTarget,
    setExpr(n, v) {
      if (em && has.has(n)) em.setValue(n, v);
    },
    update(dt) {
      vrm.update(dt);
    },
    dispose() {
      VRMUtils.deepDispose(vrm.scene);
    },
  };
}

/** VRM がないとき用の、図形を組み合わせたちびキャラ。骨の向きは VRM 1.0 と同じ(+Z が正面、T ポーズ) */
export function makeChibi(): Avatar {
  const root = new THREE.Group();
  const toon = (c: number) => new THREE.MeshToonMaterial({ color: c });
  const skin = toon(0xffe1cf);
  const hairM = toon(0x5a4a9a);
  const cloth = toon(0xffffff);
  const accent = toon(0xff7aa8);
  const dark = new THREE.MeshBasicMaterial({ color: 0x2a2140 });
  const bones: Record<string, THREE.Object3D> = {};

  const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const joint = (name: string, parent: THREE.Object3D, x: number, y: number, z = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    bones[name] = g;
    return g;
  };

  const hips = joint('hips', root, 0, 0.62);
  const spine = joint('spine', hips, 0, 0.08);
  const chest = joint('chest', spine, 0, 0.14);
  const neck = joint('neck', chest, 0, 0.16);
  const head = joint('head', neck, 0, 0.05);

  mk(new THREE.CylinderGeometry(0.1, 0.2, 0.34, 24), cloth, spine, 0, 0.08);
  mk(new THREE.ConeGeometry(0.24, 0.3, 24, 1, true), accent, hips, 0, -0.04);
  for (const s of [-1, 1]) {
    const r = mk(new THREE.ConeGeometry(0.035, 0.07, 12), accent, chest, 0.035 * s, 0.08, 0.13);
    r.rotation.z = (Math.PI / 2) * s;
  }
  mk(new THREE.SphereGeometry(0.018, 12, 8), accent, chest, 0, 0.08, 0.135);
  for (const s of [-1, 1]) {
    const side = s === 1 ? 'left' : 'right';
    const up = joint(`${side}UpperLeg`, hips, 0.07 * s, -0.08);
    mk(new THREE.CapsuleGeometry(0.045, 0.18, 6, 12), skin, up, 0, -0.12);
    const low = joint(`${side}LowerLeg`, up, 0, -0.24);
    mk(new THREE.CapsuleGeometry(0.04, 0.18, 6, 12), skin, low, 0, -0.12);
    const foot = joint(`${side}Foot`, low, 0, -0.25);
    mk(new THREE.SphereGeometry(0.06, 16, 12), dark, foot, 0, -0.01, 0.03).scale.set(1, 0.6, 1.4);
  }
  mk(new THREE.SphereGeometry(0.2, 32, 24), skin, head, 0, 0.17);
  const hair = mk(new THREE.SphereGeometry(0.215, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.55), hairM, head, 0, 0.18, -0.01);
  hair.rotation.x = -0.25;
  for (const s of [-1, 1]) {
    const tail = mk(new THREE.CapsuleGeometry(0.05, 0.22, 6, 12), hairM, head, 0.2 * s, 0.1, -0.06);
    tail.rotation.z = 0.35 * s;
  }
  const eyes: THREE.Mesh[] = [];
  const cheeks: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const e = mk(new THREE.SphereGeometry(0.03, 16, 12), dark, head, 0.075 * s, 0.17, 0.18);
    e.scale.set(0.8, 1.3, 0.5);
    eyes.push(e);
    const c = mk(new THREE.CircleGeometry(0.03, 16), new THREE.MeshBasicMaterial({ color: 0xff8aa8, transparent: true, opacity: 0 }), head, 0.12 * s, 0.11, 0.185);
    c.rotation.y = 0.5 * s;
    cheeks.push(c);
  }
  const mouth = mk(new THREE.SphereGeometry(0.02, 16, 12), new THREE.MeshBasicMaterial({ color: 0xa0304a }), head, 0, 0.08, 0.19);

  for (const s of [-1, 1]) {
    const side = s === 1 ? 'left' : 'right';
    const upper = joint(`${side}UpperArm`, chest, 0.13 * s, 0.11);
    mk(new THREE.CapsuleGeometry(0.035, 0.16, 6, 12), cloth, upper, 0.1 * s, 0).rotation.z = Math.PI / 2;
    const lower = joint(`${side}LowerArm`, upper, 0.2 * s, 0);
    mk(new THREE.CapsuleGeometry(0.03, 0.15, 6, 12), skin, lower, 0.09 * s, 0).rotation.z = Math.PI / 2;
    const hand = joint(`${side}Hand`, lower, 0.19 * s, 0);
    mk(new THREE.SphereGeometry(0.04, 16, 12), skin, hand);
  }

  const expr: Record<Expr, number> = { happy: 0, sad: 0, surprised: 0, relaxed: 0, angry: 0, aa: 0, oh: 0, blink: 0 };
  const lookTarget = new THREE.Object3D();
  return {
    name: 'デフォルト',
    root,
    bone: (n) => bones[n] ?? null,
    flip: 1,
    lookTarget,
    setExpr(n, v) {
      expr[n] = v;
    },
    update() {
      const closed = Math.max(expr.blink, expr.happy * 0.85, expr.relaxed * 0.6);
      for (const e of eyes) {
        const big = 1 + expr.surprised * 0.35;
        e.scale.set(0.8 * big, Math.max(0.12, 1.3 * (1 - closed)) * big, 0.5);
      }
      for (const c of cheeks) (c.material as THREE.MeshBasicMaterial).opacity = Math.min(1, expr.happy * 0.9 + 0.15);
      const open = Math.max(expr.aa, expr.oh, expr.surprised * 0.8);
      mouth.scale.set(1.4 + expr.happy * 0.8 - expr.sad * 0.4 - expr.oh * 0.5, 0.35 + open * 1.6, 0.6);
    },
    dispose() {
      root.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
    },
  };
}

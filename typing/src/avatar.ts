// キャラクター。VRM を読み込んだものと、VRM がないとき用のかんたんなキャラの 2 種類を、同じ形で扱う。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRM, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

export type BoneName =
  | 'hips' | 'spine' | 'chest' | 'neck' | 'head'
  | 'leftUpperArm' | 'leftLowerArm' | 'leftHand'
  | 'rightUpperArm' | 'rightLowerArm' | 'rightHand'
  | 'leftUpperLeg' | 'rightUpperLeg';

export type Expr = 'happy' | 'sad' | 'surprised' | 'relaxed' | 'aa' | 'blink';

export interface Avatar {
  root: THREE.Object3D;
  bones: Partial<Record<BoneName, THREE.Object3D>>;
  /** VRM 0.x は正規化ボーンの X・Z 回転の向きが逆 */
  flip: number;
  /** 目の高さ(カメラ合わせ用) */
  eyeY: number;
  setExpr(name: Expr, v: number): void;
  lookTarget: THREE.Object3D;
  update(dt: number): void;
  dispose(): void;
}

const BONES: BoneName[] = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'leftUpperArm', 'leftLowerArm', 'leftHand',
  'rightUpperArm', 'rightLowerArm', 'rightHand',
  'leftUpperLeg', 'rightUpperLeg',
];

export async function loadVrm(data: ArrayBuffer): Promise<Avatar> {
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
  });

  const bones: Avatar['bones'] = {};
  for (const b of BONES) {
    const n = vrm.humanoid.getNormalizedBoneNode(b);
    if (n) bones[b] = n;
  }
  vrm.update(0);
  const head = vrm.humanoid.getRawBoneNode('head');
  const p = new THREE.Vector3();
  head?.getWorldPosition(p);
  const eyeY = (p.y || 1.4) + 0.06;

  const lookTarget = new THREE.Object3D();
  if (vrm.lookAt) vrm.lookAt.target = lookTarget;

  const em = vrm.expressionManager;
  const has = new Set(em ? Object.keys(em.expressionMap) : []);
  return {
    root: vrm.scene,
    bones,
    flip: vrm.meta.metaVersion === '0' ? -1 : 1,
    eyeY,
    lookTarget,
    setExpr(name, v) {
      if (em && has.has(name)) em.setValue(name, v);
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

  const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const joint = (parent: THREE.Object3D, x: number, y: number, z = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };

  const hips = joint(root, 0, 0.62);
  const spine = joint(hips, 0, 0.08);
  const chest = joint(spine, 0, 0.14);
  const neck = joint(chest, 0, 0.16);
  const head = joint(neck, 0, 0.05);

  // 体
  mk(new THREE.CylinderGeometry(0.1, 0.2, 0.34, 24), cloth, spine, 0, 0.08);
  mk(new THREE.ConeGeometry(0.24, 0.3, 24, 1, true), accent, hips, 0, -0.04);
  // 胸のリボン
  for (const s of [-1, 1]) {
    const r = mk(new THREE.ConeGeometry(0.035, 0.07, 12), accent, chest, 0.035 * s, 0.08, 0.13);
    r.rotation.z = (Math.PI / 2) * s;
  }
  mk(new THREE.SphereGeometry(0.018, 12, 8), accent, chest, 0, 0.08, 0.135);
  // 脚
  for (const s of [-1, 1]) {
    const leg = joint(hips, 0.07 * s, -0.08);
    mk(new THREE.CapsuleGeometry(0.04, 0.4, 6, 12), skin, leg, 0, -0.24);
    mk(new THREE.SphereGeometry(0.06, 16, 12), dark, leg, 0, -0.5, 0.02).scale.set(1, 0.6, 1.4);
  }
  // 頭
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

  // 腕(T ポーズで ±X 方向にのびる)
  const arm = (s: number) => {
    const upper = joint(chest, 0.13 * s, 0.11);
    mk(new THREE.CapsuleGeometry(0.035, 0.16, 6, 12), cloth, upper, 0.1 * s, 0).rotation.z = Math.PI / 2;
    const lower = joint(upper, 0.2 * s, 0);
    mk(new THREE.CapsuleGeometry(0.03, 0.15, 6, 12), skin, lower, 0.09 * s, 0).rotation.z = Math.PI / 2;
    const hand = joint(lower, 0.19 * s, 0);
    mk(new THREE.SphereGeometry(0.04, 16, 12), skin, hand);
    return { upper, lower, hand };
  };
  const L = arm(1);
  const R = arm(-1);

  const expr: Record<Expr, number> = { happy: 0, sad: 0, surprised: 0, relaxed: 0, aa: 0, blink: 0 };
  const lookTarget = new THREE.Object3D();
  const tmp = new THREE.Vector3();

  return {
    root,
    bones: {
      hips, spine, chest, neck, head,
      leftUpperArm: L.upper, leftLowerArm: L.lower, leftHand: L.hand,
      rightUpperArm: R.upper, rightLowerArm: R.lower, rightHand: R.hand,
    },
    flip: 1,
    eyeY: 1.2,
    lookTarget,
    setExpr(name, v) {
      expr[name] = v;
    },
    update() {
      const closed = Math.max(expr.blink, expr.happy * 0.85, expr.relaxed * 0.6);
      for (const e of eyes) {
        const big = 1 + expr.surprised * 0.35;
        e.scale.set(0.8 * big, Math.max(0.12, 1.3 * (1 - closed)) * big, 0.5);
      }
      for (const c of cheeks) (c.material as THREE.MeshBasicMaterial).opacity = Math.min(1, expr.happy * 0.9 + 0.15);
      const open = Math.max(expr.aa, expr.surprised * 0.8);
      mouth.scale.set(1.4 + expr.happy * 0.8 - expr.sad * 0.4, 0.35 + open * 1.6, 0.6);
      // 目線: 頭が少しだけ目標のほうを向く
      lookTarget.getWorldPosition(tmp);
      head.worldToLocal(tmp);
      eyes.forEach((e, i) => {
        e.position.x = 0.075 * (i ? 1 : -1) + THREE.MathUtils.clamp(tmp.x * 0.01, -0.012, 0.012);
      });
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

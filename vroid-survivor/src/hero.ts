import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
import { toonMaterial } from './toon';

type BoneName =
  | 'hips' | 'spine' | 'chest' | 'neck' | 'head'
  | 'leftUpperArm' | 'rightUpperArm' | 'leftLowerArm' | 'rightLowerArm'
  | 'leftUpperLeg' | 'rightUpperLeg' | 'leftLowerLeg' | 'rightLowerLeg';

const BONES: BoneName[] = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'leftUpperArm', 'rightUpperArm', 'leftLowerArm', 'rightLowerArm',
  'leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg',
];

export type Reaction = 'hurt' | 'happy' | 'special' | 'victory' | 'down';

export interface HeroMeta {
  name: string;
  author: string;
}

/**
 * 主人公。VRMでも仮の体でも、同じ骨の名前で動かす。
 * モーションファイルは使わず、走り・待機・被弾・勝利をコードで付けている。
 */
export class Hero {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group(); // 向きと上下の揺れを付ける層
  readonly vrm: VRM | null;
  readonly meta: HeroMeta;
  /** 実際に描画される頭・胸の骨(装飾やカットインの位置合わせに使う) */
  readonly headNode: THREE.Object3D;
  readonly chestNode: THREE.Object3D;
  height = 1.6;

  private bones: Partial<Record<BoneName, THREE.Object3D>> = {};
  private phase = 0;
  private moveBlend = 0;
  private yaw = 0;
  private blinkTimer = 2;
  private blinkT = -1;
  private reaction: Reaction | null = null;
  private reactionT = 0;
  private placeholderMats: THREE.MeshToonMaterial[] = [];

  private constructor(model: THREE.Object3D, vrm: VRM | null, meta: HeroMeta) {
    this.vrm = vrm;
    this.meta = meta;
    this.body.add(model);
    this.root.add(this.body);

    for (const b of BONES) {
      const node = vrm ? vrm.humanoid.getNormalizedBoneNode(b) : model.getObjectByName(b);
      if (node) this.bones[b] = node;
    }
    const raw = (n: BoneName) => (vrm ? vrm.humanoid.getRawBoneNode(n) : this.bones[n]) ?? null;
    this.headNode = raw('head') ?? model;
    this.chestNode = raw('chest') ?? raw('spine') ?? model;

    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    this.height = Math.max(0.8, box.max.y - box.min.y);
  }

  static async fromVRM(buffer: ArrayBuffer): Promise<Hero> {
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));
    const gltf = await loader.parseAsync(buffer, '');
    const vrm = gltf.userData.vrm as VRM | undefined;
    if (!vrm) throw new Error('VRMとして読み込めませんでした');
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    VRMUtils.rotateVRM0(vrm);
    vrm.scene.traverse((o) => {
      o.frustumCulled = false;
    });

    const m = vrm.meta as unknown as Record<string, unknown>;
    const name = String(m.name ?? m.title ?? 'VRM');
    const authors = Array.isArray(m.authors) ? (m.authors as string[]).join(', ') : String(m.author ?? '');
    return new Hero(vrm.scene, vrm, { name, author: authors });
  }

  /** VRMがないときの仮の体。骨の名前はVRMと同じにしてある。 */
  static placeholder(): Hero {
    const skin = toonMaterial({ color: 0xffe1cf });
    const cloth = toonMaterial({ color: 0x5f6fd6 });
    const hair = toonMaterial({ color: 0x6b4a8a });
    const dark = toonMaterial({ color: 0x2a2238 });
    const mats = [skin, cloth, hair, dark];

    const node = (name: string, parent: THREE.Object3D, x: number, y: number, z = 0) => {
      const o = new THREE.Group();
      o.name = name;
      o.position.set(x, y, z);
      parent.add(o);
      return o;
    };
    const limb = (parent: THREE.Object3D, len: number, r: number, mat: THREE.Material, dir: THREE.Vector3) => {
      const g = new THREE.CapsuleGeometry(r, len - r * 2, 4, 10);
      const mesh = new THREE.Mesh(g, mat);
      mesh.position.copy(dir).multiplyScalar(len / 2);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      parent.add(mesh);
    };

    const model = new THREE.Group();
    const hips = node('hips', model, 0, 0.78);
    const spine = node('spine', hips, 0, 0.08);
    const chest = node('chest', spine, 0, 0.18);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.22, 4, 12), cloth);
    torso.position.y = 0.0;
    chest.add(torso);
    const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.3, 14), cloth);
    skirt.position.y = -0.02;
    spine.add(skirt);
    const neck = node('neck', chest, 0, 0.22);
    const head = node('head', neck, 0, 0.05);
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 16), skin);
    face.position.y = 0.2;
    head.add(face);
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
    hairCap.position.set(0, 0.23, -0.02);
    hairCap.rotation.x = -0.35;
    head.add(hairCap);
    const back = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.25, 4, 12), hair);
    back.position.set(0, 0.08, -0.12);
    head.add(back);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.04, 4, 8), dark);
      eye.position.set(sx * 0.08, 0.2, 0.2);
      head.add(eye);
    }

    for (const side of ['left', 'right'] as const) {
      const sx = side === 'left' ? 1 : -1;
      // VRMの正規化ポーズと同じく、腕は真横(Tポーズ)に伸ばしておく
      const ua = node(`${side}UpperArm`, chest, sx * 0.2, 0.12);
      limb(ua, 0.26, 0.055, cloth, new THREE.Vector3(sx, 0, 0));
      const la = node(`${side}LowerArm`, ua, sx * 0.26, 0);
      limb(la, 0.24, 0.05, skin, new THREE.Vector3(sx, 0, 0));
      const ul = node(`${side}UpperLeg`, hips, sx * 0.09, -0.02);
      limb(ul, 0.38, 0.07, skin, new THREE.Vector3(0, -1, 0));
      const ll = node(`${side}LowerLeg`, ul, 0, -0.38);
      limb(ll, 0.38, 0.06, dark, new THREE.Vector3(0, -1, 0));
    }

    const hero = new Hero(model, null, { name: 'ノーラ(仮の体)', author: '' });
    hero.placeholderMats = mats;
    return hero;
  }

  get hasExpressions(): boolean {
    return !!this.vrm?.expressionManager;
  }

  setFacing(dx: number, dz: number): void {
    if (dx * dx + dz * dz < 1e-4) return;
    this.yaw = Math.atan2(dx, dz);
  }

  react(r: Reaction): void {
    this.reaction = r;
    this.reactionT = r === 'happy' ? 1.1 : r === 'hurt' ? 0.35 : r === 'special' ? 99 : 99;
  }

  clearReaction(): void {
    this.reaction = null;
  }

  /** 覚醒の段階に応じて、体のふちを光らせる */
  setRim(color: THREE.Color, strength: number): void {
    if (this.vrm) {
      this.vrm.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          const mt = m as unknown as {
            isMToonMaterial?: boolean;
            parametricRimColorFactor?: THREE.Color;
            parametricRimFresnelPowerFactor?: number;
            parametricRimLiftFactor?: number;
          };
          if (!mt.isMToonMaterial || !mt.parametricRimColorFactor) continue;
          mt.parametricRimColorFactor.copy(color).multiplyScalar(strength);
          mt.parametricRimFresnelPowerFactor = 2.5;
          mt.parametricRimLiftFactor = 0.05 * strength;
        }
      });
    } else {
      for (const m of this.placeholderMats) m.emissive.copy(color).multiplyScalar(strength * 0.25);
    }
  }

  lookAt(target: THREE.Object3D | null): void {
    if (this.vrm?.lookAt) this.vrm.lookAt.target = target ?? undefined;
  }

  update(dt: number, speed01: number, time: number): void {
    // 向きはなめらかに追従
    let d = this.yaw - this.body.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.body.rotation.y += d * Math.min(1, dt * 14);

    this.moveBlend += (speed01 - this.moveBlend) * Math.min(1, dt * 10);
    const s = this.moveBlend;
    this.phase += dt * (4 + 7 * s);
    const ph = this.phase;
    const sin = Math.sin(ph);
    const b = this.bones;
    const breathe = Math.sin(time * 2.2) * (1 - s);

    if (this.reaction) {
      this.reactionT -= dt;
      if (this.reactionT <= 0) this.reaction = null;
    }
    const r = this.reaction;

    const set = (n: BoneName, x: number, y: number, z: number) => {
      const o = b[n];
      if (o) o.rotation.set(x, y, z);
    };

    // 脚:前に出すのはX軸マイナス、膝はプラスで後ろに曲がる
    set('leftUpperLeg', -sin * 0.75 * s, 0, 0);
    set('rightUpperLeg', sin * 0.75 * s, 0, 0);
    set('leftLowerLeg', (Math.max(0, Math.sin(ph + 1.6)) * 1.1 + 0.05) * s + 0.03, 0, 0);
    set('rightLowerLeg', (Math.max(0, -Math.sin(ph + 1.6)) * 1.1 + 0.05) * s + 0.03, 0, 0);

    // 腕:Z軸で下ろしてから、X軸で前後に振る
    let armDown = 1.2 - 0.05 * breathe;
    let armSwing = 0.65 * s;
    let elbow = 0.25 + 0.6 * s;
    let lean = 0.18 * s + 0.02 * breathe;
    let headTilt = 0;
    if (r === 'victory') {
      armDown = -0.9 + Math.sin(time * 8) * 0.1;
      armSwing = 0;
      elbow = 0.2;
      lean = -0.12;
      headTilt = -0.15;
    } else if (r === 'special') {
      armDown = 0.3;
      armSwing = 0;
      elbow = 0.1;
      lean = 0.05;
    } else if (r === 'hurt') {
      lean = -0.25;
      armDown = 0.9;
    } else if (r === 'down') {
      lean = 0.9;
      armDown = 1.4;
      armSwing = 0;
    } else if (r === 'happy') {
      headTilt = Math.sin(time * 10) * 0.08;
    }
    set('leftUpperArm', sin * armSwing, 0, -armDown);
    set('rightUpperArm', -sin * armSwing, 0, armDown);
    set('leftLowerArm', 0, -elbow, 0);
    set('rightLowerArm', 0, elbow, 0);
    set('spine', lean, Math.sin(ph) * 0.12 * s, 0);
    set('chest', 0.03 * breathe, 0, 0);
    set('neck', -lean * 0.5, 0, 0);
    set('head', headTilt - 0.04 * s, 0, Math.sin(time * 0.9) * 0.04 * (1 - s));

    this.body.position.y = Math.abs(Math.sin(ph)) * 0.06 * s + (r === 'down' ? -0.15 : 0);

    this.updateFace(dt);
    this.vrm?.update(dt);
  }

  private updateFace(dt: number): void {
    const em = this.vrm?.expressionManager;
    if (!em) return;
    const has = (n: string) => !!em.getExpression(n);
    const setE = (n: string, v: number) => {
      if (has(n)) em.setValue(n, v);
    };

    for (const n of ['happy', 'sad', 'angry', 'surprised', 'relaxed', 'blinkLeft', 'blinkRight', 'aa']) setE(n, 0);
    const r = this.reaction;
    let blinkAllowed = true;
    if (r === 'happy' || r === 'victory') setE('happy', 1);
    else if (r === 'hurt') setE(has('surprised') ? 'surprised' : 'sad', 0.8);
    else if (r === 'down') setE('sad', 1);
    else if (r === 'special') {
      // 決め顔:ウインク+口をあけて叫ぶ
      setE('blinkLeft', 1);
      setE('aa', 0.45);
      setE('happy', 0.15);
      blinkAllowed = false;
    } else setE('relaxed', 0.15);

    // まばたき
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0 && this.blinkT < 0) {
      this.blinkT = 0;
      this.blinkTimer = 2 + Math.random() * 3;
    }
    let blink = 0;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      blink = Math.sin(Math.min(1, this.blinkT / 0.14) * Math.PI);
      if (this.blinkT >= 0.14) this.blinkT = -1;
    }
    setE('blink', blinkAllowed && r !== 'happy' && r !== 'victory' ? blink : 0);
  }

  dispose(): void {
    if (this.vrm) VRMUtils.deepDispose(this.vrm.scene);
    this.root.removeFromParent();
  }
}

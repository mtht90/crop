// VRM から「顔アイコン」を撮る(scripts/render-faces.mjs から開かれる。ゲーム本体には入らない)
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';

const SIZE = 320;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(SIZE, SIZE);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

// 顔ごとの表情(three-vrm のプリセット名と強さ)
export const FACES: Record<string, Record<string, number>> = {
  normal: {},
  blink: { blink: 1 },
  happy: { happy: 1 },
  wow: { surprised: 1 },
  sad: { sad: 0.9 },
};

interface Opts { up?: number; zoom?: number; yaw?: number }

async function shoot(url: string, opt: Opts): Promise<Record<string, string>> {
  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(0xffffff, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(0.4, 1.2, 1.5);
  scene.add(key);

  const loader = new GLTFLoader();
  loader.register((p) => new VRMLoaderPlugin(p));
  const gltf = await loader.loadAsync(url);
  const vrm = gltf.userData.vrm as VRM;
  VRMUtils.removeUnnecessaryVertices(gltf.scene);
  VRMUtils.combineSkeletons(gltf.scene);
  VRMUtils.rotateVRM0(vrm);
  scene.add(vrm.scene);

  // 腕を下ろす(Tポーズのままだと肩が横に張る)
  const h = vrm.humanoid;
  h.getNormalizedBoneNode('leftUpperArm')?.rotation.set(0, 0, -1.3);
  h.getNormalizedBoneNode('rightUpperArm')?.rotation.set(0, 0, 1.3);
  h.getNormalizedBoneNode('head')?.rotation.set(0.04, opt.yaw ?? 0, 0);
  vrm.update(0);
  vrm.scene.updateMatrixWorld(true);

  const head = h.getNormalizedBoneNode('head')!;
  const hp = new THREE.Vector3();
  head.getWorldPosition(hp);
  const target = hp.clone().add(new THREE.Vector3(0, 0.075 + (opt.up ?? 0), 0));

  const cam = new THREE.PerspectiveCamera(14, 1, 0.05, 20);
  const dist = 1.45 / (opt.zoom ?? 1);
  cam.position.copy(target).add(new THREE.Vector3(0, 0.02, dist));
  cam.lookAt(target);

  if (vrm.lookAt) vrm.lookAt.target = cam;

  const out: Record<string, string> = {};
  for (const [name, ex] of Object.entries(FACES)) {
    const em = vrm.expressionManager;
    if (em) {
      for (const e of em.expressions) em.setValue(e.expressionName, 0);
      for (const [k, v] of Object.entries(ex)) em.setValue(k, v);
    }
    // 揺れもの(髪)を落ち着かせる
    for (let i = 0; i < 60; i++) vrm.update(1 / 60);
    renderer.render(scene, cam);
    out[name] = renderer.domElement.toDataURL('image/png');
  }
  VRMUtils.deepDispose(vrm.scene);
  return out;
}

(window as unknown as { shoot: typeof shoot }).shoot = shoot;
(window as unknown as { ready: boolean }).ready = true;

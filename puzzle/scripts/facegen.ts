// VRM から「顔ピース」を撮る(scripts/render-faces.mjs から開かれる。ゲーム本体には入らない)
// 首から下を切り落として頭だけを撮り、まわりの透明な所を切り詰めて、ずんぐり(デフォルメ)させる
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';

const RENDER = 640; // 撮影サイズ
const OUT = 256; // 出力サイズ
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(RENDER, RENDER);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.localClippingEnabled = true;
document.body.appendChild(renderer.domElement);

// 表情(three-vrm のプリセット名と強さ)
const FACES: Record<string, Record<string, number>> = {
  normal: {},
  blink: { blink: 1 },
  happy: { happy: 1 },
  wow: { surprised: 1 },
  sad: { sad: 0.9 },
};

interface Opts {
  chin?: number; // 切り落とす高さ(頭のボーンからの差、m)。大きいほど上で切る
  squash?: number; // 縦のつぶし具合(1 = そのまま)
  widen?: number; // 横の広げ具合
  tilt?: number; // カメラの見下ろし(m)
  yaw?: number;
  back?: number; // 頭の後ろ(フードなど)を切る位置(頭のボーンから後ろへ m)。省略なら切らない
}

// 服・しっぽは消す(耳・メガネなど頭の飾りは残す)
const HIDE = /(Tops|Onepiece|Shoes|Tie|Tail|Bottoms|Gloves)/i;

async function shoot(url: string, opt: Opts): Promise<Record<string, string>> {
  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(0xffffff, 1.9));
  const key = new THREE.DirectionalLight(0xffffff, 2.0);
  key.position.set(0.3, 1.0, 1.6);
  scene.add(key);

  const loader = new GLTFLoader();
  loader.register((p) => new VRMLoaderPlugin(p));
  const gltf = await loader.loadAsync(url);
  const vrm = gltf.userData.vrm as VRM;
  VRMUtils.removeUnnecessaryVertices(gltf.scene);
  VRMUtils.combineSkeletons(gltf.scene);
  VRMUtils.rotateVRM0(vrm);
  scene.add(vrm.scene);

  const h = vrm.humanoid;
  h.getNormalizedBoneNode('leftUpperArm')?.rotation.set(0, 0, 1.3);
  h.getNormalizedBoneNode('rightUpperArm')?.rotation.set(0, 0, -1.3);
  h.getNormalizedBoneNode('head')?.rotation.set(0, opt.yaw ?? 0, 0);
  vrm.update(0);
  vrm.scene.updateMatrixWorld(true);

  const hp = new THREE.Vector3();
  h.getNormalizedBoneNode('head')!.getWorldPosition(hp);

  // あごの下で切る(首・体・服・長い髪の毛先を消す)
  const planes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -(hp.y + (opt.chin ?? -0.025)))];
  if (opt.back !== undefined) planes.push(new THREE.Plane(new THREE.Vector3(0, 0, 1), -(hp.z - opt.back)));
  vrm.scene.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    for (const mat of Array.isArray(m) ? m : [m]) {
      if (HIDE.test(mat.name)) mat.visible = false;
      mat.clippingPlanes = planes;
      (mat as THREE.ShaderMaterial).clipping = true;
      mat.needsUpdate = true;
    }
  });

  const target = hp.clone().add(new THREE.Vector3(0, 0.08, 0));
  const half = 0.2;
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.01, 10);
  cam.position.copy(target).add(new THREE.Vector3(0, opt.tilt ?? 0.12, 1.2));
  cam.lookAt(target);
  if (vrm.lookAt) vrm.lookAt.target = cam;

  const out: Record<string, string> = {};
  let box: { x0: number; y0: number; x1: number; y1: number } | null = null;
  const shots: Record<string, HTMLCanvasElement> = {};
  for (const [name, ex] of Object.entries(FACES)) {
    const em = vrm.expressionManager;
    if (em) {
      for (const e of em.expressions) em.setValue(e.expressionName, 0);
      for (const [k, v] of Object.entries(ex)) em.setValue(k, v);
    }
    for (let i = 0; i < 60; i++) vrm.update(1 / 60); // 揺れものを落ち着かせる
    renderer.render(scene, cam);
    const c = document.createElement('canvas');
    c.width = c.height = RENDER;
    c.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
    shots[name] = c;
    if (name === 'normal') box = alphaBox(c);
  }
  // どの表情も同じ切り方(ふつうの顔に合わせる)
  const b = box!;
  const bw = b.x1 - b.x0, bh = b.y1 - b.y0;
  const sq = opt.squash ?? 0.95, wd = opt.widen ?? 1.0;
  const s = Math.min(OUT / (bw * wd), OUT / (bh * sq));
  const dw = bw * wd * s, dh = bh * sq * s;
  for (const [name, c] of Object.entries(shots)) {
    const o = document.createElement('canvas');
    o.width = o.height = OUT;
    const g = o.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    const ox = (OUT - dw) / 2, oy = (OUT - dh) / 2; // まんなかにそろえる
    g.drawImage(c, b.x0, b.y0, bw, bh, ox, oy, dw, dh);
    // 下半分をまるく切って、おもち(まんじゅう)形にする
    g.globalCompositeOperation = 'destination-in';
    g.beginPath();
    g.rect(0, 0, OUT, oy + dh * 0.42);
    g.ellipse(OUT / 2, oy + dh * 0.42, dw / 2, dh * 0.58, 0, 0, Math.PI);
    g.fill();
    g.globalCompositeOperation = 'source-over';
    out[name] = o.toDataURL('image/png');
  }
  VRMUtils.deepDispose(vrm.scene);
  return out;
}

function alphaBox(c: HTMLCanvasElement) {
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      if (d[(y * c.width + x) * 4 + 3] > 24) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

(window as unknown as { shoot: typeof shoot }).shoot = shoot;
(window as unknown as { ready: boolean }).ready = true;

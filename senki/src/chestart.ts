// 宝箱の絵: Poly Haven の treasure_chest を読み込み時に一度だけ描き、本体とふたの 2 枚の画像にする。
// 種類ごとの色は材質の色を掛けて変える。ふたは CSS で開け閉めする。
import * as THREE from "three";
import { hdri, model } from "./ext.ts";

export type ChestLook = "wood" | "free" | "silver" | "gold" | "faction";
const TINT: Record<ChestLook, { wood: number; metal: number; glow: number }> = {
  wood: { wood: 0xffffff, metal: 0xffffff, glow: 0 },
  free: { wood: 0xd8f0c0, metal: 0xe0ffd0, glow: 0 },
  silver: { wood: 0x8aa6d8, metal: 0xe8f2ff, glow: 0 },
  gold: { wood: 0xd86a5a, metal: 0xffd36a, glow: 0.12 },
  faction: { wood: 0xa070d8, metal: 0xffd36a, glow: 0.12 },
};
const art = new Map<ChestLook, { body: string; lid: string }>();
const W = 400, H = 380;

export function chestImages(look: ChestLook) {
  return art.get(look)!;
}

/** すべての種類の宝箱を描いて画像にする。 */
export function renderChests() {
  const canvas = document.createElement("canvas");
  const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  r.setSize(W, H, false);
  r.setPixelRatio(1);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.1;
  r.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const h = hdri();
  if (h) {
    const pm = new THREE.PMREMGenerator(r);
    scene.environment = pm.fromEquirectangular(h).texture;
    scene.environmentIntensity = 0.8;
    pm.dispose();
  }
  const key = new THREE.DirectionalLight(0xfff0d8, 2.6);
  key.position.set(-2, 4, 3);
  const rim = new THREE.DirectionalLight(0xffd8a0, 1.4);
  rim.position.set(3, 2, -2);
  scene.add(key, rim, new THREE.AmbientLight(0xffffff, 0.25));
  const cam = new THREE.PerspectiveCamera(26, W / H, 0.1, 20);
  cam.position.set(0.55, 1.05, 2.35);
  cam.lookAt(0, 0.3, 0);
  for (const look of Object.keys(TINT) as ChestLook[]) {
    const t = TINT[look];
    const m = model("treasure_chest");
    m.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
      const metal = !/bottom|lid/.test(mesh.name);
      mat.color.setHex(metal ? t.metal : t.wood);
      if (t.glow) {
        mat.emissive.setHex(t.metal);
        mat.emissiveIntensity = metal ? t.glow * 2 : t.glow * 0.3;
      }
      mesh.material = mat;
    });
    scene.add(m);
    const shot = (lid: boolean) => {
      m.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) o.visible = /lid/.test(o.name) === lid;
      });
      r.render(scene, cam);
      return canvas.toDataURL("image/png");
    };
    art.set(look, { body: shot(false), lid: shot(true) });
    scene.remove(m);
  }
  r.dispose();
  r.forceContextLoss();
}

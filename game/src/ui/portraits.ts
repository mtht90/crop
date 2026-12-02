import * as THREE from 'three';
import { characters } from '../characters';
import { assets, VRM_CHARS } from '../render/assets';
import { ModelRig } from '../render/charModel';

/**
 * Renders each fighter's 3D model once into 2D canvases for the select screen:
 * a square face close-up for the roster tiles and a tall bust for the big
 * preview panels. Done with a small throwaway renderer after the assets load;
 * menus copy the cached canvases with drawImage (no data: URLs, CSP-friendly).
 */
export interface Portrait {
  face: HTMLCanvasElement;
  bust: HTMLCanvasElement;
  /** Wide eye-level strip for the ult cut-in. */
  eyes: HTMLCanvasElement;
}

const cache = new Map<string, Portrait>();
/** Resolves once every VRoid portrait is in (dev: tools/export-portraits.mjs). */
export let allDone: Promise<void> = Promise.resolve();

/** Stance clip per weapon so each portrait holds a characteristic pose. */
const POSE: Record<string, [string, number]> = {
  fists: ['Idle_Loop', 0.5],
  guns: ['Pistol_Idle_Loop', 0.3],
  bow: ['Spell_Simple_Idle_Loop', 0.4],
  hammer: ['Sword_Idle', 0.5],
  katana: ['Sword_Idle', 0.2],
  yoyo: ['Spell_Simple_Idle_Loop', 0.8],
  grapple: ['Pistol_Idle_Loop', 0.6],
  umbrella: ['Sword_Idle', 0.9],
  cannon: ['Idle_FoldArms_Loop', 0.5],
  cards: ['Spell_Simple_Idle_Loop', 0.6],
  rifle: ['Pistol_Idle_Loop', 0.4],
};

export function portraitsReady() {
  return cache.size > 0;
}

export function getPortrait(id: string) {
  return cache.get(id) ?? null;
}

export function buildPortraits() {
  if (cache.size || !assets.ready) return;
  const W = 384;
  const H = 480;
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa6d6, 1.8));
  const key = new THREE.DirectionalLight(0xfff4e0, 2.4);
  key.position.set(1.2, 2, 2.5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xbfd9ff, 1.6);
  rim.position.set(-2, 1.5, -1.5);
  scene.add(rim);
  const cam = new THREE.PerspectiveCamera(24, 1, 0.05, 20);

  const shootRig = (id: string, rig: ModelRig, mixer: THREE.AnimationMixer) => {
    scene.add(rig.root);
    rig.vrmDriver?.update(0);
    rig.root.updateMatrixWorld(true);
    const headNode = rig.vrmDriver?.vrm.humanoid.getNormalizedBoneNode('head') ?? rig.bones.Head;
    const head = headNode.getWorldPosition(new THREE.Vector3());

    const shot = (w: number, h: number, dist: number, lookY: number, camY = 0.04, side = 0.28) => {
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      cam.position.set(head.x + dist * side, head.y + camY, head.z + dist);
      cam.lookAt(head.x, head.y + lookY, head.z);
      renderer.clear();
      renderer.render(scene, cam);
      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      out.getContext('2d')!.drawImage(canvas, 0, 0, w, h, 0, 0, w, h);
      return out;
    };
    const face = shot(256, 256, 1.15, 0.06);
    const bust = shot(W, H, 3.0, -0.35);
    cam.fov = 14;
    const eyes = shot(640, 160, 0.85, 0.085, 0.09, 0.12);
    cam.fov = 24;
    cache.set(id, { face, bust, eyes });
    scene.remove(rig.root);
    mixer.stopAllAction();
  };

  const pending: Promise<void>[] = [];
  const pose = (rig: ModelRig) => {
    const mixer = new THREE.AnimationMixer(rig.model);
    const [clip, t] = POSE[rig.def.weapon] ?? ['Idle_Loop', 0];
    mixer.clipAction(assets.clips[clip] ?? assets.clips.Idle_Loop).play();
    mixer.setTime(t);
    rig.root.rotation.y = -0.35;
    rig.setUmbrellaOpen?.(0);
    return mixer;
  };
  for (const [id, def] of Object.entries(characters)) {
    // Stock body first (also the placeholder for VRoid characters until their portrait is in).
    const rig = new ModelRig(def, { vrm: false });
    shootRig(id, rig, pose(rig));
    if (!VRM_CHARS.includes(id)) continue;
    // VRoid bodies: pre-rendered portraits (tools/export-portraits.mjs) so the select screen
    // doesn't download every VRM; if those are missing, render once the VRM has loaded.
    const repaint = () => {
      const p = cache.get(id)!;
      document.querySelectorAll<HTMLCanvasElement>(`canvas[data-face="${id}"]`).forEach((c) => paint(c, p.face));
      document.querySelectorAll<HTMLCanvasElement>(`canvas[data-bust="${id}"]`).forEach((c) => paint(c, p.bust));
    };
    const live = () => {
      const vr = new ModelRig(def);
      return vr.vrmReady.then((ok) => {
        if (ok) {
          shootRig(id, vr, pose(vr));
          repaint();
        }
        vr.dispose();
      });
    };
    pending.push(
      (import.meta.env.DEV && location.search.includes('liveportraits') ? Promise.reject(new Error('live')) : loadStatic(id))
        .then((p) => {
          cache.set(id, p);
          repaint();
        })
        .catch(live),
    );
  }
  allDone = Promise.all(pending).then(() => {
    renderer.dispose();
    renderer.forceContextLoss();
  });
}

/** Pre-rendered portrait images (public/assets/portraits/<id>-{face,bust,eyes}.webp). */
async function loadStatic(id: string): Promise<Portrait> {
  const one = (kind: string) =>
    new Promise<HTMLCanvasElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        c.getContext('2d')!.drawImage(img, 0, 0);
        resolve(c);
      };
      img.onerror = () => reject(new Error(`${id}-${kind}`));
      img.src = `${import.meta.env.BASE_URL}assets/portraits/${id}-${kind}.webp`;
    });
  const [face, bust, eyes] = await Promise.all([one('face'), one('bust'), one('eyes')]);
  return { face, bust, eyes };
}

/** Dev: every portrait as a PNG data URL (tools/export-portraits.mjs). */
export async function dumpPortraits(ids: string[]) {
  const out: Record<string, Record<string, string>> = {};
  for (const id of ids) {
    const p = cache.get(id);
    if (p) out[id] = { face: p.face.toDataURL('image/png'), bust: p.bust.toDataURL('image/png'), eyes: p.eyes.toDataURL('image/png') };
  }
  return out;
}

/** Copies a cached portrait canvas into a canvas element on the page. */
export function paint(target: HTMLCanvasElement, src: HTMLCanvasElement | undefined) {
  if (!src) return;
  target.width = src.width;
  target.height = src.height;
  target.getContext('2d')!.drawImage(src, 0, 0);
}

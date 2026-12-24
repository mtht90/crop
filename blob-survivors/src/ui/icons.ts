import { SIG } from '../game/sigdata';
import * as THREE from 'three';
import { renderer } from '../core/render';
import { assets, bakeGeo } from '../core/assets';
import { WEAPONS } from '../game/data';
import { ITEMS } from '../game/items';
import { b64buf, hurry, json } from '../core/files';

/** Item icons are rendered from the same 3D models at load time (no extra image assets). */
export const icons: Record<string, string> = {};

let pics: Promise<void> | null = null;
/** Pictures of the weapons, all in one file; whoever shows one before they are here gets it filled in. */
export const armPics = (prio = 0) => { hurry(['assets/arms/icons.json'], prio); return (pics ??= json('assets/arms/icons.json', prio).then((j: Record<string, string>) => {
  for (const id in j) icons['a_' + id] = URL.createObjectURL(new Blob([b64buf(j[id])], { type: 'image/webp' }));
  document.querySelectorAll<HTMLImageElement>('img[data-arm]:not([src])').forEach((e) => { e.src = icons['a_' + e.dataset.arm]; });
}).catch((e) => { pics = null; throw e; })); };

export function buildIcons() {
  const S = 192; const rt = new THREE.WebGLRenderTarget(S, S, { samples: 4, colorSpace: THREE.SRGBColorSpace });
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xffffff, 0xffd0e0, 2.4));
  const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(2, 3, 4); sc.add(key);
  const rim = new THREE.DirectionalLight(0xffc0e0, 2.0); rim.position.set(-3, 1, -2); sc.add(rim);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  const buf = new Uint8Array(S * S * 4); const cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d')!;
  const out = document.createElement('canvas'); out.width = out.height = 160; const og = out.getContext('2d')!;
  const prevClear = renderer.getClearColor(new THREE.Color()); const prevA = renderer.getClearAlpha();
  const prevTM = renderer.toneMapping;

  const shot = (name: string, build: () => THREE.Object3D, rot: [number, number, number] = [0.35, -0.6, 0]) => {
    let o: THREE.Object3D; try { o = build(); } catch (e) { console.warn('icon failed', name, e); return; }
    if (!o) return; const pivot = new THREE.Group(); pivot.add(o); sc.add(pivot);
    const box = new THREE.Box3().setFromObject(o); const c = box.getCenter(new THREE.Vector3()); o.position.sub(c);
    pivot.rotation.set(...rot); pivot.updateMatrixWorld(true);
    const sph = new THREE.Box3().setFromObject(pivot).getBoundingSphere(new THREE.Sphere());
    cam.position.set(0, 0, sph.radius / Math.sin(THREE.MathUtils.degToRad(15)) * 1.02); cam.lookAt(0, 0, 0);
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(sc, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, S, S, buf); renderer.setRenderTarget(null);
    const img = g.createImageData(S, S);
    for (let y = 0; y < S; y++) img.data.set(buf.subarray((S - 1 - y) * S * 4, (S - y) * S * 4), y * S * 4);
    g.putImageData(img, 0, 0); og.clearRect(0, 0, 160, 160); og.drawImage(cv, 0, 0, 160, 160);
    icons[name] = out.toDataURL('image/png');
    sc.remove(pivot);
  };
  const model = (n: string, tint?: number, emi = 0) => () => {
    const grp = new THREE.Group();
    for (const { geo, mat } of bakeGeo(assets.models[n], 1, 'mid')) {
      let m: any = mat;
      if (tint != null) m = new THREE.MeshStandardMaterial({ color: tint, emissive: tint, emissiveIntensity: emi, roughness: 0.25, metalness: 0.2 });
      grp.add(new THREE.Mesh(geo, m));
    }
    return grp;
  };
  renderer.toneMapping = THREE.NoToneMapping;
  // skill icons: painted spell art (Painterly Spell Icons, J. W. Bjerk, CC-BY 3.0)
  for (const w of WEAPONS) { icons['w_' + w.id] = `assets/ui/skills/${w.id}.jpg`; }
  for (const id of Object.keys(SIG)) icons['g_' + id] = `assets/ui/sig/${id}.jpg`;
  // equipment: painted item icons (Fantasy Icon Pack, Ravenmore, CC-BY 3.0)
  for (const i of ITEMS) icons['i_' + i.id] = `assets/ui/items/${i.icon}.webp`;
  shot('coin', model('Coin_Star', 0xffd257, 0.25), [0.15, 0.4, 0]);
  shot('ui_stone', model('Crystal1', 0x4fb8ff, 0.3), [0.45, 0.75, 0.35]);
  shot('ui_mission', model('Scroll'), [0.7, 0.35, 0.75]);
  shot('ui_power', model('Sword', 0xffc93e, 0.35), [0.2, 0.3, -0.75]);
  renderer.toneMapping = prevTM; renderer.setClearColor(prevClear, prevA); rt.dispose();
}

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export type Assets = { part: (n: string) => THREE.Mesh[]; geo: (n: string) => THREE.BufferGeometry; make: (n: string) => THREE.Group; /** 動く部品のつながりを残したまま、1つ作る */ rig: (n: string) => THREE.Object3D; tex: Record<'grass' | 'soil' | 'tufts' | 'plants' | 'sky' | 'stars' | 'blood', THREE.Texture>; hands: { scene: THREE.Group; animations: THREE.AnimationClip[] }; /** 農夫 */ folk: { scene: THREE.Group; animations: THREE.AnimationClip[] } };
export async function loadAssets(onStep: (k: number) => void): Promise<Assets> {
  let done = 0; const tick = <T>(v: T) => { onStep(++done / 18); return v; };
  const tl = new THREE.TextureLoader(), names = ['grass', 'soil', 'tufts', 'plants', 'sky', 'stars', 'blood'] as const;
  // 中の絵は <img> で読む(fetch(blob:) を禁じている置き場所でも動くように)
  const gl = new GLTFLoader().register((p) => { (p as unknown as { textureLoader: THREE.Loader }).textureLoader = new THREE.TextureLoader(p.options.manager); return { name: 'img' }; });
  const [g, hd, ho, ro, to, sp, vc, fk, bm, yd, lb, ph, ...ts] = await Promise.all([gl.loadAsync('./models/farm.glb').then(tick), gl.loadAsync('./models/hands.glb').then(tick), gl.loadAsync('./models/holes.glb').then(tick), gl.loadAsync('./models/robo.glb').then(tick), gl.loadAsync('./models/tools.glb').then(tick), gl.loadAsync('./models/shop.glb').then(tick), gl.loadAsync('./models/vac.glb').then(tick), gl.loadAsync('./models/folk.glb').then(tick), gl.loadAsync('./models/bomb.glb').then(tick), gl.loadAsync('./models/yard.glb').then(tick), gl.loadAsync('./models/lab.glb').then(tick), gl.loadAsync('./models/phone.glb').then(tick), ...names.map((n) => tl.loadAsync(`./tex/${n}.webp`).then(tick))]);
  const tex = Object.fromEntries(names.map((n, i) => [n, ts[i]])) as Assets['tex'];
  for (const n of names) { const t = tex[n]; t.anisotropy = 8; if (n === 'grass' || n === 'soil') t.wrapS = t.wrapT = THREE.RepeatWrapping; else t.colorSpace = THREE.SRGBColorSpace; if (n === 'tufts' || n === 'plants') t.flipY = false; }
  tex.sky.wrapS = THREE.RepeatWrapping; tex.stars.wrapS = tex.stars.wrapT = THREE.MirroredRepeatWrapping;
  const map = new Map<string, THREE.Mesh[]>();
  const lam = new Map<THREE.Material, THREE.Material>();
  const flat = (s: THREE.MeshStandardMaterial) => { if (!lam.has(s)) { const m = new THREE.MeshLambertMaterial({ map: s.map, color: s.color, side: s.side, alphaTest: s.alphaTest, name: s.name, emissiveMap: s.emissiveMap, emissive: s.emissiveMap ? 0xffffff : 0 }); if (s.map) s.map.anisotropy = 8; lam.set(s, m); } return lam.get(s)!; };
  for (const s of [ro, to, ph]) s.scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.material = flat(o.material as THREE.MeshStandardMaterial); o.castShadow = o.receiveShadow = true; } });
  g.scene.updateMatrixWorld(true); ho.scene.updateMatrixWorld(true); sp.scene.updateMatrixWorld(true); vc.scene.updateMatrixWorld(true); yd.scene.updateMatrixWorld(true); lb.scene.updateMatrixWorld(true);
  for (const top of [...g.scene.children, ...ho.scene.children, ...sp.scene.children, ...vc.scene.children, ...yd.scene.children, ...lb.scene.children]) {
    const l: THREE.Mesh[] = [];
    top.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const s = o.material as THREE.MeshStandardMaterial;
      flat(s); o.geometry.applyMatrix4(o.matrixWorld); l.push(new THREE.Mesh(o.geometry, lam.get(s)!));
    });
    map.set(top.name, l);
  }
  fk.scene.traverse((o) => { if (o instanceof THREE.Mesh) o.material = flat(o.material as THREE.MeshStandardMaterial); });
  { const l: THREE.Mesh[] = []; bm.scene.updateMatrixWorld(true); bm.scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.applyMatrix4(o.matrixWorld); const m = flat(o.material as THREE.MeshStandardMaterial) as THREE.MeshLambertMaterial; m.color.multiplyScalar(1.5); l.push(new THREE.Mesh(o.geometry, m)); } }); /* まん中を原点に、長さ 0.44m に */ const b = new THREE.Box3(); for (const m of l) b.expandByObject(m, true); const c = b.getCenter(new THREE.Vector3()), k = 0.44 / (b.max.y - b.min.y); for (const m of l) m.geometry.translate(-c.x, -c.y, -c.z).scale(k, k, k); map.set('bomb', l); }
  hd.scene.traverse((o) => { if (o instanceof THREE.Mesh) { const m = o.material as THREE.MeshStandardMaterial; o.material = new THREE.MeshLambertMaterial({ map: m.map }); } });
  /* 選別機は、元の色が暗いので明るくする */ for (const n of ['sortBody', 'sortHead']) for (const m of map.get(n)!) { const k = (m.material as THREE.MeshLambertMaterial).clone(); k.onBeforeCompile = (h) => { h.fragmentShader = h.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = pow(diffuseColor.rgb, vec3(0.56)) * 0.92;'); }; k.customProgramCacheKey = () => 'sorter'; m.material = k; }
  const part = (n: string) => { const p = map.get(n); if (!p) throw new Error('部品がない: ' + n); return p; };
  return { part, tex, rig: (n) => { const o = ro.scene.getObjectByName(n) ?? to.scene.getObjectByName(n) ?? ph.scene.getObjectByName(n); if (!o) throw new Error('部品がない: ' + n); return o.clone(true); }, hands: { scene: hd.scene, animations: hd.animations }, folk: { scene: fk.scene, animations: fk.animations }, geo: (n) => part(n)[0].geometry, make: (n) => { const o = new THREE.Group(); for (const m of part(n)) { const c = new THREE.Mesh(m.geometry, m.material); c.castShadow = c.receiveShadow = true; o.add(c); } return o; } };
}

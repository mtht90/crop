// 開発用: キャラと敵の小さな絵を作る(dev/thumbs.html から Playwright で呼ぶ)
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadMotions } from './motion';
import { url } from './assets';
import { EnemyActor, UnitActor, type Actor } from './actor';
import { ENEMIES, UNITS } from './data';

const S = 512;
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(S, S, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.5;
scene.add(new THREE.HemisphereLight(0xeaf4ff, 0x8a7a6a, 1.3));
const sun = new THREE.DirectionalLight(0xfff2dd, 2.4);
sun.position.set(2, 4, 5);
scene.add(sun);
const rim = new THREE.DirectionalLight(0xbfe0ff, 1.6);
rim.position.set(-3, 3, -4);
scene.add(rim);
const cam = new THREE.PerspectiveCamera(24, 1, 0.05, 100);

function shot(a: Actor, kind: 'u' | 'e') {
  scene.add(a.root);
  a.update(0.45);
  a.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(a.body, true);
  const h = box.max.y - box.min.y;
  const c = box.getCenter(new THREE.Vector3());
  let top: number, bottom: number;
  if (kind === 'u') { top = box.max.y + h * 0.03; bottom = box.max.y - h * 0.78; }
  else { top = box.max.y + h * 0.06; bottom = box.min.y - h * 0.04; }
  const span = Math.max(top - bottom, (box.max.x - box.min.x) * 1.08, (box.max.z - box.min.z) * 0.9);
  const cy = (top + bottom) / 2;
  const d = span / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
  cam.position.set(c.x + d * 0.18, cy + span * 0.08, c.z + d);
  cam.lookAt(c.x, cy, c.z);
  renderer.render(scene, cam);
  const data = renderer.domElement.toDataURL('image/png');
  scene.remove(a.root);
  a.dispose();
  return data;
}

async function run() {
  await loadMotions(url('assets/anim/motions.json'));
  const out: Record<string, string> = {};
  const only = new URLSearchParams(location.search).get('only')?.split(',');
  for (const u of UNITS) {
    if (only && !only.includes(u.id)) continue;
    const a = await UnitActor.create(u, false);
    a.body.rotation.y = 0.25;
    a.play('idle');
    out['u_' + u.id] = shot(a, 'u');
  }
  for (const e of only ? [] : ENEMIES) {
    const a = await EnemyActor.create(e, 100);
    a.body.rotation.y = -0.55;
    a.play('idle');
    out['e_' + e.id] = shot(a, 'e');
  }
  return out;
}
(window as unknown as { __thumbs: Promise<Record<string, string>> }).__thumbs = run();

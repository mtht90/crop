import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { assets } from '../render/assets';
import { loadVrm, VrmDriver } from '../render/vrmRig';

/** Dev page (#vrm): a VRM driven by the game's skeleton, next to the skeleton itself. */
export async function vrmTest(root: HTMLElement) {
  const q = new URLSearchParams(location.search);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  root.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8fb8e8);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x886655, 2));
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(2, 4, 3);
  scene.add(sun);
  const cam = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 100);
  cam.position.set(0, 1.0, q.has('solo') ? 3.0 : 4.5);
  const controls = new OrbitControls(cam, renderer.domElement);
  controls.target.set(0, 0.95, 0);
  controls.update();

  const proxy = clone(assets.models.male.scene);
  proxy.position.x = -0.8;
  proxy.visible = !q.has('solo');
  scene.add(proxy);
  const vrm = await loadVrm(q.get('vrm') ?? 'dev/test.vrm');
  vrm.scene.position.x = q.has('solo') ? 0 : 0.8;
  if (q.has('yaw')) vrm.scene.rotation.y = Number(q.get('yaw'));
  scene.add(vrm.scene);
  const driver = new VrmDriver(proxy, vrm);

  const mixer = new THREE.AnimationMixer(proxy);
  const clipName = q.get('clip');
  if (clipName && assets.clips[clipName]) mixer.clipAction(assets.clips[clipName]).play();
  const t0 = Number(q.get('t') ?? 0);
  mixer.update(t0);
  const handle = { mixer, driver, renderer, scene, cam, step: (dt: number) => { mixer.update(dt); driver.update(dt); renderer.render(scene, cam); } };
  (window as unknown as { __vrm: typeof handle }).__vrm = handle;
  const clock = new THREE.Clock();
  const loop = () => {
    const dt = q.has('paused') ? 0 : clock.getDelta();
    handle.step(dt);
    requestAnimationFrame(loop);
  };
  loop();
}

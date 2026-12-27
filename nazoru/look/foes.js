// 敵。glb を読み、高さをそろえて足元を原点に置く。動きは「待ち」と「攻撃」の 2 つだけ使う
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FOES } from './foelist.js';
export { FOES };
const cache = {};
export const loadFoe = k => cache[k] ||= make(FOES[k]).catch(e => { delete cache[k]; throw e; });
async function make(o) {
  const l = new GLTFLoader(); l.register(p => { p.textureLoader = new THREE.TextureLoader(); return { name: 'img' }; });
  const gl = await l.loadAsync(o.url), root = gl.scene, spin = new THREE.Group(), g = new THREE.Group(), mix = new THREE.AnimationMixer(root), clip = n => gl.animations.find(a => a.name === n);
  for (const n of o.hide || []) root.traverse(q => { if (q.name === n) q.visible = false; });
  root.traverse(q => { if (q.isLight || q.isCamera) q.visible = false; if (q.isMesh) { q.castShadow = true; q.frustumCulled = false; for (const m of [].concat(q.material)) { if (m.metalness > .6) m.metalness = .6; if (m.map && !m.emissiveMap) { m.emissiveMap = m.map; m.emissive.set('#fff'); m.emissiveIntensity = o.lit ?? .22; } } } });
  const idle = mix.clipAction(clip(o.idle) || gl.animations[0]), atk = o.attack && mix.clipAction(clip(o.attack)); idle.time = o.at || 0; idle.play(); mix.update(0);
  spin.add(root); spin.rotation.y = Math.PI + (o.yaw || 0); g.add(spin); g.updateMatrixWorld(true);
  const box = new THREE.Box3(), v = new THREE.Vector3(); // 骨で動かした後の形で測る
  root.traverseVisible(q => { if (!q.isMesh) return; const n = q.geometry.attributes.position.count, st = Math.max(1, n / 1500 | 0); for (let i = 0; i < n; i += st) { q.getVertexPosition(i, v); box.expandByPoint(v.applyMatrix4(q.matrixWorld)); } });
  const s = o.h / (box.max.y - box.min.y), c = box.getCenter(v); spin.scale.setScalar(s); spin.position.set(-c.x * s + (o.x || 0), -box.min.y * s, -c.z * s + (o.z || 0));
  g.size = .91; g.float = o.float || 0; let last = 0;
  g.tick = t => { mix.update(Math.min(.1, Math.max(0, t - last)) * (o.speed || 1)); last = t; };
  if (atk) { atk.setLoop(THREE.LoopOnce); atk.clampWhenFinished = false; g.attack = () => { atk.reset(); atk.timeScale = Math.max(1, atk.getClip().duration / 1.15) / (o.speed || 1); atk.fadeIn(.1).play(); idle.crossFadeTo(atk, .1); }; mix.addEventListener('finished', () => { idle.reset().fadeIn(.2).play(); atk.fadeOut(.2); }); }
  return g;
}

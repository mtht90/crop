// 敵。glb を読み、高さをそろえて足元を原点に置く。動きは待ち・攻撃・ひるみ・たおれの 4 つ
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
  root.traverse(q => { if (q.isLight || q.isCamera) q.visible = false; if (q.isMesh) { q.castShadow = true; q.frustumCulled = false; for (const m of [].concat(q.material)) { if (m.metalness > .6) m.metalness = .6; if (m.map && !m.emissiveMap) { m.emissiveMap = m.map; m.emissive.set('#fff'); m.emissiveIntensity = o.lit ?? .25; } } } });
  const act = n => { const c = clip(n); if (!c) return null; const a = mix.clipAction(c); return a; }, idle = act(o.idle) || mix.clipAction(gl.animations[0]), one = {}; idle.play(); mix.update(0);
  spin.add(root); spin.rotation.y = Math.PI + (o.yaw || 0); g.add(spin); g.updateMatrixWorld(true);
  const box = new THREE.Box3(), v = new THREE.Vector3(); // 骨で動かした後の形で測る
  root.traverseVisible(q => { if (!q.isMesh) return; const n = q.geometry.attributes.position.count, st = Math.max(1, n / 1500 | 0); for (let i = 0; i < n; i += st) { q.getVertexPosition(i, v); box.expandByPoint(v.applyMatrix4(q.matrixWorld)); } });
  const s = o.h / (box.max.y - box.min.y), c = box.getCenter(v); spin.scale.setScalar(s); spin.position.set(-c.x * s + (o.x || 0), -box.min.y * s, -c.z * s + (o.z || 0));
  g.size = .91; g.float = o.float || 0; let last = 0;
  g.tick = t => { mix.update(Math.min(.1, Math.max(0, t - last)) * (o.speed || 1)); last = t; };
  let now = idle; const to = (a, sp) => { if (!a) return; a.reset(); a.setLoop(a === idle ? THREE.LoopRepeat : THREE.LoopOnce); a.clampWhenFinished = true; a.timeScale = sp; a.play(); if (now !== a) now.crossFadeTo(a, .08); now = a; };
  mix.addEventListener('finished', () => { if (now !== one.death) to(idle, 1); });
  for (const n of ['attack', 'hit', 'death']) one[n] = act(o[n]);
  g.attack = () => to(one.attack, one.attack && one.attack.getClip().duration / .95); g.hurt = () => { if (now === idle || now === one.hit) to(one.hit, 1.6); }; g.die = () => to(one.death, one.death && one.death.getClip().duration / .6); g.revive = () => to(idle, 1);
  return g;
}

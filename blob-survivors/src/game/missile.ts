import * as THREE from 'three';
import { scene, camera } from '../core/render';
import { assets, bakeGeo } from '../core/assets';
import { fbPop, glint, flash, R } from '../fx/fx';

/** The magic missile's look: a spinning star with a ribbon behind it that bursts into little stars. Everything is pooled. */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), _p = V(), _d = V(), _c = V();
const N = 16, LEN = 0.42; // points of a ribbon, and how many seconds of flight it shows
const CANDY = [0xffe27a, 0xffa8d8, 0x9fe4ff];

/** A tapering ribbon that faces the camera, hard-edged like the rest: white core, colour, darker rim. */
class Ribbon {
  mesh: THREE.Mesh; mat: THREE.ShaderMaterial; pts: { p: THREE.Vector3; t: number }[] = []; pos = new Float32Array(N * 6); t = 0; w = 0.13; live = true;
  constructor() {
    const g = new THREE.BufferGeometry(), uv = new Float32Array(N * 4), ix: number[] = [];
    for (let i = 0; i < N; i++) { uv.set([i / (N - 1), -1, i / (N - 1), 1], i * 4); if (i < N - 1) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix);
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { a: { value: new THREE.Color(0xffec9a) }, b: { value: new THREE.Color(0xffb4d8) }, rim: { value: new THREE.Color(0xffbe5a) }, t: { value: 0 } },
      vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 u; uniform vec3 a, b, rim; uniform float t;
        void main(){ float k = u.x, y = abs(u.y), e = 1.0 - k * k * 0.25 + (0.10 * sin(k * 26.0 - t * 30.0 + sign(u.y) * 1.3) + 0.06 * sin(k * 47.0 - t * 41.0)) * k; if (y > e) discard;
          float core = 0.48 * (1.0 - k * 1.25); vec3 c = mix(a, b, smoothstep(0.1, 0.9, k)); c = y < core ? vec3(1.0) : y < core + 0.16 ? mix(c, vec3(1.0), 0.55) : c; c = mix(c, rim, step(e - 0.2, y) * 0.75);
          gl_FragColor = vec4(c, 1.0 - smoothstep(0.7, 1.0, k)); }` });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 0.5; scene.add(this.mesh);
  }
  step(dt: number, head: THREE.Vector3 | null) {
    this.t += dt; this.mat.uniforms.t.value = this.t; const L = this.pts; if (head) L.unshift({ p: head.clone(), t: this.t }); while (L.length && this.t - L[L.length - 1].t > LEN) L.pop();
    this.mesh.visible = L.length > 2; if (L.length < 3) return;
    for (let i = 0; i < N; i++) {
      const f = i / (N - 1) * (L.length - 1), a = Math.floor(f), b = Math.min(L.length - 1, a + 1); _p.copy(L[a].p).lerp(L[b].p, f - a); _d.copy(L[Math.max(0, a - 1)].p).sub(L[Math.min(L.length - 1, b + 1)].p);
      _d.cross(_c.copy(camera.position).sub(_p)).normalize().multiplyScalar(this.w * (i ? Math.pow(1 - i / (N - 1), 0.8) + 0.04 : 0.8)); this.pos.set([_p.x + _d.x, _p.y + _d.y, _p.z + _d.z, _p.x - _d.x, _p.y - _d.y, _p.z - _d.z], i * 6);
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }
}
const ribbons: Ribbon[] = [], stars: THREE.Group[] = []; let geo: THREE.BufferGeometry, body: THREE.Material, line: THREE.Material;
function newStar() {
  geo ??= bakeGeo(assets.models.Star, 0.62, 'mid')[0].geo; body ??= new THREE.MeshToonMaterial({ color: 0xffe68a, emissive: 0xffc83a, emissiveIntensity: 0.75 }); line ??= new THREE.MeshBasicMaterial({ color: 0xe08a20, side: THREE.BackSide });
  const g = new THREE.Group(), m = new THREE.Mesh(geo, body), o = new THREE.Mesh(geo, line); m.castShadow = true; o.scale.setScalar(1.11); m.add(o); g.add(m); scene.add(g); return g;
}
export class StarShot {
  rib: Ribbon; obj: THREE.Group; t = R(0, 6); mote = 0;
  constructor(public k: number) { this.rib = ribbons.find((r) => !r.live) ?? (ribbons.push(new Ribbon()), ribbons[ribbons.length - 1]); this.rib.live = true; this.rib.pts.length = 0; this.rib.w = 0.13 * k; this.obj = stars.pop() ?? newStar(); this.obj.visible = false; }
  move(x: number, y: number, z: number, dt: number) {
    this.t += dt; this.obj.visible = true; this.obj.position.set(x, y, z); this.obj.scale.setScalar(this.k); this.obj.quaternion.copy(camera.quaternion); this.obj.children[0].rotation.set(0, Math.sin(this.t * 7) * 0.6, -this.t * 9); this.rib.step(dt, _c.set(x, y, z));
    if ((this.mote -= dt) <= 0) { this.mote = R(0.03, 0.06); glint('symbol_02', _p.set(x + R(-0.15, 0.15), y + R(-0.15, 0.15), z + R(-0.15, 0.15)), R(0.18, 0.32) * this.k, CANDY[Math.random() < 0.5 ? 0 : 1], 0.5, { vel: V(R(-0.6, 0.6), R(-0.2, 0.6), R(-0.6, 0.6)), grow: -0.6, normal: true, rot: R(0, 6) }); }
  }
  end() { if (!this.obj.visible && stars.includes(this.obj)) return; this.obj.visible = false; stars.push(this.obj); this.rib.live = false; }
}
/** The ribbons whose star is gone run out by themselves. */
export function fadeRibbons(dt: number) { for (const r of ribbons) if (!r.live && r.pts.length) { r.step(dt, null); if (!r.pts.length) r.mesh.visible = false; } }
export function dropRibbons() { for (const r of ribbons) if (!r.live) { r.pts.length = 0; r.mesh.visible = false; } }
/** Off the hand: a handful of stars. */
export function starCast(p: THREE.Vector3) {
  for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283; glint('symbol_02', p, 0.34, CANDY[i % 2], 0.4, { normal: true, vel: V(Math.cos(a) * 2.4, Math.sin(a) * 2.4, 0), grow: -0.4 }); } glint('f_flarefour', p, 1.4, 0xfff0b0, 0.22);
}
export function starHit(x: number, y: number, z: number, big = 1) {
  const p = V(x, y, z); flash(p, 0xffb52e, 2.5, 0.2, 5); fbPop('v_ring', p, 2.8 * big, 0xffb52e, { fps: 60 }); glint('f_nova', p, 1.5 * big, 0xfff0a0, 0.2, { grow: 0.5 });
  for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + R(-0.2, 0.2), v = R(2.5, 4.5); glint('symbol_02', p, R(0.3, 0.52) * big, CANDY[i % 3], 0.6, { normal: true, vel: V(Math.cos(a) * v, Math.sin(a) * v + 1, R(-1, 1)), g: 6, grow: -0.5, rot: R(0, 6) }); }
}

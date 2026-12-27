import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { loadFighter, sample } from './char.js';
import { WORLDS, dot } from './worlds.js';
import { Board, COLORS } from './board.js';

const $ = i => document.getElementById(i), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, V = (a, b, c) => new THREE.Vector3(a, b, c);
const CHARS = { kitsune: { name: 'コン', url: 'chars/kitsune.glb', sword: 'katana' }, ki: { name: 'キイ', url: 'chars/ki.glb', sword: 'sword' } };
const R = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: false, powerPreference: 'high-performance' });
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.toneMapping = THREE.NoToneMapping;
const cam = new THREE.PerspectiveCamera(38, 1, .1, 140), scene = new THREE.Scene();
const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }), comp = new EffectComposer(R, rt), bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .4, .55, .93);
comp.addPass(new RenderPass(scene, cam)); comp.addPass(bloom); comp.addPass(new OutputPass());
const sun = new THREE.DirectionalLight(), hemi = new THREE.HemisphereLight(); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 5, bottom: -4, near: 1, far: 22 }); sun.shadow.normalBias = .03; sun.target.position.set(0, 0, 2); sun.shadow.radius = 3; scene.add(sun, sun.target, hemi);
scene.fog = new THREE.Fog('#fff', 10, 50);

// 立ち位置。カメラは +Z を見るので、画面の左が +X
const HOME = V(.62, 0, 0), FOE = V(-.5, 0, 4.1), GAP = FOE.clone().add(V(.34, 0, -1.32)), FACE = Math.atan2(FOE.x - HOME.x, FOE.z - HOME.z);
let world, wkey, group, foe, fig, ckey, T = 0, fx = [], stop = 0, slow = 0, shake = 0, zoom = 0, el = 0, pend = null, foeA = { hit: 0, atk: -1, dead: 0, flash: 0 }, foeMats = [];
let G = { fhp: 1, fmax: 180, turn: 3, hp: 100 };
const accent = () => COLORS[world.gem][el];

function setWorld(k) {
  wkey = k; world = WORLDS[k]; if (group) scene.remove(group); if (foe) scene.remove(foe);
  group = new THREE.Group(); world.build(group); scene.add(group);
  const w = world; scene.fog.color.set(w.fog[0]); scene.fog.near = w.fog[1]; scene.fog.far = w.fog[2];
  sun.color.set(w.light[0]); sun.intensity = w.light[1]; sun.position.set(...w.light[2]).add(sun.target.position); hemi.color.set(w.hemi[0]); hemi.groundColor.set(w.hemi[1]); hemi.intensity = w.hemi[2]; bloom.strength = w.bloom; bloom.threshold = k === 'night' ? .8 : .96;
  foe = new THREE.Group(); foe.add(w.foe()); foe.size = (foe.children[0].size || .9) * 1.1; foe.position.copy(FOE); foe.rotation.y = -.12; foe.scale.setScalar(foe.size); scene.add(foe);
  foeMats = []; foe.traverse(o => { if (o.material?.emissive) { foeMats.push([o.material, o.material.emissive.clone(), o.material.emissiveIntensity]); } });
  const b = document.body.style; for (const p of ['bg', 'board', 'ink', 'bar', 'font']) b.setProperty('--' + p, w.ui[p]);
  board.skin(w.gem); G.fhp = G.fmax; G.turn = 3; $('fname').textContent = w.enemy; hud(); lookChar(); press('ws', k);
}
const figs = {};
async function setChar(k) {
  press('cs', k); ckey = k; $('load').hidden = !!figs[k];
  if (!figs[k]) {
    const f = await loadFighter(CHARS[k].url, e => { if (ckey === k) $('pct').textContent = e.total ? Math.min(99, e.loaded / e.total * 100 | 0) + '%' : (e.loaded / 1e6).toFixed(1) + 'MB'; });
    f.home = HOME; f.gap = GAP; f.face = FACE; f.sword = sword(CHARS[k].sword); figs[k] = f;
  }
  if (ckey !== k) return; if (fig) scene.remove(fig.root, fig.sword); fig = figs[k]; fig.att = null; pend = null; board.lock = false; scene.add(fig.root, fig.sword); lookChar(); $('load').hidden = true;
}
function lookChar() { fig?.root.traverse(o => { for (const m of [].concat(o.material || [])) if (m.isMToonMaterial) { m.parametricRimColorFactor?.set(world.rim).multiplyScalar(wkey === 'night' ? .55 : .3); m.parametricRimFresnelPowerFactor = 3.2; m.parametricRimLiftFactor = 0; m.rimLightingMixFactor = .4; } }); }
function sword(kind) { // +Y が刃先。にぎりは原点
  const g = new THREE.Group(), kat = kind === 'katana', s = new THREE.Shape(), L = 1.12, w = kat ? .021 : .036;
  if (kat) { s.moveTo(-w, .12); s.quadraticCurveTo(-w - .045, L * .6, .028, L); s.quadraticCurveTo(w - .035, L * .6, w, .12); } else { s.moveTo(-w, .12); s.lineTo(-w * .8, L - .13); s.lineTo(0, L); s.lineTo(w * .8, L - .13); s.lineTo(w, .12); } s.closePath();
  const bl = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: .009, bevelEnabled: true, bevelSize: .007, bevelThickness: .006, bevelSegments: 1, curveSegments: 14 }), new THREE.MeshStandardMaterial({ color: '#dfe8f2', metalness: .35, roughness: .25, emissive: '#8fa9c4', emissiveIntensity: .35 })); bl.position.z = -.005;
  const m = c => new THREE.MeshLambertMaterial({ color: c }); g.add(bl);
  const gr = new THREE.Mesh(new THREE.CylinderGeometry(.017, .019, .25, 10), m(kat ? '#3a2350' : '#5a3d2a')); gr.position.y = -.01; const gd = new THREE.Mesh(kat ? new THREE.CylinderGeometry(.05, .05, .012, 20) : new THREE.BoxGeometry(.2, .028, .04), m('#d9a94a')); gd.position.y = .115; const pm = new THREE.Mesh(new THREE.SphereGeometry(.026, 12, 10), m('#d9a94a')); pm.position.y = -.14; g.add(gr, gd, pm);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; }); g.blade = bl.material; return g;
}

// 剣の軌跡。1 コマの間も細かく刻んで、なめらかな弧にする
const TN = 64, tg = new THREE.BufferGeometry(), tp = new Float32Array(TN * 6), ta = new Float32Array(TN * 2), ti = []; for (let i = 0; i < TN - 1; i++) ti.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
tg.setAttribute('position', new THREE.BufferAttribute(tp, 3)); tg.setAttribute('a', new THREE.BufferAttribute(ta, 1)); tg.setAttribute('e', new THREE.BufferAttribute(new Float32Array(TN * 2).map((_, i) => i % 2), 1)); tg.setIndex(ti);
const tm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color() } }, vertexShader: 'attribute float a,e;varying float v,w;void main(){v=a;w=e;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform vec3 c;varying float v,w;void main(){float k=smoothstep(.05,1.,w);gl_FragColor=vec4(mix(c*1.15,vec3(1.25),smoothstep(.72,1.,w)*v),v*k*.95);}' });
const trail = new THREE.Mesh(tg, tm); trail.frustumCulled = false; scene.add(trail); let tr = [];
function swing(dt) {
  tr.forEach(p => p.life -= dt / .26); const f = fig;
  if (f.att && dt > 0) { const t1 = f.t, t0 = Math.max(0, t1 - dt), n = Math.max(1, Math.ceil(dt / .004)); for (let i = 1; i <= n; i++) { const t = t0 + (t1 - t0) * i / n; if (!f.att.slash.some(s => t >= s[0] && t <= s[1])) continue; const o = f.edge(sample(f.att.keys, t), [V(0, 0, 0), V(0, 0, 0)]); tr.unshift({ a: o[0].clone(), b: o[1].clone(), life: 1 - (n - i) * .02, cut: f.att.slash.findIndex(s => t >= s[0] && t <= s[1]) }); } }
  tr = tr.filter(p => p.life > 0).slice(0, TN);
  for (let i = 0; i < TN; i++) { const p = tr[Math.min(i, tr.length - 1)]; if (p) { p.a.toArray(tp, i * 6); p.b.toArray(tp, i * 6 + 3); } const v = i < tr.length && !(tr[i + 1] && tr[i + 1].cut !== p.cut) && !(tr[i - 1] && tr[i - 1].cut !== p.cut) ? Math.max(0, p.life) : 0; ta[i * 2] = ta[i * 2 + 1] = v; }
  tg.attributes.position.needsUpdate = tg.attributes.a.needsUpdate = true; trail.visible = tr.length > 1;
}
// 火花・輪・光
const ringT = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.strokeStyle = '#fff'; x.lineWidth = 7; x.beginPath(); x.arc(64, 64, 54, 0, 7); x.stroke(); return new THREE.CanvasTexture(c); })();
const slashT = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 32; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(0, 16); x.quadraticCurveTo(128, 0, 256, 16); x.quadraticCurveTo(128, 32, 0, 16); x.fill(); return new THREE.CanvasTexture(c); })();
function spr(map, color, pos, s, life, o = {}) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, transparent: true, depthWrite: false, depthTest: !o.top, blending: o.add === false ? THREE.NormalBlending : THREE.AdditiveBlending, rotation: o.rot || 0 })); m.position.copy(pos); scene.add(m); fx.push({ m, s, life, t: 0, v: o.v, g: o.g || 0, grow: o.grow || 0, wide: o.wide || 1 }); }
function burst(p, n, big) {
  const c = accent(); spr(dot(), '#ffffff', p, big ? 1.5 : .8, .14, { top: 1 }); spr(ringT, c, p, big ? 1.2 : .6, .34, { grow: big ? 9 : 5, top: 1, add: false }); spr(slashT, '#ffffff', p, big ? 3.4 : 2, .15, { rot: Math.random() * 3, wide: .14, top: 1 });
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.3, u = Math.random() * 2.2 - .5, s = 1.5 + Math.random() * (big ? 5 : 3); spr(dot(), i % 3 ? c : '#ffffff', p, .1 + Math.random() * .16, .35 + Math.random() * .4, { v: V(Math.cos(a) * s, u * s * .7 + 1, Math.sin(a) * s * .5 - 1), g: 7, add: wkey === 'night' }); }
}
function num(t, p, s, c = '#fff') { const q = p.clone().project(cam), e = document.createElement('span'), r = $('gl').getBoundingClientRect(); e.textContent = t; e.style.cssText = `left:${(q.x + 1) / 2 * r.width + (Math.random() - .5) * 40}px;top:${Math.max(110, (1 - q.y) / 2 * r.height)}px;font-size:${s}px;color:${c}`; $('num').append(e); setTimeout(() => e.remove(), 950); }

const board = new Board($('bd'), (n, k) => {
  if (!fig) return; el = k; board.lock = true; const a = n < 5 ? 'light' : n < 8 ? 'mid' : 'heavy', total = n * (n + 1) / 2, hits = a === 'light' ? [1] : a === 'mid' ? [.4, .6] : [.15, .15, .2, .5];
  tm.uniforms.c.value.set(accent()); fig.sword.blade.emissive.set(accent()); fig.play(a); let sum = 0; pend = { n, k, hits: hits.map((h, i) => { const d = i === hits.length - 1 ? total - sum : Math.round(total * h); sum += d; return d; }), i: 0, a };
});
function step(dt) { // 技の進みにあわせて当たり・締めを処理
  if (pend) {
    const at = fig.att; if (at && pend.i < pend.hits.length && fig.t >= at.hits[pend.i]) {
      const last = pend.i === pend.hits.length - 1, big = pend.a === 'heavy' && last, p = foe.position.clone().add(V(.1, 1.05, -.6)), d = pend.hits[pend.i++];
      if (pend.k === 3 && last) { G.hp = Math.min(100, G.hp + pend.n * 3); num('+' + pend.n * 3, fig.root.position.clone().add(V(0, 1.5, 0)), 28, '#8df0a0'); }
      G.fhp = Math.max(0, G.fhp - d); foeA.hit = big ? 1.5 : 1; foeA.flash = 1; if (!calm) { stop = big ? .16 : last ? .075 : .05; shake = big ? .2 : .07; } if (big) slow = .3; burst(p, big ? 46 : 16, big); num(d, p.add(V(0, .7, 0)), big ? 62 : 34 + Math.min(16, pend.n * 2)); hud();
    }
    if (!at) { pend = null; fig.sword.blade.emissive.set('#8fa9c4'); G.turn--; hud(); if (G.fhp <= 0) foeA.dead = .01; else if (G.turn <= 0) foeA.atk = 0; else board.lock = false; }
  }
  if (foeA.dead > 0) { foeA.dead += dt; if (foeA.dead > 1.5) { foeA.dead = 0; foe.scale.setScalar(foe.size); G.fhp = G.fmax; G.turn = 3; hud(); board.lock = false; } }
  if (foeA.atk >= 0) { const b = foeA.atk; foeA.atk += dt; if (b < .5 && foeA.atk >= .5) { shake = calm ? 0 : .12; G.hp -= 12; const p = fig.root.position.clone().add(V(0, 1.2, .3)); const o = el; el = 0; burst(p, 10, false); el = o; num('-12', p, 34, '#ff8a75'); if (G.hp <= 0) G.hp = 100; hud(); } if (foeA.atk > 1) { foeA.atk = -1; G.turn = 3; hud(); board.lock = false; } }
}
function hud() { $('fhp').style.width = G.fhp / G.fmax * 100 + '%'; $('turn').textContent = `あと${Math.max(0, G.turn)}`; $('php').style.width = G.hp + '%'; $('phn').textContent = G.hp; }
function press(id, k) { for (const b of $(id).children) b.setAttribute('aria-pressed', b.dataset.k === k); }

function foeMove(dt) {
  const b = foe.children[0], h = foeA.hit = Math.max(0, foeA.hit - dt * 3.2), sl = wkey === 'meadow', w = Math.sin(T * 2.6); foeA.flash = Math.max(0, foeA.flash - dt * 7);
  const k = Math.sin(Math.min(1, h) * Math.PI) * Math.min(1.4, h + .5); b.position.set((h > 0 ? Math.sin(T * 60) * .04 * h : 0), (b.float || 0) + (b.float ? w * .09 : 0), k * .45);
  b.scale.set(1 + (sl ? w * .035 : 0) + k * .16, 1 - (sl ? w * .05 : 0) - k * .2, 1 + k * .1); b.rotation.x = k * .3; b.rotation.z = b.float ? Math.sin(T * 1.3) * .06 : wkey === 'ruins' ? Math.sin(T * 1.6) * .03 : 0;
  if (foeA.atk >= 0) { const t = foeA.atk, f = t < .32 ? -Math.sin(t / .32 * 1.57) * .4 : t < .5 ? -.4 + (t - .32) / .18 * 3 : 2.6 * (1 - (t - .5) / .5); foe.position.set(FOE.x + (HOME.x - FOE.x) * f / 4, Math.max(0, f > 0 ? Math.sin(f / 2.6 * Math.PI) * .3 : 0), FOE.z - f); } else foe.position.copy(FOE);
  if (foeA.dead > 0) { const s = foeA.dead < .45 ? 1 - foeA.dead / .45 : foeA.dead > 1 ? (foeA.dead - 1) * 2 : 0; foe.scale.setScalar(Math.max(.001, s) * foe.size); if (foeA.dead < .03) burst(foe.position.clone().add(V(0, 1, 0)), 40, true); }
  for (const [m, c, i] of foeMats) { m.emissive.copy(c).lerp(white, foeA.flash * .5); m.emissiveIntensity = i + foeA.flash * .25; }
}
const white = new THREE.Color('#fff'), cp = V(.05, 1.62, -3.5), look = V(-.05, 1.02, 2.2), cT = V(0, 0, 0), lT = V(0, 0, 0);
function camera(dt) {
  const heavy = fig?.att?.big && fig.t > .85 && fig.t < 2.2, go = fig ? fig.pose.go : 0; // 大技だけ、低く回りこんで見せる
  if (heavy) { cT.set(-3.7, 1.05, -.5); lT.set(-.2, 1.2 + fig.pose.up * .38, 3.1); } else { cT.set(.05 - go * .5, 1.62 - go * .12, -3.5 + go * 1.5); lT.set(-.05 - go * .1, 1.02 + go * .05, 2.2 + go * 1.4); }
  const k = 1 - Math.exp(-dt * (heavy ? 7 : 4.5)); cp.lerp(cT, k); look.lerp(lT, k); shake *= Math.exp(-dt * 9);
  cam.position.copy(cp).add(V((Math.random() - .5) * shake, (Math.random() - .5) * shake + Math.sin(T * .7) * .012, 0)); cam.lookAt(look);
}
function size() {
  const vw = innerWidth, vh = innerHeight; board.size(Math.min(vw - 20, 470), vh * .47); const r = $('stage').getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
  R.setPixelRatio(d); R.setSize(r.width, r.height, false); comp.setPixelRatio(d); comp.setSize(r.width, r.height); cam.aspect = r.width / r.height; cam.fov = cam.aspect < .95 ? 2 * Math.atan(Math.tan(.332) * .95 / cam.aspect) * 57.3 : 38; cam.updateProjectionMatrix();
}
addEventListener('resize', size);
let last = 0;
function frame(now) {
  let dt = Math.min(.05, (now - last) / 1000 || 0); last = now; tick(dt); requestAnimationFrame(frame);
}
function tick(raw) {
  let dt = raw; T += raw; board.draw(raw); if (!fig || !group) return;
  if (stop > 0) { stop -= raw; dt = 0; } else if (slow > 0) { slow -= raw; dt *= .3; }
  fig.update(dt); const o = fig.blade; fig.sword.position.copy(o.grip); // 刃の平らな面を手の甲側へ
  const y = o.dir, z = V(1, 0, 0).applyQuaternion(fig.q.rightHand).applyAxisAngle(V(0, 1, 0), fig.root.rotation.y), xx = y.clone().cross(z).normalize(); fig.sword.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xx, y, xx.clone().cross(y)));
  swing(dt); step(dt); foeMove(dt || raw * .15); camera(raw);
  group.children.forEach(c => c.tick?.(T)); group.extra?.(T);
  fx = fx.filter(f => { f.t += raw; const u = f.t / f.life; if (u >= 1) { scene.remove(f.m); f.m.material.dispose(); return false; } if (f.v) { f.v.y -= f.g * raw; f.m.position.addScaledVector(f.v, raw); } const s = f.s * (1 + f.grow * u * .5) * (f.v ? 1 - u : 1); f.m.scale.set(s, s * f.wide, 1); f.m.material.opacity = 1 - u * u; return true; });
  comp.render(raw);
}
for (const [id, list, f] of [['ws', WORLDS, setWorld], ['cs', CHARS, setChar]]) for (const k in list) { const b = document.createElement('button'); b.textContent = list[k].name; b.dataset.k = k; b.onclick = () => f(k); $(id).append(b); }
setWorld(['meadow', 'ruins', 'night'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'meadow'); size();
setChar('kitsune').catch(e => { $('load').textContent = 'キャラを読み込めませんでした。開き直してください'; console.error(e); });
requestAnimationFrame(frame);
window.debug = { tick, board, get fig() { return fig; }, setWorld, setChar, play: (n, k) => board.done(n, k), G, stopLoop() { frame = () => {}; } };

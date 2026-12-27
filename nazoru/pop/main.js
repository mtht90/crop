import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { loadFighter, sample } from './char.js';
import { WORLDS, dot } from './worlds.js';
import { Board, COLORS } from './board.js';
import { FOES, loadFoe } from './foes.js';

const $ = i => document.getElementById(i), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, V = (a, b, c) => new THREE.Vector3(a, b, c);
const CHARS = { kitsune: { name: 'コン', url: 'chars/kitsune.glb', sword: 'katana', fav: 0, skill: 'きつね火らんぶ', memo: '大ダメージ' }, ki: { name: 'キイ', url: 'chars/ki.glb', sword: 'sword', fav: 2, skill: 'ビリビリストップ', memo: 'ダメージ+敵を6秒とめる' } };
const R = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: false, powerPreference: 'high-performance' });
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.toneMapping = THREE.NoToneMapping;
const cam = new THREE.PerspectiveCamera(38, 1, .1, 140), scene = new THREE.Scene();
const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }), comp = new EffectComposer(R, rt), bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .4, .55, .93);
comp.addPass(new RenderPass(scene, cam)); comp.addPass(bloom); comp.addPass(new OutputPass());
// 仕上げの色味: 彩度を落として紙のような色に寄せ、周辺を落とし、粒子をのせる
const grade = new ShaderPass({ uniforms: { tDiffuse: { value: null }, sat: { value: 1 }, con: { value: 1 }, vig: { value: 0 }, grain: { value: 0 }, gain: { value: 1 }, t: { value: 0 }, tint: { value: new THREE.Color() }, dark: { value: new THREE.Color() } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: 'varying vec2 u;uniform sampler2D tDiffuse;uniform float sat,con,vig,grain,gain,t;uniform vec3 tint,dark;void main(){vec2 d=u-.5;vec3 c=vec3(texture2D(tDiffuse,u+d*.0022).r,texture2D(tDiffuse,u).g,texture2D(tDiffuse,u-d*.0022).b);float l=dot(c,vec3(.3,.59,.11));float hot=smoothstep(.25,.6,c.r-max(c.g,c.b));c=mix(vec3(l),c,mix(sat,1.15,hot));c=(c-.5)*con+.5;c=mix(dark,c*tint*gain,smoothstep(-.12,.5,l)*.85+.15);c*=1.-vig*smoothstep(.3,.85,length(d*vec2(.9,1.)));float n=fract(sin(dot(floor(u*vec2(520.,560.))+floor(t*18.),vec2(12.9898,78.233)))*43758.5453);c+=(n-.5)*grain;gl_FragColor=vec4(c,1.);}' });
comp.addPass(grade);
const env = new THREE.PMREMGenerator(R); scene.environment = env.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .35;
const sun = new THREE.DirectionalLight(), hemi = new THREE.HemisphereLight(); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -7, right: 6, top: 6, bottom: -6, near: 1, far: 24 }); sun.shadow.normalBias = .03; sun.target.position.set(0, 0, 2); sun.shadow.radius = 3; scene.add(sun, sun.target, hemi);
scene.fog = new THREE.Fog('#fff', 10, 50);

// 立ち位置。カメラは +Z を見るので、画面の左が +X
const HOME = V(.62, 0, 0), FOE = V(-.5, 0, 4.1), GAP = FOE.clone().add(V(.34, 0, -1.32)), FACE = Math.atan2(FOE.x - HOME.x, FOE.z - HOME.z);
let world, wkey, group, foe, fig, ckey, T = 0, fx = [], stop = 0, slow = 0, shake = 0, zoom = 0, el = 0, pend = null, foeA = { hit: 0, atk: -1, dead: 0, flash: 0 }, foeMats = [];
const SK = 45; // 必殺技がたまる玉の数。得意な色は 2 つぶん
const G = { hp: 100, fhp: 1, fmax: 1, cd: 7, t: 0, sk: 0, wave: 0, stun: 0, cut: 0, wait: 1, over: '', time: 0 };
const accent = () => COLORS[el];

const built = {};
async function setWorld(k) {
  wkey = k; world = WORLDS[k]; press('ws', k); const g = built[k] ||= new THREE.Group(); if (!g.done) g.done = world.build(g); await g.done; if (wkey !== k) return;
  if (group) scene.remove(group); group = g; scene.add(group);
  const w = world; scene.fog.color.set(w.fog[0]); scene.fog.near = w.fog[1]; scene.fog.far = w.fog[2];
  sun.color.set(w.light[0]); sun.intensity = w.light[1]; sun.position.set(...w.light[2]).add(sun.target.position); hemi.color.set(w.hemi[0]); hemi.groundColor.set(w.hemi[1]); hemi.intensity = w.hemi[2]; bloom.strength = w.bloom; bloom.threshold = .9; { const u = grade.uniforms, q = w.grade; for (const n of ['sat', 'con', 'vig', 'grain']) u[n].value = q[n]; u.gain.value = w.gain; u.tint.value.setStyle(q.tint, THREE.LinearSRGBColorSpace); u.dark.value.setStyle(q.dark, THREE.LinearSRGBColorSpace); }
  const b = document.body.style; for (const p of ['bg', 'board', 'ink', 'bar', 'hud', 'halo']) b.setProperty('--' + p, w.ui[p]);
  lookChar(); start();
}
function start() { Object.assign(G, { hp: 100, sk: 0, wave: 0, stun: 0, cut: 0, over: '', time: 0 }); queue.length = 0; pend = null; if (fig) fig.att = null; $('end').hidden = true; setFoe(0); }
async function setFoe(i) {
  const w = wkey, k = world.foes[i], o = FOES[k]; G.wave = i; G.wait = 1e9; const b = await loadFoe(k); if (wkey !== w || G.wave !== i) return;
  if (foe) scene.remove(foe); foe = new THREE.Group(); foe.add(b); b.revive(); foe.size = b.size * 1.1; foe.position.copy(FOE); foe.rotation.y = -.12; foe.scale.setScalar(.001); scene.add(foe); foe.o = o;
  foeMats = []; foe.traverse(o => { for (const m of [].concat(o.material || [])) if (m.emissive) foeMats.push([m, m.userData.e0 ||= m.emissive.clone(), m.userData.i0 ??= m.emissiveIntensity]); });
  foeA = { hit: 0, atk: -1, dead: 0, flash: 0, in: 0 }; Object.assign(G, { fmax: o.hp, fhp: o.hp, cd: o.cd, t: 0, stun: 0, wait: o.boss ? 1.6 : .8 }); $('fname').textContent = o.name; $('wave').innerHTML = world.foes.map((_, j) => `<i class="${j < i ? 'done' : j === i ? 'now' : ''}${j === 2 ? ' boss' : ''}"></i>`).join(''); hud();
  if (o.boss) banner('ボスとうじょう!', o.name, 1500, 'boss'); if (world.foes[i + 1]) loadFoe(world.foes[i + 1]).catch(() => {});
}
function banner(a, b, ms, c = '') { const e = $('ban'); e.className = c; e.innerHTML = `<div><b>${a}</b><span>${b}</span></div>`; e.hidden = false; clearTimeout(e.t); e.t = setTimeout(() => e.hidden = true, ms); }
function over(win) {
  G.over = win ? 'win' : 'lose'; queue.length = 0; const ks = Object.keys(WORLDS), nx = ks[(ks.indexOf(wkey) + 1) % ks.length]; if (!win && fig) fig.att = null, pend = null;
  setTimeout(() => { if (!G.over) return; $('end').hidden = false; $('end').className = G.over; $('et').textContent = win ? 'ステージクリア!' : 'やられちゃった…'; $('es').textContent = win ? `タイム ${G.time.toFixed(1)}秒 のこりHP ${G.hp}` : `${G.wave + 1}たいめの ${foe.o.name} にまけた`; $('eb').textContent = win ? `つぎは「${WORLDS[nx].name}」` : 'もういちど'; $('eb').onclick = () => win ? setWorld(nx) : start(); }, win ? 900 : 500);
}
// 顔の写真を 1 枚とって、必殺技ボタンにはる
function portrait(f) {
  const s = new THREE.Scene(), t = new THREE.WebGLRenderTarget(192, 192, { samples: 4, colorSpace: THREE.SRGBColorSpace }), h = new THREE.Vector3(), c = new THREE.PerspectiveCamera(20, 1, .1, 9), px = new Uint8Array(192 * 192 * 4); f.update(0); f.node.head.getWorldPosition(h); const a = f.root.rotation.y, fw = V(Math.sin(a), 0, Math.cos(a)); h.y += .09;
  c.position.copy(h).addScaledVector(fw, 1.35).add(V(.18, .02, 0)); c.lookAt(h); const l = new THREE.DirectionalLight('#fff', 2.2); l.position.copy(c.position).add(V(1, 1.5, 0)); l.target.position.copy(h); s.add(l, l.target, new THREE.AmbientLight('#fff', 1.3), f.root);
  R.setRenderTarget(t); R.setClearColor(0, 0); R.clear(); R.render(s, c); R.readRenderTargetPixels(t, 0, 0, 192, 192, px); R.setRenderTarget(null); t.dispose(); s.remove(f.root);
  const cv = document.createElement('canvas'); cv.width = cv.height = 192; const x = cv.getContext('2d'), im = x.createImageData(192, 192); for (let y = 0; y < 192; y++) im.data.set(px.subarray((191 - y) * 768, (192 - y) * 768), y * 768); for (let i = 0; i < im.data.length; i += 4) for (let j = 0; j < 3; j++) { const v = im.data[i + j] / 255; im.data[i + j] = 255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055); } x.putImageData(im, 0, 0); return cv.toDataURL();
}
const figs = {};
async function setChar(k) {
  press('cs', k); ckey = k; $('load').hidden = !!figs[k];
  if (!figs[k]) {
    const f = await loadFighter(CHARS[k].url, e => { if (ckey === k) $('pct').textContent = e.total ? Math.min(99, e.loaded / e.total * 100 | 0) + '%' : (e.loaded / 1e6).toFixed(1) + 'MB'; });
    f.home = HOME; f.gap = GAP; f.face = FACE; f.sword = sword(CHARS[k].sword); f.face2d = portrait(f); figs[k] = f;
  }
  if (ckey !== k) return; if (fig) scene.remove(fig.root, fig.sword); fig = figs[k]; fig.att = null; pend = null; scene.add(fig.root, fig.sword); $('sf').src = fig.face2d; $('sk').setAttribute('aria-label', `必殺技 ${CHARS[k].skill}`); G.sk = 0; lookChar(); hud(); $('load').hidden = true;
}
function lookChar() { if (world) fig?.root.traverse(o => { for (const m of [].concat(o.material || [])) if (m.isMToonMaterial) { m.parametricRimColorFactor?.set(world.rim).multiplyScalar(world.rimK); m.parametricRimFresnelPowerFactor = 3.2; m.parametricRimLiftFactor = 0; m.rimLightingMixFactor = .4; m.lit0 ||= m.color.clone(); m.sh0 ||= m.shadeColorFactor.clone(); m.color.copy(m.lit0).multiplyScalar(world.skin); m.shadeColorFactor.copy(m.sh0).multiplyScalar(world.skin * .85); } }); }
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
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.3, u = Math.random() * 2.2 - .5, s = 1.5 + Math.random() * (big ? 5 : 3); spr(dot(), i % 3 ? c : '#ffffff', p, .1 + Math.random() * .16, .35 + Math.random() * .4, { v: V(Math.cos(a) * s, u * s * .7 + 1, Math.sin(a) * s * .5 - 1), g: 7, add: true }); }
}
function num(t, p, s, c = '#fff') { const q = p.clone().project(cam), e = document.createElement('span'), r = $('gl').getBoundingClientRect(); e.textContent = t; e.style.cssText = `left:${(q.x + 1) / 2 * r.width + (Math.random() - .5) * 40}px;top:${Math.max(110, (1 - q.y) / 2 * r.height)}px;font-size:${s}px;color:${c}`; $('num').append(e); setTimeout(() => e.remove(), 950); }

const board = new Board($('bd'), (n, k) => {
  if (!fig || !foe || G.over) return; queue.push([n, k]); G.sk = Math.min(SK, G.sk + n * (k === CHARS[ckey].fav ? 2 : 1)); hud();
});
// なぞった分は順番待ちにためて、キャラが次々に繰り出す
const queue = [];
function play(a, k, total, o = {}) {
  el = k; const hits = a === 'light' ? [1] : a === 'mid' ? [.4, .6] : [.15, .15, .2, .5]; let sum = 0;
  tm.uniforms.c.value.set(accent()); fig.sword.blade.emissive.set(accent()); fig.play(a); pend = { k, hits: hits.map((h, i) => { const d = i === hits.length - 1 ? total - sum : Math.round(total * h); sum += d; return d; }), i: 0, a, n: 0, ...o };
}
function next() {
  if (!queue.length || pend || !foe || foeA.dead > 0 || G.wait > 0 || G.over) return; const [n, k] = queue.shift(); play(n < 5 ? 'light' : n < 8 ? 'mid' : 'heavy', k, n * (n + 1) / 2, { n });
}
function hurt(d, big, last) {
  const p = foe.position.clone().add(V(.1, foe.o.h * .55 + (foe.o.float || 0), -.6)); G.fhp = Math.max(0, G.fhp - d); foeA.hit = big ? 1.5 : 1; foeA.flash = 1; if (foeA.atk < 0) foe.children[0].hurt(); if (!calm) { stop = big ? .13 : last ? .06 : .04; shake = big ? .2 : .06; } if (big) slow = .25;
  burst(p, big ? 46 : 16, big); num(d, p.add(V(0, .7, 0)), big ? 64 : 36 + Math.min(18, d * .4)); hud(); if (!G.fhp && !foeA.dead) { foeA.dead = .001; foeA.atk = -1; foe.children[0].die(); }
}
function skill() {
  if (G.sk < SK || G.over || G.cut > 0 || !foe || foeA.dead > 0 || G.wait > 0) return; const c = CHARS[ckey]; G.sk = 0; if (pend) { const left = pend.hits.slice(pend.i).reduce((a, b) => a + b, 0); pend = null; if (left) hurt(left, false, true); if (foeA.dead) { G.sk = SK; return hud(); } }
  fig.att = null; stop = slow = 0; G.cut = 1.15; el = c.fav; banner(c.skill, c.memo, 1150, 'cut c' + c.fav); hud();
}
$('sk').onclick = skill;
function step(dt, raw) {
  if (G.over) return; if (!G.wait) G.time += raw; next();
  if (pend) { // 技の進みにあわせて当てる
    const at = fig.att; if (at && pend.i < pend.hits.length && fig.t >= at.hits[pend.i] && !foeA.dead) {
      const last = pend.i === pend.hits.length - 1, big = (pend.a === 'heavy' || pend.sk) && last, d = pend.hits[pend.i++];
      if (pend.k === 3 && last) { const h = Math.min(100 - G.hp, pend.n * 2); G.hp += h; if (h) num('+' + h, fig.root.position.clone().add(V(0, 1.5, 0)), 32, '#7dffa0'); }
      if (pend.sk) { const p = foe.position.clone(); for (let i = 0; i < 16; i++) spr(dot(), i % 3 ? accent() : '#ffffff', p.clone().add(V((Math.random() - .5) * 1.8, Math.random() * 2, -.5)), .5 + Math.random() * .5, .5 + Math.random() * .4, { v: V(0, 2 + Math.random() * 2, 0), add: true, top: 1 }); if (last && pend.stun) G.stun = pend.stun; }
      hurt(d, big, last);
    }
    if (!at || foeA.dead > 0 && pend.i === pend.hits.length || (pend.i === pend.hits.length && queue.length && fig.t > at.hits.at(-1) + .14)) { pend = null; fig.sword.blade.emissive.set('#8fa9c4'); }
  }
  if (foeA.dead > 0) { const b = foeA.dead; foeA.dead += raw; if (b < .6 && foeA.dead >= .6) burst(foe.position.clone().add(V(0, .9, 0)), 40, true); if (foeA.dead > 1.1 && !foeA.gone) { foeA.gone = true; pend = null; if (G.wave < 2) setFoe(G.wave + 1); else over(true); } return; }
  // 敵の時間。たまると殴ってくる
  if (G.wait > 0) { G.wait = Math.max(0, G.wait - raw); return; }
  if (G.stun > 0) { G.stun = Math.max(0, G.stun - raw); if (Math.random() < raw * 9) spr(dot(), '#ffe34a', foe.position.clone().add(V((Math.random() - .5) * 1.4, Math.random() * foe.o.h, -.5)), .35, .3, { top: 1 }); }
  else if (foeA.atk < 0) { G.t += raw * (foe.o.boss && G.fhp < G.fmax / 2 ? 1.4 : 1); if (G.t >= G.cd) { G.t = 0; foeA.atk = 0; foe.children[0].attack(); } }
  if (foeA.atk >= 0) { const b = foeA.atk; foeA.atk += raw; if (b < .5 && foeA.atk >= .5) { if (!calm) shake = .13; G.hp = Math.max(0, G.hp - foe.o.pow); const p = fig.root.position.clone().add(V(0, 1.2, .3)), o = el; el = 0; burst(p, 10, false); el = o; num('-' + foe.o.pow, p, 38, '#ff6b6b'); $('hp').classList.remove('ouch'); void $('hp').offsetWidth; $('hp').classList.add('ouch'); hud(); if (!G.hp) over(false); } if (foeA.atk > 1) foeA.atk = -1; }
}
function hud() { $('fhp').style.width = G.fhp / G.fmax * 100 + '%'; $('php').style.width = G.hp + '%'; $('phn').textContent = G.hp; $('hp').classList.toggle('low', G.hp <= 30); const s = G.sk / SK; $('sk').style.setProperty('--p', s); $('sk').classList.toggle('on', s >= 1); $('sl').textContent = s >= 1 ? 'ひっさつ!' : Math.floor(s * 100) + '%'; }
function gauge() { const p = G.t / G.cd; $('atk').style.width = p * 100 + '%'; $('foe').className = G.stun > 0 ? 'stun' : p > .72 ? 'warn' : ''; $('at').textContent = G.stun > 0 ? `ストップ ${G.stun.toFixed(0)}` : p > .72 ? 'くるぞ!' : 'こうげき'; }
function press(id, k) { for (const b of $(id).children) b.setAttribute('aria-pressed', b.dataset.k === k); }

function foeMove(dt) {
  foeA.in = Math.min(1, (foeA.in || 0) + dt * 2.2); const b = foe.children[0], h = foeA.hit = Math.max(0, foeA.hit - dt * 3.2), sl = false, w = Math.sin(T * 2.6); foeA.flash = Math.max(0, foeA.flash - dt * 7);
  const k = Math.sin(Math.min(1, h) * Math.PI) * Math.min(1.4, h + .5); b.position.set((h > 0 ? Math.sin(T * 60) * .04 * h : 0), (b.float || 0) + (b.float ? w * .09 : 0), k * .45);
  b.scale.set(1 + (sl ? w * .035 : 0) + k * .16, 1 - (sl ? w * .05 : 0) - k * .2, 1 + k * .1); b.rotation.x = k * .3; b.rotation.z = b.float ? Math.sin(T * 1.3) * .06 : 0;
  if (foeA.atk >= 0) { const t = foeA.atk, f = (pend ? .55 : 1) * (t < .32 ? -Math.sin(t / .32 * 1.57) * .4 : t < .5 ? -.4 + (t - .32) / .18 * 3 : 2.6 * (1 - (t - .5) / .5)); foe.position.set(FOE.x + (HOME.x - FOE.x) * f / 4, Math.max(0, f > 0 ? Math.sin(f / 2.6 * Math.PI) * .3 : 0), FOE.z - f); } else foe.position.copy(FOE);
  const warn = !foeA.dead && !G.stun && G.t / G.cd > .72 ? Math.sin(T * 34) * .02 : 0; foe.position.x += warn;
  foe.scale.setScalar(Math.max(.001, foeA.gone || foeA.dead > .6 ? 0 : foe.size * (1 - (1 - foeA.in) ** 3)));
  for (const [m, c, i] of foeMats) { m.emissive.copy(c).lerp(white, foeA.flash * .5); m.emissiveIntensity = i + foeA.flash * .5; }
}
const white = new THREE.Color('#fff'), cp = V(.05, 1.62, -3.5), look = V(-.05, 1.02, 2.2), cT = V(0, 0, 0), lT = V(0, 0, 0);
function camera(dt) {
  if (G.cut > 0) { cT.set(HOME.x + .4, 1.45, 2.25); lT.set(HOME.x + .04, 1.3, 0); const k = 1 - Math.exp(-dt * 16); cp.lerp(cT, k); look.lerp(lT, k); cam.position.copy(cp); cam.lookAt(look); return; }
  const heavy = fig?.att?.big && fig.t > .85 && fig.t < 2.2, go = fig ? fig.pose.go : 0; // 大技だけ、低く回りこんで見せる
  if (heavy) { cT.set(-3.7, 1.05, -.5); lT.set(-.2, 1.2 + fig.pose.up * .38, 3.1); } else { cT.set(.05 - go * .5, 1.62 - go * .12, -3.5 + go * 1.5); lT.set(-.05 - go * .1, 1.02 + go * .05, 2.2 + go * 1.4); }
  const k = 1 - Math.exp(-dt * (heavy ? 7 : 4.5)); cp.lerp(cT, k); look.lerp(lT, k); shake *= Math.exp(-dt * 9);
  cam.position.copy(cp).add(V((Math.random() - .5) * shake, (Math.random() - .5) * shake + Math.sin(T * .7) * .012, 0)); cam.lookAt(look);
}
function size() {
  const vw = innerWidth, vh = innerHeight; board.size(Math.min(vw - 20, 470), vh * .46); const r = $('stage').getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
  R.setPixelRatio(d); R.setSize(r.width, r.height, false); comp.setPixelRatio(d); comp.setSize(r.width, r.height); cam.aspect = r.width / r.height; cam.fov = cam.aspect < .95 ? 2 * Math.atan(Math.tan(.332) * .95 / cam.aspect) * 57.3 : 38; cam.updateProjectionMatrix();
}
addEventListener('resize', size);
let last = 0;
function frame(now) {
  let dt = Math.min(.05, (now - last) / 1000 || 0); last = now; tick(dt); requestAnimationFrame(frame);
}
function tick(raw) {
  let dt = raw; T += raw; const cutting = G.cut > 0; if (cutting) { G.cut = Math.max(0, G.cut - raw); if (!G.cut) { cp.set(.05, 1.62, -3.5); look.set(-.05, 1.02, 2.2); const s = ckey === 'ki'; play(s ? 'mid' : 'heavy', CHARS[ckey].fav, s ? 45 : 80, { sk: true, stun: s ? 6 : 0 }); } } board.draw(raw); if (!fig || !group?.children.length || !foe) return;
  if (stop > 0) { stop -= raw; dt = 0; } else if (slow > 0) { slow -= raw; dt *= .3; }
  const sp = 1 + Math.min(1.2, queue.length * .4); if (pend) dt *= sp; // たまるほど手数が速くなる
  fig.update(dt); const o = fig.blade; fig.sword.position.copy(o.grip); // 刃の平らな面を手の甲側へ
  const y = o.dir, z = V(1, 0, 0).applyQuaternion(fig.q.rightHand).applyAxisAngle(V(0, 1, 0), fig.root.rotation.y), xx = y.clone().cross(z).normalize(); fig.sword.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xx, y, xx.clone().cross(y)));
  swing(dt); if (!cutting) step(dt, raw); foeMove(cutting ? 0 : dt || raw * .15); gauge(); foe.visible = !cutting; camera(raw);
  group.children.forEach(c => c.tick?.(T)); foe.children[0].tick?.(T); grade.uniforms.t.value = T; group.extra?.(T);
  fx = fx.filter(f => { f.t += raw; const u = f.t / f.life; if (u >= 1) { scene.remove(f.m); f.m.material.dispose(); return false; } if (f.v) { f.v.y -= f.g * raw; f.m.position.addScaledVector(f.v, raw); } const s = f.s * (1 + f.grow * u * .5) * (f.v ? 1 - u : 1); f.m.scale.set(s, s * f.wide, 1); f.m.material.opacity = 1 - u * u; return true; });
  if (!window.debug.noDraw) comp.render(raw);
}
for (const [id, list, f] of [['ws', WORLDS, setWorld], ['cs', CHARS, setChar]]) for (const k in list) { const b = document.createElement('button'); b.textContent = list[k].name; b.dataset.k = k; b.onclick = () => f(k); $(id).append(b); }
size(); setWorld(WORLDS[location.hash.slice(1)] ? location.hash.slice(1) : 'meadow').catch(e => console.error(e));
setChar('ki').catch(e => { $('load').textContent = 'キャラを読み込めませんでした。開き直してください'; console.error(e); });
requestAnimationFrame(frame);
window.debug = { tick, restart: start, board, get fig() { return fig; }, setWorld, setChar, setFoe, skill, get foe() { return foe; }, get foeA() { return foeA; }, queue, play: (n, k) => board.done(n, k), G, stopLoop() { frame = () => {}; } };

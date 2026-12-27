// POP な世界を 3 つ。小物は sets/*.glb(Quaternius, CC0)、色はここで塗りなおす
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const C = c => new THREE.Color(c), rnd = (a, b) => a + Math.random() * (b - a);
const mesh = (g, m, p = [0, 0, 0], r = [0, 0, 0], s = 1) => { const o = new THREE.Mesh(g, m); o.position.set(...p); o.rotation.set(...r); Array.isArray(s) ? o.scale.set(...s) : o.scale.setScalar(s); o.castShadow = true; return o; };
let dotTex; const dot = () => { if (dotTex) return dotTex; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.35, '#ffffffb0'); g.addColorStop(1, '#fff0'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return dotTex = new THREE.CanvasTexture(c); };
function motes(n, color, size, o = {}) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(n * 3), s = []; for (let i = 0; i < n; i++) s.push([rnd(-7, 7), rnd(0, 5), rnd(-2, 11), rnd(.4, 1.4), rnd(0, 6)]);
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color, size, map: dot(), transparent: true, depthWrite: false, opacity: o.op ?? .9, blending: o.add ? THREE.AdditiveBlending : THREE.NormalBlending }));
  p.frustumCulled = false; p.tick = t => { s.forEach(([x, y, z, v, f], i) => { a[i * 3] = ((x + t * v * (o.wind ?? .5) + 7) % 14 + 14) % 14 - 7 + Math.sin(t * v + f) * .3; a[i * 3 + 1] = ((y + t * v * (o.rise ?? 0)) % 5 + 5) % 5 + Math.sin(t * v * 1.3 + f) * .15; a[i * 3 + 2] = z; }); g.attributes.position.needsUpdate = true; }; return p;
}


let seed = 7; const R = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + seed / 2147483647 * (b - a); }; // 毎回同じ景色になる乱数
const sets = {}; const loadSet = k => sets[k] ||= new GLTFLoader().loadAsync(`sets/${k}.glb`).then(g => g.scene);
// 明るい空のドーム。下から上へ 3 色、放射の帯つき
function sky(o) {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { t: { value: 0 }, a: { value: C(o.top) }, b: { value: C(o.mid) }, c: { value: C(o.low) }, ray: { value: o.ray }, star: { value: o.star ? 1 : 0 } }, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform float t,ray,star;uniform vec3 a,b,c;float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 k=mix(c,b,smoothstep(0.,.22,y));k=mix(k,a,smoothstep(.15,.6,y));float an=atan(v.x+.12,v.y+.18);k+=ray*smoothstep(-.1,.1,sin(an*14.+t*.12))*smoothstep(.0,.4,y+.15);
    if(star>.5){vec2 g=vec2(atan(v.x,v.z)*26.,v.y*30.);float r=h(floor(g));vec2 q=fract(g)-.5;k+=step(.93,r)*smoothstep(.16,.1,abs(q.x)+abs(q.y))*(.5+.5*sin(t*2.+r*900.))*vec3(1.,.95,.7);}gl_FragColor=vec4(k,1.);
    #include <colorspace_fragment>
    }` });
  const s = new THREE.Mesh(new THREE.SphereGeometry(90, 40, 24), m); s.tick = t => m.uniforms.t.value = t; return s;
}
function floor(o) { // 太い線の道と、丸や四角のもよう
  const c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d'), n = 1024 / 24; x.fillStyle = o.a; x.fillRect(0, 0, 1024, 1024);
  if (o.check) { x.fillStyle = o.b; for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) if ((i + j) % 2) x.fillRect(i * n, j * n, n, n); } else { x.fillStyle = o.b; for (let i = 0; i < 90; i++) { x.beginPath(); x.ellipse(R(0, 1024), R(0, 1024), R(14, 46), R(10, 30), 0, 0, 7); x.fill(); } }
  const path = (w, col) => { x.strokeStyle = col; x.lineWidth = w; x.lineCap = 'round'; x.beginPath(); x.moveTo(512, -40); x.bezierCurveTo(540, 260, 470, 380, 512, 512); x.bezierCurveTo(560, 700, 640, 800, 560, 1064); x.stroke(); }; path(196, o.edge); path(172, o.path); x.save(); x.globalAlpha = .5; x.fillStyle = o.spot; for (let i = 0; i < 60; i++) { x.beginPath(); x.ellipse(512 + R(-66, 66), R(330, 760), R(4, 10), R(3, 7), 0, 0, 7); x.fill(); } x.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  const g = new THREE.Mesh(new THREE.PlaneGeometry(24, 24).rotateX(-Math.PI / 2).rotateY(Math.PI), new THREE.MeshLambertMaterial({ map: t })), far = new THREE.Mesh(new THREE.CircleGeometry(80, 40).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: o.a })); g.position.set(0, 0, 3); far.position.y = -.02; g.receiveShadow = far.receiveShadow = true; const G = new THREE.Group(); G.add(g, far); return G;
}
function cloud(col, x, y, z, s) { const G = new THREE.Group(), m = new THREE.MeshLambertMaterial({ color: col, emissive: col, emissiveIntensity: .35, fog: false }), g = new THREE.SphereGeometry(1, 20, 14); for (const [a, b, r] of [[0, 0, 1], [1.05, -.2, .75], [-1.05, -.22, .72], [.45, .5, .7], [-.5, .4, .62], [1.8, -.42, .45], [-1.8, -.42, .42]]) G.add(mesh(g, m, [a, b, 0], [0, 0, 0], r)); G.children.forEach(q => q.castShadow = false); G.position.set(x, y, z); G.scale.setScalar(s); G.tick = t => G.position.x = x + Math.sin(t * .12 + z) * 1.2; return G; }
async function build(S, o) {
  const src = await loadSet(o.set); seed = 11; const mats = {};
  S.add(sky(o.sky), floor(o.floor));
  const put = (n, x, z, h, ry = R(0, 6.3), up = 0, rz = 0) => { const q = src.getObjectByName(n).clone(); q.traverse(m => { if (!m.isMesh) return; m.castShadow = m.receiveShadow = true; const f = a => { const k = a.name.replace(/[._]?\d{3}$/, ''); return mats[k] ||= new THREE.MeshLambertMaterial({ color: o.paint[k] || a.color, flatShading: true, side: THREE.DoubleSide, emissive: o.glow?.[k] || '#000', emissiveIntensity: .8 }); }; m.material = Array.isArray(m.material) ? m.material.map(f) : f(m.material); }); const G = new THREE.Group(); G.add(q); G.scale.setScalar(h); G.position.set(x, up, z); G.rotation.set(0, ry, rz); S.add(G); return G; };
  for (const [col, x, z, r, sy] of o.hills) S.add(mesh(new THREE.SphereGeometry(1, 40, 20), new THREE.MeshLambertMaterial({ color: col }), [x, -.4, z], [0, 0, 0], [r, r * sy, r * .7]));
  for (const c of o.clouds) S.add(cloud(...c));
  o.place(put, S); S.add(motes(...o.motes));
}
const make = o => ({ gem: 'glass', ...o, build: S => build(S, o) });
const G1 = { sat: 1.12, tint: '#ffffff', dark: '#3a2a55', con: 1.04, vig: 0, grain: 0 };
export const WORLDS = {
  meadow: make({
    name: 'のはら', set: 'meadow', foes: ['mushroom', 'bee', 'greendemon'], fog: ['#bfeeff', 14, 60], light: ['#fff2d6', 2.1, [-3.5, 7, -3]], hemi: ['#ffffff', '#a8d86a', 1.55], bloom: .12, rim: '#ffffff', rimK: .16, skin: .92, gain: 1.05, grade: G1,
    ui: { bg: '#58c7f3', board: '#ffffff', ink: '#17456b', bar: '#ff6b8a' }, sky: { top: '#2f9df0', mid: '#7fd4ff', low: '#e9fbff', ray: .05 }, floor: { a: '#8fdc4e', b: '#7fd043', path: '#f7c87a', edge: '#d9964a', spot: '#ffe3ae' },
    paint: { Green: '#5ccf4a', DarkGreen: '#35b257', Wood: '#b5713f', Berry: '#ff5a78', Rock: '#b9c6dc', Cyan: '#ff8ad0', Yellow: '#ffd83d', White: '#fff6ea', Black: '#7a5a52', Mushroom_Top: '#ff7a59', Mushroom_Bottom: '#fff0d6' },
    hills: [['#a5e65c', -9, 26, 11, .42], ['#7ed957', 9, 30, 13, .46], ['#62cb6a', 0, 44, 20, .4], ['#8fe07a', -22, 38, 15, .5]], clouds: [['#ffffff', -6, 10.5, 34, 1.7], ['#ffffff', 7, 13, 40, 2.2], ['#ffffff', 1, 17, 46, 1.6]], motes: [36, '#ffffff', .1, { wind: .3, rise: .05, op: .8 }],
    place(p) { for (const [n, x, z, h] of [['CommonTree_1', 4.2, 7.4, 3.6], ['CommonTree_5', -4.6, 8.2, 4.2], ['BirchTree_2', 6.6, 11, 4.6], ['CommonTree_3', -6.8, 12.4, 5], ['BirchTree_2', -3.6, 13.5, 4], ['CommonTree_3', 3.4, 15, 4.6], ['CommonTree_1', 9, 17, 6], ['Bush_1', 3, 4.7, 1], ['BushBerries_1', -3.1, 5.2, 1.1], ['Bush_1', -4.4, 3, .9], ['Rock_2', 3.6, 2.6, .55], ['Rock_Moss_4', -2.9, 7.4, .9], ['WoodLog', 2.9, 6.8, 1.5]]) p(n, x, z, h); for (let i = 0; i < 34; i++) { const s = i % 2 ? 1 : -1; p(i % 3 ? 'Flowers' : 'Grass', s * R(2.1, 5), R(-1, 9), R(.3, .55)); } },
  }),
  candy: make({
    name: 'おかし', set: 'candy', foes: ['alien', 'yeti', 'yellowdragon'], fog: ['#ffd9ee', 14, 60], light: ['#fff3e4', 2.1, [-3.5, 7, -3]], hemi: ['#ffffff', '#ffb8da', 1.7], bloom: .12, rim: '#ffffff', rimK: .16, skin: .92, gain: 1.04, grade: G1,
    ui: { bg: '#ff9ecb', board: '#fffaf0', ink: '#7a2f57', bar: '#ff5d8f' }, sky: { top: '#ff8fc7', mid: '#ffc0e0', low: '#fff3d9', ray: .06 }, floor: { a: '#ffb3d6', b: '#ffd9ea', check: 1, path: '#8a5236', edge: '#fff4dc', spot: '#ffd36b' },
    paint: { LightYellow: '#f6c06c', PalePink: '#ff8fc4', PalePink2: '#b69cff', Pink: '#ff6fae', Red: '#ff4f64', Blue: '#4fb8ff', Yellow: '#ffd64a', Orange: '#ff9d3c', DarkBrown: '#7a4630', White: '#fffdf6', LightGreen: '#7ee08a', PaleGreen: '#b8f0b0', Light: '#f7d79a', LightBeige: '#ffd48a', Syrup: '#c9702a' },
    hills: [['#ffb3d9', -9, 27, 11, .5], ['#c9b3ff', 10, 31, 13, .5], ['#fff1c9', 0, 45, 20, .42], ['#a8ecd8', 23, 40, 14, .5]], clouds: [['#fff', -6, 11, 34, 1.8], ['#ffe3f2', 7, 13.5, 40, 2.3], ['#fff', 1, 17.5, 46, 1.5]], motes: [46, '#ffffff', .12, { wind: .2, rise: -.14, op: .9 }],
    place(p) { for (const [n, x, z, h, ry, up, rz] of [['IceCream_2', 4, 7.4, 3.8], ['IceCream_3', -4.4, 8, 4], ['Cupcake', 3.5, 4.3, 1.5], ['Cupcake', -3.7, 4.4, 1.3], ['Popsicle_Strawberry', 5.6, 10.6, 4.4, .3, 0, -.12], ['Popsicle_Multiple', -6.2, 11.4, 4.6, -.2, 0, .1], ['IceCream_4', -8.2, 16, 6.5], ['IceCream_1', 8.2, 15, 6], ['Popsicle_Chocolate', -3.4, 14, 4, .2, 0, -.08], ['Popsicle_Strawberry', 3.2, 16, 4.6, -.1, 0, .08], ['Pancakes_Stack', -3, 6.7, 1.4], ['Pancakes_Stack', 3, 6.2, 1.1]]) p(n, x, z, h, ry, up, rz); for (let i = 0; i < 22; i++) { const s = i % 2 ? 1 : -1; p('Donut' + (i % 4 + 1), s * R(2.2, 5), R(-1, 9), R(.4, .75)); } },
  }),
  night: make({
    name: 'おばけ', set: 'night', foes: ['ghost', 'bat', 'demon'], fog: ['#7a55d6', 12, 52], light: ['#e6dcff', 2.3, [-3.5, 7, -3]], hemi: ['#d9c9ff', '#6a4fd0', 2.2], bloom: .3, rim: '#ffb8f2', rimK: .3, skin: .9, gain: 1.04, grade: G1,
    ui: { bg: '#5a3fc0', board: '#efe6ff', ink: '#ffffff', bar: '#ff8a3d' }, sky: { top: '#2b1f86', mid: '#6a3fc9', low: '#ff9bd0', ray: .025, star: 1 }, floor: { a: '#6d53d8', b: '#7c62e6', path: '#c9b2ff', edge: '#9a7df0', spot: '#fff2b8' },
    paint: { Green: '#37c9a6', DarkGreen: '#1fa593', Wood: '#4a3390', LightWood: '#d9b8ff', Orange: '#ff8f2e', Brown: '#4f9a4a', Berry: '#ff5ab0', Rock: '#9d8cf0', LightBrown: '#ff8fd0' }, glow: { Orange: '#a33a00', LightBrown: '#7a1f66' },
    hills: [['#5b41c4', -9, 26, 11, .5], ['#4c35ad', 10, 30, 13, .5], ['#8a5be0', 0, 44, 20, .4]], clouds: [['#b79bff', -7, 9.5, 36, 1.6], ['#9a80f0', 8, 12, 40, 2]], motes: [60, '#ffe88a', .13, { wind: .2, rise: .12, add: true }],
    place(p, S) { S.add(mesh(new THREE.SphereGeometry(3.4, 32, 24), new THREE.MeshBasicMaterial({ color: '#fff3b8', fog: false }), [-5.5, 17, 50])); for (const [n, x, z, h] of [['CommonTree_Dead_1', 4.3, 7.4, 4], ['Willow_Dead_2', -4.8, 8.4, 4.6], ['PineTree_2', 6.4, 11.5, 5], ['PineTree_4', -6.8, 12, 5.4], ['CommonTree_Dead_3', -3.4, 13.5, 4.6], ['PineTree_2', 3.6, 15.4, 4.6], ['Pumpkin', 3.1, 4.4, 1.3], ['Pumpkin', -3.2, 5.2, 1.5], ['Pumpkin', -2.6, 3.7, .7], ['Pumpkin', 2.6, 5.9, .8], ['TreeStump', 3.5, 2.4, .8], ['Rock_3', -3.7, 2.2, .7], ['Bush_2', 4.6, 5.6, 1.1]]) p(n, x, z, h); for (let i = 0; i < 22; i++) { const s = i % 2 ? 1 : -1; p(i % 3 ? 'Mushroom' : 'Plant_3', s * R(2.1, 5), R(-1, 9), R(.25, .5)); } },
  }),
};
export { dot };

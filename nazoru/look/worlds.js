// 世界観の見本。空・地面・遠景・敵・光をひとまとめに作る
import * as THREE from 'three';
const C = c => new THREE.Color(c), rnd = (a, b) => a + Math.random() * (b - a);
const NOISE = `float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}`;
function sky(o) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { t: { value: 0 }, a: { value: C(o.top) }, b: { value: C(o.mid) }, c: { value: C(o.low) }, cl: { value: C(o.cloud) }, cs: { value: C(o.shade) }, sd: { value: new THREE.Vector3(...o.sun).normalize() }, sc: { value: C(o.sunColor) }, amt: { value: o.amount }, star: { value: o.stars ? 1 : 0 }, size: { value: o.size } },
    vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: NOISE + `varying vec3 d;uniform float t,amt,star,size;uniform vec3 a,b,c,cl,cs,sd,sc;
    void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 k=mix(c,b,smoothstep(0.,.2,y));k=mix(k,a,smoothstep(.12,.65,y));
    float s=dot(v,sd);k+=sc*(pow(max(s,0.),18.)*.22);k=mix(k,sc*1.25,smoothstep(size,size+.0012,s));
    if(star>.5){vec2 g=vec2(atan(v.x,v.z)*60.,v.y*70.);float r=h(floor(g));k+=step(.985,r)*smoothstep(.45,0.,length(fract(g)-.5))*(.4+.6*sin(t*2.+r*900.))*smoothstep(.05,.3,y);}
    vec2 q=vec2(atan(v.x,v.z)*2.6+t*.006,v.y*5.5);float f=fbm(q+vec2(0.,fbm(q*1.7)*.5));float e=smoothstep(1.-amt,1.-amt+.1,f+.18*smoothstep(.45,.02,y)-.12*y);
    float l=smoothstep(.0,.22,f-fbm(q+vec2(.0,.16)));k=mix(k,mix(cs,cl,.35+.65*l),e*smoothstep(.0,.06,y)*.95);gl_FragColor=vec4(k,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`,
  });
  const s = new THREE.Mesh(new THREE.SphereGeometry(90, 40, 24), m); s.tick = t => m.uniforms.t.value = t; return s;
}
const toon = (() => { let g; return (c, o = {}) => { if (!g) { g = new THREE.DataTexture(new Uint8Array([120, 120, 120, 255, 190, 190, 190, 255, 255, 255, 255, 255]), 3, 1); g.minFilter = g.magFilter = THREE.NearestFilter; g.needsUpdate = true; } return new THREE.MeshToonMaterial({ color: c, gradientMap: g, ...o }); }; })();
const mesh = (g, m, p = [0, 0, 0], r = [0, 0, 0], s = 1) => { const o = new THREE.Mesh(g, m); o.position.set(...p); o.rotation.set(...r); Array.isArray(s) ? o.scale.set(...s) : o.scale.setScalar(s); o.castShadow = true; return o; };
function ground(col, col2, r = 60) {
  const g = new THREE.CircleGeometry(r, 64); g.rotateX(-Math.PI / 2);
  const m = new THREE.MeshLambertMaterial({ color: col });
  m.onBeforeCompile = s => { s.uniforms.k2 = { value: C(col2) }; s.vertexShader = 'varying vec3 wp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nwp=position;'); s.fragmentShader = 'varying vec3 wp;uniform vec3 k2;\n' + NOISE + '\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat q=fbm(wp.xz*.45);diffuseColor.rgb=mix(diffuseColor.rgb,k2,smoothstep(.38,.62,q));'); };
  const o = new THREE.Mesh(g, m); o.receiveShadow = true; return o;
}
function grass(n, root, tip, o = {}) {
  const g = new THREE.PlaneGeometry(.055, 1, 1, 4); g.translate(0, .5, 0);
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - p.getY(i) * .95));
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { t: { value: 0 }, a: { value: C(root) }, b: { value: C(tip) } }]),
    vertexShader: NOISE + `uniform float t;varying float v;varying float w;\n#include <fog_pars_vertex>\nvoid main(){v=uv.y;vec4 o=instanceMatrix*vec4(0.,0.,0.,1.);float g=n(o.xz*.35+vec2(t*.9,t*.5));w=g;vec4 q=instanceMatrix*vec4(position,1.);q.x+=(g-.35)*.42*v*v;q.z+=(g-.4)*.2*v*v;vec4 mvPosition=modelViewMatrix*q;gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
    fragmentShader: `uniform vec3 a,b;varying float v;varying float w;\n#include <fog_pars_fragment>\nvoid main(){gl_FragColor=vec4(mix(a,b,v*v*.75+smoothstep(.5,.8,w)*v*.45),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>\n}` });
  const I = new THREE.InstancedMesh(g, m, n), d = new THREE.Object3D();
  for (let i = 0; i < n; i++) {
    const r = Math.sqrt(Math.random()) * (o.r || 17), a = Math.random() * 6.3; let x = Math.cos(a) * r, z = 3 + Math.sin(a) * r;
    const fight = Math.hypot(x * .9, (z - 2.3) * .55) < 2; d.position.set(x, 0, z); d.rotation.set(0, Math.random() * 3.1, rnd(-.15, .15));
    d.scale.set(1.2, (fight ? rnd(.05, .13) : rnd(.18, .42)) * (o.h || 1), 1); if (o.path && Math.abs(x) < o.path) d.scale.y = 0; d.updateMatrix(); I.setMatrixAt(i, d.matrix);
  }
  I.frustumCulled = false; I.tick = t => m.uniforms.t.value = t; return I;
}
let dotTex; const dot = () => { if (dotTex) return dotTex; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.35, '#ffffffb0'); g.addColorStop(1, '#fff0'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return dotTex = new THREE.CanvasTexture(c); };
function motes(n, color, size, o = {}) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(n * 3), s = []; for (let i = 0; i < n; i++) s.push([rnd(-7, 7), rnd(0, 5), rnd(-2, 11), rnd(.4, 1.4), rnd(0, 6)]);
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color, size, map: dot(), transparent: true, depthWrite: false, opacity: o.op ?? .9, blending: o.add ? THREE.AdditiveBlending : THREE.NormalBlending }));
  p.frustumCulled = false; p.tick = t => { s.forEach(([x, y, z, v, f], i) => { a[i * 3] = ((x + t * v * (o.wind ?? .5) + 7) % 14 + 14) % 14 - 7 + Math.sin(t * v + f) * .3; a[i * 3 + 1] = ((y + t * v * (o.rise ?? 0)) % 5 + 5) % 5 + Math.sin(t * v * 1.3 + f) * .15; a[i * 3 + 2] = z; }); g.attributes.position.needsUpdate = true; }; return p;
}
function hills(cols, h, d0, seed) { // 重なって遠くほど空に溶ける丘
  const G = new THREE.Group();
  cols.forEach((c, k) => { const s = new THREE.Shape(), R = d0 + k * 13; s.moveTo(-90, -4); for (let x = -90; x <= 90; x += 2) s.lineTo(x, (Math.sin(x * .09 + k * 2.4 + seed) + Math.sin(x * .21 + k * 5 + seed) * .45 + 1.2) * h * (1 + k * .75)); s.lineTo(90, -4); const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, fog: false })); m.position.z = R; G.add(m); }); return G;
}
const eye = (x, y, z, s) => { const g = new THREE.Group(); g.add(mesh(new THREE.SphereGeometry(.1, 16, 16), new THREE.MeshBasicMaterial({ color: '#1c2430' }), [0, 0, 0], [0, 0, 0], [1, 1.45, .5])); g.add(mesh(new THREE.SphereGeometry(.035, 10, 10), new THREE.MeshBasicMaterial({ color: '#fff' }), [.03, .06, -.05])); g.position.set(x, y, z); g.scale.setScalar(s); return g; };

export const WORLDS = {
  meadow: {
    name: '草原', enemy: 'リーフスライム', fog: ['#bfe3f5', 14, 60], light: ['#fff2d6', 2.6, [4, 7, -3]], hemi: ['#cfeaff', '#8fb765', 1.5], exposure: 1, bloom: .22, rim: '#fff6d8',
    ui: { bg: '#f4efdf', board: '#e3dbc3', ink: '#3b4a54', bar: '#e2694d', font: '"Zen Maru Gothic"' }, gem: 'glass',
    build(S) {
      S.add(sky({ top: '#2f7fd6', mid: '#7cc0ee', low: '#e6f5f4', cloud: '#ffffff', shade: '#b9d3ea', sun: [.3, .33, .85], sunColor: '#fff3c4', amount: .5, size: .9975 }));
      S.add(ground('#7fb547', '#9cc858')); S.add(hills(['#6fae62', '#83bfa0', '#a3d0cf'], 1.5, 27, 1)); S.add(grass(15000, '#5d9a3c', '#cfe66e'));
      // 大きな木と、崩れた石のアーチ
      const T = new THREE.Group(); T.add(mesh(new THREE.CylinderGeometry(.35, .7, 4.5, 9), toon('#7a5a42'), [0, 2.2, 0], [0, 0, .06]));
      for (const [x, y, z, r, c] of [[0, 5.4, 0, 2.1, '#5da24a'], [1.7, 4.7, .4, 1.5, '#4f9444'], [-1.7, 4.8, -.3, 1.6, '#6cb052'], [.3, 6.7, -.4, 1.5, '#86c45c'], [-.8, 6, -1, 1.4, '#79ba56']]) T.add(mesh(new THREE.IcosahedronGeometry(r, 3), toon(c), [x, y, z], [0, 0, 0], [1, .8, 1]));
      T.position.set(6.3, 0, 13); S.add(T);
      const st = toon('#cfc8b6'), R = new THREE.Group(); for (const x of [-1.6, 1.6]) for (let i = 0; i < 4; i++) R.add(mesh(new THREE.BoxGeometry(.85, .82, .85), st, [x + rnd(-.04, .04), .4 + i * .82, 0], [0, rnd(-.08, .08), 0]));
      for (let i = 0; i < 6; i++) { const a = Math.PI * (i + .5) / 7.4; R.add(mesh(new THREE.BoxGeometry(.8, .72, .85), st, [Math.cos(a) * 1.7, 3.3 + Math.sin(a) * 1.5, 0], [0, 0, a])); }
      R.position.set(-5.2, -.2, 14); R.rotation.y = .5; S.add(R);
      const fl = new THREE.InstancedMesh(new THREE.CircleGeometry(.06, 6), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 260), d = new THREE.Object3D(); for (let i = 0; i < 260; i++) { d.position.set(rnd(-9, 9), rnd(.18, .36), rnd(1, 15)); d.rotation.set(-1 + rnd(-.4, .4), rnd(0, 3), 0); if (Math.hypot(d.position.x, d.position.z - 2.3) < 2.2) d.position.y = -1; d.updateMatrix(); fl.setMatrixAt(i, d.matrix); fl.setColorAt(i, C(['#ffffff', '#ffd95e', '#ff9db0'][i % 3])); } S.add(fl);
      S.add(motes(40, '#ffffff', .09, { wind: .8, rise: .05 }));
    },
    foe() {
      const g = new THREE.Group(), b = mesh(new THREE.SphereGeometry(.85, 40, 28), new THREE.MeshPhysicalMaterial({ color: '#58c78f', roughness: .12, clearcoat: 1, emissive: '#1d7a52', emissiveIntensity: .45, transparent: true, opacity: .93 }), [0, .72, 0], [0, 0, 0], [1.05, .85, 1.05]);
      g.add(b, mesh(new THREE.SphereGeometry(.3, 20, 16), new THREE.MeshBasicMaterial({ color: '#e9ffd0', transparent: true, opacity: .5 }), [0, .65, 0]), eye(-.3, .82, -.78, 1.25), eye(.3, .82, -.78, 1.25));
      for (const [r, c, s] of [[-.6, '#6dbb45', 1], [.6, '#8bd052', 1.1], [0, '#a7e060', .8]]) g.add(mesh(new THREE.SphereGeometry(.26, 16, 10), toon(c), [Math.sin(-r) * .24, 1.55, 0], [0, 0, r], [.42 * s, 1.15 * s, .16])); g.size = .95; return g;
    },
  },
  ruins: {
    name: '廃墟', enemy: '錆びた番人', fog: ['#d9d3c4', 7, 40], light: ['#fff4dc', 2.3, [-4, 8, 1]], hemi: ['#f3eee0', '#a59e8c', 1.7], exposure: .96, bloom: .28, rim: '#ffffff',
    ui: { bg: '#d6cfbd', board: '#c4bca7', ink: '#45413a', bar: '#6b5b4b', font: '"Zen Kaku Gothic New"' }, gem: 'flat',
    build(S) {
      S.add(sky({ top: '#b9b6aa', mid: '#d8d2c3', low: '#efe9da', cloud: '#f8f4ea', shade: '#c9c3b4', sun: [.35, .55, .8], sunColor: '#fff8e4', amount: .52, size: .998 }));
      S.add(ground('#b9b2a0', '#a7a18d')); S.add(grass(4200, '#8d8c6c', '#c5c199', { h: 1.05, r: 15 }));
      const m = new THREE.MeshLambertMaterial({ color: '#c3bcab' }), dk = new THREE.MeshLambertMaterial({ color: '#8f8979' });
      for (const [x, z, w, h, r] of [[7, 13, 4.2, 11, .1], [-6.6, 12, 3.6, 8, -.12], [3.4, 24, 5, 17, .05], [-4.5, 22, 4.5, 14, 0], [-13, 20, 6, 18, .1], [13, 22, 6, 15, -.08], [0, 36, 6, 24, .06]]) { // 窓の抜けたビル
        const B = new THREE.Group(); B.add(mesh(new THREE.BoxGeometry(w, h, w * .8), m, [0, h / 2, 0])); for (let y = 1; y < h - .8; y += 1.35) for (let i = -1; i < 2; i++) if (Math.random() > .12) B.add(mesh(new THREE.BoxGeometry(w * .2, .8, .1), dk, [i * w * .3, y, -w * .4]));
        B.add(mesh(new THREE.BoxGeometry(w * .5, 1.7, w * .5), m, [w * .2, h + .4, 0], [.2, .3, .3])); B.position.set(x, -.4, z); B.rotation.z = r; S.add(B);
      }
      const tl = new THREE.MeshLambertMaterial({ color: '#cdc6b5' }); for (let i = 0; i < 34; i++) { const o = mesh(new THREE.BoxGeometry(1.15, .1, 1.15), tl, [(i % 5 - 2) * 1.22 + rnd(-.03, .03), rnd(-.035, .01), (i / 5 | 0) * 1.22 - 1], [rnd(-.025, .025), 0, rnd(-.025, .025)]); o.receiveShadow = true; S.add(o); }
      for (let i = 0; i < 22; i++) { const x = rnd(2.4, 7) * (i % 2 ? 1 : -1); S.add(mesh(new THREE.DodecahedronGeometry(rnd(.15, .55)), i % 3 ? m : dk, [x, .1, rnd(1, 11)], [rnd(0, 3), rnd(0, 3), 0])); }
      for (const [x, z, h] of [[2.9, 6.5, 3.4], [-3, 8, 2.2], [3.2, 10, 4.2]]) S.add(mesh(new THREE.CylinderGeometry(.26, .3, h, 14), tl, [x, h / 2, z], [0, 0, rnd(-.04, .04)]));
      S.add(motes(70, '#ffffff', .045, { wind: .25, rise: -.12, op: .8 }));
    },
    foe() {
      const g = new THREE.Group(), a = toon('#a58a68'), b = toon('#6f6250'), r = new THREE.MeshBasicMaterial({ color: '#ff6a4d' });
      g.add(mesh(new THREE.CylinderGeometry(.55, .42, .95, 20), a, [0, .85, 0]), mesh(new THREE.CylinderGeometry(.57, .57, .09, 20), b, [0, 1.28, 0]), mesh(new THREE.SphereGeometry(.46, 24, 18), a, [0, 1.62, 0]), mesh(new THREE.TorusGeometry(.465, .035, 8, 28), b, [0, 1.62, 0], [Math.PI / 2, 0, 0]));
      for (const x of [-.17, .17]) g.add(mesh(new THREE.CylinderGeometry(.1, .1, .08, 16), b, [x, 1.68, -.43], [Math.PI / 2, 0, 0]), mesh(new THREE.SphereGeometry(.07, 12, 12), r, [x, 1.68, -.46]));
      for (const x of [-1, 1]) g.add(mesh(new THREE.CapsuleGeometry(.09, .6, 4, 10), b, [x * .72, .95, -.08], [.25, 0, x * .3]), mesh(new THREE.TorusGeometry(.16, .065, 8, 14, 4.6), a, [x * .86, .5, -.2], [0, 0, .8]), mesh(new THREE.CylinderGeometry(.12, .16, .42, 12), b, [x * .25, .2, 0])); g.add(mesh(new THREE.ConeGeometry(.05, .4, 8), b, [.22, 2.15, 0], [0, 0, -.2])); return g;
    },
  },
  night: {
    name: '夜祭り', enemy: '化け提灯', fog: ['#2b2350', 9, 42], light: ['#a9b8ff', 1.5, [3, 7, -2]], hemi: ['#8d7fd0', '#5a2f3f', 1.35], exposure: 1.05, bloom: .55, rim: '#ffb066',
    ui: { bg: '#231a3a', board: '#33264f', ink: '#fbe9d0', bar: '#ff7a4d', font: '"Yuji Syuku"' }, gem: 'lantern',
    build(S) {
      S.add(sky({ top: '#120f33', mid: '#33286b', low: '#8b4a7c', cloud: '#6a5299', shade: '#33285f', sun: [.17, .27, .9], sunColor: '#ffeec2', amount: .42, size: .993, stars: 1 }));
      S.add(ground('#2f2b45', '#3a3352')); S.add(hills(['#1d1838', '#2b2350', '#43336b'], 2.2, 24, 4)); S.add(grass(4500, '#28304a', '#5a6a86', { path: 1.7, r: 15 }));
      const st = new THREE.MeshLambertMaterial({ color: '#77708f' }); for (let i = 0; i < 26; i++) { const o = mesh(new THREE.BoxGeometry(rnd(1.1, 1.5), .08, .62), st, [(i % 2 - .5) * 1.45 + rnd(-.08, .08), 0, (i / 2 | 0) * .72 - 1.5]); o.receiveShadow = true; S.add(o); }
      const red = toon('#d8432f', { emissive: '#5a0f0a' }), bk = toon('#2a1e2c');
      for (let i = 0; i < 6; i++) { const T = new THREE.Group(), z = 8 + i * 3.4; for (const x of [-1, 1]) T.add(mesh(new THREE.CylinderGeometry(.17, .2, 4.2, 14), red, [x * 2, 2.1, 0], [0, 0, x * .035]), mesh(new THREE.CylinderGeometry(.24, .26, .4, 14), bk, [x * 2.06, .2, 0])); T.add(mesh(new THREE.BoxGeometry(5.1, .22, .28), red, [0, 3.3, 0]), mesh(new THREE.BoxGeometry(5.9, .26, .36), red, [0, 4.12, 0]), mesh(new THREE.BoxGeometry(6.3, .16, .46), bk, [0, 4.32, 0])); T.position.z = z; S.add(T); }
      const lm = new THREE.MeshBasicMaterial({ color: '#ffa24f' }), hl = new THREE.SpriteMaterial({ map: dot(), color: '#ff7a2e', transparent: true, opacity: .42, blending: THREE.AdditiveBlending, depthWrite: false }); S.lan = [];
      for (const k of [-1, 1]) for (let i = 0; i < 8; i++) { const L = new THREE.Group(); L.add(mesh(new THREE.SphereGeometry(.2, 16, 12), lm, [0, 0, 0], [0, 0, 0], [1, 1.25, 1]), mesh(new THREE.CylinderGeometry(.11, .11, .06, 12), bk, [0, .25, 0]), mesh(new THREE.CylinderGeometry(.11, .11, .06, 12), bk, [0, -.25, 0])); const s = new THREE.Sprite(hl); s.scale.setScalar(1.5); L.add(s); L.position.set(k * (2.75 + Math.sin(i * 2) * .1), 2.3 + Math.sin(i * 1.7) * .16, 2.2 + i * 1.9); S.lan.push(L); S.add(L, mesh(new THREE.CylinderGeometry(.035, .04, 2.7, 8), bk, [k * 3, 1.35, 2.2 + i * 1.9])); }
      for (let i = 0; i < 16; i++) { const k = i % 2 ? 1 : -1, h = rnd(5, 9); for (let j = 0; j < 3; j++) S.add(mesh(new THREE.ConeGeometry(1.5 - j * .35, h * .5, 9), new THREE.MeshLambertMaterial({ color: '#1b2140' }), [k * rnd(5, 10), h * (.3 + j * .24), 5 + i * 1.3])); }
      const w = new THREE.PointLight('#ff9a4a', 16, 11); w.position.set(-1.8, 2.4, 1.2); S.add(w); S.add(motes(46, '#ffd27a', .1, { wind: .12, rise: .14, add: true }));
      S.extra = t => S.lan.forEach((l, i) => l.rotation.z = Math.sin(t * 1.2 + i) * .09);
    },
    foe() {
      const g = new THREE.Group(), pts = []; for (let i = 0; i <= 40; i++) { const u = i / 40; pts.push(new THREE.Vector2((.42 + .36 * Math.sin(u * Math.PI)) * (1 + .03 * Math.cos(u * Math.PI * 18)), u * 1.6)); }
      const bk = toon('#2a1e2c'); g.add(mesh(new THREE.LatheGeometry(pts, 36), new THREE.MeshLambertMaterial({ color: '#f0763c', emissive: '#ff5a1e', emissiveIntensity: .55, side: THREE.DoubleSide }), [0, .45, 0]), mesh(new THREE.CylinderGeometry(.44, .44, .13, 24), bk, [0, 2.08, 0]), mesh(new THREE.CylinderGeometry(.44, .44, .13, 24), bk, [0, .43, 0]));
      g.add(mesh(new THREE.SphereGeometry(.29, 24, 20), new THREE.MeshBasicMaterial({ color: '#fff3dc' }), [0, 1.52, -.63], [0, 0, 0], [1, 1, .55]), mesh(new THREE.SphereGeometry(.13, 18, 14), new THREE.MeshBasicMaterial({ color: '#2a1226' }), [0, 1.5, -.76], [0, 0, 0], [1, 1.2, .5]), mesh(new THREE.SphereGeometry(.04, 10, 10), new THREE.MeshBasicMaterial({ color: '#fff' }), [.05, 1.57, -.83]));
      g.add(mesh(new THREE.SphereGeometry(.42, 24, 12), new THREE.MeshBasicMaterial({ color: '#3a0d1c' }), [0, 1.02, -.6], [0, 0, 0], [1, .34, .5]), mesh(new THREE.CapsuleGeometry(.14, .55, 6, 14), toon('#e8476a'), [0, .72, -.84], [.35, 0, .08], [1.2, 1, .4])); g.float = .2; g.size = .84; return g;
    },
  },
};
export { dot };

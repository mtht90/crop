// 廃墟の世界。空・地面・建物・敵・光・色味をひとまとめに作り、3 つの空気感に塗り分ける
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
const mesh = (g, m, p = [0, 0, 0], r = [0, 0, 0], s = 1) => { const o = new THREE.Mesh(g, m); o.position.set(...p); o.rotation.set(...r); Array.isArray(s) ? o.scale.set(...s) : o.scale.setScalar(s); o.castShadow = true; return o; };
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

let seed = 7; const R = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + seed / 2147483647 * (b - a); }; // 毎回同じ景色になる乱数
function tex(w, h, draw, rep) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (rep) t.repeat.set(...rep); return t; }
function grime(x, w, h, n, dark = '30,28,24') { for (let i = 0; i < n; i++) { const r = R(10, 90), a = R(0, w), b = R(0, h), g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, `rgba(${R() > .5 ? dark : '255,250,235'},${R(.04, .16)})`); g.addColorStop(1, `rgba(${dark},0)`); x.fillStyle = g; x.fillRect(a - r, b - r, r * 2, r * 2); } }
function crack(x, a, b, len, w) { x.lineWidth = w; x.beginPath(); x.moveTo(a, b); let d = R(0, 6.3); for (let i = 0; i < len; i++) { d += R(-.7, .7); a += Math.cos(d) * 13; b += Math.sin(d) * 13; x.lineTo(a, b); if (R() > .86 && w > .8) { x.stroke(); crack(x, a, b, len * .5 | 0, w * .6); x.lineWidth = w; x.beginPath(); x.moveTo(a, b); } } x.stroke(); }
const facade = () => tex(512, 1024, (x, w, h) => { // 窓の抜けた外壁
  x.fillStyle = '#aca695'; x.fillRect(0, 0, w, h); grime(x, w, h, 90);
  for (let r = 0; r < 12; r++) for (let c = 0; c < 6; c++) { const a = c * 85 + 14, b = r * 85 + 16, k = R(); x.fillStyle = '#8b8575'; x.fillRect(a - 4, b - 4, 66, 62); x.fillStyle = k > .14 ? '#2f2d29' : '#7f7a6c'; x.fillRect(a, b, 58, 52); if (k > .4) { x.fillStyle = '#6a6b66'; x.fillRect(a + 28, b, 3, 52); x.fillRect(a, b + 24, 58, 2); } if (k > .75) { x.fillStyle = '#c9cdc655'; x.beginPath(); x.moveTo(a, b); x.lineTo(a + R(10, 28), b); x.lineTo(a, b + R(20, 50)); x.fill(); } x.fillStyle = 'rgba(48,40,30,.17)'; x.fillRect(a + R(0, 40), b + 56, R(4, 12), R(14, 60)); }
  for (let r = 0; r < 12; r++) { x.fillStyle = '#00000022'; x.fillRect(0, r * 85 + 81, w, 4); } x.strokeStyle = '#4a453b99'; for (let i = 0; i < 9; i++) crack(x, R(0, w), R(0, h), 16, 1.8);
});
const concrete = (base, cr) => tex(1024, 1024, (x, w, h) => { x.fillStyle = base; x.fillRect(0, 0, w, h); grime(x, w, h, 150); x.strokeStyle = '#37332cb0'; for (let i = 0; i < cr; i++) crack(x, R(0, w), R(0, h), 24, R(1.4, 3.4)); for (let i = 0; i < 1500; i++) { x.fillStyle = `rgba(${R() > .5 ? '255,250,238' : '40,36,30'},${R(.08, .3)})`; x.fillRect(R(0, w), R(0, h), R(1, 4), R(1, 3)); } });
let T3; const tx = () => T3 ||= { wall: facade(), road: concrete('#8f8a7c', 34), slab: concrete('#a39d8d', 9) };

// 床と柱だけ残った建物。上ほど崩れている
function skeleton(w, h, d, slab, dark, ivy) {
  const G = new THREE.Group(), n = Math.round(h / 1.7); for (let y = 0; y < n; y++) {
    const cut = y > n * .5 ? R(.45, .95) : 1, off = (1 - cut) * w * (R() > .5 ? .5 : -.5); G.add(mesh(new THREE.BoxGeometry(w * cut, .2, d), slab, [off, y * 1.7 + 1.7, 0], [R(-.03, .03), 0, y > n - 2 ? R(-.2, .2) : R(-.02, .02)]));
    for (let i = 0; i < 4; i++) for (const z of [-1, 1]) if (y < n * .55 || R() > .35) { const x = (i / 3 - .5) * w * .94; if (Math.abs(x - off) < w * cut * .5 + .05) G.add(mesh(new THREE.BoxGeometry(.24, 1.6, .24), slab, [x, y * 1.7 + .85, z * d * .46])); }
    G.add(mesh(new THREE.BoxGeometry(w * cut * .9, 1.5, .1), dark, [off, y * 1.7 + .85, d * .3]));
    if (cut < 1) for (let i = 0; i < 5; i++) G.add(mesh(new THREE.CylinderGeometry(.018, .018, R(.5, 1.2), 5), dark, [off + (off > 0 ? -1 : 1) * w * cut * .5, y * 1.7 + 1.65, R(-.4, .4) * d], [R(-.5, .5), 0, R(1, 2)]));
    if (ivy && y % 2 === 0) for (let i = 0; i < 9; i++) { const l = R(.5, 1.7); G.add(mesh(new THREE.PlaneGeometry(R(.12, .3), l), ivy, [R(-.5, .5) * w * cut + off, y * 1.7 + 1.75 - l / 2, -d * .51], [0, R(-.4, .4), 0])); }
  } return G;
}
function build(S, o) {
  seed = 7; const t = tx(), M = (map, color = '#fff', r) => { const m = new THREE.MeshLambertMaterial({ map: r ? map.clone() : map, color }); if (r) { m.map.repeat.set(...r); m.map.needsUpdate = true; } return m; };
  S.add(sky(o.sky)); const slab = M(t.slab, o.stone), dark = new THREE.MeshLambertMaterial({ color: o.dark }), ivy = o.green && new THREE.MeshLambertMaterial({ color: '#5f7a3a', side: THREE.DoubleSide });
  const g = new THREE.Mesh(new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2), M(t.road, o.road, [13, 13])); g.receiveShadow = true; g.position.z = 20; S.add(g);
  // 割れて浮いた舗装
  for (let i = 0; i < 44; i++) { const x = (i % 6 - 2.5) * 1.35 + R(-.05, .05), z = (i / 6 | 0) * 1.35 - 1.6, out = Math.abs(x) > 2.4; const b = mesh(new THREE.BoxGeometry(1.29, .14, 1.29), slab, [x, out ? R(-.05, .1) : R(-.055, -.02), z], [out ? R(-.12, .12) : R(-.012, .012), R(-.02, .02), out ? R(-.12, .12) : R(-.012, .012)]); b.receiveShadow = true; S.add(b); }
  // 近くの骨組みと、かしいだ高層ビル
  for (const [x, z, w, h, d, ry] of [[7.6, 11, 4.6, 8.5, 3.4, -.3], [-7.2, 10.5, 4.2, 6.8, 3.4, .32], [-10.5, 19, 5, 13.6, 4, .1]]) { const b = skeleton(w, h, d, slab, dark, ivy); b.position.set(x, -.2, z); b.rotation.y = ry; S.add(b); }
  for (const [x, z, w, h, rz, ry] of [[7.5, 25, 5, 17, .13, .4], [-5.2, 33, 5.5, 19, -.06, .2], [12.5, 25, 7, 18, -.03, -.3], [-14, 24, 7, 23, .06, .3], [1.9, 47, 6, 24, .16, .5], [-12, 44, 8, 26, 0, 0], [17, 40, 8, 38, -.06, .2], [-21, 38, 9, 34, .04, .1]]) {
    const b = new THREE.Group(), m = M(t.wall, o.stone, [w / 6, h / 13]); b.add(mesh(new THREE.BoxGeometry(w, h, w * .8), m, [0, h / 2, 0]));
    for (let i = 0; i < 7; i++) b.add(mesh(new THREE.BoxGeometry(w * R(.1, .24), R(.6, 3.2), w * .78), m, [(i / 6 - .5) * w * .86, h + R(-.3, .5), 0], [0, 0, R(-.12, .12)])); b.position.set(x, -.6, z); b.rotation.set(0, ry, rz); S.add(b);
  }
  // 途中で落ちた高架
  const hw = new THREE.Group(); hw.add(mesh(new THREE.BoxGeometry(15, .55, 3), slab, [10.6, 5.3, 0], [0, 0, .02]), mesh(new THREE.BoxGeometry(5, .55, 3), slab, [1.5, 3.3, .2], [0, .05, .72]), mesh(new THREE.BoxGeometry(12, .55, 3), slab, [-11, 5.3, 0]));
  for (const x of [5, 11, -6, -12]) hw.add(mesh(new THREE.BoxGeometry(1, 5.2, 1.5), slab, [x, 2.6, 0])); for (const [a, b] of [[10.6, 15], [-11, 12]]) for (const z of [-1.45, 1.45]) hw.add(mesh(new THREE.BoxGeometry(b, .4, .12), slab, [a, 5.75, z])); hw.position.set(-1, -.4, 24); hw.rotation.y = .1; S.add(hw);
  for (let i = 0; i < 46; i++) { const x = R(2.3, 6) * (i % 2 ? 1 : -1), s = R(.1, .5) * (Math.abs(x) > 3.4 ? 1.4 : .8); S.add(mesh(i % 3 ? new THREE.BoxGeometry(s * 1.6, s, s * 1.2) : new THREE.DodecahedronGeometry(s * .7), i % 5 ? slab : dark, [x, s * .25, R(.2, 11)], [R(0, 3), R(0, 3), R(0, 3)])); }
  // かしいだ街灯と電線
  for (const [x, z, rz] of [[3.1, 5.6, .1], [-3.3, 9.4, -.16]]) { const l = new THREE.Group(); l.add(mesh(new THREE.CylinderGeometry(.045, .07, 4.4, 8), dark, [0, 2.2, 0]), mesh(new THREE.BoxGeometry(.9, .06, .08), dark, [-Math.sign(x) * .4, 4.4, 0]), mesh(new THREE.BoxGeometry(.34, .1, .16), dark, [-Math.sign(x) * .85, 4.36, 0])); l.position.set(x, 0, z); l.rotation.z = rz; S.add(l); }
  S.add(grass(o.grass[0], o.grass[1], o.grass[2], { h: o.grass[3], r: 14, path: o.grass[4] }));
  if (o.green) { // 建物を呑む木
    for (const [x, z, s] of [[4.6, 6.6, .8], [-5, 5.6, .7], [8.4, 13, 1.7], [-8, 11, 1.5]]) { const T = new THREE.Group(); T.add(mesh(new THREE.CylinderGeometry(.12, .24, 3, 7), dark, [0, 1.5, 0], [0, 0, R(-.1, .1)])); const lg = new THREE.InstancedMesh(new THREE.PlaneGeometry(.3, .2), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 520), d = new THREE.Object3D(); for (let i = 0; i < 520; i++) { const a = R(0, 6.3), u = R(-1, 1), q = Math.sqrt(1 - u * u) * R(.75, 1), c = i % 4; d.position.set(Math.cos(a) * q * 1.25 + [0, 1, -1, .1][c], 3.3 + u * .8 + [.9, 0, .1, -.4][c], Math.sin(a) * q * 1.1); d.rotation.set(R(0, 3), R(0, 3), R(0, 3)); d.updateMatrix(); lg.setMatrixAt(i, d.matrix); lg.setColorAt(i, C(['#56743a', '#7f9a4a', '#a9b760'][R(0, 3) | 0])); } lg.castShadow = true; T.add(lg); T.position.set(x, 0, z); T.scale.setScalar(s); S.add(T); }
  }
  // 斜めに差す光の筋
  const rm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: C(o.ray[0]) }, k: { value: o.ray[1] }, t: { value: 0 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;uniform vec3 c;uniform float k,t;void main(){float a=smoothstep(0.,.45,u.x)*smoothstep(1.,.55,u.x)*smoothstep(0.,.35,u.y)*smoothstep(1.,.6,u.y);gl_FragColor=vec4(c,a*k*(.8+.2*sin(t*.5+u.x*4.)));}' });
  for (const [x, z, w] of [[3.4, 8.5, 1.6], [.8, 12, 2.6], [-2.6, 9, 1.2], [5, 12, 3], [-4.4, 12, 2.2]]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, 15), rm); p.position.set(x, 4.6, z); p.rotation.z = o.ray[2]; p.renderOrder = 5; p.tick = q => rm.uniforms.t.value = q; S.add(p); }
  S.add(motes(...o.motes));
}
// 白い殻が割れ、黒い芯と赤い目がのぞく番人。背に壊れた輪が回る
function foe(o) {
  const g = new THREE.Group(), sh = new THREE.MeshStandardMaterial({ color: o.shell, roughness: .55, metalness: .05, emissive: '#000', map: tx().slab, side: THREE.DoubleSide }), bk = new THREE.MeshStandardMaterial({ color: '#26241f', roughness: .4, metalness: .6, emissive: '#000' }), red = new THREE.MeshBasicMaterial({ color: new THREE.Color(o.eye).multiplyScalar(1.7) });
  const core = mesh(new THREE.SphereGeometry(.5, 32, 24), bk, [0, 1.55, 0]); g.add(core);
  for (const [ps, pl, ts, tl, p, r] of [[.35, 2.5, .15, 1.05, [0, 1.62, 0], [0, .2, .06]], [3.4, 2.3, .2, 1.5, [.03, 1.58, .02], [.05, 0, -.1]], [.6, 1.7, 1.95, .7, [-.03, 1.47, 0], [.12, 0, 0]], [2.8, 2.6, 1.8, .9, [.03, 1.45, .02], [.05, .2, 0]]]) g.add(mesh(new THREE.SphereGeometry(.62, 28, 18, ps, pl, ts, tl), sh, p, r));
  g.add(mesh(new THREE.TorusGeometry(.17, .03, 8, 28), bk, [0, 1.5, -.53]), mesh(new THREE.SphereGeometry(.13, 20, 16), red, [0, 1.5, -.5], [0, 0, 0], [1, 1, .6]));
  const ring = new THREE.Group(); for (let i = 0; i < 9; i++) if (i !== 2 && i !== 6) ring.add(mesh(new THREE.TorusGeometry(1.12, .045, 6, 10, .52), i % 2 ? sh : bk, [0, 0, 0], [0, 0, i * .698])), i % 2 && ring.add(mesh(new THREE.ConeGeometry(.06, .55, 4), bk, [Math.cos(i * .698 + .26) * 1.42, Math.sin(i * .698 + .26) * 1.42, 0], [0, 0, i * .698 + .26 - Math.PI / 2])); ring.position.set(0, 1.55, .34); g.add(ring);
  // 細い背骨と、垂れた刃の腕
  for (let i = 0; i < 6; i++) g.add(mesh(new THREE.CylinderGeometry(.1 - i * .012, .08 - i * .012, .12, 10), i % 2 ? sh : bk, [0, .92 - i * .13, .02 + i * .012]));
  const bl = new THREE.Shape(); bl.moveTo(-.07, 0); bl.lineTo(.07, 0); bl.quadraticCurveTo(.13, -.65, -.05, -1.15); bl.quadraticCurveTo(-.02, -.6, -.07, 0); const bg = new THREE.ExtrudeGeometry(bl, { depth: .025, bevelEnabled: true, bevelSize: .012, bevelThickness: .01, bevelSegments: 1 });
  const arms = []; for (const k of [-1, 1]) { const a = new THREE.Group(); a.add(mesh(new THREE.SphereGeometry(.13, 16, 12), sh), mesh(new THREE.CylinderGeometry(.04, .035, .5, 8), bk, [k * .16, -.18, -.04], [0, 0, k * .75]), mesh(bg, sh, [k * .32, -.34, -.08], [.12, 0, k * .12], [k, 1, 1])); a.position.set(k * .78, 1.42, 0); g.add(a); arms.push(a); }
  g.float = .12; g.size = .74; g.tick = t => { ring.rotation.z = t * .35; arms[0].rotation.z = Math.sin(t * 1.3) * .07; arms[1].rotation.z = -Math.sin(t * 1.3 + .5) * .07; }; return g;
}
const make = o => ({ gem: 'relic', enemy: '白殻の番人', ...o, build: S => build(S, o), foe: () => foe(o) });
const SUN = [.2, .3, .92]; // 奥から差す逆光。キャラの輪郭が光る
export const WORLDS = {
  faded: make({
    name: '白', fog: ['#f1ebde', 4, 50], light: ['#fff3d8', 3, [3.2, 6, 7.5]], hemi: ['#f4eee0', '#b5ad9a', 3.1], bloom: .32, rim: '#fff6e2', rimK: .2, skin: .6, gain: 1.2,
    grade: { sat: .42, tint: '#f3e9d2', dark: '#3a362c', con: 1.06, vig: .28, grain: .045 }, stone: '#f0eada', dark: '#5b554a', road: '#d8d1c0', shell: '#fbf7ec', eye: '#ff3b22',
    ui: { bg: '#cfc8b4', board: '#bdb5a0', ink: '#454138', bar: '#454138', hud: '#35312a', halo: '#fff9ea' }, sky: { top: '#cfcabb', mid: '#e9e3d4', low: '#fdf8ec', cloud: '#fffcf4', shade: '#d3cdbe', sun: SUN, sunColor: '#fffaea', amount: .55, size: .9988 }, ray: ['#fff3d4', .15, .42],
    grass: [2600, '#85836a', '#c4bf9b', .9, 1.5], motes: [80, '#fffaf0', .04, { wind: .25, rise: -.12, op: .85 }],
  }),
  green: make({
    name: '緑', fog: ['#dbe6d6', 5, 52], light: ['#fff0c4', 3.3, [3.2, 6, 7.5]], hemi: ['#e6f0e2', '#8a9070', 2.8], bloom: .32, rim: '#fff0c0', rimK: .22, skin: .6, gain: 1.16, green: 1,
    grade: { sat: .74, tint: '#eef0d6', dark: '#24332c', con: 1.06, vig: .3, grain: .035 }, stone: '#dcdccb', dark: '#4a4c40', road: '#b4b69d', shell: '#f4f4e6', eye: '#ff4a28',
    ui: { bg: '#c6cab3', board: '#b0b69c', ink: '#363f33', bar: '#3f4f3a', hud: '#28331f', halo: '#f6fbe6' }, sky: { top: '#93b4b8', mid: '#d0e0d6', low: '#eef0da', cloud: '#f8f7e8', shade: '#a9bcb4', sun: SUN, sunColor: '#fff4cc', amount: .5, size: .9988 }, ray: ['#fff0b8', .18, .42],
    grass: [14000, '#4d6233', '#b9c36c', 1.15, 0], motes: [70, '#f4ffd0', .05, { wind: .4, rise: .04, op: .8 }],
  }),
  dusk: make({
    name: '夕', fog: ['#d6936a', 5, 54], light: ['#ffb070', 3.6, [3.2, 4.6, 8]], hemi: ['#c4a5b4', '#6a5054', 2.3], bloom: .5, rim: '#ffb27a', rimK: .5, skin: .72, gain: 1.12,
    grade: { sat: .66, tint: '#ffd9b4', dark: '#251a26', con: 1.1, vig: .4, grain: .05 }, stone: '#cbb3a4', dark: '#3c3034', road: '#9d877f', shell: '#f2ddcf', eye: '#ff2f1c',
    ui: { bg: '#4a3a3d', board: '#3a2d32', ink: '#f0d9c4', bar: '#e08a5c', hud: '#fbeedb', halo: '#3a1f18' }, sky: { top: '#5b4c66', mid: '#b3756a', low: '#ffc689', cloud: '#ffcf9c', shade: '#7d5a68', sun: [.2, .2, .95], sunColor: '#ffe0a8', amount: .56, size: .9975 }, ray: ['#ff9c5a', .18, .42],
    grass: [3600, '#4a3b34', '#c08a5e', 1.05, 1.5], motes: [70, '#ffc48a', .05, { wind: .35, rise: .1, add: true }],
  }),
};
export { dot };

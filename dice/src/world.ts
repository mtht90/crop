// 景色(空・地形・光・木や建物)と、盤(マス・道)の見た目
import * as THREE from 'three';
import { model, firstMesh } from './assets';
import { Board, type Node } from './board';
import { SPACE, ICONS, type IconName, type SpaceType } from './defs';

// ---------- 画像(SVGアイコン → canvas) ----------
const iconImgCache = new Map<string, Promise<HTMLImageElement>>();
export function iconImage(name: IconName, color = '#fff'): Promise<HTMLImageElement> {
  const key = name + color;
  let p = iconImgCache.get(key);
  if (!p) {
    const svg = ICONS[name].replace(/fill="#fff"/g, `fill="${color}"`);
    p = new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = rej;
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
    iconImgCache.set(key, p);
  }
  return p;
}
export function svgIcon(name: IconName, cls = 'ico') {
  return `<i class="${cls}">${ICONS[name]}</i>`;
}

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

// マスの上面の絵
async function spaceTexture(t: SpaceType): Promise<THREE.CanvasTexture> {
  const st = SPACE[t];
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  const c = new THREE.Color(st.color);
  const light = c.clone().lerp(new THREE.Color(0xffffff), 0.35);
  const dark = c.clone().lerp(new THREE.Color(0x000000), 0.25);
  const grd = g.createRadialGradient(S * 0.42, S * 0.36, S * 0.05, S / 2, S / 2, S * 0.5);
  grd.addColorStop(0, '#' + light.getHexString());
  grd.addColorStop(0.75, '#' + c.getHexString());
  grd.addColorStop(1, '#' + dark.getHexString());
  g.fillStyle = hex(st.rim);
  g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); g.fill();
  g.fillStyle = grd;
  g.beginPath(); g.arc(S / 2, S / 2, S * 0.43, 0, Math.PI * 2); g.fill();
  // つや
  g.fillStyle = 'rgba(255,255,255,0.18)';
  g.beginPath(); g.ellipse(S * 0.42, S * 0.3, S * 0.26, S * 0.12, -0.5, 0, Math.PI * 2); g.fill();
  const ink = t === 'start' ? '#ffb400' : t === 'lucky' ? '#7a4b00' : '#ffffff';
  g.shadowColor = 'rgba(0,0,0,0.35)';
  g.shadowBlur = 8;
  g.shadowOffsetY = 4;
  if (st.label) {
    g.fillStyle = ink;
    g.font = `900 ${st.label.length > 1 ? 104 : 140}px "Dela Gothic One", "M PLUS Rounded 1c", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(st.label, S / 2, S / 2 + 8);
  } else if (st.icon) {
    const img = await iconImage(st.icon, ink);
    g.drawImage(img, S * 0.2, S * 0.2, S * 0.6, S * 0.6);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ---------- 空 ----------
function sky(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(400, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { top: { value: new THREE.Color(0x3d8bff) }, mid: { value: new THREE.Color(0x9fd3ff) }, bottom: { value: new THREE.Color(0xe9f6ff) } },
    vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP;
      void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(mid, top, pow(clamp(h*1.6,0.0,1.0),0.8)) : mix(mid, bottom, clamp(-h*4.0,0.0,1.0));
      gl_FragColor = vec4(c,1.0); }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = -1;
  return m;
}

// 決まった並びの乱数(毎回同じ景色にする)
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SpaceView { node: Node; group: THREE.Group; top: THREE.Mesh; glow: number }

export class World {
  scene = new THREE.Scene();
  sun: THREE.DirectionalLight;
  terrain: THREE.Object3D;
  private ray = new THREE.Raycaster();
  board!: Board;
  spaces = new Map<number, SpaceView>();
  starHolder = new THREE.Group(); // スター(置き場に移動する)
  star!: THREE.Object3D;
  private starBeam!: THREE.Mesh;
  private starSpotMarks = new Map<number, THREE.Object3D>();
  traps = new Map<number, THREE.Object3D>();
  private blocked: [number, number, number][] = []; // 建物の場所(飾りを置かない)
  private animated: { o: THREE.Object3D; f: (o: THREE.Object3D, t: number) => void }[] = [];
  private t = 0;

  constructor() {
    const sc = this.scene;
    sc.background = new THREE.Color(0x9fd3ff);
    sc.fog = new THREE.Fog(0xcfe9ff, 70, 190);
    sc.add(sky());
    const hemi = new THREE.HemisphereLight(0xd8efff, 0x5b7a3a, 1.15);
    sc.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
    sun.position.set(-30, 55, 28);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sh = sun.shadow.camera;
    sh.left = -42; sh.right = 42; sh.top = 36; sh.bottom = -36; sh.near = 10; sh.far = 140;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.04;
    sun.shadow.radius = 3;
    sc.add(sun, sun.target);
    this.sun = sun;
    // 地形(まわりを山にかこまれた草原)
    this.terrain = model('terrain');
    this.terrain.scale.setScalar(1.25);
    this.terrain.position.set(0, -0.02, 6);
    this.terrain.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = false; o.receiveShadow = true; } });
    sc.add(this.terrain);
    // 遠くまで続く草地(地形の外のすき間を埋める)
    const far = new THREE.Mesh(new THREE.CircleGeometry(420, 48), new THREE.MeshStandardMaterial({ color: 0x7cb860, roughness: 1 }));
    far.rotation.x = -Math.PI / 2;
    far.position.y = -0.6;
    far.receiveShadow = true;
    sc.add(far);
    this.terrain.updateMatrixWorld(true);
  }

  ground = (x: number, z: number): number => {
    this.ray.set(new THREE.Vector3(x, 120, z), new THREE.Vector3(0, -1, 0));
    const hit = this.ray.intersectObject(this.terrain, true)[0];
    return hit ? Math.max(0, hit.point.y) : 0;
  };

  async build() {
    this.board = new Board(this.ground);
    const b = this.board;
    // 道(マスの間に小石を並べる)
    const pebble = firstMesh(model('rock3'));
    const pebbles: THREE.Matrix4[] = [];
    const R = rng(7);
    for (const n of b.nodes) {
      for (const nx of n.next) {
        const m = b.nodes[nx];
        const d = n.pos.distanceTo(m.pos);
        const k = Math.max(1, Math.round(d / 0.62) - 1);
        for (let i = 1; i < k; i++) {
          const f = i / k;
          const x = n.pos.x + (m.pos.x - n.pos.x) * f, z = n.pos.z + (m.pos.z - n.pos.z) * f;
          if (Math.min(n.pos.distanceTo(new THREE.Vector3(x, n.pos.y, z)), m.pos.distanceTo(new THREE.Vector3(x, m.pos.y, z))) < 1.05) continue;
          const s = 0.22 + R() * 0.06;
          pebbles.push(new THREE.Matrix4().compose(new THREE.Vector3(x, this.ground(x, z) - 0.04, z),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, R() * 6, 0)), new THREE.Vector3(s, s * 0.5, s)));
        }
      }
    }
    if (pebble) {
      const pm = (pebble.material as THREE.MeshStandardMaterial).clone();
      pm.color.set(0xf4efe2);
      const im = new THREE.InstancedMesh(pebble.geometry, pm, pebbles.length);
      pebbles.forEach((m, i) => im.setMatrixAt(i, m));
      im.receiveShadow = true;
      im.castShadow = false;
      this.scene.add(im);
    }
    // マス
    const types = [...new Set(b.nodes.filter((n) => n.type).map((n) => n.type!))];
    const texs = new Map(await Promise.all(types.map(async (t) => [t, await spaceTexture(t)] as const)));
    const baseGeo = new THREE.CylinderGeometry(0.98, 1.05, 0.26, 40);
    const topGeo = new THREE.CircleGeometry(0.98, 40);
    topGeo.rotateX(-Math.PI / 2);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0xf6f0e2, roughness: 0.7 });
    const topMats = new Map(types.map((t) => [t, new THREE.MeshStandardMaterial({ map: texs.get(t)!, roughness: 0.45, metalness: 0.05 })]));
    for (const n of b.nodes) {
      if (!n.type) continue;
      const g = new THREE.Group();
      g.position.copy(n.pos);
      const base = new THREE.Mesh(baseGeo, baseMat);
      base.position.y = 0.08;
      base.castShadow = true;
      base.receiveShadow = true;
      const top = new THREE.Mesh(topGeo, topMats.get(n.type)!.clone());
      top.position.y = 0.215;
      top.rotation.y = 0; // カメラは常に南側(+z)から見るので文字は北向きに揃える
      top.receiveShadow = true;
      g.add(base, top);
      this.scene.add(g);
      this.spaces.set(n.id, { node: n, group: g, top, glow: 0 });
    }
    // 通過点
    await this.buildPassPoints();
    this.decorate();
  }

  private async buildPassPoints() {
    const b = this.board;
    const shopTex = await this.badgeTexture('shop', '#ffb02e');
    const diceTex = await this.badgeTexture('dices', '#a46bff');
    const starTex = await this.badgeTexture('star', '#ffd23f');
    const geo = new THREE.CylinderGeometry(0.7, 0.78, 0.2, 32);
    const top = new THREE.CircleGeometry(0.68, 32);
    top.rotateX(-Math.PI / 2);
    const rim = new THREE.MeshStandardMaterial({ color: 0xfff7e0, roughness: 0.6 });
    for (const n of b.nodes) {
      if (!n.pass) continue;
      const g = new THREE.Group();
      g.position.copy(n.pos);
      const base = new THREE.Mesh(geo, rim);
      base.position.y = 0.06;
      base.receiveShadow = true;
      const t = new THREE.Mesh(top, new THREE.MeshStandardMaterial({ map: n.pass === 'shop' ? shopTex : n.pass === 'diceShop' ? diceTex : starTex, roughness: 0.5 }));
      t.position.y = 0.165;
      t.rotation.y = 0;
      g.add(base, t);
      this.scene.add(g);
      // お店の建物を道の外側に置く
      const side = new THREE.Vector3(-n.dir.z, 0, n.dir.x);
      const out = side.dot(new THREE.Vector3(n.pos.x, 0, n.pos.z)) > 0 ? 1 : -1; // 盤の外側
      if (n.pass === 'shop' || n.pass === 'diceShop') {
        const s = n.pass === 'shop' ? 1 : -1; // 道具屋は外、ダイス屋は内側
        const sideV = side.clone().multiplyScalar(out * s);
        const bld = model(n.pass === 'shop' ? 'bakery' : 'wizardshop');
        const p = n.pos.clone().addScaledVector(sideV, n.pass === 'shop' ? 5.2 : 4.6);
        bld.position.set(p.x, this.ground(p.x, p.z) - 0.05, p.z);
        bld.rotation.y = Math.atan2(-sideV.x, -sideV.z) + (n.pass === 'shop' ? 0 : 0);
        this.scene.add(bld);
        this.blocked.push([p.x, p.z, 4.6]);
        this.decorShop(p, sideV, n.pass);
      }
      if (n.pass === 'star') {
        // スターの台(天使の像の土台)
        const mark = new THREE.Group();
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.06, 8, 40), new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffb000, emissiveIntensity: 0.4 }));
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.2;
        mark.add(ring);
        g.add(mark);
        this.starSpotMarks.set(n.id, mark);
      }
    }
    // スター本体
    this.star = model('star');
    this.star.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mats = (Array.isArray(m.material) ? m.material : [m.material]).map((mt) => {
        const c = (mt as THREE.MeshStandardMaterial).clone();
        if (c.name === 'Star') { c.color.set(0xffd21f); c.emissive.set(0xffa000); c.emissiveIntensity = 0.55; c.roughness = 0.3; c.metalness = 0.2; }
        else if (c.name === 'lens') { c.color.set(0x111522); c.roughness = 0.1; c.metalness = 0.6; }
        else { c.color.set(0x222222); }
        return c;
      });
      m.material = mats.length === 1 ? mats[0] : mats;
    });
    this.star.scale.setScalar(1.25);
    this.star.position.y = 1.9;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.9, 6, 24, 1, true), new THREE.MeshBasicMaterial({
      color: 0xffe066, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }));
    beam.position.y = 3;
    this.starBeam = beam;
    const light = new THREE.PointLight(0xffd76a, 6, 7, 1.6);
    light.position.y = 1.8;
    this.starHolder.add(this.star, beam, light);
    this.scene.add(this.starHolder);
  }

  private async badgeTexture(icon: IconName, color: string) {
    const S = 256;
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const g = cv.getContext('2d')!;
    g.fillStyle = color;
    g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.beginPath(); g.arc(S / 2, S / 2, S * 0.42, 0, Math.PI * 2); g.fill();
    const img = await iconImage(icon, '#ffffff');
    g.shadowColor = 'rgba(0,0,0,0.3)'; g.shadowBlur = 8; g.shadowOffsetY = 3;
    g.drawImage(img, S * 0.2, S * 0.2, S * 0.6, S * 0.6);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  setStar(id: number) {
    const n = this.board.nodes[id];
    this.starHolder.position.copy(n.pos);
    this.starHolder.visible = true;
  }

  setTrap(id: number, owner: string | null) {
    const old = this.traps.get(id);
    if (old) { this.scene.remove(old); this.traps.delete(id); }
    if (!owner) return;
    const o = model('bones');
    o.scale.setScalar(0.55);
    const n = this.board.nodes[id];
    o.position.set(n.pos.x + 0.35, n.pos.y + 0.22, n.pos.z - 0.25);
    this.scene.add(o);
    this.traps.set(id, o);
  }

  // マスを光らせる(止まったとき)
  flash(id: number) {
    const v = this.spaces.get(id);
    if (v) v.glow = 1;
  }

  private place(name: string, x: number, z: number, rotY = 0, scale = 1) {
    const o = model(name);
    o.position.set(x, this.ground(x, z) - 0.03, z);
    o.rotation.y = rotY;
    o.scale.setScalar(scale);
    this.scene.add(o);
    return o;
  }

  private decorShop(p: THREE.Vector3, out: THREE.Vector3, kind: 'shop' | 'diceShop') {
    const side = new THREE.Vector3(-out.z, 0, out.x);
    const at = (a: number, b: number) => p.clone().addScaledVector(side, a).addScaledVector(out, b);
    if (kind === 'shop') {
      for (const [a, b, n, r] of [[3.4, -1.2, 'barrel', 0.3], [3.9, 0.2, 'crate', 0.7], [-3.4, -1.5, 'crate2', 1.2], [-3.2, -0.3, 'barrel', 2]] as const) {
        const q = at(a, b); this.place(n, q.x, q.z, r);
      }
      const t = at(2.2, -2.8); const tb = this.place('table', t.x, t.z, Math.atan2(out.x, out.z));
      const c = model('cake'); c.position.set(0, 0.8, 0); c.scale.setScalar(0.7); tb.add(c);
      const pie = model('pie'); pie.position.set(0.6, 0.8, 0.1); tb.add(pie);
    } else {
      for (const [a, b, n, r] of [[3.1, -0.8, 'cauldron', 0], [-3.0, -0.9, 'crate', 0.4], [-3.6, 0.4, 'jar', 0]] as const) {
        const q = at(a, b); this.place(n, q.x, q.z, r);
      }
    }
  }

  private distToPath(x: number, z: number) {
    let best = Infinity;
    for (const n of this.board.nodes) {
      for (const nx of n.next) {
        const m = this.board.nodes[nx];
        const ax = n.pos.x, az = n.pos.z, bx = m.pos.x, bz = m.pos.z;
        const dx = bx - ax, dz = bz - az;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
        best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
      }
    }
    return best;
  }

  private decorate() {
    const R = rng(42);
    const used: [number, number, number][] = [];
    const free = (x: number, z: number, r: number, path = 2.2) => {
      if (this.distToPath(x, z) < path + r) return false;
      for (const [ux, uz, ur] of used) if (Math.hypot(ux - x, uz - z) < ur + r) return false;
      return true;
    };
    const put = (name: string, x: number, z: number, r: number, rot = R() * 6.28, s = 1) => {
      used.push([x, z, r]);
      return this.place(name, x, z, rot, s);
    };
    // 目印になる建物
    put('windmill', 31, -21, 4, -2.3);
    put('blacksmith', -31, 15, 4, 2.2);
    put('statue', -5.5, -3.2, 1.4, 0.3, 1.3);
    // 建物(お店)のある所はふさぐ
    used.push(...this.blocked);
    // 表彰台(スタートの南)と、それを写すカメラの通り道も空けておく
    const sp = this.board.nodes[this.board.start].pos;
    used.push([sp.x, sp.z + 5, 5.5], [sp.x, sp.z + 10, 5.5], [sp.x, sp.z + 15, 5]);
    // 木: 盤のまわりに森、内側にもぽつぽつ
    const trees = ['tree1', 'tree2', 'tree3', 'tree1', 'tree2', 'sakura'];
    for (let i = 0; i < 260 && used.length < 140; i++) {
      const a = R() * Math.PI * 2;
      const rr = 30 + R() * 22;
      const x = Math.cos(a) * rr * 1.15, z = Math.sin(a) * rr * 0.95 + 2;
      if (Math.abs(x) > 62 || z < -48 || z > 62) continue;
      const s = 0.8 + R() * 0.5;
      if (free(x, z, 2.6 * s, 3)) put(trees[Math.floor(R() * trees.length)], x, z, 2.6 * s, undefined, s);
    }
    for (let i = 0; i < 120; i++) {
      const x = (R() - 0.5) * 44, z = (R() - 0.5) * 34;
      const s = 0.7 + R() * 0.35;
      if (free(x, z, 2.4 * s, 3.4)) put(trees[Math.floor(R() * trees.length)], x, z, 2.4 * s, undefined, s);
    }
    // 岩・切り株
    const rocks = ['rock1', 'rock2', 'rock3', 'rock4', 'rock5', 'rock6', 'trunk1', 'trunk2'];
    for (let i = 0; i < 160; i++) {
      const x = (R() - 0.5) * 90, z = (R() - 0.5) * 80 + 2;
      const n = rocks[Math.floor(R() * rocks.length)];
      const r = n === 'rock4' || n === 'rock6' ? 2.4 : 0.9;
      if (free(x, z, r, 1.6)) put(n, x, z, r);
    }
    // 花と草(道ぞいに多め)
    const flowers = ['daisy', 'rose', 'bellflower', 'anthurium', 'grass', 'grass', 'plant', 'grass'];
    for (let i = 0; i < 900; i++) {
      const x = (R() - 0.5) * 80, z = (R() - 0.5) * 70 + 2;
      const dp = this.distToPath(x, z);
      if (dp < 1.5 || (dp > 6 && R() < 0.6)) continue;
      const n = flowers[Math.floor(R() * flowers.length)];
      if (free(x, z, 0.35, 1.4)) {
        const o = put(n, x, z, 0.35, undefined, 0.8 + R() * 0.6);
        o.traverse((m) => { m.castShadow = false; });
      }
    }
  }

  update(dt: number) {
    this.t += dt;
    const t = this.t;
    if (this.star) {
      this.star.rotation.y = t * 1.6;
      this.star.position.y = 1.9 + Math.sin(t * 2.2) * 0.15;
      (this.starBeam.material as THREE.MeshBasicMaterial).opacity = 0.16 + Math.sin(t * 3) * 0.05;
    }
    for (const v of this.spaces.values()) {
      if (v.glow > 0) {
        v.glow = Math.max(0, v.glow - dt * 0.8);
        const m = v.top.material as THREE.MeshStandardMaterial;
        m.emissive.setRGB(1, 1, 1);
        m.emissiveIntensity = v.glow * 0.6;
        v.group.position.y = v.node.pos.y + Math.sin(v.glow * Math.PI) * 0.12;
      }
    }
    for (const [id, mk] of this.starSpotMarks) mk.rotation.y = t * 0.8 + id;
    for (const a of this.animated) a.f(a.o, t);
  }
}

// ステージの景色: 空・地面・道・遠くの丘・木や岩・両方の城・光
import * as THREE from 'three';
import { ENVS, type EnvId, type TimeOfDay, type Weather } from './data';
import { canvasTex, loadModel, loadTex, softDot } from './assets';

// 景色に置く小物(nature.glb の中の名前)と、置く数の重み
const PROPS: Record<EnvId, { back: [string, number][]; front: [string, number][]; tint?: number; leafTint?: number; rockScale?: number; leafColor?: number; rockColor?: number }> = {
  meadow: {
    back: [['CommonTree_1', 3], ['CommonTree_2', 3], ['CommonTree_3', 2], ['CommonTree_5', 2], ['Bush_Common_Flowers', 3], ['Bush_Common', 1], ['Rock_Medium_1', 1], ['Rock_Medium_2', 1], ['Flower_3_Group', 2], ['Flower_4_Group', 2], ['Grass_Common_Tall', 4], ['Fern_1', 2], ['Plant_1_Big', 1], ['Mushroom_Common', 1]],
    front: [['Grass_Common_Short', 6], ['Clover_1', 4], ['Pebble_Round_1', 2], ['Pebble_Round_3', 2]],
  },
  beach: {
    back: [['TwistedTree_1', 1], ['TwistedTree_3', 1], ['Plant_7_Big', 4], ['Rock_Medium_1', 3], ['Rock_Medium_2', 3], ['Rock_Medium_3', 2], ['Bush_Common', 2], ['Grass_Wispy_Tall', 4]],
    front: [['Pebble_Round_1', 4], ['Pebble_Round_3', 4], ['Grass_Common_Short', 2]],
    leafTint: 0xb8e07a,
  },
  snow: {
    back: [['Pine_1', 4], ['Pine_2', 4], ['Pine_3', 3], ['Pine_4', 2], ['DeadTree_1', 1], ['DeadTree_3', 1], ['Rock_Medium_1', 2], ['Rock_Medium_3', 2]],
    front: [['Pebble_Round_1', 3], ['Pebble_Round_3', 3], ['Grass_Wispy_Tall', 1]],
    tint: 0xe8f2ff, leafTint: 0xd5ecdf,
  },
  dark: {
    back: [['DeadTree_1', 4], ['DeadTree_2', 4], ['DeadTree_3', 2], ['DeadTree_4', 2], ['Rock_Medium_1', 3], ['Rock_Medium_2', 3], ['Rock_Medium_3', 2], ['Mushroom_Common', 2]],
    front: [['Pebble_Round_1', 4], ['Pebble_Round_3', 4], ['Grass_Wispy_Tall', 2]],
    tint: 0x9b8aa6,
  },
  desert: {
    back: [['Rock_Medium_1', 4], ['Rock_Medium_2', 4], ['Rock_Medium_3', 3], ['DeadTree_3', 1], ['Grass_Wispy_Tall', 3], ['Plant_7_Big', 1]],
    front: [['Pebble_Round_1', 4], ['Pebble_Round_3', 4], ['Grass_Wispy_Tall', 1]],
    tint: 0xf0c890, leafTint: 0xd8c070, rockScale: 2.2, rockColor: 0xe8b880,
  },
  sakura: {
    back: [['CommonTree_1', 3], ['CommonTree_2', 3], ['CommonTree_3', 3], ['CommonTree_5', 2], ['Bush_Common_Flowers', 3], ['Flower_3_Group', 3], ['Flower_4_Group', 3], ['Grass_Common_Tall', 3]],
    front: [['Grass_Common_Short', 6], ['Clover_1', 4], ['Flower_3_Group', 1]],
    leafColor: 0xffa8cc,
  },
  autumn: {
    back: [['CommonTree_1', 3], ['CommonTree_2', 3], ['CommonTree_4', 3], ['Pine_2', 2], ['Bush_Common', 3], ['Mushroom_Common', 2], ['Fern_1', 2], ['Rock_Medium_2', 1]],
    front: [['Grass_Common_Short', 3], ['Pebble_Round_1', 3], ['Mushroom_Common', 1]],
    leafColor: 0xff7a2a,
  },
  canyon: {
    back: [['Rock_Medium_1', 5], ['Rock_Medium_2', 5], ['Rock_Medium_3', 4], ['TwistedTree_1', 1], ['DeadTree_2', 1], ['Grass_Wispy_Tall', 3]],
    front: [['Pebble_Round_1', 4], ['Pebble_Round_3', 4]],
    tint: 0xe89070, leafTint: 0xc8a060, rockScale: 3.2, rockColor: 0xd88060,
  },
  volcano: {
    back: [['DeadTree_1', 3], ['DeadTree_2', 3], ['DeadTree_4', 2], ['Rock_Medium_1', 4], ['Rock_Medium_2', 4], ['Rock_Medium_3', 3]],
    front: [['Pebble_Round_1', 4], ['Pebble_Round_3', 4]],
    tint: 0x5a4442, rockScale: 2.0, rockColor: 0x6a5450,
  },
  moon: {
    back: [['Rock_Medium_1', 5], ['Rock_Medium_2', 5], ['Rock_Medium_3', 5]],
    front: [['Pebble_Round_1', 5], ['Pebble_Round_3', 5]],
    tint: 0xc8ccd8, rockScale: 1.8, rockColor: 0xc0c4cc,
  },
};

function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

export interface BaseObj {
  group: THREE.Group;
  mats: THREE.MeshStandardMaterial[];
  x: number;
  shake: number;
  fallen: number; // 0〜1 崩れていく
}

export class World {
  readonly scene = new THREE.Scene();
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  ally!: BaseObj;
  enemy!: BaseObj;
  private sky!: THREE.Mesh;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private disposables: { dispose(): void }[] = [];
  readonly env: EnvId;
  readonly len: number;
  private t = 0;
  private clouds: THREE.Sprite[] = [];

  readonly time: TimeOfDay;
  readonly weather: Weather;
  private wx: WeatherFx | null = null;

  constructor(env: EnvId, len: number, opt: { time?: TimeOfDay; weather?: Weather } = {}) {
    this.env = env;
    this.len = len;
    this.time = opt.time ?? 'day';
    this.weather = opt.weather ?? ENVS[env].weather;
    const E = timeAdjust(ENVS[env], this.time);
    this.E = E;
    this.hemi = new THREE.HemisphereLight(E.hemi[0], E.hemi[1], E.hemi[2]);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(E.sun, E.sunI);
    this.sun.position.set(-8, 18, 14);
    this.sun.castShadow = true;
    const s = this.sun.shadow;
    s.mapSize.set(2048, 2048);
    s.camera.left = -22; s.camera.right = 22; s.camera.top = 14; s.camera.bottom = -10;
    s.camera.near = 1; s.camera.far = 60;
    s.bias = -0.0004;
    s.normalBias = 0.03;
    s.radius = 3;
    this.scene.add(this.sun, this.sun.target);
    this.scene.fog = new THREE.FogExp2(E.fog, E.fogDensity);
  }

  readonly E: ReturnType<typeof timeAdjust>;

  async build(renderer: THREE.WebGLRenderer, seed: string) {
    const E = this.E;
    const [skyT, gD, gN, gR, pD, pN, nat, castle] = await Promise.all([
      loadTex(`${E.sky}.jpg`),
      loadTex(`g_${E.ground}_diff.jpg`, true, true),
      loadTex(`g_${E.ground}_nor_gl.jpg`, false, true),
      loadTex(`g_${E.ground}_rough.jpg`, false, true),
      loadTex(`g_${E.path}_diff.jpg`, true, true),
      loadTex(`g_${E.path}_nor_gl.jpg`, false, true),
      loadModel('nature.glb'),
      loadModel('castle.glb'),
    ]);
    // ---- 空 ----
    skyT.mapping = THREE.EquirectangularReflectionMapping;
    const skyMat = new THREE.MeshBasicMaterial({ map: skyT, side: THREE.BackSide, fog: false, depthWrite: false });
    skyMat.color.setRGB(E.tint[0], E.tint[1], E.tint[2]);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), skyMat);
    this.sky.rotation.y = -Math.PI / 2;
    this.sky.renderOrder = -10;
    this.scene.add(this.sky);
    this.disposables.push(this.sky.geometry, skyMat);
    // 映り込み用の環境光(空から作る)
    const pm = new THREE.PMREMGenerator(renderer);
    this.envRT = pm.fromEquirectangular(skyT);
    pm.dispose();
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.55;
    this.scene.environmentRotation.y = -Math.PI / 2;

    // ---- 地面 ----
    const W = this.len + 160;
    const groundGeo = new THREE.PlaneGeometry(W, 140, 1, 1);
    groundGeo.rotateX(-Math.PI / 2);
    groundGeo.translate(0, 0, -40);
    const rep = 0.22;
    for (const t of [gD, gN, gR]) t.repeat.set(W * rep, 140 * rep);
    const groundMat = new THREE.MeshStandardMaterial({ map: gD, normalMap: gN, roughnessMap: gR, color: E.groundTint, roughness: 1, normalScale: new THREE.Vector2(0.8, 0.8) });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.disposables.push(groundGeo, groundMat);
    // 道(ふちをぼかした帯)
    {
      const pathW = 5.2;
      const pathGeo = new THREE.PlaneGeometry(this.len + 30, pathW, 1, 1);
      pathGeo.rotateX(-Math.PI / 2);
      const alpha = canvasTex(64, (g, s) => {
        const gr = g.createLinearGradient(0, 0, 0, s);
        gr.addColorStop(0, '#000'); gr.addColorStop(0.28, '#fff'); gr.addColorStop(0.72, '#fff'); gr.addColorStop(1, '#000');
        g.fillStyle = gr; g.fillRect(0, 0, s, s);
      });
      alpha.colorSpace = THREE.NoColorSpace;
      const pd = pD.clone(); const pn = pN.clone();
      for (const t of [pd, pn]) { t.repeat.set((this.len + 30) * 0.3, pathW * 0.3); t.needsUpdate = true; }
      const tint = E.pathTint;
      const pathMat = new THREE.MeshStandardMaterial({ map: pd, normalMap: pn, alphaMap: alpha, transparent: true, depthWrite: false, color: tint, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 });
      const path = new THREE.Mesh(pathGeo, pathMat);
      path.position.y = 0.01;
      path.receiveShadow = true;
      path.renderOrder = 1;
      this.scene.add(path);
      this.disposables.push(pathGeo, pathMat, alpha, pd, pn);
    }

    // ---- 遠くの丘 ----
    const hillMat = new THREE.MeshStandardMaterial({ map: gD, color: new THREE.Color(E.groundTint).multiplyScalar(0.92), roughness: 1, flatShading: false });
    const R = rng(seed + 'hills');
    for (let i = 0; i < 9; i++) {
      const g = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
      const pos = g.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k < pos.count; k++) {
        const y = pos.getY(k);
        const n = 1 + (Math.sin(pos.getX(k) * 3.1 + i) + Math.cos(pos.getZ(k) * 2.7 + i * 2)) * 0.06 * y;
        pos.setXYZ(k, pos.getX(k) * n, y, pos.getZ(k) * n);
      }
      g.computeVertexNormals();
      const h = new THREE.Mesh(g, hillMat);
      const sx = 22 + R() * 30;
      h.scale.set(sx, 6 + R() * 12, 10 + R() * 8);
      h.position.set(-W / 2 + (i + R() * 0.6) * (W / 8.5), -1.5, -58 - R() * 35);
      h.receiveShadow = false;
      this.scene.add(h);
      this.disposables.push(g);
    }
    this.disposables.push(hillMat);

    // ---- 木・岩・草(同じ形はまとめて描く) ----
    const P = PROPS[this.env];
    const lib = new Map<string, THREE.Object3D>();
    for (const c of nat.scene.children) lib.set(c.name, c);
    const place = new Map<string, THREE.Matrix4[]>();
    const add = (name: string, x: number, z: number, s: number, rotY: number) => {
      if (!lib.has(name)) return;
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY), new THREE.Vector3(s, s, s));
      (place.get(name) ?? place.set(name, []).get(name)!).push(m);
    };
    const pick = (list: [string, number][], r: () => number) => {
      const tot = list.reduce((a, b) => a + b[1], 0);
      let v = r() * tot;
      for (const [n, w] of list) { if ((v -= w) <= 0) return n; }
      return list[0][0];
    };
    const r2 = rng(seed + 'props');
    const span = this.len + 70;
    // 奥(道の向こう)
    for (let i = 0; i < span * 1.3; i++) {
      const x = -span / 2 + r2() * span;
      const z = -4.2 - Math.pow(r2(), 1.6) * 34;
      const n = pick(P.back, r2);
      const big = /Tree|Pine/.test(n);
      if (big && z > -7.5) continue; // 大きい木は道から離す
      if (Math.abs(x - this.len / 2 - 3) < 4 && z > -9) continue; // 城のまわりは空ける
      if (Math.abs(x + this.len / 2 + 3) < 4 && z > -9) continue;
      const rock = /Rock/.test(n) && P.rockScale ? (z < -14 ? P.rockScale * 1.6 : z < -8 ? P.rockScale * 0.7 : 0.8) : 1;
      const s = (big ? 0.55 + r2() * 0.5 : 0.7 + r2() * 0.6) * rock;
      add(n, x, z, s, r2() * Math.PI * 2);
    }
    // 手前(低い草や小石だけ。キャラを隠さない)
    for (let i = 0; i < span * 0.9; i++) {
      const x = -span / 2 + r2() * span;
      const z = 3.4 + r2() * 6;
      add(pick(P.front, r2), x, z, 0.4 + r2() * 0.4, r2() * Math.PI * 2);
    }
    // 道の脇の小石
    for (let i = 0; i < span * 0.6; i++) add(r2() < 0.5 ? 'Pebble_Round_1' : 'Pebble_Round_3', -span / 2 + r2() * span, (r2() < 0.5 ? -1 : 1) * (2.6 + r2() * 0.6), 0.25 + r2() * 0.3, r2() * 6);
    const tmp = new THREE.Matrix4();
    for (const [name, mats] of place) {
      const proto = lib.get(name)!;
      proto.updateMatrixWorld(true);
      const rootInv = new THREE.Matrix4().copy(proto.matrixWorld).invert();
      proto.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const local = new THREE.Matrix4().multiplyMatrices(rootInv, mesh.matrixWorld);
        let mat = mesh.material as THREE.MeshStandardMaterial;
        const isLeaf = /Leaf|Leaves|Grass|Flower|Pine/i.test(mat.name);
        const isRock = /Rock|Pebble/.test(name);
        const leafRe = isLeaf && P.leafColor && /Tree|Bush/.test(name);
        if (leafRe || (isRock && P.rockColor)) {
          // 色を塗りかえる: 絵を白黒にしてから色をかける(緑のコケや葉を消す)
          mat = mat.clone();
          if (mat.map) mat.map = grayTex(mat.map);
          mat.color.set(leafRe ? P.leafColor! : P.rockColor!).multiplyScalar(1.5);
          this.disposables.push(mat);
        } else if ((P.tint && !isLeaf) || (P.leafTint && isLeaf)) {
          mat = mat.clone();
          mat.color.multiply(new THREE.Color(isLeaf ? P.leafTint! : P.tint!));
          this.disposables.push(mat);
        }
        const im = new THREE.InstancedMesh(mesh.geometry, mat, mats.length);
        mats.forEach((m, i) => im.setMatrixAt(i, tmp.multiplyMatrices(m, local)));
        im.castShadow = /Tree|Pine|Rock|Bush/.test(name);
        im.receiveShadow = true;
        im.computeBoundingSphere();
        this.scene.add(im);
        this.disposables.push(im);
      });
    }

    // ---- 城 ----
    const mkBase = (name: 'ally' | 'enemy', x: number): BaseObj => {
      const src = castle.scene.getObjectByName(name)!;
      const g = new THREE.Group();
      const o = src.clone(true);
      const mats: THREE.MeshStandardMaterial[] = [];
      o.traverse((c) => {
        const m = c as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = true;
        m.receiveShadow = true;
        const wasArr = Array.isArray(m.material);
        const conv = ([m.material].flat() as THREE.MeshStandardMaterial[]).map((mm) => {
          const n = mm.clone();
          if (name === 'enemy') {
            // 敵の城: 暗い紫に染める
            const k = this.env === 'dark' || this.env === 'volcano' ? 0.6 : 0.85;
            n.color.multiply(new THREE.Color(E.castle).multiplyScalar(k * 1.4));
            n.emissive = new THREE.Color(0x000000);
          }
          n.userData.baseColor = n.color.clone();
          mats.push(n);
          this.disposables.push(n);
          return n;
        });
        m.material = wasArr ? conv : conv[0];
      });
      g.add(o);
      g.scale.setScalar(name === 'ally' ? 1.25 : 1.2);
      g.position.set(x, 0, -0.6);
      g.rotation.y = name === 'ally' ? -0.35 : 0.35;
      this.scene.add(g);
      return { group: g, mats, x, shake: 0, fallen: 0 };
    };
    this.ally = mkBase('ally', this.len / 2 + 3.2);
    this.enemy = mkBase('enemy', -this.len / 2 - 3.2);
    // 敵の城の上で光る、あやしい光
    const eGlow = new THREE.PointLight(0xc04dff, 6, 12, 1.6);
    eGlow.position.set(0, 9, 2.5);
    this.enemy.group.add(eGlow);
    // 柵
    const fence = castle.scene.getObjectByName('fence')!;
    for (const [x, z, ry] of [[this.len / 2 + 7.5, -3.5, 0.2], [this.len / 2 + 9.5, 2.8, -0.4], [-this.len / 2 - 8.5, -3.6, -0.2]] as const) {
      const f = fence.clone(true);
      f.position.set(x, 0, z);
      f.rotation.y = ry;
      this.scene.add(f);
    }
    const wagon = castle.scene.getObjectByName('wagon')!.clone(true);
    wagon.position.set(this.len / 2 + 6.5, 0, -5);
    wagon.rotation.y = 0.8;
    this.scene.add(wagon);
    for (const [x, z] of [[this.len / 2 + 5.8, 2.6], [this.len / 2 + 6.6, 3.1]]) {
      const c = castle.scene.getObjectByName('crate')!.clone(true);
      c.position.set(x, 0, z);
      c.scale.setScalar(0.6);
      c.rotation.y = x;
      this.scene.add(c);
    }

    // ---- 雲(遠くに浮かぶ、うすいもや) ----
    if (E.clouds && this.time !== 'night') {
      const ct = canvasTex(128, (g, s) => {
        for (let i = 0; i < 14; i++) {
          const x = s * (0.2 + Math.random() * 0.6), y = s * (0.4 + Math.random() * 0.25), rr = s * (0.12 + Math.random() * 0.14);
          const r = g.createRadialGradient(x, y, 0, x, y, rr);
          r.addColorStop(0, 'rgba(255,255,255,0.8)'); r.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = r; g.fillRect(0, 0, s, s);
        }
      });
      const r3 = rng(seed + 'cloud');
      for (let i = 0; i < 10; i++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: ct, transparent: true, opacity: 0.55, depthWrite: false, fog: false }));
        sp.scale.set(40 + r3() * 30, 16 + r3() * 8, 1);
        sp.position.set(-W / 2 + r3() * W, 24 + r3() * 14, -120 - r3() * 60);
        this.scene.add(sp);
        this.clouds.push(sp);
      }
      this.disposables.push(ct);
    } else {
      this.scene.background = null;
    }
    // ---- 天気(雨・雪・花びら・火の粉など) ----
    if (this.weather !== 'none') {
      this.wx = new WeatherFx(this.weather, this.len);
      this.scene.add(this.wx.obj);
      this.disposables.push(this.wx);
    }
    // 夜は城に明かりをともす
    if (this.time === 'night') {
      for (const b of [this.ally, this.enemy]) {
        const l = new THREE.PointLight(b === this.ally ? 0xffc070 : 0xc04dff, 14, 16, 1.5);
        l.position.set(0, 3.5, 3.5);
        b.group.add(l);
      }
    }
  }

  // 太陽の影の範囲をカメラに合わせて動かす
  update(dt: number, camX: number) {
    this.t += dt;
    this.sun.position.set(camX - 8, 18, 14);
    this.sun.target.position.set(camX, 0, 0);
    this.wx?.update(dt, camX);
    for (const c of this.clouds) {
      c.position.x += dt * 0.8;
      if (c.position.x > this.len / 2 + 120) c.position.x = -this.len / 2 - 120;
    }
    for (const b of [this.ally, this.enemy]) {
      if (!b) continue;
      b.shake = Math.max(0, b.shake - dt * 3);
      const s = b.shake;
      b.group.position.x = b.x + (s > 0 ? (Math.random() - 0.5) * s * 0.35 : 0);
      if (b.fallen > 0) {
        b.group.position.y = -b.fallen * 4.5;
        b.group.rotation.z = (b === this.ally ? 1 : -1) * b.fallen * 0.25;
      }
      // 当たったときに赤く光る
      for (const m of b.mats) {
        const bc = m.userData.baseColor as THREE.Color;
        m.color.copy(bc).lerp(new THREE.Color(1, 0.4, 0.35), Math.min(1, s * 0.8));
      }
    }
  }

  dispose() {
    for (const d of this.disposables) d.dispose();
    this.envRT?.dispose();
    this.scene.clear();
  }
}

// 時間帯で光と空の色を変える
function timeAdjust(e: (typeof ENVS)[EnvId], t: TimeOfDay) {
  if (t === 'day') return e;
  const c = (v: number, k: THREE.Color, m = 1) => new THREE.Color(v).multiply(k).multiplyScalar(m).getHex();
  if (t === 'evening') {
    const k = new THREE.Color(1.0, 0.72, 0.5);
    return { ...e, tint: [e.tint[0] * 1.15, e.tint[1] * 0.78, e.tint[2] * 0.62] as [number, number, number], sun: 0xffa060, sunI: e.sunI * 0.85,
      hemi: [c(e.hemi[0], k), c(e.hemi[1], k), e.hemi[2] * 0.9] as [number, number, number], fog: c(e.fog, k), groundTint: c(e.groundTint, new THREE.Color(1, 0.88, 0.78)) };
  }
  const k = new THREE.Color(0.45, 0.55, 0.95);
  return { ...e, tint: [e.tint[0] * 0.38, e.tint[1] * 0.42, e.tint[2] * 0.62] as [number, number, number], sun: 0x9ab0ff, sunI: e.sunI * 0.62,
    hemi: [c(e.hemi[0], k), c(e.hemi[1], k), e.hemi[2] * 0.95] as [number, number, number], fog: c(e.fog, k, 0.5), groundTint: c(e.groundTint, new THREE.Color(0.75, 0.8, 1)) };
}

// 天気の粒(カメラのまわりだけに降らせる)
class WeatherFx {
  readonly obj: THREE.Points | THREE.LineSegments;
  private n: number;
  private p: Float32Array;
  private v: Float32Array;
  private ph: Float32Array;
  private t = 0;
  private W = 70;
  constructor(private kind: Weather, len: number) {
    void len;
    const cfg: Record<string, { n: number; size: number; color: number[]; add: boolean }> = {
      rain: { n: 900, size: 0, color: [0xaabbd0], add: false },
      snow: { n: 700, size: 0.16, color: [0xffffff], add: false },
      petals: { n: 380, size: 0.17, color: [0xffb8d8, 0xffd0e4, 0xff98c4], add: false },
      leaves: { n: 320, size: 0.2, color: [0xff7a2a, 0xffb040, 0xd8401a, 0xffd060], add: false },
      embers: { n: 420, size: 0.12, color: [0xff7a2a, 0xffb040, 0xff4a1a], add: true },
      dust: { n: 360, size: 0.5, color: [0xe8d0a8], add: false },
      fireflies: { n: 160, size: 0.18, color: [0xd8ff7a, 0xfff07a], add: true },
      stars: { n: 260, size: 0.14, color: [0xffffff, 0xbfd8ff], add: true },
    };
    const C = cfg[kind] ?? cfg.snow;
    this.n = C.n;
    this.p = new Float32Array(this.n * 3);
    this.v = new Float32Array(this.n * 3);
    this.ph = new Float32Array(this.n);
    const col = new Float32Array(this.n * 3 * (kind === 'rain' ? 2 : 1));
    const tmp = new THREE.Color();
    for (let i = 0; i < this.n; i++) {
      this.spawn(i, 0, true);
      tmp.set(C.color[i % C.color.length]);
      const reps = kind === 'rain' ? 2 : 1;
      for (let r = 0; r < reps; r++) col.set([tmp.r, tmp.g, tmp.b], (i * reps + r) * 3);
      this.ph[i] = Math.random() * 100;
    }
    const g = new THREE.BufferGeometry();
    if (kind === 'rain') {
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.n * 6), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      this.obj = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.45, depthWrite: false }));
    } else {
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.n * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const m = new THREE.PointsMaterial({ size: C.size, map: softDot(), vertexColors: true, transparent: true, depthWrite: false,
        opacity: kind === 'dust' ? 0.35 : 0.95, blending: C.add ? THREE.AdditiveBlending : THREE.NormalBlending, sizeAttenuation: true });
      this.obj = new THREE.Points(g, m);
    }
    this.obj.frustumCulled = false;
    this.obj.renderOrder = 12;
  }
  private spawn(i: number, cx: number, init: boolean) {
    const k = this.kind, p = this.p, v = this.v, j = i * 3;
    p[j] = cx + (Math.random() - 0.5) * this.W;
    p[j + 1] = init ? Math.random() * 14 : 14 + Math.random() * 2;
    p[j + 2] = -14 + Math.random() * 24;
    v[j] = 0; v[j + 1] = 0; v[j + 2] = 0;
    if (k === 'rain') { v[j] = -1.5; v[j + 1] = -16 - Math.random() * 4; }
    else if (k === 'snow') { v[j + 1] = -0.8 - Math.random() * 0.6; }
    else if (k === 'petals' || k === 'leaves') { v[j] = 0.8 + Math.random(); v[j + 1] = -0.7 - Math.random() * 0.5; }
    else if (k === 'embers') { if (!init) p[j + 1] = -0.5; v[j + 1] = 0.8 + Math.random() * 1.4; v[j] = (Math.random() - 0.5) * 0.6; }
    else if (k === 'dust') { p[j + 1] = Math.random() * 3; v[j] = 3 + Math.random() * 3; }
    else if (k === 'fireflies') { p[j + 1] = 0.3 + Math.random() * 4; }
    else if (k === 'stars') { p[j + 1] = 2 + Math.random() * 12; p[j + 2] = -30 + Math.random() * 20; }
  }
  update(dt: number, cx: number) {
    this.t += dt;
    const k = this.kind, p = this.p, v = this.v, half = this.W / 2;
    const pos = this.obj.geometry.getAttribute('position') as THREE.BufferAttribute;
    const a = pos.array as Float32Array;
    for (let i = 0; i < this.n; i++) {
      const j = i * 3, ph = this.ph[i];
      if (k === 'petals' || k === 'leaves' || k === 'snow') {
        p[j] += (v[j] + Math.sin(this.t * 1.3 + ph) * 0.6) * dt;
        p[j + 1] += v[j + 1] * dt;
        p[j + 2] += Math.cos(this.t * 0.9 + ph) * 0.3 * dt;
      } else if (k === 'fireflies') {
        p[j] += Math.sin(this.t * 0.7 + ph) * 0.5 * dt;
        p[j + 1] += Math.cos(this.t * 0.9 + ph * 1.3) * 0.3 * dt;
      } else if (k !== 'stars') {
        p[j] += v[j] * dt; p[j + 1] += v[j + 1] * dt; p[j + 2] += v[j + 2] * dt;
      }
      if (p[j + 1] < 0 || p[j + 1] > 16 || p[j] < cx - half || p[j] > cx + half) {
        if (p[j] < cx - half) p[j] += this.W;
        else if (p[j] > cx + half) p[j] -= this.W;
        else this.spawn(i, cx, false);
      }
      if (k === 'rain') {
        a[i * 6] = p[j]; a[i * 6 + 1] = p[j + 1]; a[i * 6 + 2] = p[j + 2];
        a[i * 6 + 3] = p[j] - v[j] * 0.04; a[i * 6 + 4] = p[j + 1] - v[j + 1] * 0.04; a[i * 6 + 5] = p[j + 2];
      } else {
        a[j] = p[j]; a[j + 1] = p[j + 1]; a[j + 2] = p[j + 2];
        if (k === 'fireflies' || k === 'stars') a[j + 1] += 0; // 点滅はサイズでなく位置ゆらぎで代用
      }
    }
    pos.needsUpdate = true;
    if (k === 'fireflies' || k === 'stars' || k === 'embers') {
      (this.obj.material as THREE.PointsMaterial).opacity = 0.7 + Math.sin(this.t * 3) * 0.25;
    }
  }
  dispose() { this.obj.geometry.dispose(); (this.obj.material as THREE.Material).dispose(); }
}

// テクスチャを白黒にしたもの(同じ絵は使い回す)
const grayCache = new Map<THREE.Texture, THREE.Texture>();
function grayTex(t: THREE.Texture) {
  const hit = grayCache.get(t);
  if (hit) return hit;
  const img = t.image as CanvasImageSource & { width: number; height: number };
  if (!img || !img.width) return t;
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d')!;
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height);
  const a = d.data;
  for (let i = 0; i < a.length; i += 4) { const l = a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11; a[i] = a[i + 1] = a[i + 2] = l; }
  g.putImageData(d, 0, 0);
  const n = new THREE.CanvasTexture(c);
  n.colorSpace = t.colorSpace; n.flipY = t.flipY; n.wrapS = t.wrapS; n.wrapT = t.wrapT;
  grayCache.set(t, n);
  return n;
}

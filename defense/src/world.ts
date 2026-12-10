// ステージの景色: 空・地面・道・遠くの丘・木や岩・両方の城・光
import * as THREE from 'three';
import { ENVS, type EnvId } from './data';
import { canvasTex, loadModel, loadTex } from './assets';

// 景色に置く小物(nature.glb の中の名前)と、置く数の重み
const PROPS: Record<EnvId, { back: [string, number][]; front: [string, number][]; tint?: number; leafTint?: number }> = {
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

  constructor(env: EnvId, len: number) {
    this.env = env;
    this.len = len;
    const E = ENVS[env];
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

  async build(renderer: THREE.WebGLRenderer, seed: string) {
    const E = ENVS[this.env];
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
    if (E.path !== E.ground || this.env === 'beach' || this.env === 'snow' || this.env === 'dark') {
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
      const tint = this.env === 'meadow' ? 0xf2dfb4 : this.env === 'beach' ? 0xf0dcb8 : this.env === 'snow' ? 0xdfe6f0 : 0x6d5a64;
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
      const s = big ? 0.55 + r2() * 0.5 : 0.7 + r2() * 0.6;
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
        if ((P.tint && !isLeaf) || (P.leafTint && isLeaf)) {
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
            const k = this.env === 'dark' ? 0.55 : 0.75;
            n.color.multiply(new THREE.Color(0.75 * k, 0.55 * k, 0.95 * k));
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
    if (this.env !== 'dark') {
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
      // 魔王の荒野: 舞い上がる火の粉のかわりに、紫の霧
      this.scene.background = null;
    }
  }

  // 太陽の影の範囲をカメラに合わせて動かす
  update(dt: number, camX: number) {
    this.t += dt;
    this.sun.position.set(camX - 8, 18, 14);
    this.sun.target.position.set(camX, 0, 0);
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

// 体育館・コート・ネット・ボールなどの見た目
import * as THREE from 'three';
import { COURT, NET_H, BALL_R } from './rules';

const BASE = import.meta.env.BASE_URL;

export interface World {
  scene: THREE.Scene;
  ball: THREE.Mesh;
  ballShadow: THREE.Mesh;
  landing: THREE.Mesh;
  netMesh: THREE.Mesh;
  rings: [THREE.Mesh, THREE.Mesh];
  arrow: THREE.Mesh;
  updateCrowd(dt: number, excite: number, cheer: number): void;
}

function lineTexture(): THREE.CanvasTexture {
  // ネットの網目(自作)
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 64, 64);
  g.strokeStyle = 'rgba(20,20,26,0.95)';
  g.lineWidth = 5;
  g.strokeRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function ballTexture(): THREE.CanvasTexture {
  // 3色パネルのボール(自作)
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  const cols = ['#ffd23f', '#1f5fbf', '#ffffff'];
  for (let i = 0; i < 6; i++) {
    g.fillStyle = cols[i % 3];
    g.beginPath();
    const x0 = (i / 6) * 512;
    g.moveTo(x0, 0);
    for (let y = 0; y <= 256; y += 8) g.lineTo(x0 + Math.sin((y / 256) * Math.PI) * 40, y);
    for (let y = 256; y >= 0; y -= 8) g.lineTo(x0 + 512 / 6 + Math.sin((y / 256) * Math.PI) * 40, y);
    g.closePath();
    g.fill();
  }
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    const x0 = (i / 6) * 512;
    g.beginPath();
    for (let y = 0; y <= 256; y += 8) g.lineTo(x0 + Math.sin((y / 256) * Math.PI) * 40, y);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export async function createWorld(renderer: THREE.WebGLRenderer): Promise<World> {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x3a4258);
  scene.fog = new THREE.Fog(0x3a4258, 34, 80);
  const texLoader = new THREE.TextureLoader();
  const load = (p: string) => texLoader.loadAsync(BASE + p);

  // 環境光の映り込み(Poly Haven の体育館HDRI)
  const [gym, floorDiff, floorNor] = await Promise.all([
    load('assets/tex/gym.jpg'),
    load('assets/tex/floor_diff.jpg'),
    load('assets/tex/floor_nor.jpg'),
  ]);
  gym.mapping = THREE.EquirectangularReflectionMapping;
  gym.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(gym).texture;
  scene.environmentIntensity = 0.85;
  gym.dispose();
  pmrem.dispose();

  // ライト
  scene.add(new THREE.HemisphereLight(0xfff6e8, 0x8a7560, 1.75));
  const sun = new THREE.DirectionalLight(0xfff8ee, 2.7);
  sun.position.set(-6, 18, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera;
  sc.left = -13; sc.right = 13; sc.top = 9; sc.bottom = -9; sc.near = 1; sc.far = 40;
  sun.shadow.bias = -0.0008;
  scene.add(sun);
  // 体育館の照明(コートの上を明るく)
  for (const x of [-7, 7]) {
    const pl = new THREE.PointLight(0xfff3dd, 60, 26, 1.6);
    pl.position.set(x, 11, 0);
    scene.add(pl);
  }

  // 床(フロア材は Poly Haven laminate_floor_02)
  floorDiff.colorSpace = THREE.SRGBColorSpace;
  for (const t of [floorDiff, floorNor]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
  }
  const mkFloor = (w: number, d: number, color: number, rep: number) => {
    const map = floorDiff.clone();
    const nor = floorNor.clone();
    map.repeat.set(w / rep, d / rep);
    nor.repeat.set(w / rep, d / rep);
    map.needsUpdate = nor.needsUpdate = true;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ map, normalMap: nor, color, roughness: 0.45, metalness: 0.0 }),
    );
    m.rotation.x = -Math.PI / 2;
    m.receiveShadow = true;
    return m;
  };
  const outer = mkFloor(44, 30, 0x5f8fd0, 2.5);
  outer.position.y = -0.002;
  scene.add(outer);
  const inner = mkFloor(COURT.halfLen * 2, COURT.halfWid * 2, 0xffb070, 2.5);
  scene.add(inner);

  // ライン
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const line = (x: number, z: number, w: number, d: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.003, z);
    scene.add(m);
  };
  const L = COURT.halfLen, W = COURT.halfWid, lw = 0.05;
  line(0, W, L * 2 + lw, lw);
  line(0, -W, L * 2 + lw, lw);
  line(L, 0, lw, W * 2);
  line(-L, 0, lw, W * 2);
  line(0, 0, lw, W * 2);
  line(COURT.attack, 0, lw, W * 2);
  line(-COURT.attack, 0, lw, W * 2);

  // ネット・支柱・アンテナ
  const netH = 1.0;
  const netTex = lineTexture();
  netTex.repeat.set((W + 0.6) * 2 / 0.1, netH / 0.1);
  const netMesh = new THREE.Mesh(
    new THREE.PlaneGeometry((W + 0.6) * 2, netH),
    new THREE.MeshBasicMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, depthWrite: false }),
  );
  netMesh.rotation.y = Math.PI / 2;
  netMesh.position.set(0, NET_H - netH / 2, 0);
  scene.add(netMesh);
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.07, (W + 0.6) * 2), new THREE.MeshStandardMaterial({ color: 0xffffff }));
  band.position.set(0, NET_H - 0.035, 0);
  scene.add(band);
  const band2 = band.clone();
  band2.position.y = NET_H - netH;
  scene.add(band2);
  const postMat = new THREE.MeshStandardMaterial({ color: 0x2b3a67, metalness: 0.4, roughness: 0.4 });
  for (const s of [1, -1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, NET_H + 0.3, 12), postMat);
    post.position.set(0, (NET_H + 0.3) / 2, s * (W + 0.75));
    post.castShadow = true;
    scene.add(post);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 1.6, 12), new THREE.MeshStandardMaterial({ color: 0xe04848 }));
    pad.position.set(0, 0.8, s * (W + 0.75));
    scene.add(pad);
    // アンテナ(赤白)
    const c = document.createElement('canvas');
    c.width = 4; c.height = 64;
    const g = c.getContext('2d')!;
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#e23030'; g.fillRect(0, i * 8, 4, 8); }
    const at = new THREE.CanvasTexture(c);
    at.colorSpace = THREE.SRGBColorSpace;
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.8, 6), new THREE.MeshBasicMaterial({ map: at }));
    ant.position.set(0, NET_H - 0.1, s * W);
    scene.add(ant);
  }

  // 体育館の壁・観客席(シンプルな箱)
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd4cec2, roughness: 0.9 });
  const wallZ = new THREE.Mesh(new THREE.BoxGeometry(46, 14, 0.5), wallMat);
  wallZ.position.set(0, 7, 15);
  scene.add(wallZ);
  const wallZ2 = wallZ.clone();
  wallZ2.position.z = -15;
  scene.add(wallZ2);
  const wallX = new THREE.Mesh(new THREE.BoxGeometry(0.5, 14, 30), wallMat);
  wallX.position.set(22, 7, 0);
  scene.add(wallX);
  const wallX2 = wallX.clone();
  wallX2.position.x = -22;
  scene.add(wallX2);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(46, 30), new THREE.MeshStandardMaterial({ color: 0x9aa0ad }));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = 14;
  scene.add(ceil);
  // 天井の照明
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfffbe8 });
  for (let x = -15; x <= 15; x += 6) for (const z of [-6, 0, 6]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 0.6), lampMat);
    lamp.position.set(x, 13.8, z);
    scene.add(lamp);
  }
  // 観客席(段)と観客(色つきの小さな箱)
  const standMat = new THREE.MeshStandardMaterial({ color: 0x5a6384, roughness: 0.8 });
  const crowdCols = [0xe85d5d, 0x5d9be8, 0xf2c14e, 0x6cc070, 0xffffff, 0xb07ad8, 0x333333];
  const crowdGeo = new THREE.BoxGeometry(0.36, 0.5, 0.26);
  const crowd = new THREE.InstancedMesh(crowdGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), 600);
  let ci = 0;
  const mtx = new THREE.Matrix4();
  for (const side of [1, -1]) {
    for (let row = 0; row < 5; row++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(34, 0.5, 1.0), standMat);
      const z = side * (9.5 + row * 1.0);
      step.position.set(0, 0.25 + row * 0.5, z);
      scene.add(step);
      for (let x = -16; x <= 16 && ci < 600; x += 0.6) {
        if (Math.random() < 0.35) continue;
        mtx.makeTranslation(x + (Math.random() - 0.5) * 0.2, 0.5 + row * 0.5 + 0.28, z);
        crowd.setMatrixAt(ci, mtx);
        crowd.setColorAt(ci, new THREE.Color(crowdCols[(Math.random() * crowdCols.length) | 0]));
        ci++;
      }
    }
  }
  crowd.count = ci;
  scene.add(crowd);
  // 観客の頭
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshStandardMaterial({ color: 0xe8c0a0, roughness: 0.8 }), ci);
  const hp = new THREE.Vector3();
  for (let i = 0; i < ci; i++) {
    crowd.getMatrixAt(i, mtx);
    hp.setFromMatrixPosition(mtx);
    heads.setMatrixAt(i, new THREE.Matrix4().makeTranslation(hp.x, hp.y + 0.4, hp.z));
  }
  scene.add(heads);
  // 観客の動き: ふだんは小さく揺れ、盛り上がると跳ねる
  const base: { x: number; y: number; z: number; ph: number; k: number }[] = [];
  for (let i = 0; i < ci; i++) {
    crowd.getMatrixAt(i, mtx);
    hp.setFromMatrixPosition(mtx);
    base.push({ x: hp.x, y: hp.y, z: hp.z, ph: Math.random() * Math.PI * 2, k: 0.6 + Math.random() * 0.8 });
  }
  let ct = 0;
  const updateCrowd = (dt: number, excite: number, cheer: number) => {
    ct += dt;
    for (let i = 0; i < ci; i++) {
      const b = base[i];
      const sway = Math.sin(ct * 1.3 * b.k + b.ph) * 0.02 * (1 + excite * 2);
      const hop = cheer * b.k * Math.max(0, Math.sin(ct * 8 * b.k + b.ph)) * 0.32;
      const lean = Math.sin(ct * 2.2 + b.ph) * 0.04 * excite;
      mtx.makeTranslation(b.x + lean, b.y + sway + hop, b.z);
      crowd.setMatrixAt(i, mtx);
      mtx.makeTranslation(b.x + lean * 1.4, b.y + 0.4 + sway + hop, b.z);
      heads.setMatrixAt(i, mtx);
    }
    crowd.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
  };
  // 横断幕
  const banner = (z: number, text: string, color: string) => {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 96;
    const g = c.getContext('2d')!;
    g.fillStyle = color;
    g.fillRect(0, 0, 1024, 96);
    g.fillStyle = '#fff';
    g.font = 'bold 60px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 512, 50);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(16, 1.5), new THREE.MeshBasicMaterial({ map: t }));
    m.position.set(0, 5.2, z);
    if (z > 0) m.rotation.y = Math.PI;
    scene.add(m);
  };
  banner(14.7, 'SPIKE STARS  ★  VOLLEYBALL CUP', '#1f5fbf');
  banner(-14.7, 'ONE MORE POINT!  ★  NICE RECEIVE!', '#d9453b');
  const endBanner = new THREE.Mesh(new THREE.PlaneGeometry(14, 3), new THREE.MeshStandardMaterial({ color: 0x1f5fbf }));
  endBanner.position.set(21.7, 6, 0);
  endBanner.rotation.y = -Math.PI / 2;
  scene.add(endBanner);

  // ボール
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(BALL_R, 28, 20),
    new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.45 }),
  );
  ball.castShadow = true;
  scene.add(ball);
  const ballShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.16, 20),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }),
  );
  ballShadow.rotation.x = -Math.PI / 2;
  ballShadow.position.y = 0.006;
  scene.add(ballShadow);
  const landing = new THREE.Mesh(
    new THREE.RingGeometry(0.28, 0.4, 32),
    new THREE.MeshBasicMaterial({ color: 0xffef5a, transparent: true, opacity: 0.85, depthWrite: false }),
  );
  landing.rotation.x = -Math.PI / 2;
  landing.position.y = 0.008;
  scene.add(landing);

  // チームの足元リングと、操作キャラの矢印
  const ringGeo = new THREE.RingGeometry(0.38, 0.48, 32);
  const rings: [THREE.Mesh, THREE.Mesh] = [
    new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x3aa0ff, transparent: true, opacity: 0.8, depthWrite: false })),
    new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xff5a5a, transparent: true, opacity: 0.8, depthWrite: false })),
  ];
  const arrow = new THREE.Mesh(
    new THREE.ConeGeometry(0.16, 0.3, 4),
    new THREE.MeshBasicMaterial({ color: 0x3aa0ff }),
  );
  arrow.rotation.x = Math.PI;
  scene.add(arrow);

  return { scene, ball, ballShadow, landing, netMesh, rings, arrow, updateCrowd };
}

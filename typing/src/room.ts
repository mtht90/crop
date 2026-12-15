// 部屋。机・いす・キーボード・マグ・猫・植物・窓の外の景色など。時間帯と天気で明かりが変わる。
import * as THREE from 'three';
import { makeGlass, makeSky } from './sky';
import { Place, RealWeather, moonPhase, savedPlace, sunPosition } from './realsky';

export type TimeMode = 'auto' | 'morning' | 'day' | 'evening' | 'night';
export type WeatherMode = 'auto' | 'clear' | 'cloudy' | 'rain' | 'snow';

/** キャラの体の寸法から決めた、机まわりの置き場所 */
export type Fit = {
  seatY: number;
  deskTop: number;
  kb: THREE.Vector3; // キーボードの上面の中心
  scale: number;
};

// キーボードの並び(左上から)。右へ進むと -X(キャラから見て右)
export const KEY_ROWS = ['1234567890-', 'qwertyuiop', "asdfghjkl;", 'zxcvbnm,./'];
const ROW_SHIFT = [0, 0.25, 0.5, 0.8];
export const KEY_PITCH = 0.019;

const WALL_Z = -1.4;
const WIN = { x: -0.35, y: 1.5, w: 1.7, h: 1.25 };

const std = (color: number, rough = 0.85, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra });

function box(w: number, h: number, d: number, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
function cyl(rt: number, rb: number, h: number, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0, seg = 24) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
function sphere(r: number, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

function woodTex(base: string, line: string, planks = 8) {
  return canvasTex(512, 512, (g) => {
    g.fillStyle = base;
    g.fillRect(0, 0, 512, 512);
    const ph = 512 / planks;
    for (let i = 0; i < planks; i++) {
      g.fillStyle = `rgba(0,0,0,${0.03 + Math.random() * 0.05})`;
      g.fillRect(0, i * ph, 512, ph);
      g.strokeStyle = line;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, i * ph);
      g.lineTo(512, i * ph);
      g.stroke();
      const off = Math.random() * 512;
      g.beginPath();
      g.moveTo(off, i * ph);
      g.lineTo(off, (i + 1) * ph);
      g.stroke();
      for (let k = 0; k < 6; k++) {
        g.strokeStyle = `rgba(80,40,10,${0.05 + Math.random() * 0.06})`;
        g.lineWidth = 1;
        g.beginPath();
        const y = i * ph + Math.random() * ph;
        g.moveTo(0, y);
        for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin(x * 0.02 + k) * 2);
        g.stroke();
      }
    }
  });
}

type Particle = { m: THREE.Sprite; v: THREE.Vector3; life: number; max: number; kind: 'steam' | 'dust' | 'spark' | 'note' };

export class Room {
  readonly group = new THREE.Group();
  readonly desk = new THREE.Group();
  readonly mug = new THREE.Group();
  mugHome = new THREE.Vector3();
  readonly catPos = new THREE.Vector3();
  readonly monitorPos = new THREE.Vector3();
  readonly windowPos = new THREE.Vector3(WIN.x, WIN.y, WALL_Z);
  readonly lampPos = new THREE.Vector3();
  fit: Fit = { seatY: 0.45, deskTop: 0.72, kb: new THREE.Vector3(0, 0.74, 0.42), scale: 1 };

  timeMode: TimeMode = 'auto';
  weatherMode: WeatherMode = 'auto';
  /** 0..24 の時刻(見た目に使う、なめらかに動く) */
  private hour = 12;
  private weather = { cloud: 0.3, rain: 0, snow: 0, fog: 0, thunder: 0, wind: 2 };
  /** 現実の場所と、そこの天気(取れたら) */
  place: Place = savedPlace();
  real: RealWeather | null = null;
  private flash = 0;
  private nextBolt = 5;
  /** いまの太陽(表示用) */
  sunElev = 0;

  private sky = makeSky(13, 7.5);
  private glass = makeGlass(WIN.w, WIN.h);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x8a7060, 1);
  private sun = new THREE.DirectionalLight(0xffffff, 1);
  private lamp = new THREE.PointLight(0xffb36b, 0, 3, 1.6);
  private screenLight = new THREE.PointLight(0x9fd0ff, 0.6, 1.6, 2);
  private beam: THREE.Mesh;
  private keys = new Map<string, { m: THREE.Mesh; y: number; glow: number }>();
  private keyMat: THREE.MeshStandardMaterial;
  private plants: { o: THREE.Object3D; phase: number; amp: number }[] = [];
  private curtains: THREE.Mesh[] = [];
  private curtainBase: Float32Array[] = [];
  private fairy: { m: THREE.Mesh; phase: number; col: THREE.Color }[] = [];
  private clockH = new THREE.Object3D();
  private clockM = new THREE.Object3D();
  private clockS = new THREE.Object3D();
  private cat = { body: new THREE.Group(), head: new THREE.Group(), tail: [] as THREE.Object3D[], ears: [] as THREE.Object3D[], awake: 0, lookAt: new THREE.Vector3(), purr: 0 };
  private particles: Particle[] = [];
  private tex: Record<string, THREE.Texture> = {};
  private steamT = 0;
  private dustT = 0;
  private screenGlow = 0;
  private lampShade!: THREE.Mesh;
  private lampBulb!: THREE.Mesh;
  private screen!: THREE.Mesh;
  private screenCanvas = document.createElement('canvas');
  private screenTex: THREE.CanvasTexture;
  private screenLines: string[] = [];
  private screenTyping = '';
  private screenDirty = true;
  private chair = new THREE.Group();
  private kbGroup = new THREE.Group();
  private mugSteam = true;
  private energy = 0;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.tex.spark = this.makeSoftTex(true);
    this.tex.soft = this.makeSoftTex(false);
    this.tex.note = canvasTex(64, 64, (g) => {
      g.fillStyle = '#fff';
      g.font = 'bold 48px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('♪', 32, 34);
    });

    // 明かり
    this.group.add(this.hemi);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -2.5;
    this.sun.shadow.camera.right = 2.5;
    this.sun.shadow.camera.top = 2.5;
    this.sun.shadow.camera.bottom = -2.5;
    this.sun.shadow.camera.far = 12;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.radius = 4;
    this.sun.position.set(WIN.x - 1.2, 3.4, WALL_Z - 3);
    this.sun.target.position.set(0.1, 0.5, 0.6);
    this.group.add(this.sun, this.sun.target);
    this.group.add(this.lamp, this.screenLight);

    this.buildShell();
    this.buildWindow();
    this.buildFurniture();
    this.buildCat();

    // 窓からの光の筋
    const beamMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(1, 0.9, 0.7) }, uAlpha: { value: 0.0 }, uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `varying vec2 vUv; uniform vec3 uColor; uniform float uAlpha; uniform float uTime;
        void main(){ float a = smoothstep(0.0,0.25,vUv.x)*smoothstep(1.0,0.75,vUv.x)*smoothstep(0.0,0.6,vUv.y)*(0.75+0.25*sin(vUv.x*20.0+uTime*0.3));
        gl_FragColor = vec4(uColor, a*uAlpha); }`,
    });
    this.beam = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 3.2), beamMat);
    this.beam.position.set(WIN.x + 0.15, 1.0, WALL_Z + 1.2);
    this.beam.rotation.set(-1.0, 0.15, 0);
    this.group.add(this.beam);

    this.screenCanvas.width = 512;
    this.screenCanvas.height = 300;
    this.screenTex = new THREE.CanvasTexture(this.screenCanvas);
    this.screenTex.colorSpace = THREE.SRGBColorSpace;
    (this.screen.material as THREE.MeshBasicMaterial).map = this.screenTex;
    this.keyMat = (this.keys.values().next().value as { m: THREE.Mesh }).m.material as THREE.MeshStandardMaterial;
  }

  private makeSoftTex(star: boolean) {
    return canvasTex(64, 64, (g) => {
      const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(star ? 0.2 : 0.4, 'rgba(255,255,255,0.6)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      if (star) {
        g.beginPath();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 ? 11 : 32;
          const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
          g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
        }
        g.closePath();
        g.fill();
      } else g.fillRect(0, 0, 64, 64);
    });
  }

  // ---------- 部屋の箱 ----------
  private buildShell() {
    const floorTex = woodTex('#c9935f', 'rgba(90,50,20,0.35)', 10);
    floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(3, 3);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), std(0xffffff, 0.75, { map: floorTex }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, 1);
    floor.receiveShadow = true;
    this.group.add(floor);

    const wallTex = canvasTex(256, 256, (g) => {
      g.fillStyle = '#f4e3d3';
      g.fillRect(0, 0, 256, 256);
      g.fillStyle = 'rgba(255,255,255,0.35)';
      for (let x = 0; x < 256; x += 32) g.fillRect(x, 0, 12, 256);
    }, [10, 4]);
    const wallMat = std(0xffffff, 0.95, { map: wallTex });
    // 奥の壁(窓の穴をあける)
    const W = 7;
    const H = 3.2;
    const left = -W / 2;
    const right = W / 2;
    const wx0 = WIN.x - WIN.w / 2;
    const wx1 = WIN.x + WIN.w / 2;
    const wy0 = WIN.y - WIN.h / 2;
    const wy1 = WIN.y + WIN.h / 2;
    const wall = (x0: number, x1: number, y0: number, y1: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0), wallMat);
      m.position.set((x0 + x1) / 2, (y0 + y1) / 2, WALL_Z);
      m.receiveShadow = true;
      this.group.add(m);
    };
    wall(left, wx0, 0, H);
    wall(wx1, right, 0, H);
    wall(wx0, wx1, 0, wy0);
    wall(wx0, wx1, wy1, H);
    // 左の壁
    const lw = new THREE.Mesh(new THREE.PlaneGeometry(6, H), wallMat);
    lw.rotation.y = Math.PI / 2;
    lw.position.set(-2.4, H / 2, 1.6);
    lw.receiveShadow = true;
    this.group.add(lw);
    // 巾木
    const base = std(0xffffff, 0.7);
    box(W, 0.08, 0.02, base, this.group, 0, 0.04, WALL_Z + 0.01);
    const lb = box(6, 0.08, 0.02, base, this.group, -2.39, 0.04, 1.6);
    lb.rotation.y = Math.PI / 2;

    // ラグ
    const rugTex = canvasTex(512, 512, (g) => {
      g.fillStyle = '#f7c6d6';
      g.beginPath();
      g.arc(256, 256, 250, 0, Math.PI * 2);
      g.fill();
      for (let i = 0; i < 6; i++) {
        g.strokeStyle = i % 2 ? '#fff3f7' : '#eaa3bd';
        g.lineWidth = 10;
        g.beginPath();
        g.arc(256, 256, 220 - i * 34, 0, Math.PI * 2);
        g.stroke();
      }
    });
    const rug = new THREE.Mesh(new THREE.CircleGeometry(1.05, 64), std(0xffffff, 1, { map: rugTex, transparent: true }));
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(0, 0.003, 0.15);
    rug.receiveShadow = true;
    this.group.add(rug);
  }

  // ---------- 窓 ----------
  private buildWindow() {
    this.sky.mesh.position.set(WIN.x + 0.2, WIN.y + 1.2, WALL_Z - 4.5);
    this.group.add(this.sky.mesh);
    this.glass.mesh.position.set(WIN.x, WIN.y, WALL_Z - 0.03);
    this.group.add(this.glass.mesh);

    const frame = std(0xffffff, 0.6);
    const t = 0.06;
    box(WIN.w + t * 2, t, 0.1, frame, this.group, WIN.x, WIN.y + WIN.h / 2 + t / 2, WALL_Z - 0.02);
    box(WIN.w + t * 2, t, 0.1, frame, this.group, WIN.x, WIN.y - WIN.h / 2 - t / 2, WALL_Z - 0.02);
    box(t, WIN.h, 0.1, frame, this.group, WIN.x - WIN.w / 2 - t / 2, WIN.y, WALL_Z - 0.02);
    box(t, WIN.h, 0.1, frame, this.group, WIN.x + WIN.w / 2 + t / 2, WIN.y, WALL_Z - 0.02);
    box(0.035, WIN.h, 0.05, frame, this.group, WIN.x, WIN.y, WALL_Z - 0.03);
    box(WIN.w, 0.03, 0.05, frame, this.group, WIN.x, WIN.y + 0.12, WALL_Z - 0.03);
    // 窓台
    box(WIN.w + 0.3, 0.04, 0.26, std(0xffffff, 0.6), this.group, WIN.x, WIN.y - WIN.h / 2 - 0.08, WALL_Z + 0.1);
    // 窓台の小物: サボテンと小びん
    const pot = std(0xe58b6a, 0.8);
    cyl(0.045, 0.035, 0.07, pot, this.group, WIN.x + 0.55, WIN.y - WIN.h / 2 - 0.025, WALL_Z + 0.1);
    const cact = cyl(0.025, 0.03, 0.1, std(0x6aa86a), this.group, WIN.x + 0.55, WIN.y - WIN.h / 2 + 0.06, WALL_Z + 0.1);
    this.plants.push({ o: cact, phase: 1, amp: 0.01 });
    const bottle = cyl(0.025, 0.03, 0.12, std(0x9fd8e8, 0.15, { transparent: true, opacity: 0.6 }), this.group, WIN.x - 0.6, WIN.y - WIN.h / 2, WALL_Z + 0.1);
    bottle.castShadow = false;

    // カーテン(ゆれる)
    const curtainTex = canvasTex(128, 256, (g) => {
      g.fillStyle = '#fff6ee';
      g.fillRect(0, 0, 128, 256);
      g.fillStyle = 'rgba(255,170,190,0.35)';
      for (let y = 10; y < 256; y += 28) for (let x = (y / 28) % 2 ? 8 : 24; x < 128; x += 32) {
        g.beginPath();
        g.arc(x, y, 4, 0, Math.PI * 2);
        g.fill();
      }
    });
    for (const s of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(0.45, WIN.h + 0.45, 12, 16);
      const m = new THREE.Mesh(geo, std(0xffffff, 1, { map: curtainTex, side: THREE.DoubleSide, transparent: true, opacity: 0.95 }));
      m.position.set(WIN.x + s * (WIN.w / 2 + 0.12), WIN.y - 0.12, WALL_Z + 0.08);
      m.castShadow = true;
      this.group.add(m);
      this.curtains.push(m);
      this.curtainBase.push((geo.attributes.position.array as Float32Array).slice());
    }
    // カーテンレール
    cyl(0.012, 0.012, WIN.w + 0.8, std(0xb08560, 0.5), this.group, WIN.x, WIN.y + WIN.h / 2 + 0.16, WALL_Z + 0.08).rotation.z = Math.PI / 2;

    // ガーランドライト(窓の上に垂れ下がる)
    const n = 18;
    const cols = [0xffd27a, 0xff9ec4, 0x9fe0ff, 0xc6ffb0, 0xffb38a];
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 60; i++) {
      const u = i / 60;
      const x = WIN.x - WIN.w / 2 - 0.25 + u * (WIN.w + 0.5);
      const sag = Math.sin(u * Math.PI * 3) ** 2 * 0.09;
      pts.push(new THREE.Vector3(x, WIN.y + WIN.h / 2 + 0.1 - sag, WALL_Z + 0.14));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 0.003, 4), new THREE.MeshBasicMaterial({ color: 0x5a4a3a }));
    this.group.add(wire);
    for (let i = 0; i < n; i++) {
      const p = curve.getPoint((i + 0.5) / n);
      const col = new THREE.Color(cols[i % cols.length]);
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.016, 12, 8), new THREE.MeshBasicMaterial({ color: col.clone() }));
      m.position.copy(p).add(new THREE.Vector3(0, -0.018, 0));
      m.scale.y = 1.3;
      this.group.add(m);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.soft, color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 }));
      glow.scale.setScalar(0.09);
      m.add(glow);
      this.fairy.push({ m, phase: Math.random() * 10, col });
    }
  }

  // ---------- 家具 ----------
  private buildFurniture() {
    // 机(位置と高さは fitTo で決める)
    const deskWood = woodTex('#e8c39a', 'rgba(120,70,30,0.25)', 5);
    const top = box(1.35, 0.035, 0.66, std(0xffffff, 0.6, { map: deskWood }), this.desk, 0, -0.0175, 0);
    top.name = 'top';
    const legMat = std(0xf4efe9, 0.5);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = box(0.04, 1, 0.04, legMat, this.desk, sx * 0.62, -0.5, sz * 0.28);
      leg.name = 'leg';
    }
    // 引き出し
    const drawer = box(0.4, 0.14, 0.6, std(0xf8f3ee, 0.6), this.desk, -0.45, -0.105, 0);
    drawer.name = 'drawer';
    box(0.12, 0.015, 0.01, std(0xc9a27c, 0.4), drawer, 0, 0, 0.305);
    this.group.add(this.desk);

    // キーボード
    this.desk.add(this.kbGroup);
    box(0.25, 0.014, 0.1, std(0xfaf7f2, 0.5), this.kbGroup, 0.0, 0.007, 0.0);
    const keyMat = std(0xffffff, 0.45, { emissive: new THREE.Color(0xff6fae), emissiveIntensity: 0 });
    const keyGeo = new THREE.BoxGeometry(KEY_PITCH * 0.84, 0.009, KEY_PITCH * 0.84);
    KEY_ROWS.forEach((row, r) => {
      [...row].forEach((ch, c) => {
        const m = new THREE.Mesh(keyGeo, keyMat.clone());
        const [x, z] = keyXZ(r, c);
        m.position.set(x, 0.018, z);
        m.castShadow = true;
        this.kbGroup.add(m);
        this.keys.set(ch, { m, y: 0.018, glow: 0 });
      });
    });
    const space = new THREE.Mesh(new THREE.BoxGeometry(KEY_PITCH * 5.6, 0.009, KEY_PITCH * 0.84), keyMat.clone());
    const [sx, sz] = keyXZ(4, 4.2);
    space.position.set(sx, 0.018, sz);
    this.kbGroup.add(space);
    this.keys.set(' ', { m: space, y: 0.018, glow: 0 });
    // マウス
    const mouse = sphere(0.025, std(0xffffff, 0.4), this.desk, 0, 0.012, 0);
    mouse.scale.set(0.8, 0.45, 1.25);
    mouse.name = 'mouse';
    const pad = box(0.2, 0.003, 0.17, std(0xb8d8f0, 0.9), this.desk, 0, 0.0015, 0);
    pad.name = 'pad';

    // モニター
    const mon = new THREE.Group();
    mon.name = 'monitor';
    this.desk.add(mon);
    box(0.16, 0.012, 0.12, std(0xf2f2f2, 0.4), mon, 0, 0.006, 0);
    box(0.03, 0.2, 0.02, std(0xf2f2f2, 0.4), mon, 0, 0.1, 0.03);
    const body = box(0.58, 0.35, 0.025, std(0xf7f7f7, 0.35), mon, 0, 0.32, 0);
    body.name = 'body';
    this.screen = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.32), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.screen.position.set(0, 0.32, -0.0135);
    this.screen.rotation.y = Math.PI;
    mon.add(this.screen);
    // 背面のロゴの光
    const logo = new THREE.Mesh(new THREE.CircleGeometry(0.022, 24), new THREE.MeshBasicMaterial({ color: 0xffc2dc }));
    logo.position.set(0, 0.34, 0.0135);
    mon.add(logo);

    // スタンドライト
    const lamp = new THREE.Group();
    lamp.name = 'lamp';
    this.desk.add(lamp);
    const lampMat = std(0xffd6e4, 0.5);
    cyl(0.07, 0.08, 0.02, lampMat, lamp, 0, 0.01, 0);
    const arm1 = cyl(0.008, 0.008, 0.32, lampMat, lamp, 0, 0.17, 0);
    arm1.rotation.x = -0.25;
    const headG = new THREE.Group();
    headG.position.set(0, 0.32, 0.08);
    lamp.add(headG);
    this.lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.09, 24, 1, true), std(0xffd6e4, 0.5, { side: THREE.DoubleSide }));
    this.lampShade.rotation.x = 0.6;
    headG.add(this.lampShade);
    this.lampBulb = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff1d0 }));
    this.lampBulb.position.set(0, -0.03, 0.02);
    headG.add(this.lampBulb);

    // マグカップ
    const mugMat = std(0xfff4f8, 0.35);
    const cup = cyl(0.036, 0.032, 0.085, mugMat, this.mug, 0, 0.0425, 0);
    cup.name = 'cup';
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 8, 16, Math.PI), mugMat);
    handle.position.set(0.036, 0.045, 0);
    handle.rotation.z = -Math.PI / 2;
    this.mug.add(handle);
    const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.032, 20), std(0x6b3f22, 0.3));
    coffee.rotation.x = -Math.PI / 2;
    coffee.position.y = 0.075;
    this.mug.add(coffee);
    const heart = new THREE.Mesh(new THREE.CircleGeometry(0.012, 16), new THREE.MeshBasicMaterial({ color: 0xff8fb8 }));
    heart.position.set(0, 0.045, 0.0365);
    this.mug.add(heart);
    this.group.add(this.mug);

    // 机の上の小物: 本、多肉植物、メモ
    const books = new THREE.Group();
    books.name = 'books';
    this.desk.add(books);
    const bc = [0x8ec5e8, 0xf3a6c0, 0xf6d38b, 0xb7a3e0];
    bc.forEach((c, i) => {
      const b = box(0.2 - i * 0.012, 0.03, 0.15, std(c, 0.8), books, 0, 0.015 + i * 0.03, 0);
      b.rotation.y = (i % 2 ? 0.12 : -0.08) * (i + 1) * 0.5;
    });
    const succ = new THREE.Group();
    succ.name = 'succulent';
    this.desk.add(succ);
    cyl(0.04, 0.03, 0.06, std(0xffffff, 0.5), succ, 0, 0.03, 0);
    for (let i = 0; i < 7; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), std(0x8fc79a, 0.7));
      const a = (i / 7) * Math.PI * 2;
      leaf.position.set(Math.cos(a) * 0.02, 0.07, Math.sin(a) * 0.02);
      leaf.scale.set(0.6, 1.4, 0.6);
      leaf.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6);
      succ.add(leaf);
    }
    this.plants.push({ o: succ, phase: 2, amp: 0.02 });
    const note = box(0.07, 0.002, 0.07, std(0xfff3a0, 0.9), this.desk, 0, 0.001, 0);
    note.name = 'note';

    // いす
    const seatMat = std(0xffc9d8, 0.9);
    const frameMat = std(0xffffff, 0.5);
    const seat = box(0.44, 0.06, 0.42, seatMat, this.chair, 0, -0.03, 0);
    seat.name = 'seat';
    const back = box(0.42, 0.44, 0.05, seatMat, this.chair, 0, 0.26, -0.21);
    back.rotation.x = -0.12;
    const post = cyl(0.025, 0.025, 1, frameMat, this.chair, 0, -0.5, 0);
    post.name = 'post';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const leg = box(0.3, 0.025, 0.035, frameMat, this.chair, Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15);
      leg.rotation.y = -a;
      leg.name = 'foot';
      sphere(0.022, std(0x555555, 0.5), this.chair, Math.cos(a) * 0.29, 0, Math.sin(a) * 0.29).name = 'wheel';
    }
    this.group.add(this.chair);

    // 本棚(窓の右)
    const shelf = new THREE.Group();
    shelf.position.set(1.25, 0, WALL_Z + 0.18);
    this.group.add(shelf);
    const shelfMat = std(0xf3e6d8, 0.7);
    box(0.9, 0.03, 0.32, shelfMat, shelf, 0, 1.12, 0);
    box(0.9, 0.03, 0.32, shelfMat, shelf, 0, 0.72, 0);
    box(0.9, 0.03, 0.32, shelfMat, shelf, 0, 0.32, 0);
    box(0.9, 0.03, 0.32, shelfMat, shelf, 0, 0.015, 0);
    box(0.03, 1.14, 0.32, shelfMat, shelf, -0.45, 0.57, 0);
    box(0.03, 1.14, 0.32, shelfMat, shelf, 0.45, 0.57, 0);
    const bookCols = [0xe88f8f, 0x8fb8e8, 0xf0d080, 0xa0d0a0, 0xc0a0e0, 0xf5b5c8, 0x90c8c8, 0xe8b080];
    for (const y of [0.03, 0.335, 0.735]) {
      let x = -0.41;
      while (x < 0.38) {
        const w = 0.025 + Math.random() * 0.03;
        const h = 0.2 + Math.random() * 0.12;
        const b = box(w, h, 0.2, std(bookCols[Math.floor(Math.random() * bookCols.length)], 0.85), shelf, x + w / 2, y + h / 2, 0);
        if (Math.random() < 0.12) b.rotation.z = 0.2;
        x += w + 0.004;
        if (Math.random() < 0.15) x += 0.08;
      }
    }
    // 本棚の上: ぬいぐるみ(くま)と植物
    const bear = new THREE.Group();
    bear.position.set(-0.2, 1.135, 0.02);
    shelf.add(bear);
    const fur = std(0xd9a877, 1);
    sphere(0.07, fur, bear, 0, 0.07, 0).scale.set(1, 1.05, 0.9);
    sphere(0.06, fur, bear, 0, 0.17, 0.01);
    sphere(0.022, fur, bear, -0.045, 0.22, 0);
    sphere(0.022, fur, bear, 0.045, 0.22, 0);
    sphere(0.02, std(0xf2d6b8, 1), bear, 0, 0.16, 0.06);
    sphere(0.007, new THREE.MeshBasicMaterial({ color: 0x222222 }), bear, -0.02, 0.185, 0.055);
    sphere(0.007, new THREE.MeshBasicMaterial({ color: 0x222222 }), bear, 0.02, 0.185, 0.055);
    this.plants.push({ o: bear, phase: 0, amp: 0.004 });
    this.addPottedPlant(shelf, 0.22, 1.135, 0, 0.6);

    // 壁時計
    const clock = new THREE.Group();
    clock.position.set(1.25, 2.05, WALL_Z + 0.03);
    this.group.add(clock);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.16, 48), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }));
    clock.add(face);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.015, 10, 48), std(0xffb3cc, 0.5));
    clock.add(ring);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const tick = new THREE.Mesh(new THREE.CircleGeometry(i % 3 ? 0.006 : 0.011, 10), new THREE.MeshBasicMaterial({ color: 0x5a4a6a }));
      tick.position.set(Math.sin(a) * 0.13, Math.cos(a) * 0.13, 0.002);
      clock.add(tick);
    }
    const hand = (len: number, w: number, color: number, o: THREE.Object3D) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, len), new THREE.MeshBasicMaterial({ color }));
      m.position.y = len / 2 - 0.01;
      o.add(m);
      o.position.z = 0.004;
      clock.add(o);
    };
    hand(0.08, 0.014, 0x4a3a5a, this.clockH);
    hand(0.12, 0.009, 0x4a3a5a, this.clockM);
    hand(0.13, 0.004, 0xff6fae, this.clockS);
    this.clockS.position.z = 0.006;

    // 壁の額(星空と海の絵)
    this.addFrame(0.95, 1.55, 0.36, 0.28, (g, w, h) => {
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, '#2b3a7a');
      grd.addColorStop(1, '#f6a7c1');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff6d8';
      g.beginPath();
      g.arc(w * 0.7, h * 0.35, h * 0.12, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#3a4a8a';
      g.fillRect(0, h * 0.7, w, h * 0.3);
      for (let i = 0; i < 40; i++) {
        g.fillStyle = 'rgba(255,255,255,0.8)';
        g.fillRect(Math.random() * w, Math.random() * h * 0.6, 2, 2);
      }
    });
    this.addFrame(1.55, 1.5, 0.22, 0.3, (g, w, h) => {
      g.fillStyle = '#fff3e6';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ff9ab8';
      g.font = `bold ${Math.floor(w * 0.22)}px sans-serif`;
      g.textAlign = 'center';
      g.fillText('KEEP', w / 2, h * 0.38);
      g.fillText('TYPING', w / 2, h * 0.6);
      g.fillStyle = '#8fc0e8';
      g.fillText('♡', w / 2, h * 0.85);
    });
    // 左の壁: 大きな観葉植物とコルクボード
    this.addPottedPlant(this.group, -1.9, 0, -0.9, 1.6);
    const cork = new THREE.Group();
    cork.position.set(-2.38, 1.55, 0.4);
    cork.rotation.y = Math.PI / 2;
    this.group.add(cork);
    box(0.8, 0.55, 0.02, std(0xc8956a, 1), cork, 0, 0, 0);
    const notes = [0xfff3a0, 0xffc8dc, 0xc8e8ff, 0xd8ffc8, 0xffffff];
    for (let i = 0; i < 9; i++) {
      const n = box(0.12, 0.12, 0.003, std(notes[i % notes.length], 0.9), cork, -0.3 + (i % 4) * 0.19 + Math.random() * 0.04, 0.15 - Math.floor(i / 4) * 0.18 + Math.random() * 0.03, 0.012);
      n.rotation.z = (Math.random() - 0.5) * 0.3;
      sphere(0.008, std(0xff5a7a, 0.4), n, 0, 0.045, 0.005);
    }
    // 床: クッションとかご
    const cushion = sphere(0.22, std(0xc6e2ff, 1), this.group, 1.35, 0.08, 0.5);
    cushion.scale.set(1, 0.38, 1);
    const basket = cyl(0.16, 0.13, 0.22, std(0xd8b48a, 1), this.group, -1.5, 0.11, 0.2);
    basket.castShadow = true;
    for (let i = 0; i < 4; i++) sphere(0.06, std([0xffc0d0, 0xfff0a0, 0xc0e0ff, 0xd0ffd0][i], 1), this.group, -1.5 + Math.cos(i * 1.6) * 0.06, 0.23, 0.2 + Math.sin(i * 1.6) * 0.06);
  }

  private addFrame(x: number, y: number, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
    const f = new THREE.Group();
    f.position.set(x, y, WALL_Z + 0.02);
    this.group.add(f);
    box(w + 0.04, h + 0.04, 0.02, std(0xffffff, 0.5), f, 0, 0, 0);
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: canvasTex(256, Math.round((256 * h) / w), (g) => draw(g, 256, Math.round((256 * h) / w))), roughness: 0.8 }));
    pic.position.z = 0.011;
    f.add(pic);
  }

  private addPottedPlant(parent: THREE.Object3D, x: number, y: number, z: number, size: number) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    cyl(0.12 * size * 0.6, 0.09 * size * 0.6, 0.2 * size * 0.6, std(0xf6efe6, 0.7), g, 0, 0.06 * size, 0);
    const leafMat = std(0x5fa86a, 0.75, { side: THREE.DoubleSide });
    const leafMat2 = std(0x7cc08a, 0.75, { side: THREE.DoubleSide });
    const leafGeo = new THREE.SphereGeometry(0.06 * size, 10, 6);
    leafGeo.scale(0.45, 0.08, 1);
    leafGeo.translate(0, 0, 0.06 * size);
    const n = Math.round(10 + size * 4);
    for (let i = 0; i < n; i++) {
      const stem = new THREE.Group();
      stem.position.y = 0.12 * size;
      stem.rotation.y = (i / n) * Math.PI * 2 * 2.3;
      g.add(stem);
      const tilt = new THREE.Group();
      tilt.rotation.x = -0.3 - Math.random() * 0.8;
      tilt.position.y = Math.random() * 0.25 * size;
      stem.add(tilt);
      const leaf = new THREE.Mesh(leafGeo, i % 2 ? leafMat : leafMat2);
      leaf.castShadow = true;
      tilt.add(leaf);
      this.plants.push({ o: tilt, phase: Math.random() * 6, amp: 0.05 + Math.random() * 0.05 });
    }
  }

  // ---------- 猫 ----------
  private buildCat() {
    const c = this.cat;
    const fur = std(0xf0f0f0, 1);
    const fur2 = std(0xf2a65a, 1);
    const g = new THREE.Group();
    g.name = 'cat';
    this.desk.add(g);
    g.add(c.body);
    const body = sphere(0.075, fur, c.body, 0, 0.055, 0);
    body.scale.set(1.25, 0.72, 0.95);
    const patch = sphere(0.05, fur2, c.body, -0.04, 0.085, 0.01);
    patch.scale.set(1.2, 0.5, 1);
    c.head.position.set(0.085, 0.08, 0.02);
    g.add(c.head);
    sphere(0.048, fur, c.head, 0, 0, 0);
    const cap = sphere(0.04, fur2, c.head, -0.005, 0.02, 0);
    cap.scale.set(1, 0.6, 1.05);
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.035, 8), s > 0 ? fur2 : fur);
      ear.position.set(0, 0.042, s * 0.026);
      ear.rotation.x = s * 0.3;
      c.head.add(ear);
      c.ears.push(ear);
      const eye = new THREE.Mesh(new THREE.CapsuleGeometry(0.003, 0.01, 4, 8), new THREE.MeshBasicMaterial({ color: 0x333333 }));
      eye.rotation.x = Math.PI / 2;
      eye.position.set(0.043, 0.008, s * 0.018);
      eye.name = 'eye';
      c.head.add(eye);
    }
    sphere(0.006, std(0xff9fb0, 0.5), c.head, 0.048, -0.006, 0);
    // しっぽ(節ごとにゆらす)
    let parent: THREE.Object3D = c.body;
    for (let i = 0; i < 6; i++) {
      const seg = new THREE.Group();
      seg.position.set(i === 0 ? -0.085 : -0.022, i === 0 ? 0.035 : 0, 0);
      parent.add(seg);
      sphere(0.014 - i * 0.0012, i > 3 ? fur2 : fur, seg, -0.011, 0, 0);
      c.tail.push(seg);
      parent = seg;
    }
    // 前足
    for (const s of [-1, 1]) sphere(0.018, fur, c.body, 0.075, 0.012, s * 0.03).scale.set(1.4, 0.7, 1);
  }

  // ---------- キャラに合わせて机といすを置く ----------
  fitTo(f: Fit) {
    this.fit = f;
    const s = f.scale;
    // いす
    this.chair.position.set(0, f.seatY, -0.02 * s);
    this.chair.scale.setScalar(Math.min(1.15, Math.max(0.7, s)));
    const cs = this.chair.scale.x;
    this.chair.getObjectByName('post')!.scale.y = (f.seatY - 0.05) / cs;
    this.chair.getObjectByName('post')!.position.y = -(f.seatY - 0.05) / cs / 2;
    this.chair.children.filter((o) => o.name === 'foot' || o.name === 'wheel').forEach((o) => (o.position.y = -(f.seatY - 0.03) / cs));

    // 机: 前のふちをキーボードの少し手前に
    const depth = 0.66;
    const front = f.kb.z - 0.13;
    this.desk.position.set(0.02, f.deskTop, front + depth / 2);
    this.desk.children.filter((o) => o.name === 'leg').forEach((o) => {
      o.scale.y = f.deskTop - 0.035;
      o.position.y = -0.035 - (f.deskTop - 0.035) / 2;
    });
    const drawer = this.desk.getObjectByName('drawer')!;
    drawer.position.y = -0.035 - 0.07;
    const local = (x: number, z: number) => new THREE.Vector3(x - this.desk.position.x, 0, z - this.desk.position.z);
    this.kbGroup.position.copy(local(f.kb.x, f.kb.z));
    this.kbGroup.scale.setScalar(Math.max(0.8, Math.min(1.1, s)));
    const mouseX = f.kb.x - 0.3 * s;
    this.desk.getObjectByName('mouse')!.position.copy(local(mouseX, f.kb.z + 0.01)).setY(0.012);
    this.desk.getObjectByName('pad')!.position.copy(local(mouseX, f.kb.z + 0.01)).setY(0.0015);
    const mon = this.desk.getObjectByName('monitor')!;
    mon.position.copy(local(f.kb.x - 0.12, f.kb.z + 0.36));
    mon.rotation.y = -0.3;
    this.monitorPos.set(f.kb.x - 0.12, f.deskTop + 0.32, f.kb.z + 0.36);
    const lamp = this.desk.getObjectByName('lamp')!;
    lamp.position.copy(local(f.kb.x - 0.5, f.kb.z + 0.3));
    lamp.rotation.y = 2.6;
    this.lampPos.set(f.kb.x - 0.47, f.deskTop + 0.32, f.kb.z + 0.24);
    this.lamp.position.copy(this.lampPos);
    this.desk.getObjectByName('books')!.position.copy(local(f.kb.x + 0.42, f.kb.z + 0.38));
    this.desk.getObjectByName('succulent')!.position.copy(local(f.kb.x - 0.36, f.kb.z + 0.42));
    const note = this.desk.getObjectByName('note')!;
    note.position.copy(local(f.kb.x + 0.27, f.kb.z + 0.02)).setY(0.001);
    note.rotation.y = 0.3;
    // 猫は机の左はし(キャラから見て左)で丸くなる
    const cat = this.desk.getObjectByName('cat')!;
    cat.position.copy(local(f.kb.x + 0.5, f.kb.z + 0.12));
    cat.rotation.y = -2.3;
    cat.getWorldPosition(this.catPos);
    this.catPos.set(this.desk.position.x + cat.position.x, f.deskTop + 0.06, this.desk.position.z + cat.position.z);
    // マグはキャラの右手側
    this.mugHome.set(f.kb.x - 0.27 * s, f.deskTop, f.kb.z + 0.03);
    this.mug.position.copy(this.mugHome);
    this.mug.rotation.set(0, 0.6, 0);
    this.mug.scale.setScalar(Math.max(0.85, Math.min(1.1, s)));
    this.screenLight.position.set(f.kb.x, f.deskTop + 0.32, f.kb.z + 0.26);
  }

  /** キーの上面の位置(ワールド) */
  keyWorld(ch: string, out = new THREE.Vector3()) {
    const k = this.keys.get(ch) ?? this.keys.get('g')!;
    k.m.getWorldPosition(out);
    return out;
  }

  pressKey(ch: string, combo: number) {
    const k = this.keys.get(ch);
    if (!k) return;
    k.glow = 1;
    k.m.position.y = k.y - 0.004;
    const mat = k.m.material as THREE.MeshStandardMaterial;
    mat.emissive.setHSL((combo * 0.03 + 0.92) % 1, 0.9, 0.6);
    this.screenGlow = 1;
    this.screenDirty = true;
  }

  setScreen(lines: string[], typing: string) {
    this.screenLines = lines.slice(-7);
    this.screenTyping = typing;
    this.screenDirty = true;
  }

  sparkle(pos: THREE.Vector3, n: number, color: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      this.spawn('spark', pos, new THREE.Vector3(Math.cos(a) * (0.3 + Math.random() * 0.5), 0.7 + Math.random() * 1.0, Math.sin(a) * 0.3 + 0.25), color, 0.03 + Math.random() * 0.04, 1);
    }
  }

  notes(pos: THREE.Vector3) {
    this.spawn('note', pos, new THREE.Vector3((Math.random() - 0.5) * 0.15, 0.25, 0.05), [0xff8fb8, 0x8fc8ff, 0xffd27a][Math.floor(Math.random() * 3)], 0.07, 2.2);
  }

  catWake(strength = 1) {
    this.cat.awake = Math.max(this.cat.awake, strength);
  }

  catPet(on: boolean) {
    this.cat.purr = on ? 1 : 0;
  }

  setEnergy(e: number) {
    this.energy = e;
  }

  private spawn(kind: Particle['kind'], pos: THREE.Vector3, v: THREE.Vector3, color: number, size: number, life: number) {
    const map = kind === 'spark' ? this.tex.spark : kind === 'note' ? this.tex.note : this.tex.soft;
    const m = new THREE.Sprite(
      new THREE.SpriteMaterial({ map, color, transparent: true, depthWrite: false, blending: kind === 'steam' || kind === 'note' ? THREE.NormalBlending : THREE.AdditiveBlending, opacity: 0 }),
    );
    m.position.copy(pos);
    m.scale.setScalar(size);
    this.group.add(m);
    this.particles.push({ m, v, life, max: life, kind });
  }

  // ---------- 時間と天気 ----------
  private targetHour(): number {
    const d = new Date();
    const real = d.getHours() + d.getMinutes() / 60;
    return { auto: real, morning: 7.2, day: 13, evening: 17.6, night: 22 }[this.timeMode];
  }

  /** 現実の天気が新しいうち(2 時間)は、それを使う */
  get realActive() {
    return this.weatherMode === 'auto' && !!this.real && Date.now() - this.real.at < 2 * 3600_000;
  }

  private targetWeather() {
    const d = new Date();
    if (this.realActive) {
      const r = this.real!;
      return { cloud: r.cloud, rain: r.rain, snow: r.snow, fog: r.fog, thunder: r.thunder, wind: r.wind };
    }
    let w: Exclude<WeatherMode, 'auto'> = 'clear';
    if (this.weatherMode === 'auto') {
      // 現実の天気が取れないとき: 1 時間ごとに変わる、決まった並びの天気
      const seed = Math.sin((d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate()) * 24 + d.getHours()) * 43758.5453;
      const r = seed - Math.floor(seed);
      const winter = [11, 0, 1].includes(d.getMonth());
      w = r < 0.5 ? 'clear' : r < 0.72 ? 'cloudy' : r < 0.9 ? (winter ? 'snow' : 'rain') : 'rain';
    } else w = this.weatherMode;
    const base = { fog: 0, thunder: 0, wind: 2 };
    return {
      clear: { ...base, cloud: 0.25, rain: 0, snow: 0 },
      cloudy: { ...base, cloud: 0.8, rain: 0, snow: 0 },
      rain: { ...base, cloud: 1, rain: 1, snow: 0, wind: 4 },
      snow: { ...base, cloud: 0.85, rain: 0, snow: 1 },
    }[w];
  }

  /** いまの天気の名前(表示用) */
  describe(): string {
    const e = this.sunElev;
    const h = this.hour;
    const am = h < 12;
    const tod = e > 12 ? (h < 10 ? '朝' : h < 15 ? '昼' : '午後') : e > -1 ? (am ? '朝' : '夕方') : e > -12 ? (am ? '明け方' : '夕暮れ') : h < 4 || h >= 22 ? '深夜' : '夜';
    if (this.realActive) {
      const r = this.real!;
      const temp = Number.isFinite(r.temp) ? ` ${Math.round(r.temp)}℃` : '';
      return `${this.place.name} ${tod}・${r.label}${temp}`;
    }
    const w = this.weather;
    const wn = w.snow > 0.5 ? '雪' : w.rain > 0.5 ? '雨' : w.cloud > 0.6 ? 'くもり' : '晴れ';
    return `${tod}・${wn}`;
  }

  update(dt: number, t: number) {
    // 時刻(24 時をまたぐときは近い向きに回る)
    let target = this.targetHour();
    let diff = target - this.hour;
    if (diff > 12) diff -= 24;
    if (diff < -12) diff += 24;
    this.hour = (this.hour + diff * (1 - Math.exp(-dt * 1.5)) + 24) % 24;
    const tw = this.targetWeather();
    for (const k of ['cloud', 'rain', 'snow', 'fog', 'thunder', 'wind'] as const) this.weather[k] += (tw[k] - this.weather[k]) * (1 - Math.exp(-dt * 0.8));

    const h = this.hour;
    // 太陽: 「今の時刻」なら、選んだ場所の本当の高さと方角。そうでなければ時刻から決める
    let sunH: number;
    let sunX: number;
    const now0 = new Date();
    if (this.timeMode === 'auto') {
      const sp = sunPosition(now0, this.place.lat, this.place.lon);
      this.sunElev = sp.elev;
      sunH = Math.sin((sp.elev * Math.PI) / 180) * 1.25;
      // 窓は南向き: 東(90°)が左、西(270°)が右
      sunX = 0.15 + Math.min(1, Math.max(0, (sp.az - 90) / 180)) * 0.7;
    } else {
      sunH = Math.sin(((h - 6) / 12) * Math.PI);
      sunX = 0.15 + ((h - 6) / 12) * 0.7;
      this.sunElev = Math.asin(Math.max(-1, Math.min(1, sunH))) * 57.3;
    }
    // 雷
    this.flash = Math.max(0, this.flash - dt * 6);
    if (this.weather.thunder > 0.5 && t > this.nextBolt) {
      this.flash = 0.6 + Math.random() * 0.4;
      this.nextBolt = t + 4 + Math.random() * 14;
    }
    const flash = this.flash * (0.5 + 0.5 * Math.sin(t * 60));
    const day = smooth(-0.12, 0.25, sunH);
    const dusk = Math.max(0, 1 - Math.abs(sunH - 0.05) / 0.3) * (1 - this.weather.cloud * 0.5);
    const night = 1 - day;
    const { cloud, rain, snow } = this.weather;

    const u = this.sky.u;
    u.uTime.value = t;
    u.uSunH.value = sunH;
    u.uSunX.value = sunX;
    u.uMoon.value = moonPhase(now0);
    u.uFog.value = this.weather.fog;
    u.uFlash.value = flash * 0.5;
    u.uDay.value = day;
    u.uDusk.value = dusk;
    u.uCloud.value = cloud;
    u.uRain.value = rain;
    u.uSnow.value = snow;
    const top = new THREE.Color(0.22, 0.48, 0.95).lerp(new THREE.Color(0.38, 0.32, 0.62), dusk).lerp(new THREE.Color(0.02, 0.04, 0.13), night);
    const bot = new THREE.Color(0.62, 0.8, 1.0).lerp(new THREE.Color(1.0, 0.62, 0.48), dusk).lerp(new THREE.Color(0.1, 0.09, 0.22), night);
    const gray = new THREE.Color(0.55, 0.58, 0.64).multiplyScalar(0.3 + day * 0.7);
    top.lerp(gray, cloud * 0.55);
    bot.lerp(gray, cloud * 0.45);
    (u.uTop.value as THREE.Color).copy(top);
    (u.uBot.value as THREE.Color).copy(bot);
    this.glass.u.uTime.value = t;
    this.glass.u.uRain.value = rain;
    this.glass.u.uFog.value = snow * 0.5 + night * 0.05 + this.weather.fog * 0.35;

    // 部屋の明かり
    const dim = 1 - cloud * 0.3 - rain * 0.15;
    this.hemi.intensity = (0.35 + day * 0.85) * dim + 0.12 + flash * 0.8;
    this.hemi.color.setRGB(0.9 + dusk * 0.1, 0.85 + day * 0.1, 0.85 + day * 0.1 - dusk * 0.2).lerp(new THREE.Color(0.45, 0.5, 0.85), night * 0.6);
    this.hemi.groundColor.setRGB(0.55, 0.42, 0.36).multiplyScalar(0.5 + day * 0.5);
    this.sun.intensity = (day * 2.2 * (1 - cloud * 0.7) + night * 0.35 * (1 - cloud)) * (1 - rain * 0.5);
    this.sun.color.setRGB(1, 0.93, 0.82).lerp(new THREE.Color(1, 0.6, 0.4), dusk).lerp(new THREE.Color(0.6, 0.7, 1.0), night);
    const sunAz = ((sunX - 0.5) / 0.35) * 1.2;
    this.sun.position.set(WIN.x - Math.sin(sunAz) * 2.5, 1.6 + Math.max(0.2, sunH) * 2.4, WALL_Z - 3);
    const lampOn = smooth(0.35, 0.8, night + cloud * 0.25 + rain * 0.2);
    const flicker = 1 + Math.sin(t * 13) * 0.01 + Math.sin(t * 7.3) * 0.015;
    this.lamp.intensity = lampOn * 2.2 * flicker;
    (this.lampBulb.material as THREE.MeshBasicMaterial).color.setRGB(0.6 + lampOn * 0.4, 0.55 + lampOn * 0.4, 0.5 + lampOn * 0.3);
    this.screenGlow = Math.max(0, this.screenGlow - dt * 2.5);
    this.screenLight.intensity = 0.35 + night * 0.6 + this.screenGlow * 0.4;
    const beamU = (this.beam.material as THREE.ShaderMaterial).uniforms;
    beamU.uAlpha.value = day * (1 - cloud * 0.85) * 0.14 + dusk * 0.06;
    beamU.uTime.value = t;
    (beamU.uColor.value as THREE.Color).setRGB(1, 0.9, 0.7).lerp(new THREE.Color(1, 0.55, 0.35), dusk);

    // ガーランドライト
    for (const f of this.fairy) {
      const k = 0.55 + 0.45 * Math.sin(t * 1.7 + f.phase) * Math.sin(t * 0.63 + f.phase * 2);
      const on = 0.35 + night * 0.65;
      (f.m.material as THREE.MeshBasicMaterial).color.copy(f.col).multiplyScalar(0.5 + k * on * 0.8);
      const glow = f.m.children[0] as THREE.Sprite;
      glow.material.opacity = (0.15 + night * 0.6) * k;
    }

    // 植物とカーテン(そよ風)
    const gust = 0.6 + 0.4 * Math.sin(t * 0.37) * Math.sin(t * 0.11);
    const wind = gust * (0.55 + Math.min(1.6, this.weather.wind / 5));
    for (const p of this.plants) p.o.rotation.z = Math.sin(t * 1.1 + p.phase) * p.amp * wind + Math.sin(t * 2.7 + p.phase) * p.amp * 0.3;
    this.curtains.forEach((m, i) => {
      const pos = m.geometry.attributes.position as THREE.BufferAttribute;
      const base = this.curtainBase[i];
      for (let v = 0; v < pos.count; v++) {
        const x = base[v * 3];
        const y = base[v * 3 + 1];
        const down = (0.85 - y / (WIN.h + 0.45)) * 0.5;
        const fold = Math.sin(x * 40 + i) * 0.025;
        const sway = Math.sin(t * 1.3 + y * 3 + x * 5 + i) * 0.03 * wind * down;
        pos.setZ(v, fold + sway + Math.sin(t * 0.7 + i) * 0.015 * down);
      }
      pos.needsUpdate = true;
      m.geometry.computeVertexNormals();
    });

    // 時計
    const now = new Date();
    const sec = now.getSeconds() + now.getMilliseconds() / 1000;
    const min = now.getMinutes() + sec / 60;
    const hr = (now.getHours() % 12) + min / 60;
    this.clockS.rotation.z = -(Math.floor(sec) + Math.min(1, (sec % 1) * 8) ** 0.5) / 60 * Math.PI * 2;
    this.clockM.rotation.z = -(min / 60) * Math.PI * 2;
    this.clockH.rotation.z = -(hr / 12) * Math.PI * 2;

    // キーが戻る・光が消える
    for (const k of this.keys.values()) {
      if (k.glow > 0) {
        k.glow = Math.max(0, k.glow - dt * 2.2);
        k.m.position.y += (k.y - k.m.position.y) * (1 - Math.exp(-dt * 30));
        (k.m.material as THREE.MeshStandardMaterial).emissiveIntensity = k.glow * 1.4;
      }
    }
    this.keyMat.emissiveIntensity = 0;

    // 猫: 寝息・しっぽ・耳。起きると顔をあげる
    const c = this.cat;
    c.awake = Math.max(0, c.awake - dt * 0.25);
    const aw = smooth(0, 0.6, c.awake);
    const breath = Math.sin(t * (2.2 + c.purr * 3)) * 0.03;
    c.body.scale.set(1, 1 + breath, 1 + breath * 0.5);
    c.head.position.y = 0.06 + aw * 0.045 + breath * 0.01;
    c.head.position.x = 0.085 + aw * 0.01;
    c.head.rotation.z = -0.35 * (1 - aw) + aw * Math.sin(t * 0.9) * 0.12 + c.purr * 0.15;
    c.head.rotation.x = (1 - aw) * 0.6 + aw * Math.sin(t * 0.5) * 0.2;
    c.head.children.filter((o) => o.name === 'eye').forEach((e) => (e.scale.y = aw > 0.5 && c.purr < 0.5 ? 1 : 0.25));
    c.tail.forEach((s, i) => {
      s.rotation.y = Math.sin(t * (1.1 + aw * 2) - i * 0.6) * (0.15 + aw * 0.25) + (i === 0 ? 0.9 : 0.12);
      s.rotation.z = aw * 0.15 + c.purr * 0.2;
    });
    const twitch = Math.max(0, Math.sin(t * 0.9) * Math.sin(t * 2.3) - 0.9) * 6;
    c.ears.forEach((e, i) => (e.rotation.z = twitch * (i ? 0.4 : -0.2)));
    if (c.purr > 0 && Math.random() < dt * 1.5) this.notes(this.catPos.clone().add(new THREE.Vector3(0, 0.12, 0)));

    // マグの湯気
    this.steamT -= dt;
    if (this.mugSteam && this.steamT <= 0) {
      this.steamT = 0.22;
      const p = new THREE.Vector3();
      this.mug.getWorldPosition(p);
      p.y += 0.09 * this.mug.scale.y;
      this.spawn('steam', p.add(new THREE.Vector3((Math.random() - 0.5) * 0.02, 0, (Math.random() - 0.5) * 0.02)), new THREE.Vector3(0, 0.07, 0), 0xffffff, 0.035, 2.4);
    }
    // ほこり(光の中を漂う)
    this.dustT -= dt;
    if (this.dustT <= 0) {
      this.dustT = 0.15;
      const p = new THREE.Vector3(WIN.x + (Math.random() - 0.3) * 1.6, 0.3 + Math.random() * 1.6, WALL_Z + 0.3 + Math.random() * 1.8);
      this.spawn('dust', p, new THREE.Vector3((Math.random() - 0.5) * 0.02, (Math.random() - 0.3) * 0.02, (Math.random() - 0.5) * 0.02), day > 0.5 ? 0xfff2d0 : 0xd0d8ff, 0.012 + Math.random() * 0.01, 6);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      const k = p.life / p.max;
      const mat = p.m.material as THREE.SpriteMaterial;
      if (p.kind === 'steam') {
        p.v.x = Math.sin(t * 2 + p.max * 7 + p.life * 3) * 0.02;
        p.m.scale.setScalar(0.03 + (1 - k) * 0.09);
        mat.opacity = Math.sin(k * Math.PI) * 0.22;
      } else if (p.kind === 'dust') {
        p.v.x += Math.sin(t + i) * 0.0005;
        mat.opacity = Math.sin(k * Math.PI) * (0.25 + day * 0.5) * (0.3 + (1 - cloud) * 0.7);
      } else if (p.kind === 'note') {
        p.v.x = Math.sin(t * 3 + i) * 0.08;
        mat.opacity = Math.min(1, k * 2) * 0.9;
      } else {
        p.v.y -= dt * 2.2;
        mat.opacity = Math.min(1, k * 1.5);
      }
      p.m.position.addScaledVector(p.v, dt);
      if (p.life <= 0) {
        this.group.remove(p.m);
        mat.dispose();
        this.particles.splice(i, 1);
      }
    }

    if (this.screenDirty) this.drawScreen(t);
  }

  private drawScreen(t: number) {
    this.screenDirty = false;
    const g = this.screenCanvas.getContext('2d')!;
    const W = this.screenCanvas.width;
    const H = this.screenCanvas.height;
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, '#2a2546');
    grd.addColorStop(1, '#3b2f5c');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#ff9fc6';
    g.fillRect(0, 0, W, 22);
    g.fillStyle = '#fff';
    g.font = 'bold 14px sans-serif';
    g.fillText('uchikomi.txt', 10, 16);
    g.font = '20px monospace';
    this.screenLines.forEach((l, i) => {
      g.fillStyle = `rgba(220,210,255,${0.45 + (i / this.screenLines.length) * 0.5})`;
      g.fillText(l, 14, 52 + i * 30);
    });
    const y = 52 + this.screenLines.length * 30;
    g.fillStyle = '#ffe7f3';
    g.fillText(this.screenTyping, 14, y);
    const w = g.measureText(this.screenTyping).width;
    if (Math.floor(t * 2) % 2 === 0) g.fillRect(16 + w, y - 18, 10, 22);
    this.screenTex.needsUpdate = true;
  }
}

/** キー(行・列)のキーボード上の位置。x はキャラから見て右がマイナス */
export function keyXZ(r: number, c: number): [number, number] {
  const x = -((c + (ROW_SHIFT[r] ?? 0)) - 5.2) * KEY_PITCH;
  const z = (1.5 - r) * KEY_PITCH; // 上の段ほど奥(+Z)
  return [x, z];
}

/** 文字 → キーの行・列 */
export function keyRC(ch: string): [number, number] | null {
  if (ch === ' ') return [4, 4.2];
  for (let r = 0; r < KEY_ROWS.length; r++) {
    const c = KEY_ROWS[r].indexOf(ch);
    if (c >= 0) return [r, c];
  }
  return null;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// three.js の筐体シーン。物理の状態を読み取って描画するだけ。
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FIELD } from '../sim/physics.ts';
import { COINS, COIN_IDS, type CoinId } from '../sim/coins.ts';
import type { Game } from '../sim/game.ts';
import { coinThumb, inkColor, makeCoinAtlas } from './coinArt.ts';
import coinMesh from './coinMesh.json';
import { backboardArt, bokehBackground, brushedRoughness, fieldPlate, starSprite, paintFlake } from './textures.ts';
import { Lcd } from './lcd.ts';

export type Quality = 'high' | 'mid' | 'low';

const MAX_PER_TYPE = 360;

export class Stage3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private coinMeshes = new Map<CoinId, THREE.InstancedMesh>();
  private coinMats = new Map<CoinId, THREE.MeshToonMaterial>();
  private outlines = new Map<CoinId, THREE.InstancedMesh>();
  readonly thumbs = new Map<CoinId, string>();
  private pusher!: THREE.Group;
  private pusherLed!: THREE.MeshBasicMaterial;
  private frontLed!: THREE.MeshBasicMaterial;
  private checker!: THREE.Group;
  private checkerMat!: THREE.MeshBasicMaterial;
  private ghost!: THREE.Group;
  private ghostMat!: THREE.MeshBasicMaterial;
  private sideGlass: THREE.Mesh[] = [];
  private bulbs!: THREE.InstancedMesh;
  private bulbBase: THREE.Vector3[] = [];
  readonly lcd = new Lcd();
  private particles!: Particles;
  private flash!: THREE.PointLight;
  private shake = 0;
  private camBase = new THREE.Vector3();
  private camTarget = new THREE.Vector3();
  quality: Quality;
  aimX: number | null = null;
  private dummy = new THREE.Object3D();
  private tmpQ = new THREE.Quaternion();

  constructor(container: HTMLElement, quality: Quality) {
    this.quality = quality;
    const r = new THREE.WebGLRenderer({ antialias: quality !== 'low', powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio, quality === 'high' ? 2 : quality === 'mid' ? 1.5 : 1));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = quality !== 'low';
    r.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(r.domElement);
    this.renderer = r;

    this.buildEnvironment();
    this.buildCabinet();
    this.buildCoins();
    this.particles = new Particles(this.scene);
    this.flash = new THREE.PointLight(0xffc860, 0, 30, 1.5);
    this.flash.position.set(0, 6, 0);
    this.scene.add(this.flash);

    if (quality !== 'low') {
      const composer = new EffectComposer(r);
      composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.4, 0.92);
      composer.addPass(this.bloom);
      composer.addPass(new OutputPass());
      this.composer = composer;
    }
    this.resize();
  }

  // ───────────── 環境 ─────────────
  private buildEnvironment() {
    // 反射用の「夜のゲームセンター」環境を手続き生成
    const env = new THREE.Scene();
    env.background = new THREE.Color(0x07050c);
    const box = new THREE.BoxGeometry(1, 1, 1);
    const panel = (color: number, intensity: number, pos: [number, number, number], scale: [number, number, number]) => {
      const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity) }));
      m.position.set(...pos);
      m.scale.set(...scale);
      env.add(m);
    };
    panel(0xffffff, 6, [0, 12, 0], [14, 0.2, 8]); // 天井のソフトボックス
    panel(0xffe2b8, 3, [-12, 4, -4], [0.2, 6, 10]);
    panel(0xffd8e8, 2, [12, 3, -2], [0.2, 4, 12]);
    panel(0xdff4ff, 1.8, [0, 3, -14], [16, 3, 0.2]);
    panel(0xffffff, 1.5, [0, 5, 14], [10, 3, 0.2]);
    for (let i = 0; i < 16; i++) {
      panel(i % 2 ? 0xffd080 : 0xffb0d8, 3, [-15 + i * 2, 8, -10], [0.4, 0.4, 0.4]);
    }
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(env, 0.035).texture;
    this.scene.environmentIntensity = 0.75;
    pm.dispose();

    const bg = bokehBackground();
    this.scene.background = bg;

    const hemi = new THREE.HemisphereLight(0xfff2e0, 0x1a1030, 0.35);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff4e6, 1.5);
    key.position.set(2.5, 16, 7);
    key.target.position.set(0, 0, -2);
    key.castShadow = true;
    const sc = key.shadow.camera;
    sc.left = -8; sc.right = 8; sc.top = 10; sc.bottom = -10; sc.near = 4; sc.far = 30;
    key.shadow.mapSize.set(this.quality === 'high' ? 2048 : 1024, this.quality === 'high' ? 2048 : 1024);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    this.scene.add(key, key.target);
    const rim = new THREE.SpotLight(0xff70c0, 30, 30, 0.7, 0.6);
    rim.position.set(-6, 8, -9);
    rim.target.position.set(0, 0, 0);
    this.scene.add(rim, rim.target);
  }

  // ───────────── 筐体 ─────────────
  private buildCabinet() {
    const S = this.scene;
    const brushed = brushedRoughness();
    const stainless = new THREE.MeshPhysicalMaterial({
      color: 0xc9ced6, metalness: 1, roughness: 0.32, roughnessMap: brushed,
    });
    const chrome = new THREE.MeshPhysicalMaterial({ color: 0xf2f4f8, metalness: 1, roughness: 0.08 });
    const gold = new THREE.MeshPhysicalMaterial({ color: 0xe0b050, metalness: 1, roughness: 0.22 });
    const plate = fieldPlate();
    plate.map.repeat.set(2, 3);
    plate.rough.repeat.set(2, 3);
    const fieldMat = new THREE.MeshPhysicalMaterial({
      map: plate.map, metalness: 0.85, roughness: 0.28, roughnessMap: plate.rough, clearcoat: 0.6, clearcoatRoughness: 0.15,
    });
    const paintTex = paintFlake('#7a0f22');
    paintTex.repeat.set(2, 4);
    const paint = new THREE.MeshPhysicalMaterial({
      map: paintTex, metalness: 0.5, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.06,
    });
    const black = new THREE.MeshStandardMaterial({ color: 0x050507, roughness: 0.9 });

    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, shadow = true) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.receiveShadow = shadow;
      m.castShadow = false;
      S.add(m);
      return m;
    };

    // 下段テーブル
    add(new THREE.BoxGeometry(FIELD.halfW * 2, 1, 17), fieldMat, 0, -0.5, FIELD.frontZ - 8.5);
    // 前縁のクロームリップ
    const lip = add(new THREE.CylinderGeometry(0.12, 0.12, FIELD.halfW * 2, 24), chrome, 0, -0.02, FIELD.frontZ);
    lip.rotation.z = Math.PI / 2;
    // 前縁の LED
    this.frontLed = new THREE.MeshBasicMaterial({ color: 0xffc050 });
    add(new THREE.BoxGeometry(FIELD.halfW * 2, 0.08, 0.08), this.frontLed, 0, -0.32, FIELD.frontZ + 0.05, false);

    // 払い出し口(前の暗い穴と受け皿)
    add(new THREE.BoxGeometry(FIELD.halfW * 2 + 0.6, 0.2, 2.6), black, 0, -4, FIELD.frontZ + 1.2, false);
    const chute = add(new THREE.PlaneGeometry(FIELD.halfW * 2, 4), black, 0, -2.2, FIELD.frontZ + 2.2, false);
    chute.rotation.x = -0.25;
    // 前面パネル
    const front = add(new THREE.BoxGeometry(16, 3.4, 0.4), paint, 0, -2.6, FIELD.frontZ + 2.6);
    front.rotation.x = -0.35;
    const trim = add(new THREE.BoxGeometry(16, 0.18, 0.18), gold, 0, -0.95, FIELD.frontZ + 2.0, false);
    void trim;

    // プッシャー
    const pg = new THREE.Group();
    const pDepth = FIELD.pusherHalfDepth * 2;
    const top = new THREE.Mesh(new THREE.BoxGeometry(FIELD.halfW * 2 - 0.04, FIELD.pusherTopY, pDepth), [
      stainless, stainless, fieldMat, stainless, chrome, stainless,
    ]);
    top.position.set(0, FIELD.pusherTopY / 2, -FIELD.pusherHalfDepth);
    top.receiveShadow = true;
    top.castShadow = true;
    pg.add(top);
    this.pusherLed = new THREE.MeshBasicMaterial({ color: 0xff60c0 });
    const led = new THREE.Mesh(new THREE.BoxGeometry(FIELD.halfW * 2 - 0.3, 0.12, 0.05), this.pusherLed);
    led.position.set(0, FIELD.pusherTopY * 0.55, 0.03);
    pg.add(led);
    const capBar = new THREE.Mesh(new THREE.BoxGeometry(FIELD.halfW * 2 - 0.04, 0.08, 0.14), chrome);
    capBar.position.set(0, FIELD.pusherTopY - 0.02, -0.06);
    pg.add(capBar);
    S.add(pg);
    this.pusher = pg;

    // 奥の壁:アート + 液晶
    const wallZ = FIELD.wallZ;
    add(new THREE.BoxGeometry(FIELD.halfW * 2, 8.2, 0.6), black, 0, FIELD.pusherTopY + 4.1, wallZ - 0.3);
    const art = new THREE.Mesh(
      new THREE.PlaneGeometry(FIELD.halfW * 2, 2.9),
      new THREE.MeshPhysicalMaterial({
        map: backboardArt(), emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.15, clearcoat: 1,
      }),
    );
    art.material.emissiveMap = art.material.map;
    art.position.set(0, FIELD.pusherTopY + 0.05 + 1.45, wallZ + 0.01);
    S.add(art);
    const lcdW = 8.6, lcdH = lcdW * (420 / 1024);
    const lcdY = FIELD.pusherTopY + 3.15 + lcdH / 2;
    const lcd = new THREE.Mesh(
      new THREE.PlaneGeometry(lcdW, lcdH),
      new THREE.MeshBasicMaterial({ map: this.lcd.tex, toneMapped: false }),
    );
    lcd.position.set(0, lcdY, wallZ + 0.04);
    S.add(lcd);
    // 液晶のベゼル
    const bez = new THREE.Mesh(new THREE.BoxGeometry(lcdW + 0.5, lcdH + 0.5, 0.2), chrome);
    bez.position.set(0, lcdY, wallZ - 0.09);
    S.add(bez);
    // 液晶まわりの電球
    const bulbGeo = new THREE.SphereGeometry(0.13, 12, 8);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const pts: THREE.Vector3[] = [];
    const bx = lcdW / 2 + 0.55, by0 = lcdY - lcdH / 2 - 0.3, by1 = lcdY + lcdH / 2 + 0.4;
    for (let i = 0; i <= 18; i++) pts.push(new THREE.Vector3(-bx + (i / 18) * bx * 2, by1, wallZ + 0.15));
    for (let i = 1; i <= 7; i++) pts.push(new THREE.Vector3(bx, by1 - (i / 8) * (by1 - by0), wallZ + 0.15));
    for (let i = 18; i >= 0; i--) pts.push(new THREE.Vector3(-bx + (i / 18) * bx * 2, by0, wallZ + 0.15));
    for (let i = 7; i >= 1; i--) pts.push(new THREE.Vector3(-bx, by1 - (i / 8) * (by1 - by0), wallZ + 0.15));
    this.bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, pts.length);
    pts.forEach((p, i) => {
      this.dummy.position.copy(p);
      this.dummy.updateMatrix();
      this.bulbs.setMatrixAt(i, this.dummy.matrix);
      this.bulbs.setColorAt(i, new THREE.Color(1, 0.8, 0.4));
    });
    this.bulbBase = pts;
    S.add(this.bulbs);
    // 上部の看板屋根
    const roof = add(new THREE.BoxGeometry(FIELD.halfW * 2 + 3.2, 0.6, 1.6), paint, 0, by1 + 1.1, wallZ + 0.2);
    void roof;
    add(new THREE.BoxGeometry(FIELD.halfW * 2 + 3.3, 0.12, 0.12), gold, 0, by1 + 0.8, wallZ + 1.02, false);

    // 側面:アクリル + クロームレール + 筐体ボディ
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xe8f4ff, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.16, depthWrite: false,
      side: THREE.DoubleSide, clearcoat: 1,
    });
    for (const s of [-1, 1]) {
      const g = new THREE.Mesh(new THREE.PlaneGeometry(1, 6.5), glassMat);
      g.rotation.y = Math.PI / 2;
      g.position.set(s * (FIELD.halfW + 0.02), 3.25, 0);
      g.renderOrder = 5;
      S.add(g);
      this.sideGlass.push(g);
      // ボディ
      const body = add(new THREE.BoxGeometry(2.4, 14, 22), paint, s * (FIELD.halfW + 0.9 + 1.2), 0, -5);
      body.castShadow = false;
      // 縦のクロームポール
      add(new THREE.CylinderGeometry(0.16, 0.16, 12, 16), chrome, s * (FIELD.halfW + 0.75), 1, FIELD.frontZ + 0.6, false);
      add(new THREE.CylinderGeometry(0.1, 0.1, 22, 12), gold, s * (FIELD.halfW + 0.9), 6.6, -5, false).rotation.x = Math.PI / 2;
      // 横落ち用の溝
      add(new THREE.BoxGeometry(0.85, 0.1, 22), black, s * (FIELD.halfW + 0.45), -1.5, -5, false);
    }
    this.updateSideGlass(FIELD.sideWallEndZ);

    // チェッカー
    const cg = new THREE.Group();
    this.checkerMat = new THREE.MeshBasicMaterial({ color: 0x40e0ff, toneMapped: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.07, 10, 40), this.checkerMat);
    ring.rotation.x = Math.PI / 2;
    cg.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.12, 10, 40), chrome);
    ring2.rotation.x = Math.PI / 2;
    ring2.position.y = -0.12;
    cg.add(ring2);
    // チェッカーのレール
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, FIELD.halfW * 2, 8), chrome);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, FIELD.checkerY - 0.15, FIELD.dropZ - 0.95);
    S.add(rail);
    cg.position.set(0, FIELD.checkerY, FIELD.dropZ);
    S.add(cg);
    this.checker = cg;

    // 照準ゴースト
    const gg = new THREE.Group();
    this.ghostMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false });
    const gc = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.2, 32), this.ghostMat);
    gg.add(gc);
    const laser = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, FIELD.dropY - FIELD.pusherTopY, 0.03),
      new THREE.MeshBasicMaterial({ color: 0xff3060, transparent: true, opacity: 0.6, toneMapped: false }),
    );
    laser.position.y = -(FIELD.dropY - FIELD.pusherTopY) / 2;
    gg.add(laser);
    gg.position.set(0, FIELD.dropY, FIELD.dropZ);
    gg.visible = false;
    S.add(gg);
    this.ghost = gg;
  }

  updateSideGlass(endZ: number) {
    const back = -13;
    for (const g of this.sideGlass) {
      g.scale.x = endZ - back;
      g.position.z = (endZ + back) / 2;
    }
  }

  // ───────────── コイン ─────────────
  /** 素材パック由来の 16 角形コインメッシュ(半径 1) */
  private coinH0 = coinMesh.height;

  private buildCoins() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(coinMesh.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(coinMesh.nrm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(coinMesh.uv, 2));
    geo.setIndex(coinMesh.idx);
    // セル塗りの 3 段グラデーション
    const grad = new THREE.DataTexture(new Uint8Array([120, 120, 120, 255, 190, 190, 190, 255, 235, 235, 235, 255]), 3, 1);
    grad.magFilter = THREE.NearestFilter;
    grad.minFilter = THREE.NearestFilter;
    grad.generateMipmaps = false;
    grad.needsUpdate = true;
    for (const id of COIN_IDS) {
      const def = COINS[id];
      this.thumbs.set(id, coinThumb(id));
      const map = new THREE.CanvasTexture(makeCoinAtlas(id, coinMesh.top, coinMesh.bottom));
      map.colorSpace = THREE.SRGBColorSpace;
      map.flipY = false; // glTF の UV 規約
      map.anisotropy = 4;
      const isGlass = def.art.metal === 'glass';
      const mat = new THREE.MeshToonMaterial({
        map, gradientMap: grad, transparent: isGlass, opacity: isGlass ? 0.8 : 1,
        emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12, toneMapped: false,
      });
      const mesh = new THREE.InstancedMesh(geo, mat, MAX_PER_TYPE);
      mesh.castShadow = !isGlass;
      mesh.receiveShadow = true;
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      // 主線(裏面を法線方向に膨らませる)
      const ink = new THREE.MeshBasicMaterial({ color: inkColor(id), side: THREE.BackSide });
      ink.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n transformed += normalize(normal) * vec3(0.045, 0.14, 0.045);',
        );
      };
      const outline = new THREE.InstancedMesh(geo, ink, MAX_PER_TYPE);
      outline.instanceMatrix = mesh.instanceMatrix; // 同じ行列を共有
      outline.count = 0;
      outline.frustumCulled = false;
      this.scene.add(outline);
      this.coinMeshes.set(id, mesh);
      this.outlines.set(id, outline);
      this.coinMats.set(id, mat);
    }
  }

  // ───────────── 更新 ─────────────
  private counts = new Map<CoinId, number>();

  sync(game: Game, dt: number, now: number) {
    // コイン
    this.counts.clear();
    for (const c of game.coins.values()) {
      const mesh = this.coinMeshes.get(c.type)!;
      const i = this.counts.get(c.type) ?? 0;
      if (i >= MAX_PER_TYPE) continue;
      this.counts.set(c.type, i + 1);
      const p = c.body.translation();
      const q = c.body.rotation();
      const d = COINS[c.type];
      this.tmpQ.set(q.x, q.y, q.z, q.w);
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.quaternion.copy(this.tmpQ);
      let s = 1;
      if (c.type === 'snow') s = 1 + Math.min(0.5, c.growth * 0.012);
      this.dummy.scale.set(d.r * s, (d.h / this.coinH0) * s, d.r * s);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (const [id, mesh] of this.coinMeshes) {
      const n = this.counts.get(id) ?? 0;
      mesh.count = n;
      this.outlines.get(id)!.count = n;
      if (n) mesh.instanceMatrix.needsUpdate = true;
    }
    // 爆弾の点滅
    const bombMat = this.coinMats.get('bomb')!;
    bombMat.emissiveIntensity = 0.12 + 0.35 * Math.max(0, Math.sin(now * 14));

    // プッシャー
    this.pusher.position.z = game.phys.pusherFront;

    // チェッカー
    const active = game.checkerActive;
    this.checker.position.x = game.checkerX;
    const w = game.checkerWidth / 1.5;
    this.checker.scale.set(w, 1, 1);
    this.checkerMat.color.setHSL(active ? (0.52 + Math.sin(now * 3) * 0.04) : 0.75, active ? 1 : 0.2, active ? 0.6 : 0.25);

    // 照準
    if (this.aimX !== null && game.phase === 'play') {
      this.ghost.visible = true;
      this.ghost.position.x = this.aimX;
      this.ghostMat.opacity = 0.3 + 0.1 * Math.sin(now * 8);
    } else this.ghost.visible = false;

    // LED・電球
    const fever = game.feverMult > 1;
    const hue = fever ? (now * 1.5) % 1 : 0.9;
    this.pusherLed.color.setHSL(hue, 1, fever ? 0.6 : 0.55);
    this.frontLed.color.setHSL(fever ? (hue + 0.5) % 1 : 0.1, 1, 0.55);
    const n = this.bulbBase.length;
    const c = new THREE.Color();
    const spin = game.spinning;
    for (let i = 0; i < n; i++) {
      let on: number;
      if (fever) on = ((i + Math.floor(now * 20)) % 3 === 0 ? 1 : 0.15);
      else if (spin) on = ((i + Math.floor(now * 14)) % 4 === 0 ? 1 : 0.2);
      else on = 0.45 + 0.55 * Math.max(0, Math.sin(now * 2 + i * 0.5));
      if (fever) c.setHSL((i / n + now) % 1, 1, 0.5 * on + 0.05);
      else c.setRGB(1 * on, 0.75 * on, 0.35 * on);
      this.bulbs.setColorAt(i, c);
    }
    this.bulbs.instanceColor!.needsUpdate = true;

    // 液晶
    this.lcd.update(dt, now, {
      stock: game.run.slotStock,
      jp: game.run.jp,
      fever: Math.max(0, game.feverUntil - game.time),
      checker: active,
    });

    // 閃光
    this.flash.intensity *= Math.pow(0.02, dt);
    this.particles.update(dt);

    // カメラの揺れ
    this.shake *= Math.pow(0.004, dt);
    const s = this.shake;
    this.camera.position.set(
      this.camBase.x + (Math.random() - 0.5) * s,
      this.camBase.y + (Math.random() - 0.5) * s,
      this.camBase.z + (Math.random() - 0.5) * s * 0.5,
    );
    this.camera.lookAt(this.camTarget);
  }

  render() {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    const aspect = w / h;
    this.camera.aspect = aspect;
    // 縦長ほど真上寄り。見せたい点(前縁・液晶上端・両側)が HUD を避けて収まる距離を探す
    const t = THREE.MathUtils.clamp((1.3 - aspect) / 0.8, 0, 1);
    const dir = new THREE.Vector3(0, THREE.MathUtils.lerp(0.95, 0.8, t), THREE.MathUtils.lerp(0.62, 0.6, t)).normalize();
    this.camera.fov = THREE.MathUtils.lerp(42, 58, t);
    const lcdTop = FIELD.pusherTopY + 3.15 + 8.6 * (420 / 1024) + 0.6;
    const pts = [
      new THREE.Vector3(-6.4, -0.4, FIELD.frontZ + 0.4), new THREE.Vector3(6.4, -0.4, FIELD.frontZ + 0.4),
      new THREE.Vector3(-5.6, lcdTop, FIELD.wallZ), new THREE.Vector3(5.6, lcdTop, FIELD.wallZ),
      new THREE.Vector3(-6.2, 1.2, -3), new THREE.Vector3(6.2, 1.2, -3),
    ];
    // HUD 分の余白(NDC)
    const topPad = 1 - (2 * (70 + 10)) / h, botPad = -1 + (2 * 84) / h;
    const target = new THREE.Vector3(0, 2.2, -1.5);
    const v = new THREE.Vector3();
    let dist = 8;
    for (let iter = 0; iter < 3; iter++) {
      for (dist = 8; dist < 60; dist += 0.25) {
        this.camera.position.copy(target).addScaledVector(dir, dist);
        this.camera.lookAt(target);
        this.camera.updateProjectionMatrix();
        this.camera.updateMatrixWorld();
        let ok = true;
        for (const p of pts) {
          v.copy(p).project(this.camera);
          if (v.x < -0.98 || v.x > 0.98 || v.y > topPad || v.y < botPad) { ok = false; break; }
        }
        if (ok) break;
      }
      // 上下の余りを均等にするよう注視点を補正
      let ymin = 9, ymax = -9;
      for (const p of pts) { v.copy(p).project(this.camera); ymin = Math.min(ymin, v.y); ymax = Math.max(ymax, v.y); }
      const shift = ((ymax - topPad) + (ymin - botPad)) / 2; // >0 なら上に寄りすぎ
      target.y += shift * dist * 0.35;
    }
    this.camTarget.copy(target);
    this.camBase.copy(this.camera.position);
    this.camera.lookAt(this.camTarget);
  }

  /** 画面座標 → 投下 x */
  screenToDropX(px: number, py: number): number {
    const ndc = new THREE.Vector2((px / window.innerWidth) * 2 - 1, -(py / window.innerHeight) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    // 上段の高さの水平面と交差
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -FIELD.pusherTopY);
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(plane, hit)) return 0;
    return THREE.MathUtils.clamp(hit.x, -FIELD.halfW + 0.75, FIELD.halfW - 0.75);
  }

  project(x: number, y: number, z: number): { x: number; y: number } {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: ((v.x + 1) / 2) * window.innerWidth, y: ((1 - v.y) / 2) * window.innerHeight };
  }

  // ───────────── 演出 ─────────────
  burst(x: number, y: number, z: number, color: THREE.ColorRepresentation, n: number, speed = 4) {
    this.particles.burst(new THREE.Vector3(x, y, z), new THREE.Color(color), n, speed);
  }

  flashLight(intensity: number, color: THREE.ColorRepresentation = 0xffc860, x = 0, z = 0) {
    this.flash.color.set(color);
    this.flash.position.set(x, 5, z);
    this.flash.intensity = Math.max(this.flash.intensity, intensity);
  }

  addShake(a: number) {
    this.shake = Math.min(1.2, this.shake + a);
  }

  setBloomStrength(v: number) {
    if (this.bloom) this.bloom.strength = v;
  }
}

class Particles {
  private geo: THREE.BufferGeometry;
  private pos: Float32Array;
  private col: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private base: Float32Array;
  private n = 700;
  private next = 0;

  constructor(scene: THREE.Scene) {
    const n = this.n;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.base = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) this.pos[i * 3 + 1] = -100;
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.42, map: starSprite(), vertexColors: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false,
    });
    const pts = new THREE.Points(this.geo, mat);
    pts.frustumCulled = false;
    scene.add(pts);
  }

  burst(p: THREE.Vector3, c: THREE.Color, count: number, speed: number) {
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.n;
      this.pos.set([p.x, p.y, p.z], i * 3);
      const a = Math.random() * Math.PI * 2;
      const u = Math.random();
      const sp = speed * (0.4 + Math.random() * 0.8);
      this.vel.set([Math.cos(a) * sp * u, sp * (0.6 + Math.random()), Math.sin(a) * sp * u], i * 3);
      this.life[i] = 0.7 + Math.random() * 0.6;
      const v = 0.75 + Math.random() * 0.5;
      this.base.set([c.r * v * 2, c.g * v * 2, c.b * v * 2], i * 3);
    }
  }

  update(dt: number) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const j = i * 3;
      this.vel[j + 1] -= 12 * dt;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      const f = Math.max(0, Math.min(1, this.life[i] * 1.5));
      this.col[j] = this.base[j] * f;
      this.col[j + 1] = this.base[j + 1] * f;
      this.col[j + 2] = this.base[j + 2] * f;
      if (this.life[i] <= 0) this.pos[j + 1] = -100;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
}

import * as THREE from 'three';
import type { Note, Song } from '../music/types.ts';
import { Director, type Insets } from './camera.ts';
import { color, type KeyInfo, keyOf, partColor, rand, smooth, surfaceY } from './layout.ts';
import { buildBody, Keyboard } from './piano.ts';
import { Puffs, Ribbons } from './ribbons.ts';

const SPEED = 15; // 落ちる速さ(cm / 秒)
const TOP = 52; // 現れる高さ
export const LOOK_AHEAD = TOP / SPEED;
const GLINT = 0.55; // きらめきが消えるまでの秒数

/** 曲の位置(秒)だけから画面を作る。止めても、戻しても、同じ位置なら同じ絵になる */
export class Show {
  readonly renderer: THREE.WebGLRenderer;
  readonly director: Director;
  ribbons = true;
  private scene = new THREE.Scene();
  private keyboard = new Keyboard();
  private cloth = new Ribbons(TOP);
  private puffs = new Puffs();
  private song: Song | null = null;
  private buckets: Note[][] = [];
  private ids = new Map<Note, number>();
  private partC: THREE.Color[] = [];
  private small: boolean;
  private slow = 0;
  private ratio: number;

  constructor(canvas: HTMLCanvasElement) {
    this.small = matchMedia('(pointer: coarse)').matches || innerWidth < 700;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.ratio = Math.min(devicePixelRatio, 2);
    r.setPixelRatio(this.ratio);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.08;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.director = new Director(canvas);

    this.room();
    this.scene.add(buildBody({ mirror: this.small ? 768 : 1536 }), this.keyboard.group, this.cloth.mesh, this.puffs.points);
  }

  private room() {
    const s = this.scene;
    // 映り込み用の部屋: 暗い部屋に大きな窓と照明
    const env = new THREE.Scene();
    env.background = new THREE.Color(0x1b1d1a);
    const panel = (w: number, h: number, x: number, y: number, z: number, c: number, i: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide }));
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      env.add(m);
    };
    panel(9, 5, -7, 9, 5, 0xfff0da, 7);
    panel(5, 7, 11, 5, 3, 0xdfe9ff, 2.6);
    panel(14, 2.2, 0, 8, -9, 0xffe2bd, 2.4);
    panel(16, 1.4, 0, 2.2, 12, 0xfff4e4, 1.5);
    panel(30, 30, 0, -8, 0, 0x4a3323, 0.5);
    const gen = new THREE.PMREMGenerator(this.renderer);
    s.environment = gen.fromScene(env, 0.03).texture;
    s.environmentIntensity = 0.62;
    gen.dispose();

    // 部屋の壁
    s.add(new THREE.Mesh(new THREE.SphereGeometry(700, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: /* glsl */`varying vec3 vP;
        void main(){
          float g = exp(-3.0 * length(vec2(vP.x * 0.8 + 0.12, vP.y - 0.18)));
          vec3 c = mix(vec3(0.018, 0.026, 0.023), vec3(0.17, 0.2, 0.165), g);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })));
    const floor = new THREE.Mesh(new THREE.CircleGeometry(600, 48), new THREE.MeshStandardMaterial({ color: 0x3a2a1f, roughness: 0.55, envMapIntensity: 0.4 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -74;
    s.add(floor);

    const key = new THREE.DirectionalLight(0xfff0dc, 2.7);
    key.position.set(-46, 92, 52);
    key.target.position.set(0, 0, -6);
    key.castShadow = true;
    const c = key.shadow.camera;
    c.left = -82; c.right = 82; c.top = 46; c.bottom = -34; c.near = 10; c.far = 220;
    key.shadow.mapSize.set(this.small ? 2048 : 4096, this.small ? 1024 : 2048);
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.06;
    key.shadow.radius = 2.5;
    s.add(key, key.target);
    const rim = new THREE.DirectionalLight(0xbfd2ff, 0.7);
    rim.position.set(60, 40, -50);
    s.add(rim, new THREE.HemisphereLight(0xf3ede2, 0x3a2a20, 0.35));
  }

  setSong(song: Song) {
    this.song = song;
    this.buckets = [];
    this.ids.clear();
    song.notes.forEach((n, i) => {
      this.ids.set(n, i);
      const a = Math.max(0, Math.floor(n.t - LOOK_AHEAD));
      const b = Math.floor(Math.max(n.end + 0.3, n.t + GLINT));
      for (let k = a; k <= b; k++) (this.buckets[k] ??= []).push(n);
    });
    this.partC = song.parts.map((_, i) => color(partColor(i)));
    this.director.cut();
  }

  resize(w: number, h: number, ins: Insets) {
    this.renderer.setSize(w, h, false);
    this.director.resize(w, h, ins);
  }

  /** 重い端末では解像度を下げる */
  private watch(dt: number) {
    this.slow = dt > 1 / 32 && dt < 0.25 ? this.slow + 1 : Math.max(0, this.slow - 2);
    if (this.slow > 60 && this.ratio > 0.9) {
      this.ratio = Math.max(0.85, this.ratio * 0.8);
      this.renderer.setPixelRatio(this.ratio);
      this.slow = 0;
    }
  }

  render(t: number, dt: number, playing: boolean) {
    this.watch(dt);
    const { keyboard: kb, cloth, puffs } = this;
    const near = this.buckets[Math.max(0, Math.floor(t))] ?? [];
    const song = this.song;
    kb.press.fill(0);
    for (const c of kb.tint) c.setRGB(1, 1, 1);
    cloth.begin(t); puffs.begin();

    for (const n of near) {
      if (!song!.parts[n.part].on) continue;
      const i = n.pitch - 21;
      const p = Math.min(smooth((t - n.t + 0.012) / 0.05), 1 - smooth((t - n.end) / 0.09));
      if (p > kb.press[i]) {
        kb.press[i] = p;
        const k = keyOf(n.pitch);
        const c = this.partC[n.part];
        const a = p * (k.black ? 1 : 0.42);
        // 白鍵は色を薄く重ね、黒鍵は地の色を持ち上げる
        if (k.black) kb.tint[i].setRGB(1 + c.r * 9 * a, 1 + c.g * 9 * a, 1 + c.b * 9 * a);
        else kb.tint[i].setRGB(1 + (c.r - 1) * a, 1 + (c.g - 1) * a, 1 + (c.b - 1) * a);
      }
    }

    for (const n of near) {
      if (!song!.parts[n.part].on) continue;
      const k = keyOf(n.pitch);
      const id = this.ids.get(n)!;
      const until = n.t - t;
      const c = this.partC[n.part];
      if (this.ribbons && t < n.end && until < LOOK_AHEAD) {
        const y = until > 0 ? surfaceY(k, 0) + until * SPEED : surfaceY(k, kb.press[n.pitch - 21]);
        const len = (n.end - Math.max(t, n.t)) * SPEED;
        cloth.add(k.x, y, k.touch, rand(id), k.black ? 1.05 : 1.75, Math.min(len, TOP - y + 2), len, 1, c, Math.max(0, -until) * SPEED);
      }
      if (until <= 0) this.glow(id, n, k, t, c);
    }
    kb.update(); cloth.commit(); puffs.commit();
    this.director.update(t, dt, near, playing);
    puffs.scale.value = (this.director.viewHeight * this.ratio) / (2 * Math.tan((this.director.camera.fov * Math.PI) / 360));
    this.renderer.render(this.scene, this.director.camera);
  }

  /** 弾いた瞬間の光。押しているあいだは弱く残る */
  private glow(id: number, n: Note, k: KeyInfo, t: number, c: THREE.Color) {
    const age = t - n.t;
    const power = 0.45 + (0.75 * n.vel) / 127;
    const y = surfaceY(k, this.keyboard.press[n.pitch - 21]) + 0.3;
    const held = 1 - smooth((t - n.end) / 0.15);
    const light = held * (0.22 + 0.6 * Math.exp(-age * 7)) * power;
    if (light > 0.02) {
      this.puffs.add(k.x, y, k.touch + 0.25, k.black ? 3.2 : 4.4, 0, c.r + (1 - c.r) * 0.45, c.g + (0.9 - c.g) * 0.45, c.b + (0.75 - c.b) * 0.45, light);
    }
    const a = age / GLINT;
    if (a >= 1) return;
    for (let i = 0; i < 5; i++) {
      const g = (i / 5 + rand(id * 5 + i) * 0.2) * Math.PI * 2;
      const d = 2.6 * (1 - (1 - a) ** 2) * (0.5 + rand(id + i * 7) * 0.7) * power;
      this.puffs.add(k.x + Math.cos(g) * d, y + 0.4 + (3.4 * a - 3 * a * a) * power, k.touch + 0.3 + Math.sin(g) * d * 0.7, 0.75 * (1 - a * 0.6), 1, 1, 0.86, 0.6, (1 - a) * power);
    }
  }
}

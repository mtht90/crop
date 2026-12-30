import * as THREE from 'three';
import type { Note, Song } from '../music/types.ts';
import { Director, type Insets } from './camera.ts';
import { color, type KeyInfo, keyOf, partColor, rand, smooth, surfaceY } from './layout.ts';
import { type Assets, loadAssets, Piano } from './piano.ts';
import { pedalAt } from '../player.ts';
import { Lens } from './lens.ts';
import { Puffs, Ribbons } from './ribbons.ts';

const SPEED = 15; // 落ちる速さ(cm / 秒)
const TOP = 52; // 現れる高さ
export const LOOK_AHEAD = TOP / SPEED;

/** 曲の位置(秒)だけから画面を作る。止めても、戻しても、同じ位置なら同じ絵になる */
export class Show {
  readonly renderer: THREE.WebGLRenderer;
  readonly director: Director;
  ribbons = true;
  private scene = new THREE.Scene();
  private piano: Piano | null = null;
  private cloth = new Ribbons(TOP);
  private puffs = new Puffs();
  private lens: Lens | null = null;
  private song: Song | null = null;
  private buckets: Note[][] = [];
  private ids = new Map<Note, number>();
  private partC: THREE.Color[] = [];
  private small: boolean;
  private slow = 0; // 描画が間に合っていない時間(秒)
  private late = 0; // そのコマ数
  private seen = 0;
  private ratio: number;

  constructor(canvas: HTMLCanvasElement) {
    this.small = matchMedia('(pointer: coarse)').matches || innerWidth < 700;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.ratio = Math.min(devicePixelRatio, 2);
    r.setPixelRatio(this.ratio);
    r.toneMapping = THREE.AgXToneMapping;
    r.toneMappingExposure = 1.25;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.scene.background = new THREE.Color(0x0c0908);
    this.director = new Director(canvas);
    if (!this.small) this.lens = new Lens();
  }

  /** ピアノとホールを読み込む */
  async load(progress: (r: number) => void) {
    const a = await loadAssets(progress);
    this.stage(a);
    this.piano = new Piano(a, { mirror: this.small ? 768 : 1536, lid: !this.small });
    this.scene.add(this.piano.group, this.cloth.mesh, this.puffs.points);
    this.renderer.compile(this.scene, this.director.camera);
  }
  get loaded() { return !!this.piano; }

  private stage(a: Assets) {
    const s = this.scene;
    // ホールの写真は、明るいところまで残すために x/(1+x) の形で保存してある
    const hall = (gain: number, lod: number) => new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { map: { value: a.tex.hall }, gain: { value: gain }, lod: { value: lod } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: /* glsl */`varying vec3 vP; uniform sampler2D map; uniform float gain, lod;
        vec3 at(vec2 u, float l){ vec3 c = textureLod(map, u, l).rgb; c = mix(c/12.92, pow((c+.055)/1.055, vec3(2.4)), step(.04045, c)); c = c / max(1.0 - c, vec3(.004)); return mix(vec3(dot(c, vec3(.3, .55, .15))), c, .62); }
        void main(){
          vec3 d = normalize(vP);
          vec2 u = vec2(fract(atan(d.z, d.x) / 6.2831853 + .5), asin(clamp(d.y,-1.,1.)) / 3.1415927 + .5);
          vec3 c = vec3(0.0);
          if (lod > 0.0) { // 奥のぼけ。まわりを少しずつ集める
            float w = 0.0;
            for (int i = 0; i < 24; i++) { float r = sqrt((float(i)+.5)/24.) * lod * .0007; float g = float(i) * 2.39996; vec2 o = vec2(cos(g), sin(g)*2.) * r; c += min(at(vec2(fract(u.x+o.x), clamp(u.y+o.y,.001,.999)), lod), vec3(9.0)); w += 1.0; }
            c /= w;
          } else c = at(u, 0.0);
          gl_FragColor = vec4(c * gain, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    a.tex.hall.wrapS = THREE.RepeatWrapping; a.tex.hall.minFilter = THREE.LinearMipmapLinearFilter;

    // 映り込み用: ホールの写真に、舞台の照明を足したもの
    const env = new THREE.Scene();
    env.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), hall(0.55, 0)));
    const lamp = (x: number, y: number, z: number, w: number, h: number, c: number, i: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
    };
    lamp(20, 26, 12, 12, 5, 0xffe9cc, 16);
    lamp(-20, 20, 18, 5, 12, 0xffdcb4, 7);
    lamp(4, 22, -26, 22, 3, 0xdfe8ff, 6);
    const gen = new THREE.PMREMGenerator(this.renderer);
    s.environment = gen.fromScene(env, 0, 0.1, 100, { size: this.small ? 256 : 512 }).texture;
    s.environmentIntensity = 0.62;
    gen.dispose();

    const back = new THREE.Mesh(new THREE.SphereGeometry(2600, 48, 24), hall(0.16, this.small ? 3 : 2));
    back.position.y = 60;
    s.add(back);

    // 舞台の床。遠くは暗がりに溶ける
    for (const k of ['floor', 'floorRough', 'floorNor'] as const) a.tex[k].repeat.set(12, 12);
    const wood = new THREE.MeshStandardMaterial({ map: a.tex.floor, roughnessMap: a.tex.floorRough, normalMap: a.tex.floorNor, normalScale: new THREE.Vector2(0.5, 0.5), color: 0x7d6a58, roughness: 0.75, envMapIntensity: 0.7, transparent: true });
    wood.onBeforeCompile = (sh) => {
      sh.uniforms.under = { value: a.tex.floorAo };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vF;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = position.xy;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vF; uniform sampler2D under;')
        .replace('#include <opaque_fragment>', `vec2 q = vF / 900.0 + 0.5;
          float shade = all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0))) ? texture2D(under, q).r : 1.0;
          outgoingLight *= mix(0.12, 1.0, shade) * (1.0 - smoothstep(260.0, 900.0, length(vF - vec2(0.0, 70.0))) * 0.93);
          diffuseColor.a = 1.0 - smoothstep(820.0, 1150.0, length(vF));
          #include <opaque_fragment>`);
    };
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), wood);
    floor.rotation.x = -Math.PI / 2; floor.position.y = -74; floor.receiveShadow = true;
    s.add(floor);

    // 客席側の高いところから照らす、舞台の照明
    const key = new THREE.SpotLight(0xffe6c8, 9.5, 0, 0.42, 0.6, 0);
    key.position.set(230, 420, 260); key.target.position.set(-5, 0, -70);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(this.small ? 2048 : 4096);
    key.shadow.camera.near = 200; key.shadow.camera.far = 900;
    key.shadow.bias = -0.00012; key.shadow.normalBias = 0.2; key.shadow.radius = 3.5;
    const fill = new THREE.SpotLight(0xffd9b0, 2.6, 0, 0.5, 0.9, 0);
    fill.position.set(-320, 260, 240); fill.target.position.set(0, 0, -20);
    const rim = new THREE.DirectionalLight(0xc9d8ff, 1.1);
    rim.position.set(-60, 180, -320);
    s.add(key, key.target, fill, fill.target, rim);
  }

  setSong(song: Song, same = false) {
    this.song = song;
    this.buckets = [];
    this.ids.clear();
    song.notes.forEach((n, i) => {
      this.ids.set(n, i);
      const a = Math.max(0, Math.floor(n.t - LOOK_AHEAD));
      const b = Math.floor(n.end + 0.3);
      for (let k = a; k <= b; k++) (this.buckets[k] ??= []).push(n);
    });
    this.partC = song.parts.map((_, i) => color(partColor(i)));
    if (!same) this.director.cut();
  }

  resize(w: number, h: number, ins: Insets) {
    this.renderer.setSize(w, h, false);
    this.director.resize(w, h, ins);
  }

  /** 描画が間に合わない端末では、見た目に響きにくいものから順に軽くする */
  private ease(dt: number) {
    if (++this.seen < 12) return; // はじめの数コマは準備で遅い
    if (dt > 1 / 32) { this.slow += dt; this.late++; } else { this.slow = Math.max(0, this.slow - dt * 2); if (!this.slow) this.late = 0; }
    if (this.slow < 1.6 || this.late < 6) return;
    const heavy = this.slow / this.late > 0.09;
    this.slow = this.late = 0;
    if (this.ratio > 1.3 && !heavy) this.sharpness(Math.max(1.25, this.ratio * 0.8));
    else if (this.lens) { this.lens = null; if (heavy) this.piano?.dimMirrors(); }
    else if (this.piano && !this.piano.dimmed) this.piano.dimMirrors();
    else if (this.ratio > 0.9) this.sharpness(Math.max(0.85, this.ratio * 0.75));
  }
  private sharpness(r: number) { this.ratio = r; this.renderer.setPixelRatio(r); }

  render(t: number, dt: number, playing: boolean) {
    this.ease(dt);
    const { cloth, puffs } = this;
    const kb = this.piano;
    if (!kb) { this.renderer.render(this.scene, this.director.camera); return; }
    const { press, hammer } = kb.motion;
    const near = this.buckets[Math.max(0, Math.floor(t))] ?? [];
    const song = this.song;
    press.fill(0); hammer.fill(0);
    kb.motion.pedal = song ? smooth((pedalAt(song.pedal, t) - 0.2) / 0.5) : 0;
    for (const c of kb.tint) c.setRGB(1, 1, 1);
    cloth.begin(t); puffs.begin();

    for (const n of near) {
      if (!song!.parts[n.part].on) continue;
      const i = n.pitch - 21;
      const p = Math.min(smooth((t - n.t + 0.012) / 0.05), 1 - smooth((t - n.end) / 0.09));
      // ハンマーは打った瞬間だけ弦に届き、すぐ途中まで落ちて鍵盤が上がるまで待つ
      const u = t - n.t;
      if (u > -0.06 && t < n.end + 0.12) hammer[i] = Math.max(hammer[i], u < 0 ? smooth((u + 0.06) / 0.06) : (0.35 + 0.65 * Math.exp(-u * 40)) * (1 - smooth((t - n.end) / 0.1)));
      if (p > press[i]) {
        press[i] = p;
        const c = this.partC[n.part];
        const a = this.ribbons ? p * 0.3 : 0;
        if (keyOf(n.pitch).black) kb.tint[i].setRGB(1 + c.r * 9 * a, 1 + c.g * 9 * a, 1 + c.b * 9 * a);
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
        const y = until > 0 ? surfaceY(k, 0) + until * SPEED : surfaceY(k, press[n.pitch - 21]);
        const len = (n.end - Math.max(t, n.t)) * SPEED;
        cloth.add(k.x, y, k.touch, rand(id), k.black ? 1.05 : 1.75, Math.min(len, TOP - y + 2), len, 1, c, Math.max(0, -until) * SPEED);
      }
      if (until <= 0 && this.ribbons) this.glow(n, k, t, c);
    }
    kb.update(); cloth.commit(); puffs.commit();
    this.director.update(t, dt, near, playing);
    puffs.scale.value = (this.director.viewHeight * this.ratio) / (2 * Math.tan((this.director.camera.fov * Math.PI) / 360));
    if (this.lens) this.lens.render(this.renderer, this.scene, this.director.camera, this.director.focusDistance);
    else this.renderer.render(this.scene, this.director.camera);
  }

  /** 弾いた瞬間の光。押しているあいだは弱く残る */
  private glow(n: Note, k: KeyInfo, t: number, c: THREE.Color) {
    const age = t - n.t;
    const power = 0.45 + (0.75 * n.vel) / 127;
    const y = surfaceY(k, this.piano!.motion.press[n.pitch - 21]) + 0.3;
    const held = 1 - smooth((t - n.end) / 0.15);
    const light = held * (0.1 + 0.4 * Math.exp(-age * 7)) * power;
    if (light > 0.02) {
      this.puffs.add(k.x, y, k.touch + 0.25, k.black ? 3.2 : 4.4, 0, c.r + (1 - c.r) * 0.45, c.g + (0.9 - c.g) * 0.45, c.b + (0.75 - c.b) * 0.45, light);
    }
  }
}

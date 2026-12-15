// 3D の画面全体: 部屋とキャラとカメラ
import * as THREE from 'three';
import { Avatar, makeChibi } from './avatar';
import { Actor, Mood } from './actor';
import { Room, TimeMode, WeatherMode } from './room';

type Shot = { pos: THREE.Vector3; look: THREE.Vector3; fov: number };

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.03, 60);
  readonly room: Room;
  private actor: Actor | null = null;
  private avatar: Avatar;
  private clock = new THREE.Clock();
  private t = 0;
  private mood: Mood = 'title';
  private camPos = new THREE.Vector3(2.2, 1.6, 3);
  private camLook = new THREE.Vector3(0, 1, 0);
  private camFov = 32;
  private shake = 0;
  private push = 0;
  private night = false;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.background = new THREE.Color(0x1a1626);
    this.room = new Room(this.scene);
    this.avatar = makeChibi();
    this.setAvatar(this.avatar);
    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  get avatarName() {
    return this.avatar.name;
  }

  setAvatar(a: Avatar) {
    if (this.avatar !== a) {
      this.scene.remove(this.avatar.root, this.avatar.lookTarget);
      this.avatar.dispose();
    }
    this.actor?.dispose();
    this.avatar = a;
    this.scene.add(a.root, a.lookTarget);
    this.actor = new Actor(a, this.room, this.camera, () => this.night);
    this.actor.setMood(this.mood);
    this.snapCamera();
  }

  useDefaultAvatar() {
    this.setAvatar(makeChibi());
  }

  setMood(m: Mood, result: 'best' | 'good' | 'meh' = 'good') {
    this.mood = m;
    this.actor?.setMood(m, result);
  }

  setTime(m: TimeMode) {
    this.room.timeMode = m;
  }
  setWeather(m: WeatherMode) {
    this.room.weatherMode = m;
  }

  onKey(ch: string, combo: number) {
    this.actor?.onKey(ch, combo);
    this.push = Math.min(1, this.push + 0.01);
  }
  onWord(combo: number) {
    this.actor?.onWord(combo);
    if (combo === 10 || combo === 25 || (combo > 0 && combo % 50 === 0)) this.shake = 0.6;
  }
  onMiss() {
    this.actor?.onMiss();
    this.shake = Math.max(this.shake, 0.25);
  }
  setScreen(lines: string[], typing: string) {
    this.room.setScreen(lines, typing);
  }

  /** 画面ごとのカメラの位置 */
  /** 確認用: カメラを固定する */
  debugShot: Shot | null = null;

  private shot(): Shot {
    if (this.debugShot) return this.debugShot;
    const f = this.actor?.fit;
    const kb = f?.kb ?? new THREE.Vector3(0, 0.74, 0.4);
    const s = f?.scale ?? 1;
    const head = kb.y + 0.45 * s;
    const narrow = this.camera.aspect < 1.2;
    if (this.mood === 'play')
      return {
        pos: new THREE.Vector3(0.95 + (narrow ? 0.3 : 0), head + 0.12, kb.z + 1.3 + (narrow ? 0.6 : 0)),
        look: new THREE.Vector3(0.02, head - 0.3, kb.z - 0.15),
        fov: 34,
      };
    if (this.mood === 'result')
      return {
        pos: new THREE.Vector3(1.5, head + 0.25, kb.z + 1.9),
        look: new THREE.Vector3(narrow ? 0 : -0.45, head - 0.15, kb.z - 0.2),
        fov: 36,
      };
    return {
      pos: new THREE.Vector3(2.0, head + 0.45, kb.z + 2.6),
      look: new THREE.Vector3(narrow ? -0.2 : -0.75, head - 0.05, kb.z - 0.5),
      fov: 38,
    };
  }

  private snapCamera() {
    const s = this.shot();
    this.camPos.copy(s.pos);
    this.camLook.copy(s.look);
    this.camFov = s.fov;
  }

  private resize() {
    const c = this.renderer.domElement;
    const w = c.clientWidth || innerWidth;
    const h = c.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private frame() {
    const dt = Math.min(this.clock.getDelta(), 1 / 20);
    this.t += dt;
    const t = this.t;
    const h = new Date().getHours();
    this.night = this.room.timeMode === 'night' || (this.room.timeMode === 'auto' && (h >= 22 || h < 5));

    this.actor?.update(dt);
    this.room.update(dt, t);

    // カメラ: なめらかに次の位置へ、ゆっくり漂う
    const s = this.shot();
    const k = 1 - Math.exp(-dt * 1.8);
    this.camPos.lerp(s.pos, k);
    this.camLook.lerp(s.look, k);
    this.camFov += (s.fov - this.camFov) * k;
    this.push = Math.max(0, this.push - dt * 0.05);
    this.shake = Math.max(0, this.shake - dt * 2);
    const drift = new THREE.Vector3(Math.sin(t * 0.21) * 0.03, Math.sin(t * 0.17) * 0.02, Math.sin(t * 0.13) * 0.03);
    const toLook = this.camLook.clone().sub(this.camPos);
    const pos = this.camPos.clone().add(drift).addScaledVector(toLook, this.push * 0.12);
    if (this.shake > 0) pos.add(new THREE.Vector3(Math.sin(t * 40) * 0.008, Math.sin(t * 47) * 0.006, 0).multiplyScalar(this.shake));
    this.camera.position.copy(pos);
    this.camera.fov = this.camFov;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.camLook.clone().add(new THREE.Vector3(Math.sin(t * 0.3) * 0.01, Math.sin(t * 0.23) * 0.008, 0)));
    this.renderer.render(this.scene, this.camera);
  }
}

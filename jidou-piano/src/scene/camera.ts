import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { keyOf, rand } from './layout.ts';
import type { Note } from '../music/types.ts';

export interface Insets { left: number; right: number; top: number; bottom: number }
interface Shot { width: number; pitch: number; yaw: number; ty: number; tz: number; x: number; y?: number }

const SEGMENT = 11; // 秒ごとに見せ方を変える
const rad = (d: number) => (d * Math.PI) / 180;

/** 曲に合わせて動くカメラ。指やマウスで動かすと手動に切りかわる */
export class Director {
  readonly camera = new THREE.PerspectiveCamera(30, 1, 3, 6000);
  readonly controls: OrbitControls;
  auto = true;
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  onManual: () => void = () => {};
  private pos = new THREE.Vector3(0, 60, 130);
  private target = new THREE.Vector3(0, 6, -6);
  private focus = 0;
  private spread = 60;
  private fresh = true;
  private w = 1;
  private h = 1;
  private ins: Insets = { left: 0, right: 0, top: 0, bottom: 0 };

  constructor(dom: HTMLElement) {
    this.controls = new OrbitControls(this.camera, dom);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 16;
    this.controls.maxDistance = 720;
    this.controls.maxPolarAngle = rad(88);
    this.controls.enabled = true;
    this.controls.addEventListener('start', () => {
      if (!this.auto) return;
      this.controls.target.copy(this.target);
      this.auto = false;
      this.onManual();
    });
  }

  resize(w: number, h: number, ins: Insets) {
    this.w = w; this.h = h; this.ins = ins;
    const ew = Math.max(80, w - ins.left - ins.right);
    const eh = Math.max(80, h - ins.top - ins.bottom);
    this.camera.aspect = ew / eh;
    // パネルに隠れていない部分の真ん中に絵の中心がくるようにする
    this.camera.setViewOffset(ew, eh, -ins.left, -ins.top, w, h);
    this.camera.updateProjectionMatrix();
  }
  get viewHeight() { return Math.max(80, this.h - this.ins.top - this.ins.bottom); }
  get width() { return this.w; }

  /** ピントを合わせる距離 */
  get focusDistance() { return this.camera.position.distanceTo(this.auto ? this.target : this.controls.target); }

  cut() { this.fresh = true; }

  private shot(t: number, playing: boolean): Shot {
    const wide = this.camera.aspect > 1.15;
    const full = Math.min(134, Math.max(this.spread + 26, 74));
    const base: Shot = wide
      ? { width: Math.max(full, 96), pitch: 27, yaw: 0, ty: 0.2, tz: -7, x: this.focus * 0.45 }
      : { width: Math.min(70, Math.max(this.spread * 0.8 + 10, 40)), pitch: 33, yaw: 0, ty: 0.21, tz: -6, x: this.focus };
    if (this.calm || !playing) return base;
    const k = Math.floor(t / SEGMENT);
    const u = t / SEGMENT - k;
    const s = rand(k + 3) > 0.5 ? 1 : -1;
    const near = wide ? 1 : 0.62;
    const f = this.focus;
    const hall: Shot = { width: 330 * (wide ? 1 : 0.75), pitch: 9 + u * 2, yaw: 46 - u * 9, ty: 0, y: 2, tz: -100, x: 4 }; // 客席から全体
    const list: Shot[] = [
      { ...base, yaw: (u - 0.5) * 8 * s },
      { width: 46 * near, pitch: 15, yaw: s * (20 + u * 9), ty: 0.2, tz: -6, x: f }, // 鍵盤のすぐ横
      { width: 122 * near, pitch: 36 - u * 3, yaw: 34 - u * 8, ty: 0, y: 11, tz: -100, x: f * 0.25 - 8 }, // 弦と鉄骨
      { width: 74 * near, pitch: 40, yaw: -s * 10 * u, ty: 0.12, tz: -6, x: f },
      { width: 58 * near, pitch: 27, yaw: s * (10 - u * 20), ty: 0, y: 16, tz: -64, x: Math.max(-48, Math.min(30, f)) }, // ダンパーとハンマー
      { width: 31 * near, pitch: 19, yaw: s * (8 - u * 16), ty: 0.2, tz: -5, x: f },
      hall,
      { width: 60 * near, pitch: 17, yaw: s * (48 - u * 10), ty: 0.16, tz: -7, x: f - s * 4 },
    ];
    // はじめは全体を見せ、そのあとは順に回す
    return k <= 0 ? list[0] : list[[6, 1, 2, 0, 5, 4, 7, 3][(k - 1) % 8]];
  }

  update(t: number, dt: number, near: Note[], playing: boolean) {
    // いま鳴っている音と、もうすぐ鳴る音の真ん中を見る
    let sum = 0; let wt = 0; let lo = 99; let hi = -99;
    for (const n of near) {
      if (n.t > t + 2.4 || n.end < t - 0.3) continue;
      const x = keyOf(n.pitch).x;
      const w = n.t > t ? 1 - (n.t - t) / 3 : 1;
      sum += x * w; wt += w;
      lo = Math.min(lo, x); hi = Math.max(hi, x);
    }
    const ease = (rate: number) => (this.fresh ? 1 : 1 - Math.exp(-dt * rate));
    if (wt > 0) {
      this.focus += (THREE.MathUtils.clamp(sum / wt, -50, 50) - this.focus) * ease(0.75);
      this.spread += (hi - lo - this.spread) * ease(0.5);
    }
    if (!this.auto) { this.controls.update(dt); this.fresh = false; return; }

    const s = this.shot(t, playing);
    const tan = Math.tan(rad(this.camera.fov / 2));
    const dist = s.width / 2 / (tan * this.camera.aspect);
    const visH = (s.width / this.camera.aspect);
    const target = new THREE.Vector3(s.x, s.y ?? visH * s.ty, s.tz);
    const p = rad(s.pitch);
    const y = rad(s.yaw);
    const pos = new THREE.Vector3(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)).multiplyScalar(dist).add(target);
    // 離れた場所へは、つっきらずに切りかえる
    const far = this.pos.distanceTo(pos) > 95;
    const k = far ? 1 : ease(playing ? 1.1 : 2.2);
    this.pos.lerp(pos, k);
    this.target.lerp(target, k);
    this.fresh = false;
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.target);
  }
}

// 奥の席のお客さん(にぎやかし)。来店して、食べて、皿を積んで、帰っていく。ゲームの判定には関わらない
import * as THREE from 'three';
import { PETS, SEATS_BACK, SEAT_X, SEAT_Y, clonePet, type Assets } from './world';

const AISLE_X = 2.68; // 席の外側の通路
const DOOR_Z = -10.6; // 奥の出入り口(ここで小さくなって消える/現れる)
const WALK_SPEED = 1.7;
const STACK_X = 1.36; // 皿を積むカウンターの位置
const STACK_DZ = 0.12;
const STACK_MAX = 6;
// 回転寿司らしい色とりどりの皿
const PLATE_COLORS = [0xe8eef2, 0xd8453a, 0x3f78c2, 0xf0b83a, 0x4fa56a, 0x7a4fa8];

type State = 'empty' | 'enter' | 'sit' | 'leave';

interface Seat {
  side: -1 | 1;
  z: number;
  state: State;
  timer: number; // 次に何かするまで
  stay: number; // 座っていられる残り時間
  pet: string;
  obj: THREE.Object3D | null;
  mixer: THREE.AnimationMixer | null;
  clips: Map<string, THREE.AnimationClip>;
  current: THREE.AnimationAction | null;
  path: THREE.Vector3[]; // 歩く道すじ
  seg: number;
  stack: THREE.Object3D[];
}

export class Crowd {
  private seats: Seat[] = [];
  private plateGeo: THREE.Object3D;
  private plateH: number;

  constructor(
    private scene: THREE.Scene,
    private a: Assets,
  ) {
    this.plateGeo = a.plate.clone();
    this.plateGeo.scale.multiplyScalar(0.48);
    this.plateH = new THREE.Box3().setFromObject(this.plateGeo).getSize(new THREE.Vector3()).y;
    for (const z of SEATS_BACK) {
      for (const side of [-1, 1] as const) {
        this.seats.push({
          side, z, state: 'empty', timer: 0, stay: 0, pet: '', obj: null, mixer: null,
          clips: new Map(), current: null, path: [], seg: 0, stack: [],
        });
      }
    }
    // はじめは半分くらいの席が、食べている途中から始まる
    for (const s of this.seats) {
      if (Math.random() < 0.65) {
        this.seatNow(s);
        const n = Math.floor(Math.random() * 4);
        for (let i = 0; i < n; i++) this.addPlate(s);
      } else s.timer = 1 + Math.random() * 6;
    }
  }

  private pickPet(s: Seat): string {
    const used = new Set(this.seats.filter((o) => o.obj).map((o) => o.pet));
    const free = PETS.filter((p) => !used.has(p) && p !== s.pet);
    const src = free.length ? free : PETS;
    return src[Math.floor(Math.random() * src.length)];
  }

  private makePet(s: Seat): void {
    s.pet = this.pickPet(s);
    const { root, mixer, clips } = clonePet(this.a.pets.get(s.pet)!);
    s.obj = root;
    s.mixer = mixer;
    s.clips = clips;
    s.current = null;
    this.scene.add(root);
  }

  private play(s: Seat, name: string, loop: boolean): number {
    const clip = s.clips.get(name);
    if (!clip || !s.mixer) return 0;
    const act = s.mixer.clipAction(clip);
    act.reset();
    act.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    act.clampWhenFinished = !loop;
    if (s.current && s.current !== act) s.current.crossFadeTo(act, 0.2, false);
    act.play();
    s.current = act;
    return clip.duration;
  }

  // すでに座っている状態で出す
  private seatNow(s: Seat): void {
    this.makePet(s);
    s.obj!.position.set(s.side * SEAT_X, SEAT_Y, s.z);
    this.faceLane(s);
    s.state = 'sit';
    s.stay = 10 + Math.random() * 30;
    s.timer = Math.random() * 3;
    const act = this.play(s, 'idle', true);
    if (s.current) s.current.time = Math.random() * act;
  }

  private faceLane(s: Seat): void {
    s.obj!.rotation.y = s.side < 0 ? 0.6 : -0.6;
  }

  private walk(s: Seat, pts: THREE.Vector3[]): void {
    s.path = pts;
    s.seg = 0;
    this.play(s, 'walk', true);
  }

  private addPlate(s: Seat): void {
    const p = this.plateGeo.clone();
    const color = PLATE_COLORS[Math.floor(Math.random() * PLATE_COLORS.length)];
    p.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
      mat.color.set(color);
      mesh.material = mat;
      mesh.castShadow = true;
    });
    p.position.set(s.side * STACK_X, s.stack.length * this.plateH * 0.62, s.z + STACK_DZ);
    p.rotation.y = Math.random() * Math.PI;
    this.scene.add(p);
    s.stack.push(p);
  }

  private clearPlates(s: Seat): void {
    for (const p of s.stack) this.scene.remove(p);
    s.stack = [];
  }

  update(dt: number): void {
    for (const s of this.seats) {
      s.mixer?.update(dt);
      s.timer -= dt;
      switch (s.state) {
        case 'empty':
          // 前のお客さんの皿は、少ししてから片付ける
          if (s.stack.length && s.timer < 3) this.clearPlates(s);
          if (s.timer <= 0) {
            this.makePet(s);
            const o = s.obj!;
            o.position.set(s.side * AISLE_X, SEAT_Y, DOOR_Z);
            o.scale.setScalar(0.001);
            s.state = 'enter';
            this.walk(s, [new THREE.Vector3(s.side * AISLE_X, SEAT_Y, s.z + 0.15), new THREE.Vector3(s.side * SEAT_X, SEAT_Y, s.z)]);
          }
          break;
        case 'enter':
        case 'leave':
          if (this.step(s, dt)) {
            if (s.state === 'enter') {
              s.state = 'sit';
              s.stay = 14 + Math.random() * 26;
              s.timer = 0.6 + Math.random() * 2;
              this.faceLane(s);
              this.play(s, 'gesture-positive', false);
            } else {
              this.scene.remove(s.obj!);
              s.obj = null;
              s.mixer = null;
              s.state = 'empty';
              s.timer = 4 + Math.random() * 8;
            }
          }
          break;
        case 'sit':
          s.stay -= dt;
          if (s.timer > 0) break;
          if (s.stay <= 0 || s.stack.length >= STACK_MAX) {
            // ごちそうさま: 通路に出て奥へ帰る
            s.state = 'leave';
            this.walk(s, [new THREE.Vector3(s.side * AISLE_X, SEAT_Y, s.z), new THREE.Vector3(s.side * AISLE_X, SEAT_Y, DOOR_Z)]);
            s.timer = 4 + Math.random() * 8;
            break;
          }
          {
            // 食べる・よろこぶ・ぼんやり、をくり返す
            const r = Math.random();
            if (r < 0.45) {
              const d = this.play(s, 'eat', false);
              setTimeout(() => s.state === 'sit' && s.obj && this.addPlate(s), Math.max(d, 0.8) * 1000 * 0.7);
              s.timer = Math.max(d, 1) + 0.3;
            } else if (r < 0.62) {
              s.timer = Math.max(this.play(s, 'gesture-positive', false), 1) + 0.2;
            } else {
              this.play(s, 'idle', true);
              s.timer = 1.5 + Math.random() * 3.5;
            }
          }
          break;
      }
    }
  }

  // 道すじにそって歩く。着いたら true
  private step(s: Seat, dt: number): boolean {
    const o = s.obj!;
    // 出入り口の近くでは小さくなる/大きくなる
    const near = THREE.MathUtils.clamp((o.position.z - DOOR_Z) / 0.6, 0, 1);
    o.scale.setScalar(Math.max(near, 0.001));
    const target = s.path[s.seg];
    if (!target) return true;
    const d = target.clone().sub(o.position);
    const len = d.length();
    const mv = WALK_SPEED * dt;
    if (len <= mv) {
      o.position.copy(target);
      s.seg++;
      return s.seg >= s.path.length;
    }
    d.multiplyScalar(1 / len);
    o.position.addScaledVector(d, mv);
    o.rotation.y = Math.atan2(d.x, d.z);
    return false;
  }
}

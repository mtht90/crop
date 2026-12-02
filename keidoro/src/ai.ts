// CPUキャラの考え方:警察は追いかける・牢屋を見張る、泥棒は逃げる・仲間を助ける
import * as THREE from 'three';
import type { Actor } from './actor';
import type { Stage } from './stage';

export interface World {
  stage: Stage;
  actors: Actor[];
  time: number;
  jailRadius: number;
}

const ray = new THREE.Raycaster();
ray.firstHitOnly = true;
const eyeA = new THREE.Vector3();
const eyeB = new THREE.Vector3();

export function canSee(stage: Stage, a: Actor, b: Actor, maxDist = 30): boolean {
  eyeA.copy(a.position).setY(a.position.y + 1.3);
  eyeB.copy(b.position).setY(b.position.y + 1.1);
  const d = eyeA.distanceTo(eyeB);
  if (d > maxDist) return false;
  ray.set(eyeA, eyeB.clone().sub(eyeA).normalize());
  ray.far = d;
  return ray.intersectObject(stage.collider).length === 0;
}

type Mode = 'chase' | 'patrol' | 'guard' | 'flee' | 'rescue' | 'wander' | 'idle';

export class Brain {
  mode: Mode = 'idle';
  path: THREE.Vector3[] = [];
  private repathAt = 0;
  private goal = new THREE.Vector3();
  private target: Actor | null = null;
  private lastPos = new THREE.Vector3();
  private stuckTime = 0;
  /** 最後に泥棒を見た場所(警察用) */
  private lastSeen: THREE.Vector3 | null = null;
  readonly guard: boolean;
  private rand: () => number;

  constructor(readonly me: Actor, index: number) {
    this.guard = me.team === 'police' && index === 1;
    let s = index * 9301 + 49297;
    this.rand = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  }

  update(dt: number, w: World) {
    const me = this.me;
    me.wish.set(0, 0);
    me.wantSprint = false;
    if (me.locked || me.state !== 'free') return;
    if (me.team === 'police') this.thinkPolice(w);
    else this.thinkThief(w);
    this.follow(dt, w);
  }

  private thinkPolice(w: World) {
    const me = this.me;
    const thieves = w.actors.filter((a) => a.team === 'thief' && a.state === 'free' && w.time >= a.invincibleUntil);
    const jailed = w.actors.some((a) => a.team === 'thief' && a.state === 'jailed');
    let best: Actor | null = null, bestD = Infinity;
    for (const t of thieves) {
      const d = t.position.distanceTo(me.position);
      const seen = d < 3 || canSee(w.stage, me, t, this.guard ? 14 : 28);
      if (seen && d < bestD) (best = t), (bestD = d);
    }
    // 見張り役:牢屋に誰かいるときは牢屋の近くから離れすぎない
    if (this.guard && jailed) {
      const fromJail = me.position.distanceTo(w.stage.jail);
      if (best && best.position.distanceTo(w.stage.jail) < 10) return this.setGoal('chase', best.position, w, 0.25, best);
      if (fromJail > 5 || this.mode !== 'guard' || this.arrived()) {
        const a = this.rand() * Math.PI * 2;
        const p = w.stage.jail.clone().add(new THREE.Vector3(Math.cos(a) * 3.5, 0, Math.sin(a) * 3.5));
        return this.setGoal('guard', p, w, 2.5);
      }
      return;
    }
    if (best) {
      this.lastSeen = best.position.clone();
      this.me.wantSprint = bestD < 9;
      return this.setGoal('chase', best.position, w, 0.3, best);
    }
    if (this.lastSeen) {
      if (me.position.distanceTo(this.lastSeen) < 1.5) this.lastSeen = null;
      else return this.setGoal('patrol', this.lastSeen, w, 1.5);
    }
    if (this.mode !== 'patrol' || this.arrived()) {
      const c = w.stage.nav.randomCell(this.rand);
      this.setGoal('patrol', w.stage.nav.center(c), w, 99, null, true);
    }
  }

  private thinkThief(w: World) {
    const me = this.me;
    const police = w.actors.filter((a) => a.team === 'police');
    let threat: Actor | null = null, td = Infinity;
    for (const p of police) {
      const d = p.position.distanceTo(me.position);
      if (d < td && (d < 4 || canSee(w.stage, p, me, 16))) (threat = p), (td = d);
    }
    if (threat && td < 11) {
      me.wantSprint = td < 7;
      if (this.mode !== 'flee' || w.time > this.repathAt || this.arrived()) this.pickFleeGoal(w, police);
      return;
    }
    const jailed = w.actors.some((a) => a.team === 'thief' && a.state === 'jailed');
    if (jailed) {
      const guardNear = police.some((p) => p.position.distanceTo(w.stage.jail) < 6);
      if (!guardNear || me.position.distanceTo(w.stage.jail) < 3) {
        me.wantSprint = me.position.distanceTo(w.stage.jail) < 12;
        return this.setGoal('rescue', w.stage.jail, w, 1.0);
      }
    }
    if (this.mode !== 'wander' || this.arrived()) {
      const c = w.stage.nav.randomCell(this.rand);
      this.setGoal('wander', w.stage.nav.center(c), w, 99, null, true);
    }
  }

  private pickFleeGoal(w: World, police: Actor[]) {
    const nav = w.stage.nav;
    const me = this.me;
    let best: THREE.Vector3 | null = null, bestScore = -Infinity;
    const v = new THREE.Vector3();
    for (let i = 0; i < 24; i++) {
      const c = nav.randomCell(this.rand);
      nav.center(c, v);
      const dMe = v.distanceTo(me.position);
      if (dMe < 4 || dMe > 26) continue;
      let minP = Infinity;
      for (const p of police) minP = Math.min(minP, v.distanceTo(p.position));
      // 警察から遠く、警察の方向と逆側にある場所ほど良い
      const away = police.reduce((s, p) => s + v.clone().sub(me.position).normalize().dot(me.position.clone().sub(p.position).normalize()), 0);
      const score = minP - dMe * 0.35 + away * 4;
      if (score > bestScore) (bestScore = score), (best = v.clone());
    }
    if (best) this.setGoal('flee', best, w, 0, null, true);
    this.repathAt = w.time + 1.2;
  }

  private setGoal(mode: Mode, p: THREE.Vector3, w: World, repathEvery: number, target: Actor | null = null, force = false) {
    this.target = target;
    if (!force && this.mode === mode && w.time < this.repathAt && this.goal.distanceTo(p) < 2) return;
    this.mode = mode;
    this.goal.copy(p);
    this.repathAt = w.time + repathEvery;
    this.path = w.stage.nav.findPath(this.me.position, p) ?? [];
  }

  private arrived() {
    return this.path.length === 0;
  }

  private follow(dt: number, w: World) {
    const me = this.me;
    // 目の前の相手には直接向かう
    if (this.target && this.target.position.distanceTo(me.position) < 2.2) {
      const d = this.target.position.clone().sub(me.position);
      me.wish.set(d.x, d.z).normalize();
      return;
    }
    while (this.path.length && flatDist(this.path[0], me.position) < 0.45) this.path.shift();
    // 先の点が見えていれば近道する
    if (this.path.length > 2 && w.time % 0.3 < dt) {
      for (let k = Math.min(this.path.length - 1, 6); k >= 1; k--) {
        if (clearLine(w.stage, me.position, this.path[k])) {
          this.path.splice(0, k);
          break;
        }
      }
    }
    const next = this.path[0];
    if (!next) return;
    const d = next.clone().sub(me.position);
    me.wish.set(d.x, d.z).normalize();
    if (this.mode === 'wander' || this.mode === 'guard') me.wish.multiplyScalar(0.5);

    // 引っかかったら経路を作り直す
    if (me.position.distanceTo(this.lastPos) < dt * 0.4) this.stuckTime += dt;
    else this.stuckTime = 0;
    this.lastPos.copy(me.position);
    if (this.stuckTime > 0.8) {
      this.stuckTime = 0;
      this.path = w.stage.nav.findPath(me.position, this.goal) ?? [];
      if (this.path.length) this.path.shift();
    }
  }
}

function flatDist(a: THREE.Vector3, b: THREE.Vector3) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function clearLine(stage: Stage, a: THREE.Vector3, b: THREE.Vector3) {
  if (Math.abs(a.y - b.y) > 0.6) return false;
  const o = a.clone().setY(Math.max(a.y, b.y) + 0.5);
  const t = b.clone().setY(o.y);
  const d = o.distanceTo(t);
  ray.set(o, t.sub(o).normalize());
  ray.far = d;
  if (ray.intersectObject(stage.collider).length) return false;
  // 足もとが続いているか(途中に穴がないか)を数点で確かめる
  const nav = stage.nav;
  for (let s = 1; s < 4; s++) {
    const p = a.clone().lerp(b, s / 4);
    if (!nav.usable(nav.cellOf(p))) return false;
  }
  return true;
}

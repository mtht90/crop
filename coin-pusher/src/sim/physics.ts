// 物理(Rapier)。three には依存しない。ブラウザとバランス用の Node シミュレーションの両方で使う。
import RAPIER from '@dimforge/rapier3d-compat';

export type R = typeof RAPIER;

/** 筐体寸法(1 単位 ≒ 1.2cm 程度のつもり) */
export const FIELD = {
  halfW: 5,
  frontZ: 4,
  tableY: 0,
  pusherTopY: 1.2,
  pusherHalfDepth: 4.5,
  wallZ: -6.6,
  pusherFrontMid: -2.9,
  pusherAmp: 1.35,
  sideWallEndZ: 1.0,
  dropY: 5.6,
  dropZ: -5.7,
  checkerY: 3.6,
  lostY: -2.5,
};

export const COIN_FRICTION = 0.38;

export async function initRapier(): Promise<R> {
  await RAPIER.init();
  return RAPIER;
}

export interface FieldOptions {
  /** プッシャーのストローク倍率 */
  stroke: number;
  /** 側壁の前端 z。大きいほど横落ちしにくい */
  sideWallEndZ: number;
  period: number;
}

export class PhysicsField {
  readonly world: RAPIER.World;
  readonly pusher: RAPIER.RigidBody;
  private sideWalls: RAPIER.Collider[] = [];
  private sideWallBody: RAPIER.RigidBody;
  time = 0;
  /** プッシャー前面の z */
  pusherFront = FIELD.pusherFrontMid;
  opts: FieldOptions = { stroke: 1, sideWallEndZ: FIELD.sideWallEndZ, period: 3.2 };
  /** 1 往復ごとにインクリメント */
  cycles = 0;
  private lastPhase = 0;

  private readonly RAPIER: R;

  constructor(RAPIER: R) {
    this.RAPIER = RAPIER;
    const world = new RAPIER.World({ x: 0, y: -26, z: 0 });
    world.timestep = 1 / 60;
    world.integrationParameters.numSolverIterations = 4;
    this.world = world;

    const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const mk = (hx: number, hy: number, hz: number, x: number, y: number, z: number, fr = COIN_FRICTION) =>
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(fr).setRestitution(0.05),
        fixed,
      );
    // 下段テーブル
    mk(FIELD.halfW, 0.5, 8.5, 0, FIELD.tableY - 0.5, FIELD.frontZ - 8.5);
    // 上段の奥の壁(プッシャー上面のすぐ上から)
    mk(FIELD.halfW, 3, 0.3, 0, FIELD.pusherTopY + 0.04 + 3, FIELD.wallZ - 0.3, 0.2);
    // 投入口の天井付近の左右ガード(上の空間)
    this.sideWallBody = fixed;
    this.rebuildSideWalls();

    // プッシャー
    const pb = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, FIELD.pusherTopY / 2, this.pusherCenterZ()),
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(FIELD.halfW - 0.02, FIELD.pusherTopY / 2, FIELD.pusherHalfDepth)
        .setFriction(0.45)
        .setRestitution(0.02),
      pb,
    );
    this.pusher = pb;
  }

  private pusherCenterZ() {
    return this.pusherFront - FIELD.pusherHalfDepth;
  }

  rebuildSideWalls() {
    for (const c of this.sideWalls) this.world.removeCollider(c, false);
    this.sideWalls = [];
    const back = -13;
    const front = this.opts.sideWallEndZ;
    const hz = (front - back) / 2;
    for (const s of [-1, 1]) {
      this.sideWalls.push(
        this.world.createCollider(
          this.RAPIER.ColliderDesc.cuboid(0.3, 4, hz)
            .setTranslation(s * (FIELD.halfW + 0.3), 3.5, back + hz)
            .setFriction(0.1),
          this.sideWallBody,
        ),
      );
    }
  }

  setOptions(o: Partial<FieldOptions>) {
    const wallChanged = o.sideWallEndZ !== undefined && o.sideWallEndZ !== this.opts.sideWallEndZ;
    Object.assign(this.opts, o);
    if (wallChanged) this.rebuildSideWalls();
  }

  addCoin(
    x: number, y: number, z: number,
    r: number, h: number, density: number,
    tilt = 0.15,
    vel?: { x: number; y: number; z: number },
  ): RAPIER.RigidBody {
    const R = this.RAPIER;
    const ax = (Math.random() - 0.5) * tilt, az = (Math.random() - 0.5) * tilt, ay = Math.random() * Math.PI * 2;
    const q = eulerToQuat(ax, ay, az);
    const desc = R.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setRotation(q)
      .setLinearDamping(0.15)
      .setAngularDamping(0.6)
      .setCcdEnabled(true)
      .setCanSleep(true);
    if (vel) desc.setLinvel(vel.x, vel.y, vel.z);
    const body = this.world.createRigidBody(desc);
    this.world.createCollider(
      R.ColliderDesc.cylinder(h / 2, r).setDensity(density).setFriction(COIN_FRICTION).setRestitution(0.08),
      body,
    );
    return body;
  }

  removeBody(b: RAPIER.RigidBody) {
    this.world.removeRigidBody(b);
  }

  /** 固定ステップを 1 回進める */
  step() {
    const dt = this.world.timestep;
    this.time += dt;
    const phase = (this.time / this.opts.period) % 1;
    if (phase < this.lastPhase) this.cycles++;
    this.lastPhase = phase;
    this.pusherFront = FIELD.pusherFrontMid + Math.sin(phase * Math.PI * 2) * FIELD.pusherAmp * this.opts.stroke;
    this.pusher.setNextKinematicTranslation({ x: 0, y: FIELD.pusherTopY / 2, z: this.pusherCenterZ() });
    this.world.step();
  }
}

export function eulerToQuat(x: number, y: number, z: number) {
  // XYZ 順
  const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2);
  const s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
  return {
    x: s1 * c2 * c3 + c1 * s2 * s3,
    y: c1 * s2 * c3 - s1 * c2 * s3,
    z: c1 * c2 * s3 + s1 * s2 * c3,
    w: c1 * c2 * c3 - s1 * s2 * s3,
  };
}

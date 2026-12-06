// ゲーム全体の数値(調整はここで)
export const ROOM = { hx: 5, h: 7, hz: 11 } as const; // 部屋: 幅10m × 高さ7m × 奥行22m
export const BALL_R = 0.22;
export const BALL_G = 6; // ボールの重力(弱め: 狙いやすく)
export const WALL_E = 0.92; // 壁の反発
export const FLOOR_E = 0.75; // 床の反発
export const MAX_WALL_BOUNCES = 4; // これを超えて壁に当たるとデッド(白い球に戻る)
export const MAX_FLOOR_BOUNCES = 3;

export const PL = {
  r: 0.45, h: 1.8, eye: 1.62,
  speed: 7.5, accel: 70, airAccel: 18,
  jump: 7.2, g: 20,
  dashSpeed: 17, dashTime: 0.16, dashCd: 1.0,
} as const;

export const SWING = {
  window: 0.18, // 振ってから当たり判定が続く時間
  cd: 0.45, // 次に振れるまで
  reach: 3.0, // 目からボールまでの届く距離
  cone: Math.cos((75 * Math.PI) / 180), // 視線からこの角度以内
  perfect: 1.55, // これより近くで打つとパーフェクト
} as const;

export const SHOT = { base: 24, mult: 1.08, perfect: 1.22, max: 58, curve: 16, curveMul: 0.85 } as const;
export const WIN = 11;

export const NONE = 0, YOU = 1, CPU = 2;
export type Owner = 0 | 1 | 2;
export const OWNER_COLOR = [0xf4f7ff, 0x35e0ff, 0xff7a2e];

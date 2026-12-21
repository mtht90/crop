import type * as THREE from 'three';
import type { CardView } from './cards';
import type { Cpu } from './chara';
import type { TableKind } from './stage';

// ババ抜きとポーカーで共通の、画面側から見たゲームの形

export interface TagInfo {
  name: string;
  /** 名札の2行目(手札の枚数・チップなど) */
  sub: string;
  /** D・SB・BB などの小さな印 */
  badge?: string;
  out: boolean;
  turn: boolean;
}

export interface TableGame {
  readonly table: TableKind;
  running: boolean;
  /** カメラを向ける先(なければ正面) */
  focus: THREE.Vector3 | null;
  /** クリックで選べるカード */
  pickable: CardView[];
  update(dt: number): void;
  hover(v: CardView | null): void;
  pick(v: CardView): void;
  /** 0 = あなた、1〜3 = CPU */
  info(): TagInfo[];
  /** 画面下の、あなたの状態 */
  mine(): string;
  play(): Promise<void>;
  /** 卓の上のものを片付ける(ほかのゲームへ移るとき) */
  clear(): void;
  setCpu(i: number, cpu: Cpu): void;
}

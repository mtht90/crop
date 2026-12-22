import type { Style } from './meta';
import type { WeaponId } from './data';

/**
 * Full-body attack motions (public/assets/anim/moves.json, baked by tools/anim_bake from CC0 clips).
 * Times are clip seconds; `sp` is the playback speed. The next swing of a combo cuts in at `next`,
 * before the recovery, so the poses flow into each other.
 */
export interface Step { clip: string; sp: number; hit: number[]; next: number; mul: number; lunge: number }
export const COMBO: Record<Style, Step[]> = {
  sword: [
    { clip: 'sw1', sp: 1.35, hit: [0.36], next: 0.64, mul: 0.62, lunge: 1 },
    { clip: 'sw2', sp: 1.35, hit: [0.38], next: 0.64, mul: 0.62, lunge: 1 },
    { clip: 'sw3', sp: 1.35, hit: [0.44], next: 0.74, mul: 0.72, lunge: 1 },
    { clip: 'sw4', sp: 1.45, hit: [0.62], next: 1.12, mul: 1.25, lunge: 1.5 },
  ],
  magic: [
    { clip: 'mg1', sp: 1.2, hit: [0.4], next: 0.72, mul: 0.75, lunge: 0.4 },
    { clip: 'mg2', sp: 1.2, hit: [0.42], next: 0.72, mul: 0.75, lunge: 0.4 },
    { clip: 'mg3', sp: 1.2, hit: [0.44, 0.5, 0.56], next: 0.95, mul: 0.36, lunge: 0 },
  ],
  bow: [
    { clip: 'bw1', sp: 1.45, hit: [0.62], next: 0.9, mul: 0.75, lunge: 0.5 },
    { clip: 'bw2', sp: 1.45, hit: [0.62], next: 0.9, mul: 0.75, lunge: 0.3 },
    { clip: 'bw3', sp: 1.45, hit: [0.62], next: 0.9, mul: 0.75, lunge: -1.4 },
    { clip: 'bw4', sp: 1.25, hit: [0.5], next: 1.0, mul: 0.42, lunge: -0.8 },
  ],
  throw: [
    { clip: 'kn1', sp: 1.6, hit: [0.32, 0.4], next: 0.62, mul: 0.52, lunge: 0.5 },
    { clip: 'kn2', sp: 1.6, hit: [0.37, 0.44], next: 0.62, mul: 0.52, lunge: 0.5 },
    { clip: 'kn3', sp: 1.6, hit: [0.42, 0.49], next: 0.72, mul: 0.52, lunge: 0.5 },
    { clip: 'kn4', sp: 1.45, hit: [0.26], next: 0.8, mul: 0.3, lunge: -0.6 },
  ],
};
/** Standing pose and right/left-hand props per style. */
export const STANCE: Record<Style, { idle: string; right?: string; left?: string }> = {
  sword: { idle: 'id_sword', right: 'kk_sword_1handed' },
  magic: { idle: 'id_staff', right: 'kk_staff' },
  bow: { idle: 'id_fight', left: 'kk_bow' },
  throw: { idle: 'id_fight', right: 'kk_dagger', left: 'kk_dagger' },
};
/** Body motion played when a skill is cast. `at`: real seconds until the big moment (used by one-shot skills). */
export const CAST: Record<WeaponId, { clip: string; sp: number }> = {
  star: { clip: 'blast', sp: 1.5 }, laser: { clip: 'blast', sp: 1.0 }, thunder: { clip: 'raise', sp: 1.4 }, meteor: { clip: 'raise', sp: 1.3 }, hole: { clip: 'raise', sp: 1.4 }, tornado: { clip: 'mg3', sp: 1.0 },
  ice: { clip: 'pound', sp: 1.3 }, quake: { clip: 'slam', sp: 1.45 }, heart: { clip: 'float', sp: 1.6 }, book: { clip: 'float', sp: 1.6 }, friend: { clip: 'float', sp: 1.6 }, heal: { clip: 'float', sp: 1.3 },
  axe: { clip: 'toss', sp: 1.5 }, potion: { clip: 'toss', sp: 1.3 }, knife: { clip: 'kn4', sp: 1.2 }, bow: { clip: 'bw4', sp: 1.1 }, slash: { clip: 'sw4', sp: 1.6 }, wave: { clip: 'sw3', sp: 1.3 }, dash: { clip: 'dash', sp: 1.6 }, claw: { clip: 'claw1', sp: 1.6 },
};

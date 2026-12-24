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
  // both hands: wide swing, back swing, rising cut that ends overhead, chop
  heavy: [
    { clip: 'hv1', sp: 0.98, hit: [0.36], next: 0.6, mul: 0.82, lunge: 1 },
    { clip: 'hv2', sp: 0.98, hit: [0.42], next: 0.62, mul: 0.84, lunge: 1 },
    { clip: 'hv3', sp: 0.98, hit: [0.27], next: 0.47, mul: 0.62, lunge: 1 },
    { clip: 'hv4', sp: 0.92, hit: [0.26], next: 0.6, mul: 1.1, lunge: 1.4 },
  ],
};
/** Standing pose per way of swinging. */
export const STANCE: Record<Style, string> = { sword: 'id_sword', heavy: 'id_heavy' };
/** While running the sword hangs behind her: how far the grip turns in the fist (the arm is part of the `run` clip). */
export const TRAIL_GRIP = -0.95;
/** Body motion played when a skill is cast. `at`: real seconds until the big moment (used by one-shot skills). */
export const CAST: Record<WeaponId, { clip: string; sp: number }> = {
  star: { clip: 'blast', sp: 1.5 }, laser: { clip: 'blast', sp: 1.0 }, thunder: { clip: 'raise', sp: 1.4 }, meteor: { clip: 'raise', sp: 1.3 }, hole: { clip: 'raise', sp: 1.4 }, tornado: { clip: 'hv3', sp: 0.9 },
  ice: { clip: 'pound', sp: 1.3 }, quake: { clip: 'slam', sp: 1.45 }, heart: { clip: 'float', sp: 1.6 }, book: { clip: 'float', sp: 1.6 }, friend: { clip: 'float', sp: 1.6 }, heal: { clip: 'float', sp: 1.3 },
  axe: { clip: 'toss', sp: 1.5 }, potion: { clip: 'toss', sp: 1.3 }, knife: { clip: 'toss', sp: 1.8 }, bow: { clip: 'blast', sp: 1.6 }, slash: { clip: 'sw4', sp: 1.6 }, wave: { clip: 'sw3', sp: 1.3 }, dash: { clip: 'dash', sp: 1.6 }, claw: { clip: 'claw1', sp: 1.6 },
};
